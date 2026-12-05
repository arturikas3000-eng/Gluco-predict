import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Calculator,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Moon,
  Sun,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { BasalAuditPanel } from './components/BasalAuditPanel';
import { BodyProfilePanel } from './components/BodyProfilePanel';
import { ControlSidebar } from './components/ControlSidebar';
import { DiabetesAssistantPanel } from './components/DiabetesAssistantPanel';
import { GlucoseChart } from './components/GlucoseChart';
import { InstallAppModal } from './components/InstallAppModal';
import { LibreLinkHeroCard } from './components/LibreLinkHeroCard';
import { LibreViewModal } from './components/LibreViewModal';
import { SensorActivationGate } from './components/SensorActivationGate';
import { SensorCompatibilitySection } from './components/SensorCompatibilitySection';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import type {
  AiPredictionResult,
  GlucosePoint,
  GlucoseUnit,
  InsulinEvent,
  LibreLinkUpSession,
  LibreSensorModel,
  PatientProfile,
  SimulationScenario,
} from './types/diabetes';
import {
  SENSOR_SPECS,
  assessBasalProfile,
  calculateActiveCOB,
  calculateActiveIOB,
  calculateBolus,
  calculateCgmStats,
  calculateTrend,
  clampGlucose,
  computeSensorStartedAtFromInput,
  formatCompactRemainingTime,
  formatGlucose,
  formatRemainingSensorDays,
  getSensorWearStatus,
  inferSensorSessionFromPoints,
  parseExternalGlucoseData,
  saveKnownSensor,
  simulateGlucoseCurve,
  toMgDl,
} from './utils/pkEngine';

type AppTab = 'inicio' | 'datos' | 'calculadora' | 'asistente' | 'sensores';

const MENU_TABS: { id: AppTab; label: string; shortLabel: string; hint: string }[] = [
  { id: 'inicio', label: 'Monitor', shortLabel: 'Monitor', hint: 'Vista LibreLink y resumen' },
  { id: 'datos', label: 'Mis Datos', shortLabel: 'Datos', hint: 'Edad, peso, altura y basal' },
  {
    id: 'calculadora',
    label: 'Curva y Dosis',
    shortLabel: 'Curva',
    hint: 'Comidas, rápida e IA +4h',
  },
  { id: 'asistente', label: 'Asistente IA', shortLabel: 'IA Chat', hint: 'Pregunta sobre diabetes' },
  {
    id: 'sensores',
    label: 'Sensores y Diario',
    shortLabel: 'Sensores',
    hint: 'Libre 1/2/3 y registro',
  },
];

const DEFAULT_PROFILE: PatientProfile = {
  age: 29,
  weightKg: 70,
  heightCm: 174,
  sex: 'masculino',
  habitualActivity: 'moderado',
  autoCalculateRatios: false,
  unit: 'mg/dL',
  icr: 13.5,
  isf: 50,
  targetGlucose: 110,
  diaHours: 4.0,
  riskProfile: 'equilibrado',
  basalType: 'Tresiba (Degludec)',
  basalDose: 18,
  basalHour: '22:00',
  rapidType: 'NovoRapid / Humalog / Apidra (Rápida)',
  sensorModel: 'libre3',
  sensorStartedAt: null,
  sensorAlreadyStarted: false,
  sensorSerial: null,
  liveFeedUrl: '',
  alarms: {
    lowEnabled: true,
    lowThresholdMgDl: 70,
    highEnabled: true,
    highThresholdMgDl: 240,
    signalLossEnabled: true,
  },
};

const DEFAULT_SCENARIO: SimulationScenario = {
  carbs: 50,
  absorption: 'mixta',
  activity: 'reposo',
  healthState: 'normal',
  customBolusUnits: null,
};

