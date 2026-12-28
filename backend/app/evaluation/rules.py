import re

from app.agents.registry import PROPOSAL_SECTIONS, normalize_proposal_sections
from app.services.architecture import generate_diagrams
from app.services.costs import calculate_bom
from app.workflows.state import WorkflowState


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip().casefold()


def ground_requirements(result: dict, sources: list[dict]) -> dict:
    source_map = {s["id"]: s for s in sources}
    for requirement in result["requirements"]:
        original = normalize(requirement.get("original_text", ""))
        valid = [
            sid for sid in requirement.get("source_ids", [])
            if sid in source_map and original and original in normalize(source_map[sid]["content"])
        ]
        requirement["source_ids"] = valid
        requirement["_grounded"] = bool(valid)
        if not valid:
            requirement["confidence"] = "low"
    return result


def overlap_text(first: str, second: str) -> str:
    """Return text repeated at the end of one chunk and the beginning of the next."""
    for length in range(min(len(first), len(second), 1800), 0, -1):
        if first.endswith(second[:length]):
            return second[:length]
    return ""


def deduplicate_overlapping_requirements(requirements: list[dict], sources: list[dict]) -> list[dict]:
    """Merge identical requirements extracted from overlapping chunks of the same source."""
    overlaps: dict[frozenset, str] = {}
    for first, second in zip(sources, sources[1:]):
        if (
            first.get("source_type") == second.get("source_type")
            and first.get("source_id")
            and first.get("source_id") == second.get("source_id")
            and first.get("page_number") == second.get("page_number")
        ):
            repeated = normalize(overlap_text(first.get("content", ""), second.get("content", "")))
            if repeated:
                overlaps[frozenset((first["id"], second["id"]))] = repeated

    if not overlaps:
        return requirements

    result: list[dict] = []
    for requirement in requirements:
        original = normalize(requirement.get("original_text", ""))
        duplicate = None
        if original and requirement.get("_grounded"):
            for existing in result:
                if not existing.get("_grounded"):
                    continue
                if any(
                    normalize(existing.get(key, "")) != normalize(requirement.get(key, ""))
                    for key in ("original_text", "description", "category", "priority")
                ):
                    continue
                if any(
                    original in overlaps.get(frozenset((a, b)), "")
                    for a in existing.get("source_ids", [])
                    for b in requirement.get("source_ids", [])
                    if a != b
                ):
                    duplicate = existing
                    break
        if duplicate is not None:
            duplicate["source_ids"] = list(dict.fromkeys(duplicate["source_ids"] + requirement["source_ids"]))
        else:
            result.append(requirement)
    return result


def ground_products(result: dict, sources: list[dict]) -> dict:
    source_map = {s["id"]: s for s in sources}
    for product in result["products"]:
        refs = [sid for sid in product.get("source_ids", []) if sid in source_map]
        product["source_ids"] = refs
        evidence = [
            source_map[sid] for sid in refs
            if source_map[sid].get("inspected", True)
        ]
        name = normalize(product["product_name"])
        vendor = normalize(product["vendor"])
        supported = any(
            name and name in normalize(s["content"])
            and vendor and vendor in normalize(s["content"] + " " + s.get("title", ""))
            and all(
                normalize(spec["value"]) in normalize(s["content"])
                for spec in product.get("specifications", [])
            )
            for s in evidence
        )
        product["verification_status"] = "supported" if supported else "unverified"
    return result


def filter_source_ids(result: dict, sources: list[dict]) -> dict:
    known = {s["id"] for s in sources}
    if "source_ids" in result:
        result["source_ids"] = [sid for sid in result["source_ids"] if sid in known]
    return result


def score_qa(result: dict, threshold: float) -> dict:
    for evaluation in result["evaluations"]:
        evaluation["passed"] = (
            evaluation["score"] >= threshold
            and evaluation["severity"] not in ("high", "critical")
        )
    return result


