import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface DiscoveredModel {
  id: string;
  contextWindow?: number;
}

export async function POST(req: NextRequest) {
  let body: { baseUrl?: string; apiKey?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式无效" }, { status: 400 });
  }

  const baseUrl = (body.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = (body.apiKey || "").trim();

  if (!baseUrl) {
    return NextResponse.json(
      { ok: false, error: "请先填写 API Base URL" },
      { status: 400 }
    );
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json({
        ok: false,
        error: `拉取模型列表失败 (${res.status}): ${errText.slice(0, 140) || res.statusText}`,
      });
    }

    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        context_length?: number;
        max_context_length?: number;
        top_provider?: { context_length?: number };
      }>;
      models?: Array<{ id?: string; name?: string }>;
    };

    const rawList = Array.isArray(json.data)
      ? json.data
      : Array.isArray(json.models)
      ? json.models.map((m) => ({ id: m.id || m.name }))
      : [];

    const seen = new Set<string>();
    const models: DiscoveredModel[] = [];

    for (const item of rawList) {
      const id = (item.id || "").trim();
      if (!id || seen.has(id)) continue;
      // Filter out obvious non-chat embedding/tts/whisper/image-only models if list is huge
      const lower = id.toLowerCase();
      if (
        lower.includes("embedding") ||
        lower.includes("whisper") ||
        lower.includes("tts-") ||
        lower.includes("dall-e") ||
        lower.includes("moderation")
      ) {
        continue;
      }
      seen.add(id);
      const cw =
        Number(
          (item as { context_length?: number }).context_length ||
            (item as { max_context_length?: number }).max_context_length ||
            (item as { top_provider?: { context_length?: number } }).top_provider
              ?.context_length ||
            0
        ) || undefined;
      models.push({ id, contextWindow: cw });
    }

    models.sort((a, b) => a.id.localeCompare(b.id));

    return NextResponse.json({ ok: true, models });
  } catch (err) {
    const message = err instanceof Error ? err.message : "网络请求失败";
    return NextResponse.json({
      ok: false,
      error: `无法连接模型列表接口：${message}`,
    });
  }
}
