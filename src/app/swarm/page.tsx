"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ModeSwitcher } from "@/components/shell/mode-chip";
import {
  files,
  instruction,
  labels,
  layers,
  pageSource,
  ready,
  results,
  roles,
  sample,
  type Action,
  type Mode,
  type Phase,
  type Role,
  type Run,
  type Target,
} from "@/lib/swarm";
import "./swarm.css";

type Models = { model: string; reviewer: string };
const storage = "prism.studio.recent.v1";
const wording: Record<Phase, string> = {
  ready: "Ready",
  running: "Reserved",
  checkpoint: "Checkpoint",
  repair: "Changes required",
  review: "Your decision",
  kept: "Kept locally",
  discarded: "Rejected",
  blocked: "Stopped",
};
const fmt = (n: number) => n.toLocaleString("en-US");
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
function message(e: unknown) {
  return e instanceof Error
    ? e.message
    : "Request interrupted. Reopen the run.";
}
async function request<T>(data: object): Promise<T> {
  const response = await fetch("/api/swarm", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Prism": "swarm" },
    body: JSON.stringify(data),
  });
  const v = await response.json();
  if (!response.ok) throw Error(v.error || "Request failed.");
  return v;
}
function save(name: string, content: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function recent(): string[] {
  const ids = JSON.parse(localStorage.getItem(storage) || "[]");
  return Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
}

export default function Swarm() {
  const [run, setRun] = useState<Run | null>(null),
    [models, setModels] = useState<Models | null>(null),
    [mode, setMode] = useState<Mode>("practice"),
    [target, setTarget] = useState<Target>("page");
  const [ids, setIds] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [watch, setWatch] = useState(false),
    [error, setError] = useState("");
  const [cursor, setCursor] = useState<number | null>(null),
    [selected, setSelected] = useState<Role>("lead"),
    [waiting, setWaiting] = useState<Role[]>([]);
  const stop = useRef(false),
    alive = useRef(false),
    locked = useRef(false);
  function show(r: Run) {
    setRun(r);
    setCursor(null);
    const last = r.events.at(-1);
    setSelected(
      last?.rows.find(
        (row) => row.verdict === "error" || row.verdict === "hold",
      )?.role ??
        last?.batch[0] ??
        "lead",
    );
  }
  useEffect(() => {
    alive.current = true;
    let ignore = false;
    async function restore() {
      const saved = recent();
      const { models } = await request<{ models: Models | null }>({
        action: "config",
      });
      if (ignore) return;
      setModels(models);
      setIds(saved);
      if (saved[0]) {
        const last = await request<Run>({ action: "load", id: saved[0] });
        if (!ignore) show(last);
      }
    }
    restore()
      .catch((e) => {
        if (!ignore) setError(message(e));
      })
      .finally(() => {
        if (!ignore) setWatch(true);
      });
    return () => {
      ignore = true;
      alive.current = false;
      stop.current = true;
    };
  }, []);
  const activeId = run?.job.id,
    version = run?.events.length,
    phase = run?.events.at(-1)?.phase;
  useEffect(() => {
    if (!activeId || busy || phase !== "running") return;
    let ignore = false;
    const timer = setInterval(async () => {
      try {
        const r = await request<Run>({ action: "load", id: activeId });
        if (!ignore && r.events.length > (version ?? 0)) show(r);
      } catch {
        clearInterval(timer);
      }
    }, 2500);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [activeId, busy, phase, version]);
  async function perform(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    stop.current = false;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setWaiting([]);
      locked.current = false;
    }
  }
  function remember(r: Run) {
    const saved = [r.job.id, ...recent().filter((x) => x !== r.job.id)].slice(
      0,
      30,
    );
    localStorage.setItem(storage, JSON.stringify(saved));
    setIds(saved);
    show(r);
  }
  function load(id: string) {
    void perform(async () =>
      remember(await request<Run>({ action: "load", id })),
    );
  }
  async function drive(current: Run, action: Action, continuous: boolean) {
    while (alive.current && !stop.current) {
      const roles =
        action === "repair"
          ? ["lead" as const]
          : action === "step"
            ? ready(current.job.target, results(current.events))
            : [];
      setWaiting(roles);
      if (roles[0]) setSelected(roles[0]);
      const next = await request<Run>({
        id: current.job.id,
        action,
        version: current.events.length,
      });
      if (!alive.current) return;
      show(next);
      setWaiting([]);
      if (!continuous || next.events.at(-1)?.phase !== "checkpoint") return;
      await delay(current.job.mode === "practice" ? 700 : 250);
      current = next;
      action = "step";
    }
  }
  function go(action: Action, automatic = false) {
    if (run) void perform(() => drive(run, action, automatic));
  }
  function create(form: FormData) {
    void perform(async () => {
      const r = await request<Run>({
        action: "create",
        mode,
        target,
        brief: mode === "practice" ? sample : form.get("brief"),
        tokens: Number(form.get("tokens")),
        calls: Number(form.get("calls")),
        minutes: Number(form.get("minutes")),
        repairs: Number(form.get("repairs")),
        directions: Object.fromEntries(
          roles
            .filter((id) => id !== "integrate")
            .map((id) => [id, form.get(id) ?? ""]),
        ),
        ...models,
      });
      remember(r);
      if (mode === "practice") await drive(r, "step", true);
    });
  }
  const past = cursor !== null,
    visible = run?.events.slice(0, past ? cursor + 1 : undefined) ?? [],
    event = visible.at(-1),
    rows = results(visible),
    job = run?.job;
  const kind = job?.target ?? (mode === "practice" ? "page" : target),
    names = labels(kind);
  const inFlight = waiting.length
    ? waiting
    : event?.phase === "running"
      ? event.batch
      : [];
  const output = (r: Role) => rows.find((x) => x.role === r);
  const source =
    kind === "page" && output("integrate")?.verdict === "done"
      ? pageSource(output("first")!.output, output("second")!.output)
      : "";
  const focus = output(selected),
    canAdvance = phase === "ready" || phase === "checkpoint";
  const pending =
    event && !past && canAdvance && !busy ? ready(kind, rows) : [];
  const revision = event?.rev ?? 1;
  return (
    <div className="sw-shell">
      <header className="rack-header">
        <div className="rack-left">
          <Link className="rack-brand" href="/">
            <span className="rack-mark">▲</span>
            <span className="rack-word">Prism</span>
            <span className="rack-unit">{"// STUDIO"}</span>
          </Link>
          <ModeSwitcher active="swarm" />
        </div>
        <span className="sw-meta">LOCAL WORKSPACE · 04</span>
      </header>
      <main className="sw">
        <div className="sw-title">
          <div>
            <div className="sw-eyebrow">04 / Engineering teams</div>
            <h1>Swarm Studio</h1>
          </div>
          <div className="sw-tools">
            {ids.length > 0 && (
              <select
                aria-label="Recent projects"
                disabled={busy}
                value={activeId ?? ""}
                onChange={(e) =>
                  e.target.value ? load(e.target.value) : setRun(null)
                }
              >
                <option value="">Recent projects</option>
                {ids.map((i) => (
                  <option key={i} value={i}>
                    Project {i.slice(0, 8)}
                  </option>
                ))}
              </select>
            )}
            {run && (
              <>
                <button disabled={busy} onClick={() => load(run.job.id)}>
                  Reload
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    setRun(null);
                    setCursor(null);
                    setSelected("lead");
                    setError("");
                  }}
                >
                  + New project
                </button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p className="sw-alert" role="alert">
            {error}
          </p>
        )}
        {!run ? (
          <form
            className="sw-box sw-setup"
            onSubmit={(e) => {
              e.preventDefault();
              create(new FormData(e.currentTarget));
            }}
          >
            <div>
              <div className="sw-tools">
                <button
                  type="button"
                  aria-pressed={mode === "practice"}
                  onClick={() => setMode("practice")}
                >
                  Practice · no key
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "model"}
                  onClick={() => setMode("model")}
                >
                  Use my models
                </button>
              </div>
              {mode === "practice" ? (
                <>
                  <h2>A trail guide with one missing detail</h2>
                  <p>{sample}</p>
                  <p>
                    Watch local rules assemble a page, then catch an omission.
                    Repair it, compare revisions and decide what to keep. No AI
                    requests.
                  </p>
                </>
              ) : (
                <>
                  <label>
                    Deliverable
                    <select
                      value={target}
                      onChange={(e) => setTarget(e.target.value as Target)}
                    >
                      <option value="page">Static HTML + CSS</option>
                      <option value="module">TypeScript module + tests</option>
                    </select>
                  </label>
                  <label>
                    Project brief
                    <textarea
                      key={target}
                      required
                      maxLength={3000}
                      name="brief"
                      defaultValue={
                        target === "page"
                          ? sample
                          : "Build a pure function that groups books by genre. Handle missing genres and duplicates. Include boundary tests."
                      }
                    />
                  </label>
                  <details key={"roles-" + target}>
                    <summary>Customize assignments (optional)</summary>
                    {roles
                      .filter((id) => id !== "integrate")
                      .map((id) => (
                        <label key={id}>
                          {names[id]}
                          <input
                            name={id}
                            maxLength={500}
                            placeholder="One extra requirement for this role"
                          />
                        </label>
                      ))}
                  </details>
                  {models ? (
                    <p>
                      Builders: {models.model} · Reviews: {models.reviewer}.
                      Your brief and generated work go to these providers when
                      you step or run. Charges may apply.
                    </p>
                  ) : (
                    <p>
                      Set <code>PRISM_SWARM_MODEL</code> to a configured
                      provider:model in .env.local and restart. Optional:
                      PRISM_SWARM_REVIEW_MODEL. Practice needs neither.
                    </p>
                  )}
                </>
              )}
              <div className="sw-limits">
                {(
                  [
                    ["tokens", "Tokens", 80000, 1, 1000000],
                    ["calls", "Calls", 15, 1, 30],
                    ["minutes", "Minutes", 60, 1, 1440],
                    ["repairs", "Repairs", 2, 0, 3],
                  ] as const
                ).map(([key, label, value, min, max]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      required
                      min={min}
                      max={max}
                      name={key}
                      defaultValue={value}
                      readOnly={
                        mode === "practice" && ["tokens", "calls"].includes(key)
                      }
                    />
                  </label>
                ))}
              </div>
              <button
                className="sw-primary"
                disabled={!watch || busy || (mode === "model" && !models)}
              >
                {mode === "practice" ? "Run practice" : "Create project"}
              </button>
            </div>
            <aside>
              <span className="sw-eyebrow">The handoff</span>
              <h2>
                One brief. Two builders.
                <br />
                Two independent checks.
              </h2>
              <p>
                The lead sets a contract. Each builder writes a separate file.
                Reviewers see the same candidate, not each other’s answers.
                Either can block it.
              </p>
              <p>
                Pause between stages. Every checkpoint stays on this machine.
                Nothing runs your generated code or publishes it.
              </p>
            </aside>
          </form>
        ) : (
          event &&
          job && (
            <>
              <section className="sw-box sw-summary">
                <div>
                  <div className="sw-meta">
                    {job.mode === "practice"
                      ? "Practice · local rules"
                      : job.model}{" "}
                    / {job.id.slice(0, 8)} / R{revision}
                  </div>
                  <p>{job.brief}</p>
                </div>
                <div className="sw-metrics">
                  <span>
                    <b>
                      {fmt(event.used)} / {fmt(job.tokens)}
                    </b>
                    Confirmed tokens
                  </span>
                  <span>
                    <b>
                      {event.calls} / {job.calls}
                    </b>
                    Calls booked
                  </span>
                  <span>
                    <b>
                      {revision - 1} / {job.repairs}
                    </b>
                    Repairs
                  </span>
                  <span>
                    <b>{new Date(job.deadline).toLocaleTimeString()}</b>Stop by
                  </span>
                </div>
                <div className="sw-rail">
                  <div role="status">
                    <strong>
                      {past ? "Replay · " : ""}
                      {busy && inFlight.length
                        ? "Running"
                        : wording[event.phase]}
                    </strong>{" "}
                    {busy && inFlight.length
                      ? inFlight.map((id) => names[id]).join(" + ")
                      : event.phase === "repair" && revision <= job.repairs
                        ? rows
                            .find((r) => r.verdict === "hold")
                            ?.output.slice(0, 160)
                        : event.note}
                    {event.reserved > 0
                      ? ` ${fmt(event.reserved)} reserved.`
                      : ""}
                  </div>
                  <div className="sw-tools">
                    {past ? (
                      <button onClick={() => setCursor(null)}>
                        Back to latest
                      </button>
                    ) : busy ? (
                      <button
                        onClick={() => {
                          stop.current = true;
                        }}
                      >
                        Pause after stage
                      </button>
                    ) : (
                      <>
                        {canAdvance && (
                          <>
                            <button onClick={() => go("step")}>Step</button>
                            <button
                              className="sw-primary"
                              onClick={() => go("step", true)}
                            >
                              Run to review
                            </button>
                          </>
                        )}
                        {phase === "repair" && revision <= job.repairs && (
                          <button
                            className="sw-primary"
                            onClick={() => go("repair", true)}
                          >
                            Repair &amp; recheck
                          </button>
                        )}
                        {phase === "review" && (
                          <button
                            className="sw-primary"
                            onClick={() => go("keep")}
                          >
                            Keep locally
                          </button>
                        )}
                        {(phase === "review" || phase === "repair") && (
                          <button onClick={() => go("discard")}>Reject</button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </section>
            </>
          )
        )}
        <section className="sw-box sw-map" aria-label="Team roles">
          {layers.map((layer, i) => (
            <div key={i}>
              <div className="sw-meta">
                0{i + 1} / {["Direct", "Build", "Assemble", "Review"][i]}
              </div>
              {layer.map((id) => {
                const state = inFlight.includes(id)
                  ? busy
                    ? "working"
                    : "reserved"
                  : (output(id)?.verdict ??
                    (pending.includes(id) ? "ready" : "waiting"));
                return (
                  <button
                    type="button"
                    key={id}
                    className="sw-node"
                    data-state={state}
                    aria-pressed={selected === id}
                    onClick={() => setSelected(id)}
                  >
                    <b>{names[id]}</b>
                    <span>{state}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </section>
        {event && run && (
          <>
            <div className="sw-split">
              <section className="sw-box">
                <div className="sw-eyebrow">Candidate / R{revision}</div>
                {source ? (
                  <iframe
                    title="Restricted page preview"
                    sandbox=""
                    referrerPolicy="no-referrer"
                    srcDoc={source}
                  />
                ) : (
                  <p>
                    {kind === "module"
                      ? "Inspect each file in its builder tile. Source is never executed."
                      : "The preview opens after local integration checks pass."}
                  </p>
                )}
                {rows
                  .filter((r) => r.verdict === "hold" || r.verdict === "error")
                  .map((r) => (
                    <p key={r.role} className="sw-alert">
                      <strong>{names[r.role]}</strong> · {r.output}
                    </p>
                  ))}
                {event.digest && (
                  <p className="sw-meta">Build / {event.digest.slice(0, 12)}</p>
                )}
                {event.phase === "kept" && (
                  <div className="sw-tools">
                    {source ? (
                      <button onClick={() => save("index.html", source)}>
                        Download page
                      </button>
                    ) : (
                      files(kind).map((f, i) => (
                        <button
                          key={f}
                          onClick={() =>
                            save(f, output(i ? "second" : "first")!.output)
                          }
                        >
                          Download {f}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </section>
              <aside className="sw-box">
                <div className="sw-eyebrow">Inspector</div>
                <h2>{names[selected]}</h2>
                {run.job.directions?.[selected] && (
                  <p>{run.job.directions[selected]}</p>
                )}
                {focus ? (
                  <>
                    <div className="sw-meta">
                      {focus.model} · {focus.used ?? "unknown"} tokens ·{" "}
                      {focus.elapsed} ms
                    </div>
                    <pre>{focus.output}</pre>
                  </>
                ) : (
                  <p>
                    {selected === "integrate"
                      ? "Check the files and fingerprint the revision."
                      : instruction(kind, selected)}
                  </p>
                )}
              </aside>
            </div>
            <section className="sw-box sw-history">
              <div className="sw-rail">
                <div className="sw-eyebrow">Checkpoint replay · read only</div>
                <button
                  onClick={() =>
                    save("swarm-journal.json", JSON.stringify(run, null, 2))
                  }
                >
                  Export local journal
                </button>
              </div>
              <p>
                Includes your brief and generated files. Review before sharing.
              </p>
              {run.events
                .map((e, i) => (
                  <button
                    key={i}
                    disabled={busy}
                    aria-pressed={i === (cursor ?? run.events.length - 1)}
                    onClick={() => {
                      setCursor(i === run.events.length - 1 ? null : i);
                      setSelected(e.batch[0] ?? "lead");
                    }}
                  >
                    <span>
                      R{e.rev} · {new Date(e.at).toLocaleTimeString()}
                    </span>
                    <b>{wording[e.phase]}</b>
                    <span>
                      {e.batch.map((id) => names[id]).join(" + ") || e.note}
                    </span>
                  </button>
                ))
                .reverse()}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
