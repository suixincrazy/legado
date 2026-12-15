import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {gzipSync, gunzipSync} from 'node:zlib';
import CryptoJS from 'crypto-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'lib/fanqie-local');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const vectors = JSON.parse(read('vectors.json'));
const devices = JSON.parse(read('device_vectors.json'));
const directory = path.join(root, 'conf/storage/book_sources');
const sources = fs.readdirSync(directory).filter(n => n.endsWith('.json'))
  .flatMap(n => JSON.parse(fs.readFileSync(path.join(directory, n), 'utf8')))
  .filter(s => /^https:\/\/reading\.snssdk\.com#mgz0326(?:-legacy)?$/.test(s.bookSourceUrl));
function runtime() {
  const scope = vm.createContext({CryptoJS});
  vm.runInContext(read('fanqie-local.js') + '\n' + read('fanqie-adapter.js'), scope);
  return scope;
}

test('SM3, Simon, Ladon and Argus match public protocol vectors', () => {
  const f = runtime().FQLocal;
  assert.equal(f.hex(f.sm3([])), vectors.sm3.empty);
  assert.equal(f.hex(f.sm3(f.utf8('abc'))), vectors.sm3.abc);
  assert.equal(f.hex(f.sm3(Array(16).fill(0))), vectors.sm3.zero16);
  const pair = text => [Number(BigInt(text) & 0xffffffffn), Number(BigInt(text) >> 32n)];
  const encrypted = f.simonBlock(vectors.simon.pt.map(pair), f.simonKeys(vectors.simon.k.map(pair)));
  assert.deepEqual(Array.from(encrypted, p => String(BigInt(p[0]) + (BigInt(p[1]) << 32n))), vectors.simon.ct);
  assert.equal(f.ladon(vectors.ladon.khronos, vectors.ladon.aid, f.unhex(vectors.ladon.randomBytes)), vectors.ladon.result);
  assert.equal(f.argus('aid=1967&device_id=test_device_id&iid=456', '', 1700000000, 1967, 'test_device_id', '', 305419896, 'php55'), vectors.argus_encrypt.result);
});

test('TTEncrypt and device key exchange preserve public byte vectors and large IDs', () => {
  const f = runtime().FQLocal;
  assert.equal(f.hex(f.ttEncrypt(f.utf8(devices.ttencrypt.data), f.unhex(devices.ttencrypt.random32))), devices.ttencrypt.result);
  assert.equal(f.registerKeyBody(devices.registerkey_req.device_id, f.utf8(devices.registerkey_req.iv)), devices.registerkey_req.content);
  assert.equal(f.hex(f.decryptKey(devices.decryptkey.input_b64)).toUpperCase(), devices.decryptkey.expect_hex);
});

test('registration is encrypted locally and preserves user settings', () => {
  const scope = runtime(), f = scope.FQLocal;
  let state = {w: 1, token: 'fixture-session'}, deviceId;
  scope.source = {getVariable: () => JSON.stringify(state), setVariable: text => { state = JSON.parse(text); }};
  scope.fqGzip = text => Array.from(gzipSync(text));
  scope.fqHttp = (_runtime, url, headers, body) => {
    assert.equal(new URL(url).hostname, 'log5-applog.fqnovel.com');
    assert.equal(headers['x-ss-stub'], CryptoJS.MD5(f.words(body)).toString().toUpperCase());
    const seed = body.slice(6, 38), fixed = f.unb64('TdTC5rgxYgkOUrPHpnM7pByyRiuCmrWKGWs521cXdST0m69/COjWjSanLjfBqVovHwWlGJKu8pSXMrYqOKrdWA==');
    const key = f.bytes(CryptoJS.SHA512(f.words(f.bytes(CryptoJS.SHA512(f.words(seed))).concat(fixed))));
    const plain = f.aes(body.slice(38), key.slice(0, 16), key.slice(16, 32), true);
    assert.equal(f.hex(plain.slice(0, 64)), CryptoJS.SHA512(f.words(plain.slice(64))).toString());
    const payload = JSON.parse(gunzipSync(Buffer.from(plain.slice(64))));
    assert.match(payload.header.device_id, /^[0-9a-f]{16}$/);
    assert.equal(typeof payload.header.oaid, 'object');
    assert.equal(payload.header.aid, 1967);
    deviceId = payload.header.device_id;
    return {device_id_str: '7276663560427471412', install_id_str: '7276663560427471413'};
  };
  vm.runInContext('fqLocalRegister.call(this, "API")', scope);
  assert.equal(state.API.device_id, '7276663560427471412');
  assert.equal(state.w, 1); assert.equal(state.token, 'fixture-session');
  const firstId = deviceId;
  vm.runInContext('fqLocalRegister.call(this, "API")', scope);
  assert.notEqual(deviceId, firstId);
});

test('binary HTTP uses a Java byte array and closes responses on parse failures', () => {
  const scope = runtime(), f = scope.FQLocal;
  const native = Object.freeze({nativeByteArray: true});
  let closed = 0, posted;
  const builder = {url() { return this; }, post(body) { posted = body; return this; }, addHeader() { return this; }, build() { return {}; }};
  scope.Packages = {android: {util: {Base64: {decode(text) { assert.equal(text, 'AP+Afw=='); return native; }}}}, okhttp3: {
    Request: {Builder: function () { return builder; }},
    MediaType: {parse: type => type},
    RequestBody: {create(bytes) { assert.equal(bytes, native); return bytes; }},
    OkHttpClient: function () { return {newCall: () => ({execute: () => ({body: () => ({string: () => 'invalid json'}), isSuccessful: () => true, close: () => closed++})})}; },
  }};
  assert.throws(() => scope.fqHttp({}, 'https://reading.snssdk.com/fixture', {}, [0, 255, 128, 127]));
  assert.equal(posted, native); assert.equal(closed, 1);
  assert.equal(f.b64([0, 255, 128, 127]), 'AP+Afw==');
});

function contentRuntime(response) {
  const scope = runtime(), f = scope.FQLocal;
  let state = {w: 1, token: 'fixture-session', API: {device_id: '7276663560427471412', iid: '7276663560427471413', secret_key: '00'.repeat(16)}};
  const requests = [];
  scope.source = {getVariable: () => JSON.stringify(state), setVariable: text => {state = JSON.parse(text);}};
  scope.fqGzip = text => Array.from(gzipSync(text));
  scope.fqHttp = (_runtime, url) => {
    requests.push(new URL(url).pathname);
    if (url.includes('/crypt/registerkey')) return {data: {key: devices.decryptkey.input_b64}};
    return response(f, state, requests);
  };
  return {scope, requests, state: () => state};
}

function chapterHttp(reply) {
  const scope = runtime(), urls = [], closed = [];
  const state = {API: {device_id: '7276663560427471412', secret_key: '00'.repeat(16)}};
  scope.source = {getVariable: () => JSON.stringify(state)};
  scope.FQLocal.headers = () => ({});
  scope.Packages = {okhttp3: {
    Request: {Builder: function () {
      return {url(value) { this.uri = new URL(value); return this; }, addHeader() {}, build() { return this.uri; }};
    }},
    OkHttpClient: function () { return {newCall: url => ({execute() {
      urls.push(url);
      const [code, body] = reply(url, scope.FQLocal);
      return {code: () => code, isSuccessful: () => code === 200, body: () => ({string: () => body}), close: () => closed.push(url)};
    }})}; },
  }};
  return {urls, closed, load: id => scope.fqLegacyContent(scope, id)};
}

test('an empty HTTP 200 retries only the requested chapter through the batch endpoint', () => {
  const id = '7650499885992509977', text = '<p>Chapter text</p>';
  const http = chapterHttp((url, f) => {
    if (url.pathname === '/reading/reader/full/v/') return [200, ' \n'];
    assert.equal(url.pathname, '/reading/reader/batch_full/v');
    assert.equal(url.searchParams.get('item_ids'), id);
    const iv = Array(16).fill(3), encrypted = f.aes(f.utf8(text), Array(16).fill(0), iv, false);
    return [200, JSON.stringify({code: 0, data: {other: {content: 'Invalid'}, [id]: {content: f.b64(iv.concat(encrypted))}}})];
  });
  assert.equal(http.load(id), text);
  assert.equal(http.urls.length, 2);
  assert.deepEqual(http.closed, http.urls);
});

test('an empty fallback or mismatched item fails once and HTTP errors are not retried', () => {
  for (const [code, body, count] of [[200, '', 2], [200, '{"data":{"other":{"content":"wrong"}}}', 2], [403, '', 1]]) {
    const http = chapterHttp(url => [code, url.pathname.endsWith('/full/v/') ? '' : body]);
    assert.throws(() => http.load('7650499885992509977'), /正文|HTTP/);
    assert.equal(http.urls.length, count);
    assert.deepEqual(http.closed, http.urls);
  }
});

test('a JSON null chapter is rejected without treating it as a blank HTTP response', () => {
  const http = chapterHttp(() => [200, 'null']);
  assert.throws(() => http.load('7650499885992509977'), /正文/);
  assert.equal(http.urls.length, 1);
  assert.deepEqual(http.closed, http.urls);
});

function publicChapter(overrides = {}, font = 'dc027189e0ba4cd') {
  const data = {itemId: '7650499885992509977', needPay: 0, isChapterLock: false,
    content: '<p>七\ue402</p><p>晴朗</p>', chapterWordNumber: '4', ...overrides};
  return '<style>url(/' + font + '.woff2)</style><script>window.__INITIAL_STATE__=' +
    JSON.stringify({reader: {chapterData: data}}) + ';\n })()</script>';
}

test('a blank primary and batch error 110 recover the same complete public chapter', () => {
  const r = contentRuntime((_f, _state, calls) => calls.length === 1 ? undefined : {code: 110, data: {}});
  const pages = [];
  r.scope.java = {ajax(url) { pages.push(url); return publicChapter(); }};
  const text = vm.runInContext("fqLegacyContent(this, '7650499885992509977')", r.scope);
  assert.equal(text, '<p>七月</p><p>晴朗</p>');
  assert.deepEqual(pages, ['https://fanqienovel.com/reader/7650499885992509977']);
  assert.deepEqual(r.requests, ['/reading/reader/full/v/', '/reading/reader/batch_full/v']);
});

test('public chapter fallback rejects previews, wrong IDs, paid content and unknown glyphs', () => {
  const {scope} = contentRuntime(() => undefined);
  for (const page of [publicChapter({itemId: 'other'}), publicChapter({isChapterLock: true}),
    publicChapter({needPay: 1}), publicChapter({chapterWordNumber: '2302'}), publicChapter({}, 'unknown'),
    publicChapter({content: '<p>\ue123</p>', chapterWordNumber: '1'}), '<html>missing</html>']) {
    scope.java = {ajax: () => page};
    assert.throws(() => scope.fqPublicChapter(scope, '7650499885992509977'), /番茄/);
  }
});

test('Invalid chapter response refreshes the cached key once and decrypts the same chapter', () => {
  const text = '<p>Public chapter fixture after key renewal.</p>';
  const r = contentRuntime((f, state) => {
    if (state.API.secret_key === '00'.repeat(16)) return {code: 0, data: {crypt_status: 2, content: 'Invalid'}};
    const iv = Array(16).fill(3), encrypted = f.aes(f.utf8(text), f.unhex(devices.decryptkey.expect_hex), iv, false);
    return {code: 0, data: {crypt_status: 2, content: f.b64(iv.concat(encrypted))}};
  });
  assert.equal(vm.runInContext("fqLegacyContent(this, 'fixture-item')", r.scope), text);
  assert.deepEqual(r.requests, ['/reading/reader/full/v/', '/reading/crypt/registerkey', '/reading/reader/full/v/']);
  assert.equal(r.state().API.secret_key, devices.decryptkey.expect_hex.toLowerCase());
  assert.equal(r.state().API.device_id, '7276663560427471412');
  assert.equal(r.state().w, 1);
  assert.equal(r.state().token, 'fixture-session');
});

test('a repeated Invalid response stops after one key refresh instead of returning blank content', () => {
  const r = contentRuntime(() => ({code: 0, data: {crypt_status: 2, content: 'Invalid'}}));
  assert.throws(() => vm.runInContext("fqLegacyContent(this, 'fixture-item')", r.scope), /密钥|正文/);
  assert.deepEqual(r.requests, ['/reading/reader/full/v/', '/reading/crypt/registerkey', '/reading/reader/full/v/']);
});

test('stale cached keys recover from both empty decryption and malformed UTF-8', () => {
  for (const index of [0, 1]) {
    const text = '<p>Public chapter fixture after key renewal ' + index + '.</p>';
    const r = contentRuntime(f => {
      const iv = Array(16).fill(3), encrypted = f.aes(f.utf8(text), f.unhex(devices.decryptkey.expect_hex), iv, false);
      return {code: 0, data: {crypt_status: 2, content: f.b64(iv.concat(encrypted))}};
    });
    assert.equal(vm.runInContext("fqLegacyContent(this, 'fixture-item')", r.scope), text);
    assert.deepEqual(r.requests, ['/reading/reader/full/v/', '/reading/crypt/registerkey', '/reading/reader/full/v/']);
    assert.equal(r.state().API.device_id, '7276663560427471412');
    assert.equal(r.state().token, 'fixture-session');
  }
});

test('malformed chapter ciphertext fails without refreshing a valid key', () => {
  for (const content of ['not-ciphertext', Buffer.alloc(16).toString('base64')]) {
    const r = contentRuntime(() => ({code: 0, data: {crypt_status: 2, content}}));
    assert.throws(() => vm.runInContext("fqLegacyContent(this, 'fixture-item')", r.scope), /正文|解密/);
    assert.deepEqual(r.requests, ['/reading/reader/full/v/']);
  }
});

test('empty plaintext stops after one key refresh instead of being cached as a chapter', () => {
  const r = contentRuntime((f, state) => {
    const iv = Array(16).fill(3), encrypted = f.aes([], f.unhex(state.API.secret_key), iv, false);
    return {code: 0, data: {crypt_status: 2, content: f.b64(iv.concat(encrypted))}};
  });
  assert.throws(() => vm.runInContext("fqLegacyContent(this, 'fixture-item')", r.scope), /正文|解密/);
  assert.deepEqual(r.requests, ['/reading/reader/full/v/', '/reading/crypt/registerkey', '/reading/reader/full/v/']);
});

test('both embedded libraries load without runtime bindings or preinstalled CryptoJS', () => {
  assert.equal(sources.length, 2);
  for (const source of sources) {
    assert.doesNotMatch(JSON.stringify(source), /91loli|52dns|sixgod/i);
    assert.ok(source.jsLib.includes(read('fanqie-local.js')));
    assert.ok(source.jsLib.includes(read('fanqie-adapter.js')));
    const scope = vm.createContext({});
    vm.runInContext(source.jsLib.split('// END FANQIE LOCAL')[0], scope);
    assert.equal(scope.FQLocal.hex(scope.FQLocal.sm3(scope.FQLocal.utf8('abc'))), vectors.sm3.abc);
    assert.doesNotMatch(read('fanqie-local.js'), /BigInt|\b\d+n\b/);
  }
});

test('settings migrate old interface choices and reset without deleting devices or sessions', () => {
  for (const source of sources) {
    let state = {API: {device_id: 'fixture'}, urls: ['https://retired.test'], ci0: 0, w: 1};
    const scope = vm.createContext({
      source: {getLoginInfo: () => '{}', getVariable: () => JSON.stringify(state), loginUrl: source.loginUrl},
      put: value => { state = JSON.parse(JSON.stringify(value)); }, Map: () => '', cookie: {getKey: () => ''},
      cache: {get: () => ''}, java: {longToast() {}}, book: null, chapter: null,
    });
    vm.runInContext(source.loginUrl, scope);
    assert.equal(state.urls, undefined); assert.equal(state.ci0, undefined); assert.equal(state.w, 1);
    vm.runInContext('test(-2)', scope);
    assert.equal(state.API.device_id, 'fixture'); assert.equal(state.w, 2);
    scope.Get = key => state[key];
    const ui = JSON.parse(vm.runInContext(source.loginUi.replace(/^@js:/, ''), scope));
    assert.ok(ui.some(field => field.action === 'login_()'));
    assert.ok(!ui.some(field => /正文接口|随机：|查看历史/.test(field.name)));
  }
});

test('modern search fields and chapter URLs survive the native reader parser', () => {
  const source = sources.find(s => !s.bookSourceUrl.endsWith('-legacy'));
  const scope = vm.createContext({Get: () => 2, java: {getString: rule => rule.includes('book_name') ? 'Fixture Book' : rule === '$.gender' ? '1' : '', base64Encode: value => Buffer.from(value).toString('base64')}});
  const code = source.ruleSearch.name.replace(/^<js>|<\/js>$/g, '');
  assert.equal(vm.runInContext(code, scope), 'Fixture Book');
  const fn = /function b64Url\([^]*?\n}/.exec(source.ruleToc.chapterList)[0];
  vm.runInContext("var book_id = '123';" + fn, scope);
  const address = vm.runInContext("b64Url('456', 'Fixture')", scope);
  const normalized = new URL(address, source.bookSourceUrl).href;
  assert.equal(JSON.parse(normalized.slice(normalized.indexOf(',{') + 1)).info, '123%23456');
  scope.result = '<p>普通正文</p>';
  const cleaned = vm.runInContext(source.ruleContent.replaceRegex.replace(/^<js>|<\/js>$/g, ''), scope);
  assert.equal(cleaned, '<p>普通正文</p>');
});

test('book review renders score and disabled comment notice by default with a single lightweight request', () => {
  const scope = runtime(), calls = [];
  scope.Get = key => ({pl: 0, q: 1, r1: 0}[key] ?? 0);
  scope.xGod = (type, path, _params, body) => {
    calls.push({type, path, body: JSON.parse(body)});
    return {
      code: 0,
      data: {
        common_list_info: {total: 1200, has_more: true},
        extra: {book_info: {score: '8.7'}, score_text: '1.1万人点评', filter_tag: []},
        data_list: [],
      },
    };
  };
  const output = scope.fqLocalBookReview.call(scope, '7143038691944959011', '8.7', {ck: '', page1: 5, tagnum: 0});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].type, 'okAPI');
  assert.equal(calls[0].path, '/novel/commentapi/comment/list/7143038691944959011/v1?');
  assert.equal(calls[0].body.count, 1);
  assert.equal(output, '📊评分：8.7分(1.1万人点评)\nㅤ\n☕【评论】未启用');
});

