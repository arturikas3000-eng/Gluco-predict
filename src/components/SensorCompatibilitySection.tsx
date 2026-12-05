import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Bluetooth,
  CalendarClock,
  Nfc,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  GlucosePoint,
  GlucoseUnit,
  InsulinEvent,
  LibreSensorModel,
  SensorAlarmsConfig,
} from '../types/diabetes';
import {
  calculateCgmStats,
  computeSensorStartedAtFromInput,
  formatGlucose,
  formatRemainingSensorDays,
  getKnownSensor,
  getSensorWearStatus,
  saveKnownSensor,
  SENSOR_SPECS,
  toDisplayValue,
  toMgDl,
} from '../utils/pkEngine';

interface SensorCompatibilitySectionProps {
  activeSensor: LibreSensorModel;
  sensorStartedAt: number | null;
  sensorAlreadyStarted?: boolean;
  sensorSerial?: string | null;
  alarms: SensorAlarmsConfig;
  unit: GlucoseUnit;
  points: GlucosePoint[];
  events: InsulinEvent[];
  onSelectSensor: (model: LibreSensorModel) => void;
  onUpdateSensorStatus: (patch: {
    sensorStartedAt?: number | null;
    sensorAlreadyStarted?: boolean;
    sensorSerial?: string | null;
  }) => void;
  onUnlinkSensor: () => void;
  onUpdateAlarms: (patch: Partial<SensorAlarmsConfig>) => void;
  onOpenImport: () => void;
  onDeleteEvent: (id: string) => void;
  onQuickLogEvent: (event: Omit<InsulinEvent, 'id'>) => void;
}

const ABBOTT_MODEL_SUMMARY: Record<LibreSensorModel, string> = {
  libre3: 'Lectura continua cada 1 min vía Bluetooth · Sin escaneos · 14 días',
  libre2: 'Alarmas Bluetooth en tiempo real + escaneo NFC · 14 días',
  libre1: 'Escaneo NFC con el móvil (memoria de 8h) · Sin alarmas nativas · 14 días',
};

