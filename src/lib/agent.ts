import type {
  AgentStep,
  AppSettings,
  ChatMessage,
  Citation,
} from '@/types';
import {
  executeTool,
  AGENT_TOOLS,
  TOOL_LABELS,
  type RegisteredSource,
  type ToolContext,
} from '@/lib/tools';
import { type LLMMessage, streamCompletion } from '@/lib/llm';
import { uid, isAbortError, stableStringify } from '@/lib/utils';

const MAX_STEPS = 8;
const AGENT_SYSTEM_PROMPT = `你是知识库深度分析助手，在浏览器本地知识库中完成多步分析。
请遵守：
1. 涉及文档事实、参数、编号或比较时，先调用工具检索，不要依赖自己的知识。
2. 只使用工具返回的资料作为事实依据；资料不足时明确说明。
3. 引用资料时使用工具返回的 ref 编号，在句末标注 [1] [2]。
4. 可以使用 calculator 计算、render_chart 展示数据，但不要为了展示而调用。
5. 最终回答简洁、直接，优先使用列表或表格。`;

export interface AgentCallbacks {
  onPhase: (phase: ChatMessage['phase']) => void;
  onDraftReset: () => void;
  onDraft: (delta: string) => void;
  onStep: (step: AgentStep) => void;
  onCitations: (citations: Citation[]) => void;
  confirm: ToolContext['confirm'];
}

export interface AgentOptions {
  settings: AppSettings;
  apiKey: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  query: string;
  signal: AbortSignal;
  callbacks: AgentCallbacks;
}

export interface AgentOutcome {
  content: string;
  citations: Citation[];
  steps: AgentStep[];
  guard?: 'loop' | 'max-steps';
}

function parseArgumentsForTrace(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Keep the raw input visible when the model sends invalid JSON.
  }
  return { raw };
}

function abortPromise(signal: AbortSignal) {
  return new Promise<never>((_, reject) => {
    if (signal.aborted) {
      reject(new DOMException('已停止', 'AbortError'));
      return;
    }
    signal.addEventListener(
      'abort',
      () => reject(new DOMException('已停止', 'AbortError')),
      { once: true },
    );
  });
}