test('book review falls back to detail score when comment endpoint fails without breaking book info', () => {
  for (const pl of [0, 1]) {
    const scope = runtime(), logs = [];
    scope.Get = key => ({pl, q: 1, r1: 0}[key] ?? 0);
    scope.java = {log: msg => logs.push(msg)};
    scope.xGod = () => { throw new Error('network down'); };
    const output = scope.fqLocalBookReview.call(scope, '7143038691944959011', '8.7', {ck: '', page1: 2, tagnum: 0});
    assert.equal(logs.length, 1);
    assert.equal(output, pl ? '📊评分：8.7分\nㅤ\n☕【评论】加载失败' : '📊评分：8.7分\nㅤ\n☕【评论】未启用');
  }
});

test('book review loads comments when enabled and guards out-of-range tags', () => {
  const scope = runtime(), calls = [];
  scope.Get = key => ({pl: 1, q: 1, r1: 0}[key] ?? 0);
  scope.B2E = text => text.replace('[微笑]', '😊');
  scope.java = {timeFormat: ts => 'T' + ts};
  scope.xGod = (_type, _path, _params, body) => {
    calls.push(JSON.parse(body));
    return {
      code: 0,
      log_id: 'log-1',
      data: {
        common_list_info: {total: 42, has_more: false},
        extra: {
          book_info: {score: '9.9'},
          score_text: '191万人点评',
          filter_tag: [{tag_id: '1', tag_name: '最多赞'}, {tag_id: '2', tag_name: '长评', count: 10}],
          user_comment: {
            common: {create_timestamp: 100, content: {text: '不错[微笑]'}, user_info: {base_info: {user_name: '读者甲', profile_gender: 1}, user_tag: {fan_rank_num: 3, fan_ranklist_title: ''}}},
            expand: {score: 10, score_suffix_text: '阅读2小时后点评'},
            stat: {digg_count: 5, reply_count: 0},
          },
        },
        data_list: [{
          comment: {
            comment_id: 'c1',
            common: {create_timestamp: 200, content: {text: '神作[微笑]'}, user_info: {base_info: {user_name: '读者乙', profile_gender: 0}, user_tag: {fan_rank_num: 1, fan_ranklist_title: ''}}},
            expand: {score: 8, score_suffix_text: '阅读5小时后点评'},
            stat: {digg_count: 12, reply_count: 0},
          },
        }],
      },
    };
  };
  const output = scope.fqLocalBookReview.call(scope, '7143038691944959011', '9.9', {ck: '', page1: 2, tagnum: 99, qNames: ['', '默认', '点赞', '最新']});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].count, 25);
  assert.match(output, /📊评分：9\.9分\(191万人点评\)/);
  assert.match(output, /📧【我的评论】/);
  assert.match(output, /☕【评论】全部\|默认/);
  assert.match(output, /神作😊/);
});

