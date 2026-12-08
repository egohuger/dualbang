export type DebateRole = "pro" | "con" | "user";
export type DebateStatus = "active" | "completed" | "error";

export interface DebateMessage {
  id?: number;
  debate_id: string;
  turn_index: number; // sequential 1, 2, 3...
  role: DebateRole;
  content: string;
  reasoning?: string;
  interrupted?: number; // 0 or 1
  prompt_tokens?: number;
  completion_tokens?: number;
  created_at: number;
}

export interface SearchSourceItem {
  title: string;
  url: string;
  snippet: string;
  source?: string;
}

export type SearchRegion = "domestic" | "global" | "both";

export type DomesticSearchProviderId =
  | "free_cn"
  | "bocha"
  | "yuanbao"
  | "deepseek_search";

export type GlobalSearchProviderId =
  | "free_global"
  | "tavily"
  | "serper"
  | "exa"
  | "brave";

export type SearchProviderId =
  | DomesticSearchProviderId
  | GlobalSearchProviderId;

export interface ResearchItem {
  id?: number;
  debate_id: string;
  query: string;
  region: SearchRegion;
  provider: string;
  summary: string;
  sources: SearchSourceItem[];
  created_at: number;
}

export interface DebateSummary {
  id: string;
  topic: string;
  context: string;
  max_turns: number;
  status: DebateStatus;
  pro_model: string;
  con_model: string;
  judge_model: string;
  pro_context_tokens: number;
  con_context_tokens: number;
  created_at: number;
  updated_at: number;
}

export interface ConclusionVersion {
  id?: number;
  debate_id: string;
  version: number;
  content: string;
  based_on_turns: number;
  judge_model: string;
  created_at: number;
}

export interface DebateDetail extends DebateSummary {
  conclusion: string;
  conclusions: ConclusionVersion[];
  messages: DebateMessage[];
  research: ResearchItem[];
}

export type ReasoningEffort = "auto" | "none" | "low" | "medium" | "high";

export interface LLMEndpointConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  contextWindow: number;
  reasoningEffort?: ReasoningEffort;
}

export interface UserSearchSettings {
  defaultRegion: SearchRegion;
  domesticProvider: DomesticSearchProviderId;
  globalProvider: GlobalSearchProviderId;
  keys: {
    bocha?: string;
    yuanbaoApiKey?: string;
    yuanbaoBaseUrl?: string;
    yuanbaoModel?: string;
    deepseekSearchApiKey?: string;
    deepseekSearchBaseUrl?: string;
    deepseekSearchModel?: string;
    tavily?: string;
    serper?: string;
    exa?: string;
    brave?: string;
  };
}

export interface UserSettings {
  llm: {
    shared: LLMEndpointConfig;
    separateRoles: boolean;
    pro: LLMEndpointConfig;
    con: LLMEndpointConfig;
    judge: LLMEndpointConfig;
  };
  search: UserSearchSettings;
  pace: {
    autoContinue: boolean;
    intervalSeconds: number;
    maxTurns: number;
  };
}

export interface RuntimeConfig {
  serverHasDefaultKey: boolean;
  demoMode: boolean;
  defaultModels: {
    pro: string;
    con: string;
    judge: string;
  };
}
