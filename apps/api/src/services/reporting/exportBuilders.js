import { deflateRawSync } from 'node:zlib';

/**
 * IEEE 802.3 CRC32 lookup table for ZIP archive entries.
 */
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
    }
    return table;
})();

export function crc32(buffer) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer ?? ''), 'utf8');
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
        crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function normalizeColumnsAndRows(columns, rows) {
    const rowList = Array.isArray(rows) ? rows : [];
    let colList = Array.isArray(columns) ? columns : [];

    if (colList.length === 0 && rowList.length > 0 && rowList[0] && typeof rowList[0] === 'object' && !Array.isArray(rowList[0])) {
        colList = Object.keys(rowList[0]);
    }

    const normalizedCols = colList.map((col, idx) => {
        if (typeof col === 'string') {
            return { key: col, label: col, index: idx };
        }
        return {
            key: String(col?.key ?? col?.label ?? idx),
            label: String(col?.label ?? col?.key ?? `Column ${idx + 1}`),
            index: idx
        };
    });

    const normalizedRows = rowList.map((row) => {
        if (Array.isArray(row)) {
            return normalizedCols.map((col) => row[col.index]);
        }
        if (row && typeof row === 'object') {
            return normalizedCols.map((col) => (col.key in row ? row[col.key] : row[col.label]));
        }
        return normalizedCols.map((_, idx) => (idx === 0 ? row : ''));
    });

    return { columns: normalizedCols, rows: normalizedRows };
}

function formatCellRaw(value) {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) {
        return Number.isFinite(value.getTime()) ? value.toISOString() : '';
    }
    if (Array.isArray(value)) {
        return value.map((item) => formatCellRaw(item)).join(', ');
    }
    if (typeof value === 'object') {
        return JSON.stringify(value);
    }
    return String(value);
}

/**
 * Escapes a single CSV cell per RFC 4180 with spreadsheet formula-injection protection.
 * Prefixes leading =, +, -, @, \t, \r (and leading spaces before formula operators) with "'".
 */
