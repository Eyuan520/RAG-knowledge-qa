import type {
  AppSettings,
  ChartSpec,
  Citation,
} from '@/types';
import { calculate } from '@/lib/calculator';
import { getChunksByDoc, getDoc } from '@/lib/db';
import type { LLMToolDefinition } from '@/lib/llm';
import { retrieve, formatSourceLocation } from '@/lib/retrieval';

export interface ConfirmRequest {
  tool: string;
  label: string;
  detail: string;
}

export interface RegisteredSource {
  ref: number;
  citation: Citation;
}

export interface ToolContext {
  settings: AppSettings;
  signal: AbortSignal;
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  registerSources: (citations: Citation[]) => RegisteredSource[];
}

export interface ToolResult {
  content: string;
  chart?: ChartSpec;
}

export const TOOL_LABELS: Record<string, string> = {
  search_knowledge_base: '检索知识库',
  read_document_section: '读取文档',
  calculator: '计算',
  get_datetime: '获取时间',
  render_chart: '生成图表',
  fetch_url: '访问网页',
  read_local_file: '读取本地文件',
};

export const AGENT_TOOLS: LLMToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description:
        '在当前本地知识库中做混合语义检索。用于查找回答所需的事实、型号、参数或原文。可多次使用不同关键词。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '检索问题或关键词' },
          top_k: {
            type: 'number',
            description: '返回片段数量，1 到 8，默认使用用户设置',
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_document_section',
      description: '按文档 ID 和切片序号读取相邻原文，用于核对上下文。',
      parameters: {
        type: 'object',
        properties: {
          doc_id: { type: 'string', description: '检索结果中的 doc_id' },
          start_seq: { type: 'number', description: '起始切片序号' },
          count: { type: 'number', description: '读取切片数量，1 到 6' },
        },
        required: ['doc_id', 'start_seq'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculator',
      description: '执行四则运算、乘方，或换算常见长度、质量、数据、能量、功率、时间和温度单位。',
      parameters: {
        type: 'object',
        properties: {
          expression: {
            type: 'string',
            description: '例如 12.5*8+3.2，或 10 kWh to MJ',
          },
        },
        required: ['expression'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_datetime',
      description: '获取当前日期与时间，可按 IANA 时区返回。',
      parameters: {
        type: 'object',
        properties: {
          timezone: { type: 'string', description: '例如 Asia/Shanghai，默认本地时区' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_chart',
      description: '在回答旁渲染柱状图或折线图。仅当数据适合比较或趋势时使用。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['bar', 'line'] },
          title: { type: 'string' },
          data: {
            type: 'array',
            maxItems: 20,
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'number' },
              },
              required: ['label', 'value'],
              additionalProperties: false,
            },
          },
        },
        required: ['type', 'title', 'data'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description:
        '访问一个公开网页并提取文本。目标网站需要允许跨域访问；每次调用前必须由用户确认。',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: '完整的 http 或 https 地址' },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_local_file',
      description:
        '请用户选择一个本地文本文件供分析。浏览器会先征求用户确认；不可访问任意路径。',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
];

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('工具参数必须是 JSON 对象');
  }
  return parsed as Record<string, unknown>;
}

function requireString(args: Record<string, unknown>, key: string) {
  const value = args[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`参数 ${key} 必须是非空字符串`);
  }
  return value.trim();
}

function optionalNumber(args: Record<string, unknown>, key: string) {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`参数 ${key} 必须是数字`);
  }
  return value;
}

function stripHtml(html: string) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('script,style,noscript,svg,nav,footer,header').forEach((node) =>
    node.remove(),
  );
  return (parsed.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

async function fetchUrl(url: string, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(30_000);
  const combined = AbortSignal.any([signal, timeout]);
  const response = await fetch(url, {
    signal: combined,
    mode: 'cors',
    credentials: 'omit',
    redirect: 'follow',
  });
  if (!response.ok) throw new Error(`目标网页返回 HTTP ${response.status}`);
  const contentType = response.headers.get('content-type') ?? '';
  const raw = await response.text();
  const text = contentType.includes('html') ? stripHtml(raw) : raw;
  return text.slice(0, 8_000);
}

interface FilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<Array<{ getFile: () => Promise<File> }>>;
}

async function readLocalFile() {
  const picker = (window as FilePickerWindow).showOpenFilePicker;
  if (!picker) throw new Error('当前浏览器不支持文件选择授权');
  const handles = await picker({
    multiple: false,
    types: [
      {
        description: '文本文件',
        accept: {
          'text/plain': ['.txt', '.md', '.csv', '.json', '.log', '.yaml', '.yml'],
        },
      },
    ],
  });
  const file = await handles[0]?.getFile();
  if (!file) throw new Error('未选择文件');
  if (file.size > 2_000_000) throw new Error('本地文件超过 2 MB 读取上限');
  const text = await file.text();
  return { name: file.name, text: text.slice(0, 30_000), truncated: text.length > 30_000 };
}

