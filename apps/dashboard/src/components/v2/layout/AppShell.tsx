"use client";

import { ReactNode, useState, useEffect, useCallback } from "react";
import { Sidebar } from "./Sidebar";
import { TrialBanner } from "@/components/v2/billing/TrialBanner";

const STORAGE_KEY = "sidebar_collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "true");
    } catch {}
  }, []);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(STORAGE_KEY, String(next)); } catch {}
      return next;
    });
  }, []);

  // "[" toggles the desktop sidebar — ignored while typing in a field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      toggle();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return (
    <div className="flex min-h-screen w-full bg-[#F7F5F0] text-[#0B1F14] antialiased">
      <Sidebar collapsed={collapsed} onToggle={toggle} />

      {/* No overflow on <main>: the page body scrolls, so position:sticky
          inside pages (filter bars, action bars) sticks to the viewport. */}
      <main className="min-w-0 flex-1 pt-14 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pt-0 lg:pb-0">
        {/* <TrialBanner /> */}
        {children}
      </main>
    </div>
  );
}

//#0BA3