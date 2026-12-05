import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import { createServer as createHttpServer } from 'http';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

// Permitir peticiones desde el WebView nativo de Capacitor en el APK Android
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin === 'https://localhost' ||
    origin === 'http://localhost' ||
    origin === 'capacitor://localhost'
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const LIBRELINKUP_HOSTS: Record<string, string> = {
  global: 'https://api.libreview.io',
  eu: 'https://api-eu.libreview.io',
  eu2: 'https://api-eu2.libreview.io',
  us: 'https://api-us.libreview.io',
  de: 'https://api-de.libreview.io',
  fr: 'https://api-fr.libreview.io',
  jp: 'https://api-jp.libreview.io',
  ap: 'https://api-ap.libreview.io',
  au: 'https://api-au.libreview.io',
  ca: 'https://api-ca.libreview.io',
  la: 'https://api-la.libreview.io',
  ae: 'https://api-ae.libreview.io',
};

const LIBRELINKUP_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  product: 'llu.android',
  version: '4.17.0',
  'Cache-Control': 'no-cache',
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
};

function getLibreHost(region?: string): string {
  if (typeof region === 'string') {
    const clean = region.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(LIBRELINKUP_HOSTS, clean)) {
      return LIBRELINKUP_HOSTS[clean];
    }
  }
  return LIBRELINKUP_HOSTS.global;
}

function parseLibreTimestamp(raw?: string, fallbackRaw?: string): number {
  const candidates = [raw, fallbackRaw].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  for (const str of candidates) {
    const trimmed = str.trim();
    const direct = Date.parse(trimmed);
    if (!Number.isNaN(direct)) return direct;

    // Formato europeo/latam: DD/MM/YYYY HH:mm(:ss) (AM/PM)?
    const match = trimmed.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i
    );
    if (match) {
      const p1 = Number(match[1]);
      const p2 = Number(match[2]);
      const year = Number(match[3]);
      let hour = Number(match[4]);
      const min = Number(match[5]);
      const sec = Number(match[6] ?? '0');
      const ampm = match[7]?.toUpperCase();
      if (ampm === 'PM' && hour < 12) hour += 12;
      if (ampm === 'AM' && hour === 12) hour = 0;

      const day = p1 > 12 ? p1 : p2 > 12 ? p2 : p1;
      const month = p1 > 12 ? p2 : p2 > 12 ? p1 : p2;
      const ms = new Date(year, month - 1, day, hour, min, sec).getTime();
      if (!Number.isNaN(ms)) return ms;
    }
  }
  return NaN;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') });
});

app.get('/.well-known/assetlinks.json', (_req, res) => {
  const assetLinksPath = path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json');
  res.type('application/json').sendFile(assetLinksPath);
});

