/**
 * THAY NGUỒN BẰNG BẢN SẠCH — nửa «xem trong app» của mũi FC-LUỒNG (29/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * LUỒNG MỚI ĐẠI CA YÊU CẦU, VÀ FILE NÀY LÀ MẮT XÍCH GIỮA
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 3.4 bấm CONFIRM là ghi file ra Desktop/clips — Đại ca nhìn preview thì «không có gì xảy
 * ra», vì kết quả nằm NGOÀI app. Luồng mới: bản sạch vào SÂN XEM TRƯỚC của app
 * (`watermark.rs::san_xem_truoc`), và file này nghe hàng đợi để — ngay khi một clip `done` —
 * THAY file dưới chân nguồn tương ứng trong project (`swapSourceMedia`, một bước lịch sử, ⌘Z
 * trả lại nguồn gốc). Preview đổi sang bản sạch tại chỗ; split/cut/chỉnh tiếp thoải mái; file
 * thật chỉ ghi khi START_RENDER.
 *
 * VÌ SAO NGHE Ở TẦNG SERVICE CHỨ KHÔNG TRONG `WatermarkStage`: lô chạy tiếp khi khung duyệt đã
 * đóng (đó là cả lý do hàng đợi sống trong Rust — xem đầu `watermarkService.ts`). Cú thay nguồn
 * phải xảy ra dù khung đang mở hay không, nên nó sống cùng đời với tai nghe hàng đợi: cắm một
 * lần lúc CutWorkspace mount.
 *
 * BA CỬA DỌN FILE STAGING (đủ bộ theo lệnh):
 *   · THAY BẰNG LƯỢT XOÁ MỚI — sổ `fileCuaNguon` giữ file đang treo dưới mỗi nguồn; lượt sau
 *     swap xong thì file cũ được `xoaFileStaging` (Rust tự kiểm file có nằm trong sân không).
 *   · GỠ NGUỒN / DỌN DỰ ÁN — `clearAll` là điểm duy nhất nguồn bị thu hồi THẬT (nghĩa địa +
 *     ngăn xếp lịch sử cùng bị xoá, xem FC-02); nó báo qua `stagedBridge` và ở đây lọc ra phần
 *     là file sân staging. `removeSource` KHÔNG dọn ngay — ⌘Z còn trả nguồn lại được.
 *   · THOÁT APP — `watermark::clear_staging()` ở `RunEvent::Exit` dọn nguyên sân, kể cả khi
 *     webview chết không kịp nói gì.
 */

import { DAU_SAN_XEM_TRUOC, demTrangThai, type AnhChupHangCho, type TomTatMuc } from '../core/watermark';
import { onWatermarkChange, xoaFileStaging } from './watermarkService';
import { setStagedPurger } from '../store/stagedBridge';
import { useStore } from '../store/useStore';
import { useCongCu } from '../store/congCu';
import { droppedSourceRefFromPath, engine, sourcePlaybackUrl } from '../engine';
import { moLaiLoWatermark, notify, onWorkspaceChange, workspaceHienTai } from '../host';
import { getLang, translate } from '../../lib/i18n';
/* CHIP «VIỆC NỀN» trên header (WM-02, 10/09) — sổ cấp app, Header đọc, ở đây ghi. File này là
   chỗ đúng để ghi vì nó đã là người duy nhất theo dõi VÒNG ĐỜI CẢ LÔ (câu tóm tắt lúc lô ngưng
   ở ngay dưới) — một sổ thứ hai theo dõi cùng cái lô là hai chỗ để lệch nhau. */
import { batDau, capNhat, datAn, ketThuc } from '../../lib/tienTrinhNen';

/** Một `outputPath` có phải bản trong sân xem trước không — hợp đồng chữ với Rust. */
function laFileStaging(path: string): boolean {
  return path.includes(DAU_SAN_XEM_TRUOC);
}

/** Các mục done đã xử lý, khoá `clipId|outputPath`: RETRY ra outputPath mới thì swap lại. */
const daThay = new Set<string>();
/** File staging đang treo dưới mỗi nguồn — để lượt xoá SAU dọn được bản của lượt TRƯỚC. */
const fileCuaNguon = new Map<string, string>();

