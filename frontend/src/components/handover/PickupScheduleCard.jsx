import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  CalendarPlus,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  QrCode,
  History,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getPickupByTransfer,
  proposePickupSlots,
  confirmPickupSlot,
  declinePickupProposals,
  reschedulePickup,
  reportPickupNoShow,
  downloadPickupIcs,
} from '../../api/pickup.api';
import { usePublicConfig, isFeatureEnabled } from '../../hooks/usePublicConfig';
import { getIntlLocale } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import Modal from '../ui/Modal';
import ReportProblemButton from '../safety/ReportProblemButton';

const DURATION_OPTIONS = [30, 60, 90, 120, 180];
const NO_SHOW_REASON_CODES = [
  'NOT_AT_LOCATION',
  'UNREACHABLE',
  'WRONG_TIMING',
  'CLOSED_PREMISES',
  'OTHER',
];

function getIstDateString(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function buildIsoFromIstDateTime(dateStr, timeStr, durationMins) {
  if (!dateStr || !timeStr) return null;
  const start = new Date(`${dateStr}T${timeStr}:00+05:30`);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + durationMins * 60 * 1000);
  return {
    startAt: start.toISOString(),
    endAt: end.toISOString(),
  };
}

function formatCountdownParts(targetDate) {
  const diffMs = new Date(targetDate).getTime() - Date.now();
  if (diffMs <= 0) return { past: true, days: 0, hours: 0, minutes: 0 };
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const minutes = totalMins % 60;
  return { past: false, days, hours, minutes };
}

function getStatusBadgeVariant(status) {
  switch (status) {
    case 'confirmed':
      return 'success';
    case 'completed':
      return 'success';
    case 'reschedule_requested':
      return 'warning';
    case 'no_show_donor':
    case 'no_show_org':
    case 'cancelled':
      return 'danger';
    case 'expired':
      return 'neutral';
    default:
      return 'info';
  }
}

