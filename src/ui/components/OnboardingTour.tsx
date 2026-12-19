import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Calendar, LayoutGrid, Scale, SlidersHorizontal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getTranslator } from '../../i18n/index.js';
import type { TranslationKey } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface OnboardingTourProps {
  open: boolean;
  locale: AppLocale;
  isSampleData: boolean;
  onClose: () => void;
  onComplete: (clearSample: boolean) => Promise<void>;
}

interface TourStepConfig {
  readonly icon: LucideIcon;
  readonly titleKey: TranslationKey;
  readonly bodyKey: TranslationKey;
}

const TOUR_STEPS: readonly TourStepConfig[] = [
  { icon: LayoutGrid, titleKey: 'tour.step1Title', bodyKey: 'tour.step1Body' },
  { icon: Scale, titleKey: 'tour.step2Title', bodyKey: 'tour.step2Body' },
  { icon: Calendar, titleKey: 'tour.step3Title', bodyKey: 'tour.step3Body' },
  { icon: SlidersHorizontal, titleKey: 'tour.step4Title', bodyKey: 'tour.step4Body' },
];

export function OnboardingTour({
  open,
  locale,
  isSampleData,
  onClose,
  onComplete,
}: OnboardingTourProps) {
  const t = getTranslator(locale);
  const [stepIndex, setStepIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (open) {
      dialogRef.current?.focus();
    } else {
      setStepIndex(0);
      setSubmitting(false);
      setCompleteError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const totalSteps = TOUR_STEPS.length;
  const activeStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  if (activeStep === undefined) {
    return null;
  }
  const StepIcon = activeStep.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  const handleComplete = async (clearSample: boolean): Promise<void> => {
    if (submitting) return;
    setSubmitting(true);
    setCompleteError(null);
    try {
      await onComplete(clearSample);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('calc.errorInvalid');
      setCompleteError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(18, 16, 14, 0.56)' }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-tour-title"
        aria-describedby="onboarding-tour-body"
        tabIndex={-1}
        className="bubble-card app-focus w-full max-w-md space-y-6 p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <span
            className="tab-nums inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
            style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-sec)' }}
          >
            {t('tour.stepLabel', { current: stepIndex + 1, total: totalSteps })}
          </span>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center rounded-full px-3 text-sm font-medium text-[var(--app-sec)] hover:text-[var(--app-text)]"
          >
            {t('tour.skip')}
          </button>
        </div>

        <div className="flex flex-col items-start gap-4">
          <span
            className="bubble-icon-badge h-14 w-14"
            style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-hero-ink)' }}
            aria-hidden="true"
          >
            <StepIcon className="h-7 w-7" />
          </span>
          <div className="space-y-2">
            <h2
              id="onboarding-tour-title"
              className="text-xl font-bold leading-snug text-[var(--app-text)]"
            >
              {t(activeStep.titleKey)}
            </h2>
            <p
              id="onboarding-tour-body"
              className="text-sm leading-relaxed text-[var(--app-sec)]"
            >
              {t(activeStep.bodyKey)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2" aria-hidden="true">
          {TOUR_STEPS.map((step, idx) => (
            <span
              key={step.titleKey}
              className="ease-craft h-2 rounded-full"
              style={{
                width: idx === stepIndex ? '1.5rem' : '0.5rem',
                backgroundColor: idx === stepIndex ? 'var(--app-hero-bg)' : 'var(--app-border)',
              }}
            />
          ))}
        </div>

        {completeError !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-neg)',
              color: 'var(--app-neg)',
            }}
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{completeError}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            disabled={isFirst || submitting}
            onClick={() => {
              setCompleteError(null);
              setStepIndex((prev) => Math.max(0, prev - 1));
            }}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-45"
          >
            {t('tour.prev')}
          </button>

          {!isLast ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setCompleteError(null);
                setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1));
              }}
              className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center rounded-full px-5 py-2 text-sm font-semibold"
            >
              {t('tour.next')}
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  void handleComplete(false);
                }}
                className={
                  isSampleData
                    ? 'app-focus ease-craft inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50'
                    : 'btn-accent app-focus inline-flex min-h-[44px] items-center justify-center rounded-full px-5 py-2 text-sm font-semibold'
                }
              >
                {t('tour.finishKeep')}
              </button>
              {isSampleData ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    void handleComplete(true);
                  }}
                  className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center rounded-full px-5 py-2 text-sm font-semibold"
                >
                  {t('tour.finishClear')}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
