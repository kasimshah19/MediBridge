import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HelpCircle,
  X,
  Send,
  ThumbsUp,
  ThumbsDown,
  PhoneCall,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import { askHelp, sendHelpFeedback } from '../../api/help.api';
import { getApiErrorMessage } from '../../utils/apiError';
import Button from '../ui/Button';

function getRoleStarterPrompts(role, t) {
  if (role === 'ngo') {
    return [
      { id: 'faq_ngo_find_claim', text: t('helpAssistant.prompts.ngoFindClaim') },
      { id: 'faq_ngo_handover_scan', text: t('helpAssistant.prompts.ngoHandoverScan') },
      { id: 'faq_ngo_inventory', text: t('helpAssistant.prompts.ngoInventory') },
      { id: 'faq_expiry_rules', text: t('helpAssistant.prompts.expiryRules') },
    ];
  }
  if (role === 'pharmacist') {
    return [
      { id: 'faq_pharmacist_review', text: t('helpAssistant.prompts.pharmaQueue') },
      { id: 'faq_pharmacist_assist', text: t('helpAssistant.prompts.pharmaAssist') },
      { id: 'faq_expiry_rules', text: t('helpAssistant.prompts.expiryRules') },
    ];
  }
  // Donor + Admin default prompts
  return [
    { id: 'why_rejected', text: t('helpAssistant.prompts.whyRejected') },
    { id: 'status_check', text: t('helpAssistant.prompts.statusCheck') },
    { id: 'faq_donate', text: t('helpAssistant.prompts.howDonate') },
    { id: 'faq_scan', text: t('helpAssistant.prompts.howScan') },
    { id: 'faq_offer_ngo', text: t('helpAssistant.prompts.howOfferNgo') },
    { id: 'faq_qr_handover', text: t('helpAssistant.prompts.howQr') },
    { id: 'faq_what_accepted', text: t('helpAssistant.prompts.whatAccepted') },
  ];
}

