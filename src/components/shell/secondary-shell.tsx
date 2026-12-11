"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArchitectureBar } from "@/components/shell/architecture-bar";
import { IdentityChip } from "@/components/shell/identity-chip";
import { ModeSwitcher } from "@/components/shell/mode-chip";

type SecondaryShellProps = {
  title: string;
  children: ReactNode;
};

export function SecondaryShell({ title, children }: SecondaryShellProps) {
  const pathname = usePathname();
  const evalMode = pathname === "/eval" || pathname.startsWith("/eval/");

  return (
    <div className={`secondary-shell${evalMode ? " is-eval-mode" : ""}`}>
      <header className="rack-header">
        <div className="rack-left">
          <Link href="/" className="rack-brand" title="Prism — back to workbench">
            <span className="rack-mark" aria-hidden>
              ▲
            </span>
            <span className="rack-word">PRISM</span>
            <span className="rack-unit">
              {evalMode ? "// EVAL-BENCH" : `// ${title.toUpperCase()}`}
            </span>
          </Link>
          <ModeSwitcher active={evalMode ? "eval" : "lab"} />
        </div>

        {evalMode ? (
          <>
            <div className="rack-center">
              <span className="rack-unit">
                CALIBRATED MULTI-ARCHITECTURE COMPARATOR · BLIND PAIRWISE
              </span>
            </div>
            <div className="rack-right">
              <IdentityChip />
            </div>
          </>
        ) : (
          <ArchitectureBar />
        )}
      </header>
      <main className="secondary-shell-main">{children}</main>
    </div>
  );
}
