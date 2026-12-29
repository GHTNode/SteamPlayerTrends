// Checks the graph view's numbers and drawing. Run: node --test ".github/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import "./raycast-stub.mjs";

const { peakHours, playerGraph } = await import("../../src/player-graph.ts");

const HOUR = 3_600_000;
const now = new Date(2026, 11, 29, 21, 30).getTime();
// One reading per 10 minutes for the last `hours`, highest at 8 to 11 PM local time.
const history = (hours, count = (h) => (h >= 20 && h < 23 ? 900 : 500)) =>
  Array.from({ length: hours * 6 }, (_, i) => now - (hours * 6 - i) * 600_000).map((time) => [
    time,
    count(new Date(time).getHours()),
  ]);
const draw = (readings, options = {}, count = 700) =>
  playerGraph(readings, count, { range: "48h", appearance: "dark", now, ...options }).picture;
const breaks = (picture) => picture.match(/<path d="(M[^"]+)" fill="none"/)[1].match(/M/g).length;

test("peak hours are the best 3 hours in a row, also across midnight", () => {
  assert.deepEqual(peakHours(history(48)).hours, [20, 21, 22]);
  assert.deepEqual(peakHours(history(48, (h) => (h === 23 || h < 2 ? 900 : 500))).hours, [23, 0, 1]);
});

test("peak hours stay unknown until readings cover 12 hours of the day", () => {
  assert.equal(peakHours(history(10)), undefined);
  assert.match(draw(history(10)), /Not known yet/);
  assert.match(draw(history(14)), /Early guess: 0\.6 days saved/);
  assert.match(draw(history(96)), /Based on: 4\.0 days saved/);
});

test("the peak time lights up only during those hours", () => {
  assert.match(draw(history(48)), /Peak time right now/);
  const quiet = history(48, (h) => (h >= 4 && h < 7 ? 900 : 500));
  assert.doesNotMatch(draw(quiet), /Peak time right now|<animate/);
});

test("the peak belongs to the chosen range and includes the live count", () => {
  const readings = [[now - 100 * HOUR, 5000], ...history(40)];
  assert.doesNotMatch(draw(readings), /5,000/);
  assert.match(draw(readings, { range: "7d" }), /5,000/);
  assert.match(draw(history(40), {}, 1234), /Peak in 48h<\/text><text[^>]*>1,234</);
});

test("a live count without saved readings is shown, but draws no graph", () => {
  const picture = draw([], {}, 777);
  assert.match(picture, />777</);
  assert.match(picture, /No readings saved yet/);
});

test("the line breaks where readings are missing", () => {
  assert.equal(breaks(draw(history(48))), 1);
  assert.equal(breaks(draw(history(48).filter(([time]) => time < now - 20 * HOUR || time > now - 12 * HOUR))), 2);
});

test("empty, single, flat and zero readings draw without broken numbers", () => {
  for (const [readings, count] of [
    [[], undefined],
    [[], 0],
    [[], 7],
    [[[now - HOUR, 7]], undefined],
    [history(48, () => 0), 0],
    [history(48, () => 1_500_000), 1_500_000],
  ])
    assert.doesNotMatch(draw(readings, {}, count), /NaN|Infinity|undefined/);
});
