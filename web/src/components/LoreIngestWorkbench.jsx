import React, { useState } from 'react';
import {
  FileText, Plus, Trash2, CheckCircle2, ArrowRight, Layers,
  Users, Package, MapPin, CalendarClock, ShieldAlert, RefreshCw
} from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import { SpringSegBar } from './MotionPrimitives';
import { StepSurfBar, StatusDot } from './DesignSystem';

const SAMPLE_LORE_PRESETS = [
  {
    label: 'Mystery Synopsis',
    arena: 'mystery',
    audience: 'Adult',
    text: `Title: The Stopped Watch at Platform Three
Genre: Fair-Play Detective Mystery
Audience: Adult

Characters:
- Inspector Nora Halstead (Lead Detective): Methodical investigator who trusts physical receipts over witness alibis.
- Arthur Mercer (Estate Solicitor): Nervous lawyer whose silver pocket watch stopped at 20:40.
- Celine Cho (Archivist): Paper-fiber specialist guarding the Savoy ledger room.

Items & Tiny Objects:
- Ledger of Dockside Transfers (Key Exhibit): Water-stained account book missing page 14.
- Torn Blue Cloakroom Ticket #47 (Micro-Clue): Smells faintly of cedarwood oil, found beneath the parlor radiator.
- Bent Brass Latchkey (Pocket Prop): Service-stair key with green verdigris in the teeth.

Locations:
- Savoy Conservatory Parlor (Crime Scene): Glass-roofed winter room overlooking the canal.
- Platform Three Waiting Room (Alibi Site): Rain-swept commuter platform logged by the 22:15 train.

Rules:
- Arthur Mercer's forged train stub cannot be exposed until Chapter 4.
- Evidence marked tampered cannot be cited in court without Celine Cho's fiber verification.

Chapter 1: Rain Over the Conservatory
At 21:10 in the Savoy Conservatory Parlor, Inspector Nora Halstead inspects the Ledger of Dockside Transfers and discovers Torn Blue Cloakroom Ticket #47 wedged beneath the radiator without Arthur Mercer present.

Chapter 2: The 22:15 Alibi
At Platform Three Waiting Room at dusk, Nora Halstead confronts Arthur Mercer about his stopped pocket watch and the Bent Brass Latchkey while Celine Cho cross-checks the cloakroom register.`
  },
  {
    label: "Children's Adventure",
    arena: 'childrens',
    audience: 'Middle Grade (Ages 8–12)',
    text: `Title: Pippa Finch and the Clockwork Treehouse
Genre: Children's & Middle Grade Adventure
Audience: Middle Grade (Ages 8–12)

Pippa Finch, a curious ten-year-old mapmaker, climbs into the Clockwork Oak Treehouse on Saturday morning carrying her Starlight Brass Compass and a tiny Acorn Brass Whistle tied to a red shoelace. Her best friend Toby Morales brings a dented Tin of Lemon Drops hiding a folded cipher scrap.

Rule: Grown-ups must never solve the riddle for the Lost Lantern Club; the Starlight Brass Compass only points true when shared honestly between friends.

Chapter 1: The Whispering Periscope
Inside the Clockwork Oak Treehouse at mid-morning, Pippa Finch and Toby Morales test the Starlight Brass Compass and spot a mysterious lantern blink from Bramblewick Bell-Tower Attic.

Chapter 2: Three Stairs to the Owls
At dusk inside Bramblewick Bell-Tower Attic, Pippa Finch blows the Acorn Brass Whistle to wake Barnaby Thistle and trade the folded cipher scrap from the Tin of Lemon Drops for the missing bell gear.`
  },
  {
    label: 'Epic Fantasy Lore',
    arena: 'fantasy',
    audience: 'Adult',
    text: `Title: Oath of the Sunken Map-Hall
Genre: Epic Fantasy
Audience: Adult

Characters:
- Seren Valdren (Oath-Warden): Borderlands envoy bearing the last uncracked royal charter.
- Caelum Ashcroft (Royal Cartographer): Siege mapmaker who knows which bridges were erased from official maps.

Items:
- Sunstone Ward-Lantern (Bound Relic): Bronze lantern whose flame dims whenever an oath is broken nearby.

Tiny Objects:
- Split Wax Signet Ring (Micro-Heirloom): Heavy silver ring nicked along the heron crest.
- Salt-Stained Ferry Coin (Pocket Token): Square iron coin stamped at the winter ford.

Locations:
- Citadel of Thornveil (Fortress Keep): Wind-scoured basalt citadel guarding the northern pass.
- The Sunken Map-Hall (Sub-Area): Vaulted mosaic chamber beneath Thornveil showing vanished rivers.

Chapter 1: The Dimming Flame
Before dawn at the Citadel of Thornveil, Seren Valdren presents the Split Wax Signet Ring at the iron gate, only for the Sunstone Ward-Lantern to flicker as Caelum Ashcroft unrolls a contradicting frontier chart.

Chapter 2: Beneath the Mosaic Floor
At midnight inside The Sunken Map-Hall, Caelum Ashcroft places the Salt-Stained Ferry Coin into the dry sluice slot while Seren Valdren uncovers proof that the Regents broke the truce first.`
  },
  {
    label: 'Sci-Fi Mission Brief',
    arena: 'scifi',
    audience: 'Adult',
    text: `Title: Six Minutes Over Helion
Genre: Hard Orbital Science Fiction
Audience: Adult

Commander Kira Solis and telemetry cryptographer Daxen Vale work aboard Ring-Deck Four Airlock and the Helion Orbital Array. Kira carries the Lazarus Black-Box Drive and a hairline-cracked Amber Override Keycard. Every transmission obeys strict six-minute light-delay rules, and vented compartments cannot be entered unsuited.

Chapter 1: Unscheduled Telemetry
During Shift Two at Ring-Deck Four Airlock, Kira Solis logs a ghost ping on the Lazarus Black-Box Drive and notices fresh frost along the inner seal while Daxen Vale traces the signal to Helion Orbital Array.

Chapter 2: The Relay Burn
At 03:40 UTC aboard Helion Orbital Array, Kira Solis uses the Amber Override Keycard to lock the thruster gimbal, forcing an irreversible trajectory choice before command overrides the array.`
  }
];

