import { APP, ArrayLoader, type Loader } from './loaders'
import { MessageSelector } from './MessageSelector'
import {
  type Constructor,
  makeReplacements,
  makeRichReplacements,
  type StringableHandlers,
} from './replacements'
import type {
  FlatMessages,
  LocaleListener,
  LocalesResolver,
  Lines,
  MissingKeyHandler,
  Replacements,
  StringableHandler,
  TranslatorOptions,
} from './types'

type LineValue = string | Lines | readonly string[]

/** The loaded lines, as Laravel keeps them: namespace → group → locale → lines */
export type LoadedLines = Record<string, Record<string, Record<string, Lines>>>

/** A key split as `[namespace, group, item]`; the namespace is `*` for the app's own lines */
export type ParsedKey = [namespace: string, group: string, item: string | null]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Macro = (this: Translator, ...args: any[]) => unknown

/**
 * Translates keys like Laravel's `Illuminate\Translation\Translator`: JSON lines whose key is the
 * text, `group.key` lines of the current locale and then of the fallback, `namespace::group.key`
 * lines of packages, `:placeholder` replacements and pluralization with `choice()`. A `Loader` gives
 * the lines of each group the first time they are needed.
 *
 * Arguments taken out of a key (namespace, group, item) and of a Lang.js entry (locale, group) are
 * trimmed: `' blog :: posts . title '` is `blog::posts.title`.
 */
export class Translator {
  protected static macros = new Map<string, Macro>()

  protected currentLocaleValue: string

  protected fallback: string | null

  protected loader: Loader

  protected loaded: LoadedLines = {}

  protected pending = new Map<string, Promise<void>>()

  protected parsed = new Map<string, ParsedKey>()

  protected selector = new MessageSelector()

  protected stringableHandlers: StringableHandlers = new Map()

  protected missingKeyHandler: MissingKeyHandler | null = null

  protected handleMissingKeys = true

  protected localesResolver: LocalesResolver | null = null

  protected listeners = new Set<LocaleListener>()

  constructor(options: TranslatorOptions = {}) {
    this.currentLocaleValue = Translator.validLocale(options.locale ?? 'en')
    this.fallback = options.fallback ?? null
    this.loader = options.loader ?? new ArrayLoader()

    if (options.messages) {
      this.addFlatMessages(options.messages)
    }
  }

  // Messages

  /**
   * Replaces every loaded line with messages in Lang.js format: `{ 'en.validation': {...},
   * 'blog::en.posts': {...} }`
   */
  setMessages(messages: FlatMessages): this {
    this.loaded = {}

    return this.addFlatMessages(messages)
  }

  /**
   * Adds messages in Lang.js format, merging them with the loaded ones. An entry with only a locale
   * (`es`, or `es:strings` as Laravel-JS-Localization writes it) holds JSON lines.
   */
  addFlatMessages(messages: FlatMessages): this {
    for (const [entry, lines] of Object.entries(messages)) {
      const { namespace, rest } = Translator.splitNamespace(entry)
      const dot = rest.indexOf('.')
      const json = /^([^.:\s]+)(?::strings)?$/.exec(rest)

      // JSON lines: `es` or, as Laravel-JS-Localization exports them, `es:strings`
      if (dot === -1 && json && namespace === APP) {
        this.addJson(json[1] as string, lines as Record<string, string>)

        continue
      }

      if (dot === -1) {
        throw new Error(`The messages entry [${entry}] must be "[namespace::]locale.group", "locale" or "locale:strings".`)
      }

      this.addMessages(rest.slice(0, dot).trim(), rest.slice(dot + 1).trim(), lines, namespace)
    }

    return this
  }

  /**
   * Adds the lines of a group of a locale, like a `lang/{locale}/{group}.php` file; with a
   * namespace, like the lang files of a package. Merges with the lines already loaded.
   */
  addMessages(locale: string, group: string, lines: Lines, namespace: string = APP): this {
    const groups = (this.loaded[namespace] ??= {})
    const locales = (groups[group] ??= {})

    locales[locale] = Translator.merge(locales[locale] ?? {}, lines)

    return this
  }

