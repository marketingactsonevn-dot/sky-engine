/**
 * GATE KIỂU NỐI BEZIER CHO MỐC — `npm run check:cut:bezier` (HM-FC-09).
 *
 * Đoạn `kieu: 'bezier'` = mười hai khúc thẳng qua các điểm của đường `cubic-bezier` thật; khung xem
 * (`giaTriTai`) và ffmpeg (`bieuThucDuongCong`) đọc ĐÚNG các khúc ấy. Luật và lý do ở
 * `src/cut/core/bezierMoc.ts` + khối đầu `src/cut/core/duongCong.ts`.
 *
 *   A · HÌNH HỌC MỘT ĐOẠN — năm đường dựng sẵn đúng số OpenCut, dọn bốn số, bảng mẫu, sai số so với
 *       đường THẬT (đo, có đối chứng chia-đều-theo-giờ), chẻ de Casteljau rồi ghép = gốc.
 *   B · IDENTITY — mọi đường KHÔNG bezier: `chuanHoa` · `giaTriTai` · biểu thức · hai con dấu ·
 *       `chenMoc` ra ĐÚNG từng byte như bản chép nguyên của mã trước mũi (3 000 đường ngẫu nhiên).
 *   C · ĐƯỜNG CONG CÓ BEZIER — khung xem, lát theo clip (giữ mốc gốc), cực trị có «nảy», chữ «nảy»
 *       (PNG vẽ ở đỉnh đường), chèn mốc giữ dáng, kẹp trần đời 1 → 2, con dấu đổi theo kiểu, đổi kiểu
 *       đoạn, schema lưu-mở, store (đặt lại mốc giữ kiểu, undo riêng một bước, hàng khoá).
 *   D · FFMPEG TỰ TÍNH BIỂU THỨC (gray16, 0,002 % mỗi nấc) so với khung xem — ≤ 0,5 px ở 1920,
 *       chuỗi 20 mốc; độ lồng của cây (đối chứng: bậc thang cùng 228 khúc thì ffmpeg chết); giờ
 *       parse + tính của biểu thức 228 khúc so với 19 khúc thẳng.
 *   E · RENDER THẬT qua `buildCutArgs` — logo trôi «chậm dần» đúng khung xem (và KHÁC đường thẳng);
 *       cỡ «nảy» vượt mốc mà hộp `pad` vẫn đủ (đối chứng: hộp theo mốc ⇒ ffmpeg chết).
 *   F · GIAO DIỆN (jsdom) — nút kiểu cạnh nút mốc ở Inspector lớp phủ và panel Biến đổi clip.
 *
 * ĐỐI CHỨNG DƯƠNG (24/09): bản dở của lượt trước (bậc thang, hộp theo mốc, undo chung nhãn) — 11 phép
 * đỏ; phá cố ý trên bản xong — tắt cây ⇒ D đỏ («Missing ')'»), hộp `pad` theo mốc ⇒ E đỏ («Padded
 * dimensions…»), bỏ phép trải bezier khi kẹp trần ⇒ C đỏ (lệch 1,53 điểm %).
 */
import { moMoiTruong, bamTrai } from './dom-that';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { win } = moMoiTruong();
const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};
const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

/* ── VERBATIM COPY of the code BEFORE this item — the IDENTITY ruler. Imports nothing from `src`. ── */
type MocCu = { tSec: number; giaTri: number; kieu?: string };
const tronCu = (x: number) => Number(x.toFixed(4));
function chuanHoaCu(diem: readonly MocCu[] | null | undefined): MocCu[] {
  if (!Array.isArray(diem) || diem.length === 0) return [];
  const sach = diem
    .filter((d) => !!d && Number.isFinite(d.tSec) && Number.isFinite(d.giaTri))
    .map((d) => ({ tSec: tronCu(d.tSec), giaTri: tronCu(d.giaTri), ...(d.kieu === 'hold' || d.kieu === 'ease' ? { kieu: d.kieu } : {}) }))
    .sort((a, b) => a.tSec - b.tSec);
  const ra: MocCu[] = [];
  for (const d of sach) {
    const cuoi = ra[ra.length - 1];
    if (cuoi && Math.abs(cuoi.tSec - d.tSec) < 0.001) ra[ra.length - 1] = d;
    else ra.push(d);
  }
  return ra;
}
function giaTriTaiCu(ds: readonly MocCu[], t: number, macDinh = 0): number {
  if (ds.length === 0) return macDinh;
  if (ds.length === 1) return ds[0].giaTri;
  if (t <= ds[0].tSec) return ds[0].giaTri;
  const cuoi = ds[ds.length - 1];
  if (t >= cuoi.tSec) return cuoi.giaTri;
  for (let i = 0; i < ds.length - 1; i += 1) {
    const a = ds[i];
    const b = ds[i + 1];
    if (t < a.tSec || t > b.tSec) continue;
    const nhip = b.tSec - a.tSec;
    if (!(nhip > 0)) return b.giaTri;
    const u = (t - a.tSec) / nhip;
    const he = a.kieu === 'hold' ? 0 : a.kieu === 'ease' ? u * u * (3 - 2 * u) : u;
    return a.giaTri + (b.giaTri - a.giaTri) * he;
  }
  return cuoi.giaTri;
}
const sotcCu = (x: number) => (Number.isFinite(x) ? String(Number(x.toFixed(4))) : '0');
function bieuThucCu(diem: readonly MocCu[], macDinh = 0): string {
  const ds = chuanHoaCu(diem);
  if (ds.length === 0) return sotcCu(macDinh);
  if (ds.length === 1) return sotcCu(ds[0].giaTri);
  let bt = sotcCu(ds[ds.length - 1].giaTri);
  for (let i = ds.length - 2; i >= 0; i -= 1) {
    const a = ds[i];
    const b = ds[i + 1];
    const nhip = b.tSec - a.tSec;
    let doan: string;
    if (!(nhip > 0) || a.kieu === 'hold') doan = sotcCu(a.giaTri);
    else {
      const u = `((t-${sotcCu(a.tSec)})/${sotcCu(nhip)})`;
      const hs = a.kieu === 'ease' ? `(${u}*${u}*(3-2*${u}))` : u;
      doan = `(${sotcCu(a.giaTri)}+${sotcCu(b.giaTri - a.giaTri)}*${hs})`;
    }
    bt = `if(lt(t,${sotcCu(b.tSec)}),${doan},${bt})`;
  }
  return `if(lt(t,${sotcCu(ds[0].tSec)}),${sotcCu(ds[0].giaTri)},${bt})`;
}
const dauMocCu = (d: MocCu) => `${d.tSec}@${d.giaTri}${d.kieu ?? ''}`;
function dauHaiCu(dc: Record<string, MocCu[]>): [string, string] {
  const a: string[] = [];
  const b: string[] = [];
  for (const kenh of Object.keys(dc).sort()) {
    const ds = chuanHoaCu(dc[kenh]);
    const phang = ds.length < 2 || ds.every((d) => Math.abs(d.giaTri - ds[0].giaTri) < 1e-6);
    if (!phang) a.push(`${kenh}:${ds.map(dauMocCu).join(',')}`);
    if (ds.length >= 2) b.push(phang ? `${kenh}=${ds[0].giaTri}` : `${kenh}:${ds.map(dauMocCu).join(',')}`);
  }
  return [a.join(';'), b.join(';')];
}

