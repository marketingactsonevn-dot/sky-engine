/**
 * RECAP TỰ RẢI ẢNH THEO NHỊP (HM-AI-06) — phần BẨN: engine, ffmpeg, store. Toán ở `core/recap.ts`.
 *
 *   ảnh ──① engine `/anh-clip` (xoay/ICC/HEIC/RAW, hạ khổ, giờ chụp EXIF)──► PNG sRGB
 *       ──② thứ tự + kế hoạch nhịp (thuần)──► N khe ảnh (dư hai đầu)
 *       ──③ `run_cut` + `buildAnhClipArgs` từng khe vào SÂN TẠM nhóm gộp (`stage_merge_dir`)
 *       ──④ `stage_concat_list` + `buildConcatArgs` (copy) ──► MỘT master `<config>/anh-clip/recap-<khoá>.mp4`
 *       ──⑤ engine `/mat-khung` ở giữa từng khe (Ken Burns bám mặt)
 *       ──⑥ MỘT giao dịch lịch sử «Build recap»: thêm nguồn master + N clip (một nhóm gộp) + dải nhạc gắn vào
 *
 * VÌ SAO MỘT MASTER CHỨ KHÔNG N CLIP ẢNH (đo 24/09): N nguồn đi thẳng vào
 * vùng chưa đo sạch của thư viện nguồn (48 nguồn sạch, vết nặng đầu tiên ở ~96 — `store/sources.ts`) trong
 * khi recap 60–300 ảnh là ca thường; một master là MỘT nguồn. Còn dựng master bằng MỘT lượt ffmpeg N đầu
 * vào thì RAM tăng theo N (đo: 10 ảnh 2,3 GB · 20 ảnh 3,2 GB — ≈ 92 MB mỗi đầu vào) và một ảnh hỏng giết
 * cả lượt; dựng từng khe (bộ nhớ một ảnh) rồi nối copy thì chỉ thêm 0,6 s cho 20 ảnh.
 *
 * KHÔNG LỆNH RUST MỚI: sân tạm, danh sách concat, `run_cut`, huỷ — đều là của đường xuất nhóm gộp. Mảnh
 * khe nằm trong sân tạm ấy và bị dọn ở lô render kế tiếp / lúc thoát app như mọi mảnh gộp.
 *
 * MỘT ẢNH LỖI KHÔNG CHẶN CẢ LÔ (khuôn Pixelle-Video, Apache-2.0, `pipelines/linear.py:34-161`): ảnh đọc
 * không nổi bị bỏ, recap dựng bằng phần còn lại, và tổng kết ở cuối nói tên từng ảnh. Lỗi «cả máy»
 * (bản web · engine không trả lời · engine cũ) thì dừng ngay sau MỘT câu.
 */
import { chuanHoaAnhQuaEngine, doMatQuaEngine } from '../host';
import { buildAnhClipArgs, CLIP_ANH, type KieuNen } from '../engine/nenMo';
import { buildConcatArgs } from '../engine/ffmpegArgs';
import { droppedSourceRefFromPath, engine, isDesktop, sourcePlaybackUrl } from '../engine';
import { canhChuanHoa, khoaClipAnh, type KhungClipAnh } from '../core/clipAnh';
import { newId } from '../core/id';
import { hangMoChoMon } from '../core/track';
import { BIEN_DO_MAC_DINH, vungGiu, type HopChuan } from '../core/kenBurns';
import type { PhanTichNhac } from '../core/nhip';
import type { ProbeResult } from '../core/types';
import type { SourceRef } from '../engine/types';
import {
  boCucMaster,
  giayGiuaKhe,
  giayKhe,
  haRecap,
  keHoachRecap,
  luoiRecap,
  xepThuTuAnh,
  type AnhRecap,
  type ChuyenDongRecap,
  type KeHoachRecap,
  type KhoangNhac,
  type KheMaster,
  type NhipMoiAnh,
  type ThuTuRecap,
} from '../core/recap';
import { endOfTimelineSec } from '../hooks/endOfTimeline';
import { useStore } from '../store/useStore';
import { isBatchRunning } from './mediaExportService';
import { docThamSoHighlight } from './highlightSettings';

