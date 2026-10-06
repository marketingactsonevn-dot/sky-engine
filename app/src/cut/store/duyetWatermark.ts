/**
 * LƯỢT DUYỆT XOÁ WATERMARK — store TÍ HON dùng chung cho hai mảnh vỏ của một công cụ (04/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO CÓ FILE NÀY — LỆNH ĐẠI CA SÁNG 04/09, SAU KHI XEM BẢN 2.0
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Remove watermark cần được design lại giống Build highlight.» Bản 2.0: Highlight là một THANH
 * ngang dưới khung xem trước; Watermark là một KHUNG lớn thay khung xem trước, có thanh tiêu đề
 * riêng, callout riêng, hàng đợi riêng — hai công cụ cạnh nhau, hai giải phẫu. Nay Watermark
 * cũng là một thanh cùng khuôn (`WatermarkBar.tsx`, em của thẻ khung xem trước, ngang hàng với
 * `HighlightBar`) còn phần HÌNH (khung hình + hộp vùng + thanh tua) ở lại TRÊN thẻ khung xem
 * trước (`WatermarkStage.tsx`). Hai mảnh ấy là hai cây con ANH EM trong `CutWorkspace` — không
 * có quan hệ cha–con để truyền prop — nên trạng thái của lượt duyệt (lô clip, clip đang xem,
 * đang dò, lỗi) phải sống ở một chỗ cả hai với tới được: đây.
 *
 * KHÔNG nhét vào `congCu.ts` (store ấy chỉ giữ NGUYÊN THUỶ — §I-bis-3 — để không lượt `set()`
 * nào làm thanh timeline vẽ thừa), và KHÔNG nhét vào `useStore.ts` (store của cut list: mỗi
 * `set()` đi qua `recordHistory`; một lô clip đang duyệt lẫn vào đó là rác cho ⌘Z).
 *
 * MỌI LUẬT của lượt duyệt vẫn ở `core/watermark.ts` (thuần). File này chỉ là CHỖ GIỮ + các hành
 * động gọi đúng hàm thuần ấy. Người đọc: chọn TỪNG TRƯỜNG (`useDuyetWatermark((s) => s.clips)`)
 * — tham chiếu có sẵn trong store, không dựng mảng mới (luật `check:selectors`).
 *
 * File export MỘT giá trị runtime (`useDuyetWatermark`) — §I-bis-2 (Fast Refresh).
 */
import { create } from 'zustand';
import {
  chinhVung,
  themVungTay,
  vungGoiY,
  xoaVung,
  type ClipWatermark,
  type Vung,
} from '../core/watermark';

interface DuyetWatermarkState {
  /** Lô clip của lượt duyệt hiện tại — dựng lại mỗi lần bấm nút trên thanh timeline. */
  clips: ClipWatermark[];
  /** Clip đang xem trên khung hình. */
  idHienTai: string | null;
  /** Lượt dò đang chạy trong Rust. */
  dangDo: boolean;
  /** Lỗi của CẢ lượt (IPC ném) — khác «engine nói clip này hỏng» (đó là `pha: 'hong'`). */
  loi: string | null;
  /** Mục engine từ chối ở lượt xếp hàng gần nhất: [đường dẫn, vì sao]. */
  tuChoi: Array<[string, string]>;
  /**
   * Mốc do PLAYHEAD chỉ định (mũi WM-UI (B), 29/08). `null` = Đại ca chưa rê timeline trong lượt
   * này ⇒ khung đứng ở mẫu GIỮA máy dò đã chấm. Object nhỏ, chỉ khung hình đọc.
   */
  theoDoi: { id: string; giay: number } | null;

