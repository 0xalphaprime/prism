"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { boardApi, errorText } from "@/components/board/board-api";
import { DecisionCard } from "@/components/board/decision-card";
import { Prose } from "@/components/board/prose";
import { SPEED_LABEL } from "@/components/board/session-intake";
import {
  SawList,
  StepChip,
  StepError,
  plural,
  seconds,
  when,
} from "@/components/board/session-parts";
import {
  DossierNote,
  LessonsSection,
  OpenPoints,
  WrittenStep,
} from "@/components/board/session-rounds";
import {
  allMoves,
  chairMove,
  opinionCount,
  useSession,
  type StepRequest,
} from "@/components/board/use-session";
import type {
  GeneralistView,
  MemberPlan,
  OverlapReport,
  PlannedQuery,
  ResearchRecord,
  SessionMemberView,
  SessionView,
  StepState,
} from "@/lib/board/types";
import { modelLabel } from "@/lib/providers";

type Run = (request: StepRequest) => void;
type SeatViewMode = "opinions" | "trails";

function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function PlanSection({
  plan,
  planStep,
  researchStep,
  limit,
  onRetry,
  onApprove,
  onSkip,
  title = "Search plan",
  skipLabel = "Skip research",
  idleText = "Not written yet.",
}: {
  plan: MemberPlan | null;
  planStep: StepState;
  researchStep: StepState;
  limit: number;
  title?: string;
  skipLabel?: string;
  idleText?: string;
  onRetry: () => void;
  onApprove: (queries: PlannedQuery[]) => void;
  onSkip: () => void;
}) {
  const held = Boolean(
    plan &&
      !plan.approved &&
      researchStep.status === "idle" &&
      planStep.status === "done",
  );
  const [draft, setDraft] = useState<{
    source: MemberPlan;
    queries: PlannedQuery[];
  } | null>(null);
  const queries =
    held && draft && draft.source === plan ? draft.queries : (plan?.queries ?? []);
  const edit = (next: PlannedQuery[]) =>
    plan && setDraft({ source: plan, queries: next });
  const flaggedFor = (query: string) =>
    plan?.flagged.find((f) => f.query === query)?.terms ?? [];

  if (planStep.status === "skipped") return null;
  return (
    <section className="board-section">
      <h3>{title}</h3>
      {planStep.status === "idle" ? (
        <p className="sheet-help">{idleText}</p>
      ) : null}
      {planStep.status === "running" ? (
        <p className="sheet-help">Deciding what to look for…</p>
      ) : null}
      <StepError state={planStep} onRetry={onRetry} />

      {plan && planStep.status === "done" ? (
        <>
          {plan.queries.length === 0 && !held ? (
            <p className="sheet-help">Chose not to search.</p>
          ) : null}
          {held ? (
            <p className="board-hold">
              {plan.flagged.length
                ? "Held for you: a search repeats a name or figure from your material. Edit or remove it, then approve."
                : "Held for you: nothing is searched until you approve. You can edit or remove searches first."}
            </p>
          ) : null}
          <ol className="board-queries">
            {queries.map((q, i) => (
              <li key={i}>
                {held ? (
                  <div className="board-query-edit">
                    <input
                      value={q.query}
                      aria-label={`Search ${i + 1}`}
                      onChange={(e) =>
                        edit(
                          queries.map((item, j) =>
                            j === i ? { ...item, query: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => edit(queries.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="board-query">{q.query}</span>
                )}
                {q.where === "own" ? (
                  <span className="board-own">
                    Searches your own records, not the web
                  </span>
                ) : null}
                {q.why ? <span className="board-why">{q.why}</span> : null}
                {flaggedFor(q.query).length ? (
                  <span className="board-flag">
                    Repeats from your material: {flaggedFor(q.query).join(", ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          {held ? (
            <div className="board-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onApprove(queries)}
              >
                Approve and search
              </button>
              {queries.length < limit ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => edit([...queries, { query: "", why: "" }])}
                >
                  Add a search
                </button>
              ) : null}
              <button type="button" className="btn" onClick={onSkip}>
                {skipLabel}
              </button>
            </div>
          ) : null}
          {plan.editedByOwner ? (
            <p className="board-member-meta">You edited this list.</p>
          ) : null}
          <SawList state={planStep} />
        </>
      ) : null}
    </section>
  );
}

export function ResearchTrail({ record }: { record: ResearchRecord }) {
  const pageFor = (url: string) => record.pages.find((p) => p.url === url);
  const read = record.pages.filter((p) => !p.error).length;
  return (
    <div className="board-trail">
      <p className="board-member-meta">
        {plural(record.queries.length, "search", "searches")},{" "}
        {plural(read, "page")} read, in{" "}
        {seconds(record.startedAt, record.finishedAt)}. Limits:{" "}
        {record.limits.searches} searches, {record.limits.pagesPerSearch} pages
        each, {record.limits.pageChars.toLocaleString()} characters a page.
      </p>
      {record.queries.map((q, i) => (
        <div key={`${q.query}-${i}`} className="board-trail-query">
          <p className="board-query">
            {i + 1}. {q.query}
            <span className="board-member-meta">
              {" "}
              {seconds(q.startedAt, q.finishedAt)}
            </span>
            {q.where === "own" ? (
              <span className="board-own"> Your own records</span>
            ) : null}
          </p>
          {q.error ? <p className="board-flag">Search failed: {q.error}</p> : null}
          {!q.error && q.hits.length === 0 ? (
            <p className="board-member-meta">No results.</p>
          ) : null}
          <ul className="board-hits">
            {q.hits.map((hit) => {
              const page = hit.read ? pageFor(hit.url) : undefined;
              return (
                <li key={hit.url} className={hit.read ? "is-read" : ""}>
                  <div className="board-hit-head">
                    {page ? (
                      <span className="board-source-id">{page.id}</span>
                    ) : null}
                    <a href={hit.url} target="_blank" rel="noreferrer noopener">
                      {hit.title || hit.url}
                    </a>
                  </div>
                  <span className="board-hit-url">{hit.url}</span>
                  {page?.error ? (
                    <span className="board-flag">
                      Could not be read: {page.error}
                    </span>
                  ) : null}
                  {page && !page.error ? (
                    <details className="board-page">
                      <summary>
                        Read {page.chars.toLocaleString()} characters
                        {page.truncated ? " (cut at the limit)" : ""}
                        {page.via ? ` via ${page.via}` : ""}
                      </summary>
                      <pre>{page.text}</pre>
                    </details>
                  ) : null}
                  {!hit.read ? (
                    <span className="board-member-meta">
                      Not read: {hit.skipped ?? "skipped"}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ResearchSection({
  step,
  record,
  onRetry,
  onSkip,
  title = "Research trail",
  skipLabel = "Continue without research",
}: {
  step: StepState;
  record: ResearchRecord | null;
  onRetry: () => void;
  onSkip: () => void;
  title?: string;
  skipLabel?: string;
}) {
  if (step.status === "skipped" && !record) {
    return (
      <section className="board-section">
        <h3>Research</h3>
        <p className="sheet-help">
          No outside research. Working from the shared material alone.
        </p>
      </section>
    );
  }
  return (
    <section className="board-section">
      <h3>{title}</h3>
      {step.status === "idle" ? (
        <p className="sheet-help">Nothing searched yet.</p>
      ) : null}
      {step.status === "running" ? (
        <p className="sheet-help">Searching and reading…</p>
      ) : null}
      <StepError state={step} onRetry={onRetry}>
        <button type="button" className="btn btn-sm" onClick={onSkip}>
          {skipLabel}
        </button>
      </StepError>
      {record && step.status !== "running" ? (
        <ResearchTrail record={record} />
      ) : null}
    </section>
  );
}

function NotesSection({
  member,
  sealed,
  run,
}: {
  member: SessionMemberView;
  sealed: boolean;
  run: Run;
}) {
  const step = member.state.steps.notes;
  if (step.status === "skipped") return null;
  return (
    <section className="board-section">
      <h3>Research notes</h3>
      {step.status === "idle" ? (
        <p className="sheet-help">Written after research.</p>
      ) : null}
      {step.status === "running" ? (
        <p className="sheet-help">Writing notes…</p>
      ) : null}
      <StepError
        state={step}
        onRetry={() => run({ step: "notes", member: member.slug })}
      />
      {step.status === "done" && sealed ? (
        <p className="board-sealed">
          Written. Sealed until every member has given an opinion.
        </p>
      ) : null}
      {member.notes && step.status === "done" ? (
        <>
          <Prose text={member.notes} />
          <SawList state={step} />
        </>
      ) : null}
    </section>
  );
}

function OpinionSection({
  member,
  sealed,
  run,
}: {
  member: SessionMemberView;
  sealed: boolean;
  run: Run;
}) {
  const step = member.state.steps.opinion;
  const revisedStep = member.state.steps.revised;
  return (
    <section className="board-section board-opinion">
      <h3>Opinion</h3>
      {step.status === "idle" ? (
        <p className="sheet-help">
          Given after research, without seeing anyone else&apos;s.
        </p>
      ) : null}
      {step.status === "running" ? (
        <p className="sheet-help">Writing an opinion…</p>
      ) : null}
      <StepError
        state={step}
        onRetry={() => run({ step: "opinion", member: member.slug })}
      >
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => run({ step: "drop", member: member.slug })}
        >
          Continue without this member
        </button>
      </StepError>
      {step.status === "done" && sealed ? (
        <p className="board-sealed">
          Opinion is in. Sealed until every member has answered.
        </p>
      ) : null}
      {member.opinion && step.status === "done" && !member.revised ? (
        <>
          {revisedStep.status === "done" ? (
            <p className="board-member-meta">
              Second round turned up nothing new to read, so this first opinion
              stands.
            </p>
          ) : null}
          <Prose text={member.opinion} />
          <SawList state={step} />
        </>
      ) : null}
      {member.opinion && member.revised && step.status === "done" ? (
        <>
          <p className="board-member-meta">
            Revised after the second round of research. Read by the Chair.
          </p>
          <Prose text={member.revised} />
          <SawList state={revisedStep} />
          <details className="board-page">
            <summary>First opinion, before the second round</summary>
            <Prose text={member.opinion} />
            <SawList state={step} />
          </details>
        </>
      ) : null}
    </section>
  );
}

/** The Deep speed's second round: a search plan aimed at the open points, then more research. */
function SecondRound({
  member,
  view,
  run,
}: {
  member: SessionMemberView;
  view: SessionView;
  run: Run;
}) {
  const { plan2, research2, revised } = member.state.steps;
  if (plan2.status === "skipped") return null;
  const slug = member.slug;
  const skip = () =>
    run({
      step: "research2",
      member: slug,
      body: { approve: true, queries: [], force: true },
    });
  return (
    <div className="board-round" data-round="second">
      <p className="board-round-head">Second round</p>
      <PlanSection
        title="Second search plan"
        skipLabel="Skip the second round"
        idleText="Written once the Chair has listed what the members disagree on."
        plan={member.plan2}
        planStep={plan2}
        researchStep={research2}
        limit={view.limits.searches}
        onRetry={() => run({ step: "plan2", member: slug })}
        onApprove={(queries) =>
          run({
            step: "research2",
            member: slug,
            body: { approve: true, queries },
          })
        }
        onSkip={skip}
      />
      {plan2.status === "done" ? (
        <ResearchSection
          title="Second research trail"
          skipLabel="Continue without a second round"
          step={research2}
          record={member.research2}
          onRetry={() => run({ step: "research2", member: slug })}
          onSkip={skip}
        />
      ) : null}
      {revised.status === "running" ? (
        <p className="sheet-help">Revising the opinion…</p>
      ) : null}
      <StepError
        state={revised}
        onRetry={() => run({ step: "revised", member: slug })}
      />
    </div>
  );
}

export function OverlapCard({
  overlap,
  view,
}: {
  overlap: OverlapReport;
  view: SessionView;
}) {
  const researched = view.members.filter((m) => m.research).length;
  if (researched < 2) return null;
  const name = (slug: string) =>
    view.members.find((m) => m.slug === slug)?.name ?? slug;
  return (
    <div className="board-card">
      <h2>Source overlap</h2>
      <p className="board-overlap-figure">
        <strong>{Math.round(overlap.figure * 100)}%</strong>
        <span>
          {overlap.shared.length} of {plural(overlap.distinct, "source")} pulled
          by more than one member. Low overlap means independent investigation.
        </span>
      </p>
      {overlap.shared.length ? (
        <ul className="board-shared">
          {overlap.shared.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                {s.title || s.url}
              </a>
              <span className="board-member-meta">
                {" "}
                {s.members.map(name).join(", ")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function MemberColumn({
  member,
  view,
  mode,
  run,
  onChange,
}: {
  member: SessionMemberView;
  view: SessionView;
  mode: SeatViewMode;
  run: Run;
  onChange: (next: SessionView) => void;
}) {
  const steps = member.state.steps;
  const board = view.kind === "board";
  const slug = member.slug;
  const chips: Array<[string, StepState]> = [
    ["Search plan", steps.plan],
    ["Research", steps.research],
    ["Notes", steps.notes],
  ];
  if (board) chips.push(["Opinion", steps.opinion]);
  const later: Array<[string, StepState]> = [
    ["Second plan", steps.plan2],
    ["Second research", steps.research2],
    ["Revised opinion", steps.revised],
    ["Premortem", steps.premortem],
    ["Cross-examination", steps.cross],
  ];
  for (const [label, state] of later)
    if (state.status !== "skipped") chips.push([label, state]);
  const dropped = Boolean(member.state.dropped);
  const chairDone = view.chair?.state.memo.status === "done";

  return (
    <article
      className={`board-seat${dropped ? " is-dropped" : ""}`}
      data-member={slug}
    >
      <header className="board-seat-head">
        <div className="board-seat-head-left">
          <span className="board-monogram" aria-hidden>
            {monogram(member.name)}
          </span>
          <div>
            <h2>{member.name}</h2>
            <p className="board-member-title">{member.title}</p>
          </div>
        </div>
        <Link href={`/board/members?m=${slug}`} className="board-seat-link">
          Edit
        </Link>
      </header>

      {dropped ? (
        <div className="board-hold">
          Left out of this session. The Chair does not read this member.
          <div className="board-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => run({ step: "restore", member: slug })}
            >
              Bring back
            </button>
          </div>
        </div>
      ) : null}

      <div className="board-steps">
        {chips.map(([label, state]) => (
          <StepChip key={label} label={label} state={state} />
        ))}
      </div>

      {member.dossier ? <DossierNote text={member.dossier} /> : null}

      {mode === "opinions" && board ? (
        <>
          <OpinionSection member={member} sealed={view.sealed} run={run} />
          <WrittenStep
            title="Premortem"
            state={steps.premortem}
            text={member.premortem}
            idleText="Written once this member's opinion is final: suppose the advice was followed and it failed."
            busyText="Imagining how this fails…"
            onRetry={() => run({ step: "premortem", member: slug })}
          />
          <WrittenStep
            title="Cross-examination"
            state={steps.cross}
            text={member.cross}
            idleText="Starts once every opinion is final. The only time a member reads the others' opinions."
            busyText="Reading the other opinions…"
            onRetry={() => run({ step: "cross", member: slug })}
          />
          {chairDone && !dropped ? (
            <LessonsSection
              id={view.id}
              member={member}
              run={run}
              onChange={onChange}
            />
          ) : null}
        </>
      ) : (
        <>
          <PlanSection
            plan={member.plan}
            planStep={steps.plan}
            researchStep={steps.research}
            limit={view.limits.searches}
            onRetry={() => run({ step: "plan", member: slug })}
            onApprove={(queries) =>
              run({
                step: "research",
                member: slug,
                body: { approve: true, queries },
              })
            }
            onSkip={() => run({ step: "skip-research", member: slug })}
          />
          <ResearchSection
            step={steps.research}
            record={member.research}
            onRetry={() => run({ step: "research", member: slug })}
            onSkip={() => run({ step: "skip-research", member: slug })}
          />
          <NotesSection member={member} sealed={view.sealed} run={run} />
          {board ? (
            <SecondRound member={member} view={view} run={run} />
          ) : null}
        </>
      )}

      {steps.plan.status === "done" && !dropped ? (
        <div className="board-actions board-seat-foot">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => run({ step: "plan", member: slug })}
          >
            Start this member again
          </button>
        </div>
      ) : null}
    </article>
  );
}

function ChairCard({ view, run }: { view: SessionView; run: Run }) {
  if (!view.chair) return null;
  const { memo, map } = view.chair.state;
  const { done, total } = opinionCount(view);
  const next = chairMove(view);
  return (
    <article className="board-memo" data-seat="chair">
      <header className="board-seat-head">
        <div>
          <p className="sheet-kicker">Synthesis</p>
          <h2>Chair&apos;s memo</h2>
          <p className="board-member-title">
            Reads every opinion and cited source. Does not read raw notes.
          </p>
        </div>
        <div className="board-steps">
          {map.status !== "skipped" ? (
            <StepChip label="Open points" state={map} />
          ) : null}
          <StepChip label="Memo" state={memo} />
        </div>
      </header>
      {memo.status === "idle" && done < total ? (
        <p className="sheet-help">
          Written once every opinion is in ({done} of {total} so far).
        </p>
      ) : null}
      {memo.status === "idle" && done === total && next.kind === "waiting" ? (
        <p className="sheet-help">
          Written after the later rounds: {next.reason.toLowerCase()}.
        </p>
      ) : null}
      <OpenPoints view={view} onRetry={() => run({ step: "map" })} />
      {memo.status === "running" ? (
        <p className="sheet-help">Reading the opinions…</p>
      ) : null}
      <StepError state={memo} onRetry={() => run({ step: "chair" })} />
      {view.chair.memo && memo.status === "done" ? (
        <>
          <Prose text={view.chair.memo} />
          <SawList state={memo} />
          <div className="board-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => run({ step: "chair" })}
            >
              Rewrite memo
            </button>
          </div>
        </>
      ) : null}
    </article>
  );
}

function GeneralistCard({
  generalist,
  run,
}: {
  generalist: GeneralistView;
  run: Run;
}) {
  const { plan, research, memo } = generalist.state.steps;
  return (
    <article className="board-memo" data-seat="generalist">
      <header className="board-seat-head">
        <div>
          <p className="sheet-kicker">Control baseline</p>
          <h2>The generalist</h2>
          <p className="board-member-title">
            Single adviser, same material, up to {generalist.limits.searches}{" "}
            searches.
          </p>
        </div>
        <StepChip label="Memo" state={memo} />
      </header>
      {memo.status === "idle" &&
      research.status !== "error" &&
      plan.status !== "error" ? (
        <p className="sheet-help">Written after its own research.</p>
      ) : null}
      {memo.status === "running" ? (
        <p className="sheet-help">Writing the memo…</p>
      ) : null}
      <StepError state={memo} onRetry={() => run({ step: "generalist-memo" })} />
      {generalist.memo && memo.status === "done" ? (
        <>
          <Prose text={generalist.memo} />
          <SawList state={memo} />
        </>
      ) : null}
      <details
        className="board-page"
        open={
          Boolean(generalist.plan && !generalist.plan.approved) ||
          research.status === "error" ||
          plan.status === "error"
        }
      >
        <summary>The generalist&apos;s research</summary>
        <div className="board-generalist-research">
          <PlanSection
            plan={generalist.plan}
            planStep={plan}
            researchStep={research}
            limit={generalist.limits.searches}
            onRetry={() => run({ step: "generalist-plan" })}
            onApprove={(queries) =>
              run({
                step: "generalist-research",
                body: { approve: true, queries },
              })
            }
            onSkip={() => run({ step: "generalist-skip-research" })}
          />
          <ResearchSection
            step={research}
            record={generalist.research}
            onRetry={() => run({ step: "generalist-research" })}
            onSkip={() => run({ step: "generalist-skip-research" })}
          />
        </div>
      </details>
    </article>
  );
}

function WhoSawWhat({ view }: { view: SessionView }) {
  const rows: Array<{ who: string; step: string; state: StepState }> = [];
  for (const m of view.members) {
    rows.push({ who: m.name, step: "Search plan", state: m.state.steps.plan });
    rows.push({ who: m.name, step: "Notes", state: m.state.steps.notes });
    rows.push({ who: m.name, step: "Opinion", state: m.state.steps.opinion });
    rows.push({
      who: m.name,
      step: "Second search plan",
      state: m.state.steps.plan2,
    });
    rows.push({
      who: m.name,
      step: "Revised opinion",
      state: m.state.steps.revised,
    });
    rows.push({
      who: m.name,
      step: "Premortem",
      state: m.state.steps.premortem,
    });
    rows.push({
      who: m.name,
      step: "Cross-examination",
      state: m.state.steps.cross,
    });
    if (m.lessons)
      rows.push({ who: m.name, step: "Lessons", state: m.lessons.state });
  }
  if (view.chair) {
    rows.push({
      who: "Chair",
      step: "Open points",
      state: view.chair.state.map,
    });
    rows.push({ who: "Chair", step: "Memo", state: view.chair.state.memo });
  }
  if (view.generalist) {
    rows.push({
      who: "Generalist",
      step: "Search plan",
      state: view.generalist.state.steps.plan,
    });
    rows.push({
      who: "Generalist",
      step: "Memo",
      state: view.generalist.state.steps.memo,
    });
  }
  const shown = rows.filter(
    (r) => r.state.status === "done" && r.state.saw?.length,
  );
  if (!shown.length) return null;
  return (
    <details className="board-card board-who">
      <summary>
        <h2>Who saw what</h2>
      </summary>
      <table>
        <thead>
          <tr>
            <th>Who</th>
            <th>Step</th>
            <th>Was given</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={`${r.who}-${r.step}`}>
              <td>{r.who}</td>
              <td>{r.step}</td>
              <td>{r.state.saw?.join(" · ") || "Nothing"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function SessionWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const { view, error, setError, runStep, apply, driving, setDriving, working } =
    useSession(id);
  const [userSeatMode, setUserSeatMode] = useState<SeatViewMode | null>(null);
  const [trailFilter, setTrailFilter] = useState<string>("all");

  if (!view) {
    return (
      <section className="page-workspace board-workspace">
        {error ? (
          <p className="board-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="sheet-help">Loading…</p>
        )}
      </section>
    );
  }

  const board = view.kind === "board";
  const moves = allMoves(view);
  const runnable = moves.some((m) => m.kind === "run");
  const waiting = moves.filter((m) => m.kind === "owner").length;
  const stopped = moves.filter((m) => m.kind === "stopped").length;
  const allDone = moves.every((m) => m.kind === "finished");
  const started =
    view.members.some((m) =>
      Object.values(m.state.steps).some(
        (s) => !["idle", "skipped"].includes(s.status),
      ),
    ) ||
    Boolean(
      view.generalist && view.generalist.state.steps.plan.status !== "idle",
    );
  const { done, total } = opinionCount(view);

  // Default to trails when this is a research-only trial or when search plans await approval.
  const seatMode: SeatViewMode =
    userSeatMode ?? (!board || waiting > 0 ? "trails" : "opinions");

  const visibleMembers =
    seatMode === "trails" && trailFilter !== "all"
      ? view.members.filter((m) => m.slug === trailFilter)
      : view.members;

  const run: Run = (request) => {
    setDriving(true);
    void runStep(request);
  };

  const remove = async () => {
    if (
      !window.confirm(
        "Remove this session? Its folder is moved to the trash folder.",
      )
    )
      return;
    try {
      await boardApi(`/api/board/sessions/${id}`, { method: "DELETE" });
      router.push(board ? "/board" : "/board/research");
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section
      className={`page-workspace board-workspace${view.members.length > 2 ? " is-wide" : ""}`}
    >
      <header className="page-workspace-header">
        <div>
          <p className="sheet-kicker">
            {board
              ? `Board session · ${SPEED_LABEL[view.speed ?? "standard"]}`
              : "Research trial"}
          </p>
          <h1>{view.title}</h1>
          <p className="sheet-help">
            {when(view.createdAt)} · {modelLabel(view.model)}
            {board && view.chairModel ? ` · Chair ${modelLabel(view.chairModel)}` : ""}
            {board && view.speed === "fast"
              ? " · no outside research"
              : view.approveSearches
                ? " · searches wait for approval"
                : " · searches run automatically"}
            {view.sensitive ? " · sensitive" : ""}
            {view.rounds?.premortem ? " · premortem" : ""}
            {view.rounds?.crossExam ? " · cross-exam" : ""}
          </p>
        </div>
        <div className="board-actions">
          {working ? (
            <span className="board-dirty is-dirty">Working…</span>
          ) : null}
          {!working && allDone ? (
            <span className="board-dirty">Finished</span>
          ) : null}
          {runnable && !(driving && working) ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setDriving(true)}
            >
              {started ? "Continue" : board ? "Run the board" : "Run research"}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={remove}>
            Remove
          </button>
        </div>
      </header>

      {error ? (
        <p className="board-error" role="alert">
          {error}
        </p>
      ) : null}
      {waiting && !working ? (
        <p className="board-hold">
          {plural(waiting, "search plan is", "search plans are")} waiting for
          your approval.
        </p>
      ) : null}
      {stopped && !working ? (
        <p className="board-hold">
          {plural(stopped, "step")} failed. Each one has a &quot;Try again&quot;
          button where it stopped.
        </p>
      ) : null}
      {board && view.sealed && started ? (
        <p className="board-sealed">
          Opinions are sealed: {done} of {total} in. Notes and opinions open
          together once every member has answered.
        </p>
      ) : null}

      <div className="board-card">
        <h2>{board ? "The decision" : "Question"}</h2>
        <div className="board-prose">{view.question}</div>
        {view.material.trim() ? (
          <details className="board-page">
            <summary>
              Shared material ({view.material.length.toLocaleString()}{" "}
              characters)
            </summary>
            <pre>{view.material}</pre>
          </details>
        ) : (
          <p className="board-member-meta">No shared material was given.</p>
        )}
        {view.standing?.trim() ? (
          <details className="board-page">
            <summary>
              Standing context ({view.standing.length.toLocaleString()}{" "}
              characters)
            </summary>
            <pre>{view.standing}</pre>
          </details>
        ) : null}
        <p className="board-path">
          Folder: <code>{view.dir}</code>
        </p>
      </div>

      {/* Hero Band: Chair's Memo + Your Decision */}
      {board ? (
        <div className="board-hero-band">
          <div className={`board-memos${view.generalist ? " is-pair" : ""}`}>
            <ChairCard view={view} run={run} />
            {view.generalist ? (
              <GeneralistCard generalist={view.generalist} run={run} />
            ) : null}
          </div>
          <DecisionCard
            id={id}
            chairDone={view.chair?.state.memo.status === "done"}
          />
        </div>
      ) : null}

      {/* Deliberation View Switcher */}
      {board ? (
        <div className="board-view-bar">
          <div
            className="board-view-toggle"
            role="tablist"
            aria-label="Member view"
          >
            <button
              type="button"
              role="tab"
              aria-selected={seatMode === "opinions"}
              className={`board-view-btn${seatMode === "opinions" ? " is-active" : ""}`}
              onClick={() => setUserSeatMode("opinions")}
            >
              Compare opinions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={seatMode === "trails"}
              className={`board-view-btn${seatMode === "trails" ? " is-active" : ""}`}
              onClick={() => setUserSeatMode("trails")}
            >
              Inspect research trails{waiting ? ` (${waiting} held)` : ""}
            </button>
          </div>

          {seatMode === "trails" && view.members.length > 1 ? (
            <div
              className="board-member-switcher"
              role="group"
              aria-label="Filter member trail"
            >
              <button
                type="button"
                className={`btn btn-sm${trailFilter === "all" ? " btn-accent" : " btn-ghost"}`}
                onClick={() => setTrailFilter("all")}
              >
                All members
              </button>
              {view.members.map((m) => (
                <button
                  key={m.slug}
                  type="button"
                  className={`btn btn-sm${trailFilter === m.slug ? " btn-accent" : " btn-ghost"}`}
                  onClick={() => setTrailFilter(m.slug)}
                >
                  {m.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="board-seats">
        {visibleMembers.map((member) => (
          <MemberColumn
            key={member.slug}
            member={member}
            view={view}
            mode={seatMode}
            run={run}
            onChange={apply}
          />
        ))}
      </div>

      {seatMode === "trails" ? (
        <>
          <OverlapCard overlap={view.overlap} view={view} />
          {board ? <WhoSawWhat view={view} /> : null}
        </>
      ) : null}
    </section>
  );
}
