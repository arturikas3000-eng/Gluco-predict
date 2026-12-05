import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles, Syringe, Utensils } from 'lucide-react';
import type {
  AbsorptionSpeed,
  ActivityLevel,
  BasalType,
  BolusBreakdown,
  HealthState,
  PatientProfile,
  RapidType,
  SimulationScenario,
} from '../types/diabetes';
import { formatGlucose, toDisplayValue, toMgDl } from '../utils/pkEngine';

interface ControlSidebarProps {
  profile: PatientProfile;
  onUpdateProfile: (patch: Partial<PatientProfile>) => void;
  scenario: SimulationScenario;
  onUpdateScenario: (patch: Partial<SimulationScenario>) => void;
  bolusBreakdown: BolusBreakdown;
  onRunAiPrediction: () => void;
  isLoadingAi: boolean;
  onCommitBolusAndMeal: () => void;
}

const MEAL_PRESETS = [
  { label: 'Solo corregir (0 g)', carbs: 0, absorption: 'mixta' as AbsorptionSpeed },
  { label: 'Ligera (25 g)', carbs: 25, absorption: 'rapida' as AbsorptionSpeed },
  { label: 'Normal (50 g)', carbs: 50, absorption: 'mixta' as AbsorptionSpeed },
  { label: 'Pasta / Pizza (75 g)', carbs: 75, absorption: 'lenta' as AbsorptionSpeed },
];

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  profile,
  onUpdateProfile,
  scenario,
  onUpdateScenario,
  bolusBreakdown,
  onRunAiPrediction,
  isLoadingAi,
  onCommitBolusAndMeal,
}) => {
  const [showSettings, setShowSettings] = useState(true);
  const [carbsDraft, setCarbsDraft] = useState(String(scenario.carbs));
  const [icrDraft, setIcrDraft] = useState(String(profile.icr));
  const [isfDraft, setIsfDraft] = useState(String(toDisplayValue(profile.isf, profile.unit)));
  const [targetDraft, setTargetDraft] = useState(
    String(toDisplayValue(profile.targetGlucose, profile.unit))
  );
  const [diaDraft, setDiaDraft] = useState(String(profile.diaHours));
  const [basalDraft, setBasalDraft] = useState(String(profile.basalDose));

  useEffect(() => {
    setCarbsDraft(String(scenario.carbs));
  }, [scenario.carbs]);

  useEffect(() => {
    setIcrDraft(String(profile.icr));
  }, [profile.icr]);

  useEffect(() => {
    setIsfDraft(String(toDisplayValue(profile.isf, profile.unit)));
  }, [profile.isf, profile.unit]);

  useEffect(() => {
    setTargetDraft(String(toDisplayValue(profile.targetGlucose, profile.unit)));
  }, [profile.targetGlucose, profile.unit]);

  useEffect(() => {
    setDiaDraft(String(profile.diaHours));
  }, [profile.diaHours]);

  useEffect(() => {
    setBasalDraft(String(profile.basalDose));
  }, [profile.basalDose]);

  const activeDose =
    scenario.customBolusUnits !== null ? scenario.customBolusUnits : bolusBreakdown.recommendedBolus;

  return (
    <aside
      id="calculadora-bolo"
      className="flex flex-col gap-5 border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e]"
    >
      {/* PASO 2: Comida y deporte */}
      <div>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            2. ¿Qué vas a comer?
          </h2>
          <span className="font-mono text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {scenario.carbs} g HC
          </span>
        </div>

        {/* Botones de 1 toque */}
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {MEAL_PRESETS.map((preset) => {
            const selected =
              scenario.carbs === preset.carbs && scenario.absorption === preset.absorption;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  onUpdateScenario({
                    carbs: preset.carbs,
                    absorption: preset.absorption,
                    customBolusUnits: null,
                  })
                }
                className={`min-h-[44px] border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  selected
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-300 dark:hover:border-emerald-800'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Slider y número exacto */}
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
            <label htmlFor="range-carbs">Ajustar gramos exactos</label>
            <input
              type="number"
              min={0}
              max={200}
              step={5}
              value={carbsDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setCarbsDraft(raw);
                const parsed = Number(raw.replace(',', '.'));
                if (raw.trim() !== '' && !Number.isNaN(parsed) && parsed >= 0 && parsed <= 200) {
                  onUpdateScenario({ carbs: Math.round(parsed) });
                }
              }}
              onBlur={(e) => {
                const parsed = Number(e.target.value.replace(',', '.'));
                const clamped =
                  e.target.value.trim() === '' || Number.isNaN(parsed)
                    ? 0
                    : Math.max(0, Math.min(200, Math.round(parsed)));
                setCarbsDraft(String(clamped));
                onUpdateScenario({ carbs: clamped });
              }}
              className="w-16 border border-zinc-200 bg-zinc-50 px-2 py-1 text-right font-mono text-xs text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            />
          </div>
          <input
            id="range-carbs"
            type="range"
            min={0}
            max={200}
            step={5}
            value={scenario.carbs}
            onChange={(e) => onUpdateScenario({ carbs: Number(e.target.value) })}
            className="h-2 w-full cursor-pointer accent-emerald-500"
          />
        </div>

        {/* Velocidad de subida */}
        <div className="mb-3.5">
          <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            ¿Cómo sube el azúcar esta comida?
          </label>
          <div className="grid grid-cols-3 gap-1 border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-[#070a09]">
            {(
              [
                { id: 'rapida', label: 'Rápida' },
                { id: 'mixta', label: 'Normal' },
                { id: 'lenta', label: 'Lenta/Grasa' },
              ] as { id: AbsorptionSpeed; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateScenario({ absorption: opt.id })}
                className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  scenario.absorption === opt.id
                    ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Deporte y estado */}
        <div className="mb-4 grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="select-activity"
              className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              ¿Harás ejercicio?
            </label>
            <select
              id="select-activity"
              value={scenario.activity}
              onChange={(e) => onUpdateScenario({ activity: e.target.value as ActivityLevel })}
              className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            >
              <option value="reposo">No, reposo</option>
              <option value="moderada">Caminar (−20%)</option>
              <option value="intensa">Deporte fuerte (−35%)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="select-health"
              className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              ¿Cómo estás hoy?
            </label>
            <select
              id="select-health"
              value={scenario.healthState}
              onChange={(e) => onUpdateScenario({ healthState: e.target.value as HealthState })}
              className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            >
              <option value="normal">Bien / Normal</option>
              <option value="estres_enfermedad">Estrés / Fiebre (+15%)</option>
            </select>
          </div>
        </div>

        {/* Probar otra dosis antes de pinchar */}
        <div className="mb-4 border border-zinc-200 bg-zinc-50 p-3 dark:border-emerald-950/70 dark:bg-[#070a09]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Dosis rápida a simular
            </span>
            {scenario.customBolusUnits !== null && (
              <button
                type="button"
                onClick={() => onUpdateScenario({ customBolusUnits: null })}
                className="text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Volver a {bolusBreakdown.recommendedBolus.toFixed(1)} U
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateScenario({
                  customBolusUnits: Math.max(0, Math.round((activeDose - 0.5) * 2) / 2),
                })
              }
              className="min-h-[44px] w-14 border border-zinc-200 bg-white font-mono text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-200 dark:hover:border-emerald-600"
              aria-label="Restar 0.5 unidades"
            >
              −0.5
            </button>
            <div className="text-center font-mono">
              <span className="text-2xl font-bold text-zinc-900 tabular-nums dark:text-emerald-400">
                {activeDose.toFixed(1)}
              </span>
              <span className="ml-1 text-xs text-zinc-500 dark:text-zinc-400">U rápida</span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateScenario({ customBolusUnits: Math.round((activeDose + 0.5) * 2) / 2 })
              }
              className="min-h-[44px] w-14 border border-zinc-200 bg-white font-mono text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-200 dark:hover:border-emerald-600"
              aria-label="Sumar 0.5 unidades"
            >
              +0.5
            </button>
          </div>
        </div>

        {/* Botones principales */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onRunAiPrediction}
            disabled={isLoadingAi}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="whitespace-nowrap">
              {isLoadingAi ? 'Calculando con IA...' : 'Predecir curva con IA'}
            </span>
          </button>

          <button
            type="button"
            onClick={onCommitBolusAndMeal}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-emerald-950/80 dark:bg-[#070a09] dark:text-zinc-200 dark:hover:border-emerald-600"
          >
            {activeDose > 0 ? (
              <Syringe className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : (
              <Utensils className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            )}
            <span className="whitespace-nowrap">
              Apuntar en historial ({activeDose.toFixed(1)} U y {scenario.carbs} g)
            </span>
          </button>
        </div>
      </div>

      <hr className="border-zinc-200 dark:border-emerald-950/70" />

      {/* PASO 3: Ajustes de pauta */}
      <div>
        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Ajustar ratios e insulinas
            </h2>
            <p className="mt-0.5 font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
              RIC 1U:{profile.icr}g · Sens. {formatGlucose(profile.isf, profile.unit)} · Basal{' '}
              {profile.basalDose}U
            </p>
          </div>
          {showSettings ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-emerald-500" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-emerald-500" />
          )}
        </button>

        {showSettings && (
          <div className="mt-3 space-y-3.5 border-t border-zinc-100 pt-3.5 dark:border-emerald-950/60">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="input-icr"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Ratio RIC (1 U cubre g)
                </label>
                <input
                  id="input-icr"
                  type="number"
                  min={1}
                  max={60}
                  step={0.5}
                  value={icrDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setIcrDraft(raw);
                    const parsed = Number(raw.replace(',', '.'));
                    if (raw.trim() !== '' && !Number.isNaN(parsed) && parsed >= 1 && parsed <= 60) {
                      onUpdateProfile({ icr: parsed, autoCalculateRatios: false });
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = Number(e.target.value.replace(',', '.'));
                    const clamped =
                      e.target.value.trim() === '' || Number.isNaN(parsed)
                        ? profile.icr
                        : Math.max(1, Math.min(60, parsed));
                    setIcrDraft(String(clamped));
                    onUpdateProfile({ icr: clamped, autoCalculateRatios: false });
                  }}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="input-isf"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  1 U baja ({profile.unit})
                </label>
                <input
                  id="input-isf"
                  type="number"
                  min={profile.unit === 'mmol/L' ? 0.5 : 10}
                  max={profile.unit === 'mmol/L' ? 10 : 150}
                  step={profile.unit === 'mmol/L' ? 0.2 : 5}
                  value={isfDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setIsfDraft(raw);
                    const num = Number(raw.replace(',', '.'));
                    const mg = toMgDl(num, profile.unit);
                    if (raw.trim() !== '' && !Number.isNaN(num) && mg >= 10 && mg <= 150) {
                      onUpdateProfile({ isf: mg, autoCalculateRatios: false });
                    }
                  }}
                  onBlur={(e) => {
                    const num = Number(e.target.value.replace(',', '.'));
                    const mg =
                      e.target.value.trim() === '' || Number.isNaN(num)
                        ? profile.isf
                        : Math.max(10, Math.min(150, toMgDl(num, profile.unit)));
                    setIsfDraft(String(toDisplayValue(mg, profile.unit)));
                    onUpdateProfile({ isf: mg, autoCalculateRatios: false });
                  }}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="input-target"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Objetivo ({profile.unit})
                </label>
                <input
                  id="input-target"
                  type="number"
                  min={profile.unit === 'mmol/L' ? 4.4 : 80}
                  max={profile.unit === 'mmol/L' ? 8.9 : 160}
                  step={profile.unit === 'mmol/L' ? 0.2 : 5}
                  value={targetDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setTargetDraft(raw);
                    const num = Number(raw.replace(',', '.'));
                    const mg = toMgDl(num, profile.unit);
                    if (raw.trim() !== '' && !Number.isNaN(num) && mg >= 80 && mg <= 160) {
                      onUpdateProfile({ targetGlucose: mg });
                    }
                  }}
                  onBlur={(e) => {
                    const num = Number(e.target.value.replace(',', '.'));
                    const mg =
                      e.target.value.trim() === '' || Number.isNaN(num)
                        ? profile.targetGlucose
                        : Math.max(80, Math.min(160, toMgDl(num, profile.unit)));
                    setTargetDraft(String(toDisplayValue(mg, profile.unit)));
                    onUpdateProfile({ targetGlucose: mg });
                  }}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="input-dia"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Duración rápida (h)
                </label>
                <input
                  id="input-dia"
                  type="number"
                  min={2.5}
                  max={6}
                  step={0.5}
                  value={diaDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDiaDraft(raw);
                    const parsed = Number(raw.replace(',', '.'));
                    if (raw.trim() !== '' && !Number.isNaN(parsed) && parsed >= 2.5 && parsed <= 6) {
                      onUpdateProfile({ diaHours: parsed });
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = Number(e.target.value.replace(',', '.'));
                    const clamped =
                      e.target.value.trim() === '' || Number.isNaN(parsed)
                        ? profile.diaHours
                        : Math.max(2.5, Math.min(6, parsed));
                    setDiaDraft(String(clamped));
                    onUpdateProfile({ diaHours: clamped });
                  }}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="select-rapid"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Insulina rápida
              </label>
              <select
                id="select-rapid"
                value={profile.rapidType}
                onChange={(e) => onUpdateProfile({ rapidType: e.target.value as RapidType })}
                className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
              >
                <option value="Fiasp / Lyumjev (Ultra-rápida)">Fiasp / Lyumjev (Ultra-rápida)</option>
                <option value="NovoRapid / Humalog / Apidra (Rápida)">
                  NovoRapid / Humalog / Apidra (Rápida)
                </option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor="select-basal"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Insulina lenta (Basal)
                </label>
                <select
                  id="select-basal"
                  value={profile.basalType}
                  onChange={(e) => onUpdateProfile({ basalType: e.target.value as BasalType })}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                >
                  <option value="Tresiba (Degludec)">Tresiba</option>
                  <option value="Toujeo (Glargina U300)">Toujeo</option>
                  <option value="Lantus / Abasaglar (Glargina U100)">Lantus / Abasaglar</option>
                  <option value="Levemir (Detemir)">Levemir</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="input-basal-dose"
                  className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Dosis (U)
                </label>
                <input
                  id="input-basal-dose"
                  type="number"
                  min={1}
                  max={200}
                  step={0.5}
                  value={basalDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setBasalDraft(raw);
                    const parsed = Number(raw.replace(',', '.'));
                    if (raw.trim() !== '' && !Number.isNaN(parsed) && parsed >= 1 && parsed <= 200) {
                      onUpdateProfile({ basalDose: parsed });
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = Number(e.target.value.replace(',', '.'));
                    const clamped =
                      e.target.value.trim() === '' || Number.isNaN(parsed)
                        ? profile.basalDose
                        : Math.max(1, Math.min(200, parsed));
                    setBasalDraft(String(clamped));
                    onUpdateProfile({ basalDose: clamped });
                  }}
                  className="min-h-[42px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
