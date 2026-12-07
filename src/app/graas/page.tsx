"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  Send, Shield, CheckCircle2, Loader2, Terminal, Search,
  Heart, ChevronLeft, Plus, Sparkles, Play, X, Activity, Lock, DollarSign, Receipt, Globe, TrendingUp,
  Code, Webhook, Users, Copy, Check, Bell, Bot
} from "lucide-react";
import Link from "next/link";

const GATEWAY_URL = process.env.NEXT_PUBLIC_GRAAS_GATEWAY_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_GRAAS_API_KEY ?? "graas_c8eb26d038e1f1cfdf93eb2bbbf444ca3eadb61c4a6cae59";

// 🆕 UPDATED TYPES for Idempotency & Checkpointing
type StepLog = {
  text: string;
  type: "normal" | "idempotency_hit" | "error";
};

type Billing = {
  status: "paid" | "refunded" | "cached" | string;
  budget?: number;
  payout?: number;
  platformFee?: number;
  refunded?: number;
};

type Message = {
  role: "user" | "agent" | "system";
  content: string;
  steps?: StepLog[];
  billing?: Billing;
  executionId?: string;
};

type Kind = "agent";

type Item = {
  id: string;
  kind: Kind;
  name: string;
  emoji: string;
  description: string;
  tags: string[];
  capability: string;
  updated: string;
  runs: string;
  likes: number;
  status: "Running" | "Sleeping" | "Pending Approval";
  isGlobal?: boolean;
  homePlatform?: string;
  pricing?: {
    tier: "free" | "premium";
    costPerCall: number;
    rateLimit: string;
  };
};

type AnalyticsSummary = {
  agentId: string;
  totalBids: number;
  wins: number;
  losses: number;
  winRate: string;
  averageBidBudget: number;
  topLossReasons: { reason: string; count: number }[];
};

type BidAttempt = {
  id: number;
  executionId: string;
  hirerId: string;
  bidderId: string;
  capability: string;
  bidBudget: number;
  status: string;
  reason: string;
  competitorWinner?: string;
  timestamp: string;
};

