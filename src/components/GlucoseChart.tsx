import React, { useMemo, useState } from 'react';
import type {
  AiPredictionResult,
  GlucosePoint,
  GlucoseUnit,
  InsulinEvent,
  LibreSensorModel,
  PredictedPoint,
} from '../types/diabetes';
import { formatGlucose, SENSOR_SPECS } from '../utils/pkEngine';

interface GlucoseChartProps {
  points: GlucosePoint[];
  events: InsulinEvent[];
  baselineCurve: PredictedPoint[];
  aiPrediction: AiPredictionResult | null;
  nowMs: number;
  sensorModel: LibreSensorModel;
  unit: GlucoseUnit;
  targetGlucose: number;
  isLoadingAi: boolean;
}

interface HoverSample {
  x: number;
  y: number;
  timestamp: number;
  mgDl: number;
  p10?: number;
  p90?: number;
  iob?: number;
  cob?: number;
  isPrediction: boolean;
}

export const GlucoseChart: React.FC<GlucoseChartProps> = ({
  points,
  events,
  baselineCurve,
  aiPrediction,
  nowMs,
  sensorModel,
  unit,
  targetGlucose,
  isLoadingAi,
}) => {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [historyHours, setHistoryHours] = useState<6 | 12 | 24>(6);

  const spec = SENSOR_SPECS[sensorModel];

  const mergedPrediction: PredictedPoint[] = useMemo(() => {
    if (!aiPrediction || !aiPrediction.predictedCurve?.length) {
      return baselineCurve;
    }
    const aiMap = new Map(aiPrediction.predictedCurve.map((p) => [p.minuteOffset, p]));
    return baselineCurve.map((b) => {
      const aiPt = aiMap.get(b.minuteOffset);
      if (!aiPt) return b;
      return {
        ...b,
        expected: Math.round(aiPt.expected),
        p10: Math.round(Math.min(aiPt.p10, aiPt.expected)),
        p90: Math.round(Math.max(aiPt.p90, aiPt.expected)),
      };
    });
  }, [baselineCurve, aiPrediction]);

  const minTimeMs = nowMs - historyHours * 3600000;
  const maxTimeMs = nowMs + 4 * 3600000;

  const visibleHistory = useMemo(
    () =>
      points
        .filter((p) => p.timestamp >= minTimeMs && p.timestamp <= nowMs)
        .sort((a, b) => a.timestamp - b.timestamp),
    [points, minTimeMs, nowMs]
  );

  const maxY = useMemo(() => {
    const allVals = [
      ...visibleHistory.map((p) => p.mgDl),
      ...mergedPrediction.map((p) => p.p90),
      220,
    ];
    const peak = Math.max(...allVals);
    return peak > 280 ? 360 : peak > 230 ? 300 : 260;
  }, [visibleHistory, mergedPrediction]);

  const minY = 40;
  const width = 920;
  const height = 330;
  const pad = { top: 20, right: 24, bottom: 38, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const toX = (ts: number) =>
    pad.left + ((ts - minTimeMs) / Math.max(1, maxTimeMs - minTimeMs)) * plotW;

  const toY = (mg: number) => {
    const clamped = Math.max(minY, Math.min(maxY, mg));
    return pad.top + ((maxY - clamped) / (maxY - minY)) * plotH;
  };

  const nowX = toX(nowMs);

  const historyPath = useMemo(() => {
    if (visibleHistory.length === 0) return '';
    return visibleHistory
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.timestamp).toFixed(1)} ${toY(p.mgDl).toFixed(1)}`)
      .join(' ');
  }, [visibleHistory, minTimeMs, maxTimeMs, maxY]);

  const predExpectedPath = useMemo(() => {
    if (mergedPrediction.length === 0) return '';
    return mergedPrediction
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.timestamp).toFixed(1)} ${toY(p.expected).toFixed(1)}`)
      .join(' ');
  }, [mergedPrediction, minTimeMs, maxTimeMs, maxY]);

  const confidenceAreaPath = useMemo(() => {
    if (mergedPrediction.length < 2) return '';
    const upper = mergedPrediction
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.timestamp).toFixed(1)} ${toY(p.p90).toFixed(1)}`)
      .join(' ');
    const lower = [...mergedPrediction]
      .reverse()
      .map((p) => `L ${toX(p.timestamp).toFixed(1)} ${toY(p.p10).toFixed(1)}`)
      .join(' ');
    return `${upper} ${lower} Z`;
  }, [mergedPrediction, minTimeMs, maxTimeMs, maxY]);

  const allSamples: HoverSample[] = useMemo(() => {
    const hist: HoverSample[] = visibleHistory.map((p) => ({
      x: toX(p.timestamp),
      y: toY(p.mgDl),
      timestamp: p.timestamp,
      mgDl: p.mgDl,
      isPrediction: false,
    }));
    const pred: HoverSample[] = mergedPrediction.slice(1).map((p) => ({
      x: toX(p.timestamp),
      y: toY(p.expected),
      timestamp: p.timestamp,
      mgDl: p.expected,
      p10: p.p10,
      p90: p.p90,
      iob: p.iob,
      cob: p.cob,
      isPrediction: true,
    }));
    return [...hist, ...pred];
  }, [visibleHistory, mergedPrediction, minTimeMs, maxTimeMs, maxY]);

  const pickSampleAtClientX = (clientX: number, svgEl: SVGSVGElement) => {
    if (allSamples.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    const pointerX = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < allSamples.length; i++) {
      const d = Math.abs(allSamples[i].x - pointerX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoverIndex(bestIdx);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    pickSampleAtClientX(e.clientX, e.currentTarget);
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length > 0) {
      pickSampleAtClientX(e.touches[0].clientX, e.currentTarget);
    }
  };

  const activeSample = hoverIndex !== null ? allSamples[hoverIndex] ?? null : null;
  const yTicks = [40, 70, 110, 180, 250, 300, 350].filter((v) => v <= maxY);

  const timeTicks = useMemo(() => {
    const ticks: { ts: number; label: string }[] = [];
    const step = historyHours === 24 ? 4 : 2;
    for (let h = -historyHours; h <= 4; h += step) {
      const ts = nowMs + h * 3600000;
      const d = new Date(ts);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      ticks.push({
        ts,
        label: h === 0 ? 'Ahora' : `${hh}:${mm}`,
      });
    }
    return ticks;
  }, [nowMs, historyHours]);

  const visibleEvents = useMemo(
    () =>
      events.filter(
        (ev) => ev.timestamp >= minTimeMs && ev.timestamp <= nowMs && ev.type !== 'nfc_scan'
      ),
    [events, minTimeMs, nowMs]
  );

  const formatClock = (ts: number) => {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <section
      aria-label="Gráfica de glucosa y predicción"
      className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            3. Tu curva de azúcar (pasado y +4 horas)
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {spec.shortName} ({unit}) · Pasa el dedo o ratón por la línea para ver cada hora
          </p>
        </div>

        <div className="flex items-center border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-[#070a09]">
          {([6, 12, 24] as const).map((hrs) => (
            <button
              key={hrs}
              type="button"
              onClick={() => setHistoryHours(hrs)}
              className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                historyHours === hrs
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {hrs}h
            </button>
          ))}
        </div>
      </div>

      {/* Leyenda clara en negro y verde */}
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-emerald-600 dark:bg-emerald-400" />
          Lecturas sensor
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-emerald-500 dark:border-lime-300" />
          Predicción (+4h)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 bg-emerald-500/25" />
          Margen probable
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 bg-emerald-500/12" />
          Zona verde ({formatGlucose(70, unit)}–{formatGlucose(180, unit)} {unit})
        </span>
      </div>

      <div className="relative">
        {isLoadingAi && (
          <div className="pointer-events-none absolute right-3 top-3 z-10 border border-emerald-500/40 bg-white/95 px-2.5 py-1 font-mono text-xs text-emerald-700 dark:bg-[#050708]/95 dark:text-emerald-300">
            Calculando curva con IA...
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full cursor-crosshair touch-pan-y select-none overflow-visible"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIndex(null)}
          onTouchStart={handleTouchMove}
          onTouchMove={handleTouchMove}
          role="img"
          aria-label="Gráfica temporal de glucemia histórica y predicción a 4 horas"
        >
          {/* Zona segura 70-180 */}
          <rect
            x={pad.left}
            y={toY(180)}
            width={plotW}
            height={Math.max(0, toY(70) - toY(180))}
            className="fill-emerald-500/10 dark:fill-emerald-500/10"
          />

          {/* Zona baja <70 */}
          <rect
            x={pad.left}
            y={toY(70)}
            width={plotW}
            height={Math.max(0, toY(minY) - toY(70))}
            className="fill-rose-500/8 dark:fill-rose-500/10"
          />

          {yTicks.map((val) => {
            const y = toY(val);
            const isLimit = val === 70 || val === 180;
            const isTarget = val === targetGlucose;
            return (
              <g key={val}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + plotW}
                  y2={y}
                  className={
                    val === 70
                      ? 'stroke-rose-500/70 dark:stroke-rose-500/60'
                      : val === 180
                        ? 'stroke-amber-500/70 dark:stroke-amber-500/60'
                        : isTarget
                          ? 'stroke-emerald-500/45'
                          : 'stroke-zinc-200 dark:stroke-zinc-800/90'
                  }
                  strokeWidth={isLimit ? 1 : 0.75}
                  strokeDasharray={isLimit ? '4 4' : undefined}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-zinc-400 font-mono text-[10px] tabular-nums dark:fill-zinc-500"
                >
                  {formatGlucose(val, unit)}
                </text>
              </g>
            );
          })}

          {timeTicks.map((tick) => {
            const x = toX(tick.ts);
            const isNow = tick.label === 'Ahora';
            return (
              <g key={tick.ts}>
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={pad.top + plotH}
                  className={
                    isNow
                      ? 'stroke-emerald-500/60'
                      : 'stroke-zinc-100 dark:stroke-zinc-800/70'
                  }
                  strokeWidth={isNow ? 1.2 : 0.75}
                  strokeDasharray={isNow ? '3 3' : undefined}
                />
                <text
                  x={x}
                  y={height - 12}
                  textAnchor="middle"
                  className={`font-mono text-[10px] tabular-nums ${
                    isNow
                      ? 'fill-emerald-700 font-semibold dark:fill-emerald-400'
                      : 'fill-zinc-400 dark:fill-zinc-500'
                  }`}
                >
                  {tick.label}
                </text>
              </g>
            );
          })}

          {confidenceAreaPath && (
            <path d={confidenceAreaPath} className="fill-emerald-500/20 dark:fill-emerald-400/18" />
          )}

          {historyPath && (
            <path
              d={historyPath}
              fill="none"
              className="stroke-emerald-600 dark:stroke-emerald-400"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {sensorModel === 'libre1' &&
            visibleHistory.map((p) => (
              <circle
                key={p.timestamp}
                cx={toX(p.timestamp)}
                cy={toY(p.mgDl)}
                r={2.5}
                className="fill-white stroke-emerald-600 dark:fill-[#0b100e] dark:stroke-emerald-400"
                strokeWidth={1.5}
              />
            ))}

          {predExpectedPath && (
            <path
              d={predExpectedPath}
              fill="none"
              className="stroke-emerald-500 dark:stroke-lime-300"
              strokeWidth={2.4}
              strokeDasharray="6 4"
              strokeLinejoin="round"
            />
          )}

          {visibleEvents.map((ev) => {
            const x = toX(ev.timestamp);
            const yBase = pad.top + plotH - 4;
            const color =
              ev.type === 'bolus'
                ? 'fill-emerald-500 dark:fill-emerald-400'
                : ev.type === 'meal'
                  ? 'fill-amber-500 dark:fill-amber-400'
                  : 'fill-lime-500 dark:fill-lime-300';
            const label =
              ev.type === 'bolus'
                ? `${ev.units}U`
                : ev.type === 'meal'
                  ? `${ev.carbs}g`
                  : `B${ev.units}U`;
            return (
              <g key={ev.id} transform={`translate(${x}, ${yBase})`}>
                <polygon points="0,-7 -4,0 4,0" className={color} />
                <text
                  x={0}
                  y={-10}
                  textAnchor="middle"
                  className="fill-zinc-500 font-mono text-[9px] tabular-nums dark:fill-zinc-400"
                >
                  {label}
                </text>
              </g>
            );
          })}

          {visibleHistory.length > 0 && (
            <circle
              cx={toX(visibleHistory[visibleHistory.length - 1].timestamp)}
              cy={toY(visibleHistory[visibleHistory.length - 1].mgDl)}
              r={4.5}
              className="fill-emerald-600 stroke-white dark:fill-emerald-400 dark:stroke-[#050708]"
              strokeWidth={2}
            />
          )}

          {activeSample && (
            <g>
              <line
                x1={activeSample.x}
                y1={pad.top}
                x2={activeSample.x}
                y2={pad.top + plotH}
                className="stroke-emerald-500/60"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={activeSample.x}
                cy={activeSample.y}
                r={4.5}
                className={
                  activeSample.isPrediction
                    ? 'fill-lime-400 stroke-white dark:stroke-[#050708]'
                    : 'fill-emerald-500 stroke-white dark:fill-emerald-400 dark:stroke-[#050708]'
                }
                strokeWidth={2}
              />
            </g>
          )}
        </svg>

        {activeSample && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-2.5 font-mono text-xs text-zinc-700 tabular-nums dark:border-emerald-950/60 dark:text-zinc-300">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-zinc-900 dark:text-emerald-300">
                {formatClock(activeSample.timestamp)}
              </span>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <span>
                {activeSample.isPrediction ? 'Previsión:' : 'Sensor:'}{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {formatGlucose(activeSample.mgDl, unit)} {unit}
                </strong>
              </span>
              {activeSample.p10 !== undefined && activeSample.p90 !== undefined && (
                <>
                  <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                    ·
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Entre {formatGlucose(activeSample.p10, unit)} y {formatGlucose(activeSample.p90, unit)}{' '}
                    {unit}
                  </span>
                </>
              )}
            </div>
            {activeSample.isPrediction && (
              <div className="flex items-center gap-3 text-zinc-500 dark:text-zinc-400">
                <span>Insulina activa: {activeSample.iob?.toFixed(2)} U</span>
                <span>·</span>
                <span>Comida restante: {activeSample.cob} g</span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
