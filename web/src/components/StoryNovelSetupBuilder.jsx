import React, { useState } from 'react';
import { Plus, Trash2, Cpu, PenTool, Layers, X, Users, MapPin, Package } from 'lucide-react';
import { LiquidHorizonNav, LiquidChamberStage, ChamberFlowFooter } from './BotanicalMotion';
import AnimatedSuggestionInput from './AnimatedSuggestionInput';

const BOOK_TITLE_SUGGESTIONS = [
  'The Silver-Leaf Alchemist of Academy Ward 7 (Light Novel)',
  'Return of the Clockwork Cartographer (Web Novel Serial)',
  'The Harbor Ledger of Winter 1894 (Literary Mystery)',
  'Chronicles of the Sovereign Library (Epic Fantasy)',
  'Notes on West African Constitutional History (Non-Fiction)'
];

const BOOK_SUBTITLE_SUGGESTIONS = [
  'Volume I · The Entrance Examination',
  'Arc 1 · Awakening in the Lower District',
  'Book One of the Salt Archive',
  'Annotated Edition & Companion Notes'
];

const BOOK_ARCHETYPES = [
  {
    key: 'light_novel',
    label: 'Light Novel (LN)',
    arena: 'light_novel',
    unitLabel: 'Chapter',
    indexLabel: 'Cast, Skills & Volume Notes',
    defaultPov: 'First Person',
    categories: ['Character', 'Skill / Ability', 'Location', 'Item / Relic', 'Relationship']
  },
  {
    key: 'web_novel',
    label: 'Web Novel / Serial',
    arena: 'web_novel',
    unitLabel: 'Episode',
    indexLabel: 'Series Codex & Cast',
    defaultPov: 'Close Third',
    categories: ['Character', 'Location', 'Faction / Guild', 'System / Ability', 'Plot Hook']
  },
  {
    key: 'fiction',
    label: 'Novel / Fiction',
    arena: 'literary',
    unitLabel: 'Chapter',
    indexLabel: 'Reference Index',
    defaultPov: 'Close Third',
    categories: ['Character', 'Location', 'Item', 'Faction']
  },
  {
    key: 'investigative',
    label: 'Mystery / Thriller',
    arena: 'mystery',
    unitLabel: 'Chapter',
    indexLabel: 'Cast & Evidence Index',
    defaultPov: 'Close Third',
    categories: ['Character', 'Location', 'Evidence', 'Claim']
  },
  {
    key: 'nonfiction',
    label: 'Non-Fiction / Thesis',
    arena: 'nonfiction',
    unitLabel: 'Chapter',
    indexLabel: 'Concept & Source Index',
    defaultPov: 'Analytical / Authorial',
    categories: ['Concept', 'Case Study', 'Person', 'Source']
  },
  {
    key: 'essays',
    label: 'Essays / Memoir',
    arena: 'literary',
    unitLabel: 'Essay',
    indexLabel: 'People, Themes & Places',
    defaultPov: 'First Person',
    categories: ['Person', 'Place', 'Theme', 'Memory / Object']
  }
];

const POV_PRESETS = [
  ['Close Third', 'Close Third Person (Single Character Lens)'],
  ['Multi-POV', 'Multiple POV (Alternating Characters)'],
  ['First Person', 'First Person ("I" — Direct Narrator)'],
  ['First Person Retrospective', 'First Person Retrospective / Memoir'],
  ['Omniscient', 'Omniscient Third Person'],
  ['Second Person', 'Second Person ("You")'],
  ['Epistolary / Documentary', 'Epistolary / Dossier & Multi-Voice'],
  ['Analytical / Authorial', 'Analytical / Editorial Voice (Non-Fiction)']
];

const TENSE_OPTIONS = [
  ['Past', 'Past Tense'],
  ['Present', 'Present Tense'],
  ['Dual Timeline', 'Dual Timeline (Past & Present)']
];

const CAUSALITY_OPTS = [
  ['OPENING', 'Opening'],
  ['THEREFORE', 'Therefore · Consequence'],
  ['BUT', 'But · Tension / Complication'],
  ['MEANWHILE', 'Meanwhile · Parallel Thread']
];

/**
 * Strips any accidental trailing section number/numeral (e.g. "Chapter 1" -> "Chapter", "Part I" -> "Part")
 * so labels never duplicate into "Chapter 1 1".
 */
