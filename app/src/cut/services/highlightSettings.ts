/**
 * THAM SỐ SÂU CỦA «DỰNG HIGHLIGHT» — NHỚ THEO MÁY (mũi HL-UX, 29/08/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY — LỜI ĐẠI CA, KHÔNG PHẢI GU CỦA AI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «chế độ build highlight vẫn hiện ra pop-up nhìn rất khó chịu».
 *
 * Hộp thoại cũ (`HighlightPanel`, 771 dòng) chắn cả màn hình để hỏi BẢY câu: nhạc nào · BPM gõ
 * tay · lệch pha · độ dài đích · quét chuyển động · dựng · dựng lại. Bốn trong bảy là tham số
 * NGƯỜI DỰNG ĐẶT MỘT LẦN RỒI QUÊN — chúng không đáng chắn màn hình mỗi lượt. Chúng dời vào
 * Config Hub (đúng chỗ mà watermark đã dời sang), và cửa vào thường ngày rút còn một
 * DẢI HÀNH ĐỘNG ngay dưới khung xem trước.
 *
 * KHOÁ RIÊNG, KHÔNG NHÉT VÀO `fastcut.settings.v1` — ba lý do y hệt `watermarkSettings.ts`, và
 * đọc ở đầu file ấy thay vì chép lại: `PersistedSettings` là hợp đồng của lượt CẮT, vòng tự-lưu
 * chạy theo store Cut, và blob này phải sống được cả khi localStorage bị chặn.
 *
 * KHÔNG KẸP THEO NGHĨA THẨM MỸ Ở ĐÂY. Mỗi trường có một khoảng VẬT LÝ (BPM > 0; volume 0–1;
 * fade ≥ 0) và chỗ kẹp là chỗ dùng — `luoiNhipDeu` từ chối bpm ≤ 0, `bedChoNhom` kẹp volume và
 * fade vào độ dài dải. Đây chỉ lọc «có phải số hữu hạn không», để một blob hỏng không đẩy `NaN`
 * xuống tới `afade=st=NaN`.
 */

import { useSyncExternalStore } from 'react';

/** `nhac` = hết khoảng nhạc In/Out; `tuyChinh` đọc số giây ở `doDaiTuyChinh`. */
export type DoDaiDichHL = '15' | '30' | '60' | '90' | 'nhac' | 'tuyChinh';

export interface ThamSoHighlight {
  /**
   * BPM gõ tay. 0 = ĐỂ MÁY DÒ (không phải «0 nhịp/phút»).
   *
   * Ô này tồn tại vì một lý do đo được, không phải cho đủ bộ: nhạc cưới có rubato, intro không
   * trống, tempo đổi giữa bài — máy đoán sai là chuyện thường, và lúc ấy đây là đường duy nhất
   * còn dựng được. Xem điều 1 ở đầu `core/nhip.ts`.
   */
  bpmTay: number;
  /** Lệch pha, giây. DỜI cả lưới; không dựng lại lưới (xem `luoi` trong dải hành động). */
  phaTay: number;
  /** Độ dài đích mặc định của một lượt dựng. */
  doDaiDich: DoDaiDichHL;
  /** Số giây dùng khi `doDaiDich === 'tuyChinh'`. */
  doDaiTuyChinh: number;
  /** Âm lượng bed, 0–1. */
  amLuong: number;
  /** Fade đầu / cuối bed, giây. Đây là «cắt nhạc ĐÚNG MỘT LẦN ở cuối kèm fade» của hợp đồng. */
  fadeVao: number;
  fadeRa: number;
}

export const THAM_SO_HIGHLIGHT_MAC_DINH: ThamSoHighlight = {
  bpmTay: 0,
  phaTay: 0,
  // 60 s: giữa của ba mốc cũ, và là độ dài reel mà studio giao nhiều nhất (Đại ca chốt 23/08).
  doDaiDich: '60',
  doDaiTuyChinh: 45,
  amLuong: 0.8,
  fadeVao: 1,
  fadeRa: 1.5,
};

const KHOA = 'fastcut.highlight.v1';

