import { parseResearchSuggestion } from "@/lib/prompts";
import type { DebateDetail } from "@/types/debate";

export function debateToMarkdown(debate: DebateDetail): string {
  const lines: string[] = [];
  lines.push(`# ${debate.topic}`);
  lines.push("");

  if (debate.context?.trim()) {
    lines.push(`> **补充背景**：${debate.context.trim()}`);
    lines.push("");
  }

  const created = new Date(debate.created_at).toLocaleString("zh-CN");
  lines.push(`- 推演时间：${created}`);
  lines.push(
    `- 发言次数：${debate.messages.filter((m) => m.role !== "user").length} 次`
  );
  lines.push("");

  if (debate.research && debate.research.length > 0) {
    lines.push("## 事实库（AI 调研资料）");
    lines.push("");
    debate.research.forEach((item, idx) => {
      lines.push(`### 调研 ${idx + 1}：${item.query}（${item.provider}）`);
      lines.push(item.summary.trim());
      if (item.sources.length > 0) {
        lines.push("");
        item.sources.forEach((s) => {
          lines.push(
            s.url ? `- [${s.title}](${s.url})` : `- ${s.title}`
          );
        });
      }
      lines.push("");
    });
  }

  lines.push("## 思辨记录");
  lines.push("");

  for (const msg of debate.messages) {
    if (msg.role === "user") {
      lines.push(`> **主持人补充**：${msg.content.trim()}`);
      lines.push("");
      continue;
    }
    const label = msg.role === "pro" ? "正方（支持视角）" : "反方（质疑视角）";
    const interrupted = msg.interrupted ? " [已打断]" : "";
    const { cleanContent } = parseResearchSuggestion(msg.content);
    lines.push(`### #${msg.turn_index} ${label}${interrupted}`);
    lines.push(cleanContent.trim());
    lines.push("");
  }

  if (debate.conclusions && debate.conclusions.length > 1) {
    lines.push("---");
    lines.push("");
    lines.push("## 最终统一结论（多版本记录）");
    lines.push("");
    for (const ver of debate.conclusions) {
      lines.push(
        `### 第 ${ver.version} 版结论（基于 ${ver.based_on_turns} 次发言）`
      );
      lines.push("");
      lines.push(ver.content.trim());
      lines.push("");
    }
  } else if (debate.conclusion?.trim()) {
    lines.push("---");
    lines.push("");
    lines.push("## 最终统一结论");
    lines.push("");
    lines.push(debate.conclusion.trim());
    lines.push("");
  }

  return lines.join("\n");
}
