'use strict';

/**
 * PALIMPSEST Multi-Genre & All-Audience Arena Catalog.
 * Powers dynamic arena theming, motion physics, domain-native terminology,
 * audience calibration, and deterministic rule blueprints across every book type.
 */

const AUDIENCE_SPECTRUM = [
  { key: 'Early Readers & Children (Ages 4–8)', short: 'Children (4–8)', defaultWords: 450, toneHint: 'Warm, vivid, rhythmic, wonder-filled, age-appropriate vocabulary' },
  { key: 'Middle Grade (Ages 8–12)', short: 'Middle Grade', defaultWords: 1100, toneHint: 'Brisk, imaginative, clear emotional stakes, adventurous momentum' },
  { key: 'Young Adult (Ages 13–18)', short: 'Young Adult', defaultWords: 1600, toneHint: 'Immediate, high-stakes, emotionally resonant, sharp voice' },
  { key: 'New Adult (Ages 18–25)', short: 'New Adult', defaultWords: 1800, toneHint: 'Intimate, propulsive, identity-driven, charged chemistry' },
  { key: 'Adult', short: 'Adult', defaultWords: 2000, toneHint: 'Layered, textured, psychologically precise, unhurried authority' },
  { key: 'All Ages / Family', short: 'All Ages', defaultWords: 1200, toneHint: 'Accessible, timeless, dual-layered charm and clarity' },
  { key: 'Academic / General Non-Fiction', short: 'Non-Fiction / Trade', defaultWords: 1800, toneHint: 'Lucid, evidence-grounded, narrative clarity without jargon' }
];

