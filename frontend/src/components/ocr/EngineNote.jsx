import { Lock, Wifi, Edit3 } from 'lucide-react';
import Button from '../ui/Button';

/**
 * Displays the first-use offline cache notice, slow/metered connection guidance,
 * and on-device privacy assurance.
 */
export default function EngineNote({
  saveData = false,
  isSlowConnection = false,
  onEnterManually = null,
}) {
  const showBandwidthWarning = saveData || isSlowConnection;

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
        <Wifi size={14} className="text-slate-500 mt-0.5 flex-shrink-0" />
        <div className="space-y-1 flex-1">
          <p>
            The reader downloads a small one-time file (a few MB) and is then cached on your device.
          </p>
          {showBandwidthWarning && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-amber-800">
              <span className="font-medium">
                {saveData
                  ? 'Data Saver mode is enabled on your connection; you may prefer manual entry.'
                  : 'Slow connection detected; the initial download may take a moment.'}
              </span>
              {typeof onEnterManually === 'function' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onEnterManually}
                  className="min-h-[36px] border-amber-300 text-amber-900 hover:bg-amber-50"
                >
                  <Edit3 size={13} />
                  Enter manually
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs bg-teal-50/60 border-teal-200 text-teal-900">
        <Lock size={14} className="text-teal-700 flex-shrink-0" />
        <span>Scanned on your device. Your photo is not uploaded for reading.</span>
      </div>
    </div>
  );
}
