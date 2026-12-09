import React from 'react';
import { Check, Clock, AlertCircle, HeartHandshake, QrCode, FileCheck2, Send, ShieldCheck } from 'lucide-react';
import usePublicConfig from '../../hooks/usePublicConfig';

const CLOSED_STATUSES = ['declined', 'expired', 'cancelled', 'withdrawn', 'superseded'];

/**
 * Derive current stepper position (1..6) and terminal state from a claim and optional transfer.
 */
export function deriveClaimFlowState(claim, transfer = null) {
  if (!claim) {
    return { currentStep: 1, terminalStatus: null, stateKey: 'default', label: 'Send offer' };
  }

  const status = claim.status;
  const transferStatus = transfer?.status;

  if (transferStatus === 'completed' || claim.donationId?.status === 'completed') {
    return {
      currentStep: 6,
      terminalStatus: 'completed',
      stateKey: 'completed',
      label: 'Completed',
    };
  }

  if (status === 'accepted') {
    if (transferStatus && ['scheduled', 'partially_completed'].includes(transferStatus)) {
      return {
        currentStep: 5,
        terminalStatus: null,
        stateKey: 'handover_scheduled',
        label: 'Handover scheduled',
      };
    }
    return {
      currentStep: 3,
      terminalStatus: null,
      stateKey: 'accepted',
      label: 'Accepted',
    };
  }

  if (CLOSED_STATUSES.includes(status)) {
    return {
      currentStep: 2,
      terminalStatus: status,
      stateKey: status,
      label: status.replace(/_/g, ' '),
    };
  }

  return {
    currentStep: 2,
    terminalStatus: null,
    stateKey: 'pending',
    label: 'Pending response',
  };
}

function getClosedReason(status) {
  switch (status) {
    case 'declined':
      return 'NGO declined this offer. Choose another nearby verified NGO.';
    case 'expired':
      return 'Response window expired without NGO confirmation. Choose another nearby verified NGO.';
    case 'withdrawn':
      return 'You withdrew this offer.';
    case 'cancelled':
      return 'This match was cancelled.';
    case 'superseded':
      return 'Another NGO accepted these medicines first.';
    default:
      return null;
  }
}

export default function OfferNextStepsStepper({
  currentStep = 1,
  terminalStatus = null,
  claimResponseTtlHours: ttlOverride,
  compact = false,
  className = '',
}) {
  const { config } = usePublicConfig();
  const ttlHours = ttlOverride ?? config?.claimResponseTtlHours;

  const step2Title = ttlHours
    ? `NGO accepts or declines within ${ttlHours} hours`
    : 'NGO accepts or declines within the response window';

  const steps = [
    { number: 1, title: 'Send offer', icon: Send },
    { number: 2, title: step2Title, icon: Clock },
    { number: 3, title: 'Contact details are shared with both sides', icon: ShieldCheck },
    {
      number: 4,
      title: 'Meet and hand over',
      subtitle: 'MediBridge does not deliver; you arrange the meeting',
      icon: HeartHandshake,
    },
    { number: 5, title: 'Show the handover QR, NGO confirms each item', icon: QrCode },
    { number: 6, title: 'Receipt and completion', icon: FileCheck2 },
  ];

  const isClosed = CLOSED_STATUSES.includes(terminalStatus);
  const isCompleted = terminalStatus === 'completed';

  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-slate-50/70 ${
        compact ? 'p-3' : 'p-4'
      } space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-800 tracking-tight">
          What happens next
        </h4>
        {isClosed ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 capitalize">
            <AlertCircle size={11} aria-hidden="true" />
            <span>{terminalStatus.replace(/_/g, ' ')}</span>
          </span>
        ) : isCompleted ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            <Check size={11} aria-hidden="true" />
            <span>Completed</span>
          </span>
        ) : (
          <span className="text-[11px] font-medium text-[#0F766E]">
            Step {currentStep} of {steps.length}
          </span>
        )}
      </div>

      {isClosed && (
        <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5">
          {getClosedReason(terminalStatus)}
        </p>
      )}

      <ol
        aria-label="What happens next"
        className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5' : 'space-y-2'}
      >
        {steps.map((step) => {
          const isStepClosedStop = isClosed && step.number === 2;
          const isDone = isCompleted
            ? true
            : isClosed
              ? step.number < 2
              : step.number < currentStep;
          const isActive = !isCompleted && !isClosed && step.number === currentStep;
          const StepIcon = step.icon;

          return (
            <li
              key={step.number}
              aria-current={isActive ? 'step' : undefined}
              data-step-state={
                isStepClosedStop
                  ? 'stopped'
                  : isDone
                    ? 'done'
                    : isActive
                      ? 'active'
                      : 'upcoming'
              }
              className={`flex items-start gap-2 rounded-lg transition-colors ${
                compact ? 'px-2 py-1.5 text-[11px]' : 'px-2.5 py-2 text-xs'
              } ${
                isStepClosedStop
                  ? 'bg-rose-50/90 border border-rose-200 text-rose-900'
                  : isActive
                    ? 'bg-teal-50 border border-[#0F766E]/30 text-[#115E59] font-medium'
                    : isDone
                      ? 'bg-white/90 border border-emerald-200/70 text-slate-700'
                      : 'bg-transparent border border-transparent text-slate-500'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-semibold mt-0.5 ${
                  isStepClosedStop
                    ? 'bg-rose-600 text-white'
                    : isDone
                      ? 'bg-emerald-600 text-white'
                      : isActive
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-slate-200 text-slate-600'
                }`}
              >
                {isDone ? (
                  <Check size={11} />
                ) : isStepClosedStop ? (
                  <AlertCircle size={11} />
                ) : (
                  step.number
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 leading-snug">
                  <StepIcon
                    size={12}
                    aria-hidden="true"
                    className={`shrink-0 ${
                      isStepClosedStop
                        ? 'text-rose-600'
                        : isActive
                          ? 'text-[#0F766E]'
                          : isDone
                            ? 'text-emerald-600'
                            : 'text-slate-400'
                    }`}
                  />
                  <span>{step.title}</span>
                </div>
                {step.subtitle && (
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {step.subtitle}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