app.post('/api/librelinkup/sync', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
      token?: unknown;
      region?: unknown;
      accountId?: unknown;
      patientId?: unknown;
      acceptPendingInvite?: unknown;
    };

    const requestedRegion =
      typeof body.region === 'string' &&
      body.region.trim().toLowerCase() !== 'auto' &&
      Object.prototype.hasOwnProperty.call(LIBRELINKUP_HOSTS, body.region.trim().toLowerCase())
        ? body.region.trim().toLowerCase()
        : 'global';

    let activeRegion = requestedRegion;
    let token = typeof body.token === 'string' ? body.token.trim() : '';
    let accountId =
      typeof body.accountId === 'string' && /^[a-f0-9]{64}$/i.test(body.accountId.trim())
        ? body.accountId.trim().toLowerCase()
        : '';
    const patientId =
      typeof body.patientId === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.patientId.trim())
        ? body.patientId.trim()
        : '';

    if (!token || !accountId) {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !password || email.length > 180 || password.length > 180) {
        res.status(400).json({
          error: 'Introduce tu correo y contraseña de LibreLinkUp para conectar el sensor.',
        });
        return;
      }

      const doLogin = async (regionKey: string) => {
        const host = getLibreHost(regionKey);
        const resp = await fetch(`${host}/llu/auth/login`, {
          method: 'POST',
          headers: LIBRELINKUP_HEADERS,
          body: JSON.stringify({ email, password }),
        });
        const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: resp.ok, status: resp.status, data };
      };

      let loginResult = await doLogin(activeRegion);

      for (let hop = 0; hop < 2; hop += 1) {
        const payload = (loginResult.data?.data ?? {}) as Record<string, unknown>;
        if (payload.redirect === true && typeof payload.region === 'string') {
          const redirectedRegion = payload.region.trim().toLowerCase();
          if (Object.prototype.hasOwnProperty.call(LIBRELINKUP_HOSTS, redirectedRegion)) {
            activeRegion = redirectedRegion;
            loginResult = await doLogin(activeRegion);
            continue;
          }
        }
        break;
      }

      // Si LibreLinkUp pide aceptar actualización de Términos (status: 4, step.type: 'tou' | 'pp')
      const loginStatusNum = Number(loginResult.data?.status);
      const loginDataObj = (loginResult.data?.data ?? {}) as {
        step?: { type?: string };
        authTicket?: { token?: string };
        user?: { id?: string };
      };
      if (
        loginResult.ok &&
        loginStatusNum === 4 &&
        loginDataObj.authTicket?.token &&
        (loginDataObj.step?.type === 'tou' || loginDataObj.step?.type === 'pp')
      ) {
        const stepType = loginDataObj.step.type;
        const touResp = await fetch(`${getLibreHost(activeRegion)}/auth/continue/${stepType}`, {
          method: 'POST',
          headers: {
            ...LIBRELINKUP_HEADERS,
            Authorization: `Bearer ${loginDataObj.authTicket.token}`,
          },
          body: '{}',
        });
        const touData = (await touResp.json().catch(() => ({}))) as Record<string, unknown>;
        loginResult = { ok: touResp.ok, status: touResp.status, data: touData };
      }

      const authPayload = (loginResult.data?.data ?? {}) as {
        authTicket?: { token?: string };
        user?: { id?: string };
        lockout?: unknown;
      };
      const abbottStatus = Number(loginResult.data?.status);
      const abbottErrorMsg =
        typeof (loginResult.data?.error as { message?: unknown } | undefined)?.message === 'string'
          ? String((loginResult.data?.error as { message: string }).message)
          : '';

      if (!loginResult.ok || !authPayload.authTicket?.token || !authPayload.user?.id) {
        console.error('[api/librelinkup/sync] Login rejected', {
          httpStatus: loginResult.status,
          abbottStatus: Number.isNaN(abbottStatus) ? null : abbottStatus,
          region: activeRegion,
        });

        let userMsg =
          'Correo o contraseña incorrectos en LibreLinkUp. Importante: debes usar la cuenta creada en la app LibreLinkUp (no la de FreeStyle LibreLink si aún no la invitaste desde Aplicaciones conectadas).';

        if (loginResult.status === 429 || abbottStatus === 429 || authPayload.lockout) {
          userMsg =
            'Abbott bloqueó temporalmente el acceso por varios intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
        } else if (abbottStatus === 911 || loginResult.status >= 500) {
          userMsg =
            'Los servidores de Abbott LibreLinkUp están en mantenimiento temporal. Inténtalo de nuevo en unos minutos.';
        } else if (loginResult.status === 403 || abbottStatus === 403 || abbottErrorMsg.toLowerCase().includes('version')) {
          userMsg =
            'Abbott rechazó la versión o región de conexión. Prueba seleccionando tu región (ej. Europa eu / eu2 o Latinoamérica la).';
        } else if (abbottStatus === 4) {
          userMsg =
            'LibreLinkUp requiere aceptar nuevos términos en tu cuenta. Abre un momento la app LibreLinkUp en tu móvil, acéptalos y vuelve a conectar aquí.';
        }

        res.status(401).json({ error: userMsg });
        return;
      }

      token = authPayload.authTicket.token;
      accountId = crypto.createHash('sha256').update(authPayload.user.id).digest('hex');
    }

    const host = getLibreHost(activeRegion);
    const authHeaders = {
      ...LIBRELINKUP_HEADERS,
      Authorization: `Bearer ${token}`,
      'Account-Id': accountId,
    };

    const connResp = await fetch(`${host}/llu/connections`, { headers: authHeaders });
    if (!connResp.ok) {
      res.status(connResp.status === 401 ? 401 : 502).json({
        error:
          connResp.status === 401
            ? 'Sesión de LibreLinkUp expirada. Inicia sesión de nuevo.'
            : `LibreLinkUp respondió HTTP ${connResp.status} al consultar tus sensores.`,
      });
      return;
    }

    const connJson = (await connResp.json().catch(() => ({}))) as {
      data?: Array<{
        patientId?: string;
        firstName?: string;
        lastName?: string;
        sensor?: { sn?: string; a?: number; pt?: number };
        glucoseMeasurement?: { ValueInMgPerDl?: number; Timestamp?: string; FactoryTimestamp?: string };
      }>;
    };

    let connections = Array.isArray(connJson.data) ? connJson.data : [];

    // Si no hay conexiones activas aún, revisamos invitaciones pendientes en /llu/notifications
    if (connections.length === 0) {
      try {
        const notifResp = await fetch(`${host}/llu/notifications`, { headers: authHeaders });
        const notifJson = (await notifResp.json().catch(() => ({}))) as {
          data?: Array<{
            id?: string;
            status?: number;
            fromFirstName?: string;
            fromLastName?: string;
          }>;
        };
        const pendingInvites = Array.isArray(notifJson.data)
          ? notifJson.data.filter(
              (n) => typeof n?.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(n.id) && (n.status === 0 || n.status === 1)
            )
          : [];

        if (pendingInvites.length > 0 && body.acceptPendingInvite === true) {
          for (const inv of pendingInvites) {
            await fetch(`${host}/llu/notifications/${encodeURIComponent(inv.id!)}/accept`, {
              method: 'POST',
              headers: authHeaders,
              body: '{}',
            });
          }
          const retryConnResp = await fetch(`${host}/llu/connections`, { headers: authHeaders });
          const retryJson = (await retryConnResp.json().catch(() => ({}))) as typeof connJson;
          connections = Array.isArray(retryJson.data) ? retryJson.data : [];
        } else if (pendingInvites.length > 0) {
          const fromWho = [pendingInvites[0].fromFirstName, pendingInvites[0].fromLastName]
            .filter(Boolean)
            .join(' ')
            .trim();
          res.status(409).json({
            pendingInvite: true,
            error: `Tienes una invitación pendiente en LibreLinkUp${fromWho ? ` de ${fromWho}` : ''}. Pulsa «Aceptar invitación y conectar» para vincular tu sensor.`,
          });
          return;
        }
      } catch {
        // Ignorar si /llu/notifications no devuelve datos
      }
    }

    if (connections.length === 0) {
      res.status(404).json({
        error:
          'Tu cuenta LibreLinkUp inició sesión correctamente, pero no tiene ningún sensor compartido todavía. En la app FreeStyle LibreLink / Libre 3 abre Menú -> Aplicaciones conectadas -> LibreLinkUp -> Añadir conexión e invita a este mismo correo.',
      });
      return;
    }

    const chosen =
      (patientId ? connections.find((c) => c.patientId === patientId) : undefined) ?? connections[0];

    const resolvedPatientId =
      typeof chosen.patientId === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(chosen.patientId)
        ? chosen.patientId
        : '';
    if (!resolvedPatientId) {
      res.status(502).json({ error: 'No se encontró un identificador de paciente válido en LibreLinkUp.' });
      return;
    }

    const graphResp = await fetch(
      `${host}/llu/connections/${encodeURIComponent(resolvedPatientId)}/graph`,
      { headers: authHeaders }
    );
    const graphJson = (await graphResp.json().catch(() => ({}))) as {
      data?: {
        connection?: {
          sensor?: { sn?: string; a?: number; pt?: number };
          glucoseMeasurement?: { ValueInMgPerDl?: number; Timestamp?: string; FactoryTimestamp?: string };
        };
        graphData?: Array<{ ValueInMgPerDl?: number; Timestamp?: string; FactoryTimestamp?: string }>;
      };
    };

    const graphData = Array.isArray(graphJson.data?.graphData) ? graphJson.data.graphData : [];
    const latestConn = graphJson.data?.connection ?? chosen;
    const latestMeas = latestConn.glucoseMeasurement ?? chosen.glucoseMeasurement;
    const sensorMeta = latestConn.sensor ?? chosen.sensor;

    const ptNum = Number(sensorMeta?.pt);
    const detectedModel = ptNum === 4 ? 'libre3' : ptNum === 3 ? 'libre2' : 'libre2';

    const points: Array<{ timestamp: number; mgDl: number; source: 'libre3' | 'libre2' | 'libre1' }> = [];
    const pushMeas = (m?: { ValueInMgPerDl?: number; Timestamp?: string; FactoryTimestamp?: string }) => {
      const mg = Number(m?.ValueInMgPerDl);
      const ts = parseLibreTimestamp(m?.Timestamp, m?.FactoryTimestamp);
      if (!Number.isNaN(mg) && mg >= 30 && mg <= 550 && !Number.isNaN(ts)) {
        points.push({ timestamp: ts, mgDl: Math.round(mg), source: detectedModel });
      }
    };

    for (const item of graphData) {
      pushMeas(item);
    }
    pushMeas(latestMeas);

    const dedupMap = new Map<number, { timestamp: number; mgDl: number; source: 'libre3' | 'libre2' | 'libre1' }>();
    for (const p of points) {
      dedupMap.set(p.timestamp, p);
    }
    const sortedPoints = Array.from(dedupMap.values()).sort((a, b) => a.timestamp - b.timestamp);

    const sensorStartSec = Number(sensorMeta?.a);
    const sensorStartedAt =
      !Number.isNaN(sensorStartSec) && sensorStartSec > 1500000000 ? sensorStartSec * 1000 : null;

    res.json({
      points: sortedPoints,
      currentGlucose:
        sortedPoints.length > 0 ? sortedPoints[sortedPoints.length - 1].mgDl : null,
      sensorStartedAt,
      sensorSerial: typeof sensorMeta?.sn === 'string' ? sensorMeta.sn : null,
      sensorModel: detectedModel,
      session: {
        token,
        region: activeRegion,
        accountId,
        patientId: resolvedPatientId,
        patientName: [chosen.firstName, chosen.lastName].filter(Boolean).join(' ').trim() || undefined,
      },
    });
  } catch {
    console.error('[api/librelinkup/sync] Network or unexpected error');
    res.status(502).json({
      error: 'No se pudo conectar con los servidores de Abbott LibreLinkUp en este momento.',
    });
  }
});