const STORAGE_KEY = 'glucopredict_profile_v3';
const POINTS_STORAGE_KEY = 'glucopredict_points_v3';
const EVENTS_STORAGE_KEY = 'glucopredict_events_v3';
const TAB_STORAGE_KEY = 'glucopredict_tab_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'inicio';
    const validTabs: AppTab[] = ['inicio', 'datos', 'calculadora', 'asistente', 'sensores'];
    const urlTab = new URLSearchParams(window.location.search).get('tab') as AppTab | null;
    if (urlTab && validTabs.includes(urlTab)) {
      return urlTab;
    }
    const saved = localStorage.getItem(TAB_STORAGE_KEY) as AppTab | null;
    if (saved && validTabs.includes(saved)) {
      return saved;
    }
    return 'inicio';
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('glucopredict_theme') !== 'light';
  });

  const [profile, setProfile] = useState<PatientProfile>(() => {
    if (typeof window === 'undefined') return DEFAULT_PROFILE;
    try {
      const rawV3 = localStorage.getItem(STORAGE_KEY);
      if (rawV3) {
        const parsed = JSON.parse(rawV3) as Partial<PatientProfile>;
        return {
          ...DEFAULT_PROFILE,
          ...parsed,
          autoCalculateRatios: false,
          riskProfile: 'equilibrado',
          unit: parsed.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL',
          sensorStartedAt:
            typeof parsed.sensorStartedAt === 'number' ? parsed.sensorStartedAt : null,
          alarms: {
            ...DEFAULT_PROFILE.alarms,
            ...(parsed.alarms ?? {}),
          },
        };
      }
      // Migrar únicamente datos corporales y pauta de v2 sin arrastrar sensores simulados
      const rawV2 = localStorage.getItem('glucopredict_profile_v2');
      if (rawV2) {
        const parsed = JSON.parse(rawV2) as Partial<PatientProfile>;
        return {
          ...DEFAULT_PROFILE,
          ...parsed,
          autoCalculateRatios: false,
          riskProfile: 'equilibrado',
          unit: parsed.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL',
          sensorStartedAt: null,
          sensorSerial: null,
          liveFeedUrl: '',
          alarms: {
            ...DEFAULT_PROFILE.alarms,
            ...(parsed.alarms ?? {}),
          },
        };
      }
      return DEFAULT_PROFILE;
    } catch {
      return DEFAULT_PROFILE;
    }
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [points, setPoints] = useState<GlucosePoint[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(POINTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as GlucosePoint[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [events, setEvents] = useState<InsulinEvent[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const rawEvents = localStorage.getItem(EVENTS_STORAGE_KEY);
      if (rawEvents) {
        const parsed = JSON.parse(rawEvents) as InsulinEvent[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignorar errores de lectura
    }
    return [];
  });
  const [scenario, setScenario] = useState<SimulationScenario>(DEFAULT_SCENARIO);

  const [aiPrediction, setAiPrediction] = useState<AiPredictionResult | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isInstallOpen, setIsInstallOpen] = useState(false);
  const [quickGlucoseInput, setQuickGlucoseInput] = useState('');
  const [libreLinkUpSession, setLibreLinkUpSession] = useState<LibreLinkUpSession | null>(null);
  const [inlineTimeMode, setInlineTimeMode] = useState<'elapsed' | 'remaining'>('elapsed');
  const [inlineDays, setInlineDays] = useState<number>(0);
  const [inlineHours, setInlineHours] = useState<number>(23);
  const [inlineLluEmail, setInlineLluEmail] = useState('');
  const [inlineLluPassword, setInlineLluPassword] = useState('');
  const [inlineLluRegion, setInlineLluRegion] = useState('auto');
  const [showInlineLluPassword, setShowInlineLluPassword] = useState(false);
  const [inlinePendingLluInvite, setInlinePendingLluInvite] = useState(false);
  const [inlineLluError, setInlineLluError] = useState<string | null>(null);
  const [isInlineLluLoading, setIsInlineLluLoading] = useState(false);

  const isOnline = useOnlineStatus();
  const { isInstalled } = usePWAInstall();

  useEffect(() => {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, activeTab);
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('glucopredict_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('glucopredict_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(POINTS_STORAGE_KEY, JSON.stringify(points.slice(-400)));
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [points]);

  useEffect(() => {
    try {
      localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(events.slice(0, 80)));
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, [events]);

  useEffect(() => {
    const feedUrl = profile.liveFeedUrl?.trim();
    if (!feedUrl) return;
    let cancelled = false;

    const pullFeed = async () => {
      try {
        const resp = await fetch(feedUrl);
        if (!resp.ok || cancelled) return;
        const text = await resp.text();
        const parsed = parseExternalGlucoseData(text);
        if (!cancelled && parsed.points.length > 0) {
          const latest = parsed.points[parsed.points.length - 1];
          const model = parsed.detectedSensor ?? profile.sensorModel;
          const session = inferSensorSessionFromPoints(
            parsed.points,
            SENSOR_SPECS[model].wearDays
          );
          setPoints(parsed.points);
          setNowMs(latest.timestamp);
          setProfile((prev) => ({
            ...prev,
            sensorModel: model,
            sensorStartedAt:
              prev.sensorStartedAt && prev.sensorStartedAt < (session.startedAt ?? Date.now())
                ? prev.sensorStartedAt
                : session.startedAt ?? prev.sensorStartedAt ?? latest.timestamp,
            sensorAlreadyStarted: prev.sensorAlreadyStarted || session.alreadyStarted,
          }));
        }
      } catch {
        // Silencioso si el enlace local Juggluco/Nightscout no responde temporalmente
      }
    };

    void pullFeed();
    const timer = window.setInterval(pullFeed, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [profile.liveFeedUrl, profile.sensorModel]);

  useEffect(() => {
    if (!libreLinkUpSession) return;
    let cancelled = false;

    const pullLlu = async () => {
      try {
        const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
        const resp = await fetch(`${apiBase}/api/librelinkup/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: libreLinkUpSession.token,
            region: libreLinkUpSession.region,
            accountId: libreLinkUpSession.accountId,
            patientId: libreLinkUpSession.patientId,
          }),
        });
        if (!resp.ok || cancelled) return;
        const data = await resp.json();
        if (cancelled) return;
        const pts: GlucosePoint[] = Array.isArray(data.points) ? data.points : [];
        if (pts.length > 0) {
          setPoints(pts);
          setNowMs(pts[pts.length - 1].timestamp);
        }
        const detectedModel: LibreSensorModel =
          data.sensorModel === 'libre3' || data.sensorModel === 'libre2' || data.sensorModel === 'libre1'
            ? data.sensorModel
            : profile.sensorModel;
        setProfile((prev) => ({
          ...prev,
          sensorModel: detectedModel,
          sensorSerial: data.sensorSerial ?? prev.sensorSerial,
          sensorStartedAt:
            typeof data.sensorStartedAt === 'number'
              ? data.sensorStartedAt
              : prev.sensorStartedAt,
          sensorAlreadyStarted: true,
        }));
      } catch {
        // Silencioso en actualización periódica
      }
    };

    const timer = window.setInterval(pullLlu, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [libreLinkUpSession, profile.sensorModel]);

  const effectiveProfile: PatientProfile = profile;

  const updateProfile = useCallback((patch: Partial<PatientProfile>) => {
    setProfile((prev) => ({
      ...prev,
      ...patch,
      autoCalculateRatios: false,
      riskProfile: 'equilibrado',
    }));
    setAiPrediction(null);
  }, []);

  const updateScenario = useCallback((patch: Partial<SimulationScenario>) => {
    setScenario((prev) => ({ ...prev, ...patch }));
    setAiPrediction(null);
  }, []);

  const handleSelectSensor = useCallback(
    (model: LibreSensorModel) => {
      updateProfile({ sensorModel: model });
    },
    [updateProfile]
  );

  const sortedPoints = useMemo(
    () => [...points].sort((a, b) => a.timestamp - b.timestamp),
    [points]
  );

  const hasReadings = sortedPoints.length > 0;
  const isSensorActive = Boolean(effectiveProfile.sensorStartedAt) || hasReadings;
  const visibleMenuTabs = useMemo(
    () =>
      isSensorActive
        ? MENU_TABS
        : MENU_TABS.filter((tab) => tab.id === 'inicio' || tab.id === 'asistente').map((tab) =>
            tab.id === 'inicio' ? { ...tab, label: 'Detectar sensor' } : tab
          ),
    [isSensorActive]
  );

  useEffect(() => {
    if (!isSensorActive && activeTab !== 'inicio' && activeTab !== 'asistente') {
      setActiveTab('inicio');
    }
  }, [isSensorActive, activeTab]);

  const currentGlucose: number | null = hasReadings
    ? sortedPoints[sortedPoints.length - 1].mgDl
    : null;
  const safeGlucoseForCalc = currentGlucose ?? effectiveProfile.targetGlucose;

  const trend = useMemo(() => calculateTrend(sortedPoints), [sortedPoints]);
  const isUltraRapid = effectiveProfile.rapidType.includes('Fiasp');
  const activeIob = useMemo(
    () => calculateActiveIOB(events, nowMs, effectiveProfile.diaHours, isUltraRapid),
    [events, nowMs, effectiveProfile.diaHours, isUltraRapid]
  );
  const activeCob = useMemo(() => calculateActiveCOB(events, nowMs), [events, nowMs]);

  const bolusBreakdown = useMemo(
    () =>
      calculateBolus(safeGlucoseForCalc, trend, activeIob, activeCob, effectiveProfile, scenario),
    [safeGlucoseForCalc, trend, activeIob, activeCob, effectiveProfile, scenario]
  );

  const baselineCurve = useMemo(
    () =>
      simulateGlucoseCurve(
        sortedPoints,
        events,
        nowMs,
        effectiveProfile,
        scenario,
        bolusBreakdown
      ),
    [sortedPoints, events, nowMs, effectiveProfile, scenario, bolusBreakdown]
  );

  const basalAssessment = useMemo(
    () => assessBasalProfile(sortedPoints, effectiveProfile),
    [sortedPoints, effectiveProfile]
  );

  const cgmStats = useMemo(() => calculateCgmStats(sortedPoints), [sortedPoints]);
  const sensorSpec = SENSOR_SPECS[effectiveProfile.sensorModel];

  const projectedRange = useMemo(() => {
    const curve =
      aiPrediction?.predictedCurve?.length ? aiPrediction.predictedCurve : baselineCurve;
    const minVal = Math.min(...curve.map((p) => p.p10));
    const maxVal = Math.max(...curve.map((p) => p.p90));
    return { minVal, maxVal };
  }, [aiPrediction, baselineCurve]);

  const handleRunAiPrediction = async () => {
    if (!hasReadings || currentGlucose === null) {
      setAiError('Primero conecta o registra una lectura de tu sensor para generar la curva +4h.');
      return;
    }
    if (!isOnline) {
      setAiError('Sin conexión a internet: usando la estimación rápida local en tu móvil.');
      return;
    }
    setIsLoadingAi(true);
    setAiError(null);
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const response = await fetch(`${apiBase}/api/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sensorSpec,
          recentReadings: sortedPoints.slice(-24),
          currentGlucose,
          trend,
          iob: activeIob,
          cob: activeCob,
          profile: effectiveProfile,
          scenario,
          bolusBreakdown,
          basalAssessment,
          baselineCurve,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo completar la predicción con IA.');
      }
      setAiPrediction(data as AiPredictionResult);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error de conexión con el motor de predicción IA.';
      setAiError(msg);
    } finally {
      setIsLoadingAi(false);
    }
  };

  const handleCommitBolusAndMeal = () => {
    const t = Date.now();
    setNowMs(t);
    const doseToLog =
      scenario.customBolusUnits !== null
        ? scenario.customBolusUnits
        : bolusBreakdown.recommendedBolus;

    const newEvents: InsulinEvent[] = [];
    if (doseToLog > 0) {
      newEvents.push({
        id: `bolus-${t}`,
        timestamp: t,
        type: 'bolus',
        units: doseToLog,
        note: `Bolo rápido (RIC 1:${effectiveProfile.icr}g)`,
      });
    }
    if (scenario.carbs > 0) {
      newEvents.push({
        id: `meal-${t}`,
        timestamp: t,
        type: 'meal',
        carbs: scenario.carbs,
        absorption: scenario.absorption,
        note: `Comida ${scenario.carbs} g`,
      });
    }

    if (newEvents.length > 0) {
      setEvents((prev) => [...newEvents, ...prev].sort((a, b) => b.timestamp - a.timestamp));
      setScenario((prev) => ({ ...prev, carbs: 0, customBolusUnits: null }));
      setAiPrediction(null);
    }
  };

  const handleSensorDetected = (info: {
    model?: LibreSensorModel;
    serial?: string;
    initialMgDl?: number;
    liveFeedUrl?: string;
    importedPoints?: GlucosePoint[];
    importedEvents?: InsulinEvent[];
    startedAt?: number | null;
    alreadyStarted?: boolean;
    libreLinkUpSession?: LibreLinkUpSession;
  }) => {
    const t = Date.now();
    setNowMs(t);
    const targetModel = info.model ?? effectiveProfile.sensorModel;
    const inferredSession =
      info.importedPoints && info.importedPoints.length > 0
        ? inferSensorSessionFromPoints(info.importedPoints, SENSOR_SPECS[targetModel].wearDays, t)
        : null;

    const resolvedStartedAt =
      info.startedAt ??
      inferredSession?.startedAt ??
      effectiveProfile.sensorStartedAt ??
      t;
    const resolvedAlreadyStarted = Boolean(
      info.alreadyStarted ??
        inferredSession?.alreadyStarted ??
        (typeof info.initialMgDl === 'number'
          ? true
          : effectiveProfile.sensorAlreadyStarted)
    );

    if (info.libreLinkUpSession) {
      setLibreLinkUpSession(info.libreLinkUpSession);
    }

    updateProfile({
      sensorModel: targetModel,
      sensorStartedAt: resolvedStartedAt,
      sensorAlreadyStarted: resolvedAlreadyStarted,
      sensorSerial: info.serial ?? effectiveProfile.sensorSerial ?? null,
      liveFeedUrl: info.liveFeedUrl ?? effectiveProfile.liveFeedUrl ?? '',
    });

    if (info.importedPoints && info.importedPoints.length > 0) {
      setPoints(info.importedPoints);
      setNowMs(info.importedPoints[info.importedPoints.length - 1].timestamp);
    } else if (typeof info.initialMgDl === 'number') {
      const clamped = clampGlucose(info.initialMgDl);
      setPoints([{ timestamp: t, mgDl: clamped, source: 'nfc_manual' }]);
      setEvents((prev) => [
        {
          id: `init-${t}`,
          timestamp: t,
          type: 'nfc_scan',
          glucoseMgDl: clamped,
          note: `Inicio ${SENSOR_SPECS[targetModel].shortName}`,
        },
        ...prev,
      ]);
    }

    if (info.importedEvents && info.importedEvents.length > 0) {
      setEvents(info.importedEvents);
    }
    setAiPrediction(null);
    setAiError(null);
  };

  const handleUnlinkSensor = () => {
    setLibreLinkUpSession(null);
    updateProfile({
      sensorStartedAt: null,
      sensorAlreadyStarted: false,
      sensorSerial: null,
      liveFeedUrl: '',
    });
    setPoints([]);
    setEvents([]);
    try {
      localStorage.removeItem(POINTS_STORAGE_KEY);
      localStorage.removeItem(EVENTS_STORAGE_KEY);
    } catch {
      // Ignorar errores de almacenamiento
    }
    setAiPrediction(null);
    setAiError(null);
  };

  const handleImportData = (imported: {
    points: GlucosePoint[];
    events: InsulinEvent[];
    detectedSensor: LibreSensorModel | null;
  }) => {
    const targetModel = imported.detectedSensor ?? effectiveProfile.sensorModel;
    const latestTs =
      imported.points.length > 0
        ? imported.points[imported.points.length - 1].timestamp
        : Date.now();
    const session = inferSensorSessionFromPoints(
      imported.points,
      SENSOR_SPECS[targetModel].wearDays,
      Date.now()
    );
    setNowMs(latestTs);
    setPoints(imported.points);
    if (imported.events.length > 0) {
      setEvents(imported.events);
    }
    updateProfile({
      sensorModel: targetModel,
      sensorStartedAt: effectiveProfile.sensorStartedAt ?? session.startedAt ?? latestTs,
      sensorAlreadyStarted: Boolean(
        effectiveProfile.sensorAlreadyStarted || session.alreadyStarted || imported.points.length > 0
      ),
      sensorSerial: effectiveProfile.sensorSerial ?? 'LibreView / Archivo',
    });
    setAiPrediction(null);
  };

  const handleManualScan = (mgDl: number) => {
    const t = Date.now();
    const clamped = clampGlucose(mgDl);
    setNowMs(t);
    updateProfile({
      sensorStartedAt: effectiveProfile.sensorStartedAt ?? t,
      sensorAlreadyStarted: true,
      sensorSerial: effectiveProfile.sensorSerial ?? sensorSpec.shortName,
    });
    setPoints((prev) => [
      ...prev,
      {
        timestamp: t,
        mgDl: clamped,
        source: 'nfc_manual',
      },
    ]);
    setEvents((prev) => [
      {
        id: `nfc-${t}`,
        timestamp: t,
        type: 'nfc_scan',
        glucoseMgDl: clamped,
        note: `Escaneo ${sensorSpec.shortName}`,
      },
      ...prev,
    ]);
    if (
      effectiveProfile.sensorModel !== 'libre1' &&
      typeof navigator !== 'undefined' &&
      'vibrate' in navigator &&
      ((effectiveProfile.alarms.lowEnabled && clamped <= effectiveProfile.alarms.lowThresholdMgDl) ||
        (effectiveProfile.alarms.highEnabled && clamped >= effectiveProfile.alarms.highThresholdMgDl))
    ) {
      navigator.vibrate([220, 120, 220]);
    }
    setAiPrediction(null);
  };

  return (
    <div className="min-h-screen bg-zinc-50 pb-20 text-zinc-900 md:pb-0 dark:bg-[#050708] dark:text-zinc-100">
      {/* Top Bar Contract: exactamente 3 zonas separadas por gap-8 */}
      <header className="border-b border-zinc-200 bg-white dark:border-emerald-950/80 dark:bg-[#080b0a]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('inicio')}
            className="font-display text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-emerald-400"
          >
            GlucoPredict
          </button>

          <nav
            aria-label="Menú de secciones"
            className="hidden items-center gap-6 text-sm font-medium md:flex"
          >
            {visibleMenuTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`min-h-[38px] border-b-2 px-1 py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'border-emerald-600 font-semibold text-emerald-700 dark:border-emerald-400 dark:text-emerald-400'
                      : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-emerald-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setIsInstallOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{isInstalled ? 'Guía APK' : 'App móvil / APK'}</span>
          </button>
        </div>
      </header>

      {/* Barra rápida de sensor, unidad y tema */}
      <div className="border-b border-zinc-200 bg-white/90 dark:border-emerald-950/60 dark:bg-[#070a09]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Sensor:</span>
              <div className="flex items-center gap-1 border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-[#050708]">
                {(['libre3', 'libre2', 'libre1'] as LibreSensorModel[]).map((model) => {
                  const active = effectiveProfile.sensorModel === model;
                  return (
                    <button
                      key={model}
                      type="button"
                      onClick={() => handleSelectSensor(model)}
                      className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      {SENSOR_SPECS[model].shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Unidad:</span>
              <div className="flex items-center gap-1 border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-[#050708]">
                {(['mg/dL', 'mmol/L'] as GlucoseUnit[]).map((u) => {
                  const active = effectiveProfile.unit === u;
                  return (
                    <button
                      key={u}
                      type="button"
                      onClick={() => updateProfile({ unit: u })}
                      className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      {u}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSensorActive && (
              <button
                type="button"
                onClick={handleUnlinkSensor}
                className="min-h-[34px] border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 whitespace-nowrap shrink-0 transition-colors hover:border-rose-500 hover:text-rose-600 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-300 dark:hover:text-rose-400"
              >
                Desvincular sensor
              </button>
            )}
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo negro y verde'}
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-emerald-400 dark:hover:border-emerald-600"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Aviso sin conexión */}
      {!isOnline && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Sin internet: tus cálculos manuales y la gráfica local siguen funcionando.
          </span>
        </div>
      )}

      {/* Contenido por apartado elegido */}
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {/* APARTADO 1: Monitor LibreLink (espera detección real de sensor antes de iniciar) */}
        {activeTab === 'inicio' && (
          <div className="space-y-5">
            {!isSensorActive ? (
              <SensorActivationGate
                sensorModel={effectiveProfile.sensorModel}
                unit={effectiveProfile.unit}
                savedLiveFeedUrl={effectiveProfile.liveFeedUrl}
                onSelectSensor={handleSelectSensor}
                onSensorDetected={handleSensorDetected}
                onOpenImport={() => setIsImportOpen(true)}
                onOpenAssistant={() => setActiveTab('asistente')}
              />
            ) : !hasReadings || currentGlucose === null ? (
              <section className="border border-emerald-500/40 bg-white p-5 sm:p-6 dark:border-emerald-900/80 dark:bg-[#0b100e]">
                {(() => {
                  const wear = getSensorWearStatus(
                    effectiveProfile.sensorStartedAt,
                    sensorSpec.wearDays,
                    Date.now(),
                    Boolean(effectiveProfile.sensorAlreadyStarted)
                  );
                  const remainingText = formatRemainingSensorDays(wear);
                  return (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-emerald-950/70">
                        <div>
                          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            {sensorSpec.name}
                            {effectiveProfile.sensorSerial ? ` · ${effectiveProfile.sensorSerial}` : ''}
                          </p>
                          <h2 className="mt-1 text-xl font-bold text-zinc-900 dark:text-zinc-100">
                            {wear.isWarmingUp
                              ? `Sensor en calentamiento (${wear.warmupMinutesLeft} min restantes)`
                              : `${remainingText} al sensor`}
                          </h2>
                          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                            El navegador solo pudo leer el número de serie del parche (Abbott cifra la glucosa en el chip). Conecta <strong>LibreLinkUp</strong> abajo para ver cuánta glucosa tienes y sus horas exactas automáticamente, o escribe el valor que marca ahora mismo.
                          </p>
                        </div>
                        <div className="border border-emerald-500/40 bg-emerald-50/70 px-4 py-2.5 text-right dark:bg-emerald-950/40">
                          <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                            Tiempo restante
                          </span>
                          <span className="font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                            {formatCompactRemainingTime(wear)}
                          </span>
                        </div>
                      </div>

                      {/* Ajuste directo de horas / días reales del sensor */}
                      <div className="border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#070a09]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            ¿El tiempo del sensor no coincide? Ajusta días y horas exactas:
                          </span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setInlineTimeMode('elapsed')}
                              className={`min-h-[32px] px-2.5 py-1 text-[11px] font-semibold ${
                                inlineTimeMode === 'elapsed'
                                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                                  : 'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-300'
                              }`}
                            >
                              Lleva puesto
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineTimeMode('remaining')}
                              className={`min-h-[32px] px-2.5 py-1 text-[11px] font-semibold ${
                                inlineTimeMode === 'remaining'
                                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                                  : 'border border-zinc-300 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-300'
                              }`}
                            >
                              Le quedan
                            </button>
                          </div>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                            <span>Días:</span>
                            <input
                              type="number"
                              min={0}
                              max={sensorSpec.wearDays}
                              value={inlineDays}
                              onChange={(e) =>
                                setInlineDays(
                                  Math.max(0, Math.min(sensorSpec.wearDays, Number(e.target.value) || 0))
                                )
                              }
                              className="min-h-[38px] w-16 border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                            <span>Horas:</span>
                            <input
                              type="number"
                              min={0}
                              max={23}
                              value={inlineHours}
                              onChange={(e) =>
                                setInlineHours(Math.max(0, Math.min(23, Number(e.target.value) || 0)))
                              }
                              className="min-h-[38px] w-16 border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const now = Date.now();
                              const newStart = computeSensorStartedAtFromInput(
                                inlineTimeMode,
                                inlineDays,
                                inlineHours,
                                sensorSpec.wearDays,
                                now
                              );
                              if (effectiveProfile.sensorSerial) {
                                saveKnownSensor({
                                  serial: effectiveProfile.sensorSerial,
                                  model: effectiveProfile.sensorModel,
                                  startedAt: newStart,
                                  alreadyStarted: true,
                                  lastSeenAt: now,
                                });
                              }
                              updateProfile({
                                sensorStartedAt: newStart,
                                sensorAlreadyStarted: true,
                              });
                            }}
                            className="min-h-[38px] bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                          >
                            Aplicar tiempo
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {/* Escribir glucosa actual */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const rawNum = Number(quickGlucoseInput.replace(',', '.'));
                            const mgDl = toMgDl(rawNum, effectiveProfile.unit);
                            if (!quickGlucoseInput.trim() || Number.isNaN(mgDl) || mgDl < 35 || mgDl > 500) {
                              return;
                            }
                            handleManualScan(mgDl);
                            setQuickGlucoseInput('');
                          }}
                          className="space-y-3 border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#070a09]"
                        >
                          <label
                            htmlFor="quick-sensor-glucose"
                            className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                          >
                            Opción A: Escribir glucosa actual de tu sensor ({effectiveProfile.unit})
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <input
                              id="quick-sensor-glucose"
                              type="number"
                              step={effectiveProfile.unit === 'mmol/L' ? 0.1 : 1}
                              min={effectiveProfile.unit === 'mmol/L' ? 2.0 : 35}
                              max={effectiveProfile.unit === 'mmol/L' ? 28.0 : 500}
                              value={quickGlucoseInput}
                              onChange={(e) => setQuickGlucoseInput(e.target.value)}
                              placeholder={effectiveProfile.unit === 'mmol/L' ? 'Ej. 6.8' : 'Ej. 124'}
                              className="min-h-[42px] min-w-[140px] flex-1 border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                            />
                            <button
                              type="submit"
                              className="min-h-[42px] bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                            >
                              Mostrar glucosa ahora
                            </button>
                          </div>
                        </form>

                        {/* Conectar LibreLinkUp automático */}
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setInlineLluError(null);
                            if (!inlineLluEmail.trim() || !inlineLluPassword) {
                              setInlineLluError('Introduce correo y contraseña de LibreLinkUp.');
                              return;
                            }
                            setIsInlineLluLoading(true);
                            try {
                              const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
                              const resp = await fetch(`${apiBase}/api/librelinkup/sync`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  email: inlineLluEmail.trim(),
                                  password: inlineLluPassword,
                                  region: inlineLluRegion,
                                }),
                              });
                              const data = await resp.json();
                              if (!resp.ok) {
                                setInlinePendingLluInvite(Boolean(data.pendingInvite));
                                setInlineLluError(data.error || 'No se pudo conectar con LibreLinkUp.');
                                return;
                              }
                              setInlinePendingLluInvite(false);
                              setInlineLluPassword('');
                              handleSensorDetected({
                                model: data.sensorModel,
                                serial: data.sensorSerial || effectiveProfile.sensorSerial || 'LibreLinkUp',
                                importedPoints: Array.isArray(data.points) ? data.points : [],
                                startedAt: typeof data.sensorStartedAt === 'number' ? data.sensorStartedAt : null,
                                alreadyStarted: true,
                                libreLinkUpSession: data.session as LibreLinkUpSession,
                              });
                            } catch {
                              setInlineLluError('Error de conexión con LibreLinkUp.');
                            } finally {
                              setIsInlineLluLoading(false);
                            }
                          }}
                          className="space-y-2 border border-emerald-500/40 bg-emerald-50/40 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/20"
                        >
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Opción B: Conectar Abbott LibreLinkUp (glucosa + horas automáticas)
                          </p>
                          {inlineLluError && (
                            <p className="text-xs text-amber-800 dark:text-amber-300">{inlineLluError}</p>
                          )}
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              value={inlineLluEmail}
                              onChange={(e) => {
                                setInlineLluEmail(e.target.value);
                                setInlinePendingLluInvite(false);
                              }}
                              placeholder="Correo LibreLinkUp"
                              className="min-h-[38px] border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                            />
                            <div className="relative flex items-center">
                              <input
                                type={showInlineLluPassword ? 'text' : 'password'}
                                value={inlineLluPassword}
                                onChange={(e) => setInlineLluPassword(e.target.value)}
                                placeholder="Contraseña"
                                className="min-h-[38px] w-full border border-zinc-300 bg-white py-1.5 pr-9 pl-2.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-100"
                              />
                              <button
                                type="button"
                                onClick={() => setShowInlineLluPassword((prev) => !prev)}
                                aria-label={showInlineLluPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                                className="absolute right-1 inline-flex min-h-[32px] min-w-[32px] items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-emerald-400"
                              >
                                {showInlineLluPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                            </div>
                          </div>
                          <select
                            value={inlineLluRegion}
                            onChange={(e) => setInlineLluRegion(e.target.value)}
                            aria-label="Región de LibreLinkUp"
                            className="min-h-[36px] w-full border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-[#0b100e] dark:text-zinc-200"
                          >
                            <option value="auto">Región: Automática (recomendado)</option>
                            <option value="eu">Europa (eu)</option>
                            <option value="eu2">Europa 2 (eu2)</option>
                            <option value="la">Latinoamérica (la)</option>
                            <option value="us">Estados Unidos (us)</option>
                            <option value="ca">Canadá (ca)</option>
                            <option value="ap">Asia-Pacífico (ap)</option>
                            <option value="au">Australia (au)</option>
                          </select>
                          <button
                            type="submit"
                            disabled={isInlineLluLoading}
                            className="min-h-[40px] w-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                          >
                            {isInlineLluLoading ? 'Sincronizando...' : 'Sincronizar LibreLinkUp ahora'}
                          </button>
                          {inlinePendingLluInvite && (
                            <button
                              type="button"
                              disabled={isInlineLluLoading}
                              onClick={async () => {
                                setInlineLluError(null);
                                setIsInlineLluLoading(true);
                                try {
                                  const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
                                  const resp = await fetch(`${apiBase}/api/librelinkup/sync`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      email: inlineLluEmail.trim(),
                                      password: inlineLluPassword,
                                      region: inlineLluRegion,
                                      acceptPendingInvite: true,
                                    }),
                                  });
                                  const data = await resp.json();
                                  if (!resp.ok) {
                                    setInlineLluError(data.error || 'No se pudo aceptar la invitación.');
                                    return;
                                  }
                                  setInlinePendingLluInvite(false);
                                  setInlineLluPassword('');
                                  handleSensorDetected({
                                    model: data.sensorModel,
                                    serial: data.sensorSerial || effectiveProfile.sensorSerial || 'LibreLinkUp',
                                    importedPoints: Array.isArray(data.points) ? data.points : [],
                                    startedAt: typeof data.sensorStartedAt === 'number' ? data.sensorStartedAt : null,
                                    alreadyStarted: true,
                                    libreLinkUpSession: data.session as LibreLinkUpSession,
                                  });
                                } catch {
                                  setInlineLluError('Error al aceptar la invitación.');
                                } finally {
                                  setIsInlineLluLoading(false);
                                }
                              }}
                              className="min-h-[38px] w-full border border-emerald-600 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-400 dark:bg-[#0b100e] dark:text-emerald-300"
                            >
                              Aceptar invitación pendiente y conectar
                            </button>
                          )}
                        </form>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setIsImportOpen(true)}
                          className="min-h-[40px] border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200"
                        >
                          Importar LibreView CSV / JSON
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </section>
            ) : (
              <>
                <LibreLinkHeroCard
                  currentGlucose={currentGlucose}
                  trend={trend}
                  sensorModel={effectiveProfile.sensorModel}
                  sensorStartedAt={effectiveProfile.sensorStartedAt}
                  sensorAlreadyStarted={Boolean(effectiveProfile.sensorAlreadyStarted || hasReadings)}
                  alarms={effectiveProfile.alarms}
                  unit={effectiveProfile.unit}
                  bolusBreakdown={bolusBreakdown}
                  activeIob={activeIob}
                  tirPercent={cgmStats.tir}
                  avgGlucose={cgmStats.avg}
                  projectedRange={projectedRange}
                  basalDose={effectiveProfile.basalDose}
                  icr={effectiveProfile.icr}
                  onOpenImport={() => setIsImportOpen(true)}
                  onSimulateScan={() => setIsImportOpen(true)}
                  onOpenSensorHub={() => setActiveTab('sensores')}
                  onOpenProfileSettings={() => setActiveTab('datos')}
                />

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Gráfica FreeStyle 24h y Predicción IA (+4h)
                    </h2>
                    <button
                      type="button"
                      onClick={handleRunAiPrediction}
                      disabled={isLoadingAi}
                      className="inline-flex min-h-[38px] items-center gap-1.5 bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                    >
                      <span>{isLoadingAi ? 'Calculando IA...' : 'Predecir curva con IA (+4h)'}</span>
                    </button>
                  </div>

                  {aiError && (
                    <p className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                      {aiError}
                    </p>
                  )}

                  <GlucoseChart
                    points={sortedPoints}
                    events={events}
                    baselineCurve={baselineCurve}
                    aiPrediction={aiPrediction}
                    nowMs={nowMs}
                    sensorModel={effectiveProfile.sensorModel}
                    unit={effectiveProfile.unit}
                    targetGlucose={effectiveProfile.targetGlucose}
                    isLoadingAi={isLoadingAi}
                  />
                </div>

                <section aria-label="Elige un apartado">
                  <div className="mb-3 flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      ¿Qué quieres hacer ahora?
                    </h2>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      Elige cualquier apartado del menú
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => setActiveTab('datos')}
                      className="flex min-h-[96px] flex-col justify-between border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-emerald-500 dark:border-emerald-950/80 dark:bg-[#0b100e] dark:hover:border-emerald-400"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Mis Datos Corporales
                        </span>
                        <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {profile.age} años · {profile.weightKg} kg · {profile.heightCm} cm · Basal{' '}
                        {effectiveProfile.basalDose} U
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('calculadora')}
                      className="flex min-h-[96px] flex-col justify-between border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-emerald-500 dark:border-emerald-950/80 dark:bg-[#0b100e] dark:hover:border-emerald-400"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Curva +4h y Dosis
                        </span>
                        <Calculator className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Calcular bolo ({bolusBreakdown.recommendedBolus.toFixed(1)} U) · Previsión{' '}
                        {formatGlucose(projectedRange.minVal, effectiveProfile.unit)}–
                        {formatGlucose(projectedRange.maxVal, effectiveProfile.unit)}{' '}
                        {effectiveProfile.unit}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('asistente')}
                      className="flex min-h-[96px] flex-col justify-between border border-emerald-500/40 bg-emerald-50/40 p-4 text-left transition-colors hover:border-emerald-500 dark:border-emerald-500/40 dark:bg-emerald-950/25 dark:hover:border-emerald-400"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                          Asistente IA Diabetes
                        </span>
                        <Bot className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                        Pregunta dudas sobre comidas, ejercicio, bajones, cetonas o FreeStyle Libre
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('sensores')}
                      className="flex min-h-[96px] flex-col justify-between border border-zinc-200 bg-white p-4 text-left transition-colors hover:border-emerald-500 dark:border-emerald-950/80 dark:bg-[#0b100e] dark:hover:border-emerald-400"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          Sensores y Diario
                        </span>
                        <Cpu className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {sensorSpec.name} · {events.length} apuntes recientes
                      </p>
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {/* APARTADO 2: Edad, Peso, Altura, Basal y RIC manual */}
        {activeTab === 'datos' && isSensorActive && (
          <BodyProfilePanel
            profile={effectiveProfile}
            onUpdateProfile={updateProfile}
          />
        )}

        {/* APARTADO 3: Calculadora de Comida, Gráfica +4h y Auditoría Basal */}
        {activeTab === 'calculadora' &&
          isSensorActive &&
          (!hasReadings ? (
            <section className="border border-emerald-500/40 bg-white p-6 dark:border-emerald-900/80 dark:bg-[#0b100e]">
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Esperando lectura del sensor FreeStyle Libre
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Para no calcular dosis rápidas ni curvas +4h sobre cifras inventadas, primero detecta tu sensor por NFC/Bluetooth, conecta Juggluco/Nightscout, importa LibreView o registra tu primera lectura real.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('inicio')}
                  className="min-h-[42px] bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                >
                  Ir a detectar sensor
                </button>
                <button
                  type="button"
                  onClick={() => setIsImportOpen(true)}
                  className="min-h-[42px] border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200"
                >
                  Importar LibreView / Añadir lectura
                </button>
              </div>
            </section>
          ) : (
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
              <div className="w-full lg:w-[370px] lg:shrink-0">
                <ControlSidebar
                  profile={effectiveProfile}
                  onUpdateProfile={updateProfile}
                  scenario={scenario}
                  onUpdateScenario={updateScenario}
                  bolusBreakdown={bolusBreakdown}
                  onRunAiPrediction={handleRunAiPrediction}
                  isLoadingAi={isLoadingAi}
                  onCommitBolusAndMeal={handleCommitBolusAndMeal}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-5">
                <GlucoseChart
                  points={sortedPoints}
                  events={events}
                  baselineCurve={baselineCurve}
                  aiPrediction={aiPrediction}
                  nowMs={nowMs}
                  sensorModel={effectiveProfile.sensorModel}
                  unit={effectiveProfile.unit}
                  targetGlucose={effectiveProfile.targetGlucose}
                  isLoadingAi={isLoadingAi}
                />

                <BasalAuditPanel
                  basalAssessment={basalAssessment}
                  bolusBreakdown={bolusBreakdown}
                  profile={effectiveProfile}
                  aiPrediction={aiPrediction}
                  aiError={aiError}
                  onApplyBasalDose={(newDose) => updateProfile({ basalDose: newDose })}
                />
              </div>
            </div>
          ))}

        {/* APARTADO 4: Asistente de IA sobre Diabetes (montado siempre para conservar el chat) */}
        <div className={activeTab === 'asistente' ? 'block' : 'hidden'}>
          <DiabetesAssistantPanel
            profile={effectiveProfile}
            currentGlucose={currentGlucose}
            trend={trend}
            activeIob={activeIob}
            activeCob={activeCob}
            isOnline={isOnline}
          />
        </div>

        {/* APARTADO 5: Sensores FreeStyle Libre estilo Abbott + Informes + Diario */}
        {activeTab === 'sensores' && isSensorActive && (
          <SensorCompatibilitySection
            activeSensor={effectiveProfile.sensorModel}
            sensorStartedAt={effectiveProfile.sensorStartedAt}
            sensorAlreadyStarted={effectiveProfile.sensorAlreadyStarted}
            sensorSerial={effectiveProfile.sensorSerial}
            alarms={effectiveProfile.alarms}
            unit={effectiveProfile.unit}
            points={sortedPoints}
            events={events}
            onSelectSensor={handleSelectSensor}
            onUpdateSensorStatus={(patch) => updateProfile(patch)}
            onUnlinkSensor={handleUnlinkSensor}
            onUpdateAlarms={(patch) =>
              updateProfile({ alarms: { ...effectiveProfile.alarms, ...patch } })
            }
            onOpenImport={() => setIsImportOpen(true)}
            onDeleteEvent={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
            onQuickLogEvent={(ev) => {
              const t = Date.now();
              setNowMs(t);
              setEvents((prev) => [{ ...ev, id: `log-${t}` }, ...prev]);
              setAiPrediction(null);
            }}
          />
        )}
      </main>

      <footer className="mt-8 border-t border-zinc-200 bg-white dark:border-emerald-950/80 dark:bg-[#080b0a]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-zinc-500 sm:px-6 dark:text-zinc-400">
          <p>
            GlucoPredict · Compatible con FreeStyle Libre 1, 2, 2 Plus, 3 y 3 Plus · LibreView CSV, Juggluco, xDrip+ y Nightscout.
          </p>
          <p>
            Aviso: las dosis, respuestas del asistente y predicciones con IA son orientativas; consulta siempre con tu endocrinólogo.
          </p>
        </div>
      </footer>

      {/* Barra inferior móvil: solo Monitor + IA Chat hasta detectar sensor */}
      <nav
        aria-label="Menú rápido móvil"
        className={`fixed bottom-0 left-0 right-0 z-40 grid min-h-[56px] ${
          isSensorActive ? 'grid-cols-5' : 'grid-cols-2'
        } border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden dark:border-emerald-950/80 dark:bg-[#080b0a]/95`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('inicio')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'inicio'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Activity className="h-4 w-4" />
          <span>{isSensorActive ? 'Monitor' : 'Sensor'}</span>
        </button>
        {isSensorActive && (
          <button
            type="button"
            onClick={() => setActiveTab('datos')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              activeTab === 'datos'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            <span>Datos</span>
          </button>
        )}
        {isSensorActive && (
          <button
            type="button"
            onClick={() => setActiveTab('calculadora')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              activeTab === 'calculadora'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Calculator className="h-4 w-4" />
            <span>Curva</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('asistente')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'asistente'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Bot className="h-4 w-4" />
          <span>IA Chat</span>
        </button>
        {isSensorActive && (
          <button
            type="button"
            onClick={() => setActiveTab('sensores')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              activeTab === 'sensores'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Cpu className="h-4 w-4" />
            <span>Sensores</span>
          </button>
        )}
      </nav>

      <LibreViewModal
        isOpen={isImportOpen}
        unit={effectiveProfile.unit}
        onClose={() => setIsImportOpen(false)}
        onImportData={handleImportData}
        onAddManualScan={handleManualScan}
      />

      <InstallAppModal isOpen={isInstallOpen} onClose={() => setIsInstallOpen(false)} />
    </div>
  );
}
