// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ch6vip and fanqie-lite-api contributors.
// Protocol primitives adapted from ch6vip/fqapp and Maicy0609/fanqie-lite-api.
// All transforms run in the reader. Network requests go to the content provider.
var FQLocal = (function () {
    function bytes(word) {
        var out = [];
        for (var i = 0; i < word.sigBytes; i++) out.push((word.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255);
        return out;
    }
    function words(data) {
        var out = [];
        for (var i = 0; i < data.length; i++) out[i >>> 2] = (out[i >>> 2] || 0) | ((Number(data[i]) & 255) << (24 - (i % 4) * 8));
        return CryptoJS.lib.WordArray.create(out, data.length);
    }
    function utf8(text) { return bytes(CryptoJS.enc.Utf8.parse(String(text))); }
    function hex(data) { return words(data).toString(CryptoJS.enc.Hex); }
    function unhex(text) { return bytes(CryptoJS.enc.Hex.parse(text)); }
    function b64(data) { return words(data).toString(CryptoJS.enc.Base64); }
    function unb64(text) { return bytes(CryptoJS.enc.Base64.parse(String(text))); }
    function md5(data) { return bytes(CryptoJS.MD5(words(data))); }
    function sha512(data) { return bytes(CryptoJS.SHA512(words(data))); }
    function random(size) {
        if (typeof Packages !== 'undefined' && Packages.java && Packages.java.security && Packages.java.security.SecureRandom) {
            var raw = new Packages.java.security.SecureRandom().generateSeed(size), out = [];
            for (var i = 0; i < raw.length; i++) out.push(Number(raw[i]) & 255);
            return out;
        }
        return bytes(CryptoJS.lib.WordArray.random(size));
    }
    function pad(data) { var out = data.slice(), n = 16 - data.length % 16; for (var i = 0; i < n; i++) out.push(n); return out; }
    function aes(data, key, iv, decrypt) {
        var options = {iv: words(iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7};
        return decrypt ? bytes(CryptoJS.AES.decrypt({ciphertext: words(data)}, words(key), options))
            : bytes(CryptoJS.AES.encrypt(words(data), words(key), options).ciphertext);
    }
    function rot(x, n) { return (x << n) | (x >>> (32 - n)); }
    function sm3(input) {
        var data = input.slice(), len = input.length * 8;
        data.push(128); while (data.length % 64 !== 56) data.push(0);
        for (var i = 7; i >= 0; i--) data.push(Math.floor(len / Math.pow(256, i)) & 255);
        var v = [0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600, 0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e];
        for (var offset = 0; offset < data.length; offset += 64) {
            var w = [], x;
            for (i = 0; i < 16; i++) { var k = offset + i * 4; w[i] = data[k] << 24 | data[k + 1] << 16 | data[k + 2] << 8 | data[k + 3]; }
            for (i = 16; i < 68; i++) { x = w[i - 16] ^ w[i - 9] ^ rot(w[i - 3], 15); w[i] = x ^ rot(x, 15) ^ rot(x, 23) ^ rot(w[i - 13], 7) ^ w[i - 6]; }
            var a = v[0], b = v[1], c = v[2], d = v[3], e = v[4], f = v[5], g = v[6], h = v[7];
            for (i = 0; i < 64; i++) {
                var ss1 = rot((rot(a, 12) + e + rot(i < 16 ? 0x79cc4519 : 0x7a879d8a, i % 32)) | 0, 7);
                var ff = i < 16 ? a ^ b ^ c : (a & b) | (a & c) | (b & c);
                var gg = i < 16 ? e ^ f ^ g : (e & f) | (~e & g);
                var t1 = (ff + d + (ss1 ^ rot(a, 12)) + (w[i] ^ w[i + 4])) | 0;
                var t2 = (gg + h + ss1 + w[i]) | 0;
                d = c; c = rot(b, 9); b = a; a = t1; h = g; g = rot(f, 19); f = e; e = t2 ^ rot(t2, 9) ^ rot(t2, 17);
            }
            var next = [a, b, c, d, e, f, g, h]; for (i = 0; i < 8; i++) v[i] ^= next[i];
        }
        return bytes(CryptoJS.lib.WordArray.create(v, 32));
    }
    function xor64(a, b) { return [(a[0] ^ b[0]) >>> 0, (a[1] ^ b[1]) >>> 0]; }
    function add64(a, b) { var lo = a[0] + b[0]; return [lo >>> 0, (a[1] + b[1] + (lo >= 4294967296 ? 1 : 0)) >>> 0]; }
    function rol64(v, n) {
        n %= 64; if (!n) return v.slice();
        if (n === 32) return [v[1], v[0]];
        if (n > 32) return rol64([v[1], v[0]], n - 32);
        return [((v[0] << n) | (v[1] >>> (32 - n))) >>> 0, ((v[1] << n) | (v[0] >>> (32 - n))) >>> 0];
    }
    function ror64(v, n) { return rol64(v, 64 - n); }
    function read64(data, off) { var out = [0, 0]; for (var i = 0; i < 8; i++) out[i >>> 2] |= (data[off + i] || 0) << ((i % 4) * 8); return [out[0] >>> 0, out[1] >>> 0]; }
    function write64(n) { var out = []; for (var i = 0; i < 8; i++) out.push((n[i >>> 2] >>> ((i % 4) * 8)) & 255); return out; }
    function simonKeys(initial) {
        var key = initial.slice(), z = [0x046d678b, 0x3dc94c3a];
        for (var i = 4; i < 72; i++) {
            var t = xor64(ror64(key[i - 1], 3), key[i - 3]); t = xor64(t, ror64(t, 1));
            var bit = (i - 4) % 62;
            key[i] = xor64(xor64([~key[i - 4][0], ~key[i - 4][1]], t), [((z[bit >>> 5] >>> (bit % 32)) & 1) ^ 3, 0]);
        }
        return key;
    }
    function simonBlock(pt, key) {
        var x = pt[0], y = pt[1];
        for (var i = 0; i < 72; i++) { var t = y, a = rol64(y, 1), b = rol64(y, 8); y = xor64(xor64(xor64(x, [a[0] & b[0], a[1] & b[1]]), rol64(y, 2)), key[i]); x = t; }
        return [x, y];
    }
    function varint(n) { var out = []; n = Number(n) >>> 0; while (n >= 128) { out.push((n & 127) | 128); n >>>= 7; } out.push(n); return out; }
    function number(id, n) { return varint(id * 8).concat(varint(n)); }
    function blob(id, data) { return varint(id * 8 + 2).concat(varint(data.length), data); }
    function text(id, value) { return blob(id, utf8(value)); }
    function queryValue(query, key) {
        var pairs = query.split('&');
        for (var i = 0; i < pairs.length; i++) { var p = pairs[i].indexOf('='); if (pairs[i].slice(0, p) === key) return decodeURIComponent(pairs[i].slice(p + 1).replace(/\+/g, ' ')); }
        return '';
    }
    function argus(query, stub, ts, aid, deviceId, iid, nonce, style) {
        var zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        var bean = number(1, 1077940818).concat(number(2, 2), number(3, nonce), text(4, aid), text(5, deviceId), text(6, '1611921764'), text(7, queryValue(query, 'version_name')));
        if (style === 'php55') bean = bean.concat(text(8, ''), number(9, 0), text(10, ''), text(11, ''));
        else bean = bean.concat(text(8, 'v04.04.05-ov-android'), number(9, 134744640), blob(10, zeros.slice(0, 8)), number(11, 0));
        bean = bean.concat(number(12, ts * 2), blob(13, sm3(stub ? unhex(stub) : zeros).slice(0, 6)), blob(14, sm3(query ? utf8(query) : zeros).slice(0, 6)));
        bean = bean.concat(blob(15, number(1, 1).concat(number(2, 1), number(3, 1), number(7, 0xc792eccc))), text(16, iid || ''), text(20, 'none'), number(21, 738));
        bean = bean.concat(blob(23, text(1, 'NX551J').concat(number(2, 8196), number(4, 0x80e0d800))), number(25, 2));
        var sk = unhex('fc78e0a9657a0c748ce51559903ccf03510e51d3cff232d71343e88a321c5304');
        var keys = simonKeys([read64(sk, 0), read64(sk, 8), read64(sk, 16), read64(sk, 24)]), input = pad(bean), enc = [];
        for (var i = 0; i < input.length; i += 16) { var block = simonBlock([read64(input, i), read64(input, i + 8)], keys); enc = enc.concat(write64(block[0]), write64(block[1])); }
        var magic = [0xf2, 0xf7, 0xfc, 0xff, 0xf2, 0xf7, 0xfc, 0xff];
        var framed = style === 'php55' ? enc.concat(zeros.slice(0, 8)) : magic.concat(enc, [0xea, 0xfb, 0x2c, 0xfe, 0x85, 0x68, 0x51, 0x91, 0x54]);
        var xor = framed.slice(0, 8); for (i = 8; i < framed.length; i++) framed[i] ^= xor[i % 8];
        framed.reverse(); framed.push(97, 111);
        var cipher = aes(framed, unhex('d31e3718288a1027baab59f146a09a9c'), unhex('ea180a0336ed352fcd24e4d50018ae54'), false);
        return b64(style === 'php55' ? cipher : [0xf2, 0x81].concat(cipher));
    }
    function ladon(ts, aid, rnd) {
        var md = utf8(hex(md5(rnd.concat(utf8(aid))))), keys = [], tail = [read64(md, 16), read64(md, 24)];
        var x = read64(md, 0), y = read64(md, 8); keys.push(x);
        for (var i = 0; i < 34; i++) { var t = xor64(add64(ror64(y, 8), x), [i, 0]); tail.push(t); x = xor64(t, rol64(x, 3)); keys.push(x); y = tail.shift(); }
        var input = pad(utf8(ts + '-1611921764-' + aid)), out = rnd.slice();
        for (i = 0; i < input.length; i += 16) {
            x = read64(input, i); y = read64(input, i + 8);
            for (var j = 0; j < 34; j++) { y = xor64(keys[j], add64(x, ror64(y, 8))); x = xor64(y, rol64(x, 3)); }
            out = out.concat(write64(x), write64(y));
        }
        return b64(out);
    }
    function headers(query, body, opts) {
        opts = opts || {}; var ts = opts.timestamp || Math.floor(Date.now() / 1000), aid = queryValue(query, 'aid') || '1967';
        var stub = body && body.length ? hex(md5(body)) : '';
        var nonce = opts.nonce || ((Math.random() * 0x7fffffff) | 0);
        var h = {'x-ss-req-ticket': String(ts * 1000), 'x-khronos': String(ts), 'x-ladon': ladon(ts, aid, opts.random || random(4)), 'x-argus': argus(query, stub, ts, aid, queryValue(query, 'device_id'), opts.iid || '', nonce)};
        if (stub) h['x-ss-stub'] = stub;
        return h;
    }
    function ttEncrypt(data, rnd) {
        rnd = rnd || random(32);
        var fixed = unb64('TdTC5rgxYgkOUrPHpnM7pByyRiuCmrWKGWs521cXdST0m69/COjWjSanLjfBqVovHwWlGJKu8pSXMrYqOKrdWA==');
        var key = sha512(sha512(rnd).concat(fixed));
        return [0x74, 0x63, 5, 16, 0, 0].concat(rnd, aes(sha512(data).concat(data), key.slice(0, 16), key.slice(16, 32), false));
    }
    var DH_KEY_HEX = 'ac25c67ddd8f38c1b37a2348828e222e';
    var DH_PRIME_HEX = 'ffffffffffffffffc90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b139b22514a08798e3404ddef9519b3cd3a431b302b0a6df25f14374fe1356d6d51c245e485b576625e7ec6f44c42e9a637ed6b0bff5cb6f406b7edee386bfb5a899fa5ae9f24117c4b1fe649286651ece45b3dc2007cb8a163bf0598da48361c55d39a69163fa8fd24cf5f83655d23dca3ad961c62f356208552bb9ed529077096966d670c354e4abc9804f1746c08ca237327ffffffffffffffff';
    var MONT_BASE = 32768, MONT_MASK = 32767, montCache = {};
    function trimZeros(data) { var i = 0; while (i < data.length && data[i] === 0) i++; return data.slice(i); }
    function toLimbs(b) {
        var out = [], acc = 0, bits = 0;
        for (var i = b.length - 1; i >= 0; i--) {
            acc |= (b[i] & 255) << bits; bits += 8;
            while (bits >= 15) { out.push(acc & MONT_MASK); acc >>>= 15; bits -= 15; }
        }
        if (acc || !out.length) out.push(acc);
        while (out.length > 1 && out[out.length - 1] === 0) out.pop();
        return out;
    }
    function fromLimbs(a) {
        var out = [], acc = 0, bits = 0;
        for (var i = 0; i < a.length; i++) {
            acc |= a[i] << bits; bits += 15;
            while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; }
        }
        if (acc) out.push(acc);
        while (out.length && out[out.length - 1] === 0) out.pop();
        return out.reverse();
    }
    function cmpLimbs(a, b) {
        var n = a.length > b.length ? a.length : b.length;
        for (var i = n - 1; i >= 0; i--) { var x = a[i] || 0, y = b[i] || 0; if (x !== y) return x > y ? 1 : -1; }
        return 0;
    }
    function subLimbs(a, b) {
        var borrow = 0;
        for (var i = 0; i < a.length; i++) {
            var v = a[i] - (b[i] || 0) - borrow;
            if (v < 0) { v += MONT_BASE; borrow = 1; } else borrow = 0;
            a[i] = v;
        }
    }
    function montMul(a, b, mod, nInv, t) {
        var k = mod.length, i, j;
        for (i = 0; i < k + 2; i++) t[i] = 0;
        for (i = 0; i < k; i++) {
            var ai = a[i] | 0, c = 0;
            for (j = 0; j < k; j++) { var p1 = (t[j] + ai * b[j] + c) | 0; t[j] = p1 & MONT_MASK; c = p1 >>> 15; }
            var s1 = t[k] + c; t[k] = s1 & MONT_MASK; t[k + 1] += s1 >>> 15;
            var m = (t[0] * nInv) & MONT_MASK; c = (t[0] + m * mod[0]) >>> 15;
            for (j = 1; j < k; j++) { var p2 = (t[j] + m * mod[j] + c) | 0; t[j - 1] = p2 & MONT_MASK; c = p2 >>> 15; }
            var s2 = t[k] + c; t[k - 1] = s2 & MONT_MASK; t[k] = t[k + 1] + (s2 >>> 15); t[k + 1] = 0;
        }
        if (t[k] > 0 || cmpLimbs(t, mod) >= 0) subLimbs(t, mod);
        return t.slice(0, k);
    }
    function modReduce(a, mod) {
        var r = [0], k = mod.length;
        for (var i = a.length - 1; i >= 0; i--) {
            for (var bit = 14; bit >= 0; bit--) {
                var carry = (a[i] >>> bit) & 1;
                for (var j = 0; j < r.length; j++) { var v = (r[j] << 1) | carry; r[j] = v & MONT_MASK; carry = v >>> 15; }
                if (carry) r.push(carry);
                if (cmpLimbs(r, mod) >= 0) { subLimbs(r, mod); while (r.length > 1 && r[r.length - 1] === 0) r.pop(); }
            }
        }
        while (r.length < k) r.push(0);
        return r;
    }
    function montCtx(modBytes) {
        var key = hex(modBytes);
        if (montCache[key]) return montCache[key];
        var mod = toLimbs(modBytes), k = mod.length, x = 1, i;
        for (i = 0; i < 4; i++) x = (x * (2 - ((mod[0] * x) & MONT_MASK))) & MONT_MASK;
        var nInv = (MONT_BASE - x) & MONT_MASK, r2 = [];
        for (i = 0; i < 2 * k; i++) r2[i] = 0;
        r2[2 * k] = 1;
        var ctx = {mod: mod, k: k, nInv: nInv, r2: modReduce(r2, mod)};
        montCache[key] = ctx;
        return ctx;
    }
    var customModPow = null;
    function setModPow(fn) { customModPow = typeof fn === 'function' ? fn : null; }
    function modPow(baseBytes, expBytes, modBytes) {
        var modTrim = trimZeros(modBytes);
        if (!modTrim.length) throw new Error('Invalid DH modulus');
        if (customModPow) {
            try {
                return trimZeros(customModPow(trimZeros(baseBytes), trimZeros(expBytes), modTrim));
            } catch (e) {
                customModPow = null;
            }
        }
        var ctx = montCtx(modTrim), one = [], t = [], i;
        for (i = 0; i < ctx.k; i++) one[i] = 0;
        one[0] = 1;
        var res = montMul(one, ctx.r2, ctx.mod, ctx.nInv, t);
        var base = montMul(modReduce(toLimbs(baseBytes), ctx.mod), ctx.r2, ctx.mod, ctx.nInv, t);
        var exp = trimZeros(expBytes);
        for (i = 0; i < exp.length; i++) {
            for (var bit = 7; bit >= 0; bit--) {
                res = montMul(res, res, ctx.mod, ctx.nInv, t);
                if ((exp[i] >>> bit) & 1) res = montMul(res, base, ctx.mod, ctx.nInv, t);
            }
        }
        return fromLimbs(montMul(res, one, ctx.mod, ctx.nInv, t));
    }
    function validDhPeer(peer, prime) {
        if (!peer.length || (peer.length === 1 && peer[0] <= 1) || peer.length > prime.length) return false;
        if (peer.length < prime.length) return true;
        for (var i = 0; i < prime.length; i++) {
            var limit = i === prime.length - 1 ? prime[i] - 1 : prime[i];
            if (peer[i] !== limit) return peer[i] < limit;
        }
        return false;
    }
    function dhHandshake(signed, priv, iv) {
        if (!priv) { priv = random(customModPow ? 32 : 8); priv[0] |= 1; }
        iv = iv || random(16);
        var pub = modPow([2], priv, unhex(DH_PRIME_HEX));
        if (signed && pub.length && (pub[0] & 0x80)) pub = [0].concat(pub);
        return {priv: priv, key: b64(iv.concat(aes(pub, unhex(DH_KEY_HEX), iv, false)))};
    }
    function dhDecrypt(serverKeyB64, contentB64, priv) {
        if (!serverKeyB64 || !contentB64) throw new Error('番茄正文密钥或密文为空');
        var prime = unhex(DH_PRIME_HEX), peer = trimZeros(unb64(serverKeyB64));
        if (!validDhPeer(peer, prime)) throw new Error('番茄正文协商公钥无效');
        var shared = modPow(peer, priv, prime);
        if (shared.length < 32) throw new Error('番茄正文共享密钥长度无效');
        var raw = unb64(contentB64);
        if (raw.length < 32 || raw.length % 16) throw new Error('番茄正文密文长度无效');
        var plain = aes(raw.slice(16), shared.slice(0, 32), raw.slice(0, 16), true);
        if (!plain.length) throw new Error('番茄正文解密结果为空');
        return plain;
    }
    function registerKeyBody(deviceId, iv) {
        iv = iv || random(16); var decimal = String(deviceId), raw = [];
        while (decimal !== '0' && decimal !== '') {
            var next = '', carry = 0;
            for (var i = 0; i < decimal.length; i++) { carry = carry * 10 + Number(decimal.charAt(i)); var digit = Math.floor(carry / 256); if (next || digit) next += digit; carry %= 256; }
            raw.push(carry); decimal = next;
        }
        while (raw.length < 16) raw.push(0);
        return b64(iv.concat(aes(raw, unhex(DH_KEY_HEX), iv, false)));
    }
    function decryptKey(cipher) { var raw = unb64(cipher); return aes(raw.slice(16), unhex(DH_KEY_HEX), raw.slice(0, 16), true); }
    return {bytes: bytes, words: words, utf8: utf8, hex: hex, unhex: unhex, b64: b64, unb64: unb64, aes: aes, random: random, sm3: sm3, read64: read64, write64: write64, simonKeys: simonKeys, simonBlock: simonBlock, argus: argus, ladon: ladon, headers: headers, ttEncrypt: ttEncrypt, modPow: modPow, setModPow: setModPow, dhHandshake: dhHandshake, dhDecrypt: dhDecrypt, registerKeyBody: registerKeyBody, decryptKey: decryptKey};
})();
