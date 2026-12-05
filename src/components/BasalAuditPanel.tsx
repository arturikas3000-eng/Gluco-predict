import React, { useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import type {
  AiPredictionResult,
  BasalAssessment,
  BolusBreakdown,
  PatientProfile,
} from '../types/diabetes';
import { formatGlucose, formatGlucoseHourly } from '../utils/pkEngine';

interface BasalAuditPanelProps {
  basalAssessment: BasalAssessment;
  bolusBreakdown: BolusBreakdown;
  profile: PatientProfile;
  aiPrediction: AiPredictionResult | null;
  aiError: string | null;
  onApplyBasalDose: (newDose: number) => void;
}

export const BasalAuditPanel: React.FC<BasalAuditPanelProps> = ({
  basalAssessment,
  bolusBreakdown,
  profile,
  aiPrediction,
  aiError,
  onApplyBasalDose,
}) => {
  const hasNightData = basalAssessment.nightMaxMgDl > 0;
  const unit = profile.unit;
  const [basalInput, setBasalInput] = useState(String(profile.basalDose));

  useEffect(() => {
    setBasalInput(String(profile.basalDose));
  }, [profile.basalDose]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Panel 1: Desglose sencillo de la dosis rápida según tu RIC y sensibilidad */}
      <section className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e]">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Por qué te sale esta dosis rápida
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Tu RIC: 1 U cubre {profile.icr} g · 1 U baja {formatGlucose(profile.isf, unit)} {unit}
            </p>
          </div>
          {aiPrediction && (
            <span
              className={`font-mono text-xs font-semibold whitespace-nowrap ${
                aiPrediction.riskAlert === 'alto'
                  ? 'text-rose-600 dark:text-rose-400'
                  : aiPrediction.riskAlert === 'moderado'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              Riesgo {aiPrediction.riskAlert}
            </span>
          )}
        </div>

        {aiError && (
          <div className="mb-3 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {aiError}
          </div>
        )}

        <div className="mb-4 border-y border-zinc-100 py-3 font-mono text-xs tabular-nums dark:border-emerald-950/60">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <div>
              <span className="block font-sans text-zinc-500 dark:text-zinc-400">Comida</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                +{bolusBreakdown.mealUnits.toFixed(1)} U
              </span>
            </div>
            <div>
              <span className="block font-sans text-zinc-500 dark:text-zinc-400">Corrección</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {bolusBreakdown.correctionUnits >= 0 ? '+' : ''}
                {bolusBreakdown.correctionUnits.toFixed(1)} U
              </span>
            </div>
            <div>
              <span className="block font-sans text-zinc-500 dark:text-zinc-400">Tendencia</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {bolusBreakdown.trendAdjustment >= 0 ? '+' : ''}
                {bolusBreakdown.trendAdjustment.toFixed(1)} U
              </span>
            </div>
            <div>
              <span className="block font-sans text-zinc-500 dark:text-zinc-400">Ya activa</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                −{bolusBreakdown.iobSubtracted.toFixed(2)} U
              </span>
            </div>
          </div>
          {bolusBreakdown.activityAdjustment !== 0 && (
            <p className="mt-2 font-sans text-[11px] text-zinc-500 dark:text-zinc-400">
              Ajuste actividad/estado: {bolusBreakdown.activityAdjustment > 0 ? '+' : ''}
              {bolusBreakdown.activityAdjustment}% ·{' '}
              <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                Total: {bolusBreakdown.recommendedBolus.toFixed(1)} U
              </strong>
            </p>
          )}
        </div>

        {aiPrediction ? (
          <div className="space-y-2.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
            <p className="font-semibold text-zinc-900 dark:text-emerald-300">
              {aiPrediction.summaryHeadline}
            </p>
            <p>{aiPrediction.rangePredictionText}</p>
            <p className="text-zinc-600 dark:text-zinc-400">{aiPrediction.bolusClinicalNote}</p>

            <div className="grid grid-cols-3 gap-2 border-t border-zinc-100 pt-2.5 font-mono tabular-nums dark:border-emerald-950/60">
              <div>
                <span className="block font-sans text-zinc-500 dark:text-zinc-400">Máximo</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {formatGlucose(aiPrediction.expectedPeakMgDl, unit)} {unit}
                </span>
              </div>
              <div>
                <span className="block font-sans text-zinc-500 dark:text-zinc-400">Mínimo</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                  {formatGlucose(aiPrediction.expectedNadirMgDl, unit)} {unit}
                </span>
              </div>
              <div>
                <span className="block font-sans text-zinc-500 dark:text-zinc-400">En rango</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {aiPrediction.projectedTirPercent}%
                </span>
              </div>
            </div>

            {aiPrediction.actionableSteps?.length > 0 && (
              <ul className="space-y-1 border-t border-zinc-100 pt-2.5 text-xs text-zinc-600 dark:border-emerald-950/60 dark:text-zinc-400">
                {aiPrediction.actionableSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      0{idx + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {bolusBreakdown.rationale.map((line, i) => (
              <p key={i}>· {line}</p>
            ))}
            <p className="pt-1 text-zinc-500 dark:text-zinc-400">
              Pulsa <strong className="text-emerald-600 dark:text-emerald-400">Predecir curva con IA</strong> para ver el análisis de tus próximas 4 horas.
            </p>
          </div>
        )}
      </section>

      {/* Panel 2: Tu insulina lenta (Basal manual) */}
      <section
        id="ajuste-basal"
        className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e]"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Tu insulina lenta (Basal)
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {profile.basalType.split(' ')[0]} · Hora habitual {profile.basalHour}
            </p>
          </div>
          <Moon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 border-y border-zinc-100 py-3 font-mono tabular-nums dark:border-emerald-950/60">
          <div>
            <span className="block font-sans text-xs text-zinc-500 dark:text-zinc-400">
              Tu basal actual
            </span>
            <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
              {profile.basalDose} <span className="text-xs font-normal text-zinc-500">U/día</span>
            </span>
          </div>
          <div>
            <span className="block font-sans text-xs text-zinc-500 dark:text-zinc-400">
              Evolución nocturna
            </span>
            <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {hasNightData
                ? `${formatGlucoseHourly(basalAssessment.overnightDriftMgDlPerHour, unit)}/h`
                : 'Sin datos noche'}
            </span>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = Number(basalInput.replace(',', '.'));
            if (!Number.isNaN(val) && val >= 1 && val <= 200) {
              onApplyBasalDose(val);
            }
          }}
          className="mb-3 flex flex-wrap items-end gap-2 border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#070a09]"
        >
          <div className="min-w-[140px] flex-1">
            <label
              htmlFor="manual-basal-panel-input"
              className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Cambiar tu basal manualmente (U/día)
            </label>
            <input
              id="manual-basal-panel-input"
              type="number"
              min={1}
              max={200}
              step={0.5}
              value={basalInput}
              onChange={(e) => setBasalInput(e.target.value)}
              className="min-h-[38px] w-full border border-zinc-300 bg-white px-2.5 py-1 font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
            />
          </div>
          <button
            type="submit"
            className="min-h-[38px] bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            Guardar basal
          </button>
        </form>

        <p className="font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
          {hasNightData
            ? `Lecturas nocturnas (00:00–06:30): entre ${formatGlucose(basalAssessment.nightMinMgDl, unit)} y ${formatGlucose(basalAssessment.nightMaxMgDl, unit)} ${unit}`
            : 'Sin lecturas nocturnas registradas (00:00–06:30).'}
        </p>
      </section>
    </div>
  );
};
