import { generateRandomBytes } from './core';

const CHAR_SETS = {
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  upperAll: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijkmnopqrstuvwxyz',
  lowerAll: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '23456789',
  numbersAll: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?',
  symbolsSafe: '!@#$%^&*-_+=?',
};

export const MOBILE_PASSPHRASE_WORDS: readonly string[] = [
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
];

function unbiasedIndex(maxExclusive: number): number {
  const limit = 65536 - (65536 % maxExclusive);
  while (true) {
    const bytes = generateRandomBytes(2);
    const val = (bytes[0] << 8) | bytes[1];
    if (val < limit) return val % maxExclusive;
  }
}

export function generateSecurePassword(opts: {
  length?: number;
  uppercase?: boolean;
  lowercase?: boolean;
  numbers?: boolean;
  symbols?: boolean;
  excludeAmbiguous?: boolean;
} = {}): string {
  const {
    length = 20,
    uppercase = true,
    lowercase = true,
    numbers = true,
    symbols = true,
    excludeAmbiguous = false,
  } = opts;

  const pools: string[] = [];
  if (uppercase) pools.push(excludeAmbiguous ? CHAR_SETS.upper : CHAR_SETS.upperAll);
  if (lowercase) pools.push(excludeAmbiguous ? CHAR_SETS.lower : CHAR_SETS.lowerAll);
  if (numbers) pools.push(excludeAmbiguous ? CHAR_SETS.numbers : CHAR_SETS.numbersAll);
  if (symbols) pools.push(excludeAmbiguous ? CHAR_SETS.symbolsSafe : CHAR_SETS.symbols);

  if (pools.length === 0) pools.push(CHAR_SETS.lowerAll);
  const combined = pools.join('');

  const chars: string[] = pools.map((p) => p[unbiasedIndex(p.length)]);
  while (chars.length < length) {
    chars.push(combined[unbiasedIndex(combined.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = unbiasedIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function generatePassphrase(opts: {
  wordCount?: number;
  separator?: string;
  capitalize?: boolean;
  includeNumber?: boolean;
} = {}): string {
  const { wordCount = 5, separator = '-', capitalize = true, includeNumber = true } = opts;
  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    let w = MOBILE_PASSPHRASE_WORDS[unbiasedIndex(MOBILE_PASSPHRASE_WORDS.length)];
    if (capitalize) w = w.charAt(0).toUpperCase() + w.slice(1);
    words.push(w);
  }
  if (includeNumber) {
    const idx = unbiasedIndex(words.length);
    words[idx] = `${words[idx]}${unbiasedIndex(100)}`;
  }
  return words.join(separator);
}

