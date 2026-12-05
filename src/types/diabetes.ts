export type LibreSensorModel = 'libre3' | 'libre2' | 'libre1';

export type GlucoseUnit = 'mg/dL' | 'mmol/L';

export type RiskProfile = 'conservador' | 'equilibrado' | 'intensivo';

export type AbsorptionSpeed = 'rapida' | 'mixta' | 'lenta';

export type ActivityLevel = 'reposo' | 'moderada' | 'intensa';

export type HabitualActivity = 'sedentario' | 'moderado' | 'activo';

export type BiologicalSex = 'masculino' | 'femenino';

export type HealthState = 'normal' | 'estres_enfermedad';

export type BasalType =
  | 'Tresiba (Degludec)'
  | 'Toujeo (Glargina U300)'
  | 'Lantus / Abasaglar (Glargina U100)'
  | 'Levemir (Detemir)';

export type RapidType =
  | 'Fiasp / Lyumjev (Ultra-rápida)'
  | 'NovoRapid / Humalog / Apidra (Rápida)';

export interface SensorSpec {
  id: LibreSensorModel;
  name: string;
  shortName: string;
  samplingMinutes: number;
  wearDays: number;
  warmupMinutes: number;
  transmission: string;
  mardPercent: number;
  interstitialLagMin: number;
  alarms: string;
  notes: string;
}

export interface SensorAlarmsConfig {
  lowEnabled: boolean;
  lowThresholdMgDl: number;
  highEnabled: boolean;
  highThresholdMgDl: number;
  signalLossEnabled: boolean;
}

export interface GlucosePoint {
  timestamp: number;
  mgDl: number;
  source: LibreSensorModel | 'csv' | 'json_import' | 'nfc_manual';
}

export interface InsulinEvent {
  id: string;
  timestamp: number;
  type: 'bolus' | 'basal' | 'meal' | 'nfc_scan';
  units?: number;
  carbs?: number;
  absorption?: AbsorptionSpeed;
  glucoseMgDl?: number;
  note?: string;
}

export interface PatientProfile {
  age: number;
  weightKg: number;
  heightCm: number;
  sex: BiologicalSex;
  habitualActivity: HabitualActivity;
  autoCalculateRatios: boolean;
  unit: GlucoseUnit;
  icr: number; // gramos de hidratos por 1 U de rápida
  isf: number; // mg/dL que reduce 1 U de rápida (interno siempre en mg/dL)
  targetGlucose: number; // mg/dL objetivo (interno siempre en mg/dL)
  diaHours: number; // duración de insulina activa en horas
  riskProfile: RiskProfile;
  basalType: BasalType;
  basalDose: number; // U/día
  basalHour: string; // HH:mm
  rapidType: RapidType;
  sensorModel: LibreSensorModel;
  sensorStartedAt: number | null;
  sensorAlreadyStarted?: boolean;
  sensorSerial?: string | null;
  liveFeedUrl?: string;
  alarms: SensorAlarmsConfig;
}

export interface LibreLinkUpSession {
  token: string;
  region: string;
  accountId: string;
  patientId: string;
  patientName?: string;
}

export interface BodyInsulinEstimate {
  bmi: number;
  bmiLabel: string;
  totalDailyDose: number;
  tddRangeMin: number;
  tddRangeMax: number;
  basalRangeMin: number;
  basalRangeMax: number;
  estimatedBasalDose: number;
  estimatedRapidBudget: number;
  estimatedIcr: number;
  estimatedIsf: number;
  unitsPerKg: number;
  ageStageNote: string;
}

export interface SimulationScenario {
  carbs: number;
  absorption: AbsorptionSpeed;
  activity: ActivityLevel;
  healthState: HealthState;
  customBolusUnits: number | null;
}

export interface TrendInfo {
  ratePerMin: number;
  arrow: '↑↑' | '↑' | '↗' | '→' | '↘' | '↓' | '↓↓';
  label: string;
  severity: 'stable' | 'rising' | 'falling' | 'rapid';
}

export interface BolusBreakdown {
  mealUnits: number;
  correctionUnits: number;
  trendAdjustment: number;
  activityAdjustment: number;
  iobSubtracted: number;
  riskMultiplier: number;
  recommendedBolus: number;
  preBolusMinutes: number;
  rescueCarbsSuggested: number;
  rationale: string[];
}

export interface PredictedPoint {
  minuteOffset: number;
  timestamp: number;
  expected: number;
  p10: number;
  p90: number;
  iob: number;
  cob: number;
}

export interface BasalAssessment {
  overnightDriftMgDlPerHour: number;
  nightMinMgDl: number;
  nightMaxMgDl: number;
  currentDose: number;
  suggestedDose: number;
  deltaUnits: number;
  status: 'optima' | 'revisar_subida' | 'revisar_bajada';
  dawnPhenomenonDetected: boolean;
  explanation: string;
}

export interface AiPredictionResult {
  predictedCurve: {
    minuteOffset: number;
    expected: number;
    p10: number;
    p90: number;
  }[];
  summaryHeadline: string;
  rangePredictionText: string;
  bolusClinicalNote: string;
  basalClinicalNote: string;
  basalSuggestedDelta: number;
  riskAlert: 'bajo' | 'moderado' | 'alto';
  riskReason: string;
  expectedPeakMgDl: number;
  expectedNadirMgDl: number;
  projectedTirPercent: number;
  actionableSteps: string[];
  generatedAt: number;
}
