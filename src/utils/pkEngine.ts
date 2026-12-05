import type {
  BasalAssessment,
  BodyInsulinEstimate,
  BolusBreakdown,
  GlucosePoint,
  GlucoseUnit,
  InsulinEvent,
  LibreSensorModel,
  PatientProfile,
  PredictedPoint,
  SensorSpec,
  SimulationScenario,
  TrendInfo,
} from '../types/diabetes';

export const MGDL_PER_MMOL = 18.0182;

export function toDisplayValue(mgDl: number, unit: GlucoseUnit): number {
  if (unit === 'mmol/L') {
    return Math.round((mgDl / MGDL_PER_MMOL) * 10) / 10;
  }
  return Math.round(mgDl);
}

export function toMgDl(value: number, unit: GlucoseUnit): number {
  if (unit === 'mmol/L') {
    return Math.round(value * MGDL_PER_MMOL);
  }
  return Math.round(value);
}

export function formatGlucose(mgDl: number, unit: GlucoseUnit): string {
  if (unit === 'mmol/L') {
    return (mgDl / MGDL_PER_MMOL).toFixed(1);
  }
  return String(Math.round(mgDl));
}

export function formatGlucoseRate(mgDlPerMin: number, unit: GlucoseUnit): string {
  const sign = mgDlPerMin >= 0 ? '+' : '';
  if (unit === 'mmol/L') {
    return `${sign}${(mgDlPerMin / MGDL_PER_MMOL).toFixed(2)} mmol/L/min`;
  }
  return `${sign}${mgDlPerMin} mg/dL/min`;
}

export function formatGlucoseHourly(mgDlPerHour: number, unit: GlucoseUnit): string {
  const sign = mgDlPerHour > 0 ? '+' : '';
  if (unit === 'mmol/L') {
    return `${sign}${(mgDlPerHour / MGDL_PER_MMOL).toFixed(1)}`;
  }
  return `${sign}${mgDlPerHour}`;
}

export const SENSOR_SPECS: Record<LibreSensorModel, SensorSpec> = {
  libre3: {
    id: 'libre3',
    name: 'FreeStyle Libre 3 / 3 Plus',
    shortName: 'Libre 3',
    samplingMinutes: 1,
    wearDays: 14,
    warmupMinutes: 60,
    transmission: 'Bluetooth LE continuo minuto a minuto (sin escaneo)',
    mardPercent: 7.9,
    interstitialLagMin: 5,
    alarms: 'Alarmas en tiempo real de hipo/hiperglucemia y pérdida de señal',
    notes: 'Máxima precisión en hipoglucemias (<70 mg/dL / 3.9 mmol/L) y menor latencia.',
  },
  libre2: {
    id: 'libre2',
    name: 'FreeStyle Libre 2 / 2 Plus',
    shortName: 'Libre 2',
    samplingMinutes: 5,
    wearDays: 14,
    warmupMinutes: 60,
    transmission: 'BLE continuo (LibreLink / Juggluco / xDrip+) + NFC',
    mardPercent: 9.2,
    interstitialLagMin: 8,
    alarms: 'Alarmas opcionales en tiempo real vía Bluetooth',
    notes: 'Compensación moderada de latencia en subidas o bajadas rápidas.',
  },
  libre1: {
    id: 'libre1',
    name: 'FreeStyle Libre 1',
    shortName: 'Libre 1',
    samplingMinutes: 15,
    wearDays: 14,
    warmupMinutes: 60,
    transmission: 'Escaneo NFC manual o lector (compatible MiaoMiao / Bubble)',
    mardPercent: 11.4,
    interstitialLagMin: 11,
    alarms: 'Sin alarmas nativas (requiere escaneo activo o transmisor NFC)',
    notes: 'Banda de incertidumbre más amplia y mayor retardo intersticial.',
  },
};

export function getSensorWearStatus(
  sensorStartedAt: number | null,
  wearDays: number,
  nowMs = Date.now(),
  sensorAlreadyStarted = false
) {
  if (!sensorStartedAt) {
    return {
      isLinked: false,
      daysElapsed: 0,
      hoursElapsedTotal: 0,
      daysRemaining: 0,
      extraHoursRemaining: 0,
      hoursRemaining: 0,
      progressPercent: 0,
      isWarmingUp: false,
      warmupMinutesLeft: 0,
      isExpired: false,
      alreadyStarted: false,
    };
  }
  const totalMs = wearDays * 24 * 3600000;
  const elapsedMs = Math.max(0, nowMs - sensorStartedAt);
  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const daysElapsed = Math.floor(elapsedMs / (24 * 3600000)) + 1;
  const hoursElapsedTotal = Math.floor(elapsedMs / 3600000);
  const daysRemaining = Math.floor(remainingMs / (24 * 3600000));
  const extraHoursRemaining = Math.floor((remainingMs % (24 * 3600000)) / 3600000);
  const hoursRemaining =
    remainingMs <= 0 ? 0 : Math.max(1, Math.floor(remainingMs / 3600000));
  const progressPercent = Math.min(100, Math.round((elapsedMs / totalMs) * 100));
  const alreadyStarted = sensorAlreadyStarted || elapsedMs >= 60 * 60000;
  const isWarmingUp = !alreadyStarted && elapsedMs < 60 * 60000;
  const warmupMinutesLeft = isWarmingUp ? Math.max(1, Math.ceil((60 * 60000 - elapsedMs) / 60000)) : 0;
  const isExpired = remainingMs <= 0;
  return {
    isLinked: true,
    daysElapsed: Math.min(wearDays, daysElapsed),
    hoursElapsedTotal,
    daysRemaining,
    extraHoursRemaining,
    hoursRemaining,
    progressPercent,
    isWarmingUp,
    warmupMinutesLeft,
    isExpired,
    alreadyStarted,
  };
}

