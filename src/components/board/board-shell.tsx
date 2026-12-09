"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { IdentityChip } from "@/components/shell/identity-chip";
import { ModeSwitcher } from "@/components/shell/mode-chip";

const TABS = [
  { href: "/board", label: "CONSOLE" },
  { href: "/board/decisions", label: "DECISIONS" },
  { href: "/board/members", label: "SEATS" },
  { href: "/board/research", label: "RESEARCH" },
];

function isActive(pathname: string, href: string) {
  if (href === "/board") return pathname === "/board";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function BoardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="secondary-shell board-shell">
      <header className="rack-header">
        <div className="rack-left">
          <Link href="/board" className="rack-brand" title="Prism Board Console">
            <span className="rack-mark" aria-hidden>
              ▲
            </span>
            <span className="rack-word">PRISM</span>
            <span className="rack-unit">{"// BOARD-CONSOLE"}</span>
          </Link>
          <ModeSwitcher active="board" />
        </div>

        <nav className="rack-center rack-tabs" aria-label="Board sections">
          {TABS.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className={`rack-tab${isActive(pathname, tab.href) ? " is-active" : ""}`}
              aria-current={isActive(pathname, tab.href) ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        <div className="rack-right">
          <IdentityChip />
        </div>
      </header>
      <main className="secondary-shell-main">{children}</main>
    </div>
  );
}
