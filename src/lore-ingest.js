'use strict';
const { id, now, toInt, HttpError } = require('./util');
const { transaction } = require('./db');
const { requirePermission } = require('./auth');
const engine = require('./engine');
const { getProviderConfig, chatCompletion, recordUsage } = require('./provider');
const { resolveArenaKey, getArenaByKey, AUDIENCE_SPECTRUM } = require('./rule-catalog');

const COMMON_STOP_WORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Their', 'Then', 'They', 'When', 'Where', 'While', 'What', 'Which', 'Who',
  'After', 'Before', 'During', 'Beneath', 'Beyond', 'Inside', 'Outside', 'Across', 'Through', 'Under', 'Above', 'Around', 'Between',
  'Every', 'Each', 'Some', 'Many', 'Most', 'Other', 'Another', 'Such', 'Only', 'Even', 'Still', 'Just', 'Soon', 'Later', 'Once',
  'Chapter', 'Chapters', 'Part', 'Book', 'Act', 'Scene', 'Prologue', 'Epilogue', 'Synopsis', 'Lore', 'World', 'Plot', 'Outline',
  'Characters', 'Character', 'Cast', 'Items', 'Item', 'Objects', 'Object', 'Locations', 'Location', 'Places', 'Place', 'Settings',
  'Rules', 'Rule', 'Notes', 'Summary', 'Genre', 'Audience', 'Tone', 'Theme', 'Premise', 'Conflict', 'Ending', 'Beginning',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Morning', 'Afternoon', 'Evening', 'Night', 'Midnight', 'Dawn', 'Dusk', 'Noon', 'Today', 'Tomorrow', 'Yesterday',
  'His', 'Her', 'Hers', 'Him', 'She', 'He', 'You', 'Your', 'Our', 'We', 'Its', 'But', 'And', 'For', 'Nor', 'Yet', 'With', 'From', 'Into', 'Upon',
  'However', 'Therefore', 'Meanwhile', 'Suddenly', 'Finally', 'Instead', 'Although', 'Because', 'Unless', 'Until', 'Without', 'Within'
]);

const HONORIFICS = [
  'Inspector', 'Detective', 'Captain', 'Commander', 'General', 'Admiral', 'Colonel', 'Major', 'Lieutenant', 'Sergeant', 'Officer',
  'Doctor', 'Dr\\.', 'Professor', 'Prof\\.', 'Master', 'Mistress', 'Lord', 'Lady', 'King', 'Queen', 'Prince', 'Princess', 'Duke', 'Duchess',
  'Baron', 'Count', 'Countess', 'Sir', 'Dame', 'Elder', 'Sister', 'Brother', 'Father', 'Mother', 'Aunt', 'Uncle', 'Grandmother', 'Grandfather',
  'Magistrate', 'Warden', 'Chancellor', 'Archivist', 'Agent', 'Director', 'Judge', 'Mayor', 'Coach', 'Principal', 'Mr\\.', 'Mrs\\.', 'Ms\\.', 'Miss'
];

const KEY_ITEM_NOUNS = [
  'compass', 'astrolabe', 'sextant', 'ledger', 'journal', 'diary', 'notebook', 'manuscript', 'grimoire', 'tome', 'chronicle', 'scroll',
  'charter', 'treaty', 'dossier', 'archive', 'sword', 'blade', 'dagger', 'saber', 'rapier', 'spear', 'bow', 'rifle', 'pistol', 'revolver',
  'shield', 'armor', 'cloak', 'lantern', 'lamp', 'telescope', 'camera', 'violin', 'cello', 'music box', 'locket', 'amulet', 'talisman',
  'pendant', 'medallion', 'crown', 'scepter', 'chalice', 'cauldron', 'staff', 'wand', 'orb', 'relic', 'artifact', 'satchel', 'backpack',
  'briefcase', 'trunk', 'chest', 'map', 'atlas', 'blueprint', 'datapad', 'drive', 'black-box', 'beacon', 'scanner', 'transceiver', 'tether'
];

const MICRO_OBJECT_NOUNS = [
  'key', 'latchkey', 'passkey', 'keycard', 'ring', 'signet', 'coin', 'token', 'ticket', 'receipt', 'stub', 'boarding pass', 'passport',
  'letter', 'note', 'postcard', 'envelope', 'ribbon', 'bookmark', 'button', 'cufflink', 'brooch', 'hairpin', 'pin', 'badge', 'whistle',
  'watch', 'pocket watch', 'stopwatch', 'wristwatch', 'cup', 'teacup', 'mug', 'glass', 'vial', 'flask', 'bottle', 'pill', 'tin',
  'matchbox', 'lighter', 'candle', 'seal', 'wax seal', 'stamp', 'photograph', 'polaroid', 'cassette', 'tape', 'chip', 'flash drive',
  'sim card', 'phone', 'burner phone', 'earbud', 'pen', 'fountain pen', 'quill', 'pencil', 'chalk', 'marble', 'acorn', 'feather',
  'shell', 'pebble', 'spectacles', 'glasses', 'handkerchief', 'scarf', 'glove', 'thimble', 'needle', 'mirror', 'shard', 'fragment'
];

const PLACE_SUFFIX_NOUNS = [
  'house', 'manor', 'estate', 'palace', 'castle', 'citadel', 'keep', 'tower', 'watchtower', 'treehouse', 'cottage', 'cabin', 'apartment', 'flat',
  'room', 'parlor', 'study', 'library', 'archive', 'vault', 'cellar', 'basement', 'attic', 'conservatory', 'kitchen', 'hall', 'ballroom',
  'corridor', 'stairwell', 'balcony', 'rooftop', 'courtyard', 'garden', 'square', 'plaza', 'market', 'bazaar', 'street', 'lane', 'alley',
  'avenue', 'road', 'bridge', 'gate', 'harbor', 'harbour', 'port', 'dock', 'wharf', 'pier', 'quay', 'station', 'platform', 'terminal',
  'airport', 'cafe', 'café', 'coffeehouse', 'tavern', 'inn', 'hotel', 'bookshop', 'bookstore', 'shop', 'bakery', 'precinct', 'courtroom',
  'hospital', 'ward', 'clinic', 'asylum', 'laboratory', 'lab', 'observatory', 'academy', 'school', 'campus', 'gymnasium', 'stadium',
  'church', 'chapel', 'cathedral', 'temple', 'shrine', 'monastery', 'sanctuary', 'abbey', 'forest', 'woods', 'grove', 'valley', 'canyon',
  'gorge', 'mountain', 'peak', 'ridge', 'cliff', 'island', 'bay', 'cove', 'lagoon', 'river', 'lake', 'marsh', 'moor', 'desert',
  'deck', 'airlock', 'hangar', 'bridge', 'sector', 'outpost', 'colony', 'dome', 'relay', 'dungeon', 'grotto', 'cavern', 'pavilion', 'village', 'town', 'city', 'kingdom', 'realm'
];

const FACTION_NOUNS = [
  'guild', 'order', 'house', 'clan', 'sect', 'court', 'council', 'ministry', 'directorate', 'agency', 'bureau', 'precinct', 'syndicate',
  'cartel', 'company', 'corporation', 'authority', 'alliance', 'coalition', 'federation', 'fleet', 'regiment', 'guard', 'watch',
  'committee', 'club', 'society', 'foundation', 'institute', 'academy', 'church', 'parish', 'family', 'household', 'dynasty', 'team', 'crew'
];