/** Nhãn bước hoàn tác — khoá i18n tiếng Anh như mọi nhãn lịch sử của store. */
export const NHAN_DUNG_RECAP = 'Build recap';

/**
 * BƯỚC CÓ TÊN + TRỌNG SỐ (khuôn `minimax/core/phases.ts`: trọng số là TỈ LỆ THỜI GIAN ĐO ĐƯỢC). Đo 24/09
 * trên ảnh thật 13 MP của bộ thử, khung 1080×1920 nền mờ, bài 113 s / 28 s (máy đang tải 6–30 — giây tuyệt đối
 * là số TẠM, trọng số chỉ dùng TỈ LỆ): chuẩn hoá 0,34 s/ảnh (lượt đầu; dùng lại 0,07) ·
 * dựng khe 0,6–1,4 s/ảnh · nối copy 0,07 s/ảnh · dò mặt 0,18–0,33 s/ảnh (kể cả dựng bộ dò) · hạ xuống
 * timeline < 3 ms cho cả lô. Tỉ lệ ≈ 20 : 60 : 4 : 15 : 1.
 */
export type BuocRecap = 'chuanHoa' | 'dungKhe' | 'noiMaster' | 'doMat' | 'haXuong';
const TRONG_SO: Record<BuocRecap, number> = { chuanHoa: 0.2, dungKhe: 0.6, noiMaster: 0.04, doMat: 0.15, haXuong: 0.01 };
const THU_TU_BUOC: BuocRecap[] = ['chuanHoa', 'dungKhe', 'noiMaster', 'doMat', 'haXuong'];

/** Phần trăm TỔNG (0..99) khi bước `buoc` đã đi được `phan` (0..1). Không bao giờ 100 trước khi xong. */
export function phanTramRecap(buoc: BuocRecap, phan: number): number {
  let truoc = 0;
  for (const b of THU_TU_BUOC) {
    if (b === buoc) break;
    truoc += TRONG_SO[b];
  }
  return Math.min(99, Math.round((truoc + TRONG_SO[buoc] * Math.min(1, Math.max(0, phan))) * 100));
}

export interface NhacRecap {
  ten: string;
  url: string;
  path?: string;
  phanTich: PhanTichNhac;
  /** Đoạn nhạc Boss chọn; vắng = cả bài. */
  khoang?: KhoangNhac | null;
}

export interface YeuCauRecap {
  anh: string[];
  nhac: NhacRecap;
  theo: ThuTuRecap;
  nhipMoiAnh: NhipMoiAnh;
  khung: KhungClipAnh;
  nen: KieuNen;
  chuyenDong: ChuyenDongRecap;
  /** Tiền tố id lượt `run_cut` — nút Dừng của hộp huỷ đúng lượt đang chạy. */
  taskId: string;
  daHuy: () => boolean;
  onTaskId: (id: string | null) => void;
  onTienDo: (phanTram: number, buoc: BuocRecap, ten?: string) => void;
}

/** Lỗi nói bằng KHOÁ i18n tiếng Anh + tham số — người gọi dịch lúc hiện (luật store/services). */
export interface CauRecap {
  loi: string;
  params?: Record<string, string | number>;
}

export type KetQuaRecap =
  | {
      ok: true;
      soAnh: number;
      boQua: number;
      khongGio: number;
      doDai: number;
      /** Ảnh đọc không nổi — bị bỏ, recap vẫn dựng. */
      anhLoi: CauRecap[];
      /** Số ảnh có mặt dò được (Ken Burns neo vào mặt); `null` = không bật chuyển động. */
      coMat: number | null;
    }
  | ({ ok: false } & CauRecap);

function tenFile(duong: string): string {
  return duong.split(/[\\/]/).pop() ?? duong;
}
function noiDuong(thuMuc: string, ten: string): string {
  const sep = thuMuc.includes('\\') && !thuMuc.includes('/') ? '\\' : '/';
  return thuMuc.endsWith(sep) ? `${thuMuc}${ten}` : `${thuMuc}${sep}${ten}`;
}

