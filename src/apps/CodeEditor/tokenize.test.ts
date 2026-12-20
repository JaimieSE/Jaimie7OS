import { LANGUAGES, type Language } from './languages';
import { HIGHLIGHT_LIMIT, splitAtLimit, splitLines, tokenize, type Token, type TokenType } from './tokenize';

const join = (tokens: Token[]) => tokens.map((t) => t.text).join('');
const of = (tokens: Token[], type: TokenType) => tokens.filter((t) => t.type === type).map((t) => t.text);

/** Checks the invariants every tokenizer keeps: an exact round trip, no empty tokens, no two neighbours of one type. */
function check(text: string, language: Language) {
  const tokens = tokenize(text, language);
  expect(join(tokens), `${language}: ${JSON.stringify(text.slice(0, 80))}`).toBe(text);
  for (const t of tokens) expect(t.text).not.toBe('');
  for (let i = 1; i < tokens.length; i++) expect(tokens[i]!.type === tokens[i - 1]!.type).toBe(false);
  return tokens;
}

/** A small seeded random generator, so failures can be reproduced. */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 2 ** 32;
  };
}

const ALPHABET = [...'abcfrx019_$@#&*!.:;,=+-/\\\'"`<>?![]{}()|% \t\n\r'].concat(['<!--', '-->', '/*', '*/', '"""', "'''", '```', '${', '</script', '<script>', '<style>', 'é', '😀', '\uD800', 'if ', 'def ', '---', '- ', '# ', 'true']);

