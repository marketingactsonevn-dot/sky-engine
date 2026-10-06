/**
 * ĐƯỜNG GIÓNG THÔNG MINH CỦA TAB THIẾT KẾ — CÔNG TẮC + BỘ GIẢI.
 *
 * ==========================================================================================
 * VÌ SAO CÓ FILE NÀY (chứ không nhét thêm vào `DesignOverlay.tsx`)
 * ==========================================================================================
 * Hai component ở hai cây khác nhau cần CÙNG một sự thật: `DesignPanel` vẽ công tắc,
 * `DesignOverlay` đọc công tắc lúc kéo. Ai giữ trạng thái đó?
 *
 *   · KHÔNG phải `useDesignStore`: store đó chở `docs` — tài liệu của TỪNG ẢNH, đi vào
 *     undo, đi vào preset, đi vào file. "Có hít hay không" là thói quen của MÁY chứ không
 *     phải thuộc tính của tấm ảnh; nhét vào đó là mỗi lần bật/tắt công tắc lại đẻ một bước
 *     hoàn tác và một lần ghi tài liệu.
 *   · Đúng chỗ là `localStorage` + `useSyncExternalStore` — Y HỆT cách `lib/i18n.ts` giữ
 *     lựa chọn ngôn ngữ (`retouch.ccLang`) và `DesignPanel` giữ chiều cao danh sách layer
 *     (`retouch.designLayerListH`). Đây là CÁCH THỨ NHẤT của app, không phải cách thứ hai:
 *     dùng lại, không chế mới.
 *
 * Chỗ `useLayerListHeight` chỉ cần `useState` là vì một mình `DesignPanel` đọc nó. Ở đây có
 * hai người đọc, nên phải có store ngoài React để cả hai cùng vẽ lại khi bấm công tắc.
 *
 * ==========================================================================================
 * ĐƠN VỊ: PX MÀN HÌNH, KHÔNG PHẢI "CANVAS UNIT"
 * ==========================================================================================
 * Design Studio phải quy đổi qua `canvas unit` vì stage của nó bị `zoom` co giãn, ngưỡng hít
 * tính bằng px màn hình sẽ đổi theo mức zoom. App này KHÔNG có chuyện đó: `DesignOverlay`
 * làm toán thẳng trên hộp `(left, top, drawW, drawH)` — đúng số px đang hiện trên màn hình.
 * Nên mọi con số dưới đây là PX MÀN HÌNH và không cần quy đổi ở biên nào cả.
 *
 * ==========================================================================================
 * HỘP DÙNG ĐỂ GIÓNG LÀ HỘP CHƯA XOAY — CỐ Ý
 * ==========================================================================================
 * Cùng quy ước với Design Studio (`snapGuides.ts`) và với sáu nút Align của panel: hộp bao
 * của layer TRƯỚC khi xoay. Layer nghiêng 30° vì thế gióng theo đúng cái mép mà nút Align
 * sẽ căn nó vào — một quy ước, không phải hai. Nếu đổi sang hộp bao SAU xoay thì kéo tay
 * xoay sẽ làm mép gióng nhảy chỗ trong khi layer chưa dịch một pixel nào.
 */

import React from 'react';

import { buocLuoi, duongLuoi } from './designBienDoi';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   CÔNG TẮC — state ngoài React, nhớ qua phiên
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Khoá localStorage. Cùng tiền tố `retouch.` với ngôn ngữ và chiều cao danh sách layer. */
export const SNAP_STORAGE_KEY = 'retouch.designSnap';

/**
 * MẶC ĐỊNH BẬT — đây là hành vi app đã chạy từ trước; công tắc chỉ thêm ĐƯỜNG TẮT, không
 * được lặng lẽ đổi mặc định của người đang dùng. Chỉ chuỗi `'0'` mới là tắt: khoá vắng mặt
 * (máy mới, hoặc localStorage bị chặn) rơi về bật.
 */
function readStored(): boolean {
  try {
    return window.localStorage.getItem(SNAP_STORAGE_KEY) !== '0';
  } catch {
    /* Chế độ riêng tư chặn localStorage — vẫn chạy, chỉ là không nhớ qua lần mở sau. */
    return true;
  }
}

