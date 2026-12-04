# Contributing

## Setup

```sh
npm install
npm test          # tests with coverage
npm run typecheck
npm run lint
npm run build
```

## Coverage

`npm test` fails below 100% of statements, branches, functions and lines. Cover new behavior with a
test; if a branch can never run, remove it instead of ignoring it.

## Staying compatible with Laravel

lang.js-next must return what Laravel's translator returns. Two parts come from Laravel itself and
are regenerated with a Laravel installation (any app with `laravel/framework` in `vendor`):

### Plural rules

`src/pluralIndex.ts` is generated from `Illuminate\Translation\MessageSelector::getPluralIndex()`.
Do not edit it by hand:

```sh
node scripts/generate-plural-index.mjs \
  /path/to/app/vendor/laravel/framework/src/Illuminate/Translation/MessageSelector.php v13.42
```

### Parity fixture

`test/fixtures/laravel-cases.json` lists messages, calls, and the locales and numbers whose plural
form is compared (one locale per plural rule, numbers 0 to 200, decimals and negatives). `test/fixtures/laravel-expected.json`
holds what Laravel returned for them, and `test/laravel.test.ts` checks that lang.js-next returns the
same. After adding a case or upgrading Laravel, regenerate the expected results:

```sh
php scripts/laravel-fixture.php /path/to/app/vendor/autoload.php
```

The fixture records the Laravel version it was written with.

The same script includes every PHP file of `test/fixtures/lang` and stores what PHP returned, so
`test/php.test.ts` checks that the PHP reader returns exactly the same. Add a file there to cover new
PHP syntax.

Intended differences from Laravel (trimmed plural segments, regional locales) are tested in
`test/Translator.test.ts`, not in the parity fixture.

## Commits and releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/); the changelog is
generated from them by release-it (`npm run release`).
