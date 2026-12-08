import type {
  DomesticSearchProviderId,
  GlobalSearchProviderId,
  LLMEndpointConfig,
  UserSettings,
} from "@/types/debate";

export const SETTINGS_STORAGE_KEY = "dualmind_user_settings_v2";

export interface LLMPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  contextWindow: number;
}

export const LLM_PRESETS: LLMPreset[] = [
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    contextWindow: 64000,
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    contextWindow: 128000,
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V3",
    contextWindow: 64000,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-2.5-flash",
    contextWindow: 128000,
  },
  {
    id: "gemini",
    name: "Gemini (OpenAI兼容)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    contextWindow: 1000000,
  },
  {
    id: "ollama",
    name: "本地 Ollama",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5:14b",
    contextWindow: 32000,
  },
];

export interface SearchProviderMeta<T extends string> {
  id: T;
  name: string;
  badge: string;
  description: string;
  requiresKey: boolean;
}

export const DOMESTIC_SEARCH_PROVIDERS: SearchProviderMeta<DomesticSearchProviderId>[] =
  [
    {
      id: "free_cn",
      name: "免费中文搜索（兜底）",
      badge: "免 Key",
      description: "零配置中文网页与百科检索，适合快速查证常规事实",
      requiresKey: false,
    },
    {
      id: "bocha",
      name: "博查 AI 搜索 (Bocha)",
      badge: "国内推荐",
      description: "专为中文大模型优化的实时联网搜索，支持摘要与来源链接",
      requiresKey: true,
    },
    {
      id: "yuanbao",
      name: "腾讯元宝 / 混元联网搜索",
      badge: "微信公众号/中文生态",
      description: "通过腾讯云混元 OpenAI 兼容接口（含联网增强）检索国内资讯",
      requiresKey: true,
    },
    {
      id: "deepseek_search",
      name: "DeepSeek 联网搜索",
      badge: "兼容联网端点",
      description: "接入支持联网能力的 DeepSeek 代理/火山引擎/云厂商端点",
      requiresKey: true,
    },
  ];

export const GLOBAL_SEARCH_PROVIDERS: SearchProviderMeta<GlobalSearchProviderId>[] =
  [
    {
      id: "free_global",
      name: "免费全球搜索（兜底）",
      badge: "免 Key",
      description: "基于 DuckDuckGo 与 Wikipedia 的零配置全球检索",
      requiresKey: false,
    },
    {
      id: "tavily",
      name: "Tavily Search",
      badge: "国外推荐",
      description: "专为 AI Agent 设计的实时搜索引擎，结果干净且结构化",
      requiresKey: true,
    },
    {
      id: "serper",
      name: "Serper (Google Search)",
      badge: "Google 实时",
      description: "低延迟 Google 搜索结果接口，适合新闻、数据与英文资料",
      requiresKey: true,
    },
    {
      id: "exa",
      name: "Exa Search",
      badge: "学术/深度语义",
      description: "神经网络语义搜索，擅长论文、行业研报与深度技术文章",
      requiresKey: true,
    },
    {
      id: "brave",
      name: "Brave Search",
      badge: "独立索引",
      description: "独立网页索引，高隐私、无偏见的全球搜索 API",
      requiresKey: true,
    },
  ];

const DEFAULT_ENDPOINT: LLMEndpointConfig = {
  baseUrl: "https://api.deepseek.com/v1",
  apiKey: "",
  model: "deepseek-chat",
  contextWindow: 64000,
  reasoningEffort: "auto",
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  llm: {
    shared: { ...DEFAULT_ENDPOINT },
    separateRoles: false,
    pro: { ...DEFAULT_ENDPOINT },
    con: { ...DEFAULT_ENDPOINT },
    judge: { ...DEFAULT_ENDPOINT },
  },
  search: {
    defaultRegion: "domestic",
    domesticProvider: "free_cn",
    globalProvider: "free_global",
    keys: {
      yuanbaoBaseUrl: "https://api.hunyuan.cloud.tencent.com/v1",
      yuanbaoModel: "hunyuan-turbo",
      deepseekSearchBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
      deepseekSearchModel: "deepseek-v3-250324",
    },
  },
  pace: {
    autoContinue: false,
    intervalSeconds: 5,
    maxTurns: 12,
  },
};