  /** Adds lines by dotted key: `{ 'group.item': 'line' }` */
  addLines(lines: Record<string, string>, locale: string, namespace: string = APP): this {
    for (const [key, line] of Object.entries(lines)) {
      const dot = key.indexOf('.')

      if (dot === -1) {
        continue
      }

      this.addMessages(locale, key.slice(0, dot).trim(), Translator.nest(key.slice(dot + 1).trim(), line), namespace)
    }

    return this
  }

  /** Adds lines whose key is the text itself, like a `lang/{locale}.json` file */
  addJson(locale: string, lines: Record<string, string>): this {
    return this.addMessages(locale, APP, lines, APP)
  }

  /** Replaces every loaded line, in Laravel's shape: namespace → group → locale → lines */
  setLoaded(loaded: LoadedLines): this {
    this.loaded = loaded

    return this
  }

  /** Every loaded line: namespace → group → locale → lines (`*` → `*` holds the JSON lines) */
  getLoaded(): LoadedLines {
    return this.loaded
  }

  // Loading

  /**
   * Loads a group of a locale from the loader, once. With a loader that returns promises, returns
   * the promise to wait for; the group is used once it resolves.
   */
  load(namespace: string, group: string, locale: string): void | Promise<void> {
    if (this.isLoaded(namespace, group, locale)) {
      return
    }

    const id = `${namespace}::${group}::${locale}`
    const waiting = this.pending.get(id)

    if (waiting) {
      return waiting
    }

    const lines = this.loader.load(locale, group, namespace)

    if (!(lines instanceof Promise)) {
      this.store(namespace, group, locale, lines)

      return
    }

    const promise = lines
      .then((resolved) => {
        this.store(namespace, group, locale, resolved)
      })
      .finally(() => {
        this.pending.delete(id)
      })

    this.pending.set(id, promise)

    return promise
  }

  /**
   * Loads, before using them, the groups (`group` or `namespace::group`) and the JSON lines of the
   * locales: by default the current locale, its language and the fallback. Needed with a loader that
   * returns promises, such as `FetchLoader`.
   */
  async preload(groups: string[] = [], locales: string[] = this.localeArray(this.currentLocaleValue)): Promise<void> {
    const jobs: Array<void | Promise<void>> = []

    for (const locale of locales) {
      jobs.push(this.load(APP, APP, locale))

      for (const entry of groups) {
        const { namespace, rest } = Translator.splitNamespace(entry)

        jobs.push(this.load(namespace, rest, locale))
      }
    }

    await Promise.all(jobs)
  }

  /** If a group of a locale is loaded */
  isLoaded(namespace: string, group: string, locale: string): boolean {
    return this.loaded[namespace]?.[group]?.[locale] !== undefined
  }

  getLoader(): Loader {
    return this.loader
  }

  /** Registers where the lines of a package are, in the loader */
  addNamespace(namespace: string, hint: string): this {
    this.loader.addNamespace(namespace, hint)

    return this
  }

  /** Adds a place with the app's lang files, if the loader reads paths */
  addPath(path: string): this {
    if (typeof this.loader.addPath !== 'function') {
      throw new Error('The loader does not read paths.')
    }

    this.loader.addPath(path)

    return this
  }

  /** Adds a place with JSON lines, in the loader */
  addJsonPath(path: string): this {
    this.loader.addJsonPath(path)

    return this
  }

  // Lines

  /** If the key has a line in the locale or, with fallback, in the fallback locale */
  has(key: string, locale?: string, fallback = true): boolean {
    const target = locale || this.currentLocaleValue

    const handleMissingKeys = this.handleMissingKeys

    this.handleMissingKeys = false

    const line = this.get(key, {}, target, fallback)

    this.handleMissingKeys = handleMissingKeys

    if (this.loaded[APP]?.[APP]?.[target]?.[key] !== undefined) {
      return true
    }

    return line !== key
  }

