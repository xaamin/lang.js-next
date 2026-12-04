import type { Loader } from './loaders'
import type { MessageSelector } from './MessageSelector'
import { type LoadedLines, type Macro, type ParsedKey, Translator } from './Translator'
import type {
  Catalog,
  ChoiceReplacementsFor,
  FlatMessages,
  LineOf,
  LocaleListener,
  LocalesResolver,
  Lines,
  MissingKeyHandler,
  RegisteredCatalog,
  Replacements,
  ReplacementsFor,
  StringableHandler,
  Translated,
  TranslationKey,
} from './types'

/** What `get()` returns for a key: its line when the catalog is registered */
export type LineResult<K extends string> = RegisteredCatalog extends Catalog
  ? LineOf<RegisteredCatalog, K> extends string
    ? string
    : Translated<LineOf<RegisteredCatalog, K>>
  : string | Lines | readonly string[]

type GetArgs<K extends string> = [...ReplacementsFor<K>, locale?: string, fallback?: boolean]

type ChoiceArgs<K extends string> = [...ChoiceReplacementsFor<K>, locale?: string]

type Countable = number | { length: number } | { size: number }

/**
 * Static facade over one shared `Translator`: use it anywhere, inside
 * React or not (`Lang.get('messages.welcome')`), and `swap()` it in tests. With a registered
 * catalog (see `Register`), keys autocomplete and their placeholders are required.
 */
export class Lang {
  private static _instance: Translator = new Translator()

  static swap(instance: Translator): void {
    Lang._instance = instance
  }

  static reset(): void {
    Lang._instance = new Translator()
  }

  static instance(): Translator {
    return Lang._instance
  }

  static get<K extends TranslationKey>(key: K, ...args: GetArgs<K>): LineResult<K> {
    const [replace, locale, fallback] = args as unknown as [Replacements?, string?, boolean?]

    return Lang._instance.get(key, replace, locale, fallback) as LineResult<K>
  }

  /** Alias of `get()` */
  static trans<K extends TranslationKey>(key: K, ...args: GetArgs<K>): LineResult<K> {
    return Lang.get(key, ...args)
  }

  static string<K extends TranslationKey>(key: K, ...args: GetArgs<K>): string {
    const [replace, locale, fallback] = args as unknown as [Replacements?, string?, boolean?]

    return Lang._instance.string(key, replace, locale, fallback)
  }

  static array<K extends TranslationKey>(key: K, ...args: GetArgs<K>): Lines | readonly string[] {
    const [replace, locale, fallback] = args as unknown as [Replacements?, string?, boolean?]

    return Lang._instance.array(key, replace, locale, fallback)
  }

  static choice<K extends TranslationKey>(key: K, number: Countable, ...args: ChoiceArgs<K>): string {
    const [replace, locale] = args as unknown as [Replacements?, string?]

    return Lang._instance.choice(key, number, replace, locale)
  }

  /** Alias of `choice()` */
  static transChoice<K extends TranslationKey>(key: K, number: Countable, ...args: ChoiceArgs<K>): string {
    return Lang.choice(key, number, ...args)
  }

  static rich<R, K extends TranslationKey = TranslationKey>(
    key: K,
    replace: Replacements<R> = {},
    locale?: string,
    fallback = true,
  ): Array<string | R> {
    return Lang._instance.rich(key, replace, locale, fallback)
  }

  static has(key: string, locale?: string, fallback = true): boolean {
    return Lang._instance.has(key, locale, fallback)
  }

  static hasForLocale(key: string, locale?: string): boolean {
    return Lang._instance.hasForLocale(key, locale)
  }

  static setMessages(messages: FlatMessages): Translator {
    return Lang._instance.setMessages(messages)
  }

  static addFlatMessages(messages: FlatMessages): Translator {
    return Lang._instance.addFlatMessages(messages)
  }

  static addMessages(locale: string, group: string, lines: Lines, namespace?: string): Translator {
    return Lang._instance.addMessages(locale, group, lines, namespace)
  }

  static addLines(lines: Record<string, string>, locale: string, namespace?: string): Translator {
    return Lang._instance.addLines(lines, locale, namespace)
  }

  static addJson(locale: string, lines: Record<string, string>): Translator {
    return Lang._instance.addJson(locale, lines)
  }

  static stringable<T>(type: abstract new (...args: never[]) => T, handler: StringableHandler<T>): Translator {
    return Lang._instance.stringable(type, handler)
  }

  static handleMissingKeysUsing(handler: MissingKeyHandler | null): Translator {
    return Lang._instance.handleMissingKeysUsing(handler)
  }

