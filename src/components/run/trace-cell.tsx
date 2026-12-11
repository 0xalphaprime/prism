"use client";

import Link from "next/link";
import { useState } from "react";
import { Prose } from "@/components/board/prose";
import { CopyButton } from "@/components/run/copy-button";
import { modelLabel } from "@/lib/providers";
import {
  cellToPlain,
  isLengthClip,
  traceCellDomId,
  type TraceCell,
} from "@/lib/trace";

export type TraceDensity = "scan" | "engineer";

function metricsLine(cell: TraceCell) {
  const m = cell.metrics;
  if (!m) return "—";
  const parts: string[] = [];
  if (m.latencyMs != null) parts.push(`${m.latencyMs}ms`);
  if (m.tokensIn != null || m.tokensOut != null) {
    parts.push(`${m.tokensIn ?? 0}→${m.tokensOut ?? 0} tok`);
  }
  if (m.costUsd != null) parts.push(`$${m.costUsd.toFixed(4)}`);
  const line = parts.join(" · ") || "—";
  if (cell.reasoning?.trim() && (m.tokensOut ?? 0) > 0) {
    return `${line} · +THINK`;
  }
  return line;
}

function modelLine(cell: TraceCell) {
  const requested = cell.model ? modelLabel(String(cell.model)) : "";
  const served = cell.servedModel?.trim();
  if (served && requested && served !== requested && !requested.includes(served)) {
    return `${requested} → ${served}`;
  }
  return served || requested || "";
}

