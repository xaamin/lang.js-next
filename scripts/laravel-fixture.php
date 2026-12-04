<?php

/**
 * Writes test/fixtures/laravel-expected.json: what Laravel's own translator returns for the calls
 * in test/fixtures/laravel-cases.json. The tests check that lang.js-next returns the same.
 *
 * Usage: php scripts/laravel-fixture.php <path to a Laravel app's vendor/autoload.php>
 */

use Illuminate\Translation\ArrayLoader;
use Illuminate\Translation\Translator;

if (! isset($argv[1]) || ! is_file($argv[1])) {
    fwrite(STDERR, "Usage: php scripts/laravel-fixture.php <vendor/autoload.php>\n");
    exit(1);
}

require $argv[1];

$fixtures = __DIR__.'/../test/fixtures';
$cases = json_decode(file_get_contents("$fixtures/laravel-cases.json"), true, flags: JSON_THROW_ON_ERROR);

$loader = new ArrayLoader;

foreach ($cases['messages'] as $locale => $groups) {
    foreach ($groups as $group => $lines) {
        $loader->addMessages($locale, $group, $lines);
    }
}

foreach ($cases['namespaced'] as $namespace => $locales) {
    foreach ($locales as $locale => $groups) {
        foreach ($groups as $group => $lines) {
            $loader->addMessages($locale, $group, $lines, $namespace);
        }
    }
}

$translator = new Translator($loader, $cases['locale']);
$translator->setFallback($cases['fallback']);

[$tagKey, $tag] = $cases['tag'];
[$listKey, $listReplace] = $cases['lists'];

$expected = [
    'laravel' => \Composer\InstalledVersions::getPrettyVersion('laravel/framework'),
    'get' => array_map(fn (array $call) => $translator->get($call[0], $call[1], $call[2]), $cases['get']),
    'choice' => array_map(fn (array $call) => $translator->choice($call[0], $call[1], $call[2], $call[3]), $cases['choice']),
    'tag' => $translator->get($tagKey, [$tag => fn (string $text) => "[$text]"]),
    'lists' => $translator->get($listKey, $listReplace),
    'group' => $translator->get($cases['group']),
    'plural' => array_combine(
        $cases['plural']['locales'],
        array_map(
            fn (string $locale) => array_map(fn ($number) => $translator->getSelector()->getPluralIndex($locale, $number), $cases['plural']['numbers']),
            $cases['plural']['locales'],
        ),
    ),
];

// What PHP returns for each lang file of test/fixtures/lang: the reader must return the same
$expected['php'] = [];

foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$fixtures/lang", FilesystemIterator::SKIP_DOTS)) as $file) {
    if ($file->getExtension() === 'php') {
        $expected['php'][substr($file->getPathname(), strlen("$fixtures/lang/"))] = include $file->getPathname();
    }
}

ksort($expected['php']);

file_put_contents("$fixtures/laravel-expected.json", json_encode($expected, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n");

echo 'Written with laravel/framework '.$expected['laravel'].PHP_EOL;
