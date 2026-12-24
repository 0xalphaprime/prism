import { createHash, randomUUID } from "node:crypto";
import {
  link,
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { parseModelRef } from "../providers";
import { chatCompletion, resolveProvider } from "./providers";
import {
  files,
  roles,
  edges,
  instruction,
  integrate,
  ready,
  results,
  sample,
  type Action,
  type Phase,
  type Event,
  type Job,
  type Result,
  type Role,
  type Run,
  type Target,
} from "../swarm";

export class SwarmError extends Error {}
function requireThat(value: unknown, reason: string): asserts value {
  if (!value) throw new SwarmError(reason);
}
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && Number(v) >= 0;
const clean = (s: string) =>
  s
    .trim()
    .replace(/^```[\w-]*\s*\n([\s\S]*?)\n```$/, "$1")
    .trim();
export type Packet = {
  role: Role;
  system: string;
  prompt: string;
  model: string;
  revision: number;
};
type Answer = {
  model: string;
  content: string;
  usage: unknown;
  finishReason?: string;
};
export type Adapter = (p: Packet) => Promise<Answer>;
const maxOutput = 2048;
const recipe = (target: Target) =>
  hash([
    "studio/1",
    maxOutput,
    edges,
    roles.map((role) => instruction(target, role)),
  ]);
export function models() {
  const model = process.env.PRISM_SWARM_MODEL?.trim() || "";
  const reviewer = process.env.PRISM_SWARM_REVIEW_MODEL?.trim() || model;
  const valid = [model, reviewer].every((name) => {
    const ref = parseModelRef(name);
    return (
      ref &&
      /^[\w.:/@-]{1,150}$/.test(name) &&
      resolveProvider(ref.provider)?.hasKey
    );
  });
  return valid ? { model, reviewer } : null;
}
const complete: Adapter = async (packet) => {
  const ref = parseModelRef(packet.model);
  if (!ref) throw Error("Invalid model");
  return chatCompletion({
    ...ref,
    max_tokens: maxOutput,
    messages: [
      { role: "system", content: packet.system },
      { role: "user", content: packet.prompt },
    ],
    signal: AbortSignal.timeout(120000),
  });
};
export function measure(usage: unknown): number | null {
  const u = usage as Record<string, unknown> | null;
  if (!u || typeof u !== "object") return null;
  const input = u.prompt_tokens ?? u.input_tokens,
    output = u.completion_tokens ?? u.output_tokens;
  if (!count(input) || !count(output) || !input || !output) return null;
  let total = input + output;
  // OpenAI's cached tokens are included in prompt_tokens; Anthropic reports them separately.
  if (u.prompt_tokens === undefined) {
    for (const k of ["cache_creation_input_tokens", "cache_read_input_tokens"])
      if (k in u) {
        const n = u[k];
        if (!count(n)) return null;
        total += n;
      }
  }
  if ("total_tokens" in u && u.total_tokens !== total) return null;
  return count(total) ? total : null;
}

// A deterministic local exercise, not fabricated model calls or token readings.
function practice(p: Packet): string {
  switch (p.role) {
    case "lead":
      return "Use a header with the departure time, a main packing list and a collapsible rain plan. Use only tag selectors. Keep the route and time visible at phone width.";
    case "first":
      return `<header><small>TRAIL NOTES / 01</small><h1>Juniper Ridge</h1><p>Night walk · Meet at 7:30 pm at the east gate.</p></header>\n<main><h2>Pack light</h2><ul><li>Red headlamp</li><li>Warm layer</li><li>Water bottle</li></ul>${p.revision > 1 ? "<details><summary>Rain plan</summary><p>Meet in the lodge instead for a guided star map session.</p></details>" : ""}</main>`;
    case "second":
      return `*{box-sizing:border-box}body{margin:0;background:#122827;color:#e0f6dc;font:16px/1.55 system-ui}header,main{padding:22px clamp(16px,6vw,52px);max-width:720px;margin:auto}header{background:radial-gradient(circle at 85% 28px,#f3c674 16px,transparent 17px),linear-gradient(160deg,#295154,#122827)}small,summary{color:#f3c674;letter-spacing:.1em;font-weight:bold}h1{font:normal clamp(32px,7vw,54px)/1 Georgia;margin:24px 0 12px}h2{font-size:20px;margin:0}ul{padding-left:20px}summary{cursor:pointer;padding:10px 0;border-top:1px solid #457376}p{margin:0}`;
    case "product":
      return /rain plan/i.test(JSON.parse(p.prompt).files[0])
        ? "Pass · All three requested details are present."
        : "Hold · The rain plan is missing. Add the indoor alternative.";
    case "quality":
      return JSON.parse(p.prompt).files[1].includes("clamp(")
        ? "Pass · The heading and gutters use fluid sizing."
        : "Hold · Provide responsive sizes.";
    default:
      throw Error("Unexpected local role");
  }
}
function packet(
  job: Job,
  events: Event[],
  role: Role,
  revision: number,
): Packet {
  const rows = results(events.filter((e) => e.rev === revision));
  const get = (r: Role) => rows.find((row) => row.role === r)?.output;
  const review = role === "product" || role === "quality";
  const last = results(events.filter((e) => e.rev === revision - 1));
  const context = review
    ? { files: [get("first"), get("second")] }
    : {
        fixes: last.filter((r) => r.verdict === "hold").map((r) => r.output),
        previous: last.find((r) => r.role === role)?.output,
        contract: get("lead"),
      };
  return {
    role,
    revision,
    model: review ? job.reviewer : job.model,
    system: instruction(job.target, role),
    prompt: JSON.stringify({
      brief: job.brief,
      assignment: job.directions[role],
      ...context,
    }),
  };
}
async function execute(
  p: Packet,
  live: boolean,
  adapter: Adapter,
): Promise<Result> {
  const start = Date.now();
  let used: number | null = live ? null : 0,
    model = live ? p.model : "Local rules";
  const result = (output: string, verdict: Result["verdict"]): Result => ({
    role: p.role,
    output,
    verdict,
    used,
    model,
    elapsed: Date.now() - start,
  });
  try {
    let output: string;
    if (live) {
      const answer = await adapter(p);
      used = measure(answer.usage);
      if (used === null)
        return result(
          "Usage missing or inconsistent. No automatic retry.",
          "error",
        );
      model = answer.model;
      if (!["stop", "end_turn"].includes(answer.finishReason ?? ""))
        return result("Incomplete model output.", "error");
      output = clean(answer.content);
      if (!output || output.length > 22000)
        return result("Empty or oversized output.", "error");
    } else output = practice(p);
    if (p.role !== "product" && p.role !== "quality")
      return result(output, "done");
    if (!live)
      return result(output, output.startsWith("Pass") ? "pass" : "hold");
    const v = JSON.parse(output);
    if (
      !["pass", "hold"].includes(v.verdict) ||
      typeof v.reason !== "string" ||
      !v.reason.trim()
    )
      throw Error("Invalid verdict");
    return result(v.reason.trim(), v.verdict);
  } catch {
    return result(
      used === null
        ? "Provider interrupted or unavailable. Usage unknown."
        : "Invalid response. No verdict accepted.",
      "error",
    );
  }
}

// Parse in memory. No package installation, module resolution, evaluation or test execution.
export async function checkModule(parts: string[]) {
  const ts = await import("typescript");
  for (const [index, text] of parts.entries()) {
    const name = files("module")[index];
    const diagnostics = ts.transpileModule(text, {
      fileName: name,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).diagnostics;
    if (diagnostics?.some((d) => d.category === ts.DiagnosticCategory.Error))
      return `${name}: invalid TypeScript syntax.`;
    const ast = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
    if (
      index === 0 &&
      !ast.statements.some(
        (s) =>
          ts.isExportAssignment(s) ||
          ts.isExportDeclaration(s) ||
          (ts.canHaveModifiers(s) &&
            ts
              .getModifiers(s)
              ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)),
      )
    )
      return "solution.ts: export the public API.";
    const imports = ast.statements
      .filter(ts.isImportDeclaration)
      .map((s) =>
        ts.isStringLiteral(s.moduleSpecifier) ? s.moduleSpecifier.text : "",
      );
    if (
      index === 1 &&
      (!imports.includes("node:test") ||
        !imports.some((i) => /^\.\/solution(?:\.ts|\.js)?$/.test(i)))
    )
      return "solution.test.ts: import node:test and the solution module.";
  }
  return "";
}

// Publish one fully flushed record under a never-reused sequence number. Concurrent
// requests with the same checkpoint cannot both acquire a dispatch reservation.
export class Studio {
  constructor(
    readonly root = path.join(homedir(), ".prism", "swarm-v1"),
    private adapter: Adapter = complete,
    private config = models,
  ) {}
  private dir(id: string) {
    requireThat(
      typeof id === "string" &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id),
      "Invalid run ID.",
    );
    return path.join(this.root, id);
  }
  private async append(run: Run, event: Event) {
    const dir = this.dir(run.job.id),
      index = run.events.length;
    const tmp = path.join(dir, randomUUID() + ".partial");
    const record = {
      job: index ? undefined : run.job,
      event,
      seal: hash([run, event]),
    };
    await writeFile(tmp, JSON.stringify(record), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    try {
      await link(tmp, path.join(dir, `${index}.json`));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST")
        throw new SwarmError("Checkpoint changed. Reload before continuing.");
      throw e;
    } finally {
      await unlink(tmp).catch(() => {});
    }
    run.events.push(event);
    return run;
  }
  async load(id: string): Promise<Run> {
    const dir = this.dir(id),
      names = (await readdir(dir)).filter((n) => !n.endsWith(".partial"));
    requireThat(
      names.length && names.length <= 64,
      "Unknown or invalid journal.",
    );
    let run: Run | undefined;
    for (let i = 0; i < names.length; i++) {
      const rec = JSON.parse(
        await readFile(path.join(dir, `${i}.json`), "utf8"),
      );
      if (!run) run = { job: rec.job, events: [] };
      requireThat(
        run.job.id === id && rec.seal === hash([run, rec.event]),
        "Journal changed. Execution refused.",
      );
      run.events.push(rec.event);
    }
    return run!;
  }
  async create(settings: Record<string, unknown>) {
    const { mode, target, brief, tokens, calls, repairs, minutes } = settings;
    requireThat(
      mode === "practice" || mode === "model",
      "Choose practice or model.",
    );
    requireThat(
      target === "page" || target === "module",
      "Unknown deliverable.",
    );
    requireThat(
      typeof brief === "string" && brief.trim() && brief.length <= 3000,
      "Add a brief up to 3,000 characters.",
    );
    requireThat(
      count(tokens) &&
        tokens > 0 &&
        tokens <= 1000000 &&
        count(calls) &&
        calls > 0 &&
        calls <= 30 &&
        count(repairs) &&
        repairs <= 3 &&
        count(minutes) &&
        minutes >= 1 &&
        minutes <= 1440,
      "Invalid budget.",
    );
    const config =
      mode === "model"
        ? this.config()
        : { model: "Local rules", reviewer: "Local rules" };
    requireThat(config, "No configured model.");
    if (mode === "model")
      requireThat(
        config.model === settings.model &&
          config.reviewer === settings.reviewer,
        "Models changed. Refresh first.",
      );
    const created = Date.now(),
      id = randomUUID();
    const directions: Job["directions"] = {};
    if (mode === "model" && settings.directions !== undefined) {
      const raw = settings.directions;
      requireThat(
        raw && typeof raw === "object" && !Array.isArray(raw),
        "Invalid assignments.",
      );
      for (const [name, value] of Object.entries(raw)) {
        requireThat(
          roles.includes(name as Role) &&
            name !== "integrate" &&
            typeof value === "string" &&
            value.length <= 500,
          "Use a valid role and up to 500 characters per assignment.",
        );
        if (value.trim()) directions[name as Role] = value.trim();
      }
    }
    const job: Job = {
      directions,
      recipe: recipe(mode === "practice" ? "page" : target),
      id,
      mode,
      brief: mode === "practice" ? sample : brief.trim(),
      target: mode === "practice" ? "page" : target,
      tokens,
      calls,
      repairs,
      created,
      deadline: created + minutes * 60000,
      ...config,
    };
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    await mkdir(this.dir(id), { mode: 0o700 });
    return this.append(
      { job, events: [] },
      {
        at: created,
        rev: 1,
        phase: "ready",
        batch: [],
        rows: [],
        note: "Brief sealed. Ready for the lead.",
        calls: 0,
        used: 0,
        reserved: 0,
      },
    );
  }
  async advance(id: string, version: number, action: Action) {
    const run = await this.load(id);
    const { job, events } = run,
      prev = events.at(-1)!;
    requireThat(version === events.length, "Stale checkpoint. Reload first.");
    const base = { ...prev, batch: [], rows: [], at: Date.now() };
    if (action === "keep" || action === "discard") {
      requireThat(
        prev.phase === "review" ||
          (action === "discard" && prev.phase === "repair"),
        "Requires fresh passing reviews to keep.",
      );
      return this.append(run, {
        ...base,
        phase: action === "keep" ? "kept" : "discarded",
        note:
          action === "keep"
            ? "Kept locally. Nothing deployed."
            : "Rejected by owner.",
      });
    }
    requireThat(
      job.recipe === recipe(job.target),
      "The workflow changed. Replay only; start a new project.",
    );
    const repair = action === "repair";
    requireThat(
      repair
        ? prev.phase === "repair" && prev.rev <= job.repairs
        : action === "step" && ["ready", "checkpoint"].includes(prev.phase),
      "Not authorized at this checkpoint.",
    );
    const rev = prev.rev + (repair ? 1 : 0),
      live = job.mode === "model";
    const rows = repair ? [] : results(events),
      batch = ready(job.target, rows);
    requireThat(batch.length, "Nothing ready.");
    const integrated = batch[0] === "integrate";
    const packets = integrated
      ? []
      : batch.map((role) => packet(job, events, role, rev));
    if (live) {
      const current = this.config();
      requireThat(
        current?.model === job.model && current.reviewer === job.reviewer,
        "Restore the pinned models to continue.",
      );
    }
    // UTF-8 input allowance + chat envelope + capped generation per parallel call.
    const reserved = live
      ? packets.reduce(
          (sum, p) =>
            sum + Buffer.byteLength(p.prompt + p.system) + 1024 + maxOutput,
          0,
        )
      : 0;
    const calls = prev.calls + (live ? packets.length : 0);
    if (
      calls > job.calls ||
      prev.used + reserved > job.tokens ||
      Date.now() >= job.deadline
    )
      return this.append(run, {
        ...base,
        phase: "blocked",
        note: "Time, call or token limit. No further dispatch.",
      });
    const start: Event = {
      ...base,
      rev,
      batch,
      phase: "running",
      calls,
      reserved,
      note: "Reserved. If interrupted, do not retry automatically.",
      digest: repair ? undefined : prev.digest,
    };
    await this.append(run, start);
    let returned: Result[],
      digest = start.digest;
    if (integrated) {
      const parts = ["first", "second"].map(
        (role) => rows.find((r) => r.role === role)!.output,
      );
      const issue =
        integrate(job.target, parts[0], parts[1]) ||
        (job.target === "module" ? await checkModule(parts) : "");
      digest = hash([job.id, rev, parts]);
      returned = [
        {
          role: "integrate",
          output:
            issue ||
            (job.target === "page"
              ? "Restricted preview checks passed."
              : "Syntax, export and test imports checked. Not executed or type-checked."),
          verdict: issue ? "hold" : "done",
          model: "Local checks",
          used: 0,
          elapsed: Date.now() - start.at,
        },
      ];
    } else
      returned = await Promise.all(
        packets.map((p) => execute(p, live, this.adapter)),
      );
    const used = prev.used + returned.reduce((n, r) => n + (r.used ?? 0), 0);
    const incomplete = returned.some((r) => r.used === null);
    let phase: Phase = "checkpoint",
      note = "Handoff saved.";
    if (incomplete || returned.some((r) => r.verdict === "error")) {
      phase = "blocked";
      note = "Incomplete response. No retry or fallback.";
    } else if (
      used > job.tokens ||
      used - prev.used > reserved ||
      Date.now() >= job.deadline
    ) {
      phase = "blocked";
      note = "Usage exceeded the reservation or time limit.";
    } else if (returned.some((r) => r.verdict === "hold")) {
      phase = "repair";
      note =
        rev <= job.repairs
          ? "Veto. Revise and repeat both reviews."
          : "Veto. Repair limit reached.";
    } else if (
      returned.length === 2 &&
      returned.every((r) => r.verdict === "pass")
    ) {
      phase = "review";
      note = "Both reviews passed. Your decision.";
    }
    return this.append(run, {
      ...start,
      at: Date.now(),
      rows: returned,
      phase,
      note,
      used,
      digest,
      reserved: incomplete ? reserved : 0,
    });
  }
}