export function formatRemainingSensorDays(wear: {
  isLinked: boolean;
  isExpired: boolean;
  isWarmingUp: boolean;
  warmupMinutesLeft: number;
  daysRemaining: number;
  extraHoursRemaining?: number;
  hoursRemaining: number;
}): string {
  if (!wear.isLinked) return 'Sin sensor vinculado';
  if (wear.isExpired) return 'Sensor finalizado (0 días restantes)';
  if (wear.isWarmingUp) return `Calentando (${wear.warmupMinutesLeft} min restantes)`;
  if (wear.daysRemaining <= 0) {
    return `Le ${wear.hoursRemaining === 1 ? 'queda' : 'quedan'} ${wear.hoursRemaining} h`;
  }
  const dayWord = `día${wear.daysRemaining === 1 ? '' : 's'}`;
  const extraH = wear.extraHoursRemaining ?? 0;
  if (extraH > 0) {
    return `Le ${wear.daysRemaining === 1 ? 'queda' : 'quedan'} ${wear.daysRemaining} ${dayWord} y ${extraH} h`;
  }
  return `Le ${wear.daysRemaining === 1 ? 'queda' : 'quedan'} ${wear.daysRemaining} ${dayWord}`;
}

export function formatCompactRemainingTime(wear: {
  isLinked: boolean;
  isExpired: boolean;
  daysRemaining: number;
  extraHoursRemaining?: number;
  hoursRemaining: number;
}): string {
  if (!wear.isLinked) return '—';
  if (wear.isExpired) return '0 días';
  if (wear.daysRemaining <= 0) {
    return `${wear.hoursRemaining} h`;
  }
  const extraH = wear.extraHoursRemaining ?? 0;
  if (extraH > 0) {
    return `${wear.daysRemaining}d ${extraH}h`;
  }
  return `${wear.daysRemaining} día${wear.daysRemaining === 1 ? '' : 's'}`;
}

export function computeSensorStartedAtFromInput(
  mode: 'elapsed' | 'remaining',
  days: number,
  hours: number,
  wearDays = 14,
  nowMs = Date.now()
): number {
  const safeDays = Math.max(0, Math.min(wearDays, Math.floor(days) || 0));
  const safeHours = Math.max(0, Math.min(23, Math.floor(hours) || 0));
  const inputMs = (safeDays * 24 + safeHours) * 3600000;
  const maxMs = wearDays * 24 * 3600000;
  if (mode === 'elapsed') {
    const clampedElapsed = Math.min(maxMs, Math.max(0, inputMs));
    return nowMs - clampedElapsed;
  }
  const clampedRemaining = Math.min(maxMs, Math.max(0, inputMs));
  return nowMs - (maxMs - clampedRemaining);
}

export function parseNdefRecordsForGlucose(
  records: ReadonlyArray<{ recordType?: string; data?: DataView; encoding?: string }>
): { mgDl?: number; daysRemaining?: number } {
  const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  if (!decoder) return {};

  for (const rec of records) {
    if (!rec?.data) continue;
    try {
      const text = decoder.decode(rec.data).trim();
      if (!text) continue;

      if (text.startsWith('{')) {
        const obj = JSON.parse(text) as Record<string, unknown>;
        const rawVal = Number(obj.sgv ?? obj.glucose ?? obj.mgDl ?? obj.mgdl ?? obj.value);
        const daysRem = Number(obj.daysRemaining ?? obj.daysLeft);
        const result: { mgDl?: number; daysRemaining?: number } = {};
        if (!Number.isNaN(rawVal) && rawVal > 0) {
          const mg = rawVal <= 30 ? rawVal * MGDL_PER_MMOL : rawVal;
          if (mg >= 30 && mg <= 550) result.mgDl = clampGlucose(mg);
        }
        if (!Number.isNaN(daysRem) && daysRem >= 0 && daysRem <= 14) {
          result.daysRemaining = Math.round(daysRem);
        }
        if (result.mgDl !== undefined || result.daysRemaining !== undefined) {
          return result;
        }
      }

      const numMatch = text.match(/^(\d{1,3}(?:[.,]\d)?)\s*(mg\/dl|mmol\/l)?$/i);
      if (numMatch) {
        const val = Number(numMatch[1].replace(',', '.'));
        const isMmol = numMatch[2]?.toLowerCase().includes('mmol') || val <= 30;
        const mg = isMmol ? val * MGDL_PER_MMOL : val;
        if (mg >= 30 && mg <= 550) {
          return { mgDl: clampGlucose(mg) };
        }
      }
    } catch {
      // Ignorar registros NDEF no textuales
    }
  }
  return {};
}

export interface KnownSensorRecord {
  serial: string;
  model: LibreSensorModel;
  startedAt: number;
  alreadyStarted: boolean;
  lastSeenAt: number;
}

const KNOWN_SENSORS_KEY = 'glucopredict_known_sensors_v1';

