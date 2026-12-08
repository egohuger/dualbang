import { NextRequest, NextResponse } from "next/server";
import {
  addDebateMessage,
  getDebateById,
  updateDebateModels,
} from "@/lib/db";
import { resolveEffectiveConfig, streamChatCompletion } from "@/lib/llm";
import { buildDebaterMessages } from "@/lib/prompts";
import type { LLMEndpointConfig } from "@/types/debate";

export const dynamic = "force-dynamic";

function encodeSSE(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  );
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
    role?: "pro" | "con";
    llmConfig?: Partial<LLMEndpointConfig>;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }

  const aiMessages = debate.messages.filter((m) => m.role !== "user");
  if (aiMessages.length >= debate.max_turns) {
    return NextResponse.json(
      {
        error: `已达到最大发言次数上限 (${debate.max_turns} 次)，请点击「生成最终结论」进行收敛。`,
      },
      { status: 400 }
    );
  }

  const lastAi = aiMessages[aiMessages.length - 1];
  const role: "pro" | "con" =
    body.role === "pro" || body.role === "con"
      ? body.role
      : lastAi?.role === "pro"
      ? "con"
      : "pro";

  const turnIndex = aiMessages.length + 1;
  const effectiveCfg = resolveEffectiveConfig(role, body.llmConfig);
  updateDebateModels(
    id,
    role === "pro"
      ? { pro_model: effectiveCfg.model }
      : { con_model: effectiveCfg.model }
  );

  const promptMessages = buildDebaterMessages({
    topic: debate.topic,
    context: debate.context,
    role,
    turnIndex,
    history: debate.messages,
    research: debate.research,
  });

  const abortSignal = req.signal;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encodeSSE(event, data));
        } catch {
          // client closed
        }
      };

      let fullContent = "";
      let promptTokens = 0;
      let completionTokens = 0;

      try {
        send("turn_start", { role, turnIndex, model: effectiveCfg.model });

        for await (const chunk of streamChatCompletion({
          role,
          messages: promptMessages,
          userOverride: body.llmConfig,
          topic: debate.topic,
          turnIndex,
          signal: abortSignal,
        })) {
          if (chunk.reasoningDelta) {
            send("reasoning_token", { delta: chunk.reasoningDelta });
          }
          if (chunk.delta) {
            fullContent += chunk.delta;
            send("token", { delta: chunk.delta });
          }
          if (chunk.usage) {
            promptTokens = chunk.usage.prompt_tokens;
            completionTokens = chunk.usage.completion_tokens;
          }
        }

        const wasAborted = abortSignal.aborted;
        if (fullContent.trim()) {
          const saved = addDebateMessage({
            debate_id: id,
            turn_index: turnIndex,
            role,
            content: fullContent,
            interrupted: wasAborted,
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
          });
          if (!wasAborted) {
            send("turn_end", {
              message: saved,
              contextTokens: promptTokens + completionTokens,
              role,
            });
          }
        }
      } catch (err) {
        if (abortSignal.aborted) {
          if (fullContent.trim()) {
            addDebateMessage({
              debate_id: id,
              turn_index: turnIndex,
              role,
              content: fullContent,
              interrupted: true,
              prompt_tokens: promptTokens,
              completion_tokens: completionTokens,
            });
          }
        } else {
          const msg = err instanceof Error ? err.message : "生成发言失败";
          send("error", { message: msg });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