export async function executeTool(
  name: string,
  rawArgs: string,
  context: ToolContext,
): Promise<ToolResult> {
  const args = parseArgs(rawArgs);

  if (name === 'search_knowledge_base') {
    const query = requireString(args, 'query');
    const topK = Math.min(8, Math.max(1, optionalNumber(args, 'top_k') ?? context.settings.topK));
    const citations = await retrieve(query, { ...context.settings, topK });
    const sources = context.registerSources(citations);
    return {
      content: JSON.stringify({
        query,
        hit_count: sources.length,
        sources: sources.map(({ ref, citation }) => ({
          ref,
          doc_id: citation.docId,
          location: formatSourceLocation(citation),
          section: citation.seq,
          text: citation.text,
        })),
        ...(sources.length
          ? { note: '回答时请使用 sources 中的 ref 编号标注引用。' }
          : { note: '没有命中资料，请如实说明。' }),
      }),
    };
  }

  if (name === 'read_document_section') {
    const docId = requireString(args, 'doc_id');
    const startSeq = Math.max(0, Math.floor(optionalNumber(args, 'start_seq') ?? 0));
    const count = Math.min(6, Math.max(1, optionalNumber(args, 'count') ?? 2));
    const [doc, chunks] = await Promise.all([getDoc(docId), getChunksByDoc(docId)]);
    if (!doc) throw new Error('文档不存在或已被删除');
    const selected = chunks.filter(
      (chunk) => chunk.seq >= startSeq && chunk.seq < startSeq + count,
    );
    if (!selected.length) return { content: JSON.stringify({ error: '该范围没有切片' }) };

    const citations: Citation[] = selected.map((chunk) => ({
      chunkId: chunk.id,
      docId: doc.id,
      docName: doc.name,
      page: chunk.page,
      headingPath: chunk.headingPath,
      snippet: chunk.text.slice(0, 260),
      text: chunk.text,
      seq: chunk.seq,
      score: 0.5,
      vectorScore: 0,
      keywordScore: 0,
    }));
    const sources = context.registerSources(citations);
    return {
      content: JSON.stringify({
        doc_id: doc.id,
        doc_name: doc.name,
        sections: sources.map(({ ref, citation }) => ({
          ref,
          section: citation.seq,
          page: citation.page,
          heading_path: citation.headingPath,
          text: citation.text,
        })),
      }),
    };
  }

  if (name === 'calculator') {
    const expression = requireString(args, 'expression');
    return { content: JSON.stringify(calculate(expression)) };
  }

  if (name === 'get_datetime') {
    const timezone =
      typeof args.timezone === 'string' && args.timezone.trim()
        ? args.timezone.trim()
        : Intl.DateTimeFormat().resolvedOptions().timeZone;
    const now = new Date();
    const formatted = new Intl.DateTimeFormat('zh-CN', {
      dateStyle: 'full',
      timeStyle: 'long',
      timeZone: timezone,
    }).format(now);
    return {
      content: JSON.stringify({
        timezone,
        iso: now.toISOString(),
        formatted,
      }),
    };
  }

  if (name === 'render_chart') {
    const type = args.type;
    const title = requireString(args, 'title');
    if (type !== 'bar' && type !== 'line') throw new Error('图表类型仅支持 bar 或 line');
    if (!Array.isArray(args.data) || args.data.length < 1 || args.data.length > 20) {
      throw new Error('图表数据需要 1 到 20 项');
    }
    const data = args.data.map((item) => {
      if (!item || typeof item !== 'object') throw new Error('图表数据格式错误');
      const row = item as Record<string, unknown>;
      if (typeof row.label !== 'string' || typeof row.value !== 'number') {
        throw new Error('图表数据需要 label 和 value');
      }
      return { label: row.label, value: row.value };
    });
    const chart: ChartSpec = { type, title, data };
    return {
      content: JSON.stringify({ rendered: true, chart }),
      chart,
    };
  }

  if (name === 'fetch_url') {
    const url = requireString(args, 'url');
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('URL 格式无效');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('仅支持 http 或 https 地址');
    }
    const approved = await context.confirm({
      tool: name,
      label: '访问外部网页',
      detail: parsed.toString(),
    });
    if (!approved) return { content: JSON.stringify({ denied: true, message: '用户已拒绝访问' }) };
    const text = await fetchUrl(parsed.toString(), context.signal);
    return { content: JSON.stringify({ url: parsed.toString(), text }) };
  }

  if (name === 'read_local_file') {
    const approved = await context.confirm({
      tool: name,
      label: '读取本地文件',
      detail: '接下来浏览器会让你选择一份本地文本文件。',
    });
    if (!approved) return { content: JSON.stringify({ denied: true, message: '用户已拒绝读取' }) };
    const file = await readLocalFile();
    return { content: JSON.stringify(file) };
  }

  throw new Error(`未知工具：${name}`);
}
