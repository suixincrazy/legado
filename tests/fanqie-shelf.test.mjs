import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../conf/storage/book_sources/', import.meta.url);
const sources = fs.readdirSync(dir).filter(n => n.endsWith('.json'))
  .flatMap(n => JSON.parse(fs.readFileSync(new URL(n, dir), 'utf8')))
  .filter(s => /#mgz0326(-legacy)?$/.test(s.bookSourceUrl));
assert.equal(sources.length, 2);

function reader(source, {shelf = {}, history = [], loggedIn = true} = {}) {
  const state = new Map(), batches = [];
  const ctx = vm.createContext({});
  const lib = source.jsLib;
  vm.runInContext(lib.slice(lib.indexOf('function getHistory('), lib.indexOf('function getShelfId ')), ctx);
  const respond = path => {
    if (path.includes('/bookshelf/list/')) return shelf === '' ? '' : JSON.stringify({code: 0, data: shelf});
    if (path.includes('/read_history/list/')) {
      const type = Number(/book_type=(\d+)/.exec(path)[1]);
      return JSON.stringify(history[type] ?? {code: 0, data: {}});
    }
    throw new Error('No such discovery page: '+path);
  };
  const details = path => {
    const book_id = /book_id=([\d]+)/.exec(path)[1];
    return JSON.stringify({code: 0, data: {book_id, book_name: 'Book '+book_id}});
  };
  Object.assign(ctx, {
    source: {loginUrl: '', getKey: () => 'fixture'}, ck: loggedIn ? 'fixture' : '',
    cache: {get: () => '', delete() {}, put() {}}, Get: () => 3, Map: () => '',
    java: {put: (k,v) => state.set(k,v), get: k => state.get(k) ?? '',
      log() {}, toast() {}, md5Encode16: () => 'label',
      ajax(path) {
        if (path.includes('/detail/v/')) return details(path);
        if (path.includes('/new_category/')) throw Error('category offline');
        return respond(path);
      },
      ajaxAll: paths => {
        batches.push(paths);
        return paths.map(path => ({body: () => details(path)}));
      }},
    xGod(type, path, query) {
      const url = 'https://fixture.test'+path+query;
      if (type === 'okAPI') return JSON.parse(respond(url));
      return url;
    },
    page: 1,
  });
  const items = JSON.parse(vm.runInContext(source.exploreUrl.slice(4), ctx));
  function open(title) {
    const item = items.find(o => o.title === title);
    assert.ok(item, 'missing '+title);
    const url = item.url.startsWith('@js:') ? vm.runInContext(item.url.slice(4),ctx) : item.url;
    ctx.baseUrl = url;
    ctx.result = respond(url);
    const rule = source.ruleExplore.bookList;
    const rows = vm.runInContext(rule.slice(4,rule.indexOf('</js>')),ctx);
    return JSON.parse(typeof rows === 'string' ? rows : JSON.stringify({data: rows})).data;
  }
  return {open, items, batches};
}

for (const source of sources) {
  const label = source.bookSourceUrl.split('#')[1];
  test(label+': empty JSON response is handled without a parser exception', () => {
    const ctx = vm.createContext({});
    const start = source.jsLib.indexOf('function getHistory(');
    const end = source.jsLib.indexOf('function getShelfId ', start);
    vm.runInContext(source.jsLib.slice(start, end), ctx);
    assert.equal(vm.runInContext("fqListJson('')", ctx), null);
    assert.equal(vm.runInContext("fqListJson('   ')", ctx), null);
  });
  test(label+': empty history and shelf never issue a detail request', () => {
    for (const title of ['阅读历史','我的书架']) {
      const r = reader(source,{loggedIn:false});
      assert.ok(r.items.some(o=>/登录/.test(o.title) && o.action));
      assert.deepEqual(r.open(title), []);
      assert.deepEqual(r.batches, []);
    }
  });
  test(label+': shelf uses a real list request, preserves order and exact IDs across batches', () => {
    const ids = Array.from({length:101}, (_,i) => String(7123456789000000000n+BigInt(i)));
    const shelf = {book_shelf_info_all: [],book_shelf_info: ids.map(book_id_str=>({book_id_str,book_id:1}))};
    const r = reader(source,{shelf});
    assert.deepEqual(r.open('我的书架').map(row => row.book_id), ids);
    assert.deepEqual(r.batches.map(b=>b.length), [20,20,20,20,20,1]);
  });
  test(label+': grouped shelf supports slashes and keeps other groups out', () => {
    const shelf = {book_shelf_info_all: [{book_id:'11',group_name:'A / B'},{book_id:'12'}]};
    const r = reader(source,{shelf});
    assert.deepEqual(r.open('A / B').map(row => row.book_id), ['11']);
  });
  test(label+': empty shelf response reports a source error instead of Empty JSON', () => {
    const r = reader(source,{shelf: ''});
    assert.throws(() => r.open('我的书架'), /书架获取失败/);
  });
  test(label+': history merges partial categories and sorts unique books by last read', () => {
    const history = [{code:0,data:{}}, {code:0,data:{data_list:[
      {book_id:'11',read_timestamp_ms:2},{book_id_str:'12',read_timestamp_ms:3}]}},
      {code:0,data:{data_list:null}},{code:0,data:{data_list:[
        {book_id_str:'11',read_timestamp_ms:5},null,{}]}}];
    assert.deepEqual(reader(source,{history}).open('阅读历史').map(row => row.book_id), ['11','12']);
  });
}

