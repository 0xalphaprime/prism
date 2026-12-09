"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { RunBar } from "@/components/run/run-bar";
import { ArchitectureBar } from "@/components/shell/architecture-bar";
import { ModeSwitcher } from "@/components/shell/mode-chip";
import { TalkBar } from "@/components/talk/talk-bar";

export function LabShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <header className="rack-header">
        <div className="rack-left">
          <Link href="/" className="rack-brand" title="Prism — optical instrument workbench">
            <span className="rack-mark" aria-hidden>
              ▲
            </span>
            <span className="rack-word">PRISM</span>
            <span className="rack-unit">{"// BENCH-01"}</span>
          </Link>
          <ModeSwitcher active="lab" />
        </div>
        <ArchitectureBar />
      </header>

      <div className="workspace">{children}</div>

      <footer className="bottom-chrome">
        <TalkBar />
        <RunBar />
      </footer>
    </div>
  );
}
