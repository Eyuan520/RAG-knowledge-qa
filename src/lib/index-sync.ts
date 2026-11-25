import type { EmbeddingEngine } from '@/types';
import {
  getAllChunks,
  getAllVectors,
  listDocs,
} from '@/lib/db';
import { ragClient } from '@/lib/rag-client';

export interface IndexMeta {
  engine: EmbeddingEngine;
  chunkCount: number;
  vectorCount: number;
  mixedEngines: boolean;
}

let syncPromise: Promise<IndexMeta> | null = null;
let lastMeta: IndexMeta = {
  engine: 'lite',
  chunkCount: 0,
  vectorCount: 0,
  mixedEngines: false,
};

async function loadAndSync(): Promise<IndexMeta> {
  const docs = await listDocs();
  const readyIds = new Set(docs.filter((doc) => doc.status === 'ready').map((doc) => doc.id));
  const chunks = (await getAllChunks()).filter((chunk) => readyIds.has(chunk.docId));
  const sourceVectors = (await getAllVectors()).filter((vector) => readyIds.has(vector.docId));

  const engines = new Set<EmbeddingEngine>();
  for (const doc of docs) {
    if (doc.status === 'ready' && doc.engine) engines.add(doc.engine);
  }
  const latestReady = docs.find((doc) => doc.status === 'ready' && doc.engine);
  const engine: EmbeddingEngine = latestReady?.engine ?? 'lite';

  const vectors: Array<{ chunkId: string; engine: EmbeddingEngine; vector: Float32Array }> =
    [];
  for (const record of sourceVectors) {
    const buffer = await record.embedding.arrayBuffer();
    vectors.push({
      chunkId: record.chunkId,
      engine: record.engine,
      vector: new Float32Array(buffer),
    });
  }

  await ragClient.setIndex(
    chunks.map((chunk) => ({
      id: chunk.id,
      docId: chunk.docId,
      text: chunk.text,
      headingPath: chunk.headingPath,
    })),
    vectors,
  );

  lastMeta = {
    engine,
    chunkCount: chunks.length,
    vectorCount: vectors.length,
    mixedEngines: engines.size > 1,
  };
  return lastMeta;
}

export function ensureSearchIndex(force = false) {
  if (!syncPromise || force) {
    syncPromise = loadAndSync().catch((error) => {
      syncPromise = null;
      throw error;
    });
  }
  return syncPromise;
}

export function invalidateSearchIndex() {
  syncPromise = null;
}

export function getIndexMeta() {
  return lastMeta;
}
