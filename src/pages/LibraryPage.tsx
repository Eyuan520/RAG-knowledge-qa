import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { KnowledgeDoc } from '@/types';
import { DOC_TYPE_LABEL } from '@/types';
import { Button, IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { cn } from '@/lib/cn';
import {
  formatBytes,
  formatRelativeTime,
} from '@/lib/utils';
import { useLibraryStore } from '@/stores/library';
import { useUiStore } from '@/stores/ui';

const STATUS_LABEL: Record<KnowledgeDoc['status'], string> = {
  parsing: '解析中',
  chunking: '切片中',
  embedding: '向量化',
  ready: '已就绪',
  error: '处理失败',
};

export function LibraryPage() {
  const navigate = useNavigate();
  const docs = useLibraryStore((state) => state.docs);
  const loaded = useLibraryStore((state) => state.loaded);
  const processing = useLibraryStore((state) => state.processing);
  const addFiles = useLibraryStore((state) => state.addFiles);
  const deleteDocument = useLibraryStore((state) => state.deleteDocument);
  const showToast = useUiStore((state) => state.showToast);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<KnowledgeDoc | null>(null);

  const readyCount = docs.filter((doc) => doc.status === 'ready').length;
  const chunkCount = docs.reduce((total, doc) => total + doc.chunkCount, 0);

  const handleFiles = (files: FileList | File[]) => {
    const result = addFiles(Array.from(files));
    if (result.rejected.length) {
      showToast(`不支持 ${result.rejected.join('、')}`, 'error');
    }
  };

  const openPicker = () => fileInput.current?.click();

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
            <strong>{doc.name}</strong>
            <span className="doc-row__meta">
              {formatBytes(doc.size)}
              {doc.chunkCount ? ` · ${doc.chunkCount} 个切片` : ''}
              {` · ${formatRelativeTime(doc.updatedAt)}`}
            </span>
            {busy ? (
              <span className="doc-row__progress">
                <span className="progress">
                  <span
                    className="progress__bar"
                    style={{ width: `${Math.max(3, Math.round(doc.progress * 100))}%` }}
                  />
                </span>
                <span>{Math.round(doc.progress * 100)}%</span>
              </span>
            ) : null}
            {doc.status === 'error' && doc.error ? (
              <span className="doc-row__error">{doc.error}</span>
            ) : null}
          </span>
        </button>
        <span className={cn('doc-status', `doc-status--${doc.status}`)}>
          {busy ? <span className="spinner" /> : <span className="status-dot" />}
          {STATUS_LABEL[doc.status]}
          {busy ? ` ${Math.round(doc.progress * 100)}%` : ''}
        </span>
        <IconButton
          label={`删除 ${doc.name}`}
          disabled={busy}
          onClick={() => setPendingDelete(doc)}
        >
          <Trash2 size={15} />
        </IconButton>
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
            <Button variant="primary" onClick={openPicker}>
              <Plus size={15} />
              <span className="btn-label">添加资料</span>
            </Button>
          </>
        }
      />

      <div className="page-scroll">
        <div className="page-content library-content">
          {!loaded ? (
            <div className="library-loading">
              <span className="spinner" />
            </div>
          ) : docs.length ? (
            <div className="doc-list">{docs.map(docRow)}</div>
          ) : (
            <button type="button" className="library-empty" onClick={openPicker}>
              <span className="library-empty__icon">
                <UploadCloud size={24} strokeWidth={1.6} />
              </span>
              <span>
                <strong>添加第一份资料</strong>
                <span>拖入 PDF、DOCX、Markdown 或 TXT</span>
              </span>
            </button>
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

      <Modal
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        labelledBy="delete-doc-title"
      >
        <div className="modal__head">
          <span className="modal__icon modal__icon--danger">
            <Trash2 size={17} />
          </span>
          <div>
            <h2 className="modal__title" id="delete-doc-title">
              删除这篇资料？
            </h2>
          </div>
        </div>
        <div className="modal__body">
          <strong>{pendingDelete?.name}</strong>
          <p>文档、切片和向量索引会一并从本机删除。</p>
        </div>
        <div className="modal__foot">
          <Button variant="ghost" onClick={() => setPendingDelete(null)}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!pendingDelete) return;
              const id = pendingDelete.id;
              setPendingDelete(null);
              void deleteDocument(id);
            }}
          >
            删除
          </Button>
        </div>
      </Modal>
    </div>
  );
}
