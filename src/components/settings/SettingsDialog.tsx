import { useEffect, useState } from 'react';
import { Eye, EyeOff, PlugZap, Save, Trash2 } from 'lucide-react';
import {
  Alert,
  Button,
  Chip,
  Description,
  Input,
  InputGroup,
  Label,
  ListBox,
  Modal,
  NumberField,
  Select,
  Slider,
  Spinner,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@heroui/react';
import type { AppSettings } from '@/types';
import { clearAllData } from '@/lib/db';
import { testConnection, type ConnectionTestResult } from '@/lib/llm';
import { PROVIDERS, providerById, providerOrDefault } from '@/lib/providers';
import { ragClient } from '@/lib/rag-client';
import { clearCloudConsent } from '@/lib/settings';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

export function SettingsDialog() {
  const settingsOpen = useUiStore((state) => state.settingsOpen);
  const closeSettings = useUiStore((state) => state.closeSettings);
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
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (!settingsOpen || !loaded) return;
    const provider = providerOrDefault(settings.provider);
    const providerChanged = provider.id !== settings.provider;
    setForm({
      ...settings,
      provider: provider.id,
      baseUrl: providerChanged ? provider.baseUrl : settings.baseUrl,
      model: providerChanged ? provider.model : settings.model,
    });
    setApiKey(apiKeyStored);
    setShowKey(false);
    setConfirmClear(false);
    setTestResult(null);
  }, [settingsOpen, loaded]);

  useEffect(() => {
    setForm((current) =>
      current.theme === settings.theme ? current : { ...current, theme: settings.theme },
    );
  }, [settings.theme]);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const validateModelTarget = () => {
    if (!form.baseUrl.trim() || !form.model.trim()) {
      showToast('请填写接口地址与模型名称', 'error');
      return null;
    }
    try {
      const url = new URL(form.baseUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        showToast('接口地址需要以 http 或 https 开头', 'error');
        return null;
      }
    } catch {
      showToast('接口地址格式无效', 'error');
      return null;
    }
    return { baseUrl: form.baseUrl.trim(), model: form.model.trim() };
  };

  const testModel = async () => {
    if (testing) return;
    const target = validateModelTarget();
    if (!target) return;
    const key = apiKey.trim();
    if (!key) {
      showToast('请先填写 API Key', 'error');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testConnection({ ...target, apiKey: key });
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  const submit = async () => {
    if (saving) return;
    const target = validateModelTarget();
    if (!target) return;
    setSaving(true);
    try {
      await save(
        {
          ...form,
          baseUrl: target.baseUrl,
          model: target.model,
          embeddingModel: form.embeddingModel.trim() || 'Xenova/bge-small-zh-v1.5',
          topK: Math.min(10, Math.max(1, Math.round(form.topK))),
        },
        apiKey,
      );
      showToast('设置已保存', 'success');
      closeSettings();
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
      clearCloudConsent();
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
    <Modal>
      <Modal.Backdrop
        isOpen={settingsOpen}
        onOpenChange={(open) => {
          if (!open) closeSettings();
        }}
        variant="blur"
      >
        <Modal.Container size="lg" scroll="inside">
          <Modal.Dialog className="settings-dialog">
            <Modal.Header>
              <Modal.Heading>设置</Modal.Heading>
              <Modal.CloseTrigger aria-label="关闭设置" />
            </Modal.Header>
            <Modal.Body>
              <form
                id="settings-form"
                className="settings-content"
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
                    <Alert status="default" className="settings-note">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Title>数据去向</Alert.Title>
                        <Alert.Description>
                          文档、切片、索引与对话记录保存在本机浏览器。配置模型后，提问与检索到的资料片段会发送给所选服务商用于生成回答；API Key 仅按下方设置保存在本机。
                        </Alert.Description>
                      </Alert.Content>
                    </Alert>

                    <Select
                      className="w-full"
                      aria-label="服务商"
                      value={form.provider}
                      onChange={(key) => {
                        const provider = providerById(String(key));
                        if (!provider) return;
                        setTestResult(null);
                        setForm((current) => ({
                          ...current,
                          provider: provider.id,
                          baseUrl: provider.baseUrl,
                          model: provider.model,
                        }));
                      }}
                    >
                      <Label>服务商</Label>
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          {PROVIDERS.map((provider) => (
                            <ListBox.Item
                              key={provider.id}
                              id={provider.id}
                              textValue={provider.label}
                            >
                              {provider.label}
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          ))}
                        </ListBox>
                      </Select.Popover>
                    </Select>

                    <div className="settings-grid">
                      <TextField
                        className="w-full"
                        value={form.baseUrl}
                        onChange={(value) => {
                          update('baseUrl', value);
                          setTestResult(null);
                        }}
                        isRequired
                      >
                        <Label>接口地址</Label>
                        <Input type="url" placeholder="https://api.example.com/v1" />
                        <Description>接口需允许浏览器直连（CORS）。</Description>
                      </TextField>
                      <TextField
                        className="w-full"
                        value={form.model}
                        onChange={(value) => {
                          update('model', value);
                          setTestResult(null);
                        }}
                        isRequired
                      >
                        <Label>模型</Label>
                        <Input placeholder="gpt-5.2" />
                      </TextField>
                    </div>

                    <TextField
                      className="w-full"
                      value={apiKey}
                      onChange={(value) => {
                        setApiKey(value);
                        setTestResult(null);
                      }}
                    >
                      <Label>API Key</Label>
                      <InputGroup>
                        <InputGroup.Input
                          type={showKey ? 'text' : 'password'}
                          placeholder="sk-..."
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <InputGroup.Suffix className="pe-1">
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                            onPress={() => setShowKey((value) => !value)}
                          >
                            {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                          </Button>
                        </InputGroup.Suffix>
                      </InputGroup>
                      <Description>
                        默认只保留在当前标签页；勾选记住后写入本机 localStorage。
                      </Description>
                    </TextField>

                    <div className="settings-row">
                      <div>
                        <span className="settings-row__title">记住 API Key</span>
                        <span className="settings-row__help">刷新页面后继续使用</span>
                      </div>
                      <Switch
                        size="sm"
                        isSelected={form.rememberKey}
                        onChange={(checked) => update('rememberKey', checked)}
                      >
                        <Switch.Content>
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                          <Label className="sr-only">记住 API Key</Label>
                        </Switch.Content>
                      </Switch>
                    </div>

                    <div className="settings-row">
                      <div>
                        <span className="settings-row__title">回答温度</span>
                        <span className="settings-row__help">越低越稳定，越高越发散</span>
                      </div>
                      <Slider
                        className="settings-slider"
                        value={form.temperature}
                        onChange={(value) =>
                          update(
                            'temperature',
                            Array.isArray(value) ? value[0] : value,
                          )
                        }
                        minValue={0}
                        maxValue={1}
                        step={0.1}
                        formatOptions={{
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }}
                        aria-label="回答温度"
                      >
                        <Slider.Output />
                        <Slider.Track>
                          <Slider.Fill />
                          <Slider.Thumb />
                        </Slider.Track>
                      </Slider>
                    </div>

                    <div className="settings-test">
                      <div>
                        <span className="settings-row__title">连接测试</span>
                        <span className="settings-row__help">
                          使用当前填写的地址、模型与 Key 发送一次最小请求
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        isDisabled={testing}
                        onPress={() => void testModel()}
                      >
                        {testing ? (
                          <Spinner size="sm" color="current" />
                        ) : (
                          <PlugZap size={14} />
                        )}
                        {testing ? '测试中…' : '测试连接'}
                      </Button>
                    </div>

                    {testResult ? (
                      <Alert
                        status={testResult.ok ? 'success' : 'danger'}
                        className="settings-test__result"
                      >
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Title>
                            {testResult.ok
                              ? `连接成功 · ${testResult.latencyMs}ms`
                              : '连接失败'}
                          </Alert.Title>
                          <Alert.Description>{testResult.detail}</Alert.Description>
                        </Alert.Content>
                      </Alert>
                    ) : null}
                  </div>
                </section>

                <section className="settings-section" aria-labelledby="retrieval-heading">
                  <div className="settings-section__head">
                    <h2 id="retrieval-heading">检索</h2>
                  </div>
                  <div className="settings-card">
                    <div className="settings-grid settings-grid--compact">
                      <NumberField
                        className="w-full"
                        value={form.topK}
                        onChange={(value) => update('topK', value)}
                        minValue={1}
                        maxValue={10}
                      >
                        <Label>引用数量</Label>
                        <NumberField.Group>
                          <NumberField.DecrementButton />
                          <NumberField.Input />
                          <NumberField.IncrementButton />
                        </NumberField.Group>
                      </NumberField>
                      <div className="field">
                        <span className="field__label">
                          向量模型
                          <Chip size="sm" variant="soft" color="accent">
                            内置
                          </Chip>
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
                    <ToggleButtonGroup
                      size="sm"
                      selectionMode="single"
                      disallowEmptySelection
                      aria-label="主题"
                      className="segmented-control"
                      selectedKeys={new Set([form.theme])}
                      onSelectionChange={(keys) => {
                        const [next] = Array.from(keys);
                        if (next !== 'system' && next !== 'light' && next !== 'dark') return;
                        update('theme', next);
                        void setTheme(next).catch(() =>
                          showToast('主题保存失败', 'error'),
                        );
                      }}
                    >
                      <ToggleButton id="system">跟随系统</ToggleButton>
                      <ToggleButton id="light">浅色</ToggleButton>
                      <ToggleButton id="dark">深色</ToggleButton>
                    </ToggleButtonGroup>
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
                    {confirmClear ? (
                      <Alert status="danger" className="settings-confirm">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Title>清除全部本地数据？</Alert.Title>
                          <Alert.Description>
                            文档、索引、会话与密钥将被永久删除，无法撤销。
                          </Alert.Description>
                        </Alert.Content>
                        <div className="settings-confirm__actions">
                          <Button
                            size="sm"
                            variant="tertiary"
                            onPress={() => setConfirmClear(false)}
                          >
                            取消
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onPress={() => void wipe()}
                          >
                            确认清除
                          </Button>
                        </div>
                      </Alert>
                    ) : (
                      <div className="settings-row settings-row--danger">
                        <div>
                          <span className="settings-row__title">清除本机数据</span>
                          <span className="settings-row__help">
                            删除文档、索引、会话、密钥与模型缓存
                          </span>
                        </div>
                        <Button
                          variant="danger-soft"
                          onPress={() => setConfirmClear(true)}
                        >
                          <Trash2 size={14} />
                          清除
                        </Button>
                      </div>
                    )}
                  </div>
                </section>
              </form>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" onPress={closeSettings}>
                取消
              </Button>
              <Button
                variant="primary"
                isPending={saving}
                onPress={() => void submit()}
              >
                {saving ? <Spinner size="sm" color="current" /> : <Save size={15} />}
                保存
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
