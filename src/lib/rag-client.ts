import type { EmbeddingEngine, EmbedProgress, SearchResult } from '@/types';
import type {
  EmbedResult,
  WorkerChunk,
  WorkerRequestPayload,
  WorkerResponse,
} from '@/lib/rag-protocol';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: EmbedProgress) => void;
}

class RagWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private sequence = 0;

  private getWorker() {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/rag.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        const pending = this.pending.get(message.id);
        if (!pending) return;
        if (message.type === 'progress') {
          pending.onProgress?.(message.progress);
          return;
        }
        this.pending.delete(message.id);
        if (message.type === 'error') {
          pending.reject(new Error(message.message));
          return;
        }
        if (message.type === 'embed-result') {
          pending.resolve({
            vectors: message.vectors.map((buffer) => new Float32Array(buffer)),
            engine: message.engine,
            dim: message.dim,
          } satisfies EmbedResult);
          return;
        }
        if (message.type === 'search-result') {
          pending.resolve(message.result);
          return;
        }
        pending.resolve(undefined);
      };
      this.worker.onerror = (event) => {
        for (const pending of this.pending.values()) {
          pending.reject(new Error(event.message || '检索线程异常'));
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  private request<T>(
    payload: WorkerRequestPayload,
    onProgress?: (progress: EmbedProgress) => void,
    transfer?: Transferable[],
  ): Promise<T> {
    const id = `req-${Date.now()}-${this.sequence++}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      this.getWorker().postMessage(
        { ...payload, id },
        transfer ? { transfer } : undefined,
      );
    });
  }

  embed(
    texts: string[],
    model: string,
    preferredEngine?: EmbeddingEngine,
    onProgress?: (progress: EmbedProgress) => void,
  ) {
    return this.request<EmbedResult>(
      { type: 'embed', texts, model, preferredEngine },
      onProgress,
    );
  }

  setIndex(
    chunks: WorkerChunk[],
    vectors: Array<{ chunkId: string; engine: EmbeddingEngine; vector: Float32Array }>,
  ) {
    const transferableVectors = vectors.map((item) => {
      const copy = new Float32Array(item.vector);
      return { chunkId: item.chunkId, engine: item.engine, vector: copy.buffer };
    });
    return this.request<void>(
      { type: 'set-index', chunks, vectors: transferableVectors },
      undefined,
      transferableVectors.map((item) => item.vector),
    );
  }

  search(query: string, topK: number, engine: EmbeddingEngine, model: string) {
    return this.request<SearchResult>({ type: 'search', query, topK, engine, model });
  }

  destroy() {
    this.worker?.terminate();
    this.worker = null;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('检索线程已停止'));
    }
    this.pending.clear();
  }
}

export const ragClient = new RagWorkerClient();
export type { WorkerChunk };
