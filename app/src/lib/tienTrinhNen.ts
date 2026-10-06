/**
 * TIẾN TRÌNH NỀN — một sổ nhỏ cấp app cho «việc còn chạy sau khi panel đã đóng» (WM-02, 10/09;
 * mở thành sổ NHIỀU Ô ở HM-AI-02 + HM-KT-26).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO Ở TẦNG APP CHỨ KHÔNG Ở TRONG WORKSPACE
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Lô xoá watermark chạy trong Rust và sống lâu hơn cả panel lẫn workspace Fast Cut (xem đầu
 * `cut/services/watermarkService.ts`). Người dùng bấm Clean, đóng panel, nhảy sang Retouch —
 * và không còn một dấu hiệu nào trên màn rằng máy đang ghi file. Brief §6.2: *«hiện một chip
 * nhỏ ở vùng trạng thái chung»*, và vùng chung của app là `<Header>`, thứ cả bốn workspace
 * cùng vẽ. Header không được import từ `cut/` (host không phụ thuộc workspace), nên cầu là
 * sổ này: nguồn GHI, Header ĐỌC, không ai biết ai.
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * NHIỀU Ô — vì sao một ô không đủ nữa
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Bản đầu (WM-02) giữ MỘT biến `hienTai`: đúng khi chỉ có lô watermark ghi vào. Sổ nay nhận thêm
 * MiniMax (sinh + phóng to + tải gói model), sd-cli sinh ảnh, whisper nghe chữ và sổ tải model
 * của Config Hub — và hai việc chạy cùng lúc là chuyện thường (MiniMax render 15 phút trong lúc
 * Config Hub tải model). Một ô thì việc bắt đầu SAU đè mất chip của việc trước: người dùng
 * tưởng việc trước đã xong. Nay mỗi việc một Ô, khoá bằng `khoa` (mặc định = `loai`; MiniMax
 * sinh và phóng to là hai ô cùng loại). `check:shell:tientrinh` §5–§11 ghim điều này, và các
 * phép ấy ĐỎ trên bản một ô (đo 24/09, gate chạy trên sổ một ô: 12/34 đỏ — «watermark vẫn là W sau
 * khi MiniMax mở lô» thấy M, «cờ ẩn sd-cli giấu luôn watermark», «xoaNgay() xoá ô tải model»).
 *
 * API CŨ GIỮ NGUYÊN CHỮ KÝ (mặt tiền cho watermark): `batDau` · `capNhat` · `ketThuc` ·
 * `xoaNgay` · `datAn` · `tienTrinhNen` · `onTienTrinhNen`. Tham số mới đều TUỲ CHỌN và mặc định
 * là `'watermark'`, nên `watermarkSwap.ts` và bốn nhóm phép cũ của gate chạy không sửa một chữ.
 *
 * MÃ LÔ CHẶN CALLBACK CŨ. Mỗi lô một `id` tăng dần, DUY NHẤT TRÊN CẢ SỔ. Mỗi Ô chỉ nhận lời của
 * ĐÚNG mã lô nó đang giữ — tức «mã lô chặn callback cũ» chạy theo TỪNG ô, không theo một con số
 * «lô mới nhất» chung. Cái bẫy của bản một-bộ-đếm-một-mốc là: lô MiniMax mới mở làm lô watermark
 * đang chạy thành «cũ», mọi `capNhat` của watermark bị nuốt — gate §6 đỏ trên đúng khuôn ấy.
 * `ketThuc(id)` của một lô đã bị thay chỗ là no-op — không thì hẹn giờ 5 s của lô cũ ẩn mất chip
 * của lô mới (đúng ca brief nêu tên: «timer batch cũ không được ẩn chip của batch mới»).
 *
 * HAI MỐC ĐỘC LẬP của brief: chip kết quả tự ẩn sau **5 giây tính từ trạng thái terminal**;
 * model nhả sau 90 giây là chuyện của Rust, không liên quan sổ này.
 *
 * SỔ NÀY CHỈ HIỂN THỊ. «App có đang bận không» (hỏi trước khi thoát, chặn khởi động lại engine)
 * vẫn do `dang_ban()` bên Rust quyết — không đẻ nguồn sự thật thứ hai cho câu ấy. Mỗi nguồn ghi
 * là một GƯƠNG của trạng thái nguồn đã có (store MiniMax, sổ tải model, lượt sd-cli, lượt nghe),
 * không tự suy ra tiến độ: MiniMax đọc `genPercent` (đã qua `overallPercent`), không tính lại.
 *
 * NHỊP PHÁT (bất biến §A-13 + luật «không polling»): sổ không có vòng hỏi nào; nó chỉ PHÁT khi
 * nguồn ghi một giá trị KHÁC. Phần trăm làm tròn về số nguyên trước khi so, và một thay đổi CHỈ
 * phần trăm được gom tối đa `NHIP_PHAN_TRAM_MS` một lần mỗi ô (hẹn một lượt phát bù, một phát, để
 * con số cuối không bị kẹt). Cửa sổ BỊ CHE (`biChe()` của `nhipKhiHien.ts` — một tay cầm) thì
 * đổi-chỉ-phần-trăm không phát gì, chỉ ghi nợ; cửa sổ hiện lại là trả nợ một lần. Nhãn/pha đổi
 * thì phát ngay — vài lần một lô.
 *
 * CẢNH BÁO «CÓ VẺ ĐỨNG» (HM-AI-10 + HM-KT-09). Rust canh khoảng im giữa hai dòng tiến độ của
 * mỗi việc dài theo NGƯỠNG CỦA PHA (`src-tauri/src/giamsat.rs`) và chỉ phát khi mức đổi; người nghe
 * duy nhất là `lib/canhTreo.ts`, nó gắn `canh` vào ĐÚNG Ô qua `datCanh`. Sổ không tự đo gì. Việc
 * đang bị cảnh báo thì LUÔN hiện — kể cả khi loại của nó đang bị ẩn (`datAn`) hay đang đứng ở
 * workspace của nó (`anTrongWorkspace`): panel ở đó in phần trăm, không in «đã im 8 phút». Lô mới
 * / kết thúc ⇒ `canh` mất theo ô. Sổ KHÔNG giết gì (quyết định 32c): nút Huỷ trên chip gọi `huy`
 * của người ghi — đúng lệnh huỷ sẵn có của nguồn.
 *
 * FILE NÀY CHỈ NHẬP `nhipKhiHien.ts` (file ấy không nhập gì): gate `tsx` nạp thẳng nó (store
 * của vỏ app đọc `import.meta.env` lúc import và làm chết gate — cùng bẫy `minimax/hostShell.ts`).
 */
