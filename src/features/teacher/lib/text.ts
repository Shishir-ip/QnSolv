/* Plain-text helpers for one-line previews. */

/**
 * Removes the inline formatting teachers may type, keeping underscores: in fill-in-the-blank
 * questions a run of underscores *is* a blank, so it must never be read as bold markup.
 */
export function plainText(text: string): string {
  return text
    .replace(/\*\*|~~|`/g, '')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** First `max` characters of a statement, on one line, ending in an ellipsis when cut. */
export function preview(text: string, max = 96): string {
  const clean = plainText(text);
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}