/** PRNG có hạt — phép quét lặp lại được. */
function taoNgauNhien(hat: number): () => number {
  let s = hat >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

async function main(): Promise<void> {
  const bez = await import('../../src/cut/core/bezierMoc');
  const dc = await import('../../src/cut/core/duongCong');
  const { BEZIER_DUNG_SAN, bangMau, chiaBezier, chuanBz, heSoBezier, thamSoTai, tienDoThat, SO_KHUC_BEZIER } = bez;
  const { bieuThucDuongCong, chenMoc, chiaKhiCat, chuanHoa, coVuotMoc, cucTriDuongCong, dauHieuXuat, digestDuongCong, doanTai, doiKieuDoan, giaTriTai, moRongBezier } = dc;
  type DiemMoc = import('../../src/cut/core/duongCong').DiemMoc;
  type Bz = import('../../src/cut/core/bezierMoc').Bz;
  const POP = BEZIER_DUNG_SAN.find((p) => p.id === 'pop')!.bz;
  const RA = BEZIER_DUNG_SAN.find((p) => p.id === 'ease-out')!.bz;

  console.log('─── A · HÌNH HỌC MỘT ĐOẠN');
  {
    const mong: Record<string, number[]> = {
      smooth: [0.25, 0.1, 0.25, 1], 'ease-out': [0, 0, 0.2, 1], 'ease-in': [0.8, 0, 1, 1],
      'ease-in-out': [0.4, 0, 0.2, 1], pop: [0.175, 0.885, 0.32, 1.275],
    };
    check('năm đường dựng sẵn ĐÚNG SỐ của OpenCut classic (easing-presets.ts, MIT) — «Linear» thứ sáu là `linear` sẵn có',
      BEZIER_DUNG_SAN.length === 5 && BEZIER_DUNG_SAN.every((p) => JSON.stringify(p.bz) === JSON.stringify(mong[p.id])),
      JSON.stringify(BEZIER_DUNG_SAN));
    const sach: Bz = [0.25, 0.1, 0.25, 1];
    check('`chuanBz`: bốn số sạch ⇒ TRẢ LẠI CHÍNH MẢNG (bảng mẫu nhớ theo tham chiếu, đường nóng không cấp phát)', chuanBz(sach) === sach);
    check('`chuanBz`: x kẹp [0,1], y kẹp [−1,2], làm tròn 6 chữ số',
      JSON.stringify(chuanBz([-0.5, 3, 1.5, -2.5])) === JSON.stringify([0, 2, 1, -1]) && JSON.stringify(chuanBz([0.1234567, 0, 1, 1])) === JSON.stringify([0.123457, 0, 1, 1]));
    check('`chuanBz`: không phải bốn số hữu hạn ⇒ null (đoạn đọc là linear)',
      chuanBz([0, 0, 1]) === null && chuanBz([0, Number.NaN, 1, 1]) === null && chuanBz('0,0,1,1') === null && chuanBz(undefined) === null);
    const bang = bangMau(POP);
    let donDieu = true;
    for (let k = 1; k < bang.u.length; k += 1) if (!(bang.u[k] >= bang.u[k - 1])) donDieu = false;
    check(`bảng mẫu: ${SO_KHUC_BEZIER + 1} điểm, hai đầu ĐÚNG (0,0) và (1,1), giờ không giảm`,
      bang.u.length === SO_KHUC_BEZIER + 1 && bang.u[0] === 0 && bang.y[0] === 0 && bang.u[SO_KHUC_BEZIER] === 1 && bang.y[SO_KHUC_BEZIER] === 1 && donDieu);
    check('bảng mẫu nhớ theo tham chiếu: gọi lại trả CÙNG object', bangMau(POP) === bang);
    let truot = 0;
    for (let k = 0; k <= SO_KHUC_BEZIER; k += 1) truot = Math.max(truot, Math.abs(heSoBezier(bang.u[k], POP) - bang.y[k]));
    check(`\`heSoBezier\` đi QUA đúng mười ba điểm mẫu (lệch ${truot.toExponential(1)})`, truot < 1e-12);
    let giai = 0;
    for (const p of BEZIER_DUNG_SAN) for (let j = 1; j < 100; j += 1) {
      const u = j / 100;
      const s = thamSoTai(u, p.bz);
      const m = 1 - s;
      giai = Math.max(giai, Math.abs(3 * m * m * s * p.bz[0] + 3 * m * s * s * p.bz[2] + s * s * s - u));
    }
    check(`chia đôi 32 vòng giải x(s) = u: sai ${giai.toExponential(1)} trên 5 đường × 99 giây`, giai < 1e-8);

    /* SAI SỐ SO VỚI ĐƯỜNG THẬT — và đối chứng: cùng 12 khúc mà chia đều theo GIỜ. */
    const saiSo = (f: (u: number, bz: Bz) => number, bz: Bz) => {
      let e = 0;
      for (let j = 0; j <= 4000; j += 1) e = Math.max(e, Math.abs(f(j / 4000, bz) - tienDoThat(j / 4000, bz)));
      return e;
    };
    const deuGio = (u: number, bz: Bz) => {
      const N = SO_KHUC_BEZIER;
      const k = Math.min(N - 1, Math.floor(u * N));
      const a = tienDoThat(k / N, bz);
      const b = tienDoThat((k + 1) / N, bz);
      return a + (b - a) * (u * N - k);
    };
    const vet: string[] = [];
    let lonNhat = 0;
    let doiChung = 0;
    for (const p of BEZIER_DUNG_SAN) {
      const e = saiSo(heSoBezier, p.bz);
      const d = saiSo(deuGio, p.bz);
      lonNhat = Math.max(lonNhat, e);
      doiChung = Math.max(doiChung, d);
      vet.push(`${p.id} ${(e * 100).toFixed(2)} % (đều giờ ${(d * 100).toFixed(2)} %)`);
    }
    check(`12 khúc chia đều theo s lệch đường thật ≤ 0,6 % biên độ: ${vet.join(' · ')}`, lonNhat <= 0.006, String(lonNhat));
    check(`[đối chứng] cùng 12 khúc chia đều theo GIỜ lệch tới ${(doiChung * 100).toFixed(2)} % — phép đo phân biệt được hai cách lấy mẫu`,
      doiChung > 2 * lonNhat);

    /* CHẺ rồi GHÉP = GỐC — trên ĐƯỜNG THẬT (đo mọi đường × 9 điểm chẻ × 199 giây). Hai nhóm: hai nửa
       nằm trong hộp y [−1, 2] (phải khớp tới làm tròn 6 chữ số) và nửa bị KẸP (giới hạn cố ý ghi ở
       `chiaBezier` — chỉ «nảy» chẻ sát chỗ vượt đích; đo độ lớn, không giấu). */
    let trongHop = 0;
    let lech = 0;
    const kep: string[] = [];
    let lechKep = 0;
    for (const p of BEZIER_DUNG_SAN) for (let c = 1; c <= 9; c += 1) {
      const uc = c / 10;
      const hai = chiaBezier(p.bz, uc);
      if (!hai) continue;
      const yc = tienDoThat(uc, p.bz);
      let e = 0;
      for (let j = 1; j < 200; j += 1) {
        const u = j / 200;
        const ghep = u <= uc ? yc * tienDoThat(u / uc, hai[0]) : yc + (1 - yc) * tienDoThat((u - uc) / (1 - uc), hai[1]);
        e = Math.max(e, Math.abs(ghep - tienDoThat(u, p.bz)));
      }
      const biKep = [...hai[0], ...hai[1]].some((v, i) => (i % 2 === 1) && (v === 2 || v === -1));
      if (biKep) { kep.push(`${p.id}@${uc}: ${(e * 100).toFixed(1)} %`); lechKep = Math.max(lechKep, e); }
      else { trongHop += 1; lech = Math.max(lech, e); }
    }
    check(`de Casteljau: chẻ rồi ghép trùng đường gốc — ${trongHop}/45 điểm chẻ trong hộp, lệch ${lech.toExponential(2)} (≤ 1e-6, bốn số làm tròn 6 chữ số)`,
      trongHop >= 43 && lech <= 1e-6, String(lech));
    check(`…nửa bị kẹp y [−1, 2] (giới hạn cố ý, xem \`chiaBezier\`): ${kep.join(' · ') || 'không có'} — chỉ ở «nảy», ≤ 6 %`,
      kep.length <= 2 && kep.every((k) => k.startsWith('pop@')) && lechKep <= 0.06, String(lechKep));
    const giuNguyen = (() => {
      let e = 0;
      const yc = tienDoThat(0.5, RA);
      for (let j = 1; j < 200; j += 1) {
        const u = j / 200;
        const ghep = u <= 0.5 ? yc * tienDoThat(u / 0.5, RA) : yc + (1 - yc) * tienDoThat((u - 0.5) / 0.5, RA);
        e = Math.max(e, Math.abs(ghep - tienDoThat(u, RA)));
      }
      return e;
    })();
    check(`[đối chứng] chẻ mà GIỮ bốn số gốc cho hai nửa lệch ${(giuNguyen * 100).toFixed(1)} % — phép đo trên bắt được chẻ sai`, giuNguyen > 0.01);
    check('chẻ sát hai đầu (u ≤ 1e-6 hay ≥ 1 − 1e-6) ⇒ null', chiaBezier(POP, 0) === null && chiaBezier(POP, 1) === null);
  }

  console.log('\n─── B · IDENTITY — đường KHÔNG bezier ra từng byte như mã trước mũi');
  {
    const ng = taoNgauNhien(9);
    const KIEU = [undefined, 'hold', 'ease', 'linear', 'bezier', 'ease'] as const;
    let chuan = 0;
    let gt = 0;
    let bt = 0;
    let dau = 0;
    let chen = 0;
    let chenKieu = 0;
    let thuaKe = 0;
    let cuc = 0;
    let vuot = 0;
    let moRong = 0;
    const N = 3000;
    for (let n = 0; n < N; n += 1) {
      const so = 1 + Math.floor(ng() * 7);
      const diem: MocCu[] = [];
      for (let i = 0; i < so; i += 1) {
        diem.push({ tSec: Math.round((ng() * 12 - 1) * 1e5) / 1e5, giaTri: Math.round((ng() * 200 - 50) * 1e3) / 1e3,
          ...(KIEU[Math.floor(ng() * KIEU.length)] ? { kieu: KIEU[Math.floor(ng() * KIEU.length)] } : {}) });
      }
      if (ng() < 0.2) diem.push({ ...diem[0], tSec: diem[0].tSec + 0.0004 });
      const moi = chuanHoa(diem as DiemMoc[]);
      const cu = chuanHoaCu(diem);
      if (JSON.stringify(moi) !== JSON.stringify(cu)) chuan += 1;
      for (let k = 0; k < 8; k += 1) {
        const t = ng() * 14 - 2;
        if (giaTriTai(moi, t, 7) !== giaTriTaiCu(cu, t, 7)) gt += 1;
      }
      if (bieuThucDuongCong(diem as DiemMoc[], 3) !== bieuThucCu(diem, 3)) bt += 1;
      const dcRaw = { x: diem, mo: diem.slice(0, 2) } as Record<string, MocCu[]>;
      const [a, b] = dauHaiCu(dcRaw);
      if (digestDuongCong(dcRaw as never) !== a || dauHieuXuat(dcRaw as never) !== b) dau += 1;
      const tc = ng() * 12;
      const gia = ng() * 100;
      /* `chenMoc` so với phép cũ «thêm rồi chuẩn hoá» (nút mốc · núm, và panel biến đổi với cửa 1/60 s):
         đường KHÔNG mốc nào mang kiểu (mặc định) ⇒ trùng từng byte; đường có `ease`/`hold` ⇒ giây và giá
         trị trùng từng byte, KHÁC DUY NHẤT ở chỗ mốc bị đặt lại nay giữ kiểu của nó (phép cũ vứt kiểu). */
      const coKieu = cu.some((d) => d.kieu);
      for (const [moiChen, cuChen] of [
        [chenMoc(diem as DiemMoc[], tc, gia), chuanHoaCu([...diem, { tSec: tc, giaTri: gia }])],
        [chenMoc(diem as DiemMoc[], tc, gia, 1 / 60), chuanHoaCu([...diem.filter((p) => Math.abs(p.tSec - tc) > 1 / 60), { tSec: tc, giaTri: gia }])],
      ] as const) {
        const a = JSON.stringify(moiChen);
        const b = JSON.stringify(cuChen);
        if (!coKieu) { if (a !== b) chen += 1; continue; }
        const boKieu = (ds: readonly { tSec: number; giaTri: number }[]) => JSON.stringify(ds.map((d) => [d.tSec, d.giaTri]));
        if (boKieu(moiChen) !== boKieu(cuChen)) { chenKieu += 1; continue; }
        if (a === b) continue;
        // Khác ⇒ phải ĐÚNG MỘT mốc — mốc mới — và ở đó bên mới có kiểu còn bên cũ không.
        const khac = moiChen.map((d, i) => (JSON.stringify(d) === JSON.stringify(cuChen[i]) ? -1 : i)).filter((i) => i >= 0);
        const i = khac[0];
        if (khac.length === 1 && Math.abs(moiChen[i].tSec - tronCu(tc)) < 1e-9 && moiChen[i].kieu && !cuChen[i].kieu) thuaKe += 1;
        else chenKieu += 1;
      }
      if (cu.length > 0) {
        const ct = cucTriDuongCong(moi);
        if (ct.cao !== Math.max(...cu.map((d) => d.giaTri)) || ct.thap !== Math.min(...cu.map((d) => d.giaTri))) cuc += 1;
      }
      if (coVuotMoc(moi)) vuot += 1;
      if (moRongBezier(moi) !== moi) moRong += 1;
    }
    check(`\`chuanHoa\`: ${N} đường (kiểu rác «bezier» không bz, «linear», trùng giây, giây âm) — ${chuan} khác`, chuan === 0);
    check(`\`giaTriTai\`: ${N * 8} lần đọc — ${gt} khác (so bằng ===)`, gt === 0);
    check(`biểu thức ffmpeg: ${N} chuỗi — ${bt} khác từng byte`, bt === 0);
    check(`hai con dấu (\`digestDuongCong\` · \`dauHieuXuat\`): ${N} món — ${dau} khác`, dau === 0);
    check(`\`chenMoc\` trên đường KHÔNG kiểu nối (nút mốc · núm · panel biến đổi 1/60 s): ${chen} lần khác từng byte phép cũ «thêm rồi chuẩn hoá»`, chen === 0);
    check(`…đường có ease/hold: giây + giá trị trùng phép cũ; ${thuaKe} lần mốc bị ĐẶT LẠI nay giữ kiểu (phép cũ vứt kiểu — đối chứng), ${chenKieu} khác biệt nào khác`,
      chenKieu === 0 && thuaKe > 0, String(chenKieu));
    check(`cực trị = min/max của MỐC (hộp \`pad\`, cỡ chữ đỉnh không đổi): ${cuc} khác`, cuc === 0);
    check(`không đường nào «vượt mốc» (không phép kẹp mới nào bật): ${vuot}`, vuot === 0);
    check(`\`moRongBezier\` trả CHÍNH mảng khi không có bezier: ${moRong} lần cấp phát`, moRong === 0);
  }

  console.log('\n─── C · ĐƯỜNG CONG CÓ BEZIER');
  {
    const duong: DiemMoc[] = chuanHoa([{ tSec: 2, giaTri: 10, kieu: 'bezier', bz: RA }, { tSec: 6, giaTri: 90 }]);
    const bang = bangMau(RA);
    let quaDiem = 0;
    for (let k = 0; k <= SO_KHUC_BEZIER; k += 1) quaDiem = Math.max(quaDiem, Math.abs(giaTriTai(duong, 2 + 4 * bang.u[k]) - (10 + 80 * bang.y[k])));
    check(`khung xem đi QUA đúng 13 điểm mẫu của đoạn (x 10 → 90 «chậm dần» giây 2 → 6), lệch ${quaDiem.toExponential(1)}`, quaDiem < 1e-9);
    const giua = giaTriTai(duong, 3);
    check(`«chậm dần» đi NHANH ở đầu: giây 3 (¼ đoạn) đã tới ${giua.toFixed(1)} (đường thẳng: 30)`, giua > 55, String(giua));
    const bt = bieuThucDuongCong(duong);
    check(`biểu thức: ĐÚNG ${SO_KHUC_BEZIER} khúc cho một đoạn (${(bt.match(/if\(lt/g) ?? []).length - 1} nhánh), không dấu cách/nháy`,
      (bt.match(/if\(lt/g) ?? []).length === SO_KHUC_BEZIER + 1 && !/[\s']/.test(bt), bt.slice(0, 120));
    check('`moRongBezier` KHÔNG qua `chuanHoa` lần nữa (mẫu dày < 1 ms ở chỗ dốc không bị gộp)',
      moRongBezier(duong).length === SO_KHUC_BEZIER + 1);

    /* LÁT theo clip: đoạn bezier bị cắt ngang giữ HAI MỐC GỐC (cùng luật ease HM-FC-32) ⇒ lát đọc đúng
       mười hai khúc của đoạn gốc. Hai thước như gate `check:cut:duongcong` (HM-FC-32): biên xa mốc
       khớp TỪNG ĐIỂM ≤ 0,02 điểm % (phần dư là giây của lát làm tròn 4 chữ số); biên cách một mốc
       ≤ 1,5 ms thì lát coi mốc nằm đúng biên (luật `SAN_GIAY` có từ trước) — đo bằng DỊCH GIỜ tương
       đương, trần 2,2 ms (dưới một khung). */
    const ng = taoNgauNhien(33);
    let latLech = 0;
    let latBien = 0;
    let soBien = 0;
    let giuGoc = 0;
    let caXau = '';
    for (let n = 0; n < 500; n += 1) {
      const p = BEZIER_DUNG_SAN[n % 5].bz;
      const d2: DiemMoc[] = chuanHoa([{ tSec: 0, giaTri: 20, kieu: 'bezier', bz: p }, { tSec: 3 + ng() * 3, giaTri: 20 + ng() * 160 }, { tSec: 9, giaTri: 5, kieu: 'bezier', bz: POP }, { tSec: 12, giaTri: 70 }]);
      const a = ng() * 10;
      const b = a + 0.5 + ng() * 3;
      const lat = chiaKhiCat(d2, a, b);
      if (lat.some((d) => d.kieu === 'bezier' && (d.tSec < 0 || d.tSec > b - a))) giuGoc += 1;
      const satBien = d2.some((d) => Math.abs(d.tSec - a) <= 0.0015 || Math.abs(d.tSec - b) <= 0.0015);
      let doc = 0;
      for (let j = 0; j < 12000; j += 1) doc = Math.max(doc, Math.abs(giaTriTai(d2, (j + 1) / 1000) - giaTriTai(d2, j / 1000)) * 1000);
      if (satBien) soBien += 1;
      for (let k = 0; k <= 20; k += 1) {
        const t = a + ((b - a) * k) / 20;
        const e = Math.abs(giaTriTai(lat, t - a) - giaTriTai(d2, t));
        if (satBien) latBien = Math.max(latBien, e <= 0.02 ? 0 : e / (doc * 0.001));
        else if (e > latLech) { latLech = e; caXau = `[${a.toFixed(4)}, ${b.toFixed(4)}] giây ${t.toFixed(3)}`; }
      }
    }
    check(`lát theo clip (500 cắt ngẫu nhiên, ${giuGoc} lát giữ mốc gốc ngoài lát): biên xa mốc lệch nguyên đường ${latLech.toFixed(4)} điểm % (trần 0,02)`,
      latLech <= 0.02 && giuGoc > 100, caXau);
    check(`…${soBien} lát có biên cách mốc ≤ 1,5 ms: lệch tương đương dịch giờ ${latBien.toFixed(2)} ms (trần 2,2 ms)`, latBien <= 2.2);

    const nay: DiemMoc[] = chuanHoa([{ tSec: 0, giaTri: 20, kieu: 'bezier', bz: POP }, { tSec: 3, giaTri: 50 }]);
    const ct = cucTriDuongCong(nay);
    // Đường gấp khúc đạt cực trị ở ĐỈNH ⇒ đọc khung xem đúng ở 13 giây mẫu; quét dày chỉ để chắc không vượt.
    const bangPop = bangMau(POP);
    const mauMax = Math.max(...Array.from(bangPop.u, (u) => giaTriTai(nay, 3 * u)));
    const quetMax = Math.max(...Array.from({ length: 30001 }, (_, i) => giaTriTai(nay, (3 * i) / 30000)));
    check(`«nảy» 20 → 50: cực đại đường = ${ct.cao.toFixed(3)} (> mốc 50; khung xem ở đỉnh mẫu ${mauMax.toFixed(3)}, quét 30 001 giây ≤ ${quetMax.toFixed(3)})`,
      ct.cao > 52 && Math.abs(ct.cao - mauMax) < 1e-9 && quetMax <= ct.cao + 1e-9 && coVuotMoc(nay));

    /* CHỮ «nảy» (HM-FC-33 + mũi này): tấm PNG vẽ ở ĐỈNH CỦA ĐƯỜNG, không ở mốc lớn nhất — không thì
       cú vượt phải phóng bitmap (mờ) hay bị hệ số kẹp 1 cắt mất, ở cả khung xem lẫn file ra. */
    {
      const { coChuDinh, heSoCoChu } = await import('../../src/cut/core/coChu');
      const chu = { fontSize: 40, duongCong: { co: [{ tSec: 0, giaTri: 40, kieu: 'bezier' as const, bz: POP }, { tSec: 2, giaTri: 80 }] } };
      const dinh = coChuDinh(chu);
      const heSoMax = Math.max(...Array.from({ length: 2001 }, (_, i) => heSoCoChu(chu, i / 1000)));
      const tDinh = 2 * bangMau(POP).u[Array.from(bangMau(POP).y).indexOf(Math.max(...bangMau(POP).y))];
      check(`chữ «nảy» 40 → 80: cỡ vẽ PNG = đỉnh đường ${dinh.toFixed(2)} (> mốc 80), hệ số ở đỉnh = ${heSoCoChu(chu, tDinh).toFixed(4)}, không bao giờ > 1 (max ${heSoMax.toFixed(4)})`,
        dinh > 83 && Math.abs(heSoCoChu(chu, tDinh) - 1) < 1e-9 && heSoMax <= 1);
    }

    /* CHÈN MỐC giữa đoạn bezier: chẻ giữ dáng (đường THẬT không đổi), khung xem lệch ≤ sai số 12 khúc. */
    const ke = chuanHoa([{ tSec: 0, giaTri: 0, kieu: 'bezier', bz: RA }, { tSec: 4, giaTri: 100 }]);
    const tChen = 1.2;
    /* Mốc mới mang giá trị ĐƯỜNG THẬT tại giây ấy (phép chẻ giữ dáng đường thật); lệch khung xem đo
       riêng ở dưới với giá trị ĐANG VẼ (12 khúc) — cái nút mốc thật sự ghi. */
    const sau = chenMoc(ke, tChen, 100 * tienDoThat(tChen / 4, RA));
    const sauVe = chenMoc(ke, tChen, giaTriTai(ke, tChen));
    const that = (ds: DiemMoc[], t: number) => {
      const i = doanTai(ds, t);
      if (i < 0) return giaTriTai(ds, t);
      const a = ds[i];
      const b = ds[i + 1];
      const u = (t - a.tSec) / (b.tSec - a.tSec);
      return a.giaTri + (b.giaTri - a.giaTri) * (a.kieu === 'bezier' && a.bz ? tienDoThat(u, a.bz) : u);
    };
    let dangLech = 0;
    let xemLech = 0;
    for (let j = 0; j <= 400; j += 1) {
      const t = j / 100;
      xemLech = Math.max(xemLech, Math.abs(giaTriTai(sauVe, t) - giaTriTai(ke, t)));
      dangLech = Math.max(dangLech, Math.abs(that(sau, t) - that(ke, t)));
    }
    check(`chèn mốc ở giây 1,2 giữa đoạn «chậm dần» (giá trị đường thật): 3 mốc, hai nửa đều bezier, đường THẬT lệch ${dangLech.toExponential(1)} ≤ 1e-3 điểm %`,
      sau.length === 3 && sau[0].kieu === 'bezier' && sau[1].kieu === 'bezier' && dangLech <= 1e-3, JSON.stringify(sau));
    check(`…và bấm nút mốc (giá trị ĐANG VẼ): khung xem trước/sau (12 + 12 khúc so với 12 khúc) lệch ${xemLech.toFixed(3)} / 100 — dưới sai số lấy mẫu 0,6 %`,
      xemLech <= 0.6 && sauVe.length === 3);
    const datLai = chenMoc(ke, 4, 80);
    const datLaiDau = chenMoc(ke, 0, 30);
    check('đặt lại mốc ĐANG CÓ (cùng giây): mốc mới THỪA KẾ kiểu nối (trước: âm thầm thành đi đều)',
      datLaiDau[0].kieu === 'bezier' && JSON.stringify(datLaiDau[0].bz) === JSON.stringify(RA) && datLaiDau[0].giaTri === 30 && datLai[1].giaTri === 80 && datLai.length === 2,
      JSON.stringify(datLaiDau));
    const giuEase = chenMoc([{ tSec: 0, giaTri: 0, kieu: 'ease' }, { tSec: 4, giaTri: 10 }], 0.0004, 5);
    check('…kể cả `ease`/`hold` cũ (mốc đặt lại trong 1 ms)', giuEase.length === 2 && giuEase[0].kieu === 'ease', JSON.stringify(giuEase));
    const bdLai = chenMoc([{ tSec: 0, giaTri: 100, kieu: 'bezier', bz: RA }, { tSec: 4, giaTri: 150 }], 0.01, 120, 1 / 60);
    check('panel biến đổi clip (cửa 1/60 s): đặt lại mốc giữ kiểu', bdLai.length === 2 && bdLai[0].kieu === 'bezier' && bdLai[0].giaTri === 120, JSON.stringify(bdLai));

    /* KẸP TRẦN (`kepDuongCong`, đưa lớp đời 1 lên đời 2): «nảy» cắt trần GIỮA đoạn dù hai mốc đều dưới
       trần ⇒ kết quả phải là min(đường, trần) ở mọi giây — đoạn bezier ấy trải thành chính 12 khúc của nó. */
    {
      const { kepDuongCong } = await import('../../src/cut/core/coKhungHinh');
      const goc = chuanHoa([{ tSec: 0, giaTri: 20, kieu: 'bezier', bz: POP }, { tSec: 3, giaTri: 50 }, { tSec: 5, giaTri: 30, kieu: 'bezier', bz: RA }, { tSec: 8, giaTri: 45 }]);
      const tran = 51;
      const kep = kepDuongCong(goc, tran);
      let e = 0;
      for (let j = 0; j <= 8000; j += 1) e = Math.max(e, Math.abs(giaTriTai(kep, j / 1000) - Math.min(tran, giaTriTai(goc, j / 1000))));
      check(`kẹp trần 51 cho «nảy» 20 → 50 (vượt tới 52,5 giữa đoạn): lệch min(đường, trần) ${e.toFixed(4)} điểm % trên 8 001 giây; đoạn không chạm trần giữ bezier`,
        e <= 0.02 && kep.some((d) => d.kieu === 'bezier' && JSON.stringify(d.bz) === JSON.stringify(RA)), JSON.stringify(kep).slice(0, 200));
    }

    /* CON DẤU: đổi kiểu một đoạn (cùng mốc) ⇒ con dấu lớp phủ và của biến đổi clip ĐỔI (clip render lại). */
    {
      const { dauBienDoi } = await import('../../src/cut/core/bienDoiClip');
      const mot = { x: [{ tSec: 0, giaTri: 10, kieu: 'bezier' as const, bz: RA }, { tSec: 4, giaTri: 90 }] };
      const hai = { x: [{ tSec: 0, giaTri: 10, kieu: 'bezier' as const, bz: POP }, { tSec: 4, giaTri: 90 }] };
      const deu = { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90 }] };
      const ba = new Set([dauHieuXuat(mot), dauHieuXuat(hai), dauHieuXuat(deu)]);
      const bd = new Set([dauBienDoi({ duongCong: mot }), dauBienDoi({ duongCong: hai }), dauBienDoi({ duongCong: deu })]);
      check(`con dấu: «chậm dần» · «nảy» · «đều» trên cùng hai mốc ⇒ ba dấu khác nhau (lớp phủ ${ba.size}/3, biến đổi clip ${bd.size}/3)`, ba.size === 3 && bd.size === 3,
        [...ba].join(' | '));
    }

    /* ĐỔI KIỂU ĐOẠN */
    const ba: DiemMoc[] = chuanHoa([{ tSec: 0, giaTri: 0 }, { tSec: 2, giaTri: 10 }, { tSec: 5, giaTri: 0 }]);
    check('`doanTai`: đầu phát ĐÚNG mốc giây 2 ⇒ đoạn đi RA từ mốc ấy (1); giây 1 ⇒ 0; giây 5 và −1 ⇒ ngoài (−1)',
      doanTai(ba, 2) === 1 && doanTai(ba, 1) === 0 && doanTai(ba, 5) === -1 && doanTai(ba, -1) === -1 && doanTai(ba, 4.9995) === -1);
    const doi = doiKieuDoan(ba, 3, { kieu: 'bezier', bz: POP });
    check('`doiKieuDoan` ghi đúng mốc đầu đoạn (giây 2), không đụng đoạn kia',
      !!doi && doi[1].kieu === 'bezier' && JSON.stringify(doi[1].bz) === JSON.stringify(POP) && !doi[0].kieu, JSON.stringify(doi));
    check('…đổi sang CHÍNH kiểu đang có ⇒ null (không bước undo rỗng); ngoài đoạn ⇒ null',
      doiKieuDoan(doi, 3, { kieu: 'bezier', bz: POP }) === null && doiKieuDoan(ba, 6, { kieu: 'hold' }) === null && doiKieuDoan(ba, 1, {}) === null);
    const veDeu = doiKieuDoan(doi, 2, {});
    check('…về «Đều» bỏ cả `kieu` lẫn `bz`', !!veDeu && veDeu[1].kieu === undefined && veDeu[1].bz === undefined, JSON.stringify(veDeu));

    /* SCHEMA lưu-mở + STORE */
    const { buildProjectDocument, parseProjectDocument } = await import('../../src/cut/services/projectSchema');
    const { useStore } = await import('../../src/cut/store/useStore');
    const s = useStore.getState();
    s.clearAll();
    s.addOverlay({ id: 'ob', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 8, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20,
      duongCong: { x: [{ tSec: 0, giaTri: 10, kieu: 'bezier', bz: RA }, { tSec: 4, giaTri: 90 }], y: [{ tSec: 0, giaTri: 10, kieu: 'bezier', bz: [0, 0] as never }, { tSec: 4, giaTri: 90 }] } } as never);
    const doc = JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState())));
    doc.musicTracks = [{ id: 'm1', sourcePath: '/tmp/a.m4a', startTime: 0, duration: 4, volume: 1, isMuted: false,
      duongCong: { amLuong: [{ tSec: 0, giaTri: 0.2, kieu: 'bezier', bz: RA }, { tSec: 4, giaTri: 1 }] } }];
    const mo = parseProjectDocument(JSON.stringify(doc));
    const ovMo = mo?.overlays.find((o) => o.id === 'ob');
    check('lưu rồi mở: đoạn bezier giữ `kieu` + đúng bốn số', ovMo?.duongCong?.x?.[0].kieu === 'bezier' && JSON.stringify(ovMo?.duongCong?.x?.[0].bz) === JSON.stringify(RA),
      JSON.stringify(ovMo?.duongCong));
    check('…`bz` hỏng trong file ⇒ đoạn ấy đọc là đi đều (không vỡ, không NaN)', ovMo?.duongCong?.y?.[0].kieu === undefined, JSON.stringify(ovMo?.duongCong?.y));
    const amMo = mo?.musicTracks?.[0]?.duongCong?.amLuong;
    check('…`amLuong` (luật audio): bezier trong file đọc là đi đều — dải nhạc chỉ biết ba kiểu cũ', !!amMo && amMo[0].kieu === undefined, JSON.stringify(amMo));

    const ov = () => useStore.getState().overlays.find((o) => o.id === 'ob')!;
    useStore.getState().datMoc('ob', 'x', 1, giaTriTai(chuanHoa(ov().duongCong!.x), 1));
    check('store `datMoc` giữa đoạn bezier ⇒ chẻ: ba mốc, hai nửa bezier', ov().duongCong!.x!.length === 3 && ov().duongCong!.x!.slice(0, 2).every((d) => d.kieu === 'bezier'),
      JSON.stringify(ov().duongCong!.x));
    useStore.getState().datMoc('ob', 'x', 0, 25);
    check('store `datMoc` ĐẶT LẠI mốc giây 0 ⇒ giữ kiểu bezier', ov().duongCong!.x![0].kieu === 'bezier' && ov().duongCong!.x![0].giaTri === 25, JSON.stringify(ov().duongCong!.x));
    const truoc = JSON.stringify(ov().duongCong!.x);
    useStore.getState().doiKieuMoc('ob', 'x', 2, { kieu: 'hold' });
    check('store `doiKieuMoc` ghi kiểu đoạn dưới đầu phát', ov().duongCong!.x![1].kieu === 'hold', JSON.stringify(ov().duongCong!.x));
    useStore.getState().undo();
    check('…một bước undo trả đúng đường trước', JSON.stringify(ov().duongCong!.x) === truoc, JSON.stringify(ov().duongCong!.x));
    const lichSu = useStore.getState().undoStack.length;
    useStore.getState().doiKieuMoc('ob', 'x', 7, { kieu: 'hold' });
    check('…đầu phát ngoài mọi đoạn ⇒ không ghi, không bước lịch sử', (useStore.getState().undoStack.length) === lichSu && JSON.stringify(ov().duongCong!.x) === truoc);
    // Hàng lớp phủ ĐÃ KHOÁ: cùng cửa khoá với `datMoc`/`xoaMoc` — khoá không được chỉ khoá một nửa.
    const hangCu = useStore.getState().tracks;
    useStore.setState({ tracks: hangCu.map((tr) => (tr.kind === 'overlay' ? { ...tr, locked: true } : tr)) });
    useStore.getState().doiKieuMoc('ob', 'x', 2, { kieu: 'hold' });
    check('…hàng lớp phủ đã khoá ⇒ không đổi kiểu', JSON.stringify(ov().duongCong!.x) === truoc && useStore.getState().undoStack.length === lichSu);
    useStore.setState({ tracks: hangCu });
  }

  await ffmpegThat({ bieuThucDuongCong, chuanHoa, giaTriTai, POP, RA });
  await renderThat({ chuanHoa, giaTriTai, POP, RA });
  await giaoDien({ POP, RA });

  console.log(`\n${failed === 0 ? '✓' : '✗'} check:cut:bezier — ${passed} đạt, ${failed} hỏng`);
  process.exitCode = failed === 0 ? 0 : 1;
}

