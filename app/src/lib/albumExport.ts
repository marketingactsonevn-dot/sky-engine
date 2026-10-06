/**
 * XUẤT ALBUM — trang → JPG (đường `POST /jobs` đã có) → PDF (route mới `POST /album/pdf`).
 *
 * ================================================================================================
 * KHÔNG CÓ ĐƯỜNG XUẤT THỨ HAI
 * ================================================================================================
 * Mỗi trang album là một mục `{collage:{…}}` của CHÍNH `POST /jobs` mà collage đang đi — cùng
 * hàng đợi, cùng worker, cùng `_render_full` cho từng ô, cùng phép ghi atomic `.part`+`os.replace`.
 * Nhờ vậy một ô trong trang album trùng bit với chính tấm ảnh đơn của nó (bất biến A-2), và mọi
 * thứ đã trả giá để có (kiểm sớm 400, tiến độ per-ô, huỷ giữa lô) tự có mặt mà không viết lại.
 *
 * `collageJobPayload` là hàm CỦA `lib/collage.ts` và file này chỉ IMPORT ĐỌC — không sửa một dòng
 * nào bên đó (ranh giới mũi B, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO PDF PHẢI LÀ MỘT ROUTE ENGINE, KHÔNG PHẢI VIỆC CỦA WEBVIEW
 * ================================================================================================
 * Một quyển 30 trang khổ 30×45 là 30 × 19,5 MP. Dựng ngần ấy pixel trong WKWebView để đóng gói
 * PDF là chạm trần canvas (đo 21/08: 268,4 MP) và ăn hàng GB RAM của tiến trình giao diện — tức
 * là làm chết chính cái cửa sổ người dùng đang nhìn. Engine đã có Pillow 11.3.0, mở LƯỜI từng
 * file JPG rồi ghi tiếp vào PDF: đỉnh RAM bằng ĐÚNG một trang.
 *
 * Hai hàng rào của route đó nằm ở đây (app phải kiểm trước để người dùng biết SỚM), và nằm cả ở
 * `service.py` (engine không tin app):
 *   · `albumPdf` phải có trong `/health.features` — engine cũ không có route, gọi liều là 404 sau
 *     khi đã render xong 30 trang JPG, tức người dùng chờ mười phút để nhận một lỗi.
 *   · file trang phải TỒN TẠI và cùng khổ pixel — PDF một khổ cho cả quyển (`resolution` của
 *     Pillow áp cho mọi trang), lệch khổ là trang in ra sai kích thước mà không ai báo.
 */

import {
  albumMm,
  anhTrongAlbum,
  khoPx,
  soORong,
  type AlbumDoc,
  type TrangAlbum,
} from './album';
import { datDangChayAlbum } from './albumRunState';
import { collageJobPayload, type CollageJobItem, type CollagePhotoSource } from './collage';
import { getLang, translate } from './i18n';
import {
  ApiError,
  albumPdf,
  cancelJob,
  createJob,
  engineFeatures,
  isJobTerminal,
  syncJob,
  type IccChon,
  type Job,
  type JobPhoto,
} from './api';

/* ================================================================================================
 * 1. TÊN FILE TRANG
 * ============================================================================================== */

/**
 * `trang-001` … — SỐ CÓ ĐỆM 0, và đó không phải thẩm mỹ.
 *
 * Nhà in nhận một thư mục JPG và sắp bằng Finder/Explorer, tức sắp theo CHỮ. `trang-10` đứng
 * trước `trang-2` là một quyển album in sai thứ tự — lỗi phát hiện được ở giai đoạn duy nhất
 * không sửa được nữa. Ba chữ số phủ tới 999 trang; quá đó thì đệm tự dài ra.
 */
export function tenTrang(i: number, tong: number): string {
  const rong = Math.max(3, String(Math.max(1, tong)).length);
  return `trang-${String(i + 1).padStart(rong, '0')}`;
}

/* ================================================================================================
 * 2. PAYLOAD MỘT TRANG
 * ============================================================================================== */

/**
 * Một trang → mục job. `null` = trang KHÔNG có ô nào có ảnh.
 *
 * Trang rỗng bị NHẤC KHỎI lô chứ không xuất ra một tờ giấy trắng — cùng số phận với collage toàn
 * ô rỗng (`collageJobPayload` trả `null`). Người gọi phải nói con số ra trước khi bấm; xem
 * `kiemTruocKhiXuat`.
 */
