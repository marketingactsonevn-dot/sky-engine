/**
 * GỢI Ý ĐIỂM CẮT KHI CHƯA CÓ CSV — store tí hon + đường áp DUY NHẤT (HM-FC-21 + HM-AI-14).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO MỘT STORE RIÊNG, KHÔNG PHẢI MỘT TRƯỜNG TRONG `useStore.ts`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Kết quả quét là TRI THỨC VỀ FILE (file này có cắt cảnh ở 7,0 s, đen từ 9 s tới hết), không phải
 * một quyết định dựng: nó không vào lịch sử undo, không vào file dự án, không vào con dấu clip —
 * đúng lẽ `congCu.ts` đã ghi (mỗi `set()` của store cut list đi qua lịch sử và chữ ký xuất của nó).
 * Khoá theo ĐƯỜNG DẪN FILE chứ không theo id nguồn: hai nguồn trỏ cùng một file là cùng một tri thức,
 * và dải «Dựng highlight» (`HighlightBar`) quét cùng file ấy cũng ghi vào ĐÂY — một lượt quét, hai
 * khách dùng, không có bản thứ hai của «file X có cảnh ở đâu».
 *
 * MỖI SELECTOR TRẢ ĐÚNG MỘT TRƯỜNG (§I-bis-3, gate `check:selectors`). `theoDuong` là một `Map` thay
 * NGUYÊN mỗi lần ghi, nên tham chiếu ổn định giữa hai lượt `set` không liên quan.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐƯỜNG ÁP — `apGoiYCat`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Chẻ ở mốc NGUỒN bằng CHÍNH `splitSegmentAt` của store (luật tên `Clip 01…`/`_P1`, màu, tốc độ,
 * đường cong biến đổi — một bản duy nhất), rồi bỏ tick các mảnh nằm trọn trong vùng đen bằng
 * `updateSegment`. Tất cả trong MỘT giao dịch lịch sử ⇒ một ⌘Z trả về đúng trước lúc bấm. Nguồn chưa
 * quét, file không có mốc nào ⇒ không đụng một clip nào, không đẩy mục lịch sử nào (IDENTITY).
 * W02 (25/09): «Chẻ theo cảnh» KHÔNG chẻ ở cắt cảnh rơi giữa lời khi lời của file đã biết (khối W02 dưới).
 */
import { create } from 'zustand';

import {
  ganVungLoi,
  gomLoi,
  laDoanDen,
  mocCanChe,
  mocTrenTimeline,
  vungDenCanBo,
  type CheDoChe,
  type GoiYCat,
  type LoiCuaFile,
} from '../core/ranhCanh';
import type { VungLoiNguon } from '../core/vungLoi';
import { MIN_SEGMENT_SEC, giayThuocTaiNguon } from '../core/segmentQueries';
import type { VideoSegment } from '../types';
import { sourceOf, type SourceEntry } from './sources';
import { useStore } from './useStore';

/** Một câu để nút nói ra: khoá tiếng Anh (khoá i18n) + biến. */
export interface LoiGoiY {
  khoa: string;
  bien?: Record<string, string | number>;
}

interface GoiYCatState {
  /** Đường dẫn file → gợi ý đã qua luật `core/ranhCanh.ts`. Rỗng = chưa quét gì. */
  theoDuong: ReadonlyMap<string, GoiYCat>;
  /** Lượt quét của nút timeline đang chạy. */
  dangQuet: boolean;
  /** 0–99 khi biết tổng; `null` khi không biết (thanh sọc «đang chạy»). */
  tienDo: number | null;
  /** Tên file đang quét — hiện trên nút. */
  tenDangQuet: string;
  /**
   * Câu lỗi / huỷ gần nhất, dạng KHOÁ i18n + biến (dịch lúc vẽ, nên đổi ngôn ngữ giữa chừng vẫn
   * đúng); `null` = không có gì để nói.
   */
  loi: LoiGoiY | null;
  datDangQuet: (dang: boolean) => void;
  datTienDo: (phanTram: number | null, ten: string) => void;
  datLoi: (loi: LoiGoiY | null) => void;
  /** Gộp kết quả MỚI vào bảng (file quét lại thì thay, file khác giữ nguyên). */
  ghiKetQua: (moi: ReadonlyMap<string, GoiYCat>) => void;
  /** Bỏ mọi gợi ý — mốc trên thước và nam châm biến mất. */
  xoaHet: () => void;
}

