"use client";

import type { Node, NodeProps } from "@xyflow/react";
import { modelLabel } from "@/lib/providers";
import type { NodeMetrics, PrismNodeData } from "@/lib/types";
import { NodeShell } from "./node-shell";

type MergeNodeType = Node<PrismNodeData, "merge">;

function formatTelemetry(metrics?: NodeMetrics): string | null {
  if (!metrics) return null;
  const parts: string[] = [];
  if (typeof metrics.latencyMs === "number") {
    parts.push(
      metrics.latencyMs >= 1000
        ? `${(metrics.latencyMs / 1000).toFixed(1)}s`
        : `${Math.round(metrics.latencyMs)}ms`,
    );
  }
  const tokens = (metrics.tokensIn ?? 0) + (metrics.tokensOut ?? 0);
  if (tokens > 0) parts.push(`${tokens}t`);
  return parts.length ? parts.join(" · ") : null;
}

export function MergeNode({ data, selected }: NodeProps<MergeNodeType>) {
  const snippet =
    data.status === "done" && data.output?.trim()
      ? data.output.trim().replace(/\s+/g, " ").slice(0, 140)
      : null;
  const stat = formatTelemetry(data.metrics);
  const tokens = (data.metrics?.tokensIn ?? 0) + (data.metrics?.tokensOut ?? 0);

  return (
    <NodeShell
      kind="merge"
      channelTag="JG-04 // JUDGE · SYNTH"
      rightTag={stat ?? data.status}
      label={data.label}
      subtitle={data.role ?? "Synthesize & judge"}
      status={data.status}
      selected={selected}
      tokens={tokens}
      showMeter
    >
      {snippet ? <div className="prism-node-snippet">{snippet}</div> : null}
      <div className="prism-node-telemetry">
        <span className="prism-node-telemetry-model">
          {data.model ? modelLabel(data.model) : "UNASSIGNED"}
        </span>
        <span className="prism-node-telemetry-stat">
          T:{(data.sampling?.temperature ?? 0.1).toFixed(1)}
        </span>
      </div>
    </NodeShell>
  );
}
