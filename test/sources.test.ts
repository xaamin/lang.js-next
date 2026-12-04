import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readLangDirectory, readLangFile } from '../src/node'

const lang = join(__dirname, 'fixtures/lang')

test('reads every group, JSON line and package translation of a Laravel lang directory', () => {
  const messages = readLangDirectory(lang)

  expect(Object.keys(messages)).toEqual(['blog::en.posts', 'en', 'en.forms/contact', 'en.messages', 'es', 'es.extra', 'es.messages'])
  expect(messages['en.forms/contact']).toEqual({ title: 'Contact us' })
  expect(messages['blog::en.posts']).toEqual({ title: 'Our posts' })
  expect(messages.es).toEqual({ 'Hello :name': 'Hola :name' })
  expect(Object.keys(messages['en.messages'] ?? {})).toEqual([...Object.keys(messages['en.messages'] ?? {})].sort())
})

test('filters locales and groups, and can skip packages, JSON files and sorting', () => {
  expect(Object.keys(readLangDirectory(lang, { locales: ['es'] }))).toEqual(['es', 'es.extra', 'es.messages'])
  expect(Object.keys(readLangDirectory(lang, { groups: ['messages', 'blog::posts'] }))).toEqual([
    'blog::en.posts',
    'en',
    'en.messages',
    'es',
    'es.messages',
  ])
  expect(Object.keys(readLangDirectory(lang, { vendor: false, json: false }))).toEqual([
    'en.forms/contact',
    'en.messages',
    'es.extra',
    'es.messages',
  ])
  expect(Object.keys(readLangDirectory(lang, { sort: false, locales: ['en'] })['en.messages'] ?? {})[0]).toBe('welcome')
})

test('fails on a missing directory or an invalid JSON file', () => {
  const directory = mkdtempSync(join(tmpdir(), 'lang-js-next-'))

  try {
    writeFileSync(join(directory, 'broken.json'), '{')

    expect(() => readLangDirectory(join(directory, 'missing'))).toThrow('does not exist')
    expect(() => readLangFile(join(directory, 'broken.json'))).toThrow('Could not read the lang file')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
