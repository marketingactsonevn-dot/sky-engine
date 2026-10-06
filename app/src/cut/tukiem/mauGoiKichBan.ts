/**
 * KỊCH BẢN GÓI MẪU (B-T5, 25/09) — phần THUẦN dùng chung cho trang `?kichban=maugoi` (`doMauGoi.tsx`, chạy
 * trong bản cài) và người lái `scripts/tukiem/chay-do-maugoi.mjs` (Node, `tsx`): dự án mẫu, số đo fixture và
 * con số phải ra. Một nguồn cho cả hai vế, để trang và người lái không cãi nhau về «ô cần mấy giây».
 *
 * DỰ ÁN MẪU (khung 640×360 @ 30, 16:9):
 *   · INTRO (nguồn `S-intro`, TÀI NGUYÊN THIẾT KẾ): clip 0 → 2 s ở thước 0; màu XANH đặc, tiếng câm.
 *   · Ô «Clip khách» (nguồn `S-o`, tư liệu mẫu testsrc2 4 s): clip đọc 0,5 → 3,5 s ở thước 2 ⇒ ô cần 3 s.
 *   · LOGO (lớp ảnh, TÀI NGUYÊN): `logo%03d.png` ĐỎ, cả 0 → 5 s, góc trên-phải — nằm CẠNH một mồi nhử
 *     `logo000.png` XANH khớp khuôn `%03d` (bẫy `image2`, `engine/chepTaiNguyen.ts`).
 *   · NHẠC NỀN (TÀI NGUYÊN): sine 660 Hz 6 s, chỉ dưới intro (0 → 2 s) — để phần giữ khung của ô đo được IM.
 *   · CHỮ: `{{Tên cô dâu}} & {{Tên chú rể}}` trắng, cỡ 44 px@720, tâm (50 %, 80 %), dưới ô (2 → 5 s).
 * TƯ LIỆU KHÁCH: 2 s (NGẮN hơn ô 1 s) — nền đen, một ô trắng chạy ngang ở nửa trên, sine 440 Hz ⇒ «Giữ khung
 * cuối» 1 s, phần giữ im tiếng; tên khách dài ⇒ chữ nhận hộp và xuống dòng trong vùng an toàn.
 *
 * KHÔNG import gì của Tauri — người lái nạp file này bằng `tsx`.
 */
import type { FastCutProject } from '../services/projectSchema';
import { DEFAULT_RENDER_SETTINGS } from '../core/types';
import { tracksMacDinh } from '../core/track';

export const KHUNG_MAU_GOI = { width: 640, height: 360, fps: 30 } as const;
export const TEN_MAU_GOI = 'Cưới T5 · 100%';
export const TEN_O_MAU_GOI = 'Clip khách';
export const ID_NGUON_INTRO = 'S-intro';
export const ID_NGUON_O = 'S-o';

/** Giây của mọi fixture + dự án. `clipO − khach` = phần phải giữ khung cuối. */
export const GIAY_MAU_GOI = {
  intro: 3,
  mauO: 4,
  nhac: 6,
  khach: 2,
  clipIntro: 2,
  vaoO: 0.5,
  clipO: 3,
} as const;
export const GIU_CUOI_MAU_GOI = GIAY_MAU_GOI.clipO - GIAY_MAU_GOI.khach;

export const CHU_MAU_GOI = '{{Tên cô dâu}} & {{Tên chú rể}}';
/** Tên khách dài — rộng hơn vùng an toàn 90 % ở cỡ 44 px@720 ⇒ phải nhận hộp chữ và xuống dòng. */
export const CHU_KHACH_MAU_GOI: Readonly<Record<string, string>> = {
  'Tên cô dâu': 'Nguyễn Thị Phương Thảo Hoàng Yến',
  'Tên chú rể': 'Trần Minh Khôi Đức Tuấn Anh',
};

/** Tên file gốc trên đĩa — logo có `%03d` và mồi nhử khớp khuôn nằm cạnh. */
export const TEP_GOC_MAU_GOI = {
  intro: 'intro.mp4',
  logo: 'logo%03d.png',
  moiNhu: 'logo000.png',
  nhac: 'nhac-nen.m4a',
  mauO: 'mau-o.mp4',
} as const;

export interface DuongGocMauGoi {
  intro: string;
  logo: string;
  nhac: string;
  mauO: string;
}