test('both Fanqie sources render rating and disabled comment status directly in ruleBookInfo.intro', () => {
  assert.equal(sources.length, 2);
  for (const source of sources) {
    assert.doesNotMatch(source.ruleToc.chapterList, /&&\s*Get\("pl"\)\s*==\s*1/);
    let state = {API: {device_id: 'fixture', iid: 'fixture-iid', localAlgorithm: 1, time: Date.now()}};
    const cacheMap = new Map();
    const scope = vm.createContext({
      CryptoJS,
      source: {
        getLoginInfo: () => '{}',
        getLoginInfoMap: () => ({get: () => ''}),
        getVariable: () => JSON.stringify(state),
        setVariable: text => { state = JSON.parse(text); },
        loginUrl: source.loginUrl,
      },
      book: {bookUrl: 'https://reading.snssdk.com/reading/bookapi/detail/v/?book_id=7143038691944959011'},
      cookie: {getKey: () => ''},
      cache: {
        get: k => cacheMap.get(k) || '',
        put: (k, v) => cacheMap.set(k, v),
        delete: k => cacheMap.delete(k),
      },
      java: {
        getString: rule => {
          const val = rule === '$.book_id' ? '7143038691944959011' : rule === '$.score' ? '8.7' : '';
          scope.result = val;
          return val;
        },
        md5Encode16: text => 'md5_' + text.slice(-8),
        log() {},
      },
      result: '📍 版权信息：本书的数字版权由 番茄小说 提供并授权发行。',
    });
    vm.runInContext(source.jsLib.split('// END FANQIE LOCAL')[0], scope);
    scope.put = v => { state = JSON.parse(JSON.stringify(v)); };
    scope.Get = k => state[k];
    scope.Map = () => '';
    scope.xGod = () => ({
      code: 0,
      data: {
        common_list_info: {total: 11000},
        extra: {book_info: {score: '8.7'}, score_text: '1.1万人点评', filter_tag: []},
        data_list: [],
      },
    });
    const jsBlock = source.ruleBookInfo.intro.slice(source.ruleBookInfo.intro.indexOf('@js:') + 4);
    const intro = vm.runInContext(jsBlock, scope);
    assert.ok(!intro.includes('评论加载中~~'));
    assert.match(intro, /📍 版权信息：本书的数字版权由 番茄小说 提供并授权发行。\nㅤ\n📊评分：8\.7分\(1\.1万人点评\)\nㅤ\n☕【评论】未启用$/);
    assert.equal(cacheMap.size, 0);
  }
});

