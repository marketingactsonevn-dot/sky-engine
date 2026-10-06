/**
 * R08 — CÚ HUỶ RƠI VÀO KHE GIỮA HAI CHẶNG PHỤ ĐỀ. Gate `check:cut:phude:huy`.
 *
 * Một lượt «Nghe ra chữ» (`ngheRaChuChiTiet`, engine/native.ts) là MỘT việc logic gồm nhiều tiến trình con nối
 * nhau, cùng MỘT `taskId`: tách WAV (`run_cut`) → đo năng lượng (`do_am_luong`) → nghe (`nghe_ra_chu`, có thể
 * kèm lượt VAD-riêng và lượt thử lại không VAD). Nút Huỷ là `cancel_cut(taskId)`. Khi Huỷ rơi vào lúc KHÔNG con
 * nào trong sổ `cut::Running` (khe giữa hai chặng), Rust ghi SỔ MỘ; bản cũ để chặng SAU xoá sổ mộ ấy ở đầu lệnh
 * (`xoa_mo`) — và `phude::chay_va_theo_doi` còn xoá SAU spawn — nên lượt nghe chạy tới hết và ghi đè băng.
 *
 * Phép này dựng lại khe ấy CÓ KIỂM SOÁT: `__TAURI_INTERNALS__.invoke` giả mang một BẢN MÔ HÌNH của sổ `Running`
 * (children + sổ mộ, đúng thứ tự đăng ký/thu hồi của Rust), còn JS chạy là `ngheRaChuChiTiet` + `cancelNativeTask`
 * THẬT. Cú huỷ được bắn ở từng điểm: trong `stage_merge_dir` (trước chặng đầu), NGAY TRƯỚC phần mở đầu Rust của
 * chặng k (lệnh chặng k đã gửi đi — JS không còn kịp thấy), và TRONG chặng k (con đang chạy — đối chứng: đường
 * này vốn đúng).
 *
 * Mô hình Rust có ba bản: `PHUDE_HUY_RUST=cu` = mã trước R08 (đối chứng đỏ), `PHUDE_HUY_RUST=theoten` = mã 24/09
 * (bia mộ chỉ theo TÊN việc, bỏ qua mã lượt — đối chứng đỏ của khe «trước phần mở đầu chặng mở»), mặc định = mã
 * sau 25/09 (Ý HUỶ THEO LƯỢT). Để mô hình không trôi khỏi mã thật, bản mặc định còn ĐỌC `cut.rs`/`phude.rs` và đòi
 * đúng các điểm mô hình dựa vào. Phần Rust của sổ có test cargo riêng: `tests_nguoi_trong::huy_giua_hai_chang_giu_
 * nguyen_so_mo` · `tests_nguoi_trong::y_huy_theo_luot_song_qua_moi_chang` · `tests::huy_toi_truoc_phan_mo_dau_cua_chang_mo`
 * (thân `run_cut`/`cancel_cut` thật + ffmpeg thật trên runtime của Tauri).
 *
 * 25/09 — điểm Huỷ mới «khe trước phần mở đầu của chặng MỞ» (`run_cut` đã gửi, Rust chưa chạy câu đầu): hai lệnh
 * `async` là hai task tokio, thứ tự poll không được hứa (máy đo cargo `do_thu_tu_lenh_tauri`: 26/20 000 lượt gửi
 * nối nhau đảo thứ tự). Bản 24/09 để chặng mở dọn bia mộ ⇒ tách WAV chạy trọn sau cú Huỷ.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moMoiTruong } from './dom-that';

const RUST_CU = process.env.PHUDE_HUY_RUST === 'cu';
/** Mã 24/09: `mo_chang` theo tên việc, không biết mã lượt. */
const RUST_THEO_TEN = RUST_CU || process.env.PHUDE_HUY_RUST === 'theoten';
const APP = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const { win } = moMoiTruong();

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/* ── MÔ HÌNH SỔ `cut::Running` ─────────────────────────────────────────────────────────────── */
type SuKien = { loai: 'spawn' | 'giet' | 'huy' | 'xong'; cmd: string; pid: number };
class SoGia {
  children = new Map<string, number>();
  cancelled = new Set<string>();
  /** Ý HUỶ THEO LƯỢT (25/09): taskId → mã lượt cú Huỷ gần nhất nhắm tới. */
  huyLuot = new Map<string, string>();
  song = new Set<number>();
  nhatKy: SuKien[] = [];
  private pid = 100;
  spawn(cmd: string): number {
    const pid = (this.pid += 1);
    this.song.add(pid);
    this.nhatKy.push({ loai: 'spawn', cmd, pid });
    return pid;
  }
  giet(cmd: string, pid: number): void {
    this.song.delete(pid);
    this.nhatKy.push({ loai: 'giet', cmd, pid });
  }
  /** `Running::dang_ky` — gặp sổ mộ thì giết ngay, rút tên khỏi sổ mộ. */
  dangKy(task: string, cmd: string, pid: number): boolean {
    if (this.cancelled.delete(task)) {
      this.giet(cmd, pid);
      return false;
    }
    this.children.set(task, pid);
    return true;
  }
  /** `Running::rut_de_huy` (nửa trong-khoá của `cancel_cut`). */
  rutDeHuy(task: string, luot: string | undefined): number | undefined {
    if (luot !== undefined && !RUST_THEO_TEN) this.huyLuot.set(task, luot);
    const pid = this.children.get(task);
    if (pid !== undefined) {
      this.children.delete(task);
      return pid;
    }
    this.cancelled.add(task);
    return undefined;
  }
}

