import { useState, useEffect, useRef } from 'react';
import { createActionKeyTracker } from '../../utils/idempotency';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  HeartHandshake,
  Inbox,
  Send,
  CheckCircle2,
  Archive,
  RefreshCw,
  Search,
  Filter,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import {
  getMyClaims,
  acceptClaim,
  declineClaim,
  withdrawClaim,
  cancelClaim,
} from '../../api/claim.api';
import { getMyTransfers } from '../../api/transfer.api';
import ClaimCard from '../../components/matching/ClaimCard';
import HandoverDetailsDrawer from '../../components/matching/HandoverDetailsDrawer';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import { MatchingArtwork } from '../../components/illustrations/EditorialArtwork';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';

const TABS = [
  { key: 'incoming', icon: Inbox },
  { key: 'outgoing', icon: Send },
  { key: 'accepted', icon: CheckCircle2 },
  { key: 'closed', icon: Archive },
];

export default function DonorMatches() {
  const { user } = useAuth();
  const { t } = useTranslation(['donor', 'common']);

  usePageMeta({ title: t('matches.pageTitle') });

  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'incoming';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [claims, setClaims] = useState([]);
  const [transferByClaimId, setTransferByClaimId] = useState({});
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });

  // Handover drawer state
  const [handoverClaimId, setHandoverClaimId] = useState(null);
  const [handoverPickupCoords, setHandoverPickupCoords] = useState(null);
  const [handoverDrawerOpen, setHandoverDrawerOpen] = useState(false);

  // Accept modal state
  const [acceptModalOpen, setAcceptModalOpen] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [acceptNote, setAcceptNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // Decline modal state
  const [declineModalOpen, setDeclineModalOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  // Cancel modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    fetchClaims();
  }, [currentTab, pagination.page]);

  const fetchClaims = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [res, transfersRes] = await Promise.all([
        getMyClaims({
          tab: currentTab,
          page: pagination.page,
          limit: 10,
        }),
        getMyTransfers({ limit: 50 }).catch(() => null),
      ]);
      setClaims(res.data?.claims || []);
      setPagination(res.data?.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
      const transfersList = transfersRes?.data?.transfers || [];
      const nextMap = {};
      for (const t of transfersList) {
        const cid = t.claimId?._id || t.claimId;
        if (cid) nextMap[String(cid)] = t;
      }
      setTransferByClaimId(nextMap);
    } catch (err) {
      setLoadError(true);
      toast.error(getApiErrorMessage(err, t('matches.loadError')));
    } finally {
      setLoading(false);
    }
  };

  const handleTabChange = (tabKey) => {
    setSearchParams({ tab: tabKey });
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  // Accept Flow
  const handleOpenAccept = (claim) => {
    setSelectedClaim(claim);
    setAcceptNote('');
    setAcceptModalOpen(true);
  };

  const actionLockRef = useRef(false);
  const actionKeyTrackerRef = useRef(createActionKeyTracker());

  const handleConfirmAccept = async (e) => {
    e.preventDefault();
    if (!selectedClaim || actionLockRef.current || submittingAction) return;
    const actionKey = `accept:${selectedClaim._id}`;
    const key = actionKeyTrackerRef.current.getKey(actionKey);
    actionLockRef.current = true;
    setSubmittingAction(true);
    try {
      await acceptClaim(selectedClaim._id, { note: acceptNote.trim() }, key);
      actionKeyTrackerRef.current.clearKey(actionKey);
      toast.success(t('matches.acceptSuccess'));
      setAcceptModalOpen(false);
      fetchClaims();
      // Directly open handover drawer to show contact details
      setHandoverClaimId(selectedClaim._id);
      setHandoverDrawerOpen(true);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matches.acceptError')));
    } finally {
      actionLockRef.current = false;
      setSubmittingAction(false);
    }
  };

  // Decline Flow
  const handleOpenDecline = (claim) => {
    setSelectedClaim(claim);
    setDeclineReason('');
    setDeclineModalOpen(true);
  };

  const handleConfirmDecline = async (e) => {
    e.preventDefault();
    if (!selectedClaim || actionLockRef.current || submittingAction) return;
    if (declineReason.trim().length < 5) {
      toast.error(t('matches.declineMinError'));
      return;
    }
    const actionKey = `decline:${selectedClaim._id}`;
    const key = actionKeyTrackerRef.current.getKey(actionKey);
    actionLockRef.current = true;
    setSubmittingAction(true);
    try {
      await declineClaim(selectedClaim._id, { reason: declineReason.trim() }, key);
      actionKeyTrackerRef.current.clearKey(actionKey);
      toast.success(t('matches.declineSuccess'));
      setDeclineModalOpen(false);
      fetchClaims();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matches.declineError')));
    } finally {
      actionLockRef.current = false;
      setSubmittingAction(false);
    }
  };

  // Withdraw Flow
  const handleWithdraw = async (claim) => {
    if (!window.confirm(t('matches.withdrawConfirm', { code: claim.claimCode }))) return;
    try {
      await withdrawClaim(claim._id);
      toast.success(t('matches.withdrawSuccess'));
      fetchClaims();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matches.withdrawError')));
    }
  };

  // Cancel Flow
  const handleOpenCancel = (claim) => {
    setSelectedClaim(claim);
    setCancelReason('');
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!selectedClaim) return;
    if (cancelReason.trim().length < 10) {
      toast.error(t('matches.cancelMinError'));
      return;
    }
    setSubmittingAction(true);
    try {
      await cancelClaim(selectedClaim._id, { reason: cancelReason.trim() });
      toast.success(t('matches.cancelSuccess'));
      setCancelModalOpen(false);
      fetchClaims();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('matches.cancelError')));
    } finally {
      setSubmittingAction(false);
    }
  };

  // Handover coordinates drawer trigger
  const handleViewHandover = (claim) => {
    setHandoverClaimId(claim._id);
    setHandoverPickupCoords(claim?.donationId?.location || null);
    setHandoverDrawerOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t('matches.title')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {t('matches.subtitle')}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 space-x-1 sm:space-x-4 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => handleTabChange(tab.key)}
              className={`flex items-center gap-2 py-3 px-3 sm:px-4 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-teal-600 text-primary-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t(`matches.tabs.${tab.key}`)}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3">
          <Spinner size="lg" />
          <span className="text-xs text-text-muted">{t('matches.loading')}</span>
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-neutral-900/8 bg-white p-6 space-y-3">
          <p role="alert" className="text-sm text-[#525252]">{t('matches.loadError')}</p>
          <Button variant="outline" size="sm" onClick={fetchClaims}>{t('matches.tryAgain')}</Button>
        </div>
      ) : claims.length === 0 ? (
        <EmptyState
          icon={HeartHandshake}
          illustration={currentTab === 'incoming' ? <MatchingArtwork /> : null}
          action={
            currentTab === 'incoming' || currentTab === 'outgoing' ? (
              <Link to="/donor/nearby">
                <Button variant="outline" size="sm">{t('matches.findNearby')}</Button>
              </Link>
            ) : null
          }
          title={
            currentTab === 'incoming'
              ? t('matches.empty.incomingTitle')
              : currentTab === 'outgoing'
              ? t('matches.empty.outgoingTitle')
              : currentTab === 'accepted'
              ? t('matches.empty.acceptedTitle')
              : t('matches.empty.closedTitle')
          }
          description={
            currentTab === 'incoming'
              ? t('matches.empty.incomingDesc')
              : currentTab === 'outgoing'
              ? t('matches.empty.outgoingDesc')
              : currentTab === 'accepted'
              ? t('matches.empty.acceptedDesc')
              : t('matches.empty.closedDesc')
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {claims.map((claim) => (
            <ClaimCard
              key={claim._id}
              claim={claim}
              userRole="donor"
              userId={user?._id}
              transfer={transferByClaimId[String(claim._id)] || null}
              onAccept={handleOpenAccept}
              onDecline={handleOpenDecline}
              onWithdraw={handleWithdraw}
              onCancel={handleOpenCancel}
              onViewHandover={handleViewHandover}
            />
          ))}
        </div>
      )}

      {/* Accept Modal */}
      <Modal
        isOpen={acceptModalOpen}
        onClose={() => setAcceptModalOpen(false)}
        title={t('matches.acceptModal.title')}
      >
        <form onSubmit={handleConfirmAccept} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            {t('matches.acceptModal.descBefore')}
            <strong>{selectedClaim?.organizationId?.name}</strong>
            {t('matches.acceptModal.descAfter')}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1.5">
              {t('matches.acceptModal.noteLabel')}
            </label>
            <textarea
              rows={2}
              maxLength={300}
              placeholder={t('matches.acceptModal.notePlaceholder')}
              value={acceptNote}
              onChange={(e) => setAcceptNote(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAcceptModalOpen(false)}
              disabled={submittingAction}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="bg-emerald-700 hover:bg-emerald-800"
              disabled={submittingAction}
            >
              {submittingAction ? t('matches.acceptModal.accepting') : t('matches.acceptModal.confirm')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Decline Modal */}
      <Modal
        isOpen={declineModalOpen}
        onClose={() => setDeclineModalOpen(false)}
        title={t('matches.declineModal.title')}
      >
        <form onSubmit={handleConfirmDecline} className="space-y-4">
          <p className="text-xs text-slate-600">
            {t('matches.declineModal.desc')}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1.5">
              {t('matches.declineModal.reasonLabel')}
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              maxLength={300}
              placeholder={t('matches.declineModal.placeholder')}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            <span className="text-xs text-text-muted block text-right">
              {t('matches.declineModal.charCount', { count: declineReason.length })}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeclineModalOpen(false)}
              disabled={submittingAction}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="bg-rose-600 hover:bg-rose-700"
              disabled={submittingAction || declineReason.trim().length < 5}
            >
              {submittingAction ? t('matches.declineModal.declining') : t('matches.declineModal.confirm')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title={t('matches.cancelModal.title')}
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <p className="text-xs text-slate-600">
            {t('matches.cancelModal.desc')}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1.5">
              {t('matches.cancelModal.reasonLabel')}
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={300}
              placeholder={t('matches.cancelModal.placeholder')}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            <span className="text-xs text-text-muted block text-right">
              {t('matches.cancelModal.charCountMin', { count: cancelReason.length })}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCancelModalOpen(false)}
              disabled={submittingAction}
            >
              {t('common:actions.back')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="bg-rose-600 hover:bg-rose-700"
              disabled={submittingAction || cancelReason.trim().length < 10}
            >
              {submittingAction ? t('matches.cancelModal.cancelling') : t('matches.cancelModal.confirm')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Handover Details Drawer */}
      <HandoverDetailsDrawer
        isOpen={handoverDrawerOpen}
        onClose={() => setHandoverDrawerOpen(false)}
        claimId={handoverClaimId}
        userRole="donor"
        pickupCoordinates={handoverPickupCoords}
      />
    </div>
  );
}
