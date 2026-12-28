import csv
import io
import os
from pathlib import Path
from xml.sax.saxutils import escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.registry import normalize_proposal_sections
from app.core.errors import not_found
from app.models import BOMItem, Project, Proposal, ProposalVersion
from app.services.costs import apply_commercial, calculate_bom
from app.workflows.persistence import bom_dict, saved_commercial

BOM_COLUMNS = [
    ("item_number", "Item"),
    ("category", "Category"),
    ("vendor", "Vendor"),
    ("product", "Product"),
    ("sku", "SKU"),
    ("description", "Description"),
    ("technical_specifications", "Technical specifications"),
    ("quantity", "Quantity"),
    ("unit", "Unit"),
    ("unit_price", "Unit price"),
    ("currency", "Currency"),
    ("extended_price", "Extended price"),
    ("price_source", "Price source"),
    ("price_status", "Price status"),
    ("cost_type", "Cost type"),
    ("expense_type", "Expense type"),
    ("recurrence", "Recurrence"),
    ("is_implementation", "Implementation"),
    ("optional", "Optional"),
    ("assumptions", "Assumptions"),
    ("notes", "Notes"),
]

TOTAL_LABELS = {
    "one_time": "One-time costs",
    "recurring_annual": "Recurring annual costs",
    "capex": "CAPEX",
    "opex_one_time": "One-time OPEX",
    "opex_annual": "Annual OPEX",
    "implementation": "Implementation costs (included)",
    "first_year": "First-year total",
    "discount_amount": "Discount",
    "after_discount": "After discount",
    "vat_amount": "VAT",
    "grand_total": "Grand total",
}


def display(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, float):
        return f"{value:,.2f}"
    return str(value)


def safe_cell(value):
    if isinstance(value, str):
        stripped = value.lstrip()
        if stripped.startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r", "\n")):
            return "'" + value
    return value


def load_export(db: Session, project: Project, require_proposal: bool = True) -> dict:
    proposal = db.scalar(
        select(Proposal).where(Proposal.project_id == project.id).order_by(Proposal.created_at.desc())
    )
    version = None
    if proposal:
        version = db.scalar(
            select(ProposalVersion).where(
                ProposalVersion.proposal_id == proposal.id,
                ProposalVersion.version == proposal.current_version,
            )
        )
    if require_proposal and not version:
        raise not_found("Proposal")
    rows = db.scalars(select(BOMItem).where(BOMItem.project_id == project.id).order_by(BOMItem.item_number)).all()
    bom = calculate_bom([bom_dict(r) for r in rows], project.currency)
    discount, vat = saved_commercial(db, project.id)
    apply_commercial(bom["summary"], discount, vat)
    from app.models import SolutionArchitecture

    architecture = db.scalar(
        select(SolutionArchitecture)
        .where(SolutionArchitecture.project_id == project.id)
        .order_by(SolutionArchitecture.version.desc())
    )
    settings = version.settings if version else {}
    return {
        "title": proposal.title if proposal else project.name,
        "status": proposal.status if proposal else "draft",
        "version": proposal.current_version if proposal else 0,
        "sections": normalize_proposal_sections(version.sections) if version else [],
        "settings": settings,
        "bom": bom,
        "architecture": architecture.data if architecture else None,
        "customer": (settings or {}).get("customer_name") or project.customer_name,
        "customer_contact": (settings or {}).get("customer_contact") or "",
        "customer_email": (settings or {}).get("customer_email") or "",
        "customer_phone": (settings or {}).get("customer_phone") or "",
    }


def bom_table(data: dict) -> list[list[str]]:
    rows = [["#", "Product", "Qty", "Unit price", "Extended", "Currency", "Price status"]]
    for item in data["bom"]["items"]:
        rows.append(
            [
                str(item["item_number"]),
                item["product"] + (" (optional)" if item.get("optional") else ""),
                display(item["quantity"]) if item["quantity"] is not None else "Missing",
                display(item["unit_price"]) if item["unit_price"] is not None else "Quotation required",
                display(item["extended_price"]) if item["extended_price"] is not None else "—",
                item["currency"],
                item["price_status"].replace("_", " "),
            ]
        )
    return rows


def cost_table(data: dict) -> list[list[str]]:
    rows = [["Cost", "Amount", "Currency"]]
    for code, group in currency_groups(data["bom"]["summary"]):
        for key, label in TOTAL_LABELS.items():
            if key in group["totals"]:
                rows.append([label, format_total(group["totals"][key]), code])
            elif key in group:
                rows.append([label, format_total(group[key]), code])
    return rows


