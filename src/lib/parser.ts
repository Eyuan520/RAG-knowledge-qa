import type { ParsedBlock, ParsedDocument } from '@/types';
import { cleanText, detectDocType } from '@/lib/utils';

function makeBlock(
  text: string,
  page: number | null,
  headingPath: string[],
  kind: ParsedBlock['kind'],
  charStart: number,
): ParsedBlock | null {
  const value = text.trim();
  if (!value) return null;
  return {
    text: value,
    page,
    headingPath: [...headingPath],
    kind,
    charStart,
    charEnd: charStart + value.length,
  };
}

function updateHeadings(headings: string[], level: number, title: string) {
  const next = headings.slice(0, level);
  while (next.length < level - 1) next.push('');
  next[level - 1] = title.trim();
  return next.filter(Boolean);
}

async function parsePdf(file: File): Promise<ParsedDocument> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
  });
  const pdf = await loadingTask.promise;
  const blocks: ParsedBlock[] = [];
  let documentOffset = 0;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    let pageText = '';
    for (const item of content.items) {
      if (!('str' in item)) continue;
      pageText += item.str;
      pageText += item.hasEOL ? '\n' : ' ';
    }

    const cleaned = cleanText(pageText);
    const paragraphs = cleaned.split(/\n\s*\n/);
    let cursor = 0;
    for (const paragraph of paragraphs) {
      const text = paragraph.trim();
      const localIndex = cleaned.indexOf(text, cursor);
      cursor = localIndex >= 0 ? localIndex + text.length : cursor + paragraph.length;
      const block = makeBlock(
        text,
        pageNumber,
        [],
        'text',
        documentOffset + Math.max(localIndex, 0),
      );
      if (block) blocks.push(block);
    }
    documentOffset += cleaned.length + 1;
    page.cleanup();
  }

  await loadingTask.destroy();
  return { blocks, charCount: documentOffset };
}

function tableToMarkdown(table: HTMLTableElement) {
  const rows = Array.from(table.querySelectorAll('tr'))
    .map((row) =>
      Array.from(row.querySelectorAll('th,td')).map((cell) =>
        cell.textContent?.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim() ?? '',
      ),
    )
    .filter((row) => row.some(Boolean));
  if (!rows.length) return '';
  const width = Math.max(...rows.map((row) => row.length));
  const normalized = rows.map((row) =>
    Array.from({ length: width }, (_, index) => row[index] ?? ''),
  );
  const header = normalized[0];
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...normalized.slice(1).map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
}

async function parseDocx(file: File): Promise<ParsedDocument> {
  const mammoth = await import('mammoth');
  const buffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const html = new DOMParser().parseFromString(result.value, 'text/html');
  const blocks: ParsedBlock[] = [];
  const headings: string[] = [];
  let offset = 0;

  const push = (text: string, kind: ParsedBlock['kind']) => {
    const block = makeBlock(text, null, headings, kind, offset);
    if (block) {
      blocks.push(block);
      offset += block.text.length + 2;
    }
  };

  for (const element of Array.from(html.body.children)) {
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag.slice(1));
      const next = updateHeadings(headings, level, element.textContent ?? '');
      headings.splice(0, headings.length, ...next);
      offset += (element.textContent?.length ?? 0) + 1;
      continue;
    }
    if (tag === 'table') {
      push(tableToMarkdown(element as HTMLTableElement), 'table');
      continue;
    }
    if (tag === 'pre') {
      const code = element.textContent?.trim();
      if (code) push(`\`\`\`\n${code}\n\`\`\``, 'code');
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(element.querySelectorAll('li'))
        .map((item, index) => `${tag === 'ol' ? `${index + 1}.` : '•'} ${item.textContent?.trim()}`)
        .join('\n');
      push(items, 'text');
      continue;
    }
    push(element.textContent?.replace(/\n{2,}/g, '\n') ?? '', 'text');
  }

  return { blocks, charCount: offset };
}

function lineOffsets(text: string) {
  const offsets: number[] = [];
  let current = 0;
  for (const line of text.split('\n')) {
    offsets.push(current);
    current += line.length + 1;
  }
  return offsets;
}

function parseMarkdown(text: string): ParsedDocument {
  const lines = cleanText(text).split('\n');
  const offsets = lineOffsets(text);
  const blocks: ParsedBlock[] = [];
  let headings: string[] = [];
  let paragraph: string[] = [];
  let paragraphStart = 0;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const value = paragraph.join('\n').trim();
    const block = makeBlock(value, null, headings, 'text', paragraphStart);
    if (block) blocks.push(block);
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineStart = offsets[index] ?? 0;
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushParagraph();
      headings = updateHeadings(headings, heading[1].length, heading[2]);
      continue;
    }

    const fence = line.match(/^\s*(```+|~~~+)\s*([\w+-]*)\s*$/);
    if (fence) {
      flushParagraph();
      const openedAt = lineStart;
      const codeLines = [line];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith(fence[1])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) codeLines.push(lines[index]);
      const block = makeBlock(codeLines.join('\n'), null, headings, 'code', openedAt);
      if (block) blocks.push(block);
      continue;
    }

    const isTableLine = line.includes('|') && line.trim();
    const nextLine = lines[index + 1] ?? '';
    const nextIsDivider = /^\s*\|?[\s:|-]+\|[\s:|-]*\s*$/.test(nextLine);
    if (isTableLine && nextIsDivider) {
      flushParagraph();
      const openedAt = lineStart;
      const tableLines = [line, nextLine];
      index += 2;
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        tableLines.push(lines[index]);
        index += 1;
      }
      index -= 1;
      const block = makeBlock(tableLines.join('\n'), null, headings, 'table', openedAt);
      if (block) blocks.push(block);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    if (!paragraph.length) paragraphStart = lineStart;
    paragraph.push(line);
  }

  flushParagraph();
  return { blocks, charCount: text.length };
}

function parsePlainText(text: string): ParsedDocument {
  const cleaned = cleanText(text);
  const blocks: ParsedBlock[] = [];
  let cursor = 0;
  for (const paragraph of cleaned.split(/\n\s*\n/)) {
    const start = cleaned.indexOf(paragraph, cursor);
    const block = makeBlock(paragraph, null, [], 'text', Math.max(start, 0));
    if (block) blocks.push(block);
    cursor = Math.max(start, 0) + paragraph.length;
  }
  return { blocks, charCount: cleaned.length };
}

export async function parseDocument(file: File): Promise<ParsedDocument> {
  const type = detectDocType(file.name);
  if (!type) throw new Error('仅支持 PDF、DOCX、Markdown 和 TXT 文件');

  let parsed: ParsedDocument;
  if (type === 'pdf') parsed = await parsePdf(file);
  else if (type === 'docx') parsed = await parseDocx(file);
  else {
    const text = await file.text();
    parsed = type === 'md' ? parseMarkdown(text) : parsePlainText(text);
  }

  if (!parsed.blocks.length) {
    throw new Error('未提取到可用文本，文档可能为扫描件或空文件');
  }
  return parsed;
}