export const SensorCompatibilitySection: React.FC<SensorCompatibilitySectionProps> = ({
  activeSensor,
  sensorStartedAt,
  sensorAlreadyStarted,
  sensorSerial,
  alarms,
  unit,
  points,
  events,
  onSelectSensor,
  onUpdateSensorStatus,
  onUnlinkSensor,
  onUpdateAlarms,
  onOpenImport,
  onDeleteEvent,
  onQuickLogEvent,
}) => {
  const [logType, setLogType] = useState<'bolus' | 'meal' | 'basal'>('bolus');
  const [logValue, setLogValue] = useState<string>('3');
  const [logNote, setLogNote] = useState<string>('');
  const [nfcStatus, setNfcStatus] = useState<string | null>(null);

  const spec = SENSOR_SPECS[activeSensor];
  const wear = getSensorWearStatus(
    sensorStartedAt,
    spec.wearDays,
    Date.now(),
    Boolean(sensorAlreadyStarted || points.length > 0)
  );
  const [wearMode, setWearMode] = useState<'elapsed' | 'remaining'>('elapsed');
  const [wearDaysInput, setWearDaysInput] = useState<number>(() =>
    Math.floor(wear.hoursElapsedTotal / 24)
  );
  const [wearHoursInput, setWearHoursInput] = useState<number>(() => wear.hoursElapsedTotal % 24);
  const stats = calculateCgmStats(points);

  const handleCheckSensorNfc = async () => {
    setNfcStatus(null);
    if (typeof window !== 'undefined' && 'NDEFReader' in window) {
      try {
        setNfcStatus('Acerca la parte trasera del móvil al sensor FreeStyle Libre...');
        // @ts-expect-error Web NFC experimental en Android Chrome
        const ndef = new window.NDEFReader();
        await ndef.scan();
        ndef.addEventListener(
          'reading',
          (ev: { serialNumber?: string }) => {
            const serial = ev.serialNumber || sensorSerial || `NFC-${Date.now().toString().slice(-6)}`;
            const known = getKnownSensor(serial, spec.wearDays);
            if (known) {
              const knownWear = getSensorWearStatus(
                known.startedAt,
                spec.wearDays,
                Date.now(),
                known.alreadyStarted
              );
              saveKnownSensor({
                ...known,
                model: activeSensor,
                alreadyStarted: knownWear.alreadyStarted,
                lastSeenAt: Date.now(),
              });
              onUpdateSensorStatus({
                sensorStartedAt: known.startedAt,
                sensorAlreadyStarted: knownWear.alreadyStarted,
                sensorSerial: serial,
              });
              setNfcStatus(
                knownWear.alreadyStarted
                  ? `Sensor ya iniciado detectado por NFC (${serial} · Día ${knownWear.daysElapsed} de ${spec.wearDays}).`
                  : `Sensor FreeStyle detectado por NFC (${serial}).`
              );
            } else {
              const effectiveStart = sensorStartedAt ?? Date.now();
              const already = Boolean(sensorAlreadyStarted || sensorStartedAt || points.length > 0);
              saveKnownSensor({
                serial,
                model: activeSensor,
                startedAt: effectiveStart,
                alreadyStarted: already,
                lastSeenAt: Date.now(),
              });
              onUpdateSensorStatus({
                sensorStartedAt: effectiveStart,
                sensorAlreadyStarted: already,
                sensorSerial: serial,
              });
              setNfcStatus(
                already
                  ? `Sensor ya iniciado verificado por NFC (${serial}).`
                  : `Sensor FreeStyle detectado por NFC (${serial}).`
              );
            }
          },
          { once: true }
        );
        return;
      } catch {
        setNfcStatus('No se pudo activar NFC (permiso denegado o NFC desactivado en el móvil).');
        return;
      }
    }
    setNfcStatus(
      'Este navegador no soporta Web NFC (requiere Chrome en Android). Puedes añadir lecturas reales o importar LibreView/Juggluco.'
    );
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(logValue);
    if (Number.isNaN(num) || num <= 0) return;

    if (logType === 'bolus') {
      onQuickLogEvent({
        timestamp: Date.now(),
        type: 'bolus',
        units: num,
        note: logNote.trim() || 'Insulina rápida',
      });
    } else if (logType === 'meal') {
      onQuickLogEvent({
        timestamp: Date.now(),
        type: 'meal',
        carbs: num,
        absorption: 'mixta',
        note: logNote.trim() || 'Carbohidratos comida',
      });
    } else {
      onQuickLogEvent({
        timestamp: Date.now(),
        type: 'basal',
        units: num,
        note: logNote.trim() || 'Insulina lenta (basal)',
      });
    }
    setLogNote('');
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const formatStartDate = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
  };

  return (
    <div id="sensores-libre" className="space-y-5">
      {/* FILA 1: Estado del sensor estilo Abbott + Alarmas estilo Abbott */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Bloque 1: Mi Sensor FreeStyle (14 días, inicio, escaneo NFC / BLE) */}
        <section className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e] xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Mi Sensor FreeStyle Libre (estilo Abbott)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {spec.name} ·{' '}
                {sensorStartedAt
                  ? `Iniciado el ${formatStartDate(sensorStartedAt)}${sensorSerial ? ` · ${sensorSerial}` : ''}`
                  : 'Ningún sensor iniciado todavía'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {activeSensor === 'libre1' ? (
                <Nfc className="h-4 w-4" />
              ) : (
                <Bluetooth className="h-4 w-4" />
              )}
              <span>
                {!wear.isLinked
                  ? 'Sin vincular'
                  : activeSensor === 'libre1'
                    ? 'NFC Activo'
                    : 'Bluetooth Activo'}
              </span>
            </div>
          </div>

          {/* Barra de vida útil de 14 días estilo LibreLink */}
          <div className="mb-4 border border-zinc-200 bg-zinc-50 p-3.5 dark:border-emerald-950/70 dark:bg-[#070a09]">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                {!wear.isLinked
                  ? 'Esperando detección de sensor'
                  : wear.isExpired
                    ? 'Sensor finalizado (14 días cumplidos)'
                    : wear.isWarmingUp
                      ? `Calentando sensor (${wear.warmupMinutesLeft} min restantes)`
                      : `${formatRemainingSensorDays(wear)} · Día ${wear.daysElapsed} de ${spec.wearDays}`}
              </span>
              <span className="font-mono text-zinc-500 tabular-nums dark:text-zinc-400">
                {wear.progressPercent}% usado
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden bg-zinc-200 dark:bg-zinc-800">
              <div
                className={`h-full transition-all ${
                  !wear.isLinked
                    ? 'bg-zinc-400 dark:bg-zinc-700'
                    : wear.daysRemaining <= 2
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${wear.isLinked ? Math.max(4, wear.progressPercent) : 0}%` }}
              />
            </div>

            {wear.isLinked && (
              <div className="mt-3 space-y-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Ajustar tiempo exacto del sensor:
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setWearMode('elapsed')}
                      className={`min-h-[30px] px-2.5 py-1 text-[11px] font-semibold ${
                        wearMode === 'elapsed'
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                          : 'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-300'
                      }`}
                    >
                      Lleva puesto
                    </button>
                    <button
                      type="button"
                      onClick={() => setWearMode('remaining')}
                      className={`min-h-[30px] px-2.5 py-1 text-[11px] font-semibold ${
                        wearMode === 'remaining'
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                          : 'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-300'
                      }`}
                    >
                      Le quedan
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <span>Días:</span>
                    <input
                      type="number"
                      min={0}
                      max={spec.wearDays}
                      value={wearDaysInput}
                      onChange={(e) =>
                        setWearDaysInput(
                          Math.max(0, Math.min(spec.wearDays, Number(e.target.value) || 0))
                        )
                      }
                      className="min-h-[36px] w-16 border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    <span>Horas:</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={wearHoursInput}
                      onChange={(e) =>
                        setWearHoursInput(Math.max(0, Math.min(23, Number(e.target.value) || 0)))
                      }
                      className="min-h-[36px] w-16 border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const now = Date.now();
                      const newStart = computeSensorStartedAtFromInput(
                        wearMode,
                        wearDaysInput,
                        wearHoursInput,
                        spec.wearDays,
                        now
                      );
                      const updatedWear = getSensorWearStatus(newStart, spec.wearDays, now, true);
                      if (sensorSerial) {
                        saveKnownSensor({
                          serial: sensorSerial,
                          model: activeSensor,
                          startedAt: newStart,
                          alreadyStarted: true,
                          lastSeenAt: now,
                        });
                      }
                      onUpdateSensorStatus({
                        sensorStartedAt: newStart,
                        sensorAlreadyStarted: true,
                      });
                      setNfcStatus(`Actualizado: ${formatRemainingSensorDays(updatedWear)}.`);
                    }}
                    className="min-h-[36px] bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                  >
                    Aplicar tiempo
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCheckSensorNfc}
                className="inline-flex min-h-[42px] items-center gap-1.5 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <Nfc className="h-4 w-4 shrink-0" />
                <span>Escanear sensor (NFC)</span>
              </button>
              {wear.isLinked && (
                <button
                  type="button"
                  onClick={() => {
                    onUnlinkSensor();
                    setNfcStatus('Sensor desvinculado.');
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:border-rose-500 hover:text-rose-600 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-400 dark:hover:text-rose-400"
                >
                  <span>Desvincular</span>
                </button>
              )}
            </div>

            {nfcStatus && (
              <p className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {nfcStatus}
              </p>
            )}
          </div>

          {/* Selector de generación FreeStyle Libre 1 / 2 / 3 */}
          <div className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-emerald-950/60 dark:border-emerald-950/60">
            {(['libre3', 'libre2', 'libre1'] as LibreSensorModel[]).map((model) => {
              const itemSpec = SENSOR_SPECS[model];
              const isActive = activeSensor === model;
              return (
                <div
                  key={model}
                  className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                    isActive ? 'bg-emerald-50/70 px-3 dark:bg-emerald-950/35' : 'px-1'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {itemSpec.name}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                      {ABBOTT_MODEL_SUMMARY[model]} · Retardo ~{itemSpec.interstitialLagMin} min
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectSensor(model)}
                    className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200 dark:hover:border-emerald-600'
                    }`}
                  >
                    {isActive ? 'Sensor activo' : 'Cambiar a este'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bloque 2: Alarmas estilo Abbott FreeStyle Libre */}
        <section className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e] xl:col-span-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Alarmas de Glucosa (Abbott)
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Configura tus avisos de baja, alta y pérdida de señal como en LibreLink / Libre 3.
              </p>
            </div>
            <Bell className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          </div>

          {activeSensor === 'libre1' && (
            <div className="mb-3 border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              FreeStyle Libre 1 solo lee al acercar el móvil por NFC (no tiene alarmas automáticas sin transmisor externo).
            </div>
          )}

          <div className="space-y-3">
            {/* Alarma de glucosa baja */}
            <div className="border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#070a09]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-sm font-semibold text-rose-700 dark:text-rose-400">
                    Alarma de glucosa baja
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    Avisa cuando bajes de este límite
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={alarms.lowEnabled}
                  onChange={(e) => onUpdateAlarms({ lowEnabled: e.target.checked })}
                  aria-label="Activar alarma de glucosa baja"
                  className="h-5 w-5 cursor-pointer accent-emerald-500"
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-600 dark:text-zinc-400">Umbral ({unit}):</span>
                <input
                  type="number"
                  step={unit === 'mmol/L' ? 0.1 : 5}
                  min={unit === 'mmol/L' ? 3.1 : 55}
                  max={unit === 'mmol/L' ? 5.6 : 100}
                  value={toDisplayValue(alarms.lowThresholdMgDl, unit)}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isNaN(num) && num > 0) {
                      onUpdateAlarms({
                        lowThresholdMgDl: Math.max(55, Math.min(100, toMgDl(num, unit))),
                      });
                    }
                  }}
                  className="min-h-[38px] w-24 border border-zinc-200 bg-white px-2.5 py-1 text-right font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-100"
                />
              </div>
            </div>

            {/* Alarma de glucosa alta */}
            <div className="border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#070a09]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-sm font-semibold text-amber-700 dark:text-amber-400">
                    Alarma de glucosa alta
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    Avisa cuando superes este límite
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={alarms.highEnabled}
                  onChange={(e) => onUpdateAlarms({ highEnabled: e.target.checked })}
                  aria-label="Activar alarma de glucosa alta"
                  className="h-5 w-5 cursor-pointer accent-emerald-500"
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-600 dark:text-zinc-400">Umbral ({unit}):</span>
                <input
                  type="number"
                  step={unit === 'mmol/L' ? 0.5 : 10}
                  min={unit === 'mmol/L' ? 7.0 : 120}
                  max={unit === 'mmol/L' ? 22.0 : 400}
                  value={toDisplayValue(alarms.highThresholdMgDl, unit)}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!Number.isNaN(num) && num > 0) {
                      onUpdateAlarms({
                        highThresholdMgDl: Math.max(120, Math.min(400, toMgDl(num, unit))),
                      });
                    }
                  }}
                  className="min-h-[38px] w-24 border border-zinc-200 bg-white px-2.5 py-1 text-right font-mono text-sm font-semibold text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-100"
                />
              </div>
            </div>

            {/* Alarma de pérdida de señal */}
            <div className="flex items-center justify-between gap-3 border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#070a09]">
              <div>
                <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Alarma de pérdida de señal
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Avisa tras 20 min sin recibir lecturas del sensor
                </span>
              </div>
              <input
                type="checkbox"
                checked={alarms.signalLossEnabled}
                onChange={(e) => onUpdateAlarms({ signalLossEnabled: e.target.checked })}
                aria-label="Activar alarma de pérdida de señal"
                className="h-5 w-5 cursor-pointer accent-emerald-500"
              />
            </div>
          </div>
        </section>
      </div>

      {/* FILA 2: Informes LibreLink (Tiempo en Objetivo 5 zonas, GMI, %CV) + Libro de Registro y Conexiones */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Informes LibreLink / Tiempo en Objetivo */}
        <section className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e] xl:col-span-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Informes LibreView (Tiempo en Objetivo)
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Resumen clínico estándar de Abbott en 5 zonas glucémicas ({unit}).
              </p>
            </div>
            <Activity className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          </div>

          {/* Barra apilada de 5 zonas estilo Abbott */}
          <div className="mb-4 flex h-5 w-full overflow-hidden border border-zinc-200 dark:border-zinc-800">
            {stats.veryLowPct > 0 && (
              <div
                style={{ width: `${stats.veryLowPct}%` }}
                className="bg-rose-700"
                title={`Muy bajo: ${stats.veryLowPct}%`}
              />
            )}
            {stats.lowPct > 0 && (
              <div
                style={{ width: `${stats.lowPct}%` }}
                className="bg-rose-500"
                title={`Bajo: ${stats.lowPct}%`}
              />
            )}
            {stats.inRangePct > 0 && (
              <div
                style={{ width: `${stats.inRangePct}%` }}
                className="bg-emerald-500"
                title={`En objetivo: ${stats.inRangePct}%`}
              />
            )}
            {stats.highPct > 0 && (
              <div
                style={{ width: `${stats.highPct}%` }}
                className="bg-amber-400"
                title={`Alto: ${stats.highPct}%`}
              />
            )}
            {stats.veryHighPct > 0 && (
              <div
                style={{ width: `${stats.veryHighPct}%` }}
                className="bg-orange-600"
                title={`Muy alto: ${stats.veryHighPct}%`}
              />
            )}
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <div className="border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-[#070a09]">
              <span className="block text-rose-600 dark:text-rose-400">
                Muy bajo (&lt;{formatGlucose(54, unit)})
              </span>
              <span className="font-mono text-sm font-bold tabular-nums">{stats.veryLowPct}%</span>
            </div>
            <div className="border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-[#070a09]">
              <span className="block text-rose-500 dark:text-rose-300">
                Bajo ({formatGlucose(54, unit)}–{formatGlucose(69, unit)})
              </span>
              <span className="font-mono text-sm font-bold tabular-nums">{stats.lowPct}%</span>
            </div>
            <div className="border border-emerald-500/40 bg-emerald-50/60 p-2 dark:bg-emerald-950/30">
              <span className="block font-semibold text-emerald-700 dark:text-emerald-400">
                Objetivo ({formatGlucose(70, unit)}–{formatGlucose(180, unit)})
              </span>
              <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                {stats.inRangePct}%
              </span>
            </div>
            <div className="border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-[#070a09]">
              <span className="block text-amber-600 dark:text-amber-400">
                Alto ({formatGlucose(181, unit)}–{formatGlucose(250, unit)})
              </span>
              <span className="font-mono text-sm font-bold tabular-nums">{stats.highPct}%</span>
            </div>
            <div className="border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-[#070a09]">
              <span className="block text-orange-600 dark:text-orange-400">
                Muy alto (&gt;{formatGlucose(250, unit)})
              </span>
              <span className="font-mono text-sm font-bold tabular-nums">{stats.veryHighPct}%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3 sm:grid-cols-4 dark:border-emerald-950/60">
            <div>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">GMI (HbA1c est.)</span>
              <span className="font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                {stats.gmi}%
              </span>
            </div>
            <div>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">Glucosa media</span>
              <span className="font-mono text-base font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                {formatGlucose(stats.avg, unit)} {unit}
              </span>
            </div>
            <div>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">Variabilidad (%CV)</span>
              <span className="font-mono text-base font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                {stats.cv}%
              </span>
            </div>
            <div>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">Episodios bajos</span>
              <span className="font-mono text-base font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                {stats.lowEventsCount}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-emerald-950/60">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Conectado a LibreView CSV · Juggluco · xDrip+ · Nightscout JSON
            </span>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#070a09] dark:text-emerald-300"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Importar historial</span>
            </button>
          </div>
        </section>

        {/* Libro de Registro estilo Abbott */}
        <section className="border border-zinc-200 bg-white p-5 dark:border-emerald-950/80 dark:bg-[#0b100e] xl:col-span-6">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Libro de Registro (estilo LibreLink)
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Apunta tus dosis rápidas, lenta (basal), comidas y escaneos en un solo historial.
            </p>
          </div>

          <form onSubmit={handleAdd} className="mb-4 grid grid-cols-12 gap-2">
            <select
              value={logType}
              onChange={(e) => {
                const t = e.target.value as 'bolus' | 'meal' | 'basal';
                setLogType(t);
                setLogValue(t === 'meal' ? '40' : t === 'basal' ? '18' : '3');
              }}
              aria-label="Qué quieres apuntar"
              className="col-span-4 min-h-[42px] border border-zinc-200 bg-zinc-50 px-2 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            >
              <option value="bolus">Rápida (U)</option>
              <option value="meal">Comida (g)</option>
              <option value="basal">Lenta (U)</option>
            </select>

            <input
              type="number"
              min={0.5}
              max={250}
              step={logType === 'meal' ? 5 : 0.5}
              value={logValue}
              onChange={(e) => setLogValue(e.target.value)}
              aria-label="Cantidad"
              className="col-span-3 min-h-[42px] border border-zinc-200 bg-zinc-50 px-2 py-2 font-mono text-xs text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            />

            <input
              type="text"
              placeholder="Nota (opcional)"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              className="col-span-3 min-h-[42px] border border-zinc-200 bg-zinc-50 px-2 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            />

            <button
              type="submit"
              className="col-span-2 min-h-[42px] bg-emerald-600 px-2 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
            >
              Guardar
            </button>
          </form>

          <div className="max-h-64 overflow-y-auto border-t border-zinc-100 dark:border-emerald-950/60">
            {events.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Aún no hay apuntes hoy. Añade una dosis, comida o escaneo arriba.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-zinc-100 dark:divide-emerald-950/50">
                  {events.slice(0, 15).map((ev) => (
                    <tr key={ev.id} className="hover:bg-zinc-50 dark:hover:bg-emerald-950/25">
                      <td className="py-2 pr-2 font-mono text-zinc-500 tabular-nums dark:text-zinc-400">
                        {formatTime(ev.timestamp)}
                      </td>
                      <td className="py-2 pr-2 font-medium text-zinc-900 dark:text-zinc-100">
                        {ev.type === 'bolus' && `${ev.units} U rápida`}
                        {ev.type === 'basal' && `${ev.units} U lenta`}
                        {ev.type === 'meal' && `${ev.carbs} g comida`}
                        {ev.type === 'nfc_scan' &&
                          `${ev.glucoseMgDl ? formatGlucose(ev.glucoseMgDl, unit) : ''} ${unit} escaneo`}
                      </td>
                      <td className="py-2 pr-2 text-zinc-600 dark:text-zinc-400">
                        {ev.note ?? '—'}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          aria-label="Borrar"
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
