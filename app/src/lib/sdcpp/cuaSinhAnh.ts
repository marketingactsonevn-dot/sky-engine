/**
 * CỬA RA THẾ GIỚI CỦA ĐƯỜNG SINH ẢNH (mũi A5, 31/08) — nối `sdcpp.rs` với giao diện.
 *
 * ==========================================================================================
 * VÌ SAO NÓ KHÔNG NẰM TRONG `tiendo.ts` / `soChay.ts`
 * ==========================================================================================
 * Cùng ranh giới mà `aiEraseCua.ts` đã dựng và đã trả giá để dựng: bốn file kia
 * (`tiendo` · `soChay` · `model` · `taiTrongSo`) là phần **chạy được ở mọi nơi**, và bốn gate
 * `check:sdcpp:*` **nạp thẳng chúng bằng `tsx`**. Đúng một dòng `import '@tauri-apps/api/core'`
 * ở tầng module trong đó là bốn gate không nạp nổi file nữa — và một cửa huỷ không có gate là
 * một cửa huỷ sẽ hỏng lần thứ tám (§N6 đã đếm bảy lần).
 *
 * Nên: mọi thứ chạm `invoke`/`listen` sống ở ĐÂY; bốn file kia chỉ nhận chúng qua tham số.
 *
 * ⚠️ TÊN LỆNH GÕ THẲNG TẠI CHỖ GỌI, KHÔNG QUA MỘT BỌC `invokeTauri(cmd, …)` — phép 5 của
 * `check-drop.mjs` quét bằng biểu thức `invoke<…>('tên')`, và một bọc nhận `cmd` làm tham số
 * khiến ba lệnh này lặng lẽ ra khỏi tầm canh «lệnh có nằm trong `generate_handler!` không».
 */

import { BoDocTienDo, type TrangThaiTienDo } from './tiendo';
import { SoChayAi } from './soChay';
import { prepareBoxInput, prepareImageInput, type HopVung, type ImageInputMode, type ImageInputPlan } from './imageInput';
import { batChipSinhAnh } from './chipNen';
import type { LocalMaskStroke } from '../types';

/** Nạp động — bản chạy trong trình duyệt (dev `vite`, mọi bộ kiểm dựng cây React) không có Tauri. */
async function nap(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}
async function napSuKien(): Promise<typeof import('@tauri-apps/api/event')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/event');
}

/** Trả lời của `sdcpp_kho_san_sang` — hình dạng phải trùng `KhoSanSang` bên Rust. */
export interface KhoSanSang {
  readonly san_sang: boolean;
  readonly co_engine: boolean;
  readonly engine_path?: string;
  readonly engine_build?: string;
  readonly thieu: readonly string[];
  readonly kho: string;
}

export async function khoSanSang(): Promise<KhoSanSang> {
  return (await nap()).invoke<KhoSanSang>('sdcpp_kho_san_sang');
}

/**
 * BA CỬA CHỌN KHO TRỌNG SỐ (31/08) — cùng khuôn ba lệnh model-root của MiniMax.
 *
 * Kho mặc định (`KHO_CHUNG` ở `model.ts`) nằm CẠNH `MiniMax-H3` trong `AI_LIBRARY/SKY_Engine`,
 * đúng lệnh Đại ca «bỏ chung chỗ với MiniMax». Ba cửa này là vế thứ hai của lệnh ấy: một ô chọn
 * thư mục trong Config Hub, vì kho 7 GB không phải lúc nào cũng ở lại ổ trong.
 *
 * `chonKho` CHƯA persist gì — nó chỉ mở hộp thoại; `datKho` mới là cú ghi, và nó trả LUÔN trạng
 * thái mới nên chỗ gọi không cần một roundtrip `khoSanSang` thứ hai.
 */
export async function chonKho(): Promise<string | null> {
  return (await nap()).invoke<string | null>('sdcpp_chon_kho');
}

export async function datKho(kho: string): Promise<KhoSanSang> {
  return (await nap()).invoke<KhoSanSang>('sdcpp_dat_kho', { kho });
}

export async function moKho(): Promise<void> {
  await (await nap()).invoke<null>('sdcpp_mo_kho');
}

/** Nhịp tải do Rust đo từ độ dài file `.dangtai` thật trên đĩa. */
export interface TienDoTaiTrongSo {
  readonly id: string;
  readonly trangThai: 'dang-tai' | 'dang-kiem' | 'xong-file';
  readonly file: string;
  readonly daTai: number;
  readonly tong: number;
  readonly fileDaTai: number;
  readonly fileTong: number;
}

