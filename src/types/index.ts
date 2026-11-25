export type DocType = 'pdf' | 'docx' | 'md' | 'txt';
export type DocStatus = 'parsing' | 'chunking' | 'embedding' | 'ready' | 'error';
export type EmbeddingEngine = 'bge' | 'lite';
export type ChatMode = 'rag' | 'agent';
export type ChunkKind = 'text' | 'table' | 'code';

export interface KnowledgeDoc {
  id: string;
  name: string;
  size: number;
  type: DocType;
  status: DocStatus;
  progress: number;
  contentHash: string;
  chunkCount: number;
  engine: EmbeddingEngine | null;
  createdAt: number;
  updatedAt: number;
  error: string | null;
}

export interface Chunk {
  id: string;
  docId: string;
  seq: number;
  text: string;
  contentHash: string;
  page: number | null;
  headingPath: string[];
  charStart: number;
  charEnd: number;
  kind: ChunkKind;
}

export interface VectorRecord {
  chunkId: string;
  docId: string;
  embedding: Blob;
  engine: EmbeddingEngine;
}

export interface Citation {
  chunkId: string;
  docId: string;
  docName: string;
  page: number | null;
  headingPath: string[];
  snippet: string;
  text: string;
  seq: number;
  score: number;
  vectorScore: number;
  keywordScore: number;
}

export type AgentStepStatus = 'running' | 'done' | 'error' | 'denied';

export interface ChartSpec {
  type: 'bar' | 'line';
  title: string;
  data: Array<{ label: string; value: number }>;
}

export interface AgentStep {
  id: string;
  kind: 'thought' | 'tool' | 'observation' | 'output';
  name?: string;
  args?: Record<string, unknown>;
  result?: string;
  content?: string;
  chart?: ChartSpec;
  status: AgentStepStatus;
  durationMs?: number;
  startedAt: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  toolCalls: AgentStep[];
  createdAt: number;
  status: 'streaming' | 'complete' | 'error' | 'stopped';
  phase?: 'retrieving' | 'thinking' | 'writing' | 'tools';
}

export interface Conversation {
  id: string;
  title: string;
  mode: ChatMode;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  provider: string;
  baseUrl: string;
  model: string;
  rememberKey: boolean;
  temperature: number;
  topK: number;
  embeddingModel: string;
  theme: 'light' | 'dark' | 'system';
}

export interface ParsedBlock {
  text: string;
  page: number | null;
  headingPath: string[];
  kind: ChunkKind;
  charStart: number;
  charEnd: number;
}

export interface ParsedDocument {
  blocks: ParsedBlock[];
  charCount: number;
}

export interface DraftChunk {
  text: string;
  page: number | null;
  headingPath: string[];
  charStart: number;
  charEnd: number;
  kind: ChunkKind;
}

export interface SearchHit {
  chunkId: string;
  docId: string;
  score: number;
  vectorScore: number;
  keywordScore: number;
}

export interface SearchResult {
  hits: SearchHit[];
  engine: EmbeddingEngine;
  usedVector: boolean;
  usedKeyword: boolean;
}

export interface EmbedProgress {
  stage: 'model' | 'embedding';
  progress: number;
  detail: string;
}

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  pdf: 'PDF',
  docx: 'DOCX',
  md: 'MD',
  txt: 'TXT',
};
