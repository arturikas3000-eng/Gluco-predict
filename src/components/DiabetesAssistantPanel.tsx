import React, { useEffect, useRef, useState } from 'react';
import { Bot, RotateCcw, Send, User } from 'lucide-react';
import type { PatientProfile, TrendInfo } from '../types/diabetes';
import { formatGlucose, SENSOR_SPECS } from '../utils/pkEngine';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

interface DiabetesAssistantPanelProps {
  profile: PatientProfile;
  currentGlucose: number | null;
  trend: TrendInfo;
  activeIob: number;
  activeCob: number;
  isOnline: boolean;
}

const QUICK_QUESTIONS = [
  '¿Por qué sube tarde el azúcar tras comer pasta o pizza?',
  '¿Cómo evito hipoglucemias al hacer deporte?',
  '¿Qué es el fenómeno del alba y cómo afecta a mi basal?',
  '¿Cómo trato una bajada rápida según la regla del 15?',
  '¿Cuándo conviene cambiar la dosis de lenta (basal)?',
  '¿Qué diferencia hay entre Libre 1, 2 y 3 en las lecturas?',
];

export const DiabetesAssistantPanel: React.FC<DiabetesAssistantPanelProps> = ({
  profile,
  currentGlucose,
  trend,
  activeIob,
  activeCob,
  isOnline,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-msg',
      role: 'model',
      text:
        currentGlucose !== null
          ? `Hola. Soy tu asistente de Diabetes Tipo 1.\n\nTengo en cuenta tu contexto actual (${formatGlucose(currentGlucose, profile.unit)} ${profile.unit}, tendencia ${trend.label.toLowerCase()}, ${activeIob.toFixed(1)} U activas y basal de ${profile.basalDose} U).\n\nPregúntame cualquier duda sobre comidas, deporte, sensores FreeStyle Libre, correcciones o tu basal.`
          : `Hola. Soy tu asistente de Diabetes Tipo 1.\n\nAún no hay ningún sensor conectado en el monitor, pero ya tengo en cuenta tu pauta (basal de ${profile.basalDose} U, peso ${profile.weightKg} kg).\n\nPregúntame cualquier duda sobre diabetes, alimentación, ejercicio o cómo conectar tu sensor FreeStyle Libre.`,
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isSending]);

  const sendQuestion = async (rawQuestion: string) => {
    const text = rawQuestion.trim();
    if (!text || isSending) return;

    if (!isOnline) {
      setErrorMsg('Necesitas conexión a internet para conversar con el asistente de IA.');
      return;
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: Date.now(),
    };

    const nextHistory = messages
      .filter((m) => m.id !== 'welcome-msg')
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setErrorMsg(null);
    setIsSending(true);

    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const response = await fetch(`${apiBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: nextHistory,
          context: {
            sensorName: SENSOR_SPECS[profile.sensorModel].name,
            unit: profile.unit,
            currentGlucoseMgDl: currentGlucose,
            currentGlucoseDisplay:
              currentGlucose !== null ? formatGlucose(currentGlucose, profile.unit) : null,
            trendLabel: currentGlucose !== null ? trend.label : 'Sin sensor conectado',
            trendArrow: currentGlucose !== null ? trend.arrow : '—',
            iob: activeIob,
            cob: activeCob,
            age: profile.age,
            weightKg: profile.weightKg,
            heightCm: profile.heightCm,
            basalDose: profile.basalDose,
            basalType: profile.basalType,
            icr: profile.icr,
            isf: profile.isf,
            isfDisplay: formatGlucose(profile.isf, profile.unit),
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo obtener respuesta del asistente.');
      }

      const aiMsg: ChatMessage = {
        id: `model-${Date.now()}`,
        role: 'model',
        text: data.reply,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error de conexión con el asistente de IA.';
      setErrorMsg(msg);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleResetChat = () => {
    setMessages([
      {
        id: 'welcome-msg',
        role: 'model',
        text:
          currentGlucose !== null
            ? `Conversación reiniciada. Estoy listo con tus datos actuales (${formatGlucose(currentGlucose, profile.unit)} ${profile.unit}, basal ${profile.basalDose} U). ¿En qué te ayudo?`
            : `Conversación reiniciada. Aún no hay sensor conectado (basal actual ${profile.basalDose} U). ¿En qué te ayudo?`,
        timestamp: Date.now(),
      },
    ]);
    setErrorMsg(null);
  };

  const renderMessageText = (text: string) => {
    return text.split('\n').map((line, idx) => {
      const clean = line.replace(/\*\*/g, '');
      if (!clean.trim()) {
        return <div key={idx} className="h-2" />;
      }
      return (
        <p key={idx} className="leading-relaxed">
          {clean}
        </p>
      );
    });
  };

  return (
    <section
      aria-label="Asistente de IA sobre Diabetes Tipo 1"
      className="flex flex-col border border-zinc-200 bg-white dark:border-emerald-950/80 dark:bg-[#0b100e]"
    >
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-emerald-950/70">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Asistente IA de Diabetes Tipo 1
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {currentGlucose !== null
                ? `Conectado a tu lectura actual (${formatGlucose(currentGlucose, profile.unit)} ${profile.unit} · ${SENSOR_SPECS[profile.sensorModel].shortName} · Basal ${profile.basalDose} U)`
                : `Sin sensor conectado todavía · ${SENSOR_SPECS[profile.sensorModel].shortName} · Basal ${profile.basalDose} U`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetChat}
          className="inline-flex min-h-[40px] items-center gap-1.5 border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-300 dark:hover:border-emerald-600"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Limpiar chat</span>
        </button>
      </div>

      {/* Preguntas rápidas sugeridas */}
      <div className="border-b border-zinc-100 bg-zinc-50/70 px-5 py-3 dark:border-emerald-950/60 dark:bg-[#070a09]">
        <span className="mb-2 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Preguntas frecuentes (pulsa para preguntar):
        </span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={isSending}
              onClick={() => void sendQuestion(q)}
              className="min-h-[36px] border border-zinc-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:border-emerald-500 hover:text-emerald-700 disabled:opacity-50 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-300 dark:hover:border-emerald-500 dark:hover:text-emerald-300"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Historial de mensajes */}
      <div className="flex max-h-[460px] min-h-[300px] flex-col gap-3 overflow-y-auto p-5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-emerald-500/35 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Bot className="h-4 w-4" />
                </div>
              )}
              <div
                className={`max-w-[85%] border px-3.5 py-2.5 text-xs sm:text-sm ${
                  isUser
                    ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:font-medium dark:text-black'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-emerald-950/80 dark:bg-[#070a09] dark:text-zinc-200'
                }`}
              >
                {renderMessageText(msg.text)}
              </div>
              {isUser && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-300">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-emerald-500/35 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Bot className="h-4 w-4" />
            </div>
            <div className="border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 font-mono text-xs text-emerald-700 dark:border-emerald-950/80 dark:bg-[#070a09] dark:text-emerald-400">
              Pensando respuesta...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {errorMsg && (
        <div className="mx-5 mb-3 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Barra para escribir pregunta */}
      <form
        onSubmit={handleSubmit}
        className="flex flex-wrap items-center gap-2 border-t border-zinc-200 p-4 sm:flex-nowrap dark:border-emerald-950/70"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu duda sobre diabetes, insulina, comidas o FreeStyle Libre..."
          aria-label="Escribe tu pregunta sobre diabetes"
          className="min-h-[46px] w-full flex-1 border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 sm:w-auto dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
        >
          <Send className="h-4 w-4" />
          <span>Preguntar</span>
        </button>
      </form>
    </section>
  );
};