const TIME_PATTERNS = [
  /\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\b/,
  /\b(before dawn|at dawn|sunrise|early morning|mid-morning|noon|midday|late afternoon|dusk|twilight|sunset|midnight|after midnight|dead of night)\b/i,
  /\b(Day\s+\d+|Night\s+\d+|Hour\s+\d+|Year\s+\d{3,4}|(?:Spring|Summer|Autumn|Fall|Winter)\s*(?:of\s+\d{4})?)\b/i,
  /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+(?:morning|afternoon|evening|night))?\b/i
];

function cleanStr(s, max = 300) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function titleWords(s) {
  return String(s || '')
    .trim()
    .split(/\s+/)
    .map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '')
    .join(' ');
}

function escapeRe(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectAudienceFromText(text, arenaKey, explicitAudience = '') {
  if (explicitAudience && explicitAudience.trim()) return explicitAudience.trim();
  const s = String(text || '').toLowerCase();
  if (/\b(ages?\s*[3-7]|picture\s+book|bedtime\s+story|early\s+reader|preschool|kindergarten)\b/.test(s)) {
    return 'Early Readers & Children (Ages 4–8)';
  }
  if (/\b(middle\s+grade|ages?\s*(?:8|9|10|11|12)|fifth\s+grade|sixth\s+grade|ten-year-old|eleven-year-old|twelve-year-old)\b/.test(s) || arenaKey === 'childrens') {
    return 'Middle Grade (Ages 8–12)';
  }
  if (/\b(young\s+adult|\bya\b|teen|teenager|high\s+school|sixteen-year-old|seventeen-year-old|ages?\s*1[3-8])\b/.test(s) || arenaKey === 'ya') {
    return 'Young Adult (Ages 13–18)';
  }
  if (/\b(new\s+adult|college|university\s+student|twentysomething|ages?\s*18[-–]25)\b/.test(s)) {
    return 'New Adult (Ages 18–25)';
  }
  if (arenaKey === 'nonfiction' || arenaKey === 'curriculum') {
    return 'Academic / General Non-Fiction';
  }
  if (/\b(all\s+ages|family\s+read)\b/.test(s)) {
    return 'All Ages / Family';
  }
  return 'Adult';
}

function splitSentences(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * Multi-pass deterministic external Lore, Synopsis, Outline & Plot Prose Analyzer.
 * Organically adapts to structured notes, character sheets, chapter outlines, or raw prose.
 */
function parseExternalLoreDeterministic(rawText, { domain = 'narrative', arenaHint = '', audienceHint = '' } = {}) {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new HttpError(422, 'EMPTY_LORE_TEXT', 'Paste your story idea, synopsis, lore bible, or chapter notes first.');
  }

  const lines = normalized.split('\n');
  let extractedTitle = '';
  let extractedSubtitle = '';
  let explicitGenre = '';
  let explicitAudience = audienceHint || '';
  let explicitPov = '';
  let explicitTense = '';
  let explicitTone = '';

  // 1. Header / Metadata scan
  for (const rawLine of lines.slice(0, 25)) {
    const line = rawLine.trim();
    const mTitle = line.match(/^(?:#\s+|(?:Book\s+)?Title\s*:\s*)(.+)$/i);
    if (mTitle && !extractedTitle && !/^(chapter|part|act|characters?|lore|synopsis|outline)\b/i.test(mTitle[1].trim())) {
      extractedTitle = cleanStr(mTitle[1].replace(/^["']|["']$/g, ''), 100);
      continue;
    }
    const mSub = line.match(/^(?:Subtitle|Series|Tagline)\s*:\s*(.+)$/i);
    if (mSub && !extractedSubtitle) { extractedSubtitle = cleanStr(mSub[1], 120); continue; }
    const mGen = line.match(/^(?:Genre|Arena|Category)\s*:\s*(.+)$/i);
    if (mGen && !explicitGenre) { explicitGenre = cleanStr(mGen[1], 80); continue; }
    const mAud = line.match(/^(?:Audience|Age\s*Group|Readers)\s*:\s*(.+)$/i);
    if (mAud && !explicitAudience) { explicitAudience = cleanStr(mAud[1], 80); continue; }
    const mPov = line.match(/^(?:POV|Point\s*of\s*View)\s*:\s*(.+)$/i);
    if (mPov && !explicitPov) { explicitPov = cleanStr(mPov[1], 40); continue; }
    const mTone = line.match(/^(?:Tone|Mood|Atmosphere|Voice)\s*:\s*(.+)$/i);
    if (mTone && !explicitTone) { explicitTone = cleanStr(mTone[1], 140); continue; }
  }

  const arenaKey = resolveArenaKey(`${explicitGenre} ${arenaHint} ${normalized}`, domain, arenaHint);
  const arena = getArenaByKey(arenaKey, domain);
  const audience = detectAudienceFromText(normalized, arenaKey, explicitAudience);
  const audProfile = AUDIENCE_SPECTRUM.find(a => a.key === audience) || AUDIENCE_SPECTRUM[4];

  const firstPersonHits = (normalized.match(/\b(I|my|myself)\b/g) || []).length;
  const pov = explicitPov
    ? (/first/i.test(explicitPov) ? 'First Person' : /omni/i.test(explicitPov) ? 'Omniscient' : /multi/i.test(explicitPov) ? 'Multiple POV' : 'Close Third')
    : (firstPersonHits >= 6 ? 'First Person' : arena.defaults.pov || 'Close Third');
  const presentHits = (normalized.match(/\b(walks|says|reaches|opens|stands|watches|steps|runs)\b/g) || []).length;
  const tense = explicitTense
    ? (/present/i.test(explicitTense) ? 'Present' : 'Past')
    : (presentHits >= 5 ? 'Present' : arena.defaults.tense || 'Past');

  // Maps for deduplicated extraction
  const charMap = new Map();
  const itemMap = new Map();
  const objectMap = new Map();
  const placeMap = new Map();
  const factionMap = new Map();
  const rulesList = [];

  const placeNounSet = new Set(PLACE_SUFFIX_NOUNS.map(x => x.toLowerCase()));
  const factionNounSet = new Set(FACTION_NOUNS.map(x => x.toLowerCase()));

  const upsertMap = (map, rawName, defaults) => {
    const clean = String(rawName || '')
      .replace(/^[\s\-*•\d.)"'“”‘’[\]()]+|[\s"'“”‘’.,!?;:)\]]+$/g, '')
      .replace(/'s$/i, '')
      .trim();
    if (!clean || clean.length < 2 || clean.length > 64) return null;
    const firstWord = clean.split(/\s+/)[0];
    if (clean.split(/\s+/).length === 1 && COMMON_STOP_WORDS.has(firstWord)) return null;
    if (/^(chapter|scene|act|part|book|section)\s+\d+/i.test(clean)) return null;
    const key = clean.toLowerCase();
    if (map.has(key)) {
      const cur = map.get(key);
      if (defaults.summary && (!cur.summary || defaults.summary.length > cur.summary.length)) cur.summary = defaults.summary;
      if (defaults.alias && !cur.alias) cur.alias = defaults.alias;
      if (defaults.subtype && !cur.subtype) cur.subtype = defaults.subtype;
      if (defaults.owner && !cur.owner) cur.owner = defaults.owner;
      return cur;
    }
    const entry = {
      canonical_name: clean,
      kind: defaults.kind,
      subtype: defaults.subtype || '',
      importance: defaults.importance || 'supporting',
      summary: cleanStr(defaults.summary || '', 260),
      alias: cleanStr(defaults.alias || '', 60),
      voice_notes: cleanStr(defaults.voice_notes || '', 200),
      fact_predicate: defaults.fact_predicate || (defaults.kind === 'Character' ? 'liveness' : 'status'),
      fact_value: defaults.fact_value || (defaults.kind === 'Character' ? 'alive' : defaults.kind === 'Place' ? 'active' : 'intact'),
      owner: defaults.owner || ''
    };
    map.set(key, entry);
    return entry;
  };

  // 2. Section-aware bullet/definition scan + Explicit Chapter block collection
  let currentSection = 'general';
  const explicitChapters = [];
  let activeChapterBuf = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Detect explicit Chapter / Prologue / Act headings
    const chHead = line.match(/^(?:#{1,4}\s*)?(?:Chapter|Ch\.?|Episode|Unit|Part)\s*(\d+|[IVXLC]+)\s*[:\-–—.]?\s*(.*)$/i)
      || line.match(/^(?:#{1,4}\s*)?(Prologue|Epilogue)\s*[:\-–—.]?\s*(.*)$/i);
    if (chHead) {
      if (activeChapterBuf) explicitChapters.push(activeChapterBuf);
      const rawNum = chHead[1];
      const pos = /^\d+$/.test(rawNum) ? Number(rawNum) : explicitChapters.length + 1;
      const chTitle = cleanStr(chHead[2] || (rawNum === 'Prologue' ? 'Prologue' : `Chapter ${pos}`), 100);
      activeChapterBuf = { story_position: pos, title: chTitle, rawLines: [] };
      currentSection = 'chapters';
      continue;
    }

    // Detect section headers (# Characters, ## Locations, Items & Objects:, Rules:, etc.)
    const secHead = line.match(/^(?:#{1,4}\s*|\*\*)?(Characters?|Cast|Dramatis Personae|Protagonists?|Suspects?|Items?|Relics?|Weapons?|Artifacts?|Tiny Objects?|Objects?|Props?|Clues?|Locations?|Places?|Settings?|Areas?|Rooms?|World|Factions?|Groups?|Houses?|Orders?|Rules?|Laws?|Constraints?|Secrets?|Synopsis|Plot|Storyline)(?:\*\*)?\s*:?\s*$/i);
    if (secHead) {
      const sk = secHead[1].toLowerCase();
      if (activeChapterBuf && !/chapter/i.test(sk)) {
        explicitChapters.push(activeChapterBuf);
        activeChapterBuf = null;
      }
      if (/character|cast|personae|protagonist|suspect/.test(sk)) currentSection = 'characters';
      else if (/tiny|object|prop|clue/.test(sk)) currentSection = 'objects';
      else if (/item|relic|weapon|artifact/.test(sk)) currentSection = 'items';
      else if (/location|place|setting|area|room/.test(sk)) currentSection = 'places';
      else if (/faction|group|house|order/.test(sk)) currentSection = 'factions';
      else if (/rule|law|constraint|secret/.test(sk)) currentSection = 'rules';
      else currentSection = 'general';
      continue;
    }

    if (activeChapterBuf) {
      activeChapterBuf.rawLines.push(line);
    }

    // Parse bullet or "Name — description" lines inside categorized sections
    const bulletMatch = line.match(/^(?:[-*•]|\d+[.)])\s*\*\*?([^*:—–\-]{2,55})\*\*?\s*(?:\(([^)]{2,45})\))?\s*[:—–\-]\s*(.+)$/)
      || line.match(/^(?:[-*•]|\d+[.)])\s*([A-Z][^:—–\-]{1,50}?)\s*(?:\(([^)]{2,45})\))?\s*[:—–\-]\s*(.+)$/);

    if (bulletMatch && currentSection !== 'chapters') {
      const bName = bulletMatch[1].trim();
      const bParen = (bulletMatch[2] || '').trim();
      const bDesc = bulletMatch[3].trim();
      if (currentSection === 'characters') {
        upsertMap(charMap, bName, {
          kind: 'Character',
          subtype: bParen || 'Cast Member',
          importance: charMap.size < 3 ? 'major' : 'supporting',
          summary: bDesc,
          alias: bName.includes(' ') ? bName.split(/\s+/)[0] : ''
        });
        continue;
      }
      if (currentSection === 'items') {
        upsertMap(itemMap, bName, { kind: 'Item', subtype: bParen || 'Key Item', importance: 'major', summary: bDesc });
        continue;
      }
      if (currentSection === 'objects') {
        upsertMap(objectMap, bName, { kind: 'Object', subtype: bParen || 'Micro-Object / Prop', importance: 'micro', summary: bDesc });
        continue;
      }
      if (currentSection === 'places') {
        upsertMap(placeMap, bName, { kind: 'Place', subtype: bParen || 'Location / Area', importance: 'major', summary: bDesc });
        continue;
      }
      if (currentSection === 'factions') {
        upsertMap(factionMap, bName, { kind: 'Faction', subtype: bParen || 'Group', importance: 'supporting', summary: bDesc });
        continue;
      }
      if (currentSection === 'rules') {
        rulesList.push({
          name: cleanStr(bName, 80),
          rule_mode: /\bchapter\s*\d+/i.test(bDesc) ? 'chapter_lock' : /\bcannot|must not|forbidden/i.test(bDesc) ? 'state_gate' : 'world_invariant',
          severity: 'BLOCKING',
          unlock_chapter: Number((bDesc.match(/\bchapter\s*(\d+)/i) || [])[1]) || 5,
          description: cleanStr(bDesc, 220)
        });
        continue;
      }
    } else if (currentSection === 'rules' && /^(?:[-*•]|\d+[.)])\s+(.+)/.test(line)) {
      const rText = line.replace(/^(?:[-*•]|\d+[.)])\s+/, '').trim();
      if (rText.length >= 10) {
        rulesList.push({
          name: cleanStr(rText.split(/[:.—–-]/)[0], 64) || `Lore Rule #${rulesList.length + 1}`,
          rule_mode: /\bchapter\s*\d+/i.test(rText) ? 'chapter_lock' : 'world_invariant',
          severity: 'REVIEW',
          unlock_chapter: Number((rText.match(/\bchapter\s*(\d+)/i) || [])[1]) || 5,
          description: cleanStr(rText, 220)
        });
      }
    }
  }
  if (activeChapterBuf) explicitChapters.push(activeChapterBuf);

  // 3. Organic NLP / Heuristic Extraction across the ENTIRE text (catches prose, synopses & inline mentions)
  const allSentences = splitSentences(normalized);

  // 3a. Titled & Multi-word Proper Names -> Characters, Places, or Factions
  const honorificRe = new RegExp(`\\b((?:${HONORIFICS.join('|')})\\s+[A-Z][a-zA-Z'-]+(?:\\s+[A-Z][a-zA-Z'-]+)?)\\b`, 'g');
  const properPhraseRe = /\b([A-Z][a-z]{2,}(?:\s+(?:of|the|de|van|von|al|st\.))?\s+[A-Z][a-zA-Z'-]{2,}(?:\s+[A-Z][a-zA-Z'-]{2,})?)\b/g;

  let m;
  while ((m = honorificRe.exec(normalized)) !== null) {
    const full = m[1].trim();
    const sent = allSentences.find(s => s.includes(full)) || '';
    upsertMap(charMap, full, {
      kind: 'Character',
      subtype: full.split(/\s+/)[0].replace(/\./g, ''),
      importance: charMap.size < 3 ? 'major' : 'supporting',
      summary: cleanStr(sent, 200)
    });
  }

  while ((m = properPhraseRe.exec(normalized)) !== null) {
    const phrase = m[1].trim();
    const parts = phrase.split(/\s+/);
    if (COMMON_STOP_WORDS.has(parts[0])) continue;
    const lastLower = parts[parts.length - 1].toLowerCase();
    const firstLower = parts[0].toLowerCase();
    const sent = allSentences.find(s => s.includes(phrase)) || '';
    if (placeNounSet.has(lastLower) || placeNounSet.has(firstLower)) {
      upsertMap(placeMap, phrase, { kind: 'Place', subtype: titleWords(lastLower), importance: placeMap.size < 3 ? 'major' : 'supporting', summary: cleanStr(sent, 200) });
    } else if (factionNounSet.has(lastLower) || factionNounSet.has(firstLower)) {
      upsertMap(factionMap, phrase, { kind: 'Faction', subtype: titleWords(lastLower), importance: 'supporting', summary: cleanStr(sent, 200) });
    } else if (!Array.from(charMap.keys()).some(k => k.includes(phrase.toLowerCase()))) {
      // Check if phrase looks like a Named Item ("The Brass Compass", "Starlight Key")
      if ([...KEY_ITEM_NOUNS, ...MICRO_OBJECT_NOUNS].includes(lastLower)) {
        const isMicro = MICRO_OBJECT_NOUNS.includes(lastLower);
        upsertMap(isMicro ? objectMap : itemMap, phrase, {
          kind: isMicro ? 'Object' : 'Item',
          subtype: isMicro ? 'Named Tiny Object' : 'Named Item',
          importance: isMicro ? 'micro' : 'major',
          summary: cleanStr(sent, 200)
        });
      } else {
        upsertMap(charMap, phrase, {
          kind: 'Character',
          subtype: charMap.size === 0 ? 'Protagonist' : 'Character',
          importance: charMap.size < 3 ? 'major' : 'supporting',
          summary: cleanStr(sent, 200),
          alias: parts[0].length >= 3 ? parts[0] : ''
        });
      }
    }
  }

  // Single-word Character names followed by active story verbs or appositives (e.g. "Maya, a young clockmaker," or "Maya unlocks...")
  const singleCharRe = /\b([A-Z][a-z]{2,14})(?:,\s+(?:a|an|the)\s+([^,.]{3,45}),|\s+(?:said|asked|replied|whispered|found|discovered|carries|carried|holds|held|stole|hid|opened|unlocked|entered|fled|investigated|must|wants|needs|discovers|finds|takes|keeps))\b/g;
  while ((m = singleCharRe.exec(normalized)) !== null) {
    const nm = m[1];
    if (COMMON_STOP_WORDS.has(nm)) continue;
    const alreadySub = Array.from(charMap.values()).some(c => c.canonical_name.toLowerCase().split(/\s+/).includes(nm.toLowerCase()));
    if (!alreadySub) {
      const sent = allSentences.find(s => new RegExp(`\\b${escapeRe(nm)}\\b`).test(s)) || '';
      upsertMap(charMap, nm, {
        kind: 'Character',
        subtype: m[2] ? cleanStr(m[2], 50) : (charMap.size === 0 ? 'Protagonist' : 'Character'),
        importance: charMap.size < 3 ? 'major' : 'supporting',
        summary: cleanStr(sent, 200)
      });
    }
  }

  // 3b. Extract Key Items AND Tiny Everyday Objects / Props (with descriptive modifiers & ownership!)
  const modStop = new Set(['the', 'a', 'an', 'his', 'her', 'their', 'my', 'our', 'its', 'this', 'that', 'these', 'those', 'into', 'from', 'with', 'upon', 'inside', 'under', 'over', 'every', 'each', 'some', 'any', 'two', 'three']);
  const scanNounList = (nounList, targetMap, kind, defaultSubtype, defaultImp) => {
    const sorted = [...nounList].sort((a, b) => b.length - a.length);
    const re = new RegExp(`\\b(?:([A-Z][a-z]+)'s\\s+)?(?:([a-zA-Z-]{3,15})\\s+)?(?:([a-zA-Z-]{3,15})\\s+)?(${sorted.map(escapeRe).join('|')})\\b`, 'gi');
    let match;
    while ((match = re.exec(normalized)) !== null) {
      const possOwner = (match[1] || '').trim();
      const adj1 = (match[2] || '').trim();
      const adj2 = (match[3] || '').trim();
      const baseNoun = match[4].trim();
      const mods = [adj1, adj2].filter(w => w && !modStop.has(w.toLowerCase()) && !/^(said|went|came|took|gave|left|made|had|was|were|been|have|has|will|must|into|onto|from|with)$/i.test(w));
      const fullLabel = titleWords([...mods.slice(-2), baseNoun].join(' '));
      if (fullLabel.length < 3) continue;
      // Avoid duplicating if base noun is already captured with a richer modifier
      const existingRich = Array.from(targetMap.keys()).find(k => k !== fullLabel.toLowerCase() && (k.endsWith(` ${baseNoun.toLowerCase()}`) && fullLabel.split(/\s+/).length === 1));
      if (existingRich) continue;
      const sent = allSentences.find(s => s.toLowerCase().includes(baseNoun.toLowerCase())) || '';
      const isDamaged = /\b(cracked|broken|torn|shattered|burned|bent|chipped|rusted|stained|missing|sealed|locked)\b/i.test(fullLabel + ' ' + sent);
      const stateVal = /\bmissing|lost\b/i.test(fullLabel) ? 'missing' : /\bsealed|locked\b/i.test(fullLabel) ? 'sealed' : isDamaged ? 'damaged' : 'intact';
      upsertMap(targetMap, fullLabel, {
        kind,
        subtype: defaultSubtype,
        importance: defaultImp,
        summary: cleanStr(sent, 200),
        fact_predicate: possOwner ? 'owner' : 'status',
        fact_value: possOwner || stateVal,
        owner: possOwner
      });
    }
  };

  scanNounList(MICRO_OBJECT_NOUNS, objectMap, 'Object', 'Tiny Object / Prop', 'micro');
  scanNounList(KEY_ITEM_NOUNS, itemMap, 'Item', 'Key Story Item', 'supporting');

  // 3c. Extract Prepositional Places & Sub-Areas (e.g. "in the attic study", "beneath the old iron bridge", "inside Room 4B")
  const prepPlaceRe = new RegExp(`\\b(?:in|inside|into|at|beneath|under|behind|across|aboard|within|near|toward|entered|reached)\\s+(?:the\\s+|a\\s+|his\\s+|her\\s+)?((?:[a-zA-Z0-9'-]{2,15}\\s+){0,2}(?:${PLACE_SUFFIX_NOUNS.map(escapeRe).join('|')}))(?:\\s+[0-9A-Z]{1,4})?\\b`, 'gi');
  while ((m = prepPlaceRe.exec(normalized)) !== null) {
    const rawP = m[1].trim();
    const cleanedP = rawP.replace(/^(?:the|a|an|his|her|their|old|new)\s+/i, '').trim();
    if (!cleanedP || cleanedP.length < 3) continue;
    const pLabel = titleWords(cleanedP);
    if (Array.from(placeMap.keys()).some(k => k.includes(pLabel.toLowerCase()))) continue;
    const sent = allSentences.find(s => s.toLowerCase().includes(cleanedP.toLowerCase())) || '';
    upsertMap(placeMap, pLabel, {
      kind: 'Place',
      subtype: pLabel.split(/\s+/).length > 1 ? 'Specific Area / Room' : 'Setting',
      importance: placeMap.size < 3 ? 'major' : 'supporting',
      summary: cleanStr(sent, 200)
    });
  }

  // 3d. Extract Implicit Rules / Taboos from sentences
  for (const s of allSentences) {
    if (rulesList.length >= 6) break;
    if (/\b(must never|cannot|can never|forbidden to|only works if|breaks if|until chapter\s*\d+|rule is that|law of the)\b/i.test(s)) {
      const already = rulesList.some(r => r.description.toLowerCase() === s.toLowerCase().slice(0, 220));
      if (!already) {
        const chLock = s.match(/\bchapter\s*(\d+)/i);
        rulesList.push({
          name: cleanStr(s.split(/[,;—–-]/)[0], 60) || `Extracted Story Law #${rulesList.length + 1}`,
          rule_mode: chLock ? 'chapter_lock' : /\bcannot|must never|forbidden\b/i.test(s) ? 'state_gate' : 'world_invariant',
          severity: 'BLOCKING',
          unlock_chapter: chLock ? Number(chLock[1]) : 5,
          description: cleanStr(s, 220)
        });
      }
    }
  }

  const characters = Array.from(charMap.values()).slice(0, 18);
  const items = Array.from(itemMap.values()).slice(0, 16);
  const objects = Array.from(objectMap.values()).slice(0, 20);
  const places = Array.from(placeMap.values()).slice(0, 16);
  const factions = Array.from(factionMap.values()).slice(0, 10);

  // Synthesize a strong title if none was explicitly labeled
  if (!extractedTitle) {
    const firstHero = characters[0]?.canonical_name || '';
    const firstObj = items[0]?.canonical_name || objects[0]?.canonical_name || '';
    const firstPlace = places[0]?.canonical_name || '';
    if (firstObj && firstPlace) extractedTitle = `The ${firstObj} of ${firstPlace}`.slice(0, 80);
    else if (firstHero && firstObj) extractedTitle = `${firstHero} and the ${firstObj}`.slice(0, 80);
    else if (firstPlace) extractedTitle = `Chronicles of ${firstPlace}`.slice(0, 80);
    else extractedTitle = cleanStr(allSentences[0]?.split(/[,.;:]/)[0] || `${arena.label} Project`, 72);
  }
  if (!extractedSubtitle) {
    extractedSubtitle = `${arena.label} · ${audProfile.short}`;
  }

  // 4. Build Chapter-by-Chapter Breakdown + Per-Chapter Roster + Pre-Planned Next Events
  let rawSegments = [];
  if (explicitChapters.length > 0) {
    rawSegments = explicitChapters.map((ec, idx) => ({
      story_position: ec.story_position || idx + 1,
      title: ec.title || `Chapter ${idx + 1}`,
      text: ec.rawLines.join(' ').trim() || ec.title
    }));
  } else {
    // Organically segment paragraphs / sentences into 3–6 story chapters
    const paras = normalized
      .split(/\n\s*\n+/)
      .map(p => p.trim())
      .filter(p => p.length > 25 && !/^(?:#|Title:|Genre:|Audience:|POV:|Tone:)/i.test(p));

    if (paras.length >= 2) {
      rawSegments = paras.slice(0, 8).map((p, idx) => ({
        story_position: idx + 1,
        title: '',
        text: p
      }));
    } else {
      const chunkCount = Math.min(4, Math.max(2, Math.ceil(allSentences.length / 2)));
      const perChunk = Math.max(1, Math.ceil(allSentences.length / chunkCount));
      for (let i = 0; i < allSentences.length; i += perChunk) {
        const slice = allSentences.slice(i, i + perChunk).join(' ');
        if (slice.trim()) {
          rawSegments.push({
            story_position: rawSegments.length + 1,
            title: '',
            text: slice
          });
        }
      }
    }
  }

  const movementArcLabels = [
    'Inciting Disruption → First Question',
    'Investigation & Rising Complication → Narrowing Options',
    'Midpoint Friction & Counter-Move → Stakes Doubled',
    'Costly Revelation → Point of No Return',
    'Crucible & Climactic Reckoning → Transformed State',
    'Aftermath & Forward Hook → Next Horizon'
  ];

  const allTrackable = [...characters, ...items, ...objects, ...places, ...factions];

  const chaptersBreakdown = rawSegments.map((seg, idx) => {
    const segText = seg.text || '';
    const segSentences = splitSentences(segText);
    const matchedEntities = allTrackable.filter(ent => {
      const parts = ent.canonical_name.split(/\s+/);
      const probe = parts.length > 1 ? ent.canonical_name : parts[0];
      const tailNoun = parts[parts.length - 1];
      return new RegExp(`\\b${escapeRe(probe)}\\b`, 'i').test(segText)
        || (ent.kind !== 'Character' && tailNoun.length >= 4 && new RegExp(`\\b${escapeRe(tailNoun)}\\b`, 'i').test(segText))
        || (ent.kind === 'Character' && parts[0].length >= 3 && new RegExp(`\\b${escapeRe(parts[0])}\\b`, 'i').test(segText));
    });

    // Detect forbidden / explicitly absent characters in this chapter ("without Maya", "before Victor arrives")
    const forbiddenNames = new Set();
    for (const chEnt of characters) {
      const shortN = chEnt.canonical_name.split(/\s+/)[0];
      if (new RegExp(`\\b(?:without|absent|must not appear|before\\s+${escapeRe(shortN)}\\s+arrives|unseen by)\\s+${escapeRe(shortN)}\\b`, 'i').test(segText)) {
        forbiddenNames.add(chEnt.canonical_name);
      }
    }

    const chChars = matchedEntities.filter(e => e.kind === 'Character' && !forbiddenNames.has(e.canonical_name));
    if (chChars.length === 0 && characters[0]) chChars.push(characters[0]);
    const chItems = matchedEntities.filter(e => e.kind === 'Item');
    const chObjects = matchedEntities.filter(e => e.kind === 'Object');
    const chPlaces = matchedEntities.filter(e => e.kind === 'Place');
    if (chPlaces.length === 0 && places[idx % Math.max(1, places.length)]) {
      chPlaces.push(places[idx % places.length]);
    }

    let timeMarker = '';
    for (const tp of TIME_PATTERNS) {
      const tm = segText.match(tp);
      if (tm) { timeMarker = tm[1]; break; }
    }
    if (!timeMarker) timeMarker = idx === 0 ? 'Opening Hour' : `Sequence ${idx + 1}`;

    const povChar = chChars[0]?.canonical_name || characters[0]?.canonical_name || '';
    const primaryLoc = chPlaces[0]?.canonical_name || places[0]?.canonical_name || '';
    const plotMove = movementArcLabels[idx % movementArcLabels.length];

    const autoTitle = seg.title
      || (chObjects[0] && primaryLoc ? `${chObjects[0].canonical_name} at ${primaryLoc}`
        : chItems[0] ? `The ${chItems[0].canonical_name}`
          : primaryLoc ? `Incident at ${primaryLoc}`
            : `Chapter ${seg.story_position}`);

    const roster = [
      ...chChars.map((c, cIdx) => ({
        canonical_name: c.canonical_name,
        kind: 'Character',
        presence_mode: cIdx === 0 ? 'pov' : 'featured',
        chapter_role: cIdx === 0 ? 'POV Anchor' : 'Scene Counterpart',
        initial_state: c.fact_value || 'alive',
        target_state: ''
      })),
      ...[...forbiddenNames].map(fn => ({
        canonical_name: fn,
        kind: 'Character',
        presence_mode: 'forbidden',
        chapter_role: 'Must NOT appear in this chapter',
        initial_state: 'absent',
        target_state: 'absent'
      })),
      ...chItems.map(it => ({
        canonical_name: it.canonical_name,
        kind: 'Item',
        presence_mode: 'featured',
        chapter_role: 'Active Key Item',
        initial_state: it.fact_value || 'intact',
        target_state: ''
      })),
      ...chObjects.map(ob => ({
        canonical_name: ob.canonical_name,
        kind: 'Object',
        presence_mode: 'mentioned',
        chapter_role: 'Controlled Micro-Object / Prop',
        initial_state: ob.fact_value || 'intact',
        target_state: ''
      })),
      ...chPlaces.map((pl, pIdx) => ({
        canonical_name: pl.canonical_name,
        kind: 'Place',
        presence_mode: pIdx === 0 ? 'featured' : 'mentioned',
        chapter_role: pIdx === 0 ? 'Primary Scene Setting' : 'Referenced Area',
        initial_state: 'active',
        target_state: ''
      }))
    ];

    const eventSentences = segSentences.length > 0 ? segSentences.slice(0, 3) : [segText || autoTitle];
    const causalityCycle = ['OPENING', 'THEREFORE', 'BUT', 'THEREFORE'];
    const roleCycle = ['hook', 'discovery', 'confrontation', 'climax'];

    const beats = eventSentences.map((sLine, bIdx) => ({
      seq: bIdx + 1,
      title: cleanStr(sLine.split(/[,;—–-]/)[0], 85) || `Beat ${bIdx + 1}`,
      beat_role: roleCycle[bIdx % roleCycle.length],
      causality: bIdx === 0 ? 'OPENING' : causalityCycle[bIdx % causalityCycle.length],
      polarity_shift: bIdx === 0 ? 'Setup → Tension' : plotMove,
      pov_goal: povChar ? `${povChar} navigates the immediate turn in ${primaryLoc || 'the scene'}.` : 'Advance the chapter turn.',
      obstacle: chChars[1] ? `Friction involving ${chChars[1].canonical_name}.` : 'Active scene resistance.',
      characters_text: chChars.map(c => c.canonical_name).slice(0, 3).join(', '),
      items_text: [...chItems, ...chObjects].map(x => x.canonical_name).slice(0, 3).join(', '),
      target_tension: Math.min(10, 4 + idx + bIdx),
      detail: cleanStr(sLine, 320)
    }));

    const planned_events = eventSentences.slice(0, 2).map((sLine, eIdx) => ({
      seq: eIdx + 1,
      title: cleanStr(sLine.split(/[,;—–-]/)[0], 95) || `Planned Event ${eIdx + 1}`,
      character_names: chChars.map(c => c.canonical_name).slice(0, 3).join(', ') || povChar,
      object_names: [...chItems, ...chObjects].map(x => x.canonical_name).slice(0, 3).join(', '),
      location_name: primaryLoc,
      time_marker: timeMarker,
      event_action: cleanStr(sLine, 260),
      plot_movement: eIdx === 0 ? plotMove : `Sets up Chapter ${seg.story_position + 1} momentum`,
      consequence_fact: chObjects[0] ? `${chObjects[0].canonical_name} tracked on-page` : ''
    }));

    return {
      story_position: seg.story_position,
      title: cleanStr(autoTitle, 100),
      pov: povChar,
      location: primaryLoc,
      time_of_day: timeMarker,
      synopsis: cleanStr(segText, 420),
      plot_movement: plotMove,
      target_words: audProfile.defaultWords || 1500,
      roster,
      beats,
      planned_events
    };
  });

  const premiseSummary = cleanStr(allSentences.slice(0, 3).join(' '), 550);
  const motifs = [...items.slice(0, 2), ...objects.slice(0, 2)].map(x => x.canonical_name).join(', ');

  return {
    title: extractedTitle,
    subtitle: extractedSubtitle,
    domain: domain === 'curriculum' ? 'curriculum' : 'narrative',
    arena: {
      key: arena.key,
      label: arena.label,
      tagline: arena.tagline,
      feel: arena.feel,
      vocab: arena.vocab
    },
    blueprint: {
      arena_key: arena.key,
      genre: explicitGenre || arena.label,
      audience,
      pov,
      tense,
      tone: explicitTone || audProfile.toneHint,
      cadence: arena.defaults.cadence || 'measured_literary',
      font_style: arena.defaults.font_style || 'literary',
      sheet_style: arena.defaults.sheet_style || 'vellum',
      target_chapter_words: audProfile.defaultWords || 1500,
      premise: premiseSummary,
      conflict_engine: characters.length >= 2
        ? `${characters[0].canonical_name} and ${characters[1].canonical_name} navigate colliding stakes across ${places[0]?.canonical_name || 'the story world'}.`
        : `Core dramatic stakes unfold across ${places[0]?.canonical_name || extractedTitle}.`,
      world_cost_rule: rulesList[0]?.description || 'Every action, object state, and spoken commitment carries forward into subsequent chapters.',
      protected_motifs: motifs
    },
    characters,
    items,
    objects,
    places,
    factions,
    rules: rulesList,
    chapters: chaptersBreakdown,
    stats: {
      characters: characters.length,
      items: items.length,
      objects: objects.length,
      places: places.length,
      factions: factions.length,
      rules: rulesList.length,
      chapters: chaptersBreakdown.length,
      plannedEvents: chaptersBreakdown.reduce((s, c) => s + (c.planned_events?.length || 0), 0)
    }
  };
}

/**
 * Hybrid AI + Deterministic External Lore / Synopsis / Plot Prose Analyzer.
 */
async function ingestExternalLore(db, { projectId = null, rawText = '', domain = 'narrative', arenaHint = '', audienceHint = '', fast = false } = {}) {
  const base = parseExternalLoreDeterministic(rawText, { domain, arenaHint, audienceHint });
  const cfg = getProviderConfig(db);

  if (!cfg.configured || fast || cfg.kind === 'local') {
    return {
      ok: true,
      live: false,
      provider: 'Organic Lore & Synopsis Engine',
      breakdown: base
    };
  }

  try {
    const systemPrompt = [
      'You are PALIMPSEST’s Master Story Bible & Lore Breakdown Architect.',
      'Analyze the author’s external lore, synopsis, outline, or story prose and return ONLY valid JSON.',
      'Never invent cultivation/xianxia terms unless the author’s text is explicitly about cultivation.',
      'Preserve every specific character name, tiny everyday object/prop, location/sub-area, time marker, and plot event mentioned by the author.'
    ].join('\n');

    const userPrompt = [
      `Author's External Text:\n"""\n${String(rawText).slice(0, 6000)}\n"""`,
      `Detected Arena: ${base.arena.label} (${base.arena.key}) | Audience: ${base.blueprint.audience}`,
      'Refine title, premise, conflict_engine, tone, and add any missed characters, items, tiny objects, places, or chapter events.',
      'Return JSON: {"title":"...","subtitle":"...","genre":"...","tone":"...","premise":"...","conflict_engine":"...","world_cost_rule":"...","extra_characters":[{"canonical_name":"...","subtype":"...","summary":"..."}],"extra_objects":[{"canonical_name":"...","kind":"Item|Object","subtype":"...","summary":"..."}],"extra_places":[{"canonical_name":"...","subtype":"...","summary":"..."}]}'
    ].join('\n\n');

    const out = await chatCompletion(cfg, {
      systemPrompt,
      userPrompt,
      maxTokens: 700,
      temperature: 0.35,
      jsonMode: true,
      initialTimeoutMs: 22000,
      idleTimeoutMs: 15000
    });

    const start = out.text.indexOf('{');
    const end = out.text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const llm = JSON.parse(out.text.slice(start, end + 1));
      if (llm.title && typeof llm.title === 'string') base.title = cleanStr(llm.title, 100);
      if (llm.subtitle && typeof llm.subtitle === 'string') base.subtitle = cleanStr(llm.subtitle, 120);
      if (llm.genre && typeof llm.genre === 'string') base.blueprint.genre = cleanStr(llm.genre, 80);
      if (llm.tone && typeof llm.tone === 'string') base.blueprint.tone = cleanStr(llm.tone, 140);
      if (llm.premise && typeof llm.premise === 'string') base.blueprint.premise = cleanStr(llm.premise, 550);
      if (llm.conflict_engine && typeof llm.conflict_engine === 'string') base.blueprint.conflict_engine = cleanStr(llm.conflict_engine, 240);
      if (llm.world_cost_rule && typeof llm.world_cost_rule === 'string') base.blueprint.world_cost_rule = cleanStr(llm.world_cost_rule, 240);

      const mergeExtras = (arr, target, kind, imp) => {
        if (!Array.isArray(arr)) return;
        const seen = new Set(target.map(x => x.canonical_name.toLowerCase()));
        for (const item of arr) {
          const nm = cleanStr(item?.canonical_name || '', 64);
          if (!nm || seen.has(nm.toLowerCase())) continue;
          seen.add(nm.toLowerCase());
          target.push({
            canonical_name: nm,
            kind: item?.kind === 'Item' ? 'Item' : kind,
            subtype: cleanStr(item?.subtype || '', 50),
            importance: imp,
            summary: cleanStr(item?.summary || '', 220),
            alias: '',
            fact_predicate: kind === 'Character' ? 'liveness' : 'status',
            fact_value: kind === 'Character' ? 'alive' : kind === 'Place' ? 'active' : 'intact'
          });
        }
      };
      mergeExtras(llm.extra_characters, base.characters, 'Character', 'supporting');
      if (Array.isArray(llm.extra_objects)) {
        for (const o of llm.extra_objects) {
          if (o?.kind === 'Item') mergeExtras([o], base.items, 'Item', 'supporting');
          else mergeExtras([o], base.objects, 'Object', 'micro');
        }
      }
      mergeExtras(llm.extra_places, base.places, 'Place', 'supporting');
      base.stats = {
        characters: base.characters.length,
        items: base.items.length,
        objects: base.objects.length,
        places: base.places.length,
        factions: base.factions.length,
        rules: base.rules.length,
        chapters: base.chapters.length,
        plannedEvents: base.chapters.reduce((s, c) => s + (c.planned_events?.length || 0), 0)
      };
    }

    if (projectId) {
      recordUsage(db, {
        projectId,
        runId: null,
        kind: 'settlement',
        provider: out.providerName || cfg.name,
        tokensIn: out.tokensIn,
        tokensOut: out.tokensOut,
        amountMicros: out.costMicros,
        ref: `ingest-${id('ig')}`
      });
    }

    return {
      ok: true,
      live: true,
      provider: out.providerLabel || cfg.label,
      breakdown: base
    };
  } catch {
    return {
      ok: true,
      live: false,
      provider: `${cfg.label} → Organic Lore & Synopsis Engine`,
      breakdown: base
    };
  }
}

/**
 * Commits an edited Hybrid Lore Breakdown into an existing project atomically:
 * Blueprint + Characters + Items + Tiny Objects + Places + Factions + Rules + Chapters + Per-Chapter Rosters + Beats + Pre-Planned Events.
 */
function applyLoreBreakdownToProject(db, projectId, user, breakdown = {}, { rawLoreText = '', replaceChapters = false } = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = engine.getProject(db, projectId);
  const bpIn = breakdown.blueprint || {};
  const t = now();

  return transaction(db, () => {
    if (breakdown.title && String(breakdown.title).trim()) {
      db.prepare('UPDATE projects SET title = ?, subtitle = ? WHERE id = ?')
        .run(
          cleanStr(breakdown.title, 100),
          cleanStr(breakdown.subtitle || project.subtitle, 120),
          projectId
        );
    }

    const savedBlueprint = engine.saveBlueprint(db, projectId, user, {
      ...bpIn,
      ...(rawLoreText ? { raw_lore_text: String(rawLoreText).slice(0, 25000) } : {})
    });

    const entityIdByName = new Map();
    for (const existing of db.prepare('SELECT id, canonical_name FROM entities WHERE project_id = ?').all(projectId)) {
      entityIdByName.set(existing.canonical_name.toLowerCase(), existing.id);
    }

    const allIncomingEntities = [
      ...(Array.isArray(breakdown.characters) ? breakdown.characters.map(x => ({ ...x, kind: 'Character' })) : []),
      ...(Array.isArray(breakdown.items) ? breakdown.items.map(x => ({ ...x, kind: 'Item' })) : []),
      ...(Array.isArray(breakdown.objects) ? breakdown.objects.map(x => ({ ...x, kind: 'Object' })) : []),
      ...(Array.isArray(breakdown.places) ? breakdown.places.map(x => ({ ...x, kind: 'Place' })) : []),
      ...(Array.isArray(breakdown.factions) ? breakdown.factions.map(x => ({ ...x, kind: 'Faction' })) : [])
    ];

    let entitiesCreated = 0;
    for (const ent of allIncomingEntities) {
      const name = cleanStr(ent?.canonical_name || '', 80);
      if (!name) continue;
      const lower = name.toLowerCase();
      let eid = entityIdByName.get(lower);
      const allowedImp = ['major', 'supporting', 'minor', 'micro'].includes(ent.importance)
        ? ent.importance
        : (ent.kind === 'Object' ? 'micro' : 'supporting');

      if (!eid) {
        eid = id('ent');
        db.prepare(`
          INSERT INTO entities (id, project_id, kind, subtype, importance, canonical_name, summary, voice_notes, attributes_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          eid,
          projectId,
          ent.kind || 'Item',
          cleanStr(ent.subtype || '', 60),
          allowedImp,
          name,
          cleanStr(ent.summary || '', 400),
          cleanStr(ent.voice_notes || '', 260),
          JSON.stringify(ent.attributes || {}),
          t
        );
        entityIdByName.set(lower, eid);
        entitiesCreated += 1;

        const alias = cleanStr(ent.alias || '', 60);
        if (alias && alias.toLowerCase() !== lower) {
          db.prepare('INSERT OR IGNORE INTO entity_aliases (id, project_id, entity_id, alias, ambiguous) VALUES (?, ?, ?, ?, 0)')
            .run(id('al'), projectId, eid, alias);
        }
        const pred = cleanStr(ent.fact_predicate || (ent.kind === 'Character' ? 'liveness' : 'status'), 50);
        const val = cleanStr(ent.fact_value || (ent.kind === 'Character' ? 'alive' : ent.kind === 'Place' ? 'active' : 'intact'), 80);
        if (pred && val) {
          engine.addFact(db, projectId, user, {
            subjectId: eid,
            predicate: pred,
            objectValue: val,
            validFrom: 1,
            sourceLocator: 'Grand Lore Ingestion'
          });
        }
      } else {
        engine.updateEntityDetails(db, projectId, eid, user, {
          subtype: ent.subtype,
          importance: allowedImp,
          summary: ent.summary,
          voice_notes: ent.voice_notes
        });
      }
    }

    // Upsert extracted rules
    let rulesCreated = 0;
    if (Array.isArray(breakdown.rules)) {
      const existingRuleNames = new Set(
        db.prepare('SELECT lower(name) AS n FROM rules WHERE project_id = ?').all(projectId).map(r => r.n)
      );
      for (const r of breakdown.rules.slice(0, 10)) {
        const rName = cleanStr(r?.name || '', 80);
        const rDesc = cleanStr(r?.description || '', 240);
        if (!rName || !rDesc || existingRuleNames.has(rName.toLowerCase())) continue;
        const cfg = engine.buildCustomRuleConfig(r);
        const sev = ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(r.severity) ? r.severity : 'REVIEW';
        db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,1,?)')
          .run(id('rule'), projectId, rName, 'custom_lexical', sev, rDesc, JSON.stringify(cfg), 1, t);
        existingRuleNames.add(rName.toLowerCase());
        rulesCreated += 1;
      }
    }

    // Upsert / Populate Chapters, Per-Chapter Rosters, Causal Beats & Pre-Planned Events
    let chaptersUpdated = 0;
    let rosterCount = 0;
    let plannedEventsCount = 0;

    if (Array.isArray(breakdown.chapters) && breakdown.chapters.length > 0) {
      const existingChapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(projectId);
      const byPos = new Map(existingChapters.map(c => [c.story_position, c]));

      for (let idx = 0; idx < breakdown.chapters.length; idx++) {
        const chSpec = breakdown.chapters[idx];
        const pos = Math.max(1, toInt(chSpec.story_position, idx + 1));
        let chRow = byPos.get(pos);

        if (!chRow) {
          chRow = engine.createChapter(db, projectId, user, {
            storyPosition: pos,
            title: cleanStr(chSpec.title || `Chapter ${pos}`, 100),
            pov: cleanStr(chSpec.pov || '', 60),
            location: cleanStr(chSpec.location || '', 100)
          });
          byPos.set(pos, chRow);
        }

        chRow = engine.updateChapterMeta(db, projectId, chRow.id, user, {
          title: cleanStr(chSpec.title || chRow.title, 100),
          pov: cleanStr(chSpec.pov ?? chRow.pov, 60),
          location: cleanStr(chSpec.location ?? chRow.location, 100),
          timeOfDay: cleanStr(chSpec.time_of_day ?? chRow.time_of_day, 80),
          synopsis: cleanStr(chSpec.synopsis ?? chRow.synopsis, 500),
          plotMovement: cleanStr(chSpec.plot_movement ?? chRow.plot_movement, 200),
          targetWords: chSpec.target_words || savedBlueprint.target_chapter_words || 1500
        });
        chaptersUpdated += 1;

        if (replaceChapters) {
          db.prepare('DELETE FROM chapter_roster WHERE project_id = ? AND chapter_id = ?').run(projectId, chRow.id);
          db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ?').run(projectId, chRow.id);
        }

        // Bind Per-Chapter Roster (auto-creating any ad-hoc entity added inline by the user!)
        if (Array.isArray(chSpec.roster)) {
          for (const rItem of chSpec.roster) {
            const rName = cleanStr(rItem?.canonical_name || '', 80);
            if (!rName) continue;
            let eid = entityIdByName.get(rName.toLowerCase());
            if (!eid) {
              eid = id('ent');
              const rKind = ['Character', 'Item', 'Object', 'Place', 'Faction'].includes(rItem.kind) ? rItem.kind : 'Object';
              db.prepare(`
                INSERT INTO entities (id, project_id, kind, subtype, importance, canonical_name, summary, voice_notes, attributes_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, '', '{}', ?)
              `).run(eid, projectId, rKind, rKind === 'Object' ? 'Chapter Prop' : '', rKind === 'Object' ? 'micro' : 'supporting', rName, `Assigned in Chapter ${pos}`, t);
              entityIdByName.set(rName.toLowerCase(), eid);
              entitiesCreated += 1;
            }
            engine.upsertChapterRosterEntry(db, projectId, chRow.id, user, {
              entityId: eid,
              presenceMode: rItem.presence_mode || 'featured',
              chapterRole: rItem.chapter_role || '',
              initialState: rItem.initial_state || '',
              targetState: rItem.target_state || '',
              notes: rItem.notes || ''
            });
            rosterCount += 1;
          }
        }

        // Bind Pre-Planned Chapter Events
        if (Array.isArray(chSpec.planned_events) && chSpec.planned_events.length > 0) {
          const existingEvCount = db.prepare('SELECT COUNT(*) AS n FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ?').get(projectId, chRow.id).n;
          if (existingEvCount === 0 || replaceChapters) {
            for (const pev of chSpec.planned_events) {
              engine.addPlannedEvent(db, projectId, chRow.id, user, {
                title: pev.title || pev.event_action || 'Planned scene event',
                characterNames: pev.character_names || '',
                objectNames: pev.object_names || '',
                locationName: pev.location_name || chRow.location || '',
                timeMarker: pev.time_marker || chRow.time_of_day || '',
                eventAction: pev.event_action || pev.title || '',
                plotMovement: pev.plot_movement || chRow.plot_movement || '',
                consequenceFact: pev.consequence_fact || ''
              });
              plannedEventsCount += 1;
            }
          }
        }

        // Bind Causal Chapter Beats
        if (Array.isArray(chSpec.beats) && chSpec.beats.length > 0) {
          const existingBeatCount = db.prepare('SELECT COUNT(*) AS n FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').get(projectId, chRow.id).n;
          if (existingBeatCount === 0 || replaceChapters) {
            engine.replaceChapterBeats(db, projectId, chRow.id, user, chSpec.beats);
          }
        }
      }
    }

    return {
      project: engine.getProject(db, projectId),
      blueprint: savedBlueprint,
      entitiesCreated,
      rulesCreated,
      chaptersUpdated,
      rosterCount,
      plannedEventsCount
    };
  });
}

module.exports = {
  parseExternalLoreDeterministic,
  ingestExternalLore,
  applyLoreBreakdownToProject
};