let daNoi = false;
let truocConChay = false;
/** Mã lô đang được chip nền theo dõi — `0` = không có. Chặn callback muộn của lô cũ. */
let idNen = 0;

/**
 * Phần trăm TỔNG của lô cho chip, hoặc `null` khi backend chưa có số đúng cho một mục đang chạy
 * (`totalUs = 0` — `docs/BAY-FAST-CUT.md` §I-bis mục 11: không bịa). Mục xong = 1, đang chạy = out/total, còn lại = 0.
 */
function phanTramLo(items: readonly TomTatMuc[]): number | null {
  if (items.length === 0) return null;
  let tong = 0;
  for (const m of items) {
    if (m.status === 'done') tong += 1;
    else if (m.status === 'running') {
      if (!(m.totalUs > 0)) return null;
      tong += Math.max(0, Math.min(1, m.outUs / m.totalUs));
    }
  }
  return Math.round((tong / items.length) * 100);
}

function ghiChipNen(anh: AnhChupHangCho, conChay: boolean): void {
  const t = (k: string, v?: Record<string, string | number>) => translate(getLang(), k, v);
  const dem = demTrangThai(anh.items);
  const total = anh.items.length;
  if (conChay) {
    const nhan = anh.modelLoading
      ? t('Loading the AI model…')
      : t('Removing watermark · {done}/{total}', { done: dem.done, total });
    const chiTiet = t('Removing the watermark from {total} clip(s) — {done} done. Click to open the batch.', {
      total,
      done: dem.done,
    });
    const phanTram = anh.modelLoading ? null : phanTramLo(anh.items);
    if (!truocConChay) {
      // `workspace: 'cut'`: chip đổi workspace qua cửa CÓ CANH của vỏ app trước khi `moLai`
      // (HM-AI-02) — `moLaiLoWatermark` tự `setWorkspace('cut')` thì đi vòng qua cửa ấy.
      idNen = batDau({ loai: 'watermark', nhan, chiTiet, phanTram, workspace: 'cut', moLai: moLaiLoWatermark });
    } else {
      capNhat(idNen, { nhan, chiTiet, phanTram });
    }
    return;
  }
  if (truocConChay && idNen > 0) {
    // Terminal. Ba câu của brief: «Đã xóa watermark» · «Xong 3/4 · 1 lỗi» · «Đã dừng».
    const hong = dem.failed;
    const dung = dem.cancelled;
    if (hong > 0) {
      ketThuc(idNen, {
        nhan: t('Done {done}/{total} · {failed} failed', { done: dem.done, total, failed: hong }),
        chiTiet: t('Watermark removal finished with errors — open Fast Cut to read why and retry.'),
        ketCuc: 'loi',
      });
    } else if (dung > 0 && dem.done < total) {
      ketThuc(idNen, { nhan: t('Watermark removal stopped'), ketCuc: 'dung' });
    } else {
      ketThuc(idNen, {
        nhan: t('Watermark removed'),
        chiTiet: t('Watermark removed from {total} clip(s).', { total }),
        ketCuc: 'ok',
      });
    }
  }
}

/** Chip thừa khi khung duyệt watermark đang MỞ ngay trong Fast Cut (brief: chip hiện KHI PANEL ĐÓNG). */
function capNhatAn(): void {
  datAn(useCongCu.getState().watermarkMo && workspaceHienTai() === 'cut');
}
/** Đếm của LÔ hiện tại, cho MỘT câu tóm tắt lúc lô ngưng (không toast từng clip — mũi 1). */
let demThay = 0;
let demHong = 0;
const hongDaDem = new Set<string>();

