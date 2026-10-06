#!/usr/bin/env bash
# GATE `check:minimax:h3-preflight` — physical prerequisites for building the h3-metal engine.
#
# VÌ SAO CÓ GATE NÀY: workspace MiniMax chạy engine native `h3-metal` (antirez/h3.c) build tại chỗ
# bằng clang + make + Apple frameworks (Metal/MPSGraph/Accelerate). Nếu máy không phải Apple
# Silicon hoặc thiếu toolchain thì MỌI bước sau (fetch/build/bridge) đều vô nghĩa — nên soát điều
# kiện vật lý TRƯỚC, fail sớm với lý do đọc được thay vì để make gãy giữa chừng khó hiểu.
#
# THIS GATE CHANGES NOTHING ON THE MACHINE: read-only (uname/xcode-select/command -v/df). No network,
# no model download (hard rule: never download model weights here). Because it is cheap (<1s) and
# offline it may sit under check:tatca like every leaf gate — check-tatca.mjs picks it up by name.
#
# Three required PASS lines:
#   PASS H3_PREFLIGHT_ARM64
#   PASS H3_PREFLIGHT_TOOLS
#   PASS H3_PREFLIGHT_DISK_RECORDED
set -euo pipefail

# ── 1. Apple Silicon ─────────────────────────────────────────────────────────
# h3-metal là engine Metal/MPSGraph — chỉ có nghĩa trên arm64. Rosetta (uname giả x86_64) cũng
# phải fail: build x86_64 rồi chạy dịch là mất toàn bộ lý do tồn tại của engine native.
KIEN_TRUC="$(uname -m)"
if [ "$KIEN_TRUC" != "arm64" ]; then
  echo "✗ FAIL H3_PREFLIGHT_ARM64 — uname -m trả về '$KIEN_TRUC', cần arm64 (Apple Silicon)." >&2
  exit 1
fi
echo "PASS H3_PREFLIGHT_ARM64"

# ── 2. Toolchain ─────────────────────────────────────────────────────────────
# xcode-select -p must point at a real developer dir (Xcode or CLT) — without it clang is a shim that
# only prints "install developer tools" and exits. ffmpeg/ffprobe are listed because preview/MP4 mux
# needs them later; knowing now is cheaper than knowing later.
DEV_DIR="$(xcode-select -p 2>/dev/null || true)"
if [ -z "$DEV_DIR" ] || [ ! -d "$DEV_DIR" ]; then
  echo "✗ FAIL H3_PREFLIGHT_TOOLS — xcode-select -p không trỏ vào developer dir nào (chạy: xcode-select --install)." >&2
  exit 1
fi
THIEU=()
for CMD in git make clang ffmpeg ffprobe; do
  if ! command -v "$CMD" >/dev/null 2>&1; then THIEU+=("$CMD"); fi
done
if [ "${#THIEU[@]}" -gt 0 ]; then
  echo "✗ FAIL H3_PREFLIGHT_TOOLS — thiếu lệnh: ${THIEU[*]}" >&2
  exit 1
fi
echo "PASS H3_PREFLIGHT_TOOLS"

# ── 3. Ghi nhận dung lượng trống ─────────────────────────────────────────────
# Building needs no 144 GB (no model download), but the Model Manager does — so today's free space
# is RECORDED as a reference point. Record only, never block: a machine with little disk can still
# build the engine, it just cannot download models yet.
TRONG="$(df -h "$HOME" | awk 'NR==2 {print $4}')"
echo "  · đĩa trống tại \$HOME: ${TRONG} (mốc tham chiếu cho Plan 04 — model FL2VA/Ref2VA cần ~144 GB/gói)"
echo "PASS H3_PREFLIGHT_DISK_RECORDED"

echo "✓ check:minimax:h3-preflight — 3 phép"
