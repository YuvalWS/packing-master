/** Number of person colors in tokens.css (--person-N-bg / --person-N-fg). */
export const PERSON_COLORS = 8;

/**
 * A stable color index per person: their position in the full people list (sort order, then id,
 * archived included), so a person keeps one color on every trip and no two of the first
 * PERSON_COLORS people share one.
 */
export function personColorMap(people: readonly { id: string }[]): Map<string, number> {
  return new Map(people.map((p, i) => [p.id, i % PERSON_COLORS]));
}
