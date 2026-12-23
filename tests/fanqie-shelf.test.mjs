import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../conf/storage/book_sources/', import.meta.url);
const sources = fs.readdirSync(dir).filter(n => n.endsWith('.json'))
  .flatMap(n => JSON.parse(fs.readFileSync(new URL(n, dir), 'utf8')))
  .filter(s => /#mgz0326(-legacy)?$/.test(s.bookSourceUrl));
assert.equal(sources.length, 2);

function reader(source, {
  shelf = {},
  history = [],
  loggedIn = true,
  multiDetail,
  detailRespond,
  shelfResponses,
} = {}) {
  const state = new Map(), cacheStore = new Map();
  const batches = [], multiCalls = [], historyBatchCalls = [], registers = [];
  const lib = source.jsLib;
  const helperCode = lib.slice(lib.indexOf('function getHistory('), lib.indexOf('function getShelfId '));
  let shelfCalls = 0;
  const respond = path => {
    if (path.includes('/bookshelf/list/')) {
      if (Array.isArray(shelfResponses)) {
        const next = shelfResponses[Math.min(shelfCalls, shelfResponses.length - 1)];
        shelfCalls++;
        return typeof next === 'string' ? next : JSON.stringify({code: 0, data: next});
      }
      return shelf === '' ? '' : JSON.stringify({code: 0, data: shelf});
    }
    if (path.includes('/read_history/list/')) {
      const type = Number(/book_type=(\d+)/.exec(path)[1]);
      return JSON.stringify(history[type] ?? {code: 0, data: {}});
    }
    throw new Error('No such discovery page: '+path);
  };
  const details = path => {
    if (detailRespond) return detailRespond(path, registers.length);
    const book_id = /book_id=([\d]+)/.exec(path)[1];
    return JSON.stringify({code: 0, data: {book_id, book_name: 'Book '+book_id}});
  };
  const parseMulti = path => {
    const idx = path.indexOf(',');
    const opts = JSON.parse(path.slice(idx + 1));
    const body = JSON.parse(opts.body);
    const ids = body.books.map(b => b.book_id);
    multiCalls.push({ids, method: opts.method, cookie: opts.headers?.Cookie || ''});
    if (multiDetail) return multiDetail(ids, opts);
    return JSON.stringify({
      code: 0,
      data: {
        detail_list: ids.map(book_id => ({
          book_id,
          book_name: 'Book ' + book_id,
          creation_status: '1',
          last_chapter_update_time: '1796433721',
        })),
      },
    });
  };
  const makeCtx = (pageNum = 1) => {
    const ctx = vm.createContext({});
    vm.runInContext(helperCode, ctx);
    Object.assign(ctx, {
      source: {loginUrl: '', getKey: () => 'fixture'}, ck: loggedIn ? 'fixture' : '',
      cache: {
        get: k => cacheStore.get(k) ?? '',
        delete: k => cacheStore.delete(k),
        put: (k, v) => cacheStore.set(k, v),
      },
      Get: () => 3, Map: () => '',
      device_register: (type, isRandom) => registers.push({type, isRandom}),
      java: {put: (k,v) => state.set(k,v), get: k => state.get(k) ?? '',
        log() {}, toast() {}, md5Encode16: () => 'label',
        ajax(path) {
          if (path.includes('/api/bookshelf/multidetail')) return parseMulti(path);
          if (path.includes('/detail/v/')) return details(path);
          if (path.includes('/new_category/')) throw Error('category offline');
          return respond(path);
        },
        ajaxAll: paths => {
          if (paths.some(p => p.includes('/read_history/list/'))) {
            historyBatchCalls.push(paths);
            return paths.map(path => ({body: () => respond(path)}));
          }
          batches.push(paths);
          return paths.map(path => ({body: () => details(path)}));
        }},
      xGod(type, path, query) {
        const url = 'https://fixture.test'+path+query;
        if (type === 'okAPI') return JSON.parse(respond(url));
        return url;
      },
      page: pageNum,
    });
    return ctx;
  };
  const items = JSON.parse(vm.runInContext(source.exploreUrl.slice(4), makeCtx(1)));
  function open(title, pageNum = 1) {
    const item = items.find(o => o.title === title);
    assert.ok(item, 'missing '+title);
    const ctx = makeCtx(pageNum);
    const url = item.url.startsWith('@js:') ? vm.runInContext(item.url.slice(4),ctx) : item.url;
    ctx.baseUrl = url;
    ctx.result = respond(url);
    const rule = source.ruleExplore.bookList;
    const rows = vm.runInContext(rule.slice(4,rule.indexOf('</js>')),ctx);
    return JSON.parse(typeof rows === 'string' ? rows : JSON.stringify({data: rows})).data;
  }
  return {open, items, batches, multiCalls, historyBatchCalls, registers};
}

for (const source of sources) {
  const label = source.bookSourceUrl.split('#')[1];
  test(label+': fqListJson handles empty strings and preserves 19-digit book_id precision', () => {
    const ctx = vm.createContext({});
    const start = source.jsLib.indexOf('function getHistory(');
    const end = source.jsLib.indexOf('function getShelfId ', start);
    vm.runInContext(source.jsLib.slice(start, end), ctx);
    assert.equal(vm.runInContext("fqListJson('')", ctx), null);
    assert.equal(vm.runInContext("fqListJson('   ')", ctx), null);
    const parsed = vm.runInContext('fqListJson(\'{"book_id":7630409350938364953}\')', ctx);
    assert.equal(parsed.book_id, '7630409350938364953');
  });
  test(label+': empty history and shelf never issue a detail request', () => {
    for (const title of ['阅读历史','我的书架']) {
      const r = reader(source,{loggedIn:false});
      assert.ok(r.items.some(o=>/登录/.test(o.title) && o.action));
      assert.deepEqual(r.open(title), []);
      assert.deepEqual(r.batches, []);
      assert.deepEqual(r.multiCalls, []);
    }
  });
  test(label+': shelf paginates via batch multidetail, preserves order, exact IDs, and merges metadata', () => {
    const ids = Array.from({length:101}, (_,i) => String(7123456789000000000n+BigInt(i)));
    const shelf = {
      book_shelf_info_all: [],
      book_shelf_info: [
        ...ids.map((book_id_str, i) => ({book_id_str, book_id: 1, tags: i === 0 ? '都市,穿越' : ''})),
        {book_id_str: '9999999999999999999', is_delete: true},
      ],
    };
    const r = reader(source,{shelf});
    const p1 = r.open('我的书架', 1);
    const p2 = r.open('我的书架', 2);
    const p3 = r.open('我的书架', 3);
    const p4 = r.open('我的书架', 4);
    assert.deepEqual([...p1, ...p2, ...p3].map(row => row.book_id), ids);
    assert.deepEqual([p1.length, p2.length, p3.length, p4.length], [50, 50, 1, 0]);
    assert.equal(p1[0].tags, '都市,穿越');
    assert.equal(p1[0].last_publish_time, '1796433721');
    assert.deepEqual(r.multiCalls.map(c => c.ids.length), [50, 50, 1]);
    assert.deepEqual(r.batches, []);
  });
  test(label+': grouped shelf supports slashes and keeps other groups out', () => {
    const shelf = {book_shelf_info_all: [{book_id:'11',group_name:'A / B'},{book_id:'12'}]};
    const r = reader(source,{shelf});
    assert.deepEqual(r.open('A / B').map(row => row.book_id), ['11']);
  });
  test(label+': empty shelf response retries device registration once before throwing', () => {
    const r = reader(source,{shelf: ''});
    assert.throws(() => r.open('我的书架'), /书架获取失败/);
    assert.equal(r.registers.length >= 1, true);

    const rRecover = reader(source, {
      shelfResponses: [{book_shelf_info_all: [{book_id: '11'}]}, '', {book_shelf_info_all: [{book_id: '11'}]}],
    });
    assert.deepEqual(rRecover.open('我的书架').map(row => row.book_id), ['11']);
    assert.equal(rRecover.registers.length, 1);
  });
  test(label+': falls back to detail/v with device refresh when multidetail misses IDs, and keeps row title as last resort', () => {
    const shelf = {
      book_shelf_info_all: [
        {book_id: '11', book_name: 'Primary Hit'},
        {book_id: '12', book_name: 'Detail Fallback'},
        {book_id: '13', book_name: 'Row Title Only'},
      ],
    };
    const r = reader(source, {
      shelf,
      multiDetail: () => JSON.stringify({code: 0, data: {detail_list: [{book_id: '11', book_name: 'Book 11'}]}}),
      detailRespond: (path, regCount) => {
        if (regCount === 0) return '';
        if (path.includes('book_id=12')) return JSON.stringify({code: 0, data: {book_id: '12', book_name: 'Recovered 12'}});
        return '';
      },
    });
    const books = r.open('我的书架', 1);
    assert.deepEqual(books.map(b => [b.book_id, b.book_name]), [
      ['11', 'Book 11'],
      ['12', 'Recovered 12'],
      ['13', 'Row Title Only'],
    ]);
    assert.equal(r.registers.length, 1);
  });
  test(label+': history fetches categories in parallel, filters deleted items, sorts unique books, and caches rows across pages', () => {
    const extraIds = Array.from({length: 51}, (_, i) => ({
      book_id_str: String(7200000000000000000n + BigInt(i)),
      read_timestamp_ms: 1000 - i,
    }));
    const history = [{code:0,data:{}}, {code:0,data:{data_list:[
      {book_id:'11',read_timestamp_ms:2},{book_id_str:'12',read_timestamp_ms:3},{book_id_str:'99',read_timestamp_ms:9999,is_delete:true}]}},
      {code:0,data:{data_list:null}},{code:0,data:{data_list:[
        {book_id_str:'11',read_timestamp_ms:5}, ...extraIds, null, {}]}}];
    const r = reader(source,{history});
    const p1 = r.open('阅读历史', 1);
    const p2 = r.open('阅读历史', 2);
    const p3 = r.open('阅读历史', 3);
    assert.equal(p1.length, 50);
    assert.equal(p2.length, 3);
    assert.equal(p3.length, 0);
    assert.deepEqual(p2.map(row => row.book_id), [extraIds[50].book_id_str, '11', '12']);
    assert.equal(r.historyBatchCalls.length, 1);
  });
  test(label+': ruleExplore.kind trims leading comma when multidetail omits gender', () => {
    const sample = {creation_status: '1', tags: '都市种田,穿越', genre: '0'};
    const getString = expr => {
      const map = {
        '$.gender': '',
        '$.creation_status||$.post_type': sample.creation_status,
        '$.score': '',
        '$.category_schema': '',
        '$..category_schema': '',
        '$.tags||$.category': sample.tags,
        '$.isbn': '',
        '$..genre': sample.genre,
        '$..use_video_model': '',
        '$..post_type': '',
        '$..use_video_model||$..post_type||$..genre': sample.genre,
      };
      return map[expr] ?? '';
    };
    const ctx = vm.createContext({java: {getString}});
    const kindRule = source.ruleExplore.kind;
    let out;
    if (kindRule.startsWith('<js>')) {
      out = vm.runInContext(kindRule.slice(4, kindRule.indexOf('</js>')), ctx);
    } else {
      const jsPart = kindRule.slice(kindRule.indexOf('@js:') + 4);
      ctx.result = '男生女生\n连载1完结\n分\n都市种田,穿越'.replace(/连载0|连载-1|连载13|1完结|\n0?分/g, '');
      out = vm.runInContext(jsPart, ctx);
    }
    assert.equal(out.replace(/\n+/g, ','), '连载,都市种田,穿越');
  });
}

