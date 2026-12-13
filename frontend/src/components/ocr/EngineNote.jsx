import { Lock, Wifi, Edit3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('donor');
  const showBandwidthWarning = saveData || isSlowConnection;

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
        <Wifi size={14} className="text-slate-500 mt-0.5 flex-shrink-0" />
        <div className="space-y-1 flex-1">
          <p>{t('ocr.engineNote.downloadNotice')}</p>
          {showBandwidthWarning && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-amber-800">
              <span className="font-medium">
                {saveData ? t('ocr.engineNote.saveDataWarn') : t('ocr.engineNote.slowConnWarn')}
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
                  {t('ocr.engineNote.enterManually')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs bg-teal-50/60 border-teal-200 text-teal-900">
        <Lock size={14} className="text-teal-700 flex-shrink-0" />
        <span>{t('ocr.engineNote.privacyNotice')}</span>
      </div>
    </div>
  );
}
