import type { Lines } from './types'

/**
 * Gives the translator the lines of a group the first time it needs them, like Laravel's
 * `Illuminate\Contracts\Translation\Loader`. The group `*` of the namespace `*` holds the JSON lines
 * of the locale (the text is the key).
 *
 * `load()` may return a promise: the translator then waits for `preload()` before using the group,
 * because `get()` is synchronous.
 */
export interface Loader {
  load(locale: string, group: string, namespace?: string | null): Lines | Promise<Lines>

  /** Another place with the app's lang files; optional, as in Laravel only some loaders read paths */
  addPath?(path: string): void

  /** Where the lines of a package are, used for `namespace::group.key` */
  addNamespace(namespace: string, hint: string): void

  /** Another place with JSON lines (`{locale}.json`) */
  addJsonPath(path: string): void

  /** The hints of the registered namespaces */
  namespaces(): Record<string, string>
}

/** The app's own lines, without a namespace, as Laravel's `*` */
export const APP = '*'

/**
 * Lines kept in memory, like Laravel's `ArrayLoader`. It is the default loader: add the lines with
 * `addMessages()`.
 */
export class ArrayLoader implements Loader {
  protected messages: Record<string, Record<string, Record<string, Lines>>> = {}

  protected hints: Record<string, string> = {}

  protected jsonPaths: string[] = []

  load(locale: string, group: string, namespace: string | null = APP): Lines {
    return this.messages[namespace ?? APP]?.[locale]?.[group] ?? {}
  }

  /** Adds the lines of a group of a locale; with namespace `*` and group `*`, JSON lines */
  addMessages(locale: string, group: string, messages: Lines, namespace: string | null = APP): this {
    const key = namespace ?? APP

    this.messages[key] ??= {}
    this.messages[key][locale] ??= {}
    this.messages[key][locale][group] = messages

    return this
  }

  addNamespace(namespace: string, hint: string): void {
    this.hints[namespace] = hint
  }

  addJsonPath(path: string): void {
    this.jsonPaths.push(path)
  }

  /** The JSON paths that were added; an ArrayLoader keeps them only for reference */
  jsonPathsAdded(): string[] {
    return [...this.jsonPaths]
  }

  namespaces(): Record<string, string> {
    return { ...this.hints }
  }
}

/** Options of a `FetchLoader` */
export interface FetchLoaderOptions {
  /** Base URL of the app's lang files: `{path}/{locale}/{group}.json` and `{path}/{locale}.json` */
  path: string
  /** The fetch function to use; the global one by default */
  fetch?: typeof fetch
  /** Options for every request, such as headers or credentials */
  init?: RequestInit
}

/**
 * Reads the lines as JSON files over HTTP, mirroring Laravel's `FileLoader` layout:
 *
 * - `{path}/{locale}/{group}.json` for the app's groups;
 * - `{hint}/{locale}/{group}.json` for a namespace, overridden by
 *   `{path}/vendor/{namespace}/{locale}/{group}.json`;
 * - `{path}/{locale}.json` and `{jsonPath}/{locale}.json` for the JSON lines.
 *
 * A file that does not exist (404) has no lines. Call `translator.preload()` before using a group.
 */
export class FetchLoader implements Loader {
  protected paths: string[]

  protected jsonPaths: string[] = []

  protected hints: Record<string, string> = {}

  protected fetcher: typeof fetch

  protected init: RequestInit | undefined

  constructor(options: FetchLoaderOptions) {
    this.paths = [FetchLoader.trimSlash(options.path)]
    this.fetcher = options.fetch ?? ((...args) => fetch(...args))
    this.init = options.init
  }

  async load(locale: string, group: string, namespace: string | null = APP): Promise<Lines> {
    if (group === APP && (namespace ?? APP) === APP) {
      return this.loadJson(locale)
    }

    if (namespace === null || namespace === APP) {
      return this.merged(this.paths.map((path) => `${path}/${locale}/${group}.json`))
    }

    const hint = this.hints[namespace]

    if (hint === undefined) {
      return {}
    }

    const lines = await this.read(`${FetchLoader.trimSlash(hint)}/${locale}/${group}.json`)
    const overrides = await this.merged(this.paths.map((path) => `${path}/vendor/${namespace}/${locale}/${group}.json`))

    return FetchLoader.replaceRecursive(lines, overrides)
  }

  /** Another base URL with the app's lang files; later paths override earlier ones */
  addPath(path: string): void {
    this.paths.push(FetchLoader.trimSlash(path))
  }

  addNamespace(namespace: string, hint: string): void {
    this.hints[namespace] = hint
  }

  addJsonPath(path: string): void {
    this.jsonPaths.push(FetchLoader.trimSlash(path))
  }

  namespaces(): Record<string, string> {
    return { ...this.hints }
  }

  protected async loadJson(locale: string): Promise<Lines> {
    return this.merged([...this.paths, ...this.jsonPaths].map((path) => `${path}/${locale}.json`))
  }

  protected async merged(urls: string[]): Promise<Lines> {
    const all = await Promise.all(urls.map((url) => this.read(url)))

    return all.reduce<Lines>((result, lines) => FetchLoader.replaceRecursive(result, lines), {})
  }

  protected async read(url: string): Promise<Lines> {
    const response = await this.fetcher(url, this.init)

    if (response.status === 404) {
      return {}
    }

    if (!response.ok) {
      throw new Error(`Could not load the lang file [${url}]: ${response.status}.`)
    }

    return (await response.json()) as Lines
  }

  /** Like PHP's `array_replace_recursive()` */
  static replaceRecursive(target: Lines, source: Lines): Lines {
    const result: Lines = { ...target }

    for (const [key, value] of Object.entries(source)) {
      const current = result[key]

      result[key] =
        value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
          ? FetchLoader.replaceRecursive(current as Lines, value as Lines)
          : value
    }

    return result
  }

  protected static trimSlash(path: string): string {
    return path.trim().replace(/\/+$/, '')
  }
}
