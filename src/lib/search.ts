import type {
  DomesticSearchProviderId,
  GlobalSearchProviderId,
  SearchRegion,
  SearchSourceItem,
  UserSearchSettings,
} from "@/types/debate";

interface RawSearchResult {
  providerLabel: string;
  sources: SearchSourceItem[];
  directAnswer?: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ensp;|&emsp;|&nbsp;/g, " ")
    .replace(/&#0?183;/g, "·")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeSources(items: SearchSourceItem[], limit = 6): SearchSourceItem[] {
  const seen = new Set<string>();
  const out: SearchSourceItem[] = [];
  for (const item of items) {
    const key = (item.url || item.title).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

const SKIP_FETCH_DOMAINS = [
  "douyin.com",
  "tiktok.com",
  "bilibili.com",
  "youtube.com",
  "youtu.be",
  "v.qq.com",
  "iqiyi.com",
  "xiaohongshu.com",
  "weibo.com",
  "baidu.com/link",
];

function isReadablePageUrl(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (/\.(pdf|zip|rar|exe|dmg|mp4|mp3|jpg|jpeg|png|webp)(\?|$)/i.test(lower)) {
    return false;
  }
  return !SKIP_FETCH_DOMAINS.some((d) => lower.includes(d));
}

async function fetchPageExcerpt(
  url: string,
  timeoutMs = 3500
): Promise<string> {
  if (!isReadablePageUrl(url)) return "";
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.5",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) return "";
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("text/html")) return "";

    const rawHtml = (await res.text()).slice(0, 260_000);
    // Prefer <article> or <main> if present to avoid nav/sidebar noise
    const mainBlock =
      rawHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
      rawHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
      rawHtml;

    const cleaned = mainBlock
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
      .replace(/<header[\s\S]*?<\/header>/gi, " ")
      .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
      .replace(/<aside[\s\S]*?<\/aside>/gi, " ");

    // Extract meaningful paragraphs
    const pMatches = cleaned.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [];
    const paragraphs = pMatches
      .map((p) => stripHtml(p))
      .filter((t) => t.length >= 22);

    const text =
      paragraphs.length >= 2
        ? paragraphs.join("\n")
        : stripHtml(cleaned);

    return text.slice(0, 900).trim();
  } catch {
    return "";
  }
}

export async function enrichSourcesWithPageContent(
  sources: SearchSourceItem[],
  maxPages = 3
): Promise<{
  enriched: Array<SearchSourceItem & { excerpt?: string }>;
  readCount: number;
}> {
  const candidates: number[] = [];
  for (let i = 0; i < sources.length && candidates.length < maxPages; i++) {
    if (isReadablePageUrl(sources[i].url)) {
      candidates.push(i);
    }
  }

  const results = await Promise.allSettled(
    candidates.map((idx) => fetchPageExcerpt(sources[idx].url, 3500))
  );

  let readCount = 0;
  const enriched: Array<SearchSourceItem & { excerpt?: string }> = sources.map(
    (s) => ({ ...s })
  );

  results.forEach((res, i) => {
    if (res.status === "fulfilled" && res.value.length >= 80) {
      enriched[candidates[i]].excerpt = res.value;
      readCount++;
    }
  });

  return { enriched, readCount };
}

export function dedupeSearchSources(
  items: SearchSourceItem[],
  limit = 8
): SearchSourceItem[] {
  return dedupeSources(items, limit);
}

