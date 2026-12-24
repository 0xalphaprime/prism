import { Studio, SwarmError, models } from "@/lib/server/swarm-runner";

export const runtime = "nodejs";
const studio = new Studio();
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
// A single-user local tool, not a hosted API. Never accept a client path or a provider URL.
export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(host) ||
    request.headers.get("origin") !== `http://${host}` ||
    request.headers.get("x-prism") !== "swarm" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return json(
      { error: "Open Prism directly on http://127.0.0.1 or localhost." },
      403,
    );
  try {
    const body = await request.text();
    if (body.length > 18000) return json({ error: "Request too large." }, 413);
    const data = JSON.parse(body);
    switch (data.action) {
      case "config":
        return json({ models: models() });
      case "create":
        return json(await studio.create(data));
      case "load":
        return json(await studio.load(data.id));
      case "step":
      case "keep":
      case "discard":
      case "repair":
        return json(await studio.advance(data.id, data.version, data.action));
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    return json(
      {
        error:
          e instanceof SwarmError
            ? e.message
            : "Cannot verify this checkpoint. Reload or check local storage.",
      },
      409,
    );
  }
}
