"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
import { defaultModelForProvider, modelLabel } from "@/lib/providers";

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

export const SPEED_LABEL: Record<SessionSpeed, string> = {
  fast: "Fast",
  standard: "Standard",
  deep: "Deep",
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
              {s.finished ? " · finished" : " · in progress"}
              {s.sensitive ? " · sensitive" : ""}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The form that starts a research trial (`trial`) or a full board session (`board`). */
export function SessionIntake({ kind }: { kind: SessionKind }) {
  const router = useRouter();
  const board = kind === "board";
  const [members, setMembers] = useState<MemberSummary[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [material, setMaterial] = useState("");
  const [model, setModel] = useState("");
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
      const data = await boardApi<{ id: string }>("/api/board/sessions", {
        method: "POST",
        body: {
          kind,
          question,
          material,
          model,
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
    premortem ? "premortem" : null,
    crossExam && picked.length > 1 ? "cross-exam" : null,
    generalist ? "generalist" : null,
    sensitive ? "sensitive" : approve ? "approve searches" : null,
  ].filter(Boolean);

  const rulesSummary = [
    model ? modelLabel(model) : null,
    fast ? "no search" : `${searches} searches × ${pages} pages`,
    ...activeExtras,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="board-card">
      <h2>{board ? "Bring a decision" : "New research trial"}</h2>
      {error ? (
        <p className="board-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="board-intake-pair">
        <label className="field">
          <span>{board ? "The decision" : "Question"}</span>
          <textarea
            className="board-textarea board-textarea-short"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              board
                ? "What are you deciding? Name the options if you know them."
                : "What do you want looked into?"
            }
          />
        </label>

        <label className="field">
          <span>Shared material{board ? "" : " (optional)"}</span>
          <textarea
            className="board-textarea"
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
            placeholder="Paste what every member reads. Stays on this machine; only search queries go out."
          />
          <small className="field-hint">
            {material.length.toLocaleString()} characters · read identically by
            every member.
          </small>
        </label>
      </div>

      {board ? (
        <div className="field">
          <span>Speed</span>
          <div className="board-picks">
            <label
              className={`board-pick${speed === "standard" ? " is-on" : ""}`}
            >
              <input
                type="radio"
                name="speed"
                checked={speed === "standard"}
                onChange={() => setSpeed("standard")}
              />
              <span>
                <strong>Standard</strong>
                <em>Research, independent opinions, then Chair&apos;s memo.</em>
              </span>
            </label>
            <label className={`board-pick${speed === "fast" ? " is-on" : ""}`}>
              <input
                type="radio"
                name="speed"
                checked={speed === "fast"}
                onChange={() => setSpeed("fast")}
              />
              <span>
                <strong>Fast</strong>
                <em>No web search. 1–2 members from the material alone.</em>
              </span>
            </label>
            <label className={`board-pick${speed === "deep" ? " is-on" : ""}`}>
              <input
                type="radio"
                name="speed"
                checked={speed === "deep"}
                onChange={() => setSpeed("deep")}
              />
              <span>
                <strong>Deep</strong>
                <em>Second research round targeting disagreements (~2× cost).</em>
              </span>
            </label>
          </div>
        </div>
      ) : null}

      <div className="field">
        <span>Members</span>
        <div className="board-picks">
          {members?.map((m) => (
            <label
              key={m.slug}
              className={`board-pick${picked.includes(m.slug) ? " is-on" : ""}`}
            >
              <input
                type="checkbox"
                checked={picked.includes(m.slug)}
                onChange={() => toggle(m.slug)}
              />
              <span>
                <strong>{m.name}</strong>
                <em>{m.title}</em>
              </span>
            </label>
          ))}
        </div>
        {members?.length === 0 ? (
          <small className="field-hint">
            No members yet. <Link href="/board/members">Create one</Link>.
          </small>
        ) : null}
        {tooMany ? (
          <small className="field-hint board-flag">
            Fast takes one or two members. Untick some, or choose Standard.
          </small>
        ) : null}
      </div>

      <details className="board-rules-drawer">
        <summary>
          <span>Session rules</span>
          <span className="board-rules-summary-meta">{rulesSummary}</span>
        </summary>
        <div className="board-rules-body">
          <div className="board-field-grid">
            <label className="field">
              <span>Model</span>
              <ModelSelect value={model} onChange={setModel} />
            </label>
            {fast ? null : (
              <>
                <label className="field">
                  <span>Searches per member</span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_LIMITS.searches}
                    value={searches}
                    onChange={(e) => setSearches(Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span>Pages read per search</span>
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
              <p className="board-member-meta">Extra rounds</p>
              <label className="field-checkbox">
                <input
                  type="checkbox"
                  checked={premortem}
                  onChange={(e) => setPremortem(e.target.checked)}
                />
                <span>
                  Premortem: each member assumes their advice failed and
                  explains why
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
                  Cross-examination: members read and answer each other&apos;s
                  opinions
                </span>
              </label>
              <label className="field-checkbox">
                <input
                  type="checkbox"
                  checked={generalist}
                  onChange={(e) => setGeneralist(e.target.checked)}
                />
                <span>
                  Also run a single generalist with the combined search budget
                  to compare
                </span>
              </label>
            </div>
          ) : null}

          {fast ? null : (
            <div className="board-rounds-pick">
              <p className="board-member-meta">Privacy &amp; search control</p>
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
                <span>
                  Sensitive material (all searches wait for approval)
                </span>
              </label>
              <p className="field-hint">
                Searches repeating names or figures from your material are
                always held for approval.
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
                  ? " · in use"
                  : ""}
              </summary>
              <p className="sheet-help">
                Give one member private material the others do not see. The
                generalist receives every dossier.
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

      <div className="board-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!ready || busy}
          onClick={start}
        >
          {busy ? "Starting…" : board ? "Convene the board" : "Start research"}
        </button>
      </div>
    </div>
  );
}
