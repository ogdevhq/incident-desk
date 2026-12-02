import React, { useLayoutEffect, useRef, useState } from "react";
import { describeSeries, toSeries, type History, type Series } from "./signals";

const H = 132;
const M = { top: 14, right: 40, bottom: 24, left: 30 };
const plotH = H - M.top - M.bottom;

/** Track an element's width so text and marks stay at true pixel size. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(200, Math.round(el.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A clean axis maximum: at least 1, rounded up to 1, 2, 5 × 10ⁿ. */
export function niceMax(value: number) {
  if (value <= 1) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].map((m) => m * step).find((m) => m >= value)!;
}

/** Known capacities keep small fluctuations in proportion. */
const capacity: Record<string, number> = { pool: 4, errors: 12, deployment: 1 };
export function axisMax(kind: string, peak: number) {
  const cap = capacity[kind];
  return cap !== undefined && peak <= cap ? cap : niceMax(peak);
}

function SignalChart({
  series,
  cited,
  selected,
}: {
  series: Series;
  cited: boolean;
  selected: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [frame, W] = useWidth<HTMLDivElement>(320);
  const plotW = W - M.left - M.right;
  const { points } = series;
  const top = axisMax(series.kind, Math.max(...points.map((p) => p.value)));
  const x = (i: number) =>
    M.left + (points.length === 1 ? plotW : (i / (points.length - 1)) * plotW);
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  // Binary signals (a release happened or not) change in steps, not slopes.
  const step = series.kind === "deployment";
  const path = points
    .map((p, i) => {
      if (i === 0) return `M${x(0)},${y(p.value)}`;
      return step
        ? `H${x(i)}V${y(p.value)}`
        : `L${x(i)},${y(p.value)}`;
    })
    .join("");
  const area = `${path}V${y(0)}H${x(0)}Z`;
  const last = points.length - 1;
  const shown = active;

  function track(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const i =
      points.length === 1 ? 0 : Math.round(((px - M.left) / plotW) * last);
    setActive(Math.min(last, Math.max(0, i)));
  }

  return (
    <figure
      className={
        "signal-chart" + (selected ? " highlight" : "") + (cited ? " cited" : "")
      }
    >
      <figcaption>
        <span className="chart-kind">{series.kind.toUpperCase()}</span>
        <code>{series.id}</code>
        {cited && <span className="chart-cited">Cited in report</span>}
      </figcaption>
      <div className="chart-frame" ref={frame}>
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={describeSeries(series)}
          onPointerMove={track}
          onPointerLeave={() => setActive(null)}
        >
          {[0, top].map((t) => (
            <g key={t}>
              <line
                className="chart-grid"
                x1={M.left}
                x2={M.left + plotW}
                y1={y(t)}
                y2={y(t)}
              />
              <text className="chart-tick" x={M.left - 8} y={y(t) + 4} textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          <text className="chart-tick" x={x(0)} y={H - 6} textAnchor="start">
            {points[0].label}
          </text>
          {last > 0 && (
            <text className="chart-tick" x={x(last)} y={H - 6} textAnchor="end">
              {points[last].label}
            </text>
          )}
          {last > 0 && <path className="chart-area" d={area} />}
          {last > 0 && <path className="chart-line" d={path} />}
          {shown !== null && (
            <line
              className="chart-crosshair"
              x1={x(shown)}
              x2={x(shown)}
              y1={M.top}
              y2={M.top + plotH}
            />
          )}
          <circle className="chart-dot" cx={x(last)} cy={y(points[last].value)} r={4} />
          {shown !== null && shown !== last && (
            <circle
              className="chart-dot"
              cx={x(shown)}
              cy={y(points[shown].value)}
              r={4}
            />
          )}
          <text
            className="chart-end"
            x={x(last) + 9}
            y={y(points[last].value) + 4}
          >
            {points[last].value}
          </text>
        </svg>
        {shown !== null && (
          <div
            className="chart-tip"
            aria-hidden="true"
            style={{
              left: `${(x(shown) / W) * 100}%`,
              transform: `translateX(${shown > last / 2 ? "-105%" : "5%"})`,
            }}
          >
            <strong>{points[shown].value}</strong>
            <span>{points[shown].label}</span>
          </div>
        )}
      </div>
    </figure>
  );
}

export function SignalCharts({
  history,
  live,
  busy,
  cited,
  selected,
  onSample,
}: {
  history: History;
  live: boolean;
  busy: boolean;
  cited: string[];
  selected: string;
  onSample: () => void;
}) {
  const series = toSeries(history);
  const samples = history.samples;
  return (
    <section className="panel signal-history" aria-labelledby="signal-history-title">
      <div className="panelhead">
        <h2 id="signal-history-title">Signal history</h2>
        <span>
          {samples.length} SAMPLE{samples.length === 1 ? "" : "S"}
        </span>
      </div>
      <p className="paneldesc">
        {history.source === "fixture"
          ? "How each signal moved before this snapshot. Eight deterministic fixture samples, five minutes apart; the last matches the evidence above."
          : "Every sample collected from the local service for this scenario, oldest first. A scenario change starts a new history."}
      </p>
      {live && (
        <div className="sample-controls">
          <button className="quiet" disabled={busy} onClick={onSample}>
            Take another sample
          </button>
          <small>
            Each sample runs 12 real handler requests. Queue samples also add a
            20-job burst, so sampling itself grows the backlog.
          </small>
        </div>
      )}
      <div className="chart-grid-list">
        {series.map((s) => (
          <SignalChart
            key={s.id}
            series={s}
            cited={cited.includes(s.id)}
            selected={selected === s.id}
          />
        ))}
      </div>
      {series.length === 0 && (
        <p className="paneldesc">No samples collected yet.</p>
      )}
      <details className="chart-table">
        <summary>Show data table</summary>
        <div className="table-scroll">
          <table>
            <caption className="sr">Signal values by sample, oldest first</caption>
            <thead>
              <tr>
                <th scope="col">Sample</th>
                {series.map((s) => (
                  <th scope="col" key={s.id}>
                    {s.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {samples.map((sample, i) => (
                <tr key={i}>
                  <th scope="row">{sample.label}</th>
                  {series.map((s) => (
                    <td key={s.id}>
                      {sample.evidence.find((e) => e.id === s.id)?.value ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="chart-note">
        {history.source === "fixture"
          ? "Offline fixtures illustrate the shape of each incident. They are not measured service metrics."
          : "Samples are taken only when you select a scenario, run an investigation or take a sample. Nothing polls in the background."}
      </p>
    </section>
  );
}
