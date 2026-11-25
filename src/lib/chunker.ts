import type { ChunkKind, DraftChunk, ParsedBlock } from '@/types';

export const CHUNK_TARGET = 420;
export const CHUNK_MAX = 520;
export const CHUNK_MIN = 50;
export const CHUNK_OVERLAP = 63;

interface ProseGroup {
  texts: string[];
  page: number | null;
  headingPath: string[];
  kind: 'text';
  charStart: number;
  charEnd: number;
}

interface SentenceUnit {
  text: string;
  start: number;
}

function sameHeading(a: string[], b: string[]) {
  return a.length === b.length && a.every((part, index) => part === b[index]);
}

function sentenceUnits(text: string): SentenceUnit[] {
  const units: SentenceUnit[] = [];
  const regex = /[^。！？!?；;\n]+[。！？!?；;]*|\n+/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text))) {
    if (!match[0].trim()) continue;
    const previous = units.at(-1);
    if (match[0].startsWith('\n') && previous) {
      previous.text += '\n';
      continue;
    }
    if (previous && !previous.text.endsWith('\n')) previous.text += ' ';
    units.push({ text: match[0].trim(), start: match.index });
  }

  return units;
}

function overlapTail(text: string) {
  if (text.length <= CHUNK_OVERLAP) return text.trim();
  let start = text.length - CHUNK_OVERLAP;
  const boundary = text.slice(start).search(/[。！？!?；;\n]/);
  if (boundary >= 0 && boundary < 24) start += boundary + 1;
  return text.slice(start).trim();
}

function splitLongText(text: string): string[] {
  const pieces: string[] = [];
  let remaining = text.trim();
  while (remaining.length > CHUNK_MAX) {
    const window = remaining.slice(0, CHUNK_MAX);
    const punctuation = Math.max(
      window.lastIndexOf('。'),
      window.lastIndexOf('！'),
      window.lastIndexOf('？'),
      window.lastIndexOf('\n'),
      window.lastIndexOf('；'),
    );
    const cut = punctuation > CHUNK_TARGET ? punctuation + 1 : CHUNK_TARGET;
    pieces.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) pieces.push(remaining);
  return pieces;
}

function splitProseGroup(group: ProseGroup): DraftChunk[] {
  const joined = group.texts.join('\n\n').trim();
  if (!joined) return [];

  const rawUnits = sentenceUnits(joined);
  if (!rawUnits.length) {
    return [
      {
        text: joined,
        page: group.page,
        headingPath: group.headingPath,
        charStart: group.charStart,
        charEnd: group.charEnd,
        kind: 'text',
      },
    ];
  }

  const units: SentenceUnit[] = [];
  for (const unit of rawUnits) {
    const pieces = splitLongText(unit.text);
    for (const piece of pieces) {
      units.push({ text: piece, start: unit.start });
    }
  }

  const rawChunks: DraftChunk[] = [];
  let buffer = '';
  let bufferStart = group.charStart;
  let bufferEnd = group.charStart;

  const flush = () => {
    const text = buffer.trim();
    if (!text) return;
    rawChunks.push({
      text,
      page: group.page,
      headingPath: group.headingPath,
      charStart: bufferStart,
      charEnd: bufferEnd,
      kind: 'text',
    });
    buffer = '';
  };

  for (const unit of units) {
    if (buffer && buffer.length + unit.text.length > CHUNK_MAX) flush();
    if (!buffer) bufferStart = group.charStart + unit.start;
    buffer += `${buffer ? ' ' : ''}${unit.text}`;
    bufferEnd = group.charStart + unit.start + unit.text.length;
    if (buffer.length >= CHUNK_TARGET) flush();
  }
  if (buffer.trim()) flush();

  const compacted: DraftChunk[] = [];
  for (const chunk of rawChunks) {
    const previous = compacted.at(-1);
    if (
      previous &&
      chunk.text.length < CHUNK_MIN &&
      canMergeShortChunk(previous, chunk)
    ) {
      previous.text = `${previous.text}\n\n${chunk.text}`;
      previous.charEnd = chunk.charEnd;
      continue;
    }
    compacted.push(chunk);
  }

  for (let index = 1; index < compacted.length; index += 1) {
    const overlap = overlapTail(compacted[index - 1].text);
    if (!overlap || compacted[index].text.startsWith(overlap)) continue;
    compacted[index].text = `${overlap}\n${compacted[index].text}`;
    compacted[index].charStart = Math.max(
      group.charStart,
      compacted[index].charStart - overlap.length,
    );
  }

  return compacted;
}

function makeSpecialChunk(block: ParsedBlock): DraftChunk {
  let text = block.text.trim();
  if (block.kind === 'table') {
    const section = block.headingPath.at(-1) || '当前小节';
    text = `下表为「${section}」中的数据。\n${text}`;
  } else {
    const section = block.headingPath.at(-1);
    text = section ? `「${section}」中的代码：\n${text}` : text;
  }
  return {
    text,
    page: block.page,
    headingPath: block.headingPath,
    charStart: block.charStart,
    charEnd: block.charEnd,
    kind: block.kind,
  };
}

function canMergeShortChunk(previous: DraftChunk, current: DraftChunk) {
  return (
    previous.kind === 'text' &&
    current.kind === 'text' &&
    previous.page === current.page &&
    sameHeading(previous.headingPath, current.headingPath) &&
    previous.text.length + current.text.length <= CHUNK_MAX
  );
}

export function chunkDocument(blocks: ParsedBlock[]): DraftChunk[] {
  const chunks: DraftChunk[] = [];
  let group: ProseGroup | null = null;

  const flushGroup = () => {
    if (group) chunks.push(...splitProseGroup(group));
    group = null;
  };

  for (const block of blocks) {
    const text = block.text.trim();
    if (!text) continue;

    if (block.kind !== 'text') {
      flushGroup();
      chunks.push(makeSpecialChunk(block));
      continue;
    }

    if (
      !group ||
      group.page !== block.page ||
      !sameHeading(group.headingPath, block.headingPath)
    ) {
      flushGroup();
      group = {
        texts: [text],
        page: block.page,
        headingPath: [...block.headingPath],
        kind: 'text',
        charStart: block.charStart,
        charEnd: block.charEnd,
      };
      continue;
    }

    group.texts.push(text);
    group.charEnd = block.charEnd;
  }

  flushGroup();

  const compacted: DraftChunk[] = [];
  for (const chunk of chunks) {
    const previous = compacted.at(-1);
    if (
      previous &&
      chunk.text.length < CHUNK_MIN &&
      canMergeShortChunk(previous, chunk)
    ) {
      previous.text = `${previous.text}\n\n${chunk.text}`;
      previous.charEnd = chunk.charEnd;
      continue;
    }
    compacted.push({ ...chunk, headingPath: [...chunk.headingPath] });
  }

  return compacted.filter((chunk) => chunk.text.trim().length > 0);
}
