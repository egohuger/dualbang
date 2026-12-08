"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  MapPin,
  MessageCirclePlus,
  Scale,
  Search,
  Share2,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { FactVault } from "@/components/FactVault";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { debateToMarkdown } from "@/lib/markdown";
import { parseResearchSuggestion } from "@/lib/prompts";
import { formatTokenCount } from "@/lib/settings";
import type {
  DebateDetail,
  DebateMessage,
  SearchRegion,
} from "@/types/debate";

export interface StreamingState {
  phase: "idle" | "debating" | "concluding";
  role?: "pro" | "con";
  turnIndex?: number;
}

interface DebateArenaProps {
  debate: DebateDetail;
  streamingState?: StreamingState;
  streamingConclusion?: string;
  proContextWindow?: number;
  conContextWindow?: number;
  defaultSearchRegion?: SearchRegion;
  searching?: boolean;
  errorMessage?: string | null;
  onRunResearch?: (query: string, region: SearchRegion) => Promise<void>;
  isShareView?: boolean;
  factExpandSignal?: number;
  researchJumpNotice?: string | null;
  onJumpToLatestFact?: () => void;
  onDismissResearchJump?: () => void;
  newTurnJumpNotice?: string | null;
  onJumpToLatestTurn?: () => void;
  onDismissNewTurnJump?: () => void;
}

type TimelineBlock =
  | { type: "user"; message: DebateMessage }
  | {
      type: "pair";
      pairIndex: number;
      pro?: DebateMessage;
      con?: DebateMessage;
    };

function buildTimelineBlocks(messages: DebateMessage[]): TimelineBlock[] {
  const blocks: TimelineBlock[] = [];
  let currentPair: { pro?: DebateMessage; con?: DebateMessage } | null = null;
  let pairCount = 0;

  const flushPair = () => {
    if (currentPair && (currentPair.pro || currentPair.con)) {
      pairCount++;
      blocks.push({
        type: "pair",
        pairIndex: pairCount,
        pro: currentPair.pro,
        con: currentPair.con,
      });
      currentPair = null;
    }
  };

  for (const msg of messages) {
    if (msg.role === "user") {
      flushPair();
      blocks.push({ type: "user", message: msg });
      continue;
    }

    if (!currentPair) {
      currentPair = {};
    }

    if (msg.role === "pro") {
      if (currentPair.pro) {
        flushPair();
        currentPair = { pro: msg };
      } else {
        currentPair.pro = msg;
      }
    } else {
      if (currentPair.con) {
        flushPair();
        currentPair = { con: msg };
      } else {
        currentPair.con = msg;
        if (currentPair.pro) {
          flushPair();
        }
      }
    }
  }

  flushPair();
  return blocks;
}