async function searchBaiduHtml(query: string): Promise<SearchSourceItem[]> {
  const url = new URL("https://www.baidu.com/s");
  url.searchParams.set("wd", query);
  url.searchParams.set("rn", "10");

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const html = await res.text();

  const chunks = html
    .split(/<div[^>]+class="[^"]*result\s+c-container[^"]*"/i)
    .slice(1);
  const items: SearchSourceItem[] = [];

  for (const chunk of chunks) {
    const gt = chunk.indexOf(">");
    if (gt === -1) continue;
    const attrs = chunk.slice(0, gt);
    const body = chunk.slice(gt + 1);

    const mu = (attrs.match(/\bmu="([^"]+)"/)?.[1] || "").replace(/&amp;/g, "&");
    const h3 = body.match(
      /<h3[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!h3) continue;

    const title = stripHtml(h3[2]);
    const href = mu || h3[1];
    const h3End = body.indexOf("</h3>");
    const afterH3 = h3End !== -1 ? body.slice(h3End + 5) : body;

    // Remove HTML comments (including Baidu s-data JSON), scripts, styles, and trailing UI labels
    const cleaned = afterH3
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ");
    const snippet = stripHtml(cleaned)
      .replace(/\s*百度快照\s*/g, " ")
      .replace(/\s*播报\s*暂停\s*/g, " ")
      .trim()
      .slice(0, 260);

    if (title && snippet.length > 15) {
      items.push({
        title,
        url: href,
        snippet,
        source: "百度搜索",
      });
    }
    if (items.length >= 6) break;
  }

  return items;
}

async function searchBingHtml(
  query: string,
  mode: "cn" | "global"
): Promise<SearchSourceItem[]> {
  const host = mode === "cn" ? "https://cn.bing.com/search" : "https://www.bing.com/search";
  const url = new URL(host);
  url.searchParams.set("q", query);
  if (mode === "global") {
    url.searchParams.set("setlang", "en");
  }

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept-Language":
        mode === "cn" ? "zh-CN,zh;q=0.9,en;q=0.5" : "en-US,en;q=0.9",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const html = await res.text();

  const blocks = html.match(/<li class="b_algo"[\s\S]*?<\/li>/g) || [];
  const items: SearchSourceItem[] = [];

  for (const block of blocks) {
    const h2 = block.match(
      /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!h2) continue;
    const href = h2[1];
    const title = stripHtml(h2[2]);
    const pMatch =
      block.match(/<div class="b_caption"[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = pMatch ? stripHtml(pMatch[1]) : "";
    if (title && (snippet || href)) {
      items.push({
        title,
        url: href,
        snippet: snippet || title,
        source: mode === "cn" ? "Bing 中文" : "Bing Global",
      });
    }
    if (items.length >= 6) break;
  }
  return items;
}

async function searchDuckDuckGoHtml(
  query: string,
  regionParam?: string
): Promise<SearchSourceItem[]> {
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", query);
  if (regionParam) url.searchParams.set("kl", regionParam);

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const html = await res.text();

  const items: SearchSourceItem[] = [];
  const blockRegex =
    /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null && items.length < 6) {
    let href = match[1];
    // Decode DDG redirect URL if present
    try {
      const parsed = new URL(href, "https://duckduckgo.com");
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) href = uddg;
    } catch {
      // keep original
    }
    const title = stripHtml(match[2]);
    const snippet = stripHtml(match[3]);
    if (title && snippet) {
      items.push({ title, url: href, snippet, source: "DuckDuckGo" });
    }
  }
  return items;
}

async function searchWikipedia(
  query: string,
  lang: "zh" | "en"
): Promise<SearchSourceItem[]> {
  const apiUrl = new URL(`https://${lang}.wikipedia.org/w/api.php`);
  apiUrl.searchParams.set("action", "query");
  apiUrl.searchParams.set("list", "search");
  apiUrl.searchParams.set("srsearch", query);
  apiUrl.searchParams.set("format", "json");
  apiUrl.searchParams.set("srlimit", "4");

  const res = await fetch(apiUrl.toString(), {
    headers: { "User-Agent": "DualMind-Research/1.0" },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
  };
  return (data.query?.search || []).map((item) => ({
    title: item.title,
    url: `https://${lang}.wikipedia.org/?curid=${item.pageid}`,
    snippet: stripHtml(item.snippet),
    source: lang === "zh" ? "中文维基百科" : "Wikipedia",
  }));
}

async function searchBocha(query: string, apiKey: string): Promise<RawSearchResult> {
  const res = await fetch("https://api.bochaai.com/v1/web-search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      summary: true,
      count: 6,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`博查搜索 API 返回 ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: {
      webPages?: {
        value?: Array<{
          name?: string;
          url?: string;
          snippet?: string;
          summary?: string;
          siteName?: string;
        }>;
      };
    };
  };

  const pages = json.data?.webPages?.value || [];
  return {
    providerLabel: "博查 AI 搜索",
    sources: pages.slice(0, 6).map((p) => ({
      title: p.name || "无标题",
      url: p.url || "",
      snippet: p.summary || p.snippet || "",
      source: p.siteName || "博查",
    })),
  };
}

async function searchOpenAICompatibleWebModel(params: {
  providerLabel: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  query: string;
  extraBody?: Record<string, unknown>;
}): Promise<RawSearchResult> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        {
          role: "system",
          content:
            "你是一个专业的事实调研助手。请结合联网搜索能力，针对用户查询整理 4~6 条客观、最新、可核查的关键事实与数据，尽量标注信息来源或年份，语言简洁中立。",
        },
        {
          role: "user",
          content: `请联网检索并整理关于以下主题的客观事实与最新数据：${params.query}`,
        },
      ],
      temperature: 0.2,
      ...(params.extraBody || {}),
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${params.providerLabel} 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const answer = data.choices?.[0]?.message?.content?.trim() || "";
  return {
    providerLabel: params.providerLabel,
    directAnswer: answer,
    sources: answer
      ? [
          {
            title: `${params.providerLabel} 联网调研摘要`,
            url: "",
            snippet: answer.slice(0, 260),
            source: params.providerLabel,
          },
        ]
      : [],
  };
}

async function searchTavily(query: string, apiKey: string): Promise<RawSearchResult> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      include_answer: true,
      max_results: 6,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Tavily API 返回 ${res.status}`);
  const data = (await res.json()) as {
    answer?: string;
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };
  return {
    providerLabel: "Tavily Search",
    directAnswer: data.answer,
    sources: (data.results || []).slice(0, 6).map((r) => ({
      title: r.title || "Untitled",
      url: r.url || "",
      snippet: r.content || "",
      source: "Tavily",
    })),
  };
}

async function searchSerper(query: string, apiKey: string): Promise<RawSearchResult> {
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q: query, num: 6 }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Serper API 返回 ${res.status}`);
  const data = (await res.json()) as {
    organic?: Array<{ title?: string; link?: string; snippet?: string }>;
  };
  return {
    providerLabel: "Serper (Google)",
    sources: (data.organic || []).slice(0, 6).map((r) => ({
      title: r.title || "Untitled",
      url: r.link || "",
      snippet: r.snippet || "",
      source: "Google",
    })),
  };
}

async function searchExa(query: string, apiKey: string): Promise<RawSearchResult> {
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: 6,
      contents: { text: { maxCharacters: 400 } },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Exa API 返回 ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; text?: string }>;
  };
  return {
    providerLabel: "Exa Search",
    sources: (data.results || []).slice(0, 6).map((r) => ({
      title: r.title || "Untitled",
      url: r.url || "",
      snippet: r.text || "",
      source: "Exa",
    })),
  };
}

async function searchBrave(query: string, apiKey: string): Promise<RawSearchResult> {
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", "6");

  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Brave Search API 返回 ${res.status}`);
  const data = (await res.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
  };
  return {
    providerLabel: "Brave Search",
    sources: (data.web?.results || []).slice(0, 6).map((r) => ({
      title: r.title || "Untitled",
      url: r.url || "",
      snippet: r.description || "",
      source: "Brave",
    })),
  };
}

