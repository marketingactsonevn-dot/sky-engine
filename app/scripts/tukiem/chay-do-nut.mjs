#!/usr/bin/env node
/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỜI LÁI MŨI DO-4 · «KHỰNG TAY» — cú kéo thanh trượt zoom của timeline (09/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Cùng cơ chế `chay-do-mat.mjs`: `SKY_SELFTEST=1` ⇒ binary lái webview `main` sang trang đo
 * `app/scripts/tukiem/do-nut.html` (Vite dev phục vụ ở `/scripts/tukiem/…`) rồi nộp JSON qua
 * `tu_kiem_ket_qua`. Không thêm một dòng nào vào `main.tsx`.
 *
 * ⚠ CHỈ CHẠY ĐƯỢC KHI `npm run desktop` (vite 5174) ĐANG SỐNG — trang đo lấy từ dev server. Số đo là số DEV; có
 *   `SKY_APP_PATH` (hay binary của một `.app`) thì trả `⊘ KHÔNG PHẢI BẢN CÀI` (mã 4) — R09, `_nguoilai.mjs`.
 *
 * KHÁC `chay-do-mat` một điểm và nó là lý do file này tồn tại: bàn kia mount `<Filmstrip>`, bàn
 * này mount `<Timeline>` THẬT. Câu hỏi «nút có đuổi kịp ngón tay không» chỉ trả lời được khi cả
 * cây phải dựng lại trong lúc kéo.
 *
 * ĐÂY LÀ MỘT CỔNG, không phải một mũi đo suông: xem NGƯỠNG ở dưới.
 *
 * DÙNG:
 *   node app/scripts/tukiem/chay-do-nut.mjs
 *   node app/scripts/tukiem/chay-do-nut.mjs --phachoi        ĐỐI CHỨNG ĐỎ ①: cắm 120 ms vòng bận
 *                                                             vào mỗi cú đổi zoom; cổng PHẢI đỏ
 *   node app/scripts/tukiem/chay-do-nut.mjs --phachoi-veanh  ĐỐI CHỨNG ĐỎ ②: dựng lại ĐÚNG con
 *                                                             bug 09/09 (drawImage đầu của mỗi
 *                                                             <video> chặn 1 s); cổng PHẢI đỏ
 *   … --giu                                                giữ JSON để soi tay
 *   … --vo=cutws                                          mount `<CutWorkspace>` (có ⌘+lăn/pinch)
 *   … --vongbo=N                                          2^N clip mỗi nguồn (mặc định 3 = 40)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chanManHinhKhoa, docKetQua } from './_manhinh.mjs';
import { giet, inBienNhan, nguoiLaiTrangDev, nhanNguoiChay, soHuu } from './_nguoilai.mjs';

/* R09 (24/09): trang đo này CHỈ vite dev phục vụ — có `SKY_APP_PATH` (hay binary của một `.app`) ⇒ `⊘ KHÔNG PHẢI
   BẢN CÀI` mã 4, không bao giờ ✓/✗ của bản cài. Lượt 2.6 từng đọc số DEV thành số bản cài vì người lái lờ biến ấy. */
const BIN_DEV = nguoiLaiTrangDev('check:cut:nut', { trang: '/scripts/tukiem/do-nut.html', bien: ['SKY_DONUT_BIN', 'SKY_DOMAT_BIN'] });
/** Biên nhận của lượt chạy (R09) — gán trong `main`, nối vào dòng tổng kết. */
let bn = null;
chanManHinhKhoa('check:cut:nut'); // §L-13: màn khoá thì bản cài nộp kết quả RỖNG — dừng trước khi dựng gì

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GIU = process.argv.includes('--giu');
const PHA_HOAI = process.argv.includes('--phachoi');
/* Đối chứng đỏ THỨ HAI: dựng lại đúng hình dạng con bug thật (cú `drawImage` đầu của mỗi
   `<video>` chặn 1 s) thay vì một vòng bận chung. Xem `camPhaHoaiVeAnh` trong `do-nut.tsx`. */
