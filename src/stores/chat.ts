import { create } from 'zustand';
import type {
  AgentStep,
  ChatMessage,
  ChatMode,
  Citation,
  Conversation,
} from '@/types';
import type { ConfirmRequest } from '@/lib/tools';
import { runAgent } from '@/lib/agent';
import {
  deleteConversationData,
  deleteMessage,
  getConversations,
  getMessages,
  putConversation,
  putMessage,
} from '@/lib/db';
import { streamCompletion } from '@/lib/llm';
import {
  buildRagUserPrompt,
  formatSourceLocation,
  RAG_SYSTEM_PROMPT,
  retrieve,
} from '@/lib/retrieval';
import { isAbortError, truncate, uid } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';

export interface PendingConfirmation {
  request: ConfirmRequest;
  resolve: (allowed: boolean) => void;
}

interface ChatState {
  conversations: Conversation[];
  activeId: string | null;
  messagesByConversation: Record<string, ChatMessage[]>;
  loaded: boolean;
  messagesLoading: boolean;
  draftMode: ChatMode;
  isStreaming: boolean;
  streamingConversationId: string | null;
  pendingConfirmation: PendingConfirmation | null;
  abortController: AbortController | null;
  initialize: () => Promise<void>;
  createConversation: (mode?: ChatMode) => Promise<string>;
  selectConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  setMode: (mode: ChatMode) => Promise<void>;
  sendMessage: (query: string) => Promise<void>;
  retryMessage: (messageId: string) => Promise<void>;
  stopStreaming: () => void;
  resolveConfirmation: (allowed: boolean) => void;
  reset: () => void;
}

type ChatHistory = Array<{ role: 'user' | 'assistant'; content: string }>;

function makeConversation(mode: ChatMode): Conversation {
  const now = Date.now();
  return {
    id: uid('conv'),
    title: '新对话',
    mode,
    createdAt: now,
    updatedAt: now,
  };
}

function localAnswer(query: string, citations: Citation[], mode: ChatMode) {
  if (!citations.length) {
    return `知识库中没有找到与“${truncate(query, 60)}”相关的内容。\n\n_尚未配置生成模型；可以在设置中填入 API Key 后生成综合回答。_`;
  }
  const excerpts = citations
    .slice(0, 1)
    .map((citation, index) => {
      const snippet = citation.snippet.replace(/\n/g, '\n> ');
      return `> ${snippet}\n>\n> — ${formatSourceLocation(citation)} [${index + 1}]`;
    })
    .join('\n\n');
  return `### 资料摘录\n\n${excerpts}\n\n_${mode === 'agent' ? 'Agent' : '问答'}未配置生成模型，以上为检索原文。_`;
}

function localAgentSteps(query: string, citations: Citation[]): AgentStep[] {
  const now = Date.now();
  const sourcePayload = JSON.stringify({
    query,
    hit_count: citations.length,
    sources: citations.map((citation, index) => ({
      ref: index + 1,
      doc_id: citation.docId,
      location: formatSourceLocation(citation),
      excerpt: citation.snippet,
    })),
  });
  return [
    {
      id: uid('tool'),
      kind: 'tool',
      name: 'search_knowledge_base',
      args: { query },
      status: 'done',
      result: sourcePayload,
      durationMs: 0,
      startedAt: now,
    },
    {
      id: uid('observation'),
      kind: 'observation',
      content: `命中 ${citations.length} 个片段`,
      result: sourcePayload,
      status: 'done',
      startedAt: now + 1,
    },
    {
      id: uid('output'),
      kind: 'output',
      content: '生成资料摘录',
      status: 'done',
      startedAt: now + 2,
    },
  ];
}

