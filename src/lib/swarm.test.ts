import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { POST } from "../app/api/swarm/route";
import {
  Studio,
  checkModule,
  measure,
  type Adapter,
  type Packet,
} from "./server/swarm-runner";
import { pageSource, results, ready, type Run } from "./swarm";

const cfg = () => ({ model: "ollama:builder", reviewer: "ollama:reviewer" });
const settings = {
  mode: "model",
  target: "page",
  brief: "A book list",
  tokens: 80000,
  calls: 10,
  minutes: 60,
  repairs: 1,
  ...cfg(),
};
const fixture: Adapter = async ({ role, model }) => ({
  model,
  finishReason: "stop",
  usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
  content: {
    lead: "Contract",
    first: "<h1>Reading list</h1>",
    second: "body{color:#111}",
    integrate: "",
    product: '{"verdict":"pass","reason":"Meets brief."}',
    quality: '{"verdict":"pass","reason":"Well formed."}',
  }[role],
});
async function open(t: TestContext, adapter: Adapter = fixture) {
  const root = await mkdtemp(path.join(tmpdir(), "studio-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return new Studio(root, adapter, cfg);
}
const last = (r: Run) => r.events.at(-1)!;
const step = (s: Studio, r: Run) =>
  s.advance(r.job.id, r.events.length, "step");
async function finish(s: Studio, r: Run) {
  while (["ready", "checkpoint"].includes(last(r).phase)) r = await step(s, r);
  return r;
}

test("practice: no model, veto, fresh revision, replay and owner decision survive reopen", async (t) => {
  const s = await open(t, async () => {
    throw Error("No models in practice");
  });
  const r = await finish(s, await s.create({ ...settings, mode: "practice" }));
  assert.equal(last(r).phase, "repair");
  assert.equal(last(r).calls, 0);
  assert.equal(last(r).used, 0);
  await assert.rejects(s.advance(r.job.id, r.events.length, "keep"));
  const two = await finish(
    s,
    await s.advance(r.job.id, r.events.length, "repair"),
  );
  assert.equal(last(two).phase, "review");
  assert.notEqual(last(two).digest, last(r).digest);
  assert.deepEqual(two.events.slice(0, r.events.length), r.events);
  assert.deepEqual(
    results(two.events)
      .slice(-2)
      .map((x) => x.verdict),
    ["pass", "pass"],
  );
  const kept = await s.advance(r.job.id, two.events.length, "keep");
  assert.deepEqual(await new Studio(s.root).load(r.job.id), kept);
  await assert.rejects(step(s, kept));
});

test("one wave at a time, builders and reviewers receive separate contexts, usage adds up", async (t) => {
  const calls: Packet[] = [];
  const s = await open(t, async (p) => {
    calls.push(p);
    return fixture(p);
  });
  const r = await s.create(settings);
  assert.equal(calls.length, 0);
  assert.deepEqual(ready("page", []), ["lead"]);
  const c = await step(s, r);
  const done = await finish(
    new Studio(
      s.root,
      async (p) => {
        calls.push(p);
        return fixture(p);
      },
      cfg,
    ),
    c,
  );
  assert.equal(last(done).phase, "review");
  assert.equal(last(done).calls, 5);
  assert.equal(last(done).used, 125);
  assert.deepEqual(
    calls.map((x) => x.role),
    ["lead", "first", "second", "product", "quality"],
  );
  assert.equal(calls[1].prompt, calls[2].prompt);
  assert.equal(calls[3].prompt, calls[4].prompt);
  assert.notEqual(calls[3].system, calls[4].system);
  assert.equal(calls[3].model, cfg().reviewer);
  assert.equal(JSON.parse(calls[3].prompt).files.length, 2);
  assert.doesNotMatch(calls[3].prompt, /Meets brief/);
  assert.equal(
    last(await s.advance(r.job.id, done.events.length, "discard")).phase,
    "discarded",
  );
});

test("exclusive reservation: two tabs, stale action and restart while request is unsettled", async (t) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let started!: () => void;
  const entered = new Promise<void>((r) => {
    started = r;
  });
  let sent = 0;
  const s = await open(t, async (p) => {
    sent++;
    started();
    await gate;
    return fixture(p);
  });
  const r = await s.create(settings);
  const race = Promise.allSettled([step(s, r), step(s, r)]);
  await entered;
  const reopened = new Studio(s.root, fixture, cfg);
  const pending = await reopened.load(r.job.id);
  assert.equal(last(pending).phase, "running");
  assert.ok(last(pending).reserved > 0);
  await assert.rejects(step(reopened, pending));
  release();
  assert.equal((await race).filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(sent, 1);
  await assert.rejects(step(s, r));
});

test("missing usage and truncated responses are not successful work", async (t) => {
  for (const change of [
    { usage: null },
    { finishReason: "length" },
    { usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 500 } },
    { content: "" },
  ]) {
    const s = await open(t, async (p) => ({
      ...(await fixture(p)),
      ...change,
    }));
    const r = await step(s, await s.create(settings));
    assert.equal(last(r).phase, "blocked");
    await assert.rejects(step(s, r));
    if ("usage" in change) assert.ok(last(r).reserved > 0);
  }
  assert.equal(
    measure({
      input_tokens: 2,
      output_tokens: 4,
      cache_creation_input_tokens: 5,
      cache_read_input_tokens: 3,
    }),
    14,
  );
  assert.equal(
    measure({
      prompt_tokens: 4,
      completion_tokens: 2,
      prompt_tokens_details: { cached_tokens: 2 },
    }),
    6,
  );
});

test("reserve the entire parallel wave before spending; stop on an overrun", async (t) => {
  let sent = 0;
  const s = await open(t, async (p) => {
    sent++;
    return fixture(p);
  });
  const a = await finish(s, await s.create({ ...settings, calls: 2 }));
  assert.equal(last(a).phase, "blocked");
  assert.equal(sent, 1);
  const b = await finish(s, await s.create({ ...settings, tokens: 2 }));
  assert.equal(last(b).phase, "blocked");
  assert.equal(sent, 1);
  const over = await open(t, async (p) => ({
    ...(await fixture(p)),
    usage: { input_tokens: 50000, output_tokens: 30 },
  }));
  assert.equal(
    last(await step(over, await over.create(settings))).phase,
    "blocked",
  );
});

test("reviewer veto cannot be overridden; corrections keep the same budgets and get new reviews", async (t) => {
  const packets: Packet[] = [];
  const s = await open(t, async (p) => {
    packets.push(p);
    return {
      ...(await fixture(p)),
      ...(p.role === "quality"
        ? { content: '{"verdict":"hold","reason":"Too little detail"}' }
        : {}),
    };
  });
  const r = await finish(s, await s.create(settings));
  const two = await finish(
    s,
    await s.advance(r.job.id, r.events.length, "repair"),
  );
  assert.equal(last(two).phase, "repair");
  assert.equal(last(two).used, 250);
  assert.equal(last(two).calls, 10);
  assert.equal(last(two).rev, 2);
  assert.match(packets[5].prompt, /Too little detail/);
  assert.doesNotMatch(packets[9].prompt, /Too little detail/);
  for (const a of ["step", "repair", "keep"] as const)
    await assert.rejects(s.advance(r.job.id, two.events.length, a));
});

test("bad verdict is not a vote; integration rejection blocks downstream reviewers", async (t) => {
  for (const [role, content, phase, calls] of [
    ["quality", "yes", "blocked", 5],
    ["first", "<script></script>", "repair", 3],
  ] as const) {
    const s = await open(t, async (p) =>
      p.role === role ? { ...(await fixture(p)), content } : fixture(p),
    );
    const r = await finish(s, await s.create(settings));
    assert.equal(last(r).phase, phase);
    assert.equal(last(r).calls, calls);
  }
});

test("reject client paths, edited journals, changed models, and cross-origin actions", async (t) => {
  const s = await open(t);
  await assert.rejects(s.load("../other"));
  await assert.rejects(s.create({ ...settings, model: "different" }));
  const r = await s.create(settings);
  const file = path.join(s.root, r.job.id, "0.json");
  const record = JSON.parse(await readFile(file, "utf8"));
  record.job.calls = 100;
  await writeFile(file, JSON.stringify(record));
  await assert.rejects(s.load(r.job.id), /Journal changed/);
  const req = new Request("http://localhost/api/swarm", {
    method: "POST",
    headers: {
      host: "localhost",
      origin: "https://outside.example",
      "content-type": "application/json",
      "x-prism": "swarm",
    },
    body: '{"action":"config"}',
  });
  assert.equal((await POST(req)).status, 403);
});

test("preview denies active markup, navigation and remote CSS", () => {
  for (const bad of [
    '<a href="/">Go</a>',
    "<meta>",
    "<script>",
    '<div class="x"></div>',
    "<img>",
    "<div>",
  ])
    assert.throws(() => pageSource("<h1>Title</h1>" + bad, "body{}"));
  for (const css of [
    "</style>",
    '@import "bad";body{}',
    "body{background:url(x)}",
  ])
    assert.throws(() => pageSource("<h1>Title</h1>", css));
  assert.match(pageSource("<h1>Title</h1>", "body{}"), /default-src 'none'/);
});

test("role-specific assignments do not cross into other packets", async (t) => {
  const seen: Packet[] = [];
  const s = await open(t, async (p) => {
    seen.push(p);
    return fixture(p);
  });
  await finish(
    s,
    await s.create({
      ...settings,
      directions: { quality: "Check for small screens" },
    }),
  );
  assert.deepEqual(
    seen.filter((p) => p.prompt.includes("small screens")).map((p) => p.role),
    ["quality"],
  );
  await assert.rejects(
    s.create({ ...settings, directions: { integrate: "override" } }),
  );
});

test("expired dispatch window and changed configuration prevent model requests", async (t) => {
  let sent = 0;
  const s = await open(t, async (p) => {
    sent++;
    return fixture(p);
  });
  const r = await s.create(settings);
  await assert.rejects(
    step(new Studio(s.root, fixture, () => null), r),
    /pinned models/,
  );
  t.mock.method(Date, "now", () => r.job.deadline + 1);
  assert.equal(last(await step(s, r)).phase, "blocked");
  assert.equal(sent, 0);
});

test("source and tests are parsed without executing them", async (t) => {
  const impl = "export const size = (s:string) => s.length;",
    spec =
      'import test from "node:test"; import {size} from "./solution"; test("length",()=>{throw new Error("not executed")})';
  assert.match(await checkModule(["export const =", spec]), /syntax/);
  assert.match(await checkModule([impl, "const a=1"]), /import/);
  const s = await open(t, async (p) => ({
    ...(await fixture(p)),
    ...(["first", "second"].includes(p.role)
      ? { content: p.role === "first" ? impl : spec }
      : {}),
  }));
  const r = await finish(s, await s.create({ ...settings, target: "module" }));
  assert.equal(last(r).phase, "review");
});
