import { __, defineLines, Lang, trans_choice, type LineResult } from './Lang'
import { MessageSelector } from './MessageSelector'
import { pluralIndex } from './pluralIndex'
import { ArrayLoader, FetchLoader, type FetchLoaderOptions, type Loader } from './loaders'
import { type LoadedLines, type Macro, type ParsedKey, Translator } from './Translator'

export type {
  Catalog,
  CatalogKey,
  ChoiceReplacementsFor,
  FlatMessages,
  LineOf,
  LinePath,
  Lines,
  LocaleListener,
  LocalesResolver,
  MissingKeyHandler,
  Placeholders,
  Register,
  RegisteredCatalog,
  Replacements,
  ReplacementsFor,
  ReplacementValue,
  StringableHandler,
  TagReplacement,
  Translated,
  TranslationKey,
  TranslatorOptions,
} from './types'

export { __, ArrayLoader, defineLines, FetchLoader, Lang, MessageSelector, pluralIndex, trans_choice, Translator }
export type { FetchLoaderOptions, LineResult, LoadedLines, Loader, Macro, ParsedKey }
