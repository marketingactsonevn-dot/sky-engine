# Studio originals of the brand mark — do not edit

The untouched original the studio delivered. **Do not edit anything here.** To change the mark, edit
`assets/logo.svg`, then run `engine/.venv/bin/python assets/build_icons.py`.

## How it relates to the rest

```
assets/nguon-goc-studio/favicon.svg   ← studio original, IMMUTABLE
        ↓ copied by hand (every path kept as is)
assets/logo.svg                       ← working copy
        ↓ transcribed to JSX
app/src/components/Logo.tsx           ← what the app draws
        ↓ build_icons.py
assets/icons/                         ← 16 generated PNG/ICO/ICNS files
```

The header of `app/src/components/Logo.tsx` states this chain. Keeping this folder keeps the **head of the
chain**, so every later copy can still be compared against the original.

The folder holds only `favicon.svg` and this note. The rest of the studio set came from an old web build the
app never used (`manifest.webmanifest`, `release-manifest.json`, `pwa-192.png`, `pwa-512.png`,
`favicon-32.png`); those files were removed at project close on 2026-10-06.
