import type {
  Chunk,
  EmbeddingEngine,
  KnowledgeDoc,
  VectorRecord,
} from '@/types';
import { chunkDocument } from '@/lib/chunker';
import {
  getChunksByDoc,
  getVectorsByDoc,
  putDoc,
  replaceDocIndex,
} from '@/lib/db';
import { invalidateSearchIndex } from '@/lib/index-sync';
import { parseDocument } from '@/lib/parser';
import { ragClient } from '@/lib/rag-client';
import { cleanText, detectDocType, hashString, sha256, uid } from '@/lib/utils';

export interface ProcessOptions {
  existing?: KnowledgeDoc;
  embeddingModel: string;
  preferredEngine?: EmbeddingEngine;
  onUpdate: (doc: KnowledgeDoc, detail?: string) => void;
}

export interface ProcessResult {
  doc: KnowledgeDoc;
  reusedOriginal: boolean;
}

function setProgress(
  doc: KnowledgeDoc,
  status: KnowledgeDoc['status'],
  progress: number,
  update: ProcessOptions['onUpdate'],
  detail?: string,
) {
  const next = { ...doc, status, progress, updatedAt: Date.now() };
  update(next, detail);
  return next;
}

export async function processDocument(
  file: File,
  options: ProcessOptions,
): Promise<ProcessResult> {
  const type = detectDocType(file.name);
  if (!type) throw new Error('仅支持 PDF、DOCX、Markdown 和 TXT 文件');

  const now = Date.now();
  const existing = options.existing;
  let doc: KnowledgeDoc = {
    id: existing?.id ?? uid('doc'),
    name: file.name,
    size: file.size,
    type,
    status: 'parsing',
    progress: 0.02,
    contentHash: '',
    chunkCount: existing?.chunkCount ?? 0,
    engine: existing?.engine ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    error: null,
  };
  options.onUpdate(doc, '读取文件');

  try {
    const buffer = await file.arrayBuffer();
    const contentHash = await sha256(buffer);
    doc = { ...doc, contentHash };

    if (existing?.status === 'ready' && existing.contentHash === contentHash) {
      options.onUpdate(existing, '内容未变化，已复用现有索引');
      return { doc: existing, reusedOriginal: true };
    }

    await putDoc(doc);
    doc = setProgress(doc, 'parsing', 0.08, options.onUpdate, '解析文档结构');
    const parsed = await parseDocument(file);
    doc = setProgress(doc, 'chunking', 0.2, options.onUpdate, '按结构切片');

    const drafts = chunkDocument(parsed.blocks);
    if (!drafts.length) throw new Error('文档中没有可索引的内容');

    const oldChunks = existing ? await getChunksByDoc(existing.id) : [];
    const oldVectors = existing ? await getVectorsByDoc(existing.id) : [];
    const oldVectorByChunk = new Map(oldVectors.map((vector) => [vector.chunkId, vector]));
    const oldByHash = new Map<string, { chunk: Chunk; vector?: VectorRecord }>();
    for (const chunk of oldChunks) {
      oldByHash.set(chunk.contentHash, { chunk, vector: oldVectorByChunk.get(chunk.id) });
    }

    const chunks: Chunk[] = drafts.map((draft, seq) => {
      const text = cleanText(draft.text);
      const contentHash = hashString(text);
      return {
        id: `${doc.id}:${contentHash.slice(0, 12)}:${seq}`,
        docId: doc.id,
        seq,
        text,
        contentHash,
        page: draft.page,
        headingPath: draft.headingPath,
        charStart: draft.charStart,
        charEnd: draft.charEnd,
        kind: draft.kind,
      };
    });

    const reusedByHash = new Map<string, { blob: Blob; engine: EmbeddingEngine }>();
    for (const chunk of chunks) {
      if (reusedByHash.has(chunk.contentHash)) continue;
      const previous = oldByHash.get(chunk.contentHash);
      if (previous?.vector) {
        reusedByHash.set(chunk.contentHash, {
          blob: previous.vector.embedding,
          engine: previous.vector.engine,
        });
      }
    }

    const hashesToEmbed = Array.from(
      new Set(chunks.map((chunk) => chunk.contentHash)),
    ).filter((hash) => !reusedByHash.has(hash));
    const textByHash = new Map<string, string>();
    for (const chunk of chunks) textByHash.set(chunk.contentHash, chunk.text);

    doc = setProgress(
      doc,
      'embedding',
      0.28,
      options.onUpdate,
      hashesToEmbed.length ? '建立向量索引' : '复用已有向量',
    );

    let newVectors = new Map<string, { vector: Float32Array; engine: EmbeddingEngine }>();
    let embeddedEngine: EmbeddingEngine | null = null;
    if (hashesToEmbed.length) {
      const embedded = await ragClient.embed(
        hashesToEmbed.map((hash) => textByHash.get(hash) ?? ''),
        options.embeddingModel,
        options.preferredEngine,
        (progress) => {
          const mapped =
            progress.stage === 'model'
              ? 0.28 + progress.progress * 0.34
              : 0.62 + progress.progress * 0.33;
          doc = setProgress(doc, 'embedding', mapped, options.onUpdate, progress.detail);
        },
      );
      embeddedEngine = embedded.engine;
      newVectors = new Map(
        hashesToEmbed.map((hash, index) => [
          hash,
          { vector: embedded.vectors[index], engine: embedded.engine },
        ]),
      );
    }

    const vectors: VectorRecord[] = chunks.map((chunk) => {
      const reused = reusedByHash.get(chunk.contentHash);
      if (reused) {
        return {
          chunkId: chunk.id,
          docId: doc.id,
          embedding: reused.blob,
          engine: reused.engine,
        };
      }
      const embedded = newVectors.get(chunk.contentHash);
      if (!embedded) throw new Error('向量索引生成不完整');
      return {
        chunkId: chunk.id,
        docId: doc.id,
        embedding: new Blob([embedded.vector.buffer as ArrayBuffer], {
          type: 'application/octet-stream',
        }),
        engine: embedded.engine,
      };
    });

    const engine =
      embeddedEngine ?? vectors[0]?.engine ?? existing?.engine ?? null;
    const ready: KnowledgeDoc = {
      ...doc,
      status: 'ready',
      progress: 1,
      chunkCount: chunks.length,
      engine,
      updatedAt: Date.now(),
      error: null,
    };

    await replaceDocIndex(ready, chunks, vectors);
    invalidateSearchIndex();
    options.onUpdate(ready, '索引已就绪');
    return { doc: ready, reusedOriginal: false };
  } catch (error) {
    const failed: KnowledgeDoc = {
      ...doc,
      status: 'error',
      progress: 0,
      error: error instanceof Error ? error.message : String(error),
      updatedAt: Date.now(),
    };
    await putDoc(failed);
    invalidateSearchIndex();
    options.onUpdate(failed, failed.error ?? '处理失败');
    throw error;
  }
}
