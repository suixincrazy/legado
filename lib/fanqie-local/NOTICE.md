# Fanqie local protocol

The two Fanqie sources embed this code and make registration, signed API and
chapter requests directly to the provider. No external signing or chapter
proxy service is used. Network access to the provider is still required.

The signing implementation uses the Argus551/Ladon protocol accepted by the
provider. It does not reproduce the newer Medusa/Helios signature byte for byte.
Device registration uses TTEncrypt. Chapter key exchange and AES-CBC decoding
run on the reader. Android Java bindings provide gzip, secure randomness and
binary HTTP requests. This adapter targets the Android readers; iOS is not
covered by these device checks.

## Source and license

- Rust reference: https://github.com/Maicy0609/fanqie-lite-api,
  commit `6d884304ed07c58fa04b2079690320bd77c5b3f2`.
- Its upstream: https://github.com/ch6vip/fqapp, commit `2c53f236`.
- Copyright (C) 2026 ch6vip and fanqie-lite-api contributors.
- The adapted core and public vectors are distributed under GPL-3.0-only;
  see `LICENSE`.
- CryptoJS 4.2.0 is MIT licensed; see `LICENSE.crypto-js`. Its bundled modules
  are core, Base64, MD5, SHA512 and AES, with their transitive dependencies.

Modified on 2026-12-03: ported the required transforms to JavaScript, represented
64-bit values as two 32-bit words for older Android runtimes, added the Android
reader adapter, and embedded the resulting library into the two sources.

## Maintenance

`npm run build:fanqie` regenerates the bundled CryptoJS and the marked library
block in both sources. It preserves their other rules. `npm test` checks public
protocol vectors, binary request handling, local registration, source settings,
login navigation and result parsing. Device captures and account state are not
part of this repository.