const PHA_HOAI_VE = process.argv.includes('--phachoi-veanh');
/**
 * `--vo=cutws` — MOUNT `<CutWorkspace>` THAY VÌ MỘT MÌNH `<Timeline>`.
 *
 * Đây là khoảng trống THỨ NHẤT đã khai 09/09 sáng, và nó không phải chuyện «cho giống thật hơn»:
 * `useKeyboardShortcuts` — chỗ DUY NHẤT treo listener `wheel` của ⌘+lăn / pinch trackpad — được
 * gọi từ `CutWorkspace`, không từ `<Timeline>`. Ở vỏ cũ, cửa zoom ấy KHÔNG TỒN TẠI, nên bàn đo
 * không «đo thấy nó tốt»: nó chưa từng chạm vào.
 */
const VO = (() => {
  const a = process.argv.find((x) => x.startsWith('--vo='));
  if (!a) return null;
  const v = a.slice('--vo='.length);
  if (v !== 'cutws' && v !== 'timeline') chet('--vo phải là `timeline` hoặc `cutws`');
  return v;
})();

/**
 * `--vongbo=N` — SỐ VÒNG BỔ ĐÔI, tức `2^N` clip mỗi nguồn (5 nguồn ⇒ 5·2^N clip). Mặc định 3 = 40
 * clip, đúng dàn cảnh đã đo 09/09 sáng; đừng đổi mặc định, đó là mốc so.
 *
 * VÌ SAO PHẢI ĐO ĐƯỢC NHIỀU MỨC: chính bàn này đã in ra «giá của 40 clip trên MỘT lần nhích tay»
 * mà chưa ai hỏi con số ấy đi lên thế nào. Một chi phí ĐỔI THEO KHỐI LƯỢNG là công việc thật —
 * và nếu nó tuyến tính theo số clip thì cút-list của Boss (nhiều hơn 40) rơi qua trần lúc nào là
 * một phép chia, không phải một phỏng đoán. (Luật đo 3, chiều ngược lại: chi phí KHÔNG đổi theo
 * khối lượng mới là đồng hồ chờ.)
 */
const VONG_BO = (() => {
  const a = process.argv.find((x) => x.startsWith('--vongbo='));
  if (!a) return null;
  const n = Number(a.slice('--vongbo='.length));
  if (!Number.isFinite(n) || n < 1 || n > 6) chet('--vongbo phải là 1…6');
  return Math.round(n);
})();
const FFMPEG = join(APP_DIR, 'src-tauri/binaries/ffmpeg-aarch64-apple-darwin');
const SAN = '/private/tmp/sky-donut';
const HAN_GIAY = Number(process.env.SKY_DONUT_TIMEOUT_S || 420);

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * NGƯỠNG — VÌ SAO ĐÚNG NHỮNG CON SỐ NÀY
 * ════════════════════════════════════════════════════════════════════════════════════════════
 *
 * KHE_TRAN_MS = 100. Một khung ở 60 Hz là 16,7 ms. Ngưỡng «tay thấy khựng» của tài liệu tương
 * tác (RAIL: phản hồi kéo phải dưới 100 ms mới còn cảm giác «vật đi theo tay») là 100 ms — dài
 * hơn thế thì mắt tách được cú nhảy khỏi cử động của ngón. Nên trần đặt ở 100 ms: SÁU khung.
 * Không đặt 16,7 vì một cú GC hay một lượt lấp ô ảnh chèn ngang là chuyện bình thường và không
 * ai cảm thấy; không đặt 250 vì tới đó thì chính Boss đã báo lỗi.
 *
 * CHAN_P90_TRAN_MS = 33. Đây là giá MỘT lần nhích tay (một sự kiện `input`). Hai khung hình:
 * dưới ngưỡng này thì kể cả bắn mỗi khung một cú, luồng chính vẫn còn chỗ cho compositor. Lấy
 * p90 chứ không lấy max vì một cú đắt lẻ (lượt vẽ đầu, một lần GC) không phải cái tay cảm thấy;
 * `max` được in ra để đọc chứ không phán.
 *
 * NHICH_MOI_GIAY_SAN = 30. Câu hỏi thứ ba, và nó KHÔNG phải ① nói lại: bao nhiêu lần trong một
 * giây nút CÓ CƠ HỘI nhích. ① nhìn khe tệ nhất, cái này nhìn cả cú kéo. Sàn 30/giây = nửa nhịp
 * màn hình; dưới đó thì kể cả không có khe nào dài, nút vẫn đi thành từng nấc thấy được.
 *
 * Ngưỡng ② «ngón tay trượt bao nhiêu px» KHÔNG có ở đây, cố ý: nó là ① đổi đơn vị (khe × tốc độ
 * ngón tay), nên đặt thêm một trần cho nó là dựng một phép thử không bao giờ nói thêm điều gì —
 * lượt đối chứng đỏ đầu tiên 09/09 đã cho thấy đúng thế: khe 148 ms (đỏ) mà «trượt 11,8 px» vẫn
 * lọt dưới trần 18 px. Con số ấy được IN để đọc bằng tay, không được dùng để phán.
 */
