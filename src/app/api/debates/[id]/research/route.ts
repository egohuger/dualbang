import { NextRequest, NextResponse } from "next/server";
import { addResearchItem, getDebateById } from "@/lib/db";
import { completeOnce, isDemoMode } from "@/lib/llm";
import {
  buildMultiSearchQueriesMessages,
  buildResearchSummaryMessages,
} from "@/lib/prompts";
import {
  dedupeSearchSources,
  enrichSourcesWithPageContent,
  performWebResearch,
} from "@/lib/search";
import type {
  LLMEndpointConfig,
  SearchRegion,
  SearchSourceItem,
  UserSearchSettings,
} from "@/types/debate";

export const dynamic = "force-dynamic";

function parseMultiQueries(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]|\d+[.、)）])\s*/, "")
        .replace(/^["'「『【]+|["'」』】]+$/g, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((q) => q.length >= 2 && q.length <= 55)
    .slice(0, 2);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const debate = getDebateById(id);
  if (!debate) {
    return NextResponse.json({ error: "未找到该思辨记录" }, { status: 404 });
  }

  let body: {
    query?: string;
    region?: SearchRegion;
    searchSettings?: Partial<UserSearchSettings>;
    llmConfig?: Partial<LLMEndpointConfig>;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const rawQuery = (body.query || debate.topic).trim();
  const region: SearchRegion =
    body.region === "domestic" ||
    body.region === "global" ||
    body.region === "both"
      ? body.region
      : "domestic";

  const hasUserSearchKey = Boolean(
    body.searchSettings?.keys &&
      Object.values(body.searchSettings.keys).some((v) => v && v.trim())
  );
  const useDemo =
    isDemoMode() && !hasUserSearchKey && !body.llmConfig?.apiKey?.trim();

  // Stage 1: Distill 2 complementary search queries incorporating topic + background context
  let queries: string[] = [rawQuery];
  if (!useDemo) {
    const distilled = await completeOnce({
      role: "judge",
      messages: buildMultiSearchQueriesMessages({
        topic: debate.topic,
        context: debate.context || "",
        rawQuery,
        region,
      }),
      userOverride: body.llmConfig,
    }).catch(() => "");

    const parsed = parseMultiQueries(distilled);
    if (parsed.length > 0) {
      queries = parsed;
    } else if (debate.context?.trim() && rawQuery === debate.topic.trim()) {
      const compact = `${rawQuery} ${debate.context.trim().slice(0, 24)}`
        .replace(/[？?！!，,。；;：:]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      queries = [compact];
    }
  }

  const displayQuery = queries.join(" / ");

  try {
    // Stage 2: Execute multi-angle searches in parallel
    const searchRuns = await Promise.allSettled(
      queries.map((q) =>
        performWebResearch({
          query: q,
          region,
          searchSettings: body.searchSettings,
          demoMode: useDemo,
        })
      )
    );

    const allSources: SearchSourceItem[] = [];
    const directAnswers: string[] = [];
    const providerLabels = new Set<string>();

    for (const run of searchRuns) {
      if (run.status !== "fulfilled") continue;
      if (run.value.provider) providerLabels.add(run.value.provider);
      if (run.value.directAnswer?.trim()) {
        directAnswers.push(run.value.directAnswer.trim());
      }
      allSources.push(...run.value.sources);
    }

    const dedupedSources = dedupeSearchSources(allSources, 8);

    // Stage 3: Concurrently fetch and extract full-page excerpts for Top 3 readable URLs (3.5s hard timeout)
    let enrichedSources: Array<SearchSourceItem & { excerpt?: string }> =
      dedupedSources;
    let readCount = 0;

    if (!useDemo && dedupedSources.length > 0) {
      const enriched = await enrichSourcesWithPageContent(dedupedSources, 3);
      enrichedSources = enriched.enriched;
      readCount = enriched.readCount;
    }

    // Stage 4: Synthesize high-density structured brief with citations
    let summary = "";

    if (enrichedSources.length > 0 && !useDemo) {
      const sourcesText = enrichedSources
        .map((s, i) => {
          const bodyBlock = s.excerpt
            ? `摘要：${s.snippet}\n正文摘录：${s.excerpt}`
            : `摘要：${s.snippet}`;
          return `[${i + 1}] ${s.title}${s.source ? ` (${s.source})` : ""}\n${bodyBlock}`;
        })
        .join("\n\n");

      const directBlock =
        directAnswers.length > 0
          ? `搜索引擎直出摘要：\n${directAnswers.join("\n")}\n\n`
          : "";

      const llmSummary = await completeOnce({
        role: "judge",
        messages: buildResearchSummaryMessages({
          topic: debate.topic,
          context: debate.context,
          query: displayQuery,
          sourcesText: `${directBlock}${sourcesText}`,
        }),
        userOverride: body.llmConfig,
      }).catch(() => "");

      summary =
        llmSummary ||
        directAnswers.join("\n\n") ||
        enrichedSources
          .slice(0, 5)
          .map((s, i) => `- **[${i + 1}] ${s.title}**：${s.snippet.slice(0, 150)}`)
          .join("\n");
    } else if (directAnswers.length > 0) {
      summary = directAnswers.join("\n\n");
    }

    if (!summary) {
      summary = `未直接检索到与「${displayQuery}」高度匹配的公开摘要。建议调整关键词、切换国内/国外搜索源，或在「配置 API」中填写专业搜索 API Key（如博查、Tavily、Serper）。`;
    }

    const baseProvider =
      Array.from(providerLabels).join(" + ") || "联网检索";
    const providerBadge =
      readCount > 0 ? `${baseProvider} · 精读 ${readCount} 篇正文` : baseProvider;

    const item = addResearchItem({
      debate_id: id,
      query: displayQuery,
      region,
      provider: providerBadge,
      summary,
      sources: dedupedSources,
    });

    return NextResponse.json({ item });
  } catch (err) {
    const message = err instanceof Error ? err.message : "联网调研失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
