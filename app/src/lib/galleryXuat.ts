/**
 * XUẤT MỘT GALLERY GIAO KHÁCH — nối engine, ghi thư mục, giữ tiến độ (mục 8, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO PHẦN NÀY KHÔNG NẰM TRONG COMPONENT
 * ================================================================================================
 * `<GalleryDialog>` treo trên `<BuoiChupBar>`, mà `<BuoiChupBar>` chỉ tồn tại trong nhánh Retouch
 * của `App.tsx`: bấm sang Fast Cut là cả cây bị unmount. Nếu lô 300 ảnh (5–15 phút) sống trong
 * state của component thì cú bấm ấy giết luồng SSE và người dùng mất dấu một lô đang ghi file thật
 * — ĐÚNG cái lỗi mà `lib/exportRunState.ts` đã sinh ra để chữa cho hộp thoại Xuất (soi 16/08).
 *
 * Nên trạng thái lô sống ở TẦNG MODULE, và màn hình chỉ là một cửa sổ nhìn vào nó
 * (`useSyncExternalStore`). Đóng hộp thoại, đổi workspace, mở lại — lô vẫn chạy, và mở lại là thấy
 * đúng chỗ nó đang tới.
 *
 * ================================================================================================
 * MỘT JOB, HAI KÊNH — KHÔNG THÊM MỘT ROUTE ENGINE NÀO
 * ================================================================================================
 * Ảnh xem (1600) và ảnh lưới (320) đi trong CÙNG một job qua `settings.kenh[]` của P2-A: engine
 * chạy pipeline ĐÚNG MỘT LẦN mỗi ảnh ở `max(maxLongEdge)` rồi ghi hai file. Hai lô riêng là chạy
 * pipeline hai lần — đo được đắt hơn 5–25 lần, và trên 300 ảnh thì đó là nửa tiếng đồng hồ.
 *
 * Bắt buộc gate `'kenhXuat'` ở `/health.features` trước khi gửi: engine cũ BỎ QUA trường lạ và sẽ
 * ghi một file mỗi ảnh theo settings cấp lô — tức giao cho khách một thư mục `anh/` rỗng và một
 * đống ảnh nằm sai chỗ, trong im lặng.
 *
 * ================================================================================================
 * MỘT ĐIỀU FILE NÀY KHÔNG LÀM
 * ================================================================================================
 * KHÔNG import store. Nó nhận dữ liệu ảnh qua tham số và trả kết quả về; nhờ đó `useStore` gọi
 * ngược được `dangChayGallery()` (chốt «một lô một lúc») mà không tạo vòng import.
 */

import {
  cancelJob,
  createJob,
  engineFeatures,
  getJob,
  isJobTerminal,
  streamJobEvents,
  type DesignLayerRef,
  type JobKenh,
  type JobOutput,
  type JobPhoto,
} from './api';
import { moNhip } from './nhipKhiHien';
import type { DesignDoc } from './design';
import { buildKenhDesignLayers, khungXuat } from './designRender';
import {
  bamMatKhau,
  KHO_THUMB,
  tenFileAnh,
  tenThuMucGallery,
  taoIdGallery,
  type AnhGallery,
  type GalleryDoc,
} from './gallery';
import { dungGalleryHtml, dungGalleryJs, dungReadme, locChoKhach } from './galleryHtml';
import { luuGallery } from './galleryPersist';
import { baoTienDoGallery as bao, dangChayGallery, datDangChayGallery } from './galleryRunState';
import { khoKenh } from './khuonXuat';
import { getLang, translate } from './i18n';
import type { LamNetXuat } from './types';

/* ================================================================================================
 * HAI KÊNH — id và thư mục con là HỢP ĐỒNG với trang web, không phải tuỳ chọn
 * ============================================================================================== */

/** Kênh ảnh xem to. `thuMucCon` phải trùng đúng chữ `anh/` mà `galleryHtml` viết vào `<img src>`. */
export const KENH_XEM_ID = 'gal-xem';
/** Kênh ô lưới. Cùng luật với trên, khớp `thumb/`. */
export const KENH_THUMB_ID = 'gal-thumb';