import { biChe as biCheThat } from './nhipKhiHien';

export type PhaTienTrinh = 'chay' | 'xong';

/** Các NHÓM việc nền. Thêm một loại = thêm một nguồn ghi THẬT; không khai loại chưa có người ghi. */
export type LoaiViecNen = 'watermark' | 'minimax' | 'sdcpp' | 'phude' | 'model';

/** Workspace chứa panel của việc — trùng `Workspace` của `lib/types.ts` (sổ không import nó). */
export type WorkspaceNen = 'retouch' | 'cut' | 'download' | 'minimax';

export interface TienTrinhNen {
  /** Mã lô — tăng dần, duy nhất trên cả sổ, dùng để chặn callback/hẹn giờ của lô cũ. */
  id: number;
  /** Nhóm việc — quyết cờ ẩn (`datAn`) và thứ tự trên header. */
  loai: LoaiViecNen;
  /** Ô trong sổ. Mặc định = `loai`; hai việc cùng loại chạy song song thì khác khoá. */
  khoa: string;
  pha: PhaTienTrinh;
  /**
   * Nhãn ngắn hiện trên chip: «Xóa watermark · 2/4» · «Đang tạo video» · «Xong 3/4 · 1 lỗi».
   * KHÔNG chứa phần trăm: nhãn nằm trong vùng `aria-live` (xem đầu `ChipTienTrinhNen.tsx`).
   */
  nhan: string;
  /** Câu đầy đủ cho `title`/trình đọc màn hình. */
  chiTiet?: string;
  /** 0–100 khi backend có số đúng; `null` = không đo được (chip vẽ spinner trần). */
  phanTram: number | null;
  /** Kết cục của pha `xong`, để chip chọn tone. */
  ketCuc?: 'ok' | 'loi' | 'dung';
  /**
   * Workspace chứa panel của việc. Có thì chip đổi workspace QUA CỬA CÓ CANH của vỏ app
   * (`switchWorkspace` — từ chối khi Cut đang render / Download đang tải) TRƯỚC khi gọi `moLai`;
   * cửa từ chối thì `moLai` không chạy. Không có thì chip chỉ gọi `moLai`.
   */
  workspace?: WorkspaceNen;
  /** Ẩn chip khi người dùng đang đứng ở chính `workspace` ấy — panel của việc hiện ở đó. */
  anTrongWorkspace?: boolean;
  /** Bấm chip thì làm gì — mở lại đúng panel, KHÔNG chạy lại (brief §6.2 mục 4). */
  moLai?: () => void;
  /**
   * Lệnh huỷ SẴN CÓ của nguồn (HM-AI-10) — nút «Huỷ» trên chip khi việc bị cảnh báo «có vẻ đứng».
   * Vắng ⇒ chip chỉ mời mở lại panel (nơi có nút Dừng của chính nó). Cố định từ lúc `batDau`.
   */
  huy?: () => void;
  /** Cảnh báo im lặng của Rust (`giamsat.rs`) — CHỈ có khi mức là `nghi`/`nang`. Ghi qua `datCanh`. */
  canh?: CanhViecNen;
}

