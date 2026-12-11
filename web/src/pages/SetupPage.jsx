import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Feather, Plus, BookMarked, Shuffle, Cpu, ArrowRight, ArrowLeft, FileText } from 'lucide-react';
import { Command } from '@phosphor-icons/react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { RuleEditorCard, RuleBlueprintShelf, RULE_MODES, detectLens } from '../components/RuleStudio';
import { SpringSegBar, SpringCollapse } from '../components/MotionPrimitives';
import { StepSurfBar, DisclosureSection, StatusDot } from '../components/DesignSystem';
import { LiquidChamberStage } from '../components/BotanicalMotion';
import LoreIngestWorkbench from '../components/LoreIngestWorkbench';
import StoryNovelSetupBuilder from '../components/StoryNovelSetupBuilder';
import UniversityCoursewareBuilder from '../components/UniversityCoursewareBuilder';

const GENRE_GROUPS = [
  {
    id: 'literary_mystery',
    label: 'Literary & Mystery',
    domain: 'narrative',
    items: [
      ['Literary Fiction', 'literary contemporary novel, family secret & razor subtext'],
      ['Detective Mystery', 'fair-play murder mystery, physical clues & witness alibis'],
      ['Espionage Thriller', 'international espionage thriller, burned safehouse & 48-hour clock'],
      ['Legal / Crime Noir', 'rain-slicked crime noir, courtroom transcripts & key exhibit'],
      ['Psychological Suspense', 'domestic psychological suspense & unreliable testimony']
    ]
  },
  {
    id: 'fantasy_romance',
    label: 'Fantasy & Romance',
    domain: 'narrative',
    items: [
      ['Epic Fantasy', 'epic high fantasy, warring kingdoms, relics & hard magic costs'],
      ['Contemporary Romance', 'second-chance contemporary romance, sharp banter & chemistry'],
      ['Romantasy', 'slow-burn romantasy, rival courts & binding vows'],
      ['Dark Fantasy', 'dark fantasy, cursed grimoires & ancient oaths'],
      ['Gothic / Horror', 'supernatural gothic horror, containment wards & creeping dread'],
      ['Cozy Fantasy', 'cozy arcane bookshop, found family & seasonal craft']
    ]
  },
  {
    id: 'scifi_hist',
    label: 'Sci-Fi, History & Comedy',
    domain: 'narrative',
    items: [
      ['Space Opera', 'deep-space colony generation ship & space opera'],
      ['Hard Orbital Sci-Fi', 'hard orbital physics thriller, telemetry & airlock protocol'],
      ['Cyberpunk Heist', 'cyberpunk data-vault heist & rogue syndicate'],
      ['Historical Saga', '16th-century merchant dynasty, royal charters & period intrigue'],
      ['Comedy & Satire', 'satirical ensemble comedy, swapped envelopes & escalating fiasco']
    ]
  },
  {
    id: 'audiences_nf',
    label: "Kids, YA & Non-Fiction",
    domain: 'narrative',
    items: [
      ["Children's Picture / Early", "children's storybook adventure, friendly badger & pocket lantern"],
      ['Middle Grade Adventure', 'middle grade clockwork treehouse club, secret map & riddles'],
      ['Young Adult (YA)', 'young adult coming-of-age, academy trials & tested friendship'],
      ['Narrative Non-Fiction', 'narrative non-fiction, investigative case studies & primary sources'],
      ['Memoir & Biography', 'intimate personal memoir, family letters & lived chronology'],
      ['Business & Systems', 'non-fiction leadership & decision architecture with real cases']
    ]
  },
  {
    id: 'progression',
    label: 'LitRPG & Cultivation',
    domain: 'narrative',
    items: [
      ['LitRPG / System', 'litrpg system dungeon tower, party synergy & class progression'],
      ['Portal / Isekai', 'isekai portal fantasy, summoned engineer & kingdom building'],
      ['Cultivation / Xianxia', 'xianxia immortal cultivation, heavenly dao & sect tribulations'],
      ['Xuanhuan', 'xuanhuan eastern fantasy, ancient bloodlines & mythic realms'],
      ['Wuxia', 'wuxia jianghu martial arts clans & sword vendettas']
    ]
  },
  {
    id: 'courses',
    label: 'Courses & Textbooks',
    domain: 'curriculum',
    items: [
      ['Physics & Calculus', 'applied physics & calculus'],
      ['Computer Science', 'algorithms, systems & discrete logic'],
      ['Machine Learning', 'statistical learning, neural architectures & evaluation'],
      ['Game Theory & Econ', 'incentives, market equilibrium & strategic games'],
      ['Historical Inquiry', 'civilizations, primary sources & historical inquiry'],
      ['Molecular Biology', 'molecular biology & cellular genetics'],
      ['Jurisprudence', 'constitutional reasoning, precedent & case analysis'],
      ['Narrative Craft', 'narrative craft, scene tension & editorial revision']
    ]
  }
];

const ALL_PRESETS = GENRE_GROUPS.flatMap((g) => g.items.map(([label, preset]) => ({ label, preset, domain: g.domain, groupId: g.id })));

const DEFAULT_MODES = ['state_gate', 'chapter_lock', 'lexical_guard', 'progression_cap', 'world_invariant'];

