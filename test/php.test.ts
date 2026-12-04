import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import expected from './fixtures/laravel-expected.json'
import { parsePhpLangFile, PhpParseError } from '../src/node'

const lang = join(__dirname, 'fixtures/lang')

describe(`PHP lang files, compared with PHP's include`, () => {
  test.each(Object.keys(expected.php))('%s', (file) => {
    const result = (expected.php as Record<string, unknown>)[file]
    const parsed = parsePhpLangFile(readFileSync(join(lang, file), 'utf8'), file)

    expect(parsed).toEqual(Array.isArray(result) && result.length === 0 ? {} : result)
  })
})

describe('what the reader rejects', () => {
  test.each([
    ['a variable statement', '<?php $a = 1;', /Unexpected \[\$\] in test on line 1\./],
    ['another statement', "<?php echo 'x';", /Unexpected \[echo\]/],
    ['the end of the file in a value', "<?php return ['a' =>", /Unexpected \[end of file\]/],
    ['a dot at the end of the file', "<?php return 'a' .", /Unexpected \[end of file\]/],
    ['a heredoc line less indented than its label', "<?php return ['a' => <<<EOT\n  one\n two\n  EOT];", /Invalid body indentation level in heredoc \[EOT\]/],
    ['nothing at all', '<?php', /The file has no return statement in test on line 1\./],
    ['a variable', "<?php return ['a' => $b];", /Unexpected \[\$\]/],
    ['a function call', "<?php return ['a' => trans('x')];", /Unsupported expression \[trans\]/],
    ['a constant', "<?php return ['a' => PHP_EOL];", /Unsupported expression \[PHP_EOL\]/],
    ['a variable in a double quoted string', '<?php return ["a" => "Hi $name"];', /Strings with variables are not supported/],
    ['an unterminated single quoted string', "<?php return ['a' => 'b", /Unterminated string/],
    ['an unterminated double quoted string', '<?php return ["a" => "b', /Unterminated string/],
    ['an invalid heredoc', "<?php return ['a' => <<<\n];", /Invalid heredoc/],
    ['an unterminated heredoc', "<?php return ['a' => <<<EOT\nhi\n];", /Unterminated heredoc \[EOT\]/],
    ['an array as key', "<?php return [['x'] => 'a'];", /An array key must be a string or a number/],
    ['joining an array', "<?php return ['a' => ['x'] . 'b'];", /Only strings and numbers can be joined/],
    ['joining with an array', "<?php return ['a' => 'b' . ['x']];", /Only strings and numbers can be joined/],
    ['a missing comma', "<?php return ['a' => 'b' 'c' => 'd'];", /Expected \[,\] or \[\]\]/],
    ['a missing semicolon', "<?php return ['a' => 'b']", /Expected \[;\]/],
    ['an unterminated statement', '<?php declare(strict_types=1)', /Unterminated statement/],
    ['a lone sign', "<?php return ['a' => -];", /Unexpected \[-\]/],
    ['a list', "<?php return ['a', 'b'];", /must return an array with keys/],
    ['a string', "<?php return 'a';", /must return an array with keys/],
    ['array without parenthesis', "<?php return array 'a';", /Expected \[\(\]/],
  ])('%s', (_name, source, message) => {
    expect(() => parsePhpLangFile(source, 'test')).toThrow(PhpParseError)
    expect(() => parsePhpLangFile(source, 'test')).toThrow(message)
  })

  test('reads an empty array, statements with strings and keys that are numbers', () => {
    expect(parsePhpLangFile('<?php return [];')).toEqual({})
    expect(parsePhpLangFile("<?php namespace App; use A\\B; declare(ticks=1); return ARRAY(1.5 => 'a', 'b' => .5);")).toEqual({ 1: 'a', b: 0.5 })
    expect(parsePhpLangFile("<?php use function f; return ['x' => \"a\\qb\"];")).toEqual({ x: 'a\\qb' })
    expect(parsePhpLangFile("<?php declare(a = ';'); return ['-3' => 'minus', 'a' => 1e3];")).toEqual({ '-3': 'minus', a: 1000 })
  })
})