export function normalizeUnitSingular(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Chapter';
  const stripped = trimmed.replace(/\s+(?:#?\d+|[IVXLCDM]+)$/i, '').trim();
  return stripped || trimmed;
}

function isCharacterLikeKind(kind) {
  return /^(character|person|protagonist|antagonist|cast|figure|disciple|elder|suspect|witness|speaker|author)/i.test(String(kind || '').trim());
}

export default function StoryNovelSetupBuilder({
  title,
  setTitle,
  subtitle,
  setSubtitle,
  lens,
  ruleCatalog,
  explicitArenaKey,
  setExplicitArenaKey,
  audience,
  setAudience,
  pov,
  setPov,
  tense,
  setTense,
  targetChapterWords,
  setTargetChapterWords,
  firstRule,
  setFirstRule,
  submitting,
  onSubmitStoryStructure
}) {
  const [step, setStep] = useState('book');
  const [archetypeKey, setArchetypeKey] = useState('fiction');
  const [customGenre, setCustomGenre] = useState('');
  const [unitLabel, setUnitLabel] = useState('Chapter');
  const [indexLabel, setIndexLabel] = useState('Reference Index');
  const [categories, setCategories] = useState(['Character', 'Location', 'Item', 'Faction']);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [customPovMode, setCustomPovMode] = useState(false);

  const [activeElemIdx, setActiveElemIdx] = useState(0);
  const [viewAllEntries, setViewAllEntries] = useState(false);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [compileAdaptive, setCompileAdaptive] = useState(true);

  const [chapterTitle, setChapterTitle] = useState('');
  const [timeOfDay, setTimeOfDay] = useState('');
  const [prevSummary, setPrevSummary] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [plotMovement, setPlotMovement] = useState('');

  // Clean empty starter slots ready for the user's own cast & setting
  const [elements, setElements] = useState([
    {
      name: '',
      kind: 'Character',
      presence_mode: 'pov',
      chapter_role: '',
      biology: '',
      first_impression: '',
      initial_state: '',
      target_state: ''
    },
    {
      name: '',
      kind: 'Character',
      presence_mode: 'featured',
      chapter_role: '',
      biology: '',
      first_impression: '',
      initial_state: '',
      target_state: ''
    },
    {
      name: '',
      kind: 'Location',
      presence_mode: 'featured',
      chapter_role: '',
      biology: '',
      first_impression: '',
      initial_state: '',
      target_state: ''
    }
  ]);

  const [beats, setBeats] = useState([
    { title: '', causality: 'OPENING', beat_role: 'hook', detail: '', characters_text: '', items_text: '', target_tension: 5 },
    { title: '', causality: 'THEREFORE', beat_role: 'complication', detail: '', characters_text: '', items_text: '', target_tension: 7 }
  ]);

  const cleanUnit = normalizeUnitSingular(unitLabel);
  const cleanIndex = indexLabel.trim() || 'Reference Index';
  const isKnownPovPreset = POV_PRESETS.some(([val]) => val === pov);

  const applyArchetype = (arch) => {
    setArchetypeKey(arch.key);
    setExplicitArenaKey(arch.arena);
    const prevUnit = cleanUnit;
    setUnitLabel(arch.unitLabel);
    setIndexLabel(arch.indexLabel);
    setCategories(arch.categories);
    if (arch.defaultPov) {
      setPov(arch.defaultPov);
      setCustomPovMode(false);
    }
    if (!chapterTitle.trim() || chapterTitle.trim() === `Opening ${prevUnit}` || chapterTitle.trim() === `${prevUnit} 1`) {
      setChapterTitle(`Opening ${arch.unitLabel}`);
    }
  };

  const handleUnitLabelChange = (nextVal) => {
    const prevBase = cleanUnit;
    setUnitLabel(nextVal);
    const nextBase = normalizeUnitSingular(nextVal);
    if (!chapterTitle.trim() || chapterTitle.trim() === `Opening ${prevBase}` || chapterTitle.trim() === `${prevBase} 1`) {
      setChapterTitle(`Opening ${nextBase}`);
    }
  };

  const addCustomCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (!categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setCategories((prev) => [...prev, trimmed]);
    }
    setNewCategoryName('');
  };

  const removeCategory = (cat) => {
    if (categories.length <= 1) return;
    setCategories((prev) => prev.filter((c) => c !== cat));
  };

  const namedElements = elements.filter((e) => e.name.trim());
  const namedCharacterCount = namedElements.filter((e) => isCharacterLikeKind(e.kind)).length;
  const filledBeats = beats.filter((b) => b.title.trim() || b.detail.trim());

  const updateElement = (idx, patch) => {
    setElements((prev) => prev.map((el, i) => (i === idx ? { ...el, ...patch } : el)));
  };

  const addElementRow = (kindOverride = '', presetRole = '', presetPresence = 'featured') => {
    const chosenKind = kindOverride || categories[0] || 'Character';
    setElements((prev) => {
      const next = [
        ...prev,
        {
          name: '',
          kind: chosenKind,
          presence_mode: presetPresence,
          chapter_role: presetRole,
          biology: '',
          first_impression: '',
          initial_state: '',
          target_state: ''
        }
      ];
      setActiveElemIdx(next.length - 1);
      return next;
    });
  };

  const removeElementRow = (idx) => {
    setElements((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveElemIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const updateBeat = (idx, patch) => {
    setBeats((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  const addBeatRow = () => {
    setBeats((prev) => {
      const next = [
        ...prev,
        {
          title: '',
          causality: prev.length % 2 === 1 ? 'THEREFORE' : 'BUT',
          beat_role: 'complication',
          detail: '',
          characters_text: '',
          items_text: '',
          target_tension: Math.min(10, 5 + prev.length)
        }
      ];
      setActiveBeatIdx(next.length - 1);
      return next;
    });
  };

  const removeBeatRow = (idx) => {
    setBeats((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveBeatIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const appendBeatTag = (idx, val) => {
    setBeats((prev) =>
      prev.map((b, i) => {
        if (i !== idx) return b;
        const cur = String(b.characters_text || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (cur.includes(val)) return b;
        return { ...b, characters_text: [...cur, val].join(', ') };
      })
    );
  };

  const triggerSubmit = (destination = 'manuscript') => {
    const leadFocus =
      namedElements.find((c) => c.presence_mode === 'pov') ||
      namedElements.find((c) => isCharacterLikeKind(c.kind) && c.presence_mode !== 'future' && c.presence_mode !== 'forbidden');
    const leadPlace = namedElements.find((e) => /^(place|location|setting|site|region|venue|area)$/i.test(e.kind));
    const normalizedBeats = beats
      .filter((b) => b.title.trim() || b.detail.trim())
      .map((b, idx) => ({
        ...b,
        title: b.title.trim() || `Beat ${idx + 1}`
      }));

    const allCats = Array.from(
      new Set([...categories, ...namedElements.map((e) => e.kind.trim())].filter(Boolean))
    );

    const enrichedElements = namedElements.map((el) => ({
      ...el,
      summary: [el.chapter_role, el.biology, el.first_impression].map((s) => String(s || '').trim()).filter(Boolean).join(' · ')
    }));

    onSubmitStoryStructure({
      destination,
      storySetup: {
        custom_genre: customGenre.trim() || lens?.label || '',
        unit_label: cleanUnit,
        index_label: cleanIndex,
        custom_categories: allCats,
        chapter_title: chapterTitle.trim() || `${cleanUnit} 1`,
        pov: leadFocus?.name?.trim() || '',
        location: leadPlace?.name?.trim() || '',
        time_of_day: timeOfDay.trim(),
        prev_summary: prevSummary.trim(),
        synopsis: synopsis.trim(),
        plot_movement: plotMovement.trim(),
        elements: enrichedElements,
        beats: normalizedBeats,
        compile_adaptive: compileAdaptive
      }
    });
  };

  const stage1Done = Boolean(title.trim());
  const stage2Done = namedElements.length > 0;
  const stage3Done = Boolean(synopsis.trim() || filledBeats.length > 0);

  const steps = [
    {
      id: 'book',
      num: '01',
      label: 'Book & Structure',
      ctaLabel: `Next: ${cleanIndex}`,
      summary: title.trim() ? `${title.trim()} · ${pov}` : 'Title, POV & structure',
      done: stage1Done,
      requirementHint: 'Enter a book title to unlock Stage 02.'
    },
    {
      id: 'elements',
      num: '02',
      label: cleanIndex,
      ctaLabel: `Next: Opening ${cleanUnit} Outline`,
      summary: `${namedElements.length} named${namedCharacterCount ? ` (${namedCharacterCount} cast)` : ''}`,
      done: stage2Done,
      requirementHint: `Name at least one character or entry in ${cleanIndex} to unlock Stage 03.`
    },
    {
      id: 'beats',
      num: '03',
      label: `Opening ${cleanUnit} Outline`,
      ctaLabel: 'Next: Rules & Launch',
      summary: `${filledBeats.length} beat${filledBeats.length === 1 ? '' : 's'}`,
      done: stage3Done,
      requirementHint: `Describe the opening ${cleanUnit.toLowerCase()} or add a beat to unlock Stage 04.`
    },
    {
      id: 'neuro',
      num: '04',
      label: 'Rules & Create',
      summary: compileAdaptive ? 'Adaptive continuity' : 'Standing rule',
      done: Boolean(firstRule.trim()),
      requirementHint: 'Enter a primary standing rule to create your project.'
    }
  ];

  const curBeat = beats[activeBeatIdx] || beats[0];

  const renderEntryCard = (el, idx) => {
    const charLike = isCharacterLikeKind(el.kind);
    return (
      <div
        key={idx}
        className="event-plan-card stack"
        style={{ gap: 12, background: 'var(--c-canvas)', padding: '16px 18px' }}
      >
        <div className="row">
          <div className="actions" style={{ gap: 8 }}>
            <span className="eyebrow" style={{ margin: 0 }}>
              {charLike ? `Character / Person #${idx + 1}` : `${el.kind || 'Entry'} #${idx + 1}`}
            </span>
            {el.presence_mode === 'pov' && <span className="pill pill-sage">POV Lead</span>}
            {el.presence_mode === 'future' && <span className="pill">Later {cleanUnit}s</span>}
          </div>
          {elements.length > 1 && (
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeElementRow(idx)}>
              <Trash2 size={11} /> Remove
            </button>
          )}
        </div>

        <div className="grid-3">
          <div className="field">
            <label>{charLike ? 'Character / Person Name *' : 'Exact Name *'}</label>
            <input
              autoFocus={!viewAllEntries && idx === activeElemIdx}
              value={el.name}
              onChange={(e) => updateElement(idx, { name: e.target.value })}
              placeholder={charLike ? 'e.g. Wang Yu, Lin Mei, Elder Shen…' : 'e.g. Azure Cloud Peak, Remnant Seal…'}
            />
          </div>
          <div className="field">
            <label>Category (pick or type custom)</label>
            <input
              list="dynamic-book-categories"
              value={el.kind}
              onChange={(e) => updateElement(idx, { kind: e.target.value })}
              placeholder="Character, Faction, Location, Item…"
            />
          </div>
          <div className="field">
            <label>Appearance in Opening {cleanUnit}</label>
            <select
              value={el.presence_mode}
              onChange={(e) => updateElement(idx, { presence_mode: e.target.value })}
            >
              <option value="pov">POV / Primary Lead in Opening {cleanUnit}</option>
              <option value="featured">On-Page / Active in Opening {cleanUnit}</option>
              <option value="mentioned">Mentioned / Foreshadowed Only</option>
              <option value="future">Future Cast — Enters in a Later {cleanUnit}</option>
              <option value="forbidden">Withheld from Opening {cleanUnit}</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label>{charLike ? `Role Played in This ${cleanUnit} & Story` : `Function / Role in This ${cleanUnit}`}</label>
            <input
              value={el.chapter_role}
              onChange={(e) => updateElement(idx, { chapter_role: e.target.value })}
              placeholder={
                charLike
                  ? 'e.g. Reluctant outer-sect herb keeper tested during the dawn inspection'
                  : 'e.g. Mist-locked cliffside pavilion where the opening trial unfolds'
              }
            />
          </div>
          <div className="field">
            <label>Starting State / Condition (optional)</label>
            <input
              value={el.initial_state}
              onChange={(e) => updateElement(idx, { initial_state: e.target.value })}
              placeholder={
                charLike
                  ? 'e.g. Unawakened meridian · carrying hidden bronze slip'
                  : 'e.g. Sealed since the winter decree'
              }
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label>
              {charLike
                ? 'Biology, Lineage & Physical Physiology'
                : 'Physical Structure, Origin & Properties'}
            </label>
            <textarea
              rows={2}
              value={el.biology || ''}
              onChange={(e) => updateElement(idx, { biology: e.target.value })}
              placeholder={
                charLike
                  ? 'Age, species/bloodline/constitution, build, physical traits, scars, vitality, or sensory biology…'
                  : 'Architecture, climate, material composition, age, or physical laws governing it…'
              }
            />
          </div>
          <div className="field">
            <label>
              {charLike
                ? 'Initial Description & First Impression'
                : 'Initial Visual & Sensory Impression'}
            </label>
            <textarea
              rows={2}
              value={el.first_impression || ''}
              onChange={(e) => updateElement(idx, { first_impression: e.target.value })}
              placeholder={
                charLike
                  ? 'How they first register on the page: attire, posture, voice cadence, aura, and the immediate impression they leave…'
                  : 'First sensory detail the reader notices: light, sound, atmosphere, and immediate mood…'
              }
            />
          </div>
        </div>
      </div>
    );
  };

  const finalLaunchButtons = (
    <div className="actions" style={{ gap: 8 }}>
      <button
        type="button"
        className="btn btn-sm btn-secondary"
        disabled={submitting || !stage1Done || !stage2Done || !stage3Done}
        onClick={() => triggerSubmit('architect')}
      >
        <Layers size={13} />
        <span>{submitting ? 'Creating…' : `Open ${cleanUnit} Outline`}</span>
      </button>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={submitting || !stage1Done || !stage2Done || !stage3Done}
        onClick={() => triggerSubmit('manuscript')}
      >
        <PenTool size={13} />
        <span>{submitting ? 'Creating…' : 'Create & Open Studio →'}</span>
      </button>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <LiquidHorizonNav
        id="dynamic-book-setup"
        steps={steps}
        activeId={step}
        onSelect={setStep}
        gated
      />

      <LiquidChamberStage stageKey={step}>
        {/* STAGE 01 · BOOK IDENTITY, POV & FULLY EDITABLE STRUCTURE LABELS */}
        {step === 'book' && (
          <section className="card stack" style={{ gap: 16 }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>Stage 01 · Book &amp; Narrative Structure</div>
              <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                Book Identity, Point of View &amp; Custom Terminology
              </h2>
            </div>

            <div className="specimen-slip-tray" role="group" aria-label="Book structure presets">
              {BOOK_ARCHETYPES.map((arch) => (
                <button
                  key={arch.key}
                  type="button"
                  className={`specimen-slip ${archetypeKey === arch.key ? 'is-active' : ''}`}
                  onClick={() => applyArchetype(arch)}
                >
                  <span>{arch.label}</span>
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Book or Project Title *</label>
                <AnimatedSuggestionInput
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  suggestions={BOOK_TITLE_SUGGESTIONS}
                  intervalMs={2900}
                />
              </div>
              <div className="field">
                <label>Subtitle or Volume Note (optional)</label>
                <AnimatedSuggestionInput
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  suggestions={BOOK_SUBTITLE_SUGGESTIONS}
                  intervalMs={3300}
                />
              </div>
            </div>

            {/* Restored Full Point of View (POV), Verb Tense, Genre & Target Length */}
            <div className="grid-3">
              <div className="field">
                <label>Point of View (POV)</label>
                {!customPovMode && isKnownPovPreset ? (
                  <select
                    value={pov}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomPovMode(true);
                      } else {
                        setPov(e.target.value);
                      }
                    }}
                  >
                    {POV_PRESETS.map(([val, lbl]) => (
                      <option key={val} value={val}>{lbl}</option>
                    ))}
                    <option value="__custom__">Custom POV…</option>
                  </select>
                ) : (
                  <div className="row" style={{ gap: 6 }}>
                    <input
                      value={pov}
                      onChange={(e) => setPov(e.target.value)}
                      placeholder="Type custom POV (e.g. Alternating 1st & Close 3rd)…"
                    />
                    <button
                      type="button"
                      className="btn btn-xs btn-subtle"
                      onClick={() => {
                        setPov('Close Third');
                        setCustomPovMode(false);
                      }}
                    >
                      Presets
                    </button>
                  </div>
                )}
              </div>

              <div className="field">
                <label>Verb Tense</label>
                <select value={tense} onChange={(e) => setTense(e.target.value)}>
                  {TENSE_OPTIONS.map(([val, lbl]) => (
                    <option key={val} value={val}>{lbl}</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Style &amp; Genre Arena</label>
                <select
                  value={explicitArenaKey || lens?.key || 'literary'}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setExplicitArenaKey(nextKey);
                    const chosen = (ruleCatalog?.lenses || []).find((l) => l.key === nextKey);
                    if (chosen?.defaults?.pov && !customPovMode) setPov(chosen.defaults.pov);
                    if (chosen?.defaults?.tense) setTense(chosen.defaults.tense);
                  }}
                >
                  {(ruleCatalog?.lenses || []).filter((l) => l.key !== 'curriculum').map((l) => (
                    <option key={l.key} value={l.key}>{l.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* User-Editable Naming for Units, Index, Custom Genre & Word Goal */}
            <div className="grid-4">
              <div className="field">
                <label>Custom Genre Label (optional)</label>
                <input
                  value={customGenre}
                  onChange={(e) => setCustomGenre(e.target.value)}
                  placeholder={lens?.label || 'e.g. Xianxia, Noir, Biography…'}
                />
              </div>
              <div className="field">
                <label>Section Unit Noun (singular)</label>
                <input
                  value={unitLabel}
                  onChange={(e) => handleUnitLabelChange(e.target.value)}
                  placeholder="Chapter, Essay, Part, Case…"
                />
                <span className="mini" style={{ fontSize: 10.5 }}>
                  Numbers sections as <strong>{cleanUnit} 1</strong>, <strong>{cleanUnit} 2</strong>…
                </span>
              </div>
              <div className="field">
                <label>Index / Codex Name (editable)</label>
                <input
                  value={indexLabel}
                  onChange={(e) => setIndexLabel(e.target.value)}
                  placeholder="Reference Index, Cast & Codex…"
                />
              </div>
              <div className="field">
                <label>Reader &amp; Word Goal ({cleanUnit})</label>
                <div className="row" style={{ gap: 6 }}>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    style={{ flex: 1, minWidth: 90 }}
                  >
                    {(ruleCatalog?.audiences || [{ key: 'Adult' }]).map((aud) => (
                      <option key={aud.key} value={aud.key}>{aud.key.split('(')[0].trim()}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={200}
                    max={20000}
                    step={100}
                    style={{ width: 92, flexShrink: 0 }}
                    value={targetChapterWords}
                    onChange={(e) => setTargetChapterWords(Number(e.target.value) || 1500)}
                  />
                </div>
              </div>
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
            />
          </section>
        )}

        {/* STAGE 02 · CAST, CHARACTER DOSSIERS (ROLE, BIOLOGY, INITIAL IMPRESSION) & REFERENCE ENTRIES */}
        {step === 'elements' && (
          <section className="card stack" style={{ gap: 15 }}>
            <datalist id="dynamic-book-categories">
              {categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>

            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Stage 02 · {cleanIndex}</div>
                <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                  Characters, Chapter Roles, Biology &amp; Tracked Elements
                </h2>
                <div className="mini">
                  Add your lead, supporting characters, future cast members, settings, and key items — including each character’s chapter role, biology, and initial description/impression.
                </div>
              </div>

              <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-xs btn-subtle"
                  onClick={() => setViewAllEntries((v) => !v)}
                >
                  {viewAllEntries ? 'Focused Card View' : `Show All (${elements.length}) Open`}
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() => addElementRow('Character', 'Supporting / Secondary Character', 'featured')}
                >
                  <Users size={11} /> + Add Character
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() => addElementRow('Character', 'Future Character (Enters Later)', 'future')}
                >
                  <Plus size={11} /> + Future Cast
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-subtle"
                  onClick={() => addElementRow('Location', 'Scene Location / Sub-Area', 'featured')}
                >
                  <MapPin size={11} /> + Location
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-subtle"
                  onClick={() => addElementRow(categories.find((c) => !/character|location/i.test(c)) || 'Item', 'Key Artifact / Concept', 'featured')}
                >
                  <Package size={11} /> + Item / Concept
                </button>
              </div>
            </div>

            {/* Editable Category Palette */}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', padding: '9px 12px', background: 'var(--well)', borderRadius: 'var(--radius-md)', border: '1px solid var(--line)' }}>
              <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="mini" style={{ fontWeight: 600 }}>Categories:</span>
                {categories.map((cat) => (
                  <span key={cat} className="pill" style={{ gap: 4 }}>
                    <button
                      type="button"
                      style={{ background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer', font: 'inherit' }}
                      title={`Add ${cat} entry`}
                      onClick={() => addElementRow(cat)}
                    >
                      + {cat}
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink-muted)', cursor: 'pointer', display: 'inline-flex' }}
                        title={`Remove ${cat} category`}
                        onClick={() => removeCategory(cat)}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              <div className="actions" style={{ gap: 5 }}>
                <input
                  className="input"
                  style={{ width: 155, height: 26, padding: '0 8px', fontSize: 11.5 }}
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomCategory();
                    }
                  }}
                  placeholder="New custom category…"
                />
                <button type="button" className="btn btn-xs btn-secondary" onClick={addCustomCategory}>
                  Add
                </button>
              </div>
            </div>

            {viewAllEntries ? (
              <div className="stack" style={{ gap: 12 }}>
                {elements.map((el, idx) => renderEntryCard(el, idx))}
              </div>
            ) : (
              <>
                {/* Cast & Entry Slip Tray with Direct "+ Add Another Character" Slot */}
                <div className="specimen-slip-tray" role="tablist" aria-label="Tracked entries">
                  {elements.map((el, idx) => (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={activeElemIdx === idx}
                      className={`specimen-slip ${activeElemIdx === idx ? 'is-active' : ''}`}
                      onClick={() => setActiveElemIdx(idx)}
                    >
                      <span className="specimen-slip-kind">{el.kind || 'Entry'}</span>
                      <span>{el.name.trim() || `Slot ${idx + 1}`}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="specimen-slip"
                    style={{ borderStyle: 'dashed' }}
                    onClick={() => addElementRow('Character', 'Additional Character', 'featured')}
                  >
                    <Plus size={12} />
                    <span>Add Character</span>
                  </button>
                </div>

                {elements[activeElemIdx] && (
                  <LiquidChamberStage stageKey={`elem-focus-${activeElemIdx}`}>
                    {renderEntryCard(elements[activeElemIdx], activeElemIdx)}
                  </LiquidChamberStage>
                )}
              </>
            )}

            <div className="actions" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                onClick={() => addElementRow('Character', 'Additional Character in Cast', 'featured')}
              >
                <Plus size={12} /> Add Another Character
              </button>
              <button
                type="button"
                className="btn btn-xs btn-subtle"
                onClick={() => addElementRow(categories[1] || 'Location', '', 'featured')}
              >
                <Plus size={12} /> Add Another Setting / Element
              </button>
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={`${namedElements.length} named entry(s) in ${cleanIndex}${namedCharacterCount ? ` · ${namedCharacterCount} character(s)` : ''}`}
            />
          </section>
        )}

        {/* STAGE 03 · OPENING SECTION / CHAPTER OUTLINE & BEATS */}
        {step === 'beats' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Stage 03 · Opening {cleanUnit} Outline</div>
                <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                  Opening Context, Scene Direction &amp; Beats
                </h2>
                <div className="mini">
                  Map how your opening {cleanUnit.toLowerCase()} begins. From {cleanUnit} 2 onward, PALIMPSEST automatically carries forward the preceding {cleanUnit.toLowerCase()}’s summary and state changes.
                </div>
              </div>
              <button type="button" className="btn btn-xs btn-secondary" onClick={addBeatRow}>
                <Plus size={11} /> + Add Beat
              </button>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Opening {cleanUnit} Title (editable)</label>
                <input
                  value={chapterTitle}
                  onChange={(e) => setChapterTitle(e.target.value)}
                  placeholder={`e.g. The Ash Herb Ledger`}
                />
              </div>
              <div className="field">
                <label>Timeline / Chronology Marker (optional)</label>
                <input
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  placeholder="e.g. Third Frost · Dawn Watch"
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Situation Entering {cleanUnit} 1 (optional)</label>
                <textarea
                  rows={2}
                  value={prevSummary}
                  onChange={(e) => setPrevSummary(e.target.value)}
                  placeholder={`Where your cast and setting stand right before ${cleanUnit} 1 opens…`}
                />
              </div>
              <div className="field">
                <label>What Happens in Opening {cleanUnit} *</label>
                <textarea
                  rows={2}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder={`Describe the core events, conflicts, or movement in ${cleanUnit} 1…`}
                />
              </div>
            </div>

            <div className="specimen-slip-tray" role="tablist" aria-label="Section beats">
              {beats.map((b, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={activeBeatIdx === idx}
                  className={`specimen-slip ${activeBeatIdx === idx ? 'is-active' : ''}`}
                  onClick={() => setActiveBeatIdx(idx)}
                >
                  <span className="specimen-slip-kind">0{idx + 1} · {b.causality}</span>
                  <span>{b.title.trim() || `Beat ${idx + 1}`}</span>
                </button>
              ))}
            </div>

            {curBeat && (
              <LiquidChamberStage stageKey={`beat-focus-${activeBeatIdx}`}>
                <div className="event-plan-card stack" style={{ gap: 10, background: 'var(--c-canvas)', padding: '15px 17px' }}>
                  <div className="grid-3" style={{ alignItems: 'end' }}>
                    <div className="field" style={{ gridColumn: 'span 2' }}>
                      <label>Beat #{activeBeatIdx + 1} Title</label>
                      <input
                        value={curBeat.title}
                        onChange={(e) => updateBeat(activeBeatIdx, { title: e.target.value })}
                        placeholder="Key scene turn, encounter, or discovery"
                      />
                    </div>
                    <div className="field">
                      <label>Causal Link</label>
                      <div className="row" style={{ gap: 6 }}>
                        <select value={curBeat.causality} onChange={(e) => updateBeat(activeBeatIdx, { causality: e.target.value })}>
                          {CAUSALITY_OPTS.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                        </select>
                        {beats.length > 1 && (
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeBeatRow(activeBeatIdx)}>
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="field">
                    <label>Beat Details</label>
                    <textarea
                      rows={2}
                      value={curBeat.detail}
                      onChange={(e) => updateBeat(activeBeatIdx, { detail: e.target.value })}
                      placeholder="Specific interactions, dialogue turns, or discoveries in this beat…"
                    />
                  </div>

                  {namedElements.length > 0 && (
                    <div className="actions" style={{ gap: 5, flexWrap: 'wrap' }}>
                      <span className="mini">Tag cast &amp; entries:</span>
                      {namedElements.map((el, ei) => (
                        <button
                          key={`el-${ei}`}
                          type="button"
                          className="btn btn-xs btn-subtle"
                          onClick={() => appendBeatTag(activeBeatIdx, el.name.trim())}
                        >
                          + {el.name.trim()}
                        </button>
                      ))}
                      {curBeat.characters_text && (
                        <span className="pill pill-sage">{curBeat.characters_text}</span>
                      )}
                    </div>
                  )}
                </div>
              </LiquidChamberStage>
            )}

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={`${filledBeats.length} beat(s) planned for Opening ${cleanUnit}`}
            />
          </section>
        )}

        {/* STAGE 04 · CONTINUITY RULES & PROJECT CREATION */}
        {step === 'neuro' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Stage 04 · Continuity Governance</div>
                <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                  Standing Rules &amp; Continuity Compiler
                </h2>
              </div>
              <label className="pill pill-sage" style={{ cursor: 'pointer', height: 28, padding: '0 11px' }}>
                <input
                  type="checkbox"
                  checked={compileAdaptive}
                  onChange={(e) => setCompileAdaptive(e.target.checked)}
                  style={{ marginRight: 6 }}
                />
                <Cpu size={12} /> Compile Custom Ontology &amp; Rules
              </label>
            </div>

            <div className="grid-3">
              {[
                ['STATE CONSISTENCY', `Prevents any character or entry from contradicting its recorded biology, condition, or state at ${cleanUnit} T.`],
                ['KNOWLEDGE BOUNDARY', 'Ensures characters never act on secrets, motives, or facts before the exact section where they learn them.'],
                ['T+1 STATE EXTRACTION', `Tracks permanent changes inside each ${cleanUnit.toLowerCase()} so ${cleanUnit} T+1 inherits updated states.`]
              ].map(([lbl, desc]) => (
                <div key={lbl} className="event-plan-card" style={{ background: 'var(--c-canvas)' }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', color: 'var(--c-signal)' }}>{lbl}</div>
                  <div className="mini" style={{ marginTop: 4, lineHeight: 1.55 }}>{desc}</div>
                </div>
              ))}
            </div>

            <div className="field">
              <label>Primary Standing Rule (editable) *</label>
              <input value={firstRule} onChange={(e) => setFirstRule(e.target.value)} />
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={step}
              onSelect={setStep}
              gated
              statusText={`${title.trim()} · ${pov} · ${namedElements.length} in ${cleanIndex} · ${filledBeats.length} beat(s)`}
              finalActions={finalLaunchButtons}
            />
          </section>
        )}
      </LiquidChamberStage>
    </div>
  );
}
