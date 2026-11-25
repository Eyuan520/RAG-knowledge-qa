import { create } from 'zustand';
import type { EmbeddingEngine, KnowledgeDoc } from '@/types';
import {
  deleteDocData,
  findDocByName,
  listDocs,
  putDoc,
} from '@/lib/db';
import {
  ensureSearchIndex,
  invalidateSearchIndex,
} from '@/lib/index-sync';
import { processDocument } from '@/lib/process-document';
import { detectDocType } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

interface LibraryState {
  docs: KnowledgeDoc[];
  loaded: boolean;
  processing: number;
  load: () => Promise<void>;
  addFiles: (files: File[]) => { accepted: File[]; rejected: string[] };
  deleteDocument: (docId: string) => Promise<void>;
  reset: () => void;
}

const pendingFiles: File[] = [];
let draining = false;

export const useLibraryStore = create<LibraryState>((set, get) => ({
  docs: [],
  loaded: false,
  processing: 0,

  load: async () => {
    if (get().loaded) return;
    const docs = await listDocs();
    const recovered: KnowledgeDoc[] = [];
    for (const doc of docs) {
      if (doc.status === 'parsing' || doc.status === 'chunking' || doc.status === 'embedding') {
        const failed: KnowledgeDoc = {
          ...doc,
          status: 'error',
          progress: 0,
          error: '上次处理被中断，请重新添加该文件',
        };
        await putDoc(failed);
        recovered.push(failed);
      } else {
        recovered.push(doc);
      }
    }
    set({ docs: recovered, loaded: true });
    void ensureSearchIndex(true).catch(() => undefined);
  },

  addFiles: (files) => {
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      if (detectDocType(file.name)) accepted.push(file);
      else rejected.push(file.name);
    }
    pendingFiles.push(...accepted);
    set({
      processing: pendingFiles.length + (draining ? 1 : 0),
    });

    if (!draining) {
      draining = true;
      void (async () => {
        while (pendingFiles.length) {
          const file = pendingFiles.shift();
          if (!file) break;
          set({
            processing: pendingFiles.length + 1,
          });
          try {
            const existing = await findDocByName(file.name);
            const preferredEngine: EmbeddingEngine | undefined = get()
              .docs.find((doc) => doc.status === 'ready' && doc.engine)?.engine ?? undefined;
            const settings = useSettingsStore.getState().settings;
            const result = await processDocument(file, {
              existing: existing ?? undefined,
              embeddingModel: settings.embeddingModel,
              preferredEngine,
              onUpdate: (doc) => {
                set((state) => {
                  const index = state.docs.findIndex((item) => item.id === doc.id);
                  const docs = [...state.docs];
                  if (index >= 0) docs[index] = doc;
                  else docs.unshift(doc);
                  return { docs };
                });
              },
            });
            if (result.reusedOriginal) {
              useUiStore.getState().showToast('内容未变化，已复用现有索引', 'success');
            }
            await ensureSearchIndex(true).catch(() => undefined);
          } catch (error) {
            useUiStore
              .getState()
              .showToast(error instanceof Error ? error.message : '文档处理失败', 'error');
            invalidateSearchIndex();
          } finally {
            set({
              processing: pendingFiles.length,
            });
          }
        }
        draining = false;
        set({ processing: 0 });
        if (!pendingFiles.length) {
          void ensureSearchIndex(true).catch(() => undefined);
        }
      })();
    }

    return { accepted, rejected };
  },

  deleteDocument: async (docId) => {
    await deleteDocData(docId);
    set((state) => ({ docs: state.docs.filter((doc) => doc.id !== docId) }));
    invalidateSearchIndex();
    await ensureSearchIndex(true).catch(() => undefined);
  },

  reset: () => {
    pendingFiles.length = 0;
    draining = false;
    set({ docs: [], loaded: true, processing: 0 });
    invalidateSearchIndex();
  },
}));
