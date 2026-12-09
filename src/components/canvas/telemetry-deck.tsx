"use client";

import Link from "next/link";
import { useMemo } from "react";
import { orderedModelOptions, type ModelRef } from "@/lib/providers";
import type { NodeKind, PrismNodeData } from "@/lib/types";
import { useGraphStore } from "@/store/graph-store";

function moduleCode(kind: NodeKind, id: string): string {
  const short = id.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase();
  if (kind === "context") return `IN-00 // ${short || "HUB"}`;
  if (kind === "context-source") return `SRC // ${short || "FEED"}`;
  if (kind === "router") return `RT-01 // ${short || "SPLIT"}`;
  if (kind === "merge") return `JG-04 // ${short || "JUDGE"}`;
  return `AG // ${short || "NODE"}`;
}

function fmtLatency(ms?: number): string {
  if (typeof ms !== "number" || ms <= 0) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

function fmtTokens(tIn?: number, tOut?: number): string {
  const total = (tIn ?? 0) + (tOut ?? 0);
  if (total <= 0) return "—";
  return total.toLocaleString();
}

function fmtCost(cost?: number): string {
  if (typeof cost !== "number" || cost <= 0) return "$0.00";
  return cost < 0.01 ? `$${cost.toFixed(4)}` : `$${cost.toFixed(3)}`;
}

export function TelemetryDeck() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId);
  const updateNode = useGraphStore((s) => s.updateNode);
  const defaultProvider = useGraphStore((s) => s.providerPrefs.defaultProvider);

  const modelOptions = useMemo(
    () => orderedModelOptions(defaultProvider),
    [defaultProvider],
  );

  const target = useMemo(() => {
    if (selectedNodeId) {
      const exact = nodes.find((n) => n.id === selectedNodeId);
      if (exact) return { node: exact, explicit: true };
    }
    const fallback =
      nodes.find((n) => n.data.kind === "merge") ??
      nodes.find((n) => n.data.kind === "agent") ??
      nodes[0];
    return fallback ? { node: fallback, explicit: false } : null;
  }, [nodes, selectedNodeId]);

  const upstreamPeers = useMemo(() => {
    if (!target) return [];
    const byId = new Map(nodes.map((n) => [n.id, n.data]));
    const incoming = edges
      .filter((e) => e.target === target.node.id)
      .map((e) => ({ id: e.source, label: byId.get(e.source)?.label ?? e.source }));
    return incoming;
  }, [edges, nodes, target]);

  if (!target) {
    return (
      <aside className="hw-deck" aria-label="Module telemetry deck">
        <div className="hw-deck-head">
          <div>
            <div className="hw-deck-id">TELEMETRY DECK // STANDBY</div>
            <h2 className="hw-deck-name">No module mounted</h2>
          </div>
        </div>
        <div className="hw-monitor">Add a module on the canvas to inspect live telemetry.</div>
      </aside>
    );
  }

  const { node, explicit } = target;
  const d: PrismNodeData = node.data;
  const isExecutable = d.kind === "agent" || d.kind === "merge" || d.kind === "router";
  const temp = d.sampling?.temperature ?? 0.2;
  const maxTok = d.budget?.maxTokensOut ?? 1200;
  const keepK = d.forward?.keepK ?? Math.max(upstreamPeers.length, 3);
  const saw = d.isolation?.saw ?? upstreamPeers;
  const notSaw = d.isolation?.notSaw ?? [];

  const adjustTemp = (delta: number) => {
    const next = Math.max(0, Math.min(2, Math.round((temp + delta) * 10) / 10));
    updateNode(node.id, { sampling: { ...d.sampling, temperature: next } });
  };

  const adjustMaxTok = (delta: number) => {
    const next = Math.max(128, Math.min(32000, maxTok + delta));
    updateNode(node.id, { budget: { ...d.budget, maxTokensOut: next } });
  };

  const adjustKeepK = (delta: number) => {
    const next = Math.max(1, Math.min(12, keepK + delta));
    updateNode(node.id, { forward: { ...d.forward, keepK: next } });
  };

  const ledTone =
    d.status === "done"
      ? "is-green"
      : d.status === "running"
        ? "is-orange"
        : d.status === "error"
          ? "is-red"
          : "is-gold";

  const hasCurrentModel =
    !d.model || modelOptions.some((opt) => opt.ref === d.model);

  return (
    <aside className="hw-deck" aria-label="Module telemetry deck">
      <div className="hw-deck-head">
        <div>
          <div className="hw-deck-id">
            {moduleCode(d.kind, node.id)} · {explicit ? "LOCKED" : "MONITOR"}
          </div>
          <h2 className="hw-deck-name">{d.label}</h2>
        </div>
        <Link href={`/node/${node.id}`} className="btn btn-sm" title="Open full module inspector">
          FULL ↗
        </Link>
      </div>

      {/* 3-Cell Recessed LCD Telemetry Readout */}
      <div className="hw-lcd">
        <div className="hw-lcd-cell">
          <div className="hw-lcd-k">LATENCY</div>
          <div className={`hw-lcd-v${d.metrics?.latencyMs ? "" : " is-dim"}`}>
            {fmtLatency(d.metrics?.latencyMs)}
          </div>
        </div>
        <div className="hw-lcd-cell">
          <div className="hw-lcd-k">TOKENS</div>
          <div className={`hw-lcd-v${d.metrics?.tokensOut ? "" : " is-dim"}`}>
            {fmtTokens(d.metrics?.tokensIn, d.metrics?.tokensOut)}
          </div>
        </div>
        <div className="hw-lcd-cell">
          <div className="hw-lcd-k">COST</div>
          <div className="hw-lcd-v is-gold">{fmtCost(d.metrics?.costUsd)}</div>
        </div>
      </div>

      {/* Model Routing + Steering */}
      {isExecutable ? (
        <div className="hw-param-group">
          <div className="hw-param-title">
            <span>MODEL CHANNEL</span>
            <span>
              <span className={`hw-led ${ledTone}`} aria-hidden /> {d.status}
            </span>
          </div>
          <select
            className="hw-deck-select"
            aria-label="Node model"
            value={d.model ?? ""}
            onChange={(e) =>
              updateNode(node.id, {
                model: (e.target.value || undefined) as ModelRef | undefined,
              })
            }
          >
            {!hasCurrentModel && d.model ? (
              <option value={d.model}>{d.model}</option>
            ) : null}
            <option value="">Unassigned</option>
            {modelOptions.map((opt) => (
              <option key={opt.ref} value={opt.ref}>
                {opt.label}
              </option>
            ))}
          </select>

          <textarea
            className="hw-deck-textarea"
            aria-label="Node steering"
            value={d.steer ?? ""}
            placeholder="Proximal steering instruction for this module…"
            onChange={(e) => updateNode(node.id, { steer: e.target.value })}
          />
        </div>
      ) : null}

      {/* Sampling & Budget Rotary Dials */}
      {isExecutable ? (
        <div className="hw-param-group">
          <div className="hw-param-title">
            <span>SAMPLING &amp; BUDGET</span>
            <span>LIVE KNOBS</span>
          </div>
          <div className="hw-dials">
            <div className="hw-dial">
              <div className="hw-dial-ring">{temp.toFixed(1)}</div>
              <div className="hw-dial-lbl">TEMP</div>
              <div className="hw-dial-step">
                <button
                  type="button"
                  aria-label="Decrease temperature"
                  onClick={() => adjustTemp(-0.1)}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Increase temperature"
                  onClick={() => adjustTemp(0.1)}
                >
                  +
                </button>
              </div>
            </div>

            <div className="hw-dial">
              <div className="hw-dial-ring">
                {maxTok >= 1000 ? `${(maxTok / 1000).toFixed(1)}k` : maxTok}
              </div>
              <div className="hw-dial-lbl">MAX TOK</div>
              <div className="hw-dial-step">
                <button
                  type="button"
                  aria-label="Decrease max tokens"
                  onClick={() => adjustMaxTok(-256)}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Increase max tokens"
                  onClick={() => adjustMaxTok(256)}
                >
                  +
                </button>
              </div>
            </div>

            <div className="hw-dial">
              <div className="hw-dial-ring">K={keepK}</div>
              <div className="hw-dial-lbl">KEEP-K</div>
              <div className="hw-dial-step">
                <button
                  type="button"
                  aria-label="Decrease keep-k"
                  onClick={() => adjustKeepK(-1)}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="Increase keep-k"
                  onClick={() => adjustKeepK(1)}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Isolation Verification Matrix */}
      <div className="hw-param-group">
        <div className="hw-param-title">
          <span>ISOLATION MATRIX</span>
          <span>{d.isolation ? (d.isolation.ok ? "VERIFIED" : "LEAK") : "WIRED"}</span>
        </div>
        <div className="hw-matrix-grid">
          {saw.length ? (
            saw.map((peer) => (
              <span key={peer.id} className="hw-mat-cell">
                <span className="hw-led is-green" aria-hidden />
                SAW: {peer.label}
              </span>
            ))
          ) : (
            <span className="hw-mat-cell is-muted">ROOT INPUT CHANNEL</span>
          )}
          {notSaw.slice(0, 3).map((peer) => (
            <span key={peer.id} className="hw-mat-cell is-muted">
              ISO: {peer.label}
            </span>
          ))}
        </div>
      </div>

      {/* Live Signal Output Monitor */}
      <div className="hw-param-title">
        <span>SIGNAL MONITOR</span>
        <span>{d.output ? `${d.output.length} CH` : "IDLE"}</span>
      </div>
      <div className="hw-monitor">
        {d.output?.trim()
          ? d.output.trim()
          : d.role?.trim() ||
            d.prompt?.trim() ||
            d.content?.trim() ||
            "Awaiting execution — press ▶ RUN ALL or ⏭ STEP in the bottom transport bar."}
      </div>
    </aside>
  );
}
