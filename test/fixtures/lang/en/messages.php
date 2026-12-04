<?php

declare(strict_types=1);

use Illuminate\Support\Str;

/*
 * A Laravel lang file with every syntax the reader supports
 */
return [
    'welcome' => 'Welcome, :name', // a comment
    'quote' => 'It\'s a \\ backslash and a \n kept as is',
    "double" => "Tab:\tnew\nline \"quoted\" \$dollar \x41 \101 \u{1F600}",
    # another comment
    'joined' => 'one ' . 'two' . " three",
    'number_joined' => 'count: ' . 3,
    'old' => array('a' => 'A', 'b' => array('c' => 'C',),),
    'list' => ['first', 'second', 'third'],
    'keyed' => [5 => 'five', 'six', '7' => 'seven'],
    'heredoc' => <<<EOT
        Line one
          indented "two"\tend
        EOT,
    'nowdoc' => <<<'EOT'
    Raw \n text
    EOT,
    'flags' => [true, false, null, 1.5, -2, 1_000],
    'empty' => [],
];
