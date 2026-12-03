import { CryptographicError } from './cryptoTypes';

/**
 * Curated 512-word EFF-inspired memorable wordlist (3-8 lowercase ASCII letters, distinct & readable).
 * 512 = 2^9 exact power of 2 -> 9.0 bits of uniform CSPRNG entropy per word.
 */
export const PASSPHRASE_WORD_LIST: readonly string[] = [
  'acorn', 'actor', 'adapt', 'adobe', 'agent', 'agree', 'ahead', 'alarm', 'album', 'alert', 'algae', 'align', 'alive', 'alloy', 'almond', 'alpha',
  'amber', 'ample', 'anchor', 'angel', 'angle', 'ankle', 'anvil', 'apart', 'apple', 'apron', 'arbor', 'arena', 'argue', 'armor', 'aroma', 'arrow',
  'arson', 'atlas', 'atom', 'attic', 'audio', 'audit', 'auger', 'avert', 'avoid', 'awake', 'award', 'aware', 'badge', 'bagel', 'baker', 'balm',
  'bamboo', 'banjo', 'banner', 'barge', 'barley', 'barn', 'barrel', 'basil', 'basin', 'basket', 'batch', 'beacon', 'beard', 'beast', 'beaver', 'beech',
  'beetle', 'began', 'bench', 'berry', 'bevel', 'bison', 'blade', 'blank', 'blast', 'blaze', 'bleak', 'blend', 'bless', 'blimp', 'blink', 'bliss',
  'block', 'bloom', 'blown', 'bluff', 'blunt', 'blush', 'board', 'boat', 'bolt', 'bonus', 'boost', 'booth', 'bound', 'brace', 'braid', 'brain',
  'brake', 'brand', 'brass', 'brave', 'bread', 'break', 'breed', 'brick', 'bride', 'brief', 'brim', 'brine', 'bring', 'brink', 'brisk', 'broad',
  'broil', 'brook', 'broom', 'brown', 'brush', 'buddy', 'budge', 'build', 'built', 'bulge', 'bunch', 'burst', 'cabin', 'cable', 'cacao', 'cache',
  'cadet', 'camel', 'canal', 'candy', 'canoe', 'canyon', 'caper', 'cargo', 'carol', 'carry', 'carve', 'cater', 'cedar', 'cello', 'chain', 'chair',
  'chalk', 'champ', 'chant', 'chaos', 'charm', 'chart', 'chase', 'cheap', 'check', 'cheek', 'cheer', 'chess', 'chest', 'chief', 'child', 'chill',
  'chime', 'chimp', 'china', 'chirp', 'chord', 'chore', 'cider', 'cigar', 'cinch', 'cipher', 'civic', 'civil', 'claim', 'clamp', 'clang', 'clasp',
  'clean', 'clear', 'cleat', 'clerk', 'click', 'cliff', 'climb', 'cling', 'cloak', 'clock', 'clone', 'close', 'cloth', 'cloud', 'clout', 'clove',
  'clown', 'coach', 'coast', 'cobra', 'cocoa', 'coil', 'coin', 'comet', 'comic', 'comma', 'coral', 'cord', 'core', 'cork', 'corn', 'corral',
  'couch', 'cough', 'count', 'court', 'cover', 'craft', 'crane', 'crank', 'crash', 'crate', 'crave', 'crawl', 'craze', 'creak', 'cream', 'creek',
  'creep', 'crest', 'crisp', 'croak', 'crook', 'cross', 'crowd', 'crown', 'crude', 'cruel', 'crumb', 'crush', 'crust', 'crypt', 'cubic', 'cumin',
  'cupid', 'curry', 'curve', 'cycle', 'cypress', 'daisy', 'dance', 'dandy', 'dart', 'dash', 'dated', 'dawn', 'dealt', 'debit', 'debug', 'debut',
  'decaf', 'decay', 'decor', 'decoy', 'defer', 'deity', 'delay', 'delta', 'delve', 'denim', 'dense', 'depot', 'depth', 'derby', 'desk', 'deter',
  'dial', 'diary', 'dice', 'digit', 'diner', 'dingo', 'disco', 'ditch', 'diver', 'dizzy', 'dodge', 'doing', 'donor', 'donut', 'doubt', 'dough',
  'dove', 'dozen', 'draft', 'drain', 'drake', 'drama', 'drank', 'drape', 'drawl', 'drawn', 'dream', 'dress', 'drift', 'drill', 'drink', 'drive',
  'drone', 'drool', 'droop', 'drown', 'druid', 'dryer', 'duck', 'duet', 'duke', 'dunes', 'duvet', 'dwarf', 'dwell', 'eagle', 'early', 'earth',
  'easel', 'eaten', 'ebony', 'echo', 'edge', 'edict', 'edit', 'egret', 'eight', 'elbow', 'elder', 'elect', 'elite', 'elope', 'elude', 'elves',
  'ember', 'emcee', 'emote', 'empty', 'enact', 'ended', 'endow', 'enjoy', 'enter', 'entry', 'envoy', 'epoch', 'equal', 'equip', 'erase', 'erect',
  'erode', 'error', 'erupt', 'essay', 'ether', 'ethic', 'evade', 'event', 'every', 'evict', 'exact', 'exalt', 'excel', 'exert', 'exile', 'exist',
  'expel', 'extol', 'extra', 'fable', 'facet', 'fact', 'faint', 'fairy', 'faith', 'false', 'fancy', 'fangs', 'farce', 'fared', 'fatal', 'favor',
  'feast', 'feline', 'fence', 'fern', 'ferry', 'fetch', 'fever', 'fiber', 'field', 'fiery', 'fifth', 'fifty', 'figma', 'filet', 'filly', 'filth',
  'final', 'finch', 'first', 'fjord', 'flack', 'flail', 'flair', 'flake', 'flame', 'flank', 'flare', 'flash', 'flask', 'fleet', 'flesh', 'flick',
  'fling', 'flint', 'float', 'flock', 'flood', 'floor', 'flora', 'floss', 'flour', 'fluid', 'fluke', 'flume', 'flung', 'flush', 'flute', 'foamy',
  'focal', 'focus', 'foggy', 'folio', 'folks', 'folly', 'forge', 'forgo', 'forte', 'forth', 'forty', 'forum', 'found', 'foxes', 'foyer', 'frail',
  'frame', 'frank', 'fraud', 'freak', 'fresh', 'fried', 'frill', 'frisk', 'fritz', 'frock', 'frogs', 'front', 'frost', 'frown', 'froze', 'fruit',
  'fudge', 'fully', 'fungi', 'funky', 'funny', 'furry', 'fuzzy', 'gable', 'gaffe', 'gaily', 'gains', 'gamma', 'gamut', 'gassy', 'gauge', 'gavel',
  'gazer', 'gecko', 'geese', 'genie', 'genre', 'ghost', 'giant', 'giddy', 'gifts', 'gills', 'gimme', 'ginger', 'gipsy', 'girly', 'girth', 'given',
  'glade', 'gland', 'glare', 'glass', 'glaze', 'gleam', 'glean', 'glide', 'glint', 'gloat', 'globe', 'gloom', 'glory', 'gloss', 'glove', 'glyph',
];

