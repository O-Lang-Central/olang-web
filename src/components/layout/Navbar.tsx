"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation"; // 🔥 NEW: Detect current route
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    label: "Platform",
    items: [
      { label: "O-Lang Kernel", href: "/kernel", desc: "Deterministic execution engine" },
      { label: "GRaaS Economy", href: "/graas", desc: "Decentralized agent registry & escrow" },
      { label: "Resolver Hub", href: "/registry", desc: "Pre-built governed tools" },
    ]
  },
  {
    label: "Integrations",
    items: [
      { label: "LangChain Wrapper", href: "/docs/integrations/langchain", desc: "Govern existing pipelines" },
      { label: "CrewAI Middleware", href: "/docs/integrations/crewai", desc: "Add audit trails to swarms" },
      { label: "Python & JS SDKs", href: "/docs/sdks", desc: "Wrap existing logic in 2 lines of code" },
    ]
  },
  {
    label: "Solutions",
    items: [
      { label: "Financial Services", href: "/solutions/finance", desc: "Multilingual banking assistants" },
      { label: "Healthcare & ICU", href: "/solutions/healthcare", desc: "Audit-ready patient workflows" },
      { label: "Government & IoT", href: "/solutions/government", desc: "Tamper-evident citizen services" },
    ]
  },
  { label: "Docs", href: "/docs" },
];

export function Navbar() {
  const pathname = usePathname(); // 🔥 NEW
  const isHomePage = pathname === "/"; // 🔥 NEW
  
  const [scrolled, setScrolled] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setActiveDropdown(null);
    if (activeDropdown) {
      document.addEventListener("click", handleClickOutside);
      return () => document.removeEventListener("click", handleClickOutside);
    }
  }, [activeDropdown]);

  return (
    <nav
      className={cn(
        "fixed top-0 left-0 right-0 z-50 h-16 flex items-center justify-between px-[5%]",
        "border-b transition-all duration-300",
        scrolled
          ? "bg-slate-950/90 backdrop-blur-md border-white/10 shadow-lg"
          : "bg-slate-950/50 backdrop-blur-sm border-white/5"
      )}
    >
      {/* Logo & Home Link Wrapper */}
      <div className="flex items-center gap-4">
        <Link href="/" className="flex items-center gap-2.5 group" onClick={() => setActiveDropdown(null)}>
          <div className="w-[34px] h-[34px] rounded-[9px] overflow-hidden shadow-sm flex-shrink-0 bg-[#FFD21E] flex items-center justify-center">
            <Image
              src="/olang-logo.png"
              alt="O-Lang"
              width={34}
              height={34}
              className="w-full h-full object-cover"
              priority
            />
          </div>
          <span className="font-syne text-[19px] font-extrabold tracking-[-0.4px] text-white">
            O<span className="text-[#FFD21E]">-Lang</span>
          </span>
          <span className="font-mono text-[10px] text-white/60 bg-white/5 border border-white/10 px-[7px] py-[2px] rounded">
            v1.5.0
          </span>
        </Link>

        {/* 🔥 NEW: Conditional Home Link (Only shows when NOT on homepage) */}
        {!isHomePage && (
          <Link 
            href="/" 
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white/70 rounded-lg hover:text-white hover:bg-white/5 transition-all duration-150 border-l border-white/10 pl-4"
            onClick={() => setActiveDropdown(null)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            Home
          </Link>
        )}
      </div>

      {/* Links */}
      <div className="hidden md:flex items-center gap-1">
        {NAV_ITEMS.map((item) => {
          if ("items" in item) {
            const isOpen = activeDropdown === item.label;
            return (
              <div key={item.label} className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDropdown(isOpen ? null : item.label);
                  }}
                  className={cn(
                    "px-3.5 py-1.5 text-sm font-medium rounded-lg transition-all duration-150 flex items-center gap-1.5",
                    isOpen ? "text-white bg-white/10" : "text-white/70 hover:text-white hover:bg-white/5"
                  )}
                >
                  {item.label}
                  <svg className={cn("w-3 h-3 transition-transform duration-200", isOpen && "rotate-180")} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Dropdown Menu */}
                {isOpen && (
                  <div className="absolute top-full left-0 mt-2 w-72 bg-slate-900 border border-white/10 rounded-xl shadow-xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                    <div className="p-2 space-y-1">
                      {item.items?.map((subItem) => (
                        <Link
                          key={subItem.label}
                          href={subItem.href}
                          className="block px-3 py-2.5 rounded-lg hover:bg-white/5 transition-colors group/item"
                          onClick={() => setActiveDropdown(null)}
                        >
                          <div className="text-sm font-semibold text-white group-hover/item:text-[#FFD21E] transition-colors">
                            {subItem.label}
                          </div>
                          <div className="text-xs text-white/50 mt-0.5">
                            {subItem.desc}
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          }
          return (
            <Link
              key={item.label}
              href={item.href}
              className="px-3.5 py-1.5 text-sm font-medium text-white/70 rounded-lg hover:text-white hover:bg-white/5 transition-all duration-150"
              onClick={() => setActiveDropdown(null)}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* CTAs */}
      <div className="flex items-center gap-2.5">
        <Link
          href="https://github.com/O-Lang-Central"
          target="_blank"
          rel="noreferrer"
          className="hidden sm:inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-semibold text-white/80 border border-white/15 rounded-lg hover:text-white hover:border-white/30 hover:bg-white/5 transition-all"
          onClick={() => setActiveDropdown(null)}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="w-[14px] h-[14px]">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
          </svg>
          GitHub
        </Link>
        <Link
          href="/graas"
          className="inline-flex items-center gap-2 px-4 py-1.5 text-sm font-bold text-gray-900 bg-[#FFD21E] rounded-lg shadow-sm hover:bg-[#E6B800] hover:-translate-y-px transition-all"
          onClick={() => setActiveDropdown(null)}
        >
          Explore the Economy
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </Link>
      </div>
    </nav>
  );
}