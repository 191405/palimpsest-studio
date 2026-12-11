import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Sun, Moon, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import { SpringSegBar } from '../components/MotionPrimitives';
import { BrandLockup } from '../components/DesignSystem';
import { PalimpsestHeroVesselCanvas, PalimpsestMiniVessel } from '../components/PalimpsestVesselArt';
import { PalimpsestAmbientStrata, CausticSpecimenCard, StrataReveal, MENISCUS_SPRING } from '../components/PalimpsestMotionEngine';

const STUDIO_VESSELS = [
  {
    key: 'structure',
    code: '01',
    title: 'Plan',
    sub: 'Your book, your terms',
    fill: 0.56,
    variant: 'book',
    note: 'Call your sections chapters, episodes, lectures or anything else. Pick the point of view once.'
  },
  {
    key: 'reference',
    code: '02',
    title: 'Remember',
    sub: 'People, places, things',
    fill: 0.74,
    variant: 'reference',
    note: 'Who someone is, what they look like, what they know. Kept so chapter 300 still agrees with chapter 3.'
  },
  {
    key: 'manuscript',
    code: '03',
    title: 'Write',
    sub: 'Draft and check',
    fill: 0.88,
    variant: 'manuscript',
    note: 'Write each chapter yourself or with a model. Mistakes against your own rules get flagged before you save.'
  }
];

export default function AuthPage({ defaultMode = 'login' }) {
  const { isFirstSetup, refreshMe, notify, isDark, toggleTheme } = useStudio();
  const [mode, setMode] = useState(isFirstSetup ? 'register' : defaultMode);
  const [activePillar, setActivePillar] = useState('reference');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const isReg = isFirstSetup || mode === 'register';
  const currentPillar = STUDIO_VESSELS.find((v) => v.key === activePillar) || STUDIO_VESSELS[1];

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = isReg ? '/api/auth/register' : '/api/auth/login';
      const payload = isReg ? { name, email, password } : { email, password };
      await api.post(endpoint, payload);
      await refreshMe();
      notify(isReg ? 'Studio account created.' : 'Welcome back to PALIMPSEST.');
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pavilion-sanctuary-screen">
      <PalimpsestAmbientStrata subtle={false} />
      <motion.main
        className="pavilion-auth-card"
        initial={{ opacity: 0, y: 16, scale: 0.988 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
      >
        {/* Left Branded Sculptural Vessel Stage */}
        <section className="pavilion-art-column">
          <div className="auth-brand-slot">
            <BrandLockup subtitle="WRITING STUDIO" size={26} />
          </div>
          <PalimpsestHeroVesselCanvas isDark={isDark} />
        </section>

        {/* Right Editorial Sign-In & Branded Studio Vessels */}
        <section className="pavilion-content-column">
          <div>
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="eyebrow" style={{ margin: 0 }}>
                {isFirstSetup ? 'First account' : 'Writing studio'}
              </span>
              <button
                type="button"
                className="btn-tool"
                onClick={toggleTheme}
                title={isDark ? 'Switch to Light porcelain theme' : 'Switch to Dark obsidian theme'}
                aria-label="Toggle theme"
              >
                {isDark ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>

            <h1 className="pavilion-display-title">PALIMPSEST</h1>
            <p className="pavilion-editorial-copy">
              A place to write long books without losing track of what already happened.
            </p>
          </div>

          <StrataReveal delay={0.08} hairline>
            <CausticSpecimenCard
              className="stack"
              style={{
                gap: 13,
                padding: '18px 20px',
                borderRadius: 'var(--radius-xl)',
                background: 'var(--surface-elevated)',
                border: '1px solid var(--line)'
              }}
            >
            {!isFirstSetup && (
              <SpringSegBar
                id="auth-mode"
                fullWidth
                size="sm"
                value={mode}
                onChange={(val) => {
                  setMode(val);
                  setError('');
                }}
                options={[
                  ['login', 'Sign In'],
                  ['register', 'Create Account']
                ]}
              />
            )}

            {error && (
              <div
                style={{
                  padding: '8px 11px',
                  borderRadius: 'var(--radius-stamp)',
                  background: 'var(--c-signal-soft)',
                  borderLeft: '2.5px solid var(--c-signal)',
                  color: 'var(--c-signal)',
                  fontSize: 12
                }}
              >
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} className="stack" style={{ gap: 11 }}>
              {isReg && (
                <div className="field">
                  <label>Author Name</label>
                  <input
                    className="input"
                    required
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name or pen name"
                  />
                </div>
              )}

              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label>Email</label>
                  <input
                    className="input"
                    type="email"
                    required
                    autoFocus={!isReg}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                  />
                </div>

                <div className="field">
                  <label>{isReg ? 'Password (6+ chars)' : 'Password'}</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      className="input"
                      type={showPw ? 'text' : 'password'}
                      required
                      minLength={isReg ? 6 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isReg ? 'Create password' : 'Enter password'}
                      style={{ paddingRight: 34 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      style={{
                        position: 'absolute',
                        right: 8,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 0,
                        cursor: 'pointer',
                        color: 'var(--ink-muted)',
                        display: 'inline-flex'
                      }}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="row" style={{ paddingTop: 4 }}>
                <span className="mini" style={{ fontSize: 11 }}>
                  Saved to your account
                </span>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  <span>{busy ? 'Opening…' : isReg ? 'Create Studio Account' : 'Enter Studio'}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </form>
            </CausticSpecimenCard>
          </StrataReveal>

          {/* Interactive 3-Vessel Branded Studio Pillars */}
          <div className="stack" style={{ gap: 10 }}>
            <div className="vessel-specimen-grid">
              {STUDIO_VESSELS.map((v) => {
                const active = v.key === activePillar;
                return (
                  <button
                    key={v.key}
                    type="button"
                    className={`vessel-specimen-tile ${active ? 'is-active' : ''}`}
                    onClick={() => setActivePillar(v.key)}
                    onMouseEnter={() => setActivePillar(v.key)}
                  >
                    <div className="vessel-specimen-inner">
                      <span className="vessel-specimen-code">{v.code} · {v.title}</span>
                      <div className="vessel-cup-stage">
                        <span className="vessel-cup-glow" />
                        <PalimpsestMiniVessel
                          size={58}
                          fillLevel={v.fill}
                          variant={v.variant}
                          active={active}
                        />
                      </div>
                      <span className="vessel-specimen-sub">{v.sub}</span>
                    </div>
                    {active && (
                      <motion.span
                        layoutId="auth-vessel-meniscus"
                        transition={MENISCUS_SPRING}
                        className="vessel-active-meniscus"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div
              className="mini"
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--line)',
                fontSize: 11.5,
                lineHeight: 1.6,
                color: 'var(--ink-muted)',
                textAlign: 'center'
              }}
            >
              {currentPillar.note}
            </div>
          </div>
        </section>
      </motion.main>
    </div>
  );
}