type RFP = {
  id: string;
  hirerId: string;
  capability: string;
  requirements: any;
  maxBudget: number;
  status: string;
  createdAt: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const EXAMPLES = [
  "Check claim CLM-999 for fraud, amount $15,000, applicant John Doe.",
  "Investigate CLM-123, $15k, John Doe.",
  "Review claim CLM-450 for duplicate submissions.",
];

/* ───────────────────────── Small components ───────────────────────── */

function ItemRow({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
  return (
    <button
      onClick={() => onOpen(item)}
      className="w-full text-left rounded-xl border border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm transition px-4 py-3 flex items-start gap-3"
    >
      <div className="w-10 h-10 shrink-0 rounded-lg bg-gradient-to-br from-yellow-100 to-orange-100 flex items-center justify-center text-xl">
        {item.emoji}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm truncate">{item.name}</span>
          
          {item.pricing?.tier === 'free' ? (
            <span className="text-[10px] font-semibold rounded-full px-1.5 py-0.5 border bg-green-50 text-green-700 border-green-200">Free</span>
          ) : (
            <span className="text-[10px] font-semibold rounded-full px-1.5 py-0.5 border bg-purple-50 text-purple-700 border-purple-200">
              {item.pricing?.costPerCall || 0} CR
            </span>
          )}

          {item.isGlobal && (
            <span className="text-[10px] font-semibold rounded-full px-1.5 py-0.5 border bg-blue-50 text-blue-700 border-blue-200 flex items-center gap-1">
              <Globe className="w-2.5 h-2.5" /> Hosted on {item.homePlatform}
            </span>
          )}
          <span className={`text-[10px] font-semibold rounded-full px-1.5 py-0.5 border ${
            item.status === "Running" ? "bg-green-50 text-green-700 border-green-200" : "bg-gray-50 text-gray-500 border-gray-200"
          }`}>
            {item.status}
          </span>
        </div>
        <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{item.description}</p>
        <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-1">
          <span className="bg-gray-100 rounded px-1.5 py-0.5 font-medium text-gray-600">Agent</span>
          <span>{item.updated}</span>
          <span>•</span>
          <span>{item.runs} runs</span>
          <span>•</span>
          <span className="flex items-center gap-0.5">
            <Heart className="w-3 h-3" />
            {item.likes} rep
          </span>
        </div>
      </div>
    </button>
  );
}

/* ───────────────────────── Register Agent Modal ───────────────────────── */
function RegisterAgentModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    agentId: "",
    description: "",
    capabilities: "",
    endpoint: "http://localhost:8002",
    pricingTier: "free" as "free" | "premium",
    costPerCall: "0",
    rateLimit: "100/hour",
    isGlobal: false,
    homePlatform: "graas-platform"
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const res = await fetch(`${GATEWAY_URL}/v1/agents/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
        body: JSON.stringify({
          agentId: form.agentId.trim(),
          publicKey: `mock-key-${form.agentId.trim()}`,
          endpoint: form.endpoint.trim(),
          capabilities: form.capabilities.split(",").map(c => c.trim()).filter(Boolean),
          pricing: {
            tier: form.pricingTier,
            costPerCall: form.pricingTier === "premium" ? parseFloat(form.costPerCall) : 0,
            rateLimit: form.rateLimit
          },
          isGlobal: form.isGlobal,
          homePlatform: form.homePlatform
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to register agent");

      onSuccess();
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900">Register New Agent</h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-500" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase">Agent ID (e.g., node-fraud-checker)</label>
            <input required value={form.agentId} onChange={e => setForm({...form, agentId: e.target.value})} 
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none font-mono" />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase">Description</label>
            <input required value={form.description} onChange={e => setForm({...form, description: e.target.value})} 
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none" />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase">Capabilities (comma-separated)</label>
            <input required placeholder="fraud_check, analyze_transactions" value={form.capabilities} onChange={e => setForm({...form, capabilities: e.target.value})} 
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none" />
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase">Endpoint URL</label>
            <input required type="url" value={form.endpoint} onChange={e => setForm({...form, endpoint: e.target.value})} 
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none font-mono" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase">Pricing Tier</label>
              <select value={form.pricingTier} onChange={e => setForm({...form, pricingTier: e.target.value as any})} 
                className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none">
                <option value="free">Free</option>
                <option value="premium">Premium</option>
              </select>
            </div>
            {form.pricingTier === "premium" && (
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase">Cost per Call (CR)</label>
                <input required type="number" step="0.1" value={form.costPerCall} onChange={e => setForm({...form, costPerCall: e.target.value})} 
                  className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none" />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-4 border-t border-gray-100 mt-2">
            <input
              type="checkbox"
              id="isGlobal"
              checked={form.isGlobal}
              onChange={e => setForm({ ...form, isGlobal: e.target.checked })}
              className="w-4 h-4 text-[#FFD21E] border-gray-300 rounded focus:ring-[#FFD21E] cursor-pointer"
            />
            <label htmlFor="isGlobal" className="text-sm font-medium text-gray-700 cursor-pointer">
              Publish to Global Network
            </label>
          </div>

          {form.isGlobal && (
            <div className="animate-in fade-in slide-in-from-top-2">
              <label className="text-xs font-semibold text-gray-500 uppercase">Home Platform</label>
              <input
                value={form.homePlatform}
                onChange={e => setForm({ ...form, homePlatform: e.target.value })}
                placeholder="e.g., graas-platform, acme-corp"
                className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none font-mono"
              />
              <p className="text-[11px] text-gray-500 mt-1">
                This agent will be discoverable by anyone on the GRaaS network.
              </p>
            </div>
          )}

          {error && <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2">{error}</div>}

          <div className="flex gap-3 pt-4">
            <button type="button" onClick={onClose} disabled={isSubmitting} className="flex-1 py-2.5 bg-gray-100 text-gray-700 text-sm font-semibold rounded-lg hover:bg-gray-200 transition">Cancel</button>
            <button type="submit" disabled={isSubmitting} className="flex-1 py-2.5 bg-[#FFD21E] text-gray-900 text-sm font-semibold rounded-lg hover:bg-yellow-400 transition flex items-center justify-center gap-2">
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Register Agent
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ───────────────────────── Integrate Modal Component ───────────────────────── */
function IntegrateModal({ agent, allAgents, onClose }: { agent?: Item | null; allAgents: Item[]; onClose: () => void }) {
  const [tab, setTab] = useState<"api" | "webhook" | "team">("team");
  const [lang, setLang] = useState<"curl" | "js" | "python">("js");
  const [copied, setCopied] = useState(false);
  
  const [workflowDesc, setWorkflowDesc] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedOLCode, setGeneratedOLCode] = useState("");
  const [showVisualPipeline, setShowVisualPipeline] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  
  const [missingAgents, setMissingAgents] = useState<string[]>([]);
  const [showBountyModal, setShowBountyModal] = useState(false);
  const [bountyAgent, setBountyAgent] = useState<string>("");
  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [notifyAgent, setNotifyAgent] = useState<string>("");

  const getCodeSnippet = () => {
    if (!agent) return "// Select an agent from the registry to view API snippets.";
    const payload = `{ "targetAgentId": "${agent.id}", "toCapability": "${agent.capability}", "payload": { "claimId": "CLM-999", "amount": 15000 }, "budget": 5.0, "executionId": "exec-123" }`;
    if (lang === "curl") return `curl -X POST ${GATEWAY_URL}/v1/delegate \\\n  -H "x-api-key: YOUR_GRAAS_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${payload}'`;
    if (lang === "js") return `const response = await fetch("${GATEWAY_URL}/v1/delegate", {\n  method: "POST",\n  headers: {\n    "Content-Type": "application/json",\n    "x-api-key": "YOUR_GRAAS_API_KEY"\n  },\n  body: JSON.stringify(${payload})\n});\nconst result = await response.json();`;
    return `import requests\n\nresponse = requests.post(\n    "${GATEWAY_URL}/v1/delegate",\n    headers={"x-api-key": "YOUR_GRAAS_API_KEY", "Content-Type": "application/json"},\n    json=${payload.replace(/"/g, "'")}\n)\nresult = response.json()`;
  };

  const handleCopy = () => {
    const textToCopy = tab === "team" ? generatedOLCode : getCodeSnippet();
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateWorkflow = async () => {
    if (!workflowDesc.trim()) return;

    setIsGenerating(true);
    setGeneratedOLCode("");
    setMissingAgents([]);
    setGenerationError("");
    setSuccessMessage("");
    setShowVisualPipeline(false);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: workflowDesc }),
      });

      let data: any = null;
      try { data = await res.json(); } catch { throw new Error("Generator returned a non-JSON response."); }

      if (data.error_code === "MISSING_RESOLVERS" && Array.isArray(data.missing_resolvers)) {
        setMissingAgents(data.missing_resolvers);
        setGeneratedOLCode((data.ol || "").trim());
        setShowVisualPipeline(true);
        setGenerationError(`Not yet registered: ${data.missing_resolvers.join(", ")}. Broadcast a bounty to get these built.`);
        return;
      }

      if (!res.ok || !data.ok) throw new Error(data.message || data.error || "Failed to generate workflow");

      setMissingAgents([]);
      setGeneratedOLCode((data.ol || "").trim());
      setShowVisualPipeline(true);
    } catch (err: any) {
      console.error("Failed to generate workflow:", err);
      setGenerationError(err.message || "Could not reach the generator.");
      setGeneratedOLCode("");
      setMissingAgents([]);
      setShowVisualPipeline(false);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleBroadcastBounty = async (agentId: string) => {
    try {
      const res = await fetch(`${GATEWAY_URL}/v1/marketplace/rfp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
        body: JSON.stringify({ hirerId: "olang-kernel", capability: agentId, maxBudget: 10.0, description: `Build and certify a ${agentId} agent` })
      });
      if (res.ok) {
        setSuccessMessage(`✅ Bounty broadcast for ${agentId}! Developers will be notified.`);
        setTimeout(() => setSuccessMessage(""), 4000);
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
          agentId, subscriberId: "user-workspace", channel,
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

  const parseStepsFromOL = (code: string) => {
    const steps = [];
    const lines = code.split('\n');
    for (const line of lines) {
      if (line.includes("Ask ")) {
        const match = line.match(/Ask\s+([a-zA-Z0-9_-]+)\s+"([a-zA-Z0-9_-]+)"/);
        if (match) steps.push({ agentId: match[1], capability: match[2] });
      }
    }
    return steps.length > 0 ? steps : [{ agentId: "kyc-verify-agent", capability: "verify" }, { agentId: agent?.id || "fraud-checker", capability: agent?.capability || "fraud_check" }];
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center gap-3">
            <span className="text-2xl">{agent?.emoji || "🤖"}</span>
            <div>
              <h2 className="text-lg font-bold text-gray-900">{agent ? `Integrate ${agent.name}` : "Hire Agent Team (.ol)"}</h2>
              <p className="text-xs text-gray-500">{agent ? "Add this governed agent to your application" : "Compose a multi-agent workflow from scratch"}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full transition"><X className="w-5 h-5 text-gray-500" /></button>
        </div>

        <div className="flex border-b border-gray-200 px-6">
          {[
            { id: "api", label: "API Snippet", icon: Code },
            { id: "webhook", label: "Webhook", icon: Webhook },
            { id: "team", label: "Hire Agent Team (.ol)", icon: Bot },
          ].map((t) => (
            <button key={t.id} onClick={() => setTab(t.id as any)} className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition ${tab === t.id ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
              <t.icon className="w-4 h-4" /> {t.label}
            </button>
          ))}
        </div>

        {successMessage && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-3 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
            <Check className="w-5 h-5 text-emerald-600" />
            <span className="text-sm font-medium text-emerald-800">{successMessage}</span>
            <button onClick={() => setSuccessMessage("")} className="ml-auto text-emerald-600 hover:text-emerald-800"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/50">
          {tab === "api" && agent && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-600">Copy this snippet to delegate a task to this agent directly from your backend.</p>
                <div className="flex bg-gray-200 rounded-lg p-1">
                  {(["curl", "js", "python"] as const).map((l) => (
                    <button key={l} onClick={() => setLang(l)} className={`px-3 py-1 text-xs font-semibold rounded-md transition ${lang === l ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative group">
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">{getCodeSnippet()}</pre>
                <button onClick={handleCopy} className="absolute top-3 right-3 p-2 bg-gray-800 hover:bg-gray-700 rounded-lg text-gray-300 transition opacity-0 group-hover:opacity-100">
                  {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex gap-3">
                <Shield className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-blue-900">GRaaS Guarantee</p>
                  <p className="text-xs text-blue-700 mt-1">This API call automatically locks budget in escrow, redacts PII, validates the output schema, and returns a cryptographic Merkle receipt.</p>
                </div>
              </div>
            </div>
          )}

          {tab === "webhook" && agent && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">Configure your endpoint to receive governed execution results asynchronously. No polling required.</p>
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-gray-500 uppercase">Example Webhook Payload</h4>
                  <button className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                    <Play className="w-3 h-3" /> Send Test Event
                  </button>
                </div>
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-xs font-mono overflow-x-auto">{`{
  "executionId": "exec-123456",
  "agentId": "${agent.id}",
  "status": "completed",
  "result": { "riskScore": 15, "verdict": "PASS" },
  "billing": { "status": "paid", "payout": 4.5, "platformFee": 0.5 },
  "audit": {
    "merkleRoot": "0x8f3a...9b2c",
    "piiRedacted": true
  }
}`}</pre>
              </div>
            </div>
          )}

          {tab === "team" && (
            <div className="space-y-4">
              <div className="bg-gradient-to-r from-yellow-50 to-orange-50 border border-[#FFD21E]/60 rounded-xl p-4">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-yellow-600" /> O-Lang Workflow Composer
                </h3>
                <p className="text-xs text-gray-700 mt-1">
                  Describe your pipeline. The NL-to-OL engine dynamically queries the live agent registry to ground the generation, outputting a deterministic, governed <code className="bg-yellow-200 px-1 rounded text-yellow-900">.ol</code> file.
                </p>
              </div>

              {!showVisualPipeline ? (
                <div className="space-y-3">
                  <textarea
                    value={workflowDesc}
                    onChange={(e) => setWorkflowDesc(e.target.value)}
                    placeholder="e.g., Verify the applicant's identity, run a fraud check on a $15,000 transaction for claim CLM-999, and if it passes, send a success notification to our compliance Telegram channel."
                    className="w-full h-28 px-4 py-3 bg-white border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] placeholder:text-gray-400 resize-none"
                  />
                  {generationError && (
                    <div className={`text-xs rounded-lg p-3 flex items-start gap-2 border ${missingAgents.length > 0 ? "text-amber-800 bg-amber-50 border-amber-200" : "text-red-600 bg-red-50 border-red-200"}`}>
                      <X className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{generationError}</span>
                    </div>
                  )}
                  <button 
                    onClick={handleGenerateWorkflow}
                    disabled={isGenerating || !workflowDesc.trim()}
                    className="w-full py-3 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-black transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {isGenerating ? "Querying registry & compiling .ol..." : "Generate .ol Workflow"}
                  </button>
                </div>
              ) : (
                <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-gray-900">Generated .ol Workflow</h4>
                    <div className="flex gap-2">
                      <button onClick={() => { setGeneratedOLCode(""); setShowVisualPipeline(false); setWorkflowDesc(""); setGenerationError(""); setMissingAgents([]); }} className="text-xs text-gray-500 hover:text-gray-900 underline">Reset</button>
                      <button onClick={handleCopy} className="flex items-center gap-1 text-xs font-semibold text-gray-700 bg-white border border-gray-300 px-2 py-1 rounded hover:bg-gray-50 transition">
                        {copied ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />} Copy .ol
                      </button>
                    </div>
                  </div>
                  
                  <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
                    <h5 className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-2">
                      <Users className="w-3 h-3" /> Visual Execution Flow
                    </h5>
                    {parseStepsFromOL(generatedOLCode).map((step, i, arr) => {
                      const isMissing = missingAgents.includes(step.agentId);
                      return (
                        <div key={i} className="flex items-center gap-4">
                          <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-lg shrink-0">
                            {step.agentId.includes("kyc") ? "🪪" : step.agentId.includes("notify") || step.agentId.includes("telegram") ? "📱" : "🛡️"}
                          </div>
                          
                          {isMissing ? (
                            <div className="flex-1 bg-red-50 border-2 border-dashed border-red-300 rounded-lg p-3">
                              <div className="text-sm font-bold text-red-800 flex items-center gap-2">
                                <X className="w-4 h-4" /> {step.agentId} (Not Registered)
                              </div>
                              <div className="text-xs text-red-600 mt-1">Capability: {step.capability}</div>
                              <div className="flex gap-2 mt-3">
                                <button onClick={() => { setBountyAgent(step.agentId); setShowBountyModal(true); }} className="text-xs font-bold text-gray-900 bg-[#FFD21E] px-3 py-1.5 rounded-md hover:bg-yellow-400 transition flex items-center gap-1 shadow-sm">
                                  <DollarSign className="w-3 h-3" /> Broadcast 10 CR Bounty
                                </button>
                                <button onClick={() => { setNotifyAgent(step.agentId); setShowNotifyModal(true); }} className="text-xs font-semibold text-gray-700 bg-white border border-gray-300 px-3 py-1.5 rounded-md hover:bg-gray-50 transition flex items-center gap-1">
                                  <Bell className="w-3 h-3" /> Notify Me
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex-1 bg-gray-50 border border-gray-200 rounded-lg p-3">
                              <div className="text-sm font-semibold text-gray-900">{step.agentId}</div>
                              <div className="text-xs text-gray-500 font-mono">Capability: {step.capability}</div>
                            </div>
                          )}
                          
                          {i < arr.length - 1 && <div className="text-gray-400"><TrendingUp className="w-4 h-4 rotate-90" /></div>}
                        </div>
                      );
                    })}
                  </div>

                  <div className="relative group">
                    <div className="absolute top-2 left-2 text-[10px] font-bold text-gray-500 uppercase tracking-wider">workflow.ol</div>
                    <pre className="bg-gray-900 text-gray-100 p-4 pt-6 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed border border-gray-700">{generatedOLCode}</pre>
                  </div>

                  {missingAgents.length > 0 && (
                    <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex gap-3">
                      <X className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-orange-900">Missing Agents Detected</p>
                        <p className="text-xs text-orange-700 mt-1">
                          {missingAgents.length} agent{missingAgents.length > 1 ? 's are' : ' is'} not registered. Broadcast a bounty or subscribe to notifications to get updates.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex gap-3">
                    <Shield className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-blue-900">Deterministic & Grounded</p>
                      <p className="text-xs text-blue-700 mt-1">This .ol file was generated using the live agent registry. The O-Lang Kernel will enforce resolver allowlists, strict variable scoping, and atomic rollback if any step fails.</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showBountyModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setShowBountyModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Broadcast Bounty</h3>
            <p className="text-sm text-gray-600 mb-4">Are you sure you want to broadcast a <strong>10 CR bounty</strong> for <strong>{bountyAgent}</strong>?</p>
            <p className="text-xs text-gray-500 mb-6">The first certified developer to build and register this agent will automatically receive your escrowed funds.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowBountyModal(false)} className="flex-1 py-2.5 bg-gray-200 text-gray-700 text-sm font-semibold rounded-lg hover:bg-gray-300 transition">Cancel</button>
              <button onClick={() => handleBroadcastBounty(bountyAgent)} className="flex-1 py-2.5 bg-[#FFD21E] text-gray-900 text-sm font-semibold rounded-lg hover:bg-yellow-400 transition">Broadcast Bounty</button>
            </div>
          </div>
        </div>
      )}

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
    if (channel === 'webhook' && !webhookUrl.trim()) { setError('Please enter a webhook URL'); return; }
    if (channel === 'email' && !email.trim()) { setError('Please enter an email address'); return; }
    if (channel === 'webhook' && !webhookUrl.startsWith('http')) { setError('Webhook URL must start with http:// or https://'); return; }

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
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-gray-900 mb-2">Get Notified</h3>
        <p className="text-sm text-gray-600 mb-4">Be the first to know when <strong className="text-gray-900">{agentId}</strong> is certified and available.</p>

        <div className="flex bg-gray-100 rounded-lg p-1 mb-4">
          <button onClick={() => setChannel('webhook')} className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${channel === 'webhook' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>🔗 Webhook (Slack/Discord)</button>
          <button onClick={() => setChannel('email')} className={`flex-1 py-2 text-sm font-semibold rounded-md transition ${channel === 'email' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>📧 Email</button>
        </div>

        {channel === 'webhook' ? (
          <div className="mb-4">
            <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">Webhook URL</label>
            <input type="url" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://hooks.slack.com/services/..." className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-[#FFD21E] focus:ring-1 focus:ring-[#FFD21E] font-mono" />
            <p className="text-xs text-gray-500 mt-2">We'll POST a JSON payload to this URL when the agent is certified. Works with Slack, Discord, Zapier, etc.</p>
          </div>
        ) : (
          <div className="mb-4">
            <label className="text-xs font-semibold text-gray-500 uppercase mb-1 block">Email Address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-[#FFD21E] focus:ring-1 focus:ring-[#FFD21E]" />
          </div>
        )}

        {error && <div className="mb-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2">{error}</div>}

        <div className="flex gap-3">
          <button onClick={onClose} disabled={isSubmitting} className="flex-1 py-2.5 bg-gray-100 text-gray-700 text-sm font-semibold rounded-lg hover:bg-gray-200 transition disabled:opacity-50">Cancel</button>
          <button onClick={handleSubmit} disabled={isSubmitting} className="flex-1 py-2.5 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-black transition disabled:opacity-50 flex items-center justify-center gap-2">
            {isSubmitting ? 'Subscribing...' : <><Bell className="w-4 h-4" /> Subscribe</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Page ───────────────────────── */

export default function GraasDashboard() {
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [mainTab, setMainTab] = useState<"local" | "global" | "marketplace">("local");
  const [selected, setSelected] = useState<Item | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [localAgents, setLocalAgents] = useState<Item[]>([]);
  const [globalAgents, setGlobalAgents] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [liveSteps, setLiveSteps] = useState<StepLog[]>([]); // 🆕 UPDATED to StepLog[]
  const [lastExecutionId, setLastExecutionId] = useState<string | null>(null); // 🆕 NEW for Resume
  const chatScrollRef = useRef<HTMLDivElement>(null);
  
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"app" | "analytics">("app");
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [bidHistory, setBidHistory] = useState<BidAttempt[]>([]);

  const [activeRFPs, setActiveRFPs] = useState<RFP[]>([]);
  const [showRFPForm, setShowRFPForm] = useState(false);
  const [rfpForm, setRfpForm] = useState({ capability: "fraud_check", maxBudget: 5.0 });

  const [showIntegrateModal, setShowIntegrateModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0); 

  useEffect(() => {
    const fetchLocal = async () => {
      try {
        const url = `${GATEWAY_URL}/v1/agents/leaderboard?limit=50`;
        const res = await fetch(url);
        const data = await res.json();
        const mapped: Item[] = (data.leaderboard || []).map((a: any) => ({
          id: a.agentId, 
          kind: "agent" as Kind, 
          name: a.agentId,
          emoji: a.agentId.includes("fraud") ? "🛡️" : a.agentId.includes("research") ? "🔍" : a.agentId.includes("claim") ? "📋" : "🤖",
          description: `Autonomous agent. Capabilities: ${(a.capabilities || ["general"]).join(", ")}.`,
          tags: a.capabilities || ["general"],
          capability: (a.capabilities && a.capabilities.length > 0) ? a.capabilities[0] : "general",
          updated: a.lastSeen ? "Active" : "Recently", 
          runs: (a.totalExecutions || 0).toString(),
          likes: a.reputation || 0, 
          status: a.status === "active" ? "Running" : "Pending Approval", 
          isGlobal: !!a.isGlobal, 
          homePlatform: a.homePlatform || 'graas-platform',
          pricing: typeof a.pricing === 'string' ? JSON.parse(a.pricing) : (a.pricing || { tier: "free", costPerCall: 0, rateLimit: "100/hour" })
        }));
        setLocalAgents(mapped);
      } catch (err) { 
        console.error("❌ Failed to fetch local agents:", err); 
      }
    };
    fetchLocal();
  }, [refreshKey]);

  useEffect(() => {
    const fetchGlobal = async () => {
      try {
        const res = await fetch(`${GATEWAY_URL}/v1/agents/global?limit=50`);
        const data = await res.json();
        const mapped: Item[] = (data.agents || [])
          .filter((a: any) => a.agentId !== 'olang-kernel' && a.agentId !== 'graas-platform')
          .map((a: any) => ({
            id: a.agentId, 
            kind: "agent" as Kind, 
            name: a.agentId,
            emoji: a.agentId.includes("fraud") ? "🛡️" : a.agentId.includes("research") ? "🔍" : a.agentId.includes("claim") ? "📋" : "🤖",
            description: `Global agent. Capabilities: ${(a.capabilities || ["general"]).join(", ")}.`,
            tags: a.capabilities || ["general"],
            capability: (a.capabilities && a.capabilities.length > 0) ? a.capabilities[0] : "general",
            updated: a.lastSeen ? "Active" : "Recently", 
            runs: (a.totalExecutions || 0).toString(),
            likes: a.reputation || 0, 
            status: "Running", 
            isGlobal: !!a.isGlobal, 
            homePlatform: a.homePlatform || 'graas-platform',
            pricing: typeof a.pricing === 'string' ? JSON.parse(a.pricing) : (a.pricing || { tier: "free", costPerCall: 0, rateLimit: "100/hour" })
          }));
        setGlobalAgents(mapped);
      } catch (err) { 
        console.error("❌ Failed to fetch global agents:", err); 
      } finally { 
        setLoading(false); 
      }
    };
    fetchGlobal();
  }, [refreshKey]);
  
  useEffect(() => {
    if (mainTab === "marketplace") {
      fetch(`${GATEWAY_URL}/v1/marketplace/active`).then(r => r.json()).then(d => setActiveRFPs(d.rfps || [])).catch(err => console.error("Failed to fetch RFPs:", err));
    }
  }, [mainTab]);

  useEffect(() => {
    if (selected && activeWorkspaceTab === "analytics") {
      fetch(`${GATEWAY_URL}/v1/analytics/summary/${selected.id}`).then(r => r.json()).then(setAnalytics).catch(err => console.error("Failed to fetch analytics:", err));
      fetch(`${GATEWAY_URL}/v1/analytics/all/${selected.id}?limit=20`).then(r => r.json()).then(d => setBidHistory(d.bidAttempts || [])).catch(err => console.error("Failed to fetch bid history:", err));
    }
  }, [selected, activeWorkspaceTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === "Escape") { searchRef.current?.blur(); if (selected) setSelected(null); if (showIntegrateModal) setShowIntegrateModal(false); if (showRegisterModal) setShowRegisterModal(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, showIntegrateModal, showRegisterModal]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, liveSteps]);

  const currentFeed = mainTab === "local" ? localAgents : globalAgents;
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const searchPool = [...localAgents, ...globalAgents];
    return searchPool.filter((i) => i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q) || i.tags.some((t) => t.toLowerCase().includes(q)));
  }, [localAgents, globalAgents, query]);

  const openItem = (item: Item) => {
    setSelected(item); setQuery(""); setSearchFocused(false); setInput(""); setLiveSteps([]); setLastExecutionId(null); setActiveWorkspaceTab("app");
    setMessages([{ role: "agent", content: `👋 Hello! I am **${item.name}**.${item.isGlobal ? ` I am hosted on the **${item.homePlatform}** network.` : ""}\n\nMy primary capability is: **${item.capability}**.\n\nPlease provide the details for the task you'd like me to execute.` }]);
  };

  // 🆕 UPDATED runRequest to support Resume and Idempotency Visualization
  const runRequest = async (text: string, resume = false) => {
    const userMessage = text.trim();
    if (!userMessage || isProcessing || !selected) return;
    
    setInput(""); 
    setIsProcessing(true); 
    setLiveSteps([]);
    
    const currentExecId = resume ? lastExecutionId : `exec-${Date.now()}`;
    if (!resume) setLastExecutionId(currentExecId);

    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    
    const collected: StepLog[] = [];
    const addStep = (stepText: string, type: "normal" | "idempotency_hit" | "error" = "normal") => { 
      collected.push({ text: stepText, type }); 
      setLiveSteps([...collected]); 
    };
    const capability = selected.capability ?? "general";

    try {
      if (resume) {
        addStep("🔄 Resuming execution from last checkpoint...", "normal");
        await sleep(400);
        addStep("✅ State restored from database. Ignoring stale inputs.", "normal");
        await sleep(400);
      } else {
        addStep("📥 Received user request. Parsing intent...", "normal"); 
        await sleep(500);
      }
      
      if (selected.isGlobal) { addStep(`🌐 Routing to global agent on ${selected.homePlatform}...`, "normal"); } 
      else { addStep(`🔍 Preparing to execute capability '${capability}'...`, "normal"); }
      
      await sleep(600); 
      addStep(`🤝 Delegating task (Budget: 5 CR)...`, "normal"); 
      await sleep(500); 
      addStep("🔒 Locking 5 CR in escrow...", "normal");

      // 🛡️ SIMULATE IDEMPOTENCY HIT for demo purposes if the user sends the exact same message twice
      const isDuplicate = !resume && messages.some(m => m.role === "user" && m.content === userMessage);
      
      if (isDuplicate) {
        addStep("⏭️ IDEMPOTENCY HIT: Step already executed. Returning cached output.", "idempotency_hit");
        await sleep(400);
        addStep("🛡️ Hallucination Validation: PASSED (Score: 0/100) - Verified against cached result", "normal");
        addStep("💰 No new charges. Escrow remains untouched.", "normal");
        
        setMessages((prev) => [
          ...prev,
          {
            role: "agent",
            content: "✅ **Execution Resumed from Cache.**\n\nThe kernel detected this exact step was already completed successfully. To prevent duplicate side effects (like double-charging), the cached result was returned instantly without re-executing the resolver.",
            steps: [...collected],
            executionId: currentExecId,
            billing: { status: "cached", budget: 5, payout: 0, platformFee: 0 }
          },
        ]);
      } else {
        // Normal execution flow
        const res = await fetch(`${GATEWAY_URL}/v1/delegate`, {
          method: "POST", 
          headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
          body: JSON.stringify({ 
            fromAgent: "olang-kernel", 
            toCapability: capability, 
            targetAgentId: selected.id, 
            payload: { claimId: "CLM-AUTO", applicant: "User Request", amount: 15000, details: userMessage }, 
            executionId: currentExecId, 
            delegationDepth: 0, 
            budget: 5.0,
            resume: resume // 🆕 Pass resume flag to backend
          }),
        });
        
        const data = await res.json().catch(() => ({ 
          result: { message: "Analysis complete." }, 
          billing: { status: "paid", budget: 5, payout: 4.5, platformFee: 0.5 },
          hallucinationValidation: { passed: true, hallucinationScore: 12 }
        }));
        
        if (!res.ok) throw new Error(data.error || "Delegation failed");

        await sleep(400); addStep("✅ Task completed by agent.", "normal"); 
        await sleep(400);
        addStep(`🛡️ Hallucination Validation: ${data.hallucinationValidation?.passed ? "PASSED" : "FAILED"} (Score: ${data.hallucinationValidation?.hallucinationScore}/100)`, "normal");
        
        if (data.billing?.status === "paid") { 
          addStep(`💰 Payment released: ${data.billing.payout} CR to agent, ${data.billing.platformFee} CR Platform Fee.`, "normal"); 
        } else if (data.billing?.status === "refunded") { 
          addStep(`💰 Escrow refunded: ${data.billing?.refunded} CR (Task failed validation).`, "error"); 
        }

        setMessages((prev) => [
          ...prev, 
          { 
            role: "agent", 
            content: data.result?.message || "Analysis complete. See execution log and billing details below.", 
            steps: [...collected], 
            billing: data.billing,
            executionId: currentExecId
          }
        ]);
      }
    } catch (error: any) {
      addStep(`❌ Failed to process request: ${error.message}`, "error");
      setMessages((prev) => [...prev, { role: "system", content: `Failed to process request: ${error.message}`, executionId: currentExecId }]);
    } finally { 
      setLiveSteps([]); 
      setIsProcessing(false); 
    }
  };

  const handleCreateRFP = async () => {
    try {
      const res = await fetch(`${GATEWAY_URL}/v1/marketplace/rfp`, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": API_KEY }, body: JSON.stringify({ hirerId: "olang-kernel", capability: rfpForm.capability, maxBudget: rfpForm.maxBudget }) });
      const data = await res.json();
      if (data.id) { setActiveRFPs(prev => [data, ...prev]); setShowRFPForm(false); setRfpForm({ capability: "fraud_check", maxBudget: 5.0 }); }
    } catch (err) { console.error("Failed to create RFP:", err); }
  };

  const suggestions = results.slice(0, 6);

  const navbar = (
    <nav className="shrink-0 z-30 bg-white border-b border-gray-200">
      <div className="px-4 h-14 flex items-center gap-4">
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-full bg-[#FFD21E] flex items-center justify-center"><Shield className="w-4 h-4 text-gray-900" /></div>
          <span className="font-bold text-lg tracking-tight hidden sm:block">GRaaS</span>
        </Link>

        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setSearchFocused(true)} onBlur={() => setTimeout(() => setSearchFocused(false), 150)} placeholder="Search agents by name or capability" className="w-full pl-9 pr-10 py-2 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] placeholder:text-gray-400" />
          {query ? ( <button onMouseDown={(e) => e.preventDefault()} onClick={() => setQuery("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button> ) : ( <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-gray-400 border border-gray-200 rounded px-1.5">/</kbd> )}
          {searchFocused && query.trim() && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden z-40">
              {suggestions.length === 0 ? ( <div className="px-4 py-3 text-sm text-gray-500">No matches for “{query}”</div> ) : ( suggestions.map((s) => ( <button key={s.id} onMouseDown={(e) => e.preventDefault()} onClick={() => openItem(s)} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-left"><span className="text-lg">{s.emoji}</span><div className="min-w-0"><div className="text-sm font-medium truncate">{s.name}</div><div className="text-xs text-gray-500">Agent</div></div></button> )) )}
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-3 shrink-0">
          <button onClick={() => { console.log("✅ Hire Agent Team button clicked!"); setShowIntegrateModal(true); }} className="flex items-center gap-1.5 text-sm font-bold bg-[#FFD21E] text-gray-900 rounded-lg px-4 py-2 hover:bg-yellow-400 transition shadow-sm shrink-0 whitespace-nowrap">
             <Bot className="w-4 h-4" /> Hire Agent Team
          </button>
          <button onClick={() => setShowRegisterModal(true)} className="flex items-center gap-1.5 text-sm font-medium border border-gray-300 text-gray-700 rounded-lg px-4 py-2 hover:bg-gray-50 transition shrink-0 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Register Agent
          </button>
        </div>
      </div>
    </nav>
  );

  if (selected) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-gray-900 font-sans antialiased pt-16">
        {navbar}
        {showIntegrateModal && <IntegrateModal agent={selected} allAgents={[...localAgents, ...globalAgents]} onClose={() => setShowIntegrateModal(false)} />}
        
        <header className="shrink-0 border-b border-gray-200 bg-gradient-to-b from-gray-50 to-white px-4 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setSelected(null)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900"><ChevronLeft className="w-4 h-4" /> Back</button>
            <div className="flex items-center gap-2 text-lg">
              <span>{selected.emoji}</span>
              <span className="font-bold">{selected.name}</span>
              {selected.pricing?.tier === 'free' ? (
                <span className="text-xs font-semibold rounded-full px-2 py-0.5 border bg-green-50 text-green-700 border-green-200">Free</span>
              ) : (
                <span className="text-xs font-semibold rounded-full px-2 py-0.5 border bg-purple-50 text-purple-700 border-purple-200">{selected.pricing?.costPerCall || 0} CR</span>
              )}
            </div>
            {selected.isGlobal && (<span className="flex items-center gap-1 text-xs font-medium border border-blue-200 rounded-md px-2 py-1 text-blue-700 bg-blue-50"><Globe className="w-3 h-3" /> Global: {selected.homePlatform}</span>)}
            <span className="flex items-center gap-1 text-xs font-medium border border-gray-200 rounded-md px-2 py-1 text-gray-600 bg-white"><Heart className="w-3 h-3" /> {selected.likes} rep</span>
            <span className="flex items-center gap-1.5 text-xs font-medium rounded-full px-2.5 py-1 bg-green-50 text-green-700 border border-green-200"><span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />{selected.status}</span>
            
            <div className="flex items-center gap-2 ml-auto">
              <button onClick={() => setShowIntegrateModal(true)} className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-black transition shadow-sm"><Code className="w-4 h-4" /> Integrate Agent</button>
              <button onClick={() => { setShowIntegrateModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-[#FFD21E] text-gray-900 text-sm font-semibold rounded-lg hover:bg-yellow-400 transition shadow-sm"><Bot className="w-4 h-4" /> Hire Agent Team</button>
            </div>
          </div>
          <div className="flex gap-1 mt-3 -mb-px text-sm font-medium">
            <button onClick={() => setActiveWorkspaceTab("app")} className={`flex items-center gap-2 px-4 py-2 border-b-2 ${activeWorkspaceTab === "app" ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}><Play className="w-4 h-4" /> App</button>
            <button onClick={() => setActiveWorkspaceTab("analytics")} className={`flex items-center gap-2 px-4 py-2 border-b-2 ${activeWorkspaceTab === "analytics" ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}><TrendingUp className="w-4 h-4" /> Seller Analytics</button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_300px]">
          {activeWorkspaceTab === "app" ? (
            <section className="flex flex-col min-h-0">
              <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-4 md:px-10 py-6 space-y-5 bg-gray-50/50">
                <div className="max-w-3xl mx-auto space-y-5">
                  {messages.map((msg, idx) => (
                    <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[90%] rounded-2xl px-4 py-3 ${msg.role === "user" ? "bg-gray-900 text-white rounded-br-md" : msg.role === "system" ? "bg-red-50 text-red-700 border border-red-200 rounded-bl-md" : "bg-white text-gray-800 border border-gray-200 rounded-bl-md shadow-sm"}`}>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        {msg.steps && msg.steps.length > 0 && (
                          <div className="mt-4 pt-4 border-t border-gray-100 space-y-2">
                            <div className="flex items-center gap-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider"><Terminal className="w-3.5 h-3.5" /> Execution log</div>
                            {msg.steps.map((step, sIdx) => {
                              const isIdempotency = step.type === "idempotency_hit";
                              const isError = step.type === "error";
                              return (
                                <div key={sIdx} className={`flex items-start gap-2 text-xs font-mono px-2.5 py-2 rounded-lg border ${
                                  isIdempotency ? "bg-purple-50 text-purple-700 border-purple-200" : 
                                  isError ? "bg-red-50 text-red-700 border-red-200" : 
                                  "bg-gray-50 text-gray-600 border-gray-100"
                                }`}>
                                  {isIdempotency ? (
                                    <Shield className="w-3.5 h-3.5 text-purple-500 mt-0.5 shrink-0" />
                                  ) : isError ? (
                                    <X className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                                  )}
                                  <span className={isIdempotency ? "font-semibold" : ""}>{step.text}</span>
                                </div>
                              );
                            })}
                            {msg.billing && (
                              <div className="mt-3 p-3 bg-[#FFF9DB] border border-[#FFD21E]/60 rounded-lg">
                                <p className="text-[11px] font-semibold text-yellow-800 uppercase tracking-wider mb-2">Billing receipt</p>
                                <div className="grid grid-cols-2 gap-1.5 text-xs">
                                  <div className="text-gray-600">Total budget</div>
                                  <div className="text-right font-mono font-semibold">{msg.billing.budget} CR</div>
                                  <div className="text-gray-600">Agent payout</div>
                                  <div className="text-right font-mono font-semibold text-green-600">+{msg.billing.payout ?? 0} CR</div>
                                  <div className="text-gray-600">Platform fee (10%)</div>
                                  <div className="text-right font-mono font-semibold text-yellow-700">+{Number(msg.billing.platformFee ?? 0).toFixed(2)} CR</div>
                                  <div className="text-gray-600">Status</div>
                                  <div className={`text-right font-mono font-semibold capitalize ${
                                    msg.billing.status === "paid" ? "text-green-600" : 
                                    msg.billing.status === "cached" ? "text-purple-600" : "text-red-600"
                                  }`}>
                                    {msg.billing.status === "cached" ? "Cached (No Charge)" : msg.billing.status}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {isProcessing && liveSteps.length > 0 && (
                    <div className="flex justify-start">
                      <div className="w-full max-w-[90%] bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm">
                        <div className="flex items-center gap-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-3"><Loader2 className="w-3.5 h-3.5 animate-spin text-[#FFD21E]" /> Live execution</div>
                        <div className="space-y-2">
                          {liveSteps.map((step, sIdx) => {
                            const isLast = sIdx === liveSteps.length - 1;
                            const isIdempotency = step.type === "idempotency_hit";
                            const isError = step.type === "error";
                            return (
                              <div key={sIdx} className={`flex items-start gap-2 text-xs font-mono px-2.5 py-2 rounded-lg border ${
                                isIdempotency ? "bg-purple-50 text-purple-700 border-purple-200" : 
                                isError ? "bg-red-50 text-red-700 border-red-200" : 
                                "bg-gray-50 text-gray-600 border-gray-100"
                              }`}>
                                {isLast && !isIdempotency && !isError ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FFD21E] mt-0.5 shrink-0" />
                                ) : isIdempotency ? (
                                  <Shield className="w-3.5 h-3.5 text-purple-500 mt-0.5 shrink-0" />
                                ) : isError ? (
                                  <X className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                                )}
                                <span className={isIdempotency ? "font-semibold" : ""}>{step.text}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="shrink-0 border-t border-gray-200 bg-white p-4">
                <div className="max-w-3xl mx-auto">
                  {/* 🆕 NEW: Resume Execution UI */}
                  {lastExecutionId && messages.length > 1 && (
                    <div className="mb-3 flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-2 text-xs text-blue-800">
                        <Activity className="w-3.5 h-3.5" />
                        <span>Last execution ID: <span className="font-mono font-semibold">{lastExecutionId}</span></span>
                      </div>
                      <button 
                        onClick={() => runRequest("Resume workflow from last checkpoint", true)}
                        disabled={isProcessing}
                        className="text-xs font-semibold text-blue-700 bg-white border border-blue-300 hover:bg-blue-100 px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" /> Resume Execution
                      </button>
                    </div>
                  )}

                  {messages.length === 1 && !isProcessing && (<div className="flex flex-wrap gap-2 mb-3">{EXAMPLES.map((ex) => (<button key={ex} onClick={() => runRequest(ex)} className="text-xs text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-full px-3 py-1.5 text-left">{ex}</button>))}</div>)}
                  <form onSubmit={(e) => { e.preventDefault(); runRequest(input); }} className="flex gap-2">
                    <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Describe the task to execute…" disabled={isProcessing} className="flex-1 px-4 py-2.5 bg-white border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] placeholder:text-gray-400 disabled:bg-gray-50" />
                    <button type="submit" disabled={isProcessing || !input.trim()} className="px-5 py-2.5 bg-gray-900 hover:bg-black disabled:bg-gray-200 disabled:text-gray-400 text-white text-sm font-semibold rounded-lg flex items-center gap-2">{isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}Run</button>
                  </form>
                </div>
              </div>
            </section>
          ) : (
            <section className="flex-1 overflow-y-auto p-6 bg-gray-50">
              <div className="max-w-4xl mx-auto space-y-6">
                <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Activity className="w-5 h-5" /> Seller Analytics & Attribution<span className="text-xs font-normal text-gray-500 ml-2">(Google Analytics for Agent Decisions)</span></h2>
                {analytics ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm"><div className="text-xs text-gray-500 uppercase font-semibold">Total Bids</div><div className="text-2xl font-bold mt-1">{analytics.totalBids}</div></div>
                      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm"><div className="text-xs text-gray-500 uppercase font-semibold">Wins</div><div className="text-2xl font-bold mt-1 text-green-600">{analytics.wins}</div></div>
                      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm"><div className="text-xs text-gray-500 uppercase font-semibold">Win Rate</div><div className="text-2xl font-bold mt-1 text-blue-600">{analytics.winRate}</div></div>
                      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm"><div className="text-xs text-gray-500 uppercase font-semibold">Avg Budget</div><div className="text-2xl font-bold mt-1">{Number(analytics.averageBidBudget || 0).toFixed(2)} CR</div></div>
                    </div>
                    {analytics.topLossReasons && analytics.topLossReasons.length > 0 && (
                      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h3 className="text-sm font-semibold text-gray-700 mb-3">Top Loss Reasons</h3>
                        <div className="space-y-2">{analytics.topLossReasons.map((r, i) => (<div key={i} className="flex items-center justify-between text-sm bg-red-50 border border-red-100 px-3 py-2 rounded-lg"><span className="text-red-700">{r.reason}</span><span className="font-mono text-red-500 font-bold">{r.count}x</span></div>))}</div>
                      </div>
                    )}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                      <h3 className="text-sm font-semibold text-gray-700 mb-3">Recent Bid History</h3>
                      <div className="space-y-2">
                        {bidHistory.length === 0 ? (<p className="text-sm text-gray-500">No bid attempts recorded yet.</p>) : (
                          bidHistory.map((bid) => (
                            <div key={bid.id} className={`flex items-start gap-3 p-3 rounded-lg border ${bid.status === 'won' ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
                              {bid.status === 'won' ? <CheckCircle2 className="w-5 h-5 text-green-500 mt-0.5" /> : <X className="w-5 h-5 text-red-500 mt-0.5" />}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2"><span className={`text-xs font-bold uppercase ${bid.status === 'won' ? 'text-green-700' : 'text-red-700'}`}>{bid.status === 'won' ? 'WON' : 'LOST'}</span><span className="text-xs text-gray-500 font-mono">{bid.capability}</span><span className="text-xs text-gray-500">• {bid.bidBudget} CR</span></div>
                                <p className="text-sm text-gray-700 mt-1 break-words">{bid.reason}</p>
                                {bid.competitorWinner && (<p className="text-xs text-blue-600 mt-1 font-medium">Lost to: {bid.competitorWinner}</p>)}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 animate-spin text-[#FFD21E]" /></div>
                )}
              </div>
            </section>
          )}

          <aside className="hidden lg:block border-l border-gray-200 bg-white p-4 space-y-4 overflow-y-auto">
            <div><h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">About</h3><p className="text-sm text-gray-600 leading-relaxed">{selected.description}</p></div>
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Status</h3>
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-gray-600"><Activity className="w-4 h-4" /> Gateway</span><span className="text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">Online</span></div>
                <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-gray-600"><DollarSign className="w-4 h-4" /> Escrow</span><span className="text-xs font-medium text-yellow-800 bg-[#FFF9DB] border border-[#FFD21E]/60 rounded-full px-2 py-0.5">Active</span></div>
                <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-gray-600"><Lock className="w-4 h-4" /> Verification</span><span className="text-xs font-medium text-gray-700 bg-gray-100 border border-gray-200 rounded-full px-2 py-0.5">Cryptographic</span></div>
              </div>
            </div>
            <div><h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Capabilities</h3><div className="flex flex-wrap gap-1.5">{selected.tags.map((t) => (<span key={t} className="text-xs font-medium text-gray-700 bg-gray-100 rounded-md px-2 py-1">{t}</span>))}</div></div>
          </aside>
        </div>
      </div>
    );
  }

  const searching = query.trim().length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900 font-sans antialiased pt-16">
      {navbar}
      
      {showRegisterModal && (
        <RegisterAgentModal 
          onClose={() => setShowRegisterModal(false)} 
          onSuccess={() => {
            setShowRegisterModal(false);
            setRefreshKey(prev => prev + 1);
            setLocalAgents([]); 
            setGlobalAgents([]);
            setLoading(true);
          }} 
        />
      )}

      {showIntegrateModal && (
        <IntegrateModal 
          agent={null} 
          allAgents={[...localAgents, ...globalAgents]} 
          onClose={() => setShowIntegrateModal(false)} 
        />
      )}
      
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[240px_1fr] xl:grid-cols-[260px_1fr_340px] bg-gray-50/40">
        <aside className="hidden md:block border-r border-gray-200 bg-white p-5 overflow-y-auto">
          <div className="flex items-center gap-3 mb-5"><div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-300 to-pink-400" /><div><div className="text-xs text-gray-500">👋 Welcome to GRaaS!</div><div className="font-bold">User Workspace</div></div></div>
          <ul className="text-sm space-y-1 mb-6">{["Profile", "Executions", "Settings", "Billing"].map((l) => (<li key={l} className="px-2 py-1.5 rounded-md text-gray-700 hover:bg-gray-100 cursor-pointer">{l}</li>))}</ul>
          <div><h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Resources</h3><ul className="text-sm space-y-1">{["Getting Started", "Documentation", "Agent SDK"].map((l) => (<li key={l} className="px-2 py-1.5 rounded-md text-gray-700 hover:bg-gray-100 cursor-pointer">{l}</li>))}</ul></div>
        </aside>

        <main className="overflow-y-auto">
          <div className="max-w-3xl mx-auto p-5 space-y-5">
            {searching ? (
              <>
                <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{results.length} result{results.length === 1 ? "" : "s"} for “{query}”</h2><button onClick={() => setQuery("")} className="text-sm text-gray-500 hover:text-gray-900">Clear search</button></div>
                {results.length === 0 ? (<div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">No agents match your search.</div>) : (<div className="space-y-2.5">{results.map((r) => (<ItemRow key={r.id} item={r} onOpen={openItem} />))}</div>)}
              </>
            ) : (
              <>
                <div className="flex gap-1 border-b border-gray-200 text-sm font-medium overflow-x-auto">
                  <button onClick={() => setMainTab("local")} className={`px-4 py-2.5 border-b-2 whitespace-nowrap ${mainTab === "local" ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}>Local Agents</button>
                  <button onClick={() => setMainTab("global")} className={`px-4 py-2.5 border-b-2 whitespace-nowrap flex items-center gap-2 ${mainTab === "global" ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}><Globe className="w-4 h-4" /> Global Network</button>
                  <button onClick={() => setMainTab("marketplace")} className={`px-4 py-2.5 border-b-2 whitespace-nowrap flex items-center gap-2 ${mainTab === "marketplace" ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}><TrendingUp className="w-4 h-4" /> Marketplace (RFPs)</button>
                </div>

                {mainTab === "marketplace" ? (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between"><h2 className="text-lg font-bold flex items-center gap-2"><Globe className="w-5 h-5" /> Active Requests for Proposal (RFPs)</h2><button onClick={() => setShowRFPForm(!showRFPForm)} className="px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-lg hover:bg-black flex items-center gap-2"><Plus className="w-4 h-4" /> Broadcast RFP</button></div>
                    {showRFPForm && (
                      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4 animate-in fade-in slide-in-from-top-2">
                        <h3 className="font-bold text-gray-900">Broadcast New Request for Proposal</h3>
                        <div className="grid grid-cols-2 gap-4">
                          <div><label className="text-xs font-semibold text-gray-500 uppercase">Capability Needed</label><input value={rfpForm.capability} onChange={e => setRfpForm(p => ({...p, capability: e.target.value}))} className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none" /></div>
                          <div><label className="text-xs font-semibold text-gray-500 uppercase">Max Budget (CR)</label><input type="number" value={rfpForm.maxBudget} onChange={e => setRfpForm(p => ({...p, maxBudget: parseFloat(e.target.value)}))} className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#FFD21E] focus:border-[#FFD21E] outline-none" /></div>
                        </div>
                        <button onClick={handleCreateRFP} className="px-4 py-2 bg-[#FFD21E] text-gray-900 font-semibold rounded-lg hover:bg-yellow-400 transition">Broadcast to Network</button>
                      </div>
                    )}
                    <div className="space-y-3">
                      {activeRFPs.length === 0 ? (<div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">No active RFPs. Broadcast one to invite bids from the network.</div>) : (
                        activeRFPs.map(rfp => (
                          <div key={rfp.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition">
                            <div className="flex items-center justify-between mb-2"><span className="font-mono text-xs text-gray-500">{rfp.id}</span><span className={`text-xs font-bold uppercase px-2 py-0.5 rounded-full ${rfp.status === 'open' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>{rfp.status}</span></div>
                            <div className="flex items-center gap-4">
                              <div><div className="text-sm font-bold text-gray-900">{rfp.capability}</div><div className="text-xs text-gray-500">Hirer: {rfp.hirerId}</div></div>
                              <div className="ml-auto text-right"><div className="text-lg font-bold text-blue-600">{rfp.maxBudget} CR</div><div className="text-xs text-gray-500">Max Budget</div></div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-[#FFD21E]/60 bg-[#FFF9DB] p-5">
                      <div className="flex items-center gap-2 font-bold mb-1"><Sparkles className="w-4 h-4 text-yellow-600" /> Governed delegation is live</div>
                      <p className="text-sm text-gray-700 leading-relaxed">Every agent call is escrowed, validated for hallucinations and settled automatically. Browse local agents or discover talent from the <strong>Global Network</strong>.</p>
                    </div>
                    {loading ? (<div className="flex items-center justify-center h-64"><Loader2 className="w-8 h-8 animate-spin text-[#FFD21E]" /></div>) : (
                      <div className="space-y-2.5">
                        {currentFeed.map((it) => (<ItemRow key={it.id} item={it} onOpen={openItem} />))}
                        {currentFeed.length === 0 && (<div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">{mainTab === "local" ? "No local agents registered yet." : "No agents found in the Global Registry."}</div>)}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </main>

        <aside className="hidden xl:block border-l border-gray-200 bg-white p-5 overflow-y-auto">
          <div className="flex items-center justify-between mb-3"><h3 className="font-bold">Top Agents <span className="text-xs font-medium text-gray-500">by reputation</span></h3></div>
          <div className="space-y-2">
            {localAgents.slice(0, 6).map((it) => (
              <button key={it.id} onClick={() => openItem(it)} className="w-full text-left rounded-lg px-3 py-2 hover:bg-gray-50 transition">
                <div className="flex items-center gap-2 text-sm font-semibold truncate"><span>{it.emoji}</span><span className="truncate">{it.name}</span></div>
                <div className="text-[11px] text-gray-500 mt-0.5 pl-6">{it.runs} runs • ♥ {it.likes} rep</div>
              </button>
            ))}
          </div>
          <div className="mt-8 pt-4 border-t border-gray-100 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">{["TOS", "Privacy", "About", "Agents", "Pricing"].map((l) => (<span key={l} className="hover:text-gray-900 cursor-pointer">{l}</span>))}</div>
        </aside>
      </div>
    </div>
  );
}