import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {JSDOM} from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'conf/storage/book_sources');
const sources = fs.readdirSync(directory).filter(name => name.endsWith('.json'))
  .flatMap(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')))
  .filter(item => item.bookSourceName.includes('UAA'));
const uaaOptions = {skip: sources.length === 0 && 'UAA is not in the catalog'};
const html = '<html><head><meta property="og:image" content="https://fixture.test/cover.jpg"></head>'
  + '<body><div class="nd-info"><h1>Fixture Book</h1></div><a class="nd-author__lk">Fixture Author</a>'
  + '<div class="nd-meta__v">Fixture Category</div><div id="syn">Fixture introduction</div></body></html>';

function details(source, markup) {
  const dom = new JSDOM(markup);
  const document = dom.window.document;
  const context = vm.createContext({
    result: markup, baseUrl: 'https://www.uaa.com/novel/intro?id=1', book: {},
    uaaReadBody: value => value,
    org: {jsoup: {Jsoup: {parse: () => ({select: selector => {
      // iOS uses the browser DOM selector grammar, unlike Android's native Jsoup.
      const nodes = [...document.querySelectorAll(selector)];
      return {text: () => nodes.map(node => node.textContent).join(' '), attr: name => nodes[0]?.getAttribute(name) || ''};
    }})}}},
  });
  try {
    return JSON.parse(vm.runInContext(source.ruleBookInfo.init.replace(/^<js>|<\/js>$/g, ''), context));
  } finally {
    dom.window.close();
  }
}

test('UAA details parse with browser DOM selectors on both variants', uaaOptions, () => {
  assert.equal(sources.length, 2);
  for (const source of sources) {
    const result = details(source, html);
    assert.equal(result.name, 'Fixture Book');
    assert.equal(result.author, 'Fixture Author');
    assert.equal(result.cover, 'https://fixture.test/cover.jpg');
  }
});

test('UAA cover falls back to the page image when metadata is absent', uaaOptions, () => {
  const markup = html.replace(/<meta[^>]+>/, '').replace('</body>', '<div class="ds-cover"><img src="https://fixture.test/fallback.jpg"></div></body>');
  for (const source of sources) assert.equal(details(source, markup).cover, 'https://fixture.test/fallback.jpg');
});
