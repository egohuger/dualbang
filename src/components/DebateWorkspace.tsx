"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Globe,
  Hand,
  Loader2,
  MapPin,
  Menu,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Scale,
  Search,
  Send,
  Settings,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { DebateArena, type StreamingState } from "@/components/DebateArena";
import { SettingsModal } from "@/components/SettingsModal";
import {
  DEFAULT_USER_SETTINGS,
  getEffectiveEndpoint,
  hasUserConfiguredLLM,
  loadUserSettings,
  saveUserSettings,
} from "@/lib/settings";
import type {
  ConclusionVersion,
  DebateDetail,
  DebateMessage,
  DebateSummary,
  ResearchItem,
  RuntimeConfig,
  SearchRegion,
  UserSettings,
} from "@/types/debate";

interface DebateWorkspaceProps {
  initialDebates: DebateSummary[];
  runtimeConfig: RuntimeConfig;
}

const EXAMPLE_TOPICS = [
  "工作 3 年，该不该离开大厂去早期创业公司？",
  "新产品冷启动阶段，应该先免费获客还是直接收费？",
  "普通人现在应该优先买房，还是保留现金与流动性？",
  "AI 编程普及后，计算机专业还值得作为首选吗？",
];

export function DebateWorkspace({
  initialDebates,
  runtimeConfig,
}: DebateWorkspaceProps) {
  const [debates, setDebates] = useState<DebateSummary[]>(initialDebates);
  const [currentDebate, setCurrentDebate] = useState<DebateDetail | null>(null);
  const [loadingDebateId, setLoadingDebateId] = useState<string | null>(null);

  // User settings (persisted in localStorage)
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Start form state
  const [topic, setTopic] = useState("");
  const [context, setContext] = useState("");
  const [showContext, setShowContext] = useState(false);
  const [researchFirst, setResearchFirst] = useState(false);
  const [startSearchRegion, setStartSearchRegion] =
    useState<SearchRegion>("domestic");

  // Live pace & streaming controls
  const [autoContinue, setAutoContinue] = useState(false);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [streamingState, setStreamingState] = useState<StreamingState>({
    phase: "idle",
  });
  const [searching, setSearching] = useState(false);
  const [dockResearchOpen, setDockResearchOpen] = useState(false);
  const [dockResearchQuery, setDockResearchQuery] = useState("");
  const [dockResearchRegion, setDockResearchRegion] =
    useState<SearchRegion>("domestic");
  const [interjectInput, setInterjectInput] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [researchJumpNotice, setResearchJumpNotice] = useState<string | null>(
    null
  );
  const [newTurnJumpNotice, setNewTurnJumpNotice] = useState<string | null>(
    null
  );
  const [conclusionJumpNotice, setConclusionJumpNotice] = useState<
    string | null
  >(null);
  const [factExpandSignal, setFactExpandSignal] = useState(0);
  const [streamingConclusion, setStreamingConclusion] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Mobile sidebar
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const loaded = loadUserSettings();
    setSettings(loaded);
    setAutoContinue(loaded.pace.autoContinue);
    setIntervalSeconds(loaded.pace.intervalSeconds);
    setStartSearchRegion(loaded.search.defaultRegion);
    setDockResearchRegion(loaded.search.defaultRegion);
  }, []);

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  useEffect(() => {
    return () => {
      clearCountdown();
      abortRef.current?.abort();
    };
  }, [clearCountdown]);

  const isElementVisible = useCallback((elementId: string): boolean => {
    if (typeof window === "undefined") return true;
    const el = document.getElementById(elementId);
    if (!el) return true;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    // Consider visible if at least a meaningful slice is inside viewport (excluding sticky dock/top bar)
    return rect.top < vh - 120 && rect.bottom > 110;
  }, []);

  const scrollToElement = useCallback((elementId: string) => {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // Auto-dismiss jump notices once the user manually scrolls to them
  useEffect(() => {
    if (!researchJumpNotice && !conclusionJumpNotice && !newTurnJumpNotice) {
      return;
    }
    const onScroll = () => {
      if (
        researchJumpNotice &&
        (isElementVisible("latest-fact-item") ||
          isElementVisible("fact-vault-section"))
      ) {
        setResearchJumpNotice(null);
      }
      if (newTurnJumpNotice && isElementVisible("latest-debate-turn")) {
        setNewTurnJumpNotice(null);
      }
      if (conclusionJumpNotice && isElementVisible("conclusion-section")) {
        setConclusionJumpNotice(null);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [
    researchJumpNotice,
    conclusionJumpNotice,
    newTurnJumpNotice,
    isElementVisible,
  ]);

  const handleSaveSettings = (next: UserSettings) => {
    setSettings(next);
    saveUserSettings(next);
    setAutoContinue(next.pace.autoContinue);
    setIntervalSeconds(next.pace.intervalSeconds);
    setStartSearchRegion(next.search.defaultRegion);
  };

  const updatePaceInline = useCallback(
    (patch: Partial<UserSettings["pace"]>) => {
      if (patch.autoContinue !== undefined) {
        setAutoContinue(patch.autoContinue);
        if (!patch.autoContinue) clearCountdown();
      }
      if (patch.intervalSeconds !== undefined) {
        setIntervalSeconds(patch.intervalSeconds);
      }
      setSettings((prev) => {
        const next: UserSettings = {
          ...prev,
          pace: { ...prev.pace, ...patch },
        };
        saveUserSettings(next);
        return next;
      });
    },
    [clearCountdown]
  );

  const handleLiveMaxTurnsChange = useCallback(
    async (rawValue: number) => {
      const clamped = Math.min(30, Math.max(4, Math.round(rawValue) || 12));
      updatePaceInline({ maxTurns: clamped });
      if (!currentDebate?.id) return;

      setCurrentDebate((prev) =>
        prev ? { ...prev, max_turns: clamped } : prev
      );
      setDebates((prev) =>
        prev.map((d) =>
          d.id === currentDebate.id ? { ...d, max_turns: clamped } : d
        )
      );

      try {
        await fetch(`/api/debates/${currentDebate.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ maxTurns: clamped }),
        });
      } catch {
        // ignore transient patch error
      }
    },
    [currentDebate?.id, updatePaceInline]
  );

  const refreshList = useCallback(async () => {
    try {
      const res = await fetch("/api/debates");
      if (res.ok) {
        const data = await res.json();
        setDebates(data.debates || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const isStreaming = streamingState.phase !== "idle";

  const getNextRole = (debate: DebateDetail | null): "pro" | "con" => {
    if (!debate) return "pro";
    const aiMsgs = debate.messages.filter((m) => m.role !== "user");
    const last = aiMsgs[aiMsgs.length - 1];
    return last?.role === "pro" ? "con" : "pro";
  };

  const handleInterrupt = useCallback(() => {
    clearCountdown();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStreamingState({ phase: "idle" });
    setCurrentDebate((prev) => {
      if (!prev) return prev;
      const lastIdx = prev.messages.length - 1;
      if (lastIdx >= 0 && prev.messages[lastIdx].role !== "user") {
        const updated = [...prev.messages];
        updated[lastIdx] = { ...updated[lastIdx], interrupted: 1 };
        return { ...prev, messages: updated };
      }
      return prev;
    });
  }, [clearCountdown]);

  const runSingleTurn = useCallback(
    async (debateSnapshot: DebateDetail, roleOverride?: "pro" | "con") => {
      clearCountdown();
      setErrorMessage(null);

      const aiMsgs = debateSnapshot.messages.filter((m) => m.role !== "user");
      if (aiMsgs.length >= debateSnapshot.max_turns) {
        setErrorMessage(
          `已达到最大发言次数上限 (${debateSnapshot.max_turns} 次)，请点击「生成最终结论」。`
        );
        return;
      }

      const role = roleOverride || getNextRole(debateSnapshot);
      const turnIndex = aiMsgs.length + 1;
      const endpointCfg = getEffectiveEndpoint(settings, role);

      const controller = new AbortController();
      abortRef.current = controller;
      setStreamingState({ phase: "debating", role, turnIndex });

      // Optimistic message entry
      const tempMsg: DebateMessage = {
        debate_id: debateSnapshot.id,
        turn_index: turnIndex,
        role,
        content: "",
        created_at: Date.now(),
      };

      setCurrentDebate((prev) =>
        prev ? { ...prev, messages: [...prev.messages, tempMsg] } : prev
      );

      // If a conclusion already exists and user is scrolled down near it, notify that a new turn is appearing above
      if (
        (debateSnapshot.conclusions?.length || 0) > 0 ||
        Boolean(debateSnapshot.conclusion)
      ) {
        setTimeout(() => {
          if (!isElementVisible("latest-debate-turn")) {
            setNewTurnJumpNotice(
              `最终结论上方有新发言（#${turnIndex} ${
                role === "pro" ? "正方" : "反方"
              }）`
            );
          }
        }, 120);
      }

      let completedNormally = false;
      let latestDebateState: DebateDetail | null = null;

      try {
        const res = await fetch(`/api/debates/${debateSnapshot.id}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role,
            llmConfig: endpointCfg,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `请求失败 (${res.status})`);
        }
        if (!res.body) throw new Error("未收到流式响应");

        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            let eventName = "";
            let dataStr = "";
            for (const line of frame.split("\n")) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!eventName || !dataStr) continue;
            let payload: Record<string, unknown>;
            try {
              payload = JSON.parse(dataStr);
            } catch {
              continue;
            }

            if (eventName === "reasoning_token") {
              const delta = String(payload.delta || "");
              setCurrentDebate((prev) => {
                if (!prev) return prev;
                const msgs = [...prev.messages];
                const last = msgs[msgs.length - 1];
                if (last && last.turn_index === turnIndex && last.role === role) {
                  msgs[msgs.length - 1] = {
                    ...last,
                    reasoning: (last.reasoning || "") + delta,
                  };
                }
                return { ...prev, messages: msgs };
              });
            } else if (eventName === "token") {
              const delta = String(payload.delta || "");
              setCurrentDebate((prev) => {
                if (!prev) return prev;
                const msgs = [...prev.messages];
                const last = msgs[msgs.length - 1];
                if (last && last.turn_index === turnIndex && last.role === role) {
                  msgs[msgs.length - 1] = {
                    ...last,
                    content: last.content + delta,
                  };
                }
                return { ...prev, messages: msgs };
              });
            } else if (eventName === "turn_end") {
              const saved = payload.message as DebateMessage;
              const contextTokens = Number(payload.contextTokens || 0);
              completedNormally = true;
              setCurrentDebate((prev) => {
                if (!prev) return prev;
                const msgs = [...prev.messages];
                const prevReasoning = msgs[msgs.length - 1]?.reasoning;
                msgs[msgs.length - 1] = prevReasoning
                  ? { ...saved, reasoning: prevReasoning }
                  : saved;
                const updated: DebateDetail = {
                  ...prev,
                  messages: msgs,
                  pro_context_tokens:
                    role === "pro" && contextTokens > 0
                      ? contextTokens
                      : prev.pro_context_tokens,
                  con_context_tokens:
                    role === "con" && contextTokens > 0
                      ? contextTokens
                      : prev.con_context_tokens,
                };
                latestDebateState = updated;
                return updated;
              });
            } else if (eventName === "error") {
              throw new Error(String(payload.message || "发言失败"));
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          const msg = err instanceof Error ? err.message : "发言出错";
          setErrorMessage(msg);
          // Remove empty optimistic message if nothing generated
          setCurrentDebate((prev) => {
            if (!prev) return prev;
            const last = prev.messages[prev.messages.length - 1];
            if (last && !last.content.trim()) {
              return { ...prev, messages: prev.messages.slice(0, -1) };
            }
            return prev;
          });
        }
      } finally {
        abortRef.current = null;
        setStreamingState({ phase: "idle" });
        void refreshList();
      }

      // Schedule auto-continue countdown if enabled and under limit
      if (completedNormally && autoContinue && latestDebateState) {
        const nextSnap = latestDebateState as DebateDetail;
        const count = nextSnap.messages.filter((m) => m.role !== "user").length;
        if (count < nextSnap.max_turns) {
          let remaining = Math.max(1, intervalSeconds);
          setCountdown(remaining);
          countdownTimerRef.current = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
              clearCountdown();
              void runSingleTurn(nextSnap);
            } else {
              setCountdown(remaining);
            }
          }, 1000);
        }
      }
    },
    [autoContinue, clearCountdown, intervalSeconds, refreshList, settings]
  );

  const handleRunResearch = useCallback(
    async (
      query: string,
      region: SearchRegion,
      targetDebateId?: string
    ): Promise<ResearchItem | null> => {
      const id = targetDebateId || currentDebate?.id;
      if (!id) return null;

      clearCountdown();
      setSearching(true);
      setErrorMessage(null);

      try {
        const res = await fetch(`/api/debates/${id}/research`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query,
            region,
            searchSettings: settings.search,
            llmConfig: getEffectiveEndpoint(settings, "judge"),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "调研失败");
        }
        const item = data.item as ResearchItem;
        setCurrentDebate((prev) =>
          prev && prev.id === id
            ? { ...prev, research: [...(prev.research || []), item] }
            : prev
        );
        // Notify only if the latest fact item is currently scrolled out of view
        setTimeout(() => {
          if (!isElementVisible("latest-fact-item")) {
            setResearchJumpNotice(`新调研「${item.query.slice(0, 18)}」已存入事实库`);
          }
        }, 120);
        return item;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "调研失败");
        return null;
      } finally {
        setSearching(false);
      }
    },
    [clearCountdown, currentDebate?.id, isElementVisible, settings]
  );

  const handleInterject = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = interjectInput.trim();
    if (!content || !currentDebate) return;

    // If currently streaming, interrupt first so user's note cleanly follows
    if (isStreaming) {
      handleInterrupt();
      await new Promise((r) => setTimeout(r, 150));
    } else {
      clearCountdown();
    }

    setInterjectInput("");
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/debates/${currentDebate.id}/interject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "发送补充信息失败");

      const saved = data.message as DebateMessage;
      setCurrentDebate((prev) =>
        prev ? { ...prev, messages: [...prev.messages, saved] } : prev
      );
      if (
        (currentDebate.conclusions?.length || 0) > 0 ||
        Boolean(currentDebate.conclusion)
      ) {
        setTimeout(() => {
          if (!isElementVisible("latest-debate-turn")) {
            setNewTurnJumpNotice("最终结论上方已插入新的补充背景");
          }
        }, 120);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "发送补充信息失败");
    }
  };

  const handleConclude = async () => {
    if (!currentDebate || isStreaming) return;
    clearCountdown();
    setErrorMessage(null);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreamingState({ phase: "concluding" });
    setStreamingConclusion("");
    setNewTurnJumpNotice(null);

    try {
      const res = await fetch(`/api/debates/${currentDebate.id}/conclude`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          llmConfig: getEffectiveEndpoint(settings, "judge"),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "生成结论失败");
      }
      if (!res.body) throw new Error("未收到流式响应");

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          let eventName = "";
          let dataStr = "";
          for (const line of frame.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!eventName || !dataStr) continue;
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (eventName === "token") {
            const delta = String(payload.delta || "");
            setStreamingConclusion((prev) => prev + delta);
          } else if (eventName === "done") {
            const finalText = String(payload.conclusion || "");
            const versionItem = payload.versionItem as
              | ConclusionVersion
              | undefined;
            setCurrentDebate((prev) => {
              if (!prev) return prev;
              const prevList = prev.conclusions || [];
              const nextList = versionItem
                ? [...prevList, versionItem]
                : prevList;
              return {
                ...prev,
                status: "completed",
                conclusion: finalText || prev.conclusion,
                conclusions: nextList,
              };
            });
            setStreamingConclusion("");
            setTimeout(() => {
              if (!isElementVisible("conclusion-section")) {
                setConclusionJumpNotice(
                  versionItem
                    ? `第 ${versionItem.version} 版最终统一结论已生成`
                    : "最终统一结论已生成"
                );
              }
            }, 120);
          } else if (eventName === "error") {
            throw new Error(String(payload.message || "生成结论出错"));
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setErrorMessage(err instanceof Error ? err.message : "生成结论失败");
      }
    } finally {
      abortRef.current = null;
      setStreamingState({ phase: "idle" });
      void refreshList();
    }
  };

  const handleCreateAndStart = async () => {
    const finalTopic = topic.trim();
    if (!finalTopic || isStreaming || searching) return;

    const canRun =
      hasUserConfiguredLLM(settings) ||
      runtimeConfig.serverHasDefaultKey ||
      runtimeConfig.demoMode;

    if (!canRun) {
      setErrorMessage("请先点击右上角「配置 API」填写你的大模型密钥后再开始。");
      setSettingsOpen(true);
      return;
    }

    setErrorMessage(null);
    const proCfg = getEffectiveEndpoint(settings, "pro");
    const conCfg = getEffectiveEndpoint(settings, "con");
    const judgeCfg = getEffectiveEndpoint(settings, "judge");

    try {
      const res = await fetch("/api/debates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: finalTopic,
          context: context.trim(),
          maxTurns: settings.pace.maxTurns,
          models: {
            pro: proCfg.apiKey ? proCfg.model : runtimeConfig.defaultModels.pro,
            con: conCfg.apiKey ? conCfg.model : runtimeConfig.defaultModels.con,
            judge: judgeCfg.apiKey
              ? judgeCfg.model
              : runtimeConfig.defaultModels.judge,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "创建思辨失败");

      let created = data.debate as DebateDetail;
      setCurrentDebate(created);
      setDebates((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
      setTopic("");
      setContext("");

      // Optional research-first step
      if (researchFirst) {
        const item = await handleRunResearch(
          finalTopic,
          startSearchRegion,
          created.id
        );
        if (item) {
          created = { ...created, research: [item] };
        }
      }

      // Trigger first Pro turn
      await runSingleTurn(created, "pro");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "启动思辨失败");
    }
  };

  const handleSelectDebate = async (id: string) => {
    if (isStreaming) handleInterrupt();
    clearCountdown();
    setSidebarOpen(false);
    setErrorMessage(null);
    setResearchJumpNotice(null);
    setNewTurnJumpNotice(null);
    setConclusionJumpNotice(null);
    setLoadingDebateId(id);

    try {
      const res = await fetch(`/api/debates/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "加载记录失败");
      setCurrentDebate(data.debate);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "加载记录失败");
    } finally {
      setLoadingDebateId(null);
    }
  };

  const handleDeleteDebate = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/debates/${id}`, { method: "DELETE" });
      if (res.ok) {
        setDebates((prev) => prev.filter((d) => d.id !== id));
        if (currentDebate?.id === id) {
          clearCountdown();
          setCurrentDebate(null);
        }
      }
    } catch {
      // ignore
    }
  };

  const handleNewDebate = () => {
    if (isStreaming) handleInterrupt();
    clearCountdown();
    setCurrentDebate(null);
    setErrorMessage(null);
    setResearchJumpNotice(null);
    setNewTurnJumpNotice(null);
    setConclusionJumpNotice(null);
    setSidebarOpen(false);
  };

  const userHasKey = hasUserConfiguredLLM(settings);
  const proWindow = getEffectiveEndpoint(settings, "pro").contextWindow || 64000;
  const conWindow = getEffectiveEndpoint(settings, "con").contextWindow || 64000;
  const aiCount = currentDebate
    ? currentDebate.messages.filter((m) => m.role !== "user").length
    : 0;
  const reachedLimit = currentDebate
    ? aiCount >= currentDebate.max_turns
    : false;
  const nextRole = getNextRole(currentDebate);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <button
          type="button"
          onClick={handleNewDebate}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
            <Scale className="h-4 w-4" />
          </span>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900">
              双想炮 · DualBang
            </div>
            <div className="text-[11px] text-slate-400">
              深度阅读 · 事实思辨
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-2 p-3">
        <button
          type="button"
          onClick={handleNewDebate}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-slate-300 hover:bg-slate-50"
        >
          <Plus className="h-4 w-4" />
          新建思辨
        </button>

        <button
          type="button"
          onClick={() => {
            setSettingsOpen(true);
            setSidebarOpen(false);
          }}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition ${
            userHasKey
              ? "border-slate-200/80 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
              : "border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Settings className="h-3.5 w-3.5" />
            配置 API 与搜索源
          </span>
          <span
            className={`h-2 w-2 rounded-full ${
              userHasKey
                ? "bg-emerald-500"
                : runtimeConfig.demoMode
                ? "bg-amber-400"
                : "bg-rose-400"
            }`}
          />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        <div className="px-2 py-1.5 text-[11px] font-medium tracking-wider text-slate-400 uppercase">
          历史推演 ({debates.length})
        </div>

        {debates.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-400">
            暂无记录，提出第一个问题吧
          </div>
        ) : (
          <ul className="space-y-0.5">
            {debates.map((item) => {
              const selected = currentDebate?.id === item.id;
              return (
                <li key={item.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleSelectDebate(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        void handleSelectDebate(item.id);
                      }
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-sm transition ${
                      selected
                        ? "bg-slate-100 font-medium text-slate-900"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{item.topic}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void handleDeleteDebate(e, item.id)}
                      title="删除记录"
                      className="shrink-0 rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
        {userHasKey ? (
          <div className="flex items-center gap-2 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="truncate">
              已使用自定义 API ({getEffectiveEndpoint(settings, "pro").model})
            </span>
          </div>
        ) : runtimeConfig.demoMode ? (
          <div className="flex items-center gap-2 text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            演示模式（可在上方填自己的 Key）
          </div>
        ) : runtimeConfig.serverHasDefaultKey ? (
          <div className="flex items-center gap-2 text-slate-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="truncate">
              服务端默认模型：{runtimeConfig.defaultModels.pro}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-rose-600">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            请先点击上方配置你的 API Key
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAFAFA]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-68 shrink-0 border-r border-slate-200/80 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-slate-900">
            双想炮 · DualBang
          </span>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>

        <main className="flex-1 px-4 py-7 sm:px-8 lg:px-10">
          {loadingDebateId ? (
            <div className="flex h-[60vh] items-center justify-center text-sm text-slate-400">
              正在加载推演记录...
            </div>
          ) : currentDebate ? (
            <DebateArena
              debate={currentDebate}
              streamingState={streamingState}
              streamingConclusion={streamingConclusion}
              proContextWindow={proWindow}
              conContextWindow={conWindow}
              defaultSearchRegion={settings.search.defaultRegion}
              searching={searching}
              errorMessage={errorMessage}
              factExpandSignal={factExpandSignal}
              onRunResearch={async (q, r) => {
                await handleRunResearch(q, r);
              }}
              researchJumpNotice={researchJumpNotice}
              onJumpToLatestFact={() => {
                setFactExpandSignal((n) => n + 1);
                setResearchJumpNotice(null);
                setTimeout(() => {
                  const target =
                    document.getElementById("latest-fact-item") ||
                    document.getElementById("fact-vault-section");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                }, 90);
              }}
              onDismissResearchJump={() => setResearchJumpNotice(null)}
              newTurnJumpNotice={newTurnJumpNotice}
              onJumpToLatestTurn={() => {
                scrollToElement("latest-debate-turn");
                setNewTurnJumpNotice(null);
              }}
              onDismissNewTurnJump={() => setNewTurnJumpNotice(null)}
            />
          ) : (
            /* Hero Composer */
            <div className="mx-auto flex min-h-[76vh] max-w-2xl flex-col justify-center">
              <div className="mb-7 text-center">
                <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <Sparkles className="h-3.5 w-3.5 text-slate-700" />
                  慢节奏深度阅读 · 事实库驱动 · 全程随时介入
                </div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                  把难题交给两个 AI 深度思辨
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-slate-500 sm:text-base">
                  正反双方依次推演，你可以按自己的阅读节奏单步推进或定时接力，随时打断补充、联网调研入库，在最合适的时机收敛出统一结论。
                </p>
              </div>

              {errorMessage && (
                <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {errorMessage}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_4px_20px_rgba(15,23,42,0.04)] transition focus-within:border-slate-400">
                <textarea
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateAndStart();
                    }
                  }}
                  rows={3}
                  maxLength={500}
                  placeholder="输入你想权衡的问题，例如：公司准备把核心业务从自建机房迁到云上，该不该现在启动？"
                  className="w-full resize-none bg-transparent text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />

                {showContext && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <textarea
                      value={context}
                      onChange={(e) => setContext(e.target.value)}
                      rows={2}
                      placeholder="可选：补充你的现实约束条件（预算、现状、时间窗口、底线等）"
                      className="w-full resize-none rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300"
                    />
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowContext((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                    >
                      {showContext ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      补充背景
                    </button>

                    {/* Optional Research-First Toggle */}
                    <button
                      type="button"
                      onClick={() => setResearchFirst((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                        researchFirst
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <Search className="h-3.5 w-3.5" />
                      先联网调研入库
                    </button>

                    {researchFirst && (
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setStartSearchRegion("domestic")}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                            startSearchRegion === "domestic"
                              ? "bg-white text-emerald-700 shadow-xs"
                              : "text-slate-500"
                          }`}
                        >
                          <MapPin className="h-3 w-3" />
                          国内
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartSearchRegion("global")}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                            startSearchRegion === "global"
                              ? "bg-white text-indigo-700 shadow-xs"
                              : "text-slate-500"
                          }`}
                        >
                          <Globe className="h-3 w-3" />
                          国外
                        </button>
                        <button
                          type="button"
                          onClick={() => setStartSearchRegion("both")}
                          className={`rounded-md px-2 py-1 font-medium ${
                            startSearchRegion === "both"
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-500"
                          }`}
                        >
                          双源
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!topic.trim() || isStreaming || searching}
                    onClick={() => void handleCreateAndStart()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    开始思辨
                    <ArrowUp className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Starter Examples */}
              <div className="mt-6">
                <div className="mb-2.5 text-center text-xs text-slate-400">
                  或者试试这些常见议题
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EXAMPLE_TOPICS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setTopic(item)}
                      className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left text-xs leading-relaxed text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Sticky Reading & Pace Control Dock (active debate only) */}
        {currentDebate && (
          <div className="sticky bottom-0 z-30 border-t border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur sm:px-8">
            <div className="mx-auto max-w-5xl space-y-2.5">
              {/* Non-intrusive jump pill when final conclusion finished out of view */}
              {conclusionJumpNotice && (
                <div className="flex justify-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm">
                    <button
                      type="button"
                      onClick={() => {
                        scrollToElement("conclusion-section");
                        setConclusionJumpNotice(null);
                      }}
                      className="inline-flex items-center gap-1.5 hover:underline"
                    >
                      <span>↓</span>
                      <span>{conclusionJumpNotice}</span>
                      <span className="font-semibold text-emerald-300">
                        点击直达
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConclusionJumpNotice(null)}
                      aria-label="关闭提醒"
                      className="ml-1 rounded-full px-1 text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      ×
                    </button>
                  </div>
                </div>
              )}

              {/* Non-blocking status strip during research or conclusion generation */}
              {searching && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-900">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                    <span>
                      正在联网调研并整理入事实库，请稍候（你可以继续阅读上方内容，完成后自动提示）
                    </span>
                  </div>
                </div>
              )}

              {streamingState.phase === "concluding" && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-300 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-white">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                    <span>
                      裁判正在综合全部交锋与事实库，生成最终统一结论...
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollToElement("conclusion-section")}
                    className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-100 hover:bg-white/20"
                  >
                    定位到结论区
                  </button>
                </div>
              )}

              {/* Inline Quick Research Popover in Bottom Dock */}
              {dockResearchOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (searching) return;
                    const q = (
                      dockResearchQuery.trim() || currentDebate.topic
                    ).trim();
                    if (!q) return;
                    await handleRunResearch(q, dockResearchRegion);
                    setDockResearchQuery("");
                    setDockResearchOpen(false);
                  }}
                  className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-2.5 sm:flex-row sm:items-center"
                >
                  <input
                    type="text"
                    value={dockResearchQuery}
                    onChange={(e) => setDockResearchQuery(e.target.value)}
                    placeholder="输入调研关键词（留空则按当前议题调研），结果自动存入事实库"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDockResearchRegion("domestic")}
                        className={`inline-flex items-center gap-0.5 rounded-md px-2 py-1 font-medium ${
                          dockResearchRegion === "domestic"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        <MapPin className="h-3 w-3" />
                        国内
                      </button>
                      <button
                        type="button"
                        onClick={() => setDockResearchRegion("global")}
                        className={`inline-flex items-center gap-0.5 rounded-md px-2 py-1 font-medium ${
                          dockResearchRegion === "global"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        国外
                      </button>
                      <button
                        type="button"
                        onClick={() => setDockResearchRegion("both")}
                        className={`rounded-md px-2 py-1 font-medium ${
                          dockResearchRegion === "both"
                            ? "bg-slate-900 text-white"
                            : "text-slate-600"
                        }`}
                      >
                        双源
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {searching ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      检索入库
                    </button>
                    <button
                      type="button"
                      onClick={() => setDockResearchOpen(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
              )}

              {/* Row 1: Pace & Turn Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Left: Auto vs Manual Pace + Live Interval + Live Max Turns */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => updatePaceInline({ autoContinue: false })}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                        !autoContinue
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Hand className="h-3 w-3" />
                      手动单步
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePaceInline({ autoContinue: true })}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                        autoContinue
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Play className="h-3 w-3" />
                      自动接力
                    </button>
                  </div>

                  {autoContinue && (
                    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600">
                      <span>间隔</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={intervalSeconds}
                        onChange={(e) =>
                          updatePaceInline({
                            intervalSeconds: Math.min(
                              60,
                              Math.max(1, Number(e.target.value) || 5)
                            ),
                          })
                        }
                        className="w-11 rounded border border-slate-200 bg-white px-1 py-0.5 text-center font-semibold text-slate-900 focus:outline-none"
                      />
                      <span>秒</span>
                    </div>
                  )}

                  <div
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600"
                    title="单次思辨最大发言次数上限（4～30 次，可随时调高继续聊）"
                  >
                    <span>上限</span>
                    <input
                      type="number"
                      min={4}
                      max={30}
                      value={currentDebate.max_turns}
                      onChange={(e) =>
                        void handleLiveMaxTurnsChange(Number(e.target.value))
                      }
                      className="w-11 rounded border border-slate-200 bg-white px-1 py-0.5 text-center font-semibold text-slate-900 focus:outline-none"
                    />
                    <span>次</span>
                  </div>

                  {countdown !== null && (
                    <div className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                      <span>
                        {countdown}s 后由{nextRole === "pro" ? "正方" : "反方"}
                        发言
                      </span>
                      <button
                        type="button"
                        onClick={clearCountdown}
                        className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                      >
                        <Pause className="h-2.5 w-2.5" />
                        暂停
                      </button>
                    </div>
                  )}
                </div>

                {/* Right: Primary Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={searching || isStreaming}
                    onClick={() => setDockResearchOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      dockResearchOpen
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {searching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                    ) : (
                      <Search className="h-3.5 w-3.5 text-slate-500" />
                    )}
                    补充调研
                    {(currentDebate.research?.length || 0) > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                        {currentDebate.research.length}
                      </span>
                    )}
                  </button>

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={handleInterrupt}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      打断生成
                    </button>
                  ) : (
                    <>
                      {!reachedLimit && (
                        <button
                          type="button"
                          disabled={searching}
                          onClick={() => void runSingleTurn(currentDebate)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50 ${
                            nextRole === "pro"
                              ? "bg-emerald-600 hover:bg-emerald-700"
                              : "bg-rose-600 hover:bg-rose-700"
                          }`}
                        >
                          <Play className="h-3 w-3 fill-current" />
                          继续：让{nextRole === "pro" ? "正方" : "反方"}发言
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={aiCount === 0 || searching}
                        onClick={() => void handleConclude()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        <Scale className="h-3.5 w-3.5" />
                        {(currentDebate.conclusions?.length || 0) > 0 ||
                        currentDebate.conclusion
                          ? `生成第 ${(currentDebate.conclusions?.length || 1) + 1} 版结论`
                          : "生成最终结论"}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Row 2: Always-Available Interjection Bar */}
              <form
                onSubmit={handleInterject}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={interjectInput}
                  disabled={searching || streamingState.phase === "concluding"}
                  onChange={(e) => setInterjectInput(e.target.value)}
                  placeholder={
                    searching
                      ? "正在联网调研中，完成后即可继续补充..."
                      : streamingState.phase === "concluding"
                      ? "正在生成最终统一结论，如需调整可先点「打断生成」..."
                      : isStreaming
                      ? "随时输入补充信息或追问（发送将自动打断当前发言并插入时间轴）..."
                      : "输入补充背景、新条件或追问（会同步进入正反双方后续上下文）..."
                  }
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={
                    !interjectInput.trim() ||
                    searching ||
                    streamingState.phase === "concluding"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {searching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {isStreaming ? "打断并补充" : "插入补充"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
