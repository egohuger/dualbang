import type {
  LLMEndpointConfig,
  ReasoningEffort,
  RuntimeConfig,
} from "@/types/debate";
import { estimateMessagesTokens, estimateTokens, type ChatMessage } from "@/lib/prompts";

export type LLMRoleKey = "pro" | "con" | "judge";

export interface ResolvedLLMConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  contextWindow: number;
  reasoningEffort: ReasoningEffort;
}

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE?.trim().toLowerCase() === "true";
}

function resolveEnvRoleConfig(role: LLMRoleKey): ResolvedLLMConfig {
  const prefix = role.toUpperCase();
  const baseUrl = (
    process.env[`${prefix}_LLM_BASE_URL`] ||
    process.env.LLM_BASE_URL ||
    "https://api.openai.com/v1"
  )
    .trim()
    .replace(/\/+$/, "");

  const apiKey = (
    process.env[`${prefix}_LLM_API_KEY`] ||
    process.env.LLM_API_KEY ||
    ""
  ).trim();

  const model = (
    process.env[`${prefix}_LLM_MODEL`] ||
    process.env.LLM_MODEL ||
    "gpt-4o-mini"
  ).trim();

  return { baseUrl, apiKey, model, contextWindow: 64000, reasoningEffort: "auto" };
}

export function resolveEffectiveConfig(
  role: LLMRoleKey,
  userOverride?: Partial<LLMEndpointConfig>
): ResolvedLLMConfig {
  const envCfg = resolveEnvRoleConfig(role);
  const userKey = userOverride?.apiKey?.trim();

  if (userKey) {
    return {
      baseUrl: (userOverride?.baseUrl?.trim() || envCfg.baseUrl).replace(/\/+$/, ""),
      apiKey: userKey,
      model: userOverride?.model?.trim() || envCfg.model,
      contextWindow: Number(userOverride?.contextWindow) || 64000,
      reasoningEffort: userOverride?.reasoningEffort || "auto",
    };
  }

  return envCfg;
}

export function getRuntimeConfig(): RuntimeConfig {
  const pro = resolveEnvRoleConfig("pro");
  const con = resolveEnvRoleConfig("con");
  const judge = resolveEnvRoleConfig("judge");
  const demo = isDemoMode();

  const hasValidKey = (k: string) => Boolean(k) && k !== "your-api-key-here";
  const serverHasDefaultKey =
    hasValidKey(pro.apiKey) && hasValidKey(con.apiKey) && hasValidKey(judge.apiKey);

  return {
    serverHasDefaultKey,
    demoMode: demo,
    defaultModels: {
      pro: demo ? "Demo-Pro" : pro.model,
      con: demo ? "Demo-Con" : con.model,
      judge: demo ? "Demo-Judge" : judge.model,
    },
  };
}

export interface StreamChunkEvent {
  delta?: string;
  reasoningDelta?: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
  };
}

function getDemoResponse(
  role: LLMRoleKey,
  topic: string,
  turnIndex: number
): string {
  if (role === "judge") {
    return `### 最终结论
针对「${topic}」，建议采取 **小步验证 + 设定止损线** 的渐进式推进策略：整体方向值得尝试，但不宜一次性投入全部不可逆成本。

### 核心共识
- **长期价值存在**：正反双方均认可该选择具备明显的成长或结构性收益潜力。
- **执行风险集中在前期**：最大的不确定性来自信息不对称与资源缓冲不足，而非方向本身。

### 关键前提与风险
- **现金流与容错空间**：若具备 6～12 个月以上的安全垫，容错率会显著提高。
- **可逆性评估**：优先保留退路与阶段性退出机制，避免陷入沉没成本陷阱。

### 下一步行动建议
1. **用 2 周做最小验证**：先以极低成本测试核心假设，拿到真实反馈而非停留在空想。
2. **写下明确决策阈值**：提前约定达到什么指标就加码、触及什么底线就果断止损。
3. **补齐关键信息差**：结合事实库中的关键维度，找 2 位亲历者做 30 分钟深度访谈。`;
  }

  if (role === "pro") {
    if (turnIndex <= 1) {
      return `从长期收益与机会成本来看，**应当果断推进**：\n\n1. **非对称回报**：成功的上限远高于可控的试错下限，越早入局越容易建立先发优势。\n2. **能力复利**：真实场景下的高压历练能带来指数级认知升级，积累的核心能力完全可迁移。\n3. **时间窗口有限**：很多外部红利与个人精力窗口不可复制，继续观望本身就是最大的隐性损失。\n\n[[RESEARCH: ${topic.slice(0, 22)} 最新行业数据与成功案例 | domestic]]`;
    }
    if (turnIndex <= 4) {
      return `反方对风险的担忧放大了极端最坏情况，忽略了 **风险完全可以通过分阶段拆解来化解**：\n\n- 现实决策并非非黑即白的豪赌，先用最小成本跑通验证闭环就能把未知变成确定性。\n- 停在原地看似安全，实际上是把主动权拱手让人，长期暴露在更难逆转的慢性贬值风险中。`;
    }
    return `反方依然停留在静态防御视角，而真正决定胜负的是 **动态迭代能力**：\n\n1. **行动才能产生真实信息**：在场外永远算不出完美答案，只有入局后拿到一线反馈，优势才会滚雪球。\n2. **可控试错远胜错失周期**：把前期投入锁定在可承受范围内并果断启动，长期期望收益显著高于继续等待。`;
  }

  if (turnIndex <= 2) {
    return `从风险控制与现实约束来看，**需要高度审慎甚至暂缓**：\n\n1. **隐性成本被严重低估**：除了显性的时间与金钱投入，机会成本、精力分散和试错后的恢复周期往往超出预期。\n2. **幸存者偏差**：外界看到的成功案例往往掩盖了大量沉默的失败样本，直接套用容易误判胜率。\n3. **容错率约束**：一旦核心假设不成立，前期投入可能迅速转化为沉没成本。`;
  }
  if (turnIndex <= 4) {
    return `正方所谓的非对称回报，建立在 **能扛过前期低谷** 的前提之上：\n\n- 很多看似可控的小步试错，在执行中往往会不断追加投入，最终演变成无法轻易抽身的泥潭。\n- 机会窗口固然重要，但在准备不足时仓促入场，大概率只是替后来者交学费。`;
  }
  return `进一步看反转边界：\n\n1. **我认可的事实**：正方强调的长期复利与窗口期价值确实成立，过度保守同样会导致错失关键跃迁。\n2. **审慎的解除条件**：如果能拿出可验证的前期数据、且失败不会动摇核心基本盘，我认可可以小步启动。`;
}