/**
 * «Có vẻ đứng» — nguyên văn sự kiện `canh-treo` của Rust (`giamsat::SuKienCanh`), đã lọc về hai
 * mức cần báo. `loai`/`viec` là khoá BÊN RUST: «Vẫn chạy bình thường» gửi lại đúng cặp này.
 */
export interface CanhViecNen {
  muc: 'nghi' | 'nang';
  loai: string;
  viec: string;
  /** Mã pha thô của nguồn lúc phát (`khoi-dong`, `nghe`, `video VAE decode`…). */
  pha: string;
  /** Đã im bao lâu lúc Rust phát (giây). */
  imGiay: number;
  /** Hai ngưỡng của pha ấy (giây) — để câu trên chip nói được «pha này thường im tối đa …». */
  nghiGiay: number;
  nangGiay: number;
}

/** Thứ nguồn đưa vào `batDau` — sổ tự cấp `id`, `pha`, và `khoa` khi vắng. */
export type DauViecNen = Omit<TienTrinhNen, 'id' | 'pha' | 'khoa' | 'canh'> & { khoa?: string };
/** Thứ `capNhat` được đổi giữa lô. `workspace`/`moLai` cố định từ lúc `batDau`. */
export type VaViecNen = Partial<Pick<TienTrinhNen, 'nhan' | 'chiTiet' | 'phanTram' | 'anTrongWorkspace'>>;
/** Câu kết của `ketThuc`. */
export type KetViecNen = Pick<TienTrinhNen, 'nhan' | 'chiTiet' | 'ketCuc'>;

/** Bao lâu sau trạng thái terminal thì chip tự ẩn. Số của brief, không phải của ta. */
export const AN_SAU_MS = 5_000;

/** Nhịp tối thiểu giữa hai lần phát do CHỈ phần trăm đổi, mỗi ô — «chip vẽ ≤ 1 lần/giây mỗi loại». */
export const NHIP_PHAN_TRAM_MS = 1_000;

/**
 * THỨ TỰ TRÊN HEADER — cố định theo loại, không theo tiến độ, để chip không nhảy chỗ dưới tay.
 * Thứ tự đi theo quyết định ưu tiên việc nền 32(d) (xuất > render > sinh AI > tải model). Hai
 * việc dài KHÔNG vào sổ này, có lý do: xuất Retouch đã có chip % + nút Dừng ở vùng chung của
 * Header từ 24/08 (thêm vào đây là hai chỗ in cùng một phần trăm); render Fast Cut thì
 * `switchWorkspace` CẤM rời Cut khi đang ghi, và Cut đã có nút Dừng + thanh nổi ngay đó.
 */
export const THU_TU_LOAI: readonly LoaiViecNen[] = ['watermark', 'minimax', 'sdcpp', 'phude', 'model'];