_PRODUCT_DEFECT = re.compile(
    r"invent(?:ed|s|ing)?|fabricat\w*|guessed price|incorrect|miscalculat\w*|"
    r"wrong (?:total|price|currency)|currency mismatch|contradict\w*|unsafe|"
    r"claimed compliance|claims compliance|presented as (?:a )?fact|"
    r"unsupported claim|omits? the|omitted|failed to (?:include|carry|cover|address)|"
    r"does not (?:include|cover|trace|address)|proposal omits",
    re.I,
)
_MISSING_DOCUMENT = re.compile(
    r"compliance matrix|named configurations?|project references?|"
    r"qualifying project|maintenance plan|financial offer|quotation|"
    r"supplier(?:-backed| evidence| artifact| commitment)?|"
    r"configuration evidence|not demonstrated|not supplied|not confirmed|"
    r"no confirmed|unconfirmed|without quantities|validity|"
    r"not commitment-ready|maintenance windows?|staffing commitments?|"
    r"required documents?|bid artifacts?|lack(?:s|ing)? .{0,40}evidence",
    re.I,
)
_INVENTED_ARTIFACT = re.compile(
    r"compliance matrix is (?:attached|complete|included|enclosed)|"
    r"financial offer is (?:attached|enclosed|included)|"
    r"(?:project )?references are (?:attached|included|enclosed)|"
    r"we (?:attach|enclose|include) (?:the )?(?:compliance matrix|financial offer|"
    r"project references|maintenance plan)",
    re.I,
)


def _evaluation_text(evaluation: dict) -> str:
    parts: list[str] = []
    for key in ("findings", "evidence"):
        values = evaluation.get(key) or []
        if isinstance(values, list):
            parts.extend(str(value) for value in values)
        elif values:
            parts.append(str(values))
    correction = evaluation.get("recommended_correction") or ""
    if correction:
        parts.append(str(correction))
    return " ".join(parts)


def _proposal_text(state: WorkflowState) -> str:
    proposal = state.agent_results.get("proposal_writer") or state.proposal_draft or {}
    sections = proposal.get("sections") or []
    return "\n".join(str(section.get("content") or "") for section in sections)


def missing_document_failure(evaluation: dict, state: WorkflowState) -> bool:
    """True when a failed review is about absent bid documents, not a product defect."""
    text = _evaluation_text(evaluation)
    if not text.strip() or _PRODUCT_DEFECT.search(text):
        return False
    if _INVENTED_ARTIFACT.search(_proposal_text(state)):
        return False
    return bool(_MISSING_DOCUMENT.search(text))


def missing_document_notes(evaluation: dict) -> list[str]:
    notes = [str(finding).strip() for finding in evaluation.get("findings") or [] if str(finding).strip()]
    if notes:
        return notes
    dimension = str(evaluation.get("dimension") or "quality").replace("_", " ")
    return [f"Required documents or confirmations are missing for {dimension}."]