/** Tải đủ ba file trong danh sách trắng. URL/hash nằm cứng bên Rust, webview không truyền vào. */
export async function taiTrongSo(
  id: string,
  veTienDo: (tt: TienDoTaiTrongSo) => void,
): Promise<KhoSanSang> {
  const { listen } = await napSuKien();
  const thoi = await listen<TienDoTaiTrongSo>('sdcpp-tai', (ev) => {
    if (ev.payload.id === id) veTienDo(ev.payload);
  });
  try {
    return await (await nap()).invoke<KhoSanSang>('sdcpp_tai_trong_so', { id });
  } finally {
    thoi();
  }
}

/** Huỷ tải. File `.dangtai` được giữ để lần sau tiếp tục, không tải lại phần đã có. */
export async function huyTaiTrongSo(id: string): Promise<void> {
  await (await nap()).invoke<string>('sdcpp_huy', { id });
}

/** Mở hộp thoại «Lưu thành…». `null` nghĩa là người dùng đóng hộp thoại, không phải lỗi. */
export async function luuAnhSinh(staged: string): Promise<string | null> {
  return (await nap()).invoke<string | null>('sdcpp_luu_anh', { staged });
}

/** Tham số một lượt. Khổ mặc định 1024 — Đại ca đã chốt đo ngưỡng RAM trước rồi mới nâng. */
export interface DonSinhAnh {
  readonly prompt: string;
  readonly rong?: number;
  readonly cao?: number;
  readonly buoc?: number;
  /** `-1` = engine tự bốc. Số cụ thể ⇒ cùng câu tả + cùng seed ra cùng tấm ảnh. */
  readonly seed?: number;
  /** «Độ bám câu lệnh» — cờ `--cfg-scale` của sd-cli. Rust kẹp về [1, 20]. */
  readonly cfg?: number;
  readonly imageInput?: {
    readonly mode: ImageInputMode; readonly edge: 512 | 1024; readonly strength: .25 | .5 | .75 | 1;
    readonly expansion: number; readonly strokes: readonly LocalMaskStroke[];
    /** Factory is captured with source identity and params before any await. */
    readonly snapshot: () => Promise<Blob>;
    /** HM-AI-09 · «Khổ gốc» (chỉ `masked`): vắng = đường cũ ở khổ làm việc (mặc định, giữ làm A/B). */
    readonly khoGoc?: CuaKhoGoc;
  };
}

/**
 * HAI CỬA ENGINE CỦA ĐƯỜNG KHỔ GỐC (HM-AI-09) — vỏ app bơm vào (cùng lẽ `snapshot`: file này không
 * import `lib/api`, để gate nạp nó bằng `tsx` được). Cả hai đã chốt ảnh + params lúc bấm, trước mọi await.
 *   · `hop`  — `POST /ai/hop`: hộp quanh mặt nạ ở khổ gốc, thu về ≤ edge (PNG) + toạ độ hộp.
 *   · `ghep` — `POST /ai/ghep`: ghép ảnh `sd-cli` về khổ gốc, engine ghi PNG vào sân tạm, trả đường dẫn.
 */
export interface CuaKhoGoc {
  hop(strokes: readonly LocalMaskStroke[], edge: 512 | 1024): Promise<{ anh: Blob; hop: HopVung }>;
  ghep(req: { sinh: string; matNa: string; hop: HopVung; plan: ImageInputPlan }): Promise<string>;
}

/**
 * SỔ CHUNG CỦA CẢ TAB — một bản, không phải một bản mỗi lần render.
 *
 * Đặt ở tầng module chứ không trong component vì `dangChay()` là câu trả lời cho cửa «một việc
 * một lúc» của CẢ tab: một sổ mới sinh ra mỗi lần React dựng lại cây là một sổ luôn nói «rảnh»,
 * và hai lượt `sd-cli` cùng nạp 7 GB một lúc là cách chắc chắn nhất để hết RAM.
 */
export const soSinhAnh = new SoChayAi();

/** Mã lỗi Rust trả về — dịch sang câu người đọc ở tầng UI, không dịch ở đây (i18n EN+VI). */
export type MaLoiSinhAnh =
  | 'prompt-trong'
  | 'thieu-model'
  | 'thieu-engine'
  | 'da-huy'
  | 'dang-thoat'
  | 'khong-co-file-ra'
  | 'khac';

export function maLoi(e: unknown): MaLoiSinhAnh {
  const s = typeof e === 'string' ? e : (e as Error)?.message ?? '';
  for (const m of ['prompt-trong', 'thieu-model', 'thieu-engine', 'da-huy', 'dang-thoat', 'khong-co-file-ra'] as const) {
    if (s.includes(m)) return m;
  }
  return 'khac';
}

