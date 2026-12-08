"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Search,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import type { ResearchItem, SearchRegion } from "@/types/debate";

interface FactVaultProps {
  items: ResearchItem[];
  defaultTopic: string;
  defaultRegion: SearchRegion;
  searching: boolean;
  readOnly?: boolean;
  expandSignal?: number;
  onRunResearch?: (query: string, region: SearchRegion) => Promise<void>;
}

export function FactVault({
  items,
  defaultTopic,
  defaultRegion,
  searching,
  readOnly = false,
  expandSignal = 0,
  onRunResearch,
}: FactVaultProps) {
  const [expanded, setExpanded] = useState(items.length > 0);
  const [showSearchForm, setShowSearchForm] = useState(false);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<SearchRegion>(defaultRegion);

  useEffect(() => {
    if (expandSignal > 0) {
      setExpanded(true);
    }
  }, [expandSignal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRunResearch || searching) return;
    const finalQuery = (query.trim() || defaultTopic).trim();
    if (!finalQuery) return;
    setExpanded(true);
    await onRunResearch(finalQuery, region);
    setQuery("");
    setShowSearchForm(false);
  };

  if (readOnly && items.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/15">
            <BookOpen className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                事实库
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {items.length} 条调研
              </span>
              {searching && (
                <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  正在联网检索...
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              所有调研资料自动沉淀于此，并同步作为正反双方与裁判的共享事实依据
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2">
          {!readOnly && onRunResearch && (
            <button
              type="button"
              disabled={searching}
              onClick={() => {
                setShowSearchForm((v) => !v);
                setExpanded(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5 text-slate-500" />
              补充 AI 调研
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Inline Research Form */}
      {!readOnly && showSearchForm && (
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`输入想调研的关键词（留空则直接调研当前议题）`}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setRegion("domestic")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                    region === "domestic"
                      ? "bg-emerald-600 text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <MapPin className="h-3 w-3" />
                  国内
                </button>
                <button
                  type="button"
                  onClick={() => setRegion("global")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition ${
                    region === "global"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  国外
                </button>
                <button
                  type="button"
                  onClick={() => setRegion("both")}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                    region === "both"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  双源
                </button>
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                检索入库
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Vault Items */}
      {expanded && (
        <div className="border-t border-slate-100 px-5 py-4">
          {items.length === 0 ? (
            <div className="py-3 text-center text-xs text-slate-400">
              事实库暂无资料。点击右上角「补充 AI 调研」可随时联网查证最新事实与数据。
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item, idx) => {
                const isLatest = idx === items.length - 1;
                return (
                <div
                  key={item.id ?? idx}
                  id={isLatest ? "latest-fact-item" : `fact-item-${item.id ?? idx}`}
                  className={`scroll-mt-32 rounded-xl border p-4 transition ${
                    isLatest
                      ? "border-amber-200/90 bg-amber-50/25"
                      : "border-slate-200/70 bg-slate-50/50"
                  }`}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        事实 #{idx + 1}
                        {isLatest && items.length > 1 ? " · 最新" : ""}
                      </span>
                      <span className="text-xs font-medium text-slate-800">
                        {item.query}
                      </span>
                    </div>
                    <span className="rounded-md bg-white px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200">
                      {item.provider}
                    </span>
                  </div>

                  <MarkdownRenderer content={item.summary} />

                  {item.sources && item.sources.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200/60 pt-2.5">
                      {item.sources.map((src, sIdx) =>
                        src.url ? (
                          <a
                            key={sIdx}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-md bg-white px-2 py-1 text-[11px] text-slate-600 ring-1 ring-inset ring-slate-200 transition hover:text-slate-900 hover:ring-slate-300"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                            <span className="truncate">{src.title}</span>
                          </a>
                        ) : (
                          <span
                            key={sIdx}
                            className="inline-flex max-w-[260px] items-center truncate rounded-md bg-white px-2 py-1 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200"
                          >
                            {src.title}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
