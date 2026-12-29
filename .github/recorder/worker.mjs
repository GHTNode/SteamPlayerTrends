// Cloudflare Worker that saves player counts every 10 minutes, also while the computer is off.
// Record Player Counts sends it the games to follow and gets back the readings it doesn't have yet.
// It lives in .github so `ray publish` leaves it out of the Store copy. Setup: README.md in this folder.

const KEEP = 7 * 24 * 3_600_000;
const MAX_GAMES = 40; // Cloudflare's free plan allows 50 requests per run

async function fetchCount(id) {
  const url = `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}&t=${Math.floor(Date.now() / 60_000)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return undefined; // no player stats
  if (!res.ok) throw new Error(`Steam answered with error ${res.status}`);
  return (await res.json()).response.player_count;
}

export default {
  async scheduled(_event, env) {
    const ids = (await env.STORE.get("ids", "json")) ?? [];
    const { readings = {} } = (await env.STORE.get("saved", "json")) ?? {};
    const now = Date.now();
    const counts = await Promise.allSettled(ids.map(fetchCount));
    ids.forEach((id, i) => {
      if (counts[i].value !== undefined) (readings[id] ??= []).push([now, counts[i].value]);
    });
    for (const id in readings) {
      readings[id] = readings[id].filter(([time]) => time >= now - KEEP);
      if (!readings[id].length) delete readings[id];
    }
    const error = counts.find((c) => c.status === "rejected")?.reason.message;
    // One write per run keeps it under the free plan's 1,000 a day.
    await env.STORE.put("saved", JSON.stringify({ readings, error }));
  },

  // POST /<KEY> with { ids, since }: follows these games and answers with every reading after `since`.
  async fetch(request, env) {
    if (!env.KEY || new URL(request.url).pathname !== `/${env.KEY}`) return new Response("Not found", { status: 404 });
    if (request.method !== "POST") return new Response("The recorder is running");
    const body = await request.json().catch(() => undefined);
    if (!Array.isArray(body?.ids) || !body.ids.every((id) => Number.isSafeInteger(id) && id > 0))
      return new Response("Expected a list of game ids", { status: 400 });
    const ids = JSON.stringify(body.ids.slice(0, MAX_GAMES));
    if (ids !== (await env.STORE.get("ids"))) await env.STORE.put("ids", ids);
    const { readings = {}, error } = (await env.STORE.get("saved", "json")) ?? {};
    const since = Number(body.since) || 0;
    const newer = Object.entries(readings).map(([id, list]) => [id, list.filter(([time]) => time > since)]);
    return Response.json({ readings: Object.fromEntries(newer.filter(([, list]) => list.length)), error });
  },
};
