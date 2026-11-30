import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  CornerDownRight,
  Database,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  Button,
  Chip,
  EmptyState,
  ListBox,
  SearchField,
  Select,
  Skeleton,
  Spinner,
} from '@heroui/react';
import type { Chunk, Citation, KnowledgeDoc } from '@/types';
import { DOC_TYPE_LABEL } from '@/types';
import { highlightText } from '@/components/chat/HighlightedText';
import { PageHeader } from '@/components/ui/PageHeader';
import { cn } from '@/lib/cn';
import { getChunksByDoc } from '@/lib/db';
import { getIndexMeta } from '@/lib/index-sync';
import { retrieve } from '@/lib/retrieval';
import { useLibraryStore } from '@/stores/library';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

const PAGE_SIZE = 50;

function chunkTitle(chunk: Chunk) {
  if (chunk.headingPath.length) return chunk.headingPath.join(' › ');
  if (chunk.page) return `第 ${chunk.page} 页`;
  return '正文';
}

function chunkMeta(chunk: Chunk) {
  const parts: string[] = [];
  if (chunk.headingPath.length && chunk.page) parts.push(`第 ${chunk.page} 页`);
  if (chunk.kind === 'table') parts.push('表格');
  else if (chunk.kind === 'code') parts.push('代码');
  parts.push(`${chunk.text.length} 字`);
  return parts.join(' · ');
}

