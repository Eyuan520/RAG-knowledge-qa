/// <reference lib="webworker" />
import ortWasmUrl from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import type { EmbeddingEngine, SearchHit } from '@/types';
import { tokenize } from '@/lib/tokenize';
import type {
  EmbedResult,
  WorkerChunk,
  WorkerRequest,
  WorkerResponse,
  WorkerVector,
} from '@/lib/rag-protocol';

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
const LITE_DIM = 512;
const RRF_K = 60;
const LOCAL_MODEL_ID = 'Xenova/bge-small-zh-v1.5';

interface ExtractorOutput {
  data: Float32Array;
  dims: number[];
}

type Extractor = (
  texts: string[],
  options: Record<string, unknown>,
) => Promise<ExtractorOutput>;

interface IndexVector {
  chunkId: string;
  engine: EmbeddingEngine;
  vector: Float32Array;
}

interface QueryProgress {
  (stage: 'model' | 'embedding', progress: number, detail: string): void;
}

let extractor: Extractor | null = null;
let extractorModel = '';
let activeProgress: QueryProgress | null = null;
let transformersPromise: Promise<typeof import('@huggingface/transformers')> | null = null;
let modelLoadPromise: Promise<Extractor | null> | null = null;
let modelLoadFailed = false;

let chunksById = new Map<string, WorkerChunk>();
let postings = new Map<string, Map<string, number>>();
let chunkLengths = new Map<string, number>();
let averageLength = 1;
let indexVectors: IndexVector[] = [];

function postMessage(response: WorkerResponse, transfer?: Transferable[]) {
  workerScope.postMessage(response, { transfer: transfer ?? [] });
}

