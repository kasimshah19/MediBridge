import { Lock, Cloud, Wifi } from 'lucide-react';

/**
 * Displays honest accuracy disclaimer, bandwidth note, and active engine privacy footer.
 */
export default function EngineNote({ engine = 'device', saveData = false }) {
  return (
    <div className="space-y-2 text-xs">
      {engine === 'device' && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
          <Wifi size={14} className="text-slate-500 mt-0.5 flex-shrink-0" />
          <div className="space-y-0.5">
            <p>
              The reader downloads a small one-time file (about 3 MB) and is then cached on your device.
            </p>
            {saveData && (
              <p className="font-medium text-amber-700">
                Data Saver mode is enabled on your connection; initial reader download may take a little longer.
              </p>
            )}
          </div>
        </div>
      )}

      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
          engine === 'gemini'
            ? 'bg-sky-50/70 border-sky-200 text-sky-900'
            : 'bg-teal-50/60 border-teal-200 text-teal-900'
        }`}
      >
        {engine === 'gemini' ? (
          <>
            <Cloud size={14} className="text-sky-700 flex-shrink-0" />
            <span>
              Read by Gemini · Photo sent securely to MediBridge server for Google Gemini extraction (EXIF/GPS stripped, never stored).
            </span>
          </>
        ) : (
          <>
            <Lock size={14} className="text-teal-700 flex-shrink-0" />
            <span>Scanned on your device. Your photo is not uploaded for reading.</span>
          </>
        )}
      </div>
    </div>
  );
}
