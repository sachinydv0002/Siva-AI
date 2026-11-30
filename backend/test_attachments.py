import unittest
from io import BytesIO

from fastapi import HTTPException
from PIL import Image

from backend.app.attachment_service import process_attachment


class AttachmentProcessingTests(unittest.TestCase):
    def test_image_and_pdf_are_kept_as_binary_model_inputs(self):
        image_buffer = BytesIO()
        Image.new("RGB", (1, 1), color="red").save(image_buffer, format="PNG")
        image = process_attachment("photo.png", image_buffer.getvalue())
        pdf = process_attachment("notes.pdf", b"%PDF-1.7\nsample")

        self.assertEqual(image.mime_type, "image/png")
        self.assertTrue(image.needs_inline_data)
        self.assertEqual(pdf.mime_type, "application/pdf")
        self.assertTrue(pdf.needs_inline_data)

    def test_text_file_is_extracted_as_utf8_reference_content(self):
        attachment = process_attachment("notes.txt", b"\xef\xbb\xbfHello Siva")

        self.assertEqual(attachment.text, "Hello Siva")
        self.assertFalse(attachment.needs_inline_data)

    def test_docx_and_xlsx_are_extracted_as_reference_content(self):
        from docx import Document
        from openpyxl import Workbook

        document_buffer = BytesIO()
        document = Document()
        document.add_paragraph("Resume experience")
        document.save(document_buffer)
        document_attachment = process_attachment("resume.docx", document_buffer.getvalue())

        workbook_buffer = BytesIO()
        workbook = Workbook()
        workbook.active.append(["Question", "Answer"])
        workbook.active.append(["Python", "Use clear examples"])
        workbook.save(workbook_buffer)
        workbook_attachment = process_attachment("study.xlsx", workbook_buffer.getvalue())

        self.assertIn("Resume experience", document_attachment.text)
        self.assertIn("Use clear examples", workbook_attachment.text)
        self.assertFalse(document_attachment.needs_inline_data)
        self.assertFalse(workbook_attachment.needs_inline_data)

    def test_empty_corrupt_and_unsupported_files_are_rejected(self):
        invalid_files = (
            ("empty.txt", b"", 422),
            ("broken.pdf", b"not a pdf", 422),
            ("broken.png", b"\x89PNG\r\n\x1a\nnot an image", 422),
            ("script.exe", b"content", 415),
            ("old-document.doc", b"content", 415),
        )

        for filename, data, status_code in invalid_files:
            with self.subTest(filename=filename):
                with self.assertRaises(HTTPException) as raised:
                    process_attachment(filename, data)
                self.assertEqual(raised.exception.status_code, status_code)

    def test_binary_text_files_are_rejected(self):
        with self.assertRaises(HTTPException) as raised:
            process_attachment("notes.csv", b"\xff\xfe\x00")

        self.assertEqual(raised.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