/* ── IPC GIẢ ────────────────────────────────────────────────────────────────────────────────── */
type DiemHuy = { loai: 'merge' } | { loai: 'truoc' | 'trong'; chang: number } | null;
interface Canh {
  diem: DiemHuy;
  /** `chay`: VAD chạy, in bảng vùng lời. `hong`: mọi lượt có `--vad` hỏng (whisper-cli không nhận model).
   *  `khongBang`: lượt VAD-riêng chạy mà không in bảng (bản whisper-cli khác) ⇒ đường cắt tiếng `--vad`, lượt ấy
   *  hỏng ⇒ thử lại không VAD — chuỗi dài nhất, đủ mọi khe. */
  vad: 'chay' | 'hong' | 'khongBang';
}
const LENH_TIEN_TRINH = new Set(['run_cut', 'do_am_luong', 'nghe_ra_chu']);
const SRT = '1\n00:00:00,500 --> 00:00:02,000\nXin chào các bạn\n\n';
const STDERR_VAD =
  'whisper_vad: vad_segment_info: orig_start: 0.40, orig_end: 2.10, vad_start: 0.00, vad_end: 1.70\n' +
  'whisper_vad: Final speech segments after filtering: 1\n';

let so = new SoGia();
/** Mã lượt mỗi lệnh tiến trình mang theo (theo thứ tự gửi) — phép «mọi chặng cùng một mã, việc mới mã mới». */
let luotGui: Array<string | undefined> = [];
let canh: Canh = { diem: null, vad: 'chay' };
let chang = 0;
let huyNgay: () => Promise<void> = async () => undefined;

