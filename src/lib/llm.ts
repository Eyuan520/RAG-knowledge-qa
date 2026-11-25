export interface LLMToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

export interface LLMToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface StreamOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LLMMessage[];
  tools?: LLMToolDefinition[];
  temperature?: number;
  signal?: AbortSignal;
  onDelta?: (delta: string) => void;
}

export interface StreamResult {
  content: string;
  toolCalls: LLMToolCall[];
}

function endpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  return `${trimmed}/chat/completions`;
}

async function errorMessage(response: Response) {
  const raw = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error?.message) return parsed.error.message;
    if (parsed.message) return parsed.message;
  } catch {
    // Fall through to a compact text response.
  }
  return raw.slice(0, 400) || `请求失败（HTTP ${response.status}）`;
}

interface ToolCallBuffer {
  id: string;
  name: string;
  arguments: string;
}

function collectToolCalls(
  map: Map<number, ToolCallBuffer>,
  fragments: Array<{
    index?: number;
    id?: string;
    function?: { name?: string; arguments?: string };
  }>,
) {
  for (const fragment of fragments) {
    const index = fragment.index ?? 0;
    const current = map.get(index) ?? { id: '', name: '', arguments: '' };
    if (fragment.id) current.id = fragment.id;
    if (fragment.function?.name) current.name += fragment.function.name;
    if (fragment.function?.arguments) {
      current.arguments += fragment.function.arguments;
    }
    map.set(index, current);
  }
}

function toToolCalls(map: Map<number, ToolCallBuffer>) {
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, item]) => ({
      id: item.id || `tool-${index}-${Date.now()}`,
      name: item.name,
      arguments: item.arguments || '{}',
    }))
    .filter((item) => item.name);
}

export async function streamCompletion(options: StreamOptions): Promise<StreamResult> {
  const response = await fetch(endpoint(options.baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      temperature: options.temperature ?? 0.2,
      stream: true,
      ...(options.tools?.length ? { tools: options.tools, tool_choice: 'auto' } : {}),
    }),
    signal: options.signal,
  });

  if (!response.ok) throw new Error(await errorMessage(response));

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const payload = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };
    const message = payload.choices?.[0]?.message;
    const content = message?.content ?? '';
    if (content) options.onDelta?.(content);
    return {
      content,
      toolCalls:
        message?.tool_calls?.map((call, index) => ({
          id: call.id || `tool-${index}`,
          name: call.function?.name ?? '',
          arguments: call.function?.arguments ?? '{}',
        })) ?? [],
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const toolCalls = new Map<number, ToolCallBuffer>();
  let content = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const payload = JSON.parse(data) as {
          choices?: Array<{
            delta?: {
              content?: string | Array<{ type?: string; text?: string }>;
              tool_calls?: Array<{
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
          }>;
        };
        const delta = payload.choices?.[0]?.delta;
        if (!delta) continue;
        let text = '';
        if (typeof delta.content === 'string') text = delta.content;
        else if (Array.isArray(delta.content)) {
          text = delta.content.map((part) => part.text ?? '').join('');
        }
        if (text) {
          content += text;
          options.onDelta?.(text);
        }
        if (delta.tool_calls) collectToolCalls(toolCalls, delta.tool_calls);
      } catch {
        // Ignore incomplete or provider-specific SSE frames.
      }
    }
  }

  return { content, toolCalls: toToolCalls(toolCalls) };
}
