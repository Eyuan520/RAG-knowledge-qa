import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import {
  AlertDialog,
  Button,
  Chip,
  ProgressBar,
  SearchField,
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@heroui/react';
import type { KnowledgeDoc } from '@/types';
import { DOC_TYPE_LABEL } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { cn } from '@/lib/cn';
import { formatBytes, formatRelativeTime } from '@/lib/utils';
import { useLibraryStore } from '@/stores/library';
import { useUiStore } from '@/stores/ui';

const STATUS_LABEL: Record<KnowledgeDoc['status'], string> = {
  parsing: '解析中',
  chunking: '切片中',
  embedding: '向量化',
  ready: '已就绪',
  error: '处理失败',
};

const STATUS_COLOR: Record<
  KnowledgeDoc['status'],
  'default' | 'accent' | 'success' | 'warning' | 'danger'
> = {
  parsing: 'warning',
  chunking: 'warning',
  embedding: 'warning',
  ready: 'success',
  error: 'danger',
};

const BUSY_STATUSES: KnowledgeDoc['status'][] = ['parsing', 'chunking', 'embedding'];

type DocFilter = 'all' | 'ready' | 'busy' | 'error';

export function LibraryPage() {
  const navigate = useNavigate();
  const docs = useLibraryStore((state) => state.docs);
  const loaded = useLibraryStore((state) => state.loaded);
  const processing = useLibraryStore((state) => state.processing);
  const addFiles = useLibraryStore((state) => state.addFiles);
  const retryDocument = useLibraryStore((state) => state.retryDocument);
  const deleteDocument = useLibraryStore((state) => state.deleteDocument);
  const showToast = useUiStore((state) => state.showToast);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<KnowledgeDoc | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DocFilter>('all');

  const readyCount = docs.filter((doc) => doc.status === 'ready').length;
  const chunkCount = docs.reduce((total, doc) => total + doc.chunkCount, 0);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredDocs = docs.filter((doc) => {
    if (normalizedSearch && !doc.name.toLowerCase().includes(normalizedSearch)) {
      return false;
    }
    if (filter === 'all') return true;
    if (filter === 'busy') return BUSY_STATUSES.includes(doc.status);
    return doc.status === filter;
  });

  const handleFiles = (files: FileList | File[]) => {
    const result = addFiles(Array.from(files));
    if (result.rejected.length) {
      showToast(`不支持 ${result.rejected.join('、')}`, 'error');
    }
  };

  const openPicker = () => fileInput.current?.click();

  const handleRetry = (doc: KnowledgeDoc) => {
    if (retryDocument(doc.id)) return;
    showToast('原文件已不在当前页面内存中，请重新选择该文件', 'error');
    openPicker();
  };

  const docRow = (doc: KnowledgeDoc) => {
    const busy =
      doc.status === 'parsing' || doc.status === 'chunking' || doc.status === 'embedding';
    return (
      <article className="doc-row" key={doc.id}>
        <button
          type="button"
          className="doc-row__main"
          onClick={() => {
            if (doc.status === 'ready') navigate(`/chunks?doc=${doc.id}`);
          }}
          disabled={doc.status !== 'ready'}
        >
          <span className="doc-type">{DOC_TYPE_LABEL[doc.type]}</span>
          <span className="doc-row__info">
            <strong title={doc.name}>{doc.name}</strong>
            <span className="doc-row__meta">
              {formatBytes(doc.size)}
              {doc.chunkCount ? ` · ${doc.chunkCount} 个切片` : ''}
              {` · ${formatRelativeTime(doc.updatedAt)}`}
            </span>
            {busy ? (
              <span className="doc-row__progress">
                <ProgressBar
                  aria-label={`${doc.name} 处理进度`}
                  value={Math.max(3, Math.round(doc.progress * 100))}
                  size="sm"
                  color="accent"
                  className="doc-row__progress-bar"
                >
                  <ProgressBar.Track>
                    <ProgressBar.Fill />
                  </ProgressBar.Track>
                </ProgressBar>
                <span>{Math.round(doc.progress * 100)}%</span>
              </span>
            ) : null}
            {doc.status === 'error' && doc.error ? (
              <span className="doc-row__error" title={doc.error}>
                {doc.error}
              </span>
            ) : null}
          </span>
        </button>
        <Chip
          size="sm"
          variant="soft"
          color={STATUS_COLOR[doc.status]}
          className={cn('doc-status', `doc-status--${doc.status}`)}
        >
          {busy ? '处理中 · ' : ''}
          {STATUS_LABEL[doc.status]}
          {busy ? ` ${Math.round(doc.progress * 100)}%` : ''}
        </Chip>
        <div className="doc-row__actions">
          {doc.status === 'error' ? (
            <Tooltip delay={300}>
              <Tooltip.Trigger>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  className="doc-row__retry"
                  aria-label={`重试处理 ${doc.name}`}
                  onPress={() => handleRetry(doc)}
                >
                  <RefreshCw size={15} />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>重试处理</Tooltip.Content>
            </Tooltip>
          ) : null}
          <Tooltip delay={300}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                className="doc-row__action"
                aria-label={`删除 ${doc.name}`}
                isDisabled={busy}
                onPress={() => setPendingDelete(doc)}
              >
                <Trash2 size={15} />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>删除资料</Tooltip.Content>
          </Tooltip>
        </div>
      </article>
    );
  };

  return (
    <div
      className="page library-page"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (event.dataTransfer.files.length) handleFiles(event.dataTransfer.files);
      }}
    >
      <PageHeader
        title="知识库"
        meta={
          <>
            {readyCount ? <span>{readyCount} 份资料</span> : <span>尚未添加资料</span>}
            {chunkCount ? <span>{chunkCount} 个切片</span> : null}
            {processing ? <span>{processing} 个文件处理中</span> : null}
          </>
        }
        actions={
          <>
            <input
              ref={fileInput}
              className="sr-only"
              type="file"
              multiple
              accept=".pdf,.docx,.md,.markdown,.txt"
              onChange={(event) => {
                if (event.target.files?.length) handleFiles(event.target.files);
                event.target.value = '';
              }}
            />
            <Button variant="primary" onPress={openPicker}>
              <Plus size={15} />
              <span className="btn-label">添加资料</span>
            </Button>
          </>
        }
      />

      <div className="page-scroll">
        <div className="page-content library-content">
          {loaded && docs.length ? (
            <div className="library-toolbar">
              <SearchField
                className="library-search"
                value={search}
                onChange={setSearch}
                aria-label="搜索资料"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="搜索资料名称" />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
              <ToggleButtonGroup
                size="sm"
                selectionMode="single"
                disallowEmptySelection
                aria-label="按状态筛选资料"
                className="segmented-control library-filter"
                selectedKeys={new Set([filter])}
                onSelectionChange={(keys) => {
                  const [next] = Array.from(keys);
                  if (
                    next === 'all' ||
                    next === 'ready' ||
                    next === 'busy' ||
                    next === 'error'
                  ) {
                    setFilter(next);
                  }
                }}
              >
                <ToggleButton id="all">全部</ToggleButton>
                <ToggleButton id="ready">已就绪</ToggleButton>
                <ToggleButton id="busy">处理中</ToggleButton>
                <ToggleButton id="error">失败</ToggleButton>
              </ToggleButtonGroup>
            </div>
          ) : null}
          {!loaded ? (
            <div className="doc-list" aria-label="正在加载资料">
              {[0, 1, 2].map((index) => (
                <div className="doc-row doc-row--skeleton" key={index}>
                  <Skeleton className="doc-skeleton__type" />
                  <div className="doc-row__info">
                    <Skeleton className="doc-skeleton__title" />
                    <Skeleton className="doc-skeleton__meta" />
                  </div>
                  <Skeleton className="doc-skeleton__status" />
                </div>
              ))}
            </div>
          ) : docs.length ? (
            filteredDocs.length ? (
              <div className="doc-list">{filteredDocs.map(docRow)}</div>
            ) : (
              <div className="library-no-match">
                <strong>没有匹配的资料</strong>
                <span>试试其他关键词，或切换状态筛选。</span>
                <Button
                  size="sm"
                  variant="tertiary"
                  onPress={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  清除筛选
                </Button>
              </div>
            )
          ) : (
            <div className="library-empty">
              <span className="library-empty__icon">
                <UploadCloud size={24} strokeWidth={1.6} />
              </span>
              <div className="library-empty__copy">
                <strong>添加第一份资料</strong>
                <span>拖入 PDF、DOCX、Markdown 或 TXT</span>
              </div>
              <Button variant="primary" onPress={openPicker}>
                <Plus size={15} />
                选择文件
              </Button>
            </div>
          )}
        </div>
      </div>

      {dragging ? (
        <div className="drop-overlay">
          <UploadCloud size={26} strokeWidth={1.6} />
          <strong>释放以添加资料</strong>
          <span>PDF · DOCX · MD · TXT</span>
        </div>
      ) : null}

      <AlertDialog>
        <AlertDialog.Backdrop
          isOpen={pendingDelete !== null}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(null);
          }}
        >
          <AlertDialog.Container>
            <AlertDialog.Dialog className="confirm-dialog">
              <AlertDialog.CloseTrigger />
              <AlertDialog.Header>
                <AlertDialog.Icon status="danger" />
                <AlertDialog.Heading>删除这篇资料？</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p>
                  <strong>{pendingDelete?.name}</strong>
                </p>
                <p>文档、切片和向量索引会一并从本机删除。</p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="tertiary">
                  取消
                </Button>
                <Button
                  slot="close"
                  variant="danger"
                  onPress={() => {
                    if (!pendingDelete) return;
                    void deleteDocument(pendingDelete.id);
                  }}
                >
                  删除
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </div>
  );
}