export function TraceCellView({
  cell,
  index,
  density,
  isFinal,
}: {
  cell: TraceCell;
  index: number;
  density: TraceDensity;
  isFinal?: boolean;
}) {
  const [override, setOverride] = useState<{
    density: TraceDensity;
    open: boolean;
  } | null>(null);
  const [rawMode, setRawMode] = useState(false);

  const open =
    override && override.density === density
      ? override.open
      : density === "engineer";

  const waiting = cell.status === "idle" || cell.status === "ready";
  const hasOutput = Boolean(cell.output?.trim());
  const body =
    cell.status === "running"
      ? "Running…"
      : waiting
        ? "(awaiting upstream trigger)"
        : cell.output?.trim() || "(empty)";

  const named = cell.namedIngest ?? cell.ingest?.named;
  const fail = cell.isolation?.ok === false;
  const finishWarn =
    cell.finishReason &&
    (isLengthClip(cell.finishReason) ||
      (cell.finishReason !== "stop" &&
        cell.finishReason !== "end_turn" &&
        cell.finishReason !== "eos"));

  const ledTone =
    cell.status === "done"
      ? "is-green"
      : cell.status === "running"
        ? "is-orange"
        : cell.status === "error"
          ? "is-red"
          : "is-gold";

  return (
    <article
      id={traceCellDomId(cell.nodeId)}
      className={`trace-cell status-${cell.status}${isFinal ? " is-final" : ""}${fail ? " isolation-fail" : ""}`}
    >
      <header className="trace-cell-head">
        <div className="trace-cell-identity">
          <span className={`hw-led ${ledTone}`} aria-hidden />
          <span className="trace-cell-step">
            CH-{String(index + 1).padStart(2, "0")}
          </span>
          <h2>{cell.label}</h2>
          {isFinal ? (
            <span className="trace-cell-crown">FINAL SYNTH</span>
          ) : null}
          <span className={`trace-cell-status status-${cell.status}`}>
            {cell.status}
          </span>
        </div>

        <div className="trace-cell-head-right">
          {hasOutput ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setRawMode((v) => !v)}
              title="Toggle between formatted prose and raw text"
            >
              {rawMode ? "FORMATTED" : "RAW"}
            </button>
          ) : null}
          {hasOutput ? (
            <CopyButton
              label="COPY"
              text={cell.output!}
              className="btn btn-sm"
              title="Copy this cell’s output"
            />
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setOverride({ density, open: !open })}
          >
            {open ? "HIDE EXHAUST" : "EXHAUST"}
          </button>
          <Link href={`/node/${cell.nodeId}`} className="btn btn-sm btn-ghost">
            MODULE ↗
          </Link>
        </div>
      </header>

      <div className="trace-cell-body">
        <div className="trace-cell-meta">
          <span>
            {cell.kind.toUpperCase()}
            {modelLine(cell) ? ` · ${modelLine(cell)}` : ""}
          </span>
          <span className="trace-cell-metrics">{metricsLine(cell)}</span>
        </div>

        <div className="trace-cell-chips">
          {cell.isolation?.saw.length ? (
            <span className="trace-chip is-keep">
              SAW: {cell.isolation.saw.map((s) => s.label).join(", ")}
            </span>
          ) : cell.isolation ? (
            <span className="trace-chip">SAW: (NONE)</span>
          ) : null}
          {fail ? (
            <span className="trace-chip is-fail">ISOLATION FAIL</span>
          ) : null}
          {cell.truncated ? (
            <span className="trace-chip is-warn">TRUNCATED PACK</span>
          ) : null}
          {finishWarn ? (
            <span className="trace-chip is-warn">FINISH: {cell.finishReason}</span>
          ) : null}
          {cell.characteristics?.keep.map((item) => (
            <span key={`keep-${item}`} className="trace-chip is-keep">
              KEEP: {item}
            </span>
          ))}
          {cell.characteristics?.omit.map((item) => (
            <span key={`omit-${item}`} className="trace-chip">
              OMIT: {item}
            </span>
          ))}
          {cell.characteristics?.neverSay.map((item) => (
            <span key={`never-${item}`} className="trace-chip is-fail">
              NEVER-SAY: {item}
            </span>
          ))}
        </div>

        <div className="trace-cell-output">
          {hasOutput && !rawMode ? (
            <Prose text={body} />
          ) : (
            <pre className="trace-cell-output-raw">{body}</pre>
          )}
        </div>

        {open ? (
          <div className="trace-exhaust">
            <div className="trace-cell-actions" style={{ marginBottom: "0.6rem" }}>
              <CopyButton
                label="COPY ATTRIBUTION"
                text={cellToPlain(cell, index)}
                className="btn btn-sm"
                title="Copy this hop as attribution text"
              />
              {cell.output ? (
                <Link href={`/node/${cell.nodeId}/output`} className="btn btn-sm">
                  FULL-PAGE OUTPUT
                </Link>
              ) : null}
            </div>
            <dl>
              <div>
                <dt>Role</dt>
                <dd>{cell.role?.trim() || named?.role || "—"}</dd>
              </div>
              <div>
                <dt>Steer</dt>
                <dd>{cell.steer?.trim() || named?.steer || "—"}</dd>
              </div>
              <div>
                <dt>Node prompt</dt>
                <dd>{cell.nodePrompt?.trim() || named?.nodePrompt || "—"}</dd>
              </div>
              {named?.runIntent ? (
                <div>
                  <dt>Run intent</dt>
                  <dd>{named.runIntent}</dd>
                </div>
              ) : null}
              {named?.outputSchema ? (
                <div>
                  <dt>Output schema</dt>
                  <dd>{named.outputSchema}</dd>
                </div>
              ) : null}
              <div>
                <dt>Requested model</dt>
                <dd>{cell.model ? modelLabel(String(cell.model)) : "—"}</dd>
              </div>
              <div>
                <dt>Served model</dt>
                <dd>{cell.servedModel || "—"}</dd>
              </div>
              {cell.provider ? (
                <div>
                  <dt>Provider</dt>
                  <dd>{cell.provider}</dd>
                </div>
              ) : null}
              {cell.finishReason ? (
                <div>
                  <dt>Finish</dt>
                  <dd>{cell.finishReason}</dd>
                </div>
              ) : null}
              <div>
                <dt>Metrics</dt>
                <dd>{metricsLine(cell)}</dd>
              </div>
              {cell.ingestHash ? (
                <div>
                  <dt>Ingest hash</dt>
                  <dd>{cell.ingestHash}</dd>
                </div>
              ) : null}
              {cell.startedAt ? (
                <div>
                  <dt>Call clock</dt>
                  <dd>
                    {new Date(cell.startedAt).toLocaleString()}
                    {cell.finishedAt
                      ? ` → ${new Date(cell.finishedAt).toLocaleString()}`
                      : ""}
                  </dd>
                </div>
              ) : null}
              {typeof cell.step === "number" && cell.step !== index ? (
                <div>
                  <dt>Completed</dt>
                  <dd>finished as step {cell.step + 1}</dd>
                </div>
              ) : null}
              {cell.isolation ? (
                <div>
                  <dt>Saw</dt>
                  <dd>
                    {cell.isolation.saw.length
                      ? cell.isolation.saw.map((s) => s.label).join(", ")
                      : "(none)"}
                  </dd>
                </div>
              ) : null}
              {cell.isolation?.notSaw.length ? (
                <div>
                  <dt>Not on this cell</dt>
                  <dd>{cell.isolation.notSaw.map((s) => s.label).join(", ")}</dd>
                </div>
              ) : null}
              {named?.upstream?.length ? (
                <div>
                  <dt>Named upstream</dt>
                  <dd>
                    {named.upstream.map((u) => `${u.label} (${u.id})`).join(", ")}
                  </dd>
                </div>
              ) : null}
              {cell.routePlan?.lanes.length ? (
                <div>
                  <dt>Route plan</dt>
                  <dd>
                    {cell.routePlan.lanes
                      .map(
                        (lane) =>
                          `${lane.nodeId}: ${lane.activate ? "on" : "off"}${
                            lane.brief ? ` — ${lane.brief}` : ""
                          }`,
                      )
                      .join("\n")}
                    {cell.routePlan.rationale
                      ? `\n${cell.routePlan.rationale}`
                      : ""}
                  </dd>
                </div>
              ) : null}
              {cell.ingest ? (
                <div>
                  <dt>
                    Ingest messages
                    {cell.ingest.temperature != null
                      ? ` · temp ${cell.ingest.temperature}`
                      : ""}
                  </dt>
                  <dd>
                    {cell.ingest.messages.map((msg, i) => (
                      <pre key={`${msg.role}-${i}`} className="trace-ingest-msg">
                        <span className="trace-ingest-role">{msg.role}</span>
                        {msg.content}
                      </pre>
                    ))}
                  </dd>
                </div>
              ) : null}
              {cell.reasoning?.trim() ? (
                <div>
                  <dt>Reasoning</dt>
                  <dd>
                    <pre className="trace-ingest-msg">{cell.reasoning}</pre>
                  </dd>
                </div>
              ) : null}
              {cell.errorDetail ? (
                <div>
                  <dt>Error</dt>
                  <dd>{cell.errorDetail}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </div>
    </article>
  );
}
