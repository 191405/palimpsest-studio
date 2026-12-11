'use strict';
const { id, HttpError, toInt } = require('./util');
const { getProject, getBlueprint, listBeats, queryFactsAt, evaluateSafeMath, CUSTOM_RULE_MODES, buildCustomRuleConfig } = require('./engine');
const { getProviderConfig, chatCompletion, recordUsage } = require('./provider');
const { detectGenreKey, getRulesForGenre, resolveArenaKey, getArenaByKey, AUDIENCE_SPECTRUM } = require('./rule-catalog');

const VALID_SCOPES = new Set([
  'setup', 'blueprint', 'entity', 'entity_pack', 'entity_fact',
  'chapter', 'chapter_slate', 'beat', 'beat_sheet',
  'arc', 'rule', 'direction', 'scene_loom', 'source',
  'lesson_node', 'lesson', 'lesson_body', 'syllabus_suite', 'assessment', 'copilot'
]);

const VALID_RULE_MODES = Object.keys(CUSTOM_RULE_MODES);

function buildGenreRulePool(lowerSeed = '', isCurriculum = false) {
  const key = detectGenreKey(lowerSeed, isCurriculum);
  return getRulesForGenre(key);
}

function selectStructuredRules(pool, variant = 0, requestedCount = 2, openRules = []) {
  const count = Math.max(0, Math.min(8, toInt(requestedCount, 2)));
  if (count === 0 || !pool.length) return [];
  const usedNames = new Set();
  const result = [];

  for (let i = 0; i < count; i++) {
    const pref = openRules[i] || {};
    const prefMode = VALID_RULE_MODES.includes(pref.mode) ? pref.mode : '';
    const prefSev = ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(pref.severity) ? pref.severity : '';

    let candidate = null;
    if (prefMode) {
      const modeMatches = pool.filter(r => r.rule_mode === prefMode && !usedNames.has(r.name));
      if (modeMatches.length) candidate = pick(modeMatches, variant + i);
    }
    if (!candidate) {
      const unused = pool.filter(r => !usedNames.has(r.name));
      candidate = unused.length ? pick(unused, variant + i) : { ...pick(pool, variant + i), name: `${pick(pool, variant + i).name} #${i + 1}` };
    }
    usedNames.add(candidate.name);
    const cfg = buildCustomRuleConfig({
      ...candidate,
      rule_mode: prefMode || candidate.rule_mode
    });
    result.push({
      name: candidate.name,
      rule_mode: cfg.rule_mode,
      severity: prefSev || candidate.severity || 'REVIEW',
      forbidden_phrase: cfg.forbidden_phrase || '',
      target_predicate: cfg.target_predicate || 'status',
      blocked_values: cfg.blocked_values || '',
      tier_order: cfg.tier_order || candidate.tier_order || '',
      trigger_verbs: cfg.trigger_verbs || '',
      unlock_chapter: cfg.unlock_chapter || 5,
      description: candidate.description
    });
  }
  return result;
}