const PRESENCE_CYCLE = ['pov', 'featured', 'mentioned', 'forbidden'];

export default function LoreIngestWorkbench({
  mode = 'project', // 'setup' | 'project'
  projectId = '',
  domain = 'narrative',
  initialRawText = '',
  onApplied = null,
  onCreateProjectFromBreakdown = null
}) {
  const { ruleCatalog, notify, provider } = useStudio();
  const arenas = (ruleCatalog?.lenses || []).filter((l) => (domain === 'curriculum' ? l.key === 'curriculum' : l.key !== 'curriculum'));
  const audiences = ruleCatalog?.audiences || [
    { key: 'Early Readers & Children (Ages 4–8)', short: 'Children (4–8)' },
    { key: 'Middle Grade (Ages 8–12)', short: 'Middle Grade' },
    { key: 'Young Adult (Ages 13–18)', short: 'Young Adult' },
    { key: 'New Adult (Ages 18–25)', short: 'New Adult' },
    { key: 'Adult', short: 'Adult' },
    { key: 'All Ages / Family', short: 'All Ages' },
    { key: 'Academic / General Non-Fiction', short: 'Non-Fiction' }
  ];

  const [rawText, setRawText] = useState(initialRawText || '');
  const [arenaHint, setArenaHint] = useState('');
  const [audienceHint, setAudienceHint] = useState('');
  const [fastMode, setFastMode] = useState(() => !provider?.configured || provider?.kind === 'local');
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [replaceChapters, setReplaceChapters] = useState(false);
  const [breakdown, setBreakdown] = useState(null);
  const [activeSec, setActiveSec] = useState('arena'); // 'arena' | 'characters' | 'objects' | 'places' | 'chapters' | 'all'
  const [selectedChIdx, setSelectedChIdx] = useState(0);

  const runAnalyze = async (overrideText = null, overrideArena = null, overrideAud = null) => {
    const textToParse = overrideText !== null ? overrideText : rawText;
    if (!textToParse.trim()) {
      notify('Paste your preset lore, synopsis, story idea, or chapter notes first.', { type: 'error' });
      return;
    }
    setAnalyzing(true);
    try {
      const endpoint = mode === 'project' && projectId
        ? `/api/p/${projectId}/lore/ingest`
        : '/api/ai/ingest-lore';
      const res = await api.post(endpoint, {
        raw_text: textToParse,
        domain,
        arena_key: overrideArena !== null ? overrideArena : arenaHint,
        audience: overrideAud !== null ? overrideAud : audienceHint,
        fast: fastMode
      });
      setBreakdown(res.breakdown);
      setSelectedChIdx(0);
      setActiveSec('arena');
      notify(`Extracted ${res.breakdown.characters.length} characters, ${res.breakdown.items.length + res.breakdown.objects.length} items/tiny objects, ${res.breakdown.places.length} places & ${res.breakdown.chapters.length} chapters.`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setAnalyzing(false);
    }
  };

  const updateBp = (patch) => {
    setBreakdown((prev) => {
      if (!prev) return prev;
      const nextBp = { ...prev.blueprint, ...patch };
      let nextArena = prev.arena;
      if (patch.arena_key) {
        const found = arenas.find((a) => a.key === patch.arena_key);
        if (found) nextArena = { key: found.key, label: found.label, tagline: found.tagline, vocab: found.vocab };
      }
      return { ...prev, arena: nextArena, blueprint: nextBp };
    });
  };

  const updateListEntry = (listKey, idx, patch) => {
    setBreakdown((prev) => ({
      ...prev,
      [listKey]: (prev[listKey] || []).map((item, i) => (i === idx ? { ...item, ...patch } : item))
    }));
  };

  const removeListEntry = (listKey, idx) => {
    setBreakdown((prev) => ({
      ...prev,
      [listKey]: (prev[listKey] || []).filter((_, i) => i !== idx)
    }));
  };

  const addListEntry = (listKey, template) => {
    setBreakdown((prev) => ({
      ...prev,
      [listKey]: [...(prev[listKey] || []), template]
    }));
  };

  const updateChapter = (cIdx, patch) => {
    setBreakdown((prev) => ({
      ...prev,
      chapters: (prev.chapters || []).map((ch, i) => (i === cIdx ? { ...ch, ...patch } : ch))
    }));
  };

  const cycleRosterMode = (cIdx, rIdx) => {
    setBreakdown((prev) => {
      const ch = prev.chapters[cIdx];
      if (!ch) return prev;
      const nextRoster = (ch.roster || []).map((r, i) => {
        if (i !== rIdx) return r;
        const nextMode = PRESENCE_CYCLE[(PRESENCE_CYCLE.indexOf(r.presence_mode) + 1) % PRESENCE_CYCLE.length];
        return { ...r, presence_mode: nextMode };
      });
      return {
        ...prev,
        chapters: prev.chapters.map((item, i) => (i === cIdx ? { ...item, roster: nextRoster } : item))
      };
    });
  };

  const handleCommit = async () => {
    if (!breakdown) return;
    if (mode === 'setup' && typeof onCreateProjectFromBreakdown === 'function') {
      setApplying(true);
      try {
        await onCreateProjectFromBreakdown(breakdown, rawText);
      } finally {
        setApplying(false);
      }
      return;
    }
    if (mode === 'project' && projectId) {
      setApplying(true);
      try {
        const res = await api.post(`/api/p/${projectId}/lore/apply-breakdown`, {
          breakdown,
          raw_lore_text: rawText,
          replace_chapters: replaceChapters
        });
        notify(
          `Applied to Story Bible: +${res.entitiesCreated} entities, ${res.chaptersUpdated} chapters, ${res.rosterCount} chapter assignments & ${res.plannedEventsCount} planned events.`,
          { undoId: res.undoId, onUndo: () => onApplied && onApplied() }
        );
        if (onApplied) onApplied(res);
      } catch (err) {
        notify(err.message, { type: 'error' });
      } finally {
        setApplying(false);
      }
    }
  };

  const vocab = breakdown?.arena?.vocab || {
    character: 'Characters & Cast',
    item: 'Key Items',
    object: 'Tiny Objects & Props',
    place: 'Locations & Sub-Areas',
    event: 'Pre-Planned Events'
  };

  const surfSteps = breakdown
    ? [
        { id: 'arena', num: '01', label: 'Arena & Voice', summary: `${breakdown.arena?.label || 'Genre'} · ${breakdown.blueprint?.audience?.split('(')[0]?.trim() || 'Adult'}`, done: true },
        { id: 'characters', num: '02', label: 'Cast', summary: `${breakdown.characters?.length || 0} named`, done: (breakdown.characters?.length || 0) > 0 },
        { id: 'objects', num: '03', label: 'Items & Tiny Objects', summary: `${(breakdown.items?.length || 0) + (breakdown.objects?.length || 0)} tracked`, done: (breakdown.items?.length || 0) + (breakdown.objects?.length || 0) > 0 },
        { id: 'places', num: '04', label: 'Places & Rules', summary: `${breakdown.places?.length || 0} areas · ${breakdown.rules?.length || 0} laws`, done: (breakdown.places?.length || 0) > 0 },
        { id: 'chapters', num: '05', label: 'Chapters & Events', summary: `${breakdown.chapters?.length || 0} ch · pre-planned`, done: (breakdown.chapters?.length || 0) > 0 }
      ]
    : [];

  const activeCh = breakdown?.chapters?.[selectedChIdx] || null;

  return (
    <div className="hybrid-breakdown-shell stack" style={{ gap: 14 }}>
      {/* INPUT / PASTE STAGE */}
      <div className="card stack" style={{ gap: 12 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <div>
            <div className="eyebrow" style={{ margin: 0 }}>Organic Lore, Synopsis &amp; Plot Prose Analyzer</div>
            <h3 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 19 }}>
              Paste Your External Lore, Story Idea, Outline or Plot Prose
            </h3>
          </div>
          <div className="actions" style={{ gap: 6 }}>
            <SpringSegBar
              id={`ingest-speed-${mode}`}
              size="sm"
              value={fastMode ? 'fast' : 'live'}
              onChange={(v) => setFastMode(v === 'fast')}
              options={[
                ['fast', 'Instant Parse'],
                ['live', provider?.configured ? 'AI + Parse' : 'Deep Parse']
              ]}
            />
          </div>
        </div>

        <p className="mini" style={{ margin: 0 }}>
          Drop in anything you wrote externally — a rough idea, full world lore, character bios, chapter outline, or raw prose. The engine extracts every character, tiny object, sub-location, rule, per-chapter cast, and pre-planned next event into editable hybrid sections.
        </p>

        <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="mini" style={{ fontWeight: 600 }}>Try diverse sample lore:</span>
          {SAMPLE_LORE_PRESETS.map((smp) => (
            <button
              key={smp.label}
              type="button"
              className="cmd-preset-chip"
              onClick={() => {
                setRawText(smp.text);
                setArenaHint(smp.arena);
                setAudienceHint(smp.audience);
                runAnalyze(smp.text, smp.arena, smp.audience);
              }}
            >
              {smp.label}
            </button>
          ))}
        </div>

        <textarea
          className="input"
          rows={breakdown ? 5 : 8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste your story synopsis, character sheet, world lore, list of items/locations, or chapter-by-chapter plot notes here…"
          style={{ fontFamily: 'var(--sans)', lineHeight: 1.55 }}
        />

        <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="actions" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
              value={arenaHint}
              onChange={(e) => setArenaHint(e.target.value)}
              aria-label="Genre Arena hint"
            >
              <option value="">Auto-detect Genre Arena</option>
              {arenas.map((a) => (
                <option key={a.key} value={a.key}>{a.label}</option>
              ))}
            </select>
            <select
              className="input"
              style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
              value={audienceHint}
              onChange={(e) => setAudienceHint(e.target.value)}
              aria-label="Target Audience hint"
            >
              <option value="">Auto-detect Audience</option>
              {audiences.map((aud) => (
                <option key={aud.key} value={aud.key}>{aud.key}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => runAnalyze()}
            disabled={analyzing || !rawText.trim()}
          >
            {analyzing ? <><RefreshCw size={13} /> Breaking down lore…</> : <><FileText size={13} /> {breakdown ? 'Re-Analyze Text' : 'Analyze & Break Down Into Hybrid Sections'}</>}
          </button>
        </div>
      </div>

      {/* HYBRID EDITABLE BREAKDOWN WORKBENCH */}
      {breakdown && (
        <div className="stack" style={{ gap: 12 }}>
          <StepSurfBar
            id={`lore-breakdown-surf-${mode}`}
            steps={surfSteps}
            activeId={activeSec}
            onSelect={setActiveSec}
          />

          {/* SECTION 1: ARENA, AUDIENCE, TITLE & VOICE */}
          {(activeSec === 'arena' || activeSec === 'all') && (
            <section className="card stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Hybrid Section 01 · Genre Arena, Audience &amp; Premise</div>
                  <h4 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 17 }}>
                    Detected Arena: {breakdown.arena?.label}
                  </h4>
                </div>
                <StatusDot tone="ok" label={breakdown.blueprint?.audience || 'Adult'} />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Book Title</label>
                  <input
                    className="input"
                    value={breakdown.title || ''}
                    onChange={(e) => setBreakdown((p) => ({ ...p, title: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Subtitle / Series Line</label>
                  <input
                    className="input"
                    value={breakdown.subtitle || ''}
                    onChange={(e) => setBreakdown((p) => ({ ...p, subtitle: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label>Genre Arena (Controls Theme &amp; Vocabulary)</label>
                  <select
                    className="input"
                    value={breakdown.blueprint?.arena_key || 'literary'}
                    onChange={(e) => updateBp({ arena_key: e.target.value })}
                  >
                    {arenas.map((a) => (
                      <option key={a.key} value={a.key}>{a.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Target Audience</label>
                  <select
                    className="input"
                    value={breakdown.blueprint?.audience || 'Adult'}
                    onChange={(e) => updateBp({ audience: e.target.value })}
                  >
                    {audiences.map((aud) => (
                      <option key={aud.key} value={aud.key}>{aud.key}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>POV &amp; Tense</label>
                  <div className="grid-2" style={{ gap: 6 }}>
                    <select className="input" value={breakdown.blueprint?.pov || 'Close Third'} onChange={(e) => updateBp({ pov: e.target.value })}>
                      <option>Close Third</option><option>First Person</option><option>Multiple POV</option><option>Omniscient</option>
                    </select>
                    <select className="input" value={breakdown.blueprint?.tense || 'Past'} onChange={(e) => updateBp({ tense: e.target.value })}>
                      <option>Past</option><option>Present</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="field">
                <label>Extracted Premise</label>
                <textarea
                  className="input"
                  rows={2}
                  value={breakdown.blueprint?.premise || ''}
                  onChange={(e) => updateBp({ premise: e.target.value })}
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Conflict Engine</label>
                  <input className="input" value={breakdown.blueprint?.conflict_engine || ''} onChange={(e) => updateBp({ conflict_engine: e.target.value })} />
                </div>
                <div className="field">
                  <label>World Cost / Standing Law</label>
                  <input className="input" value={breakdown.blueprint?.world_cost_rule || ''} onChange={(e) => updateBp({ world_cost_rule: e.target.value })} />
                </div>
              </div>
            </section>
          )}

          {/* SECTION 2: CHARACTERS & CAST */}
          {(activeSec === 'characters' || activeSec === 'all') && (
            <section className="card stack" style={{ gap: 10 }}>
              <div className="row">
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Hybrid Section 02 · {vocab.character}</div>
                  <div className="mini">Canonical character names, roles, nicknames, and starting states.</div>
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() => addListEntry('characters', { canonical_name: '', kind: 'Character', subtype: 'Character', importance: 'supporting', alias: '', fact_predicate: 'liveness', fact_value: 'alive', summary: '' })}
                >
                  <Plus size={12} /> Add Character
                </button>
              </div>

              {(breakdown.characters || []).length === 0 ? (
                <p className="mini">No named characters detected yet — click Add Character to define your cast.</p>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {breakdown.characters.map((ch, idx) => (
                    <div key={idx} className="card card-tight" style={{ background: 'var(--well)' }}>
                      <div className="grid-3" style={{ gap: 8, marginBottom: 6 }}>
                        <input
                          className="input"
                          placeholder="Canonical Name"
                          value={ch.canonical_name}
                          onChange={(e) => updateListEntry('characters', idx, { canonical_name: e.target.value })}
                        />
                        <input
                          className="input"
                          placeholder="Role / Archetype (e.g. Detective)"
                          value={ch.subtype || ''}
                          onChange={(e) => updateListEntry('characters', idx, { subtype: e.target.value })}
                        />
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            className="input"
                            placeholder="Nickname / Alias"
                            value={ch.alias || ''}
                            onChange={(e) => updateListEntry('characters', idx, { alias: e.target.value })}
                          />
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeListEntry('characters', idx)} title="Remove"><Trash2 size={12} /></button>
                        </div>
                      </div>
                      <input
                        className="input"
                        placeholder="Character bio, voice notes, or relationship context…"
                        value={ch.summary || ''}
                        onChange={(e) => updateListEntry('characters', idx, { summary: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: KEY ITEMS & TINY MICRO-OBJECTS */}
          {(activeSec === 'objects' || activeSec === 'all') && (
            <section className="card stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Hybrid Section 03 · {vocab.item} &amp; {vocab.object}</div>
                  <div className="mini">Controls every major artifact down to pocket clues, keys, cups, letters, and micro-props.</div>
                </div>
                <div className="actions" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    onClick={() => addListEntry('items', { canonical_name: '', kind: 'Item', subtype: 'Key Item', importance: 'major', fact_predicate: 'status', fact_value: 'intact', summary: '' })}
                  >
                    <Plus size={12} /> Add Key Item
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    onClick={() => addListEntry('objects', { canonical_name: '', kind: 'Object', subtype: 'Tiny Object / Prop', importance: 'micro', fact_predicate: 'status', fact_value: 'intact', summary: '' })}
                  >
                    <Plus size={12} /> Add Tiny Object
                  </button>
                </div>
              </div>

              <div className="grid-2" style={{ alignItems: 'start' }}>
                <div className="stack" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}><Package size={13} /> {vocab.item} ({breakdown.items?.length || 0})</strong>
                  {(breakdown.items || []).map((it, idx) => (
                    <div key={idx} className="card card-tight stack" style={{ gap: 6, background: 'var(--well)' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input className="input" value={it.canonical_name} placeholder="Item name" onChange={(e) => updateListEntry('items', idx, { canonical_name: e.target.value })} />
                        <input className="input" style={{ maxWidth: 110 }} value={it.fact_value || 'intact'} placeholder="State/Owner" onChange={(e) => updateListEntry('items', idx, { fact_value: e.target.value })} />
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeListEntry('items', idx)}><Trash2 size={12} /></button>
                      </div>
                      <input className="input" value={it.summary || ''} placeholder="Details & rules for this item…" onChange={(e) => updateListEntry('items', idx, { summary: e.target.value })} />
                    </div>
                  ))}
                </div>

                <div className="stack" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}><Layers size={13} /> {vocab.object} ({breakdown.objects?.length || 0})</strong>
                  {(breakdown.objects || []).map((ob, idx) => (
                    <div key={idx} className="card card-tight stack" style={{ gap: 6, background: 'var(--well)' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input className="input" value={ob.canonical_name} placeholder="Tiny object / prop name" onChange={(e) => updateListEntry('objects', idx, { canonical_name: e.target.value })} />
                        <input className="input" style={{ maxWidth: 110 }} value={ob.fact_value || 'intact'} placeholder="Condition" onChange={(e) => updateListEntry('objects', idx, { fact_value: e.target.value })} />
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeListEntry('objects', idx)}><Trash2 size={12} /></button>
                      </div>
                      <input className="input" value={ob.summary || ''} placeholder="Exact detail (inscriptions, flaws, where hidden)…" onChange={(e) => updateListEntry('objects', idx, { summary: e.target.value })} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* SECTION 4: LOCATIONS, FACTIONS & STORY LAWS */}
          {(activeSec === 'places' || activeSec === 'all') && (
            <section className="card stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Hybrid Section 04 · {vocab.place} &amp; Continuity Laws</div>
                  <div className="mini">Named regions, buildings, specific rooms, factions, and extracted story guardrails.</div>
                </div>
                <div className="actions" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    onClick={() => addListEntry('places', { canonical_name: '', kind: 'Place', subtype: 'Location / Area', importance: 'major', fact_predicate: 'status', fact_value: 'active', summary: '' })}
                  >
                    <Plus size={12} /> Add Location / Area
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    onClick={() => addListEntry('rules', { name: 'New Lore Law', rule_mode: 'world_invariant', severity: 'REVIEW', unlock_chapter: 5, description: '' })}
                  >
                    <Plus size={12} /> Add Rule
                  </button>
                </div>
              </div>

              <div className="grid-2" style={{ alignItems: 'start' }}>
                <div className="stack" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}><MapPin size={13} /> {vocab.place} ({breakdown.places?.length || 0})</strong>
                  {(breakdown.places || []).map((pl, idx) => (
                    <div key={idx} className="card card-tight stack" style={{ gap: 6, background: 'var(--well)' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input className="input" value={pl.canonical_name} placeholder="Location or sub-area name" onChange={(e) => updateListEntry('places', idx, { canonical_name: e.target.value })} />
                        <input className="input" style={{ maxWidth: 130 }} value={pl.subtype || ''} placeholder="Area type" onChange={(e) => updateListEntry('places', idx, { subtype: e.target.value })} />
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeListEntry('places', idx)}><Trash2 size={12} /></button>
                      </div>
                      <input className="input" value={pl.summary || ''} placeholder="Atmosphere & layout details…" onChange={(e) => updateListEntry('places', idx, { summary: e.target.value })} />
                    </div>
                  ))}
                </div>

                <div className="stack" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}><ShieldAlert size={13} /> Extracted Rules &amp; Twist Locks ({breakdown.rules?.length || 0})</strong>
                  {(breakdown.rules || []).map((rl, idx) => (
                    <div key={idx} className="card card-tight stack" style={{ gap: 6, background: 'var(--well)' }}>
                      <div className="row" style={{ gap: 6 }}>
                        <input className="input" value={rl.name} placeholder="Rule title" onChange={(e) => updateListEntry('rules', idx, { name: e.target.value })} />
                        <select className="input" style={{ width: 'auto' }} value={rl.severity || 'REVIEW'} onChange={(e) => updateListEntry('rules', idx, { severity: e.target.value })}>
                          <option value="BLOCKING">BLOCKING</option><option value="REVIEW">REVIEW</option><option value="ADVISORY">ADVISORY</option>
                        </select>
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeListEntry('rules', idx)}><Trash2 size={12} /></button>
                      </div>
                      <input className="input" value={rl.description || ''} placeholder="Rule constraint…" onChange={(e) => updateListEntry('rules', idx, { description: e.target.value })} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* SECTION 5: CHAPTER-BY-CHAPTER CAST, OBJECTS, LOCATIONS & PRE-PLANNED EVENTS */}
          {(activeSec === 'chapters' || activeSec === 'all') && (
            <section className="card stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Hybrid Section 05 · Per-Chapter Cast, Objects, Beats &amp; Pre-Planned Events</div>
                  <div className="mini">Controls who appears in each chapter, which objects &amp; places are used, and pre-planned plot movement.</div>
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  onClick={() => {
                    const nextPos = (breakdown.chapters?.length || 0) + 1;
                    addListEntry('chapters', {
                      story_position: nextPos,
                      title: `Chapter ${nextPos}`,
                      pov: breakdown.characters?.[0]?.canonical_name || '',
                      location: breakdown.places?.[0]?.canonical_name || '',
                      time_of_day: `Sequence ${nextPos}`,
                      synopsis: '',
                      plot_movement: 'Escalation → New Turn',
                      target_words: breakdown.blueprint?.target_chapter_words || 1500,
                      roster: [],
                      beats: [],
                      planned_events: []
                    });
                    setSelectedChIdx(nextPos - 1);
                  }}
                >
                  <Plus size={12} /> Add Chapter
                </button>
              </div>

              <div className="actions" style={{ gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                {(breakdown.chapters || []).map((ch, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`btn btn-sm ${selectedChIdx === idx ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSelectedChIdx(idx)}
                  >
                    Ch {ch.story_position}: {ch.title?.slice(0, 24) || 'Untitled'}
                  </button>
                ))}
              </div>

              {activeCh && (
                <div className="card card-tight stack" style={{ gap: 12, background: 'var(--well)' }}>
                  <div className="grid-3">
                    <div className="field">
                      <label>Chapter {activeCh.story_position} Title</label>
                      <input className="input" value={activeCh.title || ''} onChange={(e) => updateChapter(selectedChIdx, { title: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>POV Character</label>
                      <input className="input" value={activeCh.pov || ''} onChange={(e) => updateChapter(selectedChIdx, { pov: e.target.value })} placeholder="POV character name" />
                    </div>
                    <div className="field">
                      <label>Primary Location &amp; Time</label>
                      <div className="grid-2" style={{ gap: 6 }}>
                        <input className="input" value={activeCh.location || ''} onChange={(e) => updateChapter(selectedChIdx, { location: e.target.value })} placeholder="Setting" />
                        <input className="input" value={activeCh.time_of_day || ''} onChange={(e) => updateChapter(selectedChIdx, { time_of_day: e.target.value })} placeholder="Time" />
                      </div>
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label>Chapter Synopsis</label>
                      <textarea className="input" rows={2} value={activeCh.synopsis || ''} onChange={(e) => updateChapter(selectedChIdx, { synopsis: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>Plot Movement (Start → End Shift)</label>
                      <textarea className="input" rows={2} value={activeCh.plot_movement || ''} onChange={(e) => updateChapter(selectedChIdx, { plot_movement: e.target.value })} />
                    </div>
                  </div>

                  {/* Per-Chapter Controlled Roster */}
                  <div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <strong style={{ fontSize: 12.5 }}><Users size={12} style={{ verticalAlign: '-2px' }} /> Controlled Chapter Roster (click badge to cycle POV / Featured / Mentioned / Forbidden)</strong>
                    </div>
                    <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {(activeCh.roster || []).map((r, rIdx) => (
                        <button
                          key={rIdx}
                          type="button"
                          className={`roster-mode-pill mode-${r.presence_mode}`}
                          onClick={() => cycleRosterMode(selectedChIdx, rIdx)}
                          title="Click to cycle presence mode (POV → Featured → Mentioned → Forbidden)"
                        >
                          <span className="roster-mode-tag">{r.presence_mode.toUpperCase()}</span>
                          <span>{r.canonical_name}</span>
                          <span style={{ opacity: 0.6, fontSize: 10 }}>({r.kind})</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Pre-Planned Next Events */}
                  <div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <strong style={{ fontSize: 12.5 }}><CalendarClock size={12} style={{ verticalAlign: '-2px' }} /> Pre-Planned Chapter Events (Character × Object × Place × Time × Plot Movement)</strong>
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() => {
                          const nextEvs = [...(activeCh.planned_events || []), {
                            seq: (activeCh.planned_events?.length || 0) + 1,
                            title: 'New Planned Event',
                            character_names: activeCh.pov || '',
                            object_names: '',
                            location_name: activeCh.location || '',
                            time_marker: activeCh.time_of_day || '',
                            event_action: '',
                            plot_movement: ''
                          }];
                          updateChapter(selectedChIdx, { planned_events: nextEvs });
                        }}
                      >
                        <Plus size={11} /> Add Planned Event
                      </button>
                    </div>

                    <div className="stack" style={{ gap: 8 }}>
                      {(activeCh.planned_events || []).map((ev, eIdx) => (
                        <div key={eIdx} className="event-plan-card stack" style={{ gap: 6 }}>
                          <div className="grid-4" style={{ gap: 6 }}>
                            <input
                              className="input"
                              placeholder="Characters involved"
                              value={ev.character_names || ''}
                              onChange={(e) => {
                                const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, character_names: e.target.value } : x));
                                updateChapter(selectedChIdx, { planned_events: list });
                              }}
                            />
                            <input
                              className="input"
                              placeholder="Objects / Tiny props used"
                              value={ev.object_names || ''}
                              onChange={(e) => {
                                const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, object_names: e.target.value } : x));
                                updateChapter(selectedChIdx, { planned_events: list });
                              }}
                            />
                            <input
                              className="input"
                              placeholder="Exact place / sub-area"
                              value={ev.location_name || ''}
                              onChange={(e) => {
                                const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, location_name: e.target.value } : x));
                                updateChapter(selectedChIdx, { planned_events: list });
                              }}
                            />
                            <input
                              className="input"
                              placeholder="Time marker"
                              value={ev.time_marker || ''}
                              onChange={(e) => {
                                const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, time_marker: e.target.value } : x));
                                updateChapter(selectedChIdx, { planned_events: list });
                              }}
                            />
                          </div>
                          <div className="grid-2" style={{ gap: 6 }}>
                            <input
                              className="input"
                              placeholder="Event action (what happens)"
                              value={ev.event_action || ''}
                              onChange={(e) => {
                                const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, event_action: e.target.value, title: x.title || e.target.value.slice(0, 60) } : x));
                                updateChapter(selectedChIdx, { planned_events: list });
                              }}
                            />
                            <div className="row" style={{ gap: 6 }}>
                              <input
                                className="input"
                                placeholder="Plot movement / next-chapter setup"
                                value={ev.plot_movement || ''}
                                onChange={(e) => {
                                  const list = activeCh.planned_events.map((x, i) => (i === eIdx ? { ...x, plot_movement: e.target.value } : x));
                                  updateChapter(selectedChIdx, { planned_events: list });
                                }}
                              />
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost"
                                onClick={() => updateChapter(selectedChIdx, { planned_events: activeCh.planned_events.filter((_, i) => i !== eIdx) })}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* COMMIT BAR */}
          <div className="card card-tight row" style={{ flexWrap: 'wrap', background: 'var(--surface-elevated)', borderColor: 'var(--forest)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <CheckCircle2 size={16} style={{ color: 'var(--forest)' }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Ready: {breakdown.characters?.length || 0} characters · {(breakdown.items?.length || 0) + (breakdown.objects?.length || 0)} items/objects · {breakdown.places?.length || 0} places · {breakdown.chapters?.length || 0} chapters
              </span>
              {mode === 'project' && (
                <label className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={replaceChapters} onChange={(e) => setReplaceChapters(e.target.checked)} />
                  Overwrite existing chapter rosters &amp; beats
                </label>
              )}
            </div>
            <button type="button" className="btn btn-primary" onClick={handleCommit} disabled={applying}>
              {applying
                ? 'Applying Breakdown…'
                : mode === 'setup'
                  ? <>Create Project &amp; Populate Reference Index <ArrowRight size={13} /></>
                  : <>Apply Breakdown to Reference Index <ArrowRight size={13} /></>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
