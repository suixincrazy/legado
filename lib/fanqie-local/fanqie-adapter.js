// Local reader adapter; no signing service is called.
if (typeof FQLocal !== 'undefined' && typeof FQLocal.setModPow === 'function') {
    (function() {
        var ready = false;
        if (typeof Packages !== 'undefined' && Packages.java && Packages.java.math && Packages.java.math.BigInteger) {
            try {
                var BI = Packages.java.math.BigInteger;
                var probeMod = 'ffffffffffffffff';
                while (probeMod.length < 384) probeMod += probeMod;
                probeMod = probeMod.slice(0, 384);
                if (String(new BI('2', 16).modPow(new BI('2', 16), new BI(probeMod, 16)).toString(16)) === '4') {
                    FQLocal.setModPow(function(base, exp, mod) {
                        var resHex = String(new BI(FQLocal.hex(base) || '0', 16).modPow(new BI(FQLocal.hex(exp) || '0', 16), new BI(FQLocal.hex(mod), 16)).toString(16));
                        if (resHex.length % 2) resHex = '0' + resHex;
                        return FQLocal.unhex(resHex);
                    });
                    ready = true;
                }
            } catch (e) {}
        }
        if (!ready && typeof BigInt === 'function') {
            try {
                var Z = BigInt(0), O = BigInt(1);
                if (BigInt('0x4') === BigInt(4)) {
                    FQLocal.setModPow(function(base, exp, mod) {
                        var m = BigInt('0x' + (FQLocal.hex(mod) || '0'));
                        var b = BigInt('0x' + (FQLocal.hex(base) || '0')) % m;
                        var e = BigInt('0x' + (FQLocal.hex(exp) || '0'));
                        var r = O % m;
                        while (e > Z) {
                            if (e & O) r = (r * b) % m;
                            e >>= O;
                            if (e > Z) b = (b * b) % m;
                        }
                        var resHex = r.toString(16);
                        if (resHex.length % 2) resHex = '0' + resHex;
                        return FQLocal.unhex(resHex);
                    });
                }
            } catch (e) {}
        }
    })();
}
function fqBytes(data) {
    var out = []; for (var i = 0; i < data.length; i++) out.push(Number(data[i]) & 255); return out;
}
function fqNative(data) { return Packages.android.util.Base64.decode(FQLocal.b64(data), 0); }
function fqGzip(text) { return fqBytes(Packages.cn.hutool.core.util.ZipUtil.gzip(String(text), 'UTF-8')); }
function fqText(data) { return FQLocal.words(data).toString(CryptoJS.enc.Utf8); }
function fqInflate(data) {
    return data[0] === 31 && data[1] === 139
        ? String(Packages.cn.hutool.core.util.ZipUtil.unGzip(fqNative(data), 'UTF-8')) : fqText(data);
}
function fqHttp(runtime, url, headers, body, allowEmpty, outHeaders) {
    var O = Packages.okhttp3, builder = new O.Request.Builder().url(String(url));
    if (body !== undefined && body !== null) {
        var media = headers['Content-Type'] || headers['content-type'] || 'application/octet-stream';
        builder.post(O.RequestBody.create(fqNative(body), O.MediaType.parse(media)));
    }
    for (var k in headers) if (k.toLowerCase() !== 'accept-encoding' && k.toLowerCase() !== 'content-length') builder.addHeader(String(k), String(headers[k]));
    builder.addHeader('Accept-Encoding', 'identity');
    var response = new O.OkHttpClient().newCall(builder.build()).execute();
    try {
        if (outHeaders) {
            var hy = response.header ? response.header('y') : '';
            var hc = response.header ? response.header('c') : '';
            outHeaders.y = hy == null ? '' : String(hy);
            outHeaders.c = hc == null ? '' : String(hc);
        }
        var text = String(response.body().string());
        if (allowEmpty && response.code() === 200 && !text.trim()) return undefined;
        if (!response.isSuccessful() || !text.trim()) throw new Error('番茄请求失败：HTTP ' + response.code() + (text.trim() ? '' : '（空响应）'));
        return JSON.parse(text);
    } finally { response.close(); }
}
function fqQuery(values) {
    return Object.keys(values).map(function(k) { return encodeURIComponent(k) + '=' + encodeURIComponent(String(values[k])); }).join('&');
}
function fqUuid() {
    var h = FQLocal.hex(FQLocal.random(16)); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20);
}
function fqLocalRegister(type) {
    var runtime = this, saved = JSON.parse(String(runtime.source.getVariable() || '{}'));
    var d = {device_brand: 'Xiaomi', device_model: 'MI 8', os_api: 29, os_version: '10', rom_version: 'QKQ1.190828.002', version: '73264', version_str: '7.3.2.64', aid: '1967', channel: 'alone_test_64', app_name: 'novelapp', package: 'com.dragon.read', dpi: 480, resolution: '1080*2248', openudid: FQLocal.hex(FQLocal.random(8)), cdid: fqUuid(), clientudid: fqUuid()};
    if (type === 'TOU') { d.version = '180006'; d.version_str = '18.0.0'; d.aid = '13'; d.channel = 'vivo_13_64'; d.app_name = 'news_article'; d.package = 'com.ss.android.article.news'; }
    var now = Date.now(), header = {
        display_name: '番茄免费小说', update_version_code: 73264, manifest_version_code: 73264,
        app_version_minor: d.version_str, aid: 1967, channel: d.channel, package: d.package,
        app_version: d.version_str, version_code: 73264, sdk_version: '3.7.0-rc.33-fanqie-xiaoshuo', sdk_target_version: 29,
        git_hash: '9c7347c', os: 'Android', os_version: d.os_version, os_api: d.os_api,
        device_model: d.device_model, device_brand: d.device_brand, device_manufacturer: d.device_brand,
        cpu_abi: 'arm64-v8a', release_build: '33ea6c7', density_dpi: d.dpi, display_density: 'mdpi', resolution: '2248x1080',
        language: 'zh', timezone: 8, access: 'wifi', not_request_sender: 0, carrier: '', mcc_mnc: '46000',
        rom: d.rom_version, rom_version: d.rom_version, cdid: d.cdid, sig_hash: 'a4a27c2633195374c15651ffc3c4a497',
        device_id: FQLocal.hex(FQLocal.random(8)), openudid: d.openudid, clientudid: d.clientudid, ipv6_list: [], region: 'CN', tz_name: 'Asia/Shanghai', tz_offset: 28800,
        sim_region: 'cn', sim_serial_number: [], oaid: {req_id: fqUuid(), hw_id_version_code: '0', take_ms: '11', is_track_limited: 'false', query_times: '1', id: FQLocal.hex(FQLocal.random(8)), time: String(now)}, oaid_may_support: true, req_id: fqUuid(), device_platform: 'android',
        custom: {account_region_src: 'fallback', host_bit: 64, account_region: 'cn', dragon_device_type: 'phone'},
        pre_installed_channel: '', apk_first_install_time: now, is_system_app: 0, sdk_flavor: 'china', guest_mode: 0
    };
    header.aid = Number(d.aid); header.version_code = header.update_version_code = header.manifest_version_code = Number(d.version);
    var payload = FQLocal.ttEncrypt(fqGzip(JSON.stringify({magic_tag: 'ss_app_log', header: header, _gen_time: now})));
    var registrationHeaders = {'Content-Type': 'application/octet-stream;tt-data=a', 'User-Agent': 'com.dragon.read/73264 (Linux; U; Android 10; zh_CN; MI 8; Build/QKQ1.190828.002; Cronet/TTNetVersion:8d40f833)', 'x-ss-stub': CryptoJS.MD5(FQLocal.words(payload)).toString().toUpperCase(), 'log-encode-type': 'gzip', 'x-ss-req-ticket': String(now), 'x-vc-bdturing-sdk-version': '4.0.3.cn', 'sdk-version': '2', 'passport-sdk-version': '5051452', 'x-ss-dp': '1967'};
    registrationHeaders['x-ss-dp'] = d.aid;
    registrationHeaders['User-Agent'] = d.package + '/' + d.version + ' (Linux; U; Android 10; zh_CN; MI 8; Build/QKQ1.190828.002; Cronet/TTNetVersion:8d40f833)';
    var r = fqHttp(runtime, 'https://log5-applog.fqnovel.com/service/2/device_register/?tt_data=a&cronet_version=8d40f833_2026-03-03&ttnet_version=4.2.243.31-douyin&use_store_region_cookie=1', registrationHeaders, payload);
    d.device_id = String(r.device_id_str || ''); d.iid = String(r.install_id_str || '');
    if (!d.device_id || d.device_id === '0' || !d.iid || d.iid === '0') throw new Error('番茄本地设备注册失败');
    d.device_token = String(r.device_token || ''); d.klink_egdi = String(r.klink_egdi || ''); d.time = now; d.localAlgorithm = 1;
    saved[type || 'API'] = d; runtime.source.setVariable(JSON.stringify(saved));
    return true;
}
function fqLocalKey(refresh) {
    var runtime = this, saved = JSON.parse(String(runtime.source.getVariable() || '{}')), d = saved.API;
    if (!d || !d.device_id) { fqLocalRegister.call(runtime, 'API'); saved = JSON.parse(String(runtime.source.getVariable())); d = saved.API; }
    if (d.secret_key && !refresh) return d.secret_key;
    var q = fqQuery({aid: '1967', app_name: 'novelapp', channel: '0', device_id: d.device_id, device_platform: 'android', iid: d.iid, os_version: '0', version_code: '6.1.5.32', version_name: '6.1.5.32'});
    var body = fqGzip(JSON.stringify({content: FQLocal.registerKeyBody(d.device_id)})), headers = FQLocal.headers(q, body);
    headers['Content-Type'] = 'application/json; charset=utf-8'; headers['Content-Encoding'] = 'gzip'; headers['User-Agent'] = 'com.dragon.read';
    var r = fqHttp(runtime, 'https://reading.snssdk.com/reading/crypt/registerkey?' + q, headers, body);
    if (!r.data || !r.data.key) throw new Error('番茄正文密钥注册失败：' + String(r.code || r.message || '无密钥'));
    d.secret_key = FQLocal.hex(FQLocal.decryptKey(r.data.key));
    if (d.secret_key.length !== 32) throw new Error('番茄正文密钥长度无效');
    runtime.source.setVariable(JSON.stringify(saved)); return d.secret_key;
}
function fqLocalSign(type, path, params, body, ck, hd) {
    var runtime = this, typeName = String(type).replace(/ok|bd|\d+/g, ''), saved = JSON.parse(String(runtime.source.getVariable() || '{}')), d = saved[typeName];
    if (!d || !d.device_id || !d.iid || !d.localAlgorithm || Date.now() - Number(d.time || 0) > 30 * 86400000) { fqLocalRegister.call(runtime, typeName); saved = JSON.parse(String(runtime.source.getVariable())); d = saved[typeName]; }
    var code = String(type).match(/\d+/), version = code ? code[0] : String(d.version || '73264');
    var host = typeName === 'TOU' ? 'https://api-sinfonlinec.fanqiesdk.com' : 'https://reading.snssdk.com';
    var url = (/^https?:/.test(path) ? '' : host) + path + (params || '');
    var extras = {iid: d.iid, device_id: d.device_id, ac: 'wifi', channel: d.channel || 'alone_test_64', aid: typeName === 'TOU' ? '13' : '1967', app_name: d.app_name || 'novelapp', version_code: version, version_name: code ? version[0] + '.' + version[1] + '.' + version[2] + '.' + version.slice(3) : (d.version_str || '7.3.2.64'), device_platform: 'android', os: 'android', ssmix: 'a', device_type: d.device_model || 'MI 8', device_brand: d.device_brand || 'Xiaomi', language: 'zh', os_api: d.os_api || 29, os_version: d.os_version || '10', manifest_version_code: version, resolution: d.resolution || '1080*2248', dpi: d.dpi || 480, update_version_code: version, _rticket: Date.now(), appTheme: 'light', cpu_support64: true, host_abi: 'arm64-v8a', need_personal_recommend: 1, dragon_device_type: 'phone', cdid: d.cdid || ''};
    var existing = url.indexOf('?') < 0 ? '' : url.slice(url.indexOf('?') + 1);
    existing.split('&').forEach(function(pair) { delete extras[pair.split('=')[0]]; });
    url += (url.indexOf('?') < 0 ? '?' : /[?&]$/.test(url) ? '' : '&') + fqQuery(extras);
    var rawBody = body == null ? null : typeof body === 'string' ? FQLocal.utf8(body) : fqBytes(body);
    var headers = FQLocal.headers(url.slice(url.indexOf('?') + 1), rawBody);
    headers['User-Agent'] = 'com.dragon.read/' + version + ' (Linux; U; Android 10; zh_CN; MI 8; Build/QKQ1.190828.002; Cronet/TTNetVersion:8d40f833)';
    headers.Accept = 'application/json'; headers['accept-encoding'] = 'identity';
    if (ck) headers.Cookie = String(ck);
    if (hd) for (var k in hd) headers[k] = hd[k];
    if (rawBody) { headers['Content-Type'] = 'application/json; charset=utf-8'; if (rawBody[0] === 31 && rawBody[1] === 139) headers['Content-Encoding'] = 'gzip'; }
    if (/ok/.test(type)) return fqHttp(runtime, url, headers, rawBody);
    var options = {headers: headers, method: rawBody ? 'POST' : 'GET'};
    if (rawBody) options.body = typeof body === 'string' ? body : FQLocal.b64(rawBody);
    return url + ',' + JSON.stringify(options);
}
function fqChapterRequest(runtime, deviceId, itemId, batch) {
    var params = {aid: '1967', app_name: 'novelapp', channel: '0', device_platform: 'android', device_id: deviceId, device_type: 'MI 8'};
    if (!batch) params.item_id = itemId;
    params.os_version = '10';
    params.version_code = '66.9';
    if (batch) {
        params.book_id = '0';
        params.item_ids = itemId;
        params.novel_text_type = '1';
        params.req_type = '1';
    }
    var url = batch ? 'https://api5-normal-sinfonlineb.fqnovel.com/reading/reader/batch_full/v' : 'https://reading.snssdk.com/reading/reader/full/v/';
    var q = fqQuery(params), headers = FQLocal.headers(q, null);
    headers['User-Agent'] = 'com.dragon.read';
    return fqHttp(runtime, url + '?' + q, headers, null, !batch);
}
function fqPublicChapter(runtime, itemId) {
    if (!/^\d+$/.test(itemId)) throw new Error('番茄章节编号无效');
    var html = String(runtime.java.ajax('https://fanqienovel.com/reader/' + itemId));
    var match = /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;\s*\}/.exec(html);
    if (!match) throw new Error('番茄官网未返回章节数据');
    var chapter = JSON.parse(match[1]).reader.chapterData;
    if (!chapter || chapter.itemId !== String(itemId)) throw new Error('番茄官网章节编号不匹配');
    if (chapter.needPay !== 0 || chapter.isChapterLock !== false) throw new Error('番茄官网未公开完整章节');
    var content = String(chapter.content || ''), text = content.replace(/<[^>]*>/g, '');
    if (!text.trim() || text.length !== Number(chapter.chapterWordNumber)) throw new Error('番茄官网正文不完整');
    if (!/[\ue000-\uf8ff]/.test(content)) return content;
    if (html.indexOf('dc027189e0ba4cd.woff2') < 0) throw new Error('番茄官网正文字体已变化');
    // Public reader font, starting at U+E3E8. Spaces mark unused code points.
    var glyphs =
        'D在主特家军然表场4要只v和 6别还g现儿岁  此象月3出战工相o男直失世F都平文什VO将真T那当 会立些u是十张学气大' +
        '爱两命全后东性通被1它乐接而感车山公了常以何可话先pi叫轻M士w着变尔快l个说少色里安花远7难师放t报认面道S 克地度I' +
        '好机U民写把万同水新没书电吃像斯5为y白几日教看但第加候作上拉住有法r事应位利你声身国问马女他Y比父xAHNsX边美对所' +
        '金活回意到z从j知又内因点Q三定8Rb正或夫向德听更 得告并本q过记L让打f人就者去原满体做经K走如孩cG给使物 最笑部' +
        ' 员等受k行一条果动光门头见往自解成处天能于名其发总母的死手入路进心来h时力多开已许d至由很界n小与Z想代么分生口再妈望' +
        '次西风种带J 实情才这 E我神格长觉间年眼无不亲关结0友信下却重己老2音字m呢明之前高PB目太e9起棱她也W用方子英每理' +
        '便四数期中C外样a海们任';
    return content.replace(/[\ue000-\uf8ff]/g, function(c) {
        var letter = glyphs.charAt(c.charCodeAt(0) - 58344);
        if (!letter || letter === ' ') throw new Error('番茄官网正文包含未知字符');
        return letter;
    });
}
function fqNormalizeDhHtml(html) {
    var text = String(html || '');
    if (/<body[\s>]/i.test(text)) return text;
    return text
        .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
        .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
        .replace(/<\/?article[^>]*>/gi, '')
        .trim();
}
function fqResolveBookId(runtime, bookId, fallbackId) {
    var id = String(bookId || fallbackId || '').trim();
    if (/^\d+$/.test(id)) return id;
    var bookUrl = runtime && runtime.book && runtime.book.bookUrl ? String(runtime.book.bookUrl) : '';
    var match = /(?:^|[?&#])(?:book_?id|id)=(\d+)/i.exec(bookUrl);
    return match ? match[1] : '';
}
function fqDhContent(runtime, itemId, metaOut) {
    var hs = FQLocal.dhHandshake(true);
    var q = fqQuery({
        aid: '13', app_name: 'novelapp', channel: '0', device_platform: 'android',
        device_type: '25053RT47C', item_id: String(itemId), os_version: '10',
        support_image: '1', version_code: '66.9'
    });
    var headers = FQLocal.headers(q, null);
    headers['User-Agent'] = 'com.ss.android.article.news/13400 (Linux; U; Android 10; zh_CN; tb8788p1_64_bsp; Build/QQ3A.200805.001; Cronet/TTNetVersion:fc4cebd3 2024-12-10 QuicVersion:d9628e3d 2024-10-11)';
    headers.y = hs.key;
    var respHeaders = {};
    var r = fqHttp(runtime, 'https://novel.snssdk.com/api/novel/book/reader/content/v1?' + q, headers, null, false, respHeaders);
    if (!r || !r.data || (r.code !== undefined && Number(r.code) !== 0)) throw new Error('番茄正文响应无效：' + String((r && (r.code || r.message)) || '无数据'));
    if (metaOut && r.data.novel_data && r.data.novel_data.book_id) metaOut.bookId = String(r.data.novel_data.book_id);
    var dataContent = r.data.content ? String(r.data.content).trim() : '';
    var cResp = respHeaders.c ? String(respHeaders.c).trim() : '';
    var yResp = respHeaders.y ? String(respHeaders.y).trim() : '';
    var enc = (!cResp || cResp === '1') ? dataContent : cResp;
    if (!enc) throw new Error('番茄正文为空：' + String(r.code || r.message || '无正文'));
    if (!yResp) {
        if (cResp === '1') throw new Error('番茄正文缺少解密密钥');
        var plainDirect = fqNormalizeDhHtml(enc);
        if (!plainDirect) throw new Error('番茄正文解密结果为空');
        return plainDirect;
    }
    var content = fqNormalizeDhHtml(fqInflate(FQLocal.dhDecrypt(yResp, enc, hs.priv)));
    if (!content) throw new Error('番茄正文解密结果为空');
    return content;
}
function fqCmContent(runtime, itemId, bookId) {
    var bid = fqResolveBookId(runtime, bookId);
    if (!bid) throw new Error('番茄正文缺少书籍编号');
    var saved = JSON.parse(String(runtime.source.getVariable() || '{}')), d = saved.API;
    if (!d || !d.device_id || !d.iid) {
        fqLocalRegister.call(runtime, 'API');
        saved = JSON.parse(String(runtime.source.getVariable() || '{}'));
        d = saved.API;
    }
    var hs = FQLocal.dhHandshake(false);
    var rawBody = FQLocal.utf8(JSON.stringify({book_id: bid, item_ids: [String(itemId)], key: hs.key}));
    var q = fqQuery({
        aid: '3040', app_name: 'novelapp', channel: '0', device_id: d.device_id,
        device_platform: 'android', device_type: 'UGFFI55', iid: d.iid,
        os_version: '0', version_code: '58932', version_name: '5.8.9.32'
    });
    var headers = FQLocal.headers(q, rawBody);
    headers['User-Agent'] = 'com.dragon.read';
    headers['Content-Type'] = 'application/json; charset=utf-8';
    var r = fqHttp(runtime, 'https://novelfm-hl.snssdk.com/novelfm/playerapi/full/mget/v1/?' + q, headers, rawBody);
    var infos = r && r.data ? r.data.item_infos : null;
    var item = Array.isArray(infos) ? infos[0] : (infos ? infos[String(itemId)] : null);
    if (!item || !item.key || !item.content) throw new Error('番茄备用正文为空：' + String((r && (r.code || r.message)) || '无正文'));
    var content = fqNormalizeDhHtml(fqInflate(FQLocal.dhDecrypt(String(item.key).trim(), String(item.content).trim(), hs.priv)));
    if (!content) throw new Error('番茄备用正文解密结果为空');
    return content;
}
function fqLegacyContent(runtime, itemId) {
    var key = fqLocalKey.call(runtime), d = JSON.parse(String(runtime.source.getVariable())).API;
    var batch = false;
    for (var attempt = 0; attempt < 2; attempt++) {
        var r = fqChapterRequest(runtime, d.device_id, itemId, batch);
        if (!batch && r === undefined) {
            batch = true;
            r = fqChapterRequest(runtime, d.device_id, itemId, true);
        }
        if (!r) throw new Error('番茄正文响应无效');
        if (batch && Number(r.code) === 110) return fqPublicChapter(runtime, itemId);
        var item = batch && r.data ? r.data[itemId] : r.data;
        if (!item || !item.content) throw new Error('番茄正文为空：' + String(r.code || r.message || '无正文'));
        var encoded = String(item.content).trim();
        if (encoded === 'Invalid') {
            if (attempt) throw new Error('番茄正文密钥刷新后仍无效，请稍后重试');
            key = fqLocalKey.call(runtime, true);
            continue;
        }
        if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('番茄正文密文格式无效');
        var raw = FQLocal.unb64(encoded);
        if (raw.length < 32 || raw.length % 16) throw new Error('番茄正文密文长度无效');
        try {
            var content = fqInflate(FQLocal.aes(raw.slice(16), FQLocal.unhex(key), raw.slice(0, 16), true));
            if (!content.trim()) throw new Error('番茄正文解密结果为空');
            return content;
        } catch (e) {
            if (attempt) throw new Error('番茄正文密钥刷新后仍无法解密，请稍后重试');
            key = fqLocalKey.call(runtime, true);
        }
    }
}
function fqLocalContent(itemId, bookId) {
    var runtime = this, meta = {}, dhErr = null;
    try {
        return fqDhContent(runtime, itemId, meta);
    } catch (e) {
        dhErr = e;
    }
    try {
        return fqCmContent(runtime, itemId, bookId || meta.bookId);
    } catch (cmErr) {
        try {
            return fqLegacyContent(runtime, itemId);
        } catch (legacyErr) {
            throw dhErr || cmErr || legacyErr;
        }
    }
}
function fqStars(score) {
    var stars = '★★★★★☆☆☆☆☆';
    var star = Math.ceil(parseInt(score, 10) / 2);
    if (isNaN(star) || star < 0) star = 0;
    if (star > 5) star = 5;
    return stars.slice(10 - (star + 5), 10 - star);
}
function fqCommentUserLine(userInfo, stat, includeReply) {
    var tag = (userInfo && userInfo.user_tag) || {};
    var base = (userInfo && userInfo.base_info) || {};
    var gender = base.profile_gender == 1 ? ' ♂️' : (base.profile_gender == 0 ? ' ♀️' : ' 🤖');
    var badges = (tag.is_vip ? '💎' : '') + (tag.is_author ? '🖍' : '') + (tag.user_title_info && tag.user_title_info.length > 0 ? '👤' : '');
    var digg = stat && stat.digg_count != null ? stat.digg_count : 0;
    var tail = includeReply ? ('📝' + (stat && stat.reply_count != null ? stat.reply_count : 0)) : '';
    return '⛄ Lv' + (tag.fan_rank_num != null ? tag.fan_rank_num : 0) + gender + badges + (tag.fan_ranklist_title || '') + '【' + (base.user_name || '') + '】：👍🏻' + digg + tail;
}
function fqFormatScoreLine(extra, detailScore) {
    var fallback = String(detailScore || '').trim();
    if (extra && extra.book_info) {
        var apiScore = String(extra.book_info.score || '').trim();
        var score = (apiScore && apiScore !== '0') ? apiScore : (fallback || apiScore || '0');
        var scoreText = String(extra.score_text || '0人点评').trim();
        return '📊评分：' + score + '分(' + scoreText + ')\nㅤ\n';
    }
    if (fallback && fallback !== '0') return '📊评分：' + fallback + '分\nㅤ\n';
    return '';
}
function fqLocalBookReview(bookId, detailScore, opts) {
    var runtime = this, cfg = opts || {};
    var getSetting = runtime.Get || (typeof Get === 'function' ? Get : function() { return 0; });
    var signCall = runtime.xGod || (typeof xGod === 'function' ? xGod : function() { return fqLocalSign.apply(runtime, arguments); });
    var toEmoji = runtime.B2E || (typeof B2E === 'function' ? B2E : function(text) { return String(text || ''); });
    var formatTime = function(ts) {
        return runtime.java && runtime.java.timeFormat ? String(runtime.java.timeFormat(ts)) : String(ts);
    };
    var plEnabled = Number(getSetting.call(runtime, 'pl')) === 1;
    var qSetting = Number(getSetting.call(runtime, 'q'));
    if (isNaN(qSetting)) qSetting = 1;
    var r1Setting = Number(getSetting.call(runtime, 'r1')) || 0;
    var pageCount = plEnabled ? (parseInt(cfg.page1, 10) || 0) : 0;
    var tagIndex = parseInt(cfg.tagnum, 10) || 0;
    var qNames = cfg.qNames || ['', '默认', '点赞', '最新'];
    var ck = cfg.ck != null ? String(cfg.ck) : '';
    var pageSize = 25;
    if (r1Setting > 0 && tagIndex < 1 && qSetting !== 3) pageSize = 5;
    var initialCount = plEnabled ? pageSize : 1;
    if (!bookId) return fqFormatScoreLine(null, detailScore) + '☕【评论】未启用';
    try {
        var body = {
            business_param: {
                book_id: String(bookId), fold_type: 1, item_count: 0, max_item_count: 0,
                need_count: true, para_index: 0, read_item_count: 0, req_type: 0
            },
            comment_source: 1, comment_type: 2, count: initialCount,
            group_id: String(bookId), group_type: 1, server_channel: 5, sort: 1
        };
        var commentResponse = signCall.call(runtime, 'okAPI', '/novel/commentapi/comment/list/' + bookId + '/v1?', null, JSON.stringify(body), ck);
        var commonData = commentResponse && commentResponse.data ? commentResponse.data : {};
        if (!commonData.extra) {
            pageCount = 0;
            commonData.extra = {};
        }
        if (!commonData.common_list_info) commonData.common_list_info = {total: 0};
        var extra = commonData.extra;
        var intro1 = fqFormatScoreLine(extra, detailScore);
        if (extra.user_comment && extra.user_comment.common && extra.user_comment.expand && extra.user_comment.stat) {
            var uc = extra.user_comment;
            var ucAdd = uc.addition_comment && uc.addition_comment.common && uc.addition_comment.expand ? uc.addition_comment : null;
            intro1 += '📧【我的评论】\n[' + formatTime(uc.common.create_timestamp * 1000) + ']                                 评分：' + fqStars(uc.expand.score) + '\n' +
                fqCommentUserLine(uc.common.user_info, uc.stat, true) + '\n[' + (uc.expand.score_suffix_text || '') + ']\n' +
                toEmoji(uc.common.content ? uc.common.content.text : '') +
                (ucAdd ? ('\n[' + formatTime(ucAdd.common.create_timestamp * 1000) + ']                                 评分：' + fqStars(ucAdd.expand.score) + '\n[' + (ucAdd.expand.score_suffix_text || '') + ']\n' + toEmoji(ucAdd.common.content ? ucAdd.common.content.text : '')) : '') +
                '\nㅤ\n';
        }
        if (pageCount <= 0) return intro1 + '☕【评论】未启用';
        var filterTag = Array.isArray(extra.filter_tag) ? extra.filter_tag : [];
        if (tagIndex < 0 || tagIndex >= filterTag.length) tagIndex = 0;
        var tagText = '\n[0]全部:' + (commonData.common_list_info.total || 0);
        var tags = [];
        for (var t = 1; t < filterTag.length; t++) {
            tags.push('[' + t + ']' + filterTag[t].tag_name + ':' + filterTag[t].count);
        }
        tagText += '  ' + tags.join('  ');
        var total = tagIndex > 0 && filterTag[tagIndex] ? filterTag[tagIndex].count : (commonData.common_list_info.total || 0);
        var countCap = pageCount * pageSize;
        var num = countCap < total ? countCap : total;
        var list1 = [], sessionId = '';
        for (var c = 0; c < pageCount; c++) {
            var pageRes;
            if (c === 0 && qSetting == 1 && tagIndex < 1) {
                pageRes = commentResponse || {};
            } else {
                var pageBody;
                if (filterTag.length > tagIndex && (qSetting == 2 || tagIndex > 0)) {
                    pageBody = {
                        business_param: {book_id: String(bookId), item_count: 0, max_item_count: 0, need_count: false, para_index: 0, read_item_count: 0, req_type: 0, tag_id: filterTag[tagIndex].tag_id},
                        comment_source: 1, comment_type: 2, count: pageSize, cursor: String(c * pageSize), group_id: String(bookId), group_type: 1, server_channel: 5
                    };
                } else if (qSetting == 1 && tagIndex < 1) {
                    var cursor1 = sessionId === '' ? '' : JSON.stringify({session_id: sessionId, offset: c * pageSize});
                    pageBody = {
                        business_param: {book_id: String(bookId), fold_type: 1, item_count: 0, max_item_count: 0, need_count: true, para_index: 0, read_item_count: 0, req_type: 0},
                        comment_source: 1, comment_type: 2, count: pageSize, cursor: cursor1, group_id: String(bookId), group_type: 1, server_channel: 5, sort: 1
                    };
                } else {
                    pageBody = {
                        business_param: {book_id: String(bookId), item_count: 0, max_item_count: 0, need_count: false, para_index: 0, read_item_count: 0, req_type: 0},
                        comment_source: 1, comment_type: 2, count: pageSize, cursor: String(c * pageSize), group_id: String(bookId), group_type: 1, server_channel: 5, sort: 3
                    };
                }
                pageRes = signCall.call(runtime, 'okAPI', '/novel/commentapi/comment/list/' + bookId + '/v1?', null, JSON.stringify(pageBody), ck) || {};
            }
            if (sessionId === '' && pageRes.log_id) sessionId = pageRes.log_id;
            var pageData = pageRes.data || {};
            var pageList = Array.isArray(pageData.data_list) ? pageData.data_list : [];
            list1 = list1.concat(pageList);
            if (!pageData.common_list_info || !pageData.common_list_info.has_more) break;
        }
        var intro2 = '';
        for (var i = 0; i < list1.length; i++) {
            var entry = list1[i] && list1[i].comment;
            if (!entry || !entry.common || !entry.expand || !entry.stat) continue;
            var line1 = '[' + formatTime(entry.common.create_timestamp * 1000) + ']                                 评分：' + fqStars(entry.expand.score);
            var line2 = fqCommentUserLine(entry.common.user_info, entry.stat, true) + '\n[' + (entry.expand.score_suffix_text || '') + ']';
            var line3 = toEmoji(entry.common.content ? entry.common.content.text : '');
            if (entry.addition_comment && entry.addition_comment.common && entry.addition_comment.expand) {
                var addC = entry.addition_comment;
                line3 += '\n[' + formatTime(addC.common.create_timestamp * 1000) + ']                                 评分：' + fqStars(addC.expand.score) + '\n[' + (addC.expand.score_suffix_text || '') + ']\n' + toEmoji(addC.common.content ? addC.common.content.text : '');
            }
            var intro3 = '';
            if (entry.stat.reply_count > 0 && r1Setting > 0 && runtime.java && runtime.java.ajaxAll) {
                var replyUrls = [], replyPages = Math.ceil(entry.stat.reply_count / 50);
                for (var d = 0; d < replyPages; d++) {
                    var rBody = {business_param: {book_id: String(bookId), need_count: false}, comment_id: entry.comment_id, comment_source: 501, comment_type: 2, count: 50, cursor: String(d * 50), group_id: String(bookId), group_type: 1};
                    replyUrls.push(signCall.call(runtime, 'API', '/novel/commentapi/reply/list/' + entry.comment_id + '/v1?', null, JSON.stringify(rBody), ck));
                }
                var replyResponses = runtime.java.ajaxAll(replyUrls) || [], list2 = [];
                for (var ri = 0; ri < replyResponses.length; ri++) {
                    var parsedR = JSON.parse(String(replyResponses[ri].body()));
                    if (parsedR && parsedR.data && Array.isArray(parsedR.data.reply_list)) list2 = list2.concat(parsedR.data.reply_list);
                }
                for (var j = 0; j < list2.length; j++) {
                    var rItem = list2[j];
                    if (!rItem || !rItem.Common) continue;
                    var rLine1 = '[' + formatTime(rItem.Common.create_timestamp * 1000) + ']';
                    var rLine2 = fqCommentUserLine(rItem.Common.user_info, rItem.stat, true);
                    var rLine3 = toEmoji(rItem.Common.content ? rItem.Common.content.text : '');
                    var intro4 = '';
                    if (rItem.stat && rItem.stat.reply_count > 0) {
                        var subUrls = [], subPages = Math.ceil(rItem.stat.reply_count / 50);
                        for (var e = 0; e < subPages; e++) {
                            var sBody = {business_param: {book_id: String(bookId), need_count: false}, comment_id: rItem.reply_id, comment_source: 501, comment_type: 2, count: 50, cursor: String(e * 50), group_id: String(bookId), group_type: 1};
                            subUrls.push(signCall.call(runtime, 'API', '/novel/commentapi/reply/list/' + rItem.reply_id + '/v1?', null, JSON.stringify(sBody), ck));
                        }
                        var subResponses = runtime.java.ajaxAll(subUrls) || [], list3 = [];
                        for (var si = 0; si < subResponses.length; si++) {
                            var parsedS = JSON.parse(String(subResponses[si].body()));
                            if (parsedS && parsedS.data && Array.isArray(parsedS.data.reply_list)) list3 = list3.concat(parsedS.data.reply_list);
                        }
                        for (var k = 0; k < list3.length; k++) {
                            var sItem = list3[k];
                            if (!sItem || !sItem.Common) continue;
                            var sLine1 = '[' + formatTime(sItem.Common.create_timestamp * 1000) + ']';
                            var sLine2 = fqCommentUserLine(sItem.Common.user_info, sItem.stat, false);
                            var replyTo = sItem.reply_to_user_info && sItem.reply_to_user_info.base_info ? ('@' + sItem.reply_to_user_info.base_info.user_name + '：') : '';
                            var sLine3 = replyTo + toEmoji(sItem.Common.content ? sItem.Common.content.text : '');
                            intro4 += '\nㅤ    ㅤ      ' + sLine1 + '\nㅤ     ㅤ     ' + sLine2 + '\nㅤ  ㅤ        ' + sLine3;
                        }
                    }
                    intro3 += '\nㅤ     ' + rLine1 + '\nㅤ     ' + rLine2 + '\nㅤ     ' + rLine3 + intro4;
                }
            }
            intro2 += '\nㅤ\n' + line1 + '\n' + line2 + '\n' + line3 + intro3;
        }
        var tagType = tagIndex > 0 && filterTag[tagIndex] ? filterTag[tagIndex].tag_name : ('全部|' + (qNames[qSetting] || '默认'));
        return intro1 + '☕【评论】' + tagType + '                             评论数：' + num + '/' + total + tagText + intro2;
    } catch (e) {
        if (runtime.java && runtime.java.log) runtime.java.log('番茄评分/评论获取失败：' + e);
        return fqFormatScoreLine(null, detailScore) + (plEnabled ? '☕【评论】加载失败' : '☕【评论】未启用');
    }
}

