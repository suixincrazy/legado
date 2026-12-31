import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'conf/storage/book_sources');
const sources = fs.readdirSync(directory).filter(name => name.endsWith('.json'))
  .flatMap(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')));
const source = sources.find(item => item.bookSourceName.includes('UAA'));
const uaaOptions = {skip: !source && 'UAA is not in the catalog'};

function runtime(variable = '', agent = 'Mozilla/5.0 LegadoTauri') {
  let current = variable;
  const context = vm.createContext({
    source: {getVariable: () => current, setVariable: value => current = value},
    cookie: {getCookie: () => 'fixture%2Btoken'},
    java: {getWebViewUA: () => agent},
  });
  vm.runInContext(source.jsLib, context);
  return {context, run: code => vm.runInContext(code, context), variable: () => current};
}

test('fresh source works without an author field and keeps valid mode selections', uaaOptions, () => {
  for (const [input, expected] of [['', '0,0'], ['invalid,9', '0,0'], ['3,6', '3,6']]) {
    const r = runtime(input);
    assert.equal(r.variable(), expected);
    assert.match(r.run('getUrl()'), /^https:\/\/www\.uaa/);
  }
  assert.ok(!JSON.parse(source.loginUi).some(field => field.name === '源作者：'));
  assert.ok(!source.jsLib.includes('eval('));
});

test('headers use real WebView identity and the current login token', uaaOptions, () => {
  const r = runtime();
  const headers = JSON.parse(r.run(source.header.slice(4)));
  assert.equal(headers.token, 'fixture+token');
  assert.equal(headers['User-Agent'], undefined);
  const native = runtime('', 'Mozilla/5.0 (Linux; Android 10) Chrome/143.0.0.0');
  assert.match(JSON.parse(native.run(source.header.slice(4)))['User-Agent'], /Chrome\/143/);
  const media = r.run('uaaMediaUrl("https://media.example/stream.m3u8")');
  assert.equal(JSON.parse(media.slice(media.indexOf(',') + 1)).headers.token, undefined);
});

test('ordinary content stays untouched; verification HTML uses the browser once', uaaOptions, () => {
  const r = runtime();
  let calls = 0;
  r.context.java.webView = (html, url, script) => {
    calls++;
    assert.equal(html, null);
    assert.equal(url, 'https://www.uaa.com/novel/intro?id=1');
    return vm.runInNewContext(script, {document: {
      querySelector: () => null,
      documentElement: {outerHTML: '<html>fixture chapter</html>'},
    }});
  };
  assert.equal(r.run('uaaReadBody("plain content", "unused")'), 'plain content');
  assert.equal(calls, 0);
  assert.equal(r.run('uaaReadBody("<title>Just a moment...</title>", "https://www.uaa.com/novel/intro?id=1")'), '<html>fixture chapter</html>');
  assert.equal(calls, 1);
});

test('browser JSON is extracted as text and unresolved verification stays an error', uaaOptions, () => {
  const r = runtime();
  r.context.java.webView = (html, url, script) => vm.runInNewContext(script, {document: {
    querySelector: () => ({textContent: '{"code":0,"model":[]}'}),
    documentElement: {outerHTML: '<html><pre>JSON</pre></html>'},
  }});
  assert.equal(r.run('uaaReadBody("<title>请稍候…</title>", "https://www.uaa.com/api/search")'), '{"code":0,"model":[]}');
  r.context.java.webView = () => '<title>Just a moment...</title>';
  assert.throws(() => r.run('uaaReadBody("<title>Attention Required</title>", "https://www.uaa.com/")'), /网页登录/);
});

test('all content entry points recover verification pages and category regex compiles', uaaOptions, () => {
  for (const [field, rule] of [['ruleSearch', 'bookList'], ['ruleExplore', 'bookList'], ['ruleBookInfo', 'init'], ['ruleToc', 'chapterList'], ['ruleContent', 'content']]) {
    assert.match(source[field][rule], /uaaReadBody\(result, baseUrl\)/);
    new vm.Script(source[field][rule].replace(/^<js>|<\/js>$/g, ''));
  }
  const [, pattern, replacement] = source.ruleBookInfo.kind.split('##');
  assert.equal('a#b'.replace(new RegExp(pattern, 'g'), replacement), 'a,b');
  new vm.Script(source.loginUrl);
});
