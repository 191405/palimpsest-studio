import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import { LiquidProgressVein, PALIMPSEST_EASE } from './PalimpsestMotionEngine';

export const LIQUID_SPRING = {
  type: 'spring',
  stiffness: 340,
  damping: 31,
  mass: 0.85
};

/**
 * Progressive Single-Stage Container:
 * Renders ONE focused stage at a time with smooth directional morphing
 * so sections are never dumped onto a single vertical page.
 */
export function LiquidChamberStage({ stageKey, children, className = '' }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={stageKey}
        className={`liquid-chamber-stage ${className}`.trim()}
        initial={{ opacity: 0, clipPath: 'inset(0% 0% 6% 0% round 14px)', y: 5 }}
        animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 14px)', y: 0 }}
        exit={{ opacity: 0, clipPath: 'inset(4% 0% 0% 0% round 14px)', y: -4 }}
        transition={{ duration: 0.28, ease: PALIMPSEST_EASE }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Progressive Horizon Navigation Track with Strict Sequential Stage Gating:
 * When `gated` is true, Stage N cannot be clicked until Stages 0..N-1 have `done === true`.
 */
export function LiquidHorizonNav({
  id = 'liquid-horizon',
  steps = [],
  activeId,
  onSelect,
  gated = false,
  rightSlot = null
}) {
  const firstIncompleteIdx = steps.findIndex((s) => !s.done);

  const isStepUnlocked = (idx) => {
    if (!gated || idx === 0) return true;
    if (firstIncompleteIdx === -1) return true;
    return idx <= firstIncompleteIdx;
  };

  const doneCount = steps.filter((s) => s.done).length;
  const activeIndex = Math.max(0, steps.findIndex((s) => s.id === activeId));
  const veinProgress = steps.length > 0
    ? Math.max(Math.round(((activeIndex + 0.5) / steps.length) * 100), Math.round((doneCount / steps.length) * 100))
    : 0;

  return (
    <div className="stack" style={{ gap: 6 }}>
    <div className="liquid-horizon-shell">
      <div className="liquid-horizon-track" role="tablist" aria-label="Workflow stages">
        {steps.map((st, idx) => {
          const active = activeId === st.id;
          const unlocked = isStepUnlocked(idx);
          const locked = !unlocked;
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-disabled={locked}
              disabled={locked}
              title={
                locked
                  ? (steps[firstIncompleteIdx]?.requirementHint || `Complete Stage ${steps[firstIncompleteIdx]?.num || `0${firstIncompleteIdx + 1}`} first`)
                  : st.label
              }
              onClick={() => {
                if (unlocked) onSelect(st.id);
              }}
              className={`liquid-horizon-step ${active ? 'is-active' : ''} ${st.done ? 'is-done' : ''} ${locked ? 'is-locked' : ''}`}
            >
              {active && (
                <motion.span
                  layoutId={`horizon-lens-${id}`}
                  transition={LIQUID_SPRING}
                  className="liquid-horizon-lens"
                  aria-hidden="true"
                />
              )}
              <span className="liquid-horizon-num">
                {locked ? (
                  <Lock size={10} />
                ) : st.done && !active ? (
                  <Check size={11} strokeWidth={2.5} />
                ) : (
                  st.num || `0${idx + 1}`
                )}
              </span>
              <span className="liquid-horizon-copy">
                <span className="liquid-horizon-label">{st.label}</span>
                {st.summary && <span className="liquid-horizon-meta">{st.summary}</span>}
              </span>
              {active && (
                <motion.span
                  layoutId={`horizon-meniscus-${id}`}
                  transition={LIQUID_SPRING}
                  className="liquid-horizon-meniscus"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {rightSlot && <div className="liquid-horizon-right">{rightSlot}</div>}
    </div>
    <LiquidProgressVein
      progress={veinProgress}
      stepText={`0${activeIndex + 1} / 0${Math.max(1, steps.length)}`}
    />
    </div>
  );
}

/**
 * Directional Progressive Stage Footer (`← Back` · `Continue →`).
 * When `gated` is true, `Continue` is strictly disabled until the current stage is complete.
 */
export function ChamberFlowFooter({
  steps = [],
  activeId,
  onSelect,
  gated = false,
  finalActions = null,
  statusText = ''
}) {
  const idx = Math.max(0, steps.findIndex((s) => s.id === activeId));
  const curStep = steps[idx] || null;
  const prevStep = idx > 0 ? steps[idx - 1] : null;
  const nextStep = idx < steps.length - 1 ? steps[idx + 1] : null;
  const canAdvance = !gated || Boolean(curStep?.done);

  return (
    <div className="chamber-flow-footer">
      <div className="actions" style={{ gap: 10 }}>
        {prevStep && (
          <button
            type="button"
            className="btn btn-sm btn-subtle"
            onClick={() => onSelect(prevStep.id)}
          >
            <ArrowLeft size={13} />
            <span>Back</span>
          </button>
        )}
        <span className="mini">
          {!canAdvance && curStep?.requirementHint
            ? curStep.requirementHint
            : (statusText || `Stage ${idx + 1} of ${steps.length}`)}
        </span>
      </div>

      <div className="actions" style={{ gap: 8 }}>
        {nextStep ? (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!canAdvance}
            onClick={() => {
              if (canAdvance) onSelect(nextStep.id);
            }}
          >
            <span>{curStep?.ctaLabel || `Next: ${nextStep.label}`}</span>
            <ArrowRight size={13} />
          </button>
        ) : (
          finalActions
        )}
      </div>
    </div>
  );
}