const DH_PRIME_HEX = 'ffffffffffffffffc90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b139b22514a08798e3404ddef9519b3cd3a431b302b0a6df25f14374fe1356d6d51c245e485b576625e7ec6f44c42e9a637ed6b0bff5cb6f406b7edee386bfb5a899fa5ae9f24117c4b1fe649286651ece45b3dc2007cb8a163bf0598da48361c55d39a69163fa8fd24cf5f83655d23dca3ad961c62f356208552bb9ed529077096966d670c354e4abc9804f1746c08ca237327ffffffffffffffff';
const DH_KEY_HEX = 'ac25c67ddd8f38c1b37a2348828e222e';

function peerEncryptDh(f, clientKeyB64, plaintext, serverPrivBytes) {
  const prime = f.unhex(DH_PRIME_HEX);
  const rawKey = f.unb64(clientKeyB64);
  const clientPub = f.aes(rawKey.slice(16), f.unhex(DH_KEY_HEX), rawKey.slice(0, 16), true);
  const serverPub = f.modPow([2], serverPrivBytes, prime);
  const shared = f.modPow(clientPub, serverPrivBytes, prime);
  const iv = Array(16).fill(7);
  const ct = f.aes(f.utf8(plaintext), shared.slice(0, 32), iv, false);
  return {serverKeyB64: f.b64(serverPub), contentB64: f.b64(iv.concat(ct))};
}

