"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { EvalCardFlow } from "@/components/eval/eval-card-flow";
import { CopyButton } from "@/components/run/copy-button";
import { activeItemId, experimentItemIds, focusExperiment } from "@/lib/eval/focus";
import {
  experimentToCausalJsonl,
  experimentToCsv,
  experimentToMarkdown,
  experimentToTrainJsonl,
} from "@/lib/eval/report";
import {
  EVAL_ARCHITECTURE_IDS,
  type EvalArchitectureId,
  type EvalItem,
  type EvalSet,
  type ExperimentRecord,
} from "@/lib/eval/types";
import { rememberEvalSets } from "@/lib/eval/sets";
import { useGraphStore } from "@/store/graph-store";

type Catalog = {
  sets: Array<EvalSet & { runnable: number; total: number }>;
  diskCards?: string[];
  architectures: Array<{
    id: EvalArchitectureId;
    name: string;
    description: string;
  }>;
};

type Progress = { total: number; done: number; errors: number; pending: number };

const LIVE_EXPERIMENT_KEY = "prism.eval.liveExperimentId";

function readLiveExperimentId() {
  try {
    return sessionStorage.getItem(LIVE_EXPERIMENT_KEY);
  } catch {
    return null;
  }
}

function writeLiveExperimentId(id: string | null) {
  try {
    if (id) sessionStorage.setItem(LIVE_EXPERIMENT_KEY, id);
    else sessionStorage.removeItem(LIVE_EXPERIMENT_KEY);
  } catch {
    // private mode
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

/** Keep the current pick if the server still lists it; else its first set (private before sample). */
function pickSetId(curr: string, next: Catalog): string {
  return next.sets.some((set) => set.id === curr) ? curr : (next.sets[0]?.id ?? "");
}

function findItem(
  catalog: Catalog | null,
  evalSetId: string,
  itemId?: string,
): EvalItem | undefined {
  if (!itemId) return undefined;
  return catalog?.sets
    .find((s) => s.id === evalSetId)
    ?.items.find((row) => row.id === itemId);
}

/** Mini PCB topology schematic for each architecture card */
function TopologyGlyph({ id, active }: { id: string; active: boolean }) {
  const stroke = active ? "#ff5a1f" : "#626874";
  const node = active ? "#00e676" : "#8f96a3";
  if (/single|solo|baseline/i.test(id)) {
    return (
      <svg className="eval-topo-svg" viewBox="0 0 44 28" aria-hidden>
        <line x1="8" y1="14" x2="36" y2="14" stroke={stroke} strokeWidth="1.5" />
        <rect x="4" y="10" width="8" height="8" rx="1" fill="#16181b" stroke={node} />
        <rect x="32" y="10" width="8" height="8" rx="1" fill="#16181b" stroke={stroke} />
      </svg>
    );
  }
  if (/critic|debate|loop/i.test(id)) {
    return (
      <svg className="eval-topo-svg" viewBox="0 0 44 28" aria-hidden>
        <path d="M8 9 H36 M36 19 H8" stroke={stroke} strokeWidth="1.3" fill="none" />
        <rect x="4" y="5" width="9" height="7" rx="1" fill="#16181b" stroke={node} />
        <rect x="31" y="5" width="9" height="7" rx="1" fill="#16181b" stroke={stroke} />
        <rect x="17" y="16" width="10" height="7" rx="1" fill="#16181b" stroke="#f5c542" />
      </svg>
    );
  }
  return (
    <svg className="eval-topo-svg" viewBox="0 0 44 28" aria-hidden>
      <path d="M9 14 L18 6 M9 14 L18 14 M9 14 L18 22 M26 6 L35 14 M26 14 L35 14 M26 22 L35 14" stroke={stroke} strokeWidth="1.2" fill="none" />
      <rect x="3" y="10" width="6" height="8" rx="1" fill="#16181b" stroke="#eceae4" />
      <rect x="18" y="3" width="8" height="5" rx="1" fill="#16181b" stroke={node} />
      <rect x="18" y="11.5" width="8" height="5" rx="1" fill="#16181b" stroke={node} />
      <rect x="18" y="20" width="8" height="5" rx="1" fill="#16181b" stroke={node} />
      <rect x="35" y="10" width="6" height="8" rx="1" fill="#16181b" stroke={stroke} />
    </svg>
  );
}

export function EvalView() {
  const router = useRouter();
  const createFromTemplate = useGraphStore((s) => s.createFromTemplate);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [experiment, setExperiment] = useState<ExperimentRecord | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  // Empty until the catalog loads; then the first set the server lists
  // (a private set when one exists, otherwise the public sample).
  const [evalSetId, setEvalSetId] = useState("");
  const [archs, setArchs] = useState<EvalArchitectureId[]>([
    ...EVAL_ARCHITECTURE_IDS,
  ]);
  const [reps, setReps] = useState(1);
  const [temperature, setTemperature] = useState("0.4");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importNote, setImportNote] = useState<string | null>(null);
  const [pendingItemIds, setPendingItemIds] = useState<string[]>([]);
  const [peekItemId, setPeekItemId] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const pauseRef = useRef(false);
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

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const catalogRes = await fetch("/api/eval/sets");
        const catalogData = (await catalogRes.json()) as Catalog;
        if (!cancelled) {
          // Private sets are never bundled; register them so reports, stats
          // and train exports can resolve each card's split and tags.
          rememberEvalSets(catalogData.sets);
          setCatalog(catalogData);
          setEvalSetId((curr) => pickSetId(curr, catalogData));
        }
        const listRes = await fetch("/api/eval/experiments");
        const listData = (await listRes.json()) as {
          experiments?: Array<{ id: string; status: string }>;
        };
        const live = listData.experiments?.find((row) => row.status === "running");
        const sessionId = readLiveExperimentId();
        const id = live?.id ?? sessionId ?? undefined;
        if (!id || cancelled) return;
        const res = await fetch(`/api/eval/experiments/${id}`);
        if (!res.ok) {
          if (!live) writeLiveExperimentId(null);
          return;
        }
        const body = (await res.json()) as {
          experiment?: ExperimentRecord;
          progress?: Progress;
        };
        if (!cancelled && body.experiment) {
          setExperiment(body.experiment);
          setProgress(body.progress ?? null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedSet = catalog?.sets.find((s) => s.id === evalSetId);
  const liveItemId = experiment ? activeItemId(experiment) : undefined;
  const queuedIds = experiment ? experimentItemIds(experiment) : [];
  const followingLive = experiment?.status === "running" || running;
  const itemId =
    !followingLive && peekItemId && queuedIds.includes(peekItemId)
      ? peekItemId
      : liveItemId;
  const focused = useMemo(() => {
    if (!experiment || !itemId) return null;
    return focusExperiment(experiment, itemId);
  }, [experiment, itemId]);
  const currentItem = findItem(
    catalog,
    experiment?.evalSetId ?? evalSetId,
    itemId,
  );

  const refreshCatalog = async () => {
    const catalogRes = await fetch("/api/eval/sets");
    const catalogData = (await catalogRes.json()) as Catalog;
    rememberEvalSets(catalogData.sets);
    setCatalog(catalogData);
    setEvalSetId((curr) => pickSetId(curr, catalogData));
  };

  const rememberItem = (id: string) => {
    setPendingItemIds((curr) => (curr.includes(id) ? curr : [...curr, id]));
  };

  const clearQueue = () => {
    setPendingItemIds([]);
    setImportNote(null);
    setError(null);
  };

  const toggleDiskCard = (id: string) => {
    if (pendingItemIds.includes(id)) {
      setPendingItemIds((curr) => curr.filter((row) => row !== id));
      setImportNote(null);
      return;
    }
    void importFromDisk(id);
  };

  const postItem = async (parsed: unknown) => {
    const res = await fetch("/api/eval/sets/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed),
    });
    const data = (await res.json()) as {
      error?: string;
      runnable?: number;
      total?: number;
      item?: { id: string };
    };
    if (!res.ok) throw new Error(data.error || "Import failed");
    if (data.item?.id) rememberItem(data.item.id);
    return data;
  };

  const importFromDisk = async (diskId: string) => {
    if (!diskId || busy) return;
    setBusy(true);
    setError(null);
    setImportNote(null);
    try {
      const data = await postItem({ diskId });
      await refreshCatalog();
      setImportNote(
        `Queued ${data.item?.id ?? diskId}. Press CREATE EXPERIMENT to run.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const takeFiles = (files: FileList | File[] | null) => {
    if (!files?.length || busy) return;
    void importFiles(files);
  };

  const importSigned = async () => {
    const raw = importText.trim();
    if (!raw || busy) return;
    setBusy(true);
    setError(null);
    setImportNote(null);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        throw new Error("Paste a signed EvalItem JSON object.");
      }
      const data = await postItem(parsed);
      await refreshCatalog();
      setImportText("");
      setImportNote(
        `Imported ${data.item?.id ?? "item"}. Press CREATE EXPERIMENT to run.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const importFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length || busy) return;
    setBusy(true);
    setError(null);
    setImportNote(null);
    const ids: string[] = [];
    try {
      for (const file of list) {
        const raw = (await file.text()).trim();
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw) as unknown;
        } catch {
          throw new Error(`${file.name} is not JSON.`);
        }
        const data = await postItem(parsed);
        if (data.item?.id) ids.push(data.item.id);
      }
      await refreshCatalog();
      setImportNote(
        ids.length === 1
          ? `Imported ${ids[0]}. Create experiment to run it.`
          : `Imported ${ids.length} cards. Create experiment to run them in order.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (!pendingItemIds.length) {
      setError(
        "Queue a signed disk card or import JSON first — this run uses only queued cards.",
      );
      return;
    }
    setBusy(true);
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/eval/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evalSetId,
          architectureIds: archs,
          reps,
          profile: {
            temperature: Number(temperature) || undefined,
          },
          itemIds: pendingItemIds,
        }),
      });
      const data = (await res.json()) as {
        experiment?: ExperimentRecord;
        progress?: Progress;
        error?: string;
      };
      if (!res.ok || !data.experiment) throw new Error(data.error || "Create failed");
      writeLiveExperimentId(data.experiment.id);
      setPendingItemIds([]);
      setPeekItemId(null);
      setExperiment(data.experiment);
      setProgress(data.progress ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setCreating(false);
    }
  };

  const stepOnce = async (id: string) => {
    const res = await fetch(`/api/eval/experiments/${id}/step`, {
      method: "POST",
    });
    const data = (await res.json()) as {
      record?: ExperimentRecord;
      stepped?: boolean;
      progress?: Progress;
      error?: string;
    };
    if (!res.ok || !data.record) throw new Error(data.error || "Step failed");
    setExperiment(data.record);
    setProgress(data.progress ?? null);
    return data.stepped !== false && (data.progress?.pending ?? 0) > 0;
  };

  const runAll = async () => {
    if (!experiment) return;
    pauseRef.current = false;
    setPeekItemId(null);
    setRunning(true);
    setError(null);
    try {
      let more = true;
      while (more && !pauseRef.current) {
        more = await stepOnce(experiment.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const report = focused ? experimentToMarkdown(focused) : "";
  const slug = focused
    ? `${focused.name.replace(/\s+/g, "-").toLowerCase()}-${itemId ?? "card"}`
    : "experiment";

  const toggleArch = (id: EvalArchitectureId) => {
    setArchs((curr) =>
      curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id],
    );
  };

  const newQueue = () => {
    pauseRef.current = true;
    writeLiveExperimentId(null);
    setExperiment(null);
    setProgress(null);
    setPendingItemIds([]);
    setPeekItemId(null);
    setError(null);
    setImportNote(null);
  };

  const progressText = progress
    ? `${itemId ? `${itemId} · ` : ""}${progress.done}/${progress.total} CELLS${progress.errors ? ` · ${progress.errors} ERR` : ""}${experiment ? ` · ${experiment.status.toUpperCase()}` : ""}`
    : `${archs.length} ARCHS ARMED · ${pendingItemIds.length} QUEUED`;

  return (
    <div className="page-workspace eval-workspace">
      <header className="page-workspace-header">
        <div>
          <p className="sheet-kicker">EVAL BENCH // COMPARATOR</p>
          <h1>Calibrated Architecture Benchmark</h1>
          <p className="sheet-help">
            Arm graph topologies on the left rack, queue signed evaluation cards, and measure
            first-pass vs. revised lift side by side.
          </p>
        </div>
        <div className="eval-header-actions">
          {experiment && !running && (progress?.pending ?? 0) > 0 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void runAll()}
            >
              ▶ RUN EXPERIMENT
            </button>
          ) : null}
          {running ? (
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                pauseRef.current = true;
              }}
            >
              ❚❚ PAUSE AFTER CELL
            </button>
          ) : null}
          {focused ? (
            <details ref={exportRef} className="trace-export">
              <summary className="btn">EXPORT</summary>
              <div className="trace-export-menu">
                <CopyButton label="Copy report" text={report} />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.experiment.md`,
                      report,
                      "text/markdown",
                    )
                  }
                >
                  Markdown report
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.scores.csv`,
                      experimentToCsv(focused),
                      "text/csv",
                    )
                  }
                >
                  CSV matrix
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.experiment.json`,
                      `${JSON.stringify(focused, null, 2)}\n`,
                      "application/json",
                    )
                  }
                >
                  Experiment JSON
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.causal.jsonl`,
                      experimentToCausalJsonl(focused) || "\n",
                      "application/jsonl",
                    )
                  }
                >
                  Causal JSONL
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${slug}.prism.train.jsonl`,
                      experimentToTrainJsonl(focused) || "\n",
                      "application/jsonl",
                    )
                  }
                >
                  Training JSONL
                </button>
              </div>
            </details>
          ) : null}
          {experiment ? (
            <button
              type="button"
              className="btn"
              onClick={newQueue}
              disabled={running}
            >
              NEW QUEUE
            </button>
          ) : null}
          <Link href="/eval/history" className="btn">
            HISTORY ↗
          </Link>
        </div>
      </header>

      {error ? <p className="eval-error">{error}</p> : null}

      <div className="eval-studio">
        {/* Left Calibrated Config Rack */}
        <aside className="eval-rack">
          <div className="hw-panel-bar">
            <span>
              <span className="hw-led is-orange" aria-hidden /> BENCH CONFIG
            </span>
            <span>{progressText}</span>
          </div>

          <div className="eval-rack-body">
            <label className="field">
              <span>Eval Set</span>
              <select
                value={evalSetId}
                onChange={(e) => setEvalSetId(e.target.value)}
              >
                {(catalog?.sets ?? []).map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name} ({set.runnable}/{set.total} ready)
                  </option>
                ))}
              </select>
            </label>

            <div className="eval-queue-row">
              <label className="field">
                <span>Reps</span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={reps}
                  onChange={(e) => setReps(Number(e.target.value) || 1)}
                />
              </label>
              <label className="field">
                <span>Temp</span>
                <input
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                />
              </label>
            </div>

            <div className="field">
              <span>Topology Patch Cards ({archs.length} armed)</span>
              <div className="eval-topo-grid">
                {(catalog?.architectures ?? []).map((arch) => {
                  const on = archs.includes(arch.id);
                  return (
                    <label
                      key={arch.id}
                      className={`eval-topo-card${on ? " is-on" : ""}`}
                      title={arch.description}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleArch(arch.id)}
                      />
                      <span className="eval-topo-copy">
                        <strong>{arch.name}</strong>
                        <span>{arch.description}</span>
                      </span>
                      <TopologyGlyph id={arch.id} active={on} />
                    </label>
                  );
                })}
              </div>
            </div>

            <div
              className={`eval-import${dropActive ? " is-drop" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                takeFiles(e.dataTransfer.files);
              }}
            >
              {(catalog?.diskCards ?? []).length ? (
                <div>
                  <p className="eval-import-kicker">
                    SIGNED DISK CARDS — CLICK TO ARM
                  </p>
                  <div className="eval-card-picks" style={{ marginTop: "0.38rem" }}>
                    {(catalog?.diskCards ?? []).map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={
                          pendingItemIds.includes(id)
                            ? "btn btn-sm btn-accent"
                            : "btn btn-sm"
                        }
                        disabled={busy}
                        onClick={() => toggleDiskCard(id)}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="eval-upload">
                <p className="eval-import-kicker">DROP OR PASTE SIGNED JSON</p>
                <textarea
                  className="eval-import-input"
                  rows={2}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Drop .json files here, or paste EvalItem JSON."
                  disabled={busy}
                />
                <div className="eval-import-actions">
                  <label className="btn btn-sm eval-file-btn">
                    LOAD JSON
                    <input
                      type="file"
                      className="eval-file-native"
                      accept=".json,application/json,text/plain"
                      multiple
                      disabled={busy}
                      onChange={(e) => {
                        const files = e.target.files;
                        e.target.value = "";
                        takeFiles(files);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy || !importText.trim()}
                    onClick={() => void importSigned()}
                  >
                    IMPORT
                  </button>
                  {pendingItemIds.length ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={busy}
                      onClick={clearQueue}
                    >
                      CLEAR ({pendingItemIds.length})
                    </button>
                  ) : null}
                </div>
              </div>
              {importNote ? <p className="eval-pending">{importNote}</p> : null}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void create()}
              disabled={busy || !pendingItemIds.length}
            >
              {creating
                ? "INITIALIZING…"
                : `▶ CREATE EXPERIMENT (${pendingItemIds.length} CARD${pendingItemIds.length === 1 ? "" : "S"})`}
            </button>
          </div>
        </aside>

        {/* Right Benchmark Comparison Stage */}
        <section className="eval-stage">
          {focused ? (
            <>
              {queuedIds.length > 1 ? (
                <nav className="eval-card-picks" aria-label="Cards in this run">
                  {queuedIds.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={
                        id === itemId ? "btn btn-sm btn-accent" : "btn btn-sm"
                      }
                      disabled={followingLive}
                      onClick={() => setPeekItemId(id)}
                    >
                      {id}
                    </button>
                  ))}
                </nav>
              ) : null}
              <EvalCardFlow
                focused={focused}
                item={currentItem}
                live
                onOpenArchitecture={(id) => {
                  createFromTemplate(id);
                  router.push("/");
                }}
              />
            </>
          ) : (
            <div className="eval-bench-ready">
              <div className="hw-panel-bar">
                <span>
                  <span className="hw-led is-green" aria-hidden /> CALIBRATION STAGE // STANDBY
                </span>
                <span>
                  SET: {selectedSet?.id ?? evalSetId} · {selectedSet?.runnable ?? 0}/
                  {selectedSet?.total ?? 0} READY
                </span>
              </div>
              <div className="eval-bench-grid">
                {(catalog?.architectures ?? []).map((arch, idx) => {
                  const armed = archs.includes(arch.id);
                  return (
                    <div
                      key={arch.id}
                      className={`eval-bench-slot${armed ? " is-armed" : ""}`}
                    >
                      <div className="eval-bench-slot-head">
                        <span>
                          <span
                            className={`hw-led ${armed ? "is-green" : "is-dim"}`}
                            aria-hidden
                          />{" "}
                          BAY-0{idx + 1}
                        </span>
                        <span>{armed ? "ARMED" : "BYPASSED"}</span>
                      </div>
                      <h3>{arch.name}</h3>
                      <p className="sheet-help">{arch.description}</p>
                      <div className="eval-metrics-grid">
                        <div className="eval-score-row">
                          <span className="eval-score-label">PASS 1</span>
                          <div className="eval-score-track">
                            <div className="eval-score-fill" style={{ width: "0%" }} />
                          </div>
                          <span className="eval-score-val">—</span>
                        </div>
                        <div className="eval-score-row">
                          <span className="eval-score-label">REVISED</span>
                          <div className="eval-score-track">
                            <div
                              className="eval-score-fill is-revised"
                              style={{ width: "0%" }}
                            />
                          </div>
                          <span className="eval-score-val">—</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          createFromTemplate(arch.id);
                          router.push("/");
                        }}
                      >
                        INSPECT TOPOLOGY ON CANVAS ↗
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
