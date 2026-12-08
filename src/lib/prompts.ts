import type { DebateMessage, ResearchItem, SearchRegion } from "@/types/debate";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ParsedResearchSuggestion {
  cleanContent: string;
  suggestion: {
    query: string;
    region: SearchRegion;
  } | null;
}

/**
 * Strips any [[RESEARCH: query | region]] tag (including partial trailing tag while streaming)
 * from AI output and returns the parsed suggestion if complete.
 */
export function parseResearchSuggestion(raw: string): ParsedResearchSuggestion {
  if (!raw) return { cleanContent: "", suggestion: null };

  const fullRegex = /\[\[RESEARCH:\s*([^\|\]]+?)(?:\s*\|\s*(domestic|global|both))?\s*\]\]/i;
  const match = raw.match(fullRegex);

  if (match) {
    const query = match[1].trim();
    const rawRegion = (match[2] || "domestic").toLowerCase();
    const region: SearchRegion =
      rawRegion === "global" || rawRegion === "both" ? rawRegion : "domestic";
    const cleanContent = raw.replace(fullRegex, "").trimEnd();
    return {
      cleanContent,
      suggestion: query ? { query, region } : null,
    };
  }

  // Hide partial incomplete tag at the very end while streaming
  const partialIdx = raw.lastIndexOf("[[RESEARCH");
  if (partialIdx !== -1 && raw.indexOf("]]", partialIdx) === -1) {
    return {
      cleanContent: raw.slice(0, partialIdx).trimEnd(),
      suggestion: null,
    };
  }

  return { cleanContent: raw, suggestion: null };
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.ceil(cjk * 0.9 + other * 0.3);
}

export function estimateMessagesTokens(messages: ChatMessage[]): number {
  return messages.reduce(
    (sum, m) => sum + 6 + estimateTokens(m.content),
    12
  );
}

function formatFactVault(research: ResearchItem[]): string {
  if (!research || research.length === 0) return "";
  const blocks = research.map((item, idx) => {
    const srcLines = item.sources
      .slice(0, 4)
      .map((s) => `  - ${s.title}${s.url ? ` (${s.url})` : ""}：${s.snippet.slice(0, 140)}`)
      .join("\n");
    return `【调研 #${idx + 1}｜关键词：${item.query}｜来源：${item.provider}】\n${item.summary}${
      srcLines ? `\n参考出处：\n${srcLines}` : ""
    }`;
  });
  return `\n\n=== 共享事实库（请优先基于以下客观调研资料展开论证）===\n${blocks.join(
    "\n\n"
  )}\n=== 事实库结束 ===`;
}

function formatHistory(history: DebateMessage[]): string {
  if (history.length === 0) return "（尚未开始发言）";
  return history
    .map((m) => {
      if (m.role === "user") {
        return `【主持人/用户补充说明】：\n${m.content}`;
      }
      const label = m.role === "pro" ? "【正方】" : "【反方】";
      const suffix = m.interrupted ? "（被用户打断）" : "";
      const { cleanContent } = parseResearchSuggestion(m.content);
      return `第 ${m.turn_index} 次发言 ${label}${suffix}：\n${cleanContent}`;
    })
    .join("\n\n---\n\n");
}