/**
 * Chạy MỘT lượt sinh ảnh. Trả đường dẫn file ảnh, hoặc ném lỗi mang mã ở trên.
 *
 * §N6 — thứ tự ở đây là **hợp đồng**, không phải gu:
 *   1. `moSo()` TRƯỚC mọi thứ chậm, nên cú Huỷ về trong khoảng «chưa có gì để giết» vẫn có chỗ
 *      cắm bia mộ. Đây đúng là khoảnh đã đẻ ra bảy bản sao của cùng một lỗi trong repo.
 *   2. Rust cũng giữ một sổ song sinh, vì chỉ tầng ấy cầm `Child` để giết thật. Hai sổ dùng
 *      CHUNG một `id`, nên cú huỷ luôn về đúng lượt.
 *   3. `dongSo()` nằm trong `finally`: MỌI đường thoát — xong, lỗi, huỷ — đều phải rút sổ. Thiếu
 *      một đường là một «busy ma» khoá cả tab tới khi Đại ca tắt app.
 */
export async function sinhAnh(
  id: string,
  don: DonSinhAnh,
  veTienDo: (tt: TrangThaiTienDo) => void,
): Promise<string> {
  soSinhAnh.moSo(id, '');
  const doc = new BoDocTienDo();
  /* Chip việc nền (HM-AI-02): mọi nhịp đi qua `ve` tới CẢ panel lẫn chip header — một bộ đọc,
     hai người xem. Lượt chạy tiếp khi panel đã unmount, và chip là thứ còn lại trên màn. */
  const chip = batChipSinhAnh(id, () => { void huySinhAnh(id); });
  const ve = (tt: TrangThaiTienDo): void => { chip.ve(tt); veTienDo(tt); };
  ve(doc.hienTai()); // «đang nạp model» hiện NGAY, không để màn hình câm suốt [C].

  let thoi: (() => void) | null = null;
  const temporary: string[] = [];
  try {
    const { listen } = await napSuKien();
    // Bắt tai NGHE TRƯỚC KHI gọi lệnh: đăng ký sau là mất những khối byte về sớm, và với một
    // lượt 4 bước thì «về sớm» có thể là quá nửa số nhịp.
    thoi = await listen<{ id: string; khoi: string }>('sdcpp-tiendo', (ev) => {
      if (ev.payload.id !== id) return; // Cú của lô khác — luật 7, không vẽ nhầm thanh.
      for (const tt of doc.nap(ev.payload.khoi)) ve(tt);
    });

    // Cửa chốt: Huỷ có thể đã về trong lúc `listen` đang bay.
    if (soSinhAnh.cuaChot(id) === 'dung-lai') throw new Error('da-huy');

    const input = don.imageInput;
    const checkpoint = () => { if (soSinhAnh.cuaChot(id) === 'dung-lai') throw new Error('da-huy'); };
    const khoGoc = input?.mode === 'masked' ? input.khoGoc : undefined;
    let hop: HopVung | null = null;
    let prepared: { plan: ImageInputPlan; input: Uint8Array; mask: Uint8Array | null; composite?: (b: Blob) => Promise<Uint8Array> } | null = null;
    if (input && khoGoc) {
      const vung = await khoGoc.hop(input.strokes, input.edge);
      checkpoint(); // Huỷ trong lúc engine dựng khung khổ gốc ⇒ không raster, không stage.
      hop = vung.hop;
      prepared = await prepareBoxInput(vung.anh, input.edge, input.strokes, vung.hop);
    } else if (input) {
      const snapshot = await input.snapshot();
      checkpoint(); // cancellation while rendering must not start browser raster/staging
      prepared = await prepareImageInput(snapshot, input.mode, input.edge, input.strokes, input.expansion);
    }
    checkpoint();
    const stage = async (bytes: Uint8Array) => {
      const path = await (await nap()).invoke<string>('sdcpp_stage_png', { bytes: Array.from(bytes) });
      temporary.push(path); checkpoint(); return path;
    };
    const imagePath = prepared ? await stage(prepared.input) : null;
    const maskPath = prepared?.mask ? await stage(prepared.mask) : null;
    checkpoint();
    const duong = await (await nap()).invoke<string>('sdcpp_sinh_anh', {
      id,
      prompt: don.prompt,
      rong: prepared?.plan.width ?? don.rong ?? 1024,
      cao: prepared?.plan.height ?? don.cao ?? 1024,
      buoc: input ? 4 : don.buoc ?? 4,
      anhVao: imagePath, matNa: maskPath, sucDoi: input?.strength ?? null,
      seed: don.seed ?? -1,
      cfg: don.cfg ?? 1,
    });
    if (prepared) {
      temporary.push(duong); checkpoint();
      let final: string;
      if (khoGoc && hop && maskPath) {
        // Engine ghép về khổ gốc, ghi vào sân tạm — file ấy từ giờ là của lượt này cho tới khi trả về.
        final = await khoGoc.ghep({ sinh: duong, matNa: maskPath, hop, plan: prepared.plan });
        temporary.push(final); checkpoint();
      } else {
        const response = await fetch((await nap()).convertFileSrc(duong));
        if (!response.ok) throw new Error('Could not read the generated image.');
        final = await stage(await prepared.composite!(await response.blob()));
      }
      checkpoint();
      temporary.splice(temporary.indexOf(final), 1);
      ve(doc.xong()); return final;
    }
    if (soSinhAnh.cuaChot(id) === 'dung-lai') { temporary.push(duong); throw new Error('da-huy'); }
    ve(doc.xong());
    return duong;
  } catch (e) {
    chip.hong(maLoi(e));
    throw e;
  } finally {
    await Promise.allSettled(temporary.map(path => boAnhSinh(path)));
    thoi?.();
    soSinhAnh.dongSo(id);
  }
}