app.post('/api/predict', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY no está configurada en el entorno del servidor.',
    });
    return;
  }

  try {
    const {
      sensorSpec,
      recentReadings,
      currentGlucose,
      trend,
      iob,
      cob,
      profile,
      scenario,
      bolusBreakdown,
      basalAssessment,
      baselineCurve,
    } = req.body ?? {};

    if (typeof currentGlucose !== 'number' || !Array.isArray(baselineCurve)) {
      res.status(400).json({ error: 'Datos de telemetría incompletos para la predicción.' });
      return;
    }

    const compactReadings = Array.isArray(recentReadings)
      ? recentReadings.slice(-18).map((r: { timestamp: number; mgDl: number }) => ({
          minsAgo: Math.round((Date.now() - r.timestamp) / 60000),
          mgDl: r.mgDl,
        }))
      : [];

    const compactBaseline = baselineCurve.map(
      (pt: { minuteOffset: number; expected: number; p10: number; p90: number; iob: number; cob: number }) => ({
        minuteOffset: pt.minuteOffset,
        expected: pt.expected,
        p10: pt.p10,
        p90: pt.p90,
        iob: pt.iob,
        cob: pt.cob,
      })
    );

    const prompt = `
Eres un sistema experto en fisiología de Diabetes Tipo 1 y telemetría de sensores FreeStyle Libre (1, 2 y 3).
Analiza los siguientes datos clínicos reales del usuario y genera una predicción calibrada de curva glucémica a +4 horas (17 puntos cada 15 min: 0, 15, 30, ..., 240) junto con un análisis claro de rango esperado según su ratio RIC manual y su basal manual.

DATOS DEL SENSOR Y TELEMETRÍA:
- Sensor activo: ${sensorSpec?.name ?? profile?.sensorModel} (MARD: ${sensorSpec?.mardPercent ?? 8}%, latencia intersticial: ${sensorSpec?.interstitialLagMin ?? 6} min, muestreo cada ${sensorSpec?.samplingMinutes ?? 5} min)
- Glucosa actual: ${currentGlucose} mg/dL | Tendencia: ${trend?.arrow} (${trend?.ratePerMin} mg/dL/min — ${trend?.label})
- Insulina Activa (IOB): ${iob} U | Carbohidratos Activos (COB): ${cob} g
- Lecturas recientes (minutos atrás -> mg/dL): ${JSON.stringify(compactReadings)}

PARÁMETROS MANUALES DEL USUARIO:
- Edad: ${profile?.age ?? 'N/D'} años | Peso: ${profile?.weightKg ?? 'N/D'} kg | Altura: ${profile?.heightCm ?? 'N/D'} cm | Actividad habitual: ${profile?.habitualActivity ?? 'moderado'}
- Ratio Insulina/Carbohidratos (RIC manual): 1 U / ${profile?.icr} g HC
- Factor de Sensibilidad (ISF manual): 1 U baja ${profile?.isf} mg/dL
- Glucosa objetivo: ${profile?.targetGlucose} mg/dL
- Duración insulina activa (DIA): ${profile?.diaHours} horas (${profile?.rapidType})
- Insulina basal manual actual: ${profile?.basalDose} U/día de ${profile?.basalType} (hora: ${profile?.basalHour})
- Deriva nocturna observada: ${basalAssessment?.overnightDriftMgDlPerHour} mg/dL/h (mín nocturno ${basalAssessment?.nightMinMgDl} mg/dL, máx ${basalAssessment?.nightMaxMgDl} mg/dL, fenómeno del alba: ${basalAssessment?.dawnPhenomenonDetected ? 'sí' : 'no'})

ESCENARIO ACTUAL SIMULADO:
- Ingesta planificada: ${scenario?.carbs ?? 0} g HC (absorción: ${scenario?.absorption})
- Actividad física: ${scenario?.activity} | Estado: ${scenario?.healthState}
- Bolo introducido / calculado por su RIC: ${scenario?.customBolusUnits !== null && scenario?.customBolusUnits !== undefined ? scenario.customBolusUnits : bolusBreakdown?.recommendedBolus} U (espera pre-bolo base: ${bolusBreakdown?.preBolusMinutes} min)

CURVA FARMACOCINÉTICA BASE (para calibración, ajusta ligeramente si la tendencia o absorción grasa/ejercicio o retardo FreeStyle lo justifican):
${JSON.stringify(compactBaseline)}

INSTRUCCIONES DE SALIDA:
1. Devuelve exactamente 17 puntos en predictedCurve para minuteOffset = 0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240. El punto 0 debe partir de ${currentGlucose} mg/dL. Todos los valores en mg/dL entre 40 y 400.
2. En p10 y p90 refleja el rango de incertidumbre realista (más estrecho en FreeStyle Libre 3, más amplio en Libre 1 o comidas lentas/ejercicio).
3. En summaryHeadline, rangePredictionText, bolusClinicalNote, basalClinicalNote y actionableSteps escribe en español clínico claro, directo y comprensible para una persona con Diabetes Tipo 1.
4. Devuelve basalSuggestedDelta = 0. NO calcules ni sugieras cambios automáticos en la basal ni en el RIC; respeta los valores introducidos por el usuario (${profile?.basalDose} U/día y RIC 1:${profile?.icr}g).
5. Recuerda que esta es una herramienta de apoyo orientativa y nunca sustituye la pauta médica del endocrino.
`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Eres un copiloto clínico especializado en Diabetes Tipo 1 y monitorización continua FreeStyle Libre 1, 2 y 3. Responde estrictamente en JSON válido siguiendo el esquema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            predictedCurve: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  minuteOffset: { type: Type.INTEGER },
                  expected: { type: Type.INTEGER },
                  p10: { type: Type.INTEGER },
                  p90: { type: Type.INTEGER },
                },
                required: ['minuteOffset', 'expected', 'p10', 'p90'],
              },
            },
            summaryHeadline: { type: Type.STRING },
            rangePredictionText: { type: Type.STRING },
            bolusClinicalNote: { type: Type.STRING },
            basalClinicalNote: { type: Type.STRING },
            basalSuggestedDelta: { type: Type.INTEGER },
            riskAlert: { type: Type.STRING },
            riskReason: { type: Type.STRING },
            expectedPeakMgDl: { type: Type.INTEGER },
            expectedNadirMgDl: { type: Type.INTEGER },
            projectedTirPercent: { type: Type.NUMBER },
            actionableSteps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'predictedCurve',
            'summaryHeadline',
            'rangePredictionText',
            'bolusClinicalNote',
            'basalClinicalNote',
            'basalSuggestedDelta',
            'riskAlert',
            'riskReason',
            'expectedPeakMgDl',
            'expectedNadirMgDl',
            'projectedTirPercent',
            'actionableSteps',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'La IA no devolvió una predicción válida.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    const safeDelta = Math.max(-3, Math.min(3, Math.round(Number(parsed.basalSuggestedDelta) || 0)));
    res.json({
      ...parsed,
      basalSuggestedDelta: safeDelta,
      generatedAt: Date.now(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al generar predicción con Gemini.';
    console.error('[api/predict] Error:', message);
    res.status(500).json({ error: message });
  }
});

