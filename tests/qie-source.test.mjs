import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'conf/storage/book_sources');
const source = fs.readdirSync(directory).filter(name => name.endsWith('.json'))
  .flatMap(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')))
  .find(item => item.bookSourceUrl === 'https://bookshelf.html5.qq.com');

function runJsRule(rule, {result = '', baseUrl = '', book = {}, ajaxMap = {}} = {}) {
  assert.ok(source, 'Penguin Reading source should exist in collection');
  const script = String(rule).replace(/^@js:\s*/i, '');
  const ajaxCalls = [];
  const context = vm.createContext({
    result,
    baseUrl,
    book,
    java: {
      ajax(url) {
        const key = String(url);
        ajaxCalls.push(key);
        if (typeof ajaxMap === 'function') return ajaxMap(key);
        return ajaxMap[key] ?? '';
      },
      timeFormat(ms) {
        const d = new Date(ms);
        const pad = n => String(n).padStart(2, '0');
        return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
      },
    },
  });
  return {value: vm.runInContext(script, context), ajaxCalls};
}

test('search bookUrl targets book.qq.com detail API and header uses canonical User-Agent', () => {
  assert.equal(source.ruleSearch.bookUrl, 'https://book.qq.com/api/book/detail?bid={{$.bid}}');
  const headers = JSON.parse(source.header);
  assert.ok(headers['User-Agent']);
  assert.equal(headers['user-agent'], undefined);
  assert.equal(headers.Referer, 'https://bookshelf.html5.qq.com/qbread');
});

test('ruleBookInfo normalizes book.qq.com detail and recovers legacy bookshelf HTTP 500 error', () => {
  const qqDetail = JSON.stringify({
    code: 0,
    data: {
      bid: 61681394,
      title: '每日情报：从表白熟女房东开始！',
      author: '半夜三更兽',
      intro: '测试简介',
      totalWords: 162665,
      finished: 0,
      totalChapters: 52,
      category2Name: '都市',
      category3Name: '都市生活',
      score: '8.8',
      updateTime: '2026-12-15 22:48:26',
      copyrightInfo: '创世中文网',
      cover: '',
    },
  });

  const direct = runJsRule(source.ruleBookInfo.init, {
    result: qqDetail,
    baseUrl: 'https://book.qq.com/api/book/detail?bid=61681394',
  });
  const parsed = JSON.parse(direct.value);
  assert.equal(parsed.resourceName, '每日情报：从表白熟女房东开始！');
  assert.equal(parsed.author, '半夜三更兽');
  assert.equal(parsed.picurl, 'https://wfqqreader-1252317822.image.myqcloud.com/cover/394/61681394/b_61681394.jpg');
  assert.equal(parsed.tocUrl, 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1161681394&bid=61681394');
  assert.ok(!parsed.intro.includes('<p>'));
  assert.equal(direct.ajaxCalls.length, 0);

  const legacyErr = JSON.stringify({
    ret: -99,
    code: -99,
    message: "Unknow taf error, Cannot destructure property 'serial_id' of 'chapterInfos[0]' as it is undefined.",
  });
  const recovered = runJsRule(source.ruleBookInfo.init, {
    result: legacyErr,
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/novel/intro-info?bookid=1161681394',
    ajaxMap: {'https://book.qq.com/api/book/detail?bid=61681394': qqDetail},
  });
  const recParsed = JSON.parse(recovered.value);
  assert.equal(recParsed.resourceName, '每日情报：从表白熟女房东开始！');
  assert.equal(recParsed.tocUrl, 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1161681394&bid=61681394');
  assert.deepEqual(recovered.ajaxCalls, ['https://book.qq.com/api/book/detail?bid=61681394']);
});

test('ruleToc falls back to book.qq.com chapters when bookshelf all-chapter returns empty rows', () => {
  const emptyQb = JSON.stringify({ret: 0, rows: [], bookId: '1161681394'});
  const qqChapters = JSON.stringify({
    code: 0,
    data: [
      {cid: 1, chapterName: '第1章 寄宿美艳俏阿姨？', free: 1, publishTime: '2026-11-08 23:59:17'},
      {cid: 21, chapterName: '第21章 一不做，二不休。', free: 0, publishTime: '2026-11-18 03:32:41'},
    ],
  });

  const {value, ajaxCalls} = runJsRule(source.ruleToc.chapterList, {
    result: emptyQb,
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1161681394&bid=61681394',
    ajaxMap: {'https://book.qq.com/api/book/detail/chapters?bid=61681394': qqChapters},
  });
  assert.equal(value.length, 2);
  assert.equal(value[0].serialName, '第1章 寄宿美艳俏阿姨？');
  assert.equal(value[0].chapterUrl, 'https://book.qq.com/api/book/read?bid=61681394&cid=1');
  assert.equal(value[0].isVip, false);
  assert.equal(value[1].isVip, true);
  assert.deepEqual(ajaxCalls, ['https://book.qq.com/api/book/detail/chapters?bid=61681394']);

  // Also recovers when legacy cached tocUrl had empty bookId= but book.bookUrl carries bookid=1161681394
  const healed = runJsRule(source.ruleToc.chapterList, {
    result: '{"ret":422,"code":422,"message":"Validation Failed"}',
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=',
    book: {bookUrl: 'https://bookshelf.html5.qq.com/qbread/api/novel/intro-info?bookid=1161681394'},
    ajaxMap: {
      'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1161681394': emptyQb,
      'https://book.qq.com/api/book/detail/chapters?bid=61681394': qqChapters,
    },
  });
  assert.equal(healed.value.length, 2);
  assert.deepEqual(healed.ajaxCalls, [
    'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1161681394',
    'https://book.qq.com/api/book/detail/chapters?bid=61681394',
  ]);

  // Empty bookId= on non-11 explore book retries all-chapter with recovered qbId
  const healedNon11 = runJsRule(source.ruleToc.chapterList, {
    result: '{"ret":422,"code":422,"message":"Validation Failed"}',
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=',
    book: {bookUrl: 'https://bookshelf.html5.qq.com/qbread/api/novel/intro-info?bookid=2101712344'},
    ajaxMap: {
      'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=2101712344': JSON.stringify({
        ret: 0,
        bookId: '2101712344',
        rows: [{serialID: 1, serialName: '第1章', isFree: true}],
      }),
    },
  });
  assert.equal(healedNon11.value.length, 1);
  assert.equal(healedNon11.value[0].chapterUrl, 'https://book.qq.com/api/book/read?bid=0&cid=1&qbid=2101712344&seq=1');
});

test('ruleToc chapter URLs survive WHATWG new URL normalization and classify numeric isFree:0 as VIP', () => {
  const qbRows = JSON.stringify({
    ret: 0,
    bookId: '1100479232',
    rows: [
      {serialID: 1, serialName: '第1章 神奇的任务', isFree: true},
      {serialID: 500, serialName: '第500章 测试', isFree: 0},
    ],
  });
  const {value} = runJsRule(source.ruleToc.chapterList, {
    result: qbRows,
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=1100479232&bid=479232',
  });
  assert.equal(value.length, 2);
  assert.equal(value[0].isVip, false);
  assert.equal(value[1].isVip, true);
  for (const ch of value) {
    assert.equal(new URL(ch.chapterUrl).href, ch.chapterUrl);
    assert.ok(!ch.chapterUrl.includes(',{'));
  }
  assert.equal(value[1].chapterUrl, 'https://book.qq.com/api/book/read?bid=479232&cid=500&qbid=1100479232&seq=500');

  // Non-11 explore book uses bid=0 with qbid preserved
  const non11 = runJsRule(source.ruleToc.chapterList, {
    result: JSON.stringify({ret: 0, bookId: '2101712344', rows: [{serialID: 1, serialName: '第1章', isFree: true}]}),
    baseUrl: 'https://bookshelf.html5.qq.com/qbread/api/book/all-chapter?bookId=2101712344',
  });
  assert.equal(non11.value[0].chapterUrl, 'https://book.qq.com/api/book/read?bid=0&cid=1&qbid=2101712344&seq=1');
});

test('ruleContent returns book.qq.com plaintext directly, unlocks ad-read VIP via ads-read, and guards encrypted chapters', () => {
  // 1. Free chapter on book.qq.com: zero extra requests
  const freeRes = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({code: 0, data: {authStatus: 1, encrypt: false, fontEncrypt: false, content: '第一段\r\n第二段'}}),
    baseUrl: 'https://book.qq.com/api/book/read?bid=61681394&cid=1',
  });
  assert.equal(freeRes.value, '第一段\n第二段');
  assert.equal(freeRes.ajaxCalls.length, 0);

  // 2. Ad-read unlocked VIP chapter (e.g. 校花的贴身高手 ch500): book.qq.com preview upgraded by ads-read
  const fullAds = '完整广告解锁正文内容'.repeat(40);
  const unlockedRes = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({code: 0, data: {authStatus: 0, encrypt: false, fontEncrypt: false, content: '短试读...'}}),
    baseUrl: 'https://book.qq.com/api/book/read?bid=479232&cid=500&qbid=1100479232&seq=500',
    ajaxMap: url => {
      assert.ok(url.startsWith('https://novel.html5.qq.com/be-api/content/ads-read,{'));
      const opts = JSON.parse(url.slice(url.indexOf(',{') + 1));
      assert.equal(opts.method, 'POST');
      assert.equal(opts.body.ContentAnchorBatch[0].BookID, '1100479232');
      assert.deepEqual(opts.body.ContentAnchorBatch[0].ChapterSeqNo, [500]);
      return JSON.stringify({ret: 0, data: {Content: [{Content: [fullAds]}]}});
    },
  });
  assert.equal(unlockedRes.value, fullAds);
  assert.equal(unlockedRes.ajaxCalls.length, 1);

  // 3. Non-11 bookshelf book (bid=0 error on book.qq.com -> ads-read returns full text)
  const non11Res = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({code: -1, data: null, msg: '服务器出错了'}),
    baseUrl: 'https://book.qq.com/api/book/read?bid=0&cid=1&qbid=2101712344&seq=1',
    ajaxMap: () => JSON.stringify({ret: 0, data: {Content: [{Content: ['清康熙元年正文']}]}}),
  });
  assert.equal(non11Res.value, '清康熙元年正文');

  // 4. Font-encrypted chapter does not leak raw base64 ciphertext
  const encRes = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({code: 0, data: {authStatus: 1, encrypt: true, fontEncrypt: true, content: 'r3PRNcEIIVqbhcCRN5l9+9AJwJOQ=='}}),
    baseUrl: 'https://book.qq.com/api/book/read?bid=61681394&cid=52',
  });
  assert.ok(!encRes.value.includes('r3PRNcEIIV'));
  assert.ok(encRes.value.includes('动态字体加密'));

  // 5. Legacy bookshelf ads-read,{...} bookmark failing with HTTP 500 falls back to book.qq.com/api/book/read
  const legacyAdsUrl = 'https://novel.html5.qq.com/be-api/content/ads-read,{"method":"POST","body":{"Scene":"chapter","ContentAnchorBatch":[{"BookID":"1161681394","ChapterSeqNo":[1]}]}}';
  const legacyBookmarkRes = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({ret: 500, errMsg: 'invoke downstream server fail'}),
    baseUrl: legacyAdsUrl,
    ajaxMap: {
      'https://book.qq.com/api/book/read?bid=61681394&cid=1': JSON.stringify({
        code: 0,
        data: {authStatus: 1, encrypt: false, fontEncrypt: false, content: '旧书签回退正文'},
      }),
    },
  });
  assert.equal(legacyBookmarkRes.value, '旧书签回退正文');

  // 6. Malformed ads-read payload with null element in Content array does not throw
  const nullContentRes = runJsRule(source.ruleContent.content, {
    result: JSON.stringify({ret: 0, data: {Content: [null]}}),
    baseUrl: 'https://book.qq.com/api/book/read?bid=61681394&cid=1',
  });
  assert.equal(nullContentRes.value, '');
});
