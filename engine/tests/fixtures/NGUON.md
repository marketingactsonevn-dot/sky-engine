# Source of the face fixture `mat_pd.jpg` (TAY-C9)

Engine tests read `mat_pd.jpg`. It is committed, so a fresh checkout has it. It replaced the private
portrait `mat_demo.jpg`, which must NEVER be committed; no test reads it, it is no longer in the checkout, and `*.jpg` in
the root `.gitignore` keeps any copy untracked.

| | |
|---|---|
| Image | Jasmin Moghbeli, official NASA portrait, 2017 (NASA ID `JSC2017-E-116310`) |
| Author | NASA / Bill Stafford (Johnson Space Center) |
| Source page | https://commons.wikimedia.org/wiki/File:Jasmin_Moghbeli_official_portrait.jpg |
| Downloaded from | https://upload.wikimedia.org/wikipedia/commons/d/dc/Jasmin_Moghbeli_official_portrait.jpg |
| Licence | **Public domain**, `{{PD-USGov-NASA}}`: work of a US federal employee on duty (17 U.S.C. §105). Commons lists `LicenseShortName: Public domain`, `Copyrighted: False` |
| Original | 4800×6000, 3 282 419 B · sha1 `69a05dd33b1724824c2a0f1e8484fcadd17e0b39` (matches the Commons API) · sha256 `2cf379a9e6f6bce0e5a320b623895c56601ca378806e5d83a11a5a7592766677` |
| Transform | crop box x 1145 · y 72 · 2474×3710 ⇒ INTER_AREA down to 713×1069 ⇒ JPEG q95 (OpenCV); same size and framing as the old fixture |
| Committed file | `mat_pd.jpg` · 208 768 B · sha256 `cbc1bfabc05fe1673f78fa8025ca06e5ccab86b65336932f74b6a9289f1b4c2a` |
| Rebuild | from `engine/`: `engine/.venv/bin/python tests/fixtures/lay_mat_pd.py` (compares pixels with the committed file, ≤ 2/255) · `--ghi` overwrites |

Usage limit: NASA does not allow images of identifiable people to imply endorsement. Here the image is
internal test input only; never put it in the UI, promotional material or a release.

If the image changes, re-calibrate the image-dependent thresholds, each with a negative control:
`test_gpu_camera_raw.py` (two-sided GPU margin, contrast +2 control) · `test_gpu_khai.py` (same verdict) ·
`test_lut_keo.py` ("grey stays grey", channel-swapped LUT control). `test_upscale.py` kept its threshold
(the re-measurement is noted in its comments).