/* ================================================================================================
 * ĐIỀU KHIỂN LÔ
 * ============================================================================================== */

/** Job đang chạy — chỉ để nút Huỷ biết gọi `DELETE /jobs/{id}` vào đâu. */
let jobIdHienTai: string | null = null;
let huyController: AbortController | null = null;

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BIA MỘ CHO CÚ HUỶ VỀ SỚM — khoảnh «đang chuẩn bị, chưa có id» (mũi QUÉT-HUỶ, 30/08)
   ══════════════════════════════════════════════════════════════════════════════════════════
   §N6 CỦA `BAY-NATIVE.md`, ĐỊA CHỈ THỨ SÁU — tìm ra bằng lượt GREP NGƯỢC từ mọi hàm huỷ
   ra người gọi (Luật 6), không phải bằng một báo cáo lỗi.

   BỆNH, ĐO ĐƯỢC: `xuatGallery` phát `pha:'chuan-bi'` NGAY (nút Huỷ của `GalleryDialog` hiện lên
   từ giây ấy — `dangChay` gồm cả `chuan-bi`), rồi mới đi làm khúc chậm: `noiDuong`, một lượt
   `/health`, `designLayerSupported`, `khungXuat`, và `buildKenhDesignLayers` rasterise watermark
   cho cả lô. `jobIdHienTai` chỉ được gán SAU `createJob`. Bấm Huỷ trong khoảng ấy: `huyXuatGallery`
   thấy `id === null` và `return` câm sau khi abort — mà `huyController.signal` chỉ được truyền
   cho `streamJobEvents`, KHÔNG cho `createJob` và không cho vòng poll. Hệ quả: `POST /jobs` vẫn
   bay, luồng SSE chết vì signal đã abort, còn vòng `getJob` mỗi giây vẫn chạy tới khi job XONG —
   người dùng bấm Huỷ và nhận về một gallery HOÀN CHỈNH. Cú huỷ rơi trọn vào khoảng không.

   CHỮA ĐÚNG KHUÔN đã có hai chỗ trong repo (`luotXuat` ở `useStore`, `luotQuet` ở `useAlbumStore`):
   BỘ ĐẾM LƯỢT chứ không phải cờ boolean — cú huỷ của lô trước không được giết lô sau — cộng hai
   cửa chốt trong chính `xuatGallery`. */
let luotGallery = 0;
let huyLuotGallery = -1;

/**
 * Huỷ lô đang chạy. Engine chỉ kiểm cờ huỷ GIỮA hai ảnh (và giữa ảnh từ EN-06), nên ảnh đang chạy
 * vẫn ghi xong — hộp thoại phải nói điều đó thay vì hứa dừng tức thì.
 */
export async function huyXuatGallery(): Promise<void> {
  const id = jobIdHienTai;
  /* CẮM BIA MỘ TRƯỚC MỌI THỨ, kể cả khi đã có `id`: khúc chậm và vòng theo job dùng CHUNG một
     số lượt, nên một bia mộ thừa không hại ai, còn thiếu nó là cú bấm biến mất. */
  huyLuotGallery = luotGallery;
  huyController?.abort();
  if (!id) return;
  try {
    await cancelJob(id);
  } catch {
    /* Engine đã kết thúc job hoặc không trả lời: cả hai ca đều dẫn tới cùng một chỗ — vòng theo
       dõi bên dưới thấy trạng thái cuối và đóng sổ. Không có nút chết ở đây. */
  }
}

/* ================================================================================================
 * ĐẦU VÀO
 * ============================================================================================== */

/** Một tấm ảnh nhìn từ file này — kiểu CẤU TRÚC, để không phải import `Photo` của store. */
export interface AnhXuatGallery {
  id: string;
  path: string;
  name: string;
  mp: number | null;
  params: Record<string, unknown>;
}