app.post('/api/chat', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY no está configurada en el entorno del servidor.',
    });
    return;
  }

  try {
    const { message, history, context } = req.body ?? {};
    const userMessage = typeof message === 'string' ? message.trim() : '';
    if (!userMessage) {
      res.status(400).json({ error: 'Escribe una pregunta para el asistente.' });
      return;
    }

    const formattedHistory = Array.isArray(history)
      ? history
          .slice(-12)
          .filter(
            (m: { role?: unknown; text?: unknown }) =>
              (m?.role === 'user' || m?.role === 'model') && typeof m?.text === 'string' && m.text.trim()
          )
          .map((m: { role: 'user' | 'model'; text: string }) => ({
            role: m.role,
            parts: [{ text: m.text }],
          }))
      : [];

    const unitLabel = context?.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL';
    const ctxSummary = context
      ? `CONTEXTO ACTUAL DEL PACIENTE EN GLUCOPREDICT:
- Sensor activo: ${context.sensorName ?? 'FreeStyle Libre'}
- Unidad preferida: ${unitLabel}
- Glucosa actual: ${context.currentGlucoseDisplay ?? context.currentGlucoseMgDl ?? 'N/D'} ${unitLabel} (${context.trendLabel ?? 'Estable'} ${context.trendArrow ?? '→'})
- Insulina activa (IOB): ${context.iob ?? 0} U | Carbohidratos activos (COB): ${context.cob ?? 0} g
- Datos corporales: ${context.age ?? 'N/D'} años, ${context.weightKg ?? 'N/D'} kg, ${context.heightCm ?? 'N/D'} cm
- Pauta manual actual: Basal ${context.basalDose ?? 'N/D'} U/día (${context.basalType ?? 'Lenta'}), Ratio RIC 1U:${context.icr ?? 'N/D'}g, Sensibilidad 1U baja ${context.isfDisplay ?? context.isf ?? 'N/D'} ${unitLabel}`
      : 'Sin telemetría adjunta.';

    const chat = ai.chats.create({
      model: 'gemini-4-hydrogen',
      history: formattedHistory,
      config: {
        systemInstruction: `Eres el asistente virtual de GlucoPredict especializado en Diabetes Tipo 1 y sensores FreeStyle Libre (1, 2, 2 Plus, 3 y 3 Plus).
Responde siempre en español claro, cercano y fácil de entender, con listas cortas cuando ayude a la lectura.
Usa la unidad preferida del usuario (${unitLabel}) al dar ejemplos o rangos (si es mmol/L, puedes mencionar valores como 3.9–10.0 mmol/L).
Ten en cuenta el contexto actual del usuario cuando pregunte sobre su situación, pero aclara de forma breve y responsable que las decisiones médicas o cambios de pauta deben consultarse con su endocrinólogo o equipo sanitario.
Si el usuario describe síntomas graves (hipoglucemia severa con pérdida de conocimiento, vómitos persistentes, cetonas altas con sospecha de cetoacidosis), indícale priorizar atención médica urgente de inmediato.

${ctxSummary}`,
      },
    });

    const response = await chat.sendMessage({ message: userMessage });
    const reply = (response.text ?? '').trim();
    if (!reply) {
      res.status(502).json({ error: 'El asistente no pudo generar una respuesta.' });
      return;
    }

    res.json({ reply, timestamp: Date.now() });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al consultar el asistente IA.';
    console.error('[api/chat] Error:', msg);
    res.status(500).json({ error: msg });
  }
});

