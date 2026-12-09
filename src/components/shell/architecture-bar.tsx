"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { IdentityChip } from "@/components/shell/identity-chip";
import { connectionStatus } from "@/lib/connections";
import type { StudentLabSeed } from "@/lib/student-lab";
import { TEMPLATES } from "@/lib/templates";
import { useGraphStore } from "@/store/graph-store";

export function ArchitectureBar() {
  const pathname = usePathname();
  const hydrate = useGraphStore((s) => s.hydrate);
  const hydrated = useGraphStore((s) => s.hydrated);
  const dirty = useGraphStore((s) => s.dirty);
  const architectures = useGraphStore((s) => s.architectures);
  const activeId = useGraphStore((s) => s.activeId);
  const selectArchitecture = useGraphStore((s) => s.selectArchitecture);
  const cycleArchitecture = useGraphStore((s) => s.cycleArchitecture);
  const renameArchitecture = useGraphStore((s) => s.renameArchitecture);
  const saveArchitecture = useGraphStore((s) => s.saveArchitecture);
  const saveArchitectureAs = useGraphStore((s) => s.saveArchitectureAs);
  const createArchitecture = useGraphStore((s) => s.createArchitecture);
  const createFromTemplate = useGraphStore((s) => s.createFromTemplate);
  const duplicateArchitecture = useGraphStore((s) => s.duplicateArchitecture);
  const deleteArchitecture = useGraphStore((s) => s.deleteArchitecture);
  const exportActiveArchitecture = useGraphStore((s) => s.exportActiveArchitecture);
  const importArchitectureJson = useGraphStore((s) => s.importArchitectureJson);
  const setArchitectureMeta = useGraphStore((s) => s.setArchitectureMeta);
  const openStudentTeachers = useGraphStore((s) => s.openStudentTeachers);
  const applyLabSeed = useGraphStore((s) => s.applyLabSeed);
  const fileRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDetailsElement>(null);
  const infoRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    const empty = useGraphStore.getState().nodes.length === 0;
    let skip = false;
    try {
      skip = sessionStorage.getItem("prism-opened-student-lab-v2") === "1";
    } catch {
      skip = false;
    }
    if (skip && !empty) return;
    try {
      sessionStorage.setItem("prism-opened-student-lab-v2", "1");
    } catch {
      // still open this mount
    }
    openStudentTeachers();
  }, [hydrated, openStudentTeachers]);

  useEffect(() => {
    if (!hydrated) return;
    let tries = 0;
    let timer = 0;
    let cancelled = false;

    const pull = async () => {
      try {
        const res = await fetch("/api/lab/run-student");
        if (!res.ok) return false;
        const seed = (await res.json()) as StudentLabSeed;
        if (!seed?.id || cancelled) return false;
        applyLabSeed(seed);
        return true;
      } catch {
        return false;
      }
    };

    void pull().then((hit) => {
      if (hit || cancelled) return;
      timer = window.setInterval(() => {
        tries += 1;
        void pull().then((ok) => {
          if (ok || tries >= 48) window.clearInterval(timer);
        });
      }, 5000);
    });

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [hydrated, applyLabSeed]);

  useEffect(() => {
    if (!hydrated || !dirty) return;
    const timer = window.setTimeout(() => {
      saveArchitecture();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [hydrated, dirty, architectures, saveArchitecture]);

  const active = useMemo(
    () => architectures.find((a) => a.id === activeId) ?? architectures[0],
    [architectures, activeId],
  );

  const providerLeds = useMemo(() => {
    const conns = active?.connections ?? [];
    const statusOf = (providerId: string) => {
      const conn = conns.find(
        (c) => c.kind === "provider" && c.config?.providerId === providerId,
      );
      return conn ? connectionStatus(conn) : "disconnected";
    };
    return [
      { code: "GEM", id: "google", status: statusOf("google") },
      { code: "CLD", id: "anthropic", status: statusOf("anthropic") },
      { code: "OLL", id: "ollama", status: statusOf("ollama") },
    ];
  }, [active]);

  const closeMore = () => {
    if (moreRef.current) moreRef.current.open = false;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (moreRef.current) moreRef.current.open = false;
        if (infoRef.current) infoRef.current.open = false;
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (moreRef.current?.open && !moreRef.current.contains(target)) {
        moreRef.current.open = false;
      }
      if (infoRef.current?.open && !infoRef.current.contains(target)) {
        infoRef.current.open = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  if (!active) return null;

  const isRoute = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <div className="rack-center">
        <div className="patch-picker">
          <span className="patch-picker-k">PATCH</span>
          <button
            type="button"
            className="btn-icon"
            onClick={() => cycleArchitecture(-1)}
            title="Previous architecture"
            disabled={architectures.length < 2}
          >
            ‹
          </button>
          <select
            className="patch-select"
            value={active.id}
            onChange={(e) => selectArchitecture(e.target.value)}
            aria-label="Architecture"
            title="Switch architecture"
          >
            {architectures.map((arch) => (
              <option key={arch.id} value={arch.id}>
                {arch.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-icon"
            onClick={() => cycleArchitecture(1)}
            title="Next architecture"
            disabled={architectures.length < 2}
          >
            ›
          </button>
        </div>

        {dirty ? <span className="architecture-dirty">SYNC…</span> : null}

        <nav className="rack-tabs" aria-label="Architecture views">
          <Link href="/" className={`rack-tab${isRoute("/") ? " is-active" : ""}`}>
            CANVAS
          </Link>
          <Link
            href="/prompt"
            className={`rack-tab${isRoute("/prompt") ? " is-active" : ""}`}
          >
            PROMPT
          </Link>
          <Link
            href="/context"
            className={`rack-tab${isRoute("/context") ? " is-active" : ""}`}
          >
            CONTEXT
          </Link>
          <Link
            href="/trace"
            className={`rack-tab${isRoute("/trace") ? " is-active" : ""}`}
          >
            TRACE:{active.runs.length}
          </Link>
          <Link
            href="/connections"
            className={`rack-tab${isRoute("/connections") ? " is-active" : ""}`}
          >
            CONN
          </Link>
        </nav>
      </div>

      <div className="rack-right">
        <Link
          href="/connections"
          className="provider-led-strip"
          title="Provider status — open Connections"
        >
          {providerLeds.map((p) => {
            const tone =
              p.status === "connected"
                ? "is-green"
                : p.status === "error"
                  ? "is-red"
                  : "is-gold";
            return (
              <span key={p.id} className="provider-led-item">
                <span className={`hw-led ${tone}`} aria-hidden />
                {p.code}
              </span>
            );
          })}
        </Link>

        <Link
          href="/build"
          className={`btn btn-sm${isRoute("/build") ? " btn-accent" : ""}`}
          title="Describe an archetype — Builder emits the graph"
        >
          + NEW
        </Link>

        <details
          ref={infoRef}
          className="architecture-more"
          onToggle={() => {
            if (infoRef.current?.open && moreRef.current) {
              moreRef.current.open = false;
            }
          }}
        >
          <summary className="btn btn-sm btn-ghost" title="Architecture metadata">
            INFO
          </summary>
          <div className="architecture-more-menu architecture-info-popover">
            <label className="field">
              <span>Description</span>
              <input
                className="architecture-desc"
                value={active.description}
                onChange={(e) => setArchitectureMeta({ description: e.target.value })}
                placeholder="Short description for this pathway"
                aria-label="Architecture description"
              />
            </label>
            <label className="field">
              <span>Tags</span>
              <input
                className="architecture-tags"
                value={active.tags.join(", ")}
                onChange={(e) =>
                  setArchitectureMeta({
                    tags: e.target.value
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="moa, debate…"
                aria-label="Architecture tags"
              />
            </label>
            <span className="architecture-owner" title="Owner (local identity)">
              OWNER // {active.owner.name}
            </span>
          </div>
        </details>

        <details
          ref={moreRef}
          className="architecture-more"
          onToggle={() => {
            if (moreRef.current?.open && infoRef.current) {
              infoRef.current.open = false;
            }
          }}
        >
          <summary className="btn btn-sm">MORE</summary>
          <div className="architecture-more-menu">
            <Link href="/context/prefs" className="btn" onClick={closeMore}>
              Context prefs
            </Link>
            <select
              className="patch-select"
              defaultValue=""
              onChange={(e) => {
                const id = e.target.value;
                if (id) createFromTemplate(id);
                e.target.value = "";
                closeMore();
              }}
              aria-label="New from template"
            >
              <option value="" disabled>
                Template…
              </option>
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const name = window.prompt("Rename architecture:", active.name);
                if (name !== null) renameArchitecture(name.trim() || active.name);
                closeMore();
              }}
            >
              Rename
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                saveArchitecture();
                closeMore();
              }}
            >
              Save
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const name = window.prompt(
                  "Save architecture as:",
                  `${active.name} copy`,
                );
                if (name) saveArchitectureAs(name);
                closeMore();
              }}
            >
              Save as
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const name = window.prompt(
                  "Blank starter name:",
                  `Architecture ${architectures.length + 1}`,
                );
                if (name !== null) createArchitecture(name || undefined);
                closeMore();
              }}
            >
              Blank starter
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                duplicateArchitecture();
                closeMore();
              }}
            >
              Duplicate
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const json = exportActiveArchitecture();
                if (!json) return;
                const blob = new Blob([json], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${active.name.replace(/\s+/g, "-").toLowerCase()}.prism.json`;
                a.click();
                URL.revokeObjectURL(url);
                closeMore();
              }}
            >
              Export
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                closeMore();
                fileRef.current?.click();
              }}
            >
              Import
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (
                  window.confirm(
                    `Delete architecture “${active.name}”? This cannot be undone.`,
                  )
                ) {
                  deleteArchitecture();
                }
                closeMore();
              }}
            >
              Delete
            </button>
          </div>
        </details>

        <IdentityChip />

        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            const text = await file.text();
            importArchitectureJson(text);
          }}
        />
      </div>
    </>
  );
}