export interface YeuCauXuatGallery {
  /** Thứ tự trong mảng = thứ tự STT khách nhìn thấy. Người gọi quyết định, file này không sắp lại. */
  anh: readonly AnhXuatGallery[];
  tenKhach: string;
  ngayChup: string;
  buoiId: string | null;
  /** Thư mục CHA người dùng chọn; gallery nằm trong một thư mục con của nó. */
  thuMucCha: string;
  /** Cạnh dài ảnh xem: 1600 (mặc định) hoặc 1200 («bản nhẹ»). */
  khoXem: number;
  loiNhan: string;
  choTaiBanNho: boolean;
  soToiDa: number | null;
  /** Nguyên văn; file này băm rồi vứt bản gốc — xem `bamMatKhau`. `''` = không có rèm. */
  matKhau: string;
  /** Watermark cho ảnh XEM (không đóng lên thumb). `null` = không đóng dấu. */
  watermark: DesignDoc | null;
  /** Làm nét đầu ra cho ảnh XEM khi thu nhỏ (HM-RT-03). Vắng / `'tat'` = không làm nét thêm. */
  lamNetXuat?: LamNetXuat;
}

/**
 * Dựng cặp kênh `[xem, thumb]` gửi engine — tách thành hàm thuần để gate kiểm đúng cờ
 * `exifOut` (cả hai kênh) và `lamNetXuat` (chỉ kênh ảnh xem, không áp lên thumb 320 px).
 */
export function taoKenhGallery(
  khoXem: number,
  tuyChon: { coExifOut?: boolean; coLamNetXuat?: boolean; lamNetXuat?: LamNetXuat } = {},
): [JobKenh, JobKenh] {
  const coExifOut = Boolean(tuyChon.coExifOut);
  const net = tuyChon.coLamNetXuat && tuyChon.lamNetXuat && tuyChon.lamNetXuat !== 'tat' ? tuyChon.lamNetXuat : null;
  const kenhXem: JobKenh = {
    id: KENH_XEM_ID,
    thuMucCon: 'anh',
    maxLongEdge: khoXem,
    tiLe: null,
    kieuVua: 'cat',
    mauVien: null,
    format: 'jpg',
    // 80 cho ảnh xem và 70 cho lưới là hai con số ĐO THẬT 23/08 (bảng ở `gallery.KB_MOI_ANH`):
    // 190 KB và 10 KB một ảnh. Cao hơn nữa là bắt khách tải thêm hàng chục MB để nhìn một khác
    // biệt mà màn điện thoại không hiện ra.
    quality: 80,
    jpegChroma: null,
    /* `sach` CHO CẢ HAI KÊNH — gallery là đường ảnh chắc chắn RỜI KHỎI studio: link gửi
       khách, khách tải về, khách gửi tiếp. Xem `ExifOut` ở `lib/types.ts`. Ở đây nó còn
       trả thêm dung lượng: đo 23/08 trên ảnh demo, thumb 320 px đi từ 42 414 xuống 12 294
       byte (−72%) vì trên tấm đó metadata át cả pixel — một gallery 300 ảnh nhẹ đi ~9 MB
       mà khách không mất một pixel nào. */
    ...(coExifOut ? { exifOut: 'sach' as const } : {}),
    ...(net ? { lamNetXuat: net } : {}),
  };
  const kenhThumb: JobKenh = {
    id: KENH_THUMB_ID,
    thuMucCon: 'thumb',
    maxLongEdge: KHO_THUMB,
    tiLe: null,
    kieuVua: 'cat',
    mauVien: null,
    format: 'jpg',
    quality: 70,
    jpegChroma: null,
    ...(coExifOut ? { exifOut: 'sach' as const } : {}),
  };
  return [kenhXem, kenhThumb];
}

/* ================================================================================================
 * GHI FILE CHỮ — cùng cửa `save_text_file` mà `sessionPersist` đang dùng
 * ============================================================================================== */

async function ghiChu(thuMuc: string, ten: string, noiDung: string): Promise<void> {
  const core = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  await core.invoke('save_text_file', { fileName: ten, contents: noiDung, directory: thuMuc });
}

