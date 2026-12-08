import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: { baseUrl?: string; apiKey?: string; model?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求格式无效" }, { status: 400 });
  }

  const baseUrl = (body.baseUrl || "").trim().replace(/\/+$/, "");
  const apiKey = (body.apiKey || "").trim();
  const model = (body.model || "").trim();

  if (!baseUrl || !apiKey || !model) {
    return NextResponse.json(
      { error: "请先完整填写 Base URL、API Key 和模型名称" },
      { status: 400 }
    );
  }

  try {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 5,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          ok: false,
          error: `连接失败 (${res.status}): ${errText.slice(0, 180) || res.statusText}`,
        },
        { status: 200 }
      );
    }

    const latencyMs = Date.now() - start;
    return NextResponse.json({ ok: true, latencyMs });
  } catch (err) {
    const message = err instanceof Error ? err.message : "网络请求失败";
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