export async function runAgent(options: AgentOptions): Promise<AgentOutcome> {
  const { settings, callbacks, signal } = options;
  const citations: Citation[] = [];
  const citationMap = new Map<string, RegisteredSource & { citation: Citation }>();
  const steps: AgentStep[] = [];
  const historyMessages: LLMMessage[] = options.history.slice(-6).map((message) => ({
    role: message.role,
    content: message.content,
  }));

  const messages: LLMMessage[] = [
    { role: 'system', content: AGENT_SYSTEM_PROMPT },
    ...historyMessages,
    { role: 'user', content: options.query },
  ];

  const registerSources = (incoming: Citation[]) => {
    const registered: RegisteredSource[] = [];
    let changed = false;
    for (const citation of incoming) {
      const existing = citationMap.get(citation.chunkId);
      if (existing) {
        registered.push({ ref: existing.ref, citation: existing.citation });
        continue;
      }
      const entry = { ref: citations.length + 1, citation };
      citations.push(citation);
      citationMap.set(citation.chunkId, entry);
      registered.push({ ref: entry.ref, citation });
      changed = true;
    }
    if (changed) callbacks.onCitations([...citations]);
    return registered;
  };

  const confirm: ToolContext['confirm'] = async (request) => {
    const approved = await Promise.race([
      callbacks.confirm(request),
      abortPromise(signal),
    ]);
    return approved;
  };

  const upsertStep = (step: AgentStep) => {
    const index = steps.findIndex((item) => item.id === step.id);
    if (index >= 0) steps[index] = step;
    else steps.push(step);
    callbacks.onStep(step);
  };

  const finishGuard = (message: string, guard: 'loop' | 'max-steps'): AgentOutcome => {
    callbacks.onPhase('writing');
    callbacks.onDraftReset();
    callbacks.onDraft(message);
    upsertStep({
      id: uid('output'),
      kind: 'output',
      content: guard === 'loop' ? '触发循环保护' : '达到步数上限',
      status: 'error',
      startedAt: Date.now(),
    });
    return { content: message, citations, steps, guard };
  };

  let lastSignature = '';
  let toolStepCount = 0;

  for (let turn = 1; turn <= MAX_STEPS; turn += 1) {
    if (signal.aborted) throw new DOMException('已停止', 'AbortError');
    if (toolStepCount >= MAX_STEPS) {
      return finishGuard(
        '已达到 8 步工具调用上限，执行记录已保留。请缩小问题范围后重试。',
        'max-steps',
      );
    }
    callbacks.onPhase(turn === 1 ? 'thinking' : 'tools');
    callbacks.onDraftReset();

    const stepController = new AbortController();
    const timeout = window.setTimeout(() => stepController.abort(), 30_000);
    const requestSignal = AbortSignal.any([signal, stepController.signal]);

    let result;
    try {
      result = await streamCompletion({
        baseUrl: settings.baseUrl,
        apiKey: options.apiKey,
        model: settings.model,
        messages,
        tools: AGENT_TOOLS,
        temperature: settings.temperature,
        signal: requestSignal,
        onDelta: callbacks.onDraft,
      });
    } catch (error) {
      if (isAbortError(error) && !signal.aborted) {
        throw new Error('单步执行超过 30 秒，已中断');
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }

    if (result.toolCalls.length) {
      callbacks.onPhase('tools');
      if (toolStepCount + result.toolCalls.length > MAX_STEPS) {
        return finishGuard(
          '已达到 8 步工具调用上限，执行记录已保留。请缩小问题范围后重试。',
          'max-steps',
        );
      }
      toolStepCount += result.toolCalls.length;
      if (result.content.trim()) {
        upsertStep({
          id: uid('thought'),
          kind: 'thought',
          content: result.content.trim(),
          status: 'done',
          startedAt: Date.now(),
        });
      }

      messages.push({
        role: 'assistant',
        content: result.content || null,
        tool_calls: result.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: call.arguments },
        })),
      });

      for (const call of result.toolCalls) {
        if (signal.aborted) throw new DOMException('已停止', 'AbortError');
        const signature = `${call.name}:${stableStringify(parseArgumentsForTrace(call.arguments))}`;
        const toolStep: AgentStep = {
          id: uid('tool'),
          kind: 'tool',
          name: call.name,
          args: parseArgumentsForTrace(call.arguments),
          status: 'running',
          startedAt: Date.now(),
        };
        upsertStep(toolStep);

        if (signature === lastSignature) {
          const stopped: AgentStep = {
            ...toolStep,
            status: 'error',
            result: '连续两次调用相同工具与参数，已按死循环保护中断。',
            durationMs: Date.now() - toolStep.startedAt,
          };
          upsertStep(stopped);
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify({ error: '检测到重复调用，已停止' }),
          });
          return finishGuard(
            '检测到重复的工具调用，已停止 Agent。执行记录已保留。',
            'loop',
          );
        }
        lastSignature = signature;

        try {
          const toolResult = await executeTool(call.name, call.arguments, {
            settings,
            signal,
            confirm,
            registerSources,
          });
          const denied = /^\{"denied":true/.test(toolResult.content);
          const observationStatus = denied ? 'denied' : 'done';
          const toolLabel = TOOL_LABELS[call.name] ?? call.name;
          upsertStep({
            ...toolStep,
            status: observationStatus,
            result: toolResult.content,
            durationMs: Date.now() - toolStep.startedAt,
          });
          upsertStep({
            id: uid('observation'),
            kind: 'observation',
            content: denied ? '用户拒绝了操作' : `${toolLabel}完成`,
            result: toolResult.content,
            chart: toolResult.chart,
            status: observationStatus === 'denied' ? 'denied' : 'done',
            startedAt: Date.now(),
          });
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: toolResult.content,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (isAbortError(error) && signal.aborted) throw error;
          upsertStep({
            ...toolStep,
            status: 'error',
            result: message,
            durationMs: Date.now() - toolStep.startedAt,
          });
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify({ error: message }),
          });
        }
      }
      continue;
    }

    const content = result.content.trim();
    if (!content) throw new Error('模型没有返回回答，请重试');
    upsertStep({
      id: uid('output'),
      kind: 'output',
      content: '回答完成',
      status: 'done',
      startedAt: Date.now(),
    });
    return { content, citations, steps };
  }

  return finishGuard(
    '已达到 8 步上限，执行记录已保留。请缩小问题范围后重试。',
    'max-steps',
  );
}
