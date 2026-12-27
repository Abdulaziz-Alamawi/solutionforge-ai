import csv
import io
import shutil
import subprocess
import zipfile
from dataclasses import dataclass, field
from pathlib import PurePath

from app.core.config import get_settings
from app.core.errors import AppError

ALLOWED = {"pdf", "docx", "xlsx", "csv", "txt"}
MAX_PAGES = 300
MAX_CHARS = 2_000_000
MAX_ROWS = 20_000
MAX_UNPACKED = 100 * 1024 * 1024


class ExtractionError(Exception):
    pass


@dataclass
class Page:
    number: int
    label: str
    content: str = ""
    tables: list[list[list[str]]] = field(default_factory=list)
    confidence: str = "high"
    method: str = "text"


@dataclass
class Extraction:
    pages: list[Page] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    metadata: dict = field(default_factory=dict)


def safe_filename(filename: str) -> str:
    name = filename.replace("\\", "/").split("/")[-1]
    name = "".join(c for c in name if c.isprintable() and c not in '<>:"|?*').strip()
    if not name:
        raise AppError(422, "invalid_filename", "The file must have a valid name.")
    if len(name) > 200:
        suffix = PurePath(name).suffix[:10]
        name = name[: 200 - len(suffix)] + suffix
    return name


def ocr_available() -> bool:
    s = get_settings()
    return bool(s.ocr_enabled and shutil.which(s.tesseract_cmd))


def validate_file(filename: str, content: bytes) -> str:
    s = get_settings()
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED:
        raise AppError(415, "unsupported_file", "Upload a PDF, DOCX, XLSX, CSV, or TXT file.")
    if not content:
        raise AppError(422, "empty_file", "The uploaded file is empty.")
    if len(content) > s.max_upload_mb * 1024 * 1024:
        raise AppError(413, "file_too_large", f"Files must be {s.max_upload_mb} MB or smaller.")
    if ext == "pdf" and not content.startswith(b"%PDF-"):
        raise AppError(415, "invalid_file", "The file content is not a valid PDF.")
    if ext in ("docx", "xlsx"):
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                infos = archive.infolist()
                names = {i.filename for i in infos}
                required = "word/document.xml" if ext == "docx" else "xl/workbook.xml"
                if required not in names or "[Content_Types].xml" not in names:
                    raise AppError(415, "invalid_file", f"The file content is not a valid {ext.upper()} document.")
                if len(infos) > 5000 or sum(i.file_size for i in infos) > MAX_UNPACKED:
                    raise AppError(413, "file_too_large", "The document expands beyond the allowed processing size.")
                if any(n.lower().endswith("vbaproject.bin") for n in names):
                    raise AppError(415, "invalid_file", "Documents containing macros are not supported.")
                for info in infos:
                    if info.flag_bits & 0x1:
                        raise AppError(415, "encrypted_file", "Encrypted documents are not supported.")
        except zipfile.BadZipFile as exc:
            raise AppError(415, "invalid_file", f"The file content is not a valid {ext.upper()} document.") from exc
    if ext in ("csv", "txt"):
        if b"\x00" in content and not content.startswith((b"\xff\xfe", b"\xfe\xff")):
            raise AppError(415, "invalid_file", "The text file contains binary data.")
        if content.startswith((b"%PDF-", b"PK\x03\x04", b"MZ")):
            raise AppError(415, "invalid_file", "The file content does not match its extension.")
    return ext


def clean(value) -> str:
    if value is None:
        return ""
    return str(value).replace("\x00", "").strip()


def decode_text(content: bytes, warnings: list[str]) -> str:
    if content.startswith((b"\xff\xfe", b"\xfe\xff")):
        return content.decode("utf-16")
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = content.decode("cp1256")
        except UnicodeDecodeError as exc:
            raise ExtractionError("The text encoding is not supported. Save the file as UTF-8 and upload it again.") from exc
        warnings.append("The file is not UTF-8. It was decoded as Windows-1256; check the extracted text.")
        return text