const ZIP_EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dev-dist',
  '.aistudio',
  'android',
]);

async function addDirectoryToZip(zip: JSZip, rootDir: string, currentDir: string): Promise<void> {
  const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      if (ZIP_EXCLUDED_DIRS.has(entry.name)) continue;
      if (relPath === 'public/assets/aistudio') continue;
      await addDirectoryToZip(zip, rootDir, fullPath);
    } else if (entry.isFile()) {
      if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;
      if (entry.name.endsWith('.log') || entry.name.endsWith('.apk')) continue;
      const content = await fs.promises.readFile(fullPath);
      zip.file(relPath, content);
    }
  }
}

app.get('/api/export-project-zip', async (_req, res) => {
  try {
    const rootDir = path.resolve(__dirname);
    const zip = new JSZip();
    await addDirectoryToZip(zip, rootDir, rootDir);
    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="GlucoPredict-codigo.zip"');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'No se pudo generar el ZIP del proyecto.';
    console.error('[api/export-project-zip] Error:', msg);
    res.status(500).json({ error: msg });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = createHttpServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // En AI Studio HMR está desactivado y el proxy HTTPS cierra WebSockets de Vite;
    // servimos el módulo /@vite/client sin WebSocket manteniendo CSS y contexto dev.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay {
  close() {}
}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { dotfiles: 'allow' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GlucoPredict server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
