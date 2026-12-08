import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { createDebate, listDebates } from "@/lib/db";
import { getRuntimeConfig } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const debates = listDebates(60);
    return NextResponse.json({ debates });
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取历史记录失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  let body: {
    topic?: string;
    context?: string;
    maxTurns?: number;
    models?: { pro?: string; con?: string; judge?: string };
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const topic = (body.topic || "").trim();
  const context = (body.context || "").trim();
  const maxTurns = Math.min(30, Math.max(4, Number(body.maxTurns) || 12));

  if (!topic) {
    return NextResponse.json({ error: "请输入需要分析的问题" }, { status: 400 });
  }
  if (topic.length > 500) {
    return NextResponse.json({ error: "问题长度不能超过 500 字" }, { status: 400 });
  }

  const runtime = getRuntimeConfig();
  const id = nanoid(10);

  const debate = createDebate({
    id,
    topic,
    context,
    max_turns: maxTurns,
    pro_model: body.models?.pro?.trim() || runtime.defaultModels.pro,
    con_model: body.models?.con?.trim() || runtime.defaultModels.con,
    judge_model: body.models?.judge?.trim() || runtime.defaultModels.judge,
  });

  return NextResponse.json({ debate });
}