const KHE_TRAN_MS = 100;
const CHAN_P90_TRAN_MS = 33;
const NHICH_MOI_GIAY_SAN = 30;

/* NĂM NGUỒN TRỘN KHỔ, một 4K — đúng dàn của `chay-do-mat.mjs`, vì đó là ca Boss đang dùng và vì
   hai bàn đo nên nói về cùng một cảnh. 20 s mỗi nguồn: trang đo đọc độ dài từ hằng số của nó. */
const NGUON = [
  { nhanh: 'a-4k', w: 3840, h: 2160, giay: 20 },
  { nhanh: 'b-1080', w: 1920, h: 1080, giay: 20 },
  { nhanh: 'c-doc', w: 1080, h: 1920, giay: 20 },
  { nhanh: 'd-720', w: 1280, h: 720, giay: 20 },
  { nhanh: 'e-1080', w: 1920, h: 1080, giay: 20 },
];

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * KHOẢNG TRỐNG THỨ HAI VÀ THỨ BA CỦA BÀN ĐO NÀY — LẤP NGÀY 09/09
 * ════════════════════════════════════════════════════════════════════════════════════════════
 * Lượt đầu (09/09 sáng) đã KHAI ba chỗ bàn này không phủ: không mount `<App>`, KHÔNG CÓ DẢI
 * NHẠC, và KHÔNG CÓ SÓNG ÂM nào phải vẽ lại. Hai chỗ sau là MỘT vật: một khối trên lane Audio
 * kéo theo `useSongEnvelope` → `baoHinhCoDau`, và bao hình ấy có `soCot` = hàm của BỀ RỘNG KHỐI,
 * tức HÀM CỦA ZOOM. Nghĩa là mỗi nấc zoom là một khoá cache MỚI cho MỖI khối audio.
 *
 * Nên bàn đo mọc thêm một fixture ÂM THANH và hai lượt kéo nữa:
 *   D1 · cùng cú kéo, có `SO_BED` khối trên lane Audio, CÓ sóng;
 *   D2 · cùng cú kéo, cùng số khối, cùng hình học, KHÔNG sóng (nguồn khai «không có tiếng»).
 * D1 − D2 is the cost of the wave strip ALONE, measured with a clock and not with its own formula
 * (§C-47 of `docs/BAY-FAST-CUT.md`).
 *
 * 180 s: dài hơn hẳn dự án 100 s nên mỗi khối cắt một CỬA SỔ KHÁC của file — đúng hình của một
 * lane tiếng tách ra, và nó bắt bao hình phải tính riêng cho từng khối thay vì dùng chung một.
 */
const NHAC = { nhanh: 'nhac', giay: 180 };

