import { NextRequest, NextResponse } from "next/server";
import {
  addConclusionVersion,
  getDebateById,
  updateDebateConclusion,
  updateDebateModels,
} from "@/lib/db";
import { resolveEffectiveConfig, streamChatCompletion } from "@/lib/llm";
import { buildJudgeMessages } from "@/lib/prompts";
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

  let body: { llmConfig?: Partial<LLMEndpointConfig> } = {};
  try {
    body = await req.json();
  } catch {
    // optional body
  }

  const effectiveCfg = resolveEffectiveConfig("judge", body.llmConfig);
  updateDebateModels(id, { judge_model: effectiveCfg.model });

  const judgeMessages = buildJudgeMessages({
    topic: debate.topic,
    context: debate.context,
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
          // closed
        }
      };

      let conclusion = "";
      try {
        send("conclusion_start", { model: effectiveCfg.model });

        for await (const chunk of streamChatCompletion({
          role: "judge",
          messages: judgeMessages,
          userOverride: body.llmConfig,
          topic: debate.topic,
          signal: abortSignal,
        })) {
          if (chunk.reasoningDelta) {
            send("reasoning_token", { delta: chunk.reasoningDelta });
          }
          if (chunk.delta) {
            conclusion += chunk.delta;
            send("token", { delta: chunk.delta });
          }
        }

        if (!abortSignal.aborted && conclusion.trim()) {
          const aiTurns = debate.messages.filter((m) => m.role !== "user").length;
          const savedVersion = addConclusionVersion({
            debate_id: id,
            content: conclusion,
            based_on_turns: aiTurns,
            judge_model: effectiveCfg.model,
            status: "completed",
          });
          send("done", { conclusion, versionItem: savedVersion });
        } else if (conclusion.trim()) {
          updateDebateConclusion(id, conclusion, "active");
        }
      } catch (err) {
        if (!abortSignal.aborted) {
          const msg = err instanceof Error ? err.message : "生成结论失败";
          send("error", { message: msg });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // closed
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
