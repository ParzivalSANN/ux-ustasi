'use client';

import * as React from 'react';
import { motion } from 'framer-motion';

import { ClaudeBuddy } from '@/components/demo/ClaudeBuddy';

export type WorkflowStepNumber = 1 | 2 | 3;

export interface WorkflowStepMeta {
  step: WorkflowStepNumber;
  code: string;
  title: string;
  subtitle: string;
}

export const WORKFLOW_STEPS: readonly WorkflowStepMeta[] = [
  { step: 1, code: '01', title: 'Analiz', subtitle: 'Slop avı' },
  { step: 2, code: '02', title: 'Yerleştir', subtitle: 'Canlı deneme' },
  { step: 3, code: '03', title: 'Sonuç', subtitle: 'Yeni site' },
] as const;

export interface WorkflowStepperProps {
  currentStep: WorkflowStepNumber;
  completedSteps: readonly WorkflowStepNumber[];
  reducedMotion: boolean;
  hasWarningOnAudit?: boolean;
  onSelectStep: (step: WorkflowStepNumber) => void;
}

export function WorkflowStepper({
  currentStep,
  reducedMotion,
  hasWarningOnAudit = false,
  onSelectStep,
}: WorkflowStepperProps) {
  // Adım değişince maskot birkaç yüz ms yürür, sonra durur
  const [walking, setWalking] = React.useState(false);
  const [facing, setFacing] = React.useState<1 | -1>(1);
  const prevStep = React.useRef(currentStep);
  React.useEffect(() => {
    if (prevStep.current === currentStep || reducedMotion) return;
    setFacing(currentStep > prevStep.current ? 1 : -1);
    prevStep.current = currentStep;
    setWalking(true);
    const t = setTimeout(() => setWalking(false), 750);
    return () => clearTimeout(t);
  }, [currentStep, reducedMotion]);

  const progress = ((currentStep - 1) / (WORKFLOW_STEPS.length - 1)) * 100;

  return (
    <nav
      aria-label="3 adımlı çalışma akışı"
      data-workflow-stepper="true"
      className="relative w-full min-w-0 px-2 pt-12"
    >
      {/* parkur çizgisi */}
      <div
        aria-hidden="true"
        className="absolute left-[16.6%] right-[16.6%] top-[74px] h-1.5 rounded-full bg-[#efe4d6]"
      >
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-[#f2b84b] to-[#d97757]"
          initial={false}
          animate={{ width: `${progress}%` }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.7, ease: 'easeInOut' }}
        />
      </div>

      <ol className="relative grid grid-cols-3 m-0 p-0 list-none">
        {WORKFLOW_STEPS.map((item) => {
          const isCurrent = item.step === currentStep;
          const isCompleted = item.step < currentStep;
          const showAuditWarning = item.step === 3 && hasWarningOnAudit;

          return (
            <li key={item.step} className="relative flex justify-center min-w-0">
              {isCurrent ? (
                <motion.span
                  layoutId={reducedMotion ? undefined : 'stepper-buddy'}
                  transition={{ duration: 0.75, ease: 'easeInOut' }}
                  className="absolute -top-12 z-10"
                >
                  <ClaudeBuddy size={44} walking={walking} facing={facing} />
                </motion.span>
              ) : null}

              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                data-step-button={item.step}
                data-step-state={
                  isCurrent ? 'current' : isCompleted ? 'completed' : 'upcoming'
                }
                onClick={() => onSelectStep(item.step)}
                className="group flex flex-col items-center gap-1.5 rounded-2xl px-3 py-1 text-center"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-bold transition-all duration-300 ${
                    isCurrent
                      ? 'scale-110 border-[#d97757] bg-[#d97757] text-white shadow-[0_0_0_6px_rgba(217,119,87,0.18)]'
                      : isCompleted
                        ? 'border-[#d97757] bg-white text-[#d97757]'
                        : 'border-[#e5d7c4] bg-white text-[#6f655c] group-hover:border-[#d97757]'
                  }`}
                >
                  {isCompleted ? '✓' : item.step}
                </span>
                <span
                  className={`text-sm font-bold leading-tight ${
                    isCurrent ? 'text-[#1f1a17]' : 'text-[#6f655c]'
                  }`}
                >
                  {item.title}
                  {showAuditWarning ? (
                    <span className="ml-1.5 rounded-full bg-[#fff1f2] px-1.5 py-0.5 text-[10px] font-bold text-[#be123c]">
                      Uyarı
                    </span>
                  ) : null}
                </span>
                <span className="hidden sm:block text-[11px] text-[#6f655c]">
                  {item.subtitle}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