test('DH handshake and AES-256-CBC decryption round-trip cleanly and reject degenerate peer keys', () => {
  const f = runtime().FQLocal;
  const serverPriv = Array.from({length: 32}, (_, i) => (i * 17 + 5) & 255);
  for (const signed of [true, false]) {
    const hs = f.dhHandshake(signed, Array.from({length: 32}, (_, i) => (i * 11 + 3) & 255), Array(16).fill(9));
    const {serverKeyB64, contentB64} = peerEncryptDh(f, hs.key, '<p idx="0">测试正文内容</p>', serverPriv);
    const plain = f.words(f.dhDecrypt(serverKeyB64, contentB64, hs.priv)).toString(CryptoJS.enc.Utf8);
    assert.equal(plain, '<p idx="0">测试正文内容</p>');
  }
  const primeMinus1 = f.unhex(DH_PRIME_HEX); primeMinus1[primeMinus1.length - 1] -= 1;
  const hs = f.dhHandshake(true, Array(32).fill(5), Array(16).fill(1));
  const dummyCt = f.b64(Array(32).fill(2));
  for (const badPeer of [[0], [1], primeMinus1, f.unhex(DH_PRIME_HEX)]) {
    assert.throws(() => f.dhDecrypt(f.b64(badPeer), dummyCt, hs.priv), /公钥无效/);
  }
});