export const useGoiYCat = create<GoiYCatState>((set, get) => ({
  theoDuong: new Map(),
  dangQuet: false,
  tienDo: null,
  tenDangQuet: '',
  loi: null,
  datDangQuet: (dang) => set({ dangQuet: dang }),
  datTienDo: (phanTram, ten) => set({ tienDo: phanTram, tenDangQuet: ten }),
  datLoi: (loi) => set({ loi }),
  ghiKetQua: (moi) => {
    if (moi.size === 0) return;
    const gop = new Map(get().theoDuong);
    for (const [k, v] of moi) gop.set(k, v);
    set({ theoDuong: gop });
  },
  xoaHet: () => set({ theoDuong: new Map(), loi: null }),
}));

/** Đường dẫn file của một clip, '' khi nguồn chưa có đường (bản web, nguồn đã gỡ). */
export function duongCuaClip(sources: readonly SourceEntry[], seg: Pick<VideoSegment, 'sourceId'>): string {
  return sourceOf(sources, seg)?.ref.path ?? '';
}

/**
 * Mốc gợi ý trên TIMELINE (giây) cho thước và nam châm. Rỗng khi chưa quét — `collectSnapEdges`
 * gọi hàm này mỗi lần CẦM một món, nên nhánh rỗng phải rẻ (một `size === 0`).
 */
