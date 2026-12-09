"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { nextSteppable } from "@/lib/run-graph";
import { useGraphStore } from "@/store/graph-store";

export function RunBar() {
  const router = useRouter();
  const pathname = usePathname();
  const onTrace = pathname === "/trace";
  const toolsRef = useRef<HTMLDetailsElement>(null);
  const loadStarterIntoActive = useGraphStore((s) => s.loadStarterIntoActive);
  const resetRunState = useGraphStore((s) => s.resetRunState);
  const saveArchitecture = useGraphStore((s) => s.saveArchitecture);
  const relayoutFlow = useGraphStore((s) => s.relayoutFlow);
  const recordRunStub = useGraphStore((s) => s.recordRunStub);
  const stepRun = useGraphStore((s) => s.stepRun);
  const runAll = useGraphStore((s) => s.runAll);
  const runBusy = useGraphStore((s) => s.runBusy);
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId);

  const canStep = useMemo(
    () => Boolean(nextSteppable(nodes, edges, selectedNodeId)),
    [nodes, edges, selectedNodeId],
  );

  const jumpToTrace = () => {
    if (!onTrace) router.push("/trace");
  };

  const closeTools = () => {
    if (toolsRef.current) toolsRef.current.open = false;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && toolsRef.current) toolsRef.current.open = false;
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        toolsRef.current?.open &&
        !toolsRef.current.contains(e.target as Node)
      ) {
        toolsRef.current.open = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return (
    <div className="run-bar">
      <div className="run-bar-group">
        <button
          type="button"
          className="btn btn-primary"
          disabled={runBusy || !canStep}
          title={
            runBusy
              ? "Run in progress"
              : "Walk the pathway until Judge finishes or an error stops it"
          }
          onClick={() => {
            jumpToTrace();
            void runAll();
          }}
        >
          {runBusy ? "Running…" : "Run all"}
        </button>
        <button
          type="button"
          className="btn btn-accent"
          disabled={runBusy || !canStep}
          title={
            runBusy
              ? "Run in progress"
              : canStep
                ? "Execute the next ready node"
                : "No ready node — reset or wait for upstream"
          }
          onClick={() => {
            jumpToTrace();
            void stepRun();
          }}
        >
          Step
        </button>
        <button
          type="button"
          className="btn"
          onClick={resetRunState}
          disabled={runBusy}
          title="Clear node outputs and reset run status"
        >
          Reset
        </button>

        <details ref={toolsRef} className="run-tools-menu">
          <summary className="btn">Tools</summary>
          <div className="run-tools-popover">
            {!onTrace ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  relayoutFlow();
                  closeTools();
                }}
              >
                Clean layout
              </button>
            ) : (
              <Link href="/" className="btn" onClick={closeTools}>
                Back to graph
              </Link>
            )}
            <button
              type="button"
              className="btn"
              disabled={runBusy}
              onClick={() => {
                recordRunStub();
                closeTools();
                jumpToTrace();
              }}
            >
              Log checkpoint
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                saveArchitecture();
                closeTools();
              }}
            >
              Save architecture
            </button>
            {!onTrace ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  loadStarterIntoActive();
                  closeTools();
                }}
              >
                Reset to starter shape
              </button>
            ) : null}
          </div>
        </details>
      </div>
    </div>
  );
}
