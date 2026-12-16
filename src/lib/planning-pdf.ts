import { planningImportLimits } from './planning-import.ts';
import { getDocument, PDFWorker } from 'pdfjs-dist';

export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined')
    throw new Error('Open this importer in a browser to read a PDF, or paste its text.');
  if (!new TextDecoder('ascii').decode(data.slice(0, 1024)).includes('%PDF-'))
    throw new Error('This does not appear to be a readable PDF. Export a fresh PDF or paste the text.');
  // Webpack bundles this worker from the installed package: no CDN or document upload.
  const port = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' });
  const worker = PDFWorker.create({ port });
  const task = getDocument({ data: new Uint8Array(data), worker, useWorkerFetch: false, useWasm: false,
    disableFontFace: true, enableXfa: false, stopAtErrors: true, verbosity: 0 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('This PDF took too long to read. Try a shorter export or paste your goals and habits.')), 30_000);
  });
  const read = async () => {
    const doc = await task.promise;
    if (doc.numPages > planningImportLimits.pdfPages) throw new Error('Choose a PDF with 200 pages or fewer, or export only the relevant pages.');
    const pages: string[] = [];
    let length = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), content = await page.getTextContent();
      let text = '', lastY: number | undefined, lastRight: number | undefined;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5], x = item.transform[4];
        if (lastY !== undefined && Math.abs(y - lastY) > 3 && !text.endsWith('\n')) text += '\n';
        else if (text && !/\s$/.test(text) && item.str && !/^\s/.test(item.str) && lastRight !== undefined && x - lastRight > 1) text += ' ';
        text += item.str;
        if (item.hasEOL) text += '\n';
        lastY = y; lastRight = x + item.width;
      }
      length += text.length;
      if (length > planningImportLimits.textCharacters) throw new Error('This PDF has too much text. Export only the pages with your goals and habits.');
      pages.push(text.trim()); page.cleanup();
    }
    const text = pages.join('\n\n').trim();
    if (!text) throw new Error('No selectable text was found. This may be a scanned PDF. Export it with text recognition, or paste your goals and habits.');
    return text;
  };
  try { return await Promise.race([read(), timeout]); }
  catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error('This PDF is password protected. Choose an unlocked copy or paste its text.');
    if (error instanceof Error && /^(This PDF|No selectable|Choose a PDF)/.test(error.message)) throw error;
    throw new Error('This PDF could not be read safely. Export a fresh PDF with selectable text, or paste your goals and habits.');
  } finally {
    clearTimeout(timer);
    await task.destroy().catch(() => undefined);
    worker.destroy(); port.terminate();
  }
}
