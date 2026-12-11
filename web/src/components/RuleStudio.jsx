import React, { useState, useMemo } from 'react';
import { Sliders, Search, X } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';

export const RULE_MODES = [
  { id: 'world_invariant', label: 'General Story Rule', short: 'General Rule' },
  { id: 'state_gate', label: 'Status Restriction (e.g. broken/dead)', short: 'Status Rule' },
  { id: 'progression_cap', label: 'Rank / Power Limit', short: 'Rank Limit' },
  { id: 'chapter_lock', label: 'Hide Twist Until Chapter', short: 'Twist Timing' },
  { id: 'lexical_guard', label: 'Banned Words / Clichés', short: 'Banned Words' }
];

export const ATTRIBUTE_PRESETS = [
  'status', 'location', 'allegiance', 'relationship', 'liveness',
  'alibi', 'clearance', 'sanity', 'level_class', 'magic_circle',
  'court_rank', 'cultivation_realm', 'mastery_stage', 'owner'
];

export function detectLens(lenses, text = '', domain = 'narrative', explicitKey = '') {
  const list = lenses?.length ? lenses : [];
  const fallback = list[0] || {
    key: 'literary',
    label: 'Literary & Contemporary',
    placeholders: {
      predicate: 'status',
      blockedValues: 'missing, locked, damaged, sealed',
      tierOrder: 'Novice, Journeyman, Master',
      triggerVerbs: 'unlock, read, present, wield, enter',
      forbiddenPhrase: 'little did they know, suddenly'
    }
  };
  if (domain === 'curriculum') return list.find((l) => l.key === 'curriculum') || fallback;
  if (explicitKey) {
    const exact = list.find((l) => l.key === explicitKey);
    if (exact) return exact;
  }
  const s = String(text || '').toLowerCase();
  if (!s) return fallback;
  const match = (re, k) => (re.test(s) ? list.find((l) => l.key === k) : null);
  return (
    match(/\b(xianxia|xuanhuan|cultivation|cultivator|wuxia|jianghu|dantian|qi\s+condensation|nascent\s+soul|heavenly\s+dao)\b/, 'cultivation')
    || match(/\b(children|childrens|children's|picture\s+book|middle\s+grade|early\s+reader|storybook|treehouse|fairy\s+tale)\b/, 'childrens')
    || match(/\b(non-fiction|nonfiction|memoir|biography|business\s+book|leadership|case\s+studies|essays|journalism)\b/, 'nonfiction')
    || match(/\b(litrpg|gamelit|system\s+apocalypse|status\s+window|skill\s+tree|dungeon\s+core|raid\s+party)\b/, 'litrpg')
    || match(/\b(mystery|noir|detective|forensic|alibi|murder|whodunit|cold\s+case|inspector)\b/, 'mystery')
    || match(/\b(thriller|espionage|spy|operative|safehouse|conspiracy|heist|syndicate|manhunt)\b/, 'thriller')
    || match(/\b(sci-fi|scifi|space\s+opera|cyberpunk|orbital|starship|colony\s+ship|airlock|exoplanet)\b/, 'scifi')
    || match(/\b(romantasy|romance|slow-burn|slow\s*burn|enemies\s+to\s+lovers|betrothal|love\s+story)\b/, 'romantasy')
    || match(/\b(horror|gothic|supernatural\s+dread|haunting|haunted|eldritch|possession|asylum)\b/, 'horror')
    || match(/\b(comedy|satire|humorous|rom-com|farce|cozy\s+bookshop|cozy\s+cafe|whimsical)\b/, 'comedy')
    || match(/\b(young\s+adult|\bya\b|coming-of-age|boarding\s+school|high\s+school|varsity|teen)\b/, 'ya')
    || match(/\b(historical|jazz-age|regency|victorian|tudor|wartime|dynasty|antiquity)\b/, 'historical')
    || match(/\b(fantasy|magic|kingdom|dragon|grimoire|mage|citadel|isekai|portal|arcane|gaslamp)\b/, 'fantasy')
    || fallback
  );
}

export function RuleLogicBar({ rule, lens }) {
  const ph = lens?.placeholders || {};
  const mode = rule.rule_mode || 'world_invariant';
  const sev = rule.severity || 'REVIEW';
  const sevAction = sev === 'BLOCKING' ? 'Block publishing + AI auto-fix' : sev === 'ADVISORY' ? 'Show reminder only' : 'Flag for review';
  const pillCls = sev === 'BLOCKING' ? 'pill-walnut' : sev === 'ADVISORY' ? 'pill-sage' : '';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '9px 11px', borderRadius: 8, background: 'var(--well)', border: '1px solid var(--line)', marginTop: 12 }}>
      {mode === 'state_gate' && (
        <>
          <span className="pill">When <strong>{rule.target_predicate || ph.predicate || 'status'}</strong> is <strong>{rule.blocked_values || ph.blocked || 'locked, missing'}</strong></span>
          <span className="mini">→</span>
          <span className="pill">Disallow actions: <strong>{rule.trigger_verbs || ph.verbs || 'unlock, quote, enter'}</strong></span>
          <span className="mini">→</span>
        </>
      )}
      {mode === 'progression_cap' && (
        <>
          <span className="pill">When <strong>{rule.target_predicate || ph.predicate || 'level_class'}</strong> is below required tier</span>
          <span className="mini">→</span>
          <span className="pill">Disallow actions: <strong>{rule.trigger_verbs || ph.verbs || 'cast, equip, override'}</strong></span>
          <span className="mini">→</span>
        </>
      )}
      {mode === 'chapter_lock' && (
        <>
          <span className="pill">Before Chapter <strong>{rule.unlock_chapter || 5}</strong></span>
          <span className="mini">→</span>
          <span className="pill">Hide twist terms: <strong>{rule.forbidden_phrase || 'secret reveal'}</strong></span>
          <span className="mini">→</span>
        </>
      )}
      {mode === 'lexical_guard' && (
        <>
          <span className="pill">Flag words or clichés: <strong>{rule.forbidden_phrase || ph.phrase || 'banned phrases'}</strong></span>
          <span className="mini">→</span>
        </>
      )}
      {mode === 'world_invariant' && (
        <>
          <span className="pill">Included as a <strong>{sev.toLowerCase()}</strong> story rule in AI Writer</span>
          {rule.forbidden_phrase && <><span className="mini">→</span><span className="pill">Avoids: <strong>{rule.forbidden_phrase}</strong></span></>}
          <span className="mini">→</span>
        </>
      )}
      <span className={`pill ${pillCls}`}>Result: <strong>{sevAction}</strong></span>
    </div>
  );
}