function chet(msg) { throw new Error(msg); }

function dungFixture() {
  mkdirSync(SAN, { recursive: true });
  return NGUON.map((n) => {
    const dich = join(SAN, `${n.nhanh}-${n.w}x${n.h}.mp4`);
    if (!existsSync(dich)) {
      const r = spawnSync(FFMPEG, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `testsrc2=s=${n.w}x${n.h}:r=30:d=${n.giay}`,
        '-c:v', 'h264_videotoolbox', '-b:v', n.w >= 3840 ? '24M' : '8M',
        '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart',
        '-t', String(n.giay), dich,
      ], { encoding: 'utf8' });
      if (r.status !== 0) chet(`ffmpeg hỏng khi dựng ${n.nhanh}: ${r.stderr || r.error}`);
    }
    return { nhanh: n.nhanh, path: dich, tiLe: n.w / n.h };
  });
}

/**
 * FIXTURE ÂM THANH — một file có BAO HÌNH ĐỔI THEO THỜI GIAN, không phải một sine phẳng.
 *
 * `aevalsrc` với biên độ nhân một hình sin 0,31 Hz: bao hình lên xuống mỗi ~3,2 s, nên mắt (và
 * ảnh chụp) đọc được ngay là sóng có vẽ hay không, và hai cửa sổ khác nhau của file cho hai hình
 * khác nhau. Một sine biên độ hằng sẽ ra một dải chữ nhật — không phân biệt được với «vẽ hỏng».
 */
function dungFixtureNhac() {
  mkdirSync(SAN, { recursive: true });
  const dich = join(SAN, `${NHAC.nhanh}-${NHAC.giay}s.m4a`);
  if (!existsSync(dich)) {
    const r = spawnSync(FFMPEG, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi',
      '-i', `aevalsrc='0.6*sin(2*PI*220*t)*(0.55+0.45*sin(2*PI*0.31*t))':s=44100:d=${NHAC.giay}`,
      '-c:a', 'aac', '-b:a', '128k', dich,
    ], { encoding: 'utf8' });
    if (r.status !== 0) chet(`ffmpeg hỏng khi dựng fixture nhạc: ${r.stderr || r.error}`);
  }
  return { nhanh: NHAC.nhanh, path: dich, laAm: true, giay: NHAC.giay };
}

function timBinary() {
  const p = BIN_DEV;
  if (!existsSync(p)) chet(`không thấy binary ${p} — cần \`npm run desktop\` đã dựng ít nhất một lần`);
  return p;
}

async function chacVite() {
  const r = await fetch('http://localhost:5174/scripts/tukiem/do-nut.html').catch(() => null);
  if (!r || !r.ok) {
    chet('vite 5174 không phục vụ /scripts/tukiem/do-nut.html — `npm run desktop` phải đang chạy');
  }
}

function inKeo(ten, k) {
  console.log(`\n══ ${ten} ═══════════════════════════════════════════════════════`);
  if (!k) { console.log('  (không đo được)'); return; }
  console.log(`  cửa sổ ${k.ms} ms · ${k.soCu} cú \`input\` bắn được · rãnh ${k.rongRanhPx} px`);
  console.log(`  ① KHE rAF DÀI NHẤT ............ ${k.kheRafMax} ms      (nhịp ${k.nhip.fpsRaf}/s · timer ${k.nhip.fpsTimer}/s)`);
  console.log(`  ② NGÓN TAY TRƯỢT TRONG KHE ẤY .. ${k.trePxMax} px  (trung bình mỗi nấc ${k.trePxTb} px)`);
  console.log(`  ④ NÚT NHÍCH ĐƯỢC .............. ${(k.soCu / (k.ms / 1000)).toFixed(1)} lần/giây`);
  console.log(`  ③ CHẶN MỘT CÚ NHÍCH TAY ........ p50 ${k.chanP50} · p90 ${k.chanP90} · max ${k.chanMax} ms`);
  console.log(`     luồng chính nằm trong handler  ${(k.tiLeChan * 100).toFixed(1)} % thời gian kéo (${k.chanTong} ms)`);
  console.log(`  PC-3 zoom chạy ${k.zoomMin}…${k.zoomMax} (${k.zoomTruoc}→${k.zoomSau})`
    + ` · bề rộng thẻ clip ${k.rongTheMin}…${k.rongTheMax} px (đọc từ DOM)`);
  console.log(`  PC-4 số lượt DOM đổi trong cửa sổ ${k.soLuotDom}`);
  console.log(`  HÀNH VI CŨ · giá trị cuối ${k.zoomSau} (thả tay ở ${k.zoomDich})`
    + ` · neo zoom kéo scrollLeft ${k.cuonTruoc} → ${k.cuonSau} px`);
}