interface O {
  tt: TienTrinhNen;
  /** Hẹn giờ ẩn sau terminal. */
  henAn: ReturnType<typeof setTimeout> | null;
  /** Hẹn phát bù của nhịp phần trăm. */
  henPhat: ReturnType<typeof setTimeout> | null;
  /** Lần phát cuối (ms) — cho nhịp phần trăm. */
  phatLuc: number;
  /** Có phần trăm mới chưa phát vì cửa sổ đang bị che — trả khi cửa sổ hiện lại. */
  no: boolean;
}

const so = new Map<string, O>();
/** Loại đang bị ẩn — người ghi bảo «đừng vẽ lúc này», panel chi tiết đang mở ngay trước mắt
 *  (brief §6.2 mục 3: chip hiện KHI PANEL ĐÓNG). Sổ vẫn giữ trạng thái; chỉ người nghe thấy thiếu. */
const an = new Set<LoaiViecNen>();
let demId = 0;
let nhipMs = NHIP_PHAN_TRAM_MS;
let biChe: () => boolean = biCheThat;

/** Người nghe DANH SÁCH (chip header). */
const ngheDs = new Set<() => void>();
/** Người nghe một LOẠI (API cũ `onTienTrinhNen`, mặc định watermark). */
const ngheLoai = new Map<LoaiViecNen, Set<(tt: TienTrinhNen | null) => void>>();

/** Ảnh chụp danh sách — dựng lại CHỈ lúc phát, để `useSyncExternalStore` thấy cùng tham chiếu
 *  khi không có gì đổi (một mảng mới mỗi lần đọc là vòng vẽ vô tận). */
let anhDs: readonly TienTrinhNen[] = [];

function hangLoai(l: LoaiViecNen): number {
  const i = THU_TU_LOAI.indexOf(l);
  return i < 0 ? THU_TU_LOAI.length : i;
}

function dungAnhDs(): readonly TienTrinhNen[] {
  const ds: TienTrinhNen[] = [];
  // Việc đang bị cảnh báo «có vẻ đứng» thắng cờ ẩn — xem đầu file.
  for (const o of so.values()) if (!an.has(o.tt.loai) || o.tt.canh) ds.push(o.tt);
  // Đang chạy trước việc đã xong; trong mỗi nhóm theo loại, rồi theo lô (cũ trước) — ổn định.
  ds.sort((a, b) =>
    (a.pha === b.pha ? 0 : a.pha === 'chay' ? -1 : 1)
    || hangLoai(a.loai) - hangLoai(b.loai)
    || a.id - b.id);
  return ds;
}

function hieuLucLoai(loai: LoaiViecNen): TienTrinhNen | null {
  if (an.has(loai)) return null;
  let tot: TienTrinhNen | null = null;
  for (const o of so.values()) {
    if (o.tt.loai === loai && (tot === null || o.tt.id > tot.id)) tot = o.tt;
  }
  return tot;
}

/** Phát cho mọi người nghe danh sách + người nghe của `loai`. Gọi SAU khi sổ đã đổi. */
function phatRa(loai: LoaiViecNen): void {
  anhDs = dungAnhDs();
  for (const cb of [...ngheDs]) cb();
  const nhom = ngheLoai.get(loai);
  if (nhom && nhom.size > 0) {
    const tt = hieuLucLoai(loai);
    for (const cb of [...nhom]) cb(tt);
  }
}

function huyHen(o: O): void {
  if (o.henAn !== null) { clearTimeout(o.henAn); o.henAn = null; }
  if (o.henPhat !== null) { clearTimeout(o.henPhat); o.henPhat = null; }
  o.no = false;
}

function timO(id: number): O | null {
  for (const o of so.values()) if (o.tt.id === id) return o;
  return null;
}

function lamTron(p: number | null | undefined): number | null {
  if (p === null || p === undefined || !Number.isFinite(p)) return null;
  return Math.max(0, Math.min(100, Math.round(p)));
}

/**
 * TRẢ NỢ KHI CỬA SỔ HIỆN LẠI — một tay nghe `visibilitychange` cho cả sổ, cắm lười ở lần ghi nợ
 * đầu tiên và sống cùng đời module (như chính cái sổ). Không phải vòng hỏi: nó không tự hẹn lại gì.
 */
