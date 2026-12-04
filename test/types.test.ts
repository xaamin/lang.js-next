import { defineLines } from '../src'
import type { CatalogKey, LineOf, Placeholders, Translated } from '../src'

const messages = defineLines({
  title: 'Your profile',
  remaining: 'You have :amount of :Limit (:PLAN)',
  errors: { required: 'This field is required.' },
})

const posts = defineLines({ published: 'Published by :author' })

type AppCatalog = { '*': { messages: typeof messages }; blog: { posts: typeof posts } }

test('keeps the lines as they were written', () => {
  expect(messages.errors.required).toBe('This field is required.')
  expect(posts.published).toBe('Published by :author')
})

test('lists every key of the catalog', () => {
  expectTypeOf<CatalogKey<AppCatalog>>().toEqualTypeOf<
    | 'messages'
    | 'messages.title'
    | 'messages.remaining'
    | 'messages.errors'
    | 'messages.errors.required'
    | 'blog::posts'
    | 'blog::posts.published'
  >()
})

test('finds the line of a key and its placeholders', () => {
  expectTypeOf<LineOf<AppCatalog, 'messages.errors.required'>>().toEqualTypeOf<'This field is required.'>()
  expectTypeOf<Placeholders<LineOf<AppCatalog, 'messages.remaining'>>>().toEqualTypeOf<'amount' | 'limit' | 'plan'>()
  expectTypeOf<Placeholders<LineOf<AppCatalog, 'blog::posts.published'>>>().toEqualTypeOf<'author'>()
  expectTypeOf<Placeholders<'No placeholders: done'>>().toBeNever()
})

test('widens the lines for the other locales', () => {
  expectTypeOf<Translated<typeof messages>>().toEqualTypeOf<{
    readonly title: string
    readonly remaining: string
    readonly errors: { readonly required: string }
  }>()
})