export function ChunkPage() {
  const navigate = useNavigate();
  const docs = useLibraryStore((state) => state.docs);
  const settings = useSettingsStore((state) => state.settings);
  const showToast = useUiStore((state) => state.showToast);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlDocId = searchParams.get('doc');
  const readyDocs = useMemo(
    () => docs.filter((doc) => doc.status === 'ready'),
    [docs],
  );
  const [selectedDocId, setSelectedDocId] = useState<string | null>(urlDocId);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [loading, setLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedChunkId, setSelectedChunkId] = useState<string | null>(null);
  const [expandedChunkId, setExpandedChunkId] = useState<string | null>(null);
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Citation[]>([]);
  const [searched, setSearched] = useState(false);

  const selectedDoc =
    readyDocs.find((doc) => doc.id === selectedDocId) ?? readyDocs[0] ?? null;

  useEffect(() => {
    if (urlDocId) setSelectedDocId(urlDocId);
  }, [urlDocId]);

  useEffect(() => {
    if (!readyDocs.length) {
      setSelectedDocId(null);
      return;
    }
    if (!selectedDocId || !readyDocs.some((doc) => doc.id === selectedDocId)) {
      setSelectedDocId(readyDocs[0].id);
    }
  }, [readyDocs, selectedDocId]);

  useEffect(() => {
    if (!selectedDoc) {
      setChunks([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setVisibleCount(PAGE_SIZE);
    setSelectedChunkId(null);
    setExpandedChunkId(null);
    void getChunksByDoc(selectedDoc.id)
      .then((rows) => {
        if (!cancelled) setChunks(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          showToast(error instanceof Error ? error.message : '读取切片失败', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDoc?.id, showToast]);

  useEffect(() => {
    if (!pendingFocus) return;
    const index = chunks.findIndex((chunk) => chunk.id === pendingFocus);
    if (index < 0) return;
    setVisibleCount((count) => Math.max(count, index + 1));
    setSelectedChunkId(pendingFocus);
    setExpandedChunkId(pendingFocus);
    setPendingFocus(null);
    window.setTimeout(() => {
      document.getElementById(`chunk-${pendingFocus}`)?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    }, 30);
  }, [chunks, pendingFocus]);

  const chooseDoc = (doc: KnowledgeDoc) => {
    setSelectedDocId(doc.id);
    setSearchParams({ doc: doc.id }, { replace: true });
  };

  const runSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || searching) return;
    setSearching(true);
    try {
      const results = await retrieve(trimmed, settings);
      setSearchResults(results);
      setSearched(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '检索失败', 'error');
      setSearchResults([]);
      setSearched(true);
    } finally {
      setSearching(false);
    }
  };

  const openResult = (citation: Citation) => {
    if (citation.docId !== selectedDoc?.id) {
      const doc = readyDocs.find((item) => item.id === citation.docId);
      if (doc) chooseDoc(doc);
    }
    setPendingFocus(citation.chunkId);
  };

  const visibleChunks = chunks.slice(0, visibleCount);
  const indexMeta = getIndexMeta();

  return (
    <div className="page chunks-page">
      <PageHeader
        title="切片"
        meta={
          <>
            {selectedDoc ? <span>{selectedDoc.name}</span> : <span>尚未选择文档</span>}
            <span>{DOC_TYPE_LABEL[selectedDoc?.type ?? 'txt']}</span>
            {chunks.length ? <span>{chunks.length} 个切片</span> : null}
          </>
        }
        actions={
          readyDocs.length ? (
            <Select
              className="doc-select"
              aria-label="选择文档"
              value={selectedDoc?.id ?? null}
              onChange={(key) => {
                const doc = readyDocs.find((item) => item.id === String(key));
                if (doc) chooseDoc(doc);
              }}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {readyDocs.map((doc) => (
                    <ListBox.Item key={doc.id} id={doc.id} textValue={doc.name}>
                      {doc.name}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          ) : null
        }
      />

      {!readyDocs.length ? (
        <div className="page-scroll">
          <EmptyState className="chunks-empty">
            <span className="chunks-empty__icon">
              <Database size={24} strokeWidth={1.6} />
            </span>
            <h2>还没有可查看的切片</h2>
            <p>添加并处理一份资料后，可以在这里检查切片结构与召回质量。</p>
            <Button variant="primary" onPress={() => navigate('/library')}>
              前往知识库
            </Button>
          </EmptyState>
        </div>
      ) : (
        <div className="page-scroll">
          <div className="chunks-layout page-content">
            <section className="chunk-main">
              <div className="chunk-stats">
                <span>{chunks.length} 个切片</span>
                <span>
                  {selectedDoc?.engine === 'bge'
                    ? 'BGE 语义向量'
                    : selectedDoc?.engine === 'lite'
                      ? '轻量向量'
                      : '仅关键词'}
                </span>
                <span>目标 420 字 · 15% 重叠</span>
              </div>

              {loading ? (
                <div className="chunk-list">
                  {[0, 1, 2].map((index) => (
                    <div className="chunk-card chunk-card--skeleton" key={index}>
                      <Skeleton className="chunk-skeleton__title" />
                      <Skeleton className="chunk-skeleton__line" />
                      <Skeleton className="chunk-skeleton__line chunk-skeleton__line--short" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="chunk-list">
                  {visibleChunks.map((chunk) => {
                    const active = selectedChunkId === chunk.id;
                    const expanded = expandedChunkId === chunk.id;
                    return (
                      <article
                        id={`chunk-${chunk.id}`}
                        key={chunk.id}
                        className={cn(
                          'chunk-card',
                          active && 'is-active',
                          expanded && 'is-expanded',
                        )}
                      >
                        <button
                          type="button"
                          className="chunk-card__head"
                          aria-expanded={expanded}
                          onClick={() => {
                            setSelectedChunkId(chunk.id);
                            setExpandedChunkId(expanded ? null : chunk.id);
                          }}
                        >
                          <span className="chunk-card__seq">
                            {String(chunk.seq + 1).padStart(2, '0')}
                          </span>
                          <span className="chunk-card__identity">
                            <strong>{chunkTitle(chunk)}</strong>
                            <span>{chunkMeta(chunk)}</span>
                          </span>
                          {chunk.kind === 'table' || chunk.kind === 'code' ? (
                            <Chip size="sm" variant="soft" color="accent">
                              {chunk.kind === 'table' ? '表格' : '代码'}
                            </Chip>
                          ) : null}
                          <ChevronDown
                            size={15}
                            className={cn('chunk-card__chevron', expanded && 'is-open')}
                          />
                        </button>
                        <div className={cn('chunk-card__text', !expanded && 'is-clamped')}>
                          {highlightText(chunk.text, searched ? query : '')}
                        </div>
                      </article>
                    );
                  })}
                  {visibleCount < chunks.length ? (
                    <Button
                      variant="tertiary"
                      className="chunk-more"
                      onPress={() => setVisibleCount((count) => count + PAGE_SIZE)}
                    >
                      加载更多
                    </Button>
                  ) : null}
                </div>
              )}
            </section>

            <aside className="retrieval-panel">
              <div className="retrieval-panel__head">
                <Search size={15} />
                <h2>检索测试</h2>
              </div>
              <div className="retrieval-form">
                <SearchField
                  className="retrieval-search"
                  aria-label="测试检索"
                  value={query}
                  onChange={setQuery}
                  onSubmit={() => void runSearch()}
                >
                  <SearchField.Group>
                    <SearchField.SearchIcon />
                    <SearchField.Input placeholder="输入一个测试问题" />
                    <SearchField.ClearButton />
                  </SearchField.Group>
                </SearchField>
                <Button
                  variant="primary"
                  isDisabled={!query.trim() || searching}
                  isPending={searching}
                  onPress={() => void runSearch()}
                >
                  {({ isPending }) =>
                    isPending ? <Spinner size="sm" color="current" /> : '检索'
                  }
                </Button>
              </div>

              {searched && !searching ? (
                <div className="retrieval-summary">
                  <span>{searchResults.length} 个结果</span>
                  <span>混合检索</span>
                </div>
              ) : null}

              <div className="retrieval-results">
                {searchResults.map((citation, index) => (
                  <button
                    type="button"
                    className="retrieval-result"
                    key={citation.chunkId}
                    onClick={() => openResult(citation)}
                  >
                    <span className="retrieval-result__top">
                      <span className="retrieval-result__rank">{index + 1}</span>
                      <span className="retrieval-result__title">
                        {citation.docName}
                      </span>
                      <span className="retrieval-result__score">
                        {Math.round(citation.score * 100)}%
                      </span>
                    </span>
                    <span className="retrieval-result__location">
                      {[
                        citation.page ? `第 ${citation.page} 页` : '',
                        citation.headingPath.join(' › '),
                      ]
                        .filter(Boolean)
                        .join(' · ') || `切片 ${citation.seq + 1}`}
                    </span>
                    <span className="retrieval-result__snippet">
                      {highlightText(citation.snippet, query)}
                    </span>
                    <span className="retrieval-result__scores">
                      <span>
                        {indexMeta.engine === 'bge' ? '语义' : '向量'}{' '}
                        {Math.round(citation.vectorScore * 100)}%
                      </span>
                      <span>关键词 {Math.round(citation.keywordScore * 100)}%</span>
                    </span>
                    <CornerDownRight size={13} className="retrieval-result__open" />
                  </button>
                ))}
                {!searchResults.length && searched && !searching ? (
                  <p className="panel-empty">没有命中切片。</p>
                ) : null}
                {!searched ? (
                  <div className="retrieval-idle">
                    <Sparkles size={18} strokeWidth={1.5} />
                    <span>用问题验证召回质量</span>
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
