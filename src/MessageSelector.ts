import { pluralIndex } from './pluralIndex'

// Spaces are allowed inside a condition (`[1, 19]`); each argument is trimmed
const CONDITION = /^\s*[{[]([-?\d|*,.\s]*)[}\]](.*)/s

const STRIP_CONDITION = /^\s*[{[][-?\d|*,.\s]*[}\]]/

/**
 * Picks the segment of a pluralized line, as Laravel's `MessageSelector` does: first the segments
 * with an explicit condition (`{0}`, `{1,2}`, `[1,19]`, `[20,*]`, `[*,5]`), then the plural form
 * of the locale (`apple|apples`). Unlike Laravel, every segment and condition argument is trimmed,
 * so `'{0} none | [1, 19] some'` works too.
 */
export class MessageSelector {
  choose(line: string, number: number, locale: string): string {
    const segments = line.split('|')

    const explicit = this.extract(segments, number)

    if (explicit !== null) {
      return explicit.trim()
    }

    const stripped = segments.map((segment) => segment.replace(STRIP_CONDITION, ''))

    const index = this.getPluralIndex(locale, number)

    // A line may have fewer segments than the forms of the locale: then the first one is used
    return (stripped[index] ?? stripped[0]!).trim()
  }

  getPluralIndex(locale: string, number: number): number {
    return pluralIndex(locale, number)
  }

  private extract(segments: string[], number: number): string | null {
    for (const segment of segments) {
      const line = this.extractFromString(segment, number)

      if (line !== null) {
        return line
      }
    }

    return null
  }

  private extractFromString(segment: string, number: number): string | null {
    const matches = CONDITION.exec(segment)

    if (!matches) {
      return null
    }

    const condition = matches[1]!.trim()
    const value = matches[2]!

    if (condition.includes(',')) {
      // Like PHP's explode(',', $condition, 2): the rest stays together
      const comma = condition.indexOf(',')
      const from = condition.slice(0, comma).trim()
      const to = condition.slice(comma + 1).trim()

      if (to === '*' && number >= Number(from)) {
        return value
      }

      if (from === '*' && number <= Number(to)) {
        return value
      }

      if (number >= Number(from) && number <= Number(to)) {
        return value
      }
    }

    // PHP's loose `==`: '1' == 1, and a condition with a comma never equals a number
    return condition !== '' && !condition.includes(',') && Number(condition) === number ? value : null
  }
}
