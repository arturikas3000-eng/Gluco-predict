import React, { useCallback, useEffect, useState } from 'react';
import {
  Bluetooth,
  Bot,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Link2,
  Nfc,
  Radio,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  GlucosePoint,
  GlucoseUnit,
  InsulinEvent,
  LibreLinkUpSession,
  LibreSensorModel,
} from '../types/diabetes';
import {
  computeSensorStartedAtFromInput,
  formatRemainingSensorDays,
  getKnownSensor,
  getSensorWearStatus,
  inferSensorSessionFromPoints,
  parseBleGlucoseMeasurement,
  parseExternalGlucoseData,
  parseNdefRecordsForGlucose,
  saveKnownSensor,
  SENSOR_SPECS,
  toMgDl,
} from '../utils/pkEngine';

export interface DetectedSensorPayload {
  model?: LibreSensorModel;
  serial?: string;
  initialMgDl?: number;
  liveFeedUrl?: string;
  importedPoints?: GlucosePoint[];
  importedEvents?: InsulinEvent[];
  startedAt?: number | null;
  alreadyStarted?: boolean;
  libreLinkUpSession?: LibreLinkUpSession;
}

interface SensorActivationGateProps {
  sensorModel: LibreSensorModel;
  unit: GlucoseUnit;
  savedLiveFeedUrl?: string;
  onSelectSensor: (model: LibreSensorModel) => void;
  onSensorDetected: (info: DetectedSensorPayload) => void;
  onOpenImport: () => void;
  onOpenAssistant: () => void;
}

interface PendingPhysicalSensor {
  model: LibreSensorModel;
  serial: string;
  source: 'nfc' | 'ble';
  initialMgDl?: number;
}

interface BleCharacteristicLike {
  value?: DataView;
  readValue?: () => Promise<DataView>;
  startNotifications?: () => Promise<unknown>;
  stopNotifications?: () => Promise<unknown>;
  writeValue?: (data: BufferSource) => Promise<void>;
  addEventListener?: (type: string, listener: (ev: { target?: BleCharacteristicLike }) => void) => void;
  removeEventListener?: (type: string, listener: (ev: { target?: BleCharacteristicLike }) => void) => void;
}

interface PairedBleDevice {
  id?: string;
  name?: string;
  gatt?: {
    connected?: boolean;
    connect: () => Promise<{
      getPrimaryService: (service: number) => Promise<{
        getCharacteristic: (char: number) => Promise<BleCharacteristicLike>;
      }>;
    }>;
  };
}

interface NdefReadingEventLike {
  serialNumber?: string;
  message?: {
    records?: ReadonlyArray<{ recordType?: string; data?: DataView; encoding?: string }>;
  };
}