export function csvCell(value) {
    const text = formatCellRaw(value);
    const safe = (/^[=+@\-\t\r]/.test(text) || /^ +[=+@\-]/.test(text))
        ? `'${text}`
        : text;
    return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Builds a UTF-8 BOM CSV Buffer compliant with RFC 4180 and formula-injection safe.
 * @param {Array<string|{key: string, label: string}>} columns
 * @param {Array<Array|object>} rows
 * @returns {Buffer}
 */
export function buildCsvBuffer(columns, rows) {
    const { columns: cols, rows: normalizedRows } = normalizeColumnsAndRows(columns, rows);
    const lines = [];

    if (cols.length > 0) {
        lines.push(cols.map((col) => csvCell(col.label)).join(','));
    }

    for (const row of normalizedRows) {
        lines.push(row.map((cell) => csvCell(cell)).join(','));
    }

    const csvBody = `${lines.join('\r\n')}\r\n`;
    return Buffer.from(`\uFEFF${csvBody}`, 'utf8');
}

function stripInvalidXmlChars(text) {
    let out = '';
    for (let i = 0; i < text.length; i += 1) {
        const code = text.charCodeAt(i);
        if (
            code === 0x09 ||
            code === 0x0a ||
            code === 0x0d ||
            (code >= 0x20 && code <= 0xd7ff) ||
            (code >= 0xe000 && code <= 0xfffd)
        ) {
            out += text[i];
        }
    }
    return out;
}

export function escapeXml(value) {
    return stripInvalidXmlChars(String(value ?? ''))
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name) {
    const cleaned = stripInvalidXmlChars(String(name || 'Report'))
        .replace(/[\\/?*[\]:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 31);
    return cleaned || 'Report';
}

function colLetter(index) {
    let n = index + 1;
    let letters = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        letters = String.fromCharCode(65 + rem) + letters;
        n = Math.floor((n - 1) / 26);
    }
    return letters;
}

function buildWorksheetXml(columns, rows) {
    const colCount = Math.max(1, columns.length);
    const totalRows = 1 + rows.length;
    const lastCellRef = `${colLetter(colCount - 1)}${totalRows}`;

    const colWidths = columns.map((col, cIdx) => {
        const headerLen = String(col.label ?? '').length;
        const maxCellLen = rows.slice(0, 100).reduce((max, row) => {
            const len = formatCellRaw(row[cIdx]).length;
            return Math.max(max, len);
        }, 0);
        return Math.min(55, Math.max(12, Math.max(headerLen, maxCellLen) + 4));
    });

    const colsXml = colWidths.length
        ? `<cols>${colWidths.map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
        : '';

    const rowXmlParts = [];

    // Bold styled header row (row 1, style s="1")
    const headerCells = columns.map((col, cIdx) => {
        const ref = `${colLetter(cIdx)}1`;
        return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${escapeXml(col.label)}</t></is></c>`;
    });
    rowXmlParts.push(`<row r="1" ht="22" customHeight="1">${headerCells.join('')}</row>`);

    // Data rows (style s="0")
    for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
        const excelRowNum = rIdx + 2;
        const row = rows[rIdx];
        const cellParts = columns.map((_, cIdx) => {
            const ref = `${colLetter(cIdx)}${excelRowNum}`;
            const raw = row[cIdx];
            if (typeof raw === 'number' && Number.isFinite(raw)) {
                return `<c r="${ref}" s="0" t="n"><v>${raw}</v></c>`;
            }
            const text = formatCellRaw(raw);
            return `<c r="${ref}" s="0" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
        });
        rowXmlParts.push(`<row r="${excelRowNum}">${cellParts.join('')}</row>`);
    }

    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        `<dimension ref="A1:${lastCellRef}"/>`,
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
        '<sheetFormatPr defaultRowHeight="18"/>',
        colsXml,
        `<sheetData>${rowXmlParts.join('')}</sheetData>`,
        '</worksheet>'
    ].join('');
}

function buildZipBuffer(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    // Deterministic DOS timestamp (2026-01-01 00:00:00)
    const dosTime = 0x0000;
    const dosDate = 0x5c21;
    const utf8Flag = 0x0800;

    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8');
        const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
        const crc = crc32(dataBuf);
        const compressed = deflateRawSync(dataBuf);

        // Local file header (30 bytes + filename)
        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0);
        localHeader.writeUInt16LE(20, 4); // version needed: 2.0
        localHeader.writeUInt16LE(utf8Flag, 6);
        localHeader.writeUInt16LE(8, 8); // method 8 = DEFLATE
        localHeader.writeUInt16LE(dosTime, 10);
        localHeader.writeUInt16LE(dosDate, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(dataBuf.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localParts.push(localHeader, nameBuf, compressed);

        // Central directory header (46 bytes + filename)
        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0);
        centralHeader.writeUInt16LE(20, 4); // version made by
        centralHeader.writeUInt16LE(20, 6); // version needed
        centralHeader.writeUInt16LE(utf8Flag, 8);
        centralHeader.writeUInt16LE(8, 10); // method 8 = DEFLATE
        centralHeader.writeUInt16LE(dosTime, 12);
        centralHeader.writeUInt16LE(dosDate, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(dataBuf.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30); // extra length
        centralHeader.writeUInt16LE(0, 32); // comment length
        centralHeader.writeUInt16LE(0, 34); // disk start
        centralHeader.writeUInt16LE(0, 36); // internal attrs
        centralHeader.writeUInt32LE(0, 38); // external attrs
        centralHeader.writeUInt32LE(offset, 42); // relative local header offset

        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressed.length;
    }

    const centralDirBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDirBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

/**
 * Builds a valid OOXML (.xlsx) spreadsheet Buffer using built-in node:zlib and CRC32.
 * Includes bold header styling, XML escaping, and all required OOXML parts.
 * @param {string} sheetName
 * @param {Array<string|{key: string, label: string}>} columns
 * @param {Array<Array|object>} rows
 * @returns {Buffer}
 */
export function buildXlsxBuffer(sheetName, columns, rows) {
    const safeSheetName = sanitizeSheetName(sheetName);
    const { columns: cols, rows: normalizedRows } = normalizeColumnsAndRows(columns, rows);
    const effectiveCols = cols.length > 0 ? cols : [{ key: 'value', label: 'Value', index: 0 }];

    const contentTypesXml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
        '</Types>'
    ].join('');

    const rootRelsXml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
        '</Relationships>'
    ].join('');

    const workbookXml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>`,
        '</workbook>'
    ].join('');

    const workbookRelsXml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
        '</Relationships>'
    ].join('');

    const stylesXml = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<fonts count="2">',
        '<font><sz val="11"/><color rgb="FF16232E"/><name val="Calibri"/></font>',
        '<font><b/><sz val="11"/><color rgb="FF16232E"/><name val="Calibri"/></font>',
        '</fonts>',
        '<fills count="3">',
        '<fill><patternFill patternType="none"/></fill>',
        '<fill><patternFill patternType="gray125"/></fill>',
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE4EFEC"/><bgColor indexed="64"/></patternFill></fill>',
        '</fills>',
        '<borders count="2">',
        '<border><left/><right/><top/><bottom/><diagonal/></border>',
        '<border><left style="thin"><color rgb="FFDCE6E2"/></left><right style="thin"><color rgb="FFDCE6E2"/></right><top style="thin"><color rgb="FFDCE6E2"/></top><bottom style="thin"><color rgb="FFDCE6E2"/></bottom><diagonal/></border>',
        '</borders>',
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
        '<cellXfs count="2">',
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>',
        '</cellXfs>',
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
        '</styleSheet>'
    ].join('');

    const sheetXml = buildWorksheetXml(effectiveCols, normalizedRows);

    return buildZipBuffer([
        { name: '[Content_Types].xml', data: contentTypesXml },
        { name: '_rels/.rels', data: rootRelsXml },
        { name: 'xl/workbook.xml', data: workbookXml },
        { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
        { name: 'xl/styles.xml', data: stylesXml },
        { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
    ]);
}
