"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { boardApi, errorText } from "@/components/board/board-api";
import { SearchStatus } from "@/components/board/search-status";
import { SessionIntake, SPEED_LABEL } from "@/components/board/session-intake";
import type { DecisionRow, SessionSummary } from "@/lib/board/types";

function StandingCard() {
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const data = await boardApi<{ standing: string; file: string }>("/api/board/standing");
        if (cancelled) return;
        setSaved(data.standing);
        setText(data.standing);
        setFile(data.file);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await boardApi<{ standing: string }>("/api/board/standing", {
        method: "PUT",
        body: { standing: text },
      });
      setSaved(data.standing);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const dirty = saved !== null && text !== saved;
  return (
    <details className="board-card board-standing">
      <summary>
        <h2>Standing Context ({text.length.toLocaleString()} chars)</h2>
      </summary>
      <p className="sheet-help">
        Baseline facts about you and the business copied into every session and read by every seat,
        the Chair, and the generalist.
      </p>
      {error ? (
        <p className="board-error" role="alert">
          {error}
        </p>
      ) : null}
      <textarea
        className="board-textarea board-standing-text"
        aria-label="Standing context"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Leave empty if you prefer putting everything in the shared dossier each time."
      />
      <div className="board-actions">
        <button type="button" className="btn btn-accent" disabled={!dirty || busy} onClick={save}>
          {busy ? "SAVING…" : "SAVE STANDING"}
        </button>
        <span className={`board-dirty${dirty ? " is-dirty" : ""}`}>
          {dirty ? "UNSAVED CHANGES" : saved !== null ? `${text.length.toLocaleString()} CHARS` : ""}
        </span>
      </div>
      {file ? (
        <p className="board-path">
          FILE: <code>{file}</code>
        </p>
      ) : null}
    </details>
  );
}

export function BoardHome() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [decisions, setDecisions] = useState<DecisionRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const data = await boardApi<{ sessions: SessionSummary[] }>("/api/board/sessions");
        if (cancelled) return;
        setSessions(data.sessions.filter((row) => row.kind === "board"));
        const decided = await boardApi<{ decisions: DecisionRow[] }>("/api/board/decisions");
        if (!cancelled) setDecisions(decided.decisions);
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const looseBySession = new Set(
    decisions.filter((row) => row.looseEnd).map((row) => row.id),
  );
  const statusBySession = new Map(
    decisions.map((row) => [row.id, row.decision.status]),
  );
  const looseCount = looseBySession.size;

  const flightLog = (
    <div className="hw-panel">
      <div className="hw-panel-bar">
        <span>
          <span
            className={`hw-led ${looseCount > 0 ? "is-gold" : "is-green"}`}
            aria-hidden
          />{" "}
          FLIGHT LOG // SESSIONS &amp; LOOSE ENDS
        </span>
        <span>{looseCount > 0 ? `${looseCount} CALL DUE` : `${sessions?.length ?? 0} TOTAL`}</span>
      </div>
      <div style={{ padding: "0.35rem 0.55rem 0.65rem" }}>
        {sessions === null ? (
          <p className="sheet-help" style={{ padding: "0.5rem" }}>
            Loading flight log…
          </p>
        ) : sessions.length === 0 ? (
          <p className="sheet-help" style={{ padding: "0.5rem" }}>
            No deliberations logged yet. Enter a decision on the Input Deck and press ▶ CONVENE
            BOARD.
          </p>
        ) : (
          <table className="board-log-table">
            <thead>
              <tr>
                <th>DECISION / SEATS</th>
                <th>MODE</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {sessions.slice(0, 12).map((s) => {
                const isLoose = looseBySession.has(s.id);
                const decisionStatus = statusBySession.get(s.id);
                const tagCls = isLoose
                  ? "is-hold"
                  : decisionStatus === "decided" || s.finished
                    ? "is-ok"
                    : "is-idle";
                const tagText = isLoose
                  ? "CALL DUE"
                  : decisionStatus
                    ? decisionStatus.toUpperCase()
                    : s.finished
                      ? "FINISHED"
                      : "ACTIVE";
                return (
                  <tr key={s.id} className={isLoose ? "is-loose" : undefined}>
                    <td>
                      <Link href={`/board/session/${s.id}`} className="board-log-link">
                        {s.title}
                      </Link>
                      <div className="board-log-sub">
                        {s.members.length} SEATS ·{" "}
                        {new Date(s.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td>{SPEED_LABEL[s.speed ?? "standard"]}</td>
                    <td>
                      <span className={`board-tag ${tagCls}`}>{tagText}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );

  return (
    <section className="page-workspace board-workspace">
      <header className="page-workspace-header">
        <div>
          <p className="sheet-kicker">BOARD-CONSOLE // INDEPENDENT DELIBERATION</p>
          <h1>Personal Board Console</h1>
          <p className="sheet-help">
            Arm persistent advisory seats above. Each seat reads the same dossier and writes an
            isolated opinion before the Chair synthesizes disagreements.
          </p>
        </div>
        <div className="board-actions">
          <Link href="/board/decisions" className="btn">
            DECISIONS {looseCount > 0 ? `(${looseCount} DUE)` : ""}
          </Link>
          <Link href="/board/members" className="btn">
            EDIT SEATS
          </Link>
        </div>
      </header>

      <SearchStatus />

      {error ? (
        <p className="board-error" role="alert">
          {error}
        </p>
      ) : null}

      <SessionIntake kind="board" rightSlot={flightLog} />

      <StandingCard />
    </section>
  );
}