test('fqLocalContent uses DH primary endpoint, reads OkHttp headers, and strips duplicated header wrapper', () => {
  const scope = runtime(), f = scope.FQLocal;
  const urls = [], closed = [];
  const serverPriv = Array.from({length: 32}, (_, i) => (i * 13 + 7) & 255);
  scope.FQLocal.headers = () => ({});
  scope.Packages = {okhttp3: {
    Request: {Builder: function () {
      const hdrs = {};
      let uri = null;
      const b = {
        url(value) { uri = new URL(value); return b; },
        addHeader(k, v) { hdrs[k.toLowerCase()] = v; return b; },
        build() { return {uri, hdrs}; },
      };
      return b;
    }},
    OkHttpClient: function () { return {newCall: req => ({execute() {
      urls.push(req.uri);
      assert.equal(req.uri.hostname, 'novel.snssdk.com');
      assert.equal(req.uri.pathname, '/api/novel/book/reader/content/v1');
      const html = '<header><div class="tt-title">第595章 神技！</div></header><article><p idx="0">正文第一段</p><p idx="1">正文第二段</p></article><footer></footer>';
      const enc = peerEncryptDh(f, req.hdrs.y, html, serverPriv);
      const respHdrs = {y: enc.serverKeyB64, c: '1'};
      return {
        code: () => 200, isSuccessful: () => true,
        header: name => respHdrs[name.toLowerCase()] ?? null,
        body: () => ({string: () => JSON.stringify({code: 0, data: {content: enc.contentB64}})}),
        close: () => closed.push(req.uri),
      };
    }})}; },
  }};
  const content = scope.fqLocalContent.call(scope, '7718788146132943422', '7650499837250522137');
  assert.equal(content, '<p idx="0">正文第一段</p><p idx="1">正文第二段</p>');
  assert.equal(urls.length, 1);
  assert.deepEqual(closed, urls);
});

