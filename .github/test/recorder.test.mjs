// Runs the extension's background job against the Cloudflare recorder. Run: node --test ".github/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import "./raycast-stub.mjs";

const { default: worker } = await import("../recorder/worker.mjs");
const { default: RecordCounts } = await import("../../src/record-counts.ts");
const HOUR = 3_600_000;
const kv = {};
const env = {
  KEY: "secret",
  STORE: {
    get: async (key, type) => (key in kv ? (type === "json" ? JSON.parse(kv[key]) : kv[key]) : null),
    put: async (key, value) => void (kv[key] = value),
  },
};
const history = (id) => JSON.parse(globalThis.stored[`history-${id}`] ?? "[]");
let steam;
let time;

beforeEach((t) => {
  for (const key in kv) delete kv[key];
  steam = async () => Response.json({ response: { player_count: 42 } });
  time = Date.now();
  t.mock.method(Date, "now", () => time);
  globalThis.fetch = (url, options) =>
    new URL(url).hostname === "recorder.test" ? worker.fetch(new Request(url, options), env) : steam(url);
  globalThis.launchType = "userInitiated";
  globalThis.toasts = [];
  globalThis.preferences = { cloudRecorder: "https://recorder.test/secret" };
  globalThis.stored = { "pinned-games": JSON.stringify([{ id: 1 }]) };
});

test("readings from while the computer was off are filled in once, without doubles", async () => {
  await RecordCounts(); // tells the recorder about game 1
  const start = time;
  await worker.scheduled({}, env); // same moment as the computer's own reading
  for (let i = 1; i <= 6; i++) {
    time = start + i * 600_000;
    await worker.scheduled({}, env);
  }
  time += 60_000;
  await RecordCounts();
  await RecordCounts();
  const times = history(1).map(([t]) => Math.round((t - start) / 60_000));
  // The computer's own readings at 61 minutes replace the recorder's at 60.
  assert.deepEqual(times, [0, 10, 20, 30, 40, 50, 61, 61]);
  assert.deepEqual(globalThis.toasts, []);
});

test("the recorder deletes readings after 7 days and stops following removed games", async () => {
  kv.ids = "[2]";
  kv.saved = JSON.stringify({
    readings: {
      1: [[time - 169 * HOUR, 5]],
      2: [
        [time - 169 * HOUR, 5],
        [time - HOUR, 6],
      ],
    },
  });
  await worker.scheduled({}, env);
  assert.deepEqual(JSON.parse(kv.saved).readings, {
    2: [
      [time - HOUR, 6],
      [time, 42],
    ],
  });
  await RecordCounts();
  assert.equal(kv.ids, "[1]");
});

test("a wrong password or a missing one gives nothing away and is reported when run by hand", async () => {
  globalThis.preferences = { cloudRecorder: "https://recorder.test/wrong" };
  await RecordCounts();
  assert.match(globalThis.toasts[0], /^Cloud recorder problem: The recorder answered with error 404/);
  assert.equal(history(1).length, 1);
  assert.equal(kv.ids, undefined);
  assert.equal((await worker.fetch(new Request("https://recorder.test/undefined"), { STORE: env.STORE })).status, 404);
});

test("Steam refusing the recorder is reported, and its earlier readings stay", async () => {
  kv.ids = "[1]";
  kv.saved = JSON.stringify({ readings: { 1: [[time - HOUR, 6]] } });
  steam = async () => new Response("", { status: 403 });
  await worker.scheduled({}, env);
  steam = async () => Response.json({ response: { player_count: 42 } });
  await RecordCounts();
  assert.match(globalThis.toasts[0], /couldn't save every game: Steam answered with error 403/);
  assert.deepEqual(history(1), [
    [time - HOUR, 6],
    [time, 42],
  ]);
});

test("a bad request changes nothing", async () => {
  for (const body of ["x", "{}", '{"ids":["1"]}', "null"])
    assert.equal(
      (await worker.fetch(new Request("https://recorder.test/secret", { method: "POST", body }), env)).status,
      400,
    );
  assert.deepEqual(kv, {});
});
