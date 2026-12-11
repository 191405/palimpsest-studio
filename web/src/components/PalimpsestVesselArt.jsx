import React, { useEffect, useRef, useId } from 'react';

/**
 * High-DPI Canvas artwork for the Legendary PALIMPSEST Vessel Theme.
 * Renders the sculpted sumi-ink pine & scholar's rock framing a blown-crystal
 * celadon vessel filled with luminous layered manuscript strata and submerged
 * botanical-quill filaments.
 */
export function PalimpsestHeroVesselCanvas({ isDark = false, compact = false, className = '' }) {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0, tx: 0, ty: 0, prevX: 0, sloshAngle: 0, sloshVel: 0, rippleAmp: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawPineCluster = (cx, cy, rx, ry, rot, darkTone, midTone, lightTone) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);

      // Soft shadowed foliage bed
      const bedGrad = ctx.createRadialGradient(0, ry * 0.15, rx * 0.1, 0, 0, rx);
      bedGrad.addColorStop(0, darkTone);
      bedGrad.addColorStop(0.72, midTone);
      bedGrad.addColorStop(1, 'rgba(58, 74, 62, 0)');
      ctx.fillStyle = bedGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Radiating individual needle strokes for authentic ink-wash crispness
      const count = Math.round(rx * 1.05);
      for (let i = 0; i < count; i += 1) {
        const t = i / Math.max(1, count - 1);
        const angle = -Math.PI * 0.94 + t * Math.PI * 0.88;
        const ring = (i % 3) * 0.16;
        const ox = (t - 0.5) * rx * 1.25;
        const oy = Math.sin(t * Math.PI) * -ry * 0.22 + ring * ry * 0.65;
        const len = ry * (0.62 + ((i * 17) % 11) * 0.045);

        ctx.strokeStyle = i % 4 === 0 ? lightTone : i % 2 === 0 ? midTone : darkTone;
        ctx.lineWidth = i % 4 === 0 ? 1.15 : 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy + ry * 0.22);
        ctx.lineTo(ox + Math.cos(angle) * len * 0.88, oy + Math.sin(angle) * len);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawInkLeaf = (x0, y0, cpx, cpy, x1, y1, width, color, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cpx - width, cpy - width * 0.35, x1, y1);
      ctx.quadraticCurveTo(cpx + width, cpy + width * 0.35, x0, y0);
      ctx.closePath();
      ctx.fill();

      // Fine central quill vein
      ctx.strokeStyle = 'rgba(222, 238, 178, 0.22)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cpx, cpy, x1, y1);
      ctx.stroke();
      ctx.restore();
    };

    const renderFrame = (timeMs) => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(280, Math.round(rect?.width || 480));
      const h = Math.max(280, Math.round(rect?.height || (compact ? 320 : 620)));
      const dpr = Math.min(2.25, window.devicePixelRatio || 1);

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const p = pointerRef.current;
      const prevPx = p.x;
      p.x += (p.tx - p.x) * 0.075;
      p.y += (p.ty - p.y) * 0.075;

      // Damped harmonic fluid slosh physics (Hooke's law + viscous damping inside blown glass)
      const dxImpulse = (p.x - prevPx) * 0.55;
      p.sloshVel += dxImpulse - p.sloshAngle * 0.065;
      p.sloshVel *= 0.91;
      p.sloshAngle = Math.max(-0.22, Math.min(0.22, p.sloshAngle + p.sloshVel));
      p.rippleAmp *= 0.955;

      const t = reduced ? 0 : timeMs * 0.001;
      const breath = Math.sin(t * 1.15) * 1.6;
      const sway = Math.sin(t * 0.85) * 1.5 + p.x * 4.5 + p.sloshAngle * 14;

      // Ambient porcelain halo behind vessel
      const vx = w * (compact ? 0.56 : 0.62) + p.x * 6;
      const vy = h * (compact ? 0.62 : 0.67) + p.y * 4;
      const vr = Math.min(w, h) * (compact ? 0.28 : 0.265);

      const ambient = ctx.createRadialGradient(vx, vy - vr * 0.15, vr * 0.15, vx, vy, vr * 2.15);
      ambient.addColorStop(0, isDark ? 'rgba(154, 194, 54, 0.14)' : 'rgba(166, 198, 72, 0.16)');
      ambient.addColorStop(0.55, isDark ? 'rgba(64, 88, 52, 0.06)' : 'rgba(182, 200, 168, 0.10)');
      ambient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, w, h);

      // 1. Sculpted Scholar's Stone (Bottom-Left Foreground Anchor)
      ctx.save();
      const rockH = h * (compact ? 0.36 : 0.34);
      const rockW = w * (compact ? 0.28 : 0.27);
      const rockGrad = ctx.createLinearGradient(0, h - rockH, rockW, h);
      rockGrad.addColorStop(0, isDark ? '#344238' : '#738275');
      rockGrad.addColorStop(0.45, isDark ? '#232e27' : '#536256');
      rockGrad.addColorStop(1, isDark ? '#161e19' : '#354238');

      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - rockH * 0.88);
      ctx.bezierCurveTo(rockW * 0.25, h - rockH * 1.04, rockW * 0.66, h - rockH * 0.95, rockW * 0.72, h - rockH * 0.74);
      ctx.bezierCurveTo(rockW * 0.78, h - rockH * 0.55, rockW * 0.56, h - rockH * 0.46, rockW * 0.68, h - rockH * 0.31);
      ctx.bezierCurveTo(rockW * 0.84, h - rockH * 0.14, rockW * 0.96, h - rockH * 0.08, rockW * 1.02, h);
      ctx.closePath();
      ctx.fill();

      // Layered contour wash striations on the stone
      ctx.strokeStyle = isDark ? 'rgba(188, 208, 190, 0.13)' : 'rgba(244, 247, 241, 0.34)';
      ctx.lineWidth = 2.2;
      for (let r = 0; r < 5; r += 1) {
        const yOff = h - rockH * (0.76 - r * 0.15);
        ctx.beginPath();
        ctx.moveTo(0, yOff + r * 3);
        ctx.bezierCurveTo(
          rockW * 0.26,
          yOff - 10,
          rockW * (0.52 + r * 0.06),
          yOff + 8,
          rockW * (0.64 + r * 0.06),
          yOff + 18
        );
        ctx.stroke();
      }
      ctx.restore();

      // 2. Sculpted Sumi-Ink Pine Branch (Upper-Left Architectural Frame)
      if (!compact) {
        ctx.save();
        const branchY = h * 0.43;
        ctx.strokeStyle = isDark ? '#141b16' : '#202a23';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Main trunk sweeping in from left edge
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(-8, branchY);
        ctx.bezierCurveTo(w * 0.08, branchY - h * 0.05, w * 0.13, branchY - h * 0.17, w * 0.22 + sway * 0.35, h * 0.20);
        ctx.stroke();

        // Secondary lower bough
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(w * 0.07, branchY - h * 0.055);
        ctx.quadraticCurveTo(w * 0.16, branchY - h * 0.065, w * 0.25 + sway * 0.4, branchY - h * 0.085);
        ctx.stroke();

        // Crown bough extending right
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(w * 0.18, h * 0.23);
        ctx.quadraticCurveTo(w * 0.31, h * 0.18, w * 0.45 + sway * 0.45, h * 0.215);
        ctx.stroke();

        // Bark highlight stroke
        ctx.strokeStyle = isDark ? 'rgba(168, 192, 172, 0.18)' : 'rgba(136, 156, 138, 0.42)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(2, branchY - 3);
        ctx.bezierCurveTo(w * 0.08, branchY - h * 0.05 - 3, w * 0.13, branchY - h * 0.17 - 2, w * 0.21, h * 0.205);
        ctx.stroke();

        // Translucent sage-jade leaves on secondary bough
        drawInkLeaf(w * 0.14, branchY - h * 0.06, w * 0.20, branchY - h * 0.10, w * 0.27 + sway * 0.4, branchY - h * 0.095, 9, isDark ? '#5d7c58' : '#6c8b64', 0.88);
        drawInkLeaf(w * 0.16, branchY - h * 0.055, w * 0.22, branchY - h * 0.03, w * 0.29 + sway * 0.4, branchY - h * 0.04, 7.5, isDark ? '#466144' : '#536f4e', 0.82);

        // Layered pine needle clouds
        const darkNeedle = isDark ? '#18231c' : '#243229';
        const midNeedle = isDark ? '#3a5042' : '#4f6656';
        const lightNeedle = isDark ? '#78967f' : '#96ab99';

        drawPineCluster(w * 0.11 + sway * 0.25, h * 0.20, w * 0.13, h * 0.046, -0.1, darkNeedle, midNeedle, lightNeedle);
        drawPineCluster(w * 0.26 + sway * 0.35, h * 0.165, w * 0.155, h * 0.052, -0.02, darkNeedle, midNeedle, lightNeedle);
        drawPineCluster(w * 0.41 + sway * 0.45, h * 0.205, w * 0.135, h * 0.044, 0.08, darkNeedle, midNeedle, lightNeedle);
        drawPineCluster(w * 0.06, h * 0.535, w * 0.085, h * 0.03, 0.05, darkNeedle, midNeedle, lightNeedle);
        ctx.restore();
      }

      // 3. Porcelain Contact Shadow & Caustic Chartreuse Light Pool Under Vessel
      const baseY = vy + vr * 0.86;
      const shadowGrad = ctx.createRadialGradient(vx - vr * 0.12, baseY + 4, vr * 0.1, vx - vr * 0.06, baseY + 6, vr * 1.15);
      shadowGrad.addColorStop(0, isDark ? 'rgba(6, 10, 8, 0.62)' : 'rgba(28, 40, 30, 0.22)');
      shadowGrad.addColorStop(0.5, isDark ? 'rgba(96, 134, 34, 0.16)' : 'rgba(134, 168, 56, 0.15)');
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(vx - vr * 0.06, baseY + 6, vr * 1.08, vr * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. The Legendary Blown-Crystal Palimpsest Vessel
      const rimY = vy - vr * 0.68;
      const liqY = vy - vr * 0.46 + breath * 0.45;
      const mouthRx = vr * 0.82;
      const mouthRy = vr * 0.135;
      const bellyRx = vr * 1.02;

      // Helper path for outer glass silhouette
      const traceGlassBowl = (inset = 0) => {
        const mRx = mouthRx - inset;
        const bRx = bellyRx - inset;
        const topY = rimY + inset * 0.3;
        const botY = baseY - inset;
        ctx.beginPath();
        ctx.moveTo(vx - mRx, topY);
        ctx.bezierCurveTo(
          vx - bRx * 1.07,
          vy - vr * 0.04,
          vx - bRx * 0.96,
          botY - vr * 0.16,
          vx - bRx * 0.44,
          botY
        );
        ctx.quadraticCurveTo(vx, botY + vr * 0.06, vx + bRx * 0.44, botY);
        ctx.bezierCurveTo(
          vx + bRx * 0.96,
          botY - vr * 0.16,
          vx + bRx * 1.07,
          vy - vr * 0.04,
          vx + mRx,
          topY
        );
        ctx.closePath();
      };

      // Subtle crystal body backing
      ctx.save();
      traceGlassBowl(0);
      const glassBack = ctx.createLinearGradient(vx - bellyRx, rimY, vx + bellyRx, baseY);
      glassBack.addColorStop(0, isDark ? 'rgba(235, 245, 236, 0.09)' : 'rgba(255, 255, 255, 0.65)');
      glassBack.addColorStop(0.5, isDark ? 'rgba(180, 206, 182, 0.04)' : 'rgba(234, 240, 232, 0.32)');
      glassBack.addColorStop(1, isDark ? 'rgba(220, 238, 220, 0.10)' : 'rgba(210, 222, 208, 0.45)');
      ctx.fillStyle = glassBack;
      ctx.fill();
      ctx.restore();

      // Clip inside inner glass wall for luminous liquid strata & submerged ink filaments
      ctx.save();
      traceGlassBowl(3.2);
      ctx.clip();

      // Liquid body fill (radiant golden-celadon top -> deep forest-obsidian base)
      const liqGrad = ctx.createLinearGradient(vx - bellyRx * 0.3, liqY, vx + bellyRx * 0.25, baseY);
      liqGrad.addColorStop(0, '#cde04d');
      liqGrad.addColorStop(0.22, '#9ec132');
      liqGrad.addColorStop(0.56, '#567923');
      liqGrad.addColorStop(0.84, '#273c18');
      liqGrad.addColorStop(1, '#152211');
      ctx.fillStyle = liqGrad;
      ctx.fillRect(vx - bellyRx * 1.2, liqY, bellyRx * 2.4, baseY - liqY + vr * 0.2);

      // Internal caustic glow core (left-center solar refraction)
      const coreGlow = ctx.createRadialGradient(
        vx - vr * 0.34,
        liqY + vr * 0.36,
        vr * 0.05,
        vx - vr * 0.22,
        liqY + vr * 0.45,
        vr * 0.92
      );
      coreGlow.addColorStop(0, 'rgba(232, 248, 114, 0.68)');
      coreGlow.addColorStop(0.45, 'rgba(174, 210, 62, 0.24)');
      coreGlow.addColorStop(1, 'rgba(32, 54, 20, 0)');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(vx - bellyRx * 1.2, liqY, bellyRx * 2.4, baseY - liqY + vr * 0.2);

      // Branded Palimpsest Manuscript Strata (horizontal time layers tilting with fluid inertia)
      for (let s = 1; s <= 4; s += 1) {
        const sy = liqY + (baseY - liqY) * (s * 0.19);
        const strataTilt = p.sloshAngle * (1 - s * 0.18) * 0.45;
        ctx.save();
        ctx.translate(vx, sy);
        ctx.rotate(strataTilt);
        ctx.strokeStyle = `rgba(236, 248, 170, ${0.17 - s * 0.025})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, bellyRx * (0.94 - s * 0.05), mouthRy * 0.72, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
      }

      // Submerged Botanical-Quill Filaments rising from the vessel floor
      const rootX = vx - vr * 0.24;
      const rootY = baseY + 2;

      // Subtle background fronds (deeper inside liquid)
      drawInkLeaf(
        rootX + vr * 0.1,
        rootY,
        vx + vr * 0.16,
        vy + vr * 0.12,
        vx + vr * 0.56 + sway * 0.35,
        liqY + vr * 0.22,
        vr * 0.14,
        '#29411c',
        0.62
      );
      drawInkLeaf(
        rootX,
        rootY,
        vx - vr * 0.48,
        vy + vr * 0.15,
        vx - vr * 0.62 + sway * 0.25,
        liqY + vr * 0.14,
        vr * 0.11,
        '#223817',
        0.72
      );

      // Primary sculpted ink-quill fronds
      drawInkLeaf(
        rootX,
        rootY,
        vx - vr * 0.08,
        vy + vr * 0.05,
        vx + vr * 0.22 + sway * 0.45,
        liqY + vr * 0.06,
        vr * 0.155,
        '#172812',
        0.90
      );
      drawInkLeaf(
        rootX + vr * 0.04,
        rootY,
        vx + vr * 0.24,
        vy + vr * 0.22,
        vx + vr * 0.64 + sway * 0.5,
        liqY + vr * 0.12,
        vr * 0.145,
        '#1c3015',
        0.88
      );
      drawInkLeaf(
        rootX - vr * 0.03,
        rootY,
        vx - vr * 0.26,
        vy + vr * 0.24,
        vx - vr * 0.34 + sway * 0.3,
        liqY + vr * 0.18,
        vr * 0.115,
        '#142310',
        0.92
      );

      // Delicate calligraphy stems anchoring the fronds
      ctx.strokeStyle = '#101c0d';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(rootX, rootY);
      ctx.quadraticCurveTo(vx - vr * 0.1, vy + vr * 0.35, vx + vr * 0.18 + sway * 0.4, liqY + vr * 0.14);
      ctx.stroke();
      ctx.restore();

      // Liquid Top Meniscus Surface Ellipse with Damped Harmonic Tilt & Surface-Tension Ripple
      const liqRx = bellyRx * 0.915;
      const liqRy = mouthRy * 0.96;
      const meniscusGrad = ctx.createLinearGradient(vx - liqRx, liqY, vx + liqRx, liqY);
      meniscusGrad.addColorStop(0, '#bdd441');
      meniscusGrad.addColorStop(0.38, '#dce971');
      meniscusGrad.addColorStop(0.75, '#9ab832');
      meniscusGrad.addColorStop(1, '#6f8b28');

      ctx.save();
      ctx.translate(vx, liqY);
      ctx.rotate(p.sloshAngle * 0.55);
      ctx.fillStyle = meniscusGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, liqRx, liqRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(245, 252, 196, 0.74)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, liqRx, liqRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Concentric capillary surface-tension ring when disturbed or clicked
      const activeWave = Math.min(1, Math.abs(p.sloshAngle) * 3.5 + p.rippleAmp);
      if (activeWave > 0.04) {
        const ringPhase = (t * 1.8) % 1;
        ctx.strokeStyle = `rgba(248, 255, 210, ${(1 - ringPhase) * 0.48 * activeWave})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, liqRx * (0.28 + ringPhase * 0.64), liqRy * (0.28 + ringPhase * 0.64), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Outer Crystal Glass Wall Rim, Specular Left Highlight & Refractive Edge
      ctx.save();
      traceGlassBowl(0);
      ctx.strokeStyle = isDark ? 'rgba(220, 236, 220, 0.34)' : 'rgba(130, 146, 132, 0.44)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Left curved blown-glass reflection ribbon
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.76)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(vx - mouthRx * 0.86, rimY + vr * 0.16);
      ctx.bezierCurveTo(
        vx - bellyRx * 0.94,
        vy + vr * 0.02,
        vx - bellyRx * 0.84,
        baseY - vr * 0.24,
        vx - bellyRx * 0.46,
        baseY - vr * 0.06
      );
      ctx.stroke();

      // Crystal Mouth Rim Ellipse
      ctx.strokeStyle = isDark ? 'rgba(232, 244, 232, 0.44)' : 'rgba(146, 160, 146, 0.56)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(vx, rimY, mouthRx, mouthRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(vx, rimY + 1, mouthRx * 0.96, mouthRy * 0.88, 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
      ctx.restore();

      // 5. Floating Luminous Ink & Botanical Droplets Above the Rim
      const motes = [
        { dx: -0.18, dy: -1.06, r: 4.6, c: '#8fb22d', leaf: true },
        { dx: -0.04, dy: -0.94, r: 3.1, c: '#6f8f2a', leaf: false },
        { dx: 0.08, dy: -1.16, r: 2.4, c: '#9ec138', leaf: false },
        { dx: -0.26, dy: -0.88, r: 2.2, c: '#546e48', leaf: false },
        { dx: 0.02, dy: -1.30, r: 1.9, c: '#86a632', leaf: false }
      ];
      motes.forEach((m, idx) => {
        const floatY = reduced ? 0 : Math.sin(t * 1.4 + idx * 1.3) * 3.5;
        const mx = vx + vr * m.dx + sway * 0.2;
        const my = vy + vr * m.dy + floatY;
        ctx.save();
        ctx.fillStyle = m.c;
        ctx.globalAlpha = 0.84;
        ctx.beginPath();
        if (m.leaf) {
          ctx.ellipse(mx, my, m.r * 1.45, m.r * 0.85, -0.35, 0, Math.PI * 2);
        } else {
          ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      });

      if (!reduced) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    const onResize = () => {
      if (reduced) window.requestAnimationFrame(renderFrame);
    };
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [isDark, compact]);

  const handlePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    pointerRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
  };

  const handlePointerLeave = () => {
    pointerRef.current.tx = 0;
    pointerRef.current.ty = 0;
  };

  const handlePointerDown = () => {
    pointerRef.current.sloshVel += (pointerRef.current.tx >= 0 ? 1 : -1) * 0.055;
    pointerRef.current.rippleAmp = 0.95;
  };

  return (
    <div
      className={`botanical-canvas-stage ${className}`.trim()}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="botanical-pavilion-canvas" />
    </div>
  );
}

