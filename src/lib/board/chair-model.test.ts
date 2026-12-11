import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CHAIR_MODEL_DEFAULT, MODEL_OPTIONS } from "../providers";
import {
  chairModelFor,
  runChairStep,
  runOpinionStep,
  type BoardChatFn,
  type RunnerDeps,
} from "./session-runner";
import { createSession, readSessionView } from "./session-store";
import { createMember, updateMember } from "./store";
import type { SessionDraft } from "./types";

let root = "";

type Call = { model: string; task: string };

function stubs() {
  const calls: Call[] = [];
  const chat: BoardChatFn = async (args) => {
    const task = [...args.user.matchAll(/^# Your task: (.+)$/gm)].pop()?.[1] ?? "";
    calls.push({ model: args.model, task });
    if (task === "board memo") return { content: "## Recommendation\nCHAIR-MEMO" };
    return { content: "**Position:** For. OPINION [S1]" };
  };
  let tick = 9_000;
  const deps: RunnerDeps = {
    chat,
    search: async () => [],
    read: async () => ({ text: "", via: "stub" }),
    root,
    now: () => (tick += 1),
  };
  return { deps, calls };
}

async function start(draft: Partial<SessionDraft> = {}) {
  return createSession(
    {
      kind: "board",
      question: "Should we open a second office?",
      material: "Two options, one budget.",
      model: "openai:gpt-test",
      speed: "fast",
      members: ["operator", "skeptic"],
      ...draft,
    },
    root,
    1_000,
  );
}

beforeEach(async () => {
  root = mkdtempSync(path.join(tmpdir(), "prism-chair-"));
  for (const name of ["Operator", "Skeptic"]) {
    await createMember({ name, title: `${name} seat`, profile: `${name} profile`, directives: "" }, root);
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("the Chair's model", () => {
  it("defaults to Opus 5.5, and Opus 5.5 is in the catalog on both channels", () => {
    assert.equal(CHAIR_MODEL_DEFAULT, "anthropic:claude-opus-5-5");
    assert.ok(MODEL_OPTIONS.some((m) => m.ref === "anthropic:claude-opus-5-5"));
    assert.ok(MODEL_OPTIONS.some((m) => m.ref === "openrouter:anthropic/claude-opus-5.5"));
  });

  it("writes the memo on the Chair's model while members stay on theirs", async () => {
    await updateMember("operator", { model: "ollama:local-seat" }, root);
    const meta = await start({ chairModel: "anthropic:claude-opus-5-5" });
    assert.equal(meta.chairModel, "anthropic:claude-opus-5-5");
    const { deps, calls } = stubs();
    for (const slug of ["operator", "skeptic"]) await runOpinionStep(meta.id, slug, deps);
    assert.deepEqual(await runChairStep(meta.id, deps), { ok: true });

    const byTask = (task: string) => calls.filter((c) => c.task === task).map((c) => c.model);
    assert.deepEqual(byTask("opinion").sort(), ["ollama:local-seat", "openai:gpt-test"]);
    assert.deepEqual(byTask("board memo"), ["anthropic:claude-opus-5-5"]);

    const view = await readSessionView(meta.id, root);
    assert.equal(view.chairModel, "anthropic:claude-opus-5-5");
  });

  it("falls back to the session model when no Chair model is chosen", async () => {
    const meta = await start();
    assert.equal(meta.chairModel, undefined);
    assert.equal(chairModelFor(meta), "openai:gpt-test");
    const { deps, calls } = stubs();
    for (const slug of ["operator", "skeptic"]) await runOpinionStep(meta.id, slug, deps);
    await runChairStep(meta.id, deps);
    assert.deepEqual(
      calls.filter((c) => c.task === "board memo").map((c) => c.model),
      ["openai:gpt-test"],
    );
  });

  it("is not stored when it matches the session model, or in a research trial", async () => {
    const same = await start({ chairModel: "openai:gpt-test" });
    assert.equal(same.chairModel, undefined);
    const trial = await createSession(
      {
        kind: "trial",
        question: "What do competitors charge?",
        model: "openai:gpt-test",
        chairModel: "anthropic:claude-opus-5-5",
        members: ["operator"],
      },
      root,
      2_000,
    );
    assert.equal(trial.chairModel, undefined);
  });
});