let daCamTaiNghe = false;
function camTaiNgheHienLai(): void {
  if (daCamTaiNghe || typeof document === 'undefined') return;
  daCamTaiNghe = true;
  document.addEventListener('visibilitychange', () => {
    if (!biChe()) traNo();
  });
}
function traNo(): void {
  const loais = new Set<LoaiViecNen>();
  for (const o of so.values()) {
    if (!o.no) continue;
    o.no = false;
    o.phatLuc = Date.now();
    loais.add(o.tt.loai);
  }
  for (const l of loais) phatRa(l);
}

/** Ẩn/hiện chip của một LOẠI mà không đụng trạng thái lô. Mặc định `watermark` (chữ ký cũ). */
export function datAn(moi: boolean, loai: LoaiViecNen = 'watermark'): void {
  if (an.has(loai) === moi) return;
  if (moi) an.add(loai);
  else an.delete(loai);
  phatRa(loai);
}

/** Đọc đồng bộ ô hiện hành của một loại (đã tính cờ ẩn). Mặc định `watermark` (chữ ký cũ). */
export function tienTrinhNen(loai: LoaiViecNen = 'watermark'): TienTrinhNen | null {
  return hieuLucLoai(loai);
}

/** Nghe một loại; trả hàm huỷ. Cùng khuôn `onWatermarkChange`. Mặc định `watermark` (chữ ký cũ). */
export function onTienTrinhNen(cb: (tt: TienTrinhNen | null) => void, loai: LoaiViecNen = 'watermark'): () => void {
  let nhom = ngheLoai.get(loai);
  if (!nhom) { nhom = new Set(); ngheLoai.set(loai, nhom); }
  nhom.add(cb);
  return () => { nhom?.delete(cb); };
}

/** Mọi việc đang hiện, đã xếp thứ tự — cùng tham chiếu cho tới lần phát kế. */
export function danhSachNen(): readonly TienTrinhNen[] {
  return anhDs;
}

/**
 * Lọc những việc KHÔNG vẽ khi đang đứng ở `workspace` (việc `anTrongWorkspace` của chính nó).
 * Một hàm cho hai người đọc — chip vẽ và khoá đo tràn của Header — để hai con số không lệch.
 * Không có gì bị lọc thì trả LẠI chính mảng vào (giữ tham chiếu).
 */
export function locTheoWorkspace(
  ds: readonly TienTrinhNen[],
  workspace: WorkspaceNen | undefined,
): readonly TienTrinhNen[] {
  const lan = (tt: TienTrinhNen) => tt.anTrongWorkspace && tt.workspace === workspace && !tt.canh;
  if (!ds.some(lan)) return ds;
  return ds.filter((tt) => !lan(tt));
}

/** Nghe danh sách (cho `useSyncExternalStore`); trả hàm huỷ. */
export function onDanhSachNen(cb: () => void): () => void {
  ngheDs.add(cb);
  return () => { ngheDs.delete(cb); };
}

/**
 * Một lô BẮT ĐẦU. Trả `id` để người gọi cập nhật/kết thúc đúng lô. Lô mới thay lô cũ CÙNG Ô
 * ngay — kể cả khi lô cũ đang ở pha `xong` chờ ẩn: hẹn giờ cũ bị huỷ, chip đổi sang lô mới.
 * Ô KHÁC không bị đụng.
 */
export function batDau(dau: DauViecNen): number {
  const khoa = dau.khoa ?? dau.loai;
  const cu = so.get(khoa);
  if (cu) huyHen(cu);
  demId += 1;
  const tt: TienTrinhNen = { ...dau, khoa, id: demId, pha: 'chay', phanTram: lamTron(dau.phanTram) };
  so.set(khoa, { tt, henAn: null, henPhat: null, phatLuc: Date.now(), no: false });
  phatRa(tt.loai);
  return demId;
}

/**
 * Cập nhật lô `id` — bỏ qua nếu lô ấy không còn trong sổ hoặc đã terminal.
 * KHÔNG phát khi không có gì đổi (sau khi làm tròn phần trăm); đổi CHỈ phần trăm thì gom theo
 * nhịp, và khi cửa sổ bị che thì chỉ ghi nợ.
 */