export function payloadTrang(
  trang: TrangAlbum,
  nguon: Readonly<Record<string, CollagePhotoSource | undefined>>,
): CollageJobItem | null {
  /* `'canvas'` chứ KHÔNG PHẢI `'full'` — câu 19 chốt 03/08 và số đo 67× đứng sau nó: mỗi ô nạp ở
     đúng khổ Ô trên trang, không nạp khổ gốc 44,8 MP rồi thu về. Trang album đã là 300 DPI nên ô
     nào cũng đang xin vài nghìn pixel thật; `'full'` chỉ thêm thời gian chứ không thêm một chi
     tiết nào nhìn thấy được. Và `'full'` còn PHÓNG canvas theo `collageFullScale` — với album thì
     khổ canvas là khổ GIẤY, phóng nó lên là in sai kích thước. */
  return collageJobPayload(trang.doc, nguon, 'canvas');
}

/* ================================================================================================
 * 3. KIỂM TRƯỚC KHI XUẤT
 * ============================================================================================== */

export interface CanhBaoXuat {
  /** Trang không có ô nào có ảnh — sẽ bị bỏ khỏi lô. */
  trangRong: number[];
  /** Số ô rỗng trên các trang CÓ ảnh. */
  oRong: number;
  /** `photoId` album còn giữ nhưng thư viện không còn. */
  anhMat: string[];
  /** Số trang thật sự sẽ được ghi. */
  soTrangXuat: number;
}

export function kiemTruocKhiXuat(
  a: AlbumDoc,
  nguon: Readonly<Record<string, CollagePhotoSource | undefined>>,
): CanhBaoXuat {
  const trangRong: number[] = [];
  a.trang.forEach((t, i) => {
    if (!t.doc.tiles.some((o) => o.photoId && nguon[o.photoId])) trangRong.push(i);
  });
  return {
    trangRong,
    oRong: soORong(a),
    anhMat: anhTrongAlbum(a).filter((id) => !nguon[id]),
    soTrangXuat: a.trang.length - trangRong.length,
  };
}

/* ================================================================================================
 * 4. XUẤT JPG TỪNG TRANG
 * ============================================================================================== */

export interface TienDoXuat {
  /** Trang đã ghi xong. */
  xong: number;
  tong: number;
  /** Câu ngắn cho thanh tiến độ; đã là chữ engine nói, hiện nguyên văn. */
  giaiDoan?: string;
}

export interface KetQuaXuatJpg {
  jobId: string;
  /** Đường dẫn file JPG THEO ĐÚNG THỨ TỰ TRANG — đây là thứ `/album/pdf` ăn vào. */
  duongDan: string[];
  /** Trang bị engine bỏ qua (ảnh lỗi) — nói ra, không nuốt. */
  boQua: { ten: string; loi: string }[];
}

/**
 * Chất lượng JPG của trang album: **95, chroma 4:4:4**.
 *
 * Không phải con số cho đẹp. Trang album đi thẳng vào máy in offset/laser: q80 «đủ dùng cho web»
 * để lộ vệt nén ở vùng chuyển màu da và quanh chữ ngay ở khổ 30 cm. 95 + 4:4:4 là mức đã dùng cho
 * đường in 30×45 của khuôn xuất theo kênh; giữ chung một con số để hai đường in không cho ra hai
 * chất lượng khác nhau.
 */
export const QUALITY_TRANG = 95;

/**
 * Đặt lô ghi JPG cho cả quyển và THEO tới khi job dừng.
 *
 * TRẢ VỀ ĐƯỜNG DẪN THEO THỨ TỰ TRANG, không theo thứ tự `outputs[]`: engine có một worker nên
 * thực tế hai thứ trùng nhau hôm nay, nhưng PDF mà sai thứ tự trang là hỏng cả quyển và không
 * được phép dựa vào một chi tiết thực thi. Ghép lại bằng chính `outName` app đã đặt.
 */