export default function HelpWidget() {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  const { enabled } = useFeatureEnabled('helpAssistant');
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [turns, setTurns] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackByTurn, setFeedbackByTurn] = useState({});
  const inputRef = useRef(null);
  const scrollEndRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const tId = setTimeout(() => inputRef.current?.focus?.(), 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(tId);
    };
  }, [open]);

  useEffect(() => {
    if (turns.length > 0) {
      scrollEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [turns]);

  if (!enabled || !user) return null;

  const lang = ['en', 'hi', 'mr'].includes(i18n.language) ? i18n.language : 'en';
  const starterPrompts = getRoleStarterPrompts(user.role, t);

  const handleNavigate = (route) => {
    if (!route) return;
    setOpen(false);
    navigate(route);
  };

  const submitQuery = async (rawText, extraContext = {}) => {
    const clean = String(rawText || '').trim().slice(0, 200);
    if (!clean || asking) return;
    setErrorMsg('');
    setInput('');
    const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setTurns((prev) => [...prev, { id: turnId, query: clean, response: null }]);
    setAsking(true);

    try {
      const res = await askHelp({
        text: clean,
        context: {
          language: lang,
          ...extraContext,
        },
      });
      const payload = res?.data || null;
      setTurns((prev) =>
        prev.map((item) => (item.id === turnId ? { ...item, response: payload } : item))
      );
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, t('helpAssistant.askError')));
      setTurns((prev) => prev.filter((item) => item.id !== turnId));
    } finally {
      setAsking(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuery(input);
  };

  const handleFeedback = async (turnId, intentId, helpful) => {
    setFeedbackByTurn((prev) => ({
      ...prev,
      [turnId]: helpful ? 'yes' : 'no',
    }));
    try {
      await sendHelpFeedback({ intentId, helpful });
    } catch {
      // Non-blocking feedback counter
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="dashboard-help-btn"
        aria-label={t('helpAssistant.openAria')}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-900/10 bg-white px-2.5 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F4F4F5] transition-colors shrink-0 min-h-[36px]"
      >
        <HelpCircle size={15} className="text-[#0F766E] shrink-0" aria-hidden="true" />
        <span>{t('helpAssistant.buttonLabel')}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex justify-end bg-neutral-900/40"
            onClick={() => setOpen(false)}
          >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-assistant-title"
            data-testid="help-assistant-dialog"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md h-full bg-white shadow-xl border-l border-neutral-200 flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-[#F7F6F2]">
              <div className="flex items-center gap-2 min-w-0">
                <HelpCircle size={18} className="text-[#0F766E] shrink-0" aria-hidden="true" />
                <h2
                  id="help-assistant-title"
                  className="text-sm font-semibold text-slate-900 truncate"
                >
                  {t('helpAssistant.title')}
                </h2>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {turns.length > 0 && (
                  <button
                    type="button"
                    aria-label={t('helpAssistant.clearAria')}
                    onClick={() => {
                      setTurns([]);
                      setFeedbackByTurn({});
                      setErrorMsg('');
                    }}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 transition-colors"
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="help-close-btn"
                  aria-label={t('helpAssistant.closeAria')}
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 transition-colors"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Mandatory Disclosure Notice */}
            <div
              data-testid="help-disclaimer"
              className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 font-medium"
            >
              {t('helpAssistant.disclaimer')}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Donor Quick Action Shortcuts */}
              {user.role === 'donor' && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {t('helpAssistant.quickActionsLabel')}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-testid="help-quick-latest-donation"
                      onClick={() => handleNavigate('/donor/donations')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors"
                    >
                      <span>{t('helpAssistant.quickActions.latestDonation')}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="help-quick-handover-qr"
                      onClick={() => handleNavigate('/donor/handovers')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors"
                    >
                      <span>{t('helpAssistant.quickActions.handoverQr')}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="help-quick-nearby-ngos"
                      onClick={() => handleNavigate('/donor/nearby')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors"
                    >
                      <span>{t('helpAssistant.quickActions.findNearbyNgos')}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* Suggested Questions / FAQ Chips */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {t('helpAssistant.topicsLabel')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {starterPrompts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`help-topic-${p.id}`}
                      onClick={() => submitQuery(p.text)}
                      disabled={asking}
                      className="text-left rounded-full border border-teal-200 bg-teal-50/70 hover:bg-teal-100 px-3 py-1.5 text-xs font-medium text-teal-900 transition-colors"
                    >
                      {p.text}
                    </button>
                  ))}
                </div>
              </div>

              {/* Conversation Turns (kept strictly in React memory, never stored locally) */}
              {turns.map((turn, idx) => {
                const resp = turn.response;
                const vote = feedbackByTurn[turn.id];
                return (
                  <div key={turn.id} className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0F766E] text-white px-3.5 py-2 text-xs leading-relaxed">
                        {turn.query}
                      </div>
                    </div>

                    {!resp ? (
                      <div className="text-xs text-slate-500 italic">
                        {t('helpAssistant.searching')}
                      </div>
                    ) : (
                      <div
                        data-testid={`help-answer-${idx}`}
                        className="rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50/80 p-3.5 space-y-3 text-xs text-slate-800"
                      >
                        {(resp.answerBlocks || []).map((block, bIdx) => {
                          if (block.type === 'emergency') {
                            return (
                              <div
                                key={bIdx}
                                role="alert"
                                className="rounded-xl bg-rose-50 border border-rose-300 p-3 space-y-1.5 text-rose-950"
                              >
                                <p className="font-semibold flex items-center gap-1.5 text-rose-900">
                                  <PhoneCall size={14} aria-hidden="true" />
                                  <span>{block.title}</span>
                                </p>
                                <p className="leading-relaxed">{block.body}</p>
                              </div>
                            );
                          }
                          if (block.type === 'medical_redirect') {
                            return (
                              <div
                                key={bIdx}
                                role="status"
                                className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1.5 text-amber-950"
                              >
                                <p className="font-semibold flex items-center gap-1.5">
                                  <AlertTriangle size={14} aria-hidden="true" />
                                  <span>{block.title}</span>
                                </p>
                                <p className="leading-relaxed">{block.body}</p>
                              </div>
                            );
                          }
                          if (block.type === 'item_reason') {
                            return (
                              <div
                                key={bIdx}
                                className="rounded-xl bg-white border border-slate-200 p-3 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="font-semibold text-slate-900">
                                    {block.medicineName}
                                  </span>
                                  {block.donationCode && (
                                    <span className="font-mono text-[11px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                                      {block.donationCode}
                                    </span>
                                  )}
                                </div>
                                <ul className="space-y-1.5">
                                  {(block.reasons || []).map((r, rIdx) => (
                                    <li key={rIdx} className="space-y-0.5">
                                      <span className="inline-block font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                        {r.code}
                                      </span>
                                      <p className="text-slate-700 leading-relaxed">
                                        {r.explanation}
                                      </p>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            );
                          }
                          return (
                            <div key={bIdx} className="space-y-1.5">
                              {block.title && (
                                <p className="font-semibold text-slate-900">{block.title}</p>
                              )}
                              {block.body && (
                                <p className="text-slate-700 leading-relaxed">{block.body}</p>
                              )}
                              {Array.isArray(block.steps) && block.steps.length > 0 && (
                                <ul className="space-y-1 pl-4 list-disc text-slate-700">
                                  {block.steps.map((st, sIdx) => (
                                    <li key={sIdx}>{st}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}

                        {/* Quick Action Links */}
                        {Array.isArray(resp.actions) && resp.actions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {resp.actions.map((act) =>
                              act.href ? (
                                <a
                                  key={act.id}
                                  href={act.href}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white px-3 py-1.5 text-xs font-semibold transition-colors"
                                >
                                  <PhoneCall size={12} aria-hidden="true" />
                                  <span>{act.label}</span>
                                </a>
                              ) : (
                                <button
                                  key={`${act.id}-${act.route}`}
                                  type="button"
                                  onClick={() => handleNavigate(act.route)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 hover:border-teal-500 hover:text-teal-800 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors"
                                >
                                  <span>{act.label}</span>
                                  <ExternalLink size={11} aria-hidden="true" />
                                </button>
                              )
                            )}
                          </div>
                        )}

                        {/* Top-3 FAQ suggestions (especially on unknown fallback) */}
                        {Array.isArray(resp.topSuggestions) && resp.topSuggestions.length > 0 && (
                          <div className="pt-1 border-t border-slate-200/80 space-y-1.5">
                            <p className="text-[11px] font-medium text-slate-500">
                              {t('helpAssistant.relatedTopics')}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {resp.topSuggestions.map((sug) => (
                                <button
                                  key={sug.intentId}
                                  type="button"
                                  onClick={() => submitQuery(sug.title)}
                                  className="text-left rounded-lg bg-white border border-slate-200 hover:border-teal-400 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors"
                                >
                                  {sug.title}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Anonymous Feedback */}
                        {resp.feedbackAllowed && (
                          <div className="pt-1 border-t border-slate-200/80 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                            <span>{t('helpAssistant.wasHelpful')}</span>
                            {vote ? (
                              <span
                                data-testid={`help-feedback-thanks-${idx}`}
                                className="font-medium text-teal-800"
                              >
                                {t('helpAssistant.feedbackThanks')}
                              </span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  data-testid={`help-feedback-yes-${idx}`}
                                  aria-label={t('helpAssistant.helpfulYes')}
                                  onClick={() => handleFeedback(turn.id, resp.intent, true)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 px-2 py-1 text-slate-700"
                                >
                                  <ThumbsUp size={12} aria-hidden="true" />
                                  <span>{t('helpAssistant.yes')}</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`help-feedback-no-${idx}`}
                                  aria-label={t('helpAssistant.helpfulNo')}
                                  onClick={() => handleFeedback(turn.id, resp.intent, false)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 px-2 py-1 text-slate-700"
                                >
                                  <ThumbsDown size={12} aria-hidden="true" />
                                  <span>{t('helpAssistant.no')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {errorMsg && (
                <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                  {errorMsg}
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Footer Input */}
            <form
              onSubmit={handleFormSubmit}
              className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                data-testid="help-question-input"
                aria-label={t('helpAssistant.inputAria')}
                placeholder={t('helpAssistant.inputPlaceholder')}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={200}
                disabled={asking}
                className="flex-1 min-w-0 min-h-[40px] rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E]"
              />
              <Button
                type="submit"
                size="sm"
                data-testid="help-send-btn"
                aria-label={t('helpAssistant.sendAria')}
                disabled={asking || !input.trim()}
                className="min-h-[40px] shrink-0"
              >
                <Send size={14} aria-hidden="true" />
              </Button>
            </form>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}
