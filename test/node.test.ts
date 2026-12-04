import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { Translator } from '../src'
import { FileLoader } from '../src/node'

let root: string

function write(path: string, content: unknown): void {
  const file = join(root, path)

  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'lang-js-next-'))

  write('lang/en/messages.json', { welcome: 'Welcome, :name', nested: { a: 'A', b: 'B' } })
  write('lang/es/messages.json', { welcome: 'Bienvenido, :name' })
  write('more/en/messages.json', { nested: { b: 'B2' } })
  write('lang/en.json', { Hello: 'Hi' })
  write('json/en.json', { Bye: 'Bye' })
  write('packages/blog/lang/en/posts.json', { title: 'Posts', author: 'By :name' })
  write('lang/vendor/blog/en/posts.json', { title: 'Our posts' })
  write('lang/en/broken.json', '{ not json')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

test('reads groups, JSON lines and namespaces synchronously, as Laravel FileLoader', () => {
  const lang = new Translator({ locale: 'es', fallback: 'en', loader: new FileLoader(join(root, 'lang')) })

  lang.addPath(join(root, 'more'))
  lang.addJsonPath(join(root, 'json'))
  lang.addNamespace('blog', join(root, 'packages/blog/lang'))

  expect(lang.get('messages.welcome', { name: 'Ana' })).toBe('Bienvenido, Ana')
  expect(lang.get('messages.nested')).toEqual({ a: 'A', b: 'B2' })
  expect(lang.get('Hello', {}, 'en')).toBe('Hi')
  expect(lang.get('Bye', {}, 'en')).toBe('Bye')
  expect(lang.get('blog::posts.title')).toBe('Our posts')
  expect(lang.get('blog::posts.author', { name: 'Taylor' })).toBe('By Taylor')
  expect(lang.get('missing.key')).toBe('missing.key')
  expect(lang.getLoader().namespaces()).toEqual({ blog: join(root, 'packages/blog/lang') })
})

test('takes several paths and treats null as the app own namespace', () => {
  const loader = new FileLoader([join(root, 'lang'), join(root, 'more')])

  expect(loader.load('en', 'messages', null)).toMatchObject({ nested: { a: 'A', b: 'B2' } })
  expect(loader.load('en', '*', null)).toEqual({ Hello: 'Hi' })
  expect(loader.load('en', 'posts', 'unknown')).toEqual({})
})

test('says which file is not valid JSON', () => {
  expect(() => new FileLoader(join(root, 'lang')).load('en', 'broken')).toThrow(/Could not read the lang file \[.*broken\.json\]/)
})

test('reads Laravel PHP files, with the JSON file of the same group winning', () => {
  write('php/en/messages.php', "<?php return ['welcome' => 'From PHP, :name', 'only_php' => 'PHP'];")
  write('php/en/messages.json', { welcome: 'From JSON, :name' })

  const lang = new Translator({ loader: new FileLoader(join(root, 'php')) })

  expect(lang.get('messages.welcome', { name: 'Ana' })).toBe('From JSON, Ana')
  expect(lang.get('messages.only_php')).toBe('PHP')
})