function blankRule(idx = 0, lens = null) {
  return {
    name: '',
    rule_mode: DEFAULT_MODES[idx % DEFAULT_MODES.length],
    severity: 'REVIEW',
    target_predicate: lens?.placeholders?.predicate || 'status',
    blocked_values: '',
    tier_order: '',
    trigger_verbs: '',
    unlock_chapter: 5,
    forbidden_phrase: '',
    description: ''
  };
}

const DEFAULT_NARRATIVE_RULE = 'Using, drawing, or wielding an item requires status == intact at the chapter story time.';
const DEFAULT_CURRICULUM_RULE = 'Every lesson assessment must only test concepts introduced in ready prerequisite units.';

export default function SetupPage() {
  const { ruleCatalog, refreshMe, notify, provider, setAiModalOpen } = useStudio();
  const navigate = useNavigate();

  // Defaults to the Dedicated Story & Novel Structure for narrative writers
  const [setupMode, setSetupMode] = useState('story'); // 'story' | 'guided' | 'import'
  const [sectionTab, setSectionTab] = useState('concept'); // 'concept' | 'params' | 'rules' | 'all'
  const [ideaPromptOpen, setIdeaPromptOpen] = useState(false);
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [genreShelfOpen, setGenreShelfOpen] = useState(false);
  const [activeGenreGroup, setActiveGenreGroup] = useState('literary_mystery');
  const [rolledGenreLabel, setRolledGenreLabel] = useState('');
  const [fineVoiceOpen, setFineVoiceOpen] = useState(false);
  const [advancedBudgetOpen, setAdvancedBudgetOpen] = useState(false);

  const [seed, setSeed] = useState('');
  const [explicitArenaKey, setExplicitArenaKey] = useState('');
  const [audience, setAudience] = useState('Adult');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [domain, setDomain] = useState('narrative');
  const [budgetDollars, setBudgetDollars] = useState(12);
  const [firstRule, setFirstRule] = useState(DEFAULT_NARRATIVE_RULE);

  const [targetChapterWords, setTargetChapterWords] = useState(1500);
  const [wordsPerPass, setWordsPerPass] = useState(900);
  const [wordTolerance, setWordTolerance] = useState('balanced_15');
  const [pov, setPov] = useState('Close Third');
  const [tense, setTense] = useState('Past');
  const [cadence, setCadence] = useState('measured_literary');
  const [dialoguePct, setDialoguePct] = useState(35);
  const [temperature, setTemperature] = useState(0.55);

  const switchDomain = (nextDom) => {
    setDomain(nextDom);
    if (nextDom === 'curriculum' && sectionTab === 'params') {
      setSectionTab('concept');
    }
    setFirstRule((cur) => {
      if (nextDom === 'curriculum' && cur === DEFAULT_NARRATIVE_RULE) return DEFAULT_CURRICULUM_RULE;
      if (nextDom === 'narrative' && cur === DEFAULT_CURRICULUM_RULE) return DEFAULT_NARRATIVE_RULE;
      return cur;
    });
  };

  // Start with 0 custom rule cards open by default; user expands rules on demand
  const [rules, setRules] = useState([]);
  const [activeTab, setActiveTab] = useState(0);
  const [viewAll, setViewAll] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [askCountSheet, setAskCountSheet] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [fastSpark, setFastSpark] = useState(() => provider?.kind === 'local');
  const [lastProvider, setLastProvider] = useState('');
  const [variant, setVariant] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const lens = useMemo(
    () => detectLens(ruleCatalog.lenses, `${seed} ${title} ${subtitle}`, domain, explicitArenaKey),
    [ruleCatalog.lenses, seed, title, subtitle, domain, explicitArenaKey]
  );

  const setRuleCount = (target) => {
    const n = Math.max(0, Math.min(8, Number(target) || 0));
    setRules((prev) => {
      if (n === prev.length) return prev;
      if (n > prev.length) {
        const added = Array.from({ length: n - prev.length }, (_, i) => blankRule(prev.length + i, lens));
        setActiveTab(prev.length);
        return [...prev, ...added];
      }
      const removed = prev.slice(n);
      setActiveTab((cur) => Math.max(0, Math.min(cur, n - 1)));
      notify(`Set custom rule slots to ${n}.`, {
        onUndo: () => setRules((curr) => [...curr, ...removed])
      });
      return prev.slice(0, n);
    });
  };

  const runAiIdeate = async ({ customSeed = null, customDomain = null, rulesOnly = false, overrideCount = null, forceFast = false } = {}) => {
    const effSeed = customSeed !== null ? customSeed : seed;
    const effDomain = customDomain !== null ? customDomain : domain;
    const effCount = overrideCount !== null ? overrideCount : (rulesOnly ? Math.max(2, rules.length) : Math.max(1, rules.length));

    if (overrideCount === null && rulesOnly && rules.length === 0) {
      setAskCountSheet({ customSeed: effSeed, customDomain: effDomain, rulesOnly });
      return;
    }

    setAskCountSheet(null);
    setGenerating(true);
    const snapshot = { title, subtitle, domain, firstRule, rules: [...rules] };

    try {
      const res = await api.post('/api/ai/ideate', {
        scope: 'setup',
        seed: effSeed,
        variant,
        context: {
          domain: effDomain,
          arena_key: explicitArenaKey,
          fast: forceFast || fastSpark,
          deep: !forceFast && !fastSpark && provider?.kind === 'local',
          rule_count: effCount,
          open_rules: rules.slice(0, effCount).map((r) => ({ mode: r.rule_mode, severity: r.severity })),
          current_title: title,
          current_subtitle: subtitle
        }
      });
      setVariant((v) => v + 1);
      setLastProvider(res.provider || '');
      const f = res.fields || {};
      if (!rulesOnly) {
        if (f.title) setTitle(f.title);
        if (f.subtitle) setSubtitle(f.subtitle);
        if (f.domain) setDomain(f.domain);
        if (f.firstRule) setFirstRule(f.firstRule);
      } else if (!firstRule.trim() && f.firstRule) {
        setFirstRule(f.firstRule);
      }
      if (Array.isArray(f.extraRules)) {
        setRules(f.extraRules);
        setActiveTab(0);
      }
      notify(`Filled project concept${(f.extraRules || []).length ? ` and ${f.extraRules.length} story rule(s)` : ''}.`, {
        onUndo: () => {
          setTitle(snapshot.title);
          setSubtitle(snapshot.subtitle);
          setDomain(snapshot.domain);
          setFirstRule(snapshot.firstRule);
          setRules(snapshot.rules);
        }
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const rollSurpriseMe = () => {
    const picked = ALL_PRESETS[Math.floor(Math.random() * ALL_PRESETS.length)];
    switchDomain(picked.domain);
    setSeed(picked.preset);
    setRolledGenreLabel(picked.label);
    setActiveGenreGroup(picked.groupId);
    setSurpriseOpen(true);
    runAiIdeate({ customSeed: picked.preset, customDomain: picked.domain });
  };

  const applyBlueprint = (bp) => {
    const active = rules[activeTab];
    if (active && !active.name.trim() && !active.description.trim()) {
      const prev = { ...active };
      setRules((curr) => curr.map((r, i) => (i === activeTab ? { ...r, ...bp } : r)));
      notify(`Loaded "${bp.name}" into Rule #${activeTab + 1}.`, {
        onUndo: () => setRules((curr) => curr.map((r, i) => (i === activeTab ? prev : r)))
      });
    } else if (rules.length < 8) {
      const idx = rules.length;
      setRules((curr) => [...curr, { ...blankRule(idx, lens), ...bp }]);
      setActiveTab(idx);
      setViewAll(false);
      notify(`Added "${bp.name}" as Rule #${idx + 1}.`, {
        onUndo: () => setRules((curr) => curr.slice(0, idx))
      });
    }
  };

  const handleCreate = async (e) => {
    if (e) e.preventDefault();
    if (!title.trim()) {
      setSectionTab('concept');
      notify('Enter a project title first, or load a Sample Concept preset.', { type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const cleanExtraRules = rules.filter((r) => r.name?.trim() || r.description?.trim() || r.forbidden_phrase?.trim());
      const res = await api.post('/api/projects', {
        title,
        subtitle,
        domain,
        budgetDollars,
        firstRule,
        extraRules: cleanExtraRules,
        blueprintDefaults: domain !== 'curriculum'
          ? {
            arena_key: lens.key || 'literary',
            genre: rolledGenreLabel || lens.label || 'Literary & Contemporary',
            audience,
            pov,
            tense,
            cadence,
            target_chapter_words: targetChapterWords,
            default_draft_params: {
              words_per_pass: wordsPerPass,
              word_tolerance: wordTolerance,
              draft_scope: 'full_chapter',
              apply_behavior: 'replace_draft',
              temperature,
              dialogue_pct: dialoguePct,
              pov_distance: pov === 'First Person' ? 1 : pov === 'Omniscient' ? 4 : 2,
              paragraph_rhythm: cadence === 'clipped_noir' ? 'snappy' : cadence === 'lush_lyrical' ? 'immersive' : 'balanced',
              subtext_level: 'razor_subtext',
              figurative_density: cadence === 'lush_lyrical' ? 'lyrical_rich' : cadence === 'clipped_noir' ? 'sparse_clean' : 'measured',
              hook_intensity: 7,
              context_depth: provider?.kind === 'local' ? 'minimal_2k' : 'standard_8k'
            }
          }
          : undefined
      });
      await refreshMe(res.projectId);
      notify(`Created "${title}" (${res.ruleCount} active rule${res.ruleCount === 1 ? '' : 's'}).`);
      navigate(domain === 'curriculum' ? `/p/${res.projectId}/syllabus` : `/p/${res.projectId}/manuscript`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const coreCount = domain === 'curriculum' ? 1 : 4;
  const filledCustomCount = rules.filter((r) => r.name?.trim() || r.description?.trim()).length;
  const showConcept = sectionTab === 'all' || sectionTab === 'concept';
  const showParams = (sectionTab === 'all' || sectionTab === 'params') && domain !== 'curriculum';
  const showRules = sectionTab === 'all' || sectionTab === 'rules';

  const surfSteps = domain === 'curriculum'
    ? [
        { id: 'concept', num: '01', label: 'Course Basics', summary: title || 'Title & topic', done: Boolean(title.trim()) },
        { id: 'rules', num: '02', label: 'Course Rules', summary: `${coreCount + filledCustomCount} active`, done: Boolean(firstRule.trim()) }
      ]
    : [
        { id: 'concept', num: '01', label: 'Concept & Title', summary: title || 'Title & type', done: Boolean(title.trim()), requirementHint: 'Enter a project title to continue' },
        { id: 'params', num: '02', label: 'Voice & Length', summary: `${pov} · ${targetChapterWords.toLocaleString()}w`, done: true },
        { id: 'rules', num: '03', label: 'Standing Rules', summary: `${coreCount + filledCustomCount} active`, done: Boolean(firstRule.trim()), requirementHint: 'Add at least one standing rule' }
      ];

  const handleCreateFromBreakdown = async (breakdown, rawLoreText) => {
    const res = await api.post('/api/projects', {
      title: breakdown.title || 'Untitled Book',
      subtitle: breakdown.subtitle || '',
      domain: breakdown.domain || domain,
      budgetDollars,
      firstRule: breakdown.blueprint?.world_cost_rule || firstRule,
      extraRules: Array.isArray(breakdown.rules) ? breakdown.rules : [],
      blueprintDefaults: breakdown.blueprint || undefined,
      loreBreakdown: breakdown,
      rawLoreText
    });
    await refreshMe(res.projectId);
    notify(`Created "${res.project.title}" with ${breakdown.chapters?.length || 1} sections & Reference Index.`);
    navigate(`/p/${res.projectId}/lore`);
  };

  const handleCreateStoryStructure = async ({ destination = 'manuscript', storySetup }) => {
    if (!title.trim()) {
      notify('Enter a novel or story title first.', { type: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/api/projects', {
        title,
        subtitle,
        domain: 'narrative',
        budgetDollars,
        firstRule,
        storySetup,
        blueprintDefaults: {
          arena_key: lens.key || 'literary',
          genre: rolledGenreLabel || lens.label || 'Literary & Contemporary',
          audience,
          pov,
          tense,
          cadence,
          target_chapter_words: targetChapterWords
        }
      });
      await refreshMe(res.projectId);
      notify(`Created "${title}" with ${storySetup?.unit_label || 'Chapter'} 1 plan & ${res.ruleCount} standing rules.`);
      navigate(destination === 'architect' ? `/p/${res.projectId}/architect` : `/p/${res.projectId}/manuscript`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCourseware = async ({ title: cwTitle, subtitle: cwSub, firstRule: cwRule, courseSetup }) => {
    setSubmitting(true);
    try {
      const res = await api.post('/api/projects', {
        title: cwTitle,
        subtitle: cwSub,
        domain: 'curriculum',
        budgetDollars,
        firstRule: cwRule,
        courseSetup
      });
      await refreshMe(res.projectId);
      notify(`Created "${cwTitle}" with ${courseSetup.modules?.length || 0} prerequisite-linked lecture modules.`);
      navigate(`/p/${res.projectId}/syllabus`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const currentGroup = GENRE_GROUPS.find((g) => g.id === activeGenreGroup) || GENRE_GROUPS[0];

  return (
    <StudioShell breadcrumb="New Project" arenaOverride={lens.key}>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Start Any Book or Course</span>
            {domain !== 'curriculum' && <span className="arena-badge"><span className="arena-badge-dot" /> {lens.label} · {audience.split('(')[0].trim()}</span>}
          </div>
          <h1>Create a New Project</h1>
          <p>Configure any book, novel, non-fiction volume, essay collection, or course — every section label and category is editable.</p>
        </div>
        <div className="actions">
          <SpringSegBar
            id="setup-mode-bar"
            size="sm"
            value={domain === 'curriculum' && setupMode === 'story' ? 'guided' : setupMode}
            onChange={setSetupMode}
            options={
              domain === 'curriculum'
                ? [
                    ['guided', 'Course Setup'],
                    ['import', 'Import Syllabus']
                  ]
                : [
                    ['story', 'Book / Light & Web Novel'],
                    ['university', 'University Courseware'],
                    ['guided', 'Quick Setup'],
                    ['import', 'Import Outline / Notes']
                  ]
            }
          />
          {setupMode === 'guided' && title.trim() && (
            <button type="button" className="btn btn-primary" onClick={handleCreate} disabled={submitting}>
              {submitting ? 'Creating…' : 'Create Project →'}
            </button>
          )}
        </div>
      </div>

      <LiquidChamberStage stageKey={`${setupMode}-${domain}`}>
      {setupMode === 'import' ? (
        <LoreIngestWorkbench
          mode="setup"
          domain={domain}
          onCreateProjectFromBreakdown={handleCreateFromBreakdown}
        />
      ) : setupMode === 'university' ? (
        <UniversityCoursewareBuilder
          submitting={submitting}
          onCreateCourseware={handleCreateCourseware}
        />
      ) : setupMode === 'story' && domain !== 'curriculum' ? (
        <StoryNovelSetupBuilder
          title={title}
          setTitle={setTitle}
          subtitle={subtitle}
          setSubtitle={setSubtitle}
          lens={lens}
          ruleCatalog={ruleCatalog}
          explicitArenaKey={explicitArenaKey}
          setExplicitArenaKey={setExplicitArenaKey}
          audience={audience}
          setAudience={setAudience}
          pov={pov}
          setPov={setPov}
          tense={tense}
          setTense={setTense}
          targetChapterWords={targetChapterWords}
          setTargetChapterWords={setTargetChapterWords}
          firstRule={firstRule}
          setFirstRule={setFirstRule}
          submitting={submitting}
          onSubmitStoryStructure={handleCreateStoryStructure}
        />
      ) : (
        <>

      {/* Step-by-Step Liquid Horizon Bar */}
      <StepSurfBar
        id="setup-surf"
        steps={surfSteps}
        activeId={sectionTab}
        onSelect={setSectionTab}
        gated
      />

      <div className="split-grid">
        <form onSubmit={handleCreate} className="stack">
          <LiquidChamberStage stageKey={sectionTab}>
          {/* STEP 1 · CONCEPT & TITLE */}
          {showConcept && (
            <section className="card stack" style={{ gap: 14 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Step 01 · Concept &amp; Title</div>
                  <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 21 }}>What are you creating?</h2>
                </div>
                <SpringSegBar
                  id="setup-domain-switch"
                  size="sm"
                  value={domain}
                  onChange={switchDomain}
                  options={[
                    ['narrative', 'Story / Novel'],
                    ['curriculum', 'Course / Lessons']
                  ]}
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>{domain === 'curriculum' ? 'Course Title' : 'Book or Story Title'}</label>
                  <input
                    className="input"
                    required
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={domain === 'curriculum' ? 'e.g. Applied Mechanics & Calculus' : 'e.g. The Glass Meridian'}
                  />
                </div>
                <div className="field">
                  <label>Subtitle or Series Note (optional)</label>
                  <input
                    className="input"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder={domain === 'curriculum' ? 'e.g. Fall Cohort · 8 Units' : 'e.g. Book One of the Salt Archive'}
                  />
                </div>
              </div>

              {domain !== 'curriculum' && (
                <div className="grid-2">
                  <div className="field">
                    <label>Genre Arena (Adapts Theme, Motion &amp; Vocabulary)</label>
                    <select
                      className="input"
                      value={explicitArenaKey || lens.key || 'literary'}
                      onChange={(e) => {
                        const nextKey = e.target.value;
                        setExplicitArenaKey(nextKey);
                        const chosen = (ruleCatalog?.lenses || []).find((l) => l.key === nextKey);
                        if (chosen?.defaults) {
                          if (chosen.defaults.pov) setPov(chosen.defaults.pov);
                          if (chosen.defaults.tense) setTense(chosen.defaults.tense);
                        }
                      }}
                    >
                      {(ruleCatalog?.lenses || []).filter((l) => l.key !== 'curriculum').map((l) => (
                        <option key={l.key} value={l.key}>{l.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Target Audience</label>
                    <select
                      className="input"
                      value={audience}
                      onChange={(e) => {
                        const nextAud = e.target.value;
                        setAudience(nextAud);
                        const found = (ruleCatalog?.audiences || []).find((a) => a.key === nextAud);
                        if (found?.defaultWords) setTargetChapterWords(found.defaultWords);
                      }}
                    >
                      {(ruleCatalog?.audiences || [
                        { key: 'Early Readers & Children (Ages 4–8)' },
                        { key: 'Middle Grade (Ages 8–12)' },
                        { key: 'Young Adult (Ages 13–18)' },
                        { key: 'New Adult (Ages 18–25)' },
                        { key: 'Adult' },
                        { key: 'All Ages / Family' },
                        { key: 'Academic / General Non-Fiction' }
                      ]).map((aud) => (
                        <option key={aud.key} value={aud.key}>{aud.key}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Progressive AI Idea Drawer — Collapsed by Default */}
              <DisclosureSection
                variant="subtle"
                icon={Command}
                title="Generate from a rough idea"
                summary={seed ? `Idea: "${seed.slice(0, 48)}${seed.length > 48 ? '…' : ''}"` : 'Optional — describe any premise and let AI draft your title & starter rules'}
                open={ideaPromptOpen}
                onToggle={setIdeaPromptOpen}
              >
                <div className="cmd-bar-input-row">
                  <input
                    className="cmd-bar-input"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runAiIdeate(); } }}
                    placeholder="e.g. 'a detective finds a stopped silver pocket watch', 'middle-grade treehouse map', 'orbital relay mystery'…"
                  />
                  <SpringSegBar
                    id="setup-ai-mode"
                    size="sm"
                    value={fastSpark ? 'fast' : 'live'}
                    onChange={(v) => setFastSpark(v === 'fast')}
                    options={[
                      ['fast', 'Fast'],
                      ['live', provider?.model ? provider.model.slice(0, 12) : 'Deep AI']
                    ]}
                  />
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => runAiIdeate()} disabled={generating}>
                    <ArrowRight size={12} />
                    {generating ? 'Working…' : variant > 0 ? 'Redraft' : 'Generate'}
                  </button>
                </div>
                {(generating || lastProvider) && (
                  <div className="row">
                    <span className="mini">
                      {generating ? `Generating with ${fastSpark ? 'Fast Presets' : (provider?.label || 'AI')}…` : `Generated via ${lastProvider}`}
                    </span>
                  </div>
                )}
              </DisclosureSection>

              {/* Optional Spending Cap — Collapsed by Default */}
              <DisclosureSection
                variant="flat"
                title="AI Spending Cap"
                summary={`$${budgetDollars} USD limit (Local Ollama is always $0)`}
                open={advancedBudgetOpen}
                onToggle={setAdvancedBudgetOpen}
              >
                <div className="field" style={{ maxWidth: 240 }}>
                  <label>Project Spending Limit (USD)</label>
                  <input className="input" type="number" min={1} step={0.5} value={budgetDollars} onChange={(e) => setBudgetDollars(Number(e.target.value) || 12)} />
                </div>
              </DisclosureSection>

              {sectionTab !== 'all' && (
                <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <button type="button" className="btn btn-subtle" onClick={() => navigate('/')}>Cancel</button>
                  <div className="actions">
                    {title.trim() && (
                      <button type="submit" className="btn btn-secondary" disabled={submitting}>
                        Create with Defaults
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!title.trim()}
                      title={!title.trim() ? 'Enter a title first to unlock Step 2' : undefined}
                      onClick={() => setSectionTab(domain === 'curriculum' ? 'rules' : 'params')}
                    >
                      Continue: {domain === 'curriculum' ? 'Course Rules' : 'Voice & Length'} <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 2 · VOICE & LENGTH */}
          {showParams && (
            <section className="card stack" style={{ gap: 14 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Step 02 · Voice &amp; Length</div>
                  <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 21 }}>Default Chapter &amp; AI Style</h2>
                </div>
                <span className="mini" style={{ fontFamily: 'var(--mono)' }}>
                  {targetChapterWords.toLocaleString()}w goal · {wordsPerPass.toLocaleString()}w per AI pass
                </span>
              </div>

              <div className="grid-2">
                <div className="param-group">
                  <div className="param-group-head">
                    <span className="param-group-title">Chapter Word Goal</span>
                    <span className="dial-val">{targetChapterWords.toLocaleString()}w</span>
                  </div>
                  <div className="word-chip-grid">
                    {[800, 1200, 1500, 2000, 2500, 3500, 5000, 7500].map((w) => (
                      <button key={w} type="button" className={`word-chip ${targetChapterWords === w ? 'active' : ''}`} onClick={() => setTargetChapterWords(w)}>
                        {w >= 1000 ? `${w / 1000}k` : `${w}w`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="param-group">
                  <div className="param-group-head">
                    <span className="param-group-title">Words per AI Draft</span>
                    <span className="dial-val">{wordsPerPass.toLocaleString()}w</span>
                  </div>
                  <div className="word-chip-grid">
                    {[150, 300, 600, 900, 1200, 1800, 2500, 3500].map((w) => (
                      <button key={w} type="button" className={`word-chip ${wordsPerPass === w ? 'active' : ''}`} onClick={() => setWordsPerPass(w)}>
                        {w >= 1000 ? `${w / 1000}k` : `${w}w`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label>Point of View</label>
                  <select className="input" value={pov} onChange={(e) => setPov(e.target.value)}>
                    <option value="Close Third">Close Third</option>
                    <option value="First Person">First Person</option>
                    <option value="Omniscient">Omniscient</option>
                    <option value="Multi-POV">Multi-POV</option>
                  </select>
                </div>
                <div className="field">
                  <label>Verb Tense</label>
                  <select className="input" value={tense} onChange={(e) => setTense(e.target.value)}>
                    <option value="Past">Past Tense</option>
                    <option value="Present">Present Tense</option>
                  </select>
                </div>
                <div className="field">
                  <label>Prose Style</label>
                  <select className="input" value={cadence} onChange={(e) => setCadence(e.target.value)}>
                    <option value="measured_literary">Measured Literary</option>
                    <option value="clipped_noir">Fast &amp; Punchy</option>
                    <option value="lush_lyrical">Rich &amp; Atmospheric</option>
                    <option value="tactical_precise">Crisp &amp; Analytical</option>
                  </select>
                </div>
              </div>

              {/* Progressive Sub-Section: Fine-Tune Sliders */}
              <DisclosureSection
                variant="subtle"
                title="Fine-tune creativity, tolerance & dialogue ratio"
                summary={`Temp ${temperature.toFixed(2)} · ${dialoguePct}% dialogue · ${wordTolerance === 'strict_5' ? '±5% strict' : wordTolerance === 'expansive' ? 'Flexible' : '±15% balanced'}`}
                open={fineVoiceOpen}
                onToggle={setFineVoiceOpen}
              >
                <div className="grid-3">
                  <div className="field">
                    <label>Exact Chapter Goal</label>
                    <input className="input" type="number" min={200} max={15000} step={100} value={targetChapterWords} onChange={(e) => setTargetChapterWords(Number(e.target.value) || 1200)} />
                  </div>
                  <div className="field">
                    <label>Exact AI Pass Length</label>
                    <input className="input" type="number" min={50} max={10000} step={50} value={wordsPerPass} onChange={(e) => setWordsPerPass(Number(e.target.value) || 600)} />
                  </div>
                  <div className="field">
                    <label>Length Tolerance</label>
                    <select className="input" value={wordTolerance} onChange={(e) => setWordTolerance(e.target.value)}>
                      <option value="strict_5">±5% Strict</option>
                      <option value="balanced_15">±15% Balanced</option>
                      <option value="expansive">Flexible</option>
                    </select>
                  </div>
                </div>
                <div className="grid-2">
                  <div className="dial-row">
                    <div className="dial-label-bar"><span>Creativity (Temperature)</span><span className="dial-val">{temperature.toFixed(2)}</span></div>
                    <input type="range" min={0.15} max={0.95} step={0.05} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} />
                  </div>
                  <div className="dial-row">
                    <div className="dial-label-bar"><span>Dialogue Ratio</span><span className="dial-val">{dialoguePct}%</span></div>
                    <input type="range" min={0} max={85} step={5} value={dialoguePct} onChange={(e) => setDialoguePct(Number(e.target.value))} />
                  </div>
                </div>
              </DisclosureSection>

              {sectionTab !== 'all' && (
                <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <button type="button" className="btn btn-subtle" onClick={() => setSectionTab('concept')}>
                    <ArrowLeft size={13} /> Back
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setSectionTab('rules')}>
                    Continue: Story Rules <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </section>
          )}

          {/* STEP 3 · STORY RULES */}
          {showRules && (
            <section className="card stack" style={{ gap: 14 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Step {domain === 'curriculum' ? '02' : '03'} · Consistency Rules</div>
                  <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 21 }}>Automatic Story &amp; Canon Guardrails</h2>
                </div>
                <StatusDot tone="ok" label={`${coreCount} built-in + ${rules.length} custom`} />
              </div>

              <div className="field">
                <label>Primary Standing Rule</label>
                <textarea className="input" rows={2} value={firstRule} onChange={(e) => setFirstRule(e.target.value)} />
                <div className="mini">Enforced automatically on every Story Check and chapter draft.</div>
              </div>

              {/* On-Demand Custom Rules — Clean until user asks to add or browse */}
              <div className="row" style={{ flexWrap: 'wrap', padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--well)', border: '1px solid var(--line)' }}>
                <div>
                  <strong style={{ fontSize: 12.75 }}>Custom Rules ({rules.length})</strong>
                  <div className="mini">Add extra rules for power ranks, plot twists, or banned phrases anytime.</div>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-xs btn-secondary" onClick={() => setRuleCount(Math.min(8, rules.length + 1))} disabled={rules.length >= 8}>
                    <Plus size={12} /> Add Rule
                  </button>
                  <button type="button" className="btn btn-xs btn-secondary" onClick={() => setCatalogOpen((v) => !v)}>
                    <BookMarked size={12} /> {catalogOpen ? 'Hide Templates ▴' : `Templates (${ruleCatalog.rules.length}) ▾`}
                  </button>
                  <button type="button" className="btn btn-xs btn-subtle" onClick={() => runAiIdeate({ rulesOnly: true })} disabled={generating}>
                    <Feather size={11} /> Auto-Draft
                  </button>
                </div>
              </div>

              <SpringCollapse open={catalogOpen}>
                <RuleBlueprintShelf open={catalogOpen} onClose={() => setCatalogOpen(false)} onPick={applyBlueprint} defaultGenre={lens.key} />
              </SpringCollapse>

              {askCountSheet && (
                <div className="card card-tight" style={{ background: 'var(--well)' }}>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <strong style={{ fontSize: 13 }}>How many custom rules should AI suggest?</strong>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAskCountSheet(null)}>Cancel</button>
                  </div>
                  <div className="actions">
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`btn btn-sm ${n === 2 ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setRuleCount(n);
                          runAiIdeate({ ...askCountSheet, overrideCount: n });
                        }}
                      >
                        {n} {n === 1 ? 'Rule' : 'Rules'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {rules.length > 0 && (
                <div>
                  <div className="row" style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', gap: 5, overflowX: 'auto', flex: 1, paddingBottom: 2 }}>
                      {rules.map((r, i) => (
                        <div
                          key={i}
                          style={{
                            flexShrink: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--line-strong)',
                            background: !viewAll && activeTab === i ? 'var(--surface-elevated)' : 'var(--well)'
                          }}
                        >
                          <button type="button" className="btn btn-xs btn-ghost" style={{ fontWeight: 600 }} onClick={() => { setViewAll(false); setActiveTab(i); }}>
                            {i + 1}. {r.name?.trim() ? (r.name.trim().slice(0, 18) + (r.name.trim().length > 18 ? '…' : '')) : (RULE_MODES.find((m) => m.id === r.rule_mode)?.short || 'Rule')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs btn-ghost"
                            onClick={() => {
                              const removed = rules[i];
                              setRules((curr) => curr.filter((_, idx) => idx !== i));
                              setActiveTab((cur) => Math.max(0, Math.min(cur, rules.length - 2)));
                              notify(`Removed Rule #${i + 1}.`, {
                                onUndo: () => setRules((curr) => [...curr.slice(0, i), removed, ...curr.slice(i)])
                              });
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    {rules.length > 1 && (
                      <button type="button" className="btn btn-xs btn-subtle" onClick={() => setViewAll((v) => !v)}>
                        {viewAll ? 'Tabbed View' : `Expand All (${rules.length})`}
                      </button>
                    )}
                  </div>

                  <div className="stack" style={{ gap: 12 }}>
                    {rules.map((r, i) => (viewAll || activeTab === i) && (
                      <RuleEditorCard
                        key={i}
                        index={i}
                        rule={r}
                        lens={lens}
                        domain={domain}
                        contextMeta={{ current_title: title, current_subtitle: subtitle }}
                        onChange={(updated) => setRules((curr) => curr.map((item, idx) => (idx === i ? updated : item)))}
                        onRemove={() => setRules((curr) => curr.filter((_, idx) => idx !== i))}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                {sectionTab !== 'all' ? (
                  <button
                    type="button"
                    className="btn btn-subtle"
                    onClick={() => setSectionTab(domain === 'curriculum' ? 'concept' : 'params')}
                  >
                    <ArrowLeft size={13} /> Back
                  </button>
                ) : (
                  <button type="button" className="btn btn-subtle" onClick={() => navigate('/')}>Cancel</button>
                )}
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Creating…' : 'Create Project →'}
                </button>
              </div>
            </section>
          )}
          </LiquidChamberStage>
        </form>

        {/* Right Rail: Concept Presets & Categorized Genre Explorer */}
        <aside className="stack" style={{ gap: 12 }}>
          <DisclosureSection
            icon={Shuffle}
            title="Concept & Genre Presets"
            summary={rolledGenreLabel ? `Selected: ${rolledGenreLabel}` : 'Load a sample concept or browse 28 genres'}
            open={surpriseOpen}
            onToggle={setSurpriseOpen}
            actions={
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                disabled={generating}
                onClick={rollSurpriseMe}
              >
                <Shuffle size={11} /> {rolledGenreLabel ? 'Cycle' : 'Sample Concept'}
              </button>
            }
          >
            <p className="mini" style={{ margin: 0 }}>
              Load a curated sample title, subtitle, and genre-matched continuity rule — or select a specific genre below.
            </p>

            {rolledGenreLabel && (
              <div className="row" style={{ padding: '7px 10px', borderRadius: 6, background: 'var(--well)', border: '1px solid var(--line)' }}>
                <span className="mini">Selected preset: <strong>{rolledGenreLabel}</strong></span>
                <button type="button" className="btn btn-xs btn-subtle" onClick={rollSurpriseMe} disabled={generating}>
                  Another
                </button>
              </div>
            )}

            <DisclosureSection
              variant="subtle"
              title="Browse 28 Genres & Subjects"
              summary={`${currentGroup.label} (${currentGroup.items.length})`}
              open={genreShelfOpen}
              onToggle={setGenreShelfOpen}
            >
              <div className="actions" style={{ gap: 4 }}>
                {GENRE_GROUPS.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    className={`cmd-preset-chip ${activeGenreGroup === grp.id ? 'active' : ''}`}
                    style={activeGenreGroup === grp.id ? { background: 'var(--c-ink)', color: 'var(--c-ink-on-primary)', borderColor: 'var(--c-ink)' } : undefined}
                    onClick={() => setActiveGenreGroup(grp.id)}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>

              <div className="catalog-index-list">
                {currentGroup.items.map(([label, preset]) => (
                  <button
                    key={label}
                    type="button"
                    className={`catalog-index-item ${seed === preset ? 'active' : ''}`}
                    onClick={() => {
                      switchDomain(currentGroup.domain);
                      setSeed(preset);
                      setRolledGenreLabel(label);
                      runAiIdeate({ customSeed: preset, customDomain: currentGroup.domain });
                    }}
                  >
                    <span>{label}</span>
                    <ArrowRight size={11} style={{ opacity: 0.55 }} />
                  </button>
                ))}
              </div>
            </DisclosureSection>
          </DisclosureSection>

          <DisclosureSection
            icon={Cpu}
            title="Model Runtime"
            summary={provider?.configured ? provider.label : 'Offline presets active'}
            defaultOpen={false}
          >
            <p className="mini" style={{ margin: 0 }}>
              {provider?.configured
                ? `Connected to ${provider.label} for concept generation, chapter drafting, and passage rewrites.`
                : 'Using built-in offline presets. Connect Local Ollama or cloud API keys anytime.'}
            </p>
            <button type="button" className="btn btn-sm btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setAiModalOpen(true)}>
              <Cpu size={12} /> Configure Runtime…
            </button>
          </DisclosureSection>

          <DisclosureSection
            icon={FileText}
            title="Already Have Lore or a Synopsis?"
            summary="Paste any external notes to auto-build your Bible & chapters"
            defaultOpen={false}
          >
            <p className="mini" style={{ margin: 0 }}>
              Have a story synopsis, character sheet, or chapter outline written externally? Switch to the importer to break it into editable hybrid sections.
            </p>
            <button type="button" className="btn btn-sm btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setSetupMode('import')}>
              <FileText size={12} /> Open Lore &amp; Synopsis Importer →
            </button>
          </DisclosureSection>
        </aside>
      </div>
      </>
      )}
      </LiquidChamberStage>
    </StudioShell>
  );
}
