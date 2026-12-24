import Link from "next/link";

export type PrismMode = "lab" | "eval" | "board" | "swarm";

const MODES: Array<{
  id: PrismMode;
  num: string;
  label: string;
  href: string;
  title: string;
}> = [
  { id: "lab", num: "01", label: "LAB", href: "/", title: "Agent graph workbench" },
  {
    id: "eval",
    num: "02",
    label: "EVAL",
    href: "/eval",
    title: "Architecture evaluation bench",
  },
  {
    id: "board",
    num: "03",
    label: "BOARD",
    href: "/board",
    title: "Personal board deliberation console",
  },
  {
    id: "swarm",
    num: "04",
    label: "SWARM",
    href: "/swarm",
    title: "Build and review a project with a team",
  },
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
            {m.num} {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
