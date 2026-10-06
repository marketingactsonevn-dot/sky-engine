# Pre-feature code baselines for the Cut gates

These gates compare current code with the code as it was just before a feature. They never read Git
history at run time: the old `moc/*` tags were deleted when Git history was compacted. The source
tree hashes below are cited by the gate comments; they can no longer be resolved.

## `moc-chuhop-truoc.tar.gz` — `verify-chu-hop.ts` (`check:cut:chuhop`, block C)

| | |
|---|---|
| Source tree | `f7f3a2cfc89ec84931bafc4e59bce3f354cfe830` |
| Contents | 91 files under `src/`: the static import closure of the 5 modules block C loads (`cut/services/textRender.ts` · `cut/services/mediaExportService.ts` · `cut/engine/ffmpegArgs.ts` · `cut/core/addInCoverage.ts` · `cut/services/projectSchema.ts`). External imports are only `react`, `zustand` and `@tauri-apps/api*`, taken from `app/node_modules` via symlink. List them with `tar -tzf moc-chuhop-truoc.tar.gz` |
| Size | raw tar 2 908 160 B · gz 957 637 B |
| sha256 of `.tar.gz` (pinned in the gate as `MOC_SHA`) | `21774126f8e67908289617ea9e62f6f810e50b69960b3844edb85a0a0e3e54f3` |
| sha256 of the raw tar | `4ebe675f2931027d66eb8f673f012d3856f5b309f2e903532c559cca98bd2ca1` |

The gate unpacks the tarball into a temp folder. A missing file, a sha256 mismatch, a broken tar or an
incomplete closure (an import throws) turns block C red (✗); nothing is skipped.

To move the baseline, first run the gate with `CHU_HOP_GOC=<ref>`; that path still archives `src` of the
ref. When it matches, rebuild the tarball from the new ref:
`git -C app archive --format=tar <ref> <the src/… paths> | gzip -9n > moc-chuhop-truoc.tar.gz`.
Take the path list from `tar -tzf` of the old tarball and extend it if the closure changed. Then update
`MOC_SHA` in the gate and this table.

## `verify-kich-ban.ts` (`check:cut:kichban`, block G) — no file needed

The gate needs one value from the old tree: the literal `'-ml', '42'` in
`app/src/cut/services/phuDeService.ts` line 757 (blob `809869c41e525050a8471387d0730bda2e65c91c`,
source tree `194feee05ceac64b8005ab2f5dea783d6d9b1ccf`, the HM-FC-19 commit). It is a fixed fact, so
the gate pins it as the constant `CU_ML = '42'`.