async function runDomesticProvider(
  provider: DomesticSearchProviderId,
  query: string,
  keys: UserSearchSettings["keys"]
): Promise<RawSearchResult> {
  if (provider === "bocha" && keys.bocha?.trim()) {
    return searchBocha(query, keys.bocha.trim());
  }
  if (provider === "yuanbao" && keys.yuanbaoApiKey?.trim()) {
    return searchOpenAICompatibleWebModel({
      providerLabel: "腾讯元宝 / 混元搜索",
      baseUrl: keys.yuanbaoBaseUrl || "https://api.hunyuan.cloud.tencent.com/v1",
      apiKey: keys.yuanbaoApiKey.trim(),
      model: keys.yuanbaoModel || "hunyuan-turbo",
      query,
      extraBody: { enable_enhancement: true },
    });
  }
  if (provider === "deepseek_search" && keys.deepseekSearchApiKey?.trim()) {
    return searchOpenAICompatibleWebModel({
      providerLabel: "DeepSeek 联网搜索",
      baseUrl:
        keys.deepseekSearchBaseUrl || "https://ark.cn-beijing.volces.com/api/v3",
      apiKey: keys.deepseekSearchApiKey.trim(),
      model: keys.deepseekSearchModel || "deepseek-v3-250324",
      query,
    });
  }

  // Free domestic primary: Baidu Search (accurate full-query Chinese ranking)
  const baiduItems = await searchBaiduHtml(query).catch(() => []);
  if (baiduItems.length >= 2) {
    return {
      providerLabel: "免费中文搜索（百度）",
      sources: dedupeSources(baiduItems, 6),
    };
  }

  // Secondary fallback only if Baidu returned too few results
  const [ddg, wiki] = await Promise.allSettled([
    searchDuckDuckGoHtml(query, "cn-zh"),
    searchWikipedia(query, "zh"),
  ]);
  const combined: SearchSourceItem[] = [
    ...baiduItems,
    ...(ddg.status === "fulfilled" ? ddg.value : []),
    ...(wiki.status === "fulfilled" ? wiki.value : []),
  ];
  return {
    providerLabel: "免费中文搜索（多源兜底）",
    sources: dedupeSources(combined, 6),
  };
}

