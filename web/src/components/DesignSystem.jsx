import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CaretDown } from '@phosphor-icons/react';
import { IOS_SPRING, SpringCollapse } from './MotionPrimitives';
import { LiquidHorizonNav } from './BotanicalMotion';

/**
 * Signature PALIMPSEST Branded Vessel Crest (crystal bowl + luminous strata + rising ink-quill frond).
 */
export function BrandMark({ size = 26, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`brand-mark-svg ${className}`.trim()}
    >
      <path
        d="M6.2 6.5 C3.6 13.2, 4.4 21.4, 9.8 24.2 Q14 25.8, 18.2 24.2 C23.6 21.4, 24.4 13.2, 21.8 6.5 Z"
        fill="var(--surface-elevated)"
        stroke="var(--ink)"
        strokeWidth="1.3"
      />
      <path
        d="M5.6 12.2 C5.4 17.8, 6.8 22.1, 10.3 23.8 Q14 25.2, 17.7 23.8 C21.2 22.1, 22.6 17.8, 22.4 12.2 Z"
        fill="var(--c-signal)"
        opacity="0.88"
      />
      <ellipse cx="14" cy="12.2" rx="8.3" ry="1.8" fill="var(--c-signal-glow)" />
      <path
        d="M12.2 23.6 Q13.2 16.5, 17.4 10.6 Q15.8 17.4, 14.2 23.8 Z"
        fill="var(--ink)"
      />
      <ellipse cx="14" cy="6.5" rx="7.8" ry="1.7" stroke="var(--ink)" strokeWidth="1.2" fill="var(--c-canvas)" />
    </svg>
  );
}

/**
 * Branded PALIMPSEST lockup used in the navigation rail and login card.
 */
export function BrandLockup({ subtitle = 'WRITING STUDIO', size = 24 }) {
  return (
    <span className="brand-lockup">
      <BrandMark size={size} />
      <span className="brand-text">
        <span className="brand-title">PALIMPSEST</span>
        {subtitle && <span className="brand-sub">{subtitle}</span>}
      </span>
    </span>
  );
}

/**
 * Compact 28px Figma Property Inspector label + control row.
 */
export function InspectorRow({ label, children }) {
  return (
    <div className="inspector-prop-row">
      <span className="inspector-prop-label">{label}</span>
      <div>{children}</div>
    </div>
  );
}

/**
 * Clean 6px semantic indicator dot + optional crisp text label.
 */
export function StatusDot({ tone = 'neutral', label, mono = false, className = '' }) {
  return (
    <span className={`status-indicator ${className}`}>
      <span className={`status-dot ${tone}`} aria-hidden="true" />
      {label !== undefined && label !== null && (
        <span style={mono ? { fontFamily: 'var(--mono)', fontSize: 11 } : undefined}>
          {label}
        </span>
      )}
    </span>
  );
}

/**
 * Tactile Figma-caliber studio button with specular edge highlight.
 * Variants: primary | secondary | subtle | ghost | danger
 * Sizes: xs | sm | md
 */