async function noiDuong(a: string, b: string): Promise<string> {
  const { join } = await import(/* @vite-ignore */ '@tauri-apps/api/path');
  return join(a, b);
}

/** Đoạn cuối của một đường dẫn. Nhận cả `/` lẫn `\` để bản Windows không phải sửa lại hàm này. */
function tenCuoi(duongDan: string): string {
  const doan = String(duongDan ?? '').split(/[\\/]/).filter(Boolean);
  return doan[doan.length - 1] ?? '';
}

/* ================================================================================================
 * XUẤT
 * ============================================================================================== */

/**
 * Chạy trọn một lượt xuất gallery. Ném khi KHÔNG có gì được ghi ra; chạy tới cùng thì trả
 * `GalleryDoc` đã lưu vào `sessions/gallery/`.
 *
 * Bốn cửa kiểm SỚM, theo đúng thứ tự rẻ-trước-đắt-sau. Kiểm sớm là luật của cả app (`_jobs_post`
 * bên engine cũng vậy): thà từ chối trong 200 ms còn hơn để người dùng chờ 10 phút rồi nhận một
 * thư mục thiếu.
 */
export async function xuatGallery(req: YeuCauXuatGallery): Promise<GalleryDoc> {
  if (dangChayGallery()) {
    throw new Error(translate(getLang(), 'A client gallery is already being exported.'));
  }
  const anh = req.anh.filter((a) => a.path); // canvas/collage không có file nguồn — không vào gallery
  if (anh.length === 0) {
    throw new Error(translate(getLang(), 'No photo to hand over — pick photos, or open a shoot first.'));
  }
  if (!req.thuMucCha) {
    throw new Error(translate(getLang(), 'Choose where the gallery folder goes first.'));
  }

  const co = await engineFeatures();
  if (!co.includes('kenhXuat')) {
    throw new Error(
      translate(
        getLang(),
        'This engine build cannot write two sizes in one pass yet (it was not restarted after the update). Restart the engine, then try again.',
      ),
    );
  }
  /* CỜ 'exifOut' (mũi X): KHÔNG chặn lô, chỉ quyết định có gửi trường hay không — và có nói
     ra hay không. Gallery vẫn dựng được với engine cũ, chỉ là ảnh của nó chở nguyên EXIF máy
     ảnh (kể cả số seri thân máy). Ngược đời hơn cả việc rò là HỨA SUÔNG: một trang gallery
     nói «đã gỡ thông tin máy ảnh» trong khi file thì không là thứ tệ hơn im lặng. */
  const coExifOut = co.includes('exifOut');
  const coLamNetXuat = co.includes('lamNetXuat');
  if (!co.includes('outName')) {
    throw new Error(
      translate(
        getLang(),
        'This engine build cannot name the exported files (it was not restarted after the update). Restart the engine, then try again.',
      ),
    );
  }

  datDangChayGallery(true);
  huyController = new AbortController();
  /* Mở một LƯỢT mới: từ giây này cú Huỷ có chỗ cắm bia mộ, và số lượt mới vô hiệu hoá bia mộ
     của lượt trước (bộ đếm, không phải cờ). */
  luotGallery += 1;
  const luot = luotGallery;
  /** Cửa bia mộ, gọi ở mọi khe `await` của khúc chậm — xem khối `luotGallery` ở đầu file. */
  const chotHuy = (): void => {
    if (huyLuotGallery === luot) throw new Error('__HUY__');
  };
  jobIdHienTai = null;
  bao({ pha: 'chuan-bi', done: 0, total: anh.length, loi: null, thuMuc: '', doc: null, boQua: [] });

  const galleryId = taoIdGallery();
  try {
    const thuMuc = await noiDuong(req.thuMucCha, tenThuMucGallery(req.tenKhach, req.ngayChup));
    bao({ thuMuc });

    /* ── HAI KÊNH ────────────────────────────────────────────────────────────────────────────
       `tiLe: null` — KHÔNG cắt khung. Gallery là để khách nhìn đúng cái ảnh studio đã chụp; ép
       4:5 ở đây là đưa khách xem một bố cục khác với bố cục sẽ giao. */
    const [kenhXem, kenhThumb] = taoKenhGallery(req.khoXem, {
      coExifOut,
      coLamNetXuat,
      lamNetXuat: req.lamNetXuat,
    });

    /* ── WATERMARK (nếu có) ──────────────────────────────────────────────────────────────────
       Chỉ đóng lên kênh XEM. Đóng cả lên thumb 320 px là một vệt chữ chiếm nửa ô lưới, và khách
       không lấy trộm được gì từ một tấm 320 px.
       `buildKenhDesignLayers` gom theo `(khoáDoc, w, h)`: cả lô 300 ảnh chỉ có vài khổ (dọc,
       ngang, vuông) nên nó dựng ~3 lớp thật thay vì 300. */
    const layerTheoAnh = new Map<string, Record<string, DesignLayerRef>>();
    if (req.watermark) {
      const khung = await khungXuat(
        anh.map((a) => ({ id: a.id, path: a.path, name: a.name, mp: a.mp, params: a.params })),
        req.khoXem,
      );
      const reqs = [];
      for (const a of anh) {
        const k = khung.get(a.id);
        // Không tra ra khung ⇒ KHÔNG dựng lớp cho tấm đó, và nói ra ở cuối. Đoán một tỉ lệ ở đây
        // là để `design.load_layer` ném lỗi giữa lô (nó từ chối lệch > 0,5%).
        if (!k) continue;
        const kho = khoKenh(k.w, k.h, { tiLe: null, kieuVua: 'cat', canhDai: req.khoXem });
        reqs.push({ photoId: a.id, kenhId: KENH_XEM_ID, doc: req.watermark, w: kho.w, h: kho.h });
      }
      chotHuy();
      const ra = await buildKenhDesignLayers(reqs, () => translate(getLang(), 'Client gallery'));
      chotHuy();
      for (const [pid, m] of ra.refs) layerTheoAnh.set(pid, m);
    }

    /* ── GỬI JOB ────────────────────────────────────────────────────────────────────────────
       `outName` = số thứ tự bốn chữ số, nên hai kênh cho ra `anh/0001.jpg` và `thumb/0001.jpg`.
       Engine đặt CÙNG stem cho mọi kênh (kênh phân biệt nhau bằng thư mục) — đúng cái ta cần. */
    const jobPhotos: JobPhoto[] = anh.map((a, i) => {
      const ref = layerTheoAnh.get(a.id);
      return {
        path: a.path,
        params: a.params,
        outName: tenFileAnh(i + 1),
        ...(ref ? { designTheoKenh: ref } : {}),
      };
    });

    /* ── CỬA BIA MỘ SỐ 1: CHƯA GỬI GÌ CẢ ────────────────────────────────────────────────────
       Người dùng bấm Huỷ trong lúc ta còn dò `/health` / dựng lớp watermark. Không một byte nào
       tới engine, nên đường huỷ đúng là: đừng gửi. `__HUY__` là chính chuỗi mà `catch` ở cuối
       hàm đã biết đọc (`pha: 'huy'`) — không thêm một loại kết cục nào mới. */
    chotHuy();

    const job = await createJob(jobPhotos, {
      outputDir: thuMuc,
      // `suffix` KHÔNG BAO GIỜ rỗng, kể cả khi `outName` đã quyết định tên: một engine cũ bỏ qua
      // `outName` sẽ dựng tên bằng chính suffix này, và rỗng nghĩa là trùng tên ảnh gốc. Cửa gate
      // 'outName' ở trên đã chặn ca ấy, đây là lưới đỡ thứ hai.
      suffix: '_gallery',
      design: layerTheoAnh.size > 0,
      // Engine chạy pipeline một lần ở `max(maxLongEdge)` = khổ xem, và `fastResize` cho phép nó
      // chạy THẲNG ở khổ đó thay vì nghiền 44,8 MP rồi thu (đo 10–21× nhanh hơn).
      fastResize: true,
      kenh: [kenhXem, kenhThumb],
      // HM-KT-05: ghi sổ lô bền trên đĩa để lô gallery bị ngắt giữa chừng có thể chạy tiếp khi mở lại.
      ...(co.includes('loXuatBen') ? { soLo: true } : {}),
    });
    jobIdHienTai = job.id;
    bao({ pha: 'dang-chay', done: 0, total: anh.length });

    /* ── CỬA BIA MỘ SỐ 2: ĐÃ GỬI RỒI ────────────────────────────────────────────────────────
       Cú Huỷ rơi đúng khoảnh `await createJob` — job TỒN TẠI bên engine, nên phải gửi `DELETE`
       cho nó chứ không chỉ ném ra. KHÔNG ném ở đây: vòng theo job ngay dưới là thứ chờ engine
       xác nhận `cancelled` rồi mới đóng sổ, và nó được mắc NGAY SAU dòng này trong cùng một
       nhịp đồng bộ (executor của `new Promise` chạy đồng bộ) — nên lời `cancelJob` bắn ra đây
       không thể về trước khi có người theo dõi. Ném thẳng là bỏ một job engine đang chạy. */
    if (huyLuotGallery === luot) void cancelJob(job.id).catch(() => {});

    /* ── THEO LÔ TỚI KHI KẾT THÚC ───────────────────────────────────────────────────────────
       SSE là đường chính; nhưng «khung `done` không tới mà socket cũng không đóng» đã xảy ra
       (03/08), nên vòng `getJob` là hàng rào cuối — cùng hai lớp với `useStore`. */
    const boQua: string[] = [];
    await new Promise<void>((resolve, reject) => {
      let xong = false;
      const ketThuc = (loi?: Error) => {
        if (xong) return;
        xong = true;
        dongHo();
        if (loi) reject(loi);
        else resolve();
      };
      /* ── VAI CANH CHỪNG: GIÃN, KHÔNG NGỦ (§A-13, 12/09) ───────────────────────────────────
         Cùng hợp đồng và cùng tay cầm `moNhip` với hai vòng poll kia (`useStore`,
         `ExportDialog`) — lý do đầy đủ ở `useStore`. Ở đây SSE chạy song song nên vòng này là
         hàng rào cuối, càng không được ngủ hẳn; 15 s lúc bị che, và cửa sổ hiện lại thì hỏi
         NGAY nên thanh tiến độ của Boss tươi ngay giây đầu tiên. */
      const dongHo = moNhip(() => {
        void getJob(job.id)
          .then((j) => {
            bao({ done: j.done, total: j.total || anh.length });
            if (!isJobTerminal(j.state)) return;
            if (j.state === 'failed') ketThuc(new Error(j.error || translate(getLang(), 'the export failed')));
            else if (j.state === 'cancelled') ketThuc(new Error('__HUY__'));
            else ketThuc();
          })
          .catch(() => {
            /* Một lần trượt không giết lô — engine đang nghiền một tấm 45 MP thì poll lỡ nhịp là
               chuyện thường (cùng triết lý với `POLL_MISS_LIMIT` của store). Khác ở chỗ đây có SSE
               chạy song song, nên không cần sổ trượt riêng. */
          });
      }, { msHien: 1000, msChe: 15_000 });

      void streamJobEvents(
        job.id,
        (ev) => {
          if (ev.type === 'progress') {
            if (ev.phase === 'skipped' && ev.skipped) boQua.push(ev.skipped.name);
            if (typeof ev.done === 'number') bao({ done: ev.done, total: ev.total || anh.length });
          } else if (ev.type === 'done') {
            if (ev.state === 'failed') ketThuc(new Error(ev.error || translate(getLang(), 'the export failed')));
            else if (ev.state === 'cancelled') ketThuc(new Error('__HUY__'));
            else ketThuc();
          }
        },
        huyController?.signal,
      ).catch(() => {
        /* Luồng đứt: vòng `getJob` ở trên vẫn đang chạy và sẽ kết luận. */
      });
    });

    /* ── DANH SÁCH FILE THẬT ────────────────────────────────────────────────────────────────
       Đọc `outputs` của job với `full=true` chứ không tự đoán tên: engine có thể ĐỔI tên khi
       trùng (`stem 2`) hoặc cắt tên quá dài, và một bảng tra dựng bằng phỏng đoán là một lưới ảnh
       vỡ trên máy khách. Khổ w/h cũng lấy từ đây — đó là khổ FILE ĐÃ GHI, không phải khổ ảnh gốc
       (hai số đó khác nhau từ khi có bước hình học). */
    const day = await getJob(job.id, true);
    const outs: JobOutput[] = day.outputs ?? [];
    const theoStt = new Map<number, JobOutput>();
    for (const o of outs) {
      if (o.kenh && o.kenh !== KENH_XEM_ID) continue;
      const stem = tenCuoi(o.output).replace(/\.[^.]+$/, '');
      const stt = Number(stem);
      if (Number.isFinite(stt) && stt >= 1) theoStt.set(stt, o);
    }

    const dsAnh: AnhGallery[] = [];
    for (let i = 0; i < anh.length; i += 1) {
      const o = theoStt.get(i + 1);
      if (!o) continue; // ảnh bị bỏ qua (không đọc được) — đã kê ở `boQua`
      dsAnh.push({
        photoId: anh[i]!.id,
        stt: i + 1,
        file: tenCuoi(o.output),
        w: o.width,
        h: o.height,
      });
    }
    if (dsAnh.length === 0) {
      throw new Error(translate(getLang(), 'The engine wrote no photo — nothing was handed over.'));
    }

    /* ── GHI TRANG ──────────────────────────────────────────────────────────────────────────
       Ba file chữ qua `save_text_file` nhánh `directory`: ghi atomic (tmp + rename), tự
       `create_dir_all`, không hộp thoại — cùng cửa mà phiên làm việc đang dùng mỗi giây. */
    bao({ pha: 'ghi-trang', done: dsAnh.length, total: anh.length });
    const doc: GalleryDoc = {
      format: 'sky-gallery',
      version: 1,
      galleryId,
      buoiId: req.buoiId,
      tenKhach: req.tenKhach,
      ngayChup: req.ngayChup,
      taoLuc: Date.now(),
      thuMuc,
      anh: dsAnh,
      choTaiBanNho: req.choTaiBanNho,
      soToiDa: req.soToiDa,
      loiNhan: req.loiNhan,
    };
    const bam = req.matKhau ? bamMatKhau(req.matKhau, galleryId) : '';
    const khach = locChoKhach(doc, bam);
    await ghiChu(thuMuc, 'gallery.js', dungGalleryJs(khach));
    await ghiChu(thuMuc, 'index.html', dungGalleryHtml({ khach }));
    await ghiChu(thuMuc, 'README.txt', dungReadme(doc, Boolean(bam)));

    /* Sổ studio ghi SAU CÙNG: một sổ trỏ vào một thư mục chưa có trang web là một mục «nạp lựa
       chọn» dẫn tới hư không. Ghi hỏng (bản web) thì lô vẫn thành công — thư mục giao khách đã
       nằm trên đĩa — nhưng phải NÓI RA, vì không có sổ thì chiều về không chạy. */
    const daLuu = await luuGallery(doc);
    bao({
      pha: 'xong',
      done: dsAnh.length,
      total: anh.length,
      doc,
      boQua,
      loi: daLuu
        ? null
        : translate(
            getLang(),
            'The gallery folder is written, but this app could not remember it — loading the client’s picks back will not work.',
          ),
    });
    return doc;
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    if (raw === '__HUY__') {
      bao({ pha: 'huy', loi: null });
      throw new Error(translate(getLang(), 'The gallery export was cancelled.'));
    }
    bao({ pha: 'loi', loi: raw });
    throw error instanceof Error ? error : new Error(raw);
  } finally {
    datDangChayGallery(false);
    jobIdHienTai = null;
    huyController = null;
  }
}