/** Vị trí + cỡ của logo — người lái đọc màu ở tâm hộp này trên file ra. */
export const LOGO_MAU_GOI = { positionX: 88, positionY: 14, heightPercent: 20 } as const;
export const CHU_VI_TRI_MAU_GOI = { positionX: 50, positionY: 80, fontSize: 44 } as const;

/**
 * Dự án mẫu như Boss dựng tay trước khi «Lưu làm mẫu». `kichThuoc` = byte thật của từng file (trang hỏi
 * Rust); vắng thì 0 — `applyProjectDocument` probe lại mọi nguồn.
 */
export function duAnMauGoi(g: DuongGocMauGoi, kichThuoc: Partial<Record<keyof DuongGocMauGoi, number>> = {}): FastCutProject {
  const G = GIAY_MAU_GOI;
  const ten = (p: string) => p.split(/[\\/]/).pop() ?? p;
  return {
    format: 'fastcut-project',
    version: 4,
    savedAt: '2026-09-25T00:00:00.000Z',
    appVersion: 'kichban-maugoi',
    sources: [
      { id: ID_NGUON_INTRO, path: g.intro, name: ten(g.intro), sizeBytes: kichThuoc.intro ?? 0 },
      { id: ID_NGUON_O, path: g.mauO, name: ten(g.mauO), sizeBytes: kichThuoc.mauO ?? 0 },
    ],
    csvFileName: '',
    segments: [
      { id: 'i0', tag: 'INTRO', startTime: 0, endTime: G.clipIntro, timelineStart: 0, isRetained: true,
        sourceId: ID_NGUON_INTRO, overlayIds: ['logo'], musicIds: ['m-bed'] },
      { id: 'o1', tag: 'KHACH', startTime: G.vaoO, endTime: G.vaoO + G.clipO, timelineStart: G.clipIntro, isRetained: true,
        sourceId: ID_NGUON_O, overlayIds: ['t1'], musicIds: [] },
    ],
    overlays: [
      { id: 'logo', type: 'image', text: ten(g.logo), sourcePath: g.logo, startTime: 0, duration: G.clipIntro + G.clipO,
        ...LOGO_MAU_GOI, opacity: 1 },
      { id: 't1', type: 'text', text: CHU_MAU_GOI, startTime: G.clipIntro, duration: G.clipO, ...CHU_VI_TRI_MAU_GOI,
        color: '#ffffff', opacity: 1 },
    ],
    musicTracks: [
      { id: 'm-bed', title: 'Nhạc nền', audioUrl: '', startTime: 0, duration: G.clipIntro, volume: 1, isMuted: false,
        sourcePath: g.nhac, sourceDurationSec: G.nhac },
    ],
    tracks: tracksMacDinh(),
    cutSettings: { ...DEFAULT_RENDER_SETTINGS },
    autoSnapping: true,
    mainTrackMagnet: false,
    previewFraming: '16:9',
  } as FastCutProject;
}

/** Cấu hình một lượt mở app — người lái ghi vào `SKY_SELFTEST_FIXTURE[0]`. */
export interface CauHinhMauGoi {
  nhanh: 'maugoi';
  pha: 'xuat' | 'nhap' | 'dung';
  /** `HOME` người lái đặt cho tiến trình app — `appDataDir` PHẢI nằm dưới nó, không thì trang DỪNG trước khi ghi. */
  hoSo: string;
  /** Thư mục chứa file gốc (xuất) — trang báo mọi đường còn trỏ vào đây. */
  gocDir: string;
  goc?: DuongGocMauGoi;
  kichThuoc?: Partial<Record<keyof DuongGocMauGoi, number>>;
  /** Pha xuat: thư mục cha nơi gói được tạo. */
  goiRoot?: string;
  /** Pha nhap: file `<tên>.mau-dung.json` của gói. */
  goiJson?: string;
  /** Pha dung: thư mục gói (đã bị dời đi) — trang báo nếu kế hoạch còn trỏ vào nó. */
  goiDir?: string;
  /** Pha dung: id mẫu mà pha nhap đã thêm vào thư viện. */
  idMau?: string;
  /** Pha dung: tư liệu khách (ngắn hơn ô). */
  khach?: string;
  /** Pha dung: thư mục file ra. */
  outputDir?: string;
}