async function lenhTienTrinh(cmd: string, args: Record<string, unknown>): Promise<unknown> {
  const task = String(args.taskId);
  const k = chang++;
  const d = canh.diem;
  if (d && d.loai === 'truoc' && d.chang === k) await huyNgay();
  /* PHẦN MỞ ĐẦU của lệnh Rust. Bản cũ: mọi lệnh `xoa_mo` ở đầu — riêng `nghe_ra_chu` xoá trong
     `chay_va_theo_doi`, SAU spawn. Bản mới: `Running::mo_chang(task, tiep_noi)` TRƯỚC spawn — chặng tiếp nối
     KHÔNG xoá sổ mộ, gặp mộ thì trả «Cancelled» không spawn; `run_cut` không nhận `tiep_noi` (luôn là chặng mở). */
  const tiepNoi = !RUST_CU && cmd !== 'run_cut' && args.tiepNoi === true;
  const luot = typeof args.luot === 'string' ? args.luot : undefined;
  luotGui.push(luot);
  /* 25/09: mã lượt mà cú Huỷ đã nhắm tới ⇒ MỌI chặng của lượt ấy (kể cả chặng mở) từ chối, không spawn. */
  const luotDaHuy = !RUST_THEO_TEN && luot !== undefined && so.huyLuot.get(task) === luot;
  if (RUST_CU) {
    if (cmd !== 'nghe_ra_chu') so.cancelled.delete(task);
  } else if (tiepNoi) {
    if (luotDaHuy || so.cancelled.has(task)) throw new Error('Cancelled');
  } else {
    if (luotDaHuy) throw new Error('Cancelled');
    so.cancelled.delete(task);
    so.huyLuot.delete(task);
  }
  const pid = so.spawn(cmd);
  if (RUST_CU && cmd === 'nghe_ra_chu') so.cancelled.delete(task);
  if (!so.dangKy(task, cmd, pid)) throw new Error('Cancelled');
  if (d && d.loai === 'trong' && d.chang === k) await huyNgay();
  await new Promise((r) => setTimeout(r, 1));
  /* `thu_hoi`: không còn trong sổ = `cancel_cut` đã mang đi giết. */
  if (so.children.get(task) !== pid) throw new Error('Cancelled');
  so.children.delete(task);
  so.song.delete(pid);
  so.nhatKy.push({ loai: 'xong', cmd, pid });
  const a = (args.args as string[]) ?? [];
  if (cmd === 'run_cut') return 1024;
  if (cmd === 'do_am_luong') return '[Parsed_volumedetect_0 @ 0x1] mean_volume: -19.2 dB\n[Parsed_volumedetect_0 @ 0x1] max_volume: -0.6 dB\n';
  if (a.includes('--vad')) {
    const vadRieng = a.includes('-d');
    if (canh.vad === 'hong' || (canh.vad === 'khongBang' && !vadRieng)) {
      throw new Error('whisper-cli: failed to initialize VAD context (giả)');
    }
    return canh.vad === 'khongBang' ? 'whisper_print_timings:    total time =   9.00 ms\n' : STDERR_VAD;
  }
  return 'whisper_print_timings:    total time =   100.00 ms\n';
}

win.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
    if (LENH_TIEN_TRINH.has(cmd)) return lenhTienTrinh(cmd, args);
    switch (cmd) {
      case 'stage_merge_dir':
        if (canh.diem?.loai === 'merge') await huyNgay();
        return '/san';
      case 'cancel_cut': {
        const task = String(args.taskId);
        so.nhatKy.push({ loai: 'huy', cmd, pid: 0 });
        const pid = so.rutDeHuy(task, typeof args.luot === 'string' ? args.luot : undefined);
        if (pid !== undefined) so.giet('cancel_cut', pid);
        return null;
      }
      case 'read_text_file': {
        const p = String(args.path);
        if (p.endsWith('.srt')) return SRT;
        throw new Error(`Could not read ${p}: No such file or directory (os error 2)`);
      }
      default:
        throw new Error(`lệnh lạ trong gate: ${cmd}`);
    }
  },
};