test('fqLocalContent falls back from DH to CM and then to legacy endpoints', () => {
  const scope = runtime(), f = scope.FQLocal;
  const serverPriv = Array.from({length: 32}, (_, i) => (i * 19 + 3) & 255);
  const state = {API: {device_id: '7276663560427471412', iid: '7276663560427471413', secret_key: '00'.repeat(16)}};
  scope.source = {getVariable: () => JSON.stringify(state), setVariable() {}};
  const calls = [];
  scope.fqHttp = (_runtime, url, _headers, body) => {
    const u = new URL(url);
    calls.push(u.pathname);
    if (u.pathname === '/api/novel/book/reader/content/v1') {
      return {code: 0, data: {novel_data: {book_id: '7650499837250522137'}, content: ''}};
    }
    if (u.pathname === '/novelfm/playerapi/full/mget/v1/') {
      const req = JSON.parse(Buffer.from(body).toString('utf8'));
      assert.equal(req.book_id, '7650499837250522137');
      assert.deepEqual(req.item_ids, ['7718788146132943422']);
      const html = '<header></header><article><html><head></head><body><p idx="0">CM备用正文</p></body></html></article>';
      const enc = peerEncryptDh(f, req.key, html, serverPriv);
      return {code: 0, data: {item_infos: {'7718788146132943422': {key: enc.serverKeyB64, content: enc.contentB64}}}};
    }
    throw new Error('unexpected url: ' + url);
  };
  const cmText = scope.fqLocalContent.call(scope, '7718788146132943422');
  assert.match(cmText, /<body><p idx="0">CM备用正文<\/p><\/body>/);
  assert.deepEqual(calls, ['/api/novel/book/reader/content/v1', '/novelfm/playerapi/full/mget/v1/']);

  const legacyCalls = [];
  scope.fqHttp = (_runtime, url) => {
    const u = new URL(url);
    legacyCalls.push(u.pathname);
    if (u.pathname === '/reading/reader/full/v/') return undefined;
    if (u.pathname === '/reading/reader/batch_full/v') return {code: 110, data: {}};
    throw new Error('down');
  };
  scope.java = {ajax: () => publicChapter()};
  const pubText = scope.fqLocalContent.call(scope, '7650499885992509977', '7650499837250522137');
  assert.equal(pubText, '<p>七月</p><p>晴朗</p>');
  assert.deepEqual(legacyCalls, [
    '/api/novel/book/reader/content/v1',
    '/novelfm/playerapi/full/mget/v1/',
    '/reading/reader/full/v/',
    '/reading/reader/batch_full/v',
  ]);
});

test('both Fanqie sources pass book_id into fqLocalContent in ruleContent.content', () => {
  assert.equal(sources.length, 2);
  for (const source of sources) {
    assert.match(source.ruleContent.content, /fqLocalContent\.call\(this,\s*item_id,\s*book_id\)/);
  }
});

test('adapter ignores broken BigInteger bridge (>1024-bit Infinity) and falls back to pure-JS modPow', () => {
  const scope = vm.createContext({
    CryptoJS,
    Packages: {
      java: {
        math: {
          BigInteger: function (hexStr) {
            if (String(hexStr).length > 256) throw new Error('Forbidden numeric value: Infinity');
            return {modPow: () => ({toString: () => '4'})};
          },
        },
      },
    },
  });
  vm.runInContext(read('fanqie-local.js') + '\n' + read('fanqie-adapter.js'), scope);
  const hs = scope.FQLocal.dhHandshake(true, Array(32).fill(5), Array(16).fill(9));
  assert.ok(hs.key.length > 100);
  scope.FQLocal.setModPow(() => { throw new Error('Forbidden numeric value: Infinity'); });
  const hs2 = scope.FQLocal.dhHandshake(true, Array(32).fill(5), Array(16).fill(9));
  assert.equal(hs2.key, hs.key);
});

