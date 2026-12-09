"use client";

import { Handle, Position } from "@xyflow/react";
import type { ReactNode } from "react";
import type { NodeKind, RunStatus } from "@/lib/types";

const KIND_TONE: Record<NodeKind, string> = {
  context: "tone-context",
  "context-source": "tone-context",
  agent: "tone-agent",
  router: "tone-router",
  merge: "tone-merge",
};

const KIND_CODE: Record<NodeKind, string> = {
  context: "IN-00 // CONTEXT",
  "context-source": "SRC // FEED",
  agent: "AG // AGENT",
  router: "RT-01 // SPLIT",
  merge: "JG-04 // JUDGE",
};

const BAR_HEIGHTS = [35, 58, 72, 90, 66, 82, 46];

function ledToneForStatus(status: RunStatus, kind: NodeKind): string {
  if (status === "done") return "is-green";
  if (status === "running") return "is-orange";
  if (status === "error") return "is-red";
  if (kind === "merge") return "is-orange";
  if (kind === "router") return "is-gold";
  return "is-green";
}

function activeBarsFor(status: RunStatus, tokens?: number): number {
  if (status === "error") return 2;
  if (status === "running") return 6;
  if (status === "done") {
    if (!tokens) return 5;
    return Math.min(7, Math.max(3, Math.round(tokens / 400)));
  }
  return 3;
}

type NodeShellProps = {
  kind: NodeKind;
  channelTag?: string;
  rightTag?: string;
  label: string;
  subtitle?: string;
  status: RunStatus;
  selected?: boolean;
  tokens?: number;
  showMeter?: boolean;
  children?: ReactNode;
  showTarget?: boolean;
  showSource?: boolean;
};

export function NodeShell({
  kind,
  channelTag,
  rightTag,
  label,
  subtitle,
  status,
  selected,
  tokens,
  showMeter = false,
  children,
  showTarget = true,
  showSource = true,
}: NodeShellProps) {
  const led = ledToneForStatus(status, kind);
  const lit = activeBarsFor(status, tokens);
  const barTone =
    kind === "merge" || status === "running"
      ? "is-orange"
      : kind === "router"
        ? "is-gold"
        : "is-green";

  return (
    <div
      className={`prism-node ${KIND_TONE[kind]} ${selected ? "is-selected" : ""} status-${status}`}
    >
      {showTarget ? (
        <Handle type="target" position={Position.Top} className="prism-handle" />
      ) : null}

      <div className="prism-node-bar">
        <span className="prism-node-ch">
          <span className={`hw-led ${led}`} aria-hidden />
          {channelTag ?? KIND_CODE[kind]}
        </span>
        <span className="prism-node-right">{rightTag ?? status}</span>
      </div>

      <div className="prism-node-body">
        <h3 className="prism-node-label">{label}</h3>
        {subtitle ? <p className="prism-node-sub">{subtitle}</p> : null}

        {showMeter ? (
          <div className="hw-sig-bars" aria-hidden>
            {BAR_HEIGHTS.map((h, i) => (
              <i
                key={i}
                style={{ height: `${h}%` }}
                className={i < lit ? barTone : undefined}
              />
            ))}
          </div>
        ) : null}

        {children}
      </div>

      {showSource ? (
        <Handle type="source" position={Position.Bottom} className="prism-handle" />
      ) : null}
    </div>
  );
}