export async function xuatAlbumJpg(
  a: AlbumDoc,
  nguon: Readonly<Record<string, CollagePhotoSource | undefined>>,
  thuMucTrang: string,
  onTienDo?: (t: TienDoXuat) => void,
  huy?: { huy: boolean },
): Promise<KetQuaXuatJpg> {
  const co = await engineFeatures();
  if (!co.includes('collage')) {
    throw new Error(
      translate(
        getLang(),
        'This engine build cannot render album pages — restart the engine on the current build.',
      ),
    );
  }

  const muc: { ten: string; payload: object }[] = [];
  a.trang.forEach((t, i) => {
    const item = payloadTrang(t, nguon);
    if (item) muc.push({ ten: tenTrang(i, a.trang.length), payload: item.payload });
  });
  if (!muc.length) {
    throw new Error(translate(getLang(), 'Every page in this album is still empty — nothing to export.'));
  }

  const photos: JobPhoto[] = muc.map((m) => ({ ...m.payload, outName: m.ten }) as unknown as JobPhoto);

  /* ── CỬA BIA MỘ SỐ 1: CHƯA GỬI GÌ CẢ (mũi QUÉT-HUỶ, 30/08) ────────────────────────────────
     §N6 — cùng hình dạng đã lộ ở MiniMax, lô ⌘E, quét mặt album, hộp thoại Xuất và gallery.
     Ở đây nhẹ hơn năm chỗ kia vì cửa số 2 đã có sẵn (vòng `theoJob` đọc `huy` NGAY ở nhịp đầu
     và gửi `DELETE`), nhưng khoảnh này vẫn có thật: `AlbumExportDialog` bật nút Huỷ từ
     `setChay(true)`, rồi hàm này đi hỏi `/health` (`engineFeatures`) và dựng payload cho tới 30
     trang trước khi `createJob`. Không có dòng dưới đây thì một cú Huỷ trong khoảnh ấy vẫn GỬI
     job đi rồi mới huỷ — engine kịp nghiến xong một trang 19,5 MP (worker chỉ kiểm cờ GIỮA hai
     mục). Chưa gửi gì thì đừng gửi. Cùng câu lỗi với vòng `theoJob` — một kết cục, một lời. */
  if (huy?.huy) throw new Error(translate(getLang(), 'Export cancelled.'));

  const job = await createJob(photos, {
    outputDir: thuMucTrang,
    format: 'jpg',
    quality: QUALITY_TRANG,
    jpegChroma: '444',
    /* `design: false` — trang album chưa mang lớp chữ/logo ở đợt này, và khai thẳng FALSE làm
       `design.wanted()` bên engine trả về trước cả một lượt đọc đĩa. Đợt sau nối `TrangAlbum.design`
       thì đổi đúng một dòng này cùng với chỗ dựng lớp. */
    design: false,
    /* KHÔNG gửi `maxLongEdge`: khổ trang là khổ GIẤY, đã nằm trong `collage.w/h`. Một cạnh dài
       cấp lô chen vào là in ra sai kích thước. `_render_collage_file` cố ý không chạy `_fit_export`
       nên trường này vốn cũng không tới được — không gửi để không ai đọc nhầm ý định. */
    suffix: '_album',
  });

  const duongDan = await theoJob(job, muc.length, onTienDo, huy);
  const ketQua = new Map<string, string>();
  for (const o of duongDan.outputs) {
    const stem = (o.output.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '');
    ketQua.set(stem, o.output);
  }

  const thieu: string[] = [];
  const duong: string[] = [];
  for (const m of muc) {
    const p = ketQua.get(m.ten);
    if (p) duong.push(p);
    else thieu.push(m.ten);
  }
  if (thieu.length) {
    throw new Error(
      translate(getLang(), 'The engine did not write these pages: {list}. The PDF was not built.', {
        list: thieu.join(', '),
      }),
    );
  }

  return { jobId: job.id, duongDan: duong, boQua: duongDan.boQua };
}

/** Vòng theo job — poll mỗi giây, KHÔNG dùng SSE: một lô album là 6–30 mục, không phải 300. */
async function theoJob(
  job: Job,
  tong: number,
  onTienDo?: (t: TienDoXuat) => void,
  huy?: { huy: boolean },
): Promise<{ outputs: { output: string }[]; boQua: { ten: string; loi: string }[] }> {
  let hienTai: Job = job;
  onTienDo?.({ xong: 0, tong });
  for (;;) {
    if (huy?.huy) {
      try {
        await cancelJob(hienTai.id);
      } catch {
        /* Job có thể vừa xong — `cancelled:false` không phải một sự cố, xem doc `cancelJob`. */
      }
      throw new Error(translate(getLang(), 'Export cancelled.'));
    }
    await new Promise((r) => setTimeout(r, 800));
    let tuoi: Job | null;
    try {
      tuoi = await syncJob(hienTai.id, true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) continue; // engine chớp — thử lại vòng sau
      throw e;
    }
    /* 404 = engine đã khởi động lại, job biến mất. Đó là MỘT CÂU TRẢ LỜI («không còn job này»),
       không phải một lỗi mạng để thử lại mãi — xem doc `syncJob`. */
    if (!tuoi) throw new Error(translate(getLang(), 'The engine restarted while the album was exporting.'));
    hienTai = tuoi;
    onTienDo?.({ xong: hienTai.done, tong: hienTai.total || tong });
    if (isJobTerminal(hienTai.state)) break;
  }
  if (hienTai.state !== 'done') {
    throw new Error(hienTai.error || translate(getLang(), 'Album export {state}.', { state: hienTai.state }));
  }
  return {
    outputs: hienTai.outputs ?? [],
    boQua: (hienTai.skipped ?? []).map((s) => ({ ten: s.name, loi: s.error })),
  };
}