/* ── KỊCH BẢN ───────────────────────────────────────────────────────────────────────────────── */
async function main(): Promise<void> {
  console.log(
    `\n═══ R08 · HUỶ GIỮA CÁC CHẶNG PHỤ ĐỀ — mô hình Rust ${
      RUST_CU ? 'CŨ (đối chứng)' : RUST_THEO_TEN ? '24/09, bia mộ theo tên (đối chứng)' : 'sau 25/09 (ý huỷ theo lượt)'
    }\n`,
  );
  const { ngheRaChuChiTiet, cancelNativeTask } = await import('../../src/cut/engine/native');
  const TASK = 'phude-gate';
  huyNgay = () => cancelNativeTask(TASK);
  const yeuCau = {
    taskId: TASK,
    inputPath: '/nguon/le-cuoi.mp4',
    startSec: 0,
    endSec: 30,
    modelPath: '/kho/ggml-large-v3-turbo-q5_0.bin',
    vadModelPath: '/res/whisper/ggml-silero-v6.2.0.bin',
  };
  /* `giuSo`: chạy tiếp trên CÙNG sổ (sổ mộ, con còn sống) của lượt trước — đúng như app: một sổ cho cả phiên. */
  const chay = async (c: Canh, giuSo = false) => {
    if (giuSo) so.nhatKy = [];
    else so = new SoGia();
    luotGui = [];
    canh = c;
    chang = 0;
    try {
      const kq = await ngheRaChuChiTiet(yeuCau);
      return { kq, loi: null as string | null };
    } catch (e) {
      return { kq: null, loi: String((e as Error)?.message ?? e) };
    }
  };

  const TEN_VAD = { chay: 'VAD chạy', hong: 'VAD hỏng', khongBang: 'VAD không in bảng → cắt tiếng hỏng → không VAD' };
  for (const vad of ['chay', 'hong', 'khongBang'] as const) {
    const nhan = TEN_VAD[vad];
    const sach = await chay({ diem: null, vad });
    const chuoiSach = so.nhatKy.filter((e) => e.loai === 'spawn').map((e) => e.cmd);
    check(
      `[${nhan}] lượt sạch (không Huỷ) xong, ra cue`,
      sach.loi === null && (sach.kq?.cues.length ?? 0) === 1,
      `${chuoiSach.length} chặng: ${chuoiSach.join(' → ')}${sach.loi ? ` · lỗi ${sach.loi}` : ''}`,
    );
    const soChang = chuoiSach.length;
    const luotSach = luotGui.slice();
    check(
      `[${nhan}] mọi chặng (kể cả chặng mở run_cut) mang CÙNG một mã lượt`,
      luotSach.length === soChang && typeof luotSach[0] === 'string' && luotSach.every((l) => l === luotSach[0]),
      luotSach.map((l) => l ?? '∅').join(' · '),
    );
    const diem: Array<{ ten: string; d: DiemHuy }> = [{ ten: 'trong stage_merge_dir (trước chặng đầu)', d: { loai: 'merge' } }];
    /* k = 0: `run_cut` đã GỬI, phần mở đầu Rust chưa chạy — khe 25/09 (chặng MỞ). */
    for (let k = 0; k < soChang; k += 1) {
      diem.push({
        ten: k === 0 ? `khe trước phần mở đầu của chặng MỞ 1/${soChang} (${chuoiSach[0]} đã gửi)` : `khe trước chặng ${k + 1}/${soChang} (${chuoiSach[k]})`,
        d: { loai: 'truoc', chang: k },
      });
    }
    for (let k = 0; k < soChang; k += 1) {
      diem.push({ ten: `trong chặng ${k + 1}/${soChang} (${chuoiSach[k]}, con đang chạy)`, d: { loai: 'trong', chang: k } });
    }
    for (const { ten, d } of diem) {
      const r = await chay({ diem: d, vad });
      const iHuy = so.nhatKy.findIndex((e) => e.loai === 'huy');
      const spawnSau = so.nhatKy.slice(iHuy + 1).filter((e) => e.loai === 'spawn').map((e) => e.cmd);
      check(
        `[${nhan}] Huỷ ${ten}: việc dừng ở trạng thái huỷ, không spawn chặng nào sau cú Huỷ`,
        iHuy >= 0 && r.loi !== null && /cancel/i.test(r.loi) && spawnSau.length === 0 && so.song.size === 0 && so.children.size === 0,
        `kết quả: ${r.loi ?? `XONG với ${r.kq?.cues.length} cue`} · spawn sau Huỷ: ${spawnSau.join(', ') || '0'} · còn sống ${so.song.size}`,
      );
      /* Việc MỚI cùng taskId (bấm Nghe lại) phải chạy đủ — sổ mộ của cú Huỷ cũ không được giết oan nó. */
      const luotHuy = luotGui[0];
      const moi = await chay({ diem: null, vad }, true);
      const soSpawn = so.nhatKy.filter((e) => e.loai === 'spawn').length;
      check(
        `[${nhan}]   ↳ sau đó bấm Nghe lại: việc mới chạy đủ ${soChang} chặng, mang mã lượt MỚI`,
        moi.loi === null && (moi.kq?.cues.length ?? 0) === 1 && soSpawn === soChang && luotGui[0] !== undefined && luotGui[0] !== luotHuy,
        moi.loi ?? `${soSpawn} chặng · mã ${luotHuy ?? '∅'} → ${luotGui[0] ?? '∅'}`,
      );
    }
  }

  if (!RUST_THEO_TEN) {
    /* Mô hình không được trôi khỏi mã Rust thật. */
    const cut = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');
    const phude = readFileSync(join(APP, 'src-tauri', 'src', 'phude.rs'), 'utf8');
    const than = (src: string, dau: string): string => {
      const i = src.indexOf(dau);
      if (i < 0) return '';
      const j = src.indexOf('\n}\n', i);
      return src.slice(i, j < 0 ? undefined : j);
    };
    const doAm = than(cut, 'pub async fn do_am_luong(');
    const nghe = than(phude, 'pub async fn nghe_ra_chu(');
    const theoDoi = than(phude, 'fn chay_va_theo_doi(');
    const moChang = than(cut, 'pub fn mo_chang(').split('pub fn dang_ky(')[0];
    const rutDeHuy = than(cut, 'pub fn rut_de_huy(').split('pub fn thu_hoi(')[0];
    const runCut = than(cut, 'pub async fn run_cut(');
    const catTheoSo = than(cut, 'async fn cat_theo_so(');
    const cancelCut = than(cut, 'pub async fn cancel_cut(');
    const huyTheoSo = than(cut, 'async fn huy_theo_so(');
    check(
      'cut.rs: `Running::mo_chang` — ý huỷ theo lượt chặn MỌI chặng (kể cả chặng mở); chặng tiếp nối gặp bia mộ theo tên ⇒ «Cancelled»; chặng mở mã khác mới dọn cả hai sổ',
      /huy_luot\.get\(task_id\)/.test(moChang) &&
        /luot_nay_da_huy \|\| \(tiep_noi && \(led\.closed \|\| led\.cancelled\.contains\(task_id\)\)\)/.test(moChang) &&
        /if !tiep_noi \{[\s\S]*cancelled\.remove\(task_id\)[\s\S]*huy_luot\.remove\(task_id\)/.test(moChang) &&
        /Cancelled/.test(moChang),
    );
    check(
      'cut.rs: `rut_de_huy` ghi ý huỷ theo lượt TRONG cùng khoá với rút con / ghi bia mộ',
      /luot: Option<&str>/.test(rutDeHuy) && /huy_luot\.insert\(/.test(rutDeHuy) && /cancelled\.insert\(/.test(rutDeHuy),
    );
    check(
      'cut.rs: `run_cut` nhận `luot`, phần mở đầu (`cat_theo_so`) là `mo_chang(.., false, luot)` — không còn `xoa_mo` trần',
      /luot: Option<String>/.test(runCut) && /mo_chang\(&task_id, false, luot\.as_deref\(\)\)/.test(catTheoSo) && !/xoa_mo/.test(catTheoSo),
    );
    check(
      'cut.rs: `cancel_cut` nhận `luot` và đưa nó tới `rut_de_huy`',
      /luot: Option<String>/.test(cancelCut) && /huy_theo_so\(running\.inner\(\), &task_id, luot\.as_deref\(\)\)/.test(cancelCut) && /rut_de_huy\(task_id, luot\)/.test(huyTheoSo),
    );
    check(
      'cut.rs: `do_am_luong` nhận `tiep_noi` + `luot` và mở chặng bằng `mo_chang` (không còn `xoa_mo` trần)',
      /tiep_noi: Option<bool>/.test(doAm) && /luot: Option<String>/.test(doAm) && /mo_chang\(&task_id, tiep_noi\.unwrap_or\(false\), luot\.as_deref\(\)\)/.test(doAm) && !/xoa_mo/.test(doAm),
    );
    const iMo = nghe.indexOf('mo_chang(');
    const iSpawn = nghe.indexOf('.spawn()');
    check(
      'phude.rs: `nghe_ra_chu` nhận `tiep_noi` + `luot`, gọi `mo_chang` TRƯỚC khi spawn whisper-cli',
      /tiep_noi: Option<bool>/.test(nghe) && /luot: Option<String>/.test(nghe) && /mo_chang\(&task_id, tiep_noi\.unwrap_or\(false\), luot\.as_deref\(\)\)/.test(nghe) && iMo >= 0 && iSpawn > iMo,
    );
    check('phude.rs: `chay_va_theo_doi` không còn xoá sổ mộ (khe «sau spawn» đã đóng)', theoDoi.length > 0 && !/xoa_mo/.test(theoDoi));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