describe('every tokenizer', () => {
  it.each(LANGUAGES)('%s gives back exactly its input for random text', (language) => {
    const next = rng(LANGUAGES.indexOf(language) + 7);
    for (let n = 0; n < 300; n++) {
      let text = '';
      const len = Math.floor(next() * 60);
      for (let i = 0; i < len; i++) text += ALPHABET[Math.floor(next() * ALPHABET.length)]!;
      check(text, language);
    }
  });

  it.each(LANGUAGES)('%s handles empty, hostile and boundary input', (language) => {
    expect(tokenize('', language)).toEqual([]);
    for (const text of ['\n', '\n\n\n', '"', "'", '`', '\\', '/*', '<!--', '<', '<a', '<a b="', '"""', '```', '#', '$', '${', '- ', '😀\n😀', '\uDC00\uD800', '</pre><script>alert(1)</script>', '<img src=x onerror=alert(1)>'])
      check(text, language);
  });

  it.each(LANGUAGES)('%s copes with a very long line', (language) => {
    check('x'.repeat(50_000) + '"' + 'a'.repeat(50_000), language);
    check('['.repeat(20_000) + '*'.repeat(20_000) + '<'.repeat(20_000), language);
  });

  it.each(LANGUAGES)('%s tokenizes 200 KB quickly', (language) => {
    const sample = '<div class="a">\n  // comment "str" 12 `t ${x}` /* c */ # hash\n  def f(): return {"key": [1, 2.5, true]}\n  - item: $HOME\n</div>\n';
    const text = sample.repeat(Math.ceil(HIGHLIGHT_LIMIT / sample.length)).slice(0, HIGHLIGHT_LIMIT);
    const start = performance.now();
    check(text, language);
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it.each(LANGUAGES)('%s stays fast on input made of pattern starters', (language) => {
    const start = performance.now();
    for (const c of ['[', '<a', '"', '`', '#', '*', '&', '- ', '/*', '<!', '\\', "'"]) check(c.repeat(Math.floor(50_000 / c.length)), language);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('JavaScript, TypeScript and JSON', () => {
  it('finds keywords, strings, numbers and comments', () => {
    const t = check('const x = "a\\"b" + 0x1F + 2.5e3; // note\n/* block */ return `t`;', 'javascript');
    expect(of(t, 'keyword')).toEqual(['const', 'return']);
    expect(of(t, 'string')).toEqual(['"a\\"b"', '`t`']);
    expect(of(t, 'number')).toEqual(['0x1F', '2.5e3']);
    expect(of(t, 'comment')).toEqual(['// note', '/* block */']);
  });

  it('keeps identifiers whole, so keywords inside names are not highlighted', () => {
    const t = check('const iffy = constant1 + newValue;', 'typescript');
    expect(of(t, 'keyword')).toEqual(['const']);
    expect(of(t, 'number')).toEqual([]);
  });

  it('runs template literals across lines, including ${} and escaped backticks', () => {
    const t = check('let s = `a\n${b} \\` c`;\nlet d', 'javascript');
    expect(of(t, 'string')).toEqual(['`a\n${b} \\` c`']);
    expect(of(t, 'keyword')).toEqual(['let', 'let']);
  });

  it('ends an unterminated string at the end of its line, and an unterminated comment at the end of the text', () => {
    expect(of(check('"open\nlet x', 'javascript'), 'string')).toEqual(['"open']);
    expect(of(check('a /* open\nlet x', 'javascript'), 'comment')).toEqual(['/* open\nlet x']);
    expect(of(check('x = "ends with \\', 'javascript'), 'string')).toEqual(['"ends with \\']);
  });

  it('highlights JSON literals but not JavaScript keywords', () => {
    const t = check('{"if": true, "n": -1.5, "x": null}', 'json');
    expect(of(t, 'keyword')).toEqual(['true', 'null']);
    expect(of(t, 'string')).toEqual(['"if"', '"n"', '"x"']);
  });
});

describe('CSS', () => {
  it('finds at-rules, properties, values, strings and comments', () => {
    const t = check('@media screen {\n  a:hover { color: #fff; margin: 0 1.5em !important; content: "x" } /* c */\n}', 'css');
    expect(of(t, 'keyword')).toEqual(['@media', '!important']);
    expect(of(t, 'attr')).toEqual(['color', 'margin', 'content']);
    expect(of(t, 'number')).toEqual(['#fff', '0', '1.5em']);
    expect(of(t, 'string')).toEqual(['"x"']);
    expect(of(t, 'comment')).toEqual(['/* c */']);
  });

  it('does not take a selector before a pseudo-class for a property', () => {
    expect(of(check('a:hover{}', 'css'), 'attr')).toEqual([]);
  });
});

describe('HTML, XML and SVG', () => {
  it('finds tags, attributes, values, comments and entities in nested markup', () => {
    const t = check('<!DOCTYPE html>\n<ul class="a" data-x=1 hidden><li><b>Hi&amp;</b></li></ul><!-- note -->', 'html');
    expect(of(t, 'tag')).toEqual(['ul', 'li', 'b', 'b', 'li', 'ul']);
    expect(of(t, 'attr')).toEqual(['class', 'data-x', 'hidden']);
    expect(of(t, 'string')).toEqual(['"a"', '=1']);
    expect(of(t, 'comment')).toEqual(['<!-- note -->']);
    expect(of(t, 'keyword')).toEqual(['<!DOCTYPE html>']);
    expect(of(t, 'variable')).toEqual(['&amp;']);
  });

  it('highlights script and style contents as JavaScript and CSS, up to the closing tag', () => {
    const t = check('<script>if (a < b) alert("</p>")</SCRIPT><style>p { color: red }</style>', 'html');
    expect(of(t, 'keyword')).toEqual(['if']);
    expect(of(t, 'string')).toEqual(['"</p>"']);
    expect(of(t, 'tag')).toEqual(['script', 'SCRIPT', 'style', 'style']);
    expect(of(t, 'attr')).toEqual(['color']);
  });

  it('handles hostile markup as plain tokens', () => {
    const t = check('</pre><script>window.__pwned=1</script><img src=x onerror=alert(1)>', 'html');
    expect(of(t, 'tag')).toEqual(['pre', 'script', 'script', 'img']);
    expect(of(t, 'attr')).toEqual(['src', 'onerror']);
  });

  it('runs an unterminated comment, script or attribute value to the end', () => {
    expect(of(check('<!-- open <b>', 'html'), 'comment')).toEqual(['<!-- open <b>']);
    expect(of(check('<a title="open>\n<b>', 'html'), 'string')).toEqual(['"open>\n<b>']);
    expect(of(check('<script>let x', 'html'), 'keyword')).toEqual(['let']);
  });

  it('does not treat script as raw text in XML', () => {
    const t = check('<svg><script>let x</script><![CDATA[ <a> ]]></svg>', 'xml');
    expect(of(t, 'keyword')).toEqual([]);
    expect(of(t, 'string')).toEqual(['<![CDATA[ <a> ]]>']);
  });
});

describe('Python', () => {
  it('finds keywords, strings with prefixes, triple quotes, decorators and comments', () => {
    const t = check('@dataclass\ndef f(x):\n    """doc\n    more"""\n    return f"{x}" + r\'\\d\' # hi\n', 'python');
    expect(of(t, 'keyword')).toEqual(['def', 'return']);
    expect(of(t, 'string')).toEqual(['"""doc\n    more"""', 'f"{x}"', "r'\\d'"]);
    expect(of(t, 'variable')).toEqual(['@dataclass']);
    expect(of(t, 'comment')).toEqual(['# hi']);
  });

  it('runs an unterminated triple-quoted string to the end', () => {
    expect(of(check("x = '''open\nimport os", 'python'), 'string')).toEqual(["'''open\nimport os"]);
  });
});

describe('Shell', () => {
  it('finds keywords, variables, strings and comments', () => {
    const t = check('if [ "$HOME" ]; then echo ${USER} $1 \'$no\'; fi # done\necho a#b', 'shell');
    expect(of(t, 'keyword')).toEqual(['if', 'then', 'fi']);
    expect(of(t, 'variable')).toEqual(['${USER}', '$1']);
    expect(of(t, 'string')).toEqual(['"$HOME"', "'$no'"]);
    expect(of(t, 'comment')).toEqual(['# done']);
  });
});

describe('YAML', () => {
  it('finds keys, list items, values and comments', () => {
    const t = check('---\nname: "seven" # n\nlist:\n  - id: 1\n    on: true\n  - &a ref\nurl: http://x\n', 'yaml');
    expect(of(t, 'attr')).toEqual(['name', 'list', 'id', 'on', 'url']);
    expect(of(t, 'keyword')).toEqual(['---', '-', 'true', '-']);
    expect(of(t, 'string')).toEqual(['"seven"']);
    expect(of(t, 'number')).toEqual(['1']);
    expect(of(t, 'comment')).toEqual(['# n']);
    expect(of(t, 'variable')).toEqual(['&a']);
  });
});

describe('Markdown', () => {
  it('finds headings, emphasis, code, links, lists and fenced blocks', () => {
    const t = check('# Title\nSome **bold**, *it* and `code` [link](http://x).\n- item\n```js\nlet x = 1\n```\nafter', 'markdown');
    expect(of(t, 'heading')).toEqual(['# Title']);
    expect(of(t, 'keyword')).toEqual(['**bold**', '-']);
    expect(of(t, 'emphasis')).toEqual(['*it*']);
    expect(of(t, 'string')).toEqual(['`code`', '[link](http://x)', '```js\nlet x = 1\n```']);
  });

  it('runs an unterminated fence to the end', () => {
    expect(of(check('```\nopen\n# not a heading', 'markdown'), 'string')).toEqual(['```\nopen\n# not a heading']);
  });
});

describe('splitLines', () => {
  it('splits tokens at line breaks, keeping types and dropping empty pieces', () => {
    expect(splitLines([{ type: 'comment', text: '/* a\nb */' }, { type: 'plain', text: '\n' }])).toEqual([
      [{ type: 'comment', text: '/* a' }],
      [{ type: 'comment', text: 'b */' }],
      [],
    ]);
    expect(splitLines([])).toEqual([[]]);
  });
});

describe('splitAtLimit', () => {
  it('leaves text within the limit whole', () => {
    expect(splitAtLimit('a\nb')).toEqual({ head: 'a\nb', rest: null });
    expect(splitAtLimit('x'.repeat(HIGHLIGHT_LIMIT))).toEqual({ head: 'x'.repeat(HIGHLIGHT_LIMIT), rest: null });
  });

  it('cuts longer text at the last line break within the limit', () => {
    const text = `${'a'.repeat(10)}\n${'b'.repeat(HIGHLIGHT_LIMIT)}\nc`;
    expect(splitAtLimit(text)).toEqual({ head: 'a'.repeat(10), rest: `${'b'.repeat(HIGHLIGHT_LIMIT)}\nc` });
  });

  it('highlights nothing when the first line alone is over the limit', () => {
    const text = 'x'.repeat(HIGHLIGHT_LIMIT + 1);
    expect(splitAtLimit(text)).toEqual({ head: null, rest: text });
  });
});
