export interface ProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'bailian',
    label: '阿里云百炼 - 中国',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen4-max',
  },
  {
    id: 'zhipu-cn',
    label: '智谱 - 中国',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-5.3',
  },
  {
    id: 'zhipu-intl',
    label: '智谱 - 国际',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    model: 'glm-5.3',
  },
  {
    id: 'kimi',
    label: 'Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k3.1-pro',
  },
  {
    id: 'minimax-cn',
    label: 'MiniMax - 中国',
    baseUrl: 'https://api.minimax.cn/v1',
    model: 'MiniMax-M3.1-Flash',
  },
  {
    id: 'minimax-intl',
    label: 'MiniMax - 国际',
    baseUrl: 'https://api.minimax.io/v1',
    model: 'MiniMax-M3.1-Flash',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
  {
    id: 'xiaomi-mimo',
    label: '小米 MIMO - 中国',
    baseUrl: 'https://api.xiaomimimo.com/v1',
    model: 'mimo-v2.6-pro',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5.2',
  },
  {
    id: 'google',
    label: 'Google',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-flash-latest',
  },
];

export function providerById(id: string) {
  return PROVIDERS.find((provider) => provider.id === id);
}

export function providerOrDefault(id: string) {
  return providerById(id) ?? PROVIDERS[0];
}