def format_total(value) -> str:
    if value is None:
        return "Quotation required"
    return f"{value:,.2f}"


def currency_groups(summary: dict):
    groups = summary.get("totals_by_currency") or {
        summary["currency"]: {
            "totals": summary["totals"],
            "optional_totals": summary.get("optional_totals", {}),
        }
    }
    return list(groups.items())


def section_blocks(data: dict):
    for section in data["sections"]:
        yield ("heading", f"{section['number']}. {section['title']}")
        for line in section["content"].splitlines():
            text = line.strip()
            if text:
                if text.startswith(("- ", "* ")):
                    yield ("bullet", text[2:])
                else:
                    yield ("text", text.lstrip("#").strip() if text.startswith("#") else text)
        if section["number"] == 5 and data["settings"].get("include_diagrams", True) and data["architecture"]:
            arch = data["architecture"]
            names = {c["key"]: c["name"] for c in arch["components"]}
            yield ("text", "Architecture connections")
            for connection in arch["connections"]:
                yield (
                    "bullet",
                    f"{names.get(connection['source'], '')} → {names.get(connection['target'], '')}: {connection['label']}",
                )
        if section["number"] == 7:
            yield ("table", bom_table(data))
        if section["number"] == 8:
            yield ("table", cost_table(data))
            yield ("text", data["bom"]["summary"]["disclaimer"])


def status_label(data: dict) -> str:
    if data["status"] == "approved":
        return f"Approved — version {data['version']}"
    return f"DRAFT — {data['status'].replace('_', ' ')} — version {data['version']}"


def render_docx(data: dict) -> bytes:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Inches, Pt, RGBColor

    doc = Document()
    section = doc.sections[0]
    section.top_margin = section.bottom_margin = Inches(0.8)
    section.left_margin = section.right_margin = Inches(0.8)
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10.5)
    title = doc.add_heading(data["title"], 0)
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT
    meta = doc.add_paragraph(status_label(data))
    meta.runs[0].font.color.rgb = RGBColor(0x55, 0x55, 0x55)
    if data["customer"]:
        doc.add_paragraph(f"Prepared for: {data['customer']}")
    if data.get("customer_contact"):
        doc.add_paragraph(f"Contact: {data['customer_contact']}")
    if data.get("customer_email"):
        doc.add_paragraph(f"Email: {data['customer_email']}")
    if data.get("customer_phone"):
        doc.add_paragraph(f"Phone: {data['customer_phone']}")
    if data["settings"].get("prepared_by"):
        doc.add_paragraph(f"Prepared by: {data['settings']['prepared_by']}")
    for kind, value in section_blocks(data):
        if kind == "heading":
            doc.add_heading(value, level=1)
        elif kind == "bullet":
            doc.add_paragraph(value, style="List Bullet")
        elif kind == "table":
            table = doc.add_table(rows=len(value), cols=len(value[0]))
            table.style = "Light Shading Accent 1"
            for i, row in enumerate(value):
                for j, cell in enumerate(row):
                    table.cell(i, j).text = cell
            doc.add_paragraph()
        else:
            doc.add_paragraph(value)
    footer = doc.sections[0].footer.paragraphs[0]
    footer.text = f"SolutionForge AI | {status_label(data)}"
    output = io.BytesIO()
    doc.save(output)
    return output.getvalue()


def pdf_fonts() -> tuple[str, str]:
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    candidates = [
        (Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "arial.ttf",
         Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "arialbd.ttf"),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
         Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
    ]
    for regular, bold in candidates:
        if regular.exists() and bold.exists():
            if "SFRegular" not in pdfmetrics.getRegisteredFontNames():
                pdfmetrics.registerFont(TTFont("SFRegular", str(regular)))
                pdfmetrics.registerFont(TTFont("SFBold", str(bold)))
            return "SFRegular", "SFBold"
    return "Helvetica", "Helvetica-Bold"