function hashToken(token: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function liteEmbedding(text: string): Float32Array {
  const vector = new Float32Array(LITE_DIM);
  const tokens = tokenize(text);
  for (const token of tokens) {
    const hash = hashToken(token);
    const index = hash % LITE_DIM;
    const sign = (hash & 0x80000000) === 0 ? 1 : -1;
    vector[index] += sign;
  }
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  for (let index = 0; index < vector.length; index += 1) vector[index] /= norm;
  return vector;
}

async function getTransformers() {
  if (!transformersPromise) {
    transformersPromise = import('@huggingface/transformers').then((module) => {
      module.env.allowLocalModels = true;
      module.env.allowRemoteModels = true;
      module.env.useBrowserCache = true;
      module.env.localModelPath = new URL(
        `${import.meta.env.BASE_URL}models/`,
        workerScope.location.origin,
      ).href;
      const onnx = module.env.backends.onnx as {
        wasm?: { wasmPaths?: unknown };
      };
      if (onnx.wasm) onnx.wasm.wasmPaths = { wasm: ortWasmUrl };
      return module;
    });
  }
  return transformersPromise;
}

function localModelId(model: string) {
  if (
    !model ||
    model === 'bge-small-zh-v1.5' ||
    model === 'BAAI/bge-small-zh-v1.5'
  ) {
    return LOCAL_MODEL_ID;
  }
  return model;
}

async function createExtractor(
  model: string,
  device: 'webgpu' | 'wasm',
): Promise<Extractor> {
  const { pipeline } = await getTransformers();
  const instance = await pipeline('feature-extraction', localModelId(model), {
    device,
    dtype: 'q8',
    progress_callback: (info: {
      status?: string;
      progress?: number;
      loaded?: number;
      total?: number;
      file?: string;
    }) => {
      if (info.status === 'progress') {
        const ratio =
          typeof info.progress === 'number'
            ? info.progress / 100
            : info.loaded && info.total
              ? info.loaded / info.total
              : 0;
        activeProgress?.(
          'model',
          Math.min(0.98, ratio),
          `正在加载语义模型${info.file ? ` · ${info.file}` : ''}`,
        );
      }
    },
  });
  return instance as unknown as Extractor;
}

async function canUseWebGPU() {
  const gpu = (
    navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    }
  ).gpu;
  if (!gpu) return false;
  try {
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function ensureSemanticExtractor(
  model: string,
  progress: QueryProgress | null,
): Promise<Extractor | null> {
  activeProgress = progress;
  if (extractor && extractorModel === model) return extractor;
  if (modelLoadFailed) return null;

  if (!modelLoadPromise || extractorModel !== model) {
    extractorModel = model;
    modelLoadPromise = (async () => {
      try {
        progress?.('model', 0.02, '正在准备本地语义模型');
        if (await canUseWebGPU()) {
          try {
            const instance = await createExtractor(model, 'webgpu');
            extractor = instance;
            return instance;
          } catch (error) {
            console.info('[embedding] WebGPU unavailable, falling back to WASM', error);
            progress?.('model', 0.1, 'WebGPU 不可用，切换到 CPU 推理');
          }
        }
        const instance = await createExtractor(model, 'wasm');
        extractor = instance;
        return instance;
      } catch (error) {
        console.warn('[embedding] semantic model unavailable, using lite vectors', error);
        modelLoadFailed = true;
        extractor = null;
        return null;
      }
    })();
  }
  return modelLoadPromise;
}

async function embedWithExtractor(
  texts: string[],
  model: string,
  progress: QueryProgress | null,
) {
  const instance = await ensureSemanticExtractor(model, progress);
  if (!instance) return null;

  const vectors: Float32Array[] = [];
  const batchSize = 8;
  let dim = 0;
  for (let start = 0; start < texts.length; start += batchSize) {
    const batch = texts.slice(start, start + batchSize);
    const output = await instance(batch, {
      pooling: 'cls',
      normalize: true,
    });
    dim = output.dims.at(-1) ?? 0;
    if (!dim) throw new Error('语义模型未返回有效向量');
    for (let index = 0; index < batch.length; index += 1) {
      vectors.push(output.data.slice(index * dim, (index + 1) * dim));
    }
    progress?.(
      'embedding',
      Math.min(1, (start + batch.length) / texts.length),
      `正在建立向量索引 ${Math.min(start + batch.length, texts.length)}/${texts.length}`,
    );
  }
  return { vectors, dim };
}

async function embedTexts(
  texts: string[],
  model: string,
  preferredEngine: EmbeddingEngine | undefined,
  progress: QueryProgress | null,
): Promise<EmbedResult> {
  const trySemantic = preferredEngine !== 'lite';
  if (trySemantic) {
    const result = await embedWithExtractor(texts, model, progress);
    if (result) {
      return { vectors: result.vectors, engine: 'bge', dim: result.dim };
    }
    progress?.('embedding', 0, '语义模型不可用，改用本地轻量向量');
  }
  const vectors = texts.map(liteEmbedding);
  return { vectors, engine: 'lite', dim: LITE_DIM };
}

function buildLexicalIndex(chunks: WorkerChunk[]) {
  chunksById = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  postings = new Map();
  chunkLengths = new Map();

  let totalLength = 0;
  for (const chunk of chunks) {
    const searchable = `${chunk.headingPath.join(' ')}\n${chunk.text}`;
    const tokens = tokenize(searchable);
    chunkLengths.set(chunk.id, tokens.length);
    totalLength += tokens.length;
    for (const token of tokens) {
      let posting = postings.get(token);
      if (!posting) {
        posting = new Map();
        postings.set(token, posting);
      }
      posting.set(chunk.id, (posting.get(chunk.id) ?? 0) + 1);
    }
  }
  averageLength = chunks.length ? totalLength / chunks.length : 1;
}

function bm25Search(query: string, topN = 20) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length || !chunksById.size) return new Map<string, number>();

  const queryFrequency = new Map<string, number>();
  for (const token of queryTokens) {
    queryFrequency.set(token, (queryFrequency.get(token) ?? 0) + 1);
  }
  const scores = new Map<string, number>();
  const total = chunksById.size;
  const k1 = 1.5;
  const b = 0.75;

  for (const [term, queryCount] of queryFrequency) {
    const posting = postings.get(term);
    if (!posting) continue;
    const documentFrequency = posting.size;
    const idf = Math.log(1 + (total - documentFrequency + 0.5) / (documentFrequency + 0.5));
    for (const [chunkId, frequency] of posting) {
      const length = chunkLengths.get(chunkId) ?? 0;
      const denominator =
        frequency + k1 * (1 - b + b * (length / (averageLength || 1)));
      const score =
        idf * ((frequency * (k1 + 1)) / denominator) * (1 + Math.log(queryCount));
      scores.set(chunkId, (scores.get(chunkId) ?? 0) + score);
    }
  }

  return new Map(
    [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN),
  );
}

function cosine(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return 0;
  let value = 0;
  for (let index = 0; index < a.length; index += 1) value += a[index] * b[index];
  return value;
}

