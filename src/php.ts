import type { Lines } from './types'

/**
 * Reads a Laravel lang file written in PHP (`lang/{locale}/{group}.php`) without PHP: the file must
 * `return` an array literal, as Laravel's own lang files do. Supported:
 *
 * - `[...]` and `array(...)`, with or without keys, nested, with a trailing comma;
 * - single and double quoted strings (with PHP's escapes), nowdoc and heredoc without variables,
 *   numbers, `true`, `false`, `null`, and strings joined with `.`;
 * - `<?php`, `declare(...)`, `use ...` and `namespace ...` statements, and every kind of comment.
 *
 * Anything else (variables, function calls, constants) throws a `PhpParseError` with its line.
 */
export function parsePhpLangFile(source: string, file = 'lang file'): Lines {
  const value = new PhpReader(source, file).returned()

  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    if (Array.isArray(value) && value.length === 0) {
      return {}
    }

    throw new PhpParseError(`${file} must return an array with keys.`)
  }

  return value as Lines
}

export class PhpParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhpParseError'
  }
}

type PhpValue = string | number | boolean | null | PhpValue[] | { [key: string]: PhpValue }

const SIMPLE_ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  v: '\v',
  e: '\x1b',
  f: '\f',
  '\\': '\\',
  $: '$',
  '"': '"',
}

class PhpReader {
  protected position = 0

  constructor(
    protected source: string,
    protected file: string,
  ) {}

  /** The value of the file's `return` statement */
  returned(): PhpValue {
    this.skip()

    if (this.source.startsWith('<?php', this.position)) {
      this.position += 5
    }

    for (;;) {
      this.skip()

      const word = this.word()

      if (word === 'return') {
        const value = this.expression()

        this.skip()
        this.expect(';')

        return value
      }

      if (word === 'declare' || word === 'use' || word === 'namespace') {
        this.skipStatement()
        continue
      }

      if (word) {
        throw this.error(`Unexpected [${word}]`)
      }

      throw this.error(this.peek() === undefined ? 'The file has no return statement' : `Unexpected [${this.peek()}]`)
    }
  }

  protected expression(): PhpValue {
    let value = this.value()

    for (;;) {
      this.skip()

      if (this.peek() !== '.' || /\d/.test(this.source[this.position + 1] ?? '')) {
        return value
      }

      this.position++

      const next = this.value()

      if (typeof value !== 'string' && typeof value !== 'number') {
        throw this.error('Only strings and numbers can be joined with [.]')
      }

      if (typeof next !== 'string' && typeof next !== 'number') {
        throw this.error('Only strings and numbers can be joined with [.]')
      }

      value = `${value}${next}`
    }
  }

  protected value(): PhpValue {
    this.skip()

    const char = this.peek()

    if (char === '[') {
      this.position++

      return this.array(']')
    }

    if (char === "'") {
      return this.singleQuoted()
    }

    if (char === '"') {
      return this.doubleQuoted()
    }

    if (this.source.startsWith('<<<', this.position)) {
      return this.heredoc()
    }

    if (char !== undefined && /[-+\d.]/.test(char)) {
      return this.number()
    }

    const start = this.position
    const word = this.word()

    if (word.toLowerCase() === 'array') {
      this.skip()
      this.expect('(')

      return this.array(')')
    }

    const constants: Record<string, PhpValue> = { true: true, false: false, null: null }

    if (word.toLowerCase() in constants) {
      return constants[word.toLowerCase()] as PhpValue
    }

    this.position = start

    throw this.error(word ? `Unsupported expression [${word}]` : `Unexpected [${char ?? 'end of file'}]`)
  }

  /** An array until `close`; with only sequential integer keys from 0 it is a list */
  protected array(close: string): PhpValue {
    const entries: Array<[string | number | null, PhpValue]> = []

    for (;;) {
      this.skip()

      if (this.peek() === close) {
        this.position++
        break
      }

      const first = this.expression()

      this.skip()

      if (this.source.startsWith('=>', this.position)) {
        this.position += 2

        if (typeof first !== 'string' && typeof first !== 'number') {
          throw this.error('An array key must be a string or a number')
        }

        entries.push([first, this.expression()])
      } else {
        entries.push([null, first])
      }

      this.skip()

      if (this.peek() === ',') {
        this.position++
      } else if (this.peek() !== close) {
        throw this.error(`Expected [,] or [${close}]`)
      }
    }

    return PhpReader.toValue(entries)
  }

  protected singleQuoted(): string {
    this.position++

    let result = ''

    for (;;) {
      const char = this.source[this.position++]

      if (char === undefined) {
        throw this.error('Unterminated string')
      }

      if (char === "'") {
        return result
      }

      if (char === '\\' && (this.peek() === "'" || this.peek() === '\\')) {
        result += this.source[this.position++]
      } else {
        result += char
      }
    }
  }

  protected doubleQuoted(): string {
    this.position++

    const start = this.position
    let end = start

    while (this.source[end] !== '"') {
      if (this.source[end] === undefined) {
        throw this.error('Unterminated string')
      }

      end += this.source[end] === '\\' ? 2 : 1
    }

    this.position = end + 1

    return this.interpret(this.source.slice(start, end))
  }