export function capNhat(id: number, patch: VaViecNen): void {
  const o = timO(id);
  if (!o || o.tt.pha !== 'chay') return;
  const cu = o.tt;
  const moi: TienTrinhNen = {
    ...cu,
    ...patch,
    phanTram: 'phanTram' in patch ? lamTron(patch.phanTram) : cu.phanTram,
  };
  const doiChu = moi.nhan !== cu.nhan || moi.chiTiet !== cu.chiTiet
    || Boolean(moi.anTrongWorkspace) !== Boolean(cu.anTrongWorkspace);
  const doiSo = moi.phanTram !== cu.phanTram;
  if (!doiChu && !doiSo) return;
  o.tt = moi;
  // Chữ đổi, hoặc phần trăm đổi GIỮA «đo được» và «không đo được» (spinner ↔ thanh): phát ngay.
  const doiHinh = (moi.phanTram === null) !== (cu.phanTram === null);
  const bayGio = Date.now();
  if (doiChu || doiHinh) {
    if (o.henPhat !== null) { clearTimeout(o.henPhat); o.henPhat = null; }
    o.no = false;
    o.phatLuc = bayGio;
    phatRa(moi.loai);
    return;
  }
  // Chỉ phần trăm. Đã GHI vào sổ (người đọc đồng bộ thấy số mới); còn PHÁT thì tuỳ nhịp.
  if (biChe()) {
    // Không ai nhìn: không vẽ, không hẹn — ghi nợ, cửa sổ hiện lại thì trả một lần.
    if (o.henPhat !== null) { clearTimeout(o.henPhat); o.henPhat = null; }
    o.no = true;
    camTaiNgheHienLai();
    return;
  }
  if (bayGio - o.phatLuc >= nhipMs) {
    if (o.henPhat !== null) { clearTimeout(o.henPhat); o.henPhat = null; }
    o.no = false;
    o.phatLuc = bayGio;
    phatRa(moi.loai);
    return;
  }
  if (o.henPhat === null) {
    o.henPhat = setTimeout(() => {
      o.henPhat = null;
      if (so.get(o.tt.khoa) !== o) return; // ô đã bị lô mới thay / đã xoá
      if (biChe()) { o.no = true; camTaiNgheHienLai(); return; }
      o.phatLuc = Date.now();
      phatRa(o.tt.loai);
    }, Math.max(0, o.phatLuc + nhipMs - bayGio));
  }
}

/**
 * Lô `id` tới trạng thái TERMINAL. Chip đổi sang pha `xong` rồi tự ẩn sau `anSauMs`.
 * Bỏ qua nếu `id` không còn trong sổ (callback muộn của lô cũ).
 */
export function ketThuc(id: number, ket: KetViecNen, anSauMs: number = AN_SAU_MS): void {
  const o = timO(id);
  if (!o) return;
  huyHen(o);
  const { canh: _boCanh, ...conLai } = o.tt; // kết thúc thì hết «có vẻ đứng»
  o.tt = { ...conLai, ...ket, pha: 'xong', phanTram: 100 };
  o.phatLuc = Date.now();
  phatRa(o.tt.loai);
  o.henAn = setTimeout(() => {
    o.henAn = null;
    // Chỉ ẩn nếu ô vẫn là chính lô này — một lô mới đã thay chỗ thì đừng đụng.
    if (so.get(o.tt.khoa) === o && o.tt.id === id) {
      so.delete(o.tt.khoa);
      phatRa(o.tt.loai);
    }
  }, anSauMs);
}

/**
 * Gắn / gỡ cảnh báo «có vẻ đứng» cho ô `khoa` (người gọi duy nhất: `lib/canhTreo.ts`). Chỉ ô
 * đang CHẠY nhận — sự kiện muộn của một lô đã xong/đã bị thay là no-op (`false`). Phát NGAY:
 * mức chỉ đổi vài lần một lượt (Rust chỉ phát khi mức đổi), không phải nhịp phần trăm.
 */
export function datCanh(khoa: string, canh: CanhViecNen | null): boolean {
  const o = so.get(khoa);
  if (!o || o.tt.pha !== 'chay') return false;
  if (canh === null && o.tt.canh === undefined) return true;
  const { canh: _cu, ...conLai } = o.tt;
  o.tt = canh === null ? conLai : { ...conLai, canh };
  o.phatLuc = Date.now();
  phatRa(o.tt.loai);
  return true;
}