let snapOn = readStored();
const listeners = new Set<() => void>();

export function getSnapOn(): boolean {
  return snapOn;
}

export function setSnapOn(next: boolean): void {
  if (next === snapOn) return;
  snapOn = next;
  try {
    window.localStorage.setItem(SNAP_STORAGE_KEY, next ? '1' : '0');
  } catch {
    /* như trên — mất trí nhớ, không mất chức năng */
  }
  for (const fn of listeners) fn();
}

export function toggleSnapOn(): void {
  setSnapOn(!snapOn);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Đọc công tắc trong component; tự vẽ lại khi công tắc đổi ở bất kỳ đâu. */
export function useSnapOn(): boolean {
  return React.useSyncExternalStore(subscribe, getSnapOn, getSnapOn);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   LƯỚI + «HÍT VÀO ĐÂU» (BIEN-DOI) — cùng hạng thói quen của MÁY, cùng khuôn store ngoài React
   ══════════════════════════════════════════════════════════════════════════════════════════

   Photoshop View › Snap To: Guides · Grid · Layers · Document Bounds. SKY có công tắc TỔNG ở trên
   (`snapOn`) và ba đích con ở đây. MẶC ĐỊNH = HÀNH VI CŨ: lưới ẩn, hít khung + hít lớp bật ⇒ `solveSnap`
   nhận đúng bộ ứng viên cũ (gate `check:design:biendoi` so từng số). Lưới ẨN thì không hít vào lưới
   (Compositor `Guides.swift`: «hidden extras do not snap, matching Photoshop»). */

/** Khoá localStorage của lưới — JSON, cùng tiền tố `retouch.`. */
export const LUOI_STORAGE_KEY = 'retouch.designGrid';

export interface CaiDatLuoi {
  /** Hiện lưới (không in ra file). */
  hien: boolean;
  /** Số ô VUÔNG theo cạnh ngắn khung (`designBienDoi.SO_O_LUOI`). */
  soO: number;
  /** Ba đích hít — chỉ có nghĩa khi công tắc tổng bật. */
  hitKhung: boolean;
  hitLop: boolean;
  hitLuoi: boolean;
}

export const LUOI_MAC_DINH: CaiDatLuoi = { hien: false, soO: 8, hitKhung: true, hitLop: true, hitLuoi: true };

function docLuoi(): CaiDatLuoi {
  try {
    const raw = window.localStorage.getItem(LUOI_STORAGE_KEY);
    if (!raw) return LUOI_MAC_DINH;
    const v = JSON.parse(raw) as Partial<CaiDatLuoi>;
    const b = (x: unknown, d: boolean): boolean => (typeof x === 'boolean' ? x : d);
    const soO = typeof v.soO === 'number' && Number.isFinite(v.soO) ? Math.min(48, Math.max(2, Math.round(v.soO))) : LUOI_MAC_DINH.soO;
    return {
      hien: b(v.hien, LUOI_MAC_DINH.hien),
      soO,
      hitKhung: b(v.hitKhung, true),
      hitLop: b(v.hitLop, true),
      hitLuoi: b(v.hitLuoi, true),
    };
  } catch {
    return LUOI_MAC_DINH;
  }
}

let luoi = docLuoi();

export function getLuoi(): CaiDatLuoi {
  return luoi;
}

export function setLuoi(patch: Partial<CaiDatLuoi>): void {
  const next = { ...luoi, ...patch };
  if ((Object.keys(next) as Array<keyof CaiDatLuoi>).every((k) => next[k] === luoi[k])) return;
  luoi = next;
  try {
    window.localStorage.setItem(LUOI_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* mất trí nhớ, không mất chức năng */
  }
  for (const fn of listeners) fn();
}

/**
 * Đích hít theo cài đặt lưới + «hít vào đâu». Mặc định (lưới ẩn, hít khung bật) ⇒ `undefined` ⇒
 * `solveSnap` chạy đúng lời gọi cũ. Lưới ẩn thì không hít vào lưới (luật Photoshop). Hít LỚP không ở đây:
 * người gọi truyền `others = []` khi tắt (`CanvasSky`).
 */
export function dichHitTheoLuoi(cd: CaiDatLuoi, W: number, H: number): DichHit | undefined {
  const coLuoi = cd.hien && cd.hitLuoi;
  if (cd.hitKhung && !coLuoi) return undefined;
  const b = buocLuoi(W, H, cd.soO);
  return { khung: cd.hitKhung, ...(coLuoi ? { luoiX: duongLuoi(W, b), luoiY: duongLuoi(H, b) } : null) };
}

/** Đọc cài đặt lưới trong component — cùng người nghe với công tắc tổng. */
export function useLuoi(): CaiDatLuoi {
  return React.useSyncExternalStore(subscribe, getLuoi, getLuoi);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   NGƯỠNG
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Ngưỡng hít, tỉ lệ CẠNH NGẮN của khung.
 *
 * ĐỔI SO VỚI BẢN CŨ, cố ý: bản cũ dùng `0.008 * W` cho trục ngang và `0.008 * H` cho trục
 * dọc, tức hai trục có hai vùng hít khác nhau — khung 1200×800 thì ngang hít trong 9,6 px
 * còn dọc chỉ 6,4 px. Lúc chỉ có hai đường tâm thì không ai để ý; nay mỗi layer đóng góp
 * ba đường mỗi trục nên vùng hít lệch trở thành "bên này dính dễ hơn bên kia" thấy rõ tay.
 * Lấy cạnh ngắn cho cả hai trục thì hai chiều hít như nhau — cùng lẽ với `sizePx` của
 * `design.ts` (mọi kích thước của tab này đều đo theo cạnh ngắn).
 *
 * Kẹp [4, 32] px như Design Studio: khung thumbnail bé tí vẫn phải có vùng hít bấm tới
 * được, khung to đùng không được biến thành nam châm nuốt cả nửa màn hình.
 */
export const SNAP_FRAC = 0.008;
export const SNAP_MIN_PX = 4;
export const SNAP_MAX_PX = 32;

/** Vùng "SẮP hít" = 2.5× vùng hít — guide hiện mờ trước khi dính, để tay biết đang tới gần. */
export const SNAP_NEAR_MUL = 2.5;

export function snapThresholdPx(frameW: number, frameH: number): number {
  return Math.min(SNAP_MAX_PX, Math.max(SNAP_MIN_PX, Math.min(frameW, frameH) * SNAP_FRAC));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   HÌNH HỌC
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Hộp bao CHƯA XOAY của một layer trên khung, px màn hình. Tâm + khổ, đúng như `boxOf`. */
export interface SnapBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/**
 * Một đường gióng, px trên khung.
 * `axis: 'x'` là đường DỌC tại x = `pos`; `axis: 'y'` là đường NGANG tại y = `pos`.
 * `strong` = đã hít hẳn (vẽ đậm); `false` = mới tới vùng gần (vẽ mờ, CHƯA dính).
 * `canvas` = đường của KHUNG ẢNH (mép/tâm) chứ không phải của một layer khác.
 */
export interface SnapGuideLine {
  axis: 'x' | 'y';
  pos: number;
  strong: boolean;
  canvas: boolean;
  /** Vạch LƯỚI (BIEN-DOI) — vắng ở mọi đường cũ. */
  luoi?: boolean;
}

/**
 * Một dấu KHOẢNG CÁCH ĐỀU: khoảng trống đo được, vẽ thành thanh hai đầu có mũ.
 * `axis: 'x'` chạy từ x=`from` tới x=`to` ở cao độ y=`cross`; `axis: 'y'` thì ngược lại.
 */
export interface SnapSpacingMark {
  axis: 'x' | 'y';
  from: number;
  to: number;
  cross: number;
}

export interface SnapSolution {
  /** Lượng phải CỘNG vào vị trí tự do để layer về đúng chỗ hít. 0 = trục này để tự do. */
  dx: number;
  dy: number;
  lines: SnapGuideLine[];
  spacing: SnapSpacingMark[];
}

export const NO_SNAP: SnapSolution = { dx: 0, dy: 0, lines: [], spacing: [] };

/** Hộp bao của cả tập — dùng khi kéo NHIỀU layer một lúc (nhóm, hoặc clipping mask kéo theo). */
export function unionBox(boxes: readonly SnapBox[]): SnapBox | null {
  if (!boxes.length) return null;
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const box of boxes) {
    l = Math.min(l, box.cx - box.w / 2);
    t = Math.min(t, box.cy - box.h / 2);
    r = Math.max(r, box.cx + box.w / 2);
    b = Math.max(b, box.cy + box.h / 2);
  }
  return { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
}

const lo = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.cx - b.w / 2 : b.cy - b.h / 2);
const ext = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.w : b.h);
const crossLo = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.cy - b.h / 2 : b.cx - b.w / 2);
const crossExt = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.h : b.w);

interface Cand {
  pos: number;
  canvas: boolean;
  luoi?: boolean;
}

/**
 * Delta nhỏ nhất (có dấu) đưa một trong `refs` về trùng một trong `cands`, hoặc null nếu
 * không có gì trong `limit`.
 *
 * Ứng viên duyệt THEO THỨ TỰ nên đường của KHUNG — được đẩy vào trước — thắng hoà với mép
 * một layer tình cờ nằm cách đúng bằng đó. "Căn vào khung" là ý định mạnh hơn "căn vào cái
 * layer kia", nên hoà thì khung ăn.
 */
function bestDelta(refs: readonly number[], cands: readonly Cand[], limit: number): number | null {
  let best: number | null = null;
  let bestAbs = limit + 1e-9;
  for (const c of cands) {
    for (const r of refs) {
      const d = c.pos - r;
      const a = d < 0 ? -d : d;
      if (a < bestAbs - 1e-9) {
        bestAbs = a;
        best = d;
      }
    }
  }
  return best;
}

/**
 * KHOẢNG CÁCH ĐỀU trên một trục.
 *
 * Khi hộp đang kéo nằm GIỮA hai layer cùng hàng (hoặc cùng cột) và hai khoảng trống gần
 * bằng nhau, đẩy nó về chỗ hai khoảng bằng nhau đúng. Chỉ xét những layer CHỒNG LẤN hộp
 * đang kéo trên trục KIA — ba thứ nằm rải rác khắp khung không phải một hàng, "chia đều"
 * với chúng chỉ là nhiễu.
 *
 * Chép nguyên bài `equalSpacing` của Design Studio, chỉ đổi hệ toạ độ từ (góc trên trái +
 * khổ) sang (tâm + khổ) cho khớp `layerCenter` của app này.
 */
function equalSpacing(
  box: SnapBox,
  neighbours: readonly SnapBox[],
  threshold: number,
  axis: 'x' | 'y',
): { delta: number; marks: SnapSpacingMark[] } | null {
  const pos = lo(box, axis);
  const size = ext(box, axis);
  const cPos = crossLo(box, axis);
  const cSize = crossExt(box, axis);

  const row = neighbours.filter(
    (b) => crossLo(b, axis) < cPos + cSize && crossLo(b, axis) + crossExt(b, axis) > cPos,
  );
  if (row.length < 2) return null;

  const before = row.filter((b) => lo(b, axis) + ext(b, axis) <= pos + threshold);
  const after = row.filter((b) => lo(b, axis) >= pos + size - threshold);
  if (!before.length || !after.length) return null;

  let best: { delta: number; target: number; a: SnapBox; b: SnapBox } | null = null;
  for (const a of before) {
    const aEnd = lo(a, axis) + ext(a, axis);
    for (const b of after) {
      const bStart = lo(b, axis);
      const free = bStart - aEnd - size;
      // Hai layer chồng lên nhau, hoặc không đủ chỗ nhét hộp đang kéo vào giữa.
      if (free < 0) continue;
      const target = aEnd + free / 2;
      const delta = target - pos;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, target, a, b };
    }
  }
  if (!best) return null;

  const mark = (from: number, to: number, other: SnapBox): SnapSpacingMark => {
    // Đặt thanh đo giữa DẢI mà hai hộp thực sự chung nhau, để nó đọc thành "khoảng cách
    // giữa hai cái này" chứ không phải một vạch lạc lõng.
    const a = Math.max(cPos, crossLo(other, axis));
    const b = Math.min(cPos + cSize, crossLo(other, axis) + crossExt(other, axis));
    return { axis, from, to, cross: (a + b) / 2 };
  };

  const aEnd = lo(best.a, axis) + ext(best.a, axis);
  const bStart = lo(best.b, axis);
  return {
    delta: best.delta,
    marks: [mark(aEnd, best.target, best.a), mark(best.target + size, bStart, best.b)],
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỘ GIẢI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * Giải một khung hình của cú kéo.
 *
 * `box` là hộp ở vị trí TỰ DO (chưa hít); `others` là hộp của mọi layer đứng yên đáng để
 * gióng vào. Trả về lượng dịch cần cộng thêm + đúng những đường phải vẽ.
 *
 * Hai trục giải ĐỘC LẬP, nên một layer có thể vừa cưỡi tâm khung theo chiều ngang vừa khoá
 * mép trên vào mép trên của một layer khác.
 */
/**
 * Đích hít tuỳ chọn (BIEN-DOI). Vắng ⇒ hành vi cũ nguyên vẹn (khung + mọi `others`). `khung: false`
 * bỏ sáu vạch của khung; `luoiX/luoiY` = vạch lưới (px khung) — đứng SAU khung và lớp khi hoà (căn vào
 * khung/lớp là ý định rõ hơn căn vào một ô lưới trùng chỗ). Bỏ hít lớp: người gọi truyền `others = []`
 * (khoảng cách đều cũng đọc `others`, tắt theo — «không hít vào lớp» là không cả hai).
 */
export interface DichHit {
  khung?: boolean;
  luoiX?: readonly number[];
  luoiY?: readonly number[];
}

export function solveSnap(
  box: SnapBox,
  others: readonly SnapBox[],
  frameW: number,
  frameH: number,
  dich?: DichHit,
): SnapSolution {
  const hit = snapThresholdPx(frameW, frameH);
  const near = hit * SNAP_NEAR_MUL;

  /* Ứng viên: KHUNG trước (mép trái/tâm/mép phải · mép trên/tâm/mép dưới), rồi sáu vạch
     tương ứng của từng layer khác. Khung đứng trước để thắng hoà — xem `bestDelta`. */
  const coKhung = dich?.khung !== false;
  const xc: Cand[] = coKhung
    ? [
        { pos: 0, canvas: true },
        { pos: frameW / 2, canvas: true },
        { pos: frameW, canvas: true },
      ]
    : [];
  const yc: Cand[] = coKhung
    ? [
        { pos: 0, canvas: true },
        { pos: frameH / 2, canvas: true },
        { pos: frameH, canvas: true },
      ]
    : [];
  for (const b of others) {
    xc.push({ pos: b.cx - b.w / 2, canvas: false }, { pos: b.cx, canvas: false }, { pos: b.cx + b.w / 2, canvas: false });
    yc.push({ pos: b.cy - b.h / 2, canvas: false }, { pos: b.cy, canvas: false }, { pos: b.cy + b.h / 2, canvas: false });
  }
  for (const p of dich?.luoiX ?? []) xc.push({ pos: p, canvas: false, luoi: true });
  for (const p of dich?.luoiY ?? []) yc.push({ pos: p, canvas: false, luoi: true });

  const refsX = [box.cx - box.w / 2, box.cx, box.cx + box.w / 2];
  const refsY = [box.cy - box.h / 2, box.cy, box.cy + box.h / 2];

  const rawDx = bestDelta(refsX, xc, near);
  const rawDy = bestDelta(refsY, yc, near);

  // Vào vùng HÍT thì dính; mới tới vùng GẦN thì chỉ báo, KHÔNG dịch — tay biết mình sắp bị
  // hít mà vẫn còn quyền đặt tự do. Đây là hai mức đã có từ bản cũ, giữ nguyên ý nghĩa.
  const strongX = rawDx !== null && Math.abs(rawDx) <= hit;
  const strongY = rawDy !== null && Math.abs(rawDy) <= hit;
  let dx = strongX ? (rawDx as number) : 0;
  let dy = strongY ? (rawDy as number) : 0;

  /* Khoảng cách đều là ĐƯỜNG LUI, không phải đối thủ: căn mép/tâm là ý định rõ ràng hơn,
     nên chỉ thử chia đều trên trục CHƯA hít được vào cái gì. */
  const spacing: SnapSpacingMark[] = [];
  let spacedX = false;
  let spacedY = false;
  if (!strongX) {
    // Truyền hộp ĐÃ dịch theo trục kia: phép thử "cùng hàng" của trục x đọc toạ độ y, mà y
    // vừa có thể đã bị hít đi vài px. Đọc y cũ là xét nhầm hàng ở đúng ranh giới.
    const r = equalSpacing({ ...box, cy: box.cy + dy }, others, hit, 'x');
    if (r) {
      dx = r.delta;
      spacing.push(...r.marks);
      spacedX = true;
    }
  }
  if (!strongY) {
    const r = equalSpacing({ ...box, cx: box.cx + dx }, others, hit, 'y');
    if (r) {
      dy = r.delta;
      spacing.push(...r.marks);
      spacedY = true;
    }
  }

  /* Vẽ MỌI đường mà hộp đang nằm trên, không chỉ đường thắng: mép chạm layer này còn tâm
     chạm layer kia thì phải thấy cả hai. EPS 0.05 px — sau khi cộng delta có một ref trùng
     ĐÚNG, số còn lại chỉ lệch do sai số dấu phẩy động. */
  const EPS = 0.05;
  const lines: SnapGuideLine[] = [];

  const collect = (
    axis: 'x' | 'y',
    refs: readonly number[],
    delta: number,
    cands: readonly Cand[],
    strong: boolean,
  ) => {
    const moved = refs.map((r) => r + delta);
    const seen = new Set<number>();
    for (const c of cands) {
      if (seen.has(c.pos)) continue;
      if (!moved.some((r) => Math.abs(r - c.pos) <= EPS)) continue;
      seen.add(c.pos);
      lines.push(c.luoi ? { axis, pos: c.pos, strong, canvas: c.canvas, luoi: true } : { axis, pos: c.pos, strong, canvas: c.canvas });
    }
  };

  if (strongX) collect('x', refsX, dx, xc, true);
  else if (!spacedX && rawDx !== null) {
    // Vùng GẦN: chỉ đúng cái vạch sắp hít, vẽ mờ. Không dịch layer nên phải tìm lại đường
    // đó qua chính delta vừa tính (`ref + rawDx` mới trùng ứng viên).
    collect('x', refsX, rawDx, xc, false);
  }
  if (strongY) collect('y', refsY, dy, yc, true);
  else if (!spacedY && rawDy !== null) collect('y', refsY, rawDy, yc, false);

  return { dx, dy, lines, spacing };
}

/* 26/08 — dời từ `components/DesignOverlay.tsx` về đây, cạnh chính kiểu `SnapSolution` mà nó
   so sánh. Thân hàm y nguyên. */
/**
 * Hai lời giải hít có vẽ ra CÙNG một thứ không?
 *
 * Chỉ so phần NHÌN THẤY (đường + thanh đo), không so `dx/dy`: giữ một layer đứng yên trên
 * đường tâm thì `dx` nhích liên tục theo từng pixel con trỏ trong khi màn hình không đổi.
 * So cả `dx` là mất sạch tác dụng của phép so — đúng bài `publish()` của Design Studio.
 */
export function sameGuides(a: SnapSolution, b: SnapSolution): boolean {
  if (a === b) return true;
  if (a.lines.length !== b.lines.length || a.spacing.length !== b.spacing.length) return false;
  for (let i = 0; i < a.lines.length; i++) {
    const x = a.lines[i];
    const y = b.lines[i];
    if (x.axis !== y.axis || x.strong !== y.strong || Math.abs(x.pos - y.pos) > 0.01) return false;
  }
  for (let i = 0; i < a.spacing.length; i++) {
    const x = a.spacing[i];
    const y = b.spacing[i];
    if (
      x.axis !== y.axis ||
      Math.abs(x.from - y.from) > 0.01 ||
      Math.abs(x.to - y.to) > 0.01 ||
      Math.abs(x.cross - y.cross) > 0.01
    ) {
      return false;
    }
  }
  return true;
}
