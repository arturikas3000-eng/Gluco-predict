import React from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BellRing,
  ScanLine,
  Upload,
} from 'lucide-react';
import type {
  BolusBreakdown,
  GlucoseUnit,
  LibreSensorModel,
  SensorAlarmsConfig,
  TrendInfo,
} from '../types/diabetes';
import {
  formatCompactRemainingTime,
  formatGlucose,
  formatGlucoseRate,
  formatRemainingSensorDays,
  getSensorWearStatus,
  SENSOR_SPECS,
} from '../utils/pkEngine';

interface LibreLinkHeroCardProps {
  currentGlucose: number;
  trend: TrendInfo;
  sensorModel: LibreSensorModel;
  sensorStartedAt: number | null;
  sensorAlreadyStarted?: boolean;
  alarms: SensorAlarmsConfig;
  unit: GlucoseUnit;
  bolusBreakdown: BolusBreakdown;
  activeIob: number;
  tirPercent: number;
  avgGlucose: number;
  projectedRange: { minVal: number; maxVal: number };
  basalDose: number;
  icr: number;
  onOpenImport: () => void;
  onSimulateScan: () => void;
  onOpenSensorHub: () => void;
  onOpenProfileSettings: () => void;
}

export const LibreLinkHeroCard: React.FC<LibreLinkHeroCardProps> = ({
  currentGlucose,
  trend,
  sensorModel,
  sensorStartedAt,
  sensorAlreadyStarted = true,
  alarms,
  unit,
  bolusBreakdown,
  activeIob,
  tirPercent,
  avgGlucose,
  projectedRange,
  basalDose,
  icr,
  onOpenImport,
  onSimulateScan,
  onOpenSensorHub,
  onOpenProfileSettings,
}) => {
  const spec = SENSOR_SPECS[sensorModel];
  const wear = getSensorWearStatus(sensorStartedAt, spec.wearDays, Date.now(), sensorAlreadyStarted);

  const lowAlarmActive =
    sensorModel !== 'libre1' && alarms.lowEnabled && currentGlucose <= alarms.lowThresholdMgDl;
  const highAlarmActive =
    sensorModel !== 'libre1' && alarms.highEnabled && currentGlucose >= alarms.highThresholdMgDl;

  const zone =
    currentGlucose < 70
      ? {
          headerClass:
            'border-b border-rose-500/40 bg-rose-600 text-white dark:bg-[#1a090d] dark:text-rose-100',
          accentText: 'text-rose-100 dark:text-rose-400',
          circleClass:
            'border-white/80 bg-white/15 text-white dark:border-rose-400/70 dark:bg-rose-500/15 dark:text-rose-300',
          label: `Baja (<${formatGlucose(70, unit)} ${unit})`,
          hint: 'Prioriza tomar azúcar rápido ahora',
        }
      : currentGlucose > 180
        ? {
            headerClass:
              'border-b border-amber-500/40 bg-amber-600 text-white dark:bg-[#191206] dark:text-amber-100',
            accentText: 'text-amber-100 dark:text-amber-400',
            circleClass:
              'border-white/80 bg-white/15 text-white dark:border-amber-400/70 dark:bg-amber-500/15 dark:text-amber-300',
            label: `Alta (>${formatGlucose(180, unit)} ${unit})`,
            hint: 'Valora corrección o espera pre-bolo',
          }
        : {
            headerClass:
              'border-b border-emerald-500/40 bg-emerald-600 text-white dark:bg-[#08150f] dark:text-emerald-50',
            accentText: 'text-emerald-100 dark:text-emerald-400',
            circleClass:
              'border-white/80 bg-white/15 text-white dark:border-emerald-400/80 dark:bg-emerald-500/15 dark:text-emerald-300',
            label: `En rango (${formatGlucose(70, unit)}–${formatGlucose(180, unit)})`,
            hint: 'Tu nivel está dentro del objetivo',
          };

  const renderTrendIcon = () => {
    const cls = 'h-8 w-8';
    if (trend.arrow === '↑↑' || trend.arrow === '↑') return <ArrowUp className={cls} />;
    if (trend.arrow === '↗') return <ArrowUpRight className={cls} />;
    if (trend.arrow === '↘') return <ArrowDownRight className={cls} />;
    if (trend.arrow === '↓↓' || trend.arrow === '↓') return <ArrowDown className={cls} />;
    return <ArrowRight className={cls} />;
  };

  const remainingText = formatRemainingSensorDays(wear);

  return (
    <section
      aria-label="Monitor principal estilo Abbott LibreLink"
      className="overflow-hidden border border-zinc-200 bg-white dark:border-emerald-950/80 dark:bg-[#0b100e]"
    >
      {/* Tira superior estilo Abbott: estado del sensor + alarma activa si aplica */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-2.5 text-xs text-zinc-600 sm:px-6 dark:border-emerald-950/70 dark:bg-[#070a09] dark:text-zinc-300">
        <button
          type="button"
          onClick={onOpenSensorHub}
          className="flex flex-wrap items-center gap-2 font-medium hover:text-emerald-600 dark:hover:text-emerald-400"
        >
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {spec.name}
          </span>
          <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">
            ·
          </span>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            {!wear.isLinked
              ? 'Lectura directa / archivo importado'
              : `${remainingText} (Día ${wear.daysElapsed} de ${spec.wearDays})`}
          </span>
        </button>

        {(lowAlarmActive || highAlarmActive) && (
          <div
            className={`inline-flex items-center gap-1.5 font-semibold ${
              lowAlarmActive
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>
              {lowAlarmActive
                ? `Alarma de glucosa baja (≤${formatGlucose(alarms.lowThresholdMgDl, unit)} ${unit})`
                : `Alarma de glucosa alta (≥${formatGlucose(alarms.highThresholdMgDl, unit)} ${unit})`}
            </span>
          </div>
        )}
      </div>

      {/* Cabecera estilo LibreLink en negro y verde */}
      <div className={`${zone.headerClass} px-5 py-5 sm:px-6`}>
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          {/* Izquierda: Glucosa directa grande + flecha circular + días restantes */}
          <div className="flex items-center gap-5">
            <div>
              <p className={`text-xs font-semibold ${zone.accentText}`}>
                Tienes {formatGlucose(currentGlucose, unit)} {unit} · {zone.label}
              </p>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-5xl font-extrabold tracking-tight sm:text-6xl">
                  {formatGlucose(currentGlucose, unit)}
                </span>
                <span className="text-sm font-semibold opacity-90">{unit}</span>
              </div>
              <p className="mt-1 text-xs opacity-95">
                {trend.label} ({formatGlucoseRate(trend.ratePerMin, unit)}) ·{' '}
                <strong>{wear.isLinked ? `${remainingText} al sensor` : zone.hint}</strong>
              </p>
            </div>

            <div
              className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 ${zone.circleClass}`}
              title={`Tendencia: ${trend.label}`}
            >
              {renderTrendIcon()}
            </div>
          </div>

          {/* Derecha: Dosis recomendada clara y botones directos */}
          <div className="flex flex-col gap-3 border-t border-white/20 pt-4 dark:border-emerald-900/50 lg:items-end lg:border-t-0 lg:pt-0">
            <div className="lg:text-right">
              <span className={`block text-xs font-medium ${zone.accentText}`}>
                Dosis rápida recomendada ahora
              </span>
              {bolusBreakdown.rescueCarbsSuggested > 0 ? (
                <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
                  0.0 U · Toma {bolusBreakdown.rescueCarbsSuggested} g azúcar
                </p>
              ) : (
                <p className="mt-0.5 font-mono text-3xl font-bold tabular-nums">
                  {bolusBreakdown.recommendedBolus.toFixed(1)}{' '}
                  <span className="text-sm font-semibold">U rápida</span>
                </p>
              )}
              <p className="text-xs opacity-90">
                {bolusBreakdown.rescueCarbsSuggested > 0
                  ? 'No te pinches rápida con glucosa baja'
                  : bolusBreakdown.preBolusMinutes > 0
                    ? `Pinchar ${bolusBreakdown.preBolusMinutes} min antes · ${activeIob.toFixed(1)} U activas`
                    : `Puedes comer enseguida · ${activeIob.toFixed(1)} U activas`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSimulateScan}
                className="inline-flex min-h-[44px] items-center gap-1.5 bg-white px-3.5 py-2 text-xs font-semibold text-black transition-colors hover:bg-emerald-50 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <ScanLine className="h-4 w-4 shrink-0" />
                <span>{sensorModel === 'libre1' ? 'Comprobar glucosa (NFC)' : 'Nueva lectura'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex min-h-[44px] items-center gap-1.5 border border-white/50 bg-black/20 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-black/35 dark:border-emerald-500/40 dark:bg-[#050708] dark:text-emerald-300 dark:hover:border-emerald-400"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span>LibreView / JSON</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Resumen diario inferior estilo LibreLink */}
      <div className="grid grid-cols-2 divide-y divide-zinc-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-emerald-950/80">
        <button
          type="button"
          onClick={onOpenSensorHub}
          className="px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-emerald-950/25"
        >
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Tiempo del sensor</span>
          <span className="mt-0.5 block font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {formatCompactRemainingTime(wear)}
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {wear.isLinked ? `Día ${wear.daysElapsed} de ${spec.wearDays} (tocar para ajustar)` : 'Sin vincular'}
          </span>
        </button>
        <div className="px-4 py-3">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Tiempo en rango</span>
          <span className="mt-0.5 block font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {tirPercent}%
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Media {formatGlucose(avgGlucose, unit)} {unit}
          </span>
        </div>
        <div className="px-4 py-3">
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Rango previsto 4h</span>
          <span className="mt-0.5 block font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-300">
            {formatGlucose(projectedRange.minVal, unit)}–{formatGlucose(projectedRange.maxVal, unit)}{' '}
            <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{unit}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenProfileSettings}
          className="px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-emerald-950/25"
        >
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">Tu basal y RIC</span>
          <span className="mt-0.5 block font-mono text-lg font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
            {basalDose} <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">U</span>{' '}
            <span className="text-xs font-normal text-zinc-400">·</span>{' '}
            <span className="text-emerald-600 dark:text-emerald-400">1:{icr}g</span>
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Tocar para poner los tuyos
          </span>
        </button>
      </div>
    </section>
  );
};
