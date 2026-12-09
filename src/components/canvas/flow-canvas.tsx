"use client";

import {
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { nodeTypes } from "@/components/nodes";
import type { PrismNodeData } from "@/lib/types";
import { useGraphStore } from "@/store/graph-store";

/** Bump when row spacing / node heights change so open sessions re-spread once. */
const LAYOUT_REV = "compact-hub-v1";
const NARROW_MQ = "(max-width: 900px)";

const X_TICKS = ["X:000", "120", "240", "360", "480", "600", "720", "840", "960", "1080"];
const Y_TICKS = ["Y0", "120", "240", "360", "480", "600", "720"];

function useNarrowViewport() {
  const [narrow, setNarrow] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(NARROW_MQ);
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return narrow;
}

function minimapNodeColor(node: Node) {
  const kind = (node.data as PrismNodeData | undefined)?.kind;
  if (kind === "context" || kind === "context-source") return "#9ca0aa";
  if (kind === "router") return "#f5c542";
  if (kind === "agent") return "#00e676";
  if (kind === "merge") return "#ff5a1f";
  return "#474d59";
}

/** MiniMap eats phone canvas — collapsed by default under 900px, toggle to peek. */
function CanvasMapChrome() {
  const narrow = useNarrowViewport();
  const [mapOpen, setMapOpen] = useState(false);
  const showMap = narrow === false || mapOpen;
  const showToggle = narrow === true;

  return (
    <>
      {showMap ? (
        <MiniMap
          className="prism-minimap"
          nodeStrokeWidth={2}
          nodeColor={minimapNodeColor}
          maskColor="rgba(9, 10, 12, 0.76)"
          pannable
          zoomable
        />
      ) : null}
      {showToggle ? (
        <Panel
          position="bottom-right"
          className={
            mapOpen
              ? "prism-map-toggle-panel prism-map-toggle-panel--open"
              : "prism-map-toggle-panel"
          }
        >
          <button
            type="button"
            className="prism-map-toggle"
            aria-pressed={mapOpen}
            aria-label={mapOpen ? "Hide graph map" : "Show graph map"}
            onClick={() => setMapOpen((open) => !open)}
          >
            {mapOpen ? "HIDE MAP" : "MAP"}
          </button>
        </Panel>
      ) : null}
    </>
  );
}

function FitViewOnLayout() {
  const { fitView } = useReactFlow();
  const layoutEpoch = useGraphStore((s) => s.layoutEpoch);

  useEffect(() => {
    if (layoutEpoch < 1) return;
    const id = window.requestAnimationFrame(() => {
      fitView({ padding: 0.2, duration: 260, maxZoom: 1.02 });
    });
    return () => window.cancelAnimationFrame(id);
  }, [layoutEpoch, fitView]);

  return null;
}

function ApplyLayoutRevision() {
  const hydrated = useGraphStore((s) => s.hydrated);
  const relayoutFlow = useGraphStore((s) => s.relayoutFlow);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (sessionStorage.getItem("prism-layout-rev") === LAYOUT_REV) return;
      sessionStorage.setItem("prism-layout-rev", LAYOUT_REV);
    } catch {
      // ignore storage failures; still relayout once this mount
    }
    relayoutFlow({ quiet: true });
  }, [hydrated, relayoutFlow]);

  return null;
}

export function FlowCanvas() {
  const router = useRouter();
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const onConnect = useGraphStore((s) => s.onConnect);
  const onReconnect = useGraphStore((s) => s.onReconnect);
  const selectNode = useGraphStore((s) => s.selectNode);

  const styledEdges = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n.data]));
    return edges.map((edge) => {
      const src = byId.get(edge.source);
      const tgt = byId.get(edge.target);
      const isRunning = src?.status === "running" || tgt?.status === "running";
      const isDone = src?.status === "done" && tgt?.status === "done";
      const isContext =
        src?.kind === "context" || src?.kind === "context-source";
      const isRouter = src?.kind === "router";
      const isCriticOrJudge =
        tgt?.kind === "merge" ||
        src?.kind === "merge" ||
        /critic|judge/i.test(src?.label ?? "");

      const cls = isRunning
        ? "edge-active"
        : isContext
          ? "edge-context"
          : isCriticOrJudge
            ? "edge-critic"
            : isDone
              ? "edge-done"
              : isRouter
                ? "edge-router"
                : "edge-agent";

      return {
        ...edge,
        animated: isRunning,
        className: cls,
      };
    });
  }, [edges, nodes]);

  const onNodeDoubleClick = useCallback<NodeMouseHandler>(
    (_event, node) => {
      selectNode(node.id);
      router.push(`/node/${node.id}`);
    },
    [router, selectNode],
  );

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      onReconnect(oldEdge, newConnection);
    },
    [onReconnect],
  );

  return (
    <div className="canvas-surface">
      {/* Subtle CAD Coordinate Rulers */}
      <div className="cad-ruler-corner" aria-hidden>
        +
      </div>
      <div className="cad-ruler-top" aria-hidden>
        {X_TICKS.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <div className="cad-ruler-left" aria-hidden>
        {Y_TICKS.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>

      <ReactFlow
        nodes={nodes}
        edges={styledEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={handleReconnect}
        edgesReconnectable
        nodesConnectable
        elementsSelectable
        deleteKeyCode={["Backspace", "Delete"]}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1.02 }}
        proOptions={{ hideAttribution: true }}
        onSelectionChange={({ nodes: selected }) => {
          const first = selected[0] as Node<PrismNodeData> | undefined;
          selectNode(first?.id ?? null);
        }}
        onNodeDoubleClick={onNodeDoubleClick}
        onPaneClick={() => selectNode(null)}
        defaultEdgeOptions={{
          type: "smoothstep",
          animated: false,
        }}
        colorMode="dark"
        minZoom={0.25}
        maxZoom={1.75}
      >
        <FitViewOnLayout />
        <ApplyLayoutRevision />
        <Controls className="prism-controls" showInteractive={false} />
        <CanvasMapChrome />
      </ReactFlow>
    </div>
  );
}