export function loadKnownSensors(): Record<string, KnownSensorRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(KNOWN_SENSORS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, KnownSensorRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getKnownSensor(serial: string | null | undefined, wearDays = 14): KnownSensorRecord | null {
  if (!serial) return null;
  const clean = serial.trim();
  if (!clean) return null;
  const map = loadKnownSensors();
  const rec = map[clean];
  if (!rec) return null;
  const maxAgeMs = wearDays * 24 * 3600000;
  if (Date.now() - rec.startedAt > maxAgeMs + 24 * 3600000) {
    return null;
  }
  return rec;
}

export function saveKnownSensor(record: KnownSensorRecord): void {
  if (typeof window === 'undefined' || !record.serial.trim()) return;
  try {
    const map = loadKnownSensors();
    map[record.serial.trim()] = record;
    localStorage.setItem(KNOWN_SENSORS_KEY, JSON.stringify(map));
  } catch {
    // Ignorar errores de almacenamiento
  }
}

/**
 * Deduce la fecha de inicio real de la sesión actual del sensor a partir del historial de lecturas
 * (buscando hacia atrás en los últimos 14 días sin cruzar cambios de sensor > 18h sin señal).
 */
export function inferSensorSessionFromPoints(
  points: GlucosePoint[],
  wearDays = 14,
  nowMs = Date.now()
): {
  startedAt: number | null;
  alreadyStarted: boolean;
  spanHours: number;
} {
  if (points.length === 0) {
    return { startedAt: null, alreadyStarted: false, spanHours: 0 };
  }
  const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp);
  const latestTs = sorted[sorted.length - 1].timestamp;
  const maxWindowMs = wearDays * 24 * 3600000;
  const maxGapMs = 36 * 3600000;

  let sessionStart = latestTs;
  for (let i = sorted.length - 2; i >= 0; i--) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (latestTs - curr.timestamp > maxWindowMs) break;
    if (next.timestamp - curr.timestamp > maxGapMs) break;
    sessionStart = curr.timestamp;
  }

  const spanHours = Math.max(0, (latestTs - sessionStart) / 3600000);
  const elapsedFromStartMs = Math.max(0, nowMs - sessionStart);
  const alreadyStarted = sorted.length >= 1 && (elapsedFromStartMs >= 5 * 60000 || sorted.length >= 2);

  return {
    startedAt: sessionStart,
    alreadyStarted,
    spanHours: Math.round(spanHours * 10) / 10,
  };
}

/**
 * Decodifica una característica Bluetooth GATT estándar Glucose Measurement (0x2A18)
 * en mg/dL usando formato IEEE-11073 SFLOAT de 16 bits.
 */
export function parseBleGlucoseMeasurement(dataView: DataView): number | null {
  if (dataView.byteLength < 12) return null;
  const flags = dataView.getUint8(0);
  const hasTimeOffset = (flags & 0x01) !== 0;
  const hasConcentration = (flags & 0x02) !== 0;
  const isMmol = (flags & 0x04) !== 0;
  if (!hasConcentration) return null;

  const offset = 10 + (hasTimeOffset ? 2 : 0);
  if (dataView.byteLength < offset + 2) return null;

  const rawSfloat = dataView.getUint16(offset, true);
  let mantissa = rawSfloat & 0x0fff;
  if (mantissa >= 0x0800) mantissa -= 0x1000;
  let exponent = (rawSfloat >> 12) & 0x0f;
  if (exponent >= 0x08) exponent -= 0x10;

  // Valores especiales NaN / NRes / +INF / -INF en IEEE-11073
  if (mantissa >= 0x07fe || mantissa <= -0x07fe) return null;

  const val = mantissa * Math.pow(10, exponent);
  const mgDl = isMmol ? val * 1000 * MGDL_PER_MMOL : val * 100000;
  if (!Number.isFinite(mgDl) || mgDl < 30 || mgDl > 550) return null;
  return clampGlucose(mgDl);
}


export function clampGlucose(val: number): number {
  return Math.round(Math.max(40, Math.min(400, val)));
}

export function roundHalfUnit(units: number): number {
  return Math.max(0, Math.round(units * 2) / 2);
}

/**
 * Calcula la Insulina Activa (IOB) restante en unidades usando una curva exponencial
 * clínica de 2 fases calibrada a la duración de acción (DIA).
 */
export function calculateActiveIOB(
  events: InsulinEvent[],
  nowMs: number,
  diaHours: number,
  isUltraRapid: boolean
): number {
  const diaMin = Math.max(180, diaHours * 60);
  const rawPeak = isUltraRapid ? 45 : 65;
  const peakMin = Math.min(rawPeak, diaMin * 0.35);
  let totalIob = 0;

  for (const ev of events) {
    if (ev.type !== 'bolus' || !ev.units || ev.units <= 0) continue;
    const elapsedMin = (nowMs - ev.timestamp) / 60000;
    if (elapsedMin < 0 || elapsedMin >= diaMin) continue;

    const tau = (peakMin * (1 - peakMin / diaMin)) / (1 - (2 * peakMin) / diaMin);
    const a = (2 * tau) / diaMin;
    const S = 1 / (1 - a + (1 + a) * Math.exp(-diaMin / tau));
    const iobFraction =
      1 -
      S *
        (1 - a) *
        ((Math.pow(elapsedMin, 2) / (tau * diaMin * (1 - a)) - elapsedMin / tau - 1) *
          Math.exp(-elapsedMin / tau) +
          1);

    totalIob += ev.units * Math.max(0, Math.min(1, iobFraction));
  }

  return Math.round(totalIob * 100) / 100;
}

/**
 * Calcula los Carbohidratos Activos (COB) restantes con una curva fisiológica
 * de dos compartimentos (pico de absorción real en ~35, ~55 o ~90 min y cola suave).
 */
export function calculateActiveCOB(events: InsulinEvent[], nowMs: number): number {
  let totalCob = 0;
  for (const ev of events) {
    if (ev.type !== 'meal' || !ev.carbs || ev.carbs <= 0) continue;
    const elapsedMin = (nowMs - ev.timestamp) / 60000;
    const durationMin =
      ev.absorption === 'rapida' ? 110 : ev.absorption === 'lenta' ? 270 : 180;
    if (elapsedMin < 0 || elapsedMin >= durationMin) continue;

    // Función acumulada fisiológica normalizada (x=0 -> 0, x=1 -> 1) con pico temprano real
    const x = elapsedMin / durationMin;
    const tau = ev.absorption === 'rapida' ? 0.3 : ev.absorption === 'lenta' ? 0.38 : 0.34;
    const rawF = (u: number) => 1 - (1 + u / tau) * Math.exp(-u / tau);
    const normalizedAbsorbed = Math.max(0, Math.min(1, rawF(x) / rawF(1)));

    totalCob += ev.carbs * (1 - normalizedAbsorbed);
  }
  return Math.round(totalCob * 10) / 10;
}