function getCSPRNGIndex(maxExclusive: number): number {
  if (typeof globalThis === 'undefined' || !globalThis.crypto?.getRandomValues) {
    throw new CryptographicError('CSPRNG unavailable: crypto.getRandomValues required');
  }
  const range = 65536;
  const limit = range - (range % maxExclusive);
  const buf = new Uint16Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % maxExclusive;
    }
  }
}

export interface PassphraseOptions {
  wordCount?: number; // 3..10
  separator?: '-' | '.' | '_' | ' ';
  capitalize?: boolean;
  includeNumber?: boolean;
}

export function generatePassphrase(options: PassphraseOptions = {}): string {
  const {
    wordCount = 5,
    separator = '-',
    capitalize = true,
    includeNumber = true,
  } = options;

  if (!Number.isInteger(wordCount) || wordCount < 3 || wordCount > 10) {
    throw new CryptographicError('Passphrase wordCount must be an integer between 3 and 10');
  }

  const chosenWords: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    let word = PASSPHRASE_WORD_LIST[getCSPRNGIndex(PASSPHRASE_WORD_LIST.length)];
    if (capitalize) {
      word = word.charAt(0).toUpperCase() + word.slice(1);
    }
    chosenWords.push(word);
  }

  if (includeNumber) {
    const numIdx = getCSPRNGIndex(wordCount);
    const digit = getCSPRNGIndex(100);
    chosenWords[numIdx] = `${chosenWords[numIdx]}${digit}`;
  }

  return chosenWords.join(separator);
}