/* ================================================================================================
 * 5. PDF
 * ============================================================================================== */

export interface DauCatXen {
  /** Bề rộng dải trắng thêm quanh trang để chứa dấu cắt, mm. */
  leMm: number;
}

export interface YeuCauPdf {
  /** JPG từng trang, ĐÚNG thứ tự trang. */
  trang: string[];
  /** Khổ tờ giấy KỂ CẢ tràn lề, mm — engine đặt `resolution` từ đây, không tự đoán. */
  khoMm: { w: number; h: number };
  dpi: number;
  /** Đường dẫn PDF đích, tuyệt đối. */
  out: string;
  /** Có vẽ dấu cắt xén không. Vắng = không (trang PDF bằng đúng ảnh). */
  dauCat?: DauCatXen | null;
  /** Tràn lề mm — chỉ dùng để đặt dấu cắt vào ĐÚNG đường thành phẩm. */
  tranLeMm?: number;
  /** HỒ SƠ ĐÍCH của nhà in (HM-RT-35, cờ `iccDich`): mỗi trang chuyển sRGB → hồ sơ này trước khi ghi PDF. Vắng = sRGB. */
  icc?: IccChon | null;
}

export interface KetQuaPdf {
  path: string;
  soTrang: number;
  /** Khổ trang PDF THẬT (mm) — kể cả dải dấu cắt nếu có. Phép nghiệm thu đo đúng con số này. */
  khoMm: { w: number; h: number };
  dpi: number;
  bytes: number;
  /** Hồ sơ đích đã dùng (tên + hệ kênh) — `null` = sRGB. `nhung`/`yDinhIn` (cờ `iccNhung`, 25/09): hồ sơ nằm TRONG
   *  PDF (ảnh `/ICCBased`); `yDinhIn` = "GTS_PDFX" khi hồ sơ lớp máy in thành `/OutputIntents`. Engine 24/09 không gửi. */
  icc?: { ten: string; kenh: string; yDo: string; bpc: boolean; nhung?: boolean; yDinhIn?: string | null } | null;
}

/**
 * Gọi `POST /album/pdf`.
 *
 * Hạn 10 phút: ghép 30 trang 19,5 MP đo được 214 ms cho 10 trang, nhưng đó là trên SSD nhàn rỗi và
 * trên máy đang render nền thì nó dài ra. Hạn ở đây chỉ để thoát ca engine chết hẳn.
 */
export async function xuatAlbumPdf(req: YeuCauPdf): Promise<KetQuaPdf> {
  const co = await engineFeatures();
  if (!co.includes('albumPdf')) {
    throw new Error(
      translate(
        getLang(),
        'This engine build cannot write album PDFs yet — restart the engine on the current build. The page JPEGs are already on disk.',
      ),
    );
  }
  /* 26/08 — hai mươi sáu dòng `fetch` + dựng `ApiError` bằng tay ở đây đã được thay bằng một
     lời gọi. Không mất gì: `request()` bên `api.ts` làm ĐÚNG cùng ba việc mà bản cũ chép tay
     (hạn 600 000 ms cho lượt ghép, `ApiError(0, 'Cannot reach…')` khi engine tắt, và đọc thân
     `{"error": …}` thành câu của engine), chỉ khác là nay chỉ còn MỘT bản để sửa. Phần gác cờ
     `albumPdf` của `/health` ngay trên vẫn là việc của file này. */
  return albumPdf<YeuCauPdf, KetQuaPdf>(req);
}

/* ================================================================================================
 * 6. MỘT CÚ BẤM — JPG rồi PDF
 * ============================================================================================== */

