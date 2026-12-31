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
const uaa = sources.find(item => item.bookSourceUrl === '🔖UAA🔖-legacy');
const uaaOptions = {skip: !uaa && 'Legacy UAA is not in the catalog'};
const fanqie = sources.find(item => item.bookSourceUrl === 'https://reading.snssdk.com#mgz0326-legacy');

function uaaRuntime(variable = '') {
  const scope = vm.createContext({});
  // Legado evaluates its shared library before it binds source/java/cookie.
  vm.runInContext(uaa.jsLib, scope);
  let value = variable;
  Object.assign(scope, {
    source: {getVariable: () => value, setVariable: next => value = next},
    cookie: {getKey: () => 'fixture%2Btoken'},
    java: {getWebViewUA: () => 'Mozilla/5.0 (Linux; Android 10) Chrome/143.0.0.0'},
  });
  return {scope, run: code => vm.runInContext(code, scope), variable: () => value};
}

test('legacy variants have independent identities and retain the existing sources', () => {
  const variants = [[fanqie, 'https://reading.snssdk.com#mgz0326']];
  if (uaa) variants.push([uaa, '🔖UAA🔖']);
  for (const [legacy, original] of variants) {
    assert.ok(legacy);
    assert.match(legacy.bookSourceName, /适配旧版/);
    assert.ok(sources.some(item => item.bookSourceUrl === original));
    assert.equal(sources.filter(item => item.bookSourceUrl === legacy.bookSourceUrl).length, 1);
  }
});

test('UAA initializes a fresh search after the shared library has been loaded', uaaOptions, () => {
  for (const value of ['', 'invalid,9', '3,6']) {
    const r = uaaRuntime(value);
    const url = r.run(uaa.searchUrl.replace(/^<js>|<\/js>$/g, ''));
    assert.match(url, value === '3,6' ? /api\/audio\// : /api\/novel\//);
    assert.equal(r.variable(), value === '3,6' ? value : '0,0');
  }
});

test('UAA uses the legacy single-cookie interface and the runtime receiver', uaaOptions, () => {
  const r = uaaRuntime();
  const alternate = {source: {getVariable: () => '2,4', setVariable() {}}};
  assert.deepEqual(Array.from(r.scope.uaaConfig.call(alternate)), ['2', '4']);
  const headers = JSON.parse(r.run(uaa.header.slice(4)));
  assert.equal(headers.token, 'fixture+token');
  assert.match(headers['User-Agent'], /Chrome\/143/);
  assert.equal(headers.Origin, 'https://www.uaa.com');
});

test('UAA shared helpers use the caller HTTP and browser bindings', uaaOptions, () => {
  const r = uaaRuntime();
  const receiver = {java: {ajax: () => 'fixture body', webView: () => '<html>verified</html>'}};
  assert.equal(r.scope.uaaRead.call(receiver, 'https://fixture.test/'), 'fixture body');
  assert.equal(r.scope.uaaReadBody.call(receiver, '<title>Just a moment...</title>', 'https://fixture.test/'), '<html>verified</html>');
});

test('legacy Fanqie account login opens the official login form', () => {
  const calls = [];
  const scope = vm.createContext({
    source: {getLoginInfo: () => '{}', getVariable: () => '{}', loginUrl: fanqie.loginUrl},
    put() {}, Map: () => '', cookie: {getKey: () => '', removeCookie() {}},
    cache: {get: () => '', put() {}},
    java: {startBrowserAwait: (...args) => calls.push(args), ajax: () => '{"data":{}}', toast() {}, log() {}},
    saveKeys() {}, infoMap: {},
  });
  vm.runInContext(fanqie.loginUrl, scope);
  vm.runInContext('login_()', scope);
  assert.equal(calls[0][0], 'https://fanqienovel.com/main/writer/login');
  assert.equal(calls[0][2], false);
});