/**
 * Calcula la tendencia actual (mg/dL/min) y la flecha clínica FreeStyle Libre.
 */
export function calculateTrend(points: GlucosePoint[]): TrendInfo {
  if (points.length < 2) {
    return {
      ratePerMin: 0,
      arrow: '→',
      label: 'Estable',
      severity: 'stable',
    };
  }
  const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp);
  const latest = sorted[sorted.length - 1];
  const targetLookbackMs = latest.timestamp - 15 * 60000;

  let ref = sorted[0];
  for (let i = sorted.length - 2; i >= 0; i--) {
    ref = sorted[i];
    if (sorted[i].timestamp <= targetLookbackMs) break;
  }

  const dtMin = Math.max(1, (latest.timestamp - ref.timestamp) / 60000);
  const rate = Math.round(((latest.mgDl - ref.mgDl) / dtMin) * 100) / 100;

  if (rate >= 2.5) return { ratePerMin: rate, arrow: '↑↑', label: 'Subida muy rápida', severity: 'rapid' };
  if (rate >= 1.5) return { ratePerMin: rate, arrow: '↑', label: 'Subida rápida', severity: 'rising' };
  if (rate >= 0.75) return { ratePerMin: rate, arrow: '↗', label: 'Subida moderada', severity: 'rising' };
  if (rate <= -2.5) return { ratePerMin: rate, arrow: '↓↓', label: 'Bajada muy rápida', severity: 'rapid' };
  if (rate <= -1.5) return { ratePerMin: rate, arrow: '↓', label: 'Bajada rápida', severity: 'falling' };
  if (rate <= -0.75) return { ratePerMin: rate, arrow: '↘', label: 'Bajada moderada', severity: 'falling' };
  return { ratePerMin: rate, arrow: '→', label: 'Estable', severity: 'stable' };
}

/**
 * Calcula el bolo usando directamente el RIC, la sensibilidad, el objetivo y la IOB del usuario.
 */
export function calculateBolus(
  currentGlucose: number,
  trend: TrendInfo,
  iob: number,
  cob: number,
  profile: PatientProfile,
  scenario: SimulationScenario
): BolusBreakdown {
  const spec = SENSOR_SPECS[profile.sensorModel];
  const rationale: string[] = [];

  const riskMultiplier = 1.0;
  const effectiveTarget = profile.targetGlucose;

  // Compensación de latencia intersticial según el modelo FreeStyle
  const compensatedGlucose = clampGlucose(
    currentGlucose + trend.ratePerMin * (spec.interstitialLagMin * 0.6)
  );

  // 1. Insulina para los carbohidratos
  const mealUnitsRaw = scenario.carbs > 0 ? scenario.carbs / Math.max(1, profile.icr) : 0;

  // 2. Insulina de corrección
  const rawCorrection = (compensatedGlucose - effectiveTarget) / Math.max(10, profile.isf);

  // 3. Ajuste por flecha de tendencia (no sumar corrección positiva si no hay comida y está por debajo del objetivo)
  let trendAdjustment = 0;
  if (trend.ratePerMin >= 2.0 && (scenario.carbs > 0 || compensatedGlucose >= effectiveTarget)) {
    trendAdjustment = 0.8;
  } else if (trend.ratePerMin >= 1.0 && (scenario.carbs > 0 || compensatedGlucose >= effectiveTarget)) {
    trendAdjustment = 0.4;
  } else if (trend.ratePerMin <= -2.0) {
    trendAdjustment = -1.0;
  } else if (trend.ratePerMin <= -1.0) {
    trendAdjustment = -0.5;
  }

  // 4. Ajuste por ejercicio o estrés/enfermedad
  let activityFactor = 1.0;
  if (scenario.activity === 'moderada') {
    activityFactor = 0.8;
    rationale.push('Reducción del 20% por actividad física moderada prevista.');
  } else if (scenario.activity === 'intensa') {
    activityFactor = 0.65;
    rationale.push('Reducción del 35% por ejercicio intenso y mayor sensibilidad muscular.');
  }

  if (scenario.healthState === 'estres_enfermedad') {
    activityFactor *= 1.15;
    rationale.push('Incremento del 15% por resistencia insulínica asociada a estrés o enfermedad.');
  }

  const grossBeforeIob =
    (mealUnitsRaw + rawCorrection + trendAdjustment) * activityFactor * riskMultiplier;

  // Descontar IOB (si ya hay COB activo, solo descontamos el IOB excedente a los COB previos)
  const iobRequiredForPreviousCarbs = cob / Math.max(1, profile.icr);
  const netAvailableIob = Math.max(0, iob - iobRequiredForPreviousCarbs * 0.6);

  const netBolus = grossBeforeIob - netAvailableIob;

  // ¿Se necesitan hidratos de rescate en lugar de insulina?
  let rescueCarbsSuggested = 0;
  if (
    compensatedGlucose < 70 ||
    (compensatedGlucose < 90 && trend.ratePerMin <= -1.5 && scenario.carbs === 0)
  ) {
    rescueCarbsSuggested = compensatedGlucose < 65 ? 15 : 10;
    rationale.push(
      `Glucosa baja o caída rápida (${compensatedGlucose} mg/dL estimados): priorizar ${rescueCarbsSuggested} g de hidratos rápidos y no administrar bolo ahora.`
    );
  }

  const recommendedBolus =
    rescueCarbsSuggested > 0 ? 0 : roundHalfUnit(Math.max(0, netBolus));

  // Tiempo de espera pre-bolo
  const isUltraRapid = profile.rapidType.includes('Fiasp');
  let preBolusMinutes = 0;
  if (scenario.carbs > 0 && recommendedBolus > 0) {
    if (compensatedGlucose < 90 || trend.ratePerMin <= -1.0) {
      preBolusMinutes = 0;
      rationale.push('Sin espera pre-bolo: glucemia justa o en descenso.');
    } else if (compensatedGlucose >= 170 || trend.ratePerMin >= 1.2) {
      preBolusMinutes = isUltraRapid ? 12 : 20;
      rationale.push(`Espera recomendada de ${preBolusMinutes} min antes de comer por glucemia elevada o en ascenso.`);
    } else {
      preBolusMinutes = isUltraRapid ? 5 : 12;
      rationale.push(`Pre-bolo estándar de ${preBolusMinutes} min para acoplar el pico de acción de ${isUltraRapid ? 'insulina ultra-rápida' : 'insulina rápida'}.`);
    }
  }

  if (spec.interstitialLagMin >= 8 && Math.abs(trend.ratePerMin) >= 1.2) {
    rationale.push(
      `${spec.shortName} presenta ~${spec.interstitialLagMin} min de retardo intersticial; la glucosa capilar estimada es ${compensatedGlucose} mg/dL.`
    );
  }

  return {
    mealUnits: Math.round(mealUnitsRaw * 100) / 100,
    correctionUnits: Math.round(rawCorrection * 100) / 100,
    trendAdjustment: Math.round(trendAdjustment * 100) / 100,
    activityAdjustment: Math.round((activityFactor - 1) * 100),
    iobSubtracted: Math.round(netAvailableIob * 100) / 100,
    riskMultiplier,
    recommendedBolus,
    preBolusMinutes,
    rescueCarbsSuggested,
    rationale,
  };
}

