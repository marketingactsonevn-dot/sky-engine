# Source record — four sample RAW files

Four real camera files, **not in the repo** (`engine/bench/.gitignore`); only this note is tracked.
Fetch them with:

```
engine/.venv/bin/python engine/bench/lay_raw_mau.py
```

The script pins URL, byte size and full sha256 per file and checks all three.

## Why real files

LibRaw cannot create RAW files and there is no camera here, so these four are the positive control of
`check:raw:giaima`, which decodes all four on every run. Without them, "the engine opens .CR3" would only
repeat LibRaw's support list.

## Files

| File | Camera | Bytes | sha256 (first 12) | Source | **Licence** |
|---|---|---:|---|---|---|
| `canon_m50.CR3` | Canon EOS M50, 24.2 MP | 14 143 217 | `f44c0f2f24f9` | `github.com/lclevy/canon_cr3` → `samples/IMG_0483_craw.CR3` | **GPL-3.0** (licence of the hosting repo; photo by Laurent Clévy) |
| `sony_a7m3.ARW` | Sony ILCE-7M3, 24.2 MP | 25 639 680 | `250784580ea5` | `raw.pixls.us/data/Sony/ILCE-7M3/_DSC0009.ARW` | **CC0 1.0** (raw.pixls.us default for the whole archive) |
| `nikon.NEF` | Nikon D3S, 12.2 MP | 10 656 312 | `5922721d13f1` | `github.com/letmaik/rawpy` → `test/iss030e122639.NEF` | **NASA image (ISS Expedition 30)**, public domain |
| `canon40d.CR2` | Canon EOS 40D (sRAW), 2.5 MP | 6 800 865 | `152382ce4dbf` | `github.com/letmaik/rawpy` → `test/RAW_CANON_40D_SRAW_V103.CR2` | **CC BY-NC-SA 4.0** (origin `rawsamples.ch`, stated in rawpy's `test/README.txt`) |

## Constraints

`canon40d.CR2` (**CC BY-NC-SA 4.0**) and `canon_m50.CR3` (in a **GPL-3.0** repo) are fine as read-only
fixtures for this non-commercial app, but committing them to Git or shipping them in the DMG is distribution,
and those terms would follow. So all four are git-ignored and **none** go into
`app/src-tauri/engine-payload`; only dev-machine benches touch them.

## Decoder library

| Item | Value |
|---|---|
| Package | `rawpy==0.27.1` (wheel `cp312-macosx_11_0_arm64`, 2.1 MB download → 5.5 MB installed) |
| **rawpy licence** | **MIT** (Maik Riechert) |
| Wraps | LibRaw **0.22.1** (`rawpy.libraw_version` at run time) |
| **LibRaw licence** | **LGPL-2.1 OR CDDL-1.0** (dual, user's choice); the rawpy wheel links DYNAMICALLY to its bundled libraw |
| Install | `engine/.venv/bin/python -m pip install rawpy` (no dependency beyond the existing `numpy`) |

LGPL-2.1 binds through **dynamic linking plus the right to replace the library**, which the rawpy wheel
follows. Licences do not block the choice (Boss rule: pick on quality, **still record the licence**); a
public release must credit LibRaw and the LGPL/CDDL terms.