/**
 * Xoá ngay (ví dụ người dùng bấm chip để mở lại panel — chip không cần tồn tại nữa).
 * Có `id` ⇒ chỉ ô đang giữ lô ấy (id cũ ⇒ no-op). Không `id` ⇒ dọn mọi ô của `loai` — mặc
 * định `watermark`, đúng nghĩa của chữ ký cũ; một người ghi không bao giờ xoá được ô người khác.
 */
export function xoaNgay(id?: number, loai: LoaiViecNen = 'watermark'): void {
  if (id !== undefined) {
    const o = timO(id);
    if (!o) return;
    huyHen(o);
    so.delete(o.tt.khoa);
    phatRa(o.tt.loai);
    return;
  }
  let co = false;
  for (const [khoa, o] of [...so.entries()]) {
    if (o.tt.loai !== loai) continue;
    huyHen(o);
    so.delete(khoa);
    co = true;
  }
  if (co) phatRa(loai);
}

/* ═══════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI GHI KIỂU GƯƠNG — cho nguồn có TRẠNG THÁI (store MiniMax, sổ tải model, một lượt chạy)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Mỗi lần nguồn đổi, người ghi nói một trong ba câu: «đang chạy, trông thế này» (`chay`), «xong,
 * kết cục thế này» (`xong`), hoặc «không còn gì, không có câu kết» (`bo`). Nó tự giữ mã lô, tự
 * mở lô ở câu `chay` đầu tiên, và `chay` lặp lại cùng một khung là không phát gì (`capNhat` so
 * trước khi phát) — nên nguồn được phép gọi nó ở MỌI lần store đổi mà không lo vẽ thừa.
 */
export type KhungViecNen = Omit<DauViecNen, 'loai' | 'khoa'>;

export interface NguoiGhiNen {
  chay(khung: KhungViecNen): void;
  xong(ket: KetViecNen, anSauMs?: number): void;
  bo(): void;
  /** Có đang theo một lô chưa terminal không. */
  dangTheo(): boolean;
}

export function taoNguoiGhiNen(loai: LoaiViecNen, khoa: string = loai): NguoiGhiNen {
  let id = 0;
  const conChay = (): boolean => {
    if (id === 0) return false;
    const o = so.get(khoa);
    return !!o && o.tt.id === id && o.tt.pha === 'chay';
  };
  return {
    chay(khung) {
      if (!conChay()) {
        id = batDau({ ...khung, loai, khoa });
        return;
      }
      capNhat(id, {
        nhan: khung.nhan,
        chiTiet: khung.chiTiet,
        phanTram: khung.phanTram,
        anTrongWorkspace: khung.anTrongWorkspace,
      });
    },
    xong(ket, anSauMs) {
      if (!conChay()) { id = 0; return; }
      ketThuc(id, ket, anSauMs);
      id = 0;
    },
    bo() {
      if (conChay()) xoaNgay(id);
      id = 0;
    },
    dangTheo: conChay,
  };
}

/**
 * MỘT CÂU của gương: nguồn dịch trạng thái của nó thành câu này bằng một hàm THUẦN (gate diễn
 * được không cần store thật), rồi `noiCau` đưa câu cho người ghi. `null` = không có gì để nói.
 */
export type CauGuong = { chay: KhungViecNen } | { xong: KetViecNen } | { bo: true } | null;

export function noiCau(ghi: NguoiGhiNen, cau: CauGuong): void {
  if (cau === null) return;
  if ('chay' in cau) ghi.chay(cau.chay);
  else if ('xong' in cau) ghi.xong(cau.xong);
  else ghi.bo();
}

/** Chỉ cho phép thử: đặt lại sổ về trắng (tuỳ chọn đổi nhịp phần trăm, giả cửa sổ bị che). */
export function _resetChoPhepThu(tuy?: { nhipMs?: number; biChe?: () => boolean }): void {
  for (const o of so.values()) huyHen(o);
  so.clear();
  an.clear();
  demId = 0;
  nhipMs = tuy?.nhipMs ?? NHIP_PHAN_TRAM_MS;
  biChe = tuy?.biChe ?? biCheThat;
  ngheDs.clear();
  ngheLoai.clear();
  anhDs = [];
}

/** Chỉ cho phép thử: diễn cú «cửa sổ hiện lại» (gate chạy dưới Node, không có `document`). */
export function _hienLaiChoPhepThu(): void {
  if (!biChe()) traNo();
}