/**
 * Simula la curva de glucosa a +4 horas (240 min) con bandas p10-p90 según sensor Libre 1/2/3.
 */
export function simulateGlucoseCurve(
  points: GlucosePoint[],
  events: InsulinEvent[],
  nowMs: number,
  profile: PatientProfile,
  scenario: SimulationScenario,
  bolusBreakdown: BolusBreakdown
): PredictedPoint[] {
  const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp);
  const currentGlucose = sorted.length > 0 ? sorted[sorted.length - 1].mgDl : profile.targetGlucose;
  const trend = calculateTrend(sorted);
  const spec = SENSOR_SPECS[profile.sensorModel];
  const isUltraRapid = profile.rapidType.includes('Fiasp');

  const plannedBolus =
    scenario.customBolusUnits !== null ? scenario.customBolusUnits : bolusBreakdown.recommendedBolus;

  // Creamos eventos hipotéticos en t = nowMs
  const simEvents: InsulinEvent[] = [...events];
  if (plannedBolus > 0) {
    simEvents.push({
      id: 'sim-bolus',
      timestamp: nowMs,
      type: 'bolus',
      units: plannedBolus,
    });
  }
  if (scenario.carbs > 0) {
    simEvents.push({
      id: 'sim-meal',
      timestamp: nowMs,
      type: 'meal',
      carbs: scenario.carbs,
      absorption: scenario.absorption,
    });
  }

  const initialIob = calculateActiveIOB(simEvents, nowMs, profile.diaHours, isUltraRapid);
  const initialCob = calculateActiveCOB(simEvents, nowMs);

  const curve: PredictedPoint[] = [];
  let runningGlucose = currentGlucose;
  let prevIob = initialIob;
  let prevCob = initialCob;

  // Efecto basal neto + ejercicio/estrés por hora
  const basalDriftPerMin =
    (scenario.activity === 'intensa' ? -0.45 : scenario.activity === 'moderada' ? -0.22 : 0) +
    (scenario.healthState === 'estres_enfermedad' ? 0.25 : 0);

  for (let offset = 0; offset <= 240; offset += 15) {
    const tMs = nowMs + offset * 60000;
    const iobNow = calculateActiveIOB(simEvents, tMs, profile.diaHours, isUltraRapid);
    const cobNow = calculateActiveCOB(simEvents, tMs);

    if (offset > 0) {
      const insulinUsed = Math.max(0, prevIob - iobNow);
      const carbsAbsorbed = Math.max(0, prevCob - cobNow);
      const carbRisePerGram = profile.isf / Math.max(1, profile.icr);

      // Inercia decreciente de la tendencia actual (se disipa en ~45 min)
      const trendDecay = Math.exp(-offset / 35);
      const trendDelta = trend.ratePerMin * 15 * trendDecay * 0.45;

      const deltaG =
        carbsAbsorbed * carbRisePerGram -
        insulinUsed * profile.isf +
        basalDriftPerMin * 15 +
        trendDelta;

      runningGlucose = Math.max(40, Math.min(400, runningGlucose + deltaG));
    }

    // Banda de incertidumbre (p10-p90) basada en MARD del sensor Libre, horizonte temporal y absorción
    const horizonFactor = Math.sqrt(offset / 60);
    const mardSpread = currentGlucose * (spec.mardPercent / 100);
    const mealUncertainty = scenario.carbs > 0 ? (scenario.absorption === 'lenta' ? 16 : 10) * horizonFactor : 4 * horizonFactor;
    const activityUncertainty = scenario.activity !== 'reposo' ? 12 * horizonFactor : 0;
    const halfBand = Math.round(mardSpread * 0.7 + 9 * horizonFactor + mealUncertainty + activityUncertainty);

    curve.push({
      minuteOffset: offset,
      timestamp: tMs,
      expected: Math.round(runningGlucose),
      p10: clampGlucose(runningGlucose - halfBand),
      p90: clampGlucose(runningGlucose + halfBand),
      iob: iobNow,
      cob: cobNow,
    });

    prevIob = iobNow;
    prevCob = cobNow;
  }

  return curve;
}

/**
 * Evalúa la adecuación de la insulina basal analizando únicamente la ventana nocturna real (00:00–06:30).
 */
