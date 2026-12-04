# lang.js-next

Translations for JavaScript and TypeScript that work exactly like Laravel's.

If your backend is Laravel, your translations already live in `lang/{locale}/*.php` files, with
`:placeholders` and pluralized lines such as `'{0} none|[1,19] some|[20,*] many'`. lang.js-next
reads the same messages and returns the same results as Laravel's translator, so the browser, a
React or React Native app, or a Node script can use them without converting anything.

It is a modern successor of [Lang.js](https://github.com/rmariuzzo/Lang.js): written in TypeScript,
with typed keys, a static facade, and the behavior of Laravel 13's translator.

- Same lookup as Laravel: JSON lines, `group.key`, `package::group.key`, fallback locale.
- `:name`, `:Name` and `:NAME` placeholders, tag replacements and custom formatting of objects.
- Pluralization with explicit conditions and the plural rules of ~280 locales.
- Optional typed keys: unknown keys and missing placeholders do not compile.
- Works anywhere: no framework, no dependencies, about 5.6 KB minified and gzipped.
- Reads Laravel's PHP lang files without PHP, and a command line exports them to JSON and
  generates the types.

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Messages](#messages)
- [Getting lines](#getting-lines)
- [Placeholders](#placeholders)
- [Pluralization](#pluralization)
- [Rich text](#rich-text)
- [Locales and fallback](#locales-and-fallback)
- [Missing keys](#missing-keys)
- [Loaders](#loaders)
- [Macros](#macros)
- [Typed keys](#typed-keys)
- [React](#react)
- [Testing](#testing)
- [Using your Laravel lang files](#using-your-laravel-lang-files)
- [Command line](#command-line)
- [Size](#size)
- [Differences from Laravel](#differences-from-laravel)
- [Migrating from Lang.js](#migrating-from-langjs)

## Install

```sh
npm install lang.js-next
# or
yarn add lang.js-next
# or
pnpm add lang.js-next
```

Requires an environment with ES2020 (any current browser, Node 18+, React Native).

## Quick start

```ts
import { Lang } from 'lang.js-next'

Lang.addMessages('en', 'messages', {
  welcome: 'Welcome, :name',
  apples: '{0} There are none|[1,19] There are some|[20,*] There are many',
})

Lang.addMessages('es', 'messages', {
  welcome: 'Bienvenido, :name',
})

Lang.setLocale('es')
Lang.setFallback('en')

Lang.get('messages.welcome', { name: 'Dayle' }) // Bienvenido, Dayle
Lang.choice('messages.apples', 10) // There are some (from the fallback)
```

`Lang` is a static facade over a single `Translator`, so you can call it from any module without
passing an instance around. You can also create and use your own instances:

```ts
import { Translator } from 'lang.js-next'

const translator = new Translator({
  locale: 'es',
  fallback: 'en',
  messages: { 'en.messages': { welcome: 'Welcome, :name' } },
})

translator.get('messages.welcome', { name: 'Dayle' })
```

The facade and the `Translator` have the same methods. `__()` and `trans_choice()` are exported as
well, if you prefer Laravel's helpers:

```ts
import { __, trans_choice } from 'lang.js-next'

__('messages.welcome', { name: 'Dayle' })
trans_choice('messages.apples', 3)
```

## Messages

Messages are organized as in Laravel: a **locale** (`en`), a **group** (the file name, `messages`)
and the **lines** of the group, which may be nested. Packages add a **namespace**.

```ts
// Like lang/en/messages.php
Lang.addMessages('en', 'messages', {
  welcome: 'Welcome!',
  errors: { required: 'This field is required.' },
})

// Like a package's lang files: used as 'blog::posts.title'
Lang.addMessages('en', 'posts', { title: 'Latest posts' }, 'blog')

// Like lang/es.json: the text itself is the key
Lang.addJson('es', { 'Welcome!': '¡Bienvenido!' })

// Line by line: 'group.key' => line
Lang.addLines({ 'messages.goodbye': 'Goodbye!' }, 'en')
```

Adding the same group again merges the lines. To load everything at once, use the Lang.js format,
with one entry per `[namespace::]locale.group`:

```ts
Lang.setMessages({
  'en.messages': { welcome: 'Welcome!' },
  'es.messages': { welcome: '¡Bienvenido!' },
  'blog::en.posts': { title: 'Latest posts' },
})
```

`setMessages()` replaces all the lines; `addFlatMessages()` takes the same format and merges. In
that format, an entry with only a locale holds JSON lines, written as `'es'` or as
[Laravel-JS-Localization](https://github.com/rmariuzzo/Laravel-JS-Localization) exports them,
`'es:strings'`:

```ts
Lang.setMessages({
  es: { 'Welcome!': '¡Bienvenido!' },
  'pl:strings': { 'Welcome!': 'Witamy!' },
})
```

To replace everything in the shape Laravel keeps internally (namespace → group → locale → lines,
where namespace `*` and group `*` hold the JSON lines), use `setLoaded()`; `getLoaded()` returns
that shape.

Spaces around the parts of keys and entries are ignored: `' blog :: posts . title '` is
`blog::posts.title`.

## Getting lines

| Method | Returns |
|---|---|
| `get(key, replace?, locale?, fallback = true)` | The line. For a group or a nested key, its lines; for a list, the list. For a missing key, the key itself |
| `string(key, ...)` | The line; throws a `TypeError` if it is not a string |
| `array(key, ...)` | The group or list; throws a `TypeError` if it is a string |
| `choice(key, number, replace?, locale?)` | The plural form for the number, see [Pluralization](#pluralization) |
| `rich(key, replace?, locale?, fallback = true)` | The line split in text and elements, see [Rich text](#rich-text) |
| `has(key, locale?)` | If the key has a line, in the locale or the fallback |
| `hasForLocale(key, locale?)` | If the key has a line in the locale, without the fallback |

`trans()` and `transChoice()` are aliases of `get()` and `choice()`.

The lookup follows Laravel: first the JSON lines of the locale, then the group lines of the locale
and then those of the fallback locale. A line is looked up first by its exact key and then by its
dotted path, so both `{ 'dotted.key': '...' }` and `{ dotted: { key: '...' } }` work.

## Placeholders

A placeholder is a word that starts with a colon. The same name fills three variants:

```ts
Lang.addMessages('en', 'messages', {
  welcome: 'Welcome, :name', // Welcome, dayle
  shout: 'Welcome, :NAME', // Welcome, DAYLE
  title: 'Welcome, :Name', // Welcome, Dayle
})

Lang.get('messages.welcome', { name: 'dayle' })
```

The longest name wins (`:amountTotal` is not filled with `:amount`), and replaced text is never
replaced again.

Values are printed like PHP prints them: numbers as they are, `true` as `1`, `false`, `null` and
`undefined` as an empty string, and objects with their `toString()`. To print objects of a class in
another way, register a handler; it also applies to subclasses:

```ts
class Money {
  constructor(public cents: number) {}
}

Lang.stringable(Money, (money) => `$${(money.cents / 100).toFixed(2)}`)

Lang.get('messages.balance', { amount: new Money(1050) }) // 'Your balance is :amount' → Your balance is $10.50
```

A function as a value replaces a tag. It receives the text between `<name>` and `</name>`:

```ts
Lang.get('messages.terms', { link: (text) => `<a href="/terms">${text}</a>` })
// 'Read <link>the terms</link>' → Read <a href="/terms">the terms</a>
```

## Pluralization

Separate the forms with `|`. With two forms, the first is the singular:

```ts
Lang.addMessages('en', 'messages', {
  apples: 'There is one apple|There are many apples',
  ranges: '{0} There are none|[1,19] There are some|[20,*] There are many',
  minutes: '{1} :count minute ago|[2,*] :count minutes ago',
})

Lang.choice('messages.apples', 1) // There is one apple
Lang.choice('messages.ranges', 0) // There are none
Lang.choice('messages.minutes', 5) // 5 minutes ago
```

- `{n}` matches one number, `[a,b]` an inclusive range, `[a,*]` from `a` up and `[*,b]` up to `b`.
- `:count` is filled with the number unless you pass your own `count`.
- The number can also be a list, a `Set` or a `Map`: their length or size is used.
- Without a matching condition, the form is picked with the plural rules of the locale. They are
  Laravel's rules, so a language with three forms (`'яблоко|яблока|яблок'` in Russian) or six
  (Arabic) picks the same form as in Laravel.
- If the locale has no line for the key, the plural rules of the fallback locale are used.

> **Spaces around each form are removed.** Unlike Laravel, which only trims the forms with a
> condition, lang.js-next trims every form and every condition argument, so you can write lines
> that are easy to read:
>
> ```ts
> 'one apple | :count apples' // choice(..., 1) → 'one apple', not 'one apple '
> '{0} none | [1, 19] some | [20, *] many' // spaces inside the conditions work too
> ```
>
> If you relied on a trailing space to join a form with more text (`choice(key, 1) + 'in your cart'`),
> put the whole sentence in the line instead: `'one apple in your cart|:count apples in your cart'`.
> Joining pieces of text also breaks in languages with a different word order.

## Rich text

`get()` returns a string, so a tag function must return a string too. When a tag must become
something else, such as a link component, use `rich()`. It returns the line split in text parts and
whatever the tag functions return:

```ts
Lang.rich('messages.terms', { link: (text) => ({ href: '/terms', text }) })
// ['Read ', { href: '/terms', text: 'the terms' }]
```

See [React](#react) for an example with components.

## Locales and fallback

```ts
Lang.setLocale('es') // throws if the locale has '/', '\', '..' or a null byte
Lang.getLocale() // 'es' (also locale() and currentLocale())
Lang.isLocale('es') // true
Lang.setFallback('en')
Lang.getFallback() // 'en'
```

The default locale is `en` and there is no fallback until you set one.

The fallback is used per key: a line missing in the locale is taken from the fallback locale. Pass
`false` as the last argument of `get()` to skip it.

A regional locale also tries its language: with `en-GB` (or `en_GB`), a key is looked up in `en-GB`,
then in `en`, then in the fallback. To decide the locales yourself, register a resolver; it receives
`[locale, fallback]` and returns the locales to try, in order:

```ts
Lang.determineLocalesUsing((locales) => [...locales, 'en'])
```

To react when the locale changes:

```ts
const stop = Lang.onLocaleChange((locale, previous) => {
  document.documentElement.lang = locale
})

stop() // stops listening
```

## Missing keys

A missing key returns the key itself, as in Laravel, so it is easy to spot. To log missing keys or
fail your tests, register a handler. What it returns replaces the key:

```ts
Lang.handleMissingKeysUsing((key, replace, locale, fallback) => {
  console.warn(`Missing translation [${key}] for [${locale}]`)
})
```

The handler is not called while `has()` checks a key, and it may call the translator itself.

## Loaders

Like Laravel, the translator asks a **loader** for the lines of a group the first time a key of that
group is used. The default `ArrayLoader` keeps lines in memory, so `addMessages()` is all you need.
To load lang files on demand, use `FetchLoader` or write your own.

### FetchLoader

`FetchLoader` reads JSON files over HTTP with the same layout as Laravel's lang directory:

| Lines | URL |
|---|---|
| A group | `{path}/{locale}/{group}.json` (every path added with `addPath()`, later ones win) |
| JSON lines | `{path}/{locale}.json` and `{jsonPath}/{locale}.json` |
| A package | `{hint}/{locale}/{group}.json`, overridden by `{path}/vendor/{namespace}/{locale}/{group}.json` |

A missing file (404) has no lines; any other error rejects. `FetchLoader` also works in Node.js 18+, with absolute URLs.

```ts
import { FetchLoader, Lang, Translator } from 'lang.js-next'

Lang.swap(
  new Translator({
    locale: 'es',
    fallback: 'en',
    loader: new FetchLoader({ path: '/lang', init: { credentials: 'same-origin' } }),
  }),
)

Lang.addNamespace('blog', '/vendor/blog/lang')

await Lang.preload(['messages', 'blog::posts'])

Lang.get('messages.welcome')
```

Fetching is asynchronous and `get()` is not, so call `preload()` with the groups a screen needs
before rendering it. By default it loads them, plus the JSON lines, for the current locale, its
language and the fallback; pass the locales as a second argument to choose. A group that is not
loaded yet behaves as missing. After changing the locale, preload again:

```ts
Lang.onLocaleChange(() => void Lang.preload(['messages']))
```

### FileLoader (Node.js)

In Node.js, `FileLoader` reads the same layout from disk. It reads synchronously, so `get()` works
without `preload()`, exactly as in Laravel. Import it from `lang.js-next/node`, so browser bundles
never include `fs`:

```ts
import { Translator } from 'lang.js-next'
import { FileLoader } from 'lang.js-next/node'

const lang = new Translator({ locale: 'es', fallback: 'en', loader: new FileLoader('./lang') })

lang.addNamespace('blog', './node_modules/blog/lang')
lang.get('messages.welcome', { name: 'Dayle' }) // reads ./lang/es/messages.json the first time
```

`new FileLoader(['./lang', './more-lang'])` takes several directories; later ones override earlier
ones, and `addPath()` adds more. A file with invalid JSON throws an error that names it.

### Your own loader

A loader implements `Loader`. `load()` may return the lines or a promise of them:

```ts
import type { Lines, Loader } from 'lang.js-next'

const loader: Loader = {
  load: (locale, group, namespace) => import(`./lang/${locale}/${group}.json`).then((module) => module.default as Lines),
  addNamespace: () => {},
  addJsonPath: () => {},
  namespaces: () => ({}),
}
```

Namespace `*` with group `*` asks for the JSON lines of the locale. `addPath()` is optional.

| Method | Like in Laravel |
|---|---|
| `load(namespace, group, locale)` | Loads one group once; returns a promise with an asynchronous loader |
| `preload(groups?, locales?)` | Not in Laravel: loads groups before using them |
| `isLoaded(namespace, group, locale)` | If a group is loaded |
| `getLoader()` | The loader |
| `addNamespace(namespace, hint)` | Where a package's lang files are |
| `addPath(path)` / `addJsonPath(path)` | More places with lang files |

## Macros

Add your own methods, as with Laravel's `Lang::macro()`. Inside the function, `this` is the
translator:

```ts
Lang.macro('shout', function (key: string) {
  return this.string(key).toUpperCase()
})

Lang.shout('messages.welcome')
```

`mixin(object, replace = true)` adds every function of an object; `hasMacro(name)` and
`flushMacros()` work as in Laravel. Macros cannot replace the built-in methods. `Translator.macro()`
adds the method to translators only, and `callMacro(name, ...args)` calls one by name.

To type them, augment the class (and cast the facade, whose static members cannot be augmented):

```ts
declare module 'lang.js-next' {
  interface Translator {
    shout(key: string): string
  }
}
```

## Typed keys

TypeScript can check your keys and placeholders. If your lines live in lang files (PHP or JSON),
generate the types with `npx lang-js-next types ./lang src/lang.d.ts --locale en` (see
[Command line](#command-line)) and you are done. To write them in TypeScript instead, declare your
lines with `defineLines()` (or with `as const`) and register them for the `lang.js-next` module:

```ts
// lang/en.ts
import { defineLines } from 'lang.js-next'

export const messages = defineLines({
  welcome: 'Welcome, :name',
  apples: 'one apple|:count apples of :owner',
  errors: { required: 'This field is required.' },
})

export const posts = defineLines({ published: 'Published by :author' })
```

```ts
// lang/es.ts: same keys, any text
import type { Translated } from 'lang.js-next'
import type { messages } from './en'

export const messagesEs: Translated<typeof messages> = {
  welcome: 'Bienvenido, :name',
  apples: 'una manzana|:count manzanas de :owner',
  errors: { required: 'Este campo es obligatorio.' },
}
```

```ts
// lang.d.ts
import type { messages, posts } from './lang/en'

declare module 'lang.js-next' {
  interface Register {
    catalog: {
      '*': { messages: typeof messages } // your own groups
      blog: { posts: typeof posts } // a namespace
    }
  }
}
```

Now the facade and the helpers check every call:

```ts
Lang.get('messages.welcome', { name: 'Dayle' }) // ok
Lang.get('messages.welcom') // error: unknown key
Lang.get('messages.welcome') // error: missing name
Lang.choice('messages.apples', 3, { owner: 'Dayle' }) // ok: count comes from the number
Lang.get('blog::posts.published', { author: 'Taylor' }) // ok
```

`:Name` and `:NAME` require `name`. Without a registered catalog, any string is a valid key. The
`Translator` class itself is not typed by the catalog; use the facade or the helpers for checked
calls.

## Parsing keys

Keys are split into `[namespace, group, item]` and cached, as in Laravel:

```ts
Lang.parseKey('blog::posts.title') // ['blog', 'posts', 'title']
Lang.parseKey('messages.welcome') // ['*', 'messages', 'welcome']
Lang.setParsedKey('welcome', ['*', 'messages', 'welcome']) // an alias
Lang.flushParsedKeys()
```

## React

The facade works in components as anywhere else. To render again when the locale changes, subscribe
with `useSyncExternalStore`:

```tsx
import { useSyncExternalStore } from 'react'
import { Lang } from 'lang.js-next'

export function useLocale(): string {
  return useSyncExternalStore(
    (onChange) => Lang.onLocaleChange(onChange),
    () => Lang.getLocale(),
  )
}

function Greeting({ name }: { name: string }) {
  useLocale()

  return <p>{Lang.get('messages.welcome', { name })}</p>
}
```

With `rich()`, tags can become components:

```tsx
function Terms() {
  useLocale()

  return <p>{Lang.rich('messages.terms', { link: (text) => <a href="/terms">{text}</a> })}</p>
}
```

React accepts the returned array as children. Give the elements a `key` if React warns about it.

## Testing

Replace the facade's translator in a test and restore it afterwards:

```ts
import { Lang, Translator } from 'lang.js-next'

beforeEach(() => {
  Lang.swap(new Translator({ locale: 'en', messages: { 'en.messages': { welcome: 'Welcome, :name' } } }))
})

afterEach(() => {
  Lang.reset()
})
```

`Lang.instance()` returns the current translator. A missing keys handler that throws makes a test
fail on any untranslated key:

```ts
Lang.handleMissingKeysUsing((key) => {
  throw new Error(`Missing translation: ${key}`)
})
```

## Using your Laravel lang files

lang.js-next reads Laravel's lang files as they are, **PHP files included, without PHP**. There are
three ways to use them:

1. **Export them to JSON** with the [command line](#command-line) and load the JSON in the browser,
   with `setMessages()` or `FetchLoader`.
2. **Read them from disk in Node.js** with `FileLoader`, pointed at the `lang` directory of your
   Laravel app: it reads `.php` and `.json` groups.
3. **Read them yourself** with the functions of `lang.js-next/node`:

```ts
import { Lang } from 'lang.js-next'
import { parsePhpLangFile, readLangDirectory } from 'lang.js-next/node'

Lang.setMessages(readLangDirectory('../backend/lang', { locales: ['en', 'es'] }))

parsePhpLangFile("<?php return ['welcome' => 'Welcome, :name'];") // { welcome: 'Welcome, :name' }
```

A lang file must `return` an array literal, as Laravel's own files do. The reader supports `[...]`
and `array(...)`, keys or not, nesting, single and double quoted strings with PHP's escapes, heredoc
and nowdoc, numbers, `true`, `false`, `null`, strings joined with `.`, comments and `declare`, `use`
and `namespace` statements. Anything that needs PHP to run (variables, function calls, constants)
throws a `PhpParseError` that names the file and the line.

`readLangDirectory(directory, options)` reads the whole directory into the Lang.js format:

| File | Entry |
|---|---|
| `en/validation.php` | `en.validation` |
| `en/forms/contact.php` (subdirectory) | `en.forms/contact`, used as `forms/contact.title` |
| `vendor/blog/en/posts.php` (published package translations) | `blog::en.posts` |
| `en.json` | `en` (JSON lines) |

Options: `locales`, `groups` (`'validation'`, `'forms/contact'`, `'blog::posts'`), `vendor`, `json`
and `sort` (all `true` by default).

## Command line

The package installs `lang-js-next`, which runs with Node.js 18+ and needs no PHP:

```sh
# One JSON file in Lang.js format, for setMessages()
npx lang-js-next export ./lang public/lang.json

# One JSON file per group, in Laravel's layout, for FetchLoader or FileLoader
npx lang-js-next export ./lang public/lang --split

# Types for typed keys, from the lines of a locale
npx lang-js-next types ./lang src/lang.d.ts --locale en

# Several sources merged (for example, a lang directory per module) with --out
npx lang-js-next types src/users/lang src/billing/lang --out src/lang.d.ts --locale en
```

| Option | Does |
|---|---|
| `--out file` | Where to write; then every positional argument is a source, merged in order |
| `--locales en,es` | Only these locales (`export`) |
| `--locale en` | The locale whose lines define the types (`types`; default `es`) |
| `--groups validation,blog::posts` | Only these groups |
| `--split` | One file per group instead of one file (`export`) |
| `--module` | An ES module (`export default {...}`) instead of JSON (`export`) |
| `--compress` | No indentation (`export`) |
| `--no-vendor` / `--no-json` / `--no-sort` | Skip package translations / skip `{locale}.json` / keep the order of the files |

The source of `types` can also be a JSON file in Lang.js format or the output of `--split`. The
generated file registers the catalog (see [Typed keys](#typed-keys)); include it in your
TypeScript project and run the command again when the lang files change, for example in a
`prebuild` script.

## Size

| Entry | Minified and gzipped | Used by |
|---|---|---|
| `lang.js-next` | ~5.6 KB | Browsers, React Native, Node.js |
| `lang.js-next/node` | ~3.7 KB more | Node.js only: `FileLoader`, the PHP reader, `readLangDirectory`, `generateTypes` |
| `lang-js-next` command | not bundled | Your terminal or build scripts |

The PHP reader, the file system and the command line never reach a browser bundle: they live in
`lang.js-next/node` and in the command. The plural rules of ~280 locales take about 1.2 KB of the
main entry.

## Differences from Laravel

lang.js-next returns the same results as Laravel 13's translator. Its tests run the same calls
through both and compare. These are the intended differences:

- Spaces around every plural form and condition are removed (Laravel only trims the forms with a
  condition), see [Pluralization](#pluralization): `'{0} none | [1, 19] some'` works, and
  `'one apple |:count apples'` returns `'one apple'` without the trailing space.
- A regional locale also tries its language (`en_GB`, then `en`) before the fallback, and uses the
  plural rules of its language when it has none of its own.
- `rich()`, `onLocaleChange()`, `preload()` and `callMacro()` are additions.
- Loaders may be asynchronous. `FetchLoader` (HTTP) and `FileLoader` (Node.js) read JSON files, not
  PHP files: export your Laravel lang files to JSON first.
- `stringable()` takes the class as its first argument: JavaScript cannot read the type of a
  closure's parameter, which Laravel uses to find the class.

## Migrating from Lang.js

| Lang.js | lang.js-next |
|---|---|
| `new Lang({ messages, locale, fallback })` | `new Translator({ messages, locale, fallback })`, or `Lang.setMessages()` on the facade |
| `lang.get(key, replacements, locale)` | Same; `get()` also takes `fallback` as a fourth argument |
| `lang.choice(key, number, replacements, locale)` | Same; your `replacements` object is no longer modified |
| `lang.trans()` / `lang.transChoice()` | Same |
| `lang.has(key, locale)` | Same, plus `hasForLocale()` |
| `lang.setLocale()`, `getLocale()`, `setFallback()`, `getFallback()` | Same |
| — | `addMessages()`, `addLines()`, `addJson()`, namespaces, loaders, `string()`, `array()`, `rich()`, `stringable()`, macros, `handleMissingKeysUsing()`, `determineLocalesUsing()`, `onLocaleChange()` |

Other changes: numbers and other values can fill `:NAME` and `:Name` (Lang.js threw an error), plural
rules work for regional locales such as `pt-BR` or `pt_br`, placeholder names are matched exactly,
JSON lines written at the root of a locale (`{ en: {...} }`) or as `en:strings` work, and an empty
line is returned as it is (Laravel does not fall back for it).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
