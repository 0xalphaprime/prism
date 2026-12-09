"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/shell/brand-mark";
import { ModeSwitcher } from "@/components/shell/mode-chip";

const TABS = [
  { href: "/board", label: "Board" },
  { href: "/board/decisions", label: "Decisions" },
  { href: "/board/members", label: "Members" },
  { href: "/board/research", label: "Research desk" },
];

function isActive(pathname: string, href: string) {
  if (href === "/board") return pathname === "/board";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function BoardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="secondary-shell board-shell">
      <header className="brand-bar">
        <div className="brand-bar-left">
          <Link href="/board" className="brand-mark-link" title="Prism Board">
            <BrandMark />
            <div className="brand-copy">
              <span className="brand-name">Prism</span>
            </div>
          </Link>
          <ModeSwitcher active="board" />
        </div>
        <nav className="board-tabs" aria-label="Board sections">
          {TABS.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className={`board-tab${isActive(pathname, tab.href) ? " is-active" : ""}`}
              aria-current={isActive(pathname, tab.href) ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="secondary-shell-main">{children}</main>
    </div>
  );
}