type Nap = {
  bieuThucDuongCong?: typeof import('../../src/cut/core/duongCong').bieuThucDuongCong;
  chuanHoa: typeof import('../../src/cut/core/duongCong').chuanHoa;
  giaTriTai: typeof import('../../src/cut/core/duongCong').giaTriTai;
  POP: import('../../src/cut/core/bezierMoc').Bz;
  RA: import('../../src/cut/core/bezierMoc').Bz;
};

async function ffmpegThat({ bieuThucDuongCong, chuanHoa, giaTriTai, POP, RA }: Nap): Promise<void> {
  console.log('\n─── D · FFMPEG TỰ TÍNH BIỂU THỨC (gray16) so với khung xem');
  if (!existsSync(FFMPEG)) { check('⊘ BỎ QUA MỘT PHẦN — không có sidecar ffmpeg', true); return; }
  type DiemMoc = import('../../src/cut/core/duongCong').DiemMoc;
  const FPS = 25;
  const K = 500; // 1 nấc 16-bit = 0,002 % khung ⇒ 0,04 px ở 1920
  const doc = async (bt: string, dai: number): Promise<number[]> => {
    const { stdout } = await run(FFMPEG, [
      '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `color=c=black:s=8x8:r=${FPS}:d=${dai},format=gray16le`,
      '-vf', `geq=lum='(${bt.replace(/\bt\b/g, 'T')})*${K}+0.5'`,
      '-f', 'rawvideo', '-pix_fmt', 'gray16le', '-',
    ], { encoding: 'buffer', maxBuffer: 1 << 22 } as never) as unknown as { stdout: Buffer };
    const ra: number[] = [];
    for (let i = 0; i + 128 <= stdout.length; i += 128) ra.push(stdout.readUInt16LE(i) / K);
    return ra;
  };
  try {
    /* 20 mốc, mọi đoạn bezier (năm đường luân phiên, cả «nảy»), giá trị 10…90 % — đi hết 20 s. */
    const { BEZIER_DUNG_SAN } = await import('../../src/cut/core/bezierMoc');
    const ng = taoNgauNhien(5);
    const hai: DiemMoc[] = [];
    for (let i = 0; i < 20; i += 1) hai.push({ tSec: i, giaTri: 10 + Math.round(ng() * 800) / 10, kieu: 'bezier', bz: BEZIER_DUNG_SAN[i % 5].bz });
    const ds = chuanHoa(hai);
    const bt = bieuThucDuongCong!(ds);
    const mau = await doc(bt, 19.96);
    let lech = 0;
    let tai = 0;
    mau.forEach((v, i) => {
      const e = Math.abs(v - giaTriTai(ds, i / FPS));
      if (e > lech) { lech = e; tai = i / FPS; }
    });
    const px = (lech / 100) * 1920;
    check(`20 mốc bezier (19 đoạn × 12 = 228 khúc), ${mau.length} khung ffmpeg tự tính: lệch khung xem ${lech.toFixed(4)} % = ${px.toFixed(3)} px ở 1920 (giây ${tai})`,
      mau.length >= 490 && px <= 0.5, `${px}`);
    /* ĐỘ LỒNG — ffmpeg chặn 100 tầng. Đối chứng dương: CÙNG 228 khúc dựng thành bậc thang (mốc trải
       ra, không kiểu ⇒ nhánh bậc thang) phải CHẾT trong ffmpeg — đo 24/09: bậc thang quá 92 khúc là chết. */
    const doLong = (bieu: string) => { let d = 0; let m = 0; for (const c of bieu) { if (c === '(') m = Math.max(m, ++d); else if (c === ')') d -= 1; } return m; };
    const { moRongBezier } = await import('../../src/cut/core/duongCong');
    const bacThang = bieuThucDuongCong!(moRongBezier(ds).map(({ tSec, giaTri }) => ({ tSec, giaTri })));
    let bacThangChet = false;
    try { await doc(bacThang, 1); } catch (e) { bacThangChet = /Missing|too many|Invalid/.test(String((e as { stderr?: string | Buffer }).stderr ?? e)); }
    check(`độ lồng ngoặc: cây ${doLong(bt)} tầng · bậc thang của cùng 228 khúc ${doLong(bacThang)} tầng — [đối chứng] bậc thang ffmpeg CHẾT: ${bacThangChet}`,
      doLong(bt) <= 20 && bacThangChet);
    /* ĐỐI CHỨNG: cùng mốc mà đọc là đi đều — dụng cụ đo phải thấy khác. */
    const deu = chuanHoa(hai.map(({ kieu: _k, bz: _b, ...r }) => r));
    let khac = 0;
    mau.forEach((v, i) => { khac = Math.max(khac, Math.abs(v - giaTriTai(deu, i / FPS))); });
    check(`[đối chứng] cùng khung ffmpeg so với đường ĐI ĐỀU: lệch ${((khac / 100) * 1920).toFixed(0)} px — phép đo phân biệt được`, (khac / 100) * 1920 > 50);

    /* Giờ parse + tính: biểu thức 228 khúc so với 19 khúc thẳng, cùng số khung (overlay x trên 320×240). */
    const doGio = async (bieu: string): Promise<number> => {
      let tot = Number.POSITIVE_INFINITY;
      for (let lan = 0; lan < 3; lan += 1) {
        const t0 = performance.now();
        await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=20',
          '-f', 'lavfi', '-i', 'color=c=white:s=16x16:r=30:d=20',
          '-filter_complex', `[0:v][1:v]overlay=x='W*(${bieu})/100-w/2':y=100:shortest=1`, '-f', 'null', '-']);
        tot = Math.min(tot, performance.now() - t0);
      }
      return tot;
    };
    const gB = await doGio(bt);
    const gL = await doGio(bieuThucDuongCong!(deu));
    console.log(`    · giờ (tốt nhất / 3, 600 khung): bezier 228 khúc ${gB.toFixed(0)} ms · thẳng 20 khúc ${gL.toFixed(0)} ms · chuỗi ${bt.length} / ${bieuThucDuongCong!(deu).length} ký tự`);
    check(`biểu thức 20 mốc bezier chạy được, dài ${bt.length} ký tự (< 16 kB), giờ ${gB.toFixed(0)} ms ≤ 3× đường thẳng + 300 ms`,
      bt.length < 16_000 && gB <= 3 * gL + 300, `${gB} / ${gL}`);
    void POP; void RA;
  } catch (e) {
    check('đo biểu thức bằng ffmpeg chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 500));
  }
}

