from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from pathlib import PurePosixPath
from zipfile import BadZipFile, ZipFile

from fastapi import HTTPException
from starlette.datastructures import UploadFile


MAX_ATTACHMENT_COUNT = 4
MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024
MAX_TOTAL_ATTACHMENT_SIZE = 20 * 1024 * 1024
MAX_EXPANDED_OFFICE_SIZE = 40 * 1024 * 1024
MAX_EXTRACTED_TEXT_LENGTH = 200_000
MAX_SPREADSHEET_CELLS = 50_000
MAX_IMAGE_PIXELS = 40_000_000

SUPPORTED_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".webp", ".bmp",
    ".pdf", ".doc", ".docx", ".txt", ".csv", ".xls", ".xlsx",
}


@dataclass(frozen=True)
class ProcessedAttachment:
    name: str
    mime_type: str
    data: bytes
    text: str | None = None

    @property
    def needs_inline_data(self) -> bool:
        return self.mime_type.startswith("image/") or self.mime_type == "application/pdf"


def _safe_filename(filename: str) -> str:
    clean_name = PurePosixPath(filename.replace("\\", "/")).name
    clean_name = "".join(
        character for character in clean_name
        if character.isprintable() and character not in "\r\n"
    )
    return clean_name[:255] or "attachment"


def _validate_zip(data: bytes, required_path: str, filename: str) -> None:
    try:
        with ZipFile(BytesIO(data)) as archive:
            names = archive.namelist()
            expanded_size = sum(item.file_size for item in archive.infolist())
    except BadZipFile as exc:
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is corrupt or is not a valid Office document.",
        ) from exc

    if required_path not in names:
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is not a valid Office document.",
        )
    if expanded_size > MAX_EXPANDED_OFFICE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"{filename} expands beyond the supported document size.",
        )


def _read_docx(data: bytes, filename: str) -> str:
    _validate_zip(data, "word/document.xml", filename)
    try:
        from docx import Document

        document = Document(BytesIO(data))
        sections = [paragraph.text for paragraph in document.paragraphs if paragraph.text]
        for table in document.tables:
            for row in table.rows:
                sections.append(" | ".join(cell.text for cell in row.cells))
    except (KeyError, ValueError, OSError, BadZipFile) as exc:
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is corrupt or is not a valid DOCX document.",
        ) from exc
    return "\n".join(sections)


def _read_xlsx(data: bytes, filename: str) -> str:
    _validate_zip(data, "xl/workbook.xml", filename)
    from openpyxl import load_workbook

    try:
        workbook = load_workbook(BytesIO(data), read_only=True, data_only=True)
    except (KeyError, ValueError, OSError, BadZipFile) as exc:
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is corrupt or is not a valid XLSX spreadsheet.",
        ) from exc
    rows = []
    cell_count = 0
    character_count = 0
    try:
        for worksheet in workbook.worksheets:
            rows.append(f"Sheet: {worksheet.title}")
            character_count += len(rows[-1])
            for row in worksheet.iter_rows(values_only=True):
                values = [str(value) for value in row if value is not None]
                cell_count += len(row)
                if cell_count > MAX_SPREADSHEET_CELLS:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{filename} contains too many spreadsheet cells to process.",
                    )
                if values:
                    row_text = " | ".join(values)
                    rows.append(row_text)
                    character_count += len(row_text)
                if character_count > MAX_EXTRACTED_TEXT_LENGTH:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{filename} contains too much text to process.",
                    )
    finally:
        workbook.close()
    return "\n".join(rows)


def _read_xls(data: bytes, filename: str) -> str:
    if not data.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is corrupt or is not a valid Excel file.",
        )

    import xlrd
    from xlrd.biffh import XLRDError

    try:
        workbook = xlrd.open_workbook(file_contents=data, on_demand=True)
    except (XLRDError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=422,
            detail=f"{filename} is corrupt or is not a valid XLS spreadsheet.",
        ) from exc
    rows = []
    cell_count = 0
    character_count = 0
    try:
        for worksheet in workbook.sheets():
            rows.append(f"Sheet: {worksheet.name}")
            character_count += len(rows[-1])
            for row_index in range(worksheet.nrows):
                row = worksheet.row_values(row_index)
                cell_count += len(row)
                if cell_count > MAX_SPREADSHEET_CELLS:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{filename} contains too many spreadsheet cells to process.",
                    )
                values = [str(value) for value in row if value not in ("", None)]
                if values:
                    row_text = " | ".join(values)
                    rows.append(row_text)
                    character_count += len(row_text)
                if character_count > MAX_EXTRACTED_TEXT_LENGTH:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{filename} contains too much text to process.",
                    )
    finally:
        workbook.release_resources()
    return "\n".join(rows)


