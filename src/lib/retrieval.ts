import type { AppSettings, Citation } from '@/types';
import { getChunk, getDoc } from '@/lib/db';
import { ensureSearchIndex } from '@/lib/index-sync';
import { queryTerms } from '@/lib/tokenize';
import { ragClient } from '@/lib/rag-client';

export function makeSnippet(text: string, query: string, max = 260) {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  const terms = queryTerms(query);
  let hit = -1;
  for (const term of terms) {
    const index = compact.toLowerCase().indexOf(term.toLowerCase());
    if (index >= 0 && (hit < 0 || index < hit)) hit = index;
  }
  const start = Math.max(0, (hit < 0 ? 0 : hit) - Math.floor(max * 0.28));
  const end = Math.min(compact.length, start + max);
  return `${start > 0 ? '…' : ''}${compact.slice(start, end).trim()}${
    end < compact.length ? '…' : ''
  }`;
}

export async function retrieve(
  query: string,
  settings: Pick<AppSettings, 'topK' | 'embeddingModel'>,
): Promise<Citation[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const meta = await ensureSearchIndex();
  if (!meta.chunkCount) return [];

  const result = await ragClient.search(
    trimmed,
    settings.topK,
    meta.engine,
    settings.embeddingModel,
  );

  const citations = await Promise.all(
    result.hits.map(async (hit) => {
      const [chunk, doc] = await Promise.all([getChunk(hit.chunkId), getDoc(hit.docId)]);
      if (!chunk || !doc) return null;
      return {
        chunkId: chunk.id,
        docId: doc.id,
        docName: doc.name,
        page: chunk.page,
        headingPath: chunk.headingPath,
        snippet: makeSnippet(chunk.text, trimmed),
        text: chunk.text,
        seq: chunk.seq,
        score: hit.score,
        vectorScore: hit.vectorScore,
        keywordScore: hit.keywordScore,
      } satisfies Citation;
    }),
  );

  return citations.filter((citation): citation is Citation => citation !== null);
}

export function formatSourceLocation(citation: Citation) {
  const parts = [citation.docName];
  if (citation.page) parts.push(`第 ${citation.page} 页`);
  if (citation.headingPath.length) parts.push(citation.headingPath.join(' › '));
  return parts.join(' · ');
}

export function buildReferenceBlock(citations: Citation[]) {
  return citations
    .map((citation, index) => {
      const location = formatSourceLocation(citation);
      return `[${index + 1}] (来源：${location})\n${citation.text}`;
    })
    .join('\n\n');
}

export const RAG_SYSTEM_PROMPT = `你是知识库问答助手。请严格遵守以下规则：

1. 只依据【参考资料】回答问题，不要使用你自己的知识补充。
2. 如果参考资料不足以回答，明确说“根据现有资料无法回答”，不要猜测。
3. 回答中引用资料时，在句末标注对应编号，如 [1] [2]。
4. 如果多个片段信息冲突，指出冲突并说明各自来源。
5. 使用简洁的中文回答，适当使用列表和表格。`;

export function buildRagUserPrompt(query: string, citations: Citation[]) {
  if (!citations.length) {
    return `【参考资料】\n（没有检索到相关内容）\n\n【问题】\n${query}`;
  }
  return `【参考资料】\n${buildReferenceBlock(citations)}\n\n【问题】\n${query}`;
}