export function StudioButton({
  variant = 'secondary',
  size = 'md',
  icon: Icon = null,
  trailingIcon: TrailingIcon = null,
  kbd = '',
  loading = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  const sizeClass = size === 'xs' ? 'btn-xs' : size === 'sm' ? 'btn-sm' : '';
  const variantClass = `btn-${variant}`;
  return (
    <motion.button
      whileTap={rest.disabled ? undefined : { scale: 0.985 }}
      type={type}
      className={`btn ${variantClass} ${sizeClass} ${className}`.trim()}
      {...rest}
    >
      {Icon && <Icon size={size === 'xs' ? 12 : size === 'sm' ? 13 : 14} weight={variant === 'primary' ? 'bold' : 'regular'} />}
      {children}
      {TrailingIcon && <TrailingIcon size={size === 'xs' ? 11 : 12} />}
    </motion.button>
  );
}

/**
 * 28x28 Figma toolbar icon button with active highlight and accessible tooltip.
 */
export function ToolButton({
  icon: Icon,
  label,
  active = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  return (
    <motion.button
      whileTap={rest.disabled ? undefined : { scale: 0.95 }}
      type={type}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`btn-tool ${active ? 'active' : ''} ${className}`.trim()}
      {...rest}
    >
      {Icon ? <Icon size={15} weight={active ? 'fill' : 'regular'} /> : children}
    </motion.button>
  );
}

/**
 * Two-zone Figma Split Action Button: primary trigger on the left,
 * 1px hairline divider, and mode/option menu caret on the right.
 */
export function SplitActionButton({
  label,
  icon: Icon = null,
  onClick,
  disabled = false,
  variant = 'primary',
  size = 'sm',
  title = '',
  menuItems = []
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const sizeClass = size === 'xs' ? 'btn-xs' : 'btn-sm';

  return (
    <div ref={wrapRef} className="btn-split-wrap" style={{ position: 'relative', display: 'inline-flex' }}>
      <div className={`btn-split ${variant === 'primary' ? 'is-primary' : 'is-secondary'} ${sizeClass}`}>
        <button
          type="button"
          className="btn-split-main"
          disabled={disabled}
          onClick={onClick}
          title={title}
        >
          {Icon && <Icon size={size === 'xs' ? 12 : 13} weight="bold" />}
          <span>{label}</span>
        </button>
        <button
          type="button"
          className="btn-split-caret"
          disabled={disabled || menuItems.length === 0}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={`${label} options`}
          onClick={() => setOpen((v) => !v)}
        >
          <CaretDown size={11} weight="bold" />
        </button>
      </div>

      <AnimatePresence>
        {open && menuItems.length > 0 && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="studio-menu"
          >
            {menuItems.map((item, idx) => {
              const ItemIcon = item.icon;
              return (
                <button
                  key={`${item.label}-${idx}`}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  className="studio-menu-item"
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                >
                  <span className="studio-menu-item-main">
                    {ItemIcon && <ItemIcon size={13} />}
                    <span>{item.label}</span>
                  </span>
                  {item.hint && <span className="studio-menu-hint">{item.hint}</span>}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Horizontal Division Underline Navigation Bar with Framer Motion shared underline.
 */
export function DivisionTabs({
  tabs = [],
  activePathname = '',
  layoutId = 'division-tab-underline',
  rightMeta = null
}) {
  return (
    <div className="division-bar" role="navigation" aria-label="Division sections">
      <div className="division-tabs-track">
        {tabs.map((tab) => {
          const isActive = tab.match
            ? tab.match.test(activePathname)
            : activePathname === tab.to || activePathname.startsWith(`${tab.to}/`);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`division-tab ${isActive ? 'active' : ''}`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== null && tab.badge !== 0 && (
                <span className="division-tab-badge">{tab.badge}</span>
              )}
              {isActive && (
                <motion.span
                  layoutId={layoutId}
                  transition={IOS_SPRING}
                  className="division-tab-underline"
                />
              )}
            </Link>
          );
        })}
      </div>
      {rightMeta && <div className="division-bar-meta">{rightMeta}</div>}
    </div>
  );
}

/**
 * Progressive Disclosure Section: reveals one structured section at a time while
 * displaying a live concise summary preview whenever collapsed.
 */
export function DisclosureSection({
  step = '',
  icon: Icon = null,
  title,
  subtitle = '',
  summary = '',
  badge = null,
  open: controlledOpen,
  defaultOpen = false,
  onToggle,
  actions = null,
  footer = null,
  variant = 'card', // 'card' | 'flat' | 'subtle'
  className = '',
  children
}) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternalOpen(next);
    onToggle?.(next);
  };

  return (
    <section className={`disclosure-section is-${variant} ${isOpen ? 'is-open' : 'is-closed'} ${className}`.trim()}>
      <div
        className="disclosure-head"
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <div className="disclosure-head-left">
          {step && <span className="disclosure-step">{step}</span>}
          {Icon && !step && <Icon size={15} style={{ color: 'var(--ink-soft)', flexShrink: 0 }} />}
          <div style={{ minWidth: 0 }}>
            <div className="disclosure-title-row">
              <strong className="disclosure-title">{title}</strong>
              {badge !== null && badge !== undefined && badge !== '' && (
                <span className="division-tab-badge">{badge}</span>
              )}
            </div>
            {subtitle && isOpen && <div className="mini" style={{ marginTop: 1 }}>{subtitle}</div>}
            {summary && !isOpen && <div className="disclosure-summary">{summary}</div>}
          </div>
        </div>

        <div className="disclosure-head-right" onClick={(e) => e.stopPropagation()}>
          {actions}
          <button
            type="button"
            className="disclosure-chevron-btn"
            aria-label={isOpen ? `Collapse ${title}` : `Expand ${title}`}
            onClick={toggle}
          >
            <motion.span
              animate={{ rotate: isOpen ? 180 : 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{ display: 'inline-flex' }}
            >
              <CaretDown size={13} weight="bold" />
            </motion.span>
          </button>
        </div>
      </div>

      <SpringCollapse open={isOpen}>
        <div className="disclosure-body">
          {children}
          {footer && <div className="disclosure-footer">{footer}</div>}
        </div>
      </SpringCollapse>
    </section>
  );
}

/**
 * Liquid Meniscus Horizon Step Bar for progressive chamber navigation.
 * Never pours all sections onto one page unless explicitly requested.
 */
export function StepSurfBar({
  id = 'surf-steps',
  steps = [],
  activeId,
  onSelect,
  gated = false,
  rightSlot = null
}) {
  return (
    <LiquidHorizonNav
      id={id}
      steps={steps}
      activeId={activeId}
      onSelect={onSelect}
      gated={gated}
      rightSlot={rightSlot}
    />
  );
}

/**
 * Uniform section header for structured documents and master-detail columns.
 */
export function SectionHeader({ eyebrow, title, description, actions = null }) {
  return (
    <div className="section-header row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <div>
        {eyebrow && <div className="eyebrow" style={{ marginBottom: 2 }}>{eyebrow}</div>}
        {title && <h3 style={{ margin: 0, fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 600 }}>{title}</h3>}
        {description && <div className="mini" style={{ marginTop: 2 }}>{description}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/**
 * Clean centered empty state card/surface.
 */
export function EmptyState({ icon: Icon = null, title, description, actions = null }) {
  return (
    <div className="card empty-state">
      {Icon && (
        <div className="empty-state-icon" aria-hidden="true">
          <Icon size={20} weight="regular" />
        </div>
      )}
      {title && <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--serif)', fontSize: 20 }}>{title}</h3>}
      {description && <p className="mini" style={{ maxWidth: 440, margin: '0 auto 16px' }}>{description}</p>}
      {actions && <div className="actions" style={{ justifyContent: 'center' }}>{actions}</div>}
    </div>
  );
}
