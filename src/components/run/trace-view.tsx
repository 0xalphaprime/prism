"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CopyButton } from "@/components/run/copy-button";
import { TraceCellView, type TraceDensity } from "@/components/run/trace-cell";
import { TraceSpineView } from "@/components/run/trace-spine";
import {
  attributionToJson,
  buildAttribution,
  buildLiveTrace,
  buildTrace,
  slugForTrace,
  traceToCausalJsonl,
  traceToJsonl,
  traceToPlain,
} from "@/lib/trace";
import { useGraphStore } from "@/store/graph-store";

function formatWhen(ts: number) {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TraceView() {
  const architectures = useGraphStore((s) => s.architectures);
  const activeId = useGraphStore((s) => s.activeId);
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const selectedRunId = useGraphStore((s) => s.selectedRunId);
  const activeRunId = useGraphStore((s) => s.activeRunId);
  const selectRun = useGraphStore((s) => s.selectRun);
  const lastTalkMutation = useGraphStore((s) => s.lastTalkMutation);
  const [density, setDensity] = useState<TraceDensity>("scan");
  const exportRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && exportRef.current) exportRef.current.open = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        exportRef.current?.open &&
        !exportRef.current.contains(e.target as Node)
      ) {
        exportRef.current.open = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const active = useMemo(
    () => architectures.find((a) => a.id === activeId) ?? architectures[0],
    [architectures, activeId],
  );

  const selected =
    active?.runs.find((r) => r.id === selectedRunId) ?? active?.runs[0] ?? null;

  const live = !selected || selected.id === activeRunId;

  const trace = useMemo(() => {
    if (!active) return null;
    return live
      ? buildLiveTrace(active, selected, nodes, edges)
      : buildTrace(active, selected);
  }, [active, live, selected, nodes, edges]);

  const kpis = useMemo(() => {
    if (!trace) return null;
    let done = 0;
    let totalMs = 0;
    let tokIn = 0;
    let tokOut = 0;
    let cost = 0;
    let isoChecked = 0;
    let isoFail = 0;
    for (const c of trace.cells) {
      if (c.status === "done") done += 1;
      if (c.metrics?.latencyMs) totalMs += c.metrics.latencyMs;
      if (c.metrics?.tokensIn) tokIn += c.metrics.tokensIn;
      if (c.metrics?.tokensOut) tokOut += c.metrics.tokensOut;
      if (c.metrics?.costUsd) cost += c.metrics.costUsd;
      if (c.isolation) {
        isoChecked += 1;
        if (!c.isolation.ok) isoFail += 1;
      }
    }
    return {
      done,
      total: trace.cells.length,
      latency:
        totalMs <= 0
          ? "—"
          : totalMs >= 1000
            ? `${(totalMs / 1000).toFixed(2)}s`
            : `${Math.round(totalMs)}ms`,
      tokens: tokIn + tokOut > 0 ? `${(tokIn + tokOut).toLocaleString()}` : "—",
      cost: cost > 0 ? `$${cost.toFixed(4)}` : "$0.0000",
      isolation:
        isoFail > 0
          ? `${isoFail} LEAK`
          : isoChecked > 0
            ? "100% PASS"
            : "STANDBY",
      isoFail,
      isoChecked,
    };
  }, [trace]);

  if (!active || !trace || !kpis) return null;

  const slug = slugForTrace(active.name);
  const report = traceToPlain(trace);
  const attribution = buildAttribution(trace);
  const attributionJson = attributionToJson(attribution);
  const causal = traceToCausalJsonl(trace);

  return (
    <div className="trace-layout">
      <aside className="trace-rail">
        <div className="trace-rail-block">
          <p className="sheet-kicker">RUN HISTORY</p>
          <h2>Signal Trace</h2>
          <ul className="trace-run-list">
            {active.runs.length === 0 ? (
              <li className="runs-empty">No runs yet — press ▶ RUN ALL or ⏭ STEP.</li>
            ) : (
              active.runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    className={`runs-item ${selected?.id === run.id ? "is-active" : ""}`}
                    onClick={() => selectRun(run.id)}
                  >
                    <span className="runs-item-title">
                      {run.pathwayLabel ?? active.name}
                    </span>
                    <span className="runs-item-meta">
                      {run.status.toUpperCase()} · {formatWhen(run.startedAt)}
                    </span>
                    <span className="runs-item-prompt">
                      {run.prompt.trim() || "(empty prompt)"}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>

        <TraceSpineView spine={trace.spine} />
      </aside>

      <section className="trace-main">
        <header className="trace-main-header">
          <div>
            <p className="sheet-kicker">
              {live ? "LIVE CAPTURE" : "SNAPSHOT"} · {trace.status.toUpperCase()}
              {trace.graphFingerprint
                ? ` · SIG ${trace.graphFingerprint}`
                : ""}
              {trace.parentRunId ? ` · PARENT ${trace.parentRunId}` : ""}
            </p>
            <h1>{active.name}</h1>
            <p className="sheet-help">
              {trace.prompt.trim() || "No run intent — configure on PROMPT."}
            </p>
            {lastTalkMutation?.summary ? (
              <p className="trace-live-note">{lastTalkMutation.summary}</p>
            ) : null}
          </div>
          <div className="trace-main-actions">
            <div className="trace-density" role="group" aria-label="Trace density">
              <button
                type="button"
                className={`btn ${density === "scan" ? "btn-accent" : ""}`}
                onClick={() => setDensity("scan")}
              >
                SCAN
              </button>
              <button
                type="button"
                className={`btn ${density === "engineer" ? "btn-accent" : ""}`}
                onClick={() => setDensity("engineer")}
              >
                ENGINEER
              </button>
            </div>
            <CopyButton
              label="COPY REPORT"
              text={report}
              className="btn btn-primary"
              title="Copy the human report"
            />
            <details ref={exportRef} className="trace-export">
              <summary className="btn">EXPORT</summary>
              <div className="trace-export-menu">
                <CopyButton
                  label="Copy agent pack"
                  text={attributionJson}
                  title="Copy prism.attribution JSON for another agent"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.trace.json`,
                      JSON.stringify(trace, null, 2),
                      "application/json",
                    )
                  }
                >
                  Download JSON
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.trace.jsonl`,
                      traceToJsonl(trace),
                      "application/x-ndjson",
                    )
                  }
                >
                  Download JSONL
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.attribution.json`,
                      attributionJson,
                      "application/json",
                    )
                  }
                >
                  Download agent pack
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.causal.jsonl`,
                      causal || "\n",
                      "application/x-ndjson",
                    )
                  }
                >
                  Download causal JSONL
                </button>
              </div>
            </details>
            <Link href="/" className="btn">
              CANVAS
            </Link>
          </div>
        </header>

        {/* Top LCD KPI Telemetry Strip */}
        <div className="trace-kpi-strip" aria-label="Trace telemetry summary">
          <div className="trace-kpi">
            <span className="trace-kpi-k">CHANNELS</span>
            <span className="trace-kpi-v">
              {kpis.done}/{kpis.total}
            </span>
          </div>
          <div className="trace-kpi">
            <span className="trace-kpi-k">TOTAL LATENCY</span>
            <span className="trace-kpi-v is-green">{kpis.latency}</span>
          </div>
          <div className="trace-kpi">
            <span className="trace-kpi-k">TOKENS</span>
            <span className="trace-kpi-v">{kpis.tokens}</span>
          </div>
          <div className="trace-kpi">
            <span className="trace-kpi-k">EST COST</span>
            <span className="trace-kpi-v is-gold">{kpis.cost}</span>
          </div>
          <div className="trace-kpi">
            <span className="trace-kpi-k">ISOLATION</span>
            <span
              className={`trace-kpi-v${
                kpis.isoFail > 0
                  ? " is-orange"
                  : kpis.isoChecked > 0
                    ? " is-green"
                    : ""
              }`}
            >
              {kpis.isolation}
            </span>
          </div>
        </div>

        <div className="trace-cells">
          {trace.cells.length === 0 ? (
            <p className="runs-empty">No executable modules on this graph.</p>
          ) : (
            trace.cells.map((cell, index) => (
              <TraceCellView
                key={cell.nodeId}
                index={index}
                cell={cell}
                density={density}
                isFinal={
                  cell.kind === "merge" && index === trace.cells.length - 1
                }
              />
            ))
          )}
        </div>
        {trace.cells.length > 0 ? (
          <div className="trace-main-actions trace-copy-footer">
            <CopyButton
              label="COPY FULL REPORT"
              text={report}
              className="btn btn-accent"
              title="Copy the human report"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
