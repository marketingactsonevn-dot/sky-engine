/**
 * KEN BURNS BÁM MẶT (HM-AI-07) — phần BẨN: đọc store, hỏi engine chỗ có mặt, ghi mốc.
 *
 *   clip ──nguồn + giây giữa clip──► engine `POST /mat-khung` (qua `cut/host.ts`, cửa engine DUY NHẤT của Cut)
 *        ──`vungGiu` + `dungKenBurns` (thuần, `core/kenBurns.ts`)──► hai mốc cỡ/x/y
 *        ──`updateSegment` trong MỘT giao dịch lịch sử «Apply Ken Burns»──► đường cong của clip
 *
 * Engine không trả lời / engine cũ / không thấy mặt ⇒ VẪN áp, neo giữa khung, và nói ra (`coMat=false`)
 * — nút không bao giờ im lặng, cũng không chặn vì một bộ dò. Hai khách: nút trong bảng Biến đổi
 * (`BangBienDoiClip`) và hộp «Biến ảnh thành clip» (`HopClipAnh`, áp cho clip vừa nạp). HM-AI-06 (recap)
 * dựng mốc bằng phần thuần, không cần file này.
 */
import { doMatQuaEngine } from '../host';
import { isDesktop } from '../engine';
import { useStore } from '../store/useStore';
import {
  apKenBurns,
  dungKenBurns,
  kieuTheoThu,
  lyDoKhongAp,
  vungGiu,
  type HopChuan,
  type KieuKenBurns,
  type KieuKenBurnsChon,
  type MucBienDo,
} from '../core/kenBurns';
import type { VideoSegment } from '../types';
import { exactTimelineDuration } from '../core/segmentQueries';

/** Nhãn bước hoàn tác — khoá i18n tiếng Anh như mọi nhãn lịch sử của store. */
export const NHAN_AP_KEN_BURNS = 'Apply Ken Burns';

export function duongNguonCua(seg: VideoSegment): string | null {
  const st = useStore.getState();
  const nguon = st.sources.find((s) => s.id === (seg.sourceId ?? st.sources[0]?.id));
  return nguon?.ref?.path ?? null;
}

/**
 * Vùng mặt trên khung ở giây nguồn `giay` của `duong`. `coMat=false` gộp cả «không thấy mặt» lẫn «không
 * hỏi được engine» — với người dựng hai ca cùng một hệ quả: chuyển động hướng vào giữa khung.
 */
export async function vungMatCua(duong: string | null, giay: number): Promise<{ vung: HopChuan | null; coMat: boolean }> {
  if (!isDesktop || !duong) return { vung: null, coMat: false };
  const kq = await doMatQuaEngine(duong, giay);
  const vung = kq.ok ? vungGiu(kq.mat) : null;
  return { vung, coMat: vung !== null };
}

export type KetQuaApKenBurns =
  | { ok: true; coMat: boolean; kieu: KieuKenBurns }
  | { ok: false; loi: string };

/** Áp cho MỘT clip (nút trong bảng Biến đổi). */
export async function apKenBurnsChoClip(
  clipId: string,
  lua: { kieu: KieuKenBurns; huong?: 1 | -1; bienDo: MucBienDo },
): Promise<KetQuaApKenBurns> {
  const truoc = useStore.getState().segments.find((s) => s.id === clipId);
  if (!truoc) return { ok: false, loi: 'This clip is gone.' };
  const lyDo = lyDoKhongAp(truoc.bienDoi);
  if (lyDo) return { ok: false, loi: lyDo };
  const { vung, coMat } = await vungMatCua(duongNguonCua(truoc), (truoc.startTime + truoc.endTime) / 2);

  // Đọc LẠI sau `await`: người dựng có thể đã tỉa/xoá clip trong lúc engine dò.
  const st = useStore.getState();
  const seg = st.segments.find((s) => s.id === clipId);
  if (!seg) return { ok: false, loi: 'This clip is gone.' };
  const lai = lyDoKhongAp(seg.bienDoi);
  if (lai) return { ok: false, loi: lai };
  const kq = dungKenBurns({
    kieu: lua.kieu,
    huong: lua.huong ?? 1,
    bienDo: lua.bienDo,
    giay: exactTimelineDuration(seg),
    vung,
  });
  st.beginHistoryTransaction(NHAN_AP_KEN_BURNS);
  try {
    st.updateSegment(seg.id, { bienDoi: apKenBurns(seg.bienDoi, kq) });
  } finally {
    st.endHistoryTransaction();
  }
  return { ok: true, coMat, kieu: kq.kieu };
}

/**
 * Áp cho mọi clip CHƯA có biến đổi của nguồn `duong` — hộp «Biến ảnh thành clip» gọi sau khi nạp MP4.
 * `thu` = thứ tự ảnh trong lô, để hướng xen kẽ giữa các cảnh. Dò mặt MỘT lần ở giây 0 (clip ảnh: mọi
 * khung như nhau). Trả số clip đã áp.
 */
export async function apKenBurnsChoNguon(
  duong: string,
  lua: { chon: KieuKenBurnsChon; thu: number; bienDo: MucBienDo },
): Promise<number> {
  const { vung } = await vungMatCua(duong, 0);
  const st = useStore.getState();
  const ids = new Set(st.sources.filter((s) => s.ref.path === duong).map((s) => s.id));
  if (ids.size === 0) return 0;
  const idChinh = st.sources[0]?.id;
  const cacClip = st.segments.filter(
    (s) => ids.has(s.sourceId ?? idChinh ?? '') && !s.bienDoi && s.endTime > s.startTime,
  );
  if (cacClip.length === 0) return 0;
  const { kieu, huong } = kieuTheoThu(lua.chon, lua.thu);
  st.beginHistoryTransaction(NHAN_AP_KEN_BURNS);
  try {
    for (const seg of cacClip) {
      const kq = dungKenBurns({ kieu, huong, bienDo: lua.bienDo, vung, giay: exactTimelineDuration(seg) });
      st.updateSegment(seg.id, { bienDoi: apKenBurns(seg.bienDoi, kq) });
    }
  } finally {
    st.endHistoryTransaction();
  }
  return cacClip.length;
}
