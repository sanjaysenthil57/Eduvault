import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const decodeXmlEntities = text => String(text || '')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

/**
 * Reads matching XML entries from an OOXML (.docx / .pptx) ZIP buffer using built-in zlib.
 */
function readZipXmlTexts(buffer, entryMatcher) {
  const texts = [];
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  for (let i = Math.max(0, buffer.length - 65557); i <= buffer.length - 22; i++) {
    if (buffer.readUInt32LE(i) === 0x06054b50) eocdOffset = i;
  }
  if (eocdOffset < 0) return texts;

  const cdCount = buffer.readUInt16LE(eocdOffset + 10);
  let offset = buffer.readUInt32LE(eocdOffset + 16);

  for (let idx = 0; idx < cdCount && offset + 46 <= buffer.length; idx++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const fileName = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);

    offset += 46 + nameLen + extraLen + commentLen;
    if (!entryMatcher(fileName) || localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = buffer.subarray(dataStart, dataStart + compSize);

    try {
      const raw = method === 0 ? compressed : method === 8 ? zlib.inflateRawSync(compressed) : null;
      if (raw) {
        const xml = raw.toString('utf8');
        const stripped = decodeXmlEntities(
          xml
            .replace(/<\/(w:p|a:p|w:tr|p:sp|text:p)>/g, '\n')
            .replace(/<[^>]+>/g, ' ')
        ).replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();
        if (stripped) texts.push(stripped);
      }
    } catch {
      // Skip malformed zip entry without breaking extraction
    }
  }
  return texts;
}

function extractPdfText(buffer) {
  const chunks = [];
  const latin = buffer.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const sources = [latin];

  let match;
  while ((match = streamRegex.exec(latin)) !== null) {
    const rawBytes = Buffer.from(match[1], 'latin1');
    try {
      sources.push(zlib.inflateSync(rawBytes).toString('latin1'));
    } catch {
      // Non-FlateDecode or encrypted stream; fall back to raw scan
    }
  }

  for (const src of sources) {
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
    let lit;
    while ((lit = literalRegex.exec(src)) !== null) {
      const cleaned = lit[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\([()\\])/g, '$1')
        .replace(/[^\x20-\x7E\n]/g, ' ')
        .trim();
      if (cleaned && /[a-zA-Z]{2,}/.test(cleaned)) chunks.push(cleaned);
    }
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts searchable plain text from a Material record and its stored file on disk.
 */
export function extractMaterialText(material, uploadDir, { includeMetadata = true } = {}) {
  const metaParts = includeMetadata ? [
    material.title,
    material.subject ? `Subject: ${material.subject}` : '',
    material.unit ? `Unit: ${material.unit}` : '',
    material.semester ? `Semester: ${material.semester}` : '',
    material.examType ? `Exam: ${material.examType}` : '',
    material.description || ''
  ].filter(Boolean) : [];

  let bodyText = '';
  const storedName = path.basename(material.filePath || '');
  if (storedName) {
    const fullPath = path.join(uploadDir, storedName);
    if (fs.existsSync(fullPath)) {
      const ext = path.extname(material.fileName || storedName).toLowerCase();
      try {
        const buffer = fs.readFileSync(fullPath);
        if (ext === '.docx') {
          bodyText = readZipXmlTexts(buffer, name => /^word\/document\.xml$/i.test(name)).join('\n');
        } else if (ext === '.pptx') {
          bodyText = readZipXmlTexts(buffer, name => /^ppt\/slides\/slide\d+\.xml$/i.test(name)).join('\n');
        } else if (['.txt', '.md', '.csv', '.json'].includes(ext)) {
          bodyText = buffer.toString('utf8');
        } else if (ext === '.pdf') {
          bodyText = extractPdfText(buffer);
        }
      } catch {
        // Keep metadata fallback if file read fails
      }
    }
  }

  return [metaParts.join('. '), bodyText].filter(Boolean).join('\n').trim();
}

export function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(s => s.length >= 20);
}
