"use client";

import type { Node, NodeProps } from "@xyflow/react";
import type { PrismNodeData } from "@/lib/types";
import { NodeShell } from "./node-shell";

type RouterNodeType = Node<PrismNodeData, "router">;

export function RouterNode({ data, selected }: NodeProps<RouterNodeType>) {
  return (
    <NodeShell
      kind="router"
      channelTag="RT-01 // SPLIT"
      rightTag={data.forward?.keepK ? `K=${data.forward.keepK}` : data.status}
      label={data.label}
      subtitle={data.role ?? "Fan-out"}
      status={data.status}
      selected={selected}
    />
  );
}
