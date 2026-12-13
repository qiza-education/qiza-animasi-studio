/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - ADAPTIVE 5-STEP WIZARD PROGRESS
 * File: src/components/wizard/WizardProgress.tsx
 */

import React from 'react';
import { Check, Clapperboard, Lightbulb, Mic, Monitor, Palette } from 'lucide-react';

export type WizardStep = 1 | 2 | 3 | 4 | 5;

interface WizardProgressProps {
  currentStep: WizardStep;
  maxVisitedStep: WizardStep;
  onSelectStep: (step: WizardStep) => void;
}

export const WIZARD_STEPS: {
  num: WizardStep;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { num: 1, label: 'Ide Cerita', icon: Lightbulb },
  { num: 2, label: 'Gaya Visual', icon: Palette },
  { num: 3, label: 'Suara Karakter', icon: Mic },
  { num: 4, label: 'Layar & Durasi', icon: Monitor },
  { num: 5, label: 'Sutradara & Render', icon: Clapperboard }
];

export const WizardProgress: React.FC<WizardProgressProps> = ({
  currentStep,
  maxVisitedStep,
  onSelectStep
}) => {
  const activeStepMeta =
    WIZARD_STEPS.find((s) => s.num === currentStep) || WIZARD_STEPS[0];

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-4 border border-amber-100 shadow-xs">
      {/* Mobile Compact Progress Header (< 768px) */}
      <div className="md:hidden space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-900">
            Langkah {currentStep} dari 5 ·{' '}
            <span className="text-amber-600">{activeStepMeta.label}</span>
          </span>
          <span className="text-[11px] font-bold text-slate-400 tabular-nums">
            {Math.round((currentStep / 5) * 100)}%
          </span>
        </div>

        {/* 5 Tappable Progress Segments */}
        <div className="grid grid-cols-5 gap-1.5">
          {WIZARD_STEPS.map((step) => {
            const isActive = currentStep === step.num;
            const isDone = currentStep > step.num;
            const isClickable = step.num <= maxVisitedStep;
            return (
              <button
                key={step.num}
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onSelectStep(step.num)}
                aria-label={`Langkah ${step.num}: ${step.label}`}
                className={`h-2.5 rounded-full transition-all ${
                  isActive
                    ? 'bg-amber-500'
                    : isDone
                    ? 'bg-emerald-500 cursor-pointer'
                    : isClickable
                    ? 'bg-amber-200 cursor-pointer'
                    : 'bg-slate-200 cursor-not-allowed'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Desktop 5-Step Horizontal Stepper (>= 768px) */}
      <div className="hidden md:flex items-center justify-between gap-2">
        {WIZARD_STEPS.map((step, idx) => {
          const Icon = step.icon;
          const isActive = currentStep === step.num;
          const isDone = currentStep > step.num;
          const isClickable = step.num <= maxVisitedStep;

          return (
            <React.Fragment key={step.num}>
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onSelectStep(step.num)}
                className={`flex-1 flex items-center gap-2.5 py-2.5 px-3 rounded-2xl transition-all min-w-0 ${
                  isActive
                    ? 'bg-amber-500 text-white shadow-md shadow-amber-500/20 cursor-pointer'
                    : isDone
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                    : isClickable
                    ? 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 cursor-pointer'
                    : 'bg-slate-50/70 text-slate-400 border border-slate-100 cursor-not-allowed'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-extrabold ${
                    isActive
                      ? 'bg-white text-amber-600'
                      : isDone
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white text-slate-500 border border-slate-200'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-4 h-4 stroke-[3]" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>
                <div className="text-left min-w-0">
                  <div
                    className={`text-[10px] font-extrabold uppercase tracking-wider ${
                      isActive ? 'text-amber-100' : 'text-slate-400'
                    }`}
                  >
                    Langkah {step.num}
                  </div>
                  <div className="text-xs font-extrabold truncate">{step.label}</div>
                </div>
              </button>

              {idx < WIZARD_STEPS.length - 1 && (
                <div
                  className={`w-3 lg:w-5 h-0.5 rounded-full shrink-0 ${
                    currentStep > step.num ? 'bg-emerald-300' : 'bg-slate-200'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