export async function dungRecap(req: YeuCauRecap): Promise<KetQuaRecap> {
  if (!isDesktop) return { ok: false, loi: 'Photo clips need the desktop app - the browser build cannot run FFmpeg.' };
  if (isBatchRunning()) {
    return { ok: false, loi: 'A render batch is still writing clips - stop it or let it finish before opening another video.' };
  }
  const fps = req.khung.fps;
  // Cầu Tauri nạp LƯỜI (cùng lệ `anhThanhClip`): bản web và gate Node không bao giờ chạm tới nó.
  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');

  /* ① CHUẨN HOÁ — mỗi ảnh một lượt engine; lỗi riêng ảnh thì bỏ ảnh ấy, lỗi cả máy thì dừng. */
  const anhLoi: CauRecap[] = [];
  const daChuan: Array<AnhRecap & { goc: string }> = [];
  let thuMuc = '';
  for (let i = 0; i < req.anh.length; i++) {
    if (req.daHuy()) return { ok: false, loi: 'Cancelled' };
    const goc = req.anh[i];
    req.onTienDo(phanTramRecap('chuanHoa', i / req.anh.length), 'chuanHoa', tenFile(goc));
    const c = await chuanHoaAnhQuaEngine(goc, canhChuanHoa(req.khung));
    if (!c.ok) {
      if (c.lyDo === 'khongGoiDuoc') {
        return { ok: false, loi: 'The engine is not answering, and photo clips need it to read the photo. Restart the engine from the header, then try again.' };
      }
      if (c.lyDo === 'khongCoCo') return { ok: false, loi: 'This engine is older than photo clips. Update the engine, then try again.' };
      anhLoi.push({ loi: 'Could not read {name}: {error}', params: { name: tenFile(goc), error: c.chiTiet ?? '' } });
      continue;
    }
    thuMuc = c.dir;
    daChuan.push({ duong: c.path, ten: tenFile(goc), chupLuc: c.chupLuc, goc });
  }
  if (daChuan.length === 0) return { ok: false, loi: 'None of the photos could be read, so there is nothing to lay out.' };

  /* ② THỨ TỰ + KẾ HOẠCH — thuần. */
  const { anh: xep, khongGio } = xepThuTuAnh(daChuan, req.theo);
  const { luoi, b0 } = luoiRecap(req.nhac.phanTich, req.nhac.khoang);
  const ke = keHoachRecap(luoi, b0, xep.length, req.nhipMoiAnh, fps);
  if (!ke) return { ok: false, loi: 'The track is too short for even one photo on two beats. Pick a longer track.' };
  const dung = xep.slice(0, ke.nhipMoiAnh.length);
  const { khe, du, tongKhung } = boCucMaster(ke);
  if (khe.some((k) => giayKhe(k.soKhung, fps) > CLIP_ANH.giayMax)) {
    return { ok: false, loi: 'One photo would stay on screen for over a minute (a long intro or outro without a beat). Trim the track, then try again.' };
  }

  /* Khoá master = danh sách ảnh đã chuẩn hoá + khe + khung + nền ⇒ dựng lại y hệt thì cùng tên, và file
     cùng tên đã có ĐÚNG số khung thì DÙNG LẠI (không ghi đè một file mà dự án đang mở có thể đang phát). */
  const khoa = khoaClipAnh(JSON.stringify([dung.map((a) => a.duong), khe.map((k) => k.soKhung)]), req.khung,
    tongKhung / fps, req.nen);
  const master = noiDuong(thuMuc, `recap-${khoa}.mp4`);
  const dungSo = (p: { durationSec: number } | null) => !!p && Math.abs(p.durationSec - tongKhung / fps) <= 0.5 / fps + 1e-3;
  const coSan = await engine.probe({ path: master, name: tenFile(master), sizeBytes: 0 }).catch(() => null);

  if (!dungSo(coSan)) {
    /* ③ DỰNG KHE vào sân tạm nhóm gộp — mỗi khe một lượt `run_cut`, bộ nhớ một ảnh. */
    let stage: string;
    try {
      stage = await invoke<string>('stage_merge_dir');
    } catch (e) {
      return { ok: false, loi: 'Could not build the recap: {error}', params: { error: String(e) } };
    }
    const manh: string[] = [];
    for (let i = 0; i < dung.length; i++) {
      if (req.daHuy()) return { ok: false, loi: 'Cancelled' };
      req.onTienDo(phanTramRecap('dungKhe', i / dung.length), 'dungKhe', dung[i].ten);
      const ra = noiDuong(stage, `recap-${req.taskId}-${String(i).padStart(4, '0')}.mp4`);
      const id = `${req.taskId}-${i}`;
      req.onTaskId(id);
      try {
        await invoke<number>('run_cut', {
          taskId: id,
          args: buildAnhClipArgs({
            anhPath: dung[i].duong, outputPath: ra,
            width: req.khung.width, height: req.khung.height, fps,
            giay: giayKhe(khe[i].soKhung, fps), nen: req.nen,
          }),
        });
      } catch (e) {
        req.onTaskId(null);
        const msg = e instanceof Error ? e.message : String(e);
        if (/cancel/i.test(msg)) return { ok: false, loi: 'Cancelled' };
        return { ok: false, loi: 'Could not build the clip for {name}: {error}', params: { name: dung[i].ten, error: msg } };
      }
      req.onTaskId(null);
      manh.push(ra);
    }

    /* ④ NỐI COPY thành MỘT master. */
    req.onTienDo(phanTramRecap('noiMaster', 0), 'noiMaster');
    try {
      const list = await invoke<string>('stage_concat_list', { paths: manh });
      req.onTaskId(`${req.taskId}-noi`);
      await invoke<number>('run_cut', { taskId: `${req.taskId}-noi`, args: buildConcatArgs(list, master) });
    } catch (e) {
      req.onTaskId(null);
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel/i.test(msg)) return { ok: false, loi: 'Cancelled' };
      return { ok: false, loi: 'Could not build the recap: {error}', params: { error: msg } };
    }
    req.onTaskId(null);
  }

  const ref = await droppedSourceRefFromPath(master);
  const [probe, url] = await Promise.all([
    ref ? engine.probe(ref).catch(() => null) : Promise.resolve(null),
    ref ? sourcePlaybackUrl(ref).catch(() => null) : Promise.resolve(null),
  ]);
  // Master PHẢI dài đúng tổng khung — lệch là mọi mốc cắt sau chỗ lệch rơi sang ảnh khác.
  if (!ref || !probe || !dungSo(probe)) {
    return {
      ok: false, loi: 'The recap video came out {got}s long instead of {want}s, so the photos would not line up with the beats.',
      params: { got: (probe?.durationSec ?? 0).toFixed(3), want: (tongKhung / fps).toFixed(3) },
    };
  }

  /* ⑤ DÒ MẶT ở giữa từng khe — chỉ khi có chuyển động. Engine không trả lời ⇒ neo giữa khung, vẫn dựng. */
  let vung: Array<HopChuan | null> | undefined;
  let coMat: number | null = null;
  if (req.chuyenDong !== 'khong') {
    vung = [];
    coMat = 0;
    for (let i = 0; i < khe.length; i++) {
      if (req.daHuy()) return { ok: false, loi: 'Cancelled' };
      req.onTienDo(phanTramRecap('doMat', i / khe.length), 'doMat', dung[i].ten);
      const kq = await doMatQuaEngine(master, giayGiuaKhe(khe[i], fps));
      if (!kq.ok && kq.lyDo !== 'loi') {
        // Engine cũ / không trả lời: phần còn lại cũng vậy — neo giữa cho mọi ảnh, không hỏi thêm.
        while (vung.length < khe.length) vung.push(null);
        break;
      }
      const v = kq.ok ? vungGiu(kq.mat) : null;
      if (v) coMat += 1;
      vung.push(v);
    }
  }

  /* ⑥ HẠ XUỐNG — MỘT giao dịch lịch sử: nguồn + clip + nhạc. ⌘Z một lần gỡ trọn. */
  req.onTienDo(phanTramRecap('haXuong', 0), 'haXuong');
  if (isBatchRunning()) {
    return { ok: false, loi: 'A render batch is still writing clips - stop it or let it finish before opening another video.' };
  }
  const ha = haRecapVaoStore({
    ref, url, probe, anh: dung, ke, khe, du, vung, chuyenDong: req.chuyenDong, nhac: req.nhac, luoi,
  });
  if (!ha.ok) return ha;
  return { ok: true, soAnh: dung.length, boQua: ke.boQua, khongGio, doDai: ha.doDai, anhLoi, coMat };
}

