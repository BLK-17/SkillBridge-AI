import { PDFParse } from 'pdf-parse';

export function validatePdfUpload(req, res, next) {
    if (req.file && req.file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return res.status(400).json({ error: 'The uploaded file is not a PDF document.' });
    }
    next();
}

export async function extractPdfText(buffer) {
    const parser = new PDFParse({ data: buffer });
    try {
        return String((await parser.getText())?.text || '');
    } finally {
        await parser.destroy();
    }
}
