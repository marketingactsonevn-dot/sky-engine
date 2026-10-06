/**
 * GATE `check:cut:quetcanh` — RANH CẢNH · KHUNG ĐEN · GỢI Ý CẮT (HM-FC-21 + HM-AI-14).
 *
 *   npx tsx scripts/cut/verify-quet-canh.ts
 *
 * Canh một tính năng mà lỗi của nó IM LẶNG: một cú lia máy thành «cắt cảnh», một đèn flash tiệc cưới
 * thành hai nhát chẻ, một mảnh đen được tick xuất — app vẫn chạy êm, và người dựng nhận một bản cắt
 * sai mà không biết vì sao.
 *
 *   A · RUST ĐO THẬT (`cargo test --lib quet`, ≥ 6 đạt): bốn clip lavfi dựng bằng ffmpeg đang ship —
 *       `canh` (testsrc2 3 s │ đen 1 s │ mandelbrot 3 s ┃cắt┃ bars 2 s │ đen 0,5 s tới hết), `lien`
 *       (một cảnh liền 6 s), `flash` (đèn 1·2·3 khung), `lia` (cửa sổ lia nhanh). Cargo ghi JSON thô
 *       của từng clip vào thư mục tạm (`SKY_QUETCANH_RA`) và gate đọc CHÍNH những file ấy — luật TS
 *       không được thử trên thứ Rust không sinh ra. Không có cargo/ffmpeg thì đọc bản chụp
 *       `fixtures/quet-canh/*.json` (cùng lượt đo 24/09) và NÓI RA là đang đọc bản chụp.
 *   B · LUẬT TS (`core/ranhCanh.ts`) trên bốn clip: `canh` ⇒ đúng MỘT cắt ở 7,0 s + hai đoạn đen
 *       [3,4) và [9, hết) + đuôi đen; `lien` ⇒ 0 mốc (đối chứng dương của đặc tả); `flash` ⇒ 0; `lia` ⇒ 0.
 *   C · ĐỐI CHỨNG DƯƠNG (chạy mỗi lượt, mỗi luật phải có việc để làm): tắt luật cặp flash ⇒ `flash`
 *       PHẢI ra cắt giả; tắt cả luật nền lẫn luật cặp ⇒ `lia` PHẢI ra cắt giả (trên `lia` hai luật
 *       chồng nhau — xem chú thích tại chỗ); bỏ lọc mép đen ⇒ `canh` PHẢI ra cắt trùng mép đen; ngưỡng
 *       tuyệt đối 10 của scdet PHẢI nhầm flash. Một đối chứng không đỏ ⇒ cả gate đỏ.
 *   D · HIGHLIGHT (HM-AI-14 phần 1): `apRanhCanh` map rỗng ⇒ CHÍNH mảng vào; nguồn chưa quét ⇒ CHÍNH
 *       từng phần tử; ứng viên vắt qua cắt bị thu về cảnh; tâm trong đen ⇒ bỏ. `tuLieuKhaDung` trùng
 *       công thức cũ khi mọi cửa cùng biên (IDENTITY), và là HỢP các cảnh sau khi thu biên.
 *   E · ÁP LÊN TIMELINE trên STORE THẬT (`apGoiYCat`): thanh master của `canh` ⇒ 5 mảnh chẻ đúng mốc
 *       nguồn, hai mảnh đen bỏ tick, MỘT bước hoàn tác, undo về đúng thanh cũ; `dauDuoi` chỉ chẻ đuôi;
 *       clip tốc độ 2× chẻ đúng GIÂY NGUỒN; bảng rỗng ⇒ không đổi một tham chiếu, không đẩy mục lịch sử;
 *       nam châm (`collectSnapEdges`) có mốc 7,0 khi đã quét và TRÙNG bộ mốc cũ khi chưa.
 *   F · DÂY DẪN (soi mã nguồn): lệnh `quet_ranh_canh` đăng ký; quét highlight đi qua nó; nút nằm
 *       trên thanh timeline và tự ẩn khi có CSV; mốc vẽ trong hàng thước.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NGUONG_RANH,
  apRanhCanh,
  goiYTuRanh,
  mepGoiY,
  mocTrenTimeline,
  timCatCanh,
  type GoiYCat,
  type RanhCanhTho,
} from '../../src/cut/core/ranhCanh';
import { tuLieuKhaDung, type UngVienCanh } from '../../src/cut/core/chonCanh';
import { apGoiYCat, useGoiYCat } from '../../src/cut/store/goiYCat';
import { useStore } from '../../src/cut/store/useStore';
import { collectSnapEdges } from '../../src/cut/components/Timeline/snapping';
import type { SourceEntry } from '../../src/cut/store/sources';
import type { VideoSegment } from '../../src/cut/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const SRC = join(APP, 'src');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}
const gan = (a: number, b: number, eps = 0.05) => Math.abs(a - b) <= eps;

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * A · RUST ĐO THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('A · cargo test --lib quet (ffmpeg thật trên bốn clip lavfi)');
const CLIP = ['canh', 'lien', 'flash', 'lia'] as const;
type TenClip = (typeof CLIP)[number];
const raTam = mkdtempSync(join(tmpdir(), 'sky-quetcanh-'));
const env = {
  ...process.env,
  PATH: `${process.env.HOME}/.cargo/bin:${process.env.PATH}`,
  SKY_QUETCANH_RA: raTam,
};
const r = spawnSync('cargo', ['test', '--lib', 'quet'], {
  cwd: join(APP, 'src-tauri'),
  env,
  encoding: 'utf8',
  timeout: 10 * 60 * 1000,
});
const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
const ket = out.match(/test result: (\w+)\. (\d+) passed; (\d+) failed/);
let tuoi = false;
if (r.error) {
  console.log(`  ⊘ cargo không chạy được (${r.error.message}) — đọc bản chụp fixtures/quet-canh`);
} else if (!ket) {
  check('cargo in dòng kết quả', false, out.split('\n').slice(-15).join('\n'));
} else {
  check(`cargo test quet: ${ket[2]} đạt, ${ket[3]} trượt (cần ≥ 6)`, ket[1] === 'ok' && Number(ket[3]) === 0 && Number(ket[2]) >= 6);
  tuoi = CLIP.every((c) => existsSync(join(raTam, `${c}.json`)));
  if (!tuoi) console.log('  ⊘ cargo không ghi JSON (máy không có ffmpeg?) — đọc bản chụp fixtures/quet-canh');
}
const doc = (thuMuc: string, ten: TenClip): RanhCanhTho =>
  (JSON.parse(readFileSync(join(thuMuc, `${ten}.json`), 'utf8')) as { ranh: RanhCanhTho }).ranh;
const FIX = join(HERE, 'fixtures', 'quet-canh');
const RANH = Object.fromEntries(CLIP.map((c) => [c, doc(tuoi ? raTam : FIX, c)])) as Record<TenClip, RanhCanhTho>;
if (tuoi) {
  // Bản chụp phải còn nói ĐÚNG điều bản tươi nói — không thì nhánh dự phòng thử một thứ đã chết.
  for (const c of CLIP) {
    const a = goiYTuRanh(RANH[c]);
    const b = goiYTuRanh(doc(FIX, c));
    check(
      `bản chụp «${c}» cùng quyết định với lượt đo tươi`,
      JSON.stringify(a.cat.map((x) => x.t)) === JSON.stringify(b.cat.map((x) => x.t)) && a.den.length === b.den.length,
      `tươi ${JSON.stringify(a.cat)} · chụp ${JSON.stringify(b.cat)}`,
    );
  }
}
rmSync(raTam, { recursive: true, force: true });

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * B · LUẬT TS TRÊN BỐN CLIP
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log(`B · luật core/ranhCanh.ts (${tuoi ? 'số TƯƠI' : 'bản chụp'})`);
const G = Object.fromEntries(CLIP.map((c) => [c, goiYTuRanh(RANH[c])])) as Record<TenClip, GoiYCat>;
for (const c of CLIP) check(`«${c}»: nhánh B đọc mọi khung (${G[c].soKhung} > 100)`, G[c].soKhung > 100);
check('«canh»: đúng MỘT cắt cảnh, ở 7,0 s', G.canh.cat.length === 1 && gan(G.canh.cat[0].t, 7), JSON.stringify(G.canh.cat));
check(
  '«canh»: hai đoạn đen [3,4) và [9, hết)',
  G.canh.den.length === 2 && gan(G.canh.den[0].tu, 3) && gan(G.canh.den[0].den, 4) && gan(G.canh.den[1].tu, 9) && gan(G.canh.den[1].den, G.canh.hetGiay),
  JSON.stringify(G.canh.den),
);
check('«canh»: không mở bằng đen, kết bằng đen từ 9 s', G.canh.dauDen === 0 && G.canh.duoiDen !== null && gan(G.canh.duoiDen, 9), `${G.canh.dauDen} · ${G.canh.duoiDen}`);
check('«canh»: mép gợi ý = 3 · 4 · 7 · 9', JSON.stringify(mepGoiY(G.canh).map((x) => Math.round(x * 10) / 10)) === '[3,4,7,9]', JSON.stringify(mepGoiY(G.canh)));
check('«lien» (đối chứng dương của đặc tả): nguồn liền ⇒ 0 mốc', mepGoiY(G.lien).length === 0, JSON.stringify(G.lien));
check('«flash»: đèn 1·2·3 khung ⇒ 0 cắt', G.flash.cat.length === 0, JSON.stringify(G.flash.cat));
check('«lia»: lia nhanh ⇒ 0 cắt', G.lia.cat.length === 0, JSON.stringify(G.lia.cat));

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * C · ĐỐI CHỨNG DƯƠNG — mỗi luật phải có việc để làm
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('C · đối chứng dương');
const khongFlash = timCatCanh(RANH.flash, { ...NGUONG_RANH, flashGiay: -1 });
check(`tắt luật cặp flash ⇒ «flash» ra ${khongFlash.length} cắt giả (phải ≥ 3)`, khongFlash.length >= 3);
// Trên «lia» hai luật CHỒNG nhau (đo 24/09): gai của cú lia đến thành chùm cách nhau 40 ms nên luật
// cặp bắt được, và mafd của chúng chỉ 1,1–3,4 × nền nên luật nền cũng bắt. Mỗi luật một mình đủ ⇒
// đối chứng phải tắt CẢ HAI mới đỏ; tắt từng cái là phép «vẫn 0» — ghi ra cho thấy độ dư.
const khongNenKhongCap = timCatCanh(RANH.lia, { ...NGUONG_RANH, heSoNen: 0, flashGiay: -1 });
check(`tắt cả luật nền lẫn luật cặp ⇒ «lia» ra ${khongNenKhongCap.length} cắt giả (phải ≥ 5)`, khongNenKhongCap.length >= 5);
const chiNen = timCatCanh(RANH.lia, { ...NGUONG_RANH, flashGiay: -1 }).length;
const chiCap = timCatCanh(RANH.lia, { ...NGUONG_RANH, heSoNen: 0 }).length;
check(`«lia»: chỉ luật nền ⇒ ${chiNen} cắt, chỉ luật cặp ⇒ ${chiCap} cắt (mỗi luật một mình đủ — độ dư)`, chiNen === 0 && chiCap === 0);
const khongMepDen = timCatCanh(RANH.canh, { ...NGUONG_RANH, mepDenGiay: -1e9 });
check(`bỏ lọc mép đen ⇒ «canh» ra ${khongMepDen.length} cắt (phải > 1: mép đen bị đếm hai lần)`, khongMepDen.length > 1);
// Và ngưỡng «tự quyết» 10 của scdet (thứ đặc tả bác) đo trên cùng số: không phân biệt được flash.
const scdet10 = RANH.flash.khung.filter((k) => k.diem >= 10).length;
check(`ngưỡng tuyệt đối 10 của scdet coi ${scdet10} khung flash là cắt (phải ≥ 3 — vì thế luật đi theo cặp + nền)`, scdet10 >= 3);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * D · HIGHLIGHT — apRanhCanh + tuLieuKhaDung
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('D · highlight theo ranh cảnh (HM-AI-14 phần 1)');
const uv = (goc: string, start: number, end: number, tam: number, sourceId?: string): UngVienCanh =>
  ({ goc, start, end, tam, sourceId, diemLog: 0, diemDong: 0, diemSang: 0, tag: goc }) as UngVienCanh;
const kho: UngVienCanh[] = [uv('g1', 0, 9.52, 6), uv('g1', 0, 9.52, 3.5), uv('g1', 0, 9.52, 1.5), uv('g2', 0, 20, 10, 'khac')];
check('map rỗng ⇒ trả CHÍNH mảng vào', apRanhCanh(kho, new Map(), 1) === kho);
const daCat = apRanhCanh(kho, new Map([['', G.canh]]), 1);
check('nguồn chưa quét ⇒ CHÍNH phần tử cũ', daCat.includes(kho[3]));
const c6 = daCat.find((x) => x.tam === 6);
check('ứng viên tâm 6 s thu về cảnh [4,7)', !!c6 && gan(c6.start, 4) && gan(c6.end, 7), JSON.stringify(c6));
check('ứng viên tâm 3,5 s (trong đen) bị BỎ', !daCat.some((x) => x.tam === 3.5));
const c15 = daCat.find((x) => x.tam === 1.5);
check('ứng viên tâm 1,5 s thu về cảnh [0,3)', !!c15 && gan(c15.start, 0) && gan(c15.end, 3), JSON.stringify(c15));
const congThucCu = (ds: readonly UngVienCanh[]) => {
  const m = new Map<string, number>();
  for (const x of ds) m.set(x.goc, Math.max(0, x.end - x.start));
  let tong = 0;
  for (const v of m.values()) tong += v;
  return tong;
};
check('tuLieuKhaDung trùng công thức cũ khi mọi cửa cùng biên (IDENTITY)', tuLieuKhaDung(kho) === congThucCu(kho), `${tuLieuKhaDung(kho)} vs ${congThucCu(kho)}`);
check(
  'tuLieuKhaDung sau thu biên = HỢP các cảnh (3 + 3 + 20), không phải «cảnh của cửa cuối»',
  gan(tuLieuKhaDung(daCat), 26, 1e-9) && !gan(congThucCu(daCat), 26, 1e-9),
  `${tuLieuKhaDung(daCat)} · công thức cũ ${congThucCu(daCat)}`,
);

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * E · ÁP LÊN TIMELINE — store THẬT
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('E · «Chẻ theo cảnh» / «Bỏ đầu/đuôi đen» trên store thật');
const DUONG = '/Volumes/THE/canh.mp4';
const NGUON: SourceEntry[] = [
  { id: 'n1', ref: { path: DUONG, name: 'canh.mp4', sizeBytes: 1 }, probe: { durationSec: 9.52 } as SourceEntry['probe'], url: null },
];
const master = (rate?: number): VideoSegment =>
  ({
    id: 'src-1',
    startTime: 0,
    endTime: 9.52,
    timelineStart: 0,
    tag: 'canh.mp4',
    isSource: true,
    isRetained: false,
    color: '#475467',
    cutMode: null,
    overlayIds: [],
    musicIds: [],
    ...(rate ? { tocDo: { rate } } : {}),
  }) as unknown as VideoSegment;
const gieo = (seg: VideoSegment) => {
  useStore.getState().clearAll();
  useStore.setState({ sources: NGUON, segments: [seg], undoStack: [], redoStack: [], autoSnapping: true, currentTime: 0.5 });
};
const BANG = new Map([[DUONG, G.canh]]);

gieo(master());
const truocCanh = useStore.getState();
const kqCanh = apGoiYCat('canh', BANG);
const sauCanh = useStore.getState();
const manh = sauCanh.segments.map((s) => [s.startTime, s.endTime, s.isRetained] as const);
check(`«Chẻ theo cảnh»: 4 nhát ⇒ 5 mảnh (${kqCanh.soNhat} nhát, ${sauCanh.segments.length} mảnh)`, kqCanh.soNhat === 4 && sauCanh.segments.length === 5, JSON.stringify(manh));
const mepManh = sauCanh.segments.slice(1).map((s) => s.startTime);
check('mép các mảnh = đúng mốc nguồn 3 · 4 · 7 · 9', mepManh.length === 4 && [3, 4, 7, 9].every((m, i) => gan(mepManh[i], m, 1e-6)), JSON.stringify(mepManh));
check(
  'hai mảnh đen [3,4) và [9, hết) bỏ tick; ba mảnh hình giữ tick',
  kqCanh.soBoDen === 2 && JSON.stringify(sauCanh.segments.map((s) => s.isRetained)) === '[true,false,true,true,false]',
  JSON.stringify(manh),
);
check('không mảnh nào còn là thanh master', sauCanh.segments.every((s) => !s.isSource));
check('cả lượt là MỘT bước hoàn tác', sauCanh.undoStack.length === truocCanh.undoStack.length + 1, `${truocCanh.undoStack.length} → ${sauCanh.undoStack.length}`);
useStore.getState().undo();
const veCanh = useStore.getState().segments;
check('MỘT undo trả về đúng thanh master cũ', veCanh.length === 1 && veCanh[0].isSource === true && veCanh[0].endTime === 9.52, JSON.stringify(veCanh.map((s) => [s.id, s.startTime, s.endTime])));

gieo(master());
const kqDuoi = apGoiYCat('dauDuoi', BANG);
const sauDuoi = useStore.getState().segments;
check(
  '«Bỏ đầu/đuôi đen»: chỉ chẻ ở 9 s (không đụng cắt cảnh 7 s, không đụng đen giữa), đuôi bỏ tick',
  kqDuoi.soNhat === 1 && sauDuoi.length === 2 && gan(sauDuoi[1].startTime, 9, 1e-6) && sauDuoi[0].isRetained && !sauDuoi[1].isRetained,
  JSON.stringify(sauDuoi.map((s) => [s.startTime, s.endTime, s.isRetained])),
);

gieo(master(2));
apGoiYCat('canh', BANG);
const sau2x = useStore.getState().segments;
check(
  'clip tốc độ 2× chẻ đúng GIÂY NGUỒN (3 · 4 · 7 · 9), nằm ở giây timeline 1,5 · 2 · 3,5 · 4,5',
  sau2x.length === 5 &&
    [3, 4, 7, 9].every((m, i) => gan(sau2x[i + 1].startTime, m, 1e-6)) &&
    [1.5, 2, 3.5, 4.5].every((m, i) => gan(sau2x[i + 1].timelineStart, m, 1e-6)),
  JSON.stringify(sau2x.map((s) => [s.startTime, s.timelineStart])),
);

gieo(master());
const truocRong = useStore.getState();
const kqRong = apGoiYCat('canh', new Map());
const sauRong = useStore.getState();
check(
  'IDENTITY: bảng rỗng ⇒ không đổi tham chiếu `segments`, không đẩy mục lịch sử',
  kqRong.soNhat === 0 && kqRong.soBoDen === 0 && sauRong.segments === truocRong.segments && sauRong.undoStack.length === truocRong.undoStack.length,
);
const kqLien = apGoiYCat('canh', new Map([[DUONG, G.lien]]));
check(
  'IDENTITY: nguồn liền (0 mốc) ⇒ không đổi tham chiếu, không đẩy mục lịch sử',
  kqLien.soNhat === 0 && useStore.getState().segments === truocRong.segments && useStore.getState().undoStack.length === truocRong.undoStack.length,
);

// Nam châm: chưa quét ⇒ TRÙNG bộ mốc cũ; đã quét ⇒ thêm đúng các mép gợi ý.
useGoiYCat.getState().xoaHet();
const mocCu = collectSnapEdges('khong-co');
useGoiYCat.getState().ghiKetQua(BANG);
const mocMoi = collectSnapEdges('khong-co');
useGoiYCat.getState().xoaHet();
const mocSauXoa = collectSnapEdges('khong-co');
check('nam châm chưa quét ⇒ đúng bộ mốc cũ', JSON.stringify(mocSauXoa) === JSON.stringify(mocCu), `${JSON.stringify(mocCu)} vs ${JSON.stringify(mocSauXoa)}`);
const them = mocMoi.filter((m) => !mocCu.includes(m));
check('nam châm đã quét ⇒ thêm đúng mép 3 · 4 · 7 · 9', them.length === 4 && [3, 4, 7, 9].every((m, i) => gan(them[i], m, 1e-6)), JSON.stringify(them));
const tl = mocTrenTimeline(BANG, [{ ...master(), isSource: false, startTime: 2, endTime: 8, timelineStart: 10 } as VideoSegment], () => DUONG);
check('mocTrenTimeline: clip [2,8) đặt ở 10 s ⇒ mốc 11 · 12 · 15', JSON.stringify(tl) === JSON.stringify([11, 12, 15]), JSON.stringify(tl));
useStore.getState().clearAll();

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * F · DÂY DẪN
 * ══════════════════════════════════════════════════════════════════════════════════════════ */