function InlineResearchSuggestion({
  initialQuery,
  initialRegion,
  accent,
  searching,
  onRunResearch,
}: {
  initialQuery: string;
  initialRegion: SearchRegion;
  accent: "emerald" | "rose";
  searching: boolean;
  onRunResearch: (query: string, region: SearchRegion) => Promise<void>;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [region, setRegion] = useState<SearchRegion>(initialRegion);
  const [runningHere, setRunningHere] = useState(false);
  const [done, setDone] = useState(false);

  const handleGo = async () => {
    const q = query.trim();
    if (!q || searching) return;
    setRunningHere(true);
    try {
      await onRunResearch(q, region);
      setDone(true);
    } finally {
      setRunningHere(false);
    }
  };

  return (
    <div
      className={`mt-4 rounded-xl border p-3 ${
        accent === "emerald"
          ? "border-emerald-200/70 bg-emerald-50/40"
          : "border-rose-200/70 bg-rose-50/40"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
          <Search className="h-3 w-3 text-amber-600" />
          AI 建议查证以下事实（可修改后一键入库）
        </span>
        {done && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <Check className="h-3 w-3" />
            已存入事实库
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (done) setDone(false);
          }}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setRegion("domestic")}
              className={`inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 font-medium transition ${
                region === "domestic"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <MapPin className="h-2.5 w-2.5" />
              国内
            </button>
            <button
              type="button"
              onClick={() => setRegion("global")}
              className={`inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 font-medium transition ${
                region === "global"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Globe className="h-2.5 w-2.5" />
              国外
            </button>
            <button
              type="button"
              onClick={() => setRegion("both")}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                region === "both"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              双源
            </button>
          </div>

          <button
            type="button"
            disabled={!query.trim() || searching}
            onClick={() => void handleGo()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {runningHere ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Search className="h-3 w-3" />
            )}
            {runningHere ? "调研中..." : done ? "再次调研" : "开始调研"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ContextMeter({
  label,
  tokens,
  windowSize,
  accent,
}: {
  label: string;
  tokens: number;
  windowSize: number;
  accent: "emerald" | "rose";
}) {
  const pct = Math.min(100, Math.round((tokens / Math.max(1, windowSize)) * 100));
  const isHigh = pct >= 85;
  const isWarn = pct >= 65 && pct < 85;

  const barColor = isHigh
    ? "bg-rose-500"
    : isWarn
    ? "bg-amber-500"
    : accent === "emerald"
    ? "bg-emerald-500"
    : "bg-rose-400";

  return (
    <div className="flex flex-1 flex-col gap-1 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200/70">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-600">{label}</span>
        <span
          className={`font-semibold ${
            isHigh
              ? "text-rose-600"
              : isWarn
              ? "text-amber-600"
              : "text-slate-700"
          }`}
        >
          {pct}%{" "}
          <span className="font-normal text-slate-400">
            ({formatTokenCount(tokens)} / {formatTokenCount(windowSize)})
          </span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.max(pct, tokens > 0 ? 3 : 0)}%` }}
        />
      </div>
    </div>
  );
}

export function DebateArena({
  debate,
  streamingState = { phase: "idle" },
  streamingConclusion = "",
  proContextWindow = 64000,
  conContextWindow = 64000,
  defaultSearchRegion = "domestic",
  searching = false,
  errorMessage,
  onRunResearch,
  isShareView = false,
  factExpandSignal = 0,
  researchJumpNotice,
  onJumpToLatestFact,
  onDismissResearchJump,
  newTurnJumpNotice,
  onJumpToLatestTurn,
  onDismissNewTurnJump,
}: DebateArenaProps) {
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [contextExpanded, setContextExpanded] = useState(false);

  const savedConclusions = debate.conclusions || [];
  const [selectedConclusionIdx, setSelectedConclusionIdx] = useState<number>(
    Math.max(0, savedConclusions.length - 1)
  );

  // Auto-switch to newest conclusion when a new version is saved or debate changes
  useEffect(() => {
    setSelectedConclusionIdx(Math.max(0, savedConclusions.length - 1));
  }, [debate.id, savedConclusions.length]);

  const userSupplements = debate.messages.filter((m) => m.role === "user");
  const allBackgroundEntries: Array<{ label: string; text: string }> = [
    ...(debate.context?.trim()
      ? [{ label: "初始背景", text: debate.context.trim() }]
      : []),
    ...userSupplements.map((m, i) => ({
      label: `补充 #${i + 1}`,
      text: m.content.trim(),
    })),
  ];

  const latestConclusion =
    savedConclusions.length > 0
      ? savedConclusions[savedConclusions.length - 1]
      : null;

  const newItemsAfterConclusion = latestConclusion
    ? debate.messages.filter((m) => m.created_at > latestConclusion.created_at)
        .length +
      (debate.research || []).filter(
        (r) => r.created_at > latestConclusion.created_at
      ).length
    : 0;

  const aiMessagesCount = debate.messages.filter((m) => m.role !== "user").length;
  const blocks = buildTimelineBlocks(debate.messages);

  const maxContextPct = Math.max(
    Math.round((debate.pro_context_tokens / Math.max(1, proContextWindow)) * 100),
    Math.round((debate.con_context_tokens / Math.max(1, conContextWindow)) * 100)
  );

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
  };

  const handleCopyShareLink = async () => {
    const url = `${window.location.origin}/d/${debate.id}`;
    await copyText(url);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  };

  const handleCopyMarkdown = async () => {
    await copyText(debateToMarkdown(debate));
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    const md = debateToMarkdown(debate);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `双想炮-${debate.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isBusy = searching || streamingState.phase !== "idle";

  return (
    <div
      className={`mx-auto w-full max-w-5xl space-y-6 ${
        isShareView ? "pb-16" : "pb-52"
      }`}
    >
      {/* Sticky Topic & Initial Context Bar (always visible while scrolling) */}
      {!isShareView && (
        <div className="sticky top-12 z-20 space-y-2 lg:top-3">
          <div className="rounded-xl border border-slate-200/90 bg-white/95 px-4 py-2.5 shadow-xs backdrop-blur">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                议题
              </span>
              <p className="line-clamp-1 flex-1 text-xs font-semibold text-slate-900 sm:text-sm">
                {debate.topic}
              </p>
            </div>

            {allBackgroundEntries.length > 0 && (
              <div className="mt-1.5 border-t border-slate-100 pt-1.5">
                {!contextExpanded ? (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600">
                      <span className="mr-1.5 inline-flex items-center rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        {allBackgroundEntries.length === 1
                          ? allBackgroundEntries[0].label
                          : `背景与补充 (${allBackgroundEntries.length})`}
                      </span>
                      <span className="line-clamp-1 inline">
                        {allBackgroundEntries[allBackgroundEntries.length - 1].text}
                      </span>
                    </div>
                    {(allBackgroundEntries.length > 1 ||
                      allBackgroundEntries[0].text.length > 44) && (
                      <button
                        type="button"
                        onClick={() => setContextExpanded(true)}
                        className="shrink-0 text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        {allBackgroundEntries.length > 1 ? "展开全部" : "展开"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-indigo-700">
                        全部背景与补充条件 ({allBackgroundEntries.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setContextExpanded(false)}
                        className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        收起
                      </button>
                    </div>
                    <div className="thin-scrollbar max-h-36 space-y-1.5 overflow-y-auto pr-1">
                      {allBackgroundEntries.map((entry, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700"
                        >
                          <span className="mr-1.5 inline-flex items-center rounded bg-indigo-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                            {entry.label}
                          </span>
                          <span className="whitespace-pre-wrap">{entry.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Non-intrusive top jump pills when new research or new turns occur out of view */}
          {(researchJumpNotice || newTurnJumpNotice) && (
            <div className="flex flex-wrap justify-center gap-2">
              {researchJumpNotice && onJumpToLatestFact && (
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-3.5 py-1.5 text-xs font-medium text-amber-900 shadow-sm backdrop-blur">
                  <button
                    type="button"
                    onClick={onJumpToLatestFact}
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    <span>↑</span>
                    <span>{researchJumpNotice}</span>
                    <span className="font-semibold text-amber-700">
                      跳至最新事实
                    </span>
                  </button>
                  {onDismissResearchJump && (
                    <button
                      type="button"
                      onClick={onDismissResearchJump}
                      aria-label="关闭提醒"
                      className="ml-1 rounded-full px-1 text-amber-600 hover:bg-amber-100 hover:text-amber-900"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}

              {newTurnJumpNotice && onJumpToLatestTurn && (
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50/95 px-3.5 py-1.5 text-xs font-medium text-emerald-900 shadow-sm backdrop-blur">
                  <button
                    type="button"
                    onClick={onJumpToLatestTurn}
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    <span>↑</span>
                    <span>{newTurnJumpNotice}</span>
                    <span className="font-semibold text-emerald-700">
                      点击查看
                    </span>
                  </button>
                  {onDismissNewTurnJump && (
                    <button
                      type="button"
                      onClick={onDismissNewTurnJump}
                      aria-label="关闭提醒"
                      className="ml-1 rounded-full px-1 text-emerald-600 hover:bg-emerald-100 hover:text-emerald-900"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Header Card */}
      <header className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {streamingState.phase === "debating" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">
                <Loader2 className="h-3 w-3 animate-spin" />
                {streamingState.role === "pro" ? "正方发言中" : "反方发言中"}
              </span>
            ) : streamingState.phase === "concluding" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">
                <Loader2 className="h-3 w-3 animate-spin" />
                裁判收敛统一结论中
              </span>
            ) : debate.status === "completed" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                <Check className="h-3 w-3" />
                已生成最终结论
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                思辨进行中
              </span>
            )}

            <span className="text-xs text-slate-400">
              已发言 {aiMessagesCount} / {debate.max_turns} 次 ·{" "}
              {new Date(debate.created_at).toLocaleString("zh-CN", {
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {debate.id && (
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {copiedShare ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    已复制链接
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5 text-slate-500" />
                    {isShareView ? "复制本页链接" : "分享链接"}
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {copiedMd ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  已复制
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                  复制全文
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">导出 .md</span>
            </button>
          </div>
        </div>

        <h1 className="mt-3.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {debate.topic}
        </h1>

        {debate.context?.trim() && (
          <div className="mt-3 rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600 ring-1 ring-inset ring-slate-200/70">
            <span className="font-medium text-slate-700">初始背景：</span>
            {debate.context}
          </div>
        )}

        {/* Dual-AI Context Meters */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <ContextMeter
            label={`正方上下文 (${debate.pro_model || "未命名"})`}
            tokens={debate.pro_context_tokens || 0}
            windowSize={proContextWindow}
            accent="emerald"
          />
          <ContextMeter
            label={`反方上下文 (${debate.con_model || "未命名"})`}
            tokens={debate.con_context_tokens || 0}
            windowSize={conContextWindow}
            accent="rose"
          />
        </div>

        {maxContextPct >= 75 && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            上下文占用已较高，继续拉长可能影响推理质量，建议适时点击「生成最终结论」。
          </div>
        )}
      </header>

      {/* Fact Vault */}
      <div id="fact-vault-section" className="scroll-mt-32">
        <FactVault
          items={debate.research || []}
          defaultTopic={debate.topic}
          defaultRegion={defaultSearchRegion}
          searching={isBusy}
          readOnly={isShareView}
          expandSignal={factExpandSignal}
          onRunResearch={onRunResearch}
        />
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </div>
      )}

      {/* Dual-Column Reading Stream */}
      {blocks.length === 0 && streamingState.phase === "idle" && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-10 text-center text-sm text-slate-500">
          议题已就绪。你可以先点击上方「补充 AI 调研」充实事实库，或点击下方「让正方开始发言」进入思辨。
        </div>
      )}

      <div className="space-y-6">
        {blocks.map((block, idx) => {
          const isLastBlock = idx === blocks.length - 1;
          if (block.type === "user") {
            return (
              <div
                key={`user-${block.message.id ?? idx}`}
                id={isLastBlock ? "latest-debate-turn" : undefined}
                className="scroll-mt-32 flex items-start gap-3 rounded-2xl border border-sky-200/80 bg-sky-50/50 px-5 py-3.5"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                  <MessageCirclePlus className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-sky-900">
                    主持人补充 / 追问
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {block.message.content}
                  </p>
                </div>
              </div>
            );
          }

          const proStreaming =
            streamingState.phase === "debating" &&
            streamingState.role === "pro" &&
            block.pro?.turn_index === streamingState.turnIndex;

          const conStreaming =
            streamingState.phase === "debating" &&
            streamingState.role === "con" &&
            block.con?.turn_index === streamingState.turnIndex;

          const proParsed = block.pro?.content
            ? parseResearchSuggestion(block.pro.content)
            : null;
          const conParsed = block.con?.content
            ? parseResearchSuggestion(block.con.content)
            : null;

          return (
            <section
              key={`pair-${block.pairIndex}-${idx}`}
              id={isLastBlock ? "latest-debate-turn" : undefined}
              className="scroll-mt-32 space-y-3"
            >
              <div className="flex items-center gap-3">
                <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                  交锋 {block.pairIndex}
                </span>
                <div className="h-px flex-1 bg-slate-200/70" />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Pro Column */}
                <article
                  className={`flex flex-col rounded-2xl border bg-white p-5 transition sm:p-6 ${
                    proStreaming
                      ? "border-emerald-300 shadow-[0_0_0_3px_rgba(16,185,129,0.08)]"
                      : "border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  }`}
                >
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-600/15">
                        <ThumbsUp className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          正方 · 支持视角
                        </span>
                        {block.pro && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            #{block.pro.turn_index}
                          </span>
                        )}
                        {Boolean(block.pro?.interrupted) && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                            已打断
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="thin-scrollbar max-h-[420px] flex-1 overflow-y-auto pr-1.5">
                    {block.pro?.reasoning && (
                      <details
                        open={proStreaming && !block.pro.content}
                        className="mb-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-xs text-slate-500"
                      >
                        <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-600 select-none">
                          <Brain className="h-3.5 w-3.5 text-emerald-600" />
                          {proStreaming && !block.pro.content
                            ? "深度思考中..."
                            : "查看深度思考过程"}
                        </summary>
                        <div className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-500">
                          {block.pro.reasoning}
                        </div>
                      </details>
                    )}

                    {proParsed?.cleanContent ? (
                      <MarkdownRenderer
                        content={proParsed.cleanContent}
                        streaming={proStreaming}
                      />
                    ) : proStreaming ? (
                      <div className="flex items-center gap-2 py-4 text-sm text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                        正方正在构思论点...
                      </div>
                    ) : (
                      <div className="py-4 text-xs text-slate-400">
                        等待正方发言
                      </div>
                    )}
                  </div>

                  {!isShareView &&
                    !proStreaming &&
                    proParsed?.suggestion &&
                    onRunResearch && (
                      <InlineResearchSuggestion
                        initialQuery={proParsed.suggestion.query}
                        initialRegion={proParsed.suggestion.region}
                        accent="emerald"
                        searching={isBusy}
                        onRunResearch={onRunResearch}
                      />
                    )}
                </article>

                {/* Con Column */}
                <article
                  className={`flex flex-col rounded-2xl border bg-white p-5 transition sm:p-6 ${
                    conStreaming
                      ? "border-rose-300 shadow-[0_0_0_3px_rgba(244,63,94,0.08)]"
                      : "border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  }`}
                >
                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-600/15">
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          反方 · 质疑视角
                        </span>
                        {block.con && (
                          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            #{block.con.turn_index}
                          </span>
                        )}
                        {Boolean(block.con?.interrupted) && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                            已打断
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="thin-scrollbar max-h-[420px] flex-1 overflow-y-auto pr-1.5">
                    {block.con?.reasoning && (
                      <details
                        open={conStreaming && !block.con.content}
                        className="mb-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 text-xs text-slate-500"
                      >
                        <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-600 select-none">
                          <Brain className="h-3.5 w-3.5 text-rose-600" />
                          {conStreaming && !block.con.content
                            ? "深度思考中..."
                            : "查看深度思考过程"}
                        </summary>
                        <div className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-500">
                          {block.con.reasoning}
                        </div>
                      </details>
                    )}

                    {conParsed?.cleanContent ? (
                      <MarkdownRenderer
                        content={conParsed.cleanContent}
                        streaming={conStreaming}
                      />
                    ) : conStreaming ? (
                      <div className="flex items-center gap-2 py-4 text-sm text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                        反方正在审视漏洞并准备回应...
                      </div>
                    ) : (
                      <div className="py-4 text-xs text-slate-400">
                        {proStreaming
                          ? "正方发言结束后，由你控制节奏或自动接力反方回应"
                          : "阅读完正方观点后，点击下方继续由反方回应"}
                      </div>
                    )}
                  </div>

                  {!isShareView &&
                    !conStreaming &&
                    conParsed?.suggestion &&
                    onRunResearch && (
                      <InlineResearchSuggestion
                        initialQuery={conParsed.suggestion.query}
                        initialRegion={conParsed.suggestion.region}
                        accent="rose"
                        searching={isBusy}
                        onRunResearch={onRunResearch}
                      />
                    )}
                </article>
              </div>
            </section>
          );
        })}
      </div>

      {/* Unified Conclusion Card (with Multi-Version History) */}
      {(savedConclusions.length > 0 ||
        debate.conclusion ||
        streamingState.phase === "concluding") && (() => {
        const isConcluding = streamingState.phase === "concluding";
        const activeVersion =
          savedConclusions[selectedConclusionIdx] || latestConclusion;
        const displayedContent = isConcluding
          ? streamingConclusion
          : activeVersion?.content || debate.conclusion;
        const displayedModel = isConcluding
          ? debate.judge_model
          : activeVersion?.judge_model || debate.judge_model;

        return (
          <section
            id="conclusion-section"
            className={`scroll-mt-32 overflow-hidden rounded-2xl border bg-white transition ${
              isConcluding
                ? "border-slate-400 shadow-[0_0_0_3px_rgba(15,23,42,0.06)]"
                : "border-slate-200 shadow-sm"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-900 px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
                  <Scale className="h-4 w-4 text-white" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold tracking-wide">
                      最终统一结论
                    </h2>
                    {savedConclusions.length > 0 && !isConcluding && (
                      <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                        共 {savedConclusions.length} 版
                      </span>
                    )}
                    {!isConcluding && newItemsAfterConclusion > 0 && (
                      <span className="rounded bg-amber-400/20 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                        此后新增 {newItemsAfterConclusion} 条交锋/补充，可生成新版结论
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">
                    综合事实库、正反双方完整交锋与主持人补充，收敛最终判断
                  </p>
                </div>
              </div>
              {displayedModel && (
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-200">
                  {displayedModel}
                </span>
              )}
            </div>

            {/* Version Switcher Bar (shown whenever >= 2 versions or generating a new version) */}
            {(savedConclusions.length > 1 ||
              (isConcluding && savedConclusions.length >= 1)) && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-6 py-2.5">
                {savedConclusions.map((ver, idx) => {
                  const selected = !isConcluding && selectedConclusionIdx === idx;
                  const isNewest = idx === savedConclusions.length - 1;
                  return (
                    <button
                      key={ver.id ?? ver.version}
                      type="button"
                      disabled={isConcluding}
                      onClick={() => setSelectedConclusionIdx(idx)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        selected
                          ? "bg-slate-900 text-white shadow-xs"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                      }`}
                    >
                      <span>第 {ver.version} 版</span>
                      <span
                        className={`text-[10px] ${
                          selected ? "text-slate-300" : "text-slate-400"
                        }`}
                      >
                        ({ver.based_on_turns}次发言
                        {isNewest ? " · 最新" : ""})
                      </span>
                    </button>
                  );
                })}
                {isConcluding && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    正在生成第 {savedConclusions.length + 1} 版
                  </span>
                )}
              </div>
            )}

            <div className="p-6 sm:p-7">
              {displayedContent ? (
                <MarkdownRenderer
                  content={displayedContent}
                  variant="conclusion"
                  streaming={isConcluding}
                />
              ) : (
                <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                  正在综合全部信息，提炼最终统一结论...
                </div>
              )}
            </div>
          </section>
        );
      })()}
    </div>
  );
}