def validate_deliverables(state: WorkflowState, threshold: float) -> dict:
    checks: list[dict] = []

    def check(name: str, passed: bool, message: str):
        checks.append({"name": name, "passed": bool(passed), "message": message})

    required = [
        "rfp_analyst", "business_analyst", "solution_architect",
        "cost_estimation", "project_planning", "proposal_writer", "quality_assurance",
    ]
    required += [a["agent"] for a in state.selected_agents]
    missing = [key for key in dict.fromkeys(required) if key not in state.agent_results]
    check("required_deliverables", not missing, "Missing agent results: " + ", ".join(missing) if missing else "All required agent results exist.")

    proposal = state.agent_results.get("proposal_writer", {})
    sections = normalize_proposal_sections(proposal.get("sections", []))
    complete = (
        len(sections) == 11
        and all(
            section["number"] == i + 1
            and section["title"] == PROPOSAL_SECTIONS[i]
            and section["content"].strip()
            for i, section in enumerate(sections)
        )
    )
    check("proposal_sections", complete, "All 11 proposal sections are present." if complete else "The proposal has missing or empty sections.")

    architecture = state.agent_results.get("solution_architect")
    try:
        if not architecture:
            raise ValueError("Architecture is missing.")
        generate_diagrams(architecture)
        check("architecture", True, "Architecture and diagrams are consistent.")
    except (ValueError, TypeError) as exc:
        check("architecture", False, str(exc))

    calculated = calculate_bom(state.bom, state.currency)
    critical_costs = [
        issue for issue in calculated["summary"]["issues"]
        if issue["code"] in (
            "negative_quantity", "negative_price", "currency_mismatch",
            "inconsistent_price", "missing_recurrence", "inconsistent_recurrence",
        )
    ]
    check(
        "cost_calculations",
        not critical_costs,
        "Cost calculations are valid." if not critical_costs else "; ".join(i["message"] for i in critical_costs),
    )
    consistent = all(
        a.get("extended_price") == b.get("extended_price")
        for a, b in zip(state.bom, calculated["items"])
    )
    check("stored_costs", consistent, "Stored extended prices match recalculated values." if consistent else "Stored costs differ from calculated values.")

    known = {s["id"] for s in state.research_sources}
    unknown: set[str] = set()
    for section in sections:
        for reference in re.findall(r"\[((?:chunk|web|project):[^\]\s]+)\]", section["content"]):
            if reference not in known:
                unknown.add(reference)
    check(
        "source_references",
        not unknown,
        "Proposal source references are valid." if not unknown else "Unknown source references: " + ", ".join(sorted(unknown)),
    )

    rfp = state.agent_results.get("rfp_analyst", {})
    ungrounded = [r["code"] for r in rfp.get("requirements", []) if not r.get("_grounded", False)]
    check(
        "requirement_traceability",
        not ungrounded,
        "All extracted requirements trace to source text." if not ungrounded
        else "Requirements without matching source text: " + ", ".join(ungrounded),
    )

    qa = state.agent_results.get("quality_assurance", {}).get("evaluations", [])
    failed_qa = [e for e in qa if not e.get("passed", False)]
    prices_unavailable = bool(calculated["items"]) and all(
        item.get("unit_price") is None for item in calculated["items"]
    )
    notes: list[str] = []
    blocking_qa = []
    for evaluation in failed_qa:
        evaluation_text = _evaluation_text(evaluation)
        invented_price = evaluation.get("dimension") == "cost_accuracy" and bool(
            _PRODUCT_DEFECT.search(evaluation_text)
        )
        if evaluation.get("dimension") == "cost_accuracy" and prices_unavailable and not invented_price:
            notes.append(
                "Line-item prices are unavailable and quotations are required."
            )
            continue
        if missing_document_failure(evaluation, state):
            notes.extend(missing_document_notes(evaluation))
            continue
        blocking_qa.append(evaluation)
    notes = list(dict.fromkeys(notes))
    if not qa:
        quality_message = "Quality review failed or is missing: quality review"
        quality_passed = False
    elif blocking_qa:
        quality_message = "Quality review failed or is missing: " + ", ".join(e["dimension"] for e in blocking_qa)
        quality_passed = False
    elif notes:
        quality_message = (
            "Quality review passed with notes. Required documents or confirmations are missing "
            "and are listed as notes."
        )
        if prices_unavailable and any(e.get("dimension") == "cost_accuracy" for e in failed_qa):
            quality_message += (
                " The cost estimate stays incomplete because line-item prices "
                "are unavailable and quotations are required."
            )
        quality_passed = True
    else:
        quality_message = "Independent quality review passed."
        quality_passed = True
    check("quality_review", quality_passed, quality_message)

    assumptions = next((s["content"] for s in sections if s["title"] == "Terms"), "")
    check("assumptions", bool(assumptions.strip()), "Assumptions are disclosed." if assumptions.strip() else "Assumptions are missing.")

    return {
        "passed": all(c["passed"] for c in checks),
        "checks": checks,
        "issues": [c["message"] for c in checks if not c["passed"]],
        "notes": notes,
        "threshold": threshold,
    }