function synthesizeGuidedRule(cleanSeed = '', variant = 0, ctxData = {}) {
  const draft = ctxData.draftRule || {};
  const combinedHint = `${cleanSeed} ${draft.name || ''} ${draft.description || ''} ${ctxData.genreHint || ''} ${ctxData.currentTitle || ''} ${ctxData.project?.title || ''} ${ctxData.blueprint?.genre || ''}`.trim();
  const pool = buildGenreRulePool(combinedHint.toLowerCase(), ctxData.domain === 'curriculum');
  const text = `${cleanSeed} ${draft.description || ''}`.trim();

  // Natural-language intent extraction when author describes a custom rule in plain English
  const chMatch = text.match(/\b(?:before|until|prior to|unlock(?:s|ed)?\s+(?:at|in))\s+(?:chapter|ch\.?)\s*(\d+)/i);
  const banMatch = text.match(/\b(?:ban|forbid|avoid|block|never use)\s+(?:words?|phrases?|terms?)?\s*[:\-]?\s*([a-zA-Z0-9,\s'-]{3,80})/i);
  const rankMatch = text.match(/\b(rank|tier|level|circle|clearance|realm|grade|promote)\b/i);
  const stateMatch = text.match(/\b(cannot|can't|must not|may not|forbid)\s+([a-z]+(?:\s*,\s*[a-z]+)*)/i);

  let inferredMode = VALID_RULE_MODES.includes(ctxData.ruleMode) ? ctxData.ruleMode : '';
  if (!inferredMode && text) {
    if (chMatch) inferredMode = 'chapter_lock';
    else if (banMatch && !stateMatch) inferredMode = 'lexical_guard';
    else if (rankMatch) inferredMode = 'progression_cap';
    else if (stateMatch) inferredMode = 'state_gate';
  }

  const base = selectStructuredRules(pool, variant, 1, inferredMode ? [{ mode: inferredMode }] : [])[0];
  if (!cleanSeed && !draft.name && !draft.description) return base;

  const out = { ...base };
  if (inferredMode) out.rule_mode = inferredMode;
  if (draft.severity && ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(draft.severity)) out.severity = draft.severity;
  if (chMatch) {
    out.rule_mode = 'chapter_lock';
    out.unlock_chapter = Math.min(500, Math.max(2, Number(chMatch[1]) || 5));
  }
  if (banMatch && banMatch[1]) {
    out.forbidden_phrase = banMatch[1].replace(/[.!?]+$/, '').trim().slice(0, 120);
  }
  if (draft.target_predicate) out.target_predicate = draft.target_predicate;
  if (draft.blocked_values) out.blocked_values = draft.blocked_values;
  if (draft.tier_order) out.tier_order = draft.tier_order;
  if (draft.trigger_verbs) out.trigger_verbs = draft.trigger_verbs;
  if (draft.forbidden_phrase) out.forbidden_phrase = draft.forbidden_phrase;

  if (draft.name) {
    out.name = draft.name;
  } else if (cleanSeed) {
    out.name = `${titleCaseSeed(cleanSeed)} Rule`.slice(0, 80);
  }

  if (draft.description && !cleanSeed) {
    out.description = draft.description;
  } else if (cleanSeed && cleanSeed.split(/\s+/).length >= 5) {
    out.description = cleanSeed.charAt(0).toUpperCase() + cleanSeed.slice(1).replace(/[.!?]*$/, '.');
  }
  return out;
}

function extractJsonObject(rawText) {
  const s = String(rawText || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model response did not contain a JSON object.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function pick(list, idx) {
  return list[((idx % list.length) + list.length) % list.length];
}

function titleCaseSeed(seed) {
  return String(seed || '')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Context-aware studio idea synthesizer used when no live cloud API key is configured
 * (or as an instant safety net if a cloud endpoint returns malformed JSON).
 */
function localIdeate({ scope, seed = '', variant = 0, ctxData = {} }) {
  const cleanSeed = String(seed || '').trim();
  const lowerSeed = cleanSeed.toLowerCase();
  const v = Math.max(0, toInt(variant, 0));

  if (scope === 'setup') {
    const isCurriculum = ctxData.domain === 'curriculum' || (!ctxData.explicitDomain && /\b(course|curriculum|math|grade|stem|physics|history|algebra|biology|lesson)\b/i.test(lowerSeed));
    const seedForPool = `${lowerSeed} ${String(ctxData.currentTitle || '').toLowerCase()} ${String(ctxData.currentSubtitle || '').toLowerCase()}`.trim();
    const rulePool = buildGenreRulePool(seedForPool, isCurriculum);
    const withSuite = (baseSetup) => ({
      ...baseSetup,
      extraRules: selectStructuredRules(rulePool, v, ctxData.ruleCount, ctxData.openRules)
    });

    if (isCurriculum) {
      const courses = [
        {
          title: cleanSeed ? `Foundations of ${titleCaseSeed(cleanSeed)}` : 'Proportional Reasoning & Number Sense',
          subtitle: 'Structured Mastery Sequence · Units I–IV',
          domain: 'curriculum',
          firstRule: 'Every lesson assessment must reference concepts introduced in ready prerequisite lessons.'
        },
        {
          title: cleanSeed ? `${titleCaseSeed(cleanSeed)}: Applied Studio` : 'Mechanics of Motion & Energy',
          subtitle: 'Conceptual Foundations to Quantitative Problem Solving',
          domain: 'curriculum',
          firstRule: 'Quantitative problem sets require explicit unit definitions from prior foundational lessons.'
        },
        {
          title: cleanSeed ? `Introduction to ${titleCaseSeed(cleanSeed)}` : 'Algorithmic Thinking & Discrete Logic',
          subtitle: 'Step-by-Step Proofs, Invariants, and Practice',
          domain: 'curriculum',
          firstRule: 'Proof exercises may only rely on theorems unlocked earlier in the prerequisite map.'
        }
      ];
      return withSuite(pick(courses, v));
    }

    const isLitrpg = /\b(litrpg|system|gamelit|dungeon|level\s*up|stat\s*window|raid|guild|skill\s*tree)\b/i.test(lowerSeed);
    if (isLitrpg) {
      return withSuite(pick([
        {
          title: cleanSeed ? `${titleCaseSeed(cleanSeed)}: System Zero` : 'Tower of the Iron Ledger',
          subtitle: 'A LitRPG Dungeon Progression Series · Book I',
          domain: 'narrative',
          firstRule: 'Consumed potions, shattered soulbound gear, and spent skill crystals require status == intact at the chapter story time.'
        },
        {
          title: 'The Shattered Class Chronicle',
          subtitle: 'Book I · System Apocalypse & Guildcraft',
          domain: 'narrative',
          firstRule: 'Destroyed dungeon keys and broken class relics cannot be reused until reforged in canon.'
        }
      ], v));
    }

    const isWuxia = /\b(wuxia|jianghu|neigong|martial\s*arts|martial\s*world|sword\s*clan)\b/i.test(lowerSeed);
    if (isWuxia) {
      return withSuite(pick([
        {
          title: 'Rain Over the Seven Sword Clans',
          subtitle: 'A Wuxia Chronicle of the Jianghu · Book I',
          domain: 'narrative',
          firstRule: 'Broken forged blades, poisoned needles, and burned martial manuals require status == intact at the chapter story time.'
        },
        {
          title: 'Plum Blossom Beneath Cold Iron',
          subtitle: 'Scrolls of the Southern Martial Alliance',
          domain: 'narrative',
          firstRule: 'Sealed acupoints and crippled internal meridians forbid internal-force strikes until healed on-page.'
        },
        {
          title: 'The Pavilion of Silent Blades',
          subtitle: 'A Jianghu Vendetta in Four Acts',
          domain: 'narrative',
          firstRule: 'Sect command medallions and heirloom scabbards require status == intact and verified custody.'
        }
      ], v));
    }

    const isIsekai = /\b(isekai|portal|reincarnat|summoned\s*hero|transmigrat|otherworld)\b/i.test(lowerSeed);
    if (isIsekai) {
      return withSuite(pick([
        {
          title: 'The Archivist Summoned to Ashfall',
          subtitle: 'Portal Progression Fantasy · Volume I',
          domain: 'narrative',
          firstRule: 'Summoning sigils, enchanted tools, and royal charters require status == intact at the chapter story time.'
        },
        {
          title: 'Ledger of the Second Sun',
          subtitle: 'An Otherworld Kingdom-Building Chronicle',
          domain: 'narrative',
          firstRule: 'Earth knowledge and engineered blueprints cannot bypass missing material supply chains in canon.'
        },
        {
          title: 'The Clockmaker of Thornveil Gate',
          subtitle: 'Portal Fantasy · Book I',
          domain: 'narrative',
          firstRule: 'Fractured boundary stones and spent return-anchors remain inert until recharged in canonical history.'
        }
      ], v));
    }

    const isFantasy = /\b(epic\s*fantasy|dark\s*fantasy|high\s*fantasy|magic|kingdom|dragon|eldritch|grimoire|pantheon|mythic|court\s*intrigue)\b/i.test(lowerSeed);
    if (isFantasy) {
      return withSuite(pick([
        {
          title: lowerSeed.includes('dark') ? 'Crown of Salt and Ash' : 'The Seventh Oath of Valdren',
          subtitle: lowerSeed.includes('dark') ? 'A Dark Fantasy Novel · Book I' : 'Book I of The Sundered Kingdoms',
          domain: 'narrative',
          firstRule: 'Shattered relics, spent wardstones, and burned grimoires require status == intact at the chapter story time.'
        },
        {
          title: lowerSeed.includes('court') ? 'The Cipher of Three Regents' : 'Banners of the Glass Citadel',
          subtitle: 'An Epic Fantasy of Oaths and Succession',
          domain: 'narrative',
          firstRule: 'Sworn blood-oaths and royal seals bind every signatory until formally dissolved in canon.'
        },
        {
          title: 'Embers of the Iron Pantheon',
          subtitle: 'Volume I · The Sunken Choir',
          domain: 'narrative',
          firstRule: 'Every high-tier incantation exacts an irreversible physical or memory toll recorded in the World Bible.'
        }
      ], v));
    }

    const isRomantasy = /\b(romance|romantasy|slow\s*burn|fated|love\s*interest|courtship|ballroom)\b/i.test(lowerSeed);
    if (isRomantasy) {
      return withSuite(pick([
        {
          title: 'Vows of the Winter Court',
          subtitle: 'A Slow-Burn Romantasy · Book I',
          domain: 'narrative',
          firstRule: 'Betrothal rings, enchanted tokens, and sealed letters require status == intact at the chapter story time.'
        },
        {
          title: 'Thorns of the Glass Conservatory',
          subtitle: 'Rival Heirs & Binding Bargains · Book I',
          domain: 'narrative',
          firstRule: 'Sworn court bargains prevent direct betrayal until the third solstice unlock chapter.'
        },
        {
          title: 'Nocturne for Two Crowns',
          subtitle: 'A Court Romantasy Novel',
          domain: 'narrative',
          firstRule: 'Secret correspondence and masked identities remain concealed until uncovered on-page.'
        }
      ], v));
    }

    const isSciFi = /\b(sci-fi|scifi|space\s*opera|generation\s*ship|cyberpunk|orbital|starship|colony|ai\s*core|post-collapse)\b/i.test(lowerSeed);
    if (isSciFi) {
      return withSuite(pick([
        {
          title: lowerSeed.includes('cyberpunk') ? 'Ghost Protocol on Orbit Nine' : 'The Helion Meridian',
          subtitle: lowerSeed.includes('cyberpunk') ? 'A Cyberpunk Heist Thriller' : 'Book I of The Deep-Drift Fleet',
          domain: 'narrative',
          firstRule: 'Depressurized hulls, fried neural decks, and spent EVA thrusters require status == intact at the chapter story time.'
        },
        {
          title: 'Light-Delay Over Europa',
          subtitle: 'Hard Space Opera · Logbook I',
          domain: 'narrative',
          firstRule: 'Inter-ship transmissions obey light-delay latency; destroyed relays cannot route telemetry.'
        },
        {
          title: 'The Last Greenhouse on Spindle Four',
          subtitle: 'Generation Ship Chronicle · Book I',
          domain: 'narrative',
          firstRule: 'Quarantined biodomes and revoked officer clearances block bulkhead access deterministically.'
        }
      ], v));
    }

    const isHorror = /\b(horror|eldritch|supernatural\s*thriller|haunt|curse|anomaly|asylum|survival|infection)\b/i.test(lowerSeed);
    if (isHorror) {
      return withSuite(pick([
        {
          title: 'Ward Four After Midnight',
          subtitle: 'A Supernatural Horror Novel',
          domain: 'narrative',
          firstRule: 'Containment seals, flashlights, salt lines, and survival tools require status == intact at the chapter story time.'
        },
        {
          title: 'The Lantern Beneath Blackwater Parish',
          subtitle: 'Gothic Folklore Horror',
          domain: 'narrative',
          firstRule: 'Once a containment threshold is breached, witnesses marked infected or missing cannot give clean alibis.'
        },
        {
          title: 'Static on Channel Thirteen',
          subtitle: 'Containment Protocol Thriller',
          domain: 'narrative',
          firstRule: 'Dead batteries, shattered wards, and locked stairwells remain impassable until restored in canon.'
        }
      ], v));
    }

    const isMystery = /\b(mystery|noir|detective|forensic|conspiracy|alibi|murder|suspect|psychological\s*suspense|thriller)\b/i.test(lowerSeed);
    if (isMystery) {
      return withSuite(pick([
        {
          title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} File` : 'Witness in the Rain',
          subtitle: 'A Detective Noir Investigation',
          domain: 'narrative',
          firstRule: 'Physical evidence, tampered ledgers, and forensic keys require status == intact and unbroken chain of custody.'
        },
        {
          title: 'Eight-Forty at the Harbour Clock',
          subtitle: 'A Fair-Play Murder Mystery',
          domain: 'narrative',
          firstRule: 'No suspect can be placed in two districts simultaneously; culprit identity stays locked until the final act.'
        },
        {
          title: 'The Glass Alibi',
          subtitle: 'A Noir Conspiracy Thriller',
          domain: 'narrative',
          firstRule: 'Sealed dossiers and destroyed recordings cannot be cited in dialogue once marked missing or burned.'
        }
      ], v));
    }

    const detectedArena = resolveArenaKey(seedForPool, isCurriculum ? 'curriculum' : 'narrative', ctxData.arenaKey || '');
    if (detectedArena === 'childrens') {
      return withSuite(pick([
        {
          title: cleanSeed ? `The Secret of ${titleCaseSeed(cleanSeed)}` : 'The Clockwork Treehouse of Bramblewick',
          subtitle: 'An Illustrated Middle Grade & Children’s Adventure',
          domain: 'narrative',
          firstRule: 'Pocket treasures, brass keys, and magical helpers require status == intact and awake at the chapter story time.'
        },
        {
          title: cleanSeed ? `${titleCaseSeed(cleanSeed)} and the Whispering Map` : 'Pippa Finch and the Lost Lantern Club',
          subtitle: 'Storybook Series · Book I',
          domain: 'narrative',
          firstRule: 'Young heroes must solve every puzzle using clues already found in their explorer satchel—never rescued passively.'
        }
      ], v));
    }

    if (detectedArena === 'ya') {
      return withSuite(pick([
        {
          title: cleanSeed ? `After the ${titleCaseSeed(cleanSeed)} Trial` : 'Varsity of Smoke and Starlight',
          subtitle: 'A Young Adult Novel',
          domain: 'narrative',
          firstRule: 'Confiscated passes, broken gear, and unrevealed secrets stay locked until earned on-page.'
        },
        {
          title: cleanSeed ? `Rules for ${titleCaseSeed(cleanSeed)}` : 'Everything We Hid Before Graduation',
          subtitle: 'Coming-of-Age Suspense',
          domain: 'narrative',
          firstRule: 'Anonymous messages and shared lockets must match each character’s location and timeline.'
        }
      ], v));
    }

    if (detectedArena === 'nonfiction') {
      return withSuite(pick([
        {
          title: cleanSeed ? `The Architecture of ${titleCaseSeed(cleanSeed)}` : 'Signals in the Noise: How Small Decisions Reshape Systems',
          subtitle: 'Narrative Non-Fiction & Case Studies',
          domain: 'narrative',
          firstRule: 'Every quoted interview, historical date, and case-study figure must match verified source records.'
        },
        {
          title: cleanSeed ? `Notes from ${titleCaseSeed(cleanSeed)}` : 'Years of Salt and Steel: A Memoir',
          subtitle: 'A Memoir in Three Parts',
          domain: 'narrative',
          firstRule: 'Real-world chronology, cities, and family letters must remain consistent across every chapter.'
        }
      ], v));
    }

    if (detectedArena === 'comedy') {
      return withSuite(pick([
        {
          title: cleanSeed ? `A Minor Disaster in ${titleCaseSeed(cleanSeed)}` : 'The Bookshop Committee’s Accidental Heist',
          subtitle: 'A Cozy Comic Novel',
          domain: 'narrative',
          firstRule: 'Swapped envelopes, disguised cakes, and misplaced keys stay with whoever last picked them up.'
        },
        {
          title: 'Strictly No Alpacas in the Parlor',
          subtitle: 'A Satirical Ensemble Comedy',
          domain: 'narrative',
          firstRule: 'Characters acting on a misunderstanding cannot cite the true secret before the public reveal scene.'
        }
      ], v));
    }

    if (detectedArena === 'historical') {
      return withSuite(pick([
        {
          title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Charter` : 'Silk and Cinder Over Lisbon',
          subtitle: 'A Historical Saga',
          domain: 'narrative',
          firstRule: 'Royal writs, heirloom signets, and sailing dispatches obey period travel times and intact custody.'
        },
        {
          title: 'The Glassmaker’s Daughter of Venice',
          subtitle: 'Chronicles of the Lagoon · 1584',
          domain: 'narrative',
          firstRule: 'No modern idioms or post-period instruments may appear; guild formulas stay locked in sealed ledgers.'
        }
      ], v));
    }

    if (detectedArena === 'thriller') {
      return withSuite(pick([
        {
          title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Protocol` : 'Zero Hour at Station Geneva',
          subtitle: 'An International Espionage Thriller',
          domain: 'narrative',
          firstRule: 'Burned cover passports, compromised safehouses, and dead burner phones cannot be reused safely.'
        },
        {
          title: 'Seventy-Two Hours in Vienna',
          subtitle: 'A Conspiracy Suspense Novel',
          domain: 'narrative',
          firstRule: 'Encrypted drives and witness clearances require intact chain-of-custody at every timestamp.'
        }
      ], v));
    }

    const isXianxia = detectedArena === 'cultivation';
    if (isXianxia) {
      const cultSetups = [
        {
          title: lowerSeed.includes('xuanhuan') ? 'Sovereign of the Shattered Meridian' : 'Chronicle of the Ninefold Heavenly Dao',
          subtitle: lowerSeed.includes('xuanhuan') ? 'Book I · Bloodline of the Fallen Star' : 'Volume I · Outer Sect to Nascent Soul',
          domain: 'narrative',
          firstRule: 'Shattered spirit artifacts, consumed pills, and spent talismans require status == intact at the chapter story time.'
        },
        {
          title: 'Ashes of the Jade Cloud Sect',
          subtitle: 'A Xianxia Progression Epic · Book I',
          domain: 'narrative',
          firstRule: 'Using, drawing, or activating a spirit sword or formation token requires status == intact at the chapter story time.'
        },
        {
          title: 'Ascendant of the Nine Heavens',
          subtitle: 'Xuanhuan Cultivation Cycle · Book I',
          domain: 'narrative',
          firstRule: 'Sealed ancient bloodlines and broken spirit treasures cannot be invoked until unlocked in canonical history.'
        }
      ];
      return withSuite(pick(cultSetups, v));
    }

    const setups = [
      {
        title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Ledger` : 'The Salt-Glass Archive',
        subtitle: 'Book I of The Harbour Chronicles',
        domain: 'narrative',
        firstRule: 'Using, drawing, or unlocking any key instrument requires status == intact at the chapter story time.'
      },
      {
        title: cleanSeed ? `Ashes of ${titleCaseSeed(cleanSeed)}` : 'Bellweather at Low Tide',
        subtitle: 'A Coastal Mystery in Three Parts',
        domain: 'narrative',
        firstRule: 'Witnesses marked dead or missing cannot speak directly in present-timeline scenes after that chapter.'
      },
      {
        title: cleanSeed ? `Meridian: ${titleCaseSeed(cleanSeed)}` : 'The Ninth Cartographer',
        subtitle: 'Volume I · The Northern Survey',
        domain: 'narrative',
        firstRule: 'Sealed expedition routes and destroyed relics cannot be traversed or wielded once broken in canon.'
      },
      {
        title: cleanSeed ? `House of ${titleCaseSeed(cleanSeed)}` : 'Winter Beneath the Observatory',
        subtitle: 'A Novel',
        domain: 'narrative',
        firstRule: 'Shared family titles and aliases must be disambiguated whenever two heirs appear in the same chapter.'
      },
      {
        title: cleanSeed ? `Covenant of ${titleCaseSeed(cleanSeed)}` : 'Covenant of the Pale Spire',
        subtitle: 'Book I of The Threshold Cycle',
        domain: 'narrative',
        firstRule: 'Relics and vessels fractured in canon cannot be wielded again until explicitly reforged.'
      },
      {
        title: cleanSeed ? `Signal from ${titleCaseSeed(cleanSeed)}` : 'Quiet Orbit Over Helion',
        subtitle: 'Logbooks of the Fourth Ark',
        domain: 'narrative',
        firstRule: 'Destroyed ship modules and depressurized bays cannot be entered without EVA seals logged active.'
      }
    ];
    return withSuite(pick(setups, v));
  }

  const projectTitle = ctxData.project?.title || 'the work';
  const entities = ctxData.entities || [];
  const chars = entities.filter(e => e.kind === 'Character').map(e => e.canonical_name);
  const items = entities.filter(e => e.kind === 'Item' || e.kind === 'Object').map(e => e.canonical_name);
  const places = entities.filter(e => e.kind === 'Place').map(e => e.canonical_name);
  const chapters = ctxData.chapters || [];
  const arenaKey = resolveArenaKey(
    `${lowerSeed} ${ctxData.genreHint || ''} ${projectTitle.toLowerCase()} ${(ctxData.blueprint?.genre || '').toLowerCase()}`,
    ctxData.domain,
    ctxData.arenaKey || ctxData.blueprint?.arena_key || ''
  );
  const arenaObj = getArenaByKey(arenaKey, ctxData.domain);

  if (scope === 'blueprint') {
    const bpText = `${lowerSeed} ${projectTitle.toLowerCase()}`;
    const enrichBp = (b, defaults) => ({ arena_key: arenaKey, ...defaults, ...b });
    const isCult = arenaKey === 'cultivation';
    if (arenaKey === 'childrens') {
      return enrichBp({
        genre: "Children's & Middle Grade Adventure",
        audience: 'Middle Grade (Ages 8–12)',
        pov: 'Close Third',
        tense: 'Past',
        tone: 'Warm, wonder-filled, playful, brisk, with clear emotional stakes',
        cadence: 'measured_literary',
        dialogue_mode: 'banter_charged',
        conflict_engine: `Young explorers inside "${projectTitle}" must piece together pocket clues and teamwork before the town clock strikes midnight.`,
        world_cost_rule: 'Every magical helper or pocket gadget follows one playful rule and needs kindness or cleverness to recharge.',
        thematic_question: 'How does sharing courage with friends turn small misfits into real guardians?',
        sensory_palette: 'warm cinnamon toast, brass clockwork clicks, firefly lantern glow, rain on cedar shingles',
        ending_horizon: 'Unlocking the hidden bell-tower room and restoring what the town lost.',
        premise: `In "${projectTitle}", a curious kid discovers a brass pocket map and teams up with unlikely neighborhood friends to solve a whimsical town mystery before grown-ups tear the old treehouse down.`,
        mix_action: 30,
        mix_dialogue: 40,
        mix_description: 20,
        mix_interiority: 10,
        protected_motifs: 'brass compass, lantern glow, pocket notebook, secret whistle',
        banned_phrases: 'adults solved everything, graphic violence, hopeless despair'
      }, {});
    }
    if (arenaKey === 'ya') {
      return enrichBp({
        genre: 'Young Adult (YA) / Coming-of-Age',
        audience: 'Young Adult (Ages 13–18)',
        pov: 'First Person',
        tense: 'Present',
        tone: 'Immediate, voice-driven, emotionally electric, sharp humor under pressure',
        cadence: 'clipped_kinetic',
        dialogue_mode: 'banter_charged',
        conflict_engine: `Loyalty to best friends collides with an unforgiving competition inside "${projectTitle}".`,
        world_cost_rule: 'Every kept secret widens the rift between allies; confiscated gear and curfews require real ingenuity.',
        thematic_question: 'Who do you become when winning the spot you worked for costs the people who know the real you?',
        sensory_palette: 'neon stadium rain, scuffed sneakers, static over earbuds, folded notebook paper',
        ending_horizon: 'Final showcase night where telling the truth matters more than taking first place.',
        premise: `In "${projectTitle}", an underestimated teen uncovers who rigged the academy trials—and realizes exposing the truth puts their closest friend directly in the crosshairs.`,
        mix_action: 30,
        mix_dialogue: 40,
        mix_description: 15,
        mix_interiority: 15,
        protected_motifs: 'locker key, voice memo, rooftop stairwell',
        banned_phrases: 'fellow teenagers, let out a breath I didn\'t know I was holding'
      }, {});
    }
    if (arenaKey === 'nonfiction') {
      return enrichBp({
        genre: 'Narrative Non-Fiction / Memoir',
        audience: 'Academic / General Non-Fiction',
        pov: 'First Person',
        tense: 'Past',
        tone: 'Lucid, humane, investigative, anchored in lived scenes and verified evidence',
        cadence: 'measured_literary',
        dialogue_mode: 'direct_tactical',
        conflict_engine: `Conventional wisdom collides with ground-level field evidence across "${projectTitle}".`,
        world_cost_rule: 'Every claim must rest on dated documents, named interviews, or direct observation.',
        thematic_question: 'Why do small, overlooked human habits determine whether grand institutions succeed or fail?',
        sensory_palette: 'yellow legal pads, fluorescent newsroom hum, black coffee, archival box dust',
        ending_horizon: 'Synthesizing field case studies into an actionable, lasting human takeaway.',
        premise: `Through intimate human stories and primary records, "${projectTitle}" traces how ordinary practitioners solved an extraordinary crisis from the inside out.`,
        mix_action: 15,
        mix_dialogue: 25,
        mix_description: 35,
        mix_interiority: 25,
        protected_motifs: 'field notebooks, dated transcripts, primary exhibits',
        banned_phrases: 'in today\'s fast-paced world, delve into, paradigm shift'
      }, {});
    }
    if (arenaKey === 'fantasy') {
      return enrichBp({
        genre: 'Epic & Dark Fantasy',
        audience: 'Adult',
        pov: 'Multiple POV',
        tense: 'Past',
        tone: 'Sweeping, tactile, grounded in iron oaths, weathered stone, and hard magic costs',
        cadence: 'lush_baroque',
        dialogue_mode: 'courtly_diplomatic',
        conflict_engine: `Sovereign houses and oath-bound wardens clash over a fracturing realm in "${projectTitle}".`,
        world_cost_rule: 'Every arcane working exacts a measurable toll in iron, memory, or blood; broken relics stay broken until reforged.',
        thematic_question: 'Can a crown forged in conquest ever keep peace without repeating its founding betrayal?',
        sensory_palette: 'hearth ash, rain on slate battlements, cold signet wax, oiled leather',
        ending_horizon: 'Winter siege at the Citadel where honoring the old oath requires surrendering the throne.',
        premise: `In "${projectTitle}", a disgraced royal envoy and a frontier mapmaker uncover proof that the realm's protective wardstones are failing from within.`,
        mix_action: 30,
        mix_dialogue: 30,
        mix_description: 25,
        mix_interiority: 15,
        protected_motifs: 'wax signets, wardstones, iron lanterns, weathered maps',
        banned_phrases: 'suddenly, adrenaline rush, laser focus'
      }, {});
    }
    if (arenaKey === 'mystery' || arenaKey === 'thriller') {
      return enrichBp({
        genre: arenaKey === 'thriller' ? 'Espionage & Conspiracy Thriller' : 'Fair-Play Detective Mystery',
        audience: 'Adult',
        pov: arenaKey === 'mystery' ? 'First Person' : 'Close Third',
        tense: arenaKey === 'thriller' ? 'Present' : 'Past',
        tone: 'Razor-sharp, observant, atmospheric, driven by physical clues and tight clocks',
        cadence: arenaKey === 'thriller' ? 'clipped_kinetic' : 'clinical_forensic',
        dialogue_mode: 'razor_subtext',
        conflict_engine: `Every witness in "${projectTitle}" protects a private secret that tangles the official timeline.`,
        world_cost_rule: 'Every physical clue, alibi timestamp, and burned asset obeys strict forensic continuity.',
        thematic_question: 'What is the price of exposing the whole truth when every institution prefers a convenient lie?',
        sensory_palette: 'wet asphalt, brass locker keys, carbon-copy receipts, espresso steam',
        ending_horizon: 'Final confrontation where a tiny overlooked everyday object dismantles the airtight alibi.',
        premise: `In "${projectTitle}", a vanished witness and an altered receipt pull a relentless investigator into a web of interlocking alibis before the 48-hour deadline expires.`,
        mix_action: 30,
        mix_dialogue: 40,
        mix_description: 15,
        mix_interiority: 15,
        protected_motifs: 'pocket watch, claim ticket, rain-streaked glass, brass key',
        banned_phrases: 'it was a dark and stormy night, gut feeling told him everything'
      }, {});
    }
    if (isCult) {
      return pick([
        {
          genre: lowerSeed.includes('xuanhuan') ? 'Xuanhuan / Eastern Progression Fantasy' : 'Xianxia / Immortal Cultivation',
          audience: 'Adult',
          pov: 'Close Third',
          tense: 'Past',
          tone: 'Mythic, austere, kinetic, steeped in Dao philosophy and tactile martial weight',
          cadence: 'mythic_chant',
          dialogue_mode: 'courtly_diplomatic',
          conflict_engine: `Mortal endurance and orthodox sect hierarchy collide with forbidden Dao truth inside "${projectTitle}".`,
          world_cost_rule: 'Every forced realm breakthrough or overdrawn spirit artifact fractures meridian stability until healed in canon.',
          thematic_question: 'What remains of a cultivator’s humanity when immortality demands severing mortal ties?',
          sensory_palette: 'cold mountain mist, ozone before tribulation thunder, bitter medicinal ash, ringing bronze bells',
          ending_horizon: 'Ascension confrontation at the sect’s sealed spirit vein where the founding oath is judged.',
          premise: `In "${projectTitle}", an outer-sect disciple with a fractured meridian uncovers an ancient jade slip buried beneath the spirit vein, igniting a sect-wide succession struggle across mortal and immortal realms.`,
          mix_action: 35,
          mix_dialogue: 25,
          mix_description: 25,
          mix_interiority: 15,
          protected_motifs: 'spirit veins, jade slips, sword intent, heavenly tribulation',
          banned_phrases: 'broke through effortlessly, suddenly, couldn\'t help but'
        },
        {
          genre: 'Xuanhuan / Cultivation Epic',
          audience: 'Adult',
          pov: 'Multiple POV',
          tense: 'Past',
          tone: 'Grand, razor-edged, strategic sect intrigue balanced with visceral Qi combat',
          cadence: 'clipped_kinetic',
          dialogue_mode: 'razor_subtext',
          conflict_engine: 'Rival bloodline clans maneuver to monopolize a collapsing secret realm before the sixty-year seal closes.',
          world_cost_rule: 'Unsealing ancestral bloodline techniques consumes lifespan or irreversibly marks the user’s aura.',
          thematic_question: 'Can inherited destiny be rewritten without becoming the tyrant who forged the seal?',
          sensory_palette: 'scorched limestone, azure array light, iron-scented rain, vibrating scabbards',
          ending_horizon: 'Convergence of three sects inside the Star-Fall Grotto as the ancient formation inverts.',
          premise: `Across "${projectTitle}", rival ancient clans and immortal pavilions race to claim a collapsing secret realm where every breakthrough demands a bloodline or memory toll.`,
          mix_action: 40,
          mix_dialogue: 30,
          mix_description: 20,
          mix_interiority: 10,
          protected_motifs: 'formation arrays, spirit cauldrons, azure lightning, ancestral seals',
          banned_phrases: 'deafening silence, little did they know, power level over'
        }
      ], v);
    }
    if (/\b(litrpg|system|gamelit|dungeon|isekai|portal)\b/i.test(bpText)) {
      return {
        genre: 'LitRPG / System Progression',
        audience: 'Adult',
        pov: 'Close Third',
        tense: 'Past',
        tone: 'Crisp, tactical, high-stakes progression with earned victories and sharp banter',
        cadence: 'clipped_kinetic',
        dialogue_mode: 'direct_tactical',
        conflict_engine: `Low-tier survivors inside "${projectTitle}" exploit rigid System invariants against monopoly guilds.`,
        world_cost_rule: 'Every skill activation obeys strict mana, stamina, and cooldown budgets; shattered soulbound gear stays broken.',
        thematic_question: 'When every life is quantified by a System ledger, what choices refuse to be optimized?',
        sensory_palette: 'cold dungeon granite, translucent blue glyphs, torch smoke, nicked steel',
        ending_horizon: 'Floor Warden crucible where the party must risk permanent class lock to break the tower quarantine.',
        premise: `In "${projectTitle}", a low-tier delver exploits an overlooked flaw in the System's rules to survive deeper floors while rival guilds tighten control over the tower.`,
        mix_action: 40,
        mix_dialogue: 30,
        mix_description: 15,
        mix_interiority: 15,
        protected_motifs: 'system chime, dungeon torches, cracked soulstone',
        banned_phrases: 'infinite mana, effortlessly obliterated, suddenly'
      };
    }
    if (/\b(romantasy|romance|slow\s*burn|court)\b/i.test(bpText)) {
      return {
        genre: 'Romantasy / Court Drama',
        audience: 'Adult',
        pov: 'Multiple POV',
        tense: 'Past',
        tone: 'Lush, emotionally charged, subtext-rich tension balanced with political peril',
        cadence: 'lush_baroque',
        dialogue_mode: 'banter_charged',
        conflict_engine: 'Political duty to rival courts collides with an unbreakable magical bargain binding two adversaries.',
        world_cost_rule: 'Breaking a spoken court vow inflicts immediate physical recoil and exposes shared secrets.',
        thematic_question: 'Is vulnerability a fatal weakness in court intrigue or the only power that cannot be coerced?',
        sensory_palette: 'candlelight on cut glass, crushed winter pine, warm velvet, silver frost',
        ending_horizon: 'Solstice coronation where keeping the crown means forfeiting the bargain — or rewriting the throne itself.',
        premise: `In "${projectTitle}", two sworn rivals bound by an ancient court bargain must outmaneuver a fracturing succession while fighting the loyalty growing between them.`,
        mix_action: 20,
        mix_dialogue: 40,
        mix_description: 20,
        mix_interiority: 20,
        protected_motifs: 'waxed invitations, frost on glass, silver oath-rings',
        banned_phrases: 'let out a breath they didn\'t know, instantly forgave, electricity shot through'
      };
    }
    if (/\b(sci-fi|scifi|space|cyberpunk|orbital|hard\s*sci)\b/i.test(bpText)) {
      return {
        genre: 'Hard Science Fiction / Space Opera',
        audience: 'Adult',
        pov: 'Close Third',
        tense: 'Past',
        tone: 'Clinical, atmospheric, grounded in orbital physics and human grit under vacuum',
        cadence: 'clinical_forensic',
        dialogue_mode: 'direct_tactical',
        conflict_engine: `Institutional cover-up aboard "${projectTitle}" vs. physical telemetry truth under hard life-support limits.`,
        world_cost_rule: 'Delta-v, oxygen reserves, hull pressure, and light-speed communication delay bind every decision.',
        thematic_question: 'Who owns historical truth when survival depends on a sealed shipboard archive?',
        sensory_palette: 'recycled metallic air, amber HUD reflections, low thruster vibration, rime on airlock seals',
        ending_horizon: 'High-G burn decision at the outer relay where broadcasting the truth strands the command deck.',
        premise: `Aboard "${projectTitle}", a flight engineer intercepts an anomalous telemetry burst that exposes a decades-long lie buried in the ship's navigation core.`,
        mix_action: 30,
        mix_dialogue: 35,
        mix_description: 20,
        mix_interiority: 15,
        protected_motifs: 'amber telemetry, bulkhead hum, frost on airlock glass',
        banned_phrases: 'instant subspace, tapestry of stars, blood ran cold'
      };
    }
    if (/\b(horror|gothic|eldritch|dread|haunt|thriller)\b/i.test(bpText)) {
      return {
        genre: 'Supernatural Horror / Gothic Suspense',
        audience: 'Adult',
        pov: 'First Person',
        tense: 'Past',
        tone: 'Claustrophobic, restrained, unsettling sensory detail with escalating dread',
        cadence: 'measured_literary',
        dialogue_mode: 'razor_subtext',
        conflict_engine: 'Rational forensic investigation erodes against an anomaly that weaponizes recorded testimony.',
        world_cost_rule: 'Every broken containment protocol or spoken false alibi alters the ward’s physical geometry.',
        thematic_question: 'How do you trust your own memory when the archive itself edits what you witnessed?',
        sensory_palette: 'damp lime plaster, buzzing tungsten filaments, stagnant salt water, ink-stained linen',
        ending_horizon: 'Final lockdown in the sub-vault where sealing the breach requires staying behind the iron door.',
        premise: `In "${projectTitle}", an investigator auditing a sealed coastal ward discovers that the building's architecture shifts whenever a witness contradicts the official log.`,
        mix_action: 20,
        mix_dialogue: 25,
        mix_description: 35,
        mix_interiority: 20,
        protected_motifs: 'damp plaster, flickering tungsten, scratched tally marks',
        banned_phrases: 'it was all a dream, spine-chilling, deafening silence'
      };
    }
    const blueprints = [
      enrichBp({
        genre: cleanSeed || (/mnemosyne|archive|memory|palimpsest/i.test(bpText) ? 'Speculative Archival Mystery' : 'Literary Mystery'),
        audience: 'Adult',
        pov: 'Close Third',
        tense: 'Past',
        tone: 'Taut, atmospheric, observant, grounded in tactile archival detail',
        cadence: 'measured_literary',
        dialogue_mode: 'razor_subtext',
        conflict_engine: `Custodians of "${projectTitle}" clash over whether dangerous historical truth must be preserved intact or excised for civic peace.`,
        world_cost_rule: 'Every altered or recalled testimony leaves a verifiable physical trace — nothing enters or leaves the record without cost.',
        thematic_question: 'If a civilization’s memory can be curated, who bears responsibility for what is forgotten?',
        sensory_palette: 'cedar smoke, brass calipers, rain against leaded glass, dry vellum dust',
        ending_horizon: 'Unsealing the foundational folio before the winter convocation ratifies a falsified canon.',
        premise: `In "${projectTitle}", an archivist uncovers a discrepancy between official records and a vanished witness${cleanSeed ? ` centered on ${cleanSeed}` : ''}, forcing alliances where every kept secret alters who survives the reckoning.`,
        mix_action: 20,
        mix_dialogue: 35,
        mix_description: 30,
        mix_interiority: 15,
        protected_motifs: 'tide bells, brass instruments, wax seals, scraped parchment',
        banned_phrases: 'suddenly, a chill ran down, let out a breath they didn\'t know'
      }, {}),
      enrichBp({
        genre: cleanSeed || 'Speculative Political Intrigue',
        audience: 'Adult',
        pov: 'Multiple POV',
        tense: 'Past',
        tone: 'Crisp, kinetic, character-driven with dry wit under pressure',
        cadence: 'clipped_kinetic',
        dialogue_mode: 'courtly_diplomatic',
        conflict_engine: `Rival envoys inside "${projectTitle}" race to authenticate a contested charter before an armistice expires.`,
        world_cost_rule: 'Forged seals, broken ciphers, and compromised safehouses permanently alter faction standing in canon.',
        thematic_question: 'Can a fragile peace built on a necessary lie survive the discovery of its provenance?',
        sensory_palette: 'wet cobblestones, sealing wax, lantern oil, iron turnkeys',
        ending_horizon: 'Midnight treaty tribunal where exposing the forgery topples both patrons.',
        premise: `Across "${projectTitle}", rival envoys race to secure a fracturing frontier${cleanSeed ? ` shaped by ${cleanSeed}` : ''} before an old treaty expires and locks the bordergates for good.`,
        mix_action: 35,
        mix_dialogue: 35,
        mix_description: 20,
        mix_interiority: 10,
        protected_motifs: 'signal lanterns, survey maps, iron keys',
        banned_phrases: 'tapestry of, couldn\'t help but, time seemed to stand still'
      }, {})
    ];
    return pick(blueprints, v);
  }

  if (scope === 'entity') {
    const wantedKind = ['Character', 'Item', 'Object', 'Place', 'Faction'].includes(ctxData.kind) ? ctxData.kind : pick(['Character', 'Item', 'Object', 'Place', 'Faction'], v);
    const existingSet = new Set(entities.map(e => e.canonical_name.toLowerCase()));
    if (arenaKey === 'cultivation') {
      const cultPools = {
        Character: [
          { canonical_name: 'Elder Shen Qinghe', kind: 'Character', subtype: 'Peak Master', importance: 'major', summary: `Stern Peak Master of the Azure Sword Pavilion guarding the inner scripture hall${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Peak Master Shen', fact_predicate: 'cultivation_realm', fact_value: 'Nascent Soul' },
          { canonical_name: 'Lin Wuyue', kind: 'Character', subtype: 'Outer Disciple', importance: 'major', summary: `Disgraced outer-sect alchemist with a half-sealed meridian and sharp tactical instincts${cleanSeed ? ` — ${cleanSeed}` : ''}.`, alias: 'Wuyue', fact_predicate: 'cultivation_realm', fact_value: 'Qi Condensation' },
          { canonical_name: 'Senior Sister Su Yan', kind: 'Character', subtype: 'Inner Disciple', importance: 'supporting', summary: `Frost-blade prodigy sworn to the Northern Sword Array${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Su Yan', fact_predicate: 'cultivation_realm', fact_value: 'Foundation Establishment' }
        ],
        Item: [
          { canonical_name: 'Jade Soul-Cleaving Sword', kind: 'Item', subtype: 'Spirit Weapon', importance: 'major', summary: 'Spirit-grade flying sword tempered in heavenly thunder; cracks if overdrawn above Core Formation.', alias: 'Soul-Cleaving Blade', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Nine-Turn Spirit Cauldron', kind: 'Item', subtype: 'Alchemy Vessel', importance: 'supporting', summary: 'Bronze alchemy vessel inscribed with ancient formation arrays for refining Nascent pills.', alias: 'Spirit Cauldron', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Cracked Dao Jade Slip', kind: 'Item', subtype: 'Scripture Slip', importance: 'major', summary: 'Fragmented scripture slip storing half of a forbidden meridian-reforging manual.', alias: 'Ancient Jade Slip', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Hairline-Chipped Porcelain Pill Vial', kind: 'Object', subtype: 'Tiny Prop', importance: 'micro', summary: 'Thumb-sized celadon vial smelling faintly of bitter frost-lotus ash.', alias: 'Celadon Vial', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Charred Copper Sect Tally', kind: 'Object', subtype: 'Identity Token', importance: 'micro', summary: 'Scorched outer-sect waist token stamped with Hall Four numerals.', alias: 'Hall Four Tally', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: 'Cloud-Piercing Sword Peak', kind: 'Place', subtype: 'Sect Summit', importance: 'major', summary: 'Mist-shrouded granite summit where inner-sect disciples meditate beside spirit veins.', alias: 'Sword Peak', fact_predicate: 'status', fact_value: 'active' },
          { canonical_name: 'Sunken Star-Fall Grotto', kind: 'Place', subtype: 'Secret Realm', importance: 'supporting', summary: 'Ancient secret realm opening once every sixty years beneath the western canyon.', alias: 'Star-Fall Grotto', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'Azure Cloud Sword Pavilion', kind: 'Faction', subtype: 'Orthodox Sect', importance: 'major', summary: 'Orthodox immortal sect commanding seven peaks and the northern spirit vein.', alias: 'Azure Pavilion', fact_predicate: 'status', fact_value: 'active' },
          { canonical_name: 'Crimson Lotus Pavilion', kind: 'Faction', subtype: 'Rival Order', importance: 'supporting', summary: 'Secretive alchemy order trading forbidden breakthrough elixirs.', alias: 'Crimson Lotus', fact_predicate: 'status', fact_value: 'active' }
        ]
      };
      const cands = cultPools[wantedKind] || cultPools.Character;
      const unused = cands.filter(c => !existingSet.has(c.canonical_name.toLowerCase()));
      return { ...pick(unused.length ? unused : cands, v) };
    }

    const arenaPools = {
      childrens: {
        Character: [
          { canonical_name: 'Pippa Finch', kind: 'Character', subtype: 'Young Explorer', importance: 'major', summary: 'Ten-year-old mapmaker with mismatched rainboots and an eye for hidden doors.', alias: 'Pippa', fact_predicate: 'liveness', fact_value: 'alive' },
          { canonical_name: 'Barnaby Thistle', kind: 'Character', subtype: 'Clockwork Badger', importance: 'supporting', summary: 'Polite brass-spectacled badger who guards the attic lantern keys.', alias: 'Mr. Thistle', fact_predicate: 'liveness', fact_value: 'alive' },
          { canonical_name: 'Toby Morales', kind: 'Character', subtype: 'Best Friend', importance: 'major', summary: 'Inventor of pulley baskets and keeper of the club snack tin.', alias: 'Toby', fact_predicate: 'liveness', fact_value: 'alive' }
        ],
        Item: [
          { canonical_name: 'Starlight Brass Compass', kind: 'Item', subtype: 'Pocket Treasure', importance: 'major', summary: 'Points toward lost promises instead of magnetic north.', alias: 'Star Compass', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Whispering Canvas Satchel', kind: 'Item', subtype: 'Explorer Gear', importance: 'supporting', summary: 'Patched green satchel that rustles whenever a riddle is nearby.', alias: 'Explorer Bag', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Acorn Brass Whistle', kind: 'Object', subtype: 'Tiny Pocket Trinket', importance: 'micro', summary: 'Tiny carved whistle on a red shoelace that only woodland birds can hear.', alias: 'Acorn Whistle', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Crumb-Dusted Tin of Lemon Drops', kind: 'Object', subtype: 'Snack Tin', importance: 'micro', summary: 'Dented yellow pocket tin with three candies and a folded cipher note inside.', alias: 'Lemon Tin', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: 'The Clockwork Oak Treehouse', kind: 'Place', subtype: 'Club Headquarters', importance: 'major', summary: 'Three-story cedar treehouse with a rope bridge and brass periscope.', alias: 'The Treehouse', fact_predicate: 'status', fact_value: 'active' },
          { canonical_name: 'Bramblewick Bell-Tower Attic', kind: 'Place', subtype: 'Secret Room', importance: 'supporting', summary: 'Sunbeam-lit rafters filled with retired town clocks and friendly owls.', alias: 'Bell Attic', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'The Lost Lantern Club', kind: 'Faction', subtype: 'Kid Club', importance: 'major', summary: 'Four neighborhood kids sworn to return lost things before bedtime.', alias: 'Lantern Club', fact_predicate: 'status', fact_value: 'active' }
        ]
      },
      mystery: {
        Character: [
          { canonical_name: 'Inspector Nora Halstead', kind: 'Character', subtype: 'Lead Detective', importance: 'major', summary: 'Methodical homicide inspector who notices missing receipts before alibis.', alias: 'Halstead', fact_predicate: 'liveness', fact_value: 'alive' },
          { canonical_name: 'Arthur Mercer', kind: 'Character', subtype: 'Key Suspect', importance: 'major', summary: 'Estate solicitor whose pocket watch stopped twelve minutes before the gunshot.', alias: 'Mercer', fact_predicate: 'alibi', fact_value: 'unverified' },
          { canonical_name: 'Celine Cho', kind: 'Character', subtype: 'Forensic Archivist', importance: 'supporting', summary: 'Handwriting and paper-fiber specialist working out of Room 4B.', alias: 'Dr. Cho', fact_predicate: 'liveness', fact_value: 'alive' }
        ],
        Item: [
          { canonical_name: 'Ledger of Dockside Transfers', kind: 'Item', subtype: 'Key Exhibit', importance: 'major', summary: 'Water-stained account book with page 14 razor-cut from the binding.', alias: 'Exhibit A', fact_predicate: 'status', fact_value: 'tampered' },
          { canonical_name: 'Engraved Silver Cigarette Case', kind: 'Item', subtype: 'Physical Evidence', importance: 'supporting', summary: 'Bears two sets of initials and a dry-cleaning claim stub tucked behind the clasp.', alias: 'Silver Case', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Torn Blue Cloakroom Ticket #47', kind: 'Object', subtype: 'Micro-Clue', importance: 'micro', summary: 'Half of a stamped paper ticket smelling faintly of cedarwood oil.', alias: 'Ticket 47', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Bent Brass Latchkey', kind: 'Object', subtype: 'Pocket Prop', importance: 'micro', summary: 'Scratched service-stair key with green verdigris in the teeth.', alias: 'Service Key', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: ' Savoy Conservatory Parlor'.trim(), kind: 'Place', subtype: 'Crime Scene', importance: 'major', summary: 'Glass-roofed winter parlor with a locked French door overlooking the canal.', alias: 'The Conservatory', fact_predicate: 'status', fact_value: 'sealed' },
          { canonical_name: 'Platform Three Waiting Room', kind: 'Place', subtype: 'Alibi Location', importance: 'supporting', summary: 'Rain-swept commuter platform logged by the 22:15 ticket punch.', alias: 'Platform Three', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'Fourth Precinct Major Crimes', kind: 'Faction', subtype: 'Investigative Unit', importance: 'major', summary: 'Overworked city bureau caught between municipal politics and hard evidence.', alias: 'Major Crimes', fact_predicate: 'status', fact_value: 'active' }
        ]
      },
      scifi: {
        Character: [
          { canonical_name: 'Commander Kira Solis', kind: 'Character', subtype: 'Flight Engineer', importance: 'major', summary: 'Chief propulsion officer aboard the deep-orbit relay carrier.', alias: 'Solis', fact_predicate: 'clearance', fact_value: 'Commander' },
          { canonical_name: 'Daxen Vale', kind: 'Character', subtype: 'Telemetry Specialist', importance: 'supporting', summary: 'Signal cryptographer tracking anomalous bursts from Sector Nine.', alias: 'Vale', fact_predicate: 'liveness', fact_value: 'alive' }
        ],
        Item: [
          { canonical_name: 'Lazarus Black-Box Drive', kind: 'Item', subtype: 'Encrypted Hardware', importance: 'major', summary: 'Radiation-hardened flight recorder salvaged from the first colony burn.', alias: 'Black-Box Drive', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Mag-Seal EVA Tether Rig', kind: 'Item', subtype: 'Suit Gear', importance: 'supporting', summary: 'Zero-G hull harness rated for four hours of external reserve oxygen.', alias: 'EVA Rig', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Amber Override Keycard', kind: 'Object', subtype: 'Micro-Device', importance: 'micro', summary: 'Hairline-cracked polymer passkey warm from reactor induction.', alias: 'Override Card', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Zero-G Magnetic Coffee Bulb', kind: 'Object', subtype: 'Cabin Prop', importance: 'micro', summary: 'Velcro-tagged aluminum bulb dented during the Callisto burn.', alias: 'Coffee Bulb', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: 'Ring-Deck Four Airlock', kind: 'Place', subtype: 'Ship Compartment', importance: 'major', summary: 'Outer maintenance airlock vibrating with low spin-gravity hum.', alias: 'Airlock Four', fact_predicate: 'status', fact_value: 'active' },
          { canonical_name: 'Helion Orbital Array', kind: 'Place', subtype: 'Deep-Space Station', importance: 'supporting', summary: 'Solar-mirrored relay station anchored above the ice belt.', alias: 'Helion Array', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'Outer Transit Authority', kind: 'Faction', subtype: 'Orbital Polity', importance: 'major', summary: 'Chartered directorate controlling burn corridors and oxygen tariffs.', alias: 'Transit Authority', fact_predicate: 'status', fact_value: 'active' }
        ]
      },
      fantasy: {
        Character: [
          { canonical_name: 'Seren Valdren', kind: 'Character', subtype: 'Oath-Warden', importance: 'major', summary: 'Borderlands envoy carrying the last uncracked royal charter.', alias: 'Warden Seren', fact_predicate: 'liveness', fact_value: 'alive' },
          { canonical_name: 'Caelum Ashcroft', kind: 'Character', subtype: 'Royal Cartographer', importance: 'major', summary: 'Siege engineer who maps vanished roads across the Sundered March.', alias: 'Ashcroft', fact_predicate: 'liveness', fact_value: 'alive' }
        ],
        Item: [
          { canonical_name: 'Sunstone Ward-Lantern', kind: 'Item', subtype: 'Bound Relic', importance: 'major', summary: 'Bronze lantern whose amber flame dims whenever a sworn oath is broken nearby.', alias: 'Ward-Lantern', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Charter of the Seven Rivers', kind: 'Item', subtype: 'Sovereign Parchment', importance: 'supporting', summary: 'Vellum treaty bound in iron clasps bearing six surviving house seals.', alias: 'River Charter', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Split Wax Signet Ring', kind: 'Object', subtype: 'Heirloom Detail', importance: 'micro', summary: 'Heavy silver thumb-ring nicked along the heron crest.', alias: 'Heron Signet', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Salt-Stained Wayfarer Coin', kind: 'Object', subtype: 'Pocket Coin', importance: 'micro', summary: 'Square iron ferry-coin stamped at the old winter ford.', alias: 'Ferry Coin', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: 'Citadel of Thornveil', kind: 'Place', subtype: 'Fortress Keep', importance: 'major', summary: 'Wind-scoured basalt fortress guarding the high mountain pass.', alias: 'Thornveil Keep', fact_predicate: 'status', fact_value: 'active' },
          { canonical_name: 'The Sunken Map-Hall', kind: 'Place', subtype: 'Sub-Area', importance: 'supporting', summary: 'Vaulted mosaic floor depicting rivers that no longer flow above ground.', alias: 'Map-Hall', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'Order of the Iron Lantern', kind: 'Faction', subtype: 'Sworn Order', importance: 'major', summary: 'Keepers of boundary stones and truce roads between rival realms.', alias: 'Lantern Order', fact_predicate: 'status', fact_value: 'active' }
        ]
      },
      romantasy: {
        Character: [
          { canonical_name: 'Lyra Saint-Clair', kind: 'Character', subtype: 'Lead', importance: 'major', summary: 'Sharp-tongued treaty envoy hiding a family debt behind impeccable poise.', alias: 'Lyra', fact_predicate: 'relationship', fact_value: 'sworn-rivals' },
          { canonical_name: 'Cassian Virel', kind: 'Character', subtype: 'Rival Lead', importance: 'major', summary: 'Reluctant Winter heir whose dry banter masks fierce protective loyalty.', alias: 'Cassian', fact_predicate: 'relationship', fact_value: 'sworn-rivals' }
        ],
        Item: [
          { canonical_name: 'Silver Solstice Oath-Ring', kind: 'Item', subtype: 'Bound Keepsake', importance: 'major', summary: 'Warms against the skin whenever its wearer speaks an half-truth.', alias: 'Solstice Ring', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Object: [
          { canonical_name: 'Pressed White Camellia Ribbon', kind: 'Object', subtype: 'Intimate Keepsake', importance: 'micro', summary: 'Folded silk ribbon tucked inside page 88 of a pocket poetry volume.', alias: 'Camellia Ribbon', fact_predicate: 'status', fact_value: 'intact' },
          { canonical_name: 'Unsealed Midnight Note', kind: 'Object', subtype: 'Letter', importance: 'micro', summary: 'Three lines of slanted fountain-pen ink smelling of rain and bergamot.', alias: 'Midnight Note', fact_predicate: 'status', fact_value: 'intact' }
        ],
        Place: [
          { canonical_name: 'The Glass Winter Conservatory', kind: 'Place', subtype: 'Sanctuary', importance: 'major', summary: 'Frost-rimmed balcony greenhouse above the ballroom.', alias: 'Glass Conservatory', fact_predicate: 'status', fact_value: 'active' }
        ],
        Faction: [
          { canonical_name: 'House Virel of the North', kind: 'Faction', subtype: 'Sovereign Court', importance: 'major', summary: ' austere northern court bound by solstice treaties.', alias: 'House Virel', fact_predicate: 'status', fact_value: 'active' }
        ]
      }
    };

    const defaultPools = {
      Character: [
        { canonical_name: 'Elena Rostova', kind: 'Character', subtype: 'Protagonist', importance: 'major', summary: `Observant restorer of private letters and contested family estates${cleanSeed ? ` tied to ${cleanSeed}` : ''}.`, alias: 'Elena', fact_predicate: 'liveness', fact_value: 'alive' },
        { canonical_name: 'Julian Reyes', kind: 'Character', subtype: 'Counterpart', importance: 'major', summary: `Estranged architect returning home with an unanswered question${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Julian', fact_predicate: 'liveness', fact_value: 'alive' },
        { canonical_name: 'Maren Lindqvist', kind: 'Character', subtype: 'Confidant', importance: 'supporting', summary: `Sharp-eyed bookbinder who remembers every visitor to the square${cleanSeed ? ` — ${cleanSeed}` : ''}.`, alias: 'Maren', fact_predicate: 'liveness', fact_value: 'alive' }
      ],
      Item: [
        { canonical_name: 'Cedar Correspondence Box', kind: 'Item', subtype: 'Personal Belonging', importance: 'major', summary: `Locked travel box holding forty years of unsent postcards${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'The Cedar Box', fact_predicate: 'status', fact_value: 'intact' },
        { canonical_name: 'Leica Rangefinder Camera', kind: 'Item', subtype: 'Key Item', importance: 'supporting', summary: `Brassed 35mm camera still holding an undeveloped roll from October${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'The Rangefinder', fact_predicate: 'status', fact_value: 'intact' }
      ],
      Object: [
        { canonical_name: 'Chipped Porcelain Espresso Cup', kind: 'Object', subtype: 'Everyday Micro-Object', importance: 'micro', summary: `Blue-rimmed cup left on the radiator ledge every Tuesday morning${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Blue Cup', fact_predicate: 'status', fact_value: 'intact' },
        { canonical_name: 'Tarnished Brass Apartment Key', kind: 'Object', subtype: 'Pocket Prop', importance: 'micro', summary: `Tagged with faded masking tape reading "3R — Back Stair"${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: '3R Key', fact_predicate: 'status', fact_value: 'intact' }
      ],
      Place: [
        { canonical_name: 'Apartment 3R on Mercer Street', kind: 'Place', subtype: 'Interior Room', importance: 'major', summary: `Third-floor walk-up with tall rain-streaked windows overlooking the bookshop${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Mercer Flat', fact_predicate: 'status', fact_value: 'active' },
        { canonical_name: 'St. Jude Corner Café', kind: 'Place', subtype: 'Meeting Spot', importance: 'supporting', summary: `Corner booth beneath fogged glass where difficult conversations happen${cleanSeed ? ` — ${cleanSeed}` : ''}.`, alias: 'Corner Café', fact_predicate: 'status', fact_value: 'active' }
      ],
      Faction: [
        { canonical_name: 'The Rostova Household', kind: 'Faction', subtype: 'Family Circle', importance: 'major', summary: `Three generations bound by fierce affection and selective memory${cleanSeed ? ` (${cleanSeed})` : ''}.`, alias: 'Rostova Family', fact_predicate: 'status', fact_value: 'active' }
      ]
    };
    const activePool = arenaPools[arenaKey] || defaultPools;
    const candidates = activePool[wantedKind] || defaultPools[wantedKind];
    const unused = candidates.filter(c => !existingSet.has(c.canonical_name.toLowerCase()));
    const chosen = pick(unused.length ? unused : candidates, v);
    return { ...chosen, summary: chosen.summary.trim() };
  }

  if (scope === 'chapter') {
    const nextNum = chapters.length + 1;
    const place = places[v % Math.max(1, places.length)] || '';
    const ideas = arenaKey === 'childrens'
      ? [
        { title: cleanSeed ? `The Mystery of ${titleCaseSeed(cleanSeed)}` : 'The Map Inside the Biscuit Tin', location: place || 'The Clockwork Treehouse, afternoon' },
        { title: 'Footprints on the Bell-Tower Stairs', location: place || 'Bramblewick Square, dusk' }
      ]
      : arenaKey === 'scifi'
        ? [
          { title: cleanSeed ? `Telemetry from ${titleCaseSeed(cleanSeed)}` : 'Six Minutes Light-Delay', location: place || 'Ring-Deck Four, Shift Two' },
          { title: 'Unscheduled Burn Window', location: place || 'Navigation Bridge' }
        ]
        : [
          { title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Turn` : (nextNum === 1 ? 'What Was Left on the Table' : 'Behind the Closed Door'), location: place || 'Primary Setting, late afternoon' },
          { title: cleanSeed ? `Letters from ${titleCaseSeed(cleanSeed)}` : 'An Unspoken Condition', location: place || 'Quiet Study' },
          { title: cleanSeed ? `Crossing at ${titleCaseSeed(cleanSeed)}` : 'Before the Last Train', location: place || 'Station Concourse, dusk' },
          { title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Reckoning` : 'What Nobody Wrote Down', location: place || 'Inner Courtyard' }
        ];
    return pick(ideas, v + nextNum);
  }

  if (scope === 'beat') {
    const isCultBeat = arenaKey === 'cultivation';
    const rosterChars = (ctxData.roster || []).filter(r => r.kind === 'Character' && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const rosterItems = (ctxData.roster || []).filter(r => (r.kind === 'Item' || r.kind === 'Object') && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const rosterPlaces = (ctxData.roster || []).filter(r => r.kind === 'Place' && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const effChars = rosterChars.length ? rosterChars : chars;
    const effItems = rosterItems.length ? rosterItems : items;
    const effPlaces = rosterPlaces.length ? rosterPlaces : places;

    const lead = effChars[0] || ctxData.chapter?.pov || (isCultBeat ? 'The outer disciple' : arenaKey === 'childrens' ? 'The young hero' : 'The lead character');
    const second = effChars[1] || (isCultBeat ? 'a senior inner disciple' : arenaKey === 'childrens' ? 'a curious friend' : 'a counterpart');
    const relic = effItems[0] || (isCultBeat ? 'the cracked spirit stone' : arenaKey === 'childrens' ? 'the brass pocket compass' : 'the overlooked object');
    const place = effPlaces[0] || ctxData.chapter?.location || (isCultBeat ? 'the Outer Trial Courtyard' : arenaKey === 'childrens' ? 'the treehouse landing' : 'the room');
    const beatCount = (ctxData.beats || []).length;
    const planned = (ctxData.plannedEvents || [])[beatCount];
    if (planned) {
      return {
        title: planned.title || `${lead} — ${planned.event_action || 'Planned turn'}`,
        beat_role: beatCount === 0 ? 'hook' : 'complication',
        causality: beatCount === 0 ? 'OPENING' : 'THEREFORE',
        polarity_shift: planned.plot_movement || 'Equilibrium → New Stakes',
        pov_goal: planned.event_action || `Carry out the planned move at ${planned.location_name || place}.`,
        obstacle: planned.consequence_fact || 'Unexpected friction complicates the move.',
        target_tension: Math.min(10, 5 + (beatCount % 4)),
        characters_text: planned.character_names || effChars.slice(0, 2).join(', ') || lead,
        items_text: planned.object_names || effItems.slice(0, 2).join(', ') || relic,
        detail: `${planned.character_names || lead} (${planned.time_marker || 'scene time'}) at ${planned.location_name || place}: ${planned.event_action}. Plot movement: ${planned.plot_movement || 'advances chapter arc'}.`
      };
    }
    const beats = isCultBeat ? [
      {
        title: cleanSeed ? `${lead} faces ${cleanSeed}` : `${lead} discovers a hidden flaw in ${relic}`,
        beat_role: beatCount === 0 ? 'hook' : 'discovery',
        causality: beatCount === 0 ? 'OPENING' : 'THEREFORE',
        polarity_shift: 'Calm (+) → Rising Pressure (−)',
        pov_goal: `Hold your ground at ${place} without revealing your true foundation.`,
        obstacle: `${relic} reacts unpredictably when tested.`,
        target_tension: Math.min(10, 5 + (beatCount % 4)),
        characters_text: effChars.slice(0, 2).join(', ') || lead,
        items_text: effItems.slice(0, 2).join(', ') || relic,
        detail: `${lead} steps onto ${place} and notices something unusual about ${relic}, pulling eyes from across the courtyard.`
      },
      {
        title: cleanSeed ? `Clash with ${second}` : `${second} forces a public challenge`,
        beat_role: 'confrontation',
        causality: 'BUT',
        polarity_shift: 'Control (+) → Cornered (−)',
        pov_goal: `Deflect ${second}'s provocation without breaking sect rules.`,
        obstacle: `${second} holds higher standing and an unspoken grudge.`,
        target_tension: Math.min(10, 6 + (beatCount % 4)),
        characters_text: effChars.slice(0, 2).join(', ') || `${lead}, ${second}`,
        items_text: effItems.slice(0, 1).join(', '),
        detail: `${second} challenges ${lead} in front of watching elders, turning a quiet test into a public clash of pride and survival.`
      },
      {
        title: cleanSeed ? `Breakthrough: ${cleanSeed}` : 'A desperate gamble turns the tide',
        beat_role: 'reversal',
        causality: 'THEREFORE',
        polarity_shift: 'Cornered (−) → Costly Victory (+)',
        pov_goal: 'Strike cleanly before spiritual pressure collapses.',
        obstacle: 'Using hidden strength leaves a lasting cost or attracts dangerous attention.',
        target_tension: 8,
        characters_text: effChars.slice(0, 2).join(', ') || lead,
        items_text: effItems.slice(0, 2).join(', '),
        detail: `${lead} channels a risky technique at the last breath, shattering ${second}'s advantage while alerting someone far higher in the heavens.`
      }
    ] : [
      {
        title: cleanSeed ? `${lead} uncovers ${cleanSeed}` : `${lead} notices ${relic} inside ${place}`,
        beat_role: beatCount === 0 ? 'hook' : 'discovery',
        causality: beatCount === 0 ? 'OPENING' : 'THEREFORE',
        polarity_shift: 'Calm (+) → Question (−)',
        pov_goal: `Examine ${relic} in ${place} without drawing unwanted eyes.`,
        obstacle: `Someone handled ${relic} recently and left a telling detail.`,
        target_tension: Math.min(10, 5 + (beatCount % 4)),
        characters_text: effChars.slice(0, 2).join(', ') || lead,
        items_text: effItems.slice(0, 2).join(', ') || relic,
        detail: `${lead} spots ${relic} in ${place} (${arenaObj.label}) and realizes a small detail changes everything.`
      },
      {
        title: cleanSeed ? `Exchange with ${second} (${cleanSeed})` : `${second} interrupts with a counter-agenda`,
        beat_role: 'confrontation',
        causality: 'BUT',
        polarity_shift: 'Momentum (+) → Pressure (−)',
        pov_goal: `Find out what ${second} truly knows while protecting ${relic}.`,
        obstacle: `${second} asks the one question ${lead} isn't ready to answer.`,
        target_tension: Math.min(10, 6 + (beatCount % 4)),
        characters_text: effChars.slice(0, 2).join(', ') || `${lead}, ${second}`,
        items_text: effItems.slice(0, 1).join(', '),
        detail: `Every line between ${lead} and ${second} in ${place} carries double meaning around ${relic}.`
      },
      {
        title: cleanSeed ? `Turning point: ${cleanSeed}` : 'An irreversible decision sets up the next chapter',
        beat_role: 'reversal',
        causality: 'THEREFORE',
        polarity_shift: 'Hesitation (−) → Commitment (+)',
        pov_goal: 'Act decisively before the moment closes.',
        obstacle: 'Moving forward creates a clear consequence for the next chapter.',
        target_tension: 8,
        characters_text: effChars.slice(0, 2).join(', ') || lead,
        items_text: effItems.slice(0, 2).join(', '),
        detail: `Pressed for time, ${lead} makes a concrete choice with ${relic} that propels the plot directly into the next chapter.`
      }
    ];
    return pick(beats, v + beatCount);
  }

  if (scope === 'beat_sheet') {
    const isCultSheet = arenaKey === 'cultivation';
    const chNum = ctxData.chapter?.story_position || 1;
    const rosterChars = (ctxData.roster || []).filter(r => r.kind === 'Character' && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const rosterItems = (ctxData.roster || []).filter(r => (r.kind === 'Item' || r.kind === 'Object') && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const rosterPlaces = (ctxData.roster || []).filter(r => r.kind === 'Place' && r.presence_mode !== 'forbidden').map(r => r.canonical_name);
    const effChars = rosterChars.length ? rosterChars : chars;
    const effItems = rosterItems.length ? rosterItems : items;
    const effPlaces = rosterPlaces.length ? rosterPlaces : places;

    if (Array.isArray(ctxData.plannedEvents) && ctxData.plannedEvents.length >= 2) {
      const causalityCycle = ['OPENING', 'THEREFORE', 'BUT', 'THEREFORE', 'BUT', 'THEREFORE'];
      const roleCycle = ['hook', 'discovery', 'confrontation', 'climax', 'reversal', 'resonance'];
      return {
        beats: ctxData.plannedEvents.slice(0, 6).map((ev, idx) => ({
          title: ev.title || `Event ${idx + 1}`,
          beat_role: roleCycle[idx % roleCycle.length],
          causality: idx === 0 ? 'OPENING' : causalityCycle[idx % causalityCycle.length],
          polarity_shift: ev.plot_movement || 'Setup → Shift',
          pov_goal: ev.event_action || 'Advance planned event',
          obstacle: ev.consequence_fact || 'Active scene resistance',
          target_tension: Math.min(10, 4 + idx * 2),
          characters_text: ev.character_names || effChars.slice(0, 2).join(', '),
          items_text: ev.object_names || effItems.slice(0, 2).join(', '),
          detail: `[${ev.time_marker || `Ch ${chNum}`}] At ${ev.location_name || effPlaces[0] || 'scene setting'}: ${ev.event_action}${ev.plot_movement ? ` (${ev.plot_movement})` : ''}.`
        }))
      };
    }

    if (isCultSheet) {
      const lead = effChars[0] || ctxData.chapter?.pov || 'The disciple';
      const rival = effChars[1] || 'a senior rival';
      const relic = effItems[0] || 'spirit stone';
      const place = effPlaces[0] || ctxData.chapter?.location || 'the Outer Peak';
      return {
        beats: [
          {
            title: cleanSeed ? `Opening test: ${titleCaseSeed(cleanSeed)}` : `Morning trial at ${place}`,
            beat_role: 'hook',
            causality: 'OPENING',
            polarity_shift: 'Quiet (+) → Tension (−)',
            pov_goal: `Reach ${place} quietly and survive the initial inspection.`,
            obstacle: `Eyes are already watching for any sign of weakness.`,
            target_tension: 4,
            characters_text: lead,
            items_text: relic,
            detail: `Open with the chill mountain air and footsteps at ${place} as ${lead} prepares for the test.`
          },
          {
            title: `A hidden flaw in the ${relic}`,
            beat_role: 'discovery',
            causality: 'THEREFORE',
            polarity_shift: 'Doubt (−) → Surprise (+)',
            pov_goal: `Sense the true pulse inside the ${relic}.`,
            obstacle: 'The dormant power threatens to expose a suppressed secret.',
            target_tension: 6,
            characters_text: chars.slice(0, 2).join(', ') || lead,
            items_text: relic,
            detail: `When ${lead} touches the ${relic}, an unexpected resonance answers — faint enough to hide, strong enough to change everything.`
          },
          {
            title: `${rival} blocks the path`,
            beat_role: 'confrontation',
            causality: 'BUT',
            polarity_shift: 'Momentum (+) → Cornered (−)',
            pov_goal: 'Keep composure while testing what your rival really wants.',
            obstacle: `${rival} provokes a public clash where backing down means ruin.`,
            target_tension: 8,
            characters_text: `${lead}, ${rival}`,
            items_text: items.slice(0, 2).join(', ') || relic,
            detail: `${rival} steps forward with sharp politeness and a hidden threat, forcing ${lead} to act under watchful eyes.`
          },
          {
            title: 'Gambling everything before the bell tolls',
            beat_role: 'climax',
            causality: 'THEREFORE',
            polarity_shift: 'Cornered (−) → New Stance (+)',
            pov_goal: 'Commit to one decisive move without crossing your power limit.',
            obstacle: 'Victory brings attention from higher realms.',
            target_tension: 9,
            characters_text: chars.slice(0, 2).join(', ') || lead,
            items_text: relic,
            detail: `${lead} accepts the cost and turns ${rival}'s pressure back on them, setting up a dangerous new trial in Chapter ${chNum + 1}.`
          }
        ]
      };
    }

    const lead = chars[0] || ctxData.chapter?.pov || 'The lead character';
    const second = chars[1] || 'a rival';
    const relic = items[0] || (ctxData.blueprint?.protected_motifs || '').split(',')[0]?.trim() || 'key clue';
    const place = places[0] || ctxData.chapter?.location || 'the meeting hall';
    return {
      beats: [
        {
          title: cleanSeed ? `Opening: ${titleCaseSeed(cleanSeed)}` : `Arrival at ${place} and an unexpected sign`,
          beat_role: 'hook',
          causality: 'OPENING',
          polarity_shift: 'Calm (+) → Unease (−)',
          pov_goal: `Enter ${place} and check on ${relic} quietly.`,
          obstacle: `Something is out of place before ${lead} even crosses the threshold.`,
          target_tension: 4,
          characters_text: lead,
          items_text: relic,
          detail: `Ground the opening in sensory details inside ${place} as ${lead} spots the first sign of trouble.`
        },
        {
          title: `Uncovering what was hidden in ${relic}`,
          beat_role: 'discovery',
          causality: 'THEREFORE',
          polarity_shift: 'Doubt (−) → Partial Truth (+)',
          pov_goal: `Connect ${relic} to what happened earlier.`,
          obstacle: 'The truth points directly at someone close.',
          target_tension: 6,
          characters_text: chars.slice(0, 2).join(', ') || lead,
          items_text: relic,
          detail: `Looking closer at ${relic}, ${lead} uncovers a detail${cleanSeed ? ` tied to ${cleanSeed}` : ''} that changes the stakes.`
        },
        {
          title: `${second} forces a confrontation`,
          beat_role: 'confrontation',
          causality: 'BUT',
          polarity_shift: 'Advantage (+) → Cornered (−)',
          pov_goal: `Hold onto leverage while hiding what you just learned.`,
          obstacle: `${second} arrives with a conflicting agenda and sharper questions.`,
          target_tension: 8,
          characters_text: `${lead}, ${second}`,
          items_text: items.slice(0, 2).join(', ') || relic,
          detail: `${second} challenges ${lead} directly, sparking a tense conversation where neither reveals the full truth.`
        },
        {
          title: 'A choice that changes everything',
          beat_role: 'climax',
          causality: 'THEREFORE',
          polarity_shift: 'Cornered (−) → Resolve (+)',
          pov_goal: 'Make an irreversible decision before the window closes.',
          obstacle: 'The choice carries real consequences into the next chapter.',
          target_tension: 9,
          characters_text: chars.slice(0, 2).join(', ') || lead,
          items_text: relic,
          detail: `Under pressure from ${second}, ${lead} commits to a bold move that closes the scene and opens Chapter ${chNum + 1}.`
        }
      ]
    };
  }

  if (scope === 'arc') {
    const curMaxCh = Math.max(1, chapters.length);
    const intro = curMaxCh;
    const unlock = curMaxCh + 4;
    const relic = items[0] || 'missing charter';
    const arcs = [
      {
        title: cleanSeed ? `The ${titleCaseSeed(cleanSeed)} Conspiracy` : `Provenance of the ${relic}`,
        introduced_at: intro,
        payoff_unlock_at: unlock,
        forbidden_terms: 'confessed everything, forged the charter, true culprit revealed'
      },
      {
        title: cleanSeed ? `Secret of ${titleCaseSeed(cleanSeed)}` : 'The Vanished Expedition',
        introduced_at: intro,
        payoff_unlock_at: unlock + 1,
        forbidden_terms: 'survived the wreck, returned from the north, expedition found alive'
      }
    ];
    return pick(arcs, v);
  }

  if (scope === 'rule') {
    return synthesizeGuidedRule(cleanSeed, v, ctxData);
  }

  if (scope === 'direction' || scope === 'scene_loom') {
    const chTitle = ctxData.chapter?.title || 'Chapter 1';
    const chLoc = ctxData.chapter?.location || places[0] || 'the primary setting';
    const lead = chars[0] || ctxData.chapter?.pov || 'the POV lead';
    const second = chars[1] || 'an opposing voice';
    const motifs = (ctxData.blueprint?.protected_motifs || '').split(',').map(s => s.trim()).filter(Boolean);
    const anchors = [...chars.slice(0, 2), ...items.slice(0, 2), ...places.slice(0, 1)];
    const plans = [
      {
        arc_shape: 'Calm → Forensic Discovery → Fracture',
        opening_hook: 'Tactile object & sensory action in media res',
        pov_objective: `${lead} seeks concrete verification inside ${chLoc} without tipping off observers.`,
        opposition: `Subtle evidence of prior tampering and ${second}'s guarded interference.`,
        value_shift: 'Assumed Safety (+) → Sharp Suspicion (−)',
        subtext_engine: 'Characters speak politely about procedure while testing who altered the record.',
        closing_cadence: 'Quiet, undeniable physical revelation that forces the next chapter’s move',
        sensory_focus: motifs.slice(0, 3).join(', ') || 'Filtered light, tactile surfaces, measured silence',
        anchored_entities: anchors,
        prompt: `Open "${chTitle}" in ${chLoc} through tactile physical detail${cleanSeed ? ` (${cleanSeed})` : ''}. Drive ${lead}'s scene goal against understated resistance from ${second}, keep dialogue taut with unspoken subtext, honor every active world-state constraint, and close on a concrete discovery rather than summary.`
      },
      {
        arc_shape: 'Pressure → TacticalBargain → Reversal'.replace('TacticalBargain', 'Tactical Bargain'),
        opening_hook: 'Charged mid-exchange line of dialogue',
        pov_objective: `${lead} must secure leverage or safe passage before the window in ${chLoc} closes.`,
        opposition: `Time pressure, world-rule costs, and ${second}'s competing demand.`,
        value_shift: 'Stalemate (0) → Costly Commitment (+)',
        subtext_engine: 'Every concession hides a second motive; small physical gestures betray true stakes.',
        closing_cadence: 'Hard threshold turn — a door unsealed or oath spoken that cannot be undone',
        sensory_focus: motifs.slice(0, 3).join(', ') || 'Room acoustics, temperature shift, weight of held objects',
        anchored_entities: anchors,
        prompt: `Stage "${chTitle}" in ${chLoc} as an escalating negotiation${cleanSeed ? ` focused on ${cleanSeed}` : ''}. Ground every beat in spatial choreography, enforce Blueprint pacing and banned-phrase discipline, and land on an irreversible closing turn.`
      },
      {
        arc_shape: 'Dread → Threshold Crossing → Crucible',
        opening_hook: 'Atmospheric omen & environmental anomaly',
        pov_objective: `${lead} crosses into restricted ground in ${chLoc} to salvage what was lost.`,
        opposition: `Active continuity hazards and the toll of "${ctxData.blueprint?.world_cost_rule || 'the world’s core law'}".`,
        value_shift: 'Restraint (+) → Irreversible Exposure (−)',
        subtext_engine: 'Internal restraint vs. mounting sensory pressure; minimal wasted words.',
        closing_cadence: 'Cliffhanger interruption at the moment of proof',
        sensory_focus: motifs.slice(0, 3).join(', ') || 'Shadows, breath, distant resonance, cold metal',
        anchored_entities: anchors,
        prompt: `Build "${chTitle}" in ${chLoc} with slow-ratcheting tension${cleanSeed ? ` emphasizing ${cleanSeed}` : ''}. Let the environment press against ${lead}'s objective, weave protected motifs naturally, and cut at peak consequence.`
      }
    ];
    return pick(plans, v);
  }

  if (scope === 'lesson_node') {
    const seq = (ctxData.nodes || []).length + 1;
    const lessons = [
      {
        title: cleanSeed ? `${titleCaseSeed(cleanSeed)} — Core Models` : `Unit ${seq}: Equivalent Representations`,
        objective: cleanSeed ? `Model and verify ${cleanSeed} using visual and symbolic steps.` : 'Represent equivalent quantities using visual partitions and symbolic notation.',
        grade_band: ctxData.nodes?.[0]?.grade_band || 'Grade 4'
      },
      {
        title: cleanSeed ? `Applying ${titleCaseSeed(cleanSeed)}` : `Unit ${seq}: Comparing & Ordering Quantities`,
        objective: 'Justify comparisons using common benchmarks and structured reasoning.',
        grade_band: ctxData.nodes?.[0]?.grade_band || 'Grade 4'
      }
    ];
    return pick(lessons, v + seq);
  }

  if (scope === 'lesson_body') {
    const nodeTitle = ctxData.node?.title || 'Concept Lesson';
    const prereqNames = (ctxData.prereqs || []).map(p => p.title).join(', ');
    return {
      objective: ctxData.node?.objective || `Build conceptual fluency in ${nodeTitle}.`,
      lesson_body: [
        `1. Warm-Up & Connection${prereqNames ? ` (Building on: ${prereqNames})` : ''}`,
        `Begin with a concrete visual example that activates prior intuition${cleanSeed ? ` around ${cleanSeed}` : ''}. Ask learners to predict the relationship before introducing formal notation.`,
        '',
        `2. Guided Exploration: ${nodeTitle}`,
        'Walk through two contrasting worked examples step-by-step, highlighting why each invariant holds and calling out the most common misconception explicitly.',
        '',
        '3. Independent Check for Understanding',
        'Have learners solve a structured problem, explain their reasoning in one clear sentence, and verify their numerical answer against an independent representation.'
      ].join('\n')
    };
  }

  if (scope === 'entity_pack') {
    const e1 = localIdeate({ scope: 'entity', seed, variant: v, ctxData: { ...ctxData, kind: 'Character' } });
    const e2 = localIdeate({ scope: 'entity', seed, variant: v + 1, ctxData: { ...ctxData, kind: 'Item' } });
    const e3 = localIdeate({ scope: 'entity', seed, variant: v + 2, ctxData: { ...ctxData, kind: 'Place' } });
    return { entities: [e1, e2, e3] };
  }

  if (scope === 'entity_fact') {
    const ent = ctxData.targetEntity || { kind: 'Item', canonical_name: 'The Relic' };
    const nextCh = Math.max(2, chapters.length);
    if (ent.kind === 'Character') {
      const transitions = [
        { predicate: 'location', object_value: places[0] || 'Inner Vault', valid_from: nextCh, reason: cleanSeed || `${ent.canonical_name} relocates under cover of dusk.` },
        { predicate: 'allegiance', object_value: 'Independent Inquiry', valid_from: nextCh, reason: cleanSeed || `${ent.canonical_name} breaks ranks after uncovering altered testimony.` },
        { predicate: 'status', object_value: 'compromised', valid_from: nextCh, reason: cleanSeed || `${ent.canonical_name}'s clearance is revoked on-page.` }
      ];
      return pick(transitions, v);
    }
    const itemTransitions = [
      { predicate: 'status', object_value: 'sealed', valid_from: nextCh, reason: cleanSeed || `${ent.canonical_name} is locked under warded seal.` },
      { predicate: 'owner', object_value: chars[0] || 'Custodian', valid_from: nextCh, reason: cleanSeed || `Custody of ${ent.canonical_name} transfers during the exchange.` },
      { predicate: 'status', object_value: 'cracked', valid_from: nextCh, reason: cleanSeed || `${ent.canonical_name} suffers structural stress during use.` }
    ];
    return pick(itemTransitions, v);
  }

  if (scope === 'chapter_slate') {
    const basePos = chapters.length + 1;
    const lead = chars[0] || ctxData.blueprint?.pov || 'Lead';
    const p1 = places[0] || 'Outer Threshold';
    const p2 = places[1] || 'Archive Sub-Vault';
    const p3 = places[0] || 'Convocation Hall';
    const goalW = ctxData.blueprint?.target_chapter_words || 1500;
    return {
      chapters: [
        { story_position: basePos, title: cleanSeed ? `I · ${titleCaseSeed(cleanSeed)} Anomaly` : 'The Discrepancy in the Margin', location: p1, pov: lead, target_words: goalW },
        { story_position: basePos + 1, title: cleanSeed ? `II · Pressure at ${p2}` : 'Counter-Testimony Under Seal', location: p2, pov: lead, target_words: goalW },
        { story_position: basePos + 2, title: cleanSeed ? `III · Reckoning of ${titleCaseSeed(cleanSeed)}` : 'What Cannot Be Unwritten', location: p3, pov: lead, target_words: goalW }
      ]
    };
  }

  if (scope === 'source') {
    const lead = chars[0] || 'Archivist';
    const relic = items[0] || 'Brass Astrolabe';
    const place = places[0] || 'North Quay';
    const docs = [
      {
        title: cleanSeed ? `Folio Dossier: ${titleCaseSeed(cleanSeed)}` : `Custodial Memorandum on the ${relic}`,
        kind: 'Epigraph / Document',
        locator: `Folio ${12 + v} · Restricted Stack`,
        excerpt: `Be it recorded at ${place} that ${lead} inspected the ${relic} prior to the third bell. Any subsequent entry claiming the seal remained unbroken after midnight is an interpolation.`
      },
      {
        title: cleanSeed ? `Intercepted Dispatch — ${titleCaseSeed(cleanSeed)}` : `Harbour Master's Tide & Clearance Log`,
        kind: 'Canon text',
        locator: `Register IV, Leaf ${4 + v}`,
        excerpt: `Floodgate clearance suspended at 20:40. No vessel departed ${place} after the bar dropped; the manifest bearing ${lead}'s countersignature was filed retroactively.`
      },
      {
        title: cleanSeed ? `Field Notes: ${titleCaseSeed(cleanSeed)}` : `Marginalia from the Second Survey`,
        kind: 'Research note',
        locator: `Survey Notebook B · Page ${19 + v}`,
        excerpt: `When the ${relic} is exposed to salt dampness inside ${place}, the inner vernier drifts by two degrees — enough to betray anyone quoting uncalibrated bearings.`
      }
    ];
    return pick(docs, v);
  }

  if (scope === 'syllabus_suite') {
    const grade = ctxData.nodes?.[0]?.grade_band || 'Grade 10';
    const topic = cleanSeed ? titleCaseSeed(cleanSeed) : (projectTitle || 'Quantitative Reasoning');
    return {
      nodes: [
        { title: `${topic}: Core Invariants & Definitions`, objective: `Define foundational quantities and invariants for ${topic.toLowerCase()} using concrete models.`, grade_band: grade },
        { title: `${topic}: Multi-Step Transformations`, objective: `Derive and verify two-step symbolic transformations building on foundational invariants.`, grade_band: grade },
        { title: `${topic}: Applied Synthesis & Proof`, objective: `Solve contextual multi-constraint problems and justify each step against unit invariants.`, grade_band: grade }
      ]
    };
  }

  if (scope === 'assessment') {
    const nodeTitle = ctxData.node?.title || projectTitle || 'Proportional Rate';
    const bank = [
      {
        prompt: `In ${nodeTitle}${cleanSeed ? ` (${cleanSeed})` : ''}, an apparatus completes 3 cycles of 18 units each, minus a 6-unit calibration offset. Compute the net output.`,
        expression: '(3 * 18) - 6',
        answer_key: '48',
        a11y_alt: 'Three multiplied by eighteen, quantity minus six, equals forty-eight.'
      },
      {
        prompt: `For ${nodeTitle}${cleanSeed ? ` (${cleanSeed})` : ''}, combine two parallel intervals of 24 and 36 units, then divide equally across 5 stages.`,
        expression: '(24 + 36) / 5',
        answer_key: '12',
        a11y_alt: 'Quantity twenty-four plus thirty-six divided by five equals twelve.'
      },
      {
        prompt: `Verify the conservation balance in ${nodeTitle}${cleanSeed ? ` (${cleanSeed})` : ''}: 4 batches of 15 units augmented by 20 reserve units, divided by 2.`,
        expression: '((4 * 15) + 20) / 2',
        answer_key: '40',
        a11y_alt: 'Four times fifteen plus twenty, all divided by two, equals forty.'
      }
    ];
    return pick(bank, v);
  }

  if (scope === 'copilot') {
    const page = ctxData.page || 'manuscript';
    if (ctxData.domain === 'curriculum') {
      const unitIdea = localIdeate({ scope: 'lesson_node', seed, variant: v, ctxData });
      return {
        headline: `Curriculum Architecture · ${projectTitle}`,
        rationale: `Synthesized a prerequisite-aligned unit and verified assessment ready to insert into your syllabus.`,
        action_type: 'create_lesson_node',
        payload: unitIdea
      };
    }
    if (page.includes('lore') || page.includes('entity')) {
      const pack = localIdeate({ scope: 'entity_pack', seed, variant: v, ctxData });
      return {
        headline: `Codex Ensemble for "${projectTitle}"`,
        rationale: `Designed 3 interconnected entries (Character, Relic, and Locale) with initial bitemporal (V, S) facts.`,
        action_type: 'create_entity_pack',
        payload: pack
      };
    }
    if (page.includes('rules')) {
      const ruleIdea = localIdeate({ scope: 'rule', seed, variant: v, ctxData });
      return {
        headline: `Structured Continuity Law: ${ruleIdea.name}`,
        rationale: `Compiled "${ruleIdea.rule_mode}" gate aligned to your World Codex predicates.`,
        action_type: 'create_rule',
        payload: ruleIdea
      };
    }
    if (page.includes('sources')) {
      const srcIdea = localIdeate({ scope: 'source', seed, variant: v, ctxData });
      return {
        headline: `In-World Archival Dossier: ${srcIdea.title}`,
        rationale: `Prepared an FTS5-indexable primary source wrapped in executable: false isolation.`,
        action_type: 'create_source',
        payload: srcIdea
      };
    }
    if (page.includes('folio')) {
      const slate = localIdeate({ scope: 'chapter_slate', seed, variant: v, ctxData });
      return {
        headline: `3-Chapter Narrative Slate`,
        rationale: `Mapped 3 escalating chapters advancing "${projectTitle}" from Chapter ${chapters.length + 1}.`,
        action_type: 'create_chapter_slate',
        payload: slate
      };
    }
    const sheet = localIdeate({ scope: 'beat_sheet', seed, variant: v, ctxData });
    return {
      headline: `4-Beat Causal Sequence (${ctxData.chapter?.title || 'Active Chapter'})`,
      rationale: `Engineered an OPENING → THEREFORE → BUT → CLIMAX sequence anchored to your active Codex entities.`,
      action_type: 'apply_beat_sheet',
      payload: sheet
    };
  }

  return {};
}

function sanitizeFields(scope, rawObj, fallback, ctxData = {}) {
  const out = { ...fallback };
  if (!rawObj || typeof rawObj !== 'object') return out;
  const str = (k, max = 500) => (typeof rawObj[k] === 'string' && rawObj[k].trim() ? rawObj[k].trim().slice(0, max) : out[k]);
  const enumVal = (k, allowed) => (allowed.includes(rawObj[k]) ? rawObj[k] : out[k]);
  const numClamp = (k, min, max) => {
    const n = Number(rawObj[k]);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : out[k];
  };

  if (scope === 'setup') {
    out.title = str('title', 100);
    out.subtitle = str('subtitle', 120);
    out.domain = ctxData.explicitDomain ? ctxData.domain : enumVal('domain', ['narrative', 'curriculum']);
    out.firstRule = str('firstRule', 500);
    const targetCount = Math.max(0, Math.min(8, toInt(ctxData.ruleCount, 2)));
    if (targetCount === 0) {
      out.extraRules = [];
    } else {
      const fallbackExtras = Array.isArray(fallback.extraRules) ? fallback.extraRules : [];
      const sanitizedLlm = Array.isArray(rawObj.extraRules)
        ? rawObj.extraRules.map((r, idx) => {
          const fb = fallbackExtras[idx] || {};
          const prefMode = VALID_RULE_MODES.includes(ctxData.openRules?.[idx]?.mode)
            ? ctxData.openRules[idx].mode
            : (VALID_RULE_MODES.includes(r?.rule_mode) ? r.rule_mode : (fb.rule_mode || 'world_invariant'));
          const cfg = buildCustomRuleConfig({
            rule_mode: prefMode,
            forbidden_phrase: typeof r?.forbidden_phrase === 'string' ? r.forbidden_phrase : fb.forbidden_phrase,
            target_predicate: typeof r?.target_predicate === 'string' ? r.target_predicate : fb.target_predicate,
            blocked_values: typeof r?.blocked_values === 'string' ? r.blocked_values : fb.blocked_values,
            tier_order: typeof r?.tier_order === 'string' ? r.tier_order : fb.tier_order,
            trigger_verbs: typeof r?.trigger_verbs === 'string' ? r.trigger_verbs : fb.trigger_verbs,
            unlock_chapter: r?.unlock_chapter ?? fb.unlock_chapter
          });
          return {
            name: typeof r?.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : (fb.name || ''),
            rule_mode: cfg.rule_mode,
            severity: ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(r?.severity) ? r.severity : (fb.severity || 'REVIEW'),
            forbidden_phrase: cfg.forbidden_phrase || '',
            target_predicate: cfg.target_predicate || 'status',
            blocked_values: cfg.blocked_values || '',
            tier_order: cfg.tier_order || '',
            trigger_verbs: cfg.trigger_verbs || '',
            unlock_chapter: cfg.unlock_chapter || 5,
            description: typeof r?.description === 'string' && r.description.trim() ? r.description.trim().slice(0, 220) : (fb.description || '')
          };
        }).filter(r => r.name || r.description)
        : [];

      const merged = sanitizedLlm.slice(0, targetCount);
      const seen = new Set(merged.map(r => r.name.toLowerCase()));
      for (const fb of fallbackExtras) {
        if (merged.length >= targetCount) break;
        if (!seen.has(String(fb.name || '').toLowerCase())) {
          merged.push(fb);
          seen.add(String(fb.name || '').toLowerCase());
        }
      }
      while (merged.length < targetCount && fallbackExtras.length) {
        const base = fallbackExtras[merged.length % fallbackExtras.length];
        merged.push({ ...base, name: `${base.name} #${merged.length + 1}` });
      }
      out.extraRules = merged;
    }
  } else if (scope === 'blueprint') {
    out.genre = str('genre', 80);
    if (typeof rawObj.arena_key === 'string' && rawObj.arena_key.trim()) {
      out.arena_key = resolveArenaKey(out.genre, ctxData.domain, rawObj.arena_key.trim());
    }
    const allowedAudiences = [
      ...AUDIENCE_SPECTRUM.map(a => a.key),
      'Adult', 'Young Adult', 'Middle Grade', 'Academic / General', 'New Adult', 'All Ages'
    ];
    out.audience = enumVal('audience', allowedAudiences);
    out.pov = enumVal('pov', ['Close Third', 'First Person', 'Omniscient', 'Multiple POV']);
    out.tense = enumVal('tense', ['Past', 'Present']);
    out.tone = str('tone', 140);
    out.cadence = enumVal('cadence', ['measured_literary', 'clipped_kinetic', 'lush_baroque', 'clinical_forensic', 'mythic_chant']);
    out.dialogue_mode = enumVal('dialogue_mode', ['razor_subtext', 'courtly_diplomatic', 'banter_charged', 'direct_tactical']);
    out.conflict_engine = str('conflict_engine', 260);
    out.world_cost_rule = str('world_cost_rule', 260);
    out.thematic_question = str('thematic_question', 220);
    out.sensory_palette = str('sensory_palette', 220);
    out.ending_horizon = str('ending_horizon', 240);
    out.premise = str('premise', 600);
    out.mix_action = numClamp('mix_action', 5, 70);
    out.mix_dialogue = numClamp('mix_dialogue', 5, 70);
    out.mix_description = numClamp('mix_description', 5, 70);
    out.mix_interiority = numClamp('mix_interiority', 5, 70);
    out.protected_motifs = str('protected_motifs', 180);
    out.banned_phrases = str('banned_phrases', 220);
  } else if (scope === 'entity') {
    out.kind = enumVal('kind', ['Character', 'Item', 'Object', 'Place', 'Faction']);
    out.canonical_name = str('canonical_name', 80);
    out.subtype = str('subtype', 60) || out.subtype || '';
    out.importance = enumVal('importance', ['major', 'supporting', 'minor', 'micro']) || 'supporting';
    out.summary = str('summary', 240);
    out.alias = str('alias', 60);
    out.fact_predicate = enumVal('fact_predicate', ['liveness', 'cultivation_realm', 'level_class', 'allegiance', 'relationship', 'status', 'location', 'owner', 'alibi', 'clearance', 'sanity']);
    out.fact_value = str('fact_value', 60);
  } else if (scope === 'chapter') {
    out.title = str('title', 100);
    out.location = str('location', 100);
  } else if (scope === 'beat') {
    out.title = str('title', 120);
    out.beat_role = enumVal('beat_role', ['hook', 'complication', 'discovery', 'confrontation', 'reversal', 'climax', 'resonance']);
    out.causality = enumVal('causality', ['OPENING', 'THEREFORE', 'BUT', 'MEANWHILE']);
    out.polarity_shift = str('polarity_shift', 90);
    out.pov_goal = str('pov_goal', 180);
    out.obstacle = str('obstacle', 180);
    out.target_tension = numClamp('target_tension', 1, 10);
    out.characters_text = str('characters_text', 140);
    out.items_text = str('items_text', 140);
    out.detail = str('detail', 400);
  } else if (scope === 'beat_sheet') {
    if (Array.isArray(rawObj.beats) && rawObj.beats.length >= 2) {
      out.beats = rawObj.beats.slice(0, 6).map((b, idx) => {
        const fb = fallback.beats?.[idx] || fallback.beats?.[0] || {};
        return {
          title: typeof b?.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 120) : (fb.title || `Beat ${idx + 1}`),
          beat_role: ['hook', 'complication', 'discovery', 'confrontation', 'reversal', 'climax', 'resonance'].includes(b?.beat_role) ? b.beat_role : (fb.beat_role || 'complication'),
          causality: ['OPENING', 'THEREFORE', 'BUT', 'MEANWHILE'].includes(b?.causality) ? b.causality : (idx === 0 ? 'OPENING' : fb.causality || 'THEREFORE'),
          polarity_shift: typeof b?.polarity_shift === 'string' && b.polarity_shift.trim() ? b.polarity_shift.trim().slice(0, 90) : (fb.polarity_shift || ''),
          pov_goal: typeof b?.pov_goal === 'string' && b.pov_goal.trim() ? b.pov_goal.trim().slice(0, 180) : (fb.pov_goal || ''),
          obstacle: typeof b?.obstacle === 'string' && b.obstacle.trim() ? b.obstacle.trim().slice(0, 180) : (fb.obstacle || ''),
          target_tension: Number.isFinite(Number(b?.target_tension)) ? Math.min(10, Math.max(1, Math.round(Number(b.target_tension)))) : (fb.target_tension || 5),
          characters_text: typeof b?.characters_text === 'string' ? b.characters_text.slice(0, 140) : (fb.characters_text || ''),
          items_text: typeof b?.items_text === 'string' ? b.items_text.slice(0, 140) : (fb.items_text || ''),
          detail: typeof b?.detail === 'string' && b.detail.trim() ? b.detail.trim().slice(0, 400) : (fb.detail || '')
        };
      });
    }
  } else if (scope === 'direction' || scope === 'scene_loom') {
    out.arc_shape = str('arc_shape', 100);
    out.opening_hook = str('opening_hook', 120);
    out.pov_objective = str('pov_objective', 220);
    out.opposition = str('opposition', 220);
    out.value_shift = str('value_shift', 100);
    out.subtext_engine = str('subtext_engine', 220);
    out.closing_cadence = str('closing_cadence', 140);
    out.sensory_focus = str('sensory_focus', 180);
    if (Array.isArray(rawObj.anchored_entities)) {
      out.anchored_entities = rawObj.anchored_entities.map(x => String(x || '').trim()).filter(Boolean).slice(0, 8);
    }
    out.prompt = str('prompt', 700);
  } else if (scope === 'arc') {
    out.title = str('title', 100);
    out.introduced_at = numClamp('introduced_at', 1, 500);
    out.payoff_unlock_at = Math.max(out.introduced_at + 1, numClamp('payoff_unlock_at', 2, 500));
    out.forbidden_terms = str('forbidden_terms', 200);
  } else if (scope === 'rule') {
    out.name = str('name', 90);
    out.rule_mode = enumVal('rule_mode', VALID_RULE_MODES);
    out.severity = enumVal('severity', ['BLOCKING', 'REVIEW', 'ADVISORY']);
    out.forbidden_phrase = str('forbidden_phrase', 140);
    const cfg = buildCustomRuleConfig({
      rule_mode: out.rule_mode,
      target_predicate: typeof rawObj.target_predicate === 'string' && rawObj.target_predicate.trim() ? rawObj.target_predicate : out.target_predicate
    });
    out.target_predicate = cfg.target_predicate || 'status';
    out.blocked_values = str('blocked_values', 140);
    out.tier_order = str('tier_order', 160);
    out.trigger_verbs = str('trigger_verbs', 140);
    out.unlock_chapter = numClamp('unlock_chapter', 2, 500);
    out.description = str('description', 220);
  } else if (scope === 'direction') {
    out.prompt = str('prompt', 600);
  } else if (scope === 'lesson_node') {
    out.title = str('title', 100);
    out.objective = str('objective', 220);
    out.grade_band = str('grade_band', 40);
  } else if (scope === 'lesson_body') {
    out.objective = str('objective', 220);
    out.lesson_body = str('lesson_body', 2400);
  } else if (scope === 'entity_pack') {
    if (Array.isArray(rawObj.entities) && rawObj.entities.length >= 1) {
      out.entities = rawObj.entities.slice(0, 4).map((e, idx) => {
        const fb = fallback.entities?.[idx] || fallback.entities?.[0] || {};
        return sanitizeFields('entity', e, fb, ctxData);
      });
    }
  } else if (scope === 'entity_fact') {
    out.predicate = str('predicate', 60);
    out.object_value = str('object_value', 80);
    out.valid_from = numClamp('valid_from', 1, 500);
    out.reason = str('reason', 220);
  } else if (scope === 'chapter_slate') {
    if (Array.isArray(rawObj.chapters) && rawObj.chapters.length >= 1) {
      const basePos = (ctxData.chapters || []).length + 1;
      out.chapters = rawObj.chapters.slice(0, 4).map((c, idx) => {
        const fb = fallback.chapters?.[idx] || fallback.chapters?.[0] || {};
        return {
          story_position: basePos + idx,
          title: typeof c?.title === 'string' && c.title.trim() ? c.title.trim().slice(0, 100) : fb.title,
          location: typeof c?.location === 'string' && c.location.trim() ? c.location.trim().slice(0, 100) : fb.location,
          pov: typeof c?.pov === 'string' && c.pov.trim() ? c.pov.trim().slice(0, 60) : fb.pov,
          target_words: Number.isFinite(Number(c?.target_words)) ? Math.max(200, Math.min(10000, Math.round(Number(c.target_words)))) : fb.target_words
        };
      });
    }
  } else if (scope === 'source') {
    out.title = str('title', 120);
    out.kind = enumVal('kind', ['Research note', 'Canon text', 'Epigraph / Document', 'External clipping']);
    out.locator = str('locator', 80);
    out.excerpt = str('excerpt', 900);
  } else if (scope === 'syllabus_suite') {
    if (Array.isArray(rawObj.nodes) && rawObj.nodes.length >= 2) {
      out.nodes = rawObj.nodes.slice(0, 4).map((n, idx) => {
        const fb = fallback.nodes?.[idx] || fallback.nodes?.[0] || {};
        return sanitizeFields('lesson_node', n, fb, ctxData);
      });
    }
  } else if (scope === 'assessment') {
    out.prompt = str('prompt', 360);
    out.a11y_alt = str('a11y_alt', 240);
    const candExpr = typeof rawObj.expression === 'string' ? rawObj.expression.trim() : '';
    const check = candExpr ? evaluateSafeMath(candExpr) : { ok: false };
    if (check.ok) {
      out.expression = candExpr;
      out.answer_key = String(check.value);
    }
  } else if (scope === 'copilot') {
    out.headline = str('headline', 140);
    out.rationale = str('rationale', 320);
  }
  return out;
}

function buildIdeationPrompts(scope, seed, ctxData) {
  const project = ctxData.project;
  const bp = ctxData.blueprint;
  const entities = (ctxData.entities || []).slice(0, 12);
  const chapters = (ctxData.chapters || []).slice(-6);
  const beats = ctxData.beats || [];
  const nodes = ctxData.nodes || [];

  const contextLines = [];
  if (scope === 'setup') {
    contextLines.push(ctxData.domain === 'curriculum'
      ? 'Workspace type is FIXED to "curriculum" (a structured course/syllabus with lessons and assessments). Set "domain": "curriculum".'
      : 'Workspace type is FIXED to "narrative" (a fiction book, novel, or story world—NEVER a course or curriculum). Set "domain": "narrative" and write a novel/series subtitle.');
    const seedStr = String(seed || '');
    if (/\b(xianxia|xuanhuan|cultivation|wuxia)\b/i.test(seedStr)) {
      contextLines.push('Genre focus: Authentic Xianxia / Xuanhuan / Wuxia / Cultivation fiction (cultivation realms, Qi, Dao, sects, spirit artifacts, heavenly tribulations, meridian progression).');
    } else if (/\b(litrpg|system|gamelit|isekai|portal)\b/i.test(seedStr)) {
      contextLines.push('Genre focus: Authentic LitRPG / System / Isekai progression fiction (levels, classes, skills, dungeons, guilds, mana/cooldown laws).');
    } else if (/\b(sci-fi|scifi|space|cyberpunk|orbital)\b/i.test(seedStr)) {
      contextLines.push('Genre focus: Grounded Science Fiction / Space Opera / Cyberpunk (starships, orbital physics, AI cores, EVA/hull integrity, factions).');
    } else if (/\b(romantasy|romance)\b/i.test(seedStr)) {
      contextLines.push('Genre focus: High-craft Romantasy / Romance (slow-burn relationship arcs, court oaths, political peril, emotional continuity).');
    } else if (/\b(horror|gothic|mystery|noir|detective)\b/i.test(seedStr)) {
      contextLines.push('Genre focus: Taut Mystery / Noir / Gothic Horror (fair-play clues, witness alibis, containment rules, escalating dread).');
    }
    if (ctxData.currentTitle) {
      contextLines.push(`Current working title: "${ctxData.currentTitle}"${ctxData.currentSubtitle ? ` (${ctxData.currentSubtitle})` : ''}. Align rules tightly to this work.`);
    }
    const reqRules = Math.max(0, Math.min(8, toInt(ctxData.ruleCount, 2)));
    contextLines.push(`Continuity Rule Engineering: "firstRule" MUST be a concrete continuity invariant sentence (NEVER plot synopsis). Return EXACTLY ${reqRules} item(s) in "extraRules" corresponding to the ${reqRules} open rule tab(s).`);
    if (reqRules > 0 && Array.isArray(ctxData.openRules) && ctxData.openRules.length) {
      const tabSpec = ctxData.openRules.slice(0, reqRules).map((r, idx) => `Tab ${idx + 1}: rule_mode="${VALID_RULE_MODES.includes(r?.mode) ? r.mode : 'any'}"`).join(', ');
      contextLines.push(`Open Rule Tab Preferences: ${tabSpec}. Allowed rule_mode values: world_invariant, state_gate, progression_cap, chapter_lock, lexical_guard.`);
    }
  }
  if (scope === 'rule') {
    if (ctxData.currentTitle && !project) {
      contextLines.push(`Workspace in setup: "${ctxData.currentTitle}" (${ctxData.domain})${ctxData.genreHint ? ` — Genre/Seed: ${ctxData.genreHint}` : ''}`);
    }
    if (ctxData.draftRule && (ctxData.draftRule.name || ctxData.draftRule.description)) {
      contextLines.push(`Author's manual draft to refine/complete: Name="${ctxData.draftRule.name || ''}", Mode="${ctxData.draftRule.rule_mode || ''}", Notes="${ctxData.draftRule.description || ''}". Respect the author's intent and engineer complete structured parameters.`);
    }
  }
  if (project) contextLines.push(`Workspace: "${project.title}" (${project.domain})${project.subtitle ? ` — ${project.subtitle}` : ''}`);
  if (bp?.genre || bp?.premise || bp?.arena_key) {
    const ar = getArenaByKey(bp?.arena_key || resolveArenaKey(bp?.genre || '', ctxData.domain), ctxData.domain);
    contextLines.push(`Genre Arena: ${ar.label} (${ar.tagline}) | Audience=${bp?.audience || 'Adult'} | Genre=${bp?.genre || ar.label} | POV=${bp?.pov} | Tense=${bp?.tense} | Tone=${bp?.tone}${bp?.premise ? ` | Premise: ${bp.premise}` : ''}`);
    if (ar.key !== 'cultivation') {
      contextLines.push('CRITICAL GENRE HYGIENE: Do NOT use cultivation/xianxia terms (no sects, Qi, Nascent Soul, Dao, jade slips, elders) — stay 100% authentic to the active Genre Arena and Audience.');
    }
  }
  if (entities.length) contextLines.push(`Existing World Entities: ${entities.map(e => `${e.canonical_name} (${e.kind}${e.subtype ? `:${e.subtype}` : ''})`).join(', ')}`);
  if (Array.isArray(ctxData.roster) && ctxData.roster.length) {
    const allowed = ctxData.roster.filter(r => r.presence_mode !== 'forbidden').map(r => `${r.canonical_name} [${r.kind} · ${r.presence_mode}]`).join(', ');
    const forbidden = ctxData.roster.filter(r => r.presence_mode === 'forbidden').map(r => r.canonical_name).join(', ');
    if (allowed) contextLines.push(`Controlled Chapter Roster (MUST honor these names): ${allowed}`);
    if (forbidden) contextLines.push(`Forbidden in this Chapter (DO NOT include): ${forbidden}`);
  }
  if (Array.isArray(ctxData.plannedEvents) && ctxData.plannedEvents.length) {
    contextLines.push(`Pre-Planned Chapter Events: ${ctxData.plannedEvents.map(ev => `${ev.seq}. ${ev.title} (${ev.character_names || 'cast'} | ${ev.object_names || 'objects'} @ ${ev.location_name || 'scene'} [${ev.time_marker || ''}]: ${ev.event_action} -> ${ev.plot_movement})`).join(' || ')}`);
  }
  if (chapters.length) contextLines.push(`Recent Chapters: ${chapters.map(c => `Ch ${c.story_position}: "${c.title}"${c.location ? ` [${c.location}]` : ''}`).join(' | ')}`);
  if (ctxData.chapter) contextLines.push(`Target Chapter ${ctxData.chapter.story_position}: "${ctxData.chapter.title}"${ctxData.chapter.location ? ` at ${ctxData.chapter.location}` : ''}`);
  if (beats.length) contextLines.push(`Existing Beats in Chapter: ${beats.map(b => `${b.seq}. ${b.title}`).join(' -> ')}`);
  if (nodes.length) contextLines.push(`Existing Curriculum Lessons: ${nodes.map(n => `${n.seq}. ${n.title} (${n.grade_band})`).join(' -> ')}`);
  if (ctxData.node) contextLines.push(`Current Lesson: "${ctxData.node.title}" (${ctxData.node.grade_band}) — Objective: ${ctxData.node.objective}`);

  const reqSetupRules = Math.max(0, Math.min(8, toInt(ctxData.ruleCount, 2)));
  const schemas = {
    setup: `{"title":"evocative project title","subtitle":"concise subtitle or series label","domain":"${ctxData.domain === 'curriculum' ? 'curriculum' : 'narrative'}","firstRule":"primary actionable continuity rule invariant (not plot summary)","extraRules":${reqSetupRules === 0 ? '[]' : `[{"name":"rule title","rule_mode":"state_gate|progression_cap|chapter_lock|lexical_guard|world_invariant","severity":"BLOCKING|REVIEW|ADVISORY","target_predicate":"status|cultivation_realm|level_class|allegiance|relationship|liveness","blocked_values":"comma-separated blocked states if state_gate","trigger_verbs":"comma-separated gated verbs if state_gate/progression_cap","unlock_chapter":5,"forbidden_phrase":"optional comma-separated forbidden phrases","description":"clear continuity rule (${reqSetupRules} distinct rules total)"}]`}}`,
    blueprint: '{"genre":"...","audience":"Adult|Young Adult|Middle Grade|Academic / General","pov":"Close Third|First Person|Omniscient|Multiple POV","tense":"Past|Present","tone":"...","cadence":"measured_literary|clipped_kinetic|lush_baroque|clinical_forensic|mythic_chant","dialogue_mode":"razor_subtext|courtly_diplomatic|banter_charged|direct_tactical","conflict_engine":"1-sentence core dramatic collision","world_cost_rule":"1-sentence law of consequences/costs","thematic_question":"central thematic question","sensory_palette":"4 tactile sensory textures","ending_horizon":"long-range narrative horizon","premise":"2-sentence compelling premise","mix_action":25,"mix_dialogue":35,"mix_description":25,"mix_interiority":15,"protected_motifs":"comma-separated motifs","banned_phrases":"3 comma-separated cliches"}',
    entity: `{"kind":"${ctxData.kind || 'Character'}","canonical_name":"distinctive name not already in Existing World Entities","summary":"1-sentence vivid role or description","alias":"short nickname or title","fact_predicate":"liveness|status|location|owner","fact_value":"initial state e.g. alive or intact"}`,
    chapter: '{"title":"evocative next chapter title","location":"specific atmospheric setting"}',
    beat: '{"title":"concise action/turn beat title","beat_role":"hook|complication|discovery|confrontation|reversal|climax|resonance","causality":"OPENING|THEREFORE|BUT|MEANWHILE","polarity_shift":"e.g. Order (+) -> Suspicion (-)","pov_goal":"immediate scene goal","obstacle":"immediate resistance","target_tension":6,"characters_text":"comma-separated character names","items_text":"relevant item or place","detail":"1-2 sentences describing what changes emotionally or dramatically"}',
    beat_sheet: '{"beats":[{"title":"...","beat_role":"hook","causality":"OPENING","polarity_shift":"...","pov_goal":"...","obstacle":"...","target_tension":4,"characters_text":"...","items_text":"...","detail":"..."},{"title":"...","beat_role":"discovery","causality":"THEREFORE","polarity_shift":"...","pov_goal":"...","obstacle":"...","target_tension":6,"characters_text":"...","items_text":"...","detail":"..."},{"title":"...","beat_role":"confrontation","causality":"BUT","polarity_shift":"...","pov_goal":"...","obstacle":"...","target_tension":8,"characters_text":"...","items_text":"...","detail":"..."},{"title":"...","beat_role":"climax","causality":"THEREFORE","polarity_shift":"...","pov_goal":"...","obstacle":"...","target_tension":9,"characters_text":"...","items_text":"...","detail":"..."}]}',
    arc: '{"title":"compelling multi-chapter arc title","introduced_at":1,"payoff_unlock_at":5,"forbidden_terms":"2-3 comma-separated premature reveal phrases"}',
    rule: '{"name":"short rule title","rule_mode":"state_gate|progression_cap|chapter_lock|lexical_guard|world_invariant","severity":"BLOCKING|REVIEW|ADVISORY","target_predicate":"custom_or_preset_attribute_e.g._status_alibi_clearance_sanity_level_class","blocked_values":"comma-separated states if state_gate","tier_order":"ordered comma-separated ranks low-to-high if progression_cap","trigger_verbs":"comma-separated verbs if state_gate/progression_cap","unlock_chapter":5,"forbidden_phrase":"comma-separated phrases or empty","description":"clear actionable continuity rule matching the genre"}',
    direction: '{"arc_shape":"Calm -> Discovery -> Rupture","opening_hook":"how the first paragraph hooks","pov_objective":"what the POV wants right now","opposition":"what resists them","value_shift":"e.g. Safety (+) -> Peril (-)","subtext_engine":"what remains unspoken beneath dialogue","closing_cadence":"how the final beat lands","sensory_focus":"3 concrete sensory anchors","prompt":"2-3 sentences of cohesive scene direction"}',
    scene_loom: '{"arc_shape":"Calm -> Discovery -> Rupture","opening_hook":"how the first paragraph hooks","pov_objective":"what the POV wants right now","opposition":"what resists them","value_shift":"e.g. Safety (+) -> Peril (-)","subtext_engine":"what remains unspoken beneath dialogue","closing_cadence":"how the final beat lands","sensory_focus":"3 concrete sensory anchors","prompt":"2-3 sentences of cohesive scene direction"}',
    lesson_node: '{"title":"next sequential lesson title","objective":"clear measurable learning objective","grade_band":"e.g. Grade 4 or High School"}',
    lesson_body: '{"objective":"refined learning objective","lesson_body":"structured 3-part lesson outline with warm-up, worked example, and check for understanding"}',
    entity_pack: '{"entities":[{"kind":"Character","canonical_name":"...","summary":"...","alias":"...","fact_predicate":"liveness","fact_value":"alive"},{"kind":"Item","canonical_name":"...","summary":"...","alias":"...","fact_predicate":"status","fact_value":"intact"},{"kind":"Place","canonical_name":"...","summary":"...","alias":"...","fact_predicate":"status","fact_value":"active"}]}',
    entity_fact: '{"predicate":"status|location|allegiance|owner","object_value":"new state value","valid_from":2,"reason":"1-sentence canonical rationale"}',
    chapter_slate: '{"chapters":[{"title":"...","location":"...","pov":"...","target_words":1500},{"title":"...","location":"...","pov":"...","target_words":1500},{"title":"...","location":"...","pov":"...","target_words":1500}]}',
    source: '{"title":"in-world document title","kind":"Epigraph / Document|Canon text|Research note","locator":"Folio or archive citation","excerpt":"2-4 sentences of authentic in-world primary document text"}',
    syllabus_suite: '{"nodes":[{"title":"Unit 1 title","objective":"measurable objective","grade_band":"Grade 10"},{"title":"Unit 2 title","objective":"measurable objective","grade_band":"Grade 10"},{"title":"Unit 3 title","objective":"measurable objective","grade_band":"Grade 10"}]}',
    assessment: '{"prompt":"quantitative word problem","expression":"pure arithmetic using + - * / ( ) e.g. (18 * 3) - 6","answer_key":"48","a11y_alt":"screen-reader verbalization of the formula"}',
    copilot: '{"headline":"concise action headline","rationale":"1-2 sentence architectural recommendation"}'
  };

  const systemPrompt = [
    'You are an inventive literary & curriculum story architect inside PALIMPSEST.',
    'Respond with ONLY a single valid JSON object matching the requested schema—no markdown fences, no commentary.',
    'Avoid generic AI cliches; favor specific, grounded, human-feeling details that fit the workspace context.'
  ].join('\n');

  const userPrompt = [
    ...contextLines,
    seed ? `User direction / seed idea: "${seed}"` : 'User direction: Surprise the author with a fresh, cohesive, high-craft idea that fits naturally.',
    `Return JSON matching exactly:\n${schemas[scope]}`
  ].join('\n\n');

  return { systemPrompt, userPrompt };
}

async function ideate(db, { projectId = null, user, scope: rawScope, seed = '', variant = 0, formContext = {} }) {
  const scope = rawScope === 'lesson' ? 'lesson_node' : rawScope;
  if (!VALID_SCOPES.has(scope)) {
    throw new HttpError(400, 'INVALID_SCOPE', `Unsupported ideation scope: ${rawScope}`);
  }

  const hasExplicitRuleCount = formContext.rule_count !== undefined && formContext.rule_count !== null && formContext.rule_count !== '';
  const ctxData = {
    domain: formContext.domain === 'curriculum' ? 'curriculum' : 'narrative',
    explicitDomain: formContext.domain === 'narrative' || formContext.domain === 'curriculum',
    kind: formContext.kind || '',
    ruleMode: typeof formContext.rule_mode === 'string' ? formContext.rule_mode : '',
    ruleCount: hasExplicitRuleCount ? Math.max(0, Math.min(8, toInt(formContext.rule_count, 2))) : 2,
    openRules: Array.isArray(formContext.open_rules) ? formContext.open_rules.slice(0, 8) : [],
    currentTitle: typeof formContext.current_title === 'string' ? formContext.current_title.trim().slice(0, 100) : '',
    currentSubtitle: typeof formContext.current_subtitle === 'string' ? formContext.current_subtitle.trim().slice(0, 120) : '',
    genreHint: typeof formContext.genre_hint === 'string' ? formContext.genre_hint.trim().slice(0, 160) : '',
    arenaKey: typeof formContext.arena_key === 'string' ? formContext.arena_key.trim().slice(0, 40) : '',
    draftRule: formContext.draft_rule && typeof formContext.draft_rule === 'object' ? formContext.draft_rule : null,
    page: typeof formContext.page === 'string' ? formContext.page : ''
  };

  if (projectId) {
    ctxData.project = getProject(db, projectId);
    ctxData.domain = ctxData.project.domain;
    if (ctxData.project.domain === 'narrative') {
      ctxData.blueprint = getBlueprint(db, projectId);
      ctxData.entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at ASC').all(projectId);
      if (formContext.entity_id) {
        ctxData.targetEntity = ctxData.entities.find(e => e.id === formContext.entity_id) || null;
      }
      ctxData.chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(projectId);
      const chId = formContext.chapter_id || ctxData.chapters[ctxData.chapters.length - 1]?.id;
      if (chId) {
        ctxData.chapter = ctxData.chapters.find(c => c.id === chId) || null;
        ctxData.beats = listBeats(db, projectId, chId);
        try {
          ctxData.roster = db.prepare(`
            SELECT cr.*, e.canonical_name, e.kind, e.subtype
            FROM chapter_roster cr JOIN entities e ON e.id = cr.entity_id
            WHERE cr.project_id = ? AND cr.chapter_id = ?
          `).all(projectId, chId);
          ctxData.plannedEvents = db.prepare(`
            SELECT * FROM chapter_planned_events
            WHERE project_id = ? AND chapter_id = ?
            ORDER BY seq ASC
          `).all(projectId, chId);
        } catch {
          ctxData.roster = [];
          ctxData.plannedEvents = [];
        }
        if (ctxData.chapter) {
          ctxData.facts = queryFactsAt(db, projectId, ctxData.chapter.story_position, ctxData.project.canonical_revision);
        }
      }
    } else {
      ctxData.nodes = db.prepare('SELECT id, seq, title, objective, grade_band, status FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(projectId);
      if (formContext.node_id) {
        ctxData.node = ctxData.nodes.find(n => n.id === formContext.node_id) || null;
        if (ctxData.node) {
          ctxData.prereqs = db.prepare('SELECT n.title FROM curriculum_edges e JOIN curriculum_nodes n ON n.id = e.from_node_id WHERE e.project_id = ? AND e.to_node_id = ?').all(projectId, ctxData.node.id);
        }
      }
    }
  }

  const fallback = localIdeate({ scope, seed, variant, ctxData });
  const cfg = getProviderConfig(db);

  if (!cfg.configured || formContext.fast === true) {
    return {
      ok: true,
      live: false,
      provider: 'Instant Studio Spark',
      fields: fallback
    };
  }

  try {
    let { systemPrompt, userPrompt } = buildIdeationPrompts(scope, seed, ctxData);
    const isLocal = cfg.kind === 'local';
    let maxTokens = scope === 'setup'
      ? Math.min(900, 340 + ctxData.ruleCount * 100)
      : (scope === 'lesson_body' || scope === 'blueprint' ? 520 : 320);

    // Compact fast-path for local CPU/GPU Ollama models (e.g. qwen3.5:4b) so JSON finishes in seconds instead of timing out
    if (isLocal && scope === 'setup') {
      systemPrompt = 'Return ONLY valid JSON. No markdown, no explanation.';
      userPrompt = `Create a fresh ${ctxData.domain} workspace idea${seed ? ` inspired by "${seed}"` : ''} (variant #${variant + 1}). Return JSON: {"title":"distinctive title","subtitle":"series or subtitle","domain":"${ctxData.domain}","firstRule":"1-sentence continuity law"}`;
      maxTokens = 160;
    } else if (isLocal) {
      maxTokens = Math.min(maxTokens, scope === 'lesson_body' ? 360 : 220);
    }

    const out = await chatCompletion(cfg, {
      systemPrompt,
      userPrompt,
      maxTokens,
      temperature: 0.85,
      jsonMode: true,
      initialTimeoutMs: isLocal ? (formContext.deep ? 45000 : 8500) : 25000,
      idleTimeoutMs: isLocal ? (formContext.deep ? 25000 : 7000) : 18000
    });
    const parsed = extractJsonObject(out.text);
    const fields = sanitizeFields(scope, parsed, fallback, ctxData);
    if (projectId) {
      recordUsage(db, {
        projectId,
        runId: null,
        kind: 'settlement',
        provider: out.providerName || cfg.name,
        tokensIn: out.tokensIn,
        tokensOut: out.tokensOut,
        amountMicros: out.costMicros,
        ref: `idea-${id('id')}`
      });
    }
    return {
      ok: true,
      live: true,
      provider: out.providerLabel || cfg.label,
      fields
    };
  } catch {
    return {
      ok: true,
      live: false,
      provider: `${cfg.label} → Instant Studio Spark`,
      fields: fallback
    };
  }
}

module.exports = { ideate, VALID_SCOPES };
