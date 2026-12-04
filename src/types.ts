/**
 * Types of the translator: the messages, the replacements and the typed keys.
 *
 * Typed keys are opt-in. An app registers the shape of its messages (usually the ones of its
 * default locale) with module augmentation, and then `Lang.get()` autocompletes the keys and
 * requires the placeholders of each line:
 *
 * ```ts
 * declare module 'lang.js-next' {
 *   interface Register {
 *     catalog: {
 *       '*': { messages: typeof messages }
 *       blog: { posts: typeof posts }
 *     }
 *   }
 * }
 * ```
 */

/** The lines of a group: strings, nested groups or lists, like a Laravel `lang/es/file.php` */
export interface Lines {
  [key: string]: string | Lines | readonly string[]
}

/** A value for a `:placeholder` */
export type ReplacementValue = string | number | boolean | bigint | null | undefined | object

/** A function receives the text between `<tag>` and `</tag>` and returns what replaces it */
export type TagReplacement<R = string> = (inner: string) => R

/** Values for the placeholders of a line and functions for its tags */
export type Replacements<R = string> = Record<string, ReplacementValue | TagReplacement<R>>

/** Called with a missing key; what it returns is used instead of the key */
export type MissingKeyHandler = (
  key: string,
  replace: Replacements<unknown>,
  locale: string,
  fallback: boolean,
) => string | null | undefined | void

/** Decides the locales to try for a key, in order, from `[locale, fallback]` */
export type LocalesResolver = (locales: string[]) => string[]

/** Formats an object of a class when it is used as a replacement */
export type StringableHandler<T = never> = (value: T) => string

/** Called after the locale changes */
export type LocaleListener = (locale: string, previous: string) => void

/**
 * Messages in Lang.js format: `{ 'en.validation': {...}, 'blog::en.posts': {...} }`, one entry
 * per `[namespace::]locale.group`. This is what an export of Laravel lang files produces.
 *
 * JSON lines (the text is the key) may come as `{ 'es': {...} }` or, as Laravel-JS-Localization
 * writes them, `{ 'es:strings': {...} }`.
 */
export type FlatMessages = Record<string, Lines>

/** Options of a translator */
export interface TranslatorOptions {
  /** Current locale; `en` by default, as in Laravel */
  locale?: string
  /** Locale used when a key is missing in the current one */
  fallback?: string
  /** Messages in Lang.js format, see `FlatMessages` */
  messages?: FlatMessages
  /** Gives the lines of each group the first time they are needed; an `ArrayLoader` by default */
  loader?: import('./loaders').Loader
}

/** Registry for typed keys, augmented by the app; see the top of this file */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Register {}

/**
 * The catalog of the app: namespace (`*` for the app's own) → group → lines. In the `*` namespace, a
 * string instead of a group is a JSON line (`lang/{locale}.json`), whose key is the text itself.
 */
export type Catalog = Record<string, Record<string, Lines | string>>

/** The registered catalog, or `null` when the app did not register one (any string is a key) */
export type RegisteredCatalog = Register extends { catalog: infer C extends Catalog } ? C : null

type Join<Head extends string, Tail extends string> = Tail extends '' ? Head : `${Head}.${Tail}`

/** Every path inside a group: `title`, `errors.required`... and the nested groups themselves */
export type LinePath<L> = L extends string | readonly string[]
  ? ''
  : {
      [K in keyof L & string]: L[K] extends string | readonly string[]
        ? K
        : K | Join<K, LinePath<L[K]>>
    }[keyof L & string]

type GroupKeys<Groups> = {
  [G in keyof Groups & string]: G | Join<G, LinePath<Groups[G]>>
}[keyof Groups & string]

/** Every key of a catalog: `messages.welcome` and `blog::posts.title` */
export type CatalogKey<C extends Catalog> = {
  [N in keyof C & string]: N extends '*' ? GroupKeys<C[N]> : `${N}::${GroupKeys<C[N]>}`
}[keyof C & string]

/** Keys accepted by the translator: the registered ones, or any string */
export type TranslationKey = RegisteredCatalog extends Catalog ? CatalogKey<RegisteredCatalog> : string

type At<L, Path extends string> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof L
    ? At<L[Head], Rest>
    : Path extends keyof L
      ? L[Path]
      : never
  : Path extends keyof L
    ? L[Path]
    : never

// The whole key first: a JSON line's key may have dots
type InNamespace<Groups, Key extends string> = Key extends keyof Groups
  ? Groups[Key]
  : Key extends `${infer Group}.${infer Rest}`
    ? Group extends keyof Groups
      ? At<Groups[Group], Rest>
      : never
    : never

/** The line of a key in a catalog */
export type LineOf<C extends Catalog, K extends string> = K extends `${infer N}::${infer Rest}`
  ? N extends keyof C
    ? InNamespace<C[N], Rest>
    : never
  : '*' extends keyof C
    ? InNamespace<C['*'], K>
    : never

type WordChar =
  | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm'
  | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w' | 'x' | 'y' | 'z'
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M'
  | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T' | 'U' | 'V' | 'W' | 'X' | 'Y' | 'Z'
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '_'

type Word<S extends string, Acc extends string = ''> = S extends `${infer C}${infer Rest}`
  ? C extends WordChar
    ? Word<Rest, `${Acc}${C}`>
    : Acc
  : Acc

/** `:NAME` and `:Name` are filled by the `name` replacement */
type ReplacementName<P extends string> = P extends Uppercase<P>
  ? P extends Lowercase<P>
    ? P
    : Lowercase<P>
  : Uncapitalize<P>

/** The names of the `:placeholders` of a line; `:count` is filled by `choice()` */
export type Placeholders<S> = S extends `${string}:${infer Rest}`
  ? Word<Rest> extends ''
    ? Placeholders<Rest>
    : ReplacementName<Word<Rest>> | Placeholders<Rest>
  : never

/** The replacements a key needs: required when its line has placeholders */
export type ReplacementsFor<K extends string, R = string> = RegisteredCatalog extends Catalog
  ? [Placeholders<LineOf<RegisteredCatalog, K>>] extends [never]
    ? [replace?: Replacements<R>]
    : [replace: Record<Placeholders<LineOf<RegisteredCatalog, K>>, ReplacementValue> & Replacements<R>]
  : [replace?: Replacements<R>]

/** The replacements `choice()` needs: like `ReplacementsFor`, but `:count` is filled by the number */
export type ChoiceReplacementsFor<K extends string, R = string> = RegisteredCatalog extends Catalog
  ? [Exclude<Placeholders<LineOf<RegisteredCatalog, K>>, 'count'>] extends [never]
    ? [replace?: Replacements<R>]
    : [
        replace: Record<Exclude<Placeholders<LineOf<RegisteredCatalog, K>>, 'count'>, ReplacementValue> &
          Replacements<R>,
      ]
  : [replace?: Replacements<R>]

/** Same shape with every string widened, for the lines of the other locales */
export type Translated<L> = L extends string
  ? string
  : L extends readonly string[]
    ? readonly string[]
    : { readonly [K in keyof L]: Translated<L[K]> }