  /** If the key has a line in the locale, without looking in the fallback */
  hasForLocale(key: string, locale?: string): boolean {
    return this.has(key, locale, false)
  }

  /**
   * The line of the key with its replacements. A group or nested key returns its lines; a missing
   * key returns the key itself (or what the missing keys handler returns).
   */
  get(key: string, replace: Replacements = {}, locale?: string, fallback = true): LineValue {
    const target = locale || this.currentLocaleValue

    this.load(APP, APP, target)

    const json = this.loaded[APP]?.[APP]?.[target]?.[key]

    if (typeof json === 'string') {
      return makeReplacements(json, replace, this.stringableHandlers)
    }

    const [namespace, group, item] = this.parseKey(key)

    for (const candidate of this.localeArray(target, fallback)) {
      const line = this.getLine(namespace, group, candidate, item, replace)

      if (line !== undefined) {
        return line
      }
    }

    return makeReplacements(this.handleMissingKey(key, replace, target, fallback), replace, this.stringableHandlers)
  }

  /** Like `get()`, but the line must be a string */
  string(key: string, replace: Replacements = {}, locale?: string, fallback = true): string {
    const value = this.get(key, replace, locale, fallback)

    if (typeof value !== 'string') {
      throw new TypeError(`Translation value for key [${key}] must be a string, ${Translator.typeOf(value)} given.`)
    }

    return value
  }

  /** Like `get()`, but the line must be a group or a list */
  array(key: string, replace: Replacements = {}, locale?: string, fallback = true): Lines | readonly string[] {
    const value = this.get(key, replace, locale, fallback)

    if (typeof value === 'string') {
      throw new TypeError(`Translation value for key [${key}] must be an array, string given.`)
    }

    return value
  }

  /**
   * The segment of a pluralized line for the number (or the length of a list, the size of a Set or
   * Map), with `:count` filled with it unless given
   */
  choice(key: string, number: number | { length: number } | { size: number }, replace: Replacements = {}, locale?: string): string {
    const target = this.localeForChoice(key, locale)
    const count = Translator.count(number)
    const line = this.get(key, {}, target)

    const chosen = this.selector.choose(typeof line === 'string' ? line : key, count, target)

    return makeReplacements(chosen, { count, ...replace }, this.stringableHandlers)
  }

  /**
   * Like `get()` for a string line, but a tag replacement may return anything, such as a React
   * element: the text parts and what the tag functions returned, in order
   */
  rich<R>(key: string, replace: Replacements<R> = {}, locale?: string, fallback = true): Array<string | R> {
    const line = this.get(key, {}, locale, fallback)

    return makeRichReplacements(typeof line === 'string' ? line : key, replace, this.stringableHandlers)
  }

  /** Registers how to print objects of a class used as replacements, like `Lang::stringable()` */
  stringable<T>(type: abstract new (...args: never[]) => T, handler: StringableHandler<T>): this {
    this.stringableHandlers.set(type as unknown as Constructor, handler as StringableHandler<never>)

    return this
  }

  /** Called for each missing key, for example to log it or fail a test; null removes it */
  handleMissingKeysUsing(handler: MissingKeyHandler | null): this {
    this.missingKeyHandler = handler

    return this
  }

  /**
   * Decides the locales to try, from `[locale, fallback]`. By default a regional locale also tries
   * its language before the fallback (`en_GB`, `en`, then the fallback).
   */
  determineLocalesUsing(resolver: LocalesResolver | null): this {
    this.localesResolver = resolver

    return this
  }

  // Keys

  /**
   * Splits a key into `[namespace, group, item]`: `blog::posts.title` → `['blog', 'posts', 'title']`,
   * `messages.welcome` → `['*', 'messages', 'welcome']`. Each part is trimmed; results are cached.
   */
  parseKey(key: string): ParsedKey {
    const cached = this.parsed.get(key)

    if (cached) {
      return cached
    }

    const { namespace, rest } = Translator.splitNamespace(key)
    const segments = rest.split('.').map((segment) => segment.trim())
    const parsed: ParsedKey = [namespace, segments[0]!, segments.length > 1 ? segments.slice(1).join('.') : null]

    this.parsed.set(key, parsed)

    return parsed
  }