const GENRE_LENSES = [
  {
    key: 'light_novel',
    label: 'Light Novel (LN / Academy / Isekai / Romcom)',
    tagline: 'Crisp dialogue-driven scenes, expressive character banter, volume-arc pacing, skills/relationships, and visual clarity.',
    audiences: ['Young Adult (Ages 13–18)', 'New Adult (Ages 18–25)', 'Adult', 'All Ages / Family'],
    feel: 'kinetic_wire',
    spring: { stiffness: 460, damping: 32, mass: 0.78 },
    defaults: { pov: 'First Person', tense: 'Past', cadence: 'clipped_kinetic', font_style: 'humanist', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'Volume Cast, Skills & Reference Index',
      character: 'Main Cast, Rivals & Companions',
      characterSingular: 'Character',
      item: 'Key Gear, Artifacts & Items',
      object: 'Signature Props & Keepsakes',
      place: 'Academy, Guilds & Districts',
      faction: 'Clubs, Guilds & Houses',
      event: 'Volume Arcs & Character Turns'
    },
    placeholders: {
      predicate: 'affinity',
      blockedValues: 'sealed, locked, depleted, estranged',
      tierOrder: 'Unawakened, Novice, Vanguard, Ace, Sovereign',
      triggerVerbs: 'activated, cast, confessed, challenged, unlocked',
      forbiddenPhrase: 'hidden identity, final boss'
    }
  },
  {
    key: 'web_novel',
    label: 'Web Novel / Episodic Serial',
    tagline: 'High-retention episodic chapters, taut chapter-end hooks, cast continuity, and evolving abilities across 100+ episodes.',
    audiences: ['New Adult (Ages 18–25)', 'Young Adult (Ages 13–18)', 'Adult'],
    feel: 'kinetic_wire',
    spring: { stiffness: 500, damping: 34, mass: 0.75 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'clipped_kinetic', font_style: 'humanist', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Series Codex & Cast Registry',
      character: 'Cast, Allies & Antagonists',
      characterSingular: 'Character',
      item: 'Signature Items & Rewards',
      object: 'Clues, Tokens & Tools',
      place: 'Districts, Realms & Stages',
      faction: 'Guilds, Syndicates & Clans',
      event: 'Episode Cliffhangers & Arcs'
    },
    placeholders: {
      predicate: 'rank',
      blockedValues: 'cooldown, broken, locked, exhausted',
      tierOrder: 'Tier 1, Tier 2, Tier 3, Tier 4, Apex',
      triggerVerbs: 'triggered, broke through, exposed, claimed',
      forbiddenPhrase: 'true mastermind, final secret'
    }
  },
  {
    key: 'literary',
    label: 'Literary & Contemporary',
    tagline: 'Character interiority, domestic & social realism, razor subtext, and human-scale turning points.',
    audiences: ['Adult', 'New Adult (Ages 18–25)', 'Young Adult (Ages 13–18)', 'All Ages / Family'],
    feel: 'editorial_velvet',
    spring: { stiffness: 360, damping: 34, mass: 0.9 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'measured_literary', font_style: 'literary', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Master Story & Cast Bible',
      character: 'Characters & Cast',
      characterSingular: 'Character',
      item: 'Signature Belongings',
      object: 'Everyday Objects & Micro-Props',
      place: 'Settings, Rooms & Streets',
      faction: 'Households, Circles & Institutions',
      event: 'Dramatic & Relational Turns'
    },
    placeholders: {
      predicate: 'relationship',
      blockedValues: 'estranged, unspoken, concealed',
      tierOrder: 'Acquaintance, Confidant, Estranged, Reconciled',
      triggerVerbs: 'confessed, forgave, revealed, confronted',
      forbiddenPhrase: 'secret letter, real father'
    }
  },
  {
    key: 'mystery',
    label: 'Mystery & Detective Noir',
    tagline: 'Fair-play clues, witness alibis, forensic chains of custody, and tightly timed revelations.',
    audiences: ['Adult', 'Young Adult (Ages 13–18)', 'Middle Grade (Ages 8–12)'],
    feel: 'forensic_noir',
    spring: { stiffness: 520, damping: 38, mass: 0.72 },
    defaults: { pov: 'First Person', tense: 'Past', cadence: 'clinical_forensic', font_style: 'typewriter', sheet_style: 'ruled' },
    vocab: {
      bibleTitle: 'Case File & Evidence Bible',
      character: 'Suspects, Witnesses & Investigators',
      characterSingular: 'Person of Interest',
      item: 'Key Evidence & Exhibits',
      object: 'Forensic Traces & Tiny Clues',
      place: 'Crime Scenes & Alibi Locations',
      faction: 'Precincts, Clients & Syndicates',
      event: 'Leads, Interrogations & Reveals'
    },
    placeholders: {
      predicate: 'alibi',
      blockedValues: 'unverified, sealed, tampered, missing',
      tierOrder: 'Person of Interest, Suspect, Indicted, Cleared',
      triggerVerbs: 'confessed, arrested, accused, unlocked, testified',
      forbiddenPhrase: 'true culprit, hidden ledger'
    }
  },
  {
    key: 'thriller',
    label: 'Thriller & Espionage',
    tagline: 'Ticking clocks, tradecraft assets, compromised safehouses, and relentless forward momentum.',
    audiences: ['Adult', 'New Adult (Ages 18–25)', 'Young Adult (Ages 13–18)'],
    feel: 'kinetic_wire',
    spring: { stiffness: 560, damping: 36, mass: 0.68 },
    defaults: { pov: 'Close Third', tense: 'Present', cadence: 'clipped_kinetic', font_style: 'humanist', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'Operations & Dossier Bible',
      character: 'Operatives, Assets & Targets',
      characterSingular: 'Operative / Subject',
      item: 'Field Gear & Dossiers',
      object: 'Passkeys, Phones & Micro-Devices',
      place: 'Safehouses, Borders & Drop Sites',
      faction: 'Agencies, Cells & Cartels',
      event: 'Deadlines, Breaches & Extractions'
    },
    placeholders: {
      predicate: 'clearance',
      blockedValues: 'burned, compromised, offline, revoked',
      tierOrder: 'Field Asset, Handler, Station Chief, Directorate',
      triggerVerbs: 'extracted, decrypted, authorized, breached',
      forbiddenPhrase: 'mole identity, launch cipher'
    }
  },
  {
    key: 'scifi',
    label: 'Sci-Fi & Space Opera',
    tagline: 'Starships, orbital physics, cybernetics, faction politics, and hard technological rules.',
    audiences: ['Adult', 'Young Adult (Ages 13–18)', 'Middle Grade (Ages 8–12)', 'All Ages / Family'],
    feel: 'orbital_telemetry',
    spring: { stiffness: 490, damping: 35, mass: 0.75 },
    defaults: { pov: 'Multiple POV', tense: 'Past', cadence: 'clinical_forensic', font_style: 'humanist', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'Codex, Tech & Sector Bible',
      character: 'Crew, Envoys & Synthetics',
      characterSingular: 'Crew / Figure',
      item: 'Hardware, Ships & Artifacts',
      object: 'Components, Data-Chips & Sensors',
      place: 'Sectors, Habitats & Ship Decks',
      faction: 'Fleets, Guilds & Polities',
      event: 'Maneuvers, Signals & Anomalies'
    },
    placeholders: {
      predicate: 'clearance',
      blockedValues: 'depressurized, offline, quarantined, revoked',
      tierOrder: 'Cadet, Ensign, Commander, Fleet Admiral',
      triggerVerbs: 'docked, overrode, launched, decrypted, vented',
      forbiddenPhrase: 'override cipher, Lazarus Core'
    }
  },
  {
    key: 'fantasy',
    label: 'Epic & Dark Fantasy',
    tagline: 'Sovereign houses, mythic realms, hard magic costs, ancient relics, and sweeping oaths.',
    audiences: ['Adult', 'Young Adult (Ages 13–18)', 'Middle Grade (Ages 8–12)', 'All Ages / Family'],
    feel: 'mythic_chronicle',
    spring: { stiffness: 380, damping: 33, mass: 0.95 },
    defaults: { pov: 'Multiple POV', tense: 'Past', cadence: 'lush_baroque', font_style: 'garamond', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Grand World & Realm Chronicle',
      character: 'Cast, Sovereigns & Companions',
      characterSingular: 'Character',
      item: 'Relics, Arms & Grimoires',
      object: 'Signets, Coins, Keys & Small Props',
      place: 'Realms, Citadels & Sub-Areas',
      faction: 'Houses, Orders & Kingdoms',
      event: 'Oaths, Counsels & Campaign Turns'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'petrified, oath-broken, shattered, warded',
      tierOrder: 'Initiate, Adept, Archmage, Sovereign',
      triggerVerbs: 'invoked, unsheathed, summoned, channeled',
      forbiddenPhrase: 'true heir, Sunstone Seal'
    }
  },
  {
    key: 'romantasy',
    label: 'Romance & Romantasy',
    tagline: 'Slow-burn emotional stakes, charged banter, intimate keepsakes, and relationship turning points.',
    audiences: ['Adult', 'New Adult (Ages 18–25)', 'Young Adult (Ages 13–18)'],
    feel: 'rosewood_silk',
    spring: { stiffness: 340, damping: 30, mass: 0.88 },
    defaults: { pov: 'First Person', tense: 'Past', cadence: 'lush_baroque', font_style: 'garamond', sheet_style: 'linen' },
    vocab: {
      bibleTitle: 'Cast, Chemistry & Court Bible',
      character: 'Leads, Confidants & Rivals',
      characterSingular: 'Character',
      item: 'Keepsakes, Rings & Heirlooms',
      object: 'Letters, Ribbons & Intimate Details',
      place: 'Courts, Estates & Sanctuaries',
      faction: 'Families, Courts & Circles',
      event: 'Chemistry Beats, Vows & Betrayals'
    },
    placeholders: {
      predicate: 'relationship',
      blockedValues: 'hostile, unawakened, estranged, sworn-rivals',
      tierOrder: 'Sworn Rivals, Uneasy Allies, Confidants, Bound',
      triggerVerbs: 'confessed, kissed, vowed, trusted, yielded',
      forbiddenPhrase: 'soul-bond truth, secret betrothal'
    }
  },
  {
    key: 'horror',
    label: 'Horror & Psychological Gothic',
    tagline: 'Atmospheric dread, unreliable perception, containment thresholds, and haunting details.',
    audiences: ['Adult', 'Young Adult (Ages 13–18)'],
    feel: 'gothic_dread',
    spring: { stiffness: 310, damping: 34, mass: 1.05 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'measured_literary', font_style: 'garamond', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Lore, Thresholds & Haunting Bible',
      character: 'Survivors, Residents & Entities',
      characterSingular: 'Figure',
      item: 'Wards, Journals & Relics',
      object: 'Keys, Mirrors, Marks & Tiny Oddities',
      place: 'Rooms, Cellars & Isolated Grounds',
      faction: 'Lineages, Parishes & Societies',
      event: 'Omens, Sightings & Breaches'
    },
    placeholders: {
      predicate: 'sanity',
      blockedValues: 'possessed, breached, unsealed, cursed',
      tierOrder: 'Lucid, Uneasy, Compromised, Consumed',
      triggerVerbs: 'entered, unsealed, recited, gazed, touched',
      forbiddenPhrase: 'entity true name, cellar origin'
    }
  },
  {
    key: 'historical',
    label: 'Historical & Biographical Saga',
    tagline: 'Period-accurate material culture, dynastic stakes, letters, and verifiable historical chronology.',
    audiences: ['Adult', 'Academic / General Non-Fiction', 'Young Adult (Ages 13–18)'],
    feel: 'archival_parchment',
    spring: { stiffness: 350, damping: 34, mass: 0.92 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'measured_literary', font_style: 'garamond', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Period Chronicle & Archive Bible',
      character: 'Historical Cast & Households',
      characterSingular: 'Personage',
      item: 'Charters, Heirlooms & Instruments',
      object: 'Coins, Seals, Garments & Period Props',
      place: 'Cities, Estates, Ports & Quarters',
      faction: 'Dynasties, Guilds & Ministries',
      event: 'Dated Events, Treaties & Turning Points'
    },
    placeholders: {
      predicate: 'allegiance',
      blockedValues: 'exiled, disgraced, embargoed, attainted',
      tierOrder: 'Apprentice, Burgess, Magistrate, Chancellor',
      triggerVerbs: 'petitioned, ratified, decreed, sailed',
      forbiddenPhrase: 'modern anachronism, sealed codicil'
    }
  },
  {
    key: 'ya',
    label: 'Young Adult & Coming-of-Age',
    tagline: 'Voice-driven momentum, friendships tested under fire, identity, and unforgettable turning points.',
    audiences: ['Young Adult (Ages 13–18)', 'New Adult (Ages 18–25)', 'Middle Grade (Ages 8–12)'],
    feel: 'electric_pulse',
    spring: { stiffness: 460, damping: 30, mass: 0.78 },
    defaults: { pov: 'First Person', tense: 'Present', cadence: 'clipped_kinetic', font_style: 'humanist', sheet_style: 'linen' },
    vocab: {
      bibleTitle: 'Story World & Cast Bible',
      character: 'Leads, Best Friends & Rivals',
      characterSingular: 'Character',
      item: 'Signature Gear & Keepsakes',
      object: 'Phone Texts, Pins, Notes & Tiny Props',
      place: 'Schools, Hangouts & Hidden Spots',
      faction: 'Teams, Houses & Cliques',
      event: 'Trials, Secrets & Turning Points'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'grounded, suspended, secret, broken',
      tierOrder: 'Outsider, Contender, Finalist, Champion',
      triggerVerbs: 'confronted, exposed, qualified, confessed',
      forbiddenPhrase: 'final trial twist, hidden benefactor'
    }
  },
  {
    key: 'childrens',
    label: "Children's & Middle Grade",
    tagline: 'Playful wonder, crystal-clear character voices, treasured pocket objects, and heartwarming adventure.',
    audiences: ['Early Readers & Children (Ages 4–8)', 'Middle Grade (Ages 8–12)', 'All Ages / Family'],
    feel: 'storybook_wonder',
    spring: { stiffness: 430, damping: 25, mass: 0.76 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'measured_literary', font_style: 'humanist', sheet_style: 'linen' },
    vocab: {
      bibleTitle: 'Storybook World & Treasure Bible',
      character: 'Heroes, Friends & Creatures',
      characterSingular: 'Character / Creature',
      item: 'Magical Treasures & Gadgets',
      object: 'Pocket Trinkets, Map Scraps & Treats',
      place: 'Villages, Treehouses & Secret Nooks',
      faction: 'Clubs, Families & Neighbors',
      event: 'Adventures, Clues & Kindness Turns'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'lost, asleep, locked, tangled',
      tierOrder: 'Curious Finder, Junior Explorer, Lantern Keeper, Master Guide',
      triggerVerbs: 'unlocked, flew, rescued, shared',
      forbiddenPhrase: 'scary profanity, secret attic map'
    }
  },
  {
    key: 'comedy',
    label: 'Comedy, Cozy & Satire',
    tagline: 'Escalating misunderstandings, eccentric ensembles, running-gag props, and clockwork payoffs.',
    audiences: ['Adult', 'All Ages / Family', 'Young Adult (Ages 13–18)'],
    feel: 'warm_whimsy',
    spring: { stiffness: 450, damping: 26, mass: 0.74 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'clipped_kinetic', font_style: 'literary', sheet_style: 'linen' },
    vocab: {
      bibleTitle: 'Ensemble, Props & Payoff Bible',
      character: 'Eccentrics, Locals & Foils',
      characterSingular: 'Character',
      item: 'Prized Possessions & MacGuffins',
      object: 'Running-Gag Props & Tiny Mix-Ups',
      place: 'Bookshops, Cafés & Parlors',
      faction: 'Committees, Neighbors & Rivals',
      event: 'Setups, Mix-Ups & Comic Payoffs'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'misplaced, disguised, spilled, swapped',
      tierOrder: 'Mild Nuisance, Local Scandal, Total Fiasco, Miraculous Save',
      triggerVerbs: 'confessed, unveiled, swapped, announced',
      forbiddenPhrase: 'surprise inspector, switched envelope'
    }
  },
  {
    key: 'nonfiction',
    label: 'Non-Fiction, Memoir & Business',
    tagline: 'Real-world people, verified sources, concrete case studies, dates, and crystal-clear argument arcs.',
    audiences: ['Academic / General Non-Fiction', 'Adult', 'New Adult (Ages 18–25)', 'All Ages / Family'],
    feel: 'editorial_press',
    spring: { stiffness: 440, damping: 36, mass: 0.82 },
    defaults: { pov: 'First Person', tense: 'Past', cadence: 'measured_literary', font_style: 'literary', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'Master Research, Figures & Outline Bible',
      character: 'Key Figures, Interviewees & Voices',
      characterSingular: 'Person / Subject',
      item: 'Core Frameworks & Case Artifacts',
      object: 'Documents, Dates, Exhibits & Details',
      place: 'Cities, Institutions & Field Sites',
      faction: 'Organizations, Teams & Movements',
      event: 'Chronological Milestones & Case Turns'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'unverified, embargoed, confidential, draft',
      tierOrder: 'Hypothesis, Field Study, Validated Finding, Synthesis',
      triggerVerbs: 'published, testified, launched, founded',
      forbiddenPhrase: 'unsupported claim, unnamed rumor'
    }
  },
  {
    key: 'litrpg',
    label: 'LitRPG, System & Progression',
    tagline: 'Quantified classes, skill cooldowns, loot tables, party synergies, and earned floor clears.',
    audiences: ['Young Adult (Ages 13–18)', 'Adult', 'New Adult (Ages 18–25)'],
    feel: 'arcane_hud',
    spring: { stiffness: 500, damping: 32, mass: 0.75 },
    defaults: { pov: 'First Person', tense: 'Past', cadence: 'clipped_kinetic', font_style: 'humanist', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'System Registry, Loot & Floor Bible',
      character: 'Delvers, Party & Bosses',
      characterSingular: 'Delver / NPC',
      item: 'Soulbound Gear & Artifacts',
      object: 'Consumables, Runes, Keys & Drops',
      place: 'Dungeons, Floors & Safe Zones',
      faction: 'Guilds, Patrons & System Towers',
      event: 'Boss Phases, Quests & Level-Ups'
    },
    placeholders: {
      predicate: 'level_class',
      blockedValues: 'cooldown, mana-depleted, cursed, unequipped',
      tierOrder: 'Rank F, Rank E, Rank D, Rank C, Rank B, Rank A, Rank S',
      triggerVerbs: 'cast, activated, equipped, raided, cleared',
      forbiddenPhrase: 'admin console, Floor 100 Boss'
    }
  },
  {
    key: 'cultivation',
    label: 'Cultivation, Xianxia & Wuxia',
    tagline: 'Realm progression, Qi & martial lineages, sects, spirit treasures, and karmic tribulations.',
    audiences: ['Adult', 'Young Adult (Ages 13–18)', 'New Adult (Ages 18–25)'],
    feel: 'celestial_jade',
    spring: { stiffness: 410, damping: 31, mass: 0.86 },
    defaults: { pov: 'Close Third', tense: 'Past', cadence: 'mythic_chant', font_style: 'garamond', sheet_style: 'vellum' },
    vocab: {
      bibleTitle: 'Grand Dao, Sect & Treasure Codex',
      character: 'Cultivators, Elders & Rivals',
      characterSingular: 'Cultivator',
      item: 'Spirit Treasures & Manuals',
      object: 'Elixirs, Jade Slips, Talismans & Seals',
      place: 'Sects, Peaks & Secret Realms',
      faction: 'Clans, Sects & Pavilions',
      event: 'Duels, Auctions & Realm Breakthroughs'
    },
    placeholders: {
      predicate: 'cultivation_realm',
      blockedValues: 'crippled, qi-deviated, sealed, shattered',
      tierOrder: 'Qi Condensation, Foundation Establishment, Golden Core, Nascent Soul, Soul Transformation',
      triggerVerbs: 'channeled, refined, unsheathed, ascended, unleashed',
      forbiddenPhrase: 'Immortal Sovereign, Heavenly Dao Source'
    }
  },
  {
    key: 'curriculum',
    label: 'Curriculum & Textbooks',
    tagline: 'Prerequisite-safe lesson graphs, rigorous definitions, worked examples, and verified assessments.',
    audiences: ['Early Readers & Children (Ages 4–8)', 'Middle Grade (Ages 8–12)', 'Young Adult (Ages 13–18)', 'Academic / General Non-Fiction'],
    feel: 'academic_slate',
    spring: { stiffness: 440, damping: 35, mass: 0.82 },
    defaults: { pov: 'Omniscient', tense: 'Present', cadence: 'clinical_forensic', font_style: 'humanist', sheet_style: 'minimal' },
    vocab: {
      bibleTitle: 'Concept Glossary & Unit Matrix',
      character: 'Instructors & Case Personas',
      characterSingular: 'Persona',
      item: 'Core Models & Frameworks',
      object: 'Formulas, Datasets & Diagrams',
      place: 'Labs & Applied Contexts',
      faction: 'Tracks & Modules',
      event: 'Learning Objectives & Checkpoints'
    },
    placeholders: {
      predicate: 'status',
      blockedValues: 'unintroduced, draft, locked',
      tierOrder: 'Foundations, Guided Practice, Independent Mastery, Capstone',
      triggerVerbs: 'solve, derive, apply, prove',
      forbiddenPhrase: 'unintroduced theorem, answer key leak'
    }
  }
];

