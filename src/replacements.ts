import type { Replacements, ReplacementValue, StringableHandler } from './types'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Constructor = abstract new (...args: any[]) => unknown

export type StringableHandlers = Map<Constructor, StringableHandler<never>>

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function ucfirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/**
 * A replacement as text, like PHP would print it: null and false are empty, true is `1`; an object
 * uses its stringable handler (looked up through its prototype chain) or its `toString()`.
 */
export function toText(value: ReplacementValue, handlers: StringableHandlers): string {
  if (value === null || value === undefined || value === false) {
    return ''
  }

  if (value === true) {
    return '1'
  }

  if (typeof value === 'object') {
    let prototype: unknown = Object.getPrototypeOf(value)

    while (prototype) {
      const handler = handlers.get((prototype as { constructor: Constructor }).constructor)

      if (handler) {
        return (handler as StringableHandler<unknown>)(value)
      }

      prototype = Object.getPrototypeOf(prototype)
    }
  }

  return String(value)
}

/**
 * Like PHP's `strtr()` with an array: one pass, the longest match wins, and a replaced text is not
 * replaced again
 */
export function strtr(line: string, pairs: Map<string, string>): string {
  if (pairs.size === 0) {
    return line
  }

  // Every key starts with ':', so none is empty
  const keys = [...pairs.keys()].sort((a, b) => b.length - a.length)

  const pattern = new RegExp(keys.map(escapeRegExp).join('|'), 'g')

  return line.replace(pattern, (match) => pairs.get(match)!)
}

/**
 * The `:placeholder` replacements of a line, as Laravel's `Translator::makeReplacements()`: each
 * name also fills `:Name` (first letter in upper case) and `:NAME` (all in upper case)
 */
export function placeholderPairs(replace: Replacements<unknown>, handlers: StringableHandlers): Map<string, string> {
  const pairs = new Map<string, string>()

  for (const [key, value] of Object.entries(replace)) {
    if (typeof value === 'function') {
      continue
    }

    const text = toText(value, handlers)

    pairs.set(`:${ucfirst(key)}`, ucfirst(text))
    pairs.set(`:${key.toUpperCase()}`, text.toUpperCase())
    pairs.set(`:${key}`, text)
  }

  return pairs
}

/**
 * Replaces the tags and placeholders of a line with text. A function replacement receives the
 * text between `<name>` and `</name>` (not across lines, as in Laravel) and returns the new text.
 */
export function makeReplacements(line: string, replace: Replacements, handlers: StringableHandlers): string {
  if (Object.keys(replace).length === 0) {
    return line
  }

  let replaced = line

  for (const [key, value] of Object.entries(replace)) {
    if (typeof value === 'function') {
      const tag = new RegExp(`<${escapeRegExp(key)}>(.*?)</${escapeRegExp(key)}>`, 'g')

      replaced = replaced.replace(tag, (_match, inner: string) => String((value as (inner: string) => unknown)(inner)))
    }
  }

  return strtr(replaced, placeholderPairs(replace, handlers))
}

/**
 * Like `makeReplacements()`, but a tag function may return anything (for example, a React element):
 * the line is split into text parts and what the functions returned, in order
 */
export function makeRichReplacements<R>(
  line: string,
  replace: Replacements<R>,
  handlers: StringableHandlers,
): Array<string | R> {
  const pairs = placeholderPairs(replace, handlers)
  const tags = Object.entries(replace).filter(
    (entry): entry is [string, (inner: string) => R] => typeof entry[1] === 'function',
  )

  if (tags.length === 0) {
    return [strtr(line, pairs)]
  }

  const pattern = new RegExp(
    tags.map(([key]) => `<(${escapeRegExp(key)})>(.*?)</${escapeRegExp(key)}>`).join('|'),
    'g',
  )

  const parts: Array<string | R> = []
  let last = 0

  for (const match of line.matchAll(pattern)) {
    const groups = match.slice(1)
    const index = groups.findIndex((group, position) => position % 2 === 0 && group !== undefined)
    const name = groups[index]!
    const inner = groups[index + 1]!
    const render = tags.find(([key]) => key === name)![1]

    parts.push(strtr(line.slice(last, match.index), pairs))
    parts.push(render(strtr(inner, pairs)))
    last = match.index! + match[0].length
  }

  parts.push(strtr(line.slice(last), pairs))

  return parts.filter((part) => part !== '')
}