export interface StrengthEstimate {
  entropyBits: number;
  label: 'Very Weak' | 'Weak' | 'Good' | 'Strong' | 'Very Strong';
  colorClass: string;
  textClass: string;
  widthPercent: string;
  poolDescription: string;
  crackTimeOffline: string;
  criteria: Array<{ label: string; met: boolean }>;
}

function estimateOfflineCrackTime(entropyBits: number): string {
  // Assume fast GPU cluster at ~10^10 guesses/sec (conservative offline threat benchmark)
  if (entropyBits < 40) return 'Seconds to minutes';
  if (entropyBits < 55) return 'Hours to days';
  if (entropyBits < 70) return 'Months to years';
  if (entropyBits < 90) return 'Centuries+';
  return 'Astronomical (millions+ years)';
}

export function estimateSecretStrength(
  value: string,
  mode: 'password' | 'passphrase',
  opts: {
    uppercase?: boolean;
    lowercase?: boolean;
    numbers?: boolean;
    symbols?: boolean;
    excludeAmbiguous?: boolean;
    wordCount?: number;
    includeNumber?: boolean;
  } = {}
): StrengthEstimate {
  let entropyBits = 0;
  let poolDescription = '';

  if (mode === 'passphrase') {
    const wc = opts.wordCount || Math.max(1, value.split(/[-._\s]+/).filter(Boolean).length);
    const wordBits = wc * Math.log2(PASSPHRASE_WORD_LIST.length);
    const numBits = opts.includeNumber ? Math.log2(100 * wc) : 0;
    entropyBits = Math.floor(wordBits + numBits);
    poolDescription = `${wc} words × ${PASSPHRASE_WORD_LIST.length}-word list`;
  } else {
    let pool = 0;
    if (opts.uppercase ?? /[A-Z]/.test(value)) pool += opts.excludeAmbiguous ? 24 : 26;
    if (opts.lowercase ?? /[a-z]/.test(value)) pool += opts.excludeAmbiguous ? 25 : 26;
    if (opts.numbers ?? /[0-9]/.test(value)) pool += opts.excludeAmbiguous ? 8 : 10;
    if (opts.symbols ?? /[^A-Za-z0-9]/.test(value)) pool += opts.excludeAmbiguous ? 13 : 26;
    entropyBits = pool > 0 ? Math.floor(value.length * Math.log2(pool)) : 0;
    poolDescription = `${value.length} chars × ${pool}-symbol pool`;
  }

  let label: StrengthEstimate['label'] = 'Very Weak';
  let colorClass = 'bg-red-500';
  let textClass = 'text-red-400';
  let widthPercent = '15%';

  if (entropyBits >= 90) {
    label = 'Very Strong';
    colorClass = 'bg-brand-accent';
    textClass = 'text-brand-accent';
    widthPercent = '100%';
  } else if (entropyBits >= 70) {
    label = 'Strong';
    colorClass = 'bg-brand-accent';
    textClass = 'text-brand-accent';
    widthPercent = '78%';
  } else if (entropyBits >= 55) {
    label = 'Good';
    colorClass = 'bg-yellow-400';
    textClass = 'text-yellow-400';
    widthPercent = '56%';
  } else if (entropyBits >= 40) {
    label = 'Weak';
    colorClass = 'bg-amber-500';
    textClass = 'text-amber-400';
    widthPercent = '32%';
  }

  const criteria =
    mode === 'passphrase'
      ? [
          { label: '4+ independent CSPRNG words', met: (opts.wordCount ?? 0) >= 4 },
          { label: '50+ bits of Shannon entropy', met: entropyBits >= 50 },
          { label: 'Capitalization / separator diversity', met: /[A-Z]/.test(value) || /[-._\s]/.test(value) },
        ]
      : [
          { label: '14+ characters length', met: value.length >= 14 },
          { label: 'Uppercase & lowercase', met: /[A-Z]/.test(value) && /[a-z]/.test(value) },
          { label: 'Numbers & symbols included', met: /[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value) },
          { label: '70+ bits of CSPRNG entropy', met: entropyBits >= 70 },
        ];

  return {
    entropyBits,
    label,
    colorClass,
    textClass,
    widthPercent,
    poolDescription,
    crackTimeOffline: estimateOfflineCrackTime(entropyBits),
    criteria,
  };
}
