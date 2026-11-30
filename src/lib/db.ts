import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  Chunk,
  Conversation,
  ChatMessage,
  KnowledgeDoc,
  VectorRecord,
} from '@/types';

interface ZhizhanDB extends DBSchema {
  docs: {
    key: string;
    value: KnowledgeDoc;
    indexes: { 'by-name': string; 'by-created': number };
  };
  chunks: {
    key: string;
    value: Chunk;
    indexes: { 'by-doc': string };
  };
  vectors: {
    key: string;
    value: VectorRecord;
    indexes: { 'by-doc': string };
  };
  conversations: {
    key: string;
    value: Conversation;
    indexes: { 'by-updated': number };
  };
  messages: {
    key: string;
    value: ChatMessage;
    indexes: { 'by-conversation': string };
  };
  settings: {
    key: string;
    value: { key: string; value: AppSettings };
  };
}

let dbPromise: Promise<IDBPDatabase<ZhizhanDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<ZhizhanDB>('zhizhan-rag', 1, {
      upgrade(db) {
        const docs = db.createObjectStore('docs', { keyPath: 'id' });
        docs.createIndex('by-name', 'name');
        docs.createIndex('by-created', 'createdAt');

        const chunks = db.createObjectStore('chunks', { keyPath: 'id' });
        chunks.createIndex('by-doc', 'docId');

        const vectors = db.createObjectStore('vectors', { keyPath: 'chunkId' });
        vectors.createIndex('by-doc', 'docId');

        const conversations = db.createObjectStore('conversations', { keyPath: 'id' });
        conversations.createIndex('by-updated', 'updatedAt');

        const messages = db.createObjectStore('messages', { keyPath: 'id' });
        messages.createIndex('by-conversation', 'conversationId');

        db.createObjectStore('settings', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function listDocs(): Promise<KnowledgeDoc[]> {
  const db = await getDB();
  const docs = await db.getAll('docs');
  return docs.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getDoc(id: string) {
  return (await getDB()).get('docs', id);
}

export async function findDocByName(name: string) {
  const db = await getDB();
  return db.getFromIndex('docs', 'by-name', name);
}

export async function putDoc(doc: KnowledgeDoc) {
  const db = await getDB();
  await db.put('docs', doc);
}

export async function deleteDocData(docId: string) {
  const db = await getDB();
  const chunkKeys = await db.getAllKeysFromIndex('chunks', 'by-doc', docId);
  const vectorKeys = await db.getAllKeysFromIndex('vectors', 'by-doc', docId);
  const tx = db.transaction(['docs', 'chunks', 'vectors'], 'readwrite');
  await Promise.all([
    tx.objectStore('docs').delete(docId),
    ...chunkKeys.map((key) => tx.objectStore('chunks').delete(key)),
    ...vectorKeys.map((key) => tx.objectStore('vectors').delete(key)),
  ]);
  await tx.done;
}

export async function replaceDocIndex(
  doc: KnowledgeDoc,
  chunks: Chunk[],
  vectors: VectorRecord[],
) {
  const db = await getDB();
  const oldChunkKeys = await db.getAllKeysFromIndex('chunks', 'by-doc', doc.id);
  const oldVectorKeys = await db.getAllKeysFromIndex('vectors', 'by-doc', doc.id);
  const tx = db.transaction(['docs', 'chunks', 'vectors'], 'readwrite');
  const docStore = tx.objectStore('docs');
  const chunkStore = tx.objectStore('chunks');
  const vectorStore = tx.objectStore('vectors');

  await docStore.put(doc);
  await Promise.all([
    ...oldChunkKeys.map((key) => chunkStore.delete(key)),
    ...oldVectorKeys.map((key) => vectorStore.delete(key)),
    ...chunks.map((chunk) => chunkStore.put(chunk)),
    ...vectors.map((vector) => vectorStore.put(vector)),
  ]);
  await tx.done;
}

export async function getChunksByDoc(docId: string): Promise<Chunk[]> {
  const db = await getDB();
  const chunks = await db.getAllFromIndex('chunks', 'by-doc', docId);
  return chunks.sort((a, b) => a.seq - b.seq);
}

export async function getAllChunks(): Promise<Chunk[]> {
  return (await getDB()).getAll('chunks');
}

export async function getAllVectors(): Promise<VectorRecord[]> {
  return (await getDB()).getAll('vectors');
}

export async function getVectorsByDoc(docId: string): Promise<VectorRecord[]> {
  return (await getDB()).getAllFromIndex('vectors', 'by-doc', docId);
}

export async function getChunk(id: string) {
  return (await getDB()).get('chunks', id);
}

export async function getConversations(): Promise<Conversation[]> {
  const db = await getDB();
  const rows = await db.getAll('conversations');
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function putConversation(conversation: Conversation) {
  await (await getDB()).put('conversations', conversation);
}

export async function deleteConversationData(conversationId: string) {
  const db = await getDB();
  const tx = db.transaction(['conversations', 'messages'], 'readwrite');
  await tx.objectStore('conversations').delete(conversationId);
  const keys = await tx
    .objectStore('messages')
    .index('by-conversation')
    .getAllKeys(conversationId);
  await Promise.all(keys.map((key) => tx.objectStore('messages').delete(key)));
  await tx.done;
}

export async function getMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await getDB();
  const rows = await db.getAllFromIndex('messages', 'by-conversation', conversationId);
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function putMessage(message: ChatMessage) {
  await (await getDB()).put('messages', message);
}

export async function deleteMessage(messageId: string) {
  await (await getDB()).delete('messages', messageId);
}

export async function putMessages(messages: ChatMessage[]) {
  const db = await getDB();
  const tx = db.transaction('messages', 'readwrite');
  await Promise.all(messages.map((message) => tx.store.put(message)));
  await tx.done;
}

export async function loadStoredSettings(): Promise<AppSettings | null> {
  const row = await (await getDB()).get('settings', 'app');
  return row?.value ?? null;
}

export async function saveStoredSettings(settings: AppSettings) {
  await (await getDB()).put('settings', { key: 'app', value: settings });
}

export async function clearAllData() {
  const db = await getDB();
  const tx = db.transaction(
    ['docs', 'chunks', 'vectors', 'conversations', 'messages', 'settings'],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('docs').clear(),
    tx.objectStore('chunks').clear(),
    tx.objectStore('vectors').clear(),
    tx.objectStore('conversations').clear(),
    tx.objectStore('messages').clear(),
    tx.objectStore('settings').clear(),
  ]);
  await tx.done;
}
