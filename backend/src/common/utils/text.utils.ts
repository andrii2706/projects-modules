/** Is there Ukrainian (Cyrillic) text — i.e. a message written for people. */
export const hasCyrillic = (s: unknown) => typeof s === 'string' && /[а-яіїєґ]/i.test(s);