/**
 * Cú bấm Huỷ. Gọi được **kể cả lúc chưa có id thật ở Rust** — đó là cả điểm của §N6.
 *
 * Hai tầng phải cùng nghe: sổ JS cắm bia mộ để cửa chốt trước `invoke` đọc được, còn Rust cắm
 * bia mộ của nó để cửa chốt trước `spawn` đọc được. Bỏ một trong hai là để hở đúng cái khe mà
 * bảy bản sao trước đã lọt qua.
 */
export async function huySinhAnh(id: string): Promise<void> {
  soSinhAnh.huy(id);
  try {
    await (await nap()).invoke<string>('sdcpp_huy', { id });
  } catch {
    // Chưa tới được Rust (chưa có Tauri, hoặc lượt đã đóng sổ) — bia mộ JS ở trên đã đủ chặn.
  }
}

/**
 * «Bỏ» tấm vừa sinh — XOÁ FILE THẬT trên đĩa, ngay, không đợi lúc thoát app.
 *
 * Dùng lại `ai_discard_result` của `aive.rs`, KHÔNG đẻ lệnh xoá thứ hai: tấm ảnh của `sd-cli`
 * hạ cánh đúng sân tạm của `aive` (`sdcpp.rs::san_tam` gọi thẳng `crate::aive::san_tam`), nên nó
 * đã nằm trong tầm của cửa chặn «bản tạm phải nằm trong sân tạm» mà lệnh ấy canh. Một lệnh xoá
 * thứ hai là bộ cửa chặn thứ hai phải nhớ giữ đồng bộ — và cái bị quên sẽ là cái xoá nhầm.
 *
 * Không ném: bỏ một tấm đã bỏ rồi phải là thành công (cùng lẽ với `discard_in` bên Rust).
 */
export async function boAnhSinh(duong: string): Promise<void> {
  try {
    await (await nap()).invoke<boolean>('ai_discard_result', { staged: duong });
  } catch {
    /* Chưa tới được Rust (chưa có Tauri), hoặc file đã biến mất — cả hai đều là «đã xong». */
  }
}

/* ── Delete / move weights — only Config Hub calls these ─────────────────────────────── */

/** Xoá MỘT file trọng số trong kho. Rust từ chối khi kho còn `.dangtai` (đang tải/tạm dừng). */
export async function xoaTrongSo(ten: string): Promise<KhoSanSang> {
  return (await nap()).invoke<KhoSanSang>('sdcpp_xoa_trong_so', { ten });
}

/** Tiến độ dời kho — kênh riêng `sdcpp-doi-kho`, hình dạng trùng `TienDoDoiKho` bên Rust. */
export interface TienDoDoiKho {
  phanTram: number;
  chu: string;
}

/** Dời kho sang thư mục khác: Rust chép → kiểm size/SHA → xoá nguồn, rồi trỏ kho như `datKho`. */
export async function doiKho(
  kho: string,
  chuyenFile: boolean,
  veTienDo?: (tt: TienDoDoiKho) => void,
): Promise<KhoSanSang> {
  const { listen } = await napSuKien();
  const thoi = veTienDo ? await listen<TienDoDoiKho>('sdcpp-doi-kho', (ev) => veTienDo(ev.payload)) : null;
  try {
    return await (await nap()).invoke<KhoSanSang>('sdcpp_doi_kho', { kho, chuyenFile });
  } finally {
    thoi?.();
  }
}
