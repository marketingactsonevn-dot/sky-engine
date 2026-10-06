# Pre-feature code baselines for four engine tests

Four tests prove the current code is bit-identical to the module as it was just before a feature. The old
module is stored here as `gzip -9n` (compressed so text-scanning gates do not read dead comments in old
code). Tests never read Git history: the old `moc/*` tags were deleted when Git history was compacted.
Each test decompresses the file and checks the sha256 below before loading it. A missing file, broken
gzip or sha256 mismatch throws (check 1 of the test goes red); nothing is skipped.

"Source tree" is cited by the gate comments; that history is gone and can no longer be resolved.

| File | Test (gate) | Original path | Source tree | Blob sha1 | sha256 of decompressed file | Size raw → gz |
|---|---|---|---|---|---|---|
| `pipeline_cbdl.py.gz` | `test_cbdl.py` (`check:retouch:cbdl`) | `engine/retouch/pipeline.py` | `abb779d0dd3ef4254802888e99688601c79faaca` | `e3ec773f275d941bd5e9aa69a9835462b6941918` | `010c8ad8a3fbe73ea6128bcbaadf2f9a250aeef49ca7469c4ac93aba78ae5481` | 556 297 → 184 974 B |
| `noise_nr_wavelet.py.gz` | `test_nr_wavelet.py` (`check:retouch:nr:wavelet`) | `engine/retouch/noise.py` | `e6846427b64068970a96d905cff36a400a17267c` | `a38b391a8a58557aaee2a8a1b748234f041afce9` | `48edf5505c7a695afaa598dcaf4b9c912597e2a52585c562f777d5bc7ccb1308` | 42 612 → 15 496 B |
| `sharpen_rld.py.gz` | `test_sharpen_rld.py` (`check:retouch:sharpen:rld`) | `engine/retouch/sharpen.py` | `9320f3dcb05a4da653c433153f33437f155c1e9f` | `dd21b46787120d229a4b49c1ff4a8374d97607ad` | `4e360bf6736e454a2f470398af1fcabb6c1c4b8319ec621ad0758acbce7ddbc9` | 39 230 → 14 555 B |
| `color_tong_cuc_bo.py.gz` | `test_tong_cuc_bo.py` (`check:retouch:tonglocal`) | `engine/retouch/color.py` | `fee84adba015a67b61780abdc3cd2ce1db4fe164` | `af5719feef8fa8a33864cf134f6e65ce371a079a` | `e5910e414b39a712f8760a2b22bf25103736c286b4847bff1ed6412370afc9b9` | 83 395 → 28 939 B |

Verify: `gzip -dc <file> | git hash-object --stdin` must give the blob sha1, and
`gzip -dc <file> | shasum -a 256` must give the sha256.

To move a baseline (because a later change deliberately alters the old path), take the module from a tree
that has that change but not the feature, compress it with `gzip -9n > <file>`, then update `SHA_TRUOC` in
the test and the matching row here.