export function assessBasalProfile(
  points: GlucosePoint[],
  profile: PatientProfile
): BasalAssessment {
  const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp);

  // Filtrar estrictamente lecturas nocturnas recientes (últimas 24h entre 00:00 y 06:30)
  const latestTs = sorted.length > 0 ? sorted[sorted.length - 1].timestamp : Date.now();
  const oneDayAgo = latestTs - 24 * 3600000;
  const nightPoints = sorted.filter((p) => {
    if (p.timestamp < oneDayAgo) return false;
    const d = new Date(p.timestamp);
    const h = d.getHours();
    return h >= 0 && (h < 6 || (h === 6 && d.getMinutes() <= 30));
  });

  const nightSpanHours =
    nightPoints.length >= 2
      ? (nightPoints[nightPoints.length - 1].timestamp - nightPoints[0].timestamp) / 3600000
      : 0;

  if (nightPoints.length < 4 || nightSpanHours < 2.5) {
    return {
      overnightDriftMgDlPerHour: 0,
      nightMinMgDl: 0,
      nightMaxMgDl: 0,
      currentDose: profile.basalDose,
      suggestedDose: profile.basalDose,
      deltaUnits: 0,
      status: 'optima',
      dawnPhenomenonDetected: false,
      explanation: `No hay suficientes lecturas nocturnas (mínimo 2.5 h entre 00:00 y 06:30) para auditar tu basal. Se mantiene tu pauta actual de ${profile.basalDose} U.`,
    };
  }

  const first = nightPoints[0];
  const last = nightPoints[nightPoints.length - 1];
  const hoursSpan = Math.max(2.5, nightSpanHours);
  const drift = Math.round(((last.mgDl - first.mgDl) / hoursSpan) * 10) / 10;

  const minNight = Math.min(...nightPoints.map((p) => p.mgDl));
  const maxNight = Math.max(...nightPoints.map((p) => p.mgDl));

  // Detectar fenómeno del alba (subida a partir de las 04:00)
  const dawnStart = nightPoints.find((p) => new Date(p.timestamp).getHours() >= 4);
  const dawnPhenomenonDetected = Boolean(dawnStart && last.mgDl - dawnStart.mgDl >= 22);

  let status: BasalAssessment['status'] = 'optima';
  let explanation = '';

  if (minNight < 72 || drift <= -7.5) {
    status = 'revisar_bajada';
    explanation = `Descenso nocturno observado (${drift > 0 ? '+' : ''}${drift} mg/dL/h, mínimo ${minNight} mg/dL) con tu basal actual de ${profile.basalDose} U.`;
  } else if (drift >= 8.5 && !dawnPhenomenonDetected) {
    status = 'revisar_subida';
    explanation = `Subida nocturna observada (+${drift} mg/dL/h, máx ${maxNight} mg/dL) con tu basal actual de ${profile.basalDose} U.`;
  } else if (dawnPhenomenonDetected && drift >= 5.0) {
    status = 'optima';
    explanation = `Ligero fenómeno del alba al amanecer (+${drift} mg/dL/h tras las 04:00) con tu basal actual de ${profile.basalDose} U.`;
  } else {
    status = 'optima';
    explanation = `Noche estable (${drift >= 0 ? '+' : ''}${drift} mg/dL/h; entre ${minNight} y ${maxNight} mg/dL) con tu basal actual de ${profile.basalDose} U.`;
  }

  return {
    overnightDriftMgDlPerHour: drift,
    nightMinMgDl: minNight,
    nightMaxMgDl: maxNight,
    currentDose: profile.basalDose,
    suggestedDose: profile.basalDose,
    deltaUnits: 0,
    status,
    dawnPhenomenonDetected,
    explanation,
  };
}

/**
 * Calcula métricas estándar CGM estilo informes Abbott LibreLink / LibreView (5 zonas, TIR, CV%, GMI).
 */
export function calculateCgmStats(points: GlucosePoint[]) {
  if (points.length === 0) {
    return {
      avg: 0,
      tir: 0,
      tbr: 0,
      tar: 0,
      cv: 0,
      gmi: 0,
      veryLowPct: 0,
      lowPct: 0,
      inRangePct: 0,
      highPct: 0,
      veryHighPct: 0,
      lowEventsCount: 0,
    };
  }
  const values = points.map((p) => p.mgDl);
  const n = values.length;
  const avg = values.reduce((a, b) => a + b, 0) / n;
  const veryLow = values.filter((v) => v < 54).length;
  const lowOnly = values.filter((v) => v >= 54 && v < 70).length;
  const inRange = values.filter((v) => v >= 70 && v <= 180).length;
  const highOnly = values.filter((v) => v > 180 && v <= 250).length;
  const veryHigh = values.filter((v) => v > 250).length;
  const below = veryLow + lowOnly;
  const above = highOnly + veryHigh;

  // Contar episodios diferenciados de glucosa baja (<70)
  let lowEventsCount = 0;
  let inLow = false;
  for (const v of values) {
    if (v < 70 && !inLow) {
      lowEventsCount += 1;
      inLow = true;
    } else if (v >= 75) {
      inLow = false;
    }
  }

  const variance = values.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) / n;
  const sd = Math.sqrt(variance);
  const cv = avg > 0 ? (sd / avg) * 100 : 0;
  const gmi = 3.31 + 0.02392 * avg;

  return {
    avg: Math.round(avg),
    tir: Math.round((inRange / n) * 1000) / 10,
    tbr: Math.round((below / n) * 1000) / 10,
    tar: Math.round((above / n) * 1000) / 10,
    cv: Math.round(cv * 10) / 10,
    gmi: Math.round(gmi * 10) / 10,
    veryLowPct: Math.round((veryLow / n) * 1000) / 10,
    lowPct: Math.round((lowOnly / n) * 1000) / 10,
    inRangePct: Math.round((inRange / n) * 1000) / 10,
    highPct: Math.round((highOnly / n) * 1000) / 10,
    veryHighPct: Math.round((veryHigh / n) * 1000) / 10,
    lowEventsCount,
  };
}

