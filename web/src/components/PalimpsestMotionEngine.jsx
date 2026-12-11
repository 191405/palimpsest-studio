import React from 'react';
import { motion } from 'framer-motion';

/**
 * PALIMPSEST Archival & Calligraphic Motion Engine (Zero Generic AI Glows/Blobs):
 * Built around letterpress registration crop-marks, palimpsest clip-mask folio unveils,
 * and engraved vernier caliper scales.
 */

export const PALIMPSEST_EASE = [0.16, 1, 0.3, 1];

export const MENISCUS_SPRING = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.82
};

/**
 * Architectural Folio Marginalia Ruler:
 * Crisp 1px engraved millimeter ticks along the outer folio margin — zero blurred blobs.
 */
export function PalimpsestAmbientStrata({ subtle = true }) {
  return (
    <div className={`palimpsest-folio-ruler ${subtle ? 'is-subtle' : ''}`} aria-hidden="true">
      <div className="folio-ruler-rail is-left" />
      <div className="folio-ruler-rail is-right" />
    </div>
  );
}

/**
 * Archival Registration Specimen Frame:
 * Renders 4 razor-crisp L-shaped letterpress corner registration ticks (┌ ┐ └ ┘)
 * that mechanically tighten inward by 2px when hovered or focused within.
 */
export function CausticSpecimenCard({
  as = 'div',
  className = '',
  style = undefined,
  children,
  ...rest
}) {
  const Comp = motion[as] || motion.div;

  return (
    <Comp
      className={`archival-registration-card ${className}`.trim()}
      style={style}
      {...rest}
    >
      <span className="reg-corner reg-tl" aria-hidden="true" />
      <span className="reg-corner reg-tr" aria-hidden="true" />
      <span className="reg-corner reg-bl" aria-hidden="true" />
      <span className="reg-corner reg-br" aria-hidden="true" />
      {children}
    </Comp>
  );
}

/**
 * Palimpsest Clip-Mask Folio Unveil:
 * Reveals content by scraping open a clean geometric inset clip-mask (zero blur, zero bounce)
 * paired with a razor-sharp horizontal calligraphy rule sweep.
 */
export function StrataReveal({ children, delay = 0, className = '', style = undefined, hairline = false }) {
  return (
    <motion.div
      initial={{ opacity: 0, clipPath: 'inset(0% 0% 10% 0% round 16px)', y: 6 }}
      animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 16px)', y: 0 }}
      transition={{ duration: 0.38, delay, ease: PALIMPSEST_EASE }}
      className={`strata-reveal-box ${className}`.trim()}
      style={style}
    >
      {hairline && (
        <motion.span
          className="strata-ink-hairline"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.52, delay: delay + 0.05, ease: PALIMPSEST_EASE }}
          aria-hidden="true"
        />
      )}
      {children}
    </motion.div>
  );
}

/**
 * Mechanical Vernier Folio Scale:
 * An engraved graduated caliper rule beneath progressive stages with a crisp
 * sliding index needle (zero neon glow beads).
 */
export function LiquidProgressVein({ progress = 0, stepText = '', className = '' }) {
  const clamped = Math.max(0, Math.min(100, Number(progress) || 0));
  return (
    <div className={`vernier-scale-wrap ${className}`.trim()} aria-hidden="true">
      <div className="vernier-scale-track">
        <motion.div
          className="vernier-scale-fill"
          initial={false}
          animate={{ width: `${clamped}%` }}
          transition={{ duration: 0.46, ease: PALIMPSEST_EASE }}
        />
        <motion.span
          className="vernier-scale-needle"
          initial={false}
          animate={{ left: `${clamped}%` }}
          transition={{ duration: 0.46, ease: PALIMPSEST_EASE }}
        />
      </div>
      {stepText && <span className="vernier-scale-readout">{stepText}</span>}
    </div>
  );
}
