import re
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal

from pydantic import Field, field_validator

from app.agents.schemas import PriceStatus
from app.schemas.auth import StrictModel

CENT = Decimal("0.01")


class BOMInput(StrictModel):
    category: str = Field(default="", max_length=100)
    vendor: str = Field(default="", max_length=300)
    product: str = Field(default="", max_length=300)
    sku: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=5000)
    technical_specifications: str = Field(default="", max_length=5000)
    quantity: Decimal | None = Field(default=None, ge=0, le=Decimal("100000000"))
    unit: str = Field(default="unit", max_length=40)
    unit_price: Decimal | None = Field(default=None, ge=0, le=Decimal("100000000000"))
    currency: str = Field(default="SAR", pattern=r"^(SAR|USD)$")
    price_source: str = Field(default="", max_length=2000)
    price_status: PriceStatus = "unavailable"
    cost_type: Literal["one_time", "recurring"] = "one_time"
    expense_type: Literal["CAPEX", "OPEX"] = "CAPEX"
    recurrence: Literal["none", "monthly", "annual"] = "none"
    is_implementation: bool = False
    optional: bool = False
    assumptions: str = Field(default="", max_length=5000)
    notes: str = Field(default="", max_length=5000)

    @field_validator("quantity", "unit_price")
    @classmethod
    def finite(cls, value):
        if value is not None and not value.is_finite():
            raise ValueError("Value must be a finite number.")
        return value


def decimal(value) -> Decimal | None:
    if value is None or value == "":
        return None
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return result if result.is_finite() else None


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def calculate_bom(items: list[dict], currency: str) -> dict:
    issues: list[dict] = []
    calculated: list[dict] = []
    seen: set[tuple] = set()

    def issue(index: int | None, code: str, message: str, severity: str = "high"):
        issues.append({"item_number": index, "code": code, "message": message, "severity": severity})

    def empty_totals():
        return {
            "one_time": Decimal(0),
            "recurring_annual": Decimal(0),
            "capex": Decimal(0),
            "opex_one_time": Decimal(0),
            "opex_annual": Decimal(0),
            "implementation": Decimal(0),
            "first_year": Decimal(0),
        }

    accepted = accepted_currencies(currency)
    buckets = {
        code: {
            "totals": empty_totals(),
            "optional": empty_totals(),
            "by_status": defaultdict(Decimal),
            "priced_required": False,
            "priced_optional": False,
        }
        for code in accepted
    }
    missing = 0

    for index, original in enumerate(items, 1):
        item = dict(original)
        item["item_number"] = index
        quantity = decimal(item.get("quantity"))
        price = decimal(item.get("unit_price"))
        status = item.get("price_status") or "unavailable"
        valid = True
        if quantity is None:
            issue(index, "missing_quantity", "Quantity is missing.")
            valid = False
        elif quantity < 0:
            issue(index, "negative_quantity", "Quantity cannot be negative.", "critical")
            valid = False
        if price is None:
            missing += 1
            issue(index, "missing_price", "Price unavailable; a quotation is required.", "medium")
            item["price_status"] = "unavailable"
            valid = False
        elif price < 0:
            issue(index, "negative_price", "Unit price cannot be negative.", "critical")
            valid = False
        elif status == "unavailable":
            issue(index, "inconsistent_price", "A price was entered but marked unavailable.")
            valid = False

        item_currency = item.get("currency")
        if item_currency not in accepted:
            accepted_label = " and ".join(accepted)
            issue(
                index,
                "currency_mismatch",
                f"Currency {item_currency} is not accepted for this project ({accepted_label}). "
                "This item is excluded from totals; no exchange rate was applied.",
            )
            valid = False

        identity = (
            re.sub(r"\s+", " ", str(item.get("vendor", "")).strip().lower()),
            re.sub(r"\s+", " ", str(item.get("product") or item.get("description") or "").strip().lower()),
            item.get("cost_type", "one_time"),
        )
        if identity in seen:
            issue(index, "duplicate_item", "This item appears to duplicate another BOM item.", "medium")
        seen.add(identity)

        cost_type = item.get("cost_type", "one_time")
        recurrence = item.get("recurrence", "none")
        if cost_type == "recurring" and recurrence not in ("monthly", "annual"):
            issue(index, "missing_recurrence", "Specify whether the recurring cost is monthly or annual.")
            valid = False
        if cost_type == "one_time" and recurrence != "none":
            issue(index, "inconsistent_recurrence", "A one-time cost cannot have a recurring period.")
            valid = False

        extended = money(quantity * price) if valid and quantity is not None and price is not None else None
        item["extended_price"] = float(extended) if extended is not None else None
        item["quantity"] = float(quantity) if quantity is not None else None
        item["unit_price"] = float(price) if price is not None else None
        calculated.append(item)
        if extended is None:
            continue

        bucket = buckets[item_currency]
        target = bucket["optional"] if item.get("optional") else bucket["totals"]
        if cost_type == "recurring":
            annual = extended * (12 if recurrence == "monthly" else 1)
            target["recurring_annual"] += annual
            target["first_year"] += annual
            if item.get("expense_type") == "CAPEX":
                target["capex"] += annual
            else:
                target["opex_annual"] += annual
            first_year = annual
        else:
            target["one_time"] += extended
            target["first_year"] += extended
            if item.get("expense_type") == "CAPEX":
                target["capex"] += extended
            else:
                target["opex_one_time"] += extended
            first_year = extended
        if item.get("is_implementation"):
            target["implementation"] += first_year
        if item.get("optional"):
            bucket["priced_optional"] = True
        else:
            bucket["priced_required"] = True
            bucket["by_status"][item["price_status"]] += first_year

    incomplete = any(
        item["extended_price"] is None and not item.get("optional")
        for item in calculated
    )
    unverified = any(
        item.get("price_status") != "verified"
        for item in calculated
        if not item.get("optional")
    )
    if not calculated:
        status = "empty"
    elif incomplete:
        status = "incomplete"
    elif unverified:
        status = "indicative"
    else:
        status = "verified"
    def publish(values: dict[str, Decimal], priced: bool) -> dict[str, float | None]:
        if not priced:
            return {key: None for key in values}
        return {key: float(money(value)) for key, value in values.items()}

    by_currency = {
        code: {
            "totals": publish(bucket["totals"], bucket["priced_required"]),
            "optional_totals": publish(bucket["optional"], bucket["priced_optional"]),
            "by_price_status": {key: float(money(value)) for key, value in bucket["by_status"].items()},
        }
        for code, bucket in buckets.items()
    }
    primary = by_currency[accepted[0]]
    return {
        "items": calculated,
        "summary": {
            "currency": currency if currency in {"SAR", "USD", "SAR,USD"} else accepted[0],
            "currencies": accepted,
            "status": status,
            "totals": primary["totals"],
            "optional_totals": primary["optional_totals"],
            "totals_by_currency": by_currency,
            "by_price_status": primary["by_price_status"] if len(accepted) == 1 else {},
            "missing_prices": missing,
            "issues": issues,
            "disclaimer": "Estimates are not official quotations. Each currency is totaled separately, and missing prices require a quotation.",
            "discount_percent": 0.0,
            "vat_percent": 0.0,
        },
    }