async function search(
  query: string,
  topK: number,
  engine: EmbeddingEngine,
  model: string,
) {
  const lexical = bm25Search(query, 20);
  const vectorScores = new Map<string, number>();
  const engineVectors = indexVectors.filter((item) => item.engine === engine);
  let usedVector = false;

  if (engineVectors.length) {
    try {
      const queryVector = await embedTexts([query], model, engine, null);
      if (queryVector.engine === engine && queryVector.vectors[0]) {
        for (const item of engineVectors) {
          const similarity = cosine(queryVector.vectors[0], item.vector);
          if (similarity > 0) vectorScores.set(item.chunkId, similarity);
        }
        usedVector = true;
      }
    } catch {
      usedVector = false;
    }
  }

  const vectorRanking = new Map(
    [...vectorScores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20),
  );
  const lexicalRanking = new Map(lexical);
  const vectorRank = new Map([...vectorRanking.keys()].map((key, index) => [key, index]));
  const lexicalRank = new Map([...lexicalRanking.keys()].map((key, index) => [key, index]));
  const maxKeyword = Math.max(...lexicalRanking.values(), 0);
  const maxVector = Math.max(...vectorRanking.values(), 0);
  const candidates = new Set([...vectorRanking.keys(), ...lexicalRanking.keys()]);
  const hasBoth = lexicalRanking.size > 0 && vectorRanking.size > 0;
  const keywordWeight = hasBoth ? (engine === 'lite' ? 0.82 : 0.5) : 1;
  const vectorWeight = hasBoth ? (engine === 'lite' ? 0.18 : 0.5) : 1;

  const ranked: Array<{ hit: SearchHit; rankScore: number }> = [];
  for (const chunkId of candidates) {
    const chunk = chunksById.get(chunkId);
    if (!chunk) continue;
    const vRank = vectorRank.get(chunkId);
    const kRank = lexicalRank.get(chunkId);
    const fused =
      (vRank === undefined ? 0 : 1 / (RRF_K + 1 + vRank)) +
      (kRank === undefined ? 0 : 1 / (RRF_K + 1 + kRank));
    const rawKeyword = lexicalRanking.get(chunkId) ?? 0;
    const keywordNorm = maxKeyword ? rawKeyword / maxKeyword : 0;
    const rawVector = Math.max(0, vectorScores.get(chunkId) ?? 0);
    const vectorNorm = maxVector
      ? Math.max(0, Math.min(1, (rawVector - 0.12) / 0.7))
      : 0;
    const relevance = Math.max(
      0,
      Math.min(1, keywordNorm * keywordWeight + vectorNorm * vectorWeight),
    );
    const rankScore =
      engine === 'lite'
        ? rawKeyword + vectorNorm * 0.25
        : fused + keywordNorm * 0.0012 + vectorNorm * 0.0004;
    ranked.push({
      rankScore,
      hit: {
        chunkId,
        docId: chunk.docId,
        score: relevance,
        vectorScore: rawVector,
        keywordScore: keywordNorm,
      },
    });
  }

  ranked.sort((a, b) => b.rankScore - a.rankScore);
  return {
    hits: ranked.slice(0, topK).map((item) => item.hit),
    engine,
    usedVector,
    usedKeyword: lexicalRanking.size > 0,
  };
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'embed') {
      const result = await embedTexts(
        request.texts,
        request.model,
        request.preferredEngine,
        (stage, progress, detail) => {
          postMessage({
            id: request.id,
            type: 'progress',
            progress: { stage, progress, detail },
          });
        },
      );
      postMessage(
        {
          id: request.id,
          type: 'embed-result',
          vectors: result.vectors.map((vector) => vector.buffer as ArrayBuffer),
          engine: result.engine,
          dim: result.dim,
        },
        result.vectors.map((vector) => vector.buffer as ArrayBuffer),
      );
      return;
    }

    if (request.type === 'set-index') {
      buildLexicalIndex(request.chunks);
      indexVectors = request.vectors.map((item: WorkerVector) => ({
        chunkId: item.chunkId,
        engine: item.engine,
        vector: new Float32Array(item.vector),
      }));
      postMessage({ id: request.id, type: 'index-result' });
      return;
    }

    if (request.type === 'search') {
      const result = await search(
        request.query,
        request.topK,
        request.engine,
        request.model,
      );
      postMessage({ id: request.id, type: 'search-result', result });
    }
  } catch (error) {
    postMessage({
      id: request.id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};

export {};