async function runGlobalProvider(
  provider: GlobalSearchProviderId,
  query: string,
  keys: UserSearchSettings["keys"]
): Promise<RawSearchResult> {
  if (provider === "tavily" && keys.tavily?.trim()) {
    return searchTavily(query, keys.tavily.trim());
  }
  if (provider === "serper" && keys.serper?.trim()) {
    return searchSerper(query, keys.serper.trim());
  }
  if (provider === "exa" && keys.exa?.trim()) {
    return searchExa(query, keys.exa.trim());
  }
  if (provider === "brave" && keys.brave?.trim()) {
    return searchBrave(query, keys.brave.trim());
  }

  // Free global fallback: DuckDuckGo + Bing Global + en Wikipedia
  const [ddg, bing, wiki] = await Promise.allSettled([
    searchDuckDuckGoHtml(query, "wt-wt"),
    searchBingHtml(query, "global"),
    searchWikipedia(query, "en"),
  ]);
  const combined: SearchSourceItem[] = [
    ...(ddg.status === "fulfilled" ? ddg.value : []),
    ...(bing.status === "fulfilled" ? bing.value : []),
    ...(wiki.status === "fulfilled" ? wiki.value : []),
  ];
  return {
    providerLabel: "免费全球搜索（DDG/Bing）",
    sources: dedupeSources(combined, 6),
  };
}

export async function performWebResearch(params: {
  query: string;
  region: SearchRegion;
  searchSettings?: Partial<UserSearchSettings>;
  demoMode?: boolean;
}): Promise<{
  provider: string;
  sources: SearchSourceItem[];
  directAnswer?: string;
}> {
  const { query, region, searchSettings, demoMode } = params;

  if (demoMode) {
    const regionLabel =
      region === "domestic"
        ? "免费中文搜索（演示）"
        : region === "global"
        ? "免费全球搜索（演示）"
        : "国内+国外双源检索（演示）";
    return {
      provider: regionLabel,
      directAnswer: `围绕「${query}」检索到以下参考事实：\n- 行业公开调研显示，近两年相关领域的决策周期普遍拉长，前期小步验证的成功率显著高于一次性重投入。\n- 关键风险主要集中在资源缓冲不足与对隐性机会成本的低估。\n- 建议在决策前量化 3 个核心指标：可承受最大损失、阶段验证周期以及可逆退出路径。`,
      sources: [
        {
          title: `关于「${query.slice(0, 24)}」的行业调研与数据摘要`,
          url: "https://example.com/research-report",
          snippet:
            "多项公开案例表明，结合阶段性里程碑与明确止损线的方案，在不确定性环境下表现更稳健。",
          source: region === "global" ? "Global Demo Index" : "中文演示索引",
        },
        {
          title: "决策风险评估与机会成本对照参考",
          url: "https://example.com/risk-framework",
          snippet:
            "将不可逆决策拆解为可逆的小实验，可以显著降低信息不对称带来的试错成本。",
          source: region === "global" ? "Wikipedia (Demo)" : "中文维基（演示）",
        },
      ],
    };
  }

  const domesticProvider = searchSettings?.domesticProvider || "free_cn";
  const globalProvider = searchSettings?.globalProvider || "free_global";
  const keys = searchSettings?.keys || {};

  if (region === "domestic") {
    const res = await runDomesticProvider(domesticProvider, query, keys);
    return {
      provider: res.providerLabel,
      sources: res.sources,
      directAnswer: res.directAnswer,
    };
  }

  if (region === "global") {
    const res = await runGlobalProvider(globalProvider, query, keys);
    return {
      provider: res.providerLabel,
      sources: res.sources,
      directAnswer: res.directAnswer,
    };
  }

  // Both domestic & global in parallel
  const [domRes, gloRes] = await Promise.allSettled([
    runDomesticProvider(domesticProvider, query, keys),
    runGlobalProvider(globalProvider, query, keys),
  ]);

  const providers: string[] = [];
  const sources: SearchSourceItem[] = [];
  const answers: string[] = [];

  if (domRes.status === "fulfilled") {
    providers.push(domRes.value.providerLabel);
    sources.push(...domRes.value.sources.slice(0, 4));
    if (domRes.value.directAnswer) answers.push(domRes.value.directAnswer);
  }
  if (gloRes.status === "fulfilled") {
    providers.push(gloRes.value.providerLabel);
    sources.push(...gloRes.value.sources.slice(0, 4));
    if (gloRes.value.directAnswer) answers.push(gloRes.value.directAnswer);
  }

  return {
    provider: providers.join(" + ") || "双源检索",
    sources,
    directAnswer: answers.join("\n\n") || undefined,
  };
}
