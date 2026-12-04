import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { parseArguments, run, splitPath } from '../src/cli'

const lang = join(__dirname, 'fixtures/lang')

let directory: string
let output: { log: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> }

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'lang-js-next-cli-'))
  output = { log: vi.fn(), error: vi.fn() }
})

afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
})

const read = (file: string): string => readFileSync(join(directory, file), 'utf8')

test('exports the messages to one JSON file in Lang.js format', () => {
  expect(run(['export', lang, 'out/lang.json', '--locales', 'es'], directory, output)).toBe(0)

  expect(JSON.parse(read('out/lang.json'))).toEqual({
    es: { 'Hello :name': 'Hola :name' },
    'es.extra': { extra: 'From JSON' },
    'es.messages': { welcome: 'Bienvenido, :name' },
  })
  expect(output.log).toHaveBeenCalledWith(`Written ${join(directory, 'out/lang.json')}`)
})

test('exports compressed, as a module, and with the default names', () => {
  run(['export', lang, '--compress', '--groups=messages', '--no-json', '--no-vendor', '--no-sort'], directory, output)
  run(['export', lang, '--module', '--locales=es'], directory, output)

  expect(read('lang.json')).not.toContain('\n  ')
  expect(read('lang.js').startsWith('export default {')).toBe(true)
})

test('splits the messages in Laravel layout', () => {
  run(['export', lang, '--split'], directory, output)
  run(['export', lang, 'modules', '--split', '--module', '--locales', 'es'], directory, output)

  expect(JSON.parse(read('lang-json/en/forms/contact.json'))).toEqual({ title: 'Contact us' })
  expect(JSON.parse(read('lang-json/vendor/blog/en/posts.json'))).toEqual({ title: 'Our posts' })
  expect(JSON.parse(read('lang-json/es.json'))).toEqual({ 'Hello :name': 'Hola :name' })
  expect(existsSync(join(directory, 'modules/es/messages.js'))).toBe(true)
  expect(output.log).toHaveBeenCalledWith(`Written 7 files in ${join(directory, 'lang-json')}`)
})

test('writes the types from a directory or from a Lang.js file', () => {
  writeFileSync(join(directory, 'messages.json'), JSON.stringify({ 'en.a': { b: 'C' } }))

  expect(run(['types', lang], directory, output)).toBe(0)
  expect(run(['types', 'messages.json', 'types/en.d.ts', '--locale', 'en'], directory, output)).toBe(0)

  expect(read('lang.d.ts')).toContain('"welcome": "Bienvenido, :name"')
  expect(read('types/en.d.ts')).toContain('"b": "C"')
})

test('merges several sources with --out', () => {
  const other = join(directory, 'module-lang')

  run(['export', lang, '--split', '--locales', 'es'], directory, output)
  writeFileSync(join(directory, 'extra.json'), JSON.stringify({ 'es.messages': { added: 'Agregado' }, 'es.other': { a: 'b' } }))

  expect(run(['export', 'lang-json', 'extra.json', '--out', 'merged.json'], directory, output)).toBe(0)
  expect(run(['types', 'lang-json', 'extra.json', '--out', 'merged.d.ts'], directory, output)).toBe(0)
  expect(run(['types', 'lang-json', other, '--out', 'x.d.ts'], directory, output)).toBe(1)
  expect(run(['export', '--out', 'x.json'], directory, output)).toBe(1)

  expect(JSON.parse(read('merged.json'))['es.messages']).toEqual({ welcome: 'Bienvenido, :name', added: 'Agregado' })
  expect(read('merged.d.ts')).toContain('"other": {')
  expect(read('merged.d.ts')).toContain('from lang-json, extra.json')
  expect(output.error).toHaveBeenCalledWith(`The source [${other}] does not exist.`)
})

test('reports wrong usage with exit code 1', () => {
  expect(run([], directory, output)).toBe(1)
  expect(run(['--help'], directory, output)).toBe(0)
  expect(run(['nope'], directory, output)).toBe(1)
  expect(run(['export'], directory, output)).toBe(1)
  expect(run(['types'], directory, output)).toBe(1)
  expect(run(['export', 'missing'], directory, output)).toBe(1)
  expect(run(['export', lang, '--locales'], directory, output)).toBe(1)
  expect(run(['export', lang, '--locales', '--split'], directory, output)).toBe(1)

  expect(output.error.mock.calls.map(([message]) => String(message).split('\n')[0])).toEqual([
    'Unknown command [nope].',
    'Missing <source>: the Laravel lang directory.',
    'Missing <source>: a lang directory or a JSON file.',
    'The source [missing] does not exist.',
    'The option --locales needs a value.',
    'The option --locales needs a value.',
  ])
  expect(output.log).toHaveBeenCalledTimes(2)
})

test('parses arguments and maps entries to files', () => {
  expect(parseArguments(['export', 'a', 'b', '--split', '--groups', 'x,y'])).toMatchObject({
    command: 'export',
    positional: ['a', 'b'],
  })
  expect(splitPath('en.validation')).toBe('en/validation.json')
  expect(splitPath('blog::en.posts')).toBe('vendor/blog/en/posts.json')
  expect(splitPath('en')).toBe('en.json')
})

test('uses the console and the current directory by default', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)

  expect(run(['--help'])).toBe(0)
  expect(log).toHaveBeenCalled()

  log.mockRestore()
})
