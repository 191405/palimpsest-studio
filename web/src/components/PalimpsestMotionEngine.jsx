import React, { useRef } from 'react';
import { motion } from 'framer-motion';

/**
 * PALIMPSEST Evolutionary Motion Language:
 * Rooted in physical vellum strata, blown-glass celadon caustics,
 * capillary meniscus tension, and sumi-ink calligraphy strokes.
 */

export const PALIMPSEST_EASE = [0.19, 1, 0.22, 1];

export const MENISCUS_SPRING = {
  type: 'spring',
  stiffness: 320,
  damping: 32,
  mass: 0.9
};

/**
 * Whisper-fine ambient celadon caustic ribbon + drifting ink motes.
 * Zero pointer interference, GPU-composited only, automatically disabled under prefers-reduced-motion.
 */
export function PalimpsestAmbientStrata({ subtle = true }) {
  return (
    <div className={`palimpsest-ambient-strata ${subtle ? 'is-subtle' : ''}`} aria-hidden="true">
      <span className="caustic-ribbon ribbon-1" />
      <span className="caustic-ribbon ribbon-2" />
      <span className="strata-mote m-1" />
      <span className="strata-mote m-2" />
      <span className="strata-mote m-3" />
      <span className="strata-mote m-4" />
    </div>
  );
}

/**
 * Pointer-tracking Porcelain Card that projects a soft celadon-jade refractive caustic
 * light pool across its surface and rim as the cursor glides over it.
 */
export function CausticSpecimenCard({
  as = 'div',
  className = '',
  style = undefined,
  children,
  ...rest
}) {
  const ref = useRef(null);

  const handleMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    el.style.setProperty('--mx', `${x.toFixed(1)}%`);
    el.style.setProperty('--my', `${y.toFixed(1)}%`);
  };

  const handleLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '20%');
  };

  const Comp = motion[as] || motion.div;

  return (
    <Comp
      ref={ref}
      className={`caustic-specimen-card ${className}`.trim()}
      style={style}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      {...rest}
    >
      <span className="caustic-sheen-layer" aria-hidden="true" />
      {children}
    </Comp>
  );
}

/**
 * Vellum-Layer Strata Reveal:
 * Settles onto the canvas with organic depth and an unfurling top ink-hairline.
 */
export function StrataReveal({ children, delay = 0, className = '', style = undefined, hairline = false }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.42, delay, ease: PALIMPSEST_EASE }}
      className={`strata-reveal-box ${className}`.trim()}
      style={style}
    >
      {hairline && (
        <motion.span
          className="strata-ink-hairline"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: 0.65, delay: delay + 0.08, ease: PALIMPSEST_EASE }}
          aria-hidden="true"
        />
      )}
      {children}
    </motion.div>
  );
}

/**
 * Living Liquid-Jade Capillary Progress Vein:
 * Smoothly fills across progressive stages with a glowing meniscus droplet at the tip.
 */
export function LiquidProgressVein({ progress = 0, className = '' }) {
  const clamped = Math.max(0, Math.min(100, Number(progress) || 0));
  return (
    <div className={`liquid-progress-vein ${className}`.trim()} aria-hidden="true">
      <motion.div
        className="liquid-progress-fill"
        initial={false}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.55, ease: PALIMPSEST_EASE }}
      >
        {clamped > 2 && clamped < 100 && <span className="liquid-progress-bead" />}
      </motion.div>
    </div>
  );
}