  /** Sets how a key is split, bypassing the parser */
  setParsedKey(key: string, parsed: ParsedKey): this {
    this.parsed.set(key, parsed)

    return this
  }

  /** Forgets every split key */
  flushParsedKeys(): this {
    this.parsed.clear()

    return this
  }

  // Locales

  getLocale(): string {
    return this.currentLocaleValue
  }

  /** Alias of `getLocale()` */
  locale(): string {
    return this.currentLocaleValue
  }

  /** Alias of `getLocale()` */
  currentLocale(): string {
    return this.currentLocaleValue
  }

  isLocale(locale: string): boolean {
    return this.currentLocaleValue === locale
  }

  setLocale(locale: string): this {
    const previous = this.currentLocaleValue

    this.currentLocaleValue = Translator.validLocale(locale)

    if (previous !== this.currentLocaleValue) {
      this.listeners.forEach((listener) => listener(this.currentLocaleValue, previous))
    }

    return this
  }

  getFallback(): string | null {
    return this.fallback
  }

  setFallback(fallback: string | null): this {
    this.fallback = fallback

    return this
  }

  /** Listens to locale changes, for example to render again; returns the function to stop */
  onLocaleChange(listener: LocaleListener): () => void {
    this.listeners.add(listener)

    return () => {
      this.listeners.delete(listener)
    }
  }

  getSelector(): MessageSelector {
    return this.selector
  }

  setSelector(selector: MessageSelector): this {
    this.selector = selector

    return this
  }

  // Macros

  /**
   * Adds a method to every translator. Inside the function,
   * `this` is the translator. Declare its type with module augmentation of `Translator`.
   */
  static macro(name: string, macro: Macro): void {
    if (name in Translator.prototype && !Translator.macros.has(name)) {
      throw new Error(`[${name}] is a method of the translator and cannot be a macro.`)
    }

    Translator.macros.set(name, macro)

    Object.defineProperty(Translator.prototype, name, {
      configurable: true,
      writable: true,
      value(this: Translator, ...args: unknown[]) {
        return macro.apply(this, args)
      },
    })
  }

  /** Adds every function of the object as a macro; with `replace` false, keeps existing macros */
  static mixin(mixin: Record<string, unknown>, replace = true): void {
    for (const [name, value] of Object.entries(mixin)) {
      if (typeof value === 'function' && (replace || !Translator.hasMacro(name))) {
        Translator.macro(name, value as Macro)
      }
    }
  }

  static hasMacro(name: string): boolean {
    return Translator.macros.has(name)
  }

  /** Removes every macro */
  static flushMacros(): void {
    for (const name of Translator.macros.keys()) {
      delete (Translator.prototype as unknown as Record<string, unknown>)[name]
    }

    Translator.macros.clear()
  }

  /** Calls a macro by name on this translator */
  callMacro(name: string, ...args: unknown[]): unknown {
    const macro = Translator.macros.get(name)

    if (!macro) {
      throw new Error(`Method [${name}] does not exist on the translator.`)
    }

    return macro.apply(this, args)
  }

  // Internals

  protected store(namespace: string, group: string, locale: string, lines: Lines): void {
    const groups = (this.loaded[namespace] ??= {})
    const locales = (groups[group] ??= {})

    // Lines added while the group was loading win
    locales[locale] = Translator.merge(lines, locales[locale] ?? {})
  }