/**
 * Genera 24 horas completas de datos fisiológicos realistas adaptados al muestreo de Libre 1, 2 o 3
 * y a la dosis basal/ratio actual del usuario.
 */
export function generateRealisticDayData(
  sensorModel: LibreSensorModel,
  nowMs: number,
  basalDose = 24,
  icr = 10
): { points: GlucosePoint[]; events: InsulinEvent[] } {
  const stepMin = SENSOR_SPECS[sensorModel].samplingMinutes;
  const totalMinutes = 24 * 60; // 24 horas completas para incluir siempre la madrugada
  const points: GlucosePoint[] = [];

  for (let m = -totalMinutes; m <= 0; m += stepMin) {
    const t = nowMs + m * 60000;
    const d = new Date(t);
    const hourFloat = d.getHours() + d.getMinutes() / 60;

    // Curva circadiana realista: noche estable ~108-115, desayuno ~162, comida ~154, tarde estable ~132
    let base = 114;
    if (hourFloat >= 0 && hourFloat < 6.5) {
      // Noche fisiológica estable (sin deriva patológica)
      base = 108 + Math.sin(hourFloat * 0.9) * 5 + (hourFloat > 4.5 ? (hourFloat - 4.5) * 4 : 0);
    } else if (hourFloat >= 7.5 && hourFloat < 11.5) {
      // Pico post-desayuno
      const dist = hourFloat - 9.0;
      base = 115 + 52 * Math.exp(-(dist * dist) / 0.85);
    } else if (hourFloat >= 13.5 && hourFloat < 17.5) {
      // Pico post-comida
      const dist = hourFloat - 15.0;
      base = 116 + 44 * Math.exp(-(dist * dist) / 1.1);
    } else if (hourFloat >= 17.5) {
      base = 122 + Math.sin((hourFloat - 17.5) * 1.3) * 8 + (hourFloat > 19 ? 8 : 0);
    } else {
      base = 114 + Math.sin(hourFloat * 1.4) * 6;
    }

    const jitterScale = sensorModel === 'libre3' ? 1.6 : sensorModel === 'libre2' ? 2.8 : 4.2;
    const pseudoNoise = Math.sin(m * 0.37) * jitterScale + Math.cos(m * 0.13) * (jitterScale * 0.45);

    points.push({
      timestamp: t,
      mgDl: clampGlucose(base + pseudoNoise),
      source: sensorModel,
    });
  }

  const bfBolus = Math.round((45 / Math.max(2.5, icr)) * 2) / 2;
  const snackBolus = Math.round((20 / Math.max(2.5, icr)) * 2) / 2;

  const events: InsulinEvent[] = [
    {
      id: 'ev-basal-prev',
      timestamp: nowMs - 22 * 3600000,
      type: 'basal',
      units: basalDose,
      note: 'Basal diaria habitual',
    },
    {
      id: 'ev-meal-bf',
      timestamp: nowMs - 6 * 3600000,
      type: 'meal',
      carbs: 45,
      absorption: 'mixta',
      note: 'Comida previa (45 g HC)',
    },
    {
      id: 'ev-bolus-bf',
      timestamp: nowMs - 6.2 * 3600000,
      type: 'bolus',
      units: bfBolus,
      note: 'Bolo comida previa',
    },
    {
      id: 'ev-bolus-recent',
      timestamp: nowMs - 95 * 60000,
      type: 'bolus',
      units: snackBolus,
      note: 'Bolo merienda reciente',
    },
    {
      id: 'ev-meal-recent',
      timestamp: nowMs - 80 * 60000,
      type: 'meal',
      carbs: 20,
      absorption: 'mixta',
      note: 'Fruta + yogur',
    },
  ];

  return { points, events };
}

/**
 * Parser para archivos CSV oficiales exportados desde Abbott LibreView (FreeStyle Libre 1/2/2+/3/3+),
 * con detección automática de mg/dL o mmol/L.
 */
