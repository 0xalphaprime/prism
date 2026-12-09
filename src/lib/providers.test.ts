import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateCostUsd } from "@/lib/compose-messages";
import { CONNECTION_PRESETS, mergeConnectionPresets } from "@/lib/connections";
import {
  DEFAULT_MODEL_BY_PROVIDER,
  MODEL_OPTIONS,
  PROVIDERS,
  parseModelRef,
  remapModelToProvider,
} from "@/lib/providers";
import { resolveProvider } from "@/lib/server/providers";

describe("Google Gemini 4 Neon provider wiring", () => {
  it("registers google provider with OpenAI-compatible Gemini endpoint", () => {
    const google = PROVIDERS.find((p) => p.id === "google");
    assert.ok(google);
    assert.equal(google.apiKeyEnv, "GEMINI_API_KEY");
    assert.equal(google.baseUrlEnv, "GOOGLE_BASE_URL");
    assert.equal(
      google.defaultBaseUrl,
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
    assert.equal(DEFAULT_MODEL_BY_PROVIDER.google, "google:gemini-4-neon");
  });

  it("lists Gemini 4 Neon on both direct Google and OpenRouter", () => {
    assert.ok(MODEL_OPTIONS.some((m) => m.ref === "google:gemini-4-neon"));
    assert.ok(
      MODEL_OPTIONS.some((m) => m.ref === "openrouter:google/gemini-4-neon"),
    );
    assert.deepEqual(parseModelRef("google:gemini-4-neon"), {
      provider: "google",
      model: "gemini-4-neon",
    });
    assert.deepEqual(parseModelRef("openrouter:google/gemini-4-neon"), {
      provider: "openrouter",
      model: "google/gemini-4-neon",
    });
  });

  it("remaps Gemini 4 Neon cleanly between Google and OpenRouter", () => {
    assert.equal(
      remapModelToProvider("google:gemini-4-neon", "openrouter"),
      "openrouter:google/gemini-4-neon",
    );
    assert.equal(
      remapModelToProvider("openrouter:google/gemini-4-neon", "google"),
      "google:gemini-4-neon",
    );
  });

  it("resolves GEMINI_API_KEY and falls back to GOOGLE_API_KEY", () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGoogle = process.env.GOOGLE_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      const missing = resolveProvider("google");
      assert.equal(missing?.hasKey, false);
      assert.equal(missing?.keyEnv, "GEMINI_API_KEY");

      process.env.GOOGLE_API_KEY = "test-google-key";
      const fallback = resolveProvider("google");
      assert.equal(fallback?.hasKey, true);
      assert.equal(fallback?.apiKey, "test-google-key");
      assert.equal(fallback?.keyEnv, "GOOGLE_API_KEY");

      process.env.GEMINI_API_KEY = "test-gemini-key";
      const primary = resolveProvider("google");
      assert.equal(primary?.hasKey, true);
      assert.equal(primary?.apiKey, "test-gemini-key");
      assert.equal(primary?.keyEnv, "GEMINI_API_KEY");
    } finally {
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
      if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY;
      else process.env.GOOGLE_API_KEY = prevGoogle;
    }
  });

  it("estimates Gemini 4 Neon cost at $3/M input and $15/M output", () => {
    assert.equal(estimateCostUsd("google:gemini-4-neon", 1_000_000, 0), 3);
    assert.equal(
      estimateCostUsd("openrouter:google/gemini-4-neon", 0, 1_000_000),
      15,
    );
  });

  it("includes Google (Gemini) in connection presets and merges into existing architectures", () => {
    assert.ok(
      CONNECTION_PRESETS.some((p) => p.config.providerId === "google"),
    );
    const merged = mergeConnectionPresets([]);
    assert.ok(merged.some((c) => c.config.providerId === "google"));
  });
});