def table_text(table: list[list[str]]) -> str:
    return "\n".join(" | ".join(row) for row in table)


def normalize_table(table) -> list[list[str]]:
    rows = [[clean(cell) for cell in row] for row in table]
    return [row for row in rows if any(row)]


def ocr_pdf_page(content: bytes, index: int) -> str:
    import pypdfium2 as pdfium

    pdf = pdfium.PdfDocument(content)
    try:
        page = pdf[index]
        try:
            width, height = page.get_size()
            scale = min(2.5, 3000 / max(width, height, 1))
            bitmap = page.render(scale=scale)
            image = bitmap.to_pil()
            buffer = io.BytesIO()
            image.save(buffer, format="PNG")
            bitmap.close()
        finally:
            page.close()
    finally:
        pdf.close()
    result = subprocess.run(
        [get_settings().tesseract_cmd, "stdin", "stdout"],
        input=buffer.getvalue(),
        capture_output=True,
        timeout=60,
        check=False,
    )
    if result.returncode:
        raise ExtractionError("OCR failed for this page.")
    return result.stdout.decode("utf-8", errors="replace").strip()


def extract_pdf(content: bytes, result: Extraction) -> None:
    import pdfplumber
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(content))
    if reader.is_encrypted:
        raise ExtractionError("The PDF is encrypted. Upload an unencrypted copy.")
    if len(reader.pages) > MAX_PAGES:
        raise ExtractionError(f"The PDF has more than {MAX_PAGES} pages. Split it into smaller files.")
    if reader.metadata:
        result.metadata = {
            key: clean(reader.metadata.get(raw))
            for key, raw in (("title", "/Title"), ("author", "/Author"), ("subject", "/Subject"))
            if reader.metadata.get(raw)
        }
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for index, page in enumerate(pdf.pages):
            text = clean(page.extract_text() or "")
            tables = []
            try:
                tables = [normalize_table(t) for t in page.extract_tables()]
                tables = [t for t in tables if t]
            except Exception:
                result.warnings.append(f"Page {index + 1}: table detection failed; review the extracted text.")
            item = Page(index + 1, f"Page {index + 1}", text, tables)
            if len(text) < 20:
                if ocr_available():
                    try:
                        recognized = ocr_pdf_page(content, index)
                        if recognized:
                            item.content = recognized
                            item.method = "ocr"
                            item.confidence = "medium"
                            result.warnings.append(f"Page {index + 1}: text was recognized with OCR; verify its accuracy.")
                    except Exception:
                        result.warnings.append(f"Page {index + 1}: OCR failed.")
                if len(item.content) < 20:
                    item.confidence = "low"
                    if page.images or not item.content:
                        if not ocr_available():
                            result.warnings.append(
                                f"Page {index + 1} contains little or no extractable text and may be scanned. "
                                "OCR is unavailable. Install and enable Tesseract, or upload a text-based document."
                            )
                        else:
                            result.warnings.append(f"Page {index + 1}: little or no text could be extracted.")
            result.pages.append(item)
            page.close()


def docx_blocks(container):
    """Yield paragraphs and tables, including those inside Word content controls."""
    from docx.oxml.ns import qn

    for element in container.iterchildren():
        if element.tag == qn("w:sdt"):
            content = element.find(qn("w:sdtContent"))
            if content is not None:
                yield from docx_blocks(content)
        elif element.tag == qn("w:customXml"):
            yield from docx_blocks(element)
        else:
            yield element


