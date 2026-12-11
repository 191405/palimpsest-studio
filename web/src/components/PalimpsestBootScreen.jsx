import React, { useEffect, useState } from 'react';

/*
 * PALIMPSEST boot screen.
 * The literal meaning of a palimpsest: a page scraped clean and written over,
 * with the old text still faintly visible beneath. The loader acts it out:
 *   1. faint "old" ruled script sits on a vellum leaf,
 *   2. a scraper blade sweeps across and lifts it,
 *   3. new ink lines are written in behind the blade,
 *   4. the crystal vessel fills to the line and the folio counter settles.
 */
const OLD_LINES = [62, 78, 54, 81, 70, 47, 76, 66];
const NEW_LINES = [70, 58, 82, 64, 75, 52, 79, 44];

export function PalimpsestBootScreen({ label = 'Opening your studio', exiting = false }) {
  const [folio, setFolio] = useState(1);

  useEffect(() => {
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 1500);
      const eased = 1 - Math.pow(1 - t, 3);
      setFolio(Math.max(1, Math.round(eased * 500)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className={`boot-screen ${exiting ? 'is-exiting' : ''}`} role="status" aria-live="polite" aria-label={label}>
      <div className="boot-leaf">
        <span className="reg-corner reg-tl" />
        <span className="reg-corner reg-tr" />
        <span className="reg-corner reg-bl" />
        <span className="reg-corner reg-br" />

        <svg className="boot-art" viewBox="0 0 240 150" aria-hidden="true">
          {/* Old scraped script */}
          <g className="boot-old">
            {OLD_LINES.map((w, i) => (
              <line key={`o${i}`} x1="22" x2={22 + w} y1={26 + i * 13} y2={26 + i * 13} />
            ))}
          </g>
          {/* New ink written behind the blade */}
          <g className="boot-new">
            {NEW_LINES.map((w, i) => (
              <line
                key={`n${i}`}
                x1="22"
                x2={22 + w}
                y1={26 + i * 13}
                y2={26 + i * 13}
                style={{ strokeDasharray: w, strokeDashoffset: w, animationDelay: `${0.28 + i * 0.09}s` }}
              />
            ))}
          </g>
          {/* Scraper blade */}
          <g className="boot-blade">
            <line x1="0" x2="0" y1="14" y2="128" />
            <path d="M -4 12 L 4 12 L 0 6 Z" />
          </g>

          {/* Crystal vessel */}
          <defs>
            <clipPath id="bootVesselClip">
              <path d="M170 40 C164 78 166 112 186 124 Q198 130 210 124 C230 112 232 78 226 40 Z" />
            </clipPath>
          </defs>
          <g clipPath="url(#bootVesselClip)">
            <g className="boot-fill">
              <rect className="boot-liquid" x="160" y="40" width="80" height="100" />
              <ellipse className="boot-meniscus" cx="198" cy="40" rx="34" ry="2.6" />
            </g>
          </g>
          <path className="boot-vessel" d="M170 40 C164 78 166 112 186 124 Q198 130 210 124 C230 112 232 78 226 40" />
          <ellipse className="boot-vessel" cx="198" cy="40" rx="28" ry="4.5" />
        </svg>

        <div className="boot-word" aria-hidden="true">
          {'PALIMPSEST'.split('').map((ch, i) => (
            <span key={i} style={{ animationDelay: `${0.5 + i * 0.045}s` }}>{ch}</span>
          ))}
        </div>

        <div className="boot-foot">
          <span>{label}</span>
          <span className="boot-folio">f. {String(folio).padStart(3, '0')}</span>
        </div>
      </div>
    </div>
  );
}

export default PalimpsestBootScreen;