  static determineLocalesUsing(resolver: LocalesResolver | null): Translator {
    return Lang._instance.determineLocalesUsing(resolver)
  }

  static getLocale(): string {
    return Lang._instance.getLocale()
  }

  /** Alias of `getLocale()` */
  static locale(): string {
    return Lang._instance.locale()
  }

  static currentLocale(): string {
    return Lang._instance.currentLocale()
  }

  static isLocale(locale: string): boolean {
    return Lang._instance.isLocale(locale)
  }

  static setLocale(locale: string): Translator {
    return Lang._instance.setLocale(locale)
  }

  static getFallback(): string | null {
    return Lang._instance.getFallback()
  }

  static setFallback(fallback: string | null): Translator {
    return Lang._instance.setFallback(fallback)
  }

  static onLocaleChange(listener: LocaleListener): () => void {
    return Lang._instance.onLocaleChange(listener)
  }

  static getSelector(): MessageSelector {
    return Lang._instance.getSelector()
  }

  static setSelector(selector: MessageSelector): Translator {
    return Lang._instance.setSelector(selector)
  }

  static setLoaded(loaded: LoadedLines): Translator {
    return Lang._instance.setLoaded(loaded)
  }

  static getLoaded(): LoadedLines {
    return Lang._instance.getLoaded()
  }

  static load(namespace: string, group: string, locale: string): void | Promise<void> {
    return Lang._instance.load(namespace, group, locale)
  }

  static preload(groups?: string[], locales?: string[]): Promise<void> {
    return Lang._instance.preload(groups, locales)
  }

  static isLoaded(namespace: string, group: string, locale: string): boolean {
    return Lang._instance.isLoaded(namespace, group, locale)
  }

  static getLoader(): Loader {
    return Lang._instance.getLoader()
  }

  static addNamespace(namespace: string, hint: string): Translator {
    return Lang._instance.addNamespace(namespace, hint)
  }

  static addPath(path: string): Translator {
    return Lang._instance.addPath(path)
  }

  static addJsonPath(path: string): Translator {
    return Lang._instance.addJsonPath(path)
  }

  static parseKey(key: string): ParsedKey {
    return Lang._instance.parseKey(key)
  }

  static setParsedKey(key: string, parsed: ParsedKey): Translator {
    return Lang._instance.setParsedKey(key, parsed)
  }

  static flushParsedKeys(): Translator {
    return Lang._instance.flushParsedKeys()
  }

  /**
   * Adds a method to every translator and to the facade:
   * `Lang.macro('shout', function (key) { return this.string(key).toUpperCase() })` makes
   * `Lang.shout('messages.welcome')` work
   */
  static macro(name: string, macro: Macro): void {
    if (name in Lang && !Translator.hasMacro(name)) {
      throw new Error(`[${name}] is a method of the facade and cannot be a macro.`)
    }

    Translator.macro(name, macro)

    Object.defineProperty(Lang, name, {
      configurable: true,
      writable: true,
      value: (...args: unknown[]) => Lang._instance.callMacro(name, ...args),
    })
  }

  /** Adds every function of the object as a macro; with `replace` false, keeps existing macros */
  static mixin(mixin: Record<string, unknown>, replace = true): void {
    for (const [name, value] of Object.entries(mixin)) {
      if (typeof value === 'function' && (replace || !Translator.hasMacro(name))) {
        Lang.macro(name, value as Macro)
      }
    }
  }

  static hasMacro(name: string): boolean {
    return Translator.hasMacro(name)
  }

  /** Removes every macro, from the translators and from the facade */
  static flushMacros(): void {
    for (const name of Lang.macroNames()) {
      delete (Lang as unknown as Record<string, unknown>)[name]
    }

    Translator.flushMacros()
  }

  private static macroNames(): string[] {
    return Object.getOwnPropertyNames(Lang).filter((name) => Translator.hasMacro(name))
  }
}

/** The line of the key through the facade */
export function __<K extends TranslationKey>(key: K, ...args: GetArgs<K>): LineResult<K> {
  return Lang.get(key, ...args)
}

/** The pluralized line of the key through the facade */
export function trans_choice<K extends TranslationKey>(key: K, number: Countable, ...args: ChoiceArgs<K>): string {
  return Lang.choice(key, number, ...args)
}

/**
 * Declares the lines of a group keeping their literal types (for typed keys and placeholders)
 * without writing `as const`
 */
export function defineLines<const L extends Lines>(lines: L): L {
  return lines
}
