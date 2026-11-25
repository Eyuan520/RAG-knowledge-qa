import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ListTree, X } from 'lucide-react';
import type { AgentStep, ChatMessage, Chunk, Citation } from '@/types';
import { AgentTrace } from '@/components/chat/AgentTrace';
import { highlightText } from '@/components/chat/HighlightedText';
import { IconButton } from '@/components/ui/Button';
import { getChunksByDoc } from '@/lib/db';
import { cn } from '@/lib/cn';

type PanelTab = 'citations' | 'trace';

interface CitationPanelProps {
  message: ChatMessage | null;
  query: string;
  initialTab: PanelTab;
  initialRef?: number;
  onClose: () => void;
}

function CitationText({
  citation,
  query,
  full,
}: {
  citation: Citation;
  query: string;
  full: boolean;
}) {
  return (
    <div className={cn('source-text', !full && 'source-text--clamped')}>
      {highlightText(full ? citation.text : citation.snippet, query)}
    </div>
  );
}

function CitationContext({ citation, query }: { citation: Citation; query: string }) {
  const [expanded, setExpanded] = useState(false);
  const [chunks, setChunks] = useState<Chunk[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setExpanded(false);
    setChunks(null);
    setError('');
  }, [citation.chunkId]);

  const load = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (chunks || loading) return;
    setLoading(true);
    try {
      const all = await getChunksByDoc(citation.docId);
      const index = all.findIndex((chunk) => chunk.id === citation.chunkId);
      setChunks(all.slice(Math.max(0, index - 2), index + 3));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取上下文失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="source-context">
      <button type="button" className="source-context__toggle" onClick={() => void load()}>
        查看上下文
        <ChevronDown
          size={13}
          className={cn('source-context__chevron', expanded && 'is-open')}
        />
      </button>
      {expanded ? (
        <div className="source-context__body">
          {loading ? (
            <span className="inline-loading">
              <span className="spinner" /> 读取中
            </span>
          ) : error ? (
            <p className="panel-empty">{error}</p>
          ) : (
            chunks?.map((chunk) => (
              <div
                key={chunk.id}
                className={cn(
                  'context-chunk',
                  chunk.id === citation.chunkId && 'context-chunk--active',
                )}
              >
                <span className="context-chunk__meta">
                  #{chunk.seq + 1}
                  {chunk.page ? ` · 第 ${chunk.page} 页` : ''}
                  {chunk.headingPath.length ? ` · ${chunk.headingPath.join(' › ')}` : ''}
                </span>
                <p>{highlightText(chunk.text, query)}</p>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

export function CitationPanel({
  message,
  query,
  initialTab,
  initialRef,
  onClose,
}: CitationPanelProps) {
  const [tab, setTab] = useState<PanelTab>(initialTab);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const citations = message?.citations ?? [];
  const steps: AgentStep[] = message?.toolCalls ?? [];

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!message) {
      setSelectedId(null);
      return;
    }
    const preferred =
      (initialRef ? citations[initialRef - 1] : undefined) ?? citations[0] ?? null;
    setSelectedId(preferred?.chunkId ?? null);
  }, [message?.id, initialRef, citations.length]);

  const selected = useMemo(
    () => citations.find((citation) => citation.chunkId === selectedId) ?? null,
    [citations, selectedId],
  );

  return (
    <aside className="source-panel" aria-label="引用与执行轨迹">
      <div className="source-panel__head">
        <div className="panel-tabs" role="tablist" aria-label="侧栏内容">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'citations'}
            className={cn('panel-tab', tab === 'citations' && 'is-active')}
            onClick={() => setTab('citations')}
          >
            <BookOpen size={13} />
            来源
            {citations.length ? <span>{citations.length}</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'trace'}
            className={cn('panel-tab', tab === 'trace' && 'is-active')}
            onClick={() => setTab('trace')}
          >
            <ListTree size={13} />
            轨迹
            {steps.length ? <span>{steps.length}</span> : null}
          </button>
        </div>
        <IconButton label="关闭侧栏" onClick={onClose}>
          <X size={17} />
        </IconButton>
      </div>

      <div className="source-panel__body" role="tabpanel">
        {tab === 'citations' ? (
          citations.length ? (
            <div className="source-list">
              {citations.map((citation, index) => {
                const active = citation.chunkId === selectedId;
                return (
                  <article
                    key={citation.chunkId}
                    className={cn('source-card', active && 'is-active')}
                  >
                    <button
                      type="button"
                      className="source-card__head"
                      onClick={() =>
                        setSelectedId(active ? null : citation.chunkId)
                      }
                    >
                      <span className="source-card__index">{index + 1}</span>
                      <span className="source-card__identity">
                        <strong>{citation.docName}</strong>
                        <span>
                          {[
                            citation.page ? `第 ${citation.page} 页` : '',
                            citation.headingPath.join(' › '),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <span
                        className="source-card__score"
                        title={`向量 ${Math.round(citation.vectorScore * 100)}% · 关键词 ${Math.round(citation.keywordScore * 100)}%`}
                      >
                        {Math.round(citation.score * 100)}%
                      </span>
                    </button>
                    <CitationText citation={citation} query={query} full={active} />
                    {active ? (
                      <>
                        <div className="source-card__meta">
                          <span>切片 #{citation.seq + 1}</span>
                        </div>
                        <CitationContext citation={citation} query={query} />
                      </>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="panel-empty">本轮回答没有引用资料。</p>
          )
        ) : (
          <AgentTrace steps={steps} />
        )}
      </div>
    </aside>
  );
}