function kho(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function so(v: unknown, macDinh: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : macDinh;
}

/** Đọc tham số đã nhớ. Không có / hỏng / localStorage bị chặn ⇒ mặc định. */
export function docThamSoHighlight(): ThamSoHighlight {
  const store = kho();
  if (!store) return THAM_SO_HIGHLIGHT_MAC_DINH;
  let raw: string | null;
  try {
    raw = store.getItem(KHOA);
  } catch {
    return THAM_SO_HIGHLIGHT_MAC_DINH;
  }
  if (!raw) return THAM_SO_HIGHLIGHT_MAC_DINH;
  try {
    const p = JSON.parse(raw) as Partial<ThamSoHighlight> | null;
    if (!p || typeof p !== 'object') return THAM_SO_HIGHLIGHT_MAC_DINH;
    const dd = p.doDaiDich;
    return {
      bpmTay: so(p.bpmTay, THAM_SO_HIGHLIGHT_MAC_DINH.bpmTay),
      phaTay: so(p.phaTay, THAM_SO_HIGHLIGHT_MAC_DINH.phaTay),
      // Chuỗi lạ (bản cũ, tay sửa) rơi về mặc định; số giây custom được lọc riêng bên dưới.
      doDaiDich:
        dd === '15' ||
        dd === '30' ||
        dd === '60' ||
        dd === '90' ||
        dd === 'nhac' ||
        dd === 'tuyChinh'
          ? dd
          : THAM_SO_HIGHLIGHT_MAC_DINH.doDaiDich,
      doDaiTuyChinh: so(
        p.doDaiTuyChinh,
        THAM_SO_HIGHLIGHT_MAC_DINH.doDaiTuyChinh,
      ),
      amLuong: so(p.amLuong, THAM_SO_HIGHLIGHT_MAC_DINH.amLuong),
      fadeVao: so(p.fadeVao, THAM_SO_HIGHLIGHT_MAC_DINH.fadeVao),
      fadeRa: so(p.fadeRa, THAM_SO_HIGHLIGHT_MAC_DINH.fadeRa),
    };
  } catch {
    return THAM_SO_HIGHLIGHT_MAC_DINH;
  }
}

/** Ghi lại. `false` = trình duyệt từ chối lưu (UI nói thật câu đó, không hứa suông). */
export function ghiThamSoHighlight(ts: ThamSoHighlight): boolean {
  /* Bản trong RAM đổi TRƯỚC, rồi mới chạm đĩa: dù localStorage từ chối, mọi người đang nghe
     (dải, ô sidebar) vẫn thấy con số vừa gõ — chỉ có «nhớ sang phiên sau» là hỏng. */
  banNho = ts;
  for (const bao of nguoiNghe) bao();
  const store = kho();
  if (!store) return false;
  try {
    store.setItem(KHOA, JSON.stringify(ts));
    return true;
  } catch {
    return false;
  }
}

/* ── ĐĂNG KÝ NGHE (chuẩn hoá 04/09) ─────────────────────────────────────────────
   Trước đây dải highlight và ô sidebar mỗi bên `doc…()` MỘT LẦN lúc mount; nay ô sidebar là bảng
   chỉnh được, nên hai bên phải nhìn CÙNG một bản. `useSyncExternalStore` cần snapshot ổn định
   theo tham chiếu — vì thế có `banNho`: đọc đĩa đúng một lần, sau đó chỉ `ghi…()` mới đổi nó. */
let banNho: ThamSoHighlight | null = null;
const nguoiNghe = new Set<() => void>();

function chupThamSoHighlight(): ThamSoHighlight {
  if (banNho === null) banNho = docThamSoHighlight();
  return banNho;
}

function dangKyThamSoHighlight(bao: () => void): () => void {
  nguoiNghe.add(bao);
  return () => {
    nguoiNghe.delete(bao);
  };
}

/** Hook: bản tham số ĐANG SỐNG, đổi ngay khi bất kỳ ai gọi `ghiThamSoHighlight`. */
export function useThamSoHighlight(): ThamSoHighlight {
  return useSyncExternalStore(dangKyThamSoHighlight, chupThamSoHighlight, chupThamSoHighlight);
}
