const MOJIBAKE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/Ã±/g, 'ñ'],
  [/Ã‘/g, 'Ñ'],
  [/Ã¡/g, 'á'],
  [/Ã©/g, 'é'],
  [/Ã­/g, 'í'],
  [/Ã³/g, 'ó'],
  [/Ãº/g, 'ú'],
  [/Ã¼/g, 'ü'],
  [/Ãœ/g, 'Ü'],
  [/â€™/g, "'"],
  [/â€œ/g, '"'],
  [/â€/g, '"'],
  [/Â/g, ''],
];

export const normalizePersonName = (value: unknown): string => {
  const raw = String(value ?? '');
  if (!raw) return '';

  let text = raw;
  MOJIBAKE_REPLACEMENTS.forEach(([pattern, replacement]) => {
    text = text.replace(pattern, replacement);
  });

  text = text
    .replace(/Ni(?:\uFFFD|\?)+a/g, 'Niña')
    .replace(/Ni(?:\uFFFD|\?)+o/g, 'Niño')
    .replace(/ni(?:\uFFFD|\?)+a/g, 'niña')
    .replace(/ni(?:\uFFFD|\?)+o/g, 'niño')
    .replace(/\s+/g, ' ')
    .trim();

  return text || raw.trim();
};