function bang(kq) {
  if (!kq.ok) {
    console.error(JSON.stringify(kq, null, 2).slice(0, 4000));
    chet(`trang đo báo hỏng: ${kq.loi}`);
  }
  const m = kq.moiTruong;
  console.log('\n══ MÔI TRƯỜNG ═════════════════════════════════════════════════════════════════');
  console.log(`  bản ${m.ban} · release=${m.release} · màn ${m.man} · dpr ${m.dpr} · visibility=${m.hien}`);
  const d = kq.danCanh;
  console.log(`  dàn cảnh: ${d.soNguon} nguồn · ${d.soClip} clip · sân ${d.RONG_SAN_PX}×${d.CAO_SAN_PX}`
    + ` · kéo zoom ${d.ZOOM_TU}→${d.ZOOM_DEN} trong ${d.MS_KEO} ms`);
  if (kq.phaHoai === 'veanh') {
    console.log('  ⚠ ĐỐI CHỨNG ĐỎ «veanh» ĐANG BẬT: drawImage đầu của mỗi <video> chặn 1000 ms');
  } else if (kq.phaHoaiMs > 0) {
    console.log(`  ⚠ ĐỐI CHỨNG ĐỎ ĐANG BẬT: ${kq.phaHoaiMs} ms vòng bận mỗi cú đổi zoom`);
  }

  const dc = kq.doiChung;
  console.log('\n══ ĐỐI CHỨNG DƯƠNG (ra 0 ⇒ VỨT CẢ LƯỢT — §C-39 of docs/BAY-NATIVE.md) ═════════════════════════════');
  console.log(`  PC-1 nhịp rảnh ........... rAF ${dc.nhipRanh.fpsRaf}/s · timer ${dc.nhipRanh.fpsTimer}/s · khe ${dc.nhipRanh.kheRafMax} ms`);
  console.log(`  PC-2 chèn 300 ms bận ..... rAF ${dc.nhipBan.fpsRaf}/s · timer ${dc.nhipBan.fpsTimer}/s · khe ${dc.nhipBan.kheRafMax} ms`);

  inKeo('A · KÉO VÀO (zoom in), ĐỦ TƯ LIỆU — CA CỦA BOSS', kq.keo.coTuLieu);
  inKeo('B · KÉO RA (zoom out), ĐỦ TƯ LIỆU', kq.keo.nguoc);
  if (kq.keo.lan) {
    inKeo('E1 · PINCH / ⌘+LĂN MỘT CHIỀU — CỬA ZOOM THỨ HAI, cùng nhịp tay', kq.keo.lan);
    inKeo('E2 · PINCH ĐẢO CHIỀU (thang đo đứng yên) — ĐỐI CHỨNG TÁCH BIẾN SỐ', kq.keo.lanDao);
  }
  inKeo(`D1 · CÙNG CÚ KÉO + ${d.soBed ?? '?'} KHỐI TRÊN LANE AUDIO, CÓ SÓNG`, kq.keo.bed);
  inKeo(`D2 · CÙNG CÚ KÉO + ${d.soBed ?? '?'} KHỐI ẤY NHƯNG KHÔNG SÓNG — ĐỐI CHỨNG`, kq.keo.bedTro);
  inKeo('C · CÙNG CÚ KÉO TRÊN TIMELINE TRỐNG — NỀN', kq.keo.trong);

  if (kq.keo.trong && kq.keo.coTuLieu) {
    const dChan = (kq.keo.coTuLieu.chanP50 - kq.keo.trong.chanP50).toFixed(2);
    console.log(`\n  ⇒ GIÁ CỦA ${d.soClip} CLIP trên MỘT lần nhích tay: ${dChan} ms`
      + ` (${kq.keo.trong.chanP50} → ${kq.keo.coTuLieu.chanP50})`);
  }
  if (kq.keo.bed && kq.keo.coTuLieu) {
    console.log(`  ⇒ GIÁ CỦA ${d.soBed} KHỐI AUDIO CÓ SÓNG, thêm vào cùng cảnh ấy:`
      + ` chặn p90 ${kq.keo.coTuLieu.chanP90} → ${kq.keo.bed.chanP90} ms`
      + ` · khe rAF ${kq.keo.coTuLieu.kheRafMax} → ${kq.keo.bed.kheRafMax} ms`);
  }
  if (kq.keo.bed && kq.keo.bedTro) {
    console.log(`  ⇒ GIÁ CỦA RIÊNG DẢI SÓNG (D1 − D2, cùng số khối):`
      + ` chặn p90 ${(kq.keo.bed.chanP90 - kq.keo.bedTro.chanP90).toFixed(2)} ms`
      + ` · tổng chặn ${(kq.keo.bed.chanTong - kq.keo.bedTro.chanTong).toFixed(1)} ms`
      + ` · khe rAF ${kq.keo.bed.kheRafMax - kq.keo.bedTro.kheRafMax} ms`);
  }
  if (kq.keo.lan && kq.keo.lanDao && kq.keo.coTuLieu) {
    console.log(`\n  ⇒ GIÁ CỦA RIÊNG ĐƯỜNG ĐI ⌘+lăn (E2 − A, thang đo đứng yên cả hai bên):`
      + ` chặn p90 ${(kq.keo.lanDao.chanP90 - kq.keo.coTuLieu.chanP90).toFixed(2)} ms`
      + ` · khe rAF ${kq.keo.lanDao.kheRafMax - kq.keo.coTuLieu.kheRafMax} ms`);
    console.log(`  ⇒ GIÁ CỦA VÙNG ZOOM SÂU (E1 − E2, cùng đường đi):`
      + ` chặn p90 ${(kq.keo.lan.chanP90 - kq.keo.lanDao.chanP90).toFixed(2)} ms`
      + ` · khe rAF ${kq.keo.lan.kheRafMax - kq.keo.lanDao.kheRafMax} ms`
      + ` · zoom cuối ${kq.keo.lanDao.zoomSau} → ${kq.keo.lan.zoomSau}`);
  }
  if (kq.songCo) {
    console.log(`\n  PC-5 SÓNG CÓ THẬT ĐƯỢC VẼ: ${kq.songCo.soPath} nét \`<path>\` trên`
      + ` ${kq.songCo.soBangSong} băng sóng (D2: ${kq.songCo.soPathTro} nét)`);
  }

  /* ── PHÁN ─────────────────────────────────────────────────────────────────────────────── */
  const phep = [];
  const P = (ten, ok, chiTiet = '') => phep.push({ ten, ok, chiTiet });

  P(`PC-1 rAF có chạy (${dc.nhipRanh.fpsRaf}/s)`, dc.nhipRanh.fpsRaf > 20,
    'cửa sổ KHÔNG được composite — §C-39 of docs/BAY-NATIVE.md, mọi số dưới đây vô nghĩa');
  P(`PC-1 rAF và timer khớp nhau (${dc.nhipRanh.fpsRaf} vs ${dc.nhipRanh.fpsTimer})`,
    Math.abs(dc.nhipRanh.fpsRaf - dc.nhipRanh.fpsTimer) / Math.max(1, dc.nhipRanh.fpsTimer) < 0.25,
    'hai nhịp lệch nhau ⇒ môi trường đo sai');
  P(`PC-2 máy đo BẮT ĐƯỢC cú chèn 300 ms (khe ${dc.nhipBan.kheRafMax} ms)`,
    dc.nhipBan.kheRafMax >= 250,
    'thước mù với đúng thứ nó sinh ra để đo ⇒ mọi số «không khựng» dưới đây vô nghĩa');

  /* PC-5 — THE POSITIVE CONTROL OF RUN D ALONE. No `<path>` at all means we measured an EMPTY audio
     lane and concluded «waves cost nothing» — §C-39 of `docs/BAY-NATIVE.md` in another area. */
  if (kq.songCo) {
    P(`PC-5 D1 CÓ vẽ sóng thật (${kq.songCo.soPath} nét trên ${kq.songCo.soBangSong} băng)`,
      kq.songCo.soPath > 0 && kq.songCo.soBangSong > 0,
      'lane audio không có nét sóng nào ⇒ lượt D không đo cái nó sinh ra để đo');
    P(`PC-5 D2 KHÔNG vẽ sóng (${kq.songCo.soPathTro} nét) — hai lượt khác nhau THẬT`,
      kq.songCo.soPathTro === 0,
      'D2 vẫn vẽ sóng ⇒ hiệu D1−D2 không phải giá của dải sóng');
  }

  for (const [ten, k] of [
    ['A kéo vào', kq.keo.coTuLieu],
    ['B kéo ra', kq.keo.nguoc],
    ['D1 có sóng', kq.keo.bed],
    ['E1 pinch', kq.keo.lan],
  ]) {
    if (k === null || k === undefined) continue;
    if (!k) { P(`${ten}: có số đo`, false, 'lượt kéo không chạy'); continue; }
    P(`${ten} · PC-3 cú kéo CÓ THẬT (zoom ${k.zoomMin}…${k.zoomMax}, thẻ ${k.rongTheMin}…${k.rongTheMax} px)`,
      k.zoomMax - k.zoomMin >= 20 && k.rongTheMax - k.rongTheMin > 1,
      'zoom hoặc bố cục KHÔNG đổi ⇒ ta vừa đo một cú kéo không tới đâu, không phải một app mượt');
    P(`${ten} · PC-4 cây CÓ dựng lại (${k.soLuotDom} lượt DOM)`, k.soLuotDom > 0,
      'không lượt DOM nào ⇒ máy đo không nhìn thấy việc mà nó đang tính giá');
    P(`${ten} · ① khe rAF dài nhất ${k.kheRafMax} ms ≤ ${KHE_TRAN_MS}`, k.kheRafMax <= KHE_TRAN_MS,
      'luồng chính bị chặn quá lâu trong lúc kéo — ĐÂY LÀ «KHỰNG TAY»');
    P(`${ten} · ③ chặn p90 mỗi cú ${k.chanP90} ms ≤ ${CHAN_P90_TRAN_MS}`, k.chanP90 <= CHAN_P90_TRAN_MS,
      'một lần nhích tay tốn quá hai khung hình');
    /* Cửa ⌘+lăn không có rãnh nào để «thả tay», nên phép so này VẮNG ở đó — thay nó bằng một
       con số bịa ra mới là chỗ hỏng. E2 (pinch đảo chiều) thì cố ý giữ thang đo đứng yên, nên nó
       KHÔNG bị PC-3 phán: nó là ĐỐI CHỨNG TÁCH BIẾN SỐ, được IN chứ không được chấm. */
    if (!k.laLan) {
      P(`${ten} · HÀNH VI CŨ: giá trị cuối rơi ĐÚNG chỗ thả tay (${k.zoomSau} = ${k.zoomDich})`,
        k.zoomSau === k.zoomDich,
        'zoom cuối không bằng chỗ ngón tay rời rãnh — một bản «làm mượt» vừa đánh đổi tính đúng');
    }
    const nhich = k.soCu / (k.ms / 1000);
    P(`${ten} · ④ nút nhích ${nhich.toFixed(1)} lần/giây ≥ ${NHICH_MOI_GIAY_SAN}`,
      nhich >= NHICH_MOI_GIAY_SAN,
      'nút đi thành từng nấc thấy được — tay sẽ gọi đó là giật');
  }

  console.log('\n══ PHÁN ═══════════════════════════════════════════════════════════════════════');
  let do_ = 0;
  for (const x of phep) {
    console.log(`  ${x.ok ? '✓' : '✗'} ${x.ten}${x.ok ? '' : ` — ${x.chiTiet}`}`);
    if (!x.ok) do_ += 1;
  }
  console.log(`\ndo-nut — ${phep.length} phép · ${do_} ✗${nhanNguoiChay(bn)}`);

  if (kq.phaHoaiMs > 0 || kq.phaHoai === 'veanh') {
    console.log('\n══ ĐỐI CHỨNG ĐỎ ══════════════════════════════════════════════════════════════');
    if (do_ > 0) {
      console.log(`  ✓ cổng ĐỎ như phải thế (${do_} phép trượt) — ngưỡng có canh thật.`);
      return 0;
    }
    console.log('  ✗ cổng VẪN XANH dù đã cắm vòng bận — ngưỡng không canh gì cả.');
    return 1;
  }
  return do_;
}