def docx_paragraph_text(paragraph) -> str:
    from docx.oxml.ns import qn

    def inline(container) -> str:
        parts = []
        for element in container.iterchildren():
            if element.tag in (qn("w:r"), qn("w:hyperlink")):
                parts.append(element.text)
                # Word stores text boxes inside drawing runs.
                for box in element.iter(qn("w:txbxContent")):
                    ancestors = list(box.iterancestors())
                    if any(
                        a.tag == "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
                        or a.tag == qn("w:txbxContent")
                        for a in ancestors
                    ):
                        continue
                    for block in docx_blocks(box):
                        if block.tag == qn("w:p"):
                            from docx.text.paragraph import Paragraph

                            value = docx_paragraph_text(Paragraph(block, paragraph._parent))
                            if value:
                                parts.append("\n" + value)
                        elif block.tag == qn("w:tbl"):
                            from docx.table import Table

                            rows = normalize_table(
                                [[docx_cell_text(cell) for cell in row.cells] for row in Table(block, paragraph._parent).rows]
                            )
                            if rows:
                                parts.append("\n" + table_text(rows))
            elif element.tag in (qn("w:sdtContent"), qn("w:customXml"), qn("w:smartTag"), qn("w:ins")):
                parts.append(inline(element))
            elif element.tag == qn("w:sdt"):
                content = element.find(qn("w:sdtContent"))
                if content is not None:
                    parts.append(inline(content))
            elif element.tag == qn("w:fldSimple"):
                parts.append(inline(element))
        return "".join(parts)

    return inline(paragraph._p)


def docx_cell_text(cell) -> str:
    from docx.oxml.ns import qn
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    parts = []
    for element in docx_blocks(cell._tc):
        if element.tag == qn("w:p"):
            parts.append(docx_paragraph_text(Paragraph(element, cell)))
        elif element.tag == qn("w:tbl"):
            rows = normalize_table(
                [[docx_cell_text(c) for c in row.cells] for row in Table(element, cell).rows]
            )
            if rows:
                parts.append(table_text(rows))
    return "\n".join(parts)


def extract_docx(content: bytes, result: Extraction) -> None:
    from docx import Document
    from docx.oxml.ns import qn
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    doc = Document(io.BytesIO(content))
    props = doc.core_properties
    result.metadata = {
        k: clean(getattr(props, k))
        for k in ("title", "author", "subject")
        if getattr(props, k, None)
    }
    result.metadata["pagination"] = "DOCX files do not contain fixed page numbers; content is grouped into sections."
    current = Page(1, "Section 1")
    parts: list[str] = []

    def finish():
        current.content = "\n".join(parts).strip()
        result.pages.append(current)

    for element in docx_blocks(doc.element.body):
        if element.tag == qn("w:p"):
            paragraph = Paragraph(element, doc)
            text = clean(docx_paragraph_text(paragraph))
            is_heading = bool(paragraph.style and paragraph.style.name.startswith("Heading"))
            if is_heading and (parts or current.tables):
                finish()
                current = Page(len(result.pages) + 1, text[:200] or f"Section {len(result.pages) + 1}")
                parts = []
            elif is_heading and text:
                current.label = text[:200]
            if text:
                parts.append(text)
            if element.xpath(".//w:br[@w:type='page']"):
                finish()
                current = Page(len(result.pages) + 1, f"Section {len(result.pages) + 1}")
                parts = []
        elif element.tag == qn("w:tbl"):
            table = Table(element, doc)
            rows = normalize_table([[docx_cell_text(cell) for cell in row.cells] for row in table.rows])
            if rows:
                current.tables.append(rows)
                parts.append(table_text(rows))
    finish()
    headers: list[str] = []
    for section in doc.sections:
        for part in (section.header, section.footer):
                for element in docx_blocks(part._element):
                    if element.tag == qn("w:p"):
                        text = clean(docx_paragraph_text(Paragraph(element, part)))
                    elif element.tag == qn("w:tbl"):
                        text = table_text(normalize_table(
                            [[docx_cell_text(cell) for cell in row.cells] for row in Table(element, part).rows]
                        ))
                    else:
                        continue
                    if text and text not in headers:
                        headers.append(text)
    if headers:
        result.pages.append(Page(len(result.pages) + 1, "Headers and footers", "\n".join(headers)))
    result.pages = [p for p in result.pages if p.content or p.tables]
    for i, page in enumerate(result.pages, 1):
        page.number = i
    if doc.inline_shapes:
        result.warnings.append("The document contains embedded images. Text inside those images was not extracted.")


