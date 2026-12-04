import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { APP, FetchLoader, type Loader } from './loaders'
import { readLangFile } from './sources'
import type { Lines } from './types'

export { parsePhpLangFile, PhpParseError } from './php'
export { readLangDirectory, readLangFile, type ReadLangOptions } from './sources'
export { generateTypes, type GenerateTypesOptions } from './types-generator'

/**
 * Reads the lines from disk, with the same layout and rules as Laravel's `FileLoader`. A group may be
 * a Laravel PHP file (read without PHP, see `parsePhpLangFile()`) or a JSON file; with both, the
 * JSON lines win:
 *
 * - `{path}/{locale}/{group}.php|json` for the app's groups, from every path (later paths override);
 * - `{hint}/{locale}/{group}.php|json` for a namespace, overridden by
 *   `{path}/vendor/{namespace}/{locale}/{group}.php|json`;
 * - `{path}/{locale}.json` and `{jsonPath}/{locale}.json` for the JSON lines.
 *
 * So a Node.js app can point it at the `lang` directory of a Laravel app. Files are read
 * synchronously, so `get()` works without `preload()`, as in Laravel. A missing file has no lines.
 * Only for Node.js: import it from `lang.js-next/node`.
 */
export class FileLoader implements Loader {
  protected paths: string[]

  protected jsonPaths: string[] = []

  protected hints: Record<string, string> = {}

  constructor(paths: string | string[]) {
    this.paths = Array.isArray(paths) ? [...paths] : [paths]
  }

  load(locale: string, group: string, namespace: string | null = APP): Lines {
    const scope = namespace ?? APP

    if (group === APP && scope === APP) {
      return this.merged([...this.paths, ...this.jsonPaths].map((path) => join(path, `${locale}.json`)))
    }

    if (scope === APP) {
      return this.merged(this.paths.flatMap((path) => FileLoader.groupFiles(join(path, locale), group)))
    }

    const hint = this.hints[scope]

    if (hint === undefined) {
      return {}
    }

    const lines = this.merged(FileLoader.groupFiles(join(hint, locale), group))
    const overrides = this.merged(this.paths.flatMap((path) => FileLoader.groupFiles(join(path, 'vendor', scope, locale), group)))

    return FetchLoader.replaceRecursive(lines, overrides)
  }

  /** Another directory with the app's lang files; later paths override earlier ones */
  addPath(path: string): void {
    this.paths.push(path)
  }

  addNamespace(namespace: string, hint: string): void {
    this.hints[namespace] = hint
  }

  addJsonPath(path: string): void {
    this.jsonPaths.push(path)
  }

  namespaces(): Record<string, string> {
    return { ...this.hints }
  }

  protected merged(files: string[]): Lines {
    return files.reduce<Lines>((result, file) => FetchLoader.replaceRecursive(result, this.read(file)), {})
  }

  protected read(file: string): Lines {
    return existsSync(file) ? readLangFile(file) : {}
  }

  /** The PHP file of a group and then its JSON file, which wins */
  protected static groupFiles(directory: string, group: string): string[] {
    return [join(directory, `${group}.php`), join(directory, `${group}.json`)]
  }
}
