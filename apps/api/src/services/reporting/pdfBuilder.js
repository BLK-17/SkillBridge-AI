/**
 * Zero-dependency deterministic PDF 1.4 generator for SkillBridge AI reports.
 * Generates multi-page A4 PDF documents with exact byte-offset cross-reference
 * tables (xref), word-wrapped paragraphs, key-value metadata summaries,
 * structured tables with page-break header repetition, and Page X of Y footers.
 */

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2; // 507 pt
const CONTENT_TOP_Y = 762;
const CONTENT_BOTTOM_Y = 64;

const COLORS = {
    ink: [22 / 255, 35 / 255, 46 / 255],
    inkSoft: [36 / 255, 55 / 255, 70 / 255],
    muted: [107 / 255, 119 / 255, 110 / 255],
    teal: [47 / 255, 111 / 255, 98 / 255],
    tealDark: [35 / 255, 85 / 255, 75 / 255],
    tealLight: [228 / 255, 239 / 255, 236 / 255],
    paper: [245 / 255, 246 / 255, 243 / 255],
    rowAlt: [250 / 255, 251 / 255, 249 / 255],
    border: [220 / 255, 230 / 255, 226 / 255],
    white: [1, 1, 1]
};

function fmtNum(n) {
    return Number(n).toFixed(3).replace(/\.?0+$/, '');
}

function rgbFill(rgb) {
    return `${fmtNum(rgb[0])} ${fmtNum(rgb[1])} ${fmtNum(rgb[2])} rg`;
}

function rgbStroke(rgb) {
    return `${fmtNum(rgb[0])} ${fmtNum(rgb[1])} ${fmtNum(rgb[2])} RG`;
}

/**
 * Normalizes arbitrary Unicode text into WinAnsi/Latin1-safe text for Type1 Helvetica.
 */
function normalizePdfText(value) {
    const raw = String(value ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/\t/g, '  ')
        .replace(/\u20B9/g, 'INR ')
        .replace(/\u2014/g, '--')
        .replace(/\u2013/g, '-')
        .replace(/\u2022/g, '*')
        .replace(/\u2192/g, '->')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2026/g, '...')
        .replace(/\u00A0/g, ' ');

    let out = '';
    for (let i = 0; i < raw.length; i += 1) {
        const code = raw.charCodeAt(i);
        if (code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
            out += raw[i];
        } else if (code > 255) {
            out += '?';
        }
    }
    return out;
}

