"use client";

import { useEffect, useState } from "react";
import {
  Brain,
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  CONTEXT_WINDOW_PRESETS,
  DOMESTIC_SEARCH_PROVIDERS,
  formatTokenCount,
  GLOBAL_SEARCH_PROVIDERS,
  inferContextWindow,
  LLM_PRESETS,
} from "@/lib/settings";
import type {
  LLMEndpointConfig,
  ReasoningEffort,
  SearchRegion,
  UserSettings,
} from "@/types/debate";

interface DiscoveredModel {
  id: string;
  contextWindow?: number;
}

const REASONING_OPTIONS: Array<{
  value: ReasoningEffort;
  label: string;
}> = [
  { value: "auto", label: "模型默认" },
  { value: "none", label: "关闭" },
  { value: "low", label: "低" },
  { value: "medium", label: "中" },
  { value: "high", label: "高" },
];

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  onSave: (next: UserSettings) => void;
  onClose: () => void;
}

type TabId = "llm" | "search" | "pace";

export function SettingsModal({
  open,
  settings,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<TabId>("llm");
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [showKeys, setShowKeys] = useState(false);
  const [testing, setTesting] = useState(false);
  const [inferredHint, setInferredHint] = useState<string | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [modelFilter, setModelFilter] = useState("");
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setTestResult(null);
      setInferredHint(null);
      setDiscoverError(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const updateShared = (patch: Partial<LLMEndpointConfig>) => {
    setDraft((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        shared: { ...prev.llm.shared, ...patch },
      },
    }));
    setTestResult(null);
  };

  const handleSharedModelChange = (model: string, apiContextWindow?: number) => {
    if (apiContextWindow && apiContextWindow >= 4000) {
      updateShared({ model, contextWindow: apiContextWindow });
      setInferredHint(`已读取接口返回上下文 ${formatTokenCount(apiContextWindow)}`);
      return;
    }
    const inferred = inferContextWindow(model);
    if (inferred) {
      updateShared({ model, contextWindow: inferred });
      setInferredHint(`已按模型自动识别为 ${formatTokenCount(inferred)}`);
    } else {
      updateShared({ model });
      setInferredHint(null);
    }
  };

  const handleDiscoverModels = async () => {
    setDiscovering(true);
    setDiscoverError(null);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: draft.llm.shared.baseUrl,
          apiKey: draft.llm.shared.apiKey,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setDiscoverError(data.error || "未能获取到模型列表");
        setDiscoveredModels([]);
      } else {
        const list = (data.models || []) as DiscoveredModel[];
        setDiscoveredModels(list);
        setModelFilter("");
        if (list.length === 0) {
          setDiscoverError("接口返回了空的模型列表，你可以手动输入模型名称");
        } else if (
          !draft.llm.shared.model.trim() ||
          !list.some((m) => m.id === draft.llm.shared.model.trim())
        ) {
          // If current model isn't in the discovered list, gently keep user in control or auto-select if empty
          if (!draft.llm.shared.model.trim()) {
            handleSharedModelChange(list[0].id, list[0].contextWindow);
          }
        }
      }
    } catch {
      setDiscoverError("检测模型列表时发生网络错误");
    } finally {
      setDiscovering(false);
    }
  };

  const updateRole = (
    role: "pro" | "con" | "judge",
    patch: Partial<LLMEndpointConfig>
  ) => {
    const nextPatch = { ...patch };
    if (patch.model !== undefined && patch.contextWindow === undefined) {
      const inferred = inferContextWindow(patch.model);
      if (inferred) nextPatch.contextWindow = inferred;
    }
    setDraft((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        [role]: { ...prev.llm[role], ...nextPatch },
      },
    }));
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft.llm.shared),
      });
      const data = await res.json();
      if (data.ok) {
        setTestResult({
          ok: true,
          message: `连接成功（延迟 ${data.latencyMs}ms）`,
        });
      } else {
        setTestResult({
          ok: false,
          message: data.error || "连接失败，请检查配置",
        });
      }
    } catch {
      setTestResult({ ok: false, message: "网络请求失败" });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    onSave(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              API 与推演配置
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              所有 API Key 仅保存在你的浏览器本地（localStorage），服务端绝不落盘存储
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-100 bg-slate-50/70 px-6 py-2">
          <button
            type="button"
            onClick={() => setTab("llm")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "llm"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            大模型 API
          </button>
          <button
            type="button"
            onClick={() => setTab("search")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "search"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            联网搜索源（国内/国外）
          </button>
          <button
            type="button"
            onClick={() => setTab("pace")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === "pace"
                ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            节奏与上限
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {tab === "llm" && (
            <div className="space-y-5">
              {/* Quick Presets */}
              <div>
                <label className="mb-2 block text-xs font-medium text-slate-600">
                  快捷填充服务商预设
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {LLM_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateShared({
                          baseUrl: preset.baseUrl,
                          model: preset.defaultModel,
                          contextWindow: preset.contextWindow,
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shared Endpoint */}
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    默认模型配置（OpenAI 兼容协议）
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowKeys((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                  >
                    {showKeys ? (
                      <>
                        <EyeOff className="h-3 w-3" /> 隐藏密钥
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" /> 显示密钥
                      </>
                    )}
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-500">
                    API Base URL
                  </label>
                  <input
                    type="text"
                    value={draft.llm.shared.baseUrl}
                    onChange={(e) => updateShared({ baseUrl: e.target.value })}
                    placeholder="https://api.deepseek.com/v1"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-500">
                    API Key
                  </label>
                  <input
                    type={showKeys ? "text" : "password"}
                    value={draft.llm.shared.apiKey}
                    onChange={(e) => updateShared({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs text-slate-500">
                        模型名称 (Model)
                      </label>
                      <button
                        type="button"
                        disabled={discovering || !draft.llm.shared.baseUrl.trim()}
                        onClick={handleDiscoverModels}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        {discovering ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        检测可用模型
                      </button>
                    </div>
                    <input
                      type="text"
                      value={draft.llm.shared.model}
                      onChange={(e) => handleSharedModelChange(e.target.value)}
                      placeholder="先点右上角检测，或手动输入模型名"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    {discoverError && (
                      <p className="mt-1 text-[11px] text-rose-600">
                        {discoverError}
                      </p>
                    )}
                    {inferredHint && (
                      <p className="mt-1 text-[11px] text-emerald-600">
                        {inferredHint}（可点右侧按钮或手填覆盖）
                      </p>
                    )}
                    {discoveredModels.length > 0 &&
                      !discoveredModels.some(
                        (m) => m.id === draft.llm.shared.model.trim()
                      ) && (
                        <p className="mt-1 text-[11px] text-amber-600">
                          当前填写的模型未在检测结果中，建议从下方列表点选
                        </p>
                      )}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">
                      上下文窗口上限 (Tokens)
                    </label>
                    <input
                      type="number"
                      min={4000}
                      max={2000000}
                      step={4000}
                      value={draft.llm.shared.contextWindow}
                      onChange={(e) => {
                        setInferredHint(null);
                        updateShared({
                          contextWindow: Math.max(
                            4000,
                            Number(e.target.value) || 64000
                          ),
                        });
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {CONTEXT_WINDOW_PRESETS.map((preset) => {
                        const active =
                          draft.llm.shared.contextWindow === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setInferredHint(null);
                              updateShared({ contextWindow: preset.value });
                            }}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                              active
                                ? "bg-slate-900 text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Discovered Models Picker */}
                {discoveredModels.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        检测到 {discoveredModels.length} 个可用模型（点击选择）
                      </span>
                      <input
                        type="text"
                        value={modelFilter}
                        onChange={(e) => setModelFilter(e.target.value)}
                        placeholder="搜索筛选模型..."
                        className="w-40 rounded-md border border-slate-200 px-2 py-1 text-[11px] focus:border-slate-400 focus:outline-none"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto pr-1">
                      <div className="flex flex-wrap gap-1.5">
                        {discoveredModels
                          .filter((m) =>
                            m.id
                              .toLowerCase()
                              .includes(modelFilter.trim().toLowerCase())
                          )
                          .slice(0, 80)
                          .map((m) => {
                            const selected =
                              draft.llm.shared.model.trim() === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  handleSharedModelChange(m.id, m.contextWindow)
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                                  selected
                                    ? "bg-slate-900 text-white"
                                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                                }`}
                              >
                                <span>{m.id}</span>
                                {m.contextWindow && (
                                  <span
                                    className={`text-[10px] ${
                                      selected
                                        ? "text-slate-300"
                                        : "text-slate-400"
                                    }`}
                                  >
                                    {formatTokenCount(m.contextWindow)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Reasoning Effort / Deep Thinking */}
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Brain className="h-3.5 w-3.5 text-slate-600" />
                      <span className="text-xs font-medium text-slate-800">
                        深度思考 / 思考深度
                      </span>
                    </div>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                      {REASONING_OPTIONS.map((opt) => {
                        const active =
                          (draft.llm.shared.reasoningEffort || "auto") ===
                          opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              updateShared({ reasoningEffort: opt.value })
                            }
                            className={`rounded-md px-2.5 py-1 font-medium transition ${
                              active
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    适用于支持思考深度的模型（如 o3/GPT-5/Gemini/Claude/DeepSeek/Qwen3）。选「模型默认」不发送额外参数，兼容性最好；若接口不支持该参数会自动降级重试。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={handleTestConnection}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    测试连接
                  </button>
                  {testResult && (
                    <span
                      className={`text-xs font-medium ${
                        testResult.ok ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {testResult.message}
                    </span>
                  )}
                </div>
              </div>

              {/* Separate Roles Toggle */}
              <div className="rounded-xl border border-slate-200/80 p-4">
                <label className="flex cursor-pointer items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      为正方 / 反方 / 裁判分别指定不同模型
                    </div>
                    <div className="text-[11px] text-slate-400">
                      例如让 DeepSeek 当正方、Claude/GPT 当反方，碰撞更强（留空项自动继承默认配置）
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.llm.separateRoles}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        llm: { ...prev.llm, separateRoles: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-slate-900"
                  />
                </label>

                {draft.llm.separateRoles && (
                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                    {(
                      [
                        { key: "pro", label: "正方模型（支持视角）" },
                        { key: "con", label: "反方模型（质疑视角）" },
                        { key: "judge", label: "裁判模型（统一结论）" },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.key}
                        className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-3"
                      >
                        <div className="sm:col-span-3 text-xs font-medium text-slate-700">
                          {item.label}
                        </div>
                        <input
                          type="text"
                          value={draft.llm[item.key].baseUrl}
                          onChange={(e) =>
                            updateRole(item.key, { baseUrl: e.target.value })
                          }
                          placeholder="Base URL（留空继承）"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                        />
                        <input
                          type={showKeys ? "text" : "password"}
                          value={draft.llm[item.key].apiKey}
                          onChange={(e) =>
                            updateRole(item.key, { apiKey: e.target.value })
                          }
                          placeholder="API Key（留空继承）"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={draft.llm[item.key].model}
                          onChange={(e) =>
                            updateRole(item.key, { model: e.target.value })
                          }
                          placeholder="Model 名称"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "search" && (
            <div className="space-y-5">
              {/* Default Region */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-800">
                  默认调研区域偏好
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "domestic", label: "国内信息源优先" },
                      { id: "global", label: "国外信息源优先" },
                      { id: "both", label: "国内 + 国外双源联合" },
                    ] as Array<{ id: SearchRegion; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          search: { ...prev.search, defaultRegion: opt.id },
                        }))
                      }
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        draft.search.defaultRegion === opt.id
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Domestic Search Section */}
              <div className="space-y-3 rounded-xl border border-emerald-200/70 bg-emerald-50/20 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                  国内搜索源（适合中文政策、国内市场、本土产品与中文资讯）
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DOMESTIC_SEARCH_PROVIDERS.map((p) => {
                    const selected = draft.search.domesticProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            search: { ...prev.search, domesticProvider: p.id },
                          }))
                        }
                        className={`rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-emerald-600 bg-white ring-1 ring-emerald-600/20"
                            : "border-slate-200 bg-white/80 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {p.name}
                          </span>
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                            {p.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                          {p.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Contextual Domestic Key Inputs */}
                {draft.search.domesticProvider === "bocha" && (
                  <div className="pt-1">
                    <label className="mb-1 block text-xs text-slate-600">
                      博查 AI Search API Key
                    </label>
                    <input
                      type={showKeys ? "text" : "password"}
                      value={draft.search.keys.bocha || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: { ...prev.search.keys, bocha: e.target.value },
                          },
                        }))
                      }
                      placeholder="sk-..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                )}

                {draft.search.domesticProvider === "yuanbao" && (
                  <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                    <input
                      type="text"
                      value={draft.search.keys.yuanbaoBaseUrl || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              yuanbaoBaseUrl: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="混元 Base URL"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                    <input
                      type={showKeys ? "text" : "password"}
                      value={draft.search.keys.yuanbaoApiKey || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              yuanbaoApiKey: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="混元 / 元宝 API Key"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={draft.search.keys.yuanbaoModel || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              yuanbaoModel: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="hunyuan-turbo"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                )}

                {draft.search.domesticProvider === "deepseek_search" && (
                  <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                    <input
                      type="text"
                      value={draft.search.keys.deepseekSearchBaseUrl || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              deepseekSearchBaseUrl: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="联网代理 Base URL"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                    <input
                      type={showKeys ? "text" : "password"}
                      value={draft.search.keys.deepseekSearchApiKey || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              deepseekSearchApiKey: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="DeepSeek 联网端点 Key"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={draft.search.keys.deepseekSearchModel || ""}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              deepseekSearchModel: e.target.value,
                            },
                          },
                        }))
                      }
                      placeholder="联网模型名"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Global Search Section */}
              <div className="space-y-3 rounded-xl border border-indigo-200/70 bg-indigo-50/20 p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-950">
                  <Globe className="h-3.5 w-3.5 text-indigo-600" />
                  国外搜索源（适合英文研报、前沿技术、海外市场与学术文献）
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {GLOBAL_SEARCH_PROVIDERS.map((p) => {
                    const selected = draft.search.globalProvider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            search: { ...prev.search, globalProvider: p.id },
                          }))
                        }
                        className={`rounded-xl border p-3 text-left transition ${
                          selected
                            ? "border-indigo-600 bg-white ring-1 ring-indigo-600/20"
                            : "border-slate-200 bg-white/80 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {p.name}
                          </span>
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                            {p.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                          {p.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {draft.search.globalProvider !== "free_global" && (
                  <div className="pt-1">
                    <label className="mb-1 block text-xs text-slate-600">
                      {
                        GLOBAL_SEARCH_PROVIDERS.find(
                          (g) => g.id === draft.search.globalProvider
                        )?.name
                      }{" "}
                      API Key
                    </label>
                    <input
                      type={showKeys ? "text" : "password"}
                      value={
                        draft.search.keys[
                          draft.search.globalProvider as
                            | "tavily"
                            | "serper"
                            | "exa"
                            | "brave"
                        ] || ""
                      }
                      onChange={(e) => {
                        const keyName = draft.search.globalProvider as
                          | "tavily"
                          | "serper"
                          | "exa"
                          | "brave";
                        setDraft((prev) => ({
                          ...prev,
                          search: {
                            ...prev.search,
                            keys: {
                              ...prev.search.keys,
                              [keyName]: e.target.value,
                            },
                          },
                        }));
                      }}
                      placeholder="输入对应的 API Key（未填将自动回退到免费兜底）"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "pace" && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200/80 p-4">
                <label className="flex cursor-pointer items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      默认开启「自动接力」模式
                    </div>
                    <div className="text-[11px] text-slate-400">
                      关闭时为「手动单步」，每次发言后停下来等你读完再点继续；推演过程中也可随时切换
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.pace.autoContinue}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        pace: { ...prev.pace, autoContinue: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-slate-900"
                  />
                </label>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      自动接力等待间隔
                    </span>
                    <span className="font-semibold text-slate-900">
                      {draft.pace.intervalSeconds} 秒
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={60}
                    value={draft.pace.intervalSeconds}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        pace: {
                          ...prev.pace,
                          intervalSeconds: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full accent-slate-900"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                    <span>1 秒（快速）</span>
                    <span>10 秒（舒适阅读）</span>
                    <span>60 秒（深度思考）</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 p-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">
                      单次思辨最大发言次数上限
                    </span>
                    <p className="text-[11px] text-slate-400">
                      不限制具体轮次，仅设置总发言次数上限以防 Token 暴涨
                    </p>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-900">
                    {draft.pace.maxTurns} 次
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={30}
                  step={2}
                  value={draft.pace.maxTurns}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      pace: {
                        ...prev.pace,
                        maxTurns: Number(e.target.value),
                      },
                    }))
                  }
                  className="mt-2 w-full accent-slate-900"
                />
                <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                  <span>4 次（2 来回）</span>
                  <span>12 次（默认推荐）</span>
                  <span>30 次（超长推演）</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            <Check className="h-3.5 w-3.5" />
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}