def _rate(value) -> Decimal:
    amount = decimal(value)
    if amount is None or amount < 0:
        return Decimal(0)
    if amount > 100:
        return Decimal(100)
    return amount


def apply_commercial(summary: dict, discount_percent=0, vat_percent=0) -> dict:
    """Apply saved discount and VAT to each currency total without converting currencies."""
    discount = _rate(discount_percent)
    vat = _rate(vat_percent)
    summary["discount_percent"] = float(discount)
    summary["vat_percent"] = float(vat)

    def commercial(first_year):
        if first_year is None:
            return {"discount_amount": None, "after_discount": None, "vat_amount": None, "grand_total": None}
        subtotal = Decimal(str(first_year))
        discount_amount = money(subtotal * discount / Decimal(100))
        after_discount = money(subtotal - discount_amount)
        vat_amount = money(after_discount * vat / Decimal(100))
        return {
            "discount_amount": float(discount_amount),
            "after_discount": float(after_discount),
            "vat_amount": float(vat_amount),
            "grand_total": float(money(after_discount + vat_amount)),
        }

    groups = summary.get("totals_by_currency") or {}
    for group in groups.values():
        group.update(commercial(group.get("totals", {}).get("first_year")))
    primary = groups.get(summary.get("currency")) or next(iter(groups.values()), None)
    summary.update(commercial(primary.get("totals", {}).get("first_year") if primary else summary.get("totals", {}).get("first_year")))
    return summary


def accepted_currencies(currency: str) -> list[str]:
    """Return the currencies a project accepts, without converting between them."""
    if currency == "SAR,USD":
        return ["SAR", "USD"]
    if isinstance(currency, str) and re.fullmatch(r"[A-Z]{3}", currency):
        return [currency]
    return ["SAR"]


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip().lower()


def verify_ai_prices(items: list[dict], sources: list[dict]) -> list[dict]:
    """Keep only prices supported by the cited source; never trust model-assigned verification."""
    source_map = {s["id"]: s for s in sources}
    result = []
    for original in items:
        item = dict(original)
        price = decimal(item.get("unit_price"))
        source = source_map.get(item.get("price_source", ""))
        supported = False
        if price is not None and source:
            content = source.get("content", "")
            numbers = re.findall(r"(?<![\w.])\d[\d,]*(?:\.\d+)?", content)
            numeric_match = any(decimal(n.replace(",", "")) == price for n in numbers)
            currency = item.get("currency", "")
            currency_match = bool(currency and currency.lower() in content.lower())
            if currency == "USD" and "$" in content:
                currency_match = True
            product = normalize(item.get("product", ""))
            product_match = bool(product and product in normalize(content))
            # Require the price, product, and currency to occur near one another.
            if numeric_match and currency_match and product_match:
                for line in content.splitlines():
                    line_numbers = [decimal(n.replace(",", "")) for n in re.findall(r"(?<![\w.])\d[\d,]*(?:\.\d+)?", line)]
                    if price in line_numbers and product in normalize(line):
                        if currency.lower() in line.lower() or (currency == "USD" and "$" in line):
                            supported = True
                            break
        if supported and source:
            user_source = source.get("source_type") in ("project_document", "project_knowledge")
            item["price_status"] = "user_provided" if user_source else "indicative"
            item["price_source"] = f"{source['id']} — {source.get('title', '')}"
        else:
            if price is not None:
                note = "An unsupported price proposed during analysis was removed; a quotation is required."
                item["notes"] = (str(item.get("notes") or "") + " " + note).strip()
            item["unit_price"] = None
            item["price_status"] = "unavailable"
            item["price_source"] = ""
        result.append(item)
    return result
