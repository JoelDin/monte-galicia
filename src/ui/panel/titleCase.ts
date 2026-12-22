/** "MONTE LAXAMOURA" as the Catastro writes it, to "Monte Laxamoura". */
export function titleCase(text: string): string {
  const minor = new Set([
    'de',
    'do',
    'da',
    'dos',
    'das',
    'del',
    'la',
    'el',
    'e',
    'y',
    'en',
    'a',
    'o',
    'as',
    'os',
  ]);
  return (
    text
      .trim()
      // "REDONDELA, A": the article that the Catastro leaves for the end.
      .replace(/^(.+?),\s*(A|O|AS|OS|LA|EL|LAS|LOS)$/i, '$2 $1')
      .toLowerCase()
      .split(/\s+/)
      .map((word, i, words) =>
        i > 0 && !words[i - 1].endsWith(',') && minor.has(word)
          ? word
          : word.replace(/^[('"]*\p{L}/u, (c) => c.toUpperCase()),
      )
      .join(' ')
  );
}
