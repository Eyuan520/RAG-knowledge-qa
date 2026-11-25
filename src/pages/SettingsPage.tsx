import { useEffect, useState } from 'react';
import { Eye, EyeOff, Save, ShieldAlert, Trash2 } from 'lucide-react';
import type { AppSettings } from '@/types';
import { Button, IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { clearAllData } from '@/lib/db';
import { PROVIDERS, providerById } from '@/lib/providers';
import { ragClient } from '@/lib/rag-client';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

export function SettingsPage() {
  const loaded = useSettingsStore((state) => state.loaded);
  const settings = useSettingsStore((state) => state.settings);
  const apiKeyStored = useSettingsStore((state) => state.apiKey);
  const save = useSettingsStore((state) => state.save);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const docs = useLibraryStore((state) => state.docs);
  const processing = useLibraryStore((state) => state.processing);
  const conversations = useChatStore((state) => state.conversations);
  const isStreaming = useChatStore((state) => state.isStreaming);
  const showToast = useUiStore((state) => state.showToast);
  const [form, setForm] = useState<AppSettings>(settings);
  const [apiKey, setApiKey] = useState(apiKeyStored);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    setForm(settings);
    setApiKey(apiKeyStored);
  }, [loaded]);

  useEffect(() => {
    setForm((current) =>
      current.theme === settings.theme ? current : { ...current, theme: settings.theme },
    );
  }, [settings.theme]);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async () => {
    if (saving) return;
    if (!form.baseUrl.trim() || !form.model.trim()) {
      showToast('请填写接口地址与模型名称', 'error');
      return;
    }
    try {
      const url = new URL(form.baseUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        showToast('接口地址需要以 http 或 https 开头', 'error');
        return;
      }
    } catch {
      showToast('接口地址格式无效', 'error');
      return;
    }
    setSaving(true);
    try {
      await save(
        {
          ...form,
          embeddingModel: form.embeddingModel.trim() || 'Xenova/bge-small-zh-v1.5',
          topK: Math.min(10, Math.max(1, Math.round(form.topK))),
        },
        apiKey,
      );
      showToast('设置已保存', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const wipe = async () => {
    if (isStreaming) {
      showToast('请先停止当前回答', 'error');
      setConfirmClear(false);
      return;
    }
    if (processing) {
      showToast('请等待文件处理完成', 'error');
      setConfirmClear(false);
      return;
    }
    try {
      await clearAllData();
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      localStorage.removeItem('zhizhan.theme');
      useChatStore.getState().reset();
      useLibraryStore.getState().reset();
      useSettingsStore.getState().reset();
      ragClient.destroy();
      setConfirmClear(false);
      window.location.hash = '';
      window.location.reload();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '清除失败', 'error');
    }
  };

  const chunkCount = docs.reduce((total, doc) => total + doc.chunkCount, 0);

  return (
    <div className="page settings-page">
      <PageHeader
        title="设置"
        actions={
          <Button
            variant="primary"
            form="settings-form"
            disabled={saving}
            onClick={() => void submit()}
          >
            {saving ? <span className="spinner" /> : <Save size={15} />}
            保存
          </Button>
        }
      />
      <div className="page-scroll">
        <form
          id="settings-form"
          className="page-content settings-content"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <section className="settings-section" aria-labelledby="model-heading">
            <div className="settings-section__head">
              <h2 id="model-heading">生成模型</h2>
            </div>
            <div className="settings-card">
              <div className="field">
                <label className="field__label" htmlFor="provider">
                  服务商
                </label>
                <select
                  id="provider"
                  className="select"
                  value={form.provider}
                  onChange={(event) => {
                    const provider = providerById(event.target.value);
                    if (!provider) return;
                    setForm((current) => ({
                      ...current,
                      provider: provider.id,
                      ...(provider.id !== 'custom'
                        ? { baseUrl: provider.baseUrl, model: provider.model }
                        : {}),
                    }));
                  }}
                >
                  {PROVIDERS.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-grid">
                <div className="field">
                  <label className="field__label" htmlFor="base-url">
                    接口地址
                  </label>
                  <input
                    id="base-url"
                    className="input"
                    type="url"
                    required
                    value={form.baseUrl}
                    onChange={(event) => update('baseUrl', event.target.value)}
                    placeholder="https://api.example.com/v1"
                  />
                  <span className="field__hint">接口需允许浏览器直连（CORS）。</span>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="model-name">
                    模型
                  </label>
                  <input
                    id="model-name"
                    className="input"
                    required
                    value={form.model}
                    onChange={(event) => update('model', event.target.value)}
                    placeholder="gpt-4o-mini"
                  />
                </div>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="api-key">
                  API Key
                </label>
                <div className="input-group">
                  <input
                    id="api-key"
                    className="input"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="sk-..."
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <IconButton
                    label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    className="input-group__action"
                    onClick={() => setShowKey((value) => !value)}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </IconButton>
                </div>
                <span className="field__hint">
                  默认只保留在当前标签页；勾选记住后写入本机 localStorage。
                </span>
              </div>

              <div className="settings-row">
                <div>
                  <span className="settings-row__title">记住 API Key</span>
                  <span className="settings-row__help">刷新页面后继续使用</span>
                </div>
                <Switch
                  label="记住 API Key"
                  checked={form.rememberKey}
                  onChange={(checked) => update('rememberKey', checked)}
                />
              </div>

              <div className="settings-row">
                <div>
                  <span className="settings-row__title">回答温度</span>
                  <span className="settings-row__help">越低越稳定，越高越发散</span>
                </div>
                <div className="range-field">
                  <input
                    className="range"
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={form.temperature}
                    aria-label="回答温度"
                    onChange={(event) =>
                      update('temperature', Number(event.target.value))
                    }
                  />
                  <span className="range-field__value">{form.temperature.toFixed(1)}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="retrieval-heading">
            <div className="settings-section__head">
              <h2 id="retrieval-heading">检索</h2>
            </div>
            <div className="settings-card">
              <div className="settings-grid settings-grid--compact">
                <div className="field">
                  <label className="field__label" htmlFor="top-k">
                    引用数量
                  </label>
                  <input
                    id="top-k"
                    className="input"
                    type="number"
                    min={1}
                    max={10}
                    value={form.topK}
                    onChange={(event) => update('topK', Number(event.target.value))}
                  />
                </div>
                <div className="field">
                  <span className="field__label">
                    向量模型
                    <span className="badge">内置</span>
                  </span>
                  <div className="settings-static">BGE Small 中文 · 量化 ONNX</div>
                </div>
              </div>
              <p className="field__hint">
                首次处理文档时在浏览器内加载并缓存；不可用时自动回退到轻量向量，关键词检索始终保留。
              </p>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="appearance-heading">
            <div className="settings-section__head">
              <h2 id="appearance-heading">外观</h2>
            </div>
            <div className="settings-card settings-row">
              <div>
                <span className="settings-row__title">主题</span>
              </div>
              <Segmented
                label="主题"
                value={form.theme}
                options={[
                  { value: 'system', label: '跟随系统' },
                  { value: 'light', label: '浅色' },
                  { value: 'dark', label: '深色' },
                ]}
                onChange={(theme) => {
                  update('theme', theme);
                  void setTheme(theme).catch(() =>
                    showToast('主题保存失败', 'error'),
                  );
                }}
              />
            </div>
          </section>

          <section className="settings-section" aria-labelledby="data-heading">
            <div className="settings-section__head">
              <h2 id="data-heading">本地数据</h2>
            </div>
            <div className="settings-card">
              <div className="settings-stats">
                <div>
                  <strong>{docs.length}</strong>
                  <span>文档</span>
                </div>
                <div>
                  <strong>{chunkCount}</strong>
                  <span>切片</span>
                </div>
                <div>
                  <strong>{conversations.length}</strong>
                  <span>会话</span>
                </div>
              </div>
              <div className="settings-row settings-row--danger">
                <div>
                  <span className="settings-row__title">清除本机数据</span>
                  <span className="settings-row__help">
                    删除文档、索引、会话、密钥与模型缓存
                  </span>
                </div>
                <Button
                  variant="secondary"
                  className="settings-danger"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={14} />
                  清除
                </Button>
              </div>
            </div>
          </section>
        </form>
      </div>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        labelledBy="clear-data-title"
      >
        <div className="modal__head">
          <span className="modal__icon modal__icon--danger">
            <ShieldAlert size={18} />
          </span>
          <div>
            <h2 className="modal__title" id="clear-data-title">
              清除全部本地数据？
            </h2>
          </div>
        </div>
        <div className="modal__body">
          <p>
            {docs.length} 篇文档、{chunkCount} 个切片和 {conversations.length} 个会话将被永久删除。
          </p>
          <p className="modal__paragraph">此操作无法撤销。</p>
        </div>
        <div className="modal__foot">
          <Button variant="ghost" onClick={() => setConfirmClear(false)}>
            取消
          </Button>
          <Button variant="danger" onClick={() => void wipe()}>
            清除全部数据
          </Button>
        </div>
      </Modal>
    </div>
  );
}