export const SensorActivationGate: React.FC<SensorActivationGateProps> = ({
  sensorModel,
  unit,
  savedLiveFeedUrl,
  onSelectSensor,
  onSensorDetected,
  onOpenImport,
  onOpenAssistant,
}) => {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCheckingAuto, setIsCheckingAuto] = useState(false);
  const [isScanningNfc, setIsScanningNfc] = useState(false);
  const [isScanningBle, setIsScanningBle] = useState(false);
  const [isFetchingFeed, setIsFetchingFeed] = useState(false);
  const [isConnectingLlu, setIsConnectingLlu] = useState(false);
  const [lluEmail, setLluEmail] = useState('');
  const [lluPassword, setLluPassword] = useState('');
  const [lluRegion, setLluRegion] = useState('auto');
  const [showLluPassword, setShowLluPassword] = useState(false);
  const [hasPendingLluInvite, setHasPendingLluInvite] = useState(false);
  const [liveUrl, setLiveUrl] = useState(
    savedLiveFeedUrl?.trim() || 'http://127.0.0.1:17580/sgv.json'
  );
  const [pairedBleName, setPairedBleName] = useState<string | null>(null);
  const [pendingPhysical, setPendingPhysical] = useState<PendingPhysicalSensor | null>(null);
  const [timeInputMode, setTimeInputMode] = useState<'elapsed' | 'remaining'>('elapsed');
  const [inputDays, setInputDays] = useState<number>(0);
  const [inputHours, setInputHours] = useState<number>(2);
  const [inlineGlucose, setInlineGlucose] = useState<string>('');

  const spec = SENSOR_SPECS[sensorModel];

  const activateFromSerialOrConfirm = useCallback(
    (
      model: LibreSensorModel,
      serial: string,
      source: 'nfc' | 'ble',
      initialMgDl?: number,
      ndefDaysRemaining?: number
    ) => {
      const wearDays = SENSOR_SPECS[model].wearDays;
      const now = Date.now();
      const known = getKnownSensor(serial, wearDays);

      if (typeof initialMgDl === 'number') {
        const startedAt = known
          ? known.startedAt
          : typeof ndefDaysRemaining === 'number'
            ? now - Math.max(2 * 3600000, (wearDays - ndefDaysRemaining) * 24 * 3600000)
            : now - 2 * 3600000;
        const wear = getSensorWearStatus(startedAt, wearDays, now, true);
        saveKnownSensor({
          serial,
          model,
          startedAt,
          alreadyStarted: true,
          lastSeenAt: now,
        });
        setStatusMsg(
          `Sensor detectado con lectura directa (${serial} · ${formatRemainingSensorDays(wear)}).`
        );
        onSensorDetected({
          model,
          serial,
          initialMgDl,
          startedAt,
          alreadyStarted: true,
        });
        return;
      }

      if (known) {
        const wear = getSensorWearStatus(known.startedAt, wearDays, now, known.alreadyStarted);
        if (!wear.isExpired) {
          setTimeInputMode('elapsed');
          setInputDays(Math.floor(wear.hoursElapsedTotal / 24));
          setInputHours(wear.hoursElapsedTotal % 24);
          setPendingPhysical({ model, serial, source });
          setInlineGlucose('');
          setStatusMsg(
            `Sensor físico detectado (${serial}). El navegador solo lee el código del chip; escribe tu glucosa actual o conecta LibreLinkUp / Juggluco abajo para mostrarla automáticamente.`
          );
          return;
        }
      }

      if (typeof ndefDaysRemaining === 'number') {
        setTimeInputMode('remaining');
        setInputDays(Math.max(0, Math.min(wearDays, ndefDaysRemaining)));
        setInputHours(0);
      } else {
        setTimeInputMode('elapsed');
        setInputDays(0);
        setInputHours(2);
      }
      setPendingPhysical({ model, serial, source, initialMgDl });
      setInlineGlucose('');
      setStatusMsg(
        `Chip FreeStyle detectado (${serial}). Chrome Web NFC no tiene acceso a la memoria cifrada de glucosa de Abbott: indica el tiempo del sensor y tu glucosa actual (o conecta LibreLinkUp abajo para leerla automático).`
      );
    },
    [onSensorDetected]
  );

  const tryReadBleGlucose = async (device: PairedBleDevice): Promise<number | undefined> => {
    try {
      if (!device.gatt) return undefined;
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(0x1808);
      const measChar = await service.getCharacteristic(0x2a18);

      if (measChar.startNotifications && measChar.addEventListener) {
        const reading = await new Promise<number | undefined>((resolve) => {
          let settled = false;
          const finish = (val?: number) => {
            if (settled) return;
            settled = true;
            measChar.removeEventListener?.('characteristicvaluechanged', onChange);
            void measChar.stopNotifications?.();
            resolve(val);
          };
          const onChange = (ev: { target?: BleCharacteristicLike }) => {
            const dv = ev.target?.value;
            if (!dv) return;
            const mg = parseBleGlucoseMeasurement(dv);
            if (mg !== null) finish(mg);
          };
          const timer = window.setTimeout(() => finish(undefined), 1800);
          measChar.addEventListener?.('characteristicvaluechanged', (ev) => {
            window.clearTimeout(timer);
            onChange(ev);
          });
          void (async () => {
            try {
              await measChar.startNotifications?.();
              try {
                const racp = await service.getCharacteristic(0x2a52);
                await racp.writeValue?.(new Uint8Array([0x01, 0x06]));
              } catch {
                // RACP opcional
              }
            } catch {
              window.clearTimeout(timer);
              finish(undefined);
            }
          })();
        });
        if (typeof reading === 'number') return reading;
      }

      if (measChar.readValue) {
        const dv = await measChar.readValue();
        const mg = parseBleGlucoseMeasurement(dv);
        return mg ?? undefined;
      }
    } catch {
      // Libre 2/3 usa cifrado propietario de Abbott en BLE
    }
    return undefined;
  };

  const probeLiveFeed = useCallback(
    async (url: string, silent: boolean): Promise<boolean> => {
      const trimmed = url.trim();
      if (!trimmed) return false;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1600);
      try {
        const resp = await fetch(trimmed, { signal: controller.signal });
        if (!resp.ok) {
          if (!silent) throw new Error(`HTTP ${resp.status}`);
          return false;
        }
        const text = await resp.text();
        const parsed = parseExternalGlucoseData(text);
        if (parsed.points.length === 0) {
          if (!silent) throw new Error('Sin lecturas válidas');
          return false;
        }
        const model = parsed.detectedSensor ?? sensorModel;
        const session = inferSensorSessionFromPoints(parsed.points, SENSOR_SPECS[model].wearDays);
        setStatusMsg('Lecturas reales recibidas automáticamente desde tu enlace en vivo.');
        onSensorDetected({
          model,
          serial: 'Enlace en vivo',
          liveFeedUrl: trimmed,
          importedPoints: parsed.points,
          importedEvents: parsed.events,
          startedAt: session.startedAt ?? Date.now(),
          alreadyStarted: session.alreadyStarted,
        });
        return true;
      } catch {
        if (!silent) {
          setErrorMsg(
            'No se pudo conectar con esa URL desde este navegador (comprueba que Juggluco/Nightscout tenga el servidor web activado o usa LibreLinkUp).'
          );
        }
        return false;
      } finally {
        window.clearTimeout(timer);
      }
    },
    [onSensorDetected, sensorModel]
  );

  const runAutoDetection = useCallback(
    async (silent: boolean) => {
      setIsCheckingAuto(true);
      if (!silent) {
        setErrorMsg(null);
        setStatusMsg('Buscando transmisión local de Juggluco / xDrip+ o sensor Bluetooth...');
      }

      try {
        const candidates = Array.from(
          new Set(
            [
              savedLiveFeedUrl?.trim(),
              'http://127.0.0.1:17580/sgv.json',
              'http://127.0.0.1:17580/pebble',
              'http://127.0.0.1:17581/sgv.json',
            ].filter((u): u is string => Boolean(u))
          )
        );
        for (const candidate of candidates) {
          const ok = await probeLiveFeed(candidate, true);
          if (ok) return;
        }

        const nav = navigator as Navigator & {
          bluetooth?: {
            getDevices?: () => Promise<PairedBleDevice[]>;
          };
        };

        if (nav.bluetooth?.getDevices) {
          try {
            const paired = await nav.bluetooth.getDevices();
            const libreDev = paired.find((d) => {
              const name = (d.name ?? '').toLowerCase();
              return (
                name.includes('freestyle') ||
                name.includes('abbott') ||
                name.includes('libre') ||
                name.includes('cgm')
              );
            });
            if (libreDev) {
              const label = libreDev.name || libreDev.id || 'Sensor BLE';
              setPairedBleName(label);
              const mg = await tryReadBleGlucose(libreDev);
              if (libreDev.gatt?.connected || typeof mg === 'number') {
                activateFromSerialOrConfirm(
                  sensorModel === 'libre1' ? 'libre2' : sensorModel,
                  label,
                  'ble',
                  mg
                );
                return;
              }
            }
          } catch {
            // Ignorar si getDevices no está permitido
          }
        }

        if (!silent) {
          setStatusMsg(
            'No hay transmisión local Juggluco/xDrip+ abierta. Para ver tu glucosa y horas exactas automáticamente, inicia sesión en LibreLinkUp abajo o acerca tu sensor por NFC.'
          );
        }
      } finally {
        setIsCheckingAuto(false);
      }
    },
    [activateFromSerialOrConfirm, probeLiveFeed, savedLiveFeedUrl, sensorModel]
  );

  useEffect(() => {
    void runAutoDetection(true);

    let aborted = false;
    const startPassiveNfcIfGranted = async () => {
      if (typeof window === 'undefined' || !('NDEFReader' in window) || !navigator.permissions) {
        return;
      }
      try {
        const perm = await navigator.permissions.query({ name: 'nfc' as PermissionName });
        if (perm.state !== 'granted' || aborted) return;
        // @ts-expect-error Web NFC API experimental en Chrome Android
        const ndef = new window.NDEFReader();
        await ndef.scan();
        if (aborted) return;
        setIsScanningNfc(true);
        ndef.addEventListener(
          'reading',
          (ev: NdefReadingEventLike) => {
            if (aborted) return;
            const serial = ev.serialNumber || `NFC-${Date.now().toString().slice(-6)}`;
            const parsedNdef = parseNdefRecordsForGlucose(ev.message?.records ?? []);
            setIsScanningNfc(false);
            activateFromSerialOrConfirm(
              sensorModel,
              serial,
              'nfc',
              parsedNdef.mgDl,
              parsedNdef.daysRemaining
            );
          },
          { once: true }
        );
      } catch {
        // Ignorar si el navegador bloquea NFC pasivo sin gesto previo
      }
    };

    void startPassiveNfcIfGranted();
    return () => {
      aborted = true;
    };
  }, [activateFromSerialOrConfirm, runAutoDetection, sensorModel]);

  const handleScanNfc = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (typeof window === 'undefined' || !('NDEFReader' in window)) {
      setErrorMsg(
        'Este navegador no tiene Web NFC activo (solo en Chrome para Android). Usa LibreLinkUp o Juggluco abajo para recibir tu glucosa automáticamente.'
      );
      return;
    }

    try {
      setIsScanningNfc(true);
      setStatusMsg('Acerca la parte trasera del teléfono al sensor FreeStyle Libre...');
      // @ts-expect-error Web NFC API experimental en Chrome Android
      const ndef = new window.NDEFReader();
      await ndef.scan();
      ndef.addEventListener(
        'reading',
        (ev: NdefReadingEventLike) => {
          const serial = ev.serialNumber || `NFC-${Date.now().toString().slice(-6)}`;
          const parsedNdef = parseNdefRecordsForGlucose(ev.message?.records ?? []);
          setIsScanningNfc(false);
          activateFromSerialOrConfirm(
            sensorModel,
            serial,
            'nfc',
            parsedNdef.mgDl,
            parsedNdef.daysRemaining
          );
        },
        { once: true }
      );
    } catch {
      setIsScanningNfc(false);
      setErrorMsg(
        'No se pudo iniciar la lectura NFC (permiso denegado o NFC desactivado en el móvil).'
      );
    }
  };

  const handleScanBluetooth = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: unknown) => Promise<PairedBleDevice>;
      };
    };

    if (!nav.bluetooth) {
      setErrorMsg(
        'Web Bluetooth no está disponible aquí. Conecta LibreLinkUp o Juggluco abajo para obtener tu glucosa y horas exactas.'
      );
      return;
    }

    try {
      setIsScanningBle(true);
      setStatusMsg('Buscando sensores / transmisores de glucosa por Bluetooth...');
      const device = await nav.bluetooth.requestDevice({
        filters: [
          { services: [0x1808] },
          { namePrefix: 'FreeStyle' },
          { namePrefix: 'ABBOTT' },
          { namePrefix: 'Libre' },
        ],
        optionalServices: [0x1808, 0x180a],
      });
      const mg = await tryReadBleGlucose(device);
      setIsScanningBle(false);
      const label = device.name || device.id || 'Sensor BLE';
      activateFromSerialOrConfirm(
        sensorModel === 'libre1' ? 'libre2' : sensorModel,
        label,
        'ble',
        mg
      );
    } catch (err: unknown) {
      setIsScanningBle(false);
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('cancel')) {
        setStatusMsg('Búsqueda Bluetooth cancelada.');
      } else {
        setErrorMsg(
          'No se detectó ningún sensor Bluetooth estándar abierto desde el navegador. Si usas FreeStyle Libre 2 o 3 en Android, conéctalo mediante LibreLinkUp o Juggluco abajo.'
        );
      }
    }
  };

  const connectLibreLinkUp = async (acceptPendingInvite = false) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!lluEmail.trim() || !lluPassword) {
      setErrorMsg('Introduce tu correo y contraseña de LibreLinkUp.');
      return;
    }
    setIsConnectingLlu(true);
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const resp = await fetch(`${apiBase}/api/librelinkup/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: lluEmail.trim(),
          password: lluPassword,
          region: lluRegion,
          acceptPendingInvite,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setHasPendingLluInvite(Boolean(data.pendingInvite));
        setErrorMsg(data.error || 'No se pudo conectar con LibreLinkUp.');
        return;
      }

      setHasPendingLluInvite(false);
      const detectedModel: LibreSensorModel =
        data.sensorModel === 'libre3' || data.sensorModel === 'libre2' || data.sensorModel === 'libre1'
          ? data.sensorModel
          : sensorModel;
      const importedPoints: GlucosePoint[] = Array.isArray(data.points) ? data.points : [];
      const fallbackStart =
        importedPoints.length > 0
          ? inferSensorSessionFromPoints(importedPoints, SENSOR_SPECS[detectedModel].wearDays).startedAt
          : null;

      setLluPassword('');
      onSensorDetected({
        model: detectedModel,
        serial: data.sensorSerial || 'LibreLinkUp',
        importedPoints,
        startedAt: typeof data.sensorStartedAt === 'number' ? data.sensorStartedAt : fallbackStart,
        alreadyStarted: true,
        libreLinkUpSession: data.session as LibreLinkUpSession,
      });
    } catch {
      setErrorMsg('Error de red al conectar con el servicio de LibreLinkUp.');
    } finally {
      setIsConnectingLlu(false);
    }
  };

  const handleConnectLibreLinkUp = async (e: React.FormEvent) => {
    e.preventDefault();
    await connectLibreLinkUp(false);
  };

  const handleConnectLiveFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsFetchingFeed(true);
    try {
      await probeLiveFeed(liveUrl, false);
    } finally {
      setIsFetchingFeed(false);
    }
  };

  const previewStartedAt = computeSensorStartedAtFromInput(
    timeInputMode,
    inputDays,
    inputHours,
    spec.wearDays
  );
  const previewWear = getSensorWearStatus(previewStartedAt, spec.wearDays, Date.now(), true);

  const handleConfirmPendingSensor = (alreadyStarted: boolean) => {
    if (!pendingPhysical) return;
    const now = Date.now();
    const startedAt = alreadyStarted
      ? computeSensorStartedAtFromInput(
          timeInputMode,
          inputDays,
          inputHours,
          SENSOR_SPECS[pendingPhysical.model].wearDays,
          now
        )
      : now;

    let initialMgDl = pendingPhysical.initialMgDl;
    if (inlineGlucose.trim()) {
      const parsed = Number(inlineGlucose.replace(',', '.'));
      const converted = toMgDl(parsed, unit);
      if (!Number.isNaN(converted) && converted >= 35 && converted <= 500) {
        initialMgDl = converted;
      }
    }

    saveKnownSensor({
      serial: pendingPhysical.serial,
      model: pendingPhysical.model,
      startedAt,
      alreadyStarted,
      lastSeenAt: now,
    });

    onSensorDetected({
      model: pendingPhysical.model,
      serial: pendingPhysical.serial,
      initialMgDl,
      startedAt,
      alreadyStarted,
    });
    setPendingPhysical(null);
  };

  return (
    <section
      aria-label="Esperando detección de sensor FreeStyle Libre"
      className="border border-emerald-500/40 bg-white p-5 sm:p-6 dark:border-emerald-900/80 dark:bg-[#0b100e]"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-emerald-950/70 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-emerald-500/40 bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
            <Radio className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Conecta tu sensor FreeStyle Libre
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Enlaza tu cuenta de <strong>LibreLinkUp</strong> o <strong>Juggluco / xDrip+</strong> para ver automáticamente cuánta glucosa tienes y el tiempo exacto restante de tu sensor, o detecta el parche por NFC/BLE.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['libre3', 'libre2', 'libre1'] as LibreSensorModel[]).map((model) => {
            const active = sensorModel === model;
            return (
              <button
                key={model}
                type="button"
                onClick={() => onSelectSensor(model)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                    : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-300'
                }`}
              >
                {SENSOR_SPECS[model].shortName}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void runAutoDetection(false)}
            disabled={isCheckingAuto}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-emerald-500/50 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCheckingAuto ? 'animate-spin' : ''}`} />
            <span>{isCheckingAuto ? 'Buscando...' : 'Detectar automáticamente'}</span>
          </button>
        </div>
      </div>

      {pairedBleName && !pendingPhysical && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-emerald-500/40 bg-emerald-50/60 px-3.5 py-2.5 text-xs dark:border-emerald-700/60 dark:bg-emerald-950/30">
          <span className="font-medium text-emerald-900 dark:text-emerald-200">
            Dispositivo Bluetooth previo encontrado ({pairedBleName}).
          </span>
        </div>
      )}

      {statusMsg && (
        <div className="mt-4 border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 flex items-start gap-2 border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Confirmación de tiempo exacto (días y horas) y glucosa al detectar chip NFC/BLE */}
      {pendingPhysical && (
        <div className="mt-4 border border-emerald-500 bg-emerald-50/70 p-4 dark:border-emerald-500/70 dark:bg-emerald-950/35">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="flex-1 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Chip físico detectado: {pendingPhysical.serial}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
                  Indica las horas/días reales de tu sensor y escribe tu glucosa actual si la ves en tu app oficial (o conecta LibreLinkUp abajo para leerla en automático).
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTimeInputMode('elapsed')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-semibold ${
                    timeInputMode === 'elapsed'
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                      : 'border border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-300'
                  }`}
                >
                  Tiempo que lleva puesto
                </button>
                <button
                  type="button"
                  onClick={() => setTimeInputMode('remaining')}
                  className={`min-h-[34px] px-3 py-1 text-xs font-semibold ${
                    timeInputMode === 'remaining'
                      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black'
                      : 'border border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-300'
                  }`}
                >
                  Tiempo que le queda
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="pending-days-input"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {timeInputMode === 'elapsed' ? 'Días puesto (0–14)' : 'Días que quedan (0–14)'}
                  </label>
                  <input
                    id="pending-days-input"
                    type="number"
                    min={0}
                    max={spec.wearDays}
                    value={inputDays}
                    onChange={(e) => setInputDays(Math.max(0, Math.min(spec.wearDays, Number(e.target.value) || 0)))}
                    className="min-h-[40px] w-full border border-zinc-300 bg-white px-3 py-1.5 font-mono text-sm text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pending-hours-input"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {timeInputMode === 'elapsed' ? 'Horas puestas (0–23)' : 'Horas que quedan (0–23)'}
                  </label>
                  <input
                    id="pending-hours-input"
                    type="number"
                    min={0}
                    max={23}
                    value={inputHours}
                    onChange={(e) => setInputHours(Math.max(0, Math.min(23, Number(e.target.value) || 0)))}
                    className="min-h-[40px] w-full border border-zinc-300 bg-white px-3 py-1.5 font-mono text-sm text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inline-detected-glucose"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Tu glucosa actual ({unit})
                  </label>
                  <input
                    id="inline-detected-glucose"
                    type="number"
                    step={unit === 'mmol/L' ? 0.1 : 1}
                    min={unit === 'mmol/L' ? 2.0 : 35}
                    max={unit === 'mmol/L' ? 28.0 : 500}
                    value={inlineGlucose}
                    onChange={(e) => setInlineGlucose(e.target.value)}
                    placeholder={unit === 'mmol/L' ? 'Ej. 6.8' : 'Ej. 124'}
                    className="min-h-[40px] w-full border border-zinc-300 bg-white px-3 py-1.5 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-100"
                  />
                </div>
              </div>

              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Tiempo calculado del sensor: {formatRemainingSensorDays(previewWear)} (Día {previewWear.daysElapsed} de {spec.wearDays})
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirmPendingSensor(true)}
                  className="min-h-[42px] bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
                >
                  Confirmar sensor iniciado
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmPendingSensor(false)}
                  className="min-h-[42px] border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-700 dark:bg-[#070a09] dark:text-zinc-200"
                >
                  Es recién puesto (calentar 60 min)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Opciones principales: 1. LibreLinkUp automático (glucosa + horas reales) / 2. NFC & BLE / 3. Juggluco & LibreView */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* 1. LibreLinkUp en tiempo real */}
        <div className="border border-emerald-500/40 bg-emerald-50/40 p-4 dark:border-emerald-700/60 dark:bg-emerald-950/20">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              1. Conectar Abbott LibreLinkUp (Automático)
            </h2>
          </div>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
            Lee directamente tu glucosa actual cada minuto y la fecha/hora exacta de inicio de tu sensor (ej. 23 h) desde tu cuenta LibreLinkUp.
          </p>

          <form onSubmit={handleConnectLibreLinkUp} className="mt-3 space-y-2">
            <input
              type="email"
              required
              autoCapitalize="none"
              autoCorrect="off"
              value={lluEmail}
              onChange={(e) => {
                setLluEmail(e.target.value);
                setHasPendingLluInvite(false);
              }}
              placeholder="Correo de tu cuenta LibreLinkUp"
              aria-label="Correo de LibreLinkUp"
              className="min-h-[40px] w-full border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
            />
            <div className="relative flex items-center">
              <input
                type={showLluPassword ? 'text' : 'password'}
                required
                value={lluPassword}
                onChange={(e) => setLluPassword(e.target.value)}
                placeholder="Contraseña de LibreLinkUp"
                aria-label="Contraseña de LibreLinkUp"
                className="min-h-[40px] w-full border border-zinc-300 bg-white py-1.5 pr-10 pl-2.5 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={() => setShowLluPassword((prev) => !prev)}
                aria-label={showLluPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-1 inline-flex min-h-[34px] min-w-[34px] items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-emerald-400"
              >
                {showLluPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <select
              value={lluRegion}
              onChange={(e) => setLluRegion(e.target.value)}
              aria-label="Región de LibreLinkUp"
              className="min-h-[38px] w-full border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200"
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
              disabled={isConnectingLlu}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>{isConnectingLlu ? 'Conectando LibreLinkUp...' : 'Ver mi glucosa y días reales'}</span>
            </button>
            {hasPendingLluInvite && (
              <button
                type="button"
                disabled={isConnectingLlu}
                onClick={() => void connectLibreLinkUp(true)}
                className="flex min-h-[40px] w-full items-center justify-center border border-emerald-600 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-400 dark:bg-[#070a09] dark:text-emerald-300"
              >
                Aceptar invitación pendiente y conectar
              </button>
            )}
            <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
              Nota: usa la cuenta de la app <strong>LibreLinkUp</strong> (invitada desde FreeStyle LibreLink → Aplicaciones conectadas → LibreLinkUp).
            </p>
          </form>
        </div>

        {/* 2. NFC / Bluetooth */}
        <div className="border border-zinc-200 bg-zinc-50 p-4 dark:border-emerald-950/70 dark:bg-[#070a09]">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            2. Detectar parche por NFC / Bluetooth
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            En Chrome Android, Web NFC detecta el código del parche y te deja introducir tu lectura y horas exactas al instante.
          </p>

          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleScanNfc}
              disabled={isScanningNfc}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
            >
              <Nfc className="h-4 w-4 shrink-0" />
              <span>{isScanningNfc ? 'Esperando NFC...' : 'Escanear por NFC'}</span>
            </button>

            <button
              type="button"
              onClick={handleScanBluetooth}
              disabled={isScanningBle}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-emerald-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-emerald-300"
            >
              <Bluetooth className="h-4 w-4 shrink-0" />
              <span>{isScanningBle ? 'Buscando BLE...' : 'Buscar Bluetooth'}</span>
            </button>
          </div>
        </div>

        {/* 3. Juggluco / Nightscout / LibreView */}
        <div className="border border-zinc-200 bg-zinc-50 p-4 dark:border-emerald-950/70 dark:bg-[#070a09]">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            3. Juggluco / xDrip+ o LibreView CSV
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Si usas Juggluco o xDrip+ con servidor local activo en tu móvil, enlázalo aquí o sube tu CSV de LibreView.
          </p>

          <form onSubmit={handleConnectLiveFeed} className="mt-3 flex gap-2">
            <input
              type="url"
              value={liveUrl}
              onChange={(e) => setLiveUrl(e.target.value)}
              placeholder="http://127.0.0.1:17580/sgv.json"
              aria-label="URL de Juggluco o Nightscout"
              className="min-h-[42px] min-w-0 flex-1 border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-100"
            />
            <button
              type="submit"
              disabled={isFetchingFeed}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:border-emerald-500 dark:bg-emerald-500 dark:text-black"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>{isFetchingFeed ? '...' : 'Conectar'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={onOpenImport}
            className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-1.5 border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-emerald-300"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Importar CSV LibreView / lectura manual</span>
          </button>
        </div>
      </div>

      {/* Acceso exclusivo permitido sin sensor: Preguntas de IA */}
      <div className="mt-4 flex flex-col justify-between gap-3 border border-emerald-500/40 bg-emerald-50/50 p-4 sm:flex-row sm:items-center dark:border-emerald-500/40 dark:bg-emerald-950/25">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-emerald-500/40 bg-white text-emerald-600 dark:bg-[#070a09] dark:text-emerald-400">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-emerald-300">
              Preguntas de IA sobre diabetes (disponible sin sensor)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
              Mientras no conectes un sensor, el acceso queda limitado al asistente de IA para resolver dudas sobre insulina, comidas, ejercicio o sensores FreeStyle Libre.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAssistant}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
        >
          <Bot className="h-4 w-4 shrink-0" />
          <span>Ir a preguntas de IA</span>
        </button>
      </div>
    </section>
  );
};