/**
 * Customized Branded Miniature Glass Vessel for Project Shelf tiles & Login Studio Pillars.
 * Fill height and inner quill-frond geometry adapt to each project or studio pillar.
 */
export function PalimpsestMiniVessel({
  size = 62,
  fillLevel = 0.68,
  variant = 'book',
  active = false,
  className = ''
}) {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(0.24, Math.min(0.92, Number(fillLevel) || 0.68));
  // Bowl spans Y=18 (mouth) to Y=74 (base) inside a 92x88 viewBox
  const liqTop = Math.round(70 - clamped * 44);

  return (
    <svg
      width={size}
      height={Math.round(size * 0.95)}
      viewBox="0 0 92 88"
      fill="none"
      aria-hidden="true"
      className={`palimpsest-mini-vessel ${active ? 'is-active' : ''} ${className}`.trim()}
    >
      <defs>
        <clipPath id={`vessel-clip-${uid}`}>
          <path d="M21 19 C13 38, 15 65, 31 73 Q46 77, 61 73 C77 65, 79 38, 71 19 Z" />
        </clipPath>
        <linearGradient id={`vessel-liq-${uid}`} x1="26" y1={liqTop} x2="58" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#CEE14E" />
          <stop offset="32%" stopColor="#94B82E" />
          <stop offset="72%" stopColor="#3F601C" />
          <stop offset="100%" stopColor="#192912" />
        </linearGradient>
        <linearGradient id={`vessel-meniscus-${uid}`} x1="18" y1={liqTop} x2="74" y2={liqTop} gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B8D03C" />
          <stop offset="45%" stopColor="#E1EE7A" />
          <stop offset="100%" stopColor="#779628" />
        </linearGradient>
        <radialGradient id={`vessel-shadow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(24, 38, 22, 0.28)" />
          <stop offset="60%" stopColor="rgba(128, 164, 44, 0.14)" />
          <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
        </radialGradient>
      </defs>

      {/* Contact Shadow & Subtle Jade Caustic Glow */}
      <ellipse cx="46" cy="78" rx="31" ry="6.5" fill={`url(#vessel-shadow-${uid})`} />

      {/* Translucent Blown-Glass Backing (adapts cleanly to Light Porcelain & Dark Obsidian themes) */}
      <path
        d="M20 18 C11.5 38, 13.5 66, 30.5 74 Q46 78.5, 61.5 74 C78.5 66, 80.5 38, 72 18 Z"
        fill="color-mix(in srgb, var(--surface-elevated) 54%, rgba(255, 255, 255, 0.14))"
        stroke="rgba(126, 144, 128, 0.48)"
        strokeWidth="1.35"
      />

      {/* Clipped Liquid Strata & Submerged Quill-Leaf Filaments */}
      <g clipPath={`url(#vessel-clip-${uid})`}>
        <rect x="10" y={liqTop} width="72" height={80 - liqTop} fill={`url(#vessel-liq-${uid})`} />

        {/* Palimpsest horizontal manuscript stratum line */}
        <ellipse
          cx="46"
          cy={Math.min(70, liqTop + 14)}
          rx="26"
          ry="3.2"
          stroke="rgba(238, 248, 176, 0.22)"
          strokeWidth="0.9"
        />

        {/* Variant-customized submerged ink-quill fronds with living underwater sway */}
        <g className="vessel-frond-sway">
          {variant === 'reference' ? (
            <>
              <path d="M38 75 Q36 55, 28 38 Q39 48, 42 75 Z" fill="#182A12" opacity="0.88" />
              <path d="M41 75 Q46 50, 58 34 Q53 54, 45 75 Z" fill="#1F3517" opacity="0.9" />
              <path d="M44 75 Q56 58, 65 45 Q56 64, 47 75 Z" fill="#29441D" opacity="0.76" />
            </>
          ) : variant === 'manuscript' ? (
            <>
              <path d="M42 75 Q43 49, 53 31 Q50 53, 46 75 Z" fill="#162711" opacity="0.92" />
              <path d="M40 75 Q33 56, 27 43 Q37 56, 43 75 Z" fill="#233A19" opacity="0.84" />
            </>
          ) : (
            <>
              <path d="M39 75 Q42 51, 55 34 Q50 55, 44 75 Z" fill="#172812" opacity="0.9" />
              <path d="M38 75 Q31 56, 26 42 Q36 55, 41 75 Z" fill="#213818" opacity="0.85" />
              <path d="M43 75 Q55 57, 64 43 Q55 63, 46 75 Z" fill="#2A451E" opacity="0.74" />
            </>
          )}
        </g>

        {/* Ascending luminous micro-bubbles inside active vessels */}
        {active && (
          <>
            <circle cx="34" cy={Math.min(68, liqTop + 20)} r="1.4" fill="rgba(244, 253, 198, 0.72)" className="vessel-micro-bubble" />
            <circle cx="56" cy={Math.min(68, liqTop + 24)} r="1.1" fill="rgba(232, 248, 168, 0.65)" className="vessel-micro-bubble b-2" />
          </>
        )}

        {/* Breathing Liquid Meniscus Surface */}
        <ellipse
          cx="46"
          cy={liqTop}
          rx="28.5"
          ry="4.2"
          fill={`url(#vessel-meniscus-${uid})`}
          stroke="rgba(246, 253, 198, 0.72)"
          strokeWidth="0.9"
          className="vessel-meniscus-breathe"
        />
      </g>

      {/* Left Curved Blown-Glass Specular Highlight */}
      <path
        d="M23.5 24 C17.5 40, 19 61, 31 70"
        stroke="rgba(255, 255, 255, 0.78)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />

      {/* Crystal Mouth Rim */}
      <ellipse
        cx="46"
        cy="18"
        rx="26"
        ry="4.1"
        fill="rgba(255, 255, 255, 0.16)"
        stroke={active ? 'var(--c-signal)' : 'rgba(138, 154, 138, 0.58)'}
        strokeWidth={active ? '1.5' : '1.2'}
      />
    </svg>
  );
}