  /** `<<<EOT` (escapes, no variables) and `<<<'EOT'` (nowdoc, raw) */
  protected heredoc(): string {
    const header = /^<<<[ \t]*(["']?)([A-Za-z_]\w*)\1\r?\n/.exec(this.source.slice(this.position))

    if (!header) {
      throw this.error('Invalid heredoc')
    }

    const [opening, quote, label] = header
    const bodyStart = this.position + opening.length
    const closing = new RegExp(`^([ \\t]*)${label}\\b`, 'm')
    const match = closing.exec(this.source.slice(bodyStart))

    if (!match) {
      throw this.error(`Unterminated heredoc [${label}]`)
    }

    const indent = match[1]!
    const raw = this.source.slice(bodyStart, bodyStart + match.index).replace(/\r?\n$/, '')
    const body = raw
      .split('\n')
      .map((line) => {
        // As PHP: every line must be indented at least as much as the closing label
        if (line.trim() !== '' && !line.startsWith(indent)) {
          throw this.error(`Invalid body indentation level in heredoc [${label}]`)
        }

        return line.slice(Math.min(indent.length, line.length))
      })
      .join('\n')

    this.position = bodyStart + match.index + match[0].length

    return quote === "'" ? body : this.interpret(body)
  }

  /** The escapes of a double quoted string; a variable cannot be read without PHP */
  protected interpret(text: string): string {
    if (/\$[A-Za-z_{]/.test(text.replace(/\\\\/g, '').replace(/\\\$/g, ''))) {
      throw this.error('Strings with variables are not supported')
    }

    return text.replace(/\\(u\{[0-9A-Fa-f]+\}|x[0-9A-Fa-f]{1,2}|[0-7]{1,3}|.)/gs, (match, escape: string) => {
      if (escape.startsWith('u{')) {
        return String.fromCodePoint(parseInt(escape.slice(2, -1), 16))
      }

      if (/^x[0-9A-Fa-f]/.test(escape)) {
        return String.fromCharCode(parseInt(escape.slice(1), 16))
      }

      if (/^[0-7]/.test(escape)) {
        return String.fromCharCode(parseInt(escape, 8) & 0xff)
      }

      return SIMPLE_ESCAPES[escape] ?? match
    })
  }

  protected number(): number {
    const match = /^[-+]?(\d[\d_]*)?(\.\d[\d_]*)?([eE][-+]?\d+)?/.exec(this.source.slice(this.position))!
    const text = match[0]

    if (!/\d/.test(text)) {
      throw this.error(`Unexpected [${this.peek()}]`)
    }

    this.position += text.length

    return Number(text.replace(/_/g, ''))
  }

  protected word(): string {
    const match = /^[A-Za-z_\\][\w\\]*/.exec(this.source.slice(this.position))

    if (!match) {
      return ''
    }

    this.position += match[0].length

    return match[0]
  }

  /** Skips a statement up to its `;`, outside strings and parentheses */
  protected skipStatement(): void {
    let depth = 0

    while (this.position < this.source.length) {
      const char = this.source[this.position]

      if (char === "'" || char === '"') {
        this.value()
        continue
      }

      this.position++

      if (char === '(') {
        depth++
      } else if (char === ')') {
        depth--
      } else if (char === ';' && depth === 0) {
        return
      }
    }

    throw this.error('Unterminated statement')
  }

  /** Skips spaces and comments */
  protected skip(): void {
    for (;;) {
      const rest = this.source.slice(this.position)
      const space = /^(\s+|\/\/[^\n]*|#(?!\[)[^\n]*|\/\*[\s\S]*?\*\/)/.exec(rest)

      if (!space) {
        return
      }

      this.position += space[0].length
    }
  }

  protected expect(char: string): void {
    if (this.peek() !== char) {
      throw this.error(`Expected [${char}]`)
    }

    this.position++
  }

  protected peek(): string | undefined {
    return this.source[this.position]
  }

  protected error(message: string): PhpParseError {
    const line = this.source.slice(0, this.position).split('\n').length

    return new PhpParseError(`${message} in ${this.file} on line ${line}.`)
  }

  /** PHP's array semantics: keys without `=>` continue from the highest integer key */
  protected static toValue(entries: Array<[string | number | null, PhpValue]>): PhpValue {
    const result = new Map<string, PhpValue>()
    let next = 0

    for (const [key, value] of entries) {
      let normalized: string

      if (key === null) {
        normalized = String(next)
      } else if (typeof key === 'number' || /^(0|-?[1-9]\d*)$/.test(key)) {
        normalized = String(Math.trunc(Number(key)))
      } else {
        normalized = key
      }

      if (/^-?\d+$/.test(normalized)) {
        next = Math.max(next, Number(normalized) + 1)
      }

      result.set(normalized, value)
    }

    const keys = [...result.keys()]

    if (keys.every((key, index) => key === String(index))) {
      return [...result.values()]
    }

    return Object.fromEntries(result)
  }
}