async function renderThat({ chuanHoa, giaTriTai, POP, RA }: Nap): Promise<void> {
  console.log('\n─── E · RENDER THẬT qua buildCutArgs');
  const { cucTriDuongCong } = await import('../../src/cut/core/duongCong');
  if (!existsSync(FFMPEG)) { check('⊘ BỎ QUA MỘT PHẦN — không có sidecar ffmpeg', true); return; }
  const { buildCutArgs } = await import('../../src/cut/engine/ffmpegArgs');
  const { DEFAULT_RENDER_SETTINGS } = await import('../../src/cut/core/types');
  type DiemMoc = import('../../src/cut/core/duongCong').DiemMoc;
  const settings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/bezier', mode: 'precise' as const, encoder: 'h264' as const, quality: 18 };
  const KHUNG = { video: { width: 320, height: 240 } };
  const work = mkdtempSync(join(tmpdir(), 'sky-bezier-'));
  try {
    const nen = join(work, 'nen.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nen]);
    const logo = join(work, 'logo.png');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=64x64:d=0.04', '-frames:v', '1', logo]);
    const dung = async (addIns: object, ten: string): Promise<string> => {
      const ra = join(work, `${ten}.mp4`);
      await run(FFMPEG, buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addIns as never }));
      return ra;
    };
    const hang = async (file: string, t: number, truc: 'ngang' | 'doc'): Promise<number[]> => {
      const crop = truc === 'ngang' ? 'crop=320:1:0:120' : 'crop=1:240:160:0';
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file,
        '-frames:v', '1', '-vf', `format=gray,${crop}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return Array.from(stdout).map((v, i) => (v > 128 ? i : -1)).filter((i) => i >= 0);
    };

    /* ① logo trôi 15 → 85 % «chậm dần» 4 s: tâm file ra so với khung xem ở 13 khung. */
    const x: DiemMoc[] = chuanHoa([{ tSec: 0, giaTri: 15, kieu: 'bezier', bz: RA }, { tSec: 4, giaTri: 85 }]);
    const troi = await dung({ images: [{ path: logo, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20, duongCong: { x } }] }, 'troi');
    let lech = 0;
    let khacThang = 0;
    const vet: string[] = [];
    for (let k = 0; k <= 12; k += 1) {
      const t = (9 * k + 1) / 30;
      const on = await hang(troi, t, 'ngang');
      const tam = on.length ? (on[0] + on[on.length - 1] + 1) / 2 : Number.NaN;
      const mong = (320 * giaTriTai(x, t)) / 100;
      lech = Math.max(lech, Math.abs(tam - mong));
      khacThang = Math.max(khacThang, Math.abs(mong - (320 * (15 + (70 * t) / 4)) / 100));
      if (k % 3 === 0) vet.push(`${t.toFixed(2)}s ${tam.toFixed(1)}/${mong.toFixed(1)}`);
    }
    // Trần 2 px: `overlay` trên nền yuv420p làm tròn chỗ đặt XUỐNG số chẵn (có sẵn, mọi lớp phủ — cùng trần của `check:cut:duongcong`).
    check(`logo «chậm dần» trên file ra theo đúng khung xem: lệch tâm ≤ ${lech.toFixed(2)} px ở 320 (${vet.join(' · ')})`, lech <= 2, String(lech));
    check(`[đối chứng] cùng các khung, đường ĐI ĐỀU cách xa ${khacThang.toFixed(1)} px — file ra đi theo bezier, không theo đường thẳng`, khacThang > 15);

    /* ② cỡ «nảy» 20 → 50 % trong 3 s: hộp `pad` phải chứa cú vượt; đo cao khối ở đỉnh và cuối. */
    const co: DiemMoc[] = chuanHoa([{ tSec: 0, giaTri: 20, kieu: 'bezier', bz: POP }, { tSec: 3, giaTri: 50 }]);
    // Đời 2 (`luatCo: 2`): đời 1 kẹp bề ngang 35 % khung = 112 px, logo vuông không cao nổi 120 px.
    const addNay = { images: [{ path: logo, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20, luatCo: 2, duongCong: { co } }] };
    const nay = await dung(addNay, 'nay');
    const { bangMau } = await import('../../src/cut/core/bezierMoc');
    const b = bangMau(POP);
    let kMax = 0;
    for (let k = 1; k < b.y.length; k += 1) if (b.y[k] > b.y[kMax]) kMax = k;
    /* Cao LỚN NHẤT trên các khung quanh đỉnh (không một khung): `scale` cắt sàn và khổ chẵn của nhánh
       yuv420 làm mỗi khung thấp hơn khung xem tới 2 px — đọc một khung dễ rơi đúng khung bị tròn xuống. */
    const tDinh = Math.round(3 * b.u[kMax] * 30) / 30;
    let caoDinh = 0;
    for (let k = -3; k <= 6; k += 1) caoDinh = Math.max(caoDinh, (await hang(nay, tDinh + k / 30, 'doc')).length);
    const caoCuoi = (await hang(nay, 3.5, 'doc')).length;
    const mongDinh = (240 * cucTriDuongCong(co).cao) / 100;
    check(`cỡ «nảy» render sống: cao lớn nhất quanh đỉnh ${caoDinh} px (khung xem ${mongDinh.toFixed(1)}) > cao cuối ${caoCuoi} px (mốc 50 % = 120)`,
      Math.abs(caoDinh - mongDinh) <= 2 && caoDinh >= caoCuoi + 4 && Math.abs(caoCuoi - 120) <= 2, `${caoDinh} · ${caoCuoi}`);
    /* ĐỐI CHỨNG DƯƠNG: hộp `pad` dựng theo MỐC (cách tính trước mũi) ⇒ ffmpeg chết ở cú vượt. */
    const argv = buildCutArgs({ inputPath: nen, outputPath: join(work, 'hopcu.mp4'), start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addNay as never });
    const hopMoi = argv.join(' ').match(/pad=w=(\d+):h=(\d+)/);
    const argvCu = argv.map((a) => a.replace(/pad=w=(\d+):h=(\d+)/, 'pad=w=$1:h=120'));
    let chet = false;
    try { await run(FFMPEG, ['-y', ...argvCu.slice(argvCu[0] === '-y' ? 1 : 0)]); } catch { chet = true; }
    check(`[đối chứng] hộp theo mốc (h=120 thay vì ${hopMoi?.[2]}) ⇒ ffmpeg CHẾT («Padded dimensions…») — đỉnh phải đọc cả điểm mẫu`,
      chet && Number(hopMoi?.[2]) > 120, String(hopMoi?.[0]));

    /* ③ zoom biến đổi clip «nảy» 100 → 200: kẹp dải núm ở cả hai đầu. */
    const { bienDoiTai, chuanBienDoi } = await import('../../src/cut/core/bienDoiClip');
    const bd = chuanBienDoi({ duongCong: { co: [{ tSec: 0, giaTri: 100, kieu: 'bezier', bz: POP }, { tSec: 4, giaTri: 200 }] } })!;
    const zoomMax = Math.max(...Array.from({ length: 401 }, (_, i) => bienDoiTai(bd, i / 100).co));
    const argvZoom = buildCutArgs({ inputPath: nen, outputPath: join(work, 'zoom.mp4'), start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: { bienDoi: bd } as never }).join(' ');
    check(`zoom clip «nảy» 100 → 200: khung xem kẹp ở ${zoomMax} (dải núm), argv kẹp \`min(max(…,10),200)\`, hộp theo 200 %`,
      zoomMax === 200 && argvZoom.includes('min(max(') && argvZoom.includes('pad=w=640:h=480'), argvZoom.slice(argvZoom.indexOf('scale=w=\'iw'), argvZoom.indexOf('scale=w=\'iw') + 90));
    const bdDeu = chuanBienDoi({ duongCong: { co: [{ tSec: 0, giaTri: 100 }, { tSec: 4, giaTri: 200 }] } })!;
    const argvDeu = buildCutArgs({ inputPath: nen, outputPath: join(work, 'zoom2.mp4'), start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: { bienDoi: bdDeu } as never }).join(' ');
    check('…zoom đi đều: KHÔNG mắt kẹp nào (argv như trước mũi)', !argvDeu.includes('min(max('));
    await run(FFMPEG, buildCutArgs({ inputPath: nen, outputPath: join(work, 'zoom.mp4'), start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: { bienDoi: bd } as never }));
    check('…và render zoom «nảy» chạy trót lọt', existsSync(join(work, 'zoom.mp4')));
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 600));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function giaoDien({ POP, RA }: Pick<Nap, 'POP' | 'RA'>): Promise<void> {
  console.log('\n─── F · GIAO DIỆN (jsdom)');
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useStore } = await import('../../src/cut/store/useStore');
  const { OverlayInspector } = await import('../../src/cut/components/OverlayInspector');
  const { BangBienDoiClip } = await import('../../src/cut/components/BangBienDoiClip');
  win.Element.prototype.scrollIntoView = function () {};
  const s = useStore.getState();
  s.clearAll();
  s.addOverlay({ id: 'ui', type: 'image', text: 'logo.png', contentUrl: 'blob:x', startTime: 0, duration: 8, positionX: 50, positionY: 50, opacity: 1, heightPercent: 20,
    duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90 }] } } as never);
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { useStore.getState().setSelectedOverlayId('ui'); useStore.getState().setCurrentTime(1); });
  await act(async () => { root.render(React.createElement(React.StrictMode, null, React.createElement(OverlayInspector))); });
  const nut = () => host.querySelector('[data-overlay-kieu="x"]') as HTMLButtonElement | null;
  check('Inspector lớp phủ: nút kiểu CẠNH nút mốc của kênh đã có mốc (X), cùng khối `data-overlay-kenh`',
    !!nut() && !!host.querySelector('[data-overlay-kenh="x"] [data-overlay-kieu="x"]') && !!host.querySelector('[data-overlay-kenh="x"] [data-overlay-moc="x"]'));
  check('…kênh CHƯA có mốc (Y) không có nút kiểu', !host.querySelector('[data-overlay-kieu="y"]'));
  check(`…đầu phát giây 1 (trong đoạn): nút bật, đang «${nut()?.getAttribute('data-kieu-hien')}»`, nut()?.disabled === false && nut()?.getAttribute('data-kieu-hien') === 'linear');
  await act(async () => { if (nut()) bamTrai(win, nut()!); });
  const o = [...host.querySelectorAll('[data-kieu-noi]')];
  check(`bấm ⇒ bảng tám kiểu: ${o.map((n) => n.getAttribute('data-kieu-noi')).join(',')}; «Đều» lõm (aria-pressed)`,
    o.length === 8 && host.querySelector('[data-kieu-noi="linear"]')?.getAttribute('aria-pressed') === 'true');
  const hinh = host.querySelector('[data-kieu-noi="pop"] path')?.getAttribute('d') ?? '';
  const yMin = Math.min(...[...hinh.matchAll(/L[\d.]+ ([\d.]+)/g)].map((m) => Number(m[1])));
  check(`ô «Nảy» vẽ đường THẬT — vượt mép đích (y nhỏ nhất ${yMin.toFixed(2)} < 4 của khung 4…20)`, yMin < 4);
  await act(async () => { bamTrai(win, host.querySelector('[data-kieu-noi="pop"]')!); });
  const x = useStore.getState().overlays.find((ov) => ov.id === 'ui')!.duongCong!.x!;
  check('bấm «Nảy» ⇒ đoạn giây 0 → 4 thành bezier đúng bốn số, bảng đóng',
    x[0].kieu === 'bezier' && JSON.stringify(x[0].bz) === JSON.stringify(POP) && !host.querySelector('[data-kieu-noi-bang]'), JSON.stringify(x));
  check('…nút đổi hình theo kiểu mới', nut()?.getAttribute('data-kieu-hien') === 'pop');
  await act(async () => { useStore.getState().setCurrentTime(6); });
  check('đầu phát sau mốc cuối ⇒ nút TẮT (không ẩn — hàng không nhảy bề ngang)', nut()?.disabled === true && nut()?.getAttribute('data-kieu-hien') === 'none');
  await act(async () => { root.unmount(); });

  /* PANEL BIẾN ĐỔI CLIP — zoom Ken Burns. */
  const clip = { id: 'kb', startTime: 0, endTime: 4, timelineStart: 0, tag: 'kb', isRetained: true,
    bienDoi: { co: 100, duongCong: { co: [{ tSec: 0, giaTri: 100 }, { tSec: 4, giaTri: 130 }] } } };
  useStore.setState({ segments: [clip as never], currentTime: 2 });
  const root2 = createRoot(host);
  await act(async () => { root2.render(React.createElement(BangBienDoiClip, { clip: useStore.getState().segments[0] })); });
  const nut2 = host.querySelector('[data-clip-kieu="co"]') as HTMLButtonElement | null;
  check('panel Biến đổi clip: nút kiểu cạnh nút mốc Zoom', !!nut2 && nut2.disabled === false && !host.querySelector('[data-clip-kieu="x"]'));
  await act(async () => { if (nut2) bamTrai(win, nut2); });
  await act(async () => { const n = host.querySelector('[data-kieu-noi="ease-out"]'); if (n) bamTrai(win, n); });
  const co = useStore.getState().segments[0].bienDoi?.duongCong?.co;
  check('bấm «Chậm dần» ⇒ zoom clip đi bezier [0,0,.2,1]', co?.[0].kieu === 'bezier' && JSON.stringify(co?.[0].bz) === JSON.stringify(RA), JSON.stringify(co));
  await act(async () => { useStore.setState({ currentTime: 9 }); root2.render(React.createElement(BangBienDoiClip, { clip: useStore.getState().segments[0] })); });
  const nut3 = host.querySelector('[data-clip-kieu="co"]') as HTMLButtonElement | null;
  check('…đầu phát NGOÀI clip ⇒ nút kiểu TẮT, cùng nút mốc bên cạnh', nut3?.disabled === true && (host.querySelector('[data-clip-moc="co"]') as HTMLButtonElement | null)?.disabled === true);
  await act(async () => { root2.unmount(); });
  host.remove();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
