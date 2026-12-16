import { planningImportLimits } from './planning-import.ts';

// Check declared ZIP sizes before a DOCX library expands its XML. ZIP64 and encrypted
// archives are deliberately rejected; a normal planning document does not require them.
export function checkDocxArchive(data: ArrayBuffer): void {
  const view = new DataView(data);
  let end = -1;
  for (let p = data.byteLength - 22; p >= Math.max(0, data.byteLength - 65_557); p--) {
    if (view.getUint32(p, true) === 0x06054b50 && p + 22 + view.getUint16(p + 20, true) === data.byteLength) { end = p; break; }
  }
  const invalid = () => new Error('This DOCX is not readable. Save a fresh DOCX copy or paste your planning text.');
  if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw invalid();
  const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true);
  let offset = view.getUint32(end + 16, true), total = 0, hasDocument = false;
  if (count === 65535 || count > 10_000 || offset + size > end) throw invalid();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) throw invalid();
    const expanded = view.getUint32(offset + 24, true), nameLength = view.getUint16(offset + 28, true);
    const next = offset + 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    if (next > end || view.getUint16(offset + 8, true) & 1) throw invalid();
    const name = new TextDecoder().decode(data.slice(offset + 46, offset + 46 + nameLength));
    total += expanded;
    if (expanded === 0xffffffff || total > 100 * 1024 * 1024 || /\.xml$/i.test(name) && expanded > 10 * 1024 * 1024)
      throw new Error('This DOCX expands to too much data. Save a shorter copy without large embedded objects, or paste your text.');
    if (name === 'word/document.xml') hasDocument = true;
    offset = next;
  }
  if (!hasDocument) throw invalid();
}

export async function extractDocxText(data: ArrayBuffer): Promise<string> {
  checkDocxArchive(data);
  try {
    // Mammoth's browser mapping reads the ArrayBuffer locally. Raw text only: no
    // HTML conversion, embedded images, links, or external files are executed.
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: data });
    if (result.value.length > planningImportLimits.textCharacters)
      throw new Error('This DOCX has too much text. Import a shorter copy with your goals and habits.');
    if (result.messages.some(message => message.type === 'error'))
      throw new Error('Some of this DOCX could not be read. Export it as TXT or paste your planning text.');
    return result.value;
  } catch (error) {
    if (error instanceof Error && /^(This DOCX|Some of this DOCX)/.test(error.message)) throw error;
    throw new Error('This DOCX could not be read. Save a fresh DOCX copy, export as TXT, or paste your planning text.');
  }
}