export function RuleBlueprintShelf({ open, onClose, onPick, defaultGenre = 'literary' }) {
  const { ruleCatalog } = useStudio();
  const [genre, setGenre] = useState(defaultGenre);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ruleCatalog.rules || []).filter((r) => {
      const matchG = genre === 'all' || r.genre === genre;
      const matchQ = !q || r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q) || (r.target_predicate || '').toLowerCase().includes(q);
      return matchG && matchQ;
    });
  }, [ruleCatalog.rules, genre, query]);

  if (!open) return null;

  return (
    <div className="card card-tight" style={{ marginTop: 12, background: 'var(--well)' }}>
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div>
          <div className="eyebrow" style={{ margin: 0 }}>Rule Templates</div>
          <div className="mini">Click any template to insert and customize ({ruleCatalog.rules.length} examples across {ruleCatalog.lenses.length} genres).</div>
        </div>
        <div className="actions">
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={13} style={{ position: 'absolute', left: 10, color: 'var(--ink-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 28, paddingTop: 6, paddingBottom: 6, width: 220, fontSize: 12.5 }}
              placeholder="Filter (alibi, airlock, slow-burn)…"
              value={query}
              onChange={(e) => { setQuery(e.target.value); if (e.target.value.trim()) setGenre('all'); }}
            />
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}><X size={13} /> Done</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 10, borderBottom: '1px solid var(--line)' }}>
        <button type="button" className={`btn btn-xs ${genre === 'all' ? 'btn-primary' : ''}`} onClick={() => setGenre('all')}>
          All ({ruleCatalog.rules.length})
        </button>
        {ruleCatalog.lenses.map((l) => (
          <button key={l.key} type="button" className={`btn btn-xs ${genre === l.key ? 'btn-primary' : ''}`} onClick={() => setGenre(l.key)}>
            {l.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, maxHeight: 280, overflowY: 'auto' }}>
        {filtered.map((bp, i) => (
          <div key={`${bp.genre}-${bp.name}-${i}`} className="card card-tight" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 6 }}>
            <div>
              <div className="row" style={{ marginBottom: 4 }}>
                <span className="pill" style={{ fontSize: 10 }}>{RULE_MODES.find((m) => m.id === bp.rule_mode)?.short || 'Rule'}</span>
                <span className="mini" style={{ fontWeight: 700 }}>{bp.severity}</span>
              </div>
              <strong style={{ fontSize: 13 }}>{bp.name}</strong>
              <p className="mini" style={{ margin: '4px 0 0', lineHeight: 1.4 }}>{bp.description}</p>
            </div>
            <div className="row" style={{ marginTop: 4 }}>
              <span className="mini">{bp.target_predicate ? `Attr: ${bp.target_predicate}` : bp.unlock_chapter ? `Unlocks Ch ${bp.unlock_chapter}` : 'Guard'}</span>
              <button type="button" className="btn btn-xs btn-walnut" onClick={() => onPick(bp)}>+ Use rule</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RuleEditorCard({
  index = 0,
  rule,
  lens,
  onChange,
  onRemove = null,
  ideateUrl = '/api/ai/ideate',
  domain = 'narrative',
  contextMeta = {}
}) {
  const { notify } = useStudio();
  const [guideText, setGuideText] = useState('');
  const [guiding, setGuiding] = useState(false);
  const ph = lens?.placeholders || {};
  const mode = rule.rule_mode || 'world_invariant';

  const patch = (fields) => onChange({ ...rule, ...fields });

  const askGuide = async () => {
    setGuiding(true);
    const before = { ...rule };
    try {
      const res = await api.post(ideateUrl, {
        scope: 'rule',
        seed: guideText.trim(),
        variant: Math.floor(Math.random() * 10),
        context: {
          domain,
          rule_mode: guideText.trim() ? '' : mode,
          genre_hint: lens?.label || '',
          draft_rule: before,
          ...contextMeta
        }
      });
      if (res.fields) {
        onChange({ ...rule, ...res.fields });
        notify(`Populated "${res.fields.name || 'continuity rule'}"`, {
          onUndo: () => onChange(before)
        });
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setGuiding(false);
    }
  };

  return (
    <div className="card card-tight" style={{ background: 'var(--surface-elevated)' }}>
      <datalist id="palimpsest-attr-presets">
        {ATTRIBUTE_PRESETS.map((a) => <option key={a} value={a} />)}
      </datalist>

      <div className="row" style={{ flexWrap: 'wrap', paddingBottom: 10, borderBottom: '1px solid var(--line)', marginBottom: 10 }}>
        <span style={{ font: '700 11px var(--mono)', letterSpacing: '0.09em', color: 'var(--walnut)' }}>RULE #{index + 1}</span>
        <div className="seg-bar" role="group" aria-label="Rule mechanism">
          {RULE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`seg-btn ${mode === m.id ? 'active' : ''}`}
              onClick={() => patch({ rule_mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {onRemove && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={onRemove}>Remove ×</button>
        )}
      </div>

      {/* Plain-Language Rule Builder */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 7px 5px 11px', borderRadius: 'var(--radius-sm)', background: 'var(--well)', border: '1px solid var(--line-strong)', marginBottom: 12 }}>
        <Sliders size={13} style={{ color: 'var(--walnut)', flexShrink: 0 }} />
        <input
          value={guideText}
          onChange={(e) => setGuideText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); askGuide(); } }}
          placeholder="Describe a rule in plain English (e.g. 'Broken weapons cannot be used')…"
          style={{ flex: 1, border: 0, background: 'transparent', outline: 'none', fontSize: 12.25, color: 'var(--ink)' }}
        />
        <button type="button" className="btn btn-xs btn-walnut" onClick={askGuide} disabled={guiding}>
          {guiding ? 'Filling…' : 'Auto-fill fields'}
        </button>
      </div>

      {/* Balanced 12-Column Grid */}
      <div className="rule-grid-12">
        <div className="field col-8">
          <label>Rule name</label>
          <input className="input" value={rule.name || ''} onChange={(e) => patch({ name: e.target.value })} placeholder={ph.name || 'Rule title'} />
        </div>
        <div className="field col-4">
          <label>Strictness</label>
          <select className="input" value={rule.severity || 'REVIEW'} onChange={(e) => patch({ severity: e.target.value })}>
            <option value="BLOCKING">Strict (Blocks publishing)</option>
            <option value="REVIEW">Review (Flag to check)</option>
            <option value="ADVISORY">Note (Reminder only)</option>
          </select>
        </div>

        {(mode === 'state_gate' || mode === 'progression_cap') && (
          <div className="field col-4">
            <label>Tracked attribute (preset or custom)</label>
            <input className="input" list="palimpsest-attr-presets" value={rule.target_predicate || ''} onChange={(e) => patch({ target_predicate: e.target.value })} placeholder={`e.g. ${ph.predicate || 'status'}`} />
          </div>
        )}
        {mode === 'state_gate' && (
          <div className="field col-4">
            <label>Restricted states</label>
            <input className="input" value={rule.blocked_values || ''} onChange={(e) => patch({ blocked_values: e.target.value })} placeholder={`e.g. ${ph.blocked || 'missing, locked'}`} />
          </div>
        )}
        {mode === 'progression_cap' && (
          <div className="field col-4">
            <label>Tier order (low → high, optional)</label>
            <input className="input" value={rule.tier_order || ''} onChange={(e) => patch({ tier_order: e.target.value })} placeholder={`e.g. ${ph.tiers || 'Novice, Adept, Master'}`} />
          </div>
        )}
        {(mode === 'state_gate' || mode === 'progression_cap') && (
          <div className="field col-4">
            <label>Blocked action verbs</label>
            <input className="input" value={rule.trigger_verbs || ''} onChange={(e) => patch({ trigger_verbs: e.target.value })} placeholder={`e.g. ${ph.verbs || 'unlock, quote, enter'}`} />
          </div>
        )}

        {mode === 'chapter_lock' && (
          <div className="field col-3">
            <label>Unlock at Ch #</label>
            <input className="input" type="number" min={2} max={500} value={rule.unlock_chapter || 5} onChange={(e) => patch({ unlock_chapter: Number(e.target.value) || 5 })} />
          </div>
        )}

        <div className={`field ${mode === 'chapter_lock' ? 'col-9' : mode === 'lexical_guard' ? 'col-6' : 'col-4'}`} style={{ order: mode === 'chapter_lock' || mode === 'lexical_guard' ? 1 : 2 }}>
          <label>
            {mode === 'chapter_lock'
              ? 'Locked reveal / spoiler phrases'
              : mode === 'lexical_guard'
                ? 'Forbidden words / anachronisms (comma-separated)'
                : 'Optional banned phrases'}
          </label>
          <input className="input" value={rule.forbidden_phrase || ''} onChange={(e) => patch({ forbidden_phrase: e.target.value })} placeholder={`e.g. ${ph.phrase || 'suddenly'}`} />
        </div>

        <div className={`field ${mode === 'chapter_lock' ? 'col-12' : mode === 'lexical_guard' ? 'col-6' : 'col-8'}`} style={{ order: mode === 'chapter_lock' || mode === 'lexical_guard' ? 2 : 1 }}>
          <label>World law / continuity invariant</label>
          <input className="input" value={rule.description || ''} onChange={(e) => patch({ description: e.target.value })} placeholder={ph.desc || 'Describe the continuity invariant…'} />
        </div>
      </div>

      <RuleLogicBar rule={rule} lens={lens} />
    </div>
  );
}
