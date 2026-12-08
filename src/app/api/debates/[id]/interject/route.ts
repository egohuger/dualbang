import { NextRequest, NextResponse } from "next/server";
import { addDebateMessage, getDebateById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const debate = getDebateById(id);
  if (!debate) {
    return NextResponse.json({ error: "未找到该思辨记录" }, { status: 404 });
  }

  let body: { content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const content = (body.content || "").trim();
  if (!content) {
    return NextResponse.json({ error: "补充内容不能为空" }, { status: 400 });
  }

  const aiCount = debate.messages.filter((m) => m.role !== "user").length;
  const saved = addDebateMessage({
    debate_id: id,
    turn_index: aiCount,
    role: "user",
    content,
  });

  return NextResponse.json({ message: saved });
}
