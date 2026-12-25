// The instruments a journal's form offers, and matching what's typed to them.

export const FAMILIES = {
  Strings: ['Violin', 'Viola', 'Cello', 'Double bass', 'Guitar', 'Harp'],
  Keyboards: ['Piano', 'Organ', 'Harpsichord'],
  Woodwind: ['Flute', 'Oboe', 'Clarinet', 'Bassoon', 'Saxophone', 'Recorder'],
  Brass: ['French horn', 'Trumpet', 'Trombone', 'Euphonium', 'Tuba'],
  Percussion: ['Timpani', 'Percussion', 'Drum kit'],
  Voice: ['Voice'],
};
export const OFFERED = Object.values(FAMILIES).flat();

// The server tidies and checks names the same way: see server/books.js.
const VISIBLE = /[^\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** What's typed as a name, without stray spaces. Empty if there's nothing in it to see. */
export function tidyName(text) {
  const tidied = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  return VISIBLE.test(tidied) ? tidied : '';
}

/** The one of `names` that is this instrument, in any capitals. */
export const findInstrument = (names, name) => names.find((n) => n.toLowerCase() === name.toLowerCase());

/** As written inside a sentence. Typed ones keep their capitals, because some have a proper name in them. */
export const inSentence = (name) => (OFFERED.includes(name) && name !== 'French horn' ? name.toLowerCase() : name);

/** 'Violin, viola'. */
export const listInstruments = (names) => names.map((name, i) => (i ? inSentence(name) : name)).join(', ');