export function loadUserSettings(): UserSettings {
  if (typeof window === "undefined") return DEFAULT_USER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      llm: {
        shared: { ...DEFAULT_ENDPOINT, ...parsed.llm?.shared },
        separateRoles: Boolean(parsed.llm?.separateRoles),
        pro: { ...DEFAULT_ENDPOINT, ...parsed.llm?.pro },
        con: { ...DEFAULT_ENDPOINT, ...parsed.llm?.con },
        judge: { ...DEFAULT_ENDPOINT, ...parsed.llm?.judge },
      },
      search: {
        ...DEFAULT_USER_SETTINGS.search,
        ...parsed.search,
        keys: {
          ...DEFAULT_USER_SETTINGS.search.keys,
          ...parsed.search?.keys,
        },
      },
      pace: {
        ...DEFAULT_USER_SETTINGS.pace,
        ...parsed.pace,
      },
    };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

export function saveUserSettings(settings: UserSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

export function getEffectiveEndpoint(
  settings: UserSettings,
  role: "pro" | "con" | "judge"
): LLMEndpointConfig {
  if (!settings.llm.separateRoles) {
    return settings.llm.shared;
  }
  const roleCfg = settings.llm[role];
  return {
    baseUrl: roleCfg.baseUrl || settings.llm.shared.baseUrl,
    apiKey: roleCfg.apiKey || settings.llm.shared.apiKey,
    model: roleCfg.model || settings.llm.shared.model,
    contextWindow: roleCfg.contextWindow || settings.llm.shared.contextWindow || 64000,
    reasoningEffort:
      roleCfg.reasoningEffort || settings.llm.shared.reasoningEffort || "auto",
  };
}

export function hasUserConfiguredLLM(settings: UserSettings): boolean {
  if (!settings.llm.separateRoles) {
    return Boolean(settings.llm.shared.apiKey.trim());
  }
  const pro = getEffectiveEndpoint(settings, "pro");
  const con = getEffectiveEndpoint(settings, "con");
  const judge = getEffectiveEndpoint(settings, "judge");
  return Boolean(pro.apiKey.trim() && con.apiKey.trim() && judge.apiKey.trim());
}

export const CONTEXT_WINDOW_PRESETS = [
  { label: "32k", value: 32000 },
  { label: "64k", value: 64000 },
  { label: "128k", value: 128000 },
  { label: "200k", value: 200000 },
  { label: "1M", value: 1000000 },
] as const;

export function inferContextWindow(modelName: string): number | null {
  const m = modelName.trim().toLowerCase();
  if (!m) return null;

  if (m.includes("1m") || m.includes("1000k")) return 1000000;
  if (m.includes("200k")) return 200000;
  if (m.includes("128k")) return 128000;
  if (m.includes("64k")) return 64000;
  if (m.includes("32k")) return 32000;

  if (
    m.includes("gemini-1.5") ||
    m.includes("gemini-2") ||
    m.includes("gemini-3") ||
    m.includes("gemini-4") ||
    m.includes("gpt-4.1") ||
    m.includes("qwen-long")
  ) {
    return 1000000;
  }

  if (m.includes("claude")) {
    return 200000;
  }

  if (
    m.includes("gpt-4o") ||
    m.includes("gpt-4-turbo") ||
    m.includes("gpt-5") ||
    /\bo[134]\b/.test(m) ||
    m.includes("o1-") ||
    m.includes("o3-") ||
    m.includes("o4-") ||
    m.includes("qwen") ||
    m.includes("glm-4") ||
    m.includes("kimi") ||
    m.includes("doubao") ||
    m.includes("llama-3") ||
    m.includes("llama3")
  ) {
    return 128000;
  }

  if (m.includes("deepseek")) {
    return 64000;
  }

  return null;
}

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`;
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}k`;
  return String(tokens);
}
