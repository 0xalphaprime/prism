"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { boardApi, errorText } from "@/components/board/board-api";
import { ModelSelect } from "@/components/board/model-select";
import { DEFAULT_LIMITS, MAX_LIMITS } from "@/lib/board/research";
import type {
  MemberSummary,
  SessionKind,
  SessionSpeed,
  SessionSummary,
} from "@/lib/board/types";
import { loadProviderPrefs } from "@/lib/provider-prefs";
import { CHAIR_MODEL_DEFAULT, defaultModelForProvider, modelLabel } from "@/lib/providers";

const MODEL_KEY = "prism.board.model";

export function loadBoardModel(): string {
  try {
    const saved = window.localStorage.getItem(MODEL_KEY);
    if (saved) return saved;
  } catch {
    // fall through to the default channel
  }
  return defaultModelForProvider(loadProviderPrefs().defaultProvider);
}

export function saveBoardModel(model: string) {
  try {
    window.localStorage.setItem(MODEL_KEY, model);
  } catch {
    // not being able to remember the choice is harmless
  }
}

const CHAIR_MODEL_KEY = "prism.board.chairModel";

/** The Chair's model: the last one picked, else Opus 5.5. */
export function loadChairModel(): string {
  try {
    const saved = window.localStorage.getItem(CHAIR_MODEL_KEY);
    if (saved) return saved;
  } catch {
    // fall through to the default
  }
  return CHAIR_MODEL_DEFAULT;
}

export function saveChairModel(model: string) {
  try {
    window.localStorage.setItem(CHAIR_MODEL_KEY, model);
  } catch {
    // not being able to remember the choice is harmless
  }
}

export const SPEED_LABEL: Record<SessionSpeed, string> = {
  fast: "FAST",
  standard: "STD",
  deep: "DEEP",
};