export default function PickupScheduleCard({
  transferId,
  transferCode = '',
  transferStatus = 'scheduled',
  role = 'donor', // 'donor' | 'ngo'
  compact = false,
  onOpenCancelMatch = null,
}) {
  const { t, i18n } = useTranslation('common');
  const { config } = usePublicConfig();
  const navigate = useNavigate();
  const intlLocale = getIntlLocale(i18n.language);

  const pickupsEnabled = isFeatureEnabled(config, 'pickups');

  const [pickup, setPickup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showBuilder, setShowBuilder] = useState(!compact);
  const [showTimeline, setShowTimeline] = useState(false);

  // Proposal builder inputs
  const todayIst = useMemo(() => getIstDateString(new Date()), []);
  const maxDateIst = useMemo(
    () => getIstDateString(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)),
    []
  );
  const [slotDate, setSlotDate] = useState(todayIst);
  const [slotStartTime, setSlotStartTime] = useState('10:00');
  const [slotDuration, setSlotDuration] = useState(60);
  const [draftSlots, setDraftSlots] = useState([]);

  // Modals (Reschedule & Report No-Show)
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [noShowModalOpen, setNoShowModalOpen] = useState(false);
  const [noShowReasonCode, setNoShowReasonCode] = useState('NOT_AT_LOCATION');
  const [noShowNote, setNoShowNote] = useState('');

  const myActorRole = role === 'donor' ? 'donor' : 'org';

  const loadPickup = useCallback(async () => {
    if (!transferId || !pickupsEnabled) return;
    setLoading(true);
    try {
      const res = await getPickupByTransfer(transferId);
      setPickup(res?.data?.pickup || null);
    } catch {
      setPickup(null);
    } finally {
      setLoading(false);
    }
  }, [transferId, pickupsEnabled]);

  useEffect(() => {
    loadPickup();
  }, [loadPickup]);

  const formatIstSlot = useCallback(
    (startAt, endAt) => {
      const s = new Date(startAt);
      const e = new Date(endAt);
      const dateLabel = s.toLocaleDateString(intlLocale, {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const startTime = s.toLocaleTimeString(intlLocale, {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      });
      const endTime = e.toLocaleTimeString(intlLocale, {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      });
      return t('pickup.slotWindow', { date: dateLabel, start: startTime, end: endTime });
    },
    [intlLocale, t]
  );

  if (!pickupsEnabled || !transferId) return null;

  if (loading) {
    return (
      <Card className="p-4 border border-slate-200 bg-white">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Spinner size="sm" />
          <span>{t('pickup.loading')}</span>
        </div>
      </Card>
    );
  }

  if (!pickup) return null;

  const isClosed =
    ['completed', 'cancelled', 'no_show_donor', 'no_show_org', 'expired'].includes(pickup.status) ||
    ['completed', 'cancelled'].includes(transferStatus);

  const proposals = pickup.proposals || [];
  const hasIncomingProposals = proposals.length > 0 && pickup.activeRoundBy !== myActorRole;
  const waitingForOtherConfirm = proposals.length > 0 && pickup.activeRoundBy === myActorRole;
  const canPropose =
    !isClosed &&
    ['proposed', 'reschedule_requested'].includes(pickup.status) &&
    !hasIncomingProposals &&
    !waitingForOtherConfirm &&
    (pickup.limits?.remainingProposalRounds ?? 0) > 0;

  const handleAddDraftSlot = () => {
    if (draftSlots.length >= 3) {
      toast.error(t('pickup.maxSlotsError'));
      return;
    }
    const built = buildIsoFromIstDateTime(slotDate, slotStartTime, slotDuration);
    if (!built) {
      toast.error(t('pickup.invalidTimeError'));
      return;
    }
    setDraftSlots((prev) => [...prev, { ...built, duration: slotDuration }]);
  };

  const handleSendProposals = async () => {
    const payloadSlots =
      draftSlots.length > 0
        ? draftSlots.map((s) => ({ startAt: s.startAt, endAt: s.endAt }))
        : [buildIsoFromIstDateTime(slotDate, slotStartTime, slotDuration)].filter(Boolean);

    if (payloadSlots.length === 0) {
      toast.error(t('pickup.invalidTimeError'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await proposePickupSlots(transferId, { slots: payloadSlots });
      setPickup(res?.data?.pickup || null);
      setDraftSlots([]);
      toast.success(t('pickup.toasts.proposed'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSlot = async (slotId) => {
    setSubmitting(true);
    try {
      const res = await confirmPickupSlot(transferId, slotId);
      setPickup(res?.data?.pickup || null);
      toast.success(t('pickup.toasts.confirmed'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
      await loadPickup();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeclineProposals = async () => {
    setSubmitting(true);
    try {
      const res = await declinePickupProposals(transferId, {});
      setPickup(res?.data?.pickup || null);
      setShowBuilder(true);
      toast.success(t('pickup.toasts.declined'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReschedule = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await reschedulePickup(transferId, { reason: rescheduleReason.trim() });
      setPickup(res?.data?.pickup || null);
      setRescheduleModalOpen(false);
      setRescheduleReason('');
      setShowBuilder(true);
      toast.success(t('pickup.toasts.rescheduled'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNoShow = async (e) => {
    e.preventDefault();
    if (noShowNote.trim().length < 10) {
      toast.error(t('pickup.noShow.noteMinError'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await reportPickupNoShow(transferId, {
        reasonCode: noShowReasonCode,
        note: noShowNote.trim(),
      });
      setPickup(res?.data?.pickup || null);
      setNoShowModalOpen(false);
      setNoShowNote('');
      toast.success(t('pickup.toasts.noShowReported'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadIcs = async () => {
    try {
      await downloadPickupIcs(transferId, pickup.transferCode || transferCode);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('pickup.toasts.actionError')));
    }
  };

  const handleGoToQr = () => {
    if (role === 'donor') {
      navigate(`/donor/handovers/${transferId}`);
    } else {
      navigate(`/ngo/handover/scan?code=${encodeURIComponent(pickup.transferCode || transferCode)}`);
    }
  };

  const countdown =
    pickup.status === 'confirmed' && pickup.confirmedSlot?.startAt
      ? formatCountdownParts(pickup.confirmedSlot.startAt)
      : null;

  return (
    <Card className="p-5 border border-slate-200 bg-white space-y-4" data-testid="pickup-schedule-card">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="p-2 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-900">{t('pickup.title')}</h3>
              <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                {pickup.pickupCode}
              </span>
              <Badge color={getStatusBadgeVariant(pickup.status)} data-testid="pickup-status-badge">
                {t(`pickup.statuses.${pickup.status}`)}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{t('pickup.deadlinePolicyNote')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ReportProblemButton
            targetType="pickup"
            targetId={pickup._id}
            defaultCategory="no_show"
          />
          {compact && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setShowBuilder((prev) => !prev)}
            >
              {showBuilder ? <ChevronUp className="w-3.5 h-3.5 mr-1" /> : <ChevronDown className="w-3.5 h-3.5 mr-1" />}
              <span>{showBuilder ? t('pickup.collapse') : t('pickup.manageTime')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Preferred time hint */}
      {pickup.preferredTimeSlot && !isClosed && (
        <div className="text-xs px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
          <span>{t('pickup.preferredSlotHint', { slot: pickup.preferredTimeSlot })}</span>
        </div>
      )}

      {/* Confirmed Slot Summary */}
      {pickup.status === 'confirmed' && pickup.confirmedSlot?.startAt && (
        <div
          className="p-4 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 space-y-3"
          data-testid="pickup-confirmed-box"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#0F766E]">{t('pickup.confirmedHeading')}</p>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">
                {formatIstSlot(pickup.confirmedSlot.startAt, pickup.confirmedSlot.endAt)}
              </p>
              {countdown && !countdown.past && (
                <p className="text-xs text-slate-600 mt-1">
                  {t('pickup.startsIn', {
                    days: countdown.days,
                    hours: countdown.hours,
                    minutes: countdown.minutes,
                  })}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadIcs}
                data-testid="pickup-ics-btn"
                className="min-h-[38px]"
              >
                <CalendarPlus className="w-3.5 h-3.5 mr-1.5" />
                <span>{t('pickup.addToCalendar')}</span>
              </Button>

              {(pickup.limits?.remainingReschedules ?? 0) > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRescheduleModalOpen(true)}
                  data-testid="pickup-reschedule-btn"
                  className="min-h-[38px]"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                  <span>{t('pickup.rescheduleBtn')}</span>
                </Button>
              ) : (
                <span className="text-xs text-amber-700 font-medium">
                  {t('pickup.rescheduleLimitReached')}
                </span>
              )}
            </div>
          </div>

          {/* Post-meeting Feedback Prompt ("Did the handover happen?") */}
          {(pickup.canPromptFeedback || pickup.canReportNoShow) && (
            <div
              className="pt-3 border-t border-[#0F766E]/20 space-y-2.5"
              data-testid="pickup-postmeeting-prompt"
            >
              <p className="text-xs font-semibold text-slate-900">{t('pickup.promptQuestion')}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="xs"
                  onClick={handleGoToQr}
                >
                  <QrCode className="w-3.5 h-3.5 mr-1" />
                  <span>{t('pickup.actions.goToQr')}</span>
                </Button>

                {(pickup.limits?.remainingReschedules ?? 0) > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setRescheduleModalOpen(true)}
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                    <span>{t('pickup.rescheduleBtn')}</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="text-rose-700 border-rose-200 hover:bg-rose-50"
                  onClick={() => setNoShowModalOpen(true)}
                  data-testid="report-noshow-btn"
                >
                  <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                  <span>{t('pickup.actions.reportNoShow')}</span>
                </Button>

                {onOpenCancelMatch && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={onOpenCancelMatch}
                  >
                    <span>{t('pickup.actions.cancelMatch')}</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* No-Show Notice & Dispute Info */}
      {(pickup.status === 'no_show_donor' || pickup.status === 'no_show_org') && (
        <div
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs text-rose-900"
          data-testid="pickup-noshow-banner"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t(`pickup.statuses.${pickup.status}`)}</span>
          </div>
          {pickup.noShow?.note && <p>{pickup.noShow.note}</p>}
          <p className="text-rose-800">{t('pickup.noShow.disputeHint')}</p>
        </div>
      )}

      {/* Incoming Proposals from Other Party */}
      {!isClosed && hasIncomingProposals && (
        <div className="space-y-2.5" data-testid="pickup-incoming-proposals">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-700">
              {t('pickup.incomingProposalsHeading')}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={submitting}
              onClick={handleDeclineProposals}
              data-testid="decline-proposals-btn"
              className="text-rose-700 hover:bg-rose-50"
            >
              <XCircle className="w-3.5 h-3.5 mr-1" />
              <span>{t('pickup.declineAndCounterBtn')}</span>
            </Button>
          </div>
          <div className="space-y-2">
            {proposals.map((slot) => (
              <div
                key={slot._id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
              >
                <span className="text-xs font-medium text-slate-900">
                  {formatIstSlot(slot.startAt, slot.endAt)}
                </span>
                <Button
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={submitting}
                  onClick={() => handleConfirmSlot(slot._id)}
                  data-testid={`confirm-slot-btn-${slot._id}`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                  <span>{t('pickup.confirmSlotBtn')}</span>
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Waiting on Other Party */}
      {!isClosed && waitingForOtherConfirm && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2" data-testid="pickup-waiting-box">
          <p className="text-xs font-medium text-amber-900">{t('pickup.waitingOtherParty')}</p>
          <ul className="space-y-1 text-xs text-amber-800">
            {proposals.map((slot) => (
              <li key={slot._id}>{formatIstSlot(slot.startAt, slot.endAt)}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Proposal Builder */}
      {showBuilder && canPropose && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3" data-testid="pickup-proposal-builder">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800">{t('pickup.builderTitle')}</p>
            <span className="text-xs text-slate-500">
              {t('pickup.roundsCounter', {
                used: pickup.proposalRounds || 0,
                max: pickup.limits?.maxProposalRounds || 3,
              })}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${transferId}-pickup-date`} className="block text-xs font-medium text-slate-600 mb-1">
                {t('pickup.dateLabel')}
              </label>
              <input
                id={`${transferId}-pickup-date`}
                type="date"
                min={todayIst}
                max={maxDateIst}
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                data-testid="pickup-date-input"
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
              />
            </div>

            <div>
              <label htmlFor={`${transferId}-pickup-time`} className="block text-xs font-medium text-slate-600 mb-1">
                {t('pickup.startTimeLabel')}
              </label>
              <input
                id={`${transferId}-pickup-time`}
                type="time"
                min="07:00"
                max="20:30"
                value={slotStartTime}
                onChange={(e) => setSlotStartTime(e.target.value)}
                data-testid="pickup-time-input"
                className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-1.5">{t('pickup.durationLabel')}</p>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setSlotDuration(mins)}
                  data-testid={`pickup-duration-${mins}`}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    slotDuration === mins
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t('pickup.durationMins', { mins })}
                </button>
              ))}
            </div>
          </div>

          {draftSlots.length > 0 && (
            <div className="space-y-1.5">
              {draftSlots.map((slot, idx) => (
                <div
                  key={`${slot.startAt}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs"
                >
                  <span>{formatIstSlot(slot.startAt, slot.endAt)}</span>
                  <button
                    type="button"
                    aria-label={t('pickup.removeDraftAria')}
                    onClick={() => setDraftSlots((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={draftSlots.length >= 3}
              onClick={handleAddDraftSlot}
              data-testid="add-pickup-slot-btn"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              <span>{t('pickup.addSlotBtn')}</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={submitting}
              onClick={handleSendProposals}
              data-testid="submit-pickup-proposals-btn"
            >
              <span>{t('pickup.sendProposalsBtn')}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Proposal limit exhausted */}
      {!isClosed &&
        ['proposed', 'reschedule_requested'].includes(pickup.status) &&
        !hasIncomingProposals &&
        !waitingForOtherConfirm &&
        (pickup.limits?.remainingProposalRounds ?? 0) === 0 && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {t('pickup.proposalLimitReached')}
          </div>
        )}

      {/* History Timeline Toggle */}
      {Array.isArray(pickup.history) && pickup.history.length > 0 && (
        <div className="pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowTimeline((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <History className="w-3.5 h-3.5" />
            <span>{t('pickup.historyToggle', { count: pickup.history.length })}</span>
          </button>

          {showTimeline && (
            <ul className="mt-2.5 space-y-2 text-xs text-slate-600 pl-3 border-l-2 border-slate-200">
              {pickup.history.map((item, idx) => (
                <li key={item._id || idx} className="space-y-0.5">
                  <div className="font-medium text-slate-800">
                    {t(`pickup.statuses.${item.status}`)} ·{' '}
                    <span className="font-normal text-slate-500">
                      {new Date(item.at).toLocaleString(intlLocale, {
                        timeZone: 'Asia/Kolkata',
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  {item.note && <p className="text-slate-500">{item.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Reschedule Modal */}
      <Modal
        isOpen={rescheduleModalOpen}
        onClose={() => setRescheduleModalOpen(false)}
        title={t('pickup.rescheduleModalTitle')}
      >
        <form onSubmit={handleConfirmReschedule} className="space-y-4">
          <p className="text-xs text-slate-600">
            {t('pickup.rescheduleModalDesc', {
              remaining: pickup.limits?.remainingReschedules ?? 0,
            })}
          </p>
          <textarea
            aria-label={t('pickup.rescheduleReasonPlaceholder')}
            rows={2}
            maxLength={300}
            value={rescheduleReason}
            onChange={(e) => setRescheduleReason(e.target.value)}
            placeholder={t('pickup.rescheduleReasonPlaceholder')}
            className="w-full text-xs border border-slate-300 rounded-lg p-2.5"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRescheduleModalOpen(false)}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submitting} data-testid="confirm-reschedule-submit-btn">
              {t('pickup.confirmRescheduleBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Report No-Show Modal */}
      <Modal
        isOpen={noShowModalOpen}
        onClose={() => setNoShowModalOpen(false)}
        title={t('pickup.noShow.modalTitle')}
      >
        <form onSubmit={handleSubmitNoShow} className="space-y-4">
          <p className="text-xs text-slate-600">{t('pickup.noShow.modalDesc')}</p>
          <div>
            <label htmlFor={`${transferId}-noshow-reason`} className="block text-xs font-medium text-slate-700 mb-1">
              {t('pickup.noShow.reasonLabel')}
            </label>
            <select
              id={`${transferId}-noshow-reason`}
              value={noShowReasonCode}
              onChange={(e) => setNoShowReasonCode(e.target.value)}
              data-testid="noshow-reason-select"
              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
            >
              {NO_SHOW_REASON_CODES.map((code) => (
                <option key={code} value={code}>
                  {t(`pickup.noShow.reasons.${code}`)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${transferId}-noshow-note`} className="block text-xs font-medium text-slate-700 mb-1">
              {t('pickup.noShow.noteLabel')}
            </label>
            <textarea
              id={`${transferId}-noshow-note`}
              rows={3}
              required
              minLength={10}
              maxLength={400}
              value={noShowNote}
              onChange={(e) => setNoShowNote(e.target.value)}
              placeholder={t('pickup.noShow.notePlaceholder')}
              data-testid="noshow-note-input"
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setNoShowModalOpen(false)}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="danger" size="sm" loading={submitting} data-testid="submit-noshow-btn">
              {t('pickup.actions.reportNoShow')}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
