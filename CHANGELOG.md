# Changelog

## 1.3.0 (2026-12-18)

**Health insurance cards, and docling 2.159.**
- A health insurance card is recognised by what it prints (Member ID, Group Number, RxBIN,
  Payer ID and the like). The member, the dependents it lists, the member ID, the group number and
  the employer are swapped. The insurer's phones, claims addresses and pharmacy numbers are kept.
- A dependent's name the scan read poorly, beside a member's line, is swapped as a family member.
- The barcode on a licence or health card is blanked, and the report says so.
- A value only docling's reader read is painted even where a tall box of Tesseract's grazes it, and
  the first and last letters of such a line are taken whole.
- A business name stops at a wide gap: the cell beside it is not part of the name.
- Words docling's reader reads with no space between them, where they stand a column apart
  ("QUILLFEATHERSSN"), are taken as two words.
- Docling's OCR engine runs the PP-OCRv6 small models that docling 2.159 uses (RapidOCR 3.10),
  in place of PP-OCRv5 mobile. They read names on a card the older models misread, and score
  higher on the OCR bench (90.4 against 89.2), about 30% slower. The page grows from about 34 MB
  to 55 MB. The companion pins docling 2.159.1.

## 1.2.0 (2026-12-10)

**Scans and handwriting.**
- Handwriting is found by its column header (Name, Phone #) and redrawn in a handwriting face.
- Cursive signatures above a printed name are erased whole and signed again with the stand-in name.
- Names beside a title ("Name, Secretary of State"), businesses with a comma before the form
  (Inc., LLC), hyphenated surnames, and registry numbers (SR#, Authentication, file numbers) are found.
- Painted words keep the page's word gaps and letter spacing; letter-by-letter PDF text gets exact spacing.
- A stand-in that reads back one letter off is accepted for words of five or more letters.
- Drag and drop for files or folders.

Known gaps: a business name on a bold italic typewriter scan can be drawn in a different face; a
stand-in can run about 4% wider than the word it replaces.

## 1.1.0 (2026-11-09)

**Excel attachments, as firms keep them.**
- A sheet or table named for the client no longer leaves a workbook Excel calls damaged: its name
  takes a form Excel allows and every formula that names it follows.
- An SSN, phone or account number typed as a number, and a birth date kept as a date, are found
  and swapped; a number cell that takes a tag is written as text.
- A link's address and hover text are swapped (they held the client's email).
- Older spreadsheets (.xls, .xlsb, .ods, .numbers) are accepted, opened by SheetJS 0.20.3 inside
  the page and returned as .xlsx.
- Restoring a workbook puts the client's name back in its sheet names too.

## 1.0.0 (2026-11-09)

The first open-source release, under AGPL-3.0-only.

**Folder swap.** A client folder comes back with every person replaced by a realistic stand-in:
PDFs, Office files, text, zip archives, scans, photos and ID cards, every file checked before it
is written.

**Text swap for an AI chat.**
- Paste a client email or note: names, SSNs, EINs, addresses, phones, emails, accounts, card
  numbers and birth dates become tags such as `[PERSON-1]`; one value keeps one tag in every paste.
- Attach PDF, Word, Excel, PowerPoint and text files, scans and photos: each comes back swapped
  with the message's tags, its layout kept, read back before it is offered.
- Restore the AI's answer, typed or as a file, inside the page.
- Import the firm's client list, so every client is known by name.
- Save the key locked with a passphrase (AES-256-GCM); forget it, and everything with it, in one
  click.
- Check it yourself: a live count of every request the page makes (none) and a button that shows
  the browser refusing one.

**Companion.** `companion/swap_attachments.py` swaps attachments on the firm's computer with
docling, LibreOffice, python-docx, python-pptx and openpyxl, by the page's own rules.

**Proof.** A benchmark of 600 invented tax documents (names 99.5%, 100% with a client list; every
other kind 100%; no word wrongly hidden), an end-to-end test of the page in Chromium, and CI that
fails on any drop and rebuilds the page byte for byte.