export function mocGoiYTrenTimeline(
  theoDuong: ReadonlyMap<string, GoiYCat>,
  segments: readonly VideoSegment[],
  sources: readonly SourceEntry[],
): number[] {
  if (theoDuong.size === 0) return [];
  return mocTrenTimeline(theoDuong, segments, (seg) => duongCuaClip(sources, seg));
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * W02 · LỜI ĐÃ BIẾT → GỢI Ý CẮT — gắn lúc DÙNG, không lúc quét
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Vùng lời sống trên băng phụ đề của clip (`BangPhuDe.vungLoi`, giờ nguồn — lượt «Nghe ra chữ» cất). Bảng
 * `theoDuong` ở trên KHÔNG mang nó: nghe phụ đề SAU khi quét thì gợi ý vẫn phải biết, và ⌘Z một lượt nghe thì
 * gợi ý phải quên — nên lời được gom lại từ `segments` mỗi lần đọc (`goiYKemLoi`), không chép sang bảng.
 * Chưa clip nào có bản ghi ⇒ trả CHÍNH bảng vào (IDENTITY, một vòng `some` rẻ).
 */

/** Lời đã biết theo ĐƯỜNG file, gom từ mọi clip có `subtitles.vungLoi`. Rỗng khi chưa có lượt nghe nào để lại. */
export function loiTheoDuong(
  segments: readonly VideoSegment[],
  sources: readonly SourceEntry[],
): Map<string, LoiCuaFile> {
  const banGhi = new Map<string, VungLoiNguon[]>();
  for (const seg of segments) {
    const v = seg.subtitles?.vungLoi;
    if (!v || seg.isGroup) continue;
    const d = duongCuaClip(sources, seg);
    if (!d) continue;
    const ds = banGhi.get(d);
    if (ds) ds.push(v);
    else banGhi.set(d, [v]);
  }
  const ra = new Map<string, LoiCuaFile>();
  for (const [d, ds] of banGhi) {
    const loi = gomLoi(ds);
    if (loi) ra.set(d, loi);
  }
  return ra;
}

/**
 * Bảng gợi ý ĐÃ GẮN LỜI (`ganVungLoi`) cho mọi file có lời đã biết. Không file nào có ⇒ trả CHÍNH `theoDuong`
 * (cùng tham chiếu — mọi đường đọc chạy y hệt trước W02).
 */
export function goiYKemLoi(
  theoDuong: ReadonlyMap<string, GoiYCat>,
  segments: readonly VideoSegment[],
  sources: readonly SourceEntry[],
): ReadonlyMap<string, GoiYCat> {
  if (theoDuong.size === 0 || !segments.some((s) => s.subtitles?.vungLoi)) return theoDuong;
  const loi = loiTheoDuong(segments, sources);
  let ra: Map<string, GoiYCat> | null = null;
  for (const [d, g] of theoDuong) {
    const moi = ganVungLoi(g, loi.get(d));
    if (moi === g) continue;
    ra ??= new Map(theoDuong);
    ra.set(d, moi);
  }
  return ra ?? theoDuong;
}

/** Kết quả một lượt áp — để nút nói ra đúng cái vừa làm. */
export interface KetQuaApGoiY {
  /** Số nhát chẻ thật sự xảy ra. */
  soNhat: number;
  /** Số mảnh đen vừa bị bỏ tick. */
  soBoDen: number;
  /**
   * W02 — số nhát «Chẻ theo cảnh» đã KHÔNG chẻ vì rơi giữa lời (mỗi clip phủ mốc ấy tính một). Chỉ có mặt khi
   * có lời đã biết cho ít nhất một file trong bảng; vắng = không có dữ liệu lời (kết quả y hệt trước W02).
   */
  soBoQuaLoi?: number;
}

/**
 * ÁP GỢI Ý lên timeline — xem khối «ĐƯỜNG ÁP» đầu file.
 *
 * Mốc được đổi sang giây timeline cho TỪNG clip đang phủ nó (một mốc nguồn có thể nằm trong hai
 * clip nếu người dựng đã nhân bản) qua `rateCuaClip`, đúng phép đổi `splitInto` làm ngược lại. Đọc
 * lại `segments` sau MỖI nhát: nhát trước thay clip bằng hai nửa id mới, nên danh sách cũ không còn
 * đúng. Hàng nhóm (`isGroup`) không bao giờ bị chẻ — nửa hàng nhóm không còn là hàng nhóm.
 */
export function apGoiYCat(cheDo: CheDoChe, theoDuong?: ReadonlyMap<string, GoiYCat>): KetQuaApGoiY {
  const bangGoc = theoDuong ?? useGoiYCat.getState().theoDuong;
  const ketQua: KetQuaApGoiY = { soNhat: 0, soBoDen: 0 };
  if (bangGoc.size === 0) return ketQua;

  const ban = useStore.getState();
  /* W02: gắn lời đã biết (từ băng phụ đề các clip) — không có ⇒ CHÍNH bảng cũ, không trường mới nào trên kết quả. */
  const bang = goiYKemLoi(bangGoc, ban.segments, ban.sources);
  if (bang !== bangGoc) ketQua.soBoQuaLoi = 0;
  const moc = new Map<string, number[]>();
  const den = new Map<string, ReturnType<typeof vungDenCanBo>>();
  for (const [duong, goiY] of bang) {
    moc.set(duong, mocCanChe(goiY, cheDo));
    den.set(duong, vungDenCanBo(goiY, cheDo));
    if (cheDo !== 'canh' || ketQua.soBoQuaLoi === undefined) continue;
    for (const c of goiY.cat) {
      if (c.trongLoi !== true) continue;
      ketQua.soBoQuaLoi += ban.segments.filter(
        (seg) =>
          !seg.isGroup &&
          duongCuaClip(ban.sources, seg) === duong &&
          c.t > seg.startTime + MIN_SEGMENT_SEC &&
          c.t < seg.endTime - MIN_SEGMENT_SEC,
      ).length;
    }
  }
  // Không có gì để làm thì KHÔNG mở giao dịch: một mục lịch sử rỗng là một ⌘Z bấm vào khoảng không.
  const coViec = ban.segments.some((seg) => {
    if (seg.isGroup) return false;
    const d = duongCuaClip(ban.sources, seg);
    return (moc.get(d)?.length ?? 0) > 0 || (den.get(d)?.length ?? 0) > 0;
  });
  if (!coViec) return ketQua;

  // Hai lời gọi với nhãn LITERAL (không toán tử ba ngôi): `check:i18n` quét đúng dạng này để đòi bản VI.
  if (cheDo === 'canh') ban.beginHistoryTransaction('Split at scene cuts');
  else ban.beginHistoryTransaction('Drop black head and tail');
  try {
    for (const [duong, cacMoc] of moc) {
      for (const m of cacMoc) {
        const { segments, sources } = useStore.getState();
        const trung = segments.filter(
          (seg) =>
            !seg.isGroup &&
            duongCuaClip(sources, seg) === duong &&
            m > seg.startTime + MIN_SEGMENT_SEC &&
            m < seg.endTime - MIN_SEGMENT_SEC,
        );
        for (const seg of trung) {
          const truoc = useStore.getState().segments.length;
          useStore.getState().splitSegmentAt(seg.id, giayThuocTaiNguon(seg, m));
          if (useStore.getState().segments.length > truoc) ketQua.soNhat += 1;
        }
      }
    }
    const { segments, sources } = useStore.getState();
    for (const seg of segments) {
      if (seg.isGroup || seg.isSource || !seg.isRetained) continue;
      const vung = den.get(duongCuaClip(sources, seg));
      if (!vung || !laDoanDen(vung, seg.startTime, seg.endTime)) continue;
      useStore.getState().updateSegment(seg.id, { isRetained: false });
      ketQua.soBoDen += 1;
    }
  } finally {
    // Mọi mốc đều quá sát mép clip (< `MIN_SEGMENT_SEC`) và không mảnh đen nào ⇒ HUỶ giao dịch
    // (trả snapshot, bỏ mục) thay vì đóng: đóng là để lại một mục lịch sử không đổi gì mà còn xoá redo.
    if (ketQua.soNhat === 0 && ketQua.soBoDen === 0) useStore.getState().cancelHistoryTransaction();
    else useStore.getState().endHistoryTransaction();
  }
  return ketQua;
}
