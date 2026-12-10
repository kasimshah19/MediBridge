import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Accessible multi-step wizard stepper with progress indicators.
 */
export default function Stepper({ steps = [], currentStep = 1, onStepClick }) {
  const progressPercent =
    steps.length > 1 ? ((currentStep - 1) / (steps.length - 1)) * 100 : 0;

  return (
    <div className="w-full">
      <div className="relative mb-6">
        <div className="absolute top-4 left-0 right-0 h-0.5 bg-neutral-200 z-0" />
        <div
          className="absolute top-4 left-0 h-0.5 bg-[#0F766E] z-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ width: `${progressPercent}%` }}
        />

        <div className="relative z-10 flex justify-between">
          {steps.map((step, index) => {
            const stepNumber = index + 1;
            const isCompleted = stepNumber < currentStep;
            const isCurrent = stepNumber === currentStep;

            return (
              <button
                key={step.id || index}
                type="button"
                disabled={!isCompleted && !isCurrent}
                onClick={() => onStepClick && isCompleted && onStepClick(stepNumber)}
                className={cn(
                  'flex flex-col items-center focus-ring rounded-lg',
                  isCompleted ? 'cursor-pointer' : 'cursor-default'
                )}
              >
                <div
                  className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium tabular-nums transition-colors duration-150 border',
                    isCompleted && 'bg-[#0F766E] border-[#0F766E] text-white',
                    isCurrent && 'bg-white border-[#0F766E] text-[#0F766E]',
                    !isCompleted && !isCurrent && 'bg-white border-neutral-300 text-text-muted'
                  )}
                >
                  {isCompleted ? <Check size={14} strokeWidth={2} /> : stepNumber}
                </div>
                <span
                  className={cn(
                    'mt-2 text-xs hidden sm:block transition-colors',
                    isCurrent ? 'text-[#171717] font-medium' : 'text-text-muted'
                  )}
                >
                  {step.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