  /** Bắt đầu một lượt: lô mới, xem clip đầu, quên playhead cũ, xoá lỗi cũ. */
  batDauLuot: (clips: ClipWatermark[]) => void;
  datDangDo: (v: boolean) => void;
  datLoi: (loi: string | null) => void;
  datTuChoi: (ds: Array<[string, string]>) => void;
  /** Cửa cập nhật chung — nhận hàm để cập nhật từ bản MỚI NHẤT, như `setClips(cu => …)`. */
  capNhatClips: (f: (cu: ClipWatermark[]) => ClipWatermark[]) => void;
  chonClip: (id: string | null) => void;
  /** Nhảy `buoc` clip (±1) trong lô, kẹp ở hai đầu. */
  doiClip: (buoc: number) => void;
  /** Gạt clip đang xem khỏi lô — KHÔNG phải xoá file, chỉ là «đừng đụng vào clip này». */
  boQuaClip: () => void;
  /** Vẽ tay một hộp gợi ý (góc dưới-phải) cho clip đang xem — lối ra của pha `khongThay`. */
  veTay: () => void;
  chinhHop: (clipId: string, chiSo: number, vung: Vung) => void;
  xoaHop: (clipId: string, chiSo: number) => void;
  themHop: (clipId: string, vung: Vung) => void;
  /**
   * Playhead rê sang nguồn `id` ở giây `giay`: đổi clip đang xem khi và chỉ khi nguồn ấy còn
   * trong lô (rê qua clip đã «Bỏ qua» thì khung giữ nguyên clip cũ — nhảy tới một clip đã bị
   * gạt là dựng lại thứ vừa bị gạt), và ghi mốc theo dõi.
   */
  theoPlayhead: (id: string, giay: number) => void;
}

export const useDuyetWatermark = create<DuyetWatermarkState>((set) => ({
  clips: [],
  idHienTai: null,
  dangDo: false,
  loi: null,
  tuChoi: [],
  theoDoi: null,

  batDauLuot: (clips) =>
    set({ clips, idHienTai: clips[0]?.id ?? null, theoDoi: null, loi: null, tuChoi: [] }),
  datDangDo: (dangDo) => set({ dangDo }),
  datLoi: (loi) => set({ loi }),
  datTuChoi: (tuChoi) => set({ tuChoi }),
  capNhatClips: (f) => set((s) => ({ clips: f(s.clips) })),
  chonClip: (idHienTai) => set({ idHienTai }),
  doiClip: (buoc) =>
    set((s) => {
      const i = s.clips.findIndex((c) => c.id === s.idHienTai);
      if (i < 0 || s.clips.length === 0) return s;
      const j = Math.min(s.clips.length - 1, Math.max(0, i + buoc));
      return { idHienTai: s.clips[j].id };
    }),
  boQuaClip: () =>
    set((s) => {
      const i = s.clips.findIndex((c) => c.id === s.idHienTai);
      if (i < 0) return s;
      const conLai = s.clips.filter((c) => c.id !== s.idHienTai);
      return {
        clips: conLai,
        idHienTai: conLai.length === 0 ? null : conLai[Math.min(i, conLai.length - 1)].id,
      };
    }),
  veTay: () =>
    set((s) => {
      const clip = s.clips.find((c) => c.id === s.idHienTai);
      if (!clip || clip.width === 0) return s;
      const goiY = vungGoiY(clip.width, clip.height);
      return { clips: s.clips.map((c) => (c.id === clip.id ? themVungTay(c, goiY) : c)) };
    }),
  chinhHop: (clipId, chiSo, vung) =>
    set((s) => ({ clips: s.clips.map((c) => (c.id === clipId ? chinhVung(c, chiSo, vung) : c)) })),
  xoaHop: (clipId, chiSo) =>
    set((s) => ({ clips: s.clips.map((c) => (c.id === clipId ? xoaVung(c, chiSo) : c)) })),
  themHop: (clipId, vung) =>
    set((s) => ({ clips: s.clips.map((c) => (c.id === clipId ? themVungTay(c, vung) : c)) })),
  theoPlayhead: (id, giay) =>
    set((s) => ({
      idHienTai: s.clips.some((c) => c.id === id) ? id : s.idHienTai,
      theoDoi: { id, giay },
    })),
}));