const GENRE_ARENAS = Object.fromEntries(GENRE_LENSES.map((l) => {
  const ph = l.placeholders || {};
  l.placeholders = {
    name: ph.name || `e.g. ${l.label} Continuity Rule`,
    predicate: ph.predicate || 'status',
    blocked: ph.blocked || ph.blockedValues || 'locked, missing, damaged',
    blockedValues: ph.blockedValues || ph.blocked || 'locked, missing, damaged',
    tiers: ph.tiers || ph.tierOrder || 'Tier 1, Tier 2, Tier 3',
    tierOrder: ph.tierOrder || ph.tiers || 'Tier 1, Tier 2, Tier 3',
    verbs: ph.verbs || ph.triggerVerbs || 'unlock, use, enter',
    triggerVerbs: ph.triggerVerbs || ph.verbs || 'unlock, use, enter',
    phrase: ph.phrase || ph.forbiddenPhrase || 'suddenly, little did they know',
    forbiddenPhrase: ph.forbiddenPhrase || ph.phrase || 'suddenly, little did they know',
    desc: ph.desc || l.tagline
  };
  return [l.key, l];
}));

/**
 * Strictly and accurately resolves a Genre Arena key without cultivation false-positives.
 * Common fantasy/drama words like "sword", "elder", "dragon", "throne", "spirit", "heaven", "nine"
 * NEVER trigger cultivation unless unmistakable cultivation/wuxia terms are present.
 */
