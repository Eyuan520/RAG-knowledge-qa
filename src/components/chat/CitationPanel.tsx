import { useEffect, useState } from 'react';
import { BookOpen, ListTree, X } from 'lucide-react';
import {
  Button,
  Chip,
  Disclosure,
  Spinner,
  Tabs,
  Tooltip,
} from '@heroui/react';
import type { AgentStep, ChatMessage, Chunk, Citation } from '@/types';
import { AgentTrace } from '@/components/chat/AgentTrace';
import { highlightText } from '@/components/chat/HighlightedText';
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

  const handleExpandedChange = (open: boolean) => {
    setExpanded(open);
    if (!open || chunks || loading) return;
    setLoading(true);
    void getChunksByDoc(citation.docId)
      .then((all) => {
        const index = all.findIndex((chunk) => chunk.id === citation.chunkId);
        setChunks(all.slice(Math.max(0, index - 2), index + 3));
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : '读取上下文失败');
      })
      .finally(() => setLoading(false));
  };

  return (
    <Disclosure
      className="source-context"
      isExpanded={expanded}
      onExpandedChange={handleExpandedChange}
    >
      <Disclosure.Heading>
        <Disclosure.Trigger className="source-context__toggle">
          查看上下文
          <Disclosure.Indicator />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <div className="source-context__body">
          {loading ? (
            <span className="inline-loading">
              <Spinner size="sm" color="accent" /> 读取中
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
      </Disclosure.Content>
    </Disclosure>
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

  return (
    <aside className="source-panel" aria-label="引用与执行轨迹">
      <Tabs
        className="source-panel__tabs"
        selectedKey={tab}
        onSelectionChange={(key) => setTab(key as PanelTab)}
      >
        <div className="source-panel__head">
          <Tabs.ListContainer className="source-panel__list">
            <Tabs.List aria-label="侧栏内容">
              <Tabs.Tab id="citations">
                <BookOpen size={13} />
                来源
                {citations.length ? (
                  <Chip size="sm" variant="soft">
                    {citations.length}
                  </Chip>
                ) : null}
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="trace">
                <ListTree size={13} />
                轨迹
                {steps.length ? (
                  <Chip size="sm" variant="soft">
                    {steps.length}
                  </Chip>
                ) : null}
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
          <Tooltip delay={300}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label="关闭侧栏"
                onPress={onClose}
              >
                <X size={17} />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>关闭侧栏</Tooltip.Content>
          </Tooltip>
        </div>

        <Tabs.Panel id="citations" className="source-panel__panel">
          <div className="source-panel__body">
            {citations.length ? (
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
            )}
          </div>
        </Tabs.Panel>

        <Tabs.Panel id="trace" className="source-panel__panel">
          <div className="source-panel__body">
            <AgentTrace steps={steps} />
          </div>
        </Tabs.Panel>
      </Tabs>
    </aside>
  );
}
