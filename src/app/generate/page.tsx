// FILE: olang-web/src/app/generate/page.tsx
// STATUS: UPDATED - Added Missing Agents / RFP Bounty logic

"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// ---------------------------------------------------------------------------
// Types — mirror the shape returned by NLtoOLGenerator.generate()
// ---------------------------------------------------------------------------
interface Issue {
  line: number | null;
  message: string;
  code?: string;
}

interface Validation {
  valid: boolean;
  parserValidated: boolean;
  mode: string; // 'parser+lint' | 'lint-only' | 'lint' | 'error'
  errors: Issue[];
  warnings: Issue[];
  lint?: { name?: string } | null;
}

interface Attempt {
  attempt: number;
  ol?: string | null;
  valid?: boolean;
  errors?: Issue[];
  warnings?: Issue[];
  error?: string | null;
  code?: string | null;
  durationMs?: number;
}

interface GenResult {
  ok?: boolean;
  ol?: string;
  attempts?: number;
  provider?: string;
  model?: string;
  validation?: Validation | null;
  history?: Attempt[];
  metrics?: { totalMs?: number; promptTokens?: number; completionTokens?: number };
  error?: string;
  error_code?: string;
  message?: string;
  missing_resolvers?: string[]; // 🆕 ADDED
}

type ErrorKind = "pii" | "validation" | "missing_resolvers" | "cancelled" | "generic"; // 🆕 ADDED missing_resolvers

interface UiError {
  kind: ErrorKind;
  title: string;
  message: string;
  code?: string;
}

const MAX_DESCRIPTION = 4000;
const GATEWAY_URL = process.env.NEXT_PUBLIC_GRAAS_GATEWAY_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_GRAAS_API_KEY ?? "graas_c8eb26d038e1f1cfdf93eb2bbbf444ca3eadb61c4a6cae59";

// Simple inline icons to avoid extra dependencies (no animation library either).
const svgProps = {
  className: "w-4 h-4",
  fill: "none",
  stroke: "currentColor",
  viewBox: "0 0 24 24",
  "aria-hidden": true,
} as const;

const Icons = {
  Sparkles: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>,
  Copy: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>,
  Check: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>,
  Alert: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>,
  Download: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>,
  Dollar: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
  Bell: () => <svg {...svgProps}><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>,
};

// Clipboard API needs a secure context; fall back to execCommand otherwise.
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function toUiError(status: number, data: GenResult | null): UiError {
  const code = data?.error_code;
  const message = data?.message || data?.error || (status ? `Server returned HTTP ${status}.` : "Request failed.");

  // 🆕 ADDED: Handle MISSING_RESOLVERS specifically
  if (code === "MISSING_RESOLVERS") {
    const missing = data?.missing_resolvers?.join(", ") || "an agent";
    return {
      kind: "missing_resolvers",
      title: "Unregistered Agent Detected",
      message: `The generated workflow requires "${missing}", which is not yet in the registry. The .ol code is provided below so you can review it, and you can broadcast a bounty to get it built.`,
      code,
    };
  }

  if (code === "PII_DETECTED" || message.startsWith("SECURITY:")) {
    return {
      kind: "pii",
      title: "Sensitive data detected",
      message: message.replace(/^SECURITY:\s*/, ""),
      code: "PII_DETECTED",
    };
  }
  if (code === "VALIDATION_FAILED") {
    return {
      kind: "validation",
      title: "Workflow failed validation",
      message: "The generator could not produce a valid workflow. The last attempt and its issues are shown on the right.",
      code,
    };
  }
  if (code === "DEADLINE_EXCEEDED") {
    return {
      kind: "generic",
      title: "Generation took too long",
      message: "The time budget ran out before a valid workflow was produced. Shorten the description or try again.",
      code,
    };
  }
  return { kind: "generic", title: "Generation failed", message, code };
}

