import type { Part } from './catalog';

/** Spaces, dots and dashes removed, lower case: how part numbers are compared. */
export function compactNumber(text: string): string {
  return text.replace(/[\s.-]/g, '').toLowerCase();
}

/**
 * A prepared search over parts by name, catalogue label, Honda part number, fiche
 * callout, assembly and feature id.
 *
 * A query is split into words; a part matches when every word appears in its name,
 * catalogue label, part number, fiche or assembly, or starts its id (`p1a2b…`),
 * ignoring case. A word with digits also matches part numbers written without their
 * dashes, so `44620K87A00` and `44620-K87-A00` find the same part.
 */
export class PartSearch {
  private readonly ids: readonly string[];
  private readonly lowerIds: readonly string[];
  private readonly haystacks: readonly string[];
  private readonly numbers: readonly string[];

  /**
   * @param parts The parts to search, in display order.
   */
  constructor(parts: readonly Part[]) {
    this.ids = parts.map((part) => part.id);
    this.lowerIds = this.ids.map((id) => id.toLowerCase());
    this.haystacks = parts.map((part) =>
      [part.name, part.catalogLabel ?? '', part.partNo ?? '', part.fiche ?? '', part.assembly].join('\n').toLowerCase(),
    );
    this.numbers = parts.map((part) => compactNumber(part.partNo ?? ''));
  }

  /**
   * Finds the parts matching a query.
   * @param query What the user typed.
   * @returns Matching part ids in the order given, or `null` for a blank query.
   * @example
   * search.find('91252-K35') // the axle dust seals
   */
  find(query: string): string[] | null {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length === 0) return null;
    const whole = /\d/.test(trimmed) ? compactNumber(trimmed) : null;
    const words = trimmed.split(/\s+/);
    const numeric = words.map((word) => (/\d/.test(word) ? compactNumber(word) : null));
    const matches: string[] = [];
    for (let i = 0; i < this.ids.length; i++) {
      const haystack = this.haystacks[i];
      const numbers = this.numbers[i];
      const id = this.lowerIds[i];
      const byWords = words.every(
        (word, w) =>
          haystack.includes(word) ||
          (numeric[w] !== null && numbers.includes(numeric[w] as string)) ||
          (/^p[0-9a-f]{3,}$/.test(word) && id.startsWith(word)),
      );
      const byWholeNumber = whole !== null && whole.length >= 5 && numbers.includes(whole);
      if (byWords || byWholeNumber) matches.push(this.ids[i]);
    }
    return matches;
  }
}