def add_rows(result: Extraction, name: str, rows, start_warning: str = "") -> None:
    batch: list[list[str]] = []
    header: list[str] | None = None
    first = 1
    count = 0

    def flush(last: int):
        if not batch:
            return
        table = ([header] if header is not None and first > 1 else []) + batch
        result.pages.append(
            Page(len(result.pages) + 1, f"{name} — rows {first}–{last}", table_text(table), [table])
        )

    last = 0
    for row_number, row in enumerate(rows, 1):
        values = [clean(v) for v in row]
        if not any(values):
            continue
        count += 1
        if count > MAX_ROWS:
            raise ExtractionError(f"The spreadsheet exceeds {MAX_ROWS} rows. Split it into smaller files.")
        if header is None:
            header = values
        if not batch:
            first = row_number
        batch.append(values)
        last = row_number
        if len(batch) >= 100:
            flush(last)
            batch = []
    flush(last)


def extract_xlsx(content: bytes, result: Extraction) -> None:
    from openpyxl import load_workbook

    workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    formulas = load_workbook(io.BytesIO(content), read_only=True, data_only=False)
    try:
        result.metadata = {"sheets": list(workbook.sheetnames)}
        total = 0
        for sheet in workbook.worksheets:
            formula_sheet = formulas[sheet.title]
            rows = []
            for values, original in zip(sheet.iter_rows(values_only=True), formula_sheet.iter_rows(values_only=True)):
                merged = []
                for idx in range(max(len(values), len(original))):
                    value = values[idx] if idx < len(values) else None
                    formula = original[idx] if idx < len(original) else None
                    if value is None and isinstance(formula, str) and formula.startswith("="):
                        value = formula
                        warning = f"Sheet '{sheet.title}' contains formulas without cached values; formulas were preserved."
                        if warning not in result.warnings:
                            result.warnings.append(warning)
                    merged.append(value)
                while merged and merged[-1] is None:
                    merged.pop()
                rows.append(merged)
                total += 1
                if total > MAX_ROWS:
                    raise ExtractionError(f"The workbook exceeds {MAX_ROWS} rows. Split it into smaller files.")
            add_rows(result, sheet.title, rows)
            if sheet.sheet_state != "visible":
                result.warnings.append(f"Hidden sheet '{sheet.title}' was included in extraction.")
    finally:
        workbook.close()
        formulas.close()


def extract(content: bytes, file_type: str) -> Extraction:
    result = Extraction()
    try:
        if file_type == "pdf":
            extract_pdf(content, result)
        elif file_type == "docx":
            extract_docx(content, result)
        elif file_type == "xlsx":
            extract_xlsx(content, result)
        elif file_type == "csv":
            text = decode_text(content, result.warnings)
            try:
                dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t|")
            except csv.Error:
                dialect = csv.excel
            add_rows(result, "CSV", csv.reader(io.StringIO(text), dialect))
        elif file_type == "txt":
            text = decode_text(content, result.warnings).replace("\x00", "")
            lines = text.splitlines()
            for start in range(0, len(lines), 100):
                block = "\n".join(lines[start : start + 100]).strip()
                if block:
                    result.pages.append(
                        Page(len(result.pages) + 1, f"Lines {start + 1}–{min(start + 100, len(lines))}", block)
                    )
        else:
            raise ExtractionError("Unsupported file type.")
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError(f"The {file_type.upper()} file could not be read. It may be damaged or malformed.") from exc

    if sum(len(p.content) for p in result.pages) > MAX_CHARS:
        raise ExtractionError("The extracted document is too large. Split it into smaller files.")
    if not any(p.content.strip() or p.tables for p in result.pages):
        detail = " ".join(dict.fromkeys(result.warnings))
        raise ExtractionError(detail or "No readable content was found in the document.")
    result.warnings = list(dict.fromkeys(result.warnings))
    result.metadata.update(
        page_count=len(result.pages),
        table_count=sum(len(p.tables) for p in result.pages),
        character_count=sum(len(p.content) for p in result.pages),
    )
    return result