  protected getLine(namespace: string, group: string, locale: string, item: string | null, replace: Replacements): LineValue | undefined {
    this.load(namespace, group, locale)

    const lines = this.loaded[namespace]?.[group]?.[locale]

    if (!lines) {
      return undefined
    }

    const line = item === null ? lines : Translator.dig(lines, item)

    if (typeof line === 'string') {
      return makeReplacements(line, replace, this.stringableHandlers)
    }

    if (Array.isArray(line)) {
      return line.length ? line.map((value: string) => makeReplacements(value, replace, this.stringableHandlers)) : undefined
    }

    if (line && typeof line === 'object' && Object.keys(line).length) {
      return this.replaceDeep(line as Lines, replace)
    }

    return undefined
  }

  protected replaceDeep(lines: Lines, replace: Replacements): Lines {
    const result: Lines = {}

    for (const [key, value] of Object.entries(lines)) {
      if (typeof value === 'string') {
        result[key] = makeReplacements(value, replace, this.stringableHandlers)
      } else if (Array.isArray(value)) {
        result[key] = value.map((line: string) => makeReplacements(line, replace, this.stringableHandlers))
      } else {
        result[key] = this.replaceDeep(value as Lines, replace)
      }
    }

    return result
  }

  /** The locales to try: the locale (and its language) and, with fallback, the fallback locale */
  protected localeArray(locale: string, fallback = true): string[] {
    const locales = [locale, fallback ? this.fallback : null].filter((value): value is string => !!value)

    const determined = this.localesResolver ? this.localesResolver(locales) : Translator.withLanguages(locales)

    return [...new Set(determined)]
  }

  protected localeForChoice(key: string, locale?: string): string {
    const target = locale || this.currentLocaleValue

    return this.hasForLocale(key, target) || !this.fallback ? target : this.fallback
  }

  protected handleMissingKey(key: string, replace: Replacements, locale: string, fallback: boolean): string {
    if (!this.handleMissingKeys || !this.missingKeyHandler) {
      return key
    }

    // Prevents loops when the handler translates
    this.handleMissingKeys = false

    try {
      return this.missingKeyHandler(key, replace, locale, fallback) ?? key
    } finally {
      this.handleMissingKeys = true
    }
  }

  protected static splitNamespace(key: string): { namespace: string; rest: string } {
    const separator = key.indexOf('::')

    if (separator === -1) {
      return { namespace: APP, rest: key.trim() }
    }

    return { namespace: key.slice(0, separator).trim() || APP, rest: key.slice(separator + 2).trim() }
  }

  /** The exact key first, then the dotted path */
  protected static dig(lines: Lines, item: string): LineValue | undefined {
    if (Object.prototype.hasOwnProperty.call(lines, item)) {
      return lines[item]
    }

    let current: LineValue | undefined = lines

    for (const segment of item.split('.').map((part) => part.trim())) {
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        return undefined
      }

      current = (current as Lines)[segment]
    }

    return current
  }

  protected static nest(path: string, line: string): Lines {
    return path
      .split('.')
      .map((segment) => segment.trim())
      .reduceRight<LineValue>((value, segment) => ({ [segment]: value }), line) as Lines
  }

  protected static merge(target: Lines, source: Lines): Lines {
    const result: Lines = { ...target }

    for (const [key, value] of Object.entries(source)) {
      const current = result[key]

      result[key] =
        value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
          ? Translator.merge(current as Lines, value as Lines)
          : value
    }

    return result
  }

  /** `en_GB` and `en-GB` also try `en`, before the fallback */
  protected static withLanguages(locales: string[]): string[] {
    return locales.flatMap((locale) => {
      const language = locale.split(/[-_]/)[0]!

      return language !== locale ? [locale, language] : [locale]
    })
  }

  protected static count(number: number | { length: number } | { size: number }): number {
    if (typeof number === 'number') {
      return number
    }

    return 'length' in number ? number.length : number.size
  }

  protected static validLocale(locale: string): string {
    if (['/', '\\', '..', '\0'].some((invalid) => locale.includes(invalid))) {
      throw new Error('Invalid characters present in locale.')
    }

    return locale.trim()
  }

  protected static typeOf(value: unknown): string {
    return Array.isArray(value) ? 'array' : typeof value
  }
}