function resolveArenaKey(text = '', domain = 'narrative', explicitKey = '') {
  if (domain === 'curriculum') return 'curriculum';
  if (explicitKey && GENRE_ARENAS[explicitKey] && explicitKey !== 'curriculum') {
    return explicitKey;
  }
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return 'literary';

  // 1. Unmistakable Cultivation / Xianxia / Xuanhuan / Wuxia markers ONLY
  if (/\b(xianxia|xuanhuan|cultivation|cultivator|wuxia|jianghu|dantian|qi\s+condensation|foundation\s+establishment|golden\s+core|nascent\s+soul|heavenly\s+dao|heavenly\s+tribulation|spirit\s+root|meridian\s+tempering|immortal\s+sect)\b/i.test(s)) {
    return 'cultivation';
  }
  // 2. Children's & Middle Grade
  if (/\b(children|childrens|children's|picture\s+book|bedtime|middle\s+grade|early\s+reader|storybook|ages?\s*[4-9]|treehouse|woodland|talking\s+animal|fairy\s+tale)\b/i.test(s)) {
    return 'childrens';
  }
  // 3. Non-Fiction, Memoir, Biography, Self-Help, Business
  if (/\b(non-fiction|nonfiction|memoir|autobiography|biography|business\s+book|leadership|essays|journalism|investigative\s+history|case\s+studies|self-help|manifesto|textbook)\b/i.test(s)) {
    return 'nonfiction';
  }
  // 4. LitRPG / GameLit / System
  if (/\b(litrpg|gamelit|system\s+apocalypse|status\s+window|skill\s+tree|dungeon\s+core|level\s+up|raid\s+party|stat\s+sheet)\b/i.test(s)) {
    return 'litrpg';
  }
  // 5. Mystery / Detective / Cozy Mystery / Police Procedural
  if (/\b(mystery|whodunit|detective|noir|murder|crime\s+scene|alibi|sleuth|forensic|cold\s+case|inspector|homicide)\b/i.test(s)) {
    return 'mystery';
  }
  // 6. Thriller / Espionage / Legal / Heist
  if (/\b(thriller|espionage|spy|cia|mi6|operative|safehouse|conspiracy|hostage|heist|syndicate|manhunt|techno-thriller|legal\s+suspense)\b/i.test(s)) {
    return 'thriller';
  }
  // 7. Science Fiction / Space Opera / Cyberpunk
  if (/\b(sci-fi|scifi|science\s+fiction|space\s+opera|starship|orbital|cyberpunk|android|colony\s+ship|exoplanet|airlock|galactic|quantum|post-apocalyptic|solarpunk|isekai\s+mech)\b/i.test(s)) {
    return 'scifi';
  }
  // 8. Romance & Romantasy
  if (/\b(romantasy|romance|slow-burn|enemies\s+to\s+lovers|second-chance\s+love|fake\s+dating|regency\s+love|soulmate|betrothal|love\s+story|heartbreak)\b/i.test(s)) {
    return 'romantasy';
  }
  // 9. Horror & Gothic
  if (/\b(horror|gothic|haunting|haunted|eldritch|occult|possession|exorcism|supernatural\s+dread|slasher|folklore\s+terror|asylum|macabre)\b/i.test(s)) {
    return 'horror';
  }
  // 10. Comedy, Cozy & Satire
  if (/\b(comedy|satire|humorous|rom-com|farce|parody|cozy\s+bookshop|cozy\s+cafe|whimsical\s+mishap|absurdist)\b/i.test(s)) {
    return 'comedy';
  }
  // 11. Young Adult / Coming-of-Age
  if (/\b(young\s+adult|\bya\b|coming-of-age|coming\s+of\s+age|boarding\s+school|high\s+school|teen|varsity|academy\s+trials)\b/i.test(s)) {
    return 'ya';
  }
  // 12. Historical Fiction
  if (/\b(historical|victorian|regency|medieval\s+chronicle|tudor|roman\s+empire|wwii|wartime|19th\s+century|18th\s+century|jazz-age|dynasty|colonial|antiquity)\b/i.test(s)) {
    return 'historical';
  }
  // 13. Epic / High / Dark / Portal / Cozy Fantasy
  if (/\b(fantasy|kingdom|sorcery|grimoire|mage|wizard|dragon|elf|fae|citadel|sword|throne|prophecy|relic|isekai|portal|arcane|alchemical|gaslamp)\b/i.test(s)) {
    return 'fantasy';
  }
  return 'literary';
}

function getArenaByKey(key, domain = 'narrative') {
  if (domain === 'curriculum') return GENRE_ARENAS.curriculum;
  return GENRE_ARENAS[key] || GENRE_ARENAS.literary;
}

const GENRE_RULE_CATALOG = [
  // LITERARY & CONTEMPORARY (5)
  { id: 'lit-1', lens: 'literary', name: 'Point-of-View Knowledge Lock', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'A close-POV narrator cannot describe facial expressions of their own face or thoughts inside another character without observable physical cues.' },
  { id: 'lit-2', lens: 'literary', name: 'Estranged Relationship Gate', rule_mode: 'state_gate', severity: 'REVIEW', target_predicate: 'relationship', blocked_values: 'estranged, no-contact, hostile', tier_verbs: '', trigger_verbs: 'confided, embraced, called home, forgave', unlock_chapter: 5, forbidden_phrase: '', description: 'Characters whose relationship state is estranged or no-contact cannot casually confide or embrace before an on-page turning point.' },
  { id: 'lit-3', lens: 'literary', name: 'Family Secret Reveal Window', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 7, forbidden_phrase: 'unsent letter, hospital confession, second family', description: 'Withhold the core family secret until the designated mid-book or late-book reveal chapter.' },
  { id: 'lit-4', lens: 'literary', name: 'Anti-Melodrama Cliché Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'let out a breath she didn\'t know she was holding, orbs, palpable tension, a single tear', description: 'Flag stock melodramatic phrasing in favor of grounded physical detail and crisp subtext.' },
  { id: 'lit-5', lens: 'literary', name: 'Seasonal & Domestic Timeline Continuity', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Weather, school terms, travel times, and household objects must match the chapter date and room layout.' },

  // MYSTERY & DETECTIVE NOIR (5)
  { id: 'mys-1', lens: 'mystery', name: 'Fair-Play Culprit Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'alibi', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 9, forbidden_phrase: 'true killer, forged coroner report, accomplice confession', description: 'Prevent naming the culprit or quoting the final confession before the Fair-Play Reveal Chapter.' },
  { id: 'mys-2', lens: 'mystery', name: 'Tampered / Unverified Evidence Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'tampered, missing, sealed, inadmissible', tier_order: '', trigger_verbs: 'submitted, proved, convicted, presented in court', unlock_chapter: 5, forbidden_phrase: '', description: 'Evidence marked missing, sealed, or tampered cannot be presented as verified proof.' },
  { id: 'mys-3', lens: 'mystery', name: 'Suspect Escalation Ladder', rule_mode: 'progression_cap', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: 'Witness, Person of Interest, Prime Suspect, Indicted', trigger_verbs: 'arrested, indicted, arraigned, sentenced', unlock_chapter: 5, forbidden_phrase: '', description: 'Investigators cannot arrest or indict a character who is still only a Witness without corroborated probable cause.' },
  { id: 'mys-4', lens: 'mystery', name: 'Alibi Geography & Clock Check', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'No suspect or detective can appear in two distant districts within the same timestamped window.' },
  { id: 'mys-5', lens: 'mystery', name: 'Noir Cliché Filter', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'it was a dark and stormy night, dames like her, gut feeling told him everything', description: 'Keep detective narration concrete, tactile, and observation-driven rather than stock pulp.' },

  // THRILLER & ESPIONAGE (5)
  { id: 'thr-1', lens: 'thriller', name: 'Burned Asset & Safehouse Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'burned, compromised, surveilled, blown', tier_order: '', trigger_verbs: 'hid inside, extracted through,wired funds, met safely', unlock_chapter: 5, forbidden_phrase: '', description: 'Once a cover identity or safehouse is burned, operatives cannot use it cleanly without triggering a trap.' },
  { id: 'thr-2', lens: 'thriller', name: 'Mole Identity Chapter Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'allegiance', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 8, forbidden_phrase: 'double agent code, Vienna traitor, directorate mole', description: 'Keep the inside traitor unmasked until the Chapter 8 reversal.' },
  { id: 'thr-3', lens: 'thriller', name: 'Security Clearance Ladder', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'clearance', blocked_values: '', tier_order: 'Field Asset, Level 2 Analyst, Station Chief, Black-File Director', trigger_verbs: 'decrypted, authorized, unsealed, launched', unlock_chapter: 5, forbidden_phrase: '', description: 'Operatives cannot access classified archives or authorize strikes above their active clearance tier.' },
  { id: 'thr-4', lens: 'thriller', name: 'Ammo, Battery & Signal Realism', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'infinite signal, instant satellite hack', description: 'Comms, passports, vehicles, and injuries persist realistically across consecutive chapters.' },
  { id: 'thr-5', lens: 'thriller', name: 'Ticking-Clock Timestamp Discipline', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Countdown hours and transit times between cities must remain mathematically consistent.' },

  // SCI-FI & SPACE OPERA (6)
  { id: 'sf-1', lens: 'scifi', name: 'Vacuum & Depressurization Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'depressurized, vented, offline, breached', tier_order: '', trigger_verbs: 'breathed, unsealed helmet, walked unsuited, pressurized', unlock_chapter: 5, forbidden_phrase: '', description: 'Crew cannot enter or breathe unsuited inside compartments marked vented, breached, or offline.' },
  { id: 'sf-2', lens: 'scifi', name: 'Command Clearance Hierarchy', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'clearance', blocked_values: '', tier_order: 'Crewman, Ensign, Lieutenant, Commander, Admiral', trigger_verbs: 'overrode, scuttled, authorized orbital strike, unlocked AI core', unlock_chapter: 5, forbidden_phrase: '', description: 'Shipboard overrides and fleet directives require matching canonical command clearance.' },
  { id: 'sf-3', lens: 'scifi', name: 'Light-Delay & Transit Physics', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'instant galactic call, zero-lag subspace chat', description: 'Interplanetary communications and burns must honor light-speed delay and delta-v budgets.' },
  { id: 'sf-4', lens: 'scifi', name: 'Black-Box Origin Protocol Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 8, forbidden_phrase: 'Earth Directive Zero, Precursor Seed, Colony Mutiny Log', description: 'Keep classified mission telemetry locked until the mid-season discovery chapter.' },
  { id: 'sf-5', lens: 'scifi', name: 'Cybernetic Burnout Gate', rule_mode: 'state_gate', severity: 'REVIEW', target_predicate: 'status', blocked_values: 'EMP-fried, quarantined, neural-locked', tier_order: '', trigger_verbs: 'jacked in, spliced, interfaced, uploaded', unlock_chapter: 5, forbidden_phrase: '', description: 'Implants or decks disabled by EMP cannot interface until repaired in a med-bay.' },
  { id: 'sf-6', lens: 'scifi', name: 'Technobabble Hygiene Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'reverse the polarity, quantum flux capacitor, magic nanobots', description: 'Reject hand-wavy technobabble in favor of grounded engineering consequences.' },

  // EPIC & DARK FANTASY (6)
  { id: 'fan-1', lens: 'fantasy', name: 'Hard Magic Toll & Exhaustion Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'drained, warded, iron-bound, severed', tier_order: '', trigger_verbs: 'conjured, wove, channeled, summoned, transmuted', unlock_chapter: 5, forbidden_phrase: '', description: 'Casters who are drained, iron-bound, or severed cannot weave magic until restored.' },
  { id: 'fan-2', lens: 'fantasy', name: 'Arcane Order & Circle Cap', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'level_class', blocked_values: '', tier_order: 'Novice, Initiate, Adept, Magister, Archmage', trigger_verbs: 'cast High Working, unmade, bound sovereign, opened world-gate', unlock_chapter: 5, forbidden_phrase: '', description: 'Practitioners cannot cast High Workings above their canonical Circle without blood or relic sacrifice.' },
  { id: 'fan-3', lens: 'fantasy', name: 'Shattered / Lost Relic Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'shattered, dormant, unbonded, lost', tier_order: '', trigger_verbs: 'unsheathed, wielded, brandished, sounded', unlock_chapter: 5, forbidden_phrase: '', description: 'Relics marked shattered, dormant, or lost in another region cannot be wielded in battle.' },
  { id: 'fan-4', lens: 'fantasy', name: 'Royal Lineage & Prophecy Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'allegiance', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 7, forbidden_phrase: 'true heir of Ash, Seventh Signet, Dragon-sworn bastard', description: 'Keep royal parentage and prophecy twists hidden until the designated reveal chapter.' },
  { id: 'fan-5', lens: 'fantasy', name: 'Anachronism & Modern Idiom Guard', rule_mode: 'lexical_guard', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'okay, adrenaline rush, DNA, laser focus,firepower', description: 'Preserve pre-industrial fantasy diction by flagging modern scientific or corporate idioms.' },
  { id: 'fan-6', lens: 'fantasy', name: 'Sworn Oath Consequence Law', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'allegiance', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Breaking a sworn house or fey oath triggers an immediate canonical toll.' },

  // ROMANCE & ROMANTASY (5)
  { id: 'rom-1', lens: 'romantasy', name: 'Slow-Burn Relationship Pacing Ladder', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'relationship', blocked_values: '', tier_order: 'Sworn Rivals, grudging Allies, Guarded Trust, Confidants, Devoted', trigger_verbs: 'confessed love, kissed passionately, pledged forever, eloped', unlock_chapter: 5, forbidden_phrase: '', description: 'Prevent instant romance shortcuts—emotional milestones must match the active relationship stage.' },
  { id: 'rom-2', lens: 'romantasy', name: 'Unresolved Betrayal / Grudge Gate', rule_mode: 'state_gate', severity: 'REVIEW', target_predicate: 'relationship', blocked_values: 'sworn-rivals, betrayed, distrustful', tier_order: '', trigger_verbs: 'trusted blindly, shared secret cipher, surrendered weapon', unlock_chapter: 5, forbidden_phrase: '', description: 'While characters remain distrustful or betrayed, intimacy or vulnerability requires earned dramatic friction.' },
  { id: 'rom-3', lens: 'romantasy', name: 'Hidden Identity / Betrothal Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 6, forbidden_phrase: 'masked prince, secret betrothal contract, true soul-mark', description: 'Hold back hidden identity or bond reveals until the midpoint turn.' },
  { id: 'rom-4', lens: 'romantasy', name: 'Keepsake & Gift Continuity', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'owner', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Track who currently holds every letter, ring, locket, or cloak across scenes.' },
  { id: 'rom-5', lens: 'romantasy', name: 'Overwrought Trope Filter', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'moths to a flame, drowned in his eyes, electricity coursed through her veins', description: 'Keep romantic tension tactile, specific, and character-earned.' },

  // HORROR & GOTHIC (5)
  { id: 'hor-1', lens: 'horror', name: 'Containment & Salt-Ward Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'warded, consecrated, locked, salt-sealed', tier_order: '', trigger_verbs: 'crossed threshold, materialized inside, dragged through', unlock_chapter: 5, forbidden_phrase: '', description: 'Apparitions cannot cross a consecrated or salt-sealed threshold until a living character breaks the seal.' },
  { id: 'hor-2', lens: 'horror', name: 'Monster Exposure & Origin Lock', rule_mode: 'chapter_lock', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 7, forbidden_phrase: 'entity true form, asylum ritual 1924, cellar anatomy', description: 'Preserve dread by forbidding full anatomical explanation or lore exposition before Chapter 7.' },
  { id: 'hor-3', lens: 'horror', name: 'Psychological Unraveling Ladder', rule_mode: 'progression_cap', severity: 'REVIEW', target_predicate: 'sanity', blocked_values: '', tier_order: 'Grounded, Uneasy, Sleep-Deprived, Hallucinating, Possessed', trigger_verbs: 'heard chorus, blacked out, spoke in tongues', unlock_chapter: 5, forbidden_phrase: '', description: 'Escalate psychological symptoms gradually rather than jumping straight to full possession.' },
  { id: 'hor-4', lens: 'horror', name: 'Isolation & Dead-Signal Rule', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'called 911 easily, drove away safely', description: 'Once roads flood or lines fail, characters cannot summon outside rescue without overcoming the physical barrier.' },
  { id: 'hor-5', lens: 'horror', name: 'Cheap Jump-Scare Cliché Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'bloodcurdling scream, spine-chilling, hair stood on end', description: 'Build dread through uncanny sensory wrongness rather than stock adjectives.' },

  // HISTORICAL & BIOGRAPHICAL (5)
  { id: 'his-1', lens: 'historical', name: 'Period Material & Lexical Guard', rule_mode: 'lexical_guard', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'okay, feedback, mindset, traumatized, gaslighting, weekend', description: 'Block 20th/21st-century idioms and post-period technologies from historical prose.' },
  { id: 'his-2', lens: 'historical', name: 'Social Rank & Protocol Ladder', rule_mode: 'progression_cap', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: 'Apprentice, Journeyman, Guildmaster, Alderman, Privy Councillor', trigger_verbs: 'presided over, sealed royal writ, summoned parliament', unlock_chapter: 5, forbidden_phrase: '', description: 'Characters must act within the legal privileges of their current historical office or estate.' },
  { id: 'his-3', lens: 'historical', name: 'Exile & Attainder Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'allegiance', blocked_values: 'exiled, outlawed, excommunicated', tier_order: '', trigger_verbs: 'entered court openly, inherited estate, took communion', unlock_chapter: 5, forbidden_phrase: '', description: 'Exiled or outlawed figures cannot appear openly at court without disguise or royal pardon.' },
  { id: 'his-4', lens: 'historical', name: 'Sealed Codicil / Treaty Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 6, forbidden_phrase: 'secret codicil, forged succession seal', description: 'Hold archival document revelations until the chapter where the chest or chancery is opened.' },
  { id: 'his-5', lens: 'historical', name: 'Horse, Ship & Season Travel Realism', rule_mode: 'world_invariant', severity: 'REVIEW', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Letters and travellers move only at period horse-post or sailing speeds.' },

  // YOUNG ADULT & COMING-OF-AGE (4)
  { id: 'ya-1', lens: 'ya', name: 'Trial / Tournament Qualification Ladder', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: 'Unranked, Qualifier, Quarterfinalist, Finalist, Champion', trigger_verbs: 'entered Finals Arena, claimed Crown Trophy, unlocked Senior Vault', unlock_chapter: 5, forbidden_phrase: '', description: 'Protagonists must earn each tournament or academy tier sequentially.' },
  { id: 'ya-2', lens: 'ya', name: 'Grounded / Suspended Access Gate', rule_mode: 'state_gate', severity: 'REVIEW', target_predicate: 'status', blocked_values: 'suspended, curfew-locked, confiscated', tier_order: '', trigger_verbs: 'drove legally, badged into lab, texted from phone', unlock_chapter: 5, forbidden_phrase: '', description: 'Confiscated items or revoked hall passes force creative workarounds on the page.' },
  { id: 'ya-3', lens: 'ya', name: 'Best-Friend Secret Reveal Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'relationship', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 6, forbidden_phrase: 'anonymous tipster name, leaked scholarship file', description: 'Protect the midpoint friendship test until Chapter 6.' },
  { id: 'ya-4', lens: 'ya', name: 'Authentic Voice & Anti-Preachy Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'fellow teenagers, lesson learned that day, moral of the story', description: 'Keep YA voice immediate and lived-in without adult moralizing.' },

  // CHILDREN'S & MIDDLE GRADE (5)
  { id: 'kid-1', lens: 'childrens', name: 'Age-Safe Language & Tone Guard', rule_mode: 'lexical_guard', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'damn, hell, graphic gore, explicit', description: 'Strictly enforce child-safe, age-appropriate language and imagery across every draft.' },
  { id: 'kid-2', lens: 'childrens', name: 'Pocket Treasure & Helper State Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'asleep, lost, out-of-glow, locked', tier_order: '', trigger_verbs: 'lit the tunnel, unlocked the clocktower, flew across', unlock_chapter: 5, forbidden_phrase: '', description: 'Magical helpers or pocket treasures cannot solve an obstacle while lost or asleep.' },
  { id: 'kid-3', lens: 'childrens', name: 'Kid-Protagonist Agency Law', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'adults fixed everything', description: 'Young protagonists must solve the core puzzle through their own curiosity, teamwork, and courage—never rescued passively by adults.' },
  { id: 'kid-4', lens: 'childrens', name: 'Secret Map Final Riddle Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'Whispering Bell Tower password, Third Acorn Key', description: 'Save the final treasure-map answer until the climax chapter.' },
  { id: 'kid-5', lens: 'childrens', name: 'Explorer Badge Progression', rule_mode: 'progression_cap', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: 'Clue Finder, Map Reader, Bridge Builder, Lantern Keeper', trigger_verbs: 'opened Starlight Gate, rang Great Bell', unlock_chapter: 5, forbidden_phrase: '', description: 'Each chapter adventure builds the skills needed for the final gate.' },

  // COMEDY, COZY & SATIRE (4)
  { id: 'com-1', lens: 'comedy', name: 'Swapped / Disguised Prop Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'swapped, disguised, mislabeled, missing', tier_order: '', trigger_verbs: 'authenticated, awarded first prize, read true speech', unlock_chapter: 5, forbidden_phrase: '', description: 'While two bags, letters, or cakes are swapped, characters act on the mistaken item until the reveal.' },
  { id: 'com-2', lens: 'comedy', name: 'Punchline & Inspector Reveal Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 6, forbidden_phrase: 'undercover food critic, real mayor identity', description: 'Hold the comic unmasking until peak chaos in Chapter 6.' },
  { id: 'com-3', lens: 'comedy', name: 'Escalating Fiasco Meter', rule_mode: 'progression_cap', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: 'Tiny Fib, Double Booking, Town Rumor, Full Banquet Chaos', trigger_verbs: 'confessed publicly, evacuated hall', unlock_chapter: 5, forbidden_phrase: '', description: 'Escalate comic complications step by step before the public payoff.' },
  { id: 'com-4', lens: 'comedy', name: 'Cozy Stakes Safety Law', rule_mode: 'lexical_guard', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'brutal torture, bleak nihilism', description: 'Keep tonal warmth and wit intact without jarring grimdark detours.' },

  // NON-FICTION, MEMOIR & BUSINESS (4)
  { id: 'nf-1', lens: 'nonfiction', name: 'Verified Source & Attribution Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'unverified, off-the-record, embargoed', tier_order: '', trigger_verbs: 'quoted by name, cited as fact, published figure', unlock_chapter: 5, forbidden_phrase: '', description: 'Off-the-record or unverified notes cannot be quoted as named canonical fact.' },
  { id: 'nf-2', lens: 'nonfiction', name: 'Chronological Date & Metric Integrity', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'location', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Every named person, company metric, city, and year must stay consistent across chapters.' },
  { id: 'nf-3', lens: 'nonfiction', name: 'Weasel-Word & Fluff Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'in today\'s fast-paced world, delve into, paradigm shift, synergy', description: 'Eliminate generic business/AI filler in favor of crisp evidence and concrete stories.' },
  { id: 'nf-4', lens: 'nonfiction', name: 'Concept Prerequisite Progression', rule_mode: 'progression_cap', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: 'Case Story, Core Principle, Operational Model, Strategic Synthesis', trigger_verbs: 'synthesized framework, applied advanced model', unlock_chapter: 5, forbidden_phrase: '', description: 'Ground each chapter in a concrete human case before abstracting the framework.' },

  // LITRPG & PROGRESSION SYSTEM (5)
  { id: 'rpg-1', lens: 'litrpg', name: 'Rank & Class Progression Cap', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'level_class', blocked_values: '', tier_order: 'Rank F, Rank E, Rank D, Rank C, Rank B, Rank A, Rank S', trigger_verbs: 'soloed, cast Mythic Skill, equipped S-Rank, cleared Floor', unlock_chapter: 5, forbidden_phrase: '', description: 'Delvers cannot cast skills or equip soulbound gear above their active Rank.' },
  { id: 'rpg-2', lens: 'litrpg', name: 'Mana Depletion & Cooldown Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'cooldown, mana-empty, silenced, debuffed', tier_order: '', trigger_verbs: 'cast, blinked, summoned, triggered ultimate', unlock_chapter: 5, forbidden_phrase: '', description: 'Skills on cooldown or silenced characters cannot fire active abilities.' },
  { id: 'rpg-3', lens: 'litrpg', name: 'Inventory & Loot Ownership Audit', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'owner', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Consumables spent in earlier fights cannot reappear in inventory unless restocked.' },
  { id: 'rpg-4', lens: 'litrpg', name: 'System Architect Twist Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 8, forbidden_phrase: 'Administrator Zero, Earth Tutorial Truth', description: 'Gate meta-system lore reveals until Floor 10 / Chapter 8.' },
  { id: 'rpg-5', lens: 'litrpg', name: 'Stat-Dump Pacing Guard', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'unabridged 40-line stat table', description: 'Show only changed stats during combat scenes so tension never stalls.' },

  // CULTIVATION, XIANXIA & WUXIA (5)
  { id: 'cul-1', lens: 'cultivation', name: 'Cultivation Realm Progression Cap', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'cultivation_realm', blocked_values: '', tier_order: 'Qi Condensation, Foundation Establishment, Golden Core, Nascent Soul, Soul Transformation', trigger_verbs: 'unleashed domain, refined soul-flame, tore void, suppressed elder', unlock_chapter: 5, forbidden_phrase: '', description: 'Cultivators cannot invoke techniques belonging to higher realms without recorded breakthrough.' },
  { id: 'cul-2', lens: 'cultivation', name: 'Meridian Injury & Qi Deviation Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'crippled, qi-deviated, sealed-dantian', tier_order: '', trigger_verbs: 'channeled qi, flew on sword, formed seal', unlock_chapter: 5, forbidden_phrase: '', description: 'A cultivator with sealed meridians or Qi deviation cannot channel spiritual force until healed.' },
  { id: 'cul-3', lens: 'cultivation', name: 'Consumed Elixir & Talisman Ledger', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'consumed, burned, shattered', tier_order: '', trigger_verbs: 'swallowed, crushed talisman, uncorked', unlock_chapter: 5, forbidden_phrase: '', description: 'Single-use pills and talismans cannot be used twice once expended.' },
  { id: 'cul-4', lens: 'cultivation', name: 'Upper-Realm Secret Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 9, forbidden_phrase: 'Ascension Gate Lie, Ancestral Blood Seal', description: 'Keep sect founder secrets locked until the inner-sect arc.' },
  { id: 'cul-5', lens: 'cultivation', name: 'Modern Slang Guard (Jianghu Diction)', rule_mode: 'lexical_guard', severity: 'ADVISORY', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'okay, guys, boss fight, HP bar, respawn', description: 'Keep classical martial/immortal register clean of game/modern slang.' },

  // CURRICULUM & TEXTBOOKS (4)
  { id: 'cur-1', lens: 'curriculum', name: 'Strict Prerequisite Concept Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'unintroduced, locked, future-unit', tier_order: '', trigger_verbs: 'assumed mastery, quizzed on, derived from', unlock_chapter: 5, forbidden_phrase: '', description: 'Assessments and worked examples may only rely on concepts introduced in ready prerequisite lessons.' },
  { id: 'cur-2', lens: 'curriculum', name: 'Bloom Taxonomy Scaffolding Ladder', rule_mode: 'progression_cap', severity: 'REVIEW', target_predicate: 'status', blocked_values: '', tier_order: 'Recall & Intuition, Worked Example, Guided Practice, Synthesis Proof', trigger_verbs: 'assigned unguided proof, tested edge-case synthesis', unlock_chapter: 5, forbidden_phrase: '', description: 'Introduce intuition and worked examples before multi-step synthesis problems.' },
  { id: 'cur-3', lens: 'curriculum', name: 'Notation & Symbol Consistency', rule_mode: 'world_invariant', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: '', description: 'Every variable, unit symbol, and technical definition stays identical across lessons and quizzes.' },
  { id: 'cur-4', lens: 'curriculum', name: 'Answer-Key Spoiler Guard', rule_mode: 'lexical_guard', severity: 'BLOCKING', target_predicate: 'status', blocked_values: '', tier_order: '', trigger_verbs: '', unlock_chapter: 5, forbidden_phrase: 'ANSWER_KEY_INLINE, instructor-only note', description: 'Prevent internal instructor notes from leaking into student-facing lesson bodies.' }
];

function detectGenreKey(text = '', isCurriculum = false, explicitKey = '') {
  return resolveArenaKey(text, isCurriculum ? 'curriculum' : 'narrative', explicitKey);
}

function getGenreLens(text = '', isCurriculum = false, explicitKey = '') {
  const key = detectGenreKey(text, isCurriculum, explicitKey);
  return getArenaByKey(key, isCurriculum ? 'curriculum' : 'narrative');
}

function getRulesForGenre(key = 'literary') {
  const exact = GENRE_RULE_CATALOG.filter((r) => r.lens === key);
  if (exact.length > 0) return exact;
  return GENRE_RULE_CATALOG.filter((r) => r.lens === 'literary');
}

module.exports = {
  AUDIENCE_SPECTRUM,
  GENRE_LENSES,
  GENRE_ARENAS,
  GENRE_RULE_CATALOG,
  resolveArenaKey,
  getArenaByKey,
  detectGenreKey,
  getGenreLens,
  getRulesForGenre
};
