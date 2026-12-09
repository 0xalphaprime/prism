import Link from "next/link";

export type PrismMode = "lab" | "eval" | "board";

const MODES: Array<{ id: PrismMode; label: string; href: string; title: string }> = [
  { id: "lab", label: "Lab", href: "/", title: "Agent graph workbench" },
  { id: "eval", label: "Eval", href: "/eval", title: "Architecture evaluation harness" },
  { id: "board", label: "Board", href: "/board", title: "Personal board deliberation room" },
];

export function ModeSwitcher({ active }: { active: PrismMode }) {
  return (
    <nav className="mode-switcher" aria-label="Workspace mode">
      {MODES.map((m) => {
        const isCurrent = m.id === active;
        return (
          <Link
            key={m.id}
            href={m.href}
            className={`mode-seg mode-${m.id}${isCurrent ? " is-active" : ""}`}
            aria-current={isCurrent ? "page" : undefined}
            title={m.title}
          >
            <span className="mode-seg-pip" aria-hidden />
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
