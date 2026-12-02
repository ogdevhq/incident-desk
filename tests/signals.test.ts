import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtures } from "../src/data";
import {
  appendSample,
  describeSeries,
  fixtureHistory,
  fixtureSamples,
  toSeries,
} from "../src/signals";
import { axisMax, niceMax } from "../src/SignalCharts";

for (const scenario of ["deployment", "pool", "queue"] as const) {
  test(`${scenario}: fixture history ends at the evidence panel's values`, () => {
    const history = fixtureHistory(scenario);
    assert.equal(history.source, "fixture");
    assert.equal(history.samples.length, fixtureSamples);
    assert.deepEqual(history.samples.at(-1)!.evidence, fixtures[scenario]);
    assert.equal(history.samples.at(-1)!.label, "now");
    const series = toSeries(history);
    assert.deepEqual(series.map((s) => s.id), fixtures[scenario].map((e) => e.id));
    for (const s of series) {
      assert.equal(s.points.length, fixtureSamples);
      assert.ok(s.points.every((p) => Number.isFinite(p.value) && p.value >= 0));
    }
    history.samples[0].evidence[0].value = 99;
    assert.notEqual(fixtures[scenario][0].value, 99, "fixtures are not shared");
  });
}

test("telemetry history appends, caps, and restarts on scenario change", () => {
  const snap = (scenario: "pool" | "queue", value: number) => ({
    scenario,
    evidence: [{ id: "queue-1", kind: "queue", summary: "", value }],
  });
  let h = appendSample(null, snap("queue", 20), "a");
  h = appendSample(h, snap("queue", 39), "b");
  assert.deepEqual(toSeries(h)[0].points, [
    { label: "a", value: 20 },
    { label: "b", value: 39 },
  ]);
  for (let i = 0; i < 5; i++) h = appendSample(h, snap("queue", i), `c${i}`, 3);
  assert.deepEqual(h.samples.map((s) => s.label), ["c2", "c3", "c4"]);
  const fresh = appendSample(h, snap("pool", 4), "d");
  assert.equal(fresh.scenario, "pool");
  assert.equal(fresh.samples.length, 1);
  // Moving from fixtures to telemetry never mixes the two.
  assert.equal(appendSample(fixtureHistory("queue"), snap("queue", 1), "e").samples.length, 1);
});

test("signals missing from older samples are skipped, not invented", () => {
  const h = {
    scenario: "queue" as const,
    source: "telemetry" as const,
    samples: [
      { label: "a", evidence: [{ id: "http-1", kind: "errors", summary: "", value: 0 }] },
      {
        label: "b",
        evidence: [
          { id: "http-1", kind: "errors", summary: "", value: 1 },
          { id: "queue-1", kind: "queue", summary: "", value: 20 },
        ],
      },
    ],
  };
  const [http, queue] = toSeries(h);
  assert.equal(http.points.length, 2);
  assert.deepEqual(queue.points, [{ label: "b", value: 20 }]);
});

test("descriptions name the trend in plain language", () => {
  const s = (values: number[]) => ({
    id: "x-1",
    kind: "errors",
    points: values.map((value, i) => ({ label: String(i), value })),
  });
  assert.equal(describeSeries(s([0, 3, 8])), "x-1 (errors) rose from 0 to 8 over 3 samples");
  assert.equal(describeSeries(s([4, 1])), "x-1 (errors) fell from 4 to 1 over 2 samples");
  assert.equal(describeSeries(s([1, 1, 1])), "x-1 (errors) held at 1 over 3 samples");
  assert.equal(describeSeries(s([0, 5, 0])), "x-1 (errors) ended at 0, where it started, peaking at 5 over 3 samples");
  assert.equal(describeSeries(s([2])), "x-1 (errors): 2 in 1 sample");
});

test("axis maximum rounds up to a clean number", () => {
  assert.deepEqual([0, 1, 3, 8, 18, 39, 120].map(niceMax), [1, 1, 5, 10, 20, 50, 200]);
});

test("pool and error axes start at their capacity", () => {
  assert.equal(axisMax("pool", 1), 4);
  assert.equal(axisMax("errors", 3), 12);
  assert.equal(axisMax("errors", 15), 20);
  assert.equal(axisMax("deployment", 1), 1);
  assert.equal(axisMax("queue", 18), 20);
});