def render_pdf(data: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_LEFT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import ListFlowable, ListItem, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    regular, bold = pdf_fonts()
    styles = getSampleStyleSheet()
    body = ParagraphStyle("Body", parent=styles["BodyText"], fontName=regular, fontSize=10, leading=14, spaceAfter=5)
    heading = ParagraphStyle("Heading", parent=styles["Heading1"], fontName=bold, fontSize=15, leading=19,
                             textColor=colors.HexColor("#15345B"), spaceBefore=14, spaceAfter=8, keepWithNext=True)
    title = ParagraphStyle("Title", parent=styles["Title"], fontName=bold, fontSize=24, leading=29,
                           alignment=TA_LEFT, textColor=colors.HexColor("#102A4C"), spaceAfter=12)
    small = ParagraphStyle("Small", parent=body, fontName=regular, fontSize=7.5, leading=10, spaceAfter=0)

    output = io.BytesIO()
    doc = SimpleDocTemplate(
        output, pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm,
        topMargin=18 * mm, bottomMargin=20 * mm, title=data["title"], author="SolutionForge AI",
    )
    story = [Paragraph(escape(data["title"]), title), Paragraph(escape(status_label(data)), body)]
    if data["customer"]:
        story.append(Paragraph(escape("Prepared for: " + data["customer"]), body))
    if data.get("customer_contact"):
        story.append(Paragraph(escape("Contact: " + data["customer_contact"]), body))
    if data.get("customer_email"):
        story.append(Paragraph(escape("Email: " + data["customer_email"]), body))
    if data.get("customer_phone"):
        story.append(Paragraph(escape("Phone: " + data["customer_phone"]), body))
    if data["settings"].get("prepared_by"):
        story.append(Paragraph(escape("Prepared by: " + data["settings"]["prepared_by"]), body))
    for kind, value in section_blocks(data):
        if kind == "heading":
            story.append(Paragraph(escape(value), heading))
        elif kind == "bullet":
            story.append(ListFlowable([ListItem(Paragraph(escape(value), body))], bulletType="bullet", leftIndent=12))
        elif kind == "table":
            table = Table(
                [[Paragraph(escape(cell), small) for cell in row] for row in value],
                repeatRows=1,
                colWidths=([9 * mm, 43 * mm, 14 * mm, 27 * mm, 25 * mm, 20 * mm, 36 * mm] if len(value[0]) == 7 else [110 * mm, 64 * mm]),
            )
            table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8EEF5")),
                        ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#C8D2DF")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            story.extend([table, Spacer(1, 8)])
        else:
            story.append(Paragraph(escape(value), body))

    def footer(canvas, document):
        canvas.saveState()
        canvas.setFont(regular, 8)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.drawString(18 * mm, 10 * mm, f"SolutionForge AI | {status_label(data)}")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {document.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()


def render_xlsx(data: dict) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Bill of Materials"
    sheet.append([label for _, label in BOM_COLUMNS])
    for item in data["bom"]["items"]:
        sheet.append([safe_cell(item.get(key)) for key, _ in BOM_COLUMNS])
    costs = workbook.create_sheet("Cost Summary")
    summary = data["bom"]["summary"]
    costs.append(["Cost", "Required", "Optional", "Currency"])
    for code, group in currency_groups(summary):
        for key, label in TOTAL_LABELS.items():
            if key not in group["totals"]:
                continue
            costs.append([
                label,
                group["totals"][key] if group["totals"][key] is not None else "Quotation required",
                group["optional_totals"][key] if group["optional_totals"][key] is not None else "Quotation required",
                code,
            ])
        for key, label in (("discount_amount", "Discount"), ("after_discount", "After discount"), ("vat_amount", "VAT"), ("grand_total", "Grand total")):
            costs.append([
                label,
                group.get(key) if group.get(key) is not None else "Quotation required",
                "",
                code,
            ])
    costs.append([])
    costs.append(["Estimate status", summary["status"]])
    costs.append(["Notice", summary["disclaimer"]])
    issues = workbook.create_sheet("Validation")
    issues.append(["Item", "Issue", "Severity", "Description"])
    for issue in summary["issues"]:
        issues.append([issue["item_number"], issue["code"], issue["severity"], safe_cell(issue["message"])])
    for ws in workbook.worksheets:
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions if ws is sheet else ws.dimensions
        for cell in ws[1]:
            cell.fill = PatternFill("solid", fgColor="15345B")
            cell.font = Font(color="FFFFFF", bold=True)
            cell.alignment = Alignment(wrap_text=True, vertical="center")
        for index, column in enumerate(ws.columns, 1):
            width = max((len(str(c.value)) for c in column if c.value is not None), default=10)
            ws.column_dimensions[get_column_letter(index)].width = min(max(width + 2, 12), 50)
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                if isinstance(cell.value, float):
                    cell.number_format = "#,##0.00"
    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


def render_csv(data: dict) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow([label for _, label in BOM_COLUMNS])
    for item in data["bom"]["items"]:
        writer.writerow([safe_cell(item.get(key)) if item.get(key) is not None else "" for key, _ in BOM_COLUMNS])
    return output.getvalue().encode("utf-8-sig")
