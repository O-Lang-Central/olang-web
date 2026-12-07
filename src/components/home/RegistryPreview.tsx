"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";

const RESOLVERS = [
  {
    name: "@filybee/fraud-model",
    scope: "finance",
    description: "Proprietary ML model for real-time transaction fraud detection with cryptographic audit trails.",
    tags: ["ml", "fraud", "python"],
    version: "2.1.0",
    verified: true,
    status: "active",
    bgColor: "#f59e0b",
    color: "#fbbf24",
    initials: "FM",
  },
  {
    name: "@o-lang/kyc-check",
    scope: "finance",
    description: "KYC verification resolver with PII auto-redaction and NDPR compliance built-in.",
    tags: ["kyc", "compliance", "pii"],
    version: "1.4.2",
    verified: true,
    status: "active",
    bgColor: "#10b981",
    color: "#34d399",
    initials: "KYC",
  },
  {
    name: "@o-lang/triage-agent",
    scope: "health",
    description: "Patient triage agent that assesses symptoms and routes to appropriate care teams.",
    tags: ["healthcare", "triage", "hipaa"],
    version: "1.2.0",
    verified: true,
    status: "active",
    bgColor: "#ef4444",
    color: "#f87171",
    initials: "TA",
  },
  {
    name: "@gov/immigration-agent",
    scope: "legal",
    description: "Cross-agency identity verification with cryptographic audit logs for government compliance.",
    tags: ["government", "identity", "audit"],
    version: "1.0.3",
    verified: true,
    status: "active",
    bgColor: "#3b82f6",
    color: "#60a5fa",
    initials: "IA",
  },
  {
    name: "@o-lang/edge-sensor-agent",
    scope: "iot",
    description: "IoT edge agent for real-time sensor data validation and tamper-evident logging.",
    tags: ["iot", "sensors", "edge"],
    version: "0.9.1",
    verified: true,
    status: "active",
    bgColor: "#8b5cf6",
    color: "#a78bfa",
    initials: "ES",
  },
  {
    name: "@o-lang/llm-router",
    scope: "llm",
    description: "Provider-agnostic LLM router that switches between OpenAI, Claude, and local models without rewrites.",
    tags: ["llm", "router", "portable"],
    version: "1.5.0",
    verified: true,
    status: "active",
    bgColor: "#06b6d4",
    color: "#22d3ee",
    initials: "LR",
  },
  {
    name: "@filybee/kyc-check",
    scope: "finance",
    description: "Filybee's proprietary KYC resolver with Yoruba/Hausa language support and PII redaction.",
    tags: ["kyc", "multilingual", "africa"],
    version: "1.8.0",
    verified: true,
    status: "active",
    bgColor: "#f59e0b",
    color: "#fbbf24",
    initials: "FK",
  },
  {
    name: "@o-lang/icu-admission",
    scope: "health",
    description: "ICU bed assignment and clinical handoff agent with team scope enforcement.",
    tags: ["healthcare", "icu", "workflow"],
    version: "1.1.0",
    verified: true,
    status: "active",
    bgColor: "#ef4444",
    color: "#f87171",
    initials: "ICU",
  },
  {
    name: "@gov/revenue-agent",
    scope: "legal",
    description: "Tax status verification agent with cross-agency data siloing and cryptographic proof.",
    tags: ["government", "tax", "compliance"],
    version: "1.0.1",
    verified: true,
    status: "active",
    bgColor: "#3b82f6",
    color: "#60a5fa",
    initials: "RA",
  },
];

const FILTERS = [
  { label: "All", value: "all" },
  { label: "Finance", value: "finance" },
  { label: "Healthcare", value: "health" },
  { label: "Legal", value: "legal" },
  { label: "IoT", value: "iot" },
  { label: "LLM", value: "llm" },
];