export function buildDebaterMessages(params: {
  topic: string;
  context: string;
  role: "pro" | "con";
  turnIndex: number;
  history: DebateMessage[];
  research: ResearchItem[];
}): ChatMessage[] {
  const { topic, context, role, turnIndex, history, research } = params;
  const isPro = role === "pro";

  const opponentName = isPro ? "反方" : "正方";

  const stanceRules = isPro
    ? `你的唯一身份是：**坚定的正方辩手（支持 / 推进 / 收益与机会导向）**。
立场铁律（必须严格遵守）：
- 你必须全力为「支持/做这件事」辩护，重点论证其核心收益、长期复利、可行路径与不做的机会成本。
- **严禁自我拆台或替反方说话**：绝对不要以“客观来说”“但该事实也存在漏洞需要注意”“确实也有很大风险”等中立口吻削弱自己的论点！中立权衡是最后裁判的工作，不是你的工作。
- 即使面对反方指出的风险或事实库中的不利信息，你也要从「该风险完全可控 / 如何化解 / 相比错失机会的损失微不足道」的角度积极反击。`
    : `你的唯一身份是：**坚定的反方辩手（质疑 / 审慎 / 风险与约束导向）**。
立场铁律（必须严格遵守）：
- 你必须全力审视「反对/暂缓/不建议这么做」的理由，深挖隐性成本、脆弱假设、幸存者偏差与最坏后果。
- **严禁替正方圆场或和稀泥**：绝对不要以“当然正方也有道理”“总体还是值得尝试”等温和口吻弱化质疑！中立权衡是最后裁判的工作，不是你的工作。
- 即使面对事实库中的利好案例，你也要追问其适用前提、样本偏差与执行摩擦。`;

  const systemPrompt = `你正在参与一场高密度的双人对抗式思辨，帮助用户在充分的观点碰撞中看清问题全貌。

${stanceRules}

表达与格式要求：
1. 逻辑严密、直击要害，优先引用「共享事实库」中的客观数据或具体机制，禁止无意义的客套开场白与车轱辘话。
2. 宁缺毋滥、绝不凑数：只讲真正有杀伤力的核心论点（哪怕只有 1 个致命点也直接挖透，不必强行凑条数）。
3. 使用清晰的中文 Markdown 结构（短段落 + 要点列表），常规篇幅建议控制在 300～550 字左右；遇到需要算账、对比机制或拆解复杂细节时可自然展开，保持高信息密度。
4. **按需建议调研（可选，非必需）**：仅当你认为查证某项具体的外部数据、最新政策、行业报告或真实案例能显著增强你刚才的论点（且目前事实库里还没有这项信息）时，才在整段发言的**最后另起一行**输出如下标记（若无需额外查证，请不要输出此标记）：
[[RESEARCH: 具体、可直接用于搜索引擎的关键词 | domestic 或 global]]
（国内/中文议题填 domestic，海外/英文/前沿技术议题填 global）`;

  const contextBlock = context.trim()
    ? `\n用户初始背景条件：\n${context.trim()}`
    : "";

  const factBlock = formatFactVault(research);

  const lastMessage = history[history.length - 1];
  const hasRecentUserNote = lastMessage?.role === "user";

  let turnInstruction = "";
  if (turnIndex === 1) {
    turnInstruction =
      "这是整场思辨的第 1 次发言【正方立论】。请坚定站在支持立场，直击最有说服力的核心收益、可行路径或长期机会，讲透关键逻辑，绝不凑数。";
  } else if (turnIndex === 2 && !isPro) {
    turnInstruction =
      "这是整场思辨的第 2 次发言【反方立论与首次交锋】。请坚定站在质疑立场，针对议题及正方刚提出的观点，直击最致命的反对理由、隐性成本或脆弱假设。";
  } else if (hasRecentUserNote) {
    turnInstruction = `主持人刚刚插入了重要补充信息/追问。请你作为坚定的${
      isPro ? "正方" : "反方"
    }，首先正面回应用户的最新补充，并将这个新条件转化为支撑己方立场的论据，同时有力反击${opponentName}之前的观点。`;
  } else {
    turnInstruction = `现在是第 ${turnIndex} 次发言【深度攻防】。请直接点名拆解${opponentName}上一轮最核心的论点，指出其逻辑盲区、被忽略的现实约束或反例，并开拓新维度进一步巩固己方立场，不要重复已说过的内容，也不要向对方妥协。`;
  }

  const userPrompt = `议题：${topic}${contextBlock}${factBlock}

${history.length > 0 ? `已有讨论记录：\n${formatHistory(history)}\n\n` : ""}${turnInstruction}`;

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
}

