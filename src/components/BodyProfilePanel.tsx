import React, { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import type {
  BasalType,
  BiologicalSex,
  HabitualActivity,
  PatientProfile,
} from '../types/diabetes';
import { toDisplayValue, toMgDl } from '../utils/pkEngine';

interface BodyProfilePanelProps {
  profile: PatientProfile;
  onUpdateProfile: (patch: Partial<PatientProfile>) => void;
}

const BASAL_TYPES: BasalType[] = [
  'Tresiba (Degludec)',
  'Toujeo (Glargina U300)',
  'Lantus / Abasaglar (Glargina U100)',
  'Levemir (Detemir)',
];

export const BodyProfilePanel: React.FC<BodyProfilePanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const [ageDraft, setAgeDraft] = useState(String(profile.age));
  const [weightDraft, setWeightDraft] = useState(String(profile.weightKg));
  const [heightDraft, setHeightDraft] = useState(String(profile.heightCm));
  const [basalDraft, setBasalDraft] = useState(String(profile.basalDose));
  const [icrDraft, setIcrDraft] = useState(String(profile.icr));
  const [isfDraft, setIsfDraft] = useState(String(toDisplayValue(profile.isf, profile.unit)));
  const [targetDraft, setTargetDraft] = useState(
    String(toDisplayValue(profile.targetGlucose, profile.unit))
  );

  useEffect(() => {
    setAgeDraft(String(profile.age));
  }, [profile.age]);

  useEffect(() => {
    setWeightDraft(String(profile.weightKg));
  }, [profile.weightKg]);

  useEffect(() => {
    setHeightDraft(String(profile.heightCm));
  }, [profile.heightCm]);

  useEffect(() => {
    setBasalDraft(String(profile.basalDose));
  }, [profile.basalDose]);

  useEffect(() => {
    setIcrDraft(String(profile.icr));
  }, [profile.icr]);

  useEffect(() => {
    setIsfDraft(String(toDisplayValue(profile.isf, profile.unit)));
  }, [profile.isf, profile.unit]);

  useEffect(() => {
    setTargetDraft(String(toDisplayValue(profile.targetGlucose, profile.unit)));
  }, [profile.targetGlucose, profile.unit]);

  const handleNumberInput = (
    raw: string,
    setDraft: (v: string) => void,
    min: number,
    max: number,
    key: 'age' | 'weightKg' | 'heightCm' | 'basalDose' | 'icr'
  ) => {
    setDraft(raw);
    const parsed = Number(raw.replace(',', '.'));
    if (raw.trim() !== '' && !Number.isNaN(parsed) && parsed >= min && parsed <= max) {
      onUpdateProfile({ [key]: parsed, autoCalculateRatios: false });
    }
  };

  const handleNumberBlur = (
    raw: string,
    setDraft: (v: string) => void,
    min: number,
    max: number,
    fallback: number,
    key: 'age' | 'weightKg' | 'heightCm' | 'basalDose' | 'icr'
  ) => {
    const parsed = Number(raw.replace(',', '.'));
    const clamped =
      raw.trim() === '' || Number.isNaN(parsed)
        ? fallback
        : Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    onUpdateProfile({ [key]: clamped, autoCalculateRatios: false });
  };

  return (
    <section
      id="tus-datos"
      className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e]"
    >
      <div className="mb-4 flex items-start gap-2.5">
        <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Tus datos y pauta manual (Basal, Ratio RIC y Sensibilidad)
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Introduce directamente tu dosis de insulina basal, tu ratio insulina/carbohidratos (RIC) y tu sensibilidad sin cálculos automáticos.
          </p>
        </div>
      </div>

      {/* Tu pauta de insulina manual */}
      <div className="mb-5 border border-emerald-500/40 bg-emerald-50/40 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/20">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
          Tu pauta de insulina (introducida por ti)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="body-basal-actual"
              className="mb-1 block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              Tu basal (U/día)
            </label>
            <input
              id="body-basal-actual"
              type="number"
              min={1}
              max={200}
              step={0.5}
              value={basalDraft}
              onChange={(e) =>
                handleNumberInput(e.target.value, setBasalDraft, 1, 200, 'basalDose')
              }
              onBlur={(e) =>
                handleNumberBlur(
                  e.target.value,
                  setBasalDraft,
                  1,
                  200,
                  profile.basalDose,
                  'basalDose'
                )
              }
              className="min-h-[44px] w-full border border-emerald-500/50 bg-white px-3 py-2 font-mono text-sm font-bold text-zinc-900 tabular-nums focus:border-emerald-400 focus:outline-none dark:border-emerald-500/40 dark:bg-[#070a09] dark:text-emerald-300"
            />
          </div>

          <div>
            <label
              htmlFor="body-basal-type"
              className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Tipo de basal
            </label>
            <select
              id="body-basal-type"
              value={profile.basalType}
              onChange={(e) => onUpdateProfile({ basalType: e.target.value as BasalType })}
              className="min-h-[44px] w-full border border-zinc-300 bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-100"
            >
              {BASAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="body-icr"
              className="mb-1 block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              Ratio RIC (1 U cubre g HC)
            </label>
            <input
              id="body-icr"
              type="number"
              min={1}
              max={60}
              step={0.5}
              value={icrDraft}
              onChange={(e) => handleNumberInput(e.target.value, setIcrDraft, 1, 60, 'icr')}
              onBlur={(e) =>
                handleNumberBlur(e.target.value, setIcrDraft, 1, 60, profile.icr, 'icr')
              }
              className="min-h-[44px] w-full border border-emerald-500/50 bg-white px-3 py-2 font-mono text-sm font-bold text-zinc-900 tabular-nums focus:border-emerald-400 focus:outline-none dark:border-emerald-500/40 dark:bg-[#070a09] dark:text-emerald-300"
            />
          </div>

          <div>
            <label
              htmlFor="body-isf"
              className="mb-1 block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              Sensibilidad (1 U baja {profile.unit})
            </label>
            <input
              id="body-isf"
              type="number"
              min={profile.unit === 'mmol/L' ? 0.5 : 5}
              max={profile.unit === 'mmol/L' ? 12 : 200}
              step={profile.unit === 'mmol/L' ? 0.1 : 1}
              value={isfDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setIsfDraft(raw);
                const num = Number(raw.replace(',', '.'));
                const mg = toMgDl(num, profile.unit);
                if (raw.trim() !== '' && !Number.isNaN(num) && mg >= 5 && mg <= 200) {
                  onUpdateProfile({ isf: mg, autoCalculateRatios: false });
                }
              }}
              onBlur={(e) => {
                const num = Number(e.target.value.replace(',', '.'));
                const mg =
                  e.target.value.trim() === '' || Number.isNaN(num)
                    ? profile.isf
                    : Math.max(5, Math.min(200, toMgDl(num, profile.unit)));
                setIsfDraft(String(toDisplayValue(mg, profile.unit)));
                onUpdateProfile({ isf: mg, autoCalculateRatios: false });
              }}
              className="min-h-[44px] w-full border border-emerald-500/50 bg-white px-3 py-2 font-mono text-sm font-bold text-zinc-900 tabular-nums focus:border-emerald-400 focus:outline-none dark:border-emerald-500/40 dark:bg-[#070a09] dark:text-emerald-300"
            />
          </div>

          <div>
            <label
              htmlFor="body-target"
              className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Glucosa objetivo ({profile.unit})
            </label>
            <input
              id="body-target"
              type="number"
              min={profile.unit === 'mmol/L' ? 4.0 : 70}
              max={profile.unit === 'mmol/L' ? 10.0 : 180}
              step={profile.unit === 'mmol/L' ? 0.1 : 5}
              value={targetDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setTargetDraft(raw);
                const num = Number(raw.replace(',', '.'));
                const mg = toMgDl(num, profile.unit);
                if (raw.trim() !== '' && !Number.isNaN(num) && mg >= 70 && mg <= 180) {
                  onUpdateProfile({ targetGlucose: mg });
                }
              }}
              onBlur={(e) => {
                const num = Number(e.target.value.replace(',', '.'));
                const mg =
                  e.target.value.trim() === '' || Number.isNaN(num)
                    ? profile.targetGlucose
                    : Math.max(70, Math.min(180, toMgDl(num, profile.unit)));
                setTargetDraft(String(toDisplayValue(mg, profile.unit)));
                onUpdateProfile({ targetGlucose: mg });
              }}
              className="min-h-[44px] w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-100"
            />
          </div>
        </div>
      </div>

      {/* Datos personales */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div>
          <label
            htmlFor="body-age"
            className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Edad (años)
          </label>
          <input
            id="body-age"
            type="number"
            min={3}
            max={100}
            value={ageDraft}
            onChange={(e) => handleNumberInput(e.target.value, setAgeDraft, 3, 100, 'age')}
            onBlur={(e) =>
              handleNumberBlur(e.target.value, setAgeDraft, 3, 100, profile.age, 'age')
            }
            className="min-h-[44px] w-full border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
          />
        </div>

        <div>
          <label
            htmlFor="body-weight"
            className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Peso (kg)
          </label>
          <input
            id="body-weight"
            type="number"
            min={20}
            max={220}
            step={0.5}
            value={weightDraft}
            onChange={(e) =>
              handleNumberInput(e.target.value, setWeightDraft, 20, 220, 'weightKg')
            }
            onBlur={(e) =>
              handleNumberBlur(
                e.target.value,
                setWeightDraft,
                20,
                220,
                profile.weightKg,
                'weightKg'
              )
            }
            className="min-h-[44px] w-full border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
          />
        </div>

        <div>
          <label
            htmlFor="body-height"
            className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Altura (cm)
          </label>
          <input
            id="body-height"
            type="number"
            min={90}
            max={230}
            value={heightDraft}
            onChange={(e) =>
              handleNumberInput(e.target.value, setHeightDraft, 90, 230, 'heightCm')
            }
            onBlur={(e) =>
              handleNumberBlur(
                e.target.value,
                setHeightDraft,
                90,
                230,
                profile.heightCm,
                'heightCm'
              )
            }
            className="min-h-[44px] w-full border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
          />
        </div>

        <div>
          <label
            htmlFor="body-sex"
            className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Sexo
          </label>
          <select
            id="body-sex"
            value={profile.sex}
            onChange={(e) => onUpdateProfile({ sex: e.target.value as BiologicalSex })}
            className="min-h-[44px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
          >
            <option value="masculino">Hombre</option>
            <option value="femenino">Mujer</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="body-activity"
            className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Actividad habitual
          </label>
          <select
            id="body-activity"
            value={profile.habitualActivity}
            onChange={(e) =>
              onUpdateProfile({ habitualActivity: e.target.value as HabitualActivity })
            }
            className="min-h-[44px] w-full border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
          >
            <option value="sedentario">Poca actividad</option>
            <option value="moderado">Normal</option>
            <option value="activo">Mucho deporte</option>
          </select>
        </div>
      </div>
    </section>
  );
};
