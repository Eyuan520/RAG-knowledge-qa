import type {
  EmbeddingEngine,
  EmbedProgress,
  SearchResult,
} from '@/types';

export interface WorkerChunk {
  id: string;
  docId: string;
  text: string;
  headingPath: string[];
}

export interface WorkerVector {
  chunkId: string;
  engine: EmbeddingEngine;
  vector: ArrayBuffer;
}

export type WorkerRequest =
  | {
      id: string;
      type: 'embed';
      texts: string[];
      model: string;
      preferredEngine?: EmbeddingEngine;
    }
  | {
      id: string;
      type: 'set-index';
      chunks: WorkerChunk[];
      vectors: WorkerVector[];
    }
  | {
      id: string;
      type: 'search';
      query: string;
      topK: number;
      engine: EmbeddingEngine;
      model: string;
    };

type DistributedOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type WorkerRequestPayload = DistributedOmit<WorkerRequest, 'id'>;

export type WorkerResponse =
  | { id: string; type: 'progress'; progress: EmbedProgress }
  | {
      id: string;
      type: 'embed-result';
      vectors: ArrayBuffer[];
      engine: EmbeddingEngine;
      dim: number;
    }
  | { id: string; type: 'index-result' }
  | { id: string; type: 'search-result'; result: SearchResult }
  | { id: string; type: 'error'; message: string };

export interface EmbedResult {
  vectors: Float32Array[];
  engine: EmbeddingEngine;
  dim: number;
}