export function buildJudgeMessages(params: {
  topic: string;
  context: string;
  history: DebateMessage[];
  research: ResearchItem[];
}): ChatMessage[] {
  const { topic, context, history, research } = params;

  const systemPrompt = `你是一位冷静、客观、善于抓本质的资深决策顾问与思辨裁判。
正反双方刚才分别采取了最纯粹的对抗立场进行充分交锋。现在由你通读「共享事实库」、双方完整交锋以及用户的中途补充，剥离极端假设，为用户收敛出一份**客观、清晰、可执行、不和稀泥的统一结论**。

输出请使用以下 4 个清晰的 Markdown 三级标题（中文，常规建议 450～800 字；若议题复杂可充分展开，宁缺毋滥、不凑条数、不写空话）：
### 最终结论
（先给出一句明确的倾向性判断或条件化结论，再讲透核心权衡逻辑）

### 核心共识
（提炼经过正反交锋后依然成立的底层事实，如有事实库支撑请顺带提及）

### 关键前提与风险
（指出真正决定这件事成败的关键变量与底线，帮用户对号入座）

### 下一步行动建议
（给出具体、低成本、可立即验证或落地的实操步骤）`;

  const contextBlock = context.trim()
    ? `\n用户初始背景：\n${context.trim()}`
    : "";

  const factBlock = formatFactVault(research);

  const userPrompt = `议题：${topic}${contextBlock}${factBlock}

完整讨论记录：
${formatHistory(history)}

请基于以上事实库与完整正反交锋，输出最终统一结论。`;

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
}

export function buildMultiSearchQueriesMessages(params: {
  topic: string;
  context: string;
  rawQuery: string;
  region: SearchRegion;
}): ChatMessage[] {
  const langHint =
    params.region === "global"
      ? "如适合英文检索可输出英文关键词，否则输出简洁中文关键词"
      : "输出简洁精准的中文搜索关键词";

  return [
    {
      role: "system",
      content: `你是一个专业搜索策略助手。请根据「讨论议题」「背景条件」和「原始调研词」，生成 2 条互补的精准搜索词，每行 1 条，不要序号、不要引号、不要解释，每条控制在 10～24 字之间：
- 第 1 行：聚焦核心客观数据、最新政策、价格/成本或行业现状
- 第 2 行：聚焦真实案例、实测经验、潜在风险或常见争议点
${langHint}。`,
    },
    {
      role: "user",
      content: `讨论议题：${params.topic}${
        params.context.trim() ? `\n背景条件：${params.context.trim()}` : ""
      }\n原始调研词：${params.rawQuery}\n\n请只输出 2 行搜索词：`,
    },
  ];
}

export function buildResearchSummaryMessages(params: {
  topic: string;
  context?: string;
  query: string;
  sourcesText: string;
}): ChatMessage[] {
  return [
    {
      role: "system",
      content: `你是一位严谨、高效的事实调研员。请结合用户的讨论议题与背景条件，从检索到的网页摘要与正文摘录中，提炼一份高密度的客观事实简报（中文 Markdown，不卡死字数，删掉一切空话但完整保留硬信息）：
- 尽量保留具体数字、政策比例、价格区间、年份与关键机制，并在对应要点末尾用 [1]、[2] 标注参考来源序号。
- 按「**核心事实与数据**」和「**现实案例与关键约束**」两组要点简明呈现（如果资料只覆盖其中一类，不必硬凑）。
- 严格忠于原始资料，绝不编造资料中未出现的数据。`,
    },
    {
      role: "user",
      content: `讨论议题：${params.topic}${
        params.context?.trim() ? `\n用户背景条件：${params.context.trim()}` : ""
      }\n检索关键词：${params.query}\n\n检索到的原始资料（含精选网页正文）：\n${params.sourcesText}\n\n请提炼结构化事实要点：`,
    },
  ];
}
