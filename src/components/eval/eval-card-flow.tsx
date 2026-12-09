"use client";

import Link from "next/link";
import { Prose } from "@/components/board/prose";
import { CopyButton } from "@/components/run/copy-button";
import { buildDecisionNotes } from "@/lib/eval/decision";
import {
  beforeAfterPairs,
  failureClusters,
  summarizeArchitectures,
  winnerLine,
} from "@/lib/eval/stats";
import { cardTranscript } from "@/lib/eval/transcript";
import type {
  EvalArchitectureId,
  EvalItem,
  ExperimentRecord,
} from "@/lib/eval/types";

function fmt(score: number | null | undefined) {
  if (score == null) return "—";
  return score.toFixed(2);
}

function fmtLift(lift: number | null | undefined) {
  if (lift == null) return "—";
  const sign = lift > 0 ? "+" : "";
  return `${sign}${lift.toFixed(2)}`;
}

function pct(score: number | null | undefined) {
  if (score == null) return 0;
  const normalized = score <= 1 ? score * 100 : Math.min(100, score);
  return Math.max(0, Math.min(100, normalized));
}

export function EvalCardFlow({
  focused,
  item,
  live,
  onOpenArchitecture,
}: {
  focused: ExperimentRecord;
  item?: EvalItem;
  live?: boolean;
  onOpenArchitecture?: (id: EvalArchitectureId) => void;
}) {
  const itemId = focused.cells[0]?.itemId;
  const summaries = summarizeArchitectures(focused);
  const clusters = failureClusters(focused);
  const pairs = beforeAfterPairs(focused);
  const decisions = buildDecisionNotes(focused);

  return (
    <>
      <section className="eval-card">
        <div className="eval-card-head">
          <div>
            <p className="sheet-kicker">Active evaluation card</p>
            <h2>{itemId ?? "Current card"}</h2>
          </div>
          <CopyButton
            label="Copy transcript"
            text={cardTranscript(focused, item)}
            className="btn btn-sm"
            title="Copy this card’s prompt, hops, and exhaust"
          />
        </div>
        <p className="eval-flow-prompt">
          {item?.prompt?.trim() || "No prompt on this card."}
        </p>
      </section>

      <section className="eval-card">
        <div>
          <p className="sheet-kicker">Comparison matrix</p>
          <h2>Through architectures</h2>
        </div>
        <p className="eval-winner-line">{winnerLine(summaries)}</p>
        {decisions.length ? (
          <ul className="eval-decision">
            {decisions.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}

        <div className="eval-flow">
          {focused.architectureIds.map((architectureId) => {
            const cell = focused.cells.find(
              (c) => c.architectureId === architectureId && c.rep === 1,
            );
            const summary = summaries.find(
              (s) => s.architectureId === architectureId,
            );
            const lift = cell?.lift;
            const liftClass =
              lift == null
                ? ""
                : lift > 0.005
                  ? " is-pos"
                  : lift < -0.005
                    ? " is-neg"
                    : "";

            return (
              <article key={architectureId} className="eval-flow-col">
                <div className="eval-flow-col-head">
                  <strong>{summary?.name ?? architectureId}</strong>
                  <span className="eval-tags">{cell?.status ?? "idle"}</span>
                </div>

                <div className="eval-metrics-grid">
                  <div className="eval-score-row">
                    <span className="eval-score-label">First</span>
                    <div className="eval-score-track">
                      <div
                        className="eval-score-fill"
                        style={{ width: `${pct(cell?.firstPass.score)}%` }}
                      />
                    </div>
                    <span className="eval-score-val">
                      {fmt(cell?.firstPass.score)}
                    </span>
                  </div>

                  {architectureId !== "eval-baseline" ? (
                    <div className="eval-score-row">
                      <span className="eval-score-label">Revised</span>
                      <div className="eval-score-track">
                        <div
                          className="eval-score-fill is-revised"
                          style={{ width: `${pct(cell?.revised?.score)}%` }}
                        />
                      </div>
                      <span className="eval-score-val">
                        {fmt(cell?.revised?.score)}
                      </span>
                    </div>
                  ) : null}

                  <div className="eval-lift-row">
                    <span className="eval-score-label">Lift</span>
                    <span className={`eval-lift-badge${liftClass}`}>
                      {fmtLift(lift)}
                    </span>
                  </div>
                </div>

                <div className="eval-hop-block">
                  <span className="eval-hop-kicker">First pass</span>
                  {cell?.firstPass.output ? (
                    <div className="eval-flow-hop">
                      <Prose text={cell.firstPass.output} />
                    </div>
                  ) : (
                    <p className="sheet-help">Waiting on first hop.</p>
                  )}
                </div>

                {cell?.revised?.output ? (
                  <div className="eval-hop-block">
                    <span className="eval-hop-kicker">Revised pass</span>
                    <div className="eval-flow-hop">
                      <Prose text={cell.revised.output} />
                    </div>
                  </div>
                ) : architectureId !== "eval-baseline" ? (
                  <p className="sheet-help">Revised hop not in yet.</p>
                ) : null}

                {live && onOpenArchitecture ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenArchitecture(architectureId)}
                  >
                    Open in Lab
                  </button>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="eval-card">
        <h2>Failure clusters</h2>
        {clusters.length ? (
          <ul>
            {clusters.map((cluster) => (
              <li key={cluster.tag}>
                <strong>{cluster.tag}</strong>{" "}
                {Object.entries(cluster.byArch)
                  .map(([arch, n]) => `${arch} ${n}`)
                  .join(" · ")}
              </li>
            ))}
          </ul>
        ) : (
          <p className="sheet-help">No failure tags yet.</p>
        )}
      </section>

      {pairs.length ? (
        <section className="eval-card">
          <h2>Before / after</h2>
          {pairs.map((pair) => (
            <article key={pair.cellId} className="eval-pair">
              <div className="eval-pair-body">
                <div>
                  <h3>
                    {pair.architectureId} · first · {fmt(pair.firstScore)}
                  </h3>
                  <pre>{pair.first || "(empty)"}</pre>
                </div>
                <div>
                  <h3>Revised · {fmt(pair.revisedScore)}</h3>
                  <pre>{pair.revised || "(empty)"}</pre>
                </div>
                <Link href="/trace" className="btn btn-sm">
                  Open Trace
                </Link>
              </div>
            </article>
          ))}
        </section>
      ) : null}
    </>
  );
}
