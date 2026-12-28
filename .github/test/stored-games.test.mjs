// Checks how changes to the pinned and recent lists are saved. Run: node --test ".github/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import "./raycast-stub.mjs";

const { changeGames } = await import("../../src/steam.ts");
const add = (id) => changeGames("pinned-games", (games) => [...games, { id }]);

test("quick changes build on each other, and a failed save rejects without blocking the next", async () => {
  globalThis.stored = {};
  await Promise.all([add(1), add(2)]);
  const saved = globalThis.stored;
  globalThis.stored = Object.freeze({ ...saved });
  await assert.rejects(add(3));
  globalThis.stored = saved;
  assert.deepEqual(await add(4), [{ id: 1 }, { id: 2 }, { id: 4 }]);
  assert.deepEqual(JSON.parse(saved["pinned-games"]), [{ id: 1 }, { id: 2 }, { id: 4 }]);
});
