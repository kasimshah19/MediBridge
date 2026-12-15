import { useTranslation } from 'react-i18next';
import AssistHint from './AssistHint';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';

/**
 * Displays smart-search assistive chips ("Including similar names",
 * same active ingredient note, and clickable "Did you mean ...?" suggestion).
 * Renders nothing when FEATURE_NAME_NORMALIZATION is off or no assist is present.
 */
export default function SearchAssistChip({
  searchAssist = null,
  onSelectDidYouMean = null,
  className = '',
}) {
  const { t } = useTranslation('common');
  const { enabled: nameNormEnabled } = useFeatureEnabled('nameNormalization');

  if (!nameNormEnabled || !searchAssist) return null;

  const showSimilar = Boolean(searchAssist.includingSimilarNames);
  const genericLabel = searchAssist.matchedViaGeneric || null;
  const matchedTerms = Array.isArray(searchAssist.matchedTerms)
    ? searchAssist.matchedTerms.filter(Boolean).slice(0, 4)
    : [];
  const didYouMean = searchAssist.didYouMean || null;

  if (!showSimilar && !genericLabel && !didYouMean && matchedTerms.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-xs ${className}`}
      data-testid="search-assist-chip"
    >
      {(showSimilar || genericLabel || matchedTerms.length > 0) && (
        <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-teal-50/90 border border-teal-200 px-2.5 py-1 text-teal-900">
          <AssistHint variant="suggestion" label={t('assist.includingSimilarNames')} />
          {genericLabel && (
            <span className="text-[11px] font-medium text-teal-700">
              {t('assist.sameActiveIngredient', { generic: genericLabel })}
            </span>
          )}
          {matchedTerms.length > 0 && (
            <span className="text-[11px] text-teal-800/90">
              {`(${matchedTerms.join(', ')})`}
            </span>
          )}
        </span>
      )}

      {didYouMean?.displayName && typeof onSelectDidYouMean === 'function' && (
        <button
          type="button"
          onClick={() => onSelectDidYouMean(didYouMean.displayName)}
          className="inline-flex items-center gap-1.5 min-h-[32px] rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2.5 py-1 text-amber-900 font-medium transition-colors"
        >
          <span>{t('assist.didYouMean', { name: didYouMean.displayName })}</span>
        </button>
      )}
    </div>
  );
}