export function RegistryPreview() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const visible = RESOLVERS.filter((r) => {
    const matchFilter = filter === "all" || r.scope === filter;
    const q = query.toLowerCase();
    const matchQuery =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.tags.some((t) => t.includes(q));
    return matchFilter && matchQuery;
  });

  return (
    <section className="py-24 px-[5%] bg-slate-950 border-t border-white/[0.05]" id="registry">
      <div className="max-w-[1160px] mx-auto">
        {/* Section Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-16"
        >
          <p className="font-mono text-[11px] text-blue-muted uppercase tracking-[0.4px] mb-4">
            Tool Registry
          </p>
          <h2 className="font-syne text-[clamp(28px,4vw,48px)] font-extrabold tracking-[-1.5px] text-white mb-4 leading-[1.1]">
            Discover and publish<br />governed tools
          </h2>
          <p className="text-[16px] text-white/70 max-w-[680px] mx-auto leading-relaxed">
            Every tool in the registry is schema-validated, version-pinned, and cryptographically signed. 
            Drop it into any workflow with a single import.
          </p>
        </motion.div>

        {/* Search + filters */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.45 }}
          className="flex flex-wrap items-end justify-between gap-4 mt-8 mb-6"
        >
          <div className="flex items-center gap-2.5 bg-white/[0.03] border border-white/10 rounded-[10px] px-4 py-2.5 w-[320px] max-w-full">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4 text-white/50 flex-shrink-0">
              <circle cx="9" cy="9" r="6" />
              <path d="M15 15l4 4" />
            </svg>
            <input
              type="text"
              placeholder="Search tools…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="border-none outline-none bg-transparent text-[14px] text-white placeholder:text-white/40 flex-1 font-sans"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold border transition-all ${
                  filter === f.value
                    ? "bg-blue-500/20 border-blue-muted/40 text-blue-muted"
                    : "bg-white/[0.03] text-white/70 border-white/10 hover:border-white/30 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((r, i) => (
            <motion.div
              key={r.name}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.05 }}
              className="bg-slate-900/50 border border-white/10 rounded-2xl p-5 hover:border-white/20 hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              {/* Header */}
              <div className="flex items-center gap-2.5 mb-3">
                <div
                  className="w-9 h-9 rounded-[9px] flex items-center justify-center text-white font-syne text-[13px] font-extrabold flex-shrink-0"
                  style={{ background: `linear-gradient(135deg, ${r.bgColor}, ${r.color})` }}
                >
                  {r.initials}
                </div>
                <div>
                  <p className="font-mono text-[13px] font-medium text-white leading-tight">{r.name}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[11px] text-white/50">{r.scope}</span>
                    {r.status === "planned" && (
                      <span className="flex items-center gap-1 text-[10.5px] text-amber-400 font-medium font-mono">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" />
                        planned
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Description */}
              <p className="text-[13px] text-white/70 leading-[1.55] mb-3.5">{r.description}</p>

              {/* Footer */}
              <div className="flex items-center gap-2 flex-wrap">
                {r.tags.map((t) => (
                  <span key={t} className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-white/[0.05] text-white/60 border border-white/10">
                    {t}
                  </span>
                ))}
                <span className="font-mono text-[10.5px] text-white/50 ml-auto">v{r.version}</span>
                {r.verified && r.status !== "planned" && (
                  <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
                      <path d="M2 6l3 3 5-5" />
                    </svg>
                    verified
                  </span>
                )}
              </div>
            </motion.div>
          ))}
        </div>

        {/* View all */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mt-9"
        >
          <Link
            href="/registry"
            className="inline-flex items-center gap-2.5 px-7 py-3 text-[15px] font-semibold text-white bg-white/[0.03] border border-white/15 rounded-[10px] hover:bg-white/10 hover:border-white/25 hover:-translate-y-0.5 transition-all"
          >
            Browse full tool registry
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4">
              <path d="M4 10h12M10 4l6 6-6 6" />
            </svg>
          </Link>
        </motion.div>
      </div>
    </section>
  );
}