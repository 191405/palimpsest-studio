import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRotatingPlaceholder } from '../hooks/useRotatingPlaceholder';

/**
 * Input with smoothly animated, vertically gliding live suggestions when empty.
 * Pressing Tab while empty accepts the currently displayed suggestion (optional via acceptOnTab).
 */
export default function AnimatedSuggestionInput({
  suggestions = [],
  intervalMs = 2800,
  value = '',
  onChange,
  acceptOnTab = false,
  onAcceptSuggestion = null,
  className = 'input',
  wrapperStyle = null,
  inputStyle = null,
  leftIcon = null,
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const hasValue = String(value || '').length > 0;
  const activeText = useRotatingPlaceholder(suggestions, {
    intervalMs,
    paused: hasValue
  });

  const handleKeyDown = (e) => {
    if (acceptOnTab && e.key === 'Tab' && !hasValue && activeText) {
      e.preventDefault();
      if (onAcceptSuggestion) {
        onAcceptSuggestion(activeText);
      } else if (onChange) {
        onChange({ target: { value: activeText } });
      }
      return;
    }
    if (rest.onKeyDown) rest.onKeyDown(e);
  };

  const padLeft = leftIcon ? 32 : undefined;

  return (
    <div
      className="animated-input-wrap"
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        width: '100%',
        ...wrapperStyle
      }}
    >
      {leftIcon && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--ink-muted)',
            display: 'inline-flex',
            pointerEvents: 'none',
            zIndex: 2
          }}
        >
          {leftIcon}
        </span>
      )}

      <input
        {...rest}
        className={className}
        value={value}
        onChange={onChange}
        onFocus={(e) => {
          setFocused(true);
          if (rest.onFocus) rest.onFocus(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          if (rest.onBlur) rest.onBlur(e);
        }}
        onKeyDown={handleKeyDown}
        placeholder=""
        style={{
          ...(padLeft ? { paddingLeft: padLeft } : {}),
          ...inputStyle
        }}
      />

      {!hasValue && activeText && (
        <div
          aria-hidden="true"
          className="animated-placeholder-overlay"
          style={{
            left: leftIcon ? 32 : 12,
            opacity: focused ? 0.58 : 0.82
          }}
        >
          <span className="animated-placeholder-dot" />
          <div className="animated-placeholder-track">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={activeText}
                initial={{ opacity: 0, y: 8, filter: 'blur(2px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -8, filter: 'blur(2px)' }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className="animated-placeholder-text"
              >
                {activeText}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}