export function SessionList({
  sessions,
  empty,
}: {
  sessions: SessionSummary[] | null;
  empty: string;
}) {
  if (sessions === null) return <p className="sheet-help">Loading…</p>;
  if (sessions.length === 0) return <p className="sheet-help">{empty}</p>;
  return (
    <ul className="board-session-list">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link href={`/board/session/${s.id}`} className="board-roster-item">
            <span className="board-member-name">{s.title}</span>
            <span className="board-member-title">{s.members.join(", ")}</span>
            <span className="board-member-meta">
              {new Date(s.createdAt).toLocaleString()}
              {s.kind === "board"
                ? ` · ${SPEED_LABEL[s.speed ?? "standard"]}`
                : ""}
              {s.finished ? " · FINISHED" : " · IN PROGRESS"}
              {s.sensitive ? " · SENSITIVE" : ""}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The hardware intake console that starts a research trial (`trial`) or a full board session (`board`). */
export function SessionIntake({
  kind,
  rightSlot,
}: {
  kind: SessionKind;
  rightSlot?: ReactNode;
}) {
  const router = useRouter();
  const board = kind === "board";
  const [members, setMembers] = useState<MemberSummary[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [material, setMaterial] = useState("");
  const [model, setModel] = useState("");
  const [chairModel, setChairModel] = useState("");
  const [speed, setSpeed] = useState<SessionSpeed>("standard");
  const [generalist, setGeneralist] = useState(false);
  const [crossExam, setCrossExam] = useState(false);
  const [premortem, setPremortem] = useState(false);
  const [dossiers, setDossiers] = useState<Record<string, string>>({});
  const [searches, setSearches] = useState(DEFAULT_LIMITS.searches);
  const [pages, setPages] = useState(DEFAULT_LIMITS.pagesPerSearch);
  const [approve, setApprove] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const data = await boardApi<{ members: MemberSummary[] }>(
          "/api/board/members",
        );
        if (cancelled) return;
        setMembers(data.members);
        if (board) {
          setPicked(data.members.map((m) => m.slug));
        } else {
          const wanted = new URLSearchParams(window.location.search).get("m");
          const first =
            data.members.find((row) => row.slug === wanted) ?? data.members[0];
          setPicked(first ? [first.slug] : []);
        }
        setModel(loadBoardModel());
        setChairModel(loadChairModel());
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [board]);

  const fast = board && speed === "fast";
  const toggle = (slug: string) =>
    setPicked((list) =>
      list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug],
    );

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      saveBoardModel(model);
      if (board && chairModel) saveChairModel(chairModel);
      const data = await boardApi<{ id: string }>("/api/board/sessions", {
        method: "POST",
        body: {
          kind,
          question,
          material,
          model,
          chairModel: board ? chairModel || undefined : undefined,
          members: picked,
          speed: board ? speed : undefined,
          rounds: board
            ? { crossExam: crossExam && picked.length > 1, premortem }
            : undefined,
          dossiers: board
            ? Object.fromEntries(
                Object.entries(dossiers).filter(
                  ([slug, text]) => picked.includes(slug) && text.trim(),
                ),
              )
            : undefined,
          withGeneralist: board ? generalist : undefined,
          sensitive,
          approveSearches: approve || sensitive,
          limits: { searches, pagesPerSearch: pages },
        },
      });
      router.push(`/board/session/${data.id}?run=1`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const tooMany = fast && picked.length > 2;
  const ready = question.trim() && picked.length > 0 && model && !tooMany;
  const activeExtras = [
    premortem ? "PREMORTEM" : null,
    crossExam && picked.length > 1 ? "CROSS-EXAM" : null,
    generalist ? "GENERALIST" : null,
    sensitive ? "SENSITIVE" : approve ? "APPROVE" : null,
  ].filter(Boolean);

  const rulesSummary = [
    model ? modelLabel(model) : null,
    board && chairModel ? `CHAIR ${modelLabel(chairModel)}` : null,
    fast ? "NO SEARCH" : `${searches}×${pages} BUDGET`,
    ...activeExtras,
  ]
    .filter(Boolean)
    .join(" · ");

  const inputDeck = (
    <div className="hw-panel">
      <div className="hw-panel-bar">
        <span>
          <span className="hw-led is-orange" aria-hidden />{" "}
          {board ? "INPUT DECK // NEW DELIBERATION" : "RESEARCH DESK // NEW TRIAL"}
        </span>
        <span>
          {picked.length} SEAT{picked.length === 1 ? "" : "S"} ACTIVE
        </span>
      </div>

      <div className="hw-panel-body">
        {error ? (
          <p className="board-error" role="alert">
            {error}
          </p>
        ) : null}

        <label className="field">
          <span>01 // {board ? "DECISION PROMPT" : "RESEARCH QUESTION"}</span>
          <textarea
            className="board-prompt-textarea"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              board
                ? "What are you deciding? Name the concrete options, constraints, and timeline."
                : "What question should the research desk investigate?"
            }
          />
        </label>

        <label className="field">
          <span>
            02 // SHARED DOSSIER ({material.length.toLocaleString()} CHARS · IDENTICAL
            ACROSS SEATS)
          </span>
          <textarea
            className="board-dossier-textarea"
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
            placeholder="Paste facts, numbers, memos, or tradeoffs. Stays on this machine; only search queries go out."
          />
        </label>

        {/* Inline 4-Box Hardware Parameter Strip */}
        <div className="board-param-strip">
          {board ? (
            <div className="board-pbox">
              <span className="board-pbox-k">SPEED MODE</span>
              <div className="board-speed-seg" role="group" aria-label="Session speed">
                {(["fast", "standard", "deep"] as SessionSpeed[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`board-speed-btn${speed === s ? " is-on" : ""}`}
                    onClick={() => setSpeed(s)}
                  >
                    {SPEED_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="board-pbox">
              <span className="board-pbox-k">MODE</span>
              <span className="board-pbox-v">TRIAL</span>
            </div>
          )}

          <div className="board-pbox">
            <span className="board-pbox-k">SEARCH BUDGET</span>
            <span className="board-pbox-v">
              {fast ? "OFF (LOCAL)" : `${searches}×${pages} PAGES`}
            </span>
          </div>

          <div className="board-pbox">
            <span className="board-pbox-k">PRIVACY GATE</span>
            <span className="board-pbox-v is-green">
              {sensitive ? "HOLD ALL" : approve ? "REVIEW" : "AUTO-HOLD"}
            </span>
          </div>

          <div className="board-pbox">
            <span className="board-pbox-k">EXTRA ROUNDS</span>
            <span className="board-pbox-v">
              {activeExtras.length ? activeExtras.slice(0, 2).join(" + ") : "STANDARD"}
            </span>
          </div>
        </div>

        {tooMany ? (
          <small className="field-hint board-flag">
            FAST mode runs 1–2 seats from local material only. Click seats above to disarm or switch
            to STD.
          </small>
        ) : null}

        <details className="board-rules-drawer">
          <summary>
            <span>MODEL, BUDGET, ROUNDS &amp; PRIVATE DOSSIERS</span>
            <span className="board-rules-summary-meta">{rulesSummary}</span>
          </summary>
          <div className="board-rules-body">
            <div className="board-field-grid">
              <label className="field">
                <span>Session Model</span>
                <ModelSelect value={model} onChange={setModel} />
              </label>
              {board ? (
                <label className="field">
                  <span>Chair Model</span>
                  <ModelSelect value={chairModel} onChange={setChairModel} />
                </label>
              ) : null}
              {fast ? null : (
                <>
                  <label className="field">
                    <span>Searches / Seat</span>
                    <input
                      type="number"
                      min={0}
                      max={MAX_LIMITS.searches}
                      value={searches}
                      onChange={(e) => setSearches(Number(e.target.value))}
                    />
                  </label>
                  <label className="field">
                    <span>Pages / Search</span>
                    <input
                      type="number"
                      min={1}
                      max={MAX_LIMITS.pagesPerSearch}
                      value={pages}
                      onChange={(e) => setPages(Number(e.target.value))}
                    />
                  </label>
                </>
              )}
            </div>

            {board ? (
              <div className="board-rounds-pick" data-section="rounds">
                <p className="board-member-meta">EXTRA ROUNDS</p>
                <label className="field-checkbox">
                  <input
                    type="checkbox"
                    checked={premortem}
                    onChange={(e) => setPremortem(e.target.checked)}
                  />
                  <span>
                    Premortem: each member assumes their advice failed and explains why
                  </span>
                </label>
                <label className="field-checkbox">
                  <input
                    type="checkbox"
                    checked={crossExam && picked.length > 1}
                    disabled={picked.length < 2}
                    onChange={(e) => setCrossExam(e.target.checked)}
                  />
                  <span>
                    Cross-examination: members read and answer each other&apos;s opinions
                  </span>
                </label>
                <label className="field-checkbox">
                  <input
                    type="checkbox"
                    checked={generalist}
                    onChange={(e) => setGeneralist(e.target.checked)}
                  />
                  <span>
                    Also run a single generalist with the combined search budget to compare
                  </span>
                </label>
              </div>
            ) : null}

            {fast ? null : (
              <div className="board-rounds-pick">
                <p className="board-member-meta">PRIVACY &amp; SEARCH CONTROL</p>
                <label className="field-checkbox">
                  <input
                    type="checkbox"
                    checked={approve || sensitive}
                    disabled={sensitive}
                    onChange={(e) => setApprove(e.target.checked)}
                  />
                  <span>Show me the searches before they run</span>
                </label>
                <label className="field-checkbox">
                  <input
                    type="checkbox"
                    checked={sensitive}
                    onChange={(e) => setSensitive(e.target.checked)}
                  />
                  <span>Sensitive material (all searches wait for approval)</span>
                </label>
                <p className="field-hint">
                  Searches repeating names or figures from your material are always held for
                  approval.
                </p>
              </div>
            )}

            {board && picked.length ? (
              <details className="board-page board-dossiers" data-section="dossiers">
                <summary>
                  Private dossiers (optional)
                  {Object.entries(dossiers).some(
                    ([slug, text]) => picked.includes(slug) && text.trim(),
                  )
                    ? " · IN USE"
                    : ""}
                </summary>
                <p className="sheet-help">
                  Give one member private material the others do not see. The generalist receives
                  every dossier.
                </p>
                {members
                  ?.filter((m) => picked.includes(m.slug))
                  .map((m) => (
                    <label key={m.slug} className="field">
                      <span>For {m.name} only</span>
                      <textarea
                        className="board-textarea board-textarea-short"
                        value={dossiers[m.slug] ?? ""}
                        onChange={(e) =>
                          setDossiers((all) => ({
                            ...all,
                            [m.slug]: e.target.value,
                          }))
                        }
                      />
                    </label>
                  ))}
              </details>
            ) : null}
          </div>
        </details>

        <div className="board-trigger-bar">
          <span className="board-member-meta">
            {model ? `MODEL // ${modelLabel(model)}` : "SELECT MODEL"} · ISOLATED OPINIONS → CHAIR
            MEMO{board && chairModel ? ` // ${modelLabel(chairModel)}` : ""}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready || busy}
            onClick={start}
          >
            {busy
              ? "CONVENING…"
              : board
                ? "▶ CONVENE BOARD"
                : "▶ START RESEARCH"}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Top 4-Channel Interactive Seat Matrix */}
      <div className="board-seat-matrix" role="group" aria-label="Board seats">
        {members?.map((m, idx) => {
          const isOn = picked.includes(m.slug);
          const kb = ((m.profileChars + m.directivesChars) / 1024).toFixed(1);
          return (
            <button
              key={m.slug}
              type="button"
              className={`board-bay${isOn ? " is-on" : ""}`}
              onClick={() => toggle(m.slug)}
              aria-pressed={isOn}
              title={`Toggle ${m.name} (${isOn ? "active" : "bypassed"})`}
            >
              <div className="board-bay-top">
                <span>SEAT-0{idx + 1}</span>
                <span>
                  <span className={`hw-led ${isOn ? "is-green" : "is-dim"}`} aria-hidden />{" "}
                  {isOn ? "ON" : "OFF"}
                </span>
              </div>
              <div className="board-bay-body">
                <div className="board-bay-name">{m.name}</div>
                <div className="board-bay-desc">{m.title}</div>
                <div className="board-bay-meta">
                  <span>
                    PROFILE {kb}KB · {m.fileCount} FILE{m.fileCount === 1 ? "" : "S"}
                  </span>
                  <span>{m.model ? modelLabel(m.model) : "DEFAULT"}</span>
                </div>
              </div>
            </button>
          );
        })}
        {members?.length === 0 ? (
          <div className="board-card">
            <p className="sheet-help">
              No board seats configured yet. <Link href="/board/members">Create a seat</Link>.
            </p>
          </div>
        ) : null}
      </div>

      {rightSlot ? (
        <div className="board-console-grid">
          {inputDeck}
          {rightSlot}
        </div>
      ) : (
        inputDeck
      )}
    </>
  );
}
