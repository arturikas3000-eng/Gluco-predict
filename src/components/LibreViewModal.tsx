import React, { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import type { GlucosePoint, GlucoseUnit, InsulinEvent, LibreSensorModel } from '../types/diabetes';
import { formatGlucose, parseExternalGlucoseData, toMgDl } from '../utils/pkEngine';

interface LibreViewModalProps {
  isOpen: boolean;
  unit: GlucoseUnit;
  onClose: () => void;
  onImportData: (data: {
    points: GlucosePoint[];
    events: InsulinEvent[];
    detectedSensor: LibreSensorModel | null;
  }) => void;
  onAddManualScan: (mgDl: number) => void;
}

export const LibreViewModal: React.FC<LibreViewModalProps> = ({
  isOpen,
  unit,
  onClose,
  onImportData,
  onAddManualScan,
}) => {
  const [rawText, setRawText] = useState('');
  const [manualScan, setManualScan] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setManualScan('');
      setErrorMsg(null);
    }
  }, [isOpen, unit]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setErrorMsg(null);
  };

  const handleParseAndImport = () => {
    const result = parseExternalGlucoseData(rawText);
    if (result.points.length === 0) {
      setErrorMsg(
        'No se detectaron lecturas válidas. Usa una exportación CSV de LibreView o un archivo JSON de Nightscout / xDrip+ / Juggluco.'
      );
      return;
    }
    onImportData({
      points: result.points,
      events: result.events,
      detectedSensor: result.detectedSensor,
    });
    onClose();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawNum = Number(manualScan.replace(',', '.'));
    const mgDl = toMgDl(rawNum, unit);
    if (!manualScan.trim() || Number.isNaN(mgDl) || mgDl < 35 || mgDl > 500) {
      setErrorMsg(
        `Introduce un valor válido entre ${formatGlucose(35, unit)} y ${formatGlucose(500, unit)} ${unit}.`
      );
      return;
    }
    onAddManualScan(mgDl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-libreview-title"
    >
      <div className="w-full max-w-2xl border border-zinc-200 bg-white p-6 dark:border-emerald-950/80 dark:bg-[#0b100e]">
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-zinc-100 pb-3 dark:border-emerald-950/60">
          <div>
            <h2
              id="modal-libreview-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Importar datos o añadir lectura ({unit})
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Compatible con archivos CSV de LibreView o JSON de Nightscout / xDrip+ / Juggluco.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-emerald-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Entrada rápida de escaneo NFC / Capilar */}
        <form
          onSubmit={handleManualSubmit}
          className="mb-5 flex flex-wrap items-end gap-3 border border-zinc-200 bg-zinc-50 p-3.5 dark:border-emerald-950/70 dark:bg-[#070a09]"
        >
          <div className="flex-1">
            <label
              htmlFor="manual-nfc-input"
              className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Nueva lectura del sensor / capilar ({unit})
            </label>
            <input
              id="manual-nfc-input"
              type="number"
              step={unit === 'mmol/L' ? 0.1 : 1}
              min={unit === 'mmol/L' ? 2.0 : 35}
              max={unit === 'mmol/L' ? 28.0 : 500}
              placeholder={unit === 'mmol/L' ? 'Ej. 6.9' : 'Ej. 125'}
              value={manualScan}
              onChange={(e) => setManualScan(e.target.value)}
              className="min-h-[42px] w-full border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-100"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
          >
            Guardar lectura ahora
          </button>
        </form>

        {/* Subir o pegar CSV o JSON */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="csv-textarea"
              className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Archivo CSV (LibreView) o JSON (Nightscout / xDrip+ / Juggluco)
            </label>
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200 dark:hover:border-emerald-500">
              <Upload className="h-3.5 w-3.5 text-emerald-500" />
              <span>Subir .csv / .json</span>
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            id="csv-textarea"
            rows={7}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Pega aquí tu CSV de LibreView o tu JSON de Nightscout / xDrip+ / Juggluco..."
            className="w-full border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#070a09] dark:text-zinc-200"
          />

          <div className="mt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleParseAndImport}
              className="min-h-[40px] bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
            >
              Importar datos ahora
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
