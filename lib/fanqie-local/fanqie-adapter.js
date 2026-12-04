// Local reader adapter; no signing service is called.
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
function fqHttp(runtime, url, headers, body) {
    var O = Packages.okhttp3, builder = new O.Request.Builder().url(String(url));
    if (body !== undefined && body !== null) {
        var media = headers['Content-Type'] || headers['content-type'] || 'application/octet-stream';
        builder.post(O.RequestBody.create(fqNative(body), O.MediaType.parse(media)));
    }
    for (var k in headers) if (k.toLowerCase() !== 'accept-encoding' && k.toLowerCase() !== 'content-length') builder.addHeader(String(k), String(headers[k]));
    builder.addHeader('Accept-Encoding', 'identity');
    var response = new O.OkHttpClient().newCall(builder.build()).execute();
    try {
        var text = String(response.body().string());
        if (!response.isSuccessful() || !text.trim()) throw new Error('番茄请求失败：HTTP ' + response.code());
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
function fqLocalContent(itemId) {
    var runtime = this, key = fqLocalKey.call(runtime), d = JSON.parse(String(runtime.source.getVariable())).API;
    var q = fqQuery({aid: '1967', app_name: 'novelapp', channel: '0', device_platform: 'android', device_id: d.device_id, device_type: 'MI 8', item_id: itemId, os_version: '10', version_code: '66.9'});
    for (var attempt = 0; attempt < 2; attempt++) {
        var headers = FQLocal.headers(q, null); headers['User-Agent'] = 'com.dragon.read';
        var r = fqHttp(runtime, 'https://reading.snssdk.com/reading/reader/full/v/?' + q, headers, null);
        if (!r.data || !r.data.content) throw new Error('番茄正文为空：' + String(r.code || r.message || '无正文'));
        var encoded = String(r.data.content).trim();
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
