# Source record — `@cloudflare/speedtest` (Internet speed engine, DL-01)

npm package, **pinned to an exact version in `package.json`** (no `^`). This is the source record
required by `docs/BAY-CHUNG.md` §C-10; `check:download:speedtest` checks it against the disk.

## Source

| Item | Value |
|---|---|
| Repo | `github.com/cloudflare/speedtest` |
| Package | `@cloudflare/speedtest` **1.14.0** — tarball `cloudflare-speedtest-1.14.0.tgz`, sha256 `e8f6600fdada6be14b14354b97523bb94cc4cc4084c4e21b2d134f36b951ad74` |
| **Giấy phép** | **MIT** licence (`LICENSE-cloudflare-speedtest` next to this file, copied verbatim from the tarball, © 2023 Cloudflare) |
| Choice | Cloudflare preferred; LibreSpeed is the fallback |
| Dependencies | none (`dependencies` empty); one file `dist/speedtest.js` (54 KB) + `.d.ts` |

## How it is used, and what is not used

- The engine is imported in **one place only**: `trongKhung.ts`, code that runs inside a same-origin iframe
  (`/speedtest.html`). Reason: the engine calls `performance.clearResourceTimings()`. Inside the iframe that
  clears only the iframe's timings, not the app's. **Removing the iframe cancels for real**: every in-flight
  `fetch` dies with the document, so no upstream `destroy()` is needed (it has none, only
  `pause()/play()/restart()`).
- Configuration lives in `cauHinhDo.ts` (plain TS the gate can read): `autoStart: false` ·
  `logAimApiUrl: null` + `logMeasurementApiUrl: null` (**results are never sent to Cloudflare**) ·
  `includeCredentials: false` (no cookies) · no `packetLoss`/TURN · measurement plan ≈ 84 MB total
  (< 128 MiB), adapter cap 40 s.
- Default engine endpoints: `https://speed.cloudflare.com/__down` · `__up`. The app CSP `connect-src` opens
  exactly that host (`tauri.conf.json`). The test **needs a network**; the app never claims "offline".
- No download URL, cookie, token, image, video, prompt or project data is sent; the engine only moves its
  own random bytes, without user identity (`authorizationToken` stays `null`). Provider data policy:
  <https://www.cloudflare.com/privacypolicy/>.

## Changing the version

Re-read `LICENSE` at the new tag, update the sha256 and the version and licence rows, then run
`check:download:speedtest` (it compares the version with `package.json` and requires "MIT License" and
"Cloudflare" in the LICENSE file).