export async function* streamChatCompletion(params: {
  role: LLMRoleKey;
  messages: ChatMessage[];
  userOverride?: Partial<LLMEndpointConfig>;
  topic?: string;
  turnIndex?: number;
  signal?: AbortSignal;
}): AsyncGenerator<StreamChunkEvent> {
  const {
    role,
    messages,
    userOverride,
    topic = "",
    turnIndex = 1,
    signal,
  } = params;

  const estimatedPromptTokens = estimateMessagesTokens(messages);
  const config = resolveEffectiveConfig(role, userOverride);
  const hasKey = Boolean(config.apiKey) && config.apiKey !== "your-api-key-here";

  // Use demo mode ONLY when user didn't provide a key AND server has DEMO_MODE=true
  if (!hasKey && isDemoMode()) {
    const demoText = getDemoResponse(role, topic, turnIndex);
    const chunks = demoText.match(/[\s\S]{1,4}/g) || [];
    for (const chunk of chunks) {
      if (signal?.aborted) return;
      yield { delta: chunk };
      await new Promise((r) => setTimeout(r, 16));
    }
    yield {
      usage: {
        prompt_tokens: estimatedPromptTokens,
        completion_tokens: estimateTokens(demoText),
      },
    };
    return;
  }

  if (!hasKey) {
    throw new Error(
      `尚未配置大模型 API Key。请点击右上角「配置 API」填写你的密钥（仅保存在你的浏览器本地）。`
    );
  }

  const buildPayload = (includeReasoning: boolean): Record<string, unknown> => {
    const body: Record<string, unknown> = {
      model: config.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      temperature: role === "judge" ? 0.4 : 0.75,
    };
    if (includeReasoning && config.reasoningEffort && config.reasoningEffort !== "auto") {
      body.reasoning_effort = config.reasoningEffort;
    }
    return body;
  };

  let response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(buildPayload(true)),
    signal,
  });

  // Graceful fallback: if upstream rejects reasoning_effort or stream_options, retry cleanly
  if (response.status === 400 && config.reasoningEffort !== "auto") {
    const firstErr = await response.text().catch(() => "");
    if (
      firstErr.toLowerCase().includes("reasoning") ||
      firstErr.toLowerCase().includes("unsupported") ||
      firstErr.toLowerCase().includes("unknown")
    ) {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(buildPayload(false)),
        signal,
      });
    } else {
      throw new Error(`模型接口请求失败 (400): ${firstErr.slice(0, 200)}`);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `模型接口请求失败 (${response.status}): ${errText.slice(0, 200) || response.statusText}`
    );
  }

  if (!response.body) {
    throw new Error("模型接口未返回流式响应体");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullOutput = "";
  let reportedUsage: { prompt_tokens: number; completion_tokens: number } | null =
    null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") break;

        try {
          const parsed = JSON.parse(data);
          const deltaObj = parsed?.choices?.[0]?.delta;
          const reasoningDelta =
            deltaObj?.reasoning_content ?? deltaObj?.reasoning;
          if (typeof reasoningDelta === "string" && reasoningDelta.length > 0) {
            yield { reasoningDelta };
          }
          const delta = deltaObj?.content;
          if (typeof delta === "string" && delta.length > 0) {
            fullOutput += delta;
            yield { delta };
          }
          if (parsed?.usage?.prompt_tokens) {
            reportedUsage = {
              prompt_tokens: Number(parsed.usage.prompt_tokens) || estimatedPromptTokens,
              completion_tokens:
                Number(parsed.usage.completion_tokens) || estimateTokens(fullOutput),
            };
          }
        } catch {
          // Ignore keep-alive or partial lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  yield {
    usage: reportedUsage || {
      prompt_tokens: estimatedPromptTokens,
      completion_tokens: estimateTokens(fullOutput),
    },
  };
}

export async function completeOnce(params: {
  role: LLMRoleKey;
  messages: ChatMessage[];
  userOverride?: Partial<LLMEndpointConfig>;
}): Promise<string> {
  const config = resolveEffectiveConfig(params.role, params.userOverride);
  const hasKey = Boolean(config.apiKey) && config.apiKey !== "your-api-key-here";
  if (!hasKey) return "";

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: params.messages,
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) return "";
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || "";
}