export function parseLibreViewCsv(csvText: string): {
  points: GlucosePoint[];
  events: InsulinEvent[];
  detectedSensor: LibreSensorModel | null;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { points: [], events: [], detectedSensor: null };
  }

  let headerIdx = lines.findIndex(
    (l) =>
      l.toLowerCase().includes('glucosa') ||
      l.toLowerCase().includes('glucose') ||
      l.toLowerCase().includes('marca de tiempo') ||
      l.toLowerCase().includes('device timestamp')
  );
  if (headerIdx === -1) headerIdx = 0;

  const delimiter = lines[headerIdx].includes(';') ? ';' : ',';
  const splitRow = (row: string) =>
    row.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim());

  const headers = splitRow(lines[headerIdx]).map((h) => h.toLowerCase());

  const colTime = headers.findIndex((h) => h.includes('tiempo') || h.includes('timestamp'));
  const colHist = headers.findIndex((h) => h.includes('historial') || h.includes('historic'));
  const colScan = headers.findIndex((h) => h.includes('escaneada') || h.includes('scan'));
  const colRapid = headers.findIndex((h) => h.includes('rápida') || h.includes('rapid'));
  const colLong = headers.findIndex((h) => h.includes('prolongada') || h.includes('long-acting'));
  const colCarbs = headers.findIndex((h) => h.includes('carbohidratos') || h.includes('carbohydrates'));
  const colDevice = headers.findIndex((h) => h.includes('dispositivo') || h.includes('device'));

  const isMmolColumn =
    (colHist >= 0 && headers[colHist].includes('mmol')) ||
    (colScan >= 0 && headers[colScan].includes('mmol'));

  const points: GlucosePoint[] = [];
  const events: InsulinEvent[] = [];
  let detectedSensor: LibreSensorModel | null = null;

  const parseTimestamp = (raw: string): number | null => {
    if (!raw) return null;
    const eu = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s+(\d{1,2}):(\d{2})/);
    if (eu) {
      const [, d, m, y, hh, mm] = eu;
      return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm)).getTime();
    }
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? null : parsed;
  };

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const ts = colTime >= 0 ? parseTimestamp(cols[colTime] ?? '') : null;
    if (!ts) continue;

    if (colDevice >= 0 && cols[colDevice]) {
      const dev = cols[colDevice].toLowerCase();
      if (dev.includes('libre 3')) detectedSensor = 'libre3';
      else if (dev.includes('libre 2')) detectedSensor = 'libre2';
      else if (dev.includes('libre')) detectedSensor = 'libre1';
    }

    const histVal = colHist >= 0 ? Number(cols[colHist]?.replace(',', '.')) : NaN;
    const scanVal = colScan >= 0 ? Number(cols[colScan]?.replace(',', '.')) : NaN;
    const rawVal =
      !Number.isNaN(histVal) && histVal > 0
        ? histVal
        : !Number.isNaN(scanVal) && scanVal > 0
          ? scanVal
          : NaN;

    if (!Number.isNaN(rawVal)) {
      const useMmol = isMmolColumn || (rawVal > 1.5 && rawVal <= 30);
      const mgDl = useMmol ? rawVal * MGDL_PER_MMOL : rawVal;
      if (mgDl >= 30 && mgDl <= 550) {
        points.push({
          timestamp: ts,
          mgDl: clampGlucose(mgDl),
          source: 'csv',
        });
      }
    }

    const rapidVal = colRapid >= 0 ? Number(cols[colRapid]?.replace(',', '.')) : NaN;
    if (!Number.isNaN(rapidVal) && rapidVal > 0) {
      events.push({
        id: `csv-bolus-${i}`,
        timestamp: ts,
        type: 'bolus',
        units: rapidVal,
        note: 'Importado de LibreView',
      });
    }

    const longVal = colLong >= 0 ? Number(cols[colLong]?.replace(',', '.')) : NaN;
    if (!Number.isNaN(longVal) && longVal > 0) {
      events.push({
        id: `csv-basal-${i}`,
        timestamp: ts,
        type: 'basal',
        units: longVal,
        note: 'Basal LibreView',
      });
    }

    const carbVal = colCarbs >= 0 ? Number(cols[colCarbs]?.replace(',', '.')) : NaN;
    if (!Number.isNaN(carbVal) && carbVal > 0) {
      events.push({
        id: `csv-meal-${i}`,
        timestamp: ts,
        type: 'meal',
        carbs: carbVal,
        absorption: 'mixta',
        note: 'Comida LibreView',
      });
    }
  }

  points.sort((a, b) => a.timestamp - b.timestamp);
  events.sort((a, b) => b.timestamp - a.timestamp);

  return { points, events, detectedSensor };
}

/**
 * Parser universal compatible con LibreView CSV y exportaciones JSON de Nightscout / xDrip+ / Juggluco.
 */
export function parseExternalGlucoseData(rawText: string): {
  points: GlucosePoint[];
  events: InsulinEvent[];
  detectedSensor: LibreSensorModel | null;
  formatLabel: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { points: [], events: [], detectedSensor: null, formatLabel: 'Vacío' };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const obj =
        typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
      const list: Record<string, unknown>[] = Array.isArray(parsed)
        ? (parsed as Record<string, unknown>[])
        : obj && Array.isArray(obj.entries)
          ? (obj.entries as Record<string, unknown>[])
          : obj && Array.isArray(obj.bgs)
            ? (obj.bgs as Record<string, unknown>[])
            : [];

      const points: GlucosePoint[] = [];
      let detectedSensor: LibreSensorModel | null = null;

      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rawVal = Number(
          item.sgv ??
            item.glucose ??
            item.value ??
            item.mgDl ??
            item.mgdl ??
            item.ValueInMgPerDl
        );
        if (Number.isNaN(rawVal) || rawVal <= 0) continue;

        let ts = Number(item.date ?? item.timestamp ?? item.mills ?? item.datetime);
        if (Number.isNaN(ts) && typeof item.dateString === 'string') {
          ts = Date.parse(item.dateString);
        }
        if (Number.isNaN(ts) && typeof item.sysTime === 'string') {
          ts = Date.parse(item.sysTime);
        }
        if (Number.isNaN(ts) && typeof item.Timestamp === 'string') {
          ts = Date.parse(item.Timestamp);
        }
        if (Number.isNaN(ts)) continue;
        if (ts < 1e12) ts *= 1000;

        const dev = String(item.device ?? '').toLowerCase();
        if (dev.includes('libre 3') || dev.includes('libre3')) detectedSensor = 'libre3';
        else if (dev.includes('libre 2') || dev.includes('libre2')) detectedSensor = 'libre2';
        else if (dev.includes('libre')) detectedSensor = 'libre1';

        const mgDl = rawVal <= 30 ? rawVal * MGDL_PER_MMOL : rawVal;
        if (mgDl >= 30 && mgDl <= 550) {
          points.push({
            timestamp: ts,
            mgDl: clampGlucose(mgDl),
            source: 'json_import',
          });
        }
      }

      points.sort((a, b) => a.timestamp - b.timestamp);
      return {
        points,
        events: [],
        detectedSensor,
        formatLabel: 'JSON (Nightscout / xDrip+ / Juggluco)',
      };
    } catch {
      // Si falla el JSON, probamos el parser CSV por si acaso
    }
  }

  const csvResult = parseLibreViewCsv(trimmed);
  return {
    ...csvResult,
    formatLabel: 'CSV LibreView',
  };
}
