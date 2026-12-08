"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownRendererProps {
  content: string;
  variant?: "default" | "conclusion";
  streaming?: boolean;
}

export function MarkdownRenderer({
  content,
  variant = "default",
  streaming = false,
}: MarkdownRendererProps) {
  const baseClass =
    variant === "conclusion" ? "markdown-conclusion" : "markdown-body";

  return (
    <div className={`${baseClass} ${streaming ? "streaming-cursor" : ""}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}
