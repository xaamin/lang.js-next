import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

import { FetchLoader } from './loaders'
import { readLangDirectory, type ReadLangOptions } from './sources'
import { generateTypes } from './types-generator'
import type { FlatMessages } from './types'

const USAGE = `Usage:
  lang-js-next export <source> [target] [options]
  lang-js-next export <source...> --out <target> [options]
      Reads a Laravel lang directory (PHP and JSON files, without PHP) and writes the messages
      as JSON. By default one file in Lang.js format (target: lang.json); with --split, one file
      per group in a directory with Laravel's layout (target: lang-json), ready for FileLoader or
      FetchLoader.

  lang-js-next types <source> [target] [options]
  lang-js-next types <source...> --out <target> [options]
      Writes a declaration file (target: lang.d.ts) that registers the lines of a locale for typed
      keys. <source> is a lang directory (PHP, JSON or the output of --split) or a JSON file in
      Lang.js format.

  With --out, every positional argument is a source and their messages are merged, for example
  the lang directories of several modules.

Options:
  --out file           Where to write; then every positional argument is a source
  --locales es,en      Only these locales (export)
  --locale es          The locale whose lines define the types (types; default: es)
  --groups a,b         Only these groups: validation, sub/file, package::group
  --split              One JSON file per group instead of a single file (export)
  --module             Write an ES module (export default {...}) instead of JSON (export)
  --compress           No indentation (export)
  --no-vendor          Skip vendor/{package} translations
  --no-json            Skip the {locale}.json files
  --no-sort            Keep the keys in the order of the files
  --help               Show this help`

interface Parsed {
  command: string | undefined
  positional: string[]
  flags: Set<string>
  values: Map<string, string>
}

export function parseArguments(argv: string[]): Parsed {
  const parsed: Parsed = { command: undefined, positional: [], flags: new Set(), values: new Map() }
  const withValue = new Set(['--locales', '--locale', '--groups', '--out'])

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index]!

    if (argument.startsWith('--')) {
      const [name, inline] = argument.split('=', 2) as [string, string | undefined]

      if (withValue.has(name)) {
        const value = inline ?? argv[++index]

        if (value === undefined || value.startsWith('--')) {
          throw new Error(`The option ${name} needs a value.`)
        }

        parsed.values.set(name, value)
      } else {
        parsed.flags.add(name)
      }
    } else if (parsed.command === undefined) {
      parsed.command = argument
    } else {
      parsed.positional.push(argument)
    }
  }

  return parsed
}

function list(value: string | undefined): string[] | undefined {
  return value
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function readOptions(parsed: Parsed): ReadLangOptions {
  return {
    locales: list(parsed.values.get('--locales')),
    groups: list(parsed.values.get('--groups')),
    vendor: !parsed.flags.has('--no-vendor'),
    json: !parsed.flags.has('--no-json'),
    sort: !parsed.flags.has('--no-sort'),
  }
}

/** The messages of a source: a lang directory or a JSON file in Lang.js format */
function readSource(source: string, options: ReadLangOptions): FlatMessages {
  if (statSync(source).isDirectory()) {
    return readLangDirectory(source, options)
  }

  return JSON.parse(readFileSync(source, 'utf8')) as FlatMessages
}

/** The sources and the target: with --out, every positional argument is a source */
function sourcesAndTarget(parsed: Parsed, missing: string): { sources: string[]; target: string | undefined } {
  const out = parsed.values.get('--out')
  const sources = out === undefined ? parsed.positional.slice(0, 1) : parsed.positional
  const target = out ?? parsed.positional[1]

  if (sources.length === 0) {
    throw new Error(missing)
  }

  return { sources, target }
}

/** The messages of every source, merged in order */
function readSources(sources: string[], cwd: string, options: ReadLangOptions): FlatMessages {
  const messages: FlatMessages = {}

  for (const source of sources) {
    for (const [entry, lines] of Object.entries(readSource(resolve(cwd, source), options))) {
      messages[entry] = FetchLoader.replaceRecursive(messages[entry] ?? {}, lines)
    }
  }

  return messages
}

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

/** Where each entry goes with --split: Laravel's layout */
export function splitPath(entry: string): string {
  const separator = entry.indexOf('::')
  const namespace = separator === -1 ? null : entry.slice(0, separator)
  const rest = separator === -1 ? entry : entry.slice(separator + 2)
  const dot = rest.indexOf('.')

  if (dot === -1) {
    return `${rest}.json`
  }

  const file = `${rest.slice(0, dot)}/${rest.slice(dot + 1)}.json`

  return namespace === null ? file : `vendor/${namespace}/${file}`
}

function exportMessages(parsed: Parsed, cwd: string): string[] {
  const { sources, target } = sourcesAndTarget(parsed, 'Missing <source>: the Laravel lang directory.')
  const messages = readSources(sources, cwd, readOptions(parsed))
  const indent = parsed.flags.has('--compress') ? undefined : 2
  const serialize = (value: unknown): string =>
    parsed.flags.has('--module') ? `export default ${JSON.stringify(value, null, indent)}\n` : `${JSON.stringify(value, null, indent)}\n`

  if (parsed.flags.has('--split')) {
    const directory = resolve(cwd, target ?? 'lang-json')
    const extension = parsed.flags.has('--module') ? '.js' : '.json'

    for (const [entry, lines] of Object.entries(messages)) {
      write(join(directory, splitPath(entry).replace(/\.json$/, extension)), serialize(lines))
    }

    return [`Written ${Object.keys(messages).length} files in ${directory}`]
  }

  const file = resolve(cwd, target ?? (parsed.flags.has('--module') ? 'lang.js' : 'lang.json'))

  write(file, serialize(messages))

  return [`Written ${file}`]
}

function exportTypes(parsed: Parsed, cwd: string): string[] {
  const { sources, target } = sourcesAndTarget(parsed, 'Missing <source>: a lang directory or a JSON file.')
  const locale = parsed.values.get('--locale') ?? 'es'
  const messages = readSources(sources, cwd, { ...readOptions(parsed), locales: [locale] })
  const file = resolve(cwd, target ?? 'lang.d.ts')

  write(file, generateTypes(messages, { locale, source: sources.join(', ') }))

  return [`Written ${file}`]
}

/** Runs the command line; returns the exit code */
export function run(argv: string[], cwd = process.cwd(), output: Pick<Console, 'log' | 'error'> = console): number {
  try {
    const parsed = parseArguments(argv)

    if (parsed.flags.has('--help') || parsed.command === undefined) {
      output.log(USAGE)

      return parsed.command === undefined && !parsed.flags.has('--help') ? 1 : 0
    }

    const sources = parsed.values.has('--out') ? parsed.positional : parsed.positional.slice(0, 1)
    const missing = sources.find((source) => !existsSync(resolve(cwd, source)))

    if (missing !== undefined) {
      throw new Error(`The source [${missing}] does not exist.`)
    }

    const commands: Record<string, (parsed: Parsed, cwd: string) => string[]> = {
      export: exportMessages,
      types: exportTypes,
    }

    const command = commands[parsed.command]

    if (!command) {
      throw new Error(`Unknown command [${parsed.command}].\n\n${USAGE}`)
    }

    command(parsed, cwd).forEach((line) => output.log(line))

    return 0
  } catch (error) {
    output.error((error as Error).message)

    return 1
  }
}
