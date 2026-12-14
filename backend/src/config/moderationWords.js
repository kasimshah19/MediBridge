/**
 * Basic configurable keyword filter for public/anonymized rating comments (English, Hindi, Marathi).
 * Note: this is a basic deterministic word filter, not a semantic content moderation system.
 */
export const BASIC_PROFANITY_WORDS = [
  // English
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'bastard',
  'asshole',
  'idiot',
  'scammer',
  'bloody',
  // Hindi (transliterated & Devanagari)
  'harami',
  'kamina',
  'kamine',
  'bewakoof',
  'gandu',
  'madarchod',
  'bhenchod',
  'chutiya',
  'हरामी',
  'कमीना',
  'गाली',
  // Marathi (transliterated & Devanagari)
  'murkha',
  'nalayak',
  'bhikari',
  'नालायक',
  'मूर्ख',
];

export default BASIC_PROFANITY_WORDS;
