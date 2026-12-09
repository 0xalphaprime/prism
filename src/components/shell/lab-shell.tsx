"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { RunBar } from "@/components/run/run-bar";
import { ArchitectureBar } from "@/components/shell/architecture-bar";
import { BrandMark } from "@/components/shell/brand-mark";
import { IdentityChip } from "@/components/shell/identity-chip";
import { ModeSwitcher } from "@/components/shell/mode-chip";
import { TalkBar } from "@/components/talk/talk-bar";

export function LabShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <header className="brand-bar">
        <div className="brand-bar-left">
          <Link href="/" className="brand-mark-link" title="Prism — agent graph workbench">
            <BrandMark />
            <div className="brand-copy">
              <span className="brand-name">Prism</span>
            </div>
          </Link>
          <ModeSwitcher active="lab" />
        </div>
        <div className="brand-actions">
          <IdentityChip />
        </div>
      </header>

      <ArchitectureBar />

      <div className="workspace">{children}</div>

      <footer className="bottom-chrome">
        <div className="bottom-dock">
          <TalkBar />
          <RunBar />
        </div>
      </footer>
    </div>
  );
}