function escapePdfLiteral(text) {
    return normalizePdfText(text)
        .replace(/\n/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
}

function estimateCharWidth(ch, fontSize, isBold) {
    let factor = 0.54;
    if ('ilIjftr.,:;\'!| '.includes(ch)) factor = 0.28;
    else if ('WM@%&mw'.includes(ch)) factor = 0.78;
    else if (ch >= 'A' && ch <= 'Z') factor = 0.65;
    else if (ch >= '0' && ch <= '9') factor = 0.55;
    return fontSize * factor * (isBold ? 1.06 : 1);
}

function estimateTextWidth(text, fontSize, isBold = false) {
    const clean = normalizePdfText(text).replace(/\n/g, ' ');
    let width = 0;
    for (let i = 0; i < clean.length; i += 1) {
        width += estimateCharWidth(clean[i], fontSize, isBold);
    }
    return width;
}

function breakLongWord(word, maxWidth, fontSize, isBold) {
    const chunks = [];
    let current = '';
    let currentWidth = 0;
    for (let i = 0; i < word.length; i += 1) {
        const ch = word[i];
        const w = estimateCharWidth(ch, fontSize, isBold);
        if (current && currentWidth + w > maxWidth) {
            chunks.push(current);
            current = ch;
            currentWidth = w;
        } else {
            current += ch;
            currentWidth += w;
        }
    }
    if (current) chunks.push(current);
    return chunks.length ? chunks : [''];
}

function wrapLines(text, maxWidth, fontSize, isBold = false) {
    const normalized = normalizePdfText(text);
    const paragraphs = normalized.split('\n');
    const lines = [];
    const spaceWidth = estimateCharWidth(' ', fontSize, isBold);

    for (const para of paragraphs) {
        const trimmed = para.trim();
        if (!trimmed) {
            lines.push('');
            continue;
        }
        const words = trimmed.split(/\s+/);
        let line = '';
        let lineWidth = 0;

        for (const word of words) {
            const wordWidth = estimateTextWidth(word, fontSize, isBold);
            if (!line) {
                if (wordWidth <= maxWidth) {
                    line = word;
                    lineWidth = wordWidth;
                } else {
                    const parts = breakLongWord(word, maxWidth, fontSize, isBold);
                    for (let i = 0; i < parts.length - 1; i += 1) {
                        lines.push(parts[i]);
                    }
                    line = parts[parts.length - 1];
                    lineWidth = estimateTextWidth(line, fontSize, isBold);
                }
            } else if (lineWidth + spaceWidth + wordWidth <= maxWidth) {
                line += ` ${word}`;
                lineWidth += spaceWidth + wordWidth;
            } else {
                lines.push(line);
                if (wordWidth <= maxWidth) {
                    line = word;
                    lineWidth = wordWidth;
                } else {
                    const parts = breakLongWord(word, maxWidth, fontSize, isBold);
                    for (let i = 0; i < parts.length - 1; i += 1) {
                        lines.push(parts[i]);
                    }
                    line = parts[parts.length - 1];
                    lineWidth = estimateTextWidth(line, fontSize, isBold);
                }
            }
        }
        if (line) lines.push(line);
    }
    return lines.length ? lines : [''];
}

function formatPdfDate(dateValue) {
    const date = dateValue ? new Date(dateValue) : new Date();
    const valid = Number.isFinite(date.getTime()) ? date : new Date(0);
    const pad = (n) => String(n).padStart(2, '0');
    return `D:${valid.getUTCFullYear()}${pad(valid.getUTCMonth() + 1)}${pad(valid.getUTCDate())}${pad(valid.getUTCHours())}${pad(valid.getUTCMinutes())}${pad(valid.getUTCSeconds())}Z`;
}

function formatDisplayDate(dateValue) {
    if (!dateValue) return new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
    const raw = String(dateValue);
    const parsed = new Date(dateValue);
    if (!Number.isFinite(parsed.getTime())) return normalizePdfText(raw);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) {
        return `${parsed.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
    }
    return normalizePdfText(raw);
}

function normalizeMetadata(metadata) {
    if (!metadata) return [];
    if (Array.isArray(metadata)) {
        return metadata
            .map((entry) => {
                if (Array.isArray(entry)) return { label: String(entry[0] ?? ''), value: String(entry[1] ?? '') };
                if (entry && typeof entry === 'object') {
                    return { label: String(entry.label ?? entry.key ?? ''), value: String(entry.value ?? '') };
                }
                return null;
            })
            .filter((item) => item && item.label);
    }
    if (typeof metadata === 'object') {
        return Object.entries(metadata)
            .filter(([, v]) => v !== undefined)
            .map(([label, value]) => ({
                label,
                value: value === null ? '-' : String(value)
            }));
    }
    return [];
}

function normalizeTable(section) {
    const tableSource = section?.table && typeof section.table === 'object' ? section.table : section;
    const rawCols = Array.isArray(tableSource?.columns) ? tableSource.columns : null;
    const rawRows = Array.isArray(tableSource?.rows) ? tableSource.rows : null;
    if (!rawCols || !rawCols.length || !rawRows) return null;

    const columns = rawCols.map((col, idx) => {
        if (typeof col === 'string') return { key: col, label: col, index: idx };
        return {
            key: col?.key ?? col?.label ?? String(idx),
            label: String(col?.label ?? col?.key ?? `Column ${idx + 1}`),
            width: Number(col?.width) > 0 ? Number(col.width) : null,
            index: idx
        };
    });

    const rows = rawRows.map((row) => {
        if (Array.isArray(row)) {
            return columns.map((col) => (row[col.index] === null || row[col.index] === undefined ? '-' : String(row[col.index])));
        }
        if (row && typeof row === 'object') {
            return columns.map((col) => {
                const val = row[col.key] ?? row[col.label];
                return val === null || val === undefined || val === '' ? '-' : String(val);
            });
        }
        return columns.map((_, idx) => (idx === 0 ? String(row ?? '') : '-'));
    });

    return { columns, rows };
}

function computeColumnWidths(columns, rows, totalWidth) {
    const explicit = columns.map((c) => c.width);
    if (explicit.every((w) => w !== null)) {
        const sum = explicit.reduce((a, b) => a + b, 0);
        return explicit.map((w) => (w / sum) * totalWidth);
    }

    const weights = columns.map((col, colIdx) => {
        const headerLen = normalizePdfText(col.label).length;
        const sampleLens = rows.slice(0, 25).map((r) => normalizePdfText(r[colIdx]).length);
        const maxLen = Math.max(headerLen, ...sampleLens, 4);
        return Math.min(36, Math.max(6, maxLen));
    });

    const sumWeights = weights.reduce((a, b) => a + b, 0) || 1;
    let widths = weights.map((w) => Math.max(44, (w / sumWeights) * totalWidth));
    const currentSum = widths.reduce((a, b) => a + b, 0);
    if (currentSum > 0) {
        widths = widths.map((w) => (w / currentSum) * totalWidth);
    }
    return widths;
}

class PdfLayoutComposer {
    constructor({ title, subtitle, generatedText }) {
        this.title = title;
        this.subtitle = subtitle;
        this.generatedText = generatedText;
        this.pages = [];
        this.currentOps = [];
        this.y = CONTENT_TOP_Y;
        this.startNewPage();
    }

    startNewPage() {
        if (this.currentOps.length > 0) {
            this.pages.push(this.currentOps);
        }
        this.currentOps = [];
        this.y = CONTENT_TOP_Y;
    }

    ensureSpace(neededHeight) {
        if (this.y - neededHeight < CONTENT_BOTTOM_Y) {
            this.startNewPage();
            return true;
        }
        return false;
    }

    drawRect({ x, y, width, height, fill = null, stroke = null, lineWidth = 0.75 }) {
        const ops = ['q'];
        if (lineWidth) ops.push(`${fmtNum(lineWidth)} w`);
        if (fill) ops.push(rgbFill(fill));
        if (stroke) ops.push(rgbStroke(stroke));
        ops.push(`${fmtNum(x)} ${fmtNum(y)} ${fmtNum(width)} ${fmtNum(height)} re`);
        if (fill && stroke) ops.push('B');
        else if (fill) ops.push('f');
        else if (stroke) ops.push('S');
        ops.push('Q');
        this.currentOps.push(ops.join('\n'));
    }

    drawLine({ x1, y1, x2, y2, color = COLORS.border, lineWidth = 0.75 }) {
        this.currentOps.push(
            `q\n${fmtNum(lineWidth)} w\n${rgbStroke(color)}\n${fmtNum(x1)} ${fmtNum(y1)} m\n${fmtNum(x2)} ${fmtNum(y2)} l\nS\nQ`
        );
    }

    drawText({ text, x, y, font = '/F1', size = 10, color = COLORS.ink }) {
        const safe = escapePdfLiteral(text);
        this.currentOps.push(
            `BT\n${font} ${fmtNum(size)} Tf\n${rgbFill(color)}\n1 0 0 1 ${fmtNum(x)} ${fmtNum(y)} Tm\n(${safe}) Tj\nET`
        );
    }

    drawTitleBanner(title, subtitle) {
        const titleLines = wrapLines(title || 'SkillBridge AI Report', CONTENT_WIDTH - 16, 18, true);
        const subtitleLines = subtitle ? wrapLines(subtitle, CONTENT_WIDTH - 16, 10, false) : [];
        const boxHeight = titleLines.length * 22 + subtitleLines.length * 14 + 20;

        this.ensureSpace(boxHeight + 12);

        // Teal left accent bar
        this.drawRect({
            x: MARGIN_X,
            y: this.y - boxHeight,
            width: 4,
            height: boxHeight,
            fill: COLORS.teal
        });

        let cursorY = this.y - 18;
        for (const line of titleLines) {
            this.drawText({
                text: line,
                x: MARGIN_X + 14,
                y: cursorY,
                font: '/F2',
                size: 18,
                color: COLORS.ink
            });
            cursorY -= 22;
        }

        if (subtitleLines.length > 0) {
            cursorY -= 2;
            for (const line of subtitleLines) {
                this.drawText({
                    text: line,
                    x: MARGIN_X + 14,
                    y: cursorY,
                    font: '/F1',
                    size: 10,
                    color: COLORS.muted
                });
                cursorY -= 14;
            }
        }

        this.y -= boxHeight + 12;
    }

    drawMetadataBox(entries) {
        if (!entries.length) return;
        const colWidth = (CONTENT_WIDTH - 24) / 2;
        const rows = [];
        for (let i = 0; i < entries.length; i += 2) {
            rows.push([entries[i], entries[i + 1] || null]);
        }

        const preparedRows = rows.map(([left, right]) => {
            const leftLines = wrapLines(`${left.label}: ${left.value}`, colWidth - 8, 9, false);
            const rightLines = right ? wrapLines(`${right.label}: ${right.value}`, colWidth - 8, 9, false) : [];
            const lineCount = Math.max(leftLines.length, rightLines.length, 1);
            return { left, right, leftLines, rightLines, height: lineCount * 12 + 6 };
        });

        const totalHeight = preparedRows.reduce((sum, r) => sum + r.height, 14);
        this.ensureSpace(totalHeight + 10);

        this.drawRect({
            x: MARGIN_X,
            y: this.y - totalHeight,
            width: CONTENT_WIDTH,
            height: totalHeight,
            fill: COLORS.paper,
            stroke: COLORS.border,
            lineWidth: 0.75
        });

        let cursorY = this.y - 16;
        for (const row of preparedRows) {
            for (let i = 0; i < row.leftLines.length; i += 1) {
                this.drawText({
                    text: row.leftLines[i],
                    x: MARGIN_X + 12,
                    y: cursorY - i * 12,
                    font: i === 0 ? '/F2' : '/F1',
                    size: 9,
                    color: i === 0 ? COLORS.ink : COLORS.inkSoft
                });
            }
            if (row.right) {
                for (let i = 0; i < row.rightLines.length; i += 1) {
                    this.drawText({
                        text: row.rightLines[i],
                        x: MARGIN_X + 12 + colWidth + 8,
                        y: cursorY - i * 12,
                        font: i === 0 ? '/F2' : '/F1',
                        size: 9,
                        color: i === 0 ? COLORS.ink : COLORS.inkSoft
                    });
                }
            }
            cursorY -= row.height;
        }

        this.y -= totalHeight + 14;
    }

    drawSectionHeading(heading) {
        const lines = wrapLines(heading, CONTENT_WIDTH - 12, 12.5, true);
        const needed = lines.length * 16 + 34; // keepWithNext space for first paragraph/table row
        this.ensureSpace(needed);

        this.drawRect({
            x: MARGIN_X,
            y: this.y - 13,
            width: 3,
            height: 12,
            fill: COLORS.teal
        });

        for (const line of lines) {
            this.drawText({
                text: line,
                x: MARGIN_X + 9,
                y: this.y - 11,
                font: '/F2',
                size: 12.5,
                color: COLORS.tealDark
            });
            this.y -= 16;
        }

        this.drawLine({
            x1: MARGIN_X,
            y1: this.y + 1,
            x2: MARGIN_X + CONTENT_WIDTH,
            y2: this.y + 1,
            color: COLORS.border,
            lineWidth: 0.6
        });
        this.y -= 10;
    }

    drawParagraph(text, { size = 9.5, color = COLORS.inkSoft, isBold = false, spacingAfter = 6 } = {}) {
        const lines = wrapLines(text, CONTENT_WIDTH, size, isBold);
        const lineHeight = size * 1.42;
        for (const line of lines) {
            this.ensureSpace(lineHeight + 4);
            if (line) {
                this.drawText({
                    text: line,
                    x: MARGIN_X,
                    y: this.y - size,
                    font: isBold ? '/F2' : '/F1',
                    size,
                    color
                });
            }
            this.y -= lineHeight;
        }
        this.y -= spacingAfter;
    }

    drawKeyValues(entries) {
        if (!entries.length) return;
        for (const item of entries) {
            const label = `${item.label}: `;
            const value = item.value ?? '-';
            const text = `${label}${value}`;
            const lines = wrapLines(text, CONTENT_WIDTH - 10, 9.5, false);
            const blockH = lines.length * 13 + 4;
            this.ensureSpace(blockH);
            for (let i = 0; i < lines.length; i += 1) {
                this.drawText({
                    text: i === 0 ? `- ${lines[i]}` : `  ${lines[i]}`,
                    x: MARGIN_X + 6,
                    y: this.y - 10,
                    font: '/F1',
                    size: 9.5,
                    color: COLORS.ink
                });
                this.y -= 13;
            }
        }
        this.y -= 6;
    }

    drawTable({ columns, rows }) {
        const widths = computeColumnWidths(columns, rows, CONTENT_WIDTH);
        const headerFontSize = 8.5;
        const cellFontSize = 8.5;
        const cellLineHeight = 11.5;
        const padX = 5;
        const padY = 5;

        const headerWrapped = columns.map((col, idx) => wrapLines(col.label, Math.max(16, widths[idx] - padX * 2), headerFontSize, true));
        const headerLinesMax = Math.max(...headerWrapped.map((l) => l.length), 1);
        const headerHeight = headerLinesMax * cellLineHeight + padY * 2;

        const drawHeaderRow = () => {
            this.ensureSpace(headerHeight + 22);
            this.drawRect({
                x: MARGIN_X,
                y: this.y - headerHeight,
                width: CONTENT_WIDTH,
                height: headerHeight,
                fill: COLORS.tealLight,
                stroke: COLORS.border,
                lineWidth: 0.6
            });
            let xCursor = MARGIN_X;
            for (let c = 0; c < columns.length; c += 1) {
                if (c > 0) {
                    this.drawLine({
                        x1: xCursor,
                        y1: this.y,
                        x2: xCursor,
                        y2: this.y - headerHeight,
                        color: COLORS.border,
                        lineWidth: 0.5
                    });
                }
                const lines = headerWrapped[c];
                for (let l = 0; l < lines.length; l += 1) {
                    this.drawText({
                        text: lines[l],
                        x: xCursor + padX,
                        y: this.y - padY - headerFontSize - l * cellLineHeight,
                        font: '/F2',
                        size: headerFontSize,
                        color: COLORS.ink
                    });
                }
                xCursor += widths[c];
            }
            this.y -= headerHeight;
        };

        drawHeaderRow();

        if (rows.length === 0) {
            const emptyHeight = 24;
            this.ensureSpace(emptyHeight);
            this.drawRect({
                x: MARGIN_X,
                y: this.y - emptyHeight,
                width: CONTENT_WIDTH,
                height: emptyHeight,
                fill: COLORS.white,
                stroke: COLORS.border,
                lineWidth: 0.5
            });
            this.drawText({
                text: 'No records available.',
                x: MARGIN_X + padX,
                y: this.y - 15,
                font: '/F1',
                size: cellFontSize,
                color: COLORS.muted
            });
            this.y -= emptyHeight + 10;
            return;
        }

        for (let r = 0; r < rows.length; r += 1) {
            const row = rows[r];
            const cellWrapped = columns.map((_, c) =>
                wrapLines(row[c] ?? '-', Math.max(16, widths[c] - padX * 2), cellFontSize, false)
            );
            const maxLines = Math.max(...cellWrapped.map((l) => l.length), 1);
            const rowHeight = maxLines * cellLineHeight + padY * 2;

            if (this.y - rowHeight < CONTENT_BOTTOM_Y) {
                this.startNewPage();
                drawHeaderRow();
            }

            this.drawRect({
                x: MARGIN_X,
                y: this.y - rowHeight,
                width: CONTENT_WIDTH,
                height: rowHeight,
                fill: r % 2 === 1 ? COLORS.rowAlt : COLORS.white,
                stroke: COLORS.border,
                lineWidth: 0.5
            });

            let xCursor = MARGIN_X;
            for (let c = 0; c < columns.length; c += 1) {
                if (c > 0) {
                    this.drawLine({
                        x1: xCursor,
                        y1: this.y,
                        x2: xCursor,
                        y2: this.y - rowHeight,
                        color: COLORS.border,
                        lineWidth: 0.4
                    });
                }
                const lines = cellWrapped[c];
                for (let l = 0; l < lines.length; l += 1) {
                    this.drawText({
                        text: lines[l],
                        x: xCursor + padX,
                        y: this.y - padY - cellFontSize - l * cellLineHeight,
                        font: '/F1',
                        size: cellFontSize,
                        color: COLORS.ink
                    });
                }
                xCursor += widths[c];
            }

            this.y -= rowHeight;
        }

        this.y -= 10;
    }

    finalizePageStreams() {
        if (this.currentOps.length > 0 || this.pages.length === 0) {
            this.pages.push(this.currentOps);
            this.currentOps = [];
        }

        const totalPages = this.pages.length;
        const headerTitle = normalizePdfText(this.title || 'SkillBridge AI Report').slice(0, 60);

        return this.pages.map((bodyOps, idx) => {
            const pageNum = idx + 1;
            const chromeOps = [];

            // Header bar
            chromeOps.push(
                `q\n${rgbFill(COLORS.teal)}\n${MARGIN_X} ${PAGE_HEIGHT - 36} 6 12 re\nf\nQ`
            );
            chromeOps.push(
                `BT\n/F2 9.5 Tf\n${rgbFill(COLORS.tealDark)}\n1 0 0 1 ${MARGIN_X + 11} ${PAGE_HEIGHT - 33} Tm\n(SKILLBRIDGE AI) Tj\nET`
            );
            chromeOps.push(
                `BT\n/F1 8.5 Tf\n${rgbFill(COLORS.muted)}\n1 0 0 1 ${MARGIN_X + 110} ${PAGE_HEIGHT - 33} Tm\n(${escapePdfLiteral(headerTitle)}) Tj\nET`
            );

            const genText = `Generated: ${this.generatedText}`;
            const genWidth = estimateTextWidth(genText, 8, false);
            chromeOps.push(
                `BT\n/F1 8 Tf\n${rgbFill(COLORS.muted)}\n1 0 0 1 ${fmtNum(PAGE_WIDTH - MARGIN_X - genWidth)} ${PAGE_HEIGHT - 33} Tm\n(${escapePdfLiteral(genText)}) Tj\nET`
            );
            chromeOps.push(
                `q\n0.75 w\n${rgbStroke(COLORS.border)}\n${MARGIN_X} ${PAGE_HEIGHT - 46} m\n${PAGE_WIDTH - MARGIN_X} ${PAGE_HEIGHT - 46} l\nS\nQ`
            );

            // Footer bar
            chromeOps.push(
                `q\n0.75 w\n${rgbStroke(COLORS.border)}\n${MARGIN_X} 48 m\n${PAGE_WIDTH - MARGIN_X} 48 l\nS\nQ`
            );
            chromeOps.push(
                `BT\n/F1 8 Tf\n${rgbFill(COLORS.muted)}\n1 0 0 1 ${MARGIN_X} 33 Tm\n(SkillBridge AI - Verified Career & Workforce Intelligence) Tj\nET`
            );

            const pageLabel = `Page ${pageNum} of ${totalPages}`;
            const pageLabelWidth = estimateTextWidth(pageLabel, 8.5, true);
            chromeOps.push(
                `BT\n/F2 8.5 Tf\n${rgbFill(COLORS.inkSoft)}\n1 0 0 1 ${fmtNum(PAGE_WIDTH - MARGIN_X - pageLabelWidth)} 33 Tm\n(${escapePdfLiteral(pageLabel)}) Tj\nET`
            );

            return [...chromeOps, ...bodyOps].join('\n') + '\n';
        });
    }
}

/**
 * Generates a valid multi-page PDF 1.4 binary Buffer.
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.subtitle]
 * @param {string|Date} [options.generatedAt]
 * @param {object|Array} [options.metadata]
 * @param {Array} [options.sections]
 * @returns {Buffer}
 */
export function buildPdfReport({
    title = 'SkillBridge AI Report',
    subtitle = '',
    generatedAt = new Date().toISOString(),
    metadata = {},
    sections = []
} = {}) {
    const generatedText = formatDisplayDate(generatedAt);
    const pdfDate = formatPdfDate(generatedAt);

    const composer = new PdfLayoutComposer({ title, subtitle, generatedText });
    composer.drawTitleBanner(title, subtitle);

    const metaEntries = normalizeMetadata(metadata);
    composer.drawMetadataBox(metaEntries);

    const sectionList = Array.isArray(sections) ? sections : [];
    for (const section of sectionList) {
        if (!section || typeof section !== 'object') continue;
        const heading = section.heading || section.title;
        if (heading) {
            composer.drawSectionHeading(heading);
        }

        const intro = section.description || section.summary || section.text;
        if (intro) {
            composer.drawParagraph(intro);
        }

        const paragraphs = Array.isArray(section.paragraphs)
            ? section.paragraphs
            : Array.isArray(section.lines)
                ? section.lines
                : [];
        for (const para of paragraphs) {
            if (para !== undefined && para !== null) {
                composer.drawParagraph(String(para));
            }
        }

        const kvSource = section.keyValues || section.metrics || section.items;
        if (kvSource) {
            composer.drawKeyValues(normalizeMetadata(kvSource));
        }

        const table = normalizeTable(section);
        if (table) {
            composer.drawTable(table);
        }
    }

    const pageStreams = composer.finalizePageStreams();

    // Assemble PDF 1.4 indirect objects with exact byte offsets
    // Objects:
    // 1: Catalog
    // 2: Pages
    // 3: Font F1 (Helvetica)
    // 4: Font F2 (Helvetica-Bold)
    // 5: Font F3 (Courier)
    // 6: Info
    // For each page i (0..N-1):
    //   contentObjNum = 7 + i * 2
    //   pageObjNum    = 8 + i * 2
    const pageObjNums = pageStreams.map((_, idx) => 8 + idx * 2);

    const objects = new Map();
    objects.set(1, Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'latin1'));
    objects.set(
        2,
        Buffer.from(
            `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`,
            'latin1'
        )
    );
    objects.set(
        3,
        Buffer.from(
            '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
            'latin1'
        )
    );
    objects.set(
        4,
        Buffer.from(
            '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
            'latin1'
        )
    );
    objects.set(
        5,
        Buffer.from(
            '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>\nendobj\n',
            'latin1'
        )
    );
    objects.set(
        6,
        Buffer.from(
            `6 0 obj\n<< /Title (${escapePdfLiteral(title)}) /Subject (${escapePdfLiteral(subtitle || 'SkillBridge AI Report')}) /Producer (SkillBridge AI PDF Builder 1.4) /CreationDate (${pdfDate}) >>\nendobj\n`,
            'latin1'
        )
    );

    pageStreams.forEach((streamText, idx) => {
        const contentObjNum = 7 + idx * 2;
        const pageObjNum = 8 + idx * 2;
        const streamBytes = Buffer.from(streamText, 'latin1');

        const contentHeader = Buffer.from(
            `${contentObjNum} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`,
            'latin1'
        );
        const contentFooter = Buffer.from('\nendstream\nendobj\n', 'latin1');
        objects.set(contentObjNum, Buffer.concat([contentHeader, streamBytes, contentFooter]));

        objects.set(
            pageObjNum,
            Buffer.from(
                `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`,
                'latin1'
            )
        );
    });

    const totalObjects = 6 + pageStreams.length * 2;
    const chunks = [];
    let byteOffset = 0;

    // %PDF-1.4 header + binary comment bytes
    const header = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
    chunks.push(header);
    byteOffset += header.length;

    const offsets = new Array(totalObjects + 1).fill(0);
    for (let id = 1; id <= totalObjects; id += 1) {
        offsets[id] = byteOffset;
        const objBuf = objects.get(id);
        chunks.push(objBuf);
        byteOffset += objBuf.length;
    }

    const xrefStart = byteOffset;
    const xrefLines = [
        'xref',
        `0 ${totalObjects + 1}`,
        '0000000000 65535 f '
    ];
    for (let id = 1; id <= totalObjects; id += 1) {
        xrefLines.push(`${String(offsets[id]).padStart(10, '0')} 00000 n `);
    }
    const xrefText = `${xrefLines.join('\n')}\n`;
    const trailerText = `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    chunks.push(Buffer.from(xrefText, 'latin1'));
    chunks.push(Buffer.from(trailerText, 'latin1'));

    return Buffer.concat(chunks);
}

export default buildPdfReport;
