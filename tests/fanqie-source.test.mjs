import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'conf/storage/book_sources');
const source = process.env.FANQIE_FIXTURE
  ? JSON.parse(fs.readFileSync(process.env.FANQIE_FIXTURE, 'utf8'))
  : fs.readdirSync(directory).filter(name => name.endsWith('.json'))
    .flatMap(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')))
    .find(item => item.bookSourceUrl === 'https://reading.snssdk.com#mgz0326');

function loginRuntime() {
  const calls = [];
  const context = vm.createContext({
    source: {getLoginInfo: () => '{}', getVariable: () => '{}', loginUrl: source.loginUrl},
    put() {}, Map: () => '', cookie: {getKey: () => '', removeCookie() {}},
    cache: {get: () => '', put() {}},
    java: {
      startBrowserAwait: (...args) => calls.push(args),
      ajax: () => '{"data":{}}', toast() {}, log() {},
    },
    saveKeys() {}, infoMap: {},
  });
  vm.runInContext(source.loginUrl, context);
  return {context, calls};
}

test('account login opens the official form without a second HTTP fetch', () => {
  const {context, calls} = loginRuntime();
  vm.runInContext('login_()', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://fanqienovel.com/main/writer/login');
  assert.equal(calls[0][2], false);
});

test('discovery login works with and without the legacy UI navigation API', () => {
  const action = /title: "⚙"[\s\S]*?action: ("(?:[^"\\]|\\.)*")/.exec(source.exploreUrl);
  assert.ok(action);
  const script = JSON.parse(action[1]);
  const modern = loginRuntime();
  vm.runInContext(script, modern.context);
  assert.equal(modern.calls[0][0], 'https://fanqienovel.com/main/writer/login');
  const legacy = loginRuntime();
  let opened = false;
  legacy.context.java.open = () => { opened = true; };
  vm.runInContext(script, legacy.context);
  assert.ok(opened);
  assert.equal(legacy.calls.length, 0);
});

test('registration and signed POST requests preserve native byte arrays', () => {
  const start = source.jsLib.indexOf('function device_register(');
  const end = source.jsLib.indexOf('// ============= 其他函数', start);
  assert.ok(start > 0 && end > start);
  const nativeBytes = Object.freeze({nativeBytes: [0, -1, -128, 127]});
  let device;
  let binaryPosts = 0;
  const context = vm.createContext({
    brand: 'Fixture', model: 'Fixture', display: 'Fixture', sdkInt: 30, releaseVersion: '11',
    sixgodHost: 'https://signer.test', sixgodUser: 'fixture', sixgodAuth: 'fixture',
    source: {getVariable: () => JSON.stringify(device ? {API: device} : {})},
    cache: {}, cookie: {}, Get: () => device,
    put: value => { device = value.API; }, formatNumber: () => '7.3.2.64',
    Packages: {android: {util: {Base64: {decode: () => nativeBytes}}}},
    java: {
      toast() {}, log() {}, base64DecodeToByteArray: () => [0, 255, 128, 127],
      ajax: request => {
        if (request.includes('/build-register')) return JSON.stringify({data: {device: {version: '73264'}, url: 'https://fixture.test/register', options: {body: 'AP+Afw==', headers: {}}}});
        if (request.includes('/build-activate')) return JSON.stringify({data: {url: 'https://fixture.test/activate', options: {}}});
        if (request.includes('/api/sign')) return JSON.stringify({data: {url: 'https://fixture.test/post', options: {method: 'POST', body: 'AP+Afw==', headers: {'content-type': 'application/octet-stream'}}}});
        return '{"message":"success"}';
      },
    },
    okhttpPost: (_url, body) => {
      assert.equal(body, nativeBytes, 'Java RequestBody needs a native byte[]');
      binaryPosts++;
      return {install_id_str: 'fixture', device_id_str: 'fixture', device_token: 'x'.repeat(96)};
    },
  });
  vm.runInContext(source.jsLib.slice(start, end), context);
  assert.equal(vm.runInContext('device_register("API", true)', context), true);
  vm.runInContext('xGod("okAPI", "/post", "", "payload")', context);
  assert.equal(binaryPosts, 2);
});

function discoveryRuntime() {
  const context = vm.createContext({
    source: {loginUrl: ''}, baseUrl: 'https://fixture.test/list?offset=0&algo_type=101&',
    cache: {put() {}, get: () => ''}, Get: key => key === 'w' ? 2 : 0,
    java: {
      getString: rule => {
        const row = context.row || {};
        const key = rule.split('||').map(part => part.replace(/^\$\.?\.?/, '')).find(key => row[key] !== undefined && row[key] !== '');
        const value = key ? String(row[key]) : '';
        context.result = value;
        return value;
      },
      timeFormatUTC: value => new Date(value).toISOString().slice(0, 10),
    },
  });
  return context;
}

function runRule(context, rule, input) {
  context.result = input;
  context.row = input;
  const script = /^<js>([\s\S]*?)<\/js>/.exec(rule);
  assert.ok(script, 'Discovery result rules execute directly as scripts');
  return vm.runInContext(script[1], context);
}

test('discovery returns book objects for direct and grouped response shapes', () => {
  const row = {book_id: '123', book_name: 'Fixture Book'};
  for (const cell_view of [{book_data: [row]}, {cell_data: [{book_data: [row]}]}]) {
    const context = discoveryRuntime();
    const rows = runRule(context, source.ruleExplore.bookList, JSON.stringify({data: {cell_view, has_more: true}}));
    assert.ok(Array.isArray(rows));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].book_name, 'Fixture Book');
  }
});

test('discovery fields survive nested lookups and preserve preference filtering', () => {
  const context = discoveryRuntime();
  const row = {book_name: 'Fixture Book', gender: '1', creation_status: '1', score: '9.0', category_schema: '[{"name":"Fixture Category"}]', abstract: 'Fixture introduction', word_number: '12000', last_publish_time: '1796227200'};
  assert.equal(runRule(context, source.ruleExplore.name, row), 'Fixture Book');
  assert.equal(runRule(context, source.ruleExplore.intro, row), 'Fixture introduction');
  const category = runRule(context, source.ruleExplore.kind, row);
  assert.ok(category.includes('Fixture Category'));
  assert.ok(!category.includes('##') && !category.includes('完结'));
  assert.equal(runRule(context, source.ruleExplore.wordCount, row), '12000');
  assert.match(runRule(context, source.ruleExplore.lastChapter, row), /^\d{4}-\d{2}-\d{2}$/);
  context.Get = key => key === 'w' ? 0 : 0;
  assert.equal(runRule(context, source.ruleExplore.name, row), '');
});
