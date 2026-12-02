import { fixtures, type Evidence, type Scenario, type Snapshot } from "./data";

/** One collected snapshot of every signal, in order of collection. */
export interface Sample {
  label: string;
  evidence: Evidence[];
}
export interface History {
  scenario: Scenario;
  source: "fixture" | "telemetry";
  samples: Sample[];
}
export interface Point {
  label: string;
  value: number;
}
export interface Series {
  id: string;
  kind: string;
  points: Point[];
}

/** Live sessions keep at most this many samples per scenario. */
export const maxSamples = 24;

/**
 * Deterministic lead-up for the offline demo: eight fixture samples, oldest
 * first, ending at the values the evidence panel shows.
 */
const leadUp: Record<Scenario, Record<string, number[]>> = {
  deployment: {
    "deploy-1": [0, 0, 0, 0, 1, 1, 1, 1],
    "http-1": [0, 0, 1, 0, 6, 7, 8, 8],
    "pool-1": [1, 0, 1, 1, 0, 1, 0, 0],
  },
  pool: {
    "pool-1": [1, 1, 2, 2, 3, 4, 4, 4],
    "http-1": [0, 0, 0, 0, 2, 5, 7, 8],
    "deploy-1": [0, 0, 0, 0, 0, 0, 0, 0],
  },
  queue: {
    "queue-1": [2, 3, 5, 7, 10, 13, 16, 18],
    "worker-1": [1, 1, 1, 1, 1, 1, 1, 1],
    "http-1": [0, 0, 0, 0, 0, 0, 0, 0],
  },
};
export const fixtureSamples = 8;

export function fixtureHistory(scenario: Scenario): History {
  const latest = fixtures[scenario];
  const samples = Array.from({ length: fixtureSamples }, (_, i) => {
    const last = i === fixtureSamples - 1;
    return {
      label: last ? "now" : `−${(fixtureSamples - 1 - i) * 5} min`,
      evidence: latest.map((e) =>
        last
          ? structuredClone(e)
          : { ...e, value: leadUp[scenario][e.id]?.[i] ?? e.value },
      ),
    };
  });
  return { scenario, source: "fixture", samples };
}

/**
 * Record a telemetry snapshot. A new scenario starts a new history, because
 * changing the fault resets the service's counters.
 */
export function appendSample(
  history: History | null,
  snapshot: Snapshot,
  label: string,
  limit = maxSamples,
): History {
  const sample = { label, evidence: structuredClone(snapshot.evidence) };
  if (!history || history.scenario !== snapshot.scenario || history.source !== "telemetry")
    return { scenario: snapshot.scenario, source: "telemetry", samples: [sample] };
  return { ...history, samples: [...history.samples, sample].slice(-limit) };
}

/** One series per signal, in the order the newest sample lists them. */
export function toSeries(history: History): Series[] {
  const newest = history.samples.at(-1);
  if (!newest) return [];
  return newest.evidence.map((e) => ({
    id: e.id,
    kind: e.kind,
    points: history.samples.flatMap((s) => {
      const match = s.evidence.find((x) => x.id === e.id);
      return match ? [{ label: s.label, value: match.value }] : [];
    }),
  }));
}

/** A plain-language summary used for the chart's accessible name. */
export function describeSeries({ id, kind, points }: Series): string {
  const n = points.length;
  const count = `${n} sample${n === 1 ? "" : "s"}`;
  if (!n) return `${id} (${kind}): no samples`;
  const first = points[0].value;
  const last = points[n - 1].value;
  const peak = Math.max(...points.map((p) => p.value));
  if (n === 1) return `${id} (${kind}): ${last} in 1 sample`;
  const trend =
    last > first
      ? `rose from ${first} to ${last}`
      : last < first
        ? `fell from ${first} to ${last}`
        : points.every((p) => p.value === first)
          ? `held at ${last}`
          : `ended at ${last}, where it started`;
  const peakNote = peak > Math.max(first, last) ? `, peaking at ${peak}` : "";
  return `${id} (${kind}) ${trend}${peakNote} over ${count}`;
}