def process_attachment(filename: str, data: bytes) -> ProcessedAttachment:
    safe_name = _safe_filename(filename)
    extension = PurePosixPath(safe_name.lower()).suffix

    if not data:
        raise HTTPException(status_code=422, detail=f"{safe_name} is empty.")
    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"{safe_name} has an unsupported file type.",
        )
    if extension == ".doc":
        raise HTTPException(
            status_code=415,
            detail=f"{safe_name} uses the legacy .doc format. Save it as .docx or PDF and try again.",
        )

    image_types = {
        ".png": ("image/png", data.startswith(b"\x89PNG\r\n\x1a\n")),
        ".jpg": ("image/jpeg", data.startswith(b"\xff\xd8\xff")),
        ".jpeg": ("image/jpeg", data.startswith(b"\xff\xd8\xff")),
        ".webp": ("image/webp", data.startswith(b"RIFF") and data[8:12] == b"WEBP"),
        ".bmp": ("image/bmp", data.startswith(b"BM")),
    }
    if extension in image_types:
        mime_type, valid = image_types[extension]
        if not valid:
            raise HTTPException(
                status_code=422,
                detail=f"{safe_name} is not a valid {extension[1:].upper()} image.",
            )
        from PIL import Image, UnidentifiedImageError

        try:
            with Image.open(BytesIO(data)) as image:
                expected_format = {
                    "image/png": "PNG",
                    "image/jpeg": "JPEG",
                    "image/webp": "WEBP",
                    "image/bmp": "BMP",
                }[mime_type]
                if image.format != expected_format:
                    raise ValueError("Image format does not match the file extension.")
                if image.width * image.height > MAX_IMAGE_PIXELS:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{safe_name} has too many pixels to process.",
                    )
                image.verify()
        except HTTPException:
            raise
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
            raise HTTPException(
                status_code=422,
                detail=f"{safe_name} is corrupt or is not a valid image.",
            ) from exc
        return ProcessedAttachment(safe_name, mime_type, data)

    if extension == ".pdf":
        if not data.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=422,
                detail=f"{safe_name} is not a valid PDF document.",
            )
        return ProcessedAttachment(safe_name, "application/pdf", data)

    if extension in (".txt", ".csv"):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=422,
                detail=f"{safe_name} must contain readable UTF-8 text.",
            ) from exc
        if not text.strip():
            raise HTTPException(status_code=422, detail=f"{safe_name} contains no readable text.")
        if len(text) > MAX_EXTRACTED_TEXT_LENGTH:
            raise HTTPException(
                status_code=413,
                detail=f"{safe_name} contains too much text to process.",
            )
        mime_type = "text/csv" if extension == ".csv" else "text/plain"
        return ProcessedAttachment(safe_name, mime_type, data, text)

    if extension == ".docx":
        text = _read_docx(data, safe_name)
        if not text.strip():
            raise HTTPException(status_code=422, detail=f"{safe_name} contains no readable text.")
        return ProcessedAttachment(safe_name, "text/plain", data, text)

    if extension == ".xlsx":
        text = _read_xlsx(data, safe_name)
        if not text.strip():
            raise HTTPException(status_code=422, detail=f"{safe_name} contains no readable text.")
        return ProcessedAttachment(
            safe_name,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            data,
            text,
        )

    if extension == ".xls":
        text = _read_xls(data, safe_name)
        if not text.strip():
            raise HTTPException(status_code=422, detail=f"{safe_name} contains no readable text.")
        return ProcessedAttachment(
            safe_name,
            "application/vnd.ms-excel",
            data,
            text,
        )

    raise HTTPException(status_code=415, detail=f"{safe_name} has an unsupported file type.")


async def process_uploads(uploads: list[UploadFile]) -> list[ProcessedAttachment]:
    if not uploads:
        return []
    if len(uploads) > MAX_ATTACHMENT_COUNT:
        raise HTTPException(
            status_code=413,
            detail=f"Choose no more than {MAX_ATTACHMENT_COUNT} attachments.",
        )

    processed = []
    total_size = 0
    try:
        for upload in uploads:
            filename = _safe_filename(upload.filename or "attachment")
            data = await upload.read(MAX_ATTACHMENT_SIZE + 1)
            if len(data) > MAX_ATTACHMENT_SIZE:
                raise HTTPException(
                    status_code=413,
                    detail=f"{filename} is larger than the 10 MB limit.",
                )
            total_size += len(data)
            if total_size > MAX_TOTAL_ATTACHMENT_SIZE:
                raise HTTPException(
                    status_code=413,
                    detail="Attachments must total 20 MB or less.",
                )
            processed.append(process_attachment(filename, data))
    finally:
        for upload in uploads:
            await upload.close()

    return processed