/**
 * ⑥ TÁCH RIÊNG (không Tauri, không await) để gate chạy nó trên store THẬT: MỘT giao dịch «Build recap»
 * thêm nguồn master (id mới, probe + url đã có) · N clip nối sau đuôi nội dung hiện có · dải nhạc gắn vào
 * mọi clip. Âm lượng/fade của dải đọc từ tham số highlight (Config Hub) — cùng một bộ số với bản nháp
 * highlight, không bộ thứ hai.
 */
export function haRecapVaoStore(p: {
  ref: SourceRef;
  url: string | null;
  probe: ProbeResult;
  anh: ReadonlyArray<AnhRecap & { goc: string }>;
  ke: KeHoachRecap;
  khe: readonly KheMaster[];
  du: number;
  vung?: ReadonlyArray<HopChuan | null>;
  chuyenDong: ChuyenDongRecap;
  nhac: NhacRecap;
  luoi: readonly number[];
}): ({ ok: true; doDai: number; nhomId: string }) | ({ ok: false } & CauRecap) {
  const ts = docThamSoHighlight();
  const st = useStore.getState();
  /* Recap LUÔN mang một bed. Mọi hàng tiếng khoá thì `addMusicTrack` từ chối ⇒ clip ảnh nằm đó không nhạc —
     một bản dựng nửa vời. Hỏi TRƯỚC khi mở transaction, từ chối trọn (R05). */
  if (hangMoChoMon(st.tracks, undefined, 'audio') === null) {
    return { ok: false, loi: 'Every audio track is locked, so nothing was added. Unlock a track and try again.' };
  }
  const t0 = endOfTimelineSec(st.segments, st.overlays, st.musicTracks);
  const laNguonDau = st.sources.length === 0;
  const nhomId = newId('recap');
  st.beginHistoryTransaction(NHAN_DUNG_RECAP);
  const nguonId = st.addSourceEntry(p.ref);
  if (!nguonId) {
    // Trần nguồn chỉ có ở bản web (bản cài `Infinity`) — không thêm gì thì bỏ luôn bước hoàn tác rỗng.
    st.cancelHistoryTransaction();
    return { ok: false, loi: 'Up to {max} sources - remove one before adding another.', params: { max: st.sources.length } };
  }
  let doDai = 0;
  try {
    useStore.getState().updateSourceMedia(nguonId, { url: p.url, probe: p.probe });
    const pt = p.nhac.phanTich;
    const ha = haRecap({
      ke: p.ke, khe: p.khe, du: p.du, anh: p.anh, nguonId, t0,
      nhomId, nhacId: newId('music'),
      chuyenDong: p.chuyenDong, bienDo: BIEN_DO_MAC_DINH, vung: p.vung,
      nhac: {
        tieuDe: p.nhac.ten, audioUrl: p.nhac.url, duong: p.nhac.path,
        doDaiBai: pt.thoiLuong, amLuong: ts.amLuong, fadeVao: ts.fadeVao, fadeRa: ts.fadeRa,
        bpm: pt.bpm, luoi: p.luoi,
      },
    });
    const live = useStore.getState();
    live.setSegments([...live.segments, ...ha.clips]);
    live.addMusicTrack(ha.nhac);
    live.setSelectedSegmentId(ha.clips[0].id);
    // Nguồn ĐẦU của dự án ⇒ đề xuất thư mục xuất cạnh ẢNH (không cạnh master trong thư mục dữ liệu app).
    if (laNguonDau && p.anh[0]) live.proposeOutputDir(p.anh[0].goc);
    doDai = ha.doDai;
  } finally {
    st.endHistoryTransaction();
  }
  return { ok: true, doDai, nhomId };
}
