"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArchitectureBar } from "@/components/shell/architecture-bar";
import { BrandMark } from "@/components/shell/brand-mark";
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
      <header className="brand-bar">
        <div className="brand-bar-left">
          <Link href="/" className="brand-mark-link" title="Prism — back to graph">
            <BrandMark />
            <div className="brand-copy">
              <span className="brand-name">Prism</span>
              {!evalMode ? <span className="brand-tag">{title}</span> : null}
            </div>
          </Link>
          <ModeSwitcher active={evalMode ? "eval" : "lab"} />
        </div>
        <div className="brand-actions">
          <IdentityChip />
        </div>
      </header>
      {evalMode ? null : <ArchitectureBar />}
      <main className="secondary-shell-main">{children}</main>
    </div>
  );
}
