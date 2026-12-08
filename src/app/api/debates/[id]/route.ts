import { NextRequest, NextResponse } from "next/server";
import { deleteDebate, getDebateById, updateDebateMaxTurns } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const debate = getDebateById(id);
    if (!debate) {
      return NextResponse.json({ error: "未找到该思辨记录" }, { status: 404 });
    }
    return NextResponse.json({ debate });
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取记录失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { maxTurns?: number };
    const maxTurns = Number(body.maxTurns);
    if (!Number.isFinite(maxTurns)) {
      return NextResponse.json({ error: "无效的最大发言次数" }, { status: 400 });
    }
    const clamped = Math.min(30, Math.max(4, Math.round(maxTurns)));
    const ok = updateDebateMaxTurns(id, clamped);
    if (!ok) {
      return NextResponse.json({ error: "未找到该思辨记录" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, max_turns: clamped });
  } catch (err) {
    const message = err instanceof Error ? err.message : "更新设置失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = deleteDebate(id);
    if (!deleted) {
      return NextResponse.json({ error: "未找到该思辨记录" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "删除记录失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
