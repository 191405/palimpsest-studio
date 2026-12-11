import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Command, Lightning, Cpu, ArrowClockwise, ArrowRight, CaretDown, X, Shuffle } from '@phosphor-icons/react';
import { useStudio } from '../context/StudioContext';
import AnimatedSuggestionInput from './AnimatedSuggestionInput';

export const IOS_SPRING = {
  type: 'spring',
  stiffness: 460,
  damping: 35,
  mass: 0.78
};

export const IOS_SHEET_SPRING = {
  type: 'spring',
  stiffness: 390,
  damping: 38,
  mass: 0.85
};

/**
 * Wraps any route stage in a crisp Palimpsest clip-mask folio unveil (zero generic blur/bounce).
 */
export function IosStage({ children, stageKey = 'stage', className = '' }) {
  return (
    <motion.div
      key={stageKey}
      className={className}
      initial={{ opacity: 0, clipPath: 'inset(0% 0% 4% 0%)', y: 4 }}
      animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', y: 0 }}
      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Shared-element physics segmented control (`layoutId` sliding thumb).
 */
export function SpringSegBar({ id, options = [], value, onChange, fullWidth = false, size = 'md' }) {
  return (
    <div className="spring-seg-bar" style={fullWidth ? { width: '100%' } : undefined} role="tablist">
      {options.map(([optVal, optLabel, disabled]) => {
        const active = value === optVal;
        return (
          <button
            key={String(optVal)}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={Boolean(disabled)}
            onClick={() => onChange(optVal)}
            className={`spring-seg-btn ${active ? 'active' : ''}`}
            style={{
              flex: fullWidth ? 1 : undefined,
              padding: size === 'sm' ? '3.5px 8px' : '5px 11px',
              fontSize: size === 'sm' ? 11 : 11.75
            }}
          >
            {active && (
              <motion.span
                layoutId={`seg-thumb-${id}`}
                className="spring-seg-thumb"
                transition={IOS_SPRING}
              />
            )}
            <span>{optLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Smooth spring height + opacity collapsible drawer.
 */
export function SpringCollapse({ open, children }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          style={{ overflow: 'hidden' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Progressive Inline Command Surface:
 * Defaults to a quiet, non-intrusive 1-line launcher bar so pages never dump
 * multi-row AI forms and preset chip walls on load. Expands smoothly on demand.
 */
export function GenerativeComposer({
  eyebrow = 'Quick Draft',
  title = '',
  subtitle = '',
  placeholder = 'Specify parameters or pick a preset…',
  placeholders = null,
  presets = [],
  busy = false,
  actionLabel = 'Apply',
  onGenerate,
  secondaryAction = null,
  compact = false,
  defaultOpen = false
}) {
  const { provider } = useStudio();
  const [open, setOpen] = useState(defaultOpen);
  const [showPresets, setShowPresets] = useState(false);
  const [seed, setSeed] = useState('');
  const [fast, setFast] = useState(() => provider?.kind === 'local');

  const rotatingList = React.useMemo(() => {
    if (Array.isArray(placeholders) && placeholders.length > 0) return placeholders;
    const fromPresets = (presets || []).map(([lbl, pSeed]) => `Try "${lbl}" — ${pSeed}`).slice(0, 6);
    return [placeholder, ...fromPresets].filter(Boolean);
  }, [placeholder, placeholders, presets]);

  const trigger = (overrideSeed = null) => {
    const effective = overrideSeed !== null ? overrideSeed : seed;
    onGenerate?.(effective, fast);
  };

  const rollRandomPreset = () => {
    if (!presets.length) {
      trigger('');
      return;
    }
    const [, presetSeed] = presets[Math.floor(Math.random() * presets.length)];
    setSeed(presetSeed);
    trigger(presetSeed);
  };

  if (!open && !busy) {
    return (
      <div className="cmd-bar-collapsed">
        <button
          type="button"
          className="cmd-bar-collapsed-trigger"
          onClick={() => setOpen(true)}
          aria-expanded="false"
        >
          <Command size={13} weight="bold" style={{ color: 'var(--ink-soft)', flexShrink: 0 }} />
          <span className="cmd-bar-collapsed-title">{eyebrow}</span>
          {(title || subtitle) && (
            <span className="cmd-bar-collapsed-hint">
              · {title || subtitle}
            </span>
          )}
        </button>

        <div className="actions" style={{ gap: 5, flexShrink: 0 }}>
          {presets.length > 0 && (
            <button
              type="button"
              className="btn btn-xs btn-subtle"
              onClick={rollRandomPreset}
              title="Load a curated preset"
            >
              <Shuffle size={11} /> Sample
            </button>
          )}
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            onClick={() => setOpen(true)}
          >
            <span>Open</span>
            <CaretDown size={10} weight="bold" />
          </button>
          {secondaryAction}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      layout="position"
      transition={IOS_SPRING}
      className="cmd-bar-surface"
      style={compact ? { padding: '10px 12px', gap: 8 } : undefined}
    >
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <Command size={14} weight="bold" style={{ color: 'var(--ink-soft)', flexShrink: 0 }} />
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>{eyebrow}</span>
          {title && <span className="mini" style={{ color: 'var(--ink-muted)' }}>· {title}</span>}
        </div>

        <div className="actions" style={{ gap: 6 }}>
          <div className="spring-seg-bar" style={{ padding: 2 }}>
            <button
              type="button"
              className={`spring-seg-btn ${fast ? 'active' : ''}`}
              style={{ padding: '2.5px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setFast(true)}
              title="Instant context-aware draft"
            >
              {fast && <motion.span layoutId={`ai-mode-${eyebrow}`} className="spring-seg-thumb" transition={IOS_SPRING} />}
              <Lightning size={11} weight="regular" /> Preset
            </button>
            <button
              type="button"
              className={`spring-seg-btn ${!fast ? 'active' : ''}`}
              style={{ padding: '2.5px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => setFast(false)}
              title={`Run via configured model (${provider?.label || 'Model'})`}
            >
              {!fast && <motion.span layoutId={`ai-mode-${eyebrow}`} className="spring-seg-thumb" transition={IOS_SPRING} />}
              <Cpu size={11} weight="regular" /> Model
            </button>
          </div>
          {secondaryAction}
          {!defaultOpen && (
            <button
              type="button"
              className="btn-tool"
              style={{ width: 24, height: 24 }}
              onClick={() => setOpen(false)}
              aria-label="Collapse assistant bar"
              title="Collapse"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {subtitle && <div className="mini" style={{ color: 'var(--ink-soft)' }}>{subtitle}</div>}

      <div className="cmd-bar-input-row">
        <AnimatedSuggestionInput
          autoFocus={!defaultOpen}
          className="cmd-bar-input"
          value={seed}
          onChange={(e) => setSeed(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              trigger();
            }
          }}
          suggestions={rotatingList}
          intervalMs={2800}
          wrapperStyle={{ flex: '1 1 190px' }}
          inputStyle={{ width: '100%' }}
        />
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => trigger()}
          disabled={busy}
        >
          {busy ? <ArrowClockwise size={13} className="spin" /> : <ArrowRight size={13} weight="bold" />}
          <span>{busy ? 'Working…' : actionLabel}</span>
        </motion.button>
      </div>

      {presets.length > 0 && (
        <div>
          <div className="row">
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              style={{ padding: '2px 6px', fontSize: 11 }}
              onClick={() => setShowPresets((v) => !v)}
            >
              <span>{showPresets ? 'Hide presets ▴' : `Presets (${presets.length}) ▾`}</span>
            </button>
            <button
              type="button"
              className="btn btn-xs btn-subtle"
              disabled={busy}
              onClick={rollRandomPreset}
            >
              <Shuffle size={11} /> Sample
            </button>
          </div>
          <SpringCollapse open={showPresets}>
            <div className="actions" style={{ gap: 5, marginTop: 7 }}>
              {presets.map(([label, presetSeed]) => (
                <button
                  key={label}
                  type="button"
                  className="cmd-preset-chip"
                  disabled={busy}
                  onClick={() => {
                    setSeed(presetSeed);
                    trigger(presetSeed);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </SpringCollapse>
        </div>
      )}

      {busy && <div className="ai-progress-line" aria-hidden="true" />}
    </motion.div>
  );
}