console.log('F · dây dẫn (soi mã nguồn)');
const doc2 = (p: string) => readFileSync(join(SRC, p), 'utf8');
const libRs = readFileSync(join(APP, 'src-tauri', 'src', 'lib.rs'), 'utf8');
const cutRs = readFileSync(join(APP, 'src-tauri', 'src', 'cut.rs'), 'utf8');
check('lib.rs đăng ký cut::quet_ranh_canh', libRs.includes('cut::quet_ranh_canh,'));
check('quet_ranh_canh là lệnh async (không chặn luồng chính)', /#\[tauri::command\]\s*pub async fn quet_ranh_canh/.test(cutRs));
check('nhánh B tách TRƯỚC fps (split rồi mới fps ở nhánh A)', /split=2\[qa\]\[qb\];\\?\s*\[qa\]fps=/.test(cutRs.replace(/\n\s*/g, '')));
check('lượt quét highlight đi qua nativeQuetRanhCanh', doc2('cut/services/quetService.ts').includes('await nativeQuetRanhCanh('));
const tlTsx = doc2('cut/components/Timeline/Timeline.tsx');
const toolbarIdx = tlTsx.indexOf('data-timeline-toolbar=""');
const rulerIdx = tlTsx.search(/^\s*data-cut-ruler\s*$/m);
check(
  'nút <NutGoiYCat /> nằm trên thanh công cụ timeline (sau CHIA ĐÔI, trước hàng thước)',
  toolbarIdx > 0 && tlTsx.indexOf('<NutGoiYCat />') > tlTsx.indexOf("{t('Split')}", toolbarIdx) && tlTsx.indexOf('<NutGoiYCat />') < rulerIdx,
);
check('mốc <MocGoiYCat> vẽ TRONG hàng thước', rulerIdx > 0 && tlTsx.indexOf('<MocGoiYCat', rulerIdx) > rulerIdx && tlTsx.indexOf('<MocGoiYCat', rulerIdx) < tlTsx.indexOf('<Playhead', rulerIdx));
check('nút tự ẩn khi đã có CSV, khi chưa có nguồn, và trên bản web', /if \(!isDesktop \|\| csvFileName !== '' \|\| sources\.length === 0\) return null;/.test(doc2('cut/components/Timeline/NutGoiYCat.tsx')));
check('nam châm đọc mocGoiYTrenTimeline', doc2('cut/components/Timeline/snapping.ts').includes('mocGoiYTrenTimeline(useGoiYCat.getState().theoDuong'));
check('dải highlight ghi ranh cảnh vào useGoiYCat (một lượt quét, hai khách)', doc2('cut/components/HighlightBar.tsx').includes('useGoiYCat.getState().ghiKetQua('));

console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:quetcanh — ${passed} đạt, ${failed} trượt`);
process.exit(failed === 0 ? 0 : 1);
