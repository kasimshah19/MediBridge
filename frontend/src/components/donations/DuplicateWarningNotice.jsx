import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import AssistHint from '../ui/AssistHint';
import { normalizeName, similarity } from '../../utils/medicineNames';

function normalizeBatchLocal(batch = '') {
  return String(batch || '')
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .trim();
}

function batchDistance(a = '', b = '') {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 1) return Math.abs(m - n);
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function expiryMonthLocal(val = '') {
  const s = String(val || '').trim();
  const ym = s.match(/^(\d{4})-(\d{2})/);
  if (ym) return `${ym[1]}-${ym[2]}`;
  return '';
}

/**
 * Computes within-draft duplicate warnings between cards in Step 1.
 * Returns a map keyed by item index -> `{ level, otherIndex }` or null.
 */
export function findLocalDraftDuplicates(items = []) {
  const warnings = {};
  for (let i = 0; i < items.length; i++) {
    const a = items[i] || {};
    const nameA = normalizeName(a.name || '');
    const batchA = normalizeBatchLocal(a.batchNumber || '');
    const expA = expiryMonthLocal(a.expiryDate || '');
    if (!nameA || !batchA || !expA) continue;

    for (let j = 0; j < items.length; j++) {
      if (i === j) continue;
      const b = items[j] || {};
      const nameB = normalizeName(b.name || '');
      const batchB = normalizeBatchLocal(b.batchNumber || '');
      const expB = expiryMonthLocal(b.expiryDate || '');
      if (!nameB || !batchB || !expB) continue;

      const sameName = nameA === nameB || similarity(nameA, nameB) >= 0.88;
      const sameBatch = batchA === batchB;
      const similarBatch = !sameBatch && batchA.length >= 3 && batchB.length >= 3 && batchDistance(batchA, batchB) <= 1;
      const sameExp = expA === expB;

      if (sameName && sameBatch && sameExp) {
        warnings[i] = { source: 'draft', level: 'exact', otherIndex: j };
        break;
      }
      if ((sameName && similarBatch && sameExp) || (sameBatch && sameExp)) {
        warnings[i] = { source: 'draft', level: 'similar', otherIndex: j };
      }
    }
  }
  return warnings;
}

/**
 * Amber inline duplicate / near-duplicate notice for DonateWizard Step 1 item cards.
 */
export default function DuplicateWarningNotice({
  serverWarning = null,
  localWarning = null,
  onContinueAnyway = null,
  onFocusDraftItem = null,
}) {
  const { t } = useTranslation(['donor', 'common']);

  if (!serverWarning && !localWarning) return null;

  const isExactServer = serverWarning?.level === 'exact';
  const showServer = Boolean(serverWarning);
  const showLocal = Boolean(localWarning);

  const editPath = serverWarning?.matchedDonationId
    ? serverWarning.matchedStatus === 'draft'
      ? `/donor/donate/${serverWarning.matchedDonationId}`
      : `/donor/donations/${serverWarning.matchedDonationId}`
    : null;

  const localizedStatus = serverWarning?.matchedStatus
    ? t(`common:statuses.${serverWarning.matchedStatus}`, {
        defaultValue: serverWarning.matchedStatus,
      })
    : '';

  return (
    <div
      role="status"
      data-testid="duplicate-warning-notice"
      className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle size={15} className="text-amber-700 flex-shrink-0 mt-0.5" />
        <div className="flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <AssistHint
              variant="hint"
              label={
                showServer
                  ? t(`wizard.step1.duplicateWarning.badges.${serverWarning.level}`)
                  : t('wizard.step1.duplicateWarning.badges.inDraft')
              }
            />
          </div>

          {showServer && (
            <p className="font-medium text-amber-950">
              {serverWarning.matchedDonationCode
                ? t('wizard.step1.duplicateWarning.serverMessageWithCode', {
                    code: serverWarning.matchedDonationCode,
                    status: localizedStatus,
                  })
                : t('wizard.step1.duplicateWarning.serverMessageDraft', {
                    status: localizedStatus,
                  })}
            </p>
          )}

          {isExactServer && (
            <p className="text-[11px] font-semibold text-amber-900">
              {t('wizard.step1.duplicateWarning.exactSubmitRejectNote')}
            </p>
          )}

          {showLocal && (
            <p className="text-[11px] text-amber-900">
              {t('wizard.step1.duplicateWarning.inDraftMessage', {
                number: localWarning.otherIndex + 1,
              })}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-5">
        {editPath && (
          <Link
            to={editPath}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-950 font-medium transition-colors"
          >
            <span>{t('wizard.step1.duplicateWarning.editExisting')}</span>
            <ExternalLink size={12} />
          </Link>
        )}

        {showLocal && typeof onFocusDraftItem === 'function' && (
          <button
            type="button"
            onClick={() => onFocusDraftItem(localWarning.otherIndex)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100/70 text-amber-950 font-medium transition-colors"
          >
            {t('wizard.step1.duplicateWarning.viewOtherCard', {
              number: localWarning.otherIndex + 1,
            })}
          </button>
        )}

        {!isExactServer && typeof onContinueAnyway === 'function' && (
          <button
            type="button"
            onClick={onContinueAnyway}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-800 text-white font-medium transition-colors"
          >
            {t('wizard.step1.duplicateWarning.continueAnyway')}
          </button>
        )}
      </div>
    </div>
  );
}
