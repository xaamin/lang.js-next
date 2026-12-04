import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { FetchLoader } from './loaders'
import { parsePhpLangFile } from './php'
import type { FlatMessages, Lines } from './types'

/** Which lines to read from a Laravel lang directory */
export interface ReadLangOptions {
  /** Only these locales (`en`, `es`...); all by default */
  locales?: string[]
  /** Only these groups (`validation`, `sub/file`, `blog::posts`); all by default */
  groups?: string[]
  /** Read the published package translations in `vendor/{package}/{locale}`; true by default */
  vendor?: boolean
  /** Read the `{locale}.json` files; true by default */
  json?: boolean
  /** Sort the keys recursively; true by default */
  sort?: boolean
}

/**
 * Reads a Laravel lang directory (`lang/` or `resources/lang/`) into messages in Lang.js format,
 * without PHP:
 *
 * - `{locale}/{group}.php` and `.json`, also in subdirectories → `en.validation`, `en.sub/file`;
 * - `vendor/{package}/{locale}/{group}.php` → `package::en.group`;
 * - `{locale}.json` (the text is the key) → `en`.
 */
export function readLangDirectory(directory: string, options: ReadLangOptions = {}): FlatMessages {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) {
    throw new Error(`The lang directory [${directory}] does not exist.`)
  }

  const { locales, groups, vendor = true, json = true, sort = true } = options
  const messages: FlatMessages = {}

  const wanted = (locale: string, group: string | null, namespace?: string): boolean => {
    if (locales && !locales.includes(locale)) {
      return false
    }

    if (!groups || group === null) {
      return true
    }

    return groups.includes(namespace ? `${namespace}::${group}` : group)
  }

  const add = (entry: string, lines: Lines): void => {
    messages[entry] = FetchLoader.replaceRecursive(messages[entry] ?? {}, lines)
  }

  for (const name of readdirSync(directory).sort()) {
    const path = join(directory, name)

    if (statSync(path).isFile()) {
      if (json && name.endsWith('.json') && wanted(name.slice(0, -5), null)) {
        add(name.slice(0, -5), readLangFile(path))
      }

      continue
    }

    if (name === 'vendor') {
      if (vendor) {
        for (const pkg of readdirSync(path).sort()) {
          for (const locale of directoriesIn(join(path, pkg))) {
            for (const [group, file] of groupFiles(join(path, pkg, locale))) {
              if (wanted(locale, group, pkg)) {
                add(`${pkg}::${locale}.${group}`, readLangFile(file))
              }
            }
          }
        }
      }

      continue
    }

    for (const [group, file] of groupFiles(path)) {
      if (wanted(name, group)) {
        add(`${name}.${group}`, readLangFile(file))
      }
    }
  }

  return sort ? sortLines(messages) : messages
}

/** Reads one lang file: PHP or JSON */
export function readLangFile(file: string): Lines {
  const source = readFileSync(file, 'utf8')

  if (file.endsWith('.php')) {
    return parsePhpLangFile(source, file)
  }

  try {
    return JSON.parse(source) as Lines
  } catch (error) {
    throw new Error(`Could not read the lang file [${file}]: ${(error as Error).message}`)
  }
}

/** The groups of a locale directory: `validation` → file, `sub/file` → file in a subdirectory */
function groupFiles(directory: string): Array<[string, string]> {
  const files: Array<[string, string]> = []

  const walk = (current: string): void => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name)

      if (statSync(path).isDirectory()) {
        walk(path)
      } else if (/\.(php|json)$/.test(name)) {
        files.push([relative(directory, path).split(sep).join('/').replace(/\.(php|json)$/, ''), path])
      }
    }
  }

  walk(directory)

  return files
}

function directoriesIn(directory: string): string[] {
  return readdirSync(directory)
    .filter((name) => statSync(join(directory, name)).isDirectory())
    .sort()
}

function sortLines<T>(value: T): T {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value
  }

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sortLines((value as Record<string, unknown>)[key])]),
  ) as T
}