async function thayMotMuc(m: TomTatMuc): Promise<boolean> {
  const st = useStore.getState();
  const entry = st.sources.find((e) => e.id === m.clipId);
  // Nguồn đã bị gỡ giữa lô, hoặc clipId không phải một nguồn (caller lạ) — bỏ qua êm; file
  // staging mồ côi ấy chờ cửa dọn thoát-app.
  if (!entry) return false;

  // Dựng ref cho bản sạch. `source_ref_for_path` là đường chuẩn (desktop); không có thì rơi về
  // một ref tối thiểu — path là thứ ffmpeg cần, sizeBytes đã có từ event `done`.
  const ref = (await droppedSourceRefFromPath(m.outputPath)) ?? {
    path: m.outputPath,
    name: entry.ref.name,
    sizeBytes: m.bytes,
  };
  const [url, probe] = await Promise.all([
    sourcePlaybackUrl(ref).catch(() => null),
    engine.probe(ref).catch(() => null),
  ]);

  const ok = useStore
    .getState()
    .swapSourceMedia(m.clipId, { path: m.outputPath, sizeBytes: ref.sizeBytes, probe, url });
  if (!ok) return false;

  // Bản sạch của lượt TRƯỚC (nếu có) vừa hết người trỏ tới — dọn. So path để lượt chạy lại
  // cùng một file (retry không đổi outputPath) không tự xoá chính nó.
  const cu = fileCuaNguon.get(m.clipId);
  if (cu && cu !== m.outputPath) void xoaFileStaging([cu]);
  fileCuaNguon.set(m.clipId, m.outputPath);
  return true;
}

async function nhanAnhChup(anh: AnhChupHangCho): Promise<void> {
  for (const m of anh.items) {
    if (m.status === 'done' && laFileStaging(m.outputPath)) {
      const khoa = `${m.clipId}|${m.outputPath}`;
      if (daThay.has(khoa)) continue;
      daThay.add(khoa);
      if (await thayMotMuc(m)) demThay += 1;
    } else if (m.status === 'failed' && !hongDaDem.has(m.clipId)) {
      hongDaDem.add(m.clipId);
      demHong += 1;
    }
  }

  // LÔ vừa ngưng (đang chạy → đứng): nói MỘT câu tóm tắt, không phải một toast mỗi clip.
  // Đây cũng là lời hồi đáp nhìn-thấy-được của cú bấm CONFIRM — «bấm mà không có gì xảy ra»
  // không được phép tái diễn dù người dùng đã rời khung duyệt.
  const conChay = anh.running || anh.items.some((m) => m.status === 'pending' || m.status === 'running');
  ghiChipNen(anh, conChay);
  if (truocConChay && !conChay) {
    if (demThay > 0) {
      notify('info', translate(getLang(),
        '{count} clip(s) cleaned - the timeline now plays the cleaned copies. Undo restores the originals; START_RENDER writes the real files.',
        { count: demThay }));
    }
    if (demHong > 0) {
      notify('error', translate(getLang(),
        '{count} clip(s) could not be cleaned - open REMOVE WATERMARK to read why and retry.',
        { count: demHong }));
    }
    demThay = 0;
    demHong = 0;
    hongDaDem.clear();
  }
  truocConChay = conChay;
}

/**
 * Cắm tai nghe MỘT LẦN cho cả đời webview — gọi từ `CutWorkspace` cạnh `initWatermarkService`.
 * Idempotent, cùng lệ.
 */
export function initWatermarkSwap(): void {
  if (daNoi) return;
  daNoi = true;
  // Chuỗi hoá các lượt xử lý: hai snapshot sát nhau không được swap chen nhau trên cùng nguồn.
  let duoi: Promise<void> = Promise.resolve();
  onWatermarkChange((anh) => {
    duoi = duoi.then(() => nhanAnhChup(anh)).catch(() => {
      /* Một lượt swap hỏng không được giết cả chuỗi — lô sau vẫn phải thay được nguồn. */
    });
  });
  // Chip nền ẩn khi khung duyệt đang mở trước mắt — nghe cả cờ panel lẫn workspace.
  capNhatAn();
  useCongCu.subscribe((st, truoc) => {
    if (st.watermarkMo !== truoc.watermarkMo) capNhatAn();
  });
  onWorkspaceChange(() => capNhatAn());
  // `clearAll` thu hồi thật các nguồn → phần nào là file sân staging thì nhờ Rust xoá.
  setStagedPurger((paths) => {
    const cuaSan = paths.filter(laFileStaging);
    if (cuaSan.length > 0) void xoaFileStaging(cuaSan);
    for (const [id, p] of [...fileCuaNguon]) {
      if (cuaSan.includes(p)) fileCuaNguon.delete(id);
    }
  });
}