export interface TuyChonXuatAlbum {
  /** Thư mục người dùng chọn. App tự dựng `<thuMuc>/<tên album>/trang/…` bên dưới. */
  thuMuc: string;
  /** Có ghép PDF không. Tắt = chỉ JPG từng trang. */
  lamPdf: boolean;
  /** Dải trắng chứa dấu cắt xén, mm. 0 = không vẽ dấu. */
  dauCatMm: number;
  /** Hồ sơ ICC đích cho PDF (HM-RT-35). Vắng/null = sRGB như cũ. */
  icc?: IccChon | null;
}

export interface KetQuaXuatAlbum {
  thuMucTrang: string;
  duongDanTrang: string[];
  pdf: KetQuaPdf | null;
  boQua: { ten: string; loi: string }[];
}

/**
 * Tên thư mục an toàn cho một quyển: bỏ ký tự cấm của hệ tệp, giữ dấu tiếng Việt.
 *
 * KHÔNG bỏ dấu: đây là thư mục trên máy studio, người ta đọc nó bằng mắt và «Album Cưới An-Bình»
 * dễ tìm hơn «Album Cuoi An-Binh». Chỉ chặn đúng những ký tự làm hỏng đường dẫn.
 */
export function tenThuMucAlbum(ten: string): string {
  const sach = ten.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  return sach.slice(0, 100) || 'Album';
}

export async function xuatAlbum(
  a: AlbumDoc,
  nguon: Readonly<Record<string, CollagePhotoSource | undefined>>,
  opt: TuyChonXuatAlbum,
  onTienDo?: (t: TienDoXuat) => void,
  huy?: { huy: boolean },
): Promise<KetQuaXuatAlbum> {
  /* GIƠ CỜ «LÔ ALBUM ĐANG CHẠY» quanh TRỌN lô (24/08) — đường duy nhất để ⌘Q/nút đỏ/nút restart
     engine biết mà HỎI thay vì giết engine giữa 30 trang 19,5 MP (UiBusy trong `dang_ban()`,
     hợp đồng 17/08). Bật ở đây chứ không ở hộp thoại: hàm này là nơi lô SỐNG, và một `finally`
     duy nhất là chỗ duy nhất bảo đảm cờ không kẹt `true` — kể cả khi hộp thoại unmount giữa lô. */
  datDangChayAlbum(true);
  try {
    const sep = opt.thuMuc.includes('\\') && !opt.thuMuc.includes('/') ? '\\' : '/';
    const goc = `${opt.thuMuc.replace(/[\\/]+$/, '')}${sep}${tenThuMucAlbum(a.ten)}`;
    const thuMucTrang = `${goc}${sep}trang`;

    const jpg = await xuatAlbumJpg(a, nguon, thuMucTrang, onTienDo, huy);
    if (!opt.lamPdf) {
      return { thuMucTrang, duongDanTrang: jpg.duongDan, pdf: null, boQua: jpg.boQua };
    }

    onTienDo?.({ xong: jpg.duongDan.length, tong: jpg.duongDan.length, giaiDoan: 'PDF' });
    const px = khoPx(a);
    const mm = albumMm(a.kho, a.traiHaiTrang, a.tranLeMm);
    const pdf = await xuatAlbumPdf({
      trang: jpg.duongDan,
      khoMm: mm,
      dpi: a.dpi,
      out: `${goc}${sep}${tenThuMucAlbum(a.ten)}.pdf`,
      dauCat: opt.dauCatMm > 0 ? { leMm: opt.dauCatMm } : null,
      tranLeMm: a.tranLeMm,
      ...(opt.icc ? { icc: opt.icc } : {}),
    });
    /* Đối chiếu khổ pixel app đã hứa với khổ giấy đã gửi — nếu engine tính ra một `resolution`
       khác thì trang in ra sai kích thước, và đó là thứ chỉ phát hiện được ở nhà in. Sai thì NÓI,
       không sửa hộ: hai bên phải cùng một phép tính, không phải một bên đi chiều lòng bên kia. */
    const dpiThat = (px.w / (mm.w / 25.4));
    if (Math.abs(dpiThat - a.dpi) > 1) {
      throw new Error(
        translate(getLang(), 'Page size mismatch: {px} px over {mm} mm is {got} DPI, not {want}.', {
          px: `${px.w}×${px.h}`,
          mm: `${mm.w}×${mm.h}`,
          got: dpiThat.toFixed(1),
          want: String(a.dpi),
        }),
      );
    }
    return { thuMucTrang, duongDanTrang: jpg.duongDan, pdf, boQua: jpg.boQua };
  } finally {
    datDangChayAlbum(false);
  }
}