function IssueList({ issues, tone }: { issues: Issue[]; tone: "error" | "warning" }) {
  if (!issues.length) return null;
  const color = tone === "error" ? "text-red-300 border-red-500/20 bg-red-500/5" : "text-amber-300 border-amber-500/20 bg-amber-500/5";
  return (
    <ul className={`border-b ${color} px-5 py-2.5 space-y-1 font-mono text-[12px]`}>
      {issues.map((i, idx) => (
        <li key={idx} className="flex gap-2">
          <span className="shrink-0 text-slate-500">{i.line != null ? `L${i.line}` : "—"}</span>
          <span className="break-words">{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export default function GenerateWorkflowPage() {
  const [description, setDescription] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<GenResult | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [availableTools, setAvailableTools] = useState<string[]>([]);
  const [toolsStatus, setToolsStatus] = useState<"loading" | "ok" | "error">("loading");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [selectedAttempt, setSelectedAttempt] = useState<number | null>(null);

  // 🆕 ADDED: Bounty & Waitlist State
  const [missingAgents, setMissingAgents] = useState<string[]>([]);
  const [showBountyModal, setShowBountyModal] = useState(false);
  const [bountyAgent, setBountyAgent] = useState<string>("");
  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [notifyAgent, setNotifyAgent] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState("");

  const abortRef = useRef<AbortController | null>(null);

  // Fetch available tools on mount to show what the generator is grounded in.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/tools", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (data?.ok && Array.isArray(data.tools)) {
          setAvailableTools(data.tools.map((t: { name: string }) => t.name));
          setToolsStatus("ok");
        } else {
          setToolsStatus("error");
        }
      })
      .catch((e) => {
        if (e?.name !== "AbortError") setToolsStatus("error");
      });
    return () => controller.abort();
  }, []);

  // Abort any in-flight generation on unmount.
  useEffect(() => () => abortRef.current?.abort(), []);

  const handleGenerate = useCallback(async () => {
    if (!description.trim() || isLoading) return;

    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);
    setSelectedAttempt(null);
    setMissingAgents([]);

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
        signal: controller.signal,
      });

      // Gateways (502/504 on serverless timeouts) return HTML, not JSON.
      let data: GenResult | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || data?.ok === false) {
        const uiErr = toUiError(response.status, data);
        setError(uiErr);
        
        // 🆕 ADDED: Capture missing agents for the bounty UI
        if (uiErr.kind === "missing_resolvers" && data?.missing_resolvers) {
          setMissingAgents(data.missing_resolvers);
        }
        
        // Keep the last attempt and history so the user can see what went wrong.
        if (data && (data.ol || data.history?.length)) setResult(data);
        return;
      }

      setResult(data);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        setError({ kind: "cancelled", title: "Generation cancelled", message: "You cancelled this request." });
      } else {
        setError({ kind: "generic", title: "Network error", message: (e as Error)?.message || "Could not reach the server." });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setIsLoading(false);
    }
  }, [description, isLoading]);

  const handleCancel = () => abortRef.current?.abort();

  // 🆕 ADDED: Broadcast Bounty
    const handleBroadcastBounty = async (agentId: string) => {
    try {
      const res = await fetch(`${GATEWAY_URL}/v1/marketplace/rfp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
        body: JSON.stringify({ hirerId: "olang-kernel", capability: agentId, maxBudget: 10.0, description: `Build and certify a ${agentId} agent` })
      });
      if (res.ok) {
        setSuccessMessage(`✅ Bounty broadcast for **${agentId}**! Developers will be notified.`);
        setTimeout(() => setSuccessMessage(""), 4000); // Hide after 4 seconds
        setShowBountyModal(false);
      } else { throw new Error("Failed"); }
    } catch (err) {
      console.error("Failed to broadcast bounty:", err);
      setSuccessMessage("❌ Failed to broadcast bounty. Please try again.");
      setTimeout(() => setSuccessMessage(""), 4000);
    }
  };

  const handleSubscribeNotification = async (agentId: string, channel: 'email' | 'webhook', webhookUrl?: string, email?: string) => {
    try {
      const res = await fetch(`${GATEWAY_URL}/v1/notifications/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
        body: JSON.stringify({ 
          agentId, 
          subscriberId: "user-workspace", 
          channel,
          webhookUrl: channel === 'webhook' ? webhookUrl : null,
          email: channel === 'email' ? email : null
        })
      });
      if (res.ok) {
        const message = channel === 'webhook'
          ? `✅ Webhook registered! We'll POST to ${webhookUrl} when ${agentId} is certified.`
          : `✅ Subscribed! You'll be notified via email when ${agentId} is certified.`;
        setSuccessMessage(message);
        setTimeout(() => setSuccessMessage(""), 4000);
        setShowNotifyModal(false);
      } else { throw new Error("Failed"); }
    } catch (err) {
      console.error("Failed to subscribe:", err);
      setSuccessMessage("❌ Failed to subscribe. Please try again.");
      setTimeout(() => setSuccessMessage(""), 4000);
    }
  };

  
  const history = result?.history ?? [];
  const selected = selectedAttempt != null ? history.find((h) => h.attempt === selectedAttempt) : undefined;
  const shownOl = selected ? selected.ol ?? "" : result?.ol ?? "";
  const validation = result?.validation ?? null;
  const shownErrors = selected ? selected.errors ?? [] : validation?.errors ?? [];
  const shownWarnings = selected ? selected.warnings ?? [] : validation?.warnings ?? [];

  const handleCopy = async () => {
    if (!shownOl) return;
    const ok = await copyToClipboard(shownOl);
    setCopyState(ok ? "copied" : "failed");
    setTimeout(() => setCopyState("idle"), 2000);
  };

  const handleDownload = () => {
    if (!shownOl) return;
    const base = (validation?.lint?.name || "workflow").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow";
    const blob = new Blob([shownOl], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}.ol`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleGenerate();
    }
  };

  // Header chip: show a few tools, keep the full list in the tooltip.
  const toolChipText =
    availableTools.length > 3
      ? `${availableTools.slice(0, 3).join(", ")} +${availableTools.length - 3}`
      : availableTools.join(", ");

  // Badges are driven by the real validation result, never hardcoded.
  let badge: { label: string; cls: string } | null = null;
  if (selected) {
    badge = selected.valid
      ? { label: `Attempt ${selected.attempt} · valid`, cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" }
      : { label: `Attempt ${selected.attempt} · failed`, cls: "bg-red-500/10 text-red-400 border-red-500/20" };
  } else if (result?.ok === false) {
    badge = { label: "Failed validation", cls: "bg-red-500/10 text-red-400 border-red-500/20" };
  } else if (validation?.mode === "lint-only") {
    badge = { label: "Lint only · draft, not parser-validated", cls: "bg-amber-500/10 text-amber-300 border-amber-500/20" };
  } else if (validation?.valid && validation.parserValidated) {
    badge = { label: "Valid · parser validated", cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" };
  } else if (result?.ok) {
    badge = { label: "Unverified", cls: "bg-slate-500/10 text-slate-300 border-slate-500/20" };
  }

  const errorTone =
    error?.kind === "pii"
      ? { box: "bg-amber-500/10 border-amber-500/20", icon: "text-amber-400", title: "text-amber-300", text: "text-amber-200/80", tip: "text-amber-300/60" }
      : error?.kind === "cancelled"
      ? { box: "bg-slate-500/10 border-slate-500/20", icon: "text-slate-400", title: "text-slate-300", text: "text-slate-400", tip: "text-slate-500" }
      : error?.kind === "missing_resolvers"
      ? { box: "bg-amber-500/10 border-amber-500/20", icon: "text-amber-400", title: "text-amber-300", text: "text-amber-200/80", tip: "text-amber-300/60" }
      : { box: "bg-red-500/10 border-red-500/20", icon: "text-red-400", title: "text-red-400", text: "text-red-300/80", tip: "text-red-400/60" };

  const errorTip =
    error?.kind === "pii"
      ? "Replace real values with placeholders such as {customer_bvn} or {email}."
      : error?.kind === "validation"
      ? "Try naming the tools and steps you expect, or open an earlier attempt below the code."
      : error?.kind === "generic"
      ? "Try again, or be more specific about the tools or steps required."
      : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-[1200px] mx-auto px-[5%] py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Icons.Sparkles />
            </div>
            <h1 className="font-syne text-xl font-bold text-slate-100 truncate">NL-to-OL Generator</h1>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            {toolsStatus === "ok" && availableTools.length > 0 && (
              <span
                title={availableTools.join(", ")}
                className="font-mono text-[11px] text-slate-400 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-full truncate max-w-[40vw]"
              >
                Grounded in: {toolChipText}
              </span>
            )}
            {toolsStatus === "error" && (
              <span className="font-mono text-[11px] text-amber-300/80 bg-slate-900 border border-amber-500/20 px-2.5 py-1 rounded-full">
                Tool catalog unavailable
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] mx-auto w-full px-[5%] py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:h-[calc(100vh-140px)]">
          {/* Left Panel: Input */}
          <div className="flex flex-col gap-4 min-h-0">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex-1 flex flex-col min-h-[280px]">
              <label htmlFor="workflow-description" className="font-syne text-sm font-semibold text-slate-300 mb-2">
                Describe your workflow
              </label>
              <textarea
                id="workflow-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onKeyDown={onKeyDown}
                maxLength={MAX_DESCRIPTION}
                aria-describedby="description-hint"
                placeholder="e.g., Analyze transaction history for anomalies and generate a risk score, then notify the compliance team via Telegram."
                className="flex-1 w-full bg-slate-950 border border-slate-800 rounded-lg p-4 text-[14px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/20 resize-none font-mono leading-relaxed"
              />
              <div className="mt-4 flex items-center justify-between gap-3">
                <p id="description-hint" className="text-[11px] text-slate-500 font-mono">
                  Ctrl/⌘+Enter to generate · {description.length}/{MAX_DESCRIPTION}
                </p>
                <div className="flex items-center gap-2">
                  {isLoading && (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="px-4 py-2.5 text-sm font-semibold text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={isLoading || !description.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-slate-950 bg-blue-400 rounded-lg hover:bg-blue-300 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 transition-all"
                  >
                    {isLoading ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-slate-950" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Generating...
                      </>
                    ) : (
                      <>
                        <Icons.Sparkles />
                        Generate Workflow
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Error State */}
            {error && (
              <div role="alert" className={`${errorTone.box} border rounded-xl p-4 flex gap-3`}>
                <div className={`${errorTone.icon} mt-0.5 shrink-0`}><Icons.Alert /></div>
                <div className="min-w-0">
                  <h2 className={`text-sm font-semibold ${errorTone.title} mb-1`}>{error.title}</h2>
                  <p className={`text-sm ${errorTone.text} break-words`}>{error.message}</p>
                  {errorTip && <p className={`text-xs ${errorTone.tip} mt-2 font-mono`}>{errorTip}</p>}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Output */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden min-h-[360px] lg:min-h-0">
            {/* Output Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800 bg-slate-950/50">
            
              <span className="font-mono text-xs text-slate-500 uppercase tracking-wider">Generated .ol Workflow</span>

              {shownOl && (
                <div className="flex items-center gap-2">
                  <span role="status" className="text-[11px] font-mono text-slate-400">
                    {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : ""}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    title="Copy to clipboard"
                    aria-label="Copy workflow to clipboard"
                  >
                    {copyState === "copied" ? <span className="text-emerald-400"><Icons.Check /></span> : <Icons.Copy />}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    title="Download .ol file"
                    aria-label="Download workflow as .ol file"
                  >
                    <Icons.Download />
                  </button>
                </div>
              )}
            </div>
              {successMessage && (
  <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-5 py-3 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
    <Icons.Check />
    <span className="text-sm font-medium text-emerald-400">{successMessage}</span>
  </div>
)}
            {/* Output Body */}
            <div className="flex-1 relative bg-slate-950 overflow-auto min-h-0">
              {isLoading ? (
                <div role="status" aria-live="polite" className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  <div className="w-8 h-8 border-2 border-blue-500/30 border-t-blue-400 rounded-full animate-spin" aria-hidden="true" />
                  <p className="text-sm text-slate-500 font-mono animate-pulse">Composing governed workflow...</p>
                </div>
              ) : result && (shownOl || history.length) ? (
                <div className="h-full flex flex-col">
                  {/* Status strip */}
                  <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 border-b border-slate-800 bg-slate-900/60">
                    {badge && (
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    )}
                    <span className="ml-auto text-[11px] font-mono text-slate-500">
                      {result.attempts ?? history.length} attempt(s)
                      {result.provider && result.model ? ` · ${result.provider}/${result.model}` : ""}
                      {result.metrics?.totalMs != null ? ` · ${(result.metrics.totalMs / 1000).toFixed(1)}s` : ""}
                    </span>
                  </div>

                  <IssueList issues={shownErrors} tone="error" />
                  <IssueList issues={shownWarnings} tone="warning" />

                  {/* Code Block */}
                  {shownOl ? (
                    <pre className="flex-1 p-5 font-mono text-[13px] leading-relaxed text-slate-300 overflow-auto">
                      <code>{shownOl}</code>
                    </pre>
                  ) : (
                    <p className="p-5 text-sm text-slate-500 font-mono">This attempt produced no usable workflow text.</p>
                  )}

                  {/* 🆕 ADDED: Missing Agents Bounty UI */}
                  {missingAgents.length > 0 && (
                    <div className="border-t border-slate-800 bg-amber-500/5 p-5 space-y-3">
                      <h4 className="text-sm font-semibold text-amber-400 flex items-center gap-2"><Icons.Alert /> Missing Agents Detected</h4>
                      <p className="text-xs text-slate-400">The following agents are required but not in the registry. Broadcast a bounty to get them built!</p>
                      <div className="space-y-2">
                        {missingAgents.map((agentId) => (
                          <div key={agentId} className="flex items-center justify-between bg-slate-900 border border-amber-500/20 rounded-lg p-3">
                            <span className="font-mono text-sm text-amber-300">{agentId}</span>
                            <div className="flex gap-2">
                              <button 
                                onClick={() => { setBountyAgent(agentId); setShowBountyModal(true); }} 
                                className="text-xs font-bold text-slate-950 bg-blue-400 px-3 py-1.5 rounded-md hover:bg-blue-300 transition flex items-center gap-1"
                              >
                                <Icons.Dollar /> Broadcast 10 CR Bounty
                              </button>
                              <button 
                                onClick={() => { setNotifyAgent(agentId); setShowNotifyModal(true); }} 
                                className="text-xs font-semibold text-slate-300 bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-md hover:bg-slate-700 transition flex items-center gap-1"
                              >
                                <Icons.Bell /> Notify Me
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Attempt history */}
                  {history.length > 1 && (
                    <details className="border-t border-slate-800 bg-slate-900/60 px-5 py-3 text-[12px] font-mono text-slate-400">
                      <summary className="cursor-pointer text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded">
                        How it was repaired ({history.length} attempts)
                      </summary>
                      <ol className="mt-3 space-y-2">
                        {history.map((h) => {
                          const active = (selectedAttempt ?? (result.ok ? result.attempts : history[history.length - 1]?.attempt)) === h.attempt;
                          const issueCount = (h.errors?.length ?? 0) + (h.warnings?.length ?? 0);
                          return (
                            <li key={h.attempt} className="flex items-start gap-3">
                              <span className={h.valid ? "text-emerald-400" : "text-red-400"}>{h.valid ? "✓" : "✕"}</span>
                              <div className="min-w-0 flex-1">
                                <span className="text-slate-300">Attempt {h.attempt}</span>
                                <span className="text-slate-500">
                                  {h.durationMs != null ? ` · ${(h.durationMs / 1000).toFixed(1)}s` : ""}
                                  {h.error ? ` · ${h.error}` : issueCount ? ` · ${h.errors?.length ?? 0} error(s), ${h.warnings?.length ?? 0} warning(s)` : ""}
                                </span>
                              </div>
                              {h.ol && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedAttempt(active && selectedAttempt != null ? null : h.attempt)}
                                  className="shrink-0 text-blue-300 hover:text-blue-200 underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
                                >
                                  {selectedAttempt === h.attempt ? "Show final" : "View"}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </details>
                  )}
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-600 gap-3">
                  <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center">
                    <Icons.Sparkles />
                  </div>
                  <p className="text-sm font-mono">Your governed workflow will appear here</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* 🆕 ADDED: Bounty Confirmation Modal */}
      {showBountyModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setShowBountyModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-100 mb-2">Broadcast Bounty</h3>
            <p className="text-sm text-slate-400 mb-4">Are you sure you want to broadcast a <strong className="text-slate-100">10 CR bounty</strong> for <strong className="text-slate-100">{bountyAgent}</strong>?</p>
            <p className="text-xs text-slate-500 mb-6">The first certified developer to build and register this agent will automatically receive your escrowed funds.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowBountyModal(false)} className="flex-1 py-2.5 bg-slate-800 text-slate-300 text-sm font-semibold rounded-lg hover:bg-slate-700 transition">Cancel</button>
              <button onClick={() => handleBroadcastBounty(bountyAgent)} className="flex-1 py-2.5 bg-blue-400 text-slate-950 text-sm font-semibold rounded-lg hover:bg-blue-300 transition">Broadcast Bounty</button>
            </div>
          </div>
        </div>
      )}

      {/* 🆕 ADDED: Notification Subscription Modal */}
          {/* 🆕 UPDATED: Notification Subscription Modal with Webhook Support */}
      {showNotifyModal && (
        <NotifyModal
          agentId={notifyAgent}
          onClose={() => setShowNotifyModal(false)}
          onSuccess={(message) => {
            setSuccessMessage(message);
            setTimeout(() => setSuccessMessage(""), 4000);
            setShowNotifyModal(false);
          }}
          onSubscribe={handleSubscribeNotification}
        />
      )}
    </div>
  );
}

// 🆕 NEW: Standalone NotifyModal Component with Webhook/Email Toggle
function NotifyModal({ 
  agentId, 
  onClose, 
  onSuccess,
  onSubscribe
}: { 
  agentId: string; 
  onClose: () => void;
  onSuccess: (message: string) => void;
  onSubscribe: (agentId: string, channel: 'email' | 'webhook', webhookUrl?: string, email?: string) => Promise<void>;
}) {
  const [channel, setChannel] = useState<'email' | 'webhook'>('webhook');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setError('');
    
    if (channel === 'webhook' && !webhookUrl.trim()) {
      setError('Please enter a webhook URL');
      return;
    }
    if (channel === 'email' && !email.trim()) {
      setError('Please enter an email address');
      return;
    }
    if (channel === 'webhook' && !webhookUrl.startsWith('http')) {
      setError('Webhook URL must start with http:// or https://');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubscribe(agentId, channel, webhookUrl, email);
      onSuccess(channel === 'webhook' 
        ? `✅ Webhook registered! We'll POST to ${webhookUrl} when ${agentId} is certified.`
        : `✅ Subscribed! You'll be notified via email when ${agentId} is certified.`
      );
    } catch (err) {
      setError("Failed to subscribe. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-slate-100 mb-2">Get Notified</h3>
        <p className="text-sm text-slate-400 mb-4">
          Be the first to know when <strong className="text-slate-100">{agentId}</strong> is certified and available.
        </p>

        {/* Channel Toggle */}
        <div className="flex bg-slate-800 rounded-lg p-1 mb-4">
          <button
            onClick={() => setChannel('webhook')}
            className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${
              channel === 'webhook' ? 'bg-blue-400 text-slate-950' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🔗 Webhook (Slack/Discord)
          </button>
          <button
            onClick={() => setChannel('email')}
            className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${
              channel === 'email' ? 'bg-blue-400 text-slate-950' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📧 Email
          </button>
        </div>

        {/* Input Field */}
        {channel === 'webhook' ? (
          <div className="mb-4">
            <label className="text-xs font-semibold text-slate-400 uppercase mb-1 block">Webhook URL</label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-400/50 focus:ring-1 focus:ring-blue-400/20 font-mono"
            />
            <p className="text-xs text-slate-500 mt-2">
              We'll POST a JSON payload to this URL when the agent is certified. Works with Slack, Discord, Zapier, or any custom endpoint.
            </p>
          </div>
        ) : (
          <div className="mb-4">
            <label className="text-xs font-semibold text-slate-400 uppercase mb-1 block">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-400/50 focus:ring-1 focus:ring-blue-400/20"
            />
          </div>
        )}

        {error && (
          <div className="mb-4 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2">
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <button 
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 py-2.5 bg-slate-800 text-slate-300 text-sm font-semibold rounded-lg hover:bg-slate-700 transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="flex-1 py-2.5 bg-blue-400 text-slate-950 text-sm font-semibold rounded-lg hover:bg-blue-300 transition disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                Subscribing...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
                Subscribe
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
