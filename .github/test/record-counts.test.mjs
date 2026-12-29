// Checks which saved readings the background job keeps and deletes. Run: node --test ".github/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import "./raycast-stub.mjs";

const { default: RecordCounts } = await import("../../src/record-counts.ts");
const hoursAgo = (hours) => JSON.stringify([[Date.now() - hours * 3_600_000, 100]]);
const readings = (id) => JSON.parse(globalThis.stored[`history-${id}`]);

test("readings are kept for 7 days, then deleted, whether or not the game is still pinned or recent", async () => {
  globalThis.fetch = async () => Response.json({ response: { player_count: 42 } });
  const oldAndNew = JSON.stringify([
    [Date.now() - 169 * 3_600_000, 100],
    [Date.now() - 167 * 3_600_000, 200],
  ]);
  globalThis.stored = {
    "pinned-games": JSON.stringify([{ id: 1 }]),
    "recent-games": JSON.stringify([{ id: 2 }]),
    "history-1": oldAndNew,
    "history-2": hoursAgo(169),
    "history-3": hoursAgo(169),
    "history-4": oldAndNew,
    "history-5": "not json",
    "icon-3": "kept",
  };
  await RecordCounts();
  const counts = (id) => readings(id).map(([, count]) => count);
  assert.deepEqual(counts(1), [200, 42]);
  assert.deepEqual(counts(2), [42]);
  assert.equal(globalThis.stored["history-3"], undefined);
  assert.deepEqual(counts(4), [200]);
  assert.equal(globalThis.stored["icon-3"], "kept");
});

test("a game that fails or has no count saves nothing and does not stop the others", async () => {
  globalThis.fetch = async (url) => {
    const id = new URL(url).searchParams.get("appid");
    if (id === "1") throw new Error("offline");
    if (id === "2") return Response.json({ response: { result: 42 } }, { status: 404 });
    if (id === "3") return Response.json({ response: {} });
    return Response.json({ response: { player_count: 7 } });
  };
  globalThis.stored = { "pinned-games": JSON.stringify([1, 2, 3, 4].map((id) => ({ id }))) };
  await RecordCounts();
  assert.deepEqual(Object.keys(globalThis.stored), ["pinned-games", "history-4"]);
  assert.equal(readings(4)[0][1], 7);
});

test("failures are reported when run by hand, not in the background; a game without stats is no failure", async () => {
  globalThis.fetch = async (url) =>
    new URL(url).searchParams.get("appid") === "1"
      ? new Response("", { status: 429 })
      : Response.json({ response: { result: 42 } }, { status: 404 });
  globalThis.stored = { "pinned-games": JSON.stringify([{ id: 1 }, { id: 2 }]) };
  globalThis.launchType = "background";
  await RecordCounts();
  assert.deepEqual(globalThis.toasts, []);
  globalThis.launchType = "userInitiated";
  await RecordCounts();
  assert.deepEqual(globalThis.toasts, ["Couldn't save 1 of 2 games: Steam answered with error 429"]);
});