async function main() {
  await chacVite();
  const bin = timBinary();
  bn = inBienNhan('check:cut:nut', 'dev-vite', bin);
  const fixtures = [...dungFixture(), dungFixtureNhac()];
  console.log(`▸ binary   ${bin}`);
  for (const f of fixtures) {
    console.log(`▸ fixture  ${f.nhanh.padEnd(8)} ${(statSync(f.path).size / 1048576).toFixed(1)} MB  ${f.path}`);
  }
  const raJson = join(SAN, 'ket-qua.json');
  rmSync(raJson, { force: true });
  const q = [];
  if (PHA_HOAI_VE) q.push('phachoi=veanh');
  else if (PHA_HOAI) q.push('phachoi=120');
  if (VONG_BO !== null) q.push(`vongbo=${VONG_BO}`);
  if (VO !== null) q.push(`vo=${VO}`);
  const trang = `/scripts/tukiem/do-nut.html${q.length ? `?${q.join('&')}` : ''}`;
  let con = null;
  try {
    const env = {
      ...process.env,
      SKY_SELFTEST: '1',
      SKY_SELFTEST_OUT: raJson,
      SKY_SELFTEST_TRANG: trang,
      SKY_SELFTEST_FIXTURE: JSON.stringify(fixtures),
      SKY_SELFTEST_TIMEOUT_S: String(Math.max(120, HAN_GIAY - 20)),
    };
    console.log(`▸ chạy     ${trang} (hạn ${HAN_GIAY} s)`);
    const log = [];
    con = soHuu(spawn(bin, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    con.stdout.on('data', (x) => log.push(String(x)));
    con.stderr.on('data', (x) => log.push(String(x)));
    let thoat = null;
    con.on('exit', (code) => { thoat = code; });
    const batDau = Date.now();
    while (Date.now() - batDau < HAN_GIAY * 1000) {
      if (existsSync(raJson) || thoat !== null) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 600));
    return bang(docKetQua(raJson, 'check:cut:nut', (k) => k.keo, () => {
      console.error(log.join('').slice(-4000));
      console.error(`  (chờ tối đa ${HAN_GIAY} s · mã thoát app: ${thoat})`);
    }));
  } finally {
    giet(con);
    if (!GIU) rmSync(raJson, { force: true });
  }
}

main().then((n) => { process.exitCode = n > 0 ? 1 : 0; }).catch((e) => {
  console.error(`\n✗ ${e.message}`);
  process.exitCode = 2;
});