function mergeConversationUpdate(
  conversations: Conversation[],
  next: Conversation,
): Conversation[] {
  const exists = conversations.some((item) => item.id === next.id);
  const merged = exists
    ? conversations.map((item) => (item.id === next.id ? next : item))
    : [next, ...conversations];
  return merged.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const useChatStore = create<ChatState>((set, get) => {
  const runReply = async (params: {
    conversation: Conversation;
    query: string;
    history: ChatHistory;
    assistant: ChatMessage;
  }) => {
    const { conversation, query, history } = params;
    let assistant = params.assistant;
    const settingsState = useSettingsStore.getState();
    const settings = settingsState.settings;
    const apiKey = settingsState.apiKey.trim();
    const mode = conversation.mode;
    const conversationId = conversation.id;
    const controller = new AbortController();

    set({
      isStreaming: true,
      streamingConversationId: conversationId,
      abortController: controller,
      pendingConfirmation: null,
    });

    const updateAssistant = (patch: Partial<ChatMessage>) => {
      assistant = { ...assistant, ...patch };
      set((state) => {
        const list = state.messagesByConversation[conversationId] ?? [];
        return {
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversationId]: list.map((message) =>
              message.id === assistant.id ? assistant : message,
            ),
          },
        };
      });
    };

    const onConfirm = (request: ConfirmRequest) =>
      new Promise<boolean>((resolve) => {
        set({
          pendingConfirmation: {
            request,
            resolve: (allowed) => {
              set({ pendingConfirmation: null });
              resolve(allowed);
            },
          },
        });
      });

    try {
      if (mode === 'rag') {
        updateAssistant({ phase: 'retrieving' });
        const citations = await retrieve(query, settings);
        if (controller.signal.aborted) throw new DOMException('已停止', 'AbortError');
        updateAssistant({ citations, phase: 'writing' });

        if (apiKey) {
          const result = await streamCompletion({
            baseUrl: settings.baseUrl,
            apiKey,
            model: settings.model,
            temperature: settings.temperature,
            messages: [
              { role: 'system', content: RAG_SYSTEM_PROMPT },
              ...history,
              { role: 'user', content: buildRagUserPrompt(query, citations) },
            ],
            signal: controller.signal,
            onDelta: (delta) => updateAssistant({ content: assistant.content + delta }),
          });
          if (!result.content.trim()) throw new Error('模型没有返回回答');
          updateAssistant({ content: result.content, phase: 'writing' });
        } else {
          updateAssistant({ content: localAnswer(query, citations, mode) });
        }
      } else if (apiKey) {
        const outcome = await runAgent({
          settings,
          apiKey,
          history,
          query,
          signal: controller.signal,
          callbacks: {
            onPhase: (phase) => updateAssistant({ phase }),
            onDraftReset: () => updateAssistant({ content: '', phase: 'thinking' }),
            onDraft: (delta) =>
              updateAssistant({
                content: assistant.content + delta,
                phase: 'writing',
              }),
            onCitations: (citations) => updateAssistant({ citations }),
            onStep: (step) => {
              const existing = assistant.toolCalls.findIndex((item) => item.id === step.id);
              const toolCalls =
                existing >= 0
                  ? assistant.toolCalls.map((item) => (item.id === step.id ? step : item))
                  : [...assistant.toolCalls, step];
              updateAssistant({ toolCalls, phase: 'tools' });
            },
            confirm: onConfirm,
          },
        });
        updateAssistant({
          content: outcome.content,
          citations: outcome.citations,
          toolCalls: outcome.steps,
          phase: 'writing',
        });
      } else {
        const citations = await retrieve(query, settings);
        if (controller.signal.aborted) throw new DOMException('已停止', 'AbortError');
        updateAssistant({
          citations,
          toolCalls: localAgentSteps(query, citations),
          content: localAnswer(query, citations, mode),
          phase: 'writing',
        });
      }

      updateAssistant({ status: 'complete', phase: undefined });
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        updateAssistant({
          status: 'stopped',
          phase: undefined,
          content: assistant.content.trim() || '已停止生成。',
        });
      } else {
        const message = error instanceof Error ? error.message : String(error);
        updateAssistant({
          status: 'error',
          phase: undefined,
          content: assistant.content.trim()
            ? `${assistant.content}\n\n> 请求失败：${message}`
            : `请求失败：${message}`,
        });
      }
    } finally {
      const pending = get().pendingConfirmation;
      if (pending) {
        pending.resolve(false);
        set({ pendingConfirmation: null });
      }
      const finishedConversation: Conversation = {
        ...conversation,
        updatedAt: Date.now(),
      };
      try {
        await putMessage(assistant);
        await putConversation(finishedConversation);
      } finally {
        set((state) => ({
          conversations: mergeConversationUpdate(state.conversations, finishedConversation),
          isStreaming: false,
          streamingConversationId: null,
          abortController: null,
        }));
      }
    }
  };

  return {
    conversations: [],
    activeId: null,
    messagesByConversation: {},
    loaded: false,
    messagesLoading: false,
    draftMode: 'rag',
    isStreaming: false,
    streamingConversationId: null,
    pendingConfirmation: null,
    abortController: null,

    initialize: async () => {
      if (get().loaded) return;
      const conversations = await getConversations();
      set({ conversations, loaded: true });
      if (conversations.length) {
        await get().selectConversation(conversations[0].id);
      }
    },

    createConversation: async (mode) => {
      const conversation = makeConversation(mode ?? get().draftMode);
      await putConversation(conversation);
      set((state) => ({
        conversations: mergeConversationUpdate(state.conversations, conversation),
        activeId: conversation.id,
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversation.id]: [],
        },
        draftMode: conversation.mode,
      }));
      return conversation.id;
    },

    selectConversation: async (id) => {
      set({ activeId: id });
      if (get().messagesByConversation[id]) return;
      set({ messagesLoading: true });
      const messages = await getMessages(id);
      set((state) => ({
        messagesByConversation: {
          ...state.messagesByConversation,
          [id]: messages,
        },
        messagesLoading: false,
        draftMode:
          state.conversations.find((conversation) => conversation.id === id)?.mode ??
          state.draftMode,
      }));
    },

    deleteConversation: async (id) => {
      if (get().streamingConversationId === id) {
        useUiStore.getState().showToast('请先停止当前回答', 'error');
        return;
      }
      await deleteConversationData(id);
      const remaining = get().conversations.filter((conversation) => conversation.id !== id);
      const messagesByConversation = { ...get().messagesByConversation };
      delete messagesByConversation[id];
      const nextActive =
        get().activeId === id ? remaining[0]?.id ?? null : get().activeId;
      set({
        conversations: remaining,
        messagesByConversation,
        activeId: nextActive,
      });
      if (nextActive) await get().selectConversation(nextActive);
    },

    renameConversation: async (id, title) => {
      const conversation = get().conversations.find((item) => item.id === id);
      const nextTitle = title.trim();
      if (!conversation || !nextTitle || nextTitle === conversation.title) return;
      const next: Conversation = { ...conversation, title: nextTitle };
      await putConversation(next);
      set((state) => ({
        conversations: mergeConversationUpdate(state.conversations, next),
      }));
    },

    setMode: async (mode) => {
      set({ draftMode: mode });
      const activeId = get().activeId;
      if (!activeId) return;
      const conversation = get().conversations.find((item) => item.id === activeId);
      if (!conversation) return;
      const next: Conversation = { ...conversation, mode, updatedAt: Date.now() };
      await putConversation(next);
      set((state) => ({
        conversations: mergeConversationUpdate(state.conversations, next),
      }));
    },

    sendMessage: async (rawQuery) => {
      const query = rawQuery.trim();
      if (!query || get().isStreaming) return;

      let activeId = get().activeId;
      let messages = activeId ? get().messagesByConversation[activeId] : undefined;

      if (!activeId) {
        activeId = await get().createConversation(get().draftMode);
        messages = [];
      }
      if (!messages) {
        await get().selectConversation(activeId);
        messages = get().messagesByConversation[activeId] ?? [];
      }

      const conversation = get().conversations.find((item) => item.id === activeId);
      if (!conversation) return;
      const conversationId = activeId;

      const history: ChatHistory = messages
        .filter(
          (message) =>
            message.status === 'complete' &&
            (message.role === 'user' || message.role === 'assistant') &&
            message.content.trim(),
        )
        .slice(-6)
        .map((message) => ({ role: message.role, content: message.content }));

      const now = Date.now();
      const userMessage: ChatMessage = {
        id: uid('msg'),
        conversationId,
        role: 'user',
        content: query,
        citations: [],
        toolCalls: [],
        createdAt: now,
        status: 'complete',
      };
      const assistant: ChatMessage = {
        id: uid('msg'),
        conversationId,
        role: 'assistant',
        content: '',
        citations: [],
        toolCalls: [],
        createdAt: now + 1,
        status: 'streaming',
        phase: 'retrieving',
      };

      const isFirstUserMessage = !messages.some((message) => message.role === 'user');
      const title = isFirstUserMessage ? truncate(query, 30) : conversation.title;
      const nextConversation: Conversation = {
        ...conversation,
        title,
        updatedAt: now,
      };

      await putConversation(nextConversation);
      await putMessage(userMessage);
      set((state) => ({
        conversations: mergeConversationUpdate(state.conversations, nextConversation),
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: [
            ...(state.messagesByConversation[conversationId] ?? []),
            userMessage,
            assistant,
          ],
        },
        pendingConfirmation: null,
      }));

      await runReply({ conversation: nextConversation, query, history, assistant });
    },

    retryMessage: async (messageId) => {
      if (get().isStreaming) return;
      const state = get();
      let targetId: string | null = null;
      let list: ChatMessage[] = [];
      for (const [conversationId, messages] of Object.entries(
        state.messagesByConversation,
      )) {
        if (messages.some((message) => message.id === messageId)) {
          targetId = conversationId;
          list = messages;
          break;
        }
      }
      if (!targetId) return;

      const index = list.findIndex((message) => message.id === messageId);
      const failed = list[index];
      if (!failed || failed.role !== 'assistant' || failed.status !== 'error') return;

      let userIndex = -1;
      for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
        if (list[cursor].role === 'user') {
          userIndex = cursor;
          break;
        }
      }
      if (userIndex < 0) return;

      const conversation = state.conversations.find((item) => item.id === targetId);
      if (!conversation) return;

      const history: ChatHistory = list
        .slice(0, userIndex)
        .filter(
          (message) =>
            message.status === 'complete' &&
            (message.role === 'user' || message.role === 'assistant') &&
            message.content.trim(),
        )
        .slice(-6)
        .map((message) => ({ role: message.role, content: message.content }));

      const assistant: ChatMessage = {
        id: uid('msg'),
        conversationId: targetId,
        role: 'assistant',
        content: '',
        citations: [],
        toolCalls: [],
        createdAt: failed.createdAt,
        status: 'streaming',
        phase: 'retrieving',
      };

      await deleteMessage(messageId);
      set((current) => ({
        messagesByConversation: {
          ...current.messagesByConversation,
          [targetId as string]: list.map((message) =>
            message.id === messageId ? assistant : message,
          ),
        },
      }));

      await runReply({
        conversation,
        query: list[userIndex].content,
        history,
        assistant,
      });
    },

    stopStreaming: () => {
      const pending = get().pendingConfirmation;
      if (pending) {
        pending.resolve(false);
        set({ pendingConfirmation: null });
      }
      get().abortController?.abort();
    },

    resolveConfirmation: (allowed) => {
      const pending = get().pendingConfirmation;
      if (!pending) return;
      set({ pendingConfirmation: null });
      pending.resolve(allowed);
    },

    reset: () => {
      get().abortController?.abort();
      const pending = get().pendingConfirmation;
      if (pending) pending.resolve(false);
      set({
        conversations: [],
        activeId: null,
        messagesByConversation: {},
        loaded: true,
        isStreaming: false,
        streamingConversationId: null,
        pendingConfirmation: null,
        abortController: null,
      });
    },
  };
});
