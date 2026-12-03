/**
 * GATE «NHẬP PSD MẪU ALBUM/THIỆP» — HM-RT-36, phần LOGIC (không cần canvas thật).
 *
 *   node scripts/retouch/run-vite.mjs scripts/design/check-nhap-psd.ts   (npm run check:design:psd)
 *
 * Phần PIXEL (màn hình = file, cắt theo HÌNH của nền clipping, mẫu nhập dựng lại đúng ảnh ghép tham chiếu, thời
 * gian nhập) ở Chrome thật: `npm run check:design:psd:that`; cùng lệnh với `PSD_THAT=<danh sách>` là bàn đo trên PSD
 * thật. Đo 24/09 trên 226 PSD THẬT của máy (đồ hoạ iMovie + giao diện hệ thống, chỉ đọc tại chỗ, không chép vào
 * kho): mở 225/226 (một file 16-bit bị từ chối đúng mã `doSau`), 788 bản ghi lớp, 0 kênh giải lỗi; qua CHÍNH cửa
 * nhập của app, ảnh dựng lại khớp ảnh ghép Photoshop ở 216/219 file (37 px / 27,2 M lệch > 3/255).
 *
 * File PSD của gate do BỘ GHI TỔNG HỢP `src/tukiem/psdGhi.ts` dựng theo đặc tả Adobe; khối E đối chứng bằng một
 * bộ ghi ĐỘC LẬP (`sips` = ImageIO của Apple) để chặn kiểu «đọc và ghi cùng sai một cách».
 *
 * SÁU KHỐI:
 *   A · IDENTITY — lớp dựng sẵn không mang `catTheoHinh`; migrate/JSON giữ nguyên doc cũ (cùng tham chiếu) và giữ
 *       cờ mới khi có.
 *   B · BỘ ĐỌC — giải kênh trùng TỪNG BYTE ở 4 kiểu nén × RGB/xám, lớp tràn khung; mặt nạ; tên Unicode + Mac Roman;
 *       chữ; hiệu ứng CHỈ kể cái đang bật; khoá; Fill; ẩn; hoà trộn; cắt; thư mục lồng + đóng; màu tô + đường vector;
 *       ICC + dpi; ảnh ghép (gỡ matte trắng, luật số lớp ÂM ⇔ kênh trong suốt); mã lỗi rõ; FUZZ 1 200 file cụt/lật
 *       byte chỉ được ném `LoiPsd`; PackBits 3 000 hàng ngẫu nhiên. ĐỐI CHỨNG ĐỎ: giải payload ZIP-dự-đoán như ZIP
 *       trơn ⇒ lệch; đọc kênh thứ tư của file số lớp DƯƠNG làm trong suốt ⇒ khoét lỗ.
 *   C · ÁNH XẠ — cây/thứ tự, HỘP từng lớp đúng tới 1e-6 px (có máy đo sức: dịch 1 px phải bị bắt), thuộc tính,
 *       mọi mã báo cáo, clipping hợp lệ/không hợp lệ, mặt nạ → `LayerMask`, đếm lớp/thư mục/bỏ.
 *   D · CHỮ — mọi câu báo cáo/lỗi/UI có bản VI.
 *   E · BỘ GHI ĐỘC LẬP — `sips` chuyển PNG → PSD: lớp + ảnh ghép đúng điểm ảnh; kênh lớp ImageIO ghi hỏng (hàng một
 *       màu) được BÁO chứ không vỡ cả file (bỏ qua khối khi máy không có `sips`).
 *   F · STORE — `openProject` mở canvas đúng khổ, doc đủ lớp + thư mục; hộp báo cáo giữ báo cáo.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

import { moMoiTruong } from '../cut/dom-that';

moMoiTruong();

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
};

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function soSai(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Math.max(a.length, b.length);
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n += 1;
  return n;
}

/** Điểm tô kiểu `dung` của bộ vẽ giả: đa giác (chỉ điểm neo — gate chỉ dùng đường gãy), luật chẵn-lẻ ở tâm điểm ảnh. */
function toDaGiac(v: import('../../src/lib/psd/docPsd').MatNaVector, hop: import('../../src/lib/psd/docPsd').HopPsd): Uint8Array {
  const out = new Uint8Array(hop.w * hop.h);
  for (let y = 0; y < hop.h; y++) {
    for (let x = 0; x < hop.w; x++) {
      const px = hop.x + x + 0.5;
      const py = hop.y + y + 0.5;
      let trong = false;
      for (const d of v.duong) {
        const n = d.nut.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const a = d.nut[i].neo;
          const b = d.nut[j].neo;
          if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) trong = !trong;
        }
      }
      out[y * hop.w + x] = trong ? 255 : 0;
    }
  }
  return out;
}

/** PNG RGBA tối giản (IHDR · IDAT · IEND) — chỉ để đưa cho `sips`. */
function pngRgba(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const crcBang = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array): number => {
    let c = 0xffffffff;
    for (const x of b) c = crcBang[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const khoi = (loai: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = loai.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const tho = new Uint8Array(h * (1 + w * 4));
  for (let y = 0; y < h; y++) tho.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (1 + w * 4) + 1);
  const phan = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), khoi('IHDR', ihdr), khoi('IDAT', new Uint8Array(deflateSync(tho))), khoi('IEND', new Uint8Array(0))];
  const tong = new Uint8Array(phan.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of phan) {
    tong.set(p, o);
    o += p.length;
  }
  return tong;
}

export async function main(): Promise<void> {
  const D = await import('../../src/lib/design');
  const R = await import('../../src/lib/psd/docPsd');
  const S = await import('../../src/lib/psd/psdSangDesign');
  const G = await import('../../src/tukiem/psdGhi');
  const { hienThat } = await import('../../src/lib/designCay');
  type TaiLieuGhi = import('../../src/tukiem/psdGhi').TaiLieuGhi;
  type LopGhi = import('../../src/tukiem/psdGhi').LopGhi;

  /* ── A · IDENTITY ─────────────────────────────────────────────────────────────────────────── */
  console.log('A · IDENTITY');
  const dungSan: import('../../src/lib/design').DesignLayer[] = [
    D.makeText('Chữ'),
    D.makeShape('rectangle'),
    D.makeEmoji('🌸'),
    D.makeImage('data:image/png;base64,AA', 1.5),
    D.makeLogo('data:image/png;base64,AA', 1, 1000, 1000),
    D.makePaint('Vẽ'),
  ];
  check('A1 lớp dựng sẵn KHÔNG mang `catTheoHinh` (ảnh cũ vẫn cắt theo hộp)', dungSan.every((l) => !('catTheoHinh' in l)));
  const docCu = D.migrateDoc({ layers: dungSan });
  check('A2 migrate doc cũ lần hai trả NGUYÊN tham chiếu (không re-render oan)', D.migrateDoc(docCu) === docCu);
  const coCo = { ...D.makeImage('data:image/png;base64,AA', 1), catTheoHinh: true };
  const quaJson = D.migrateLayer(JSON.parse(JSON.stringify(coCo)) as import('../../src/lib/design').DesignLayer) as import('../../src/lib/design').ImageLayer;
  check('A3 cờ `catTheoHinh` sống qua JSON (file dự án/phiên) + migrate', quaJson.catTheoHinh === true);

  /* ── B · BỘ ĐỌC ───────────────────────────────────────────────────────────────────────────── */
  console.log('B · BỘ ĐỌC');
  const W = 96;
  const H = 64;
  for (const cheDo of ['rgb', 'xam'] as const) {
    for (const nen of [0, 1, 2, 3] as const) {
      const src = G.doc(41, 29, nen + 1);
      const hop = { x: -7, y: 45, w: 41, h: 29 }; // tràn trái + tràn dưới khung
      const mnXam = new Uint8Array(20 * 10).map((_, i) => (i * 37) & 0xff);
      const b = await G.ghiPsd({
        rong: W,
        cao: H,
        cheDo,
        lop: [{ ten: 'Lớp', hop, rgba: src, nen, matNa: { hop: { x: 3, y: 50, w: 20, h: 10 }, xam: mnXam, macDinh: 255 } }],
      });
      const t = R.docPsd(b);
      const bg = t.lop[0];
      const ra = await R.giaiDiemAnh(t, bg);
      let ky = src;
      if (cheDo === 'xam') {
        ky = new Uint8ClampedArray(src);
        for (let i = 0; i < ky.length; i += 4) ky[i + 1] = ky[i + 2] = ky[i];
      }
      check(
        `B1 ${cheDo} · nén ${nen} · điểm ảnh trùng từng byte (lớp tràn khung)`,
        ra !== null && soSai(ra, ky) === 0 && bg.hop.x === -7 && bg.hop.y === 45,
        `${b.length} byte`,
      );
      const mn = await R.giaiMatNa(t, bg);
      check(`B2 ${cheDo} · nén ${nen} · mặt nạ trùng từng byte + màu nền`, mn !== null && soSai(mn, mnXam) === 0 && bg.matNa?.macDinh === 255);
    }
  }
  {
    /* ĐỐI CHỨNG ĐỎ: payload nén 3 mà giải như nén 2 (bỏ bước cộng dự đoán) ⇒ phải lệch. */
    const src = G.doc(41, 29, 4);
    const t = R.docPsd(await G.ghiPsd({ rong: W, cao: H, lop: [{ ten: 'x', hop: { x: 0, y: 0, w: 41, h: 29 }, rgba: src, nen: 3 }] }));
    const k = t.lop[0]._kenh.find((c) => c.id === 0)!;
    const tho = t._bytes.subarray(k.batDau + 2, k.batDau + k.dai);
    const sai = await R.giaiKenh(2, tho, 41, 29);
    const dung = await R.giaiKenh(3, tho, 41, 29);
    const kenhR = new Uint8Array(41 * 29).map((_, i) => src[4 * i]);
    check('B3 ĐỐI CHỨNG ĐỎ — ZIP dự đoán giải như ZIP trơn ⇒ lệch; giải đúng ⇒ 0', soSai(sai, kenhR) > 500 && soSai(dung, kenhR) === 0, `lệch ${soSai(sai, kenhR)} byte`);
  }

  {
    const lop: LopGhi[] = [
      { ten: 'Nền', hop: { x: 0, y: 0, w: W, h: H }, rgba: G.dac(W, H, 250, 245, 240), khongAlpha: true },
      { ten: 'Café à la crème', chiPascal: true, hop: { x: 2, y: 2, w: 4, h: 4 }, rgba: G.dac(4, 4, 1, 2, 3) },
      { ten: 'Tiêu đề cô dâu', hop: { x: 10, y: 10, w: 30, h: 8 }, rgba: G.doc(30, 8, 2), them: [['TySh', G.khoiTySh('Lan & Nam\r25.09.2026')]] },
      {
        ten: 'Khung ảnh',
        hop: { x: 40, y: 10, w: 20, h: 20 },
        rgba: G.dac(20, 20, 200, 30, 30),
        doMo: 128,
        doDac: 64,
        hoa: 'mul ',
        hien: false,
        them: [
          ['lfx2', G.khoiLfx2([['DrSh', true], ['FrFX', false], ['IrGl', true]])],
          ['lspf', G.khoiLspf(false, true, true)],
        ],
      },
      { ten: 'Hiệu ứng tắt tổng', hop: { x: 0, y: 0, w: 2, h: 2 }, rgba: G.dac(2, 2, 9, 9, 9), them: [['lfx2', G.khoiLfx2([['DrSh', true]], false)], ['lspf', G.khoiLspf(true, false, false)]] },
      { ten: 'Ảnh cắt', hop: { x: 41, y: 11, w: 30, h: 30 }, rgba: G.dac(30, 30, 0, 0, 255), cat: true },
      {
        ten: 'Thư mục ngoài',
        doMo: 204,
        nhom: {
          dong: true,
          con: [
            { ten: 'Con 1', hop: { x: 5, y: 40, w: 10, h: 10 }, rgba: G.dac(10, 10, 0, 255, 0) },
            { ten: 'Thư mục trong', hien: false, nhom: { con: [{ ten: 'Cháu', hop: { x: 20, y: 40, w: 6, h: 6 }, rgba: G.dac(6, 6, 9, 9, 9) }] } },
          ],
        },
      },
      {
        ten: 'Hình sao',
        hop: { x: 60, y: 30, w: 30, h: 30 },
        rgba: G.dac(30, 30, 1, 1, 1),
        them: [
          ['SoCo', G.khoiSoCo(12, 200, 99)],
          ['vmsk', G.khoiVmsk([{ diem: [{ x: 60, y: 30 }, { x: 90, y: 30 }, { x: 90, y: 60 }, { x: 60, y: 60 }] }], W, H)],
          ['vstk', G.khoiVstk(true)],
        ],
      },
    ];
    const b = await G.ghiPsd({ rong: W, cao: H, lop, icc: 'Adobe RGB (1998)', dpi: 300 });
    const t = R.docPsd(b);
    const theoTen = (ten: string) => t.lop.find((x) => x.ten === ten && !x.laDauDong)!;
    check('B4 khổ + dpi + tên hồ sơ ICC', t.rong === W && t.cao === H && t.dpi === 300 && t.icc === 'Adobe RGB (1998)', `${t.icc} · ${t.dpi} dpi`);
    check('B5 tên Unicode (`luni`) + tên Pascal Mac Roman', !!theoTen('Tiêu đề cô dâu') && !!theoTen('Café à la crème'));
    const chu = theoTen('Tiêu đề cô dâu');
    check('B6 lớp chữ: loại `chu`, nội dung đổi \\r → \\n', chu.loai === 'chu' && chu.chu === 'Lan & Nam\n25.09.2026', JSON.stringify(chu.chu));
    const kh = theoTen('Khung ảnh');
    check('B7 hiệu ứng: CHỈ kể cái đang bật (DrSh, IrGl — không FrFX)', kh.hieuUng.join(',') === 'DrSh,IrGl', kh.hieuUng.join(','));
    check('B8 công tắc tổng hiệu ứng TẮT ⇒ không kể hiệu ứng nào', theoTen('Hiệu ứng tắt tổng').hieuUng.length === 0);
    check(
      'B9 độ mờ · Fill · hoà trộn · ẩn · khoá vị trí/điểm ảnh · khoá tất cả',
      kh.doMo === 128 && kh.doDac === 64 && kh.hoa === 'mul ' && !kh.hien && kh.khoa.viTri && kh.khoa.diemAnh && !kh.khoa.tatCa && theoTen('Hiệu ứng tắt tổng').khoa.tatCa,
    );
    check('B10 cờ cắt theo lớp dưới', theoTen('Ảnh cắt').cat && !kh.cat);
    const cay = S.dungCayPsd(t.lop);
    const ngoai = cay.find((n) => n.loai === 'nhom');
    const trong = ngoai && ngoai.loai === 'nhom' ? ngoai.tam.con.find((n) => n.loai === 'nhom') : undefined;
    check(
      'B11 thư mục lồng: cây dựng lại đúng cha/con, cờ đóng, mắt, hoà `pass`',
      !!ngoai && ngoai.loai === 'nhom' && ngoai.tam.bg?.ten === 'Thư mục ngoài' && ngoai.tam.bg.nhomDong && ngoai.tam.bg.hoa === 'pass' &&
        !!trong && trong.loai === 'nhom' && trong.tam.bg?.ten === 'Thư mục trong' && !trong.tam.bg.hien && trong.tam.con.length === 1,
    );
    const sao = theoTen('Hình sao');
    const nut = sao.matNaVector?.duong[0]?.nut ?? [];
    const dungNut = nut.length === 4 && Math.abs(nut[1].neo.x - 90) < 1e-4 && Math.abs(nut[2].neo.y - 60) < 1e-4;
    check('B12 lớp tô màu + đường vector: màu, loại `vector`, điểm neo px khung (sai < 1e-4)', sao.loai === 'vector' && sao.mauTo?.join(',') === '12,200,99' && dungNut && sao.vienVector === true);
    check('B13 bản ghi lớp theo ĐÚNG thứ tự file (dưới → trên, gồm dấu đóng thư mục)', t.lop.map((x) => x.stt).every((s, i) => s === i) && t.lop.filter((x) => x.laDauDong).length === 2);
  }

  {
    /* Ảnh ghép: file phẳng (không vùng lớp) có kênh thứ tư = trong suốt; matte trắng gỡ về màu thẳng. */
    const w = 16;
    const h = 8;
    const g = new Uint8ClampedArray(w * h * 4);
    const ky = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const a = (i * 17) % 256;
      const r = 200;
      const gg = 40;
      const bb = 90;
      ky.set([r, gg, bb, a], 4 * i);
      // Photoshop ghi ảnh ghép đã trộn với trắng: c' = c·a + 255·(1−a)
      g.set([Math.round((r * a) / 255 + 255 * (1 - a / 255)), Math.round((gg * a) / 255 + 255 * (1 - a / 255)), Math.round((bb * a) / 255 + 255 * (1 - a / 255)), a], 4 * i);
    }
    for (const nenGhep of [0, 1] as const) {
      const t = R.docPsd(await G.ghiPsd({ rong: w, cao: h, phang: true, ghep: g, nenGhep }));
      const ra = (await R.giaiAnhGhep(t))!;
      let maxD = 0;
      for (let i = 0; i < w * h; i++) {
        const a = ky[4 * i + 3];
        if (a < 16) continue; // alpha quá nhỏ: màu thẳng không khôi phục được (lượng tử 1/255 phóng 255/a lần)
        for (let c = 0; c < 3; c++) maxD = Math.max(maxD, Math.abs(ra[4 * i + c] - ky[4 * i + c]));
        maxD = Math.max(maxD, Math.abs(ra[4 * i + 3] - a));
      }
      check(`B14 ảnh ghép file phẳng · nén ${nenGhep} · gỡ matte trắng (alpha ≥ 16: lệch ≤ 8)`, !t.coVungLop && maxD <= 8, `max ${maxD}`);
    }
    /* Luật số lớp: ÂM ⇒ kênh thứ tư là trong suốt; DƯƠNG ⇒ kênh lưu vùng chọn, KHÔNG được khoét lỗ. */
    const lop1: LopGhi[] = [{ ten: 'Nền', hop: { x: 0, y: 0, w, h }, rgba: G.dac(w, h, 10, 20, 30) }];
    const am = R.docPsd(await G.ghiPsd({ rong: w, cao: h, lop: lop1, ghep: g }));
    const duong = R.docPsd(await G.ghiPsd({ rong: w, cao: h, lop: lop1, ghep: g, soLopDuong: true }));
    const gAm = (await R.giaiAnhGhep(am))!;
    const gDuong = (await R.giaiAnhGhep(duong))!;
    let lo = 0;
    for (let i = 0; i < w * h; i++) if (gDuong[4 * i + 3] !== 255) lo += 1;
    let loAm = 0;
    for (let i = 0; i < w * h; i++) if (gAm[4 * i + 3] !== 255) loAm += 1;
    check('B15 số lớp DƯƠNG ⇒ kênh thứ tư KHÔNG là trong suốt (0 điểm bị khoét) · ÂM ⇒ là trong suốt', lo === 0 && loAm > 100, `âm: ${loAm} điểm trong suốt`);
  }

  {
    const loi = async (o: TaiLieuGhi, ma: string, ten: string): Promise<void> => {
      let bat = '';
      try {
        R.docPsd(await G.ghiPsd(o));
      } catch (e) {
        bat = e instanceof R.LoiPsd ? e.ma : `KHÁC:${String(e)}`;
      }
      check(`B16 mã lỗi «${ma}» — ${ten}`, bat === ma, bat || 'không ném');
    };
    let bat = '';
    try {
      R.docPsd(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
    } catch (e) {
      bat = e instanceof R.LoiPsd ? e.ma : 'KHÁC';
    }
    check('B16 mã lỗi «khongPhaiPsd» — PNG đổi đuôi', bat === 'khongPhaiPsd');
    await loi({ rong: 8, cao: 8, version: 2 }, 'psb', 'Large Document');
    await loi({ rong: 8, cao: 8, cheDoSo: 4 }, 'cheDo', 'CMYK');
    await loi({ rong: 8, cao: 8, doSau: 16 }, 'doSau', '16-bit');
    await loi({ rong: 40_000, cao: 1, phang: true }, 'quaLon', 'cạnh 40 000 px');
  }

  {
    /* FUZZ: file cụt ở MỌI vị trí (bước 7) + 800 lần lật byte ngẫu nhiên — chỉ được ném `LoiPsd`, không treo. */
    const goc = await G.ghiPsd({
      rong: 32,
      cao: 24,
      icc: 'sRGB IEC61966-2.1',
      lop: [
        { ten: 'a', hop: { x: 1, y: 1, w: 20, h: 12 }, rgba: G.doc(20, 12, 5), matNa: { hop: { x: 0, y: 0, w: 8, h: 8 }, xam: new Uint8Array(64).fill(128) } },
        { ten: 'b', nhom: { con: [{ ten: 'c', hop: { x: 3, y: 3, w: 9, h: 9 }, rgba: G.doc(9, 9, 6), nen: 2, them: [['TySh', G.khoiTySh('x')]] }] } },
      ],
    });
    let khac = 0;
    let lanChay = 0;
    const thu = async (b: Uint8Array): Promise<void> => {
      lanChay += 1;
      try {
        const t = R.docPsd(b);
        for (const l of t.lop) {
          await R.giaiDiemAnh(t, l);
          await R.giaiMatNa(t, l);
        }
        await R.giaiAnhGhep(t);
      } catch (e) {
        if (!(e instanceof R.LoiPsd)) {
          khac += 1;
          if (khac <= 3) console.log('    ném lạ:', String(e).slice(0, 160));
        }
      }
    };
    const t0 = performance.now();
    for (let n = 1; n < goc.length; n += 7) await thu(goc.subarray(0, n));
    const r = rng(36);
    for (let k = 0; k < 800; k++) {
      const b = goc.slice();
      for (let j = 0; j < 3; j++) b[Math.floor(r() * b.length)] = Math.floor(r() * 256);
      await thu(b);
    }
    check('B17 FUZZ — file cụt/lật byte chỉ ném `LoiPsd` (không RangeError/TypeError, không treo)', khac === 0 && lanChay > 1000, `${lanChay} file · ${Math.round(performance.now() - t0)} ms · ném lạ ${khac}`);
  }

  {
    const r = rng(7);
    let sai = 0;
    for (let k = 0; k < 3000; k++) {
      const n = 1 + Math.floor(r() * 300);
      const hang = new Uint8Array(n);
      let i = 0;
      while (i < n) {
        const dai = 1 + Math.floor(r() * 140);
        const lap = r() < 0.5;
        const v = Math.floor(r() * 256);
        for (let j = 0; j < dai && i < n; j++, i++) hang[i] = lap ? v : Math.floor(r() * 256);
      }
      const p = G.packBits(hang);
      const dem = new Uint16Array([p.length]);
      const ra = R.giaiRle(p, n, 1, dem, 0);
      if (soSai(ra, hang)) sai += 1;
    }
    check('B18 PackBits: 3 000 hàng ngẫu nhiên (đoạn lặp/chép dài tới 140) giải trùng từng byte', sai === 0, `sai ${sai}`);
  }

  /* ── C · ÁNH XẠ ───────────────────────────────────────────────────────────────────────────── */
  console.log('C · ÁNH XẠ');
  const ghiAnh: Array<{ w: number; h: number; rgba: Uint8ClampedArray }> = [];
  const ghiMatNa: Array<{ w: number; h: number; phu: Uint8Array }> = [];
  const boVeGia: import('../../src/lib/psd/psdSangDesign').BoVePsd = {
    anh: async (rgba, w, h) => {
      ghiAnh.push({ w, h, rgba: rgba.slice() });
      return `data:gia/anh-${ghiAnh.length - 1}`;
    },
    matNa: async (phu, w, h) => {
      ghiMatNa.push({ w, h, phu: phu.slice() });
      return `data:gia/matna-${ghiMatNa.length - 1}`;
    },
    duong: toDaGiac,
  };
  const W2 = 120;
  const H2 = 80;
  const mauLop: LopGhi[] = [
    { ten: 'Nền giấy', hop: { x: 0, y: 0, w: W2, h: H2 }, rgba: G.dac(W2, H2, 250, 248, 240), khongAlpha: true },
    { ten: 'Khung tròn', hop: { x: 10, y: 10, w: 40, h: 30 }, rgba: G.doc(40, 30, 1), doMo: 191 },
    { ten: 'Ảnh cưới', hop: { x: 5, y: 5, w: 50, h: 40 }, rgba: G.dac(50, 40, 90, 60, 30), cat: true },
    { ten: 'Chữ tên', hop: { x: 60, y: 8, w: 40, h: 12 }, rgba: G.doc(40, 12, 3), them: [['TySh', G.khoiTySh('Lan ♥ Nam')], ['lfx2', G.khoiLfx2([['DrSh', true], ['FrFX', true]])]] },
    { ten: 'Chỉnh Levels', them: [['levl', new Uint8Array(4)]] },
    { ten: 'Linear Dodge', hop: { x: 60, y: 30, w: 10, h: 10 }, rgba: G.dac(10, 10, 255, 255, 0), hoa: 'lddg' },
    { ten: 'Smart', hop: { x: 72, y: 30, w: 10, h: 10 }, rgba: G.dac(10, 10, 0, 255, 255), them: [['SoLd', new Uint8Array(8)]] },
    { ten: 'Rỗng' },
    {
      ten: 'Nhóm hoa',
      doMo: 153,
      nhom: {
        con: [
          { ten: 'Cắt đáy thư mục', hop: { x: 84, y: 30, w: 8, h: 8 }, rgba: G.dac(8, 8, 1, 1, 1), cat: true },
          { ten: 'Hoa 1', hop: { x: 94, y: 30, w: 12, h: 12 }, rgba: G.dac(12, 12, 255, 0, 128), matNa: { hop: { x: 94, y: 30, w: 6, h: 12 }, xam: new Uint8Array(72).fill(255), macDinh: 0 } },
          { ten: 'Thư mục con', hoa: 'norm', nhom: { dong: true, con: [{ ten: 'Hoa 2', hop: { x: 100, y: 50, w: 9, h: 9 }, rgba: G.doc(9, 9, 8), doDac: 102 }] } },
          { ten: 'Cắt vào thư mục', hop: { x: 100, y: 50, w: 9, h: 9 }, rgba: G.dac(9, 9, 5, 5, 5), cat: true },
        ],
      },
    },
    { ten: 'Tô màu đặc', them: [['SoCo', G.khoiSoCo(240, 230, 250)]], doMo: 51 },
    { ten: 'Hình vector', hop: { x: 0, y: 60, w: 20, h: 20 }, rgba: G.dac(20, 20, 0, 0, 0), them: [['SoCo', G.khoiSoCo(10, 20, 30)], ['vmsk', G.khoiVmsk([{ diem: [{ x: 2, y: 62 }, { x: 18, y: 62 }, { x: 10, y: 78 }] }], W2, H2)], ['vstk', G.khoiVstk(true)]] },
    { ten: 'Mặt nạ vector', hop: { x: 30, y: 50, w: 20, h: 20 }, rgba: G.dac(20, 20, 50, 50, 200), them: [['vmsk', G.khoiVmsk([{ diem: [{ x: 30, y: 50 }, { x: 40, y: 50 }, { x: 40, y: 70 }, { x: 30, y: 70 }] }], W2, H2)]] },
    {
      ten: 'Thư mục nhân',
      hoa: 'mul ',
      matNa: { hop: { x: 0, y: 0, w: 4, h: 4 }, xam: new Uint8Array(16).fill(255) },
      nhom: { con: [{ ten: 'Trong nhân', hop: { x: 50, y: 60, w: 6, h: 6 }, rgba: G.dac(6, 6, 7, 7, 7) }] },
    },
    { ten: 'Tô gradient', hop: { x: 60, y: 60, w: 10, h: 10 }, rgba: G.doc(10, 10, 9), them: [['GdFl', new Uint8Array(8)]] },
    { ten: 'Tô gradient rỗng', them: [['GdFl', new Uint8Array(8)]] },
    { ten: 'Chữ không đọc', hop: { x: 72, y: 60, w: 8, h: 8 }, rgba: G.dac(8, 8, 3, 3, 3), them: [['TySh', new Uint8Array(40)]] },
    { ten: 'Lớp hỏng', hop: { x: 82, y: 60, w: 8, h: 8 }, rgba: G.doc(8, 8, 11) },
  ];
  const byteMau = await G.ghiPsd({ rong: W2, cao: H2, lop: mauLop, icc: 'Adobe RGB (1998)' });
  {
    /* «Lớp hỏng»: lật header PackBits hàng đầu kênh R thành «chép 128 byte» — tràn hàng 8 px ⇒ `LoiPsd` lúc giải. */
    const t0 = R.docPsd(byteMau);
    const k = t0.lop.find((x) => x.ten === 'Lớp hỏng')!._kenh.find((c) => c.id === 0)!;
    byteMau[k.batDau + 2 + 8 * 2] = 0x7f;
  }
  const tMau = R.docPsd(byteMau);
  const kq = await S.psdSangDesign(tMau, boVeGia, { tenFile: 'mau-album.psd' });
  const { doc, baoCao, spec } = kq;
  const L = (ten: string) => doc.layers.find((l) => l.name === ten) as import('../../src/lib/design').ImageLayer | undefined;
  /** Mọi mã báo cáo gate đã làm hiện ra (mọi lượt chuyển) — D2 đòi đủ. */
  const maDaThay = new Set<string>(baoCao.muc.map((m) => m.ma));
  const bao = (ten: string) => baoCao.muc.filter((m) => m.lop === ten).map((m) => m.ma);
  check('C1 canvas đúng khổ PSD, nền trong suốt', spec.w === W2 && spec.h === H2 && spec.background.type === 'transparent');
  const tenTheoThuTu = doc.layers.map((l) => l.name);
  const kyVong = ['Nền giấy', 'Khung tròn', 'Ảnh cưới', 'Chữ tên', 'Linear Dodge', 'Smart', 'Cắt đáy thư mục', 'Hoa 1', 'Hoa 2', 'Cắt vào thư mục', 'Tô màu đặc', 'Hình vector', 'Mặt nạ vector', 'Trong nhân', 'Tô gradient', 'Chữ không đọc'];
  check('C2 thứ tự lớp dưới → trên đúng file (lớp chỉnh + lớp rỗng bị bỏ)', tenTheoThuTu.join('|') === kyVong.join('|'), tenTheoThuTu.join(' · '));
  const nhomHoa = doc.groups?.find((g) => g.name === 'Nhóm hoa');
  const nhomCon = doc.groups?.find((g) => g.name === 'Thư mục con');
  check(
    'C3 thư mục lồng: cha/con, cờ đóng, lớp nằm đúng thư mục',
    !!nhomHoa && !!nhomCon && nhomCon.parentId === nhomHoa.id && nhomCon.collapsed && !nhomHoa.collapsed && L('Hoa 1')?.groupId === nhomHoa.id && L('Hoa 2')?.groupId === nhomCon.id && !L('Nền giấy')?.groupId,
  );
  /* HỘP: mọi lớp ảnh phủ ĐÚNG hộp điểm ảnh trong file (tâm + cạnh), không phải xấp xỉ. */
  const hopKyVong = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const b of tMau.lop) if (b.coDiemAnh) hopKyVong.set(b.ten, b.hop);
  hopKyVong.set('Tô màu đặc', { x: 0, y: 0, w: W2, h: H2 });
  hopKyVong.set('Hình vector', { x: 2, y: 62, w: 16, h: 16 });
  const lechHop = (l: import('../../src/lib/design').ImageLayer, k: { x: number; y: number; w: number; h: number }, KW = W2, KH = H2): number => {
    const box = D.layerBoxPx(l, KW, KH);
    const a = D.ANCHORS[l.anchor];
    const cx = (a.ax + l.dx) * KW;
    const cy = (a.ay + l.dy) * KH;
    return Math.max(Math.abs(box.w - k.w), Math.abs(box.h - k.h), Math.abs(cx - (k.x + k.w / 2)), Math.abs(cy - (k.y + k.h / 2)));
  };
  let lechMax = 0;
  let soHop = 0;
  for (const l of doc.layers) {
    const k = hopKyVong.get(l.name);
    if (!k || l.kind !== 'image') continue;
    soHop += 1;
    const d = lechHop(l, k);
    if (d >= 1e-6) console.log(`    lệch hộp «${l.name}»: ${d} · hộp ${JSON.stringify(D.layerBoxPx(l, W2, H2))} · kỳ vọng ${JSON.stringify(k)}`);
    lechMax = Math.max(lechMax, d);
  }
  check('C4 HỘP từng lớp (tâm + cạnh) trùng hộp điểm ảnh trong PSD', soHop === doc.layers.length && lechMax < 1e-6, `${soHop} lớp · lệch max ${lechMax.toExponential(1)} px`);
  {
    const l = L('Khung tròn')!;
    const dich = { ...l, dx: l.dx + 1 / W2 };
    check('C4b máy đo SỨC: dời 1 px phải bị bắt (lệch = 1)', Math.abs(lechHop(dich, hopKyVong.get('Khung tròn')!) - 1) < 1e-9);
  }
  check(
    'C5 lớp ảnh: bo góc 0, cắt theo hình, không bóng, điểm ảnh của lớp giữ nguyên',
    doc.layers.every((l) => l.kind === 'image' && l.radius === 0 && l.catTheoHinh === true && !l.fx.shadow.on) && soSai(ghiAnh[1].rgba, G.doc(40, 30, 1)) === 0,
  );
  check('C6 clipping hợp lệ (nền = lớp ngay dưới cùng thư mục) ⇒ `clipped`, không báo', L('Ảnh cưới')?.clipped === true && bao('Ảnh cưới').length === 0);
  check('C6b nền cắt độ mờ 75% ⇒ báo `catDoMo` trên NỀN (một lần)', bao('Khung tròn').filter((m) => m === 'catDoMo').length === 1 && baoCao.muc.some((m) => m.ma === 'catDoMo' && m.ts?.pt === 75));
  check('C7 clipping vào nền là THƯ MỤC ⇒ bỏ cắt + báo `cat`', L('Cắt vào thư mục')?.clipped === false && bao('Cắt vào thư mục').includes('cat'));
  check('C8 lớp cắt đứng ĐÁY thư mục (Photoshop vẽ như thường) ⇒ bỏ cờ, KHÔNG báo mất', L('Cắt đáy thư mục')?.clipped === false && !bao('Cắt đáy thư mục').includes('cat'));
  check(
    'C9 độ mờ thư mục nhân vào lớp con (0,6 × 1) + báo `doMoNhom`; Fill → `fillOpacity`',
    Math.abs((L('Hoa 1')?.opacity ?? 0) - 0.6) < 1e-9 && bao('Nhóm hoa').includes('doMoNhom') && Math.abs((L('Hoa 2')?.fillOpacity ?? 0) - 0.4) < 1e-9,
  );
  check('C10 chữ ⇒ điểm ảnh + báo `chu` kèm NỘI DUNG; hiệu ứng ⇒ báo tên Photoshop', bao('Chữ tên').includes('chu') && baoCao.muc.some((m) => m.ts?.chu === 'Lan ♥ Nam') && baoCao.muc.some((m) => m.ma === 'hieuUng' && m.ds?.join() === 'Drop Shadow,Stroke'));
  check('C11 lớp chỉnh ⇒ bỏ + báo `chinh` (Levels)', bao('Chỉnh Levels').includes('chinh') && baoCao.muc.some((m) => m.ma === 'chinh' && m.ts?.kieu === 'Levels'));
  check('C12 hoà trộn chưa có ⇒ Normal + báo tên Photoshop «Linear Dodge (Add)»', L('Linear Dodge')?.blend === 'normal' && baoCao.muc.some((m) => m.ma === 'hoa' && m.ts?.ten === 'Linear Dodge (Add)'));
  check('C13 smart object ⇒ báo `thongminh`; lớp rỗng ⇒ báo `rong` + đếm bỏ', bao('Smart').includes('thongminh') && bao('Rỗng').includes('rong'));
  {
    const m = L('Hoa 1')?.mask;
    const phu = m?.anh ? ghiMatNa[Number(m.anh.split('-').pop())] : undefined;
    // hộp lớp 12×12 từ (94,30); mặt nạ 6×12 trắng từ (94,30), ngoài = 0 ⇒ nửa trái hiện, nửa phải ẩn
    const dung = !!phu && phu.w === 12 && phu.h === 12 && phu.phu[0] === 255 && phu.phu[5] === 255 && phu.phu[6] === 0 && phu.phu[11] === 0;
    check('C14 mặt nạ điểm ảnh ⇒ `LayerMask` nền raster phủ đúng hộp lớp (trong/ngoài hộp mặt nạ)', !!m && m.on && m.nen === 'an' && !m.dao && m.net.length === 0 && dung);
  }
  {
    const to = L('Tô màu đặc')!;
    const anh = ghiAnh[Number(to.src.split('-').pop())];
    check('C15 lớp tô màu đặc không đường ⇒ phủ CẢ khung đúng màu, độ mờ giữ, báo `toMau`', anh.w === W2 && anh.h === H2 && anh.rgba[0] === 240 && anh.rgba[2] === 250 && anh.rgba[3] === 255 && Math.abs(to.opacity - 0.2) < 1e-9 && bao('Tô màu đặc').includes('toMau'));
    const vec = L('Hình vector')!;
    const av = ghiAnh[Number(vec.src.split('-').pop())];
    // tam giác (2,62)-(18,62)-(10,78) trong hộp 16×16: hàng đầu gần như kín, đỉnh dưới hẹp
    const hang = (y: number) => { let n = 0; for (let x = 0; x < av.w; x++) if (av.rgba[(y * av.w + x) * 4 + 3] === 255) n += 1; return n; };
    check('C16 hình vector ⇒ vẽ lại từ MÀU + ĐƯỜNG (không tin điểm ảnh lưu kèm) + báo `vector`', av.w === 16 && av.rgba[0] === 10 && hang(0) >= 14 && hang(15) <= 2 && bao('Hình vector').includes('vector'), `hàng 0: ${hang(0)} · hàng 15: ${hang(15)}`);
    const mv = L('Mặt nạ vector')?.mask;
    const pv = mv?.anh ? ghiMatNa[Number(mv.anh.split('-').pop())] : undefined;
    let hien = 0;
    if (pv) for (const v of pv.phu) if (v === 255) hien += 1;
    check('C17 mặt nạ vector của lớp điểm ảnh ⇒ mặt nạ điểm ảnh đúng nửa hộp + báo `matNaVector`', !!pv && hien === 10 * 20 && bao('Mặt nạ vector').includes('matNaVector'), `${hien} px hiện`);
  }
  check('C18 hồ sơ màu không phải sRGB ⇒ ghi chú `icc` cấp tài liệu', baoCao.muc.some((m) => m.stt === -1 && m.ma === 'icc' && m.ts?.ten === 'Adobe RGB (1998)'));
  check(
    'C18b thư mục hoà Multiply + mặt nạ ⇒ báo `hoaNhom` + `matNaNhom`, lớp con vẫn vào',
    bao('Thư mục nhân').includes('hoaNhom') && bao('Thư mục nhân').includes('matNaNhom') && !!L('Trong nhân'),
  );
  check(
    'C18c tô gradient có điểm ảnh ⇒ `toAnh`; không điểm ảnh ⇒ bỏ + `toBo`; chữ không đọc được nội dung ⇒ `chuKhongDoc`; viền vector ⇒ `vienVector`',
    bao('Tô gradient').includes('toAnh') && bao('Tô gradient rỗng').includes('toBo') && !L('Tô gradient rỗng') && bao('Chữ không đọc').includes('chuKhongDoc') && bao('Hình vector').includes('vienVector'),
  );
  check('C18d kênh HỎNG của một lớp ⇒ chỉ bỏ lớp ấy + báo `hongLop`, cả mẫu vẫn mở', !L('Lớp hỏng') && bao('Lớp hỏng').includes('hongLop') && doc.layers.length === kyVong.length);
  const khongDuong = await S.psdSangDesign(tMau, { anh: boVeGia.anh, matNa: boVeGia.matNa }, { tenFile: 'mau-album.psd' });
  const baoKD = (ten: string) => khongDuong.baoCao.muc.filter((m) => m.lop === ten).map((m) => m.ma);
  check(
    'C18e bộ vẽ không tô được đường ⇒ mặt nạ vector bỏ + `matNaVectorBo`; hình vector dùng điểm ảnh lưu kèm',
    baoKD('Mặt nạ vector').includes('matNaVectorBo') && baoKD('Hình vector').includes('vector') && !!khongDuong.doc.layers.find((l) => l.name === 'Hình vector'),
  );
  for (const m of khongDuong.baoCao.muc) maDaThay.add(m.ma);
  check(
    'C19 đếm: lớp vào tài liệu · thư mục · bỏ',
    baoCao.soLop === doc.layers.length && baoCao.soNhom === 3 && baoCao.soBo === 4 && (doc.groups?.length ?? 0) === 3,
    `${baoCao.soLop} lớp · ${baoCao.soNhom} thư mục · bỏ ${baoCao.soBo}`,
  );
  {
    const an = R.docPsd(await G.ghiPsd({ rong: 20, cao: 20, lop: [{ ten: 'Thư mục tắt', hien: false, nhom: { con: [{ ten: 'Con', hop: { x: 0, y: 0, w: 5, h: 5 }, rgba: G.dac(5, 5, 1, 1, 1) }] } }, { ten: 'Khoá hết', hop: { x: 0, y: 0, w: 5, h: 5 }, rgba: G.dac(5, 5, 1, 1, 1), them: [['lspf', G.khoiLspf(true, false, false)]] }] }));
    const k2 = await S.psdSangDesign(an, boVeGia, { tenFile: 'x.psd' });
    const con = k2.doc.layers.find((l) => l.name === 'Con')!;
    check('C20 thư mục tắt mắt ⇒ `visible:false` trên thư mục, lớp con giữ mắt riêng, không vẽ (hienThat)', k2.doc.groups?.[0].visible === false && con.visible && !hienThat(k2.doc, con) && k2.doc.layers.find((l) => l.name === 'Khoá hết')?.locked === true);
  }
  {
    const phang = R.docPsd(await G.ghiPsd({ rong: 10, cao: 6, phang: true, ghep: G.dac(10, 6, 5, 6, 7) }));
    const k3 = await S.psdSangDesign(phang, boVeGia, { tenFile: 'phang.psd' });
    for (const m of k3.baoCao.muc) maDaThay.add(m.ma);
    check('C21 file phẳng ⇒ MỘT lớp phủ cả khung tên theo file + ghi chú `phang`', k3.doc.layers.length === 1 && k3.doc.layers[0].name === 'phang' && k3.baoCao.muc.some((m) => m.ma === 'phang') && lechHop(k3.doc.layers[0] as import('../../src/lib/design').ImageLayer, { x: 0, y: 0, w: 10, h: 6 }, 10, 6) < 1e-9);
    const rong = R.docPsd(await G.ghiPsd({ rong: 10, cao: 6, lop: [{ ten: 'Chỉ chỉnh', them: [['curv', new Uint8Array(4)]] }] }));
    const k4 = await S.psdSangDesign(rong, boVeGia, { tenFile: 'rong.psd' });
    for (const m of k4.baoCao.muc) maDaThay.add(m.ma);
    check('C22 không lớp nào vào được ⇒ báo `trong`', k4.doc.layers.length === 0 && k4.baoCao.muc.some((m) => m.ma === 'trong'));
  }

  /* ── D · CHỮ ──────────────────────────────────────────────────────────────────────────────── */
  console.log('D · CHỮ');
  {
    const SRC = resolve(process.cwd(), 'src', 'lib');
    const khoa = new Set<string>();
    for (const f of readdirSync(SRC).filter((x) => /^i18n(\.[a-z-]+)?\.ts$/.test(x))) {
      const s = readFileSync(join(SRC, f), 'utf8');
      for (const m of s.matchAll(/^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([A-Za-z_][\w]*)):/gm)) khoa.add((m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"));
    }
    const { cauLoiPsd } = await import('../../src/lib/psd/nhapPsd');
    const cauLoi = (['khongPhaiPsd', 'psb', 'cheDo', 'doSau', 'nen', 'quaLon', 'hong'] as const).map((m) => cauLoiPsd(new R.LoiPsd(m), 'a').cau);
    cauLoi.push(cauLoiPsd(new Error('x'), 'a').cau);
    const can = [...Object.values(S.CAU_BAO_CAO), ...cauLoi];
    const thieu = can.filter((c) => !khoa.has(c));
    const maBaoCao = Object.keys(S.CAU_BAO_CAO);
    check(`D1 mọi câu báo cáo (${maBaoCao.length}) + câu lỗi (8) có bản VI`, thieu.length === 0 && can.length === maBaoCao.length + 8, thieu.slice(0, 3).join(' | '));
    const chuaThay = maBaoCao.filter((m) => !maDaThay.has(m));
    check('D2 độ phủ của chính gate: MỌI mã báo cáo đều được một ca làm hiện ra', chuaThay.length === 0, `${maBaoCao.length - chuaThay.length}/${maBaoCao.length}${chuaThay.length ? ` · thiếu ${chuaThay.join(', ')}` : ''}`);
  }

  /* ── E · BỘ GHI ĐỘC LẬP (sips) ────────────────────────────────────────────────────────────── */
  console.log('E · BỘ GHI ĐỘC LẬP');
  {
    let coSips = true;
    try {
      execFileSync('sips', ['--help'], { stdio: 'ignore' });
    } catch {
      coSips = false;
    }
    if (!coSips) {
      console.log('  · bỏ qua: máy không có `sips` (không phải macOS)');
    } else {
      const thuMuc = mkdtempSync(join(tmpdir(), 'sky-psd-'));
      try {
        const w = 37;
        const h = 21;
        /** `hangHang`: mọi kênh đổi theo x ở mọi hàng (không hàng nào nén còn 2 byte). */
        const tao = (hangHang: boolean): Uint8ClampedArray => {
          const src = new Uint8ClampedArray(w * h * 4);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const g = hangHang ? (x * 3 + y * 11) & 255 : (y * 11) & 255;
              src.set([(x * 7 + y) & 255, g, ((x + y) * 5) & 255, x < 5 ? 0 : 255], (y * w + x) * 4);
            }
          }
          return src;
        };
        const quaSips = (ten: string, src: Uint8ClampedArray) => {
          writeFileSync(join(thuMuc, `${ten}.png`), pngRgba(src, w, h));
          execFileSync('sips', ['-s', 'format', 'psd', join(thuMuc, `${ten}.png`), '--out', join(thuMuc, `${ten}.psd`)], { stdio: 'ignore' });
          return R.docPsd(new Uint8Array(readFileSync(join(thuMuc, `${ten}.psd`))));
        };
        const lech = (ra: Uint8ClampedArray, src: Uint8ClampedArray, hop: { x: number; y: number; w: number; h: number }): number => {
          let sai = 0;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const lx = x - hop.x;
              const ly = y - hop.y;
              const j = (ly * hop.w + lx) * 4;
              const a = lx >= 0 && ly >= 0 && lx < hop.w && ly < hop.h ? ra[j + 3] : 0;
              if (Math.abs(a - src[i + 3]) > 1) sai += 1;
              else if (src[i + 3] === 255 && [0, 1, 2].some((c) => Math.abs(ra[j + c] - src[i + c]) > 1)) sai += 1;
            }
          }
          return sai;
        };
        /* BẪY ĐO 24/09: ImageIO (macOS 27) ghi HỎNG hàng ĐẦU của mọi kênh LỚP sau kênh màu đầu tiên — hàng ấy mang
           đuôi hàng cuối của kênh trước (bộ đệm PackBits không xoá); ẢNH GHÉP cùng file thì lành. Nên ở đây ảnh ghép
           là phép so ĐÚNG TỪNG ĐIỂM với bộ ghi độc lập, còn lớp thì phép so là «báo hỏng, không vỡ cả file». Bằng
           chứng bộ đọc lớp đúng với file của PHOTOSHOP nằm ở bàn đo 226 PSD thật (0 kênh lỗi, 217/219 file dựng
           lại khớp ảnh ghép Photoshop). */
        for (const [ten, hangHang] of [['a', true], ['b', false]] as const) {
          const src = tao(hangHang);
          const t = quaSips(ten, src);
          const g = await R.giaiAnhGhep(t);
          const saiG = g ? lech(g, src, { x: 0, y: 0, w, h }) : -1;
          check(`E1 ${hangHang ? 'ảnh đổi theo x' : 'hàng một màu'} · PSD do ImageIO ghi: ẢNH GHÉP đúng từng điểm (±1)`, saiG === 0, `lệch ${saiG}`);
          const kq = await S.psdSangDesign(t, boVeGia, { tenFile: `${ten}.psd` });
          const hong = kq.baoCao.muc.some((m) => m.ma === 'hongLop');
          const l = t.lop.find((x) => x.coDiemAnh);
          let dung = false;
          if (!hong && l) {
            const r = await R.giaiDiemAnh(t, l);
            dung = !!r && lech(r, src, l.hop) === 0;
          }
          check(`E2 ${hangHang ? 'ảnh đổi theo x' : 'hàng một màu'} · lớp ImageIO: hoặc đọc ĐÚNG, hoặc báo \`hongLop\` — không vỡ cả file`, hong || dung, hong ? 'kênh lớp hỏng ⇒ được báo' : 'lớp đọc đúng');
        }
      } finally {
        rmSync(thuMuc, { recursive: true, force: true });
      }
    }
  }

  /* ── F · STORE ────────────────────────────────────────────────────────────────────────────── */
  console.log('F · STORE');
  {
    const { useStore } = await import('../../src/store/useStore');
    const { useDesignStore } = await import('../../src/store/useDesignStore');
    const { useNhapPsd } = await import('../../src/lib/psd/nhapPsd');
    useStore.getState().openProject(spec, doc);
    const id = useStore.getState().photoId;
    const dsDoc = id ? useDesignStore.getState().docs[id] : undefined;
    check(
      'F1 `openProject` (cửa của file dự án) mở canvas mới đúng khổ, tab Thiết kế, doc đủ lớp + thư mục',
      !!id && id.startsWith('canvas:') && useStore.getState().section === 'design' && dsDoc?.layers.length === doc.layers.length && dsDoc?.groups?.length === 3,
      `${id} · ${useStore.getState().section} · ${dsDoc?.layers.length}/${doc.layers.length} lớp · ${dsDoc?.groups?.length} thư mục`,
    );
    useNhapPsd.getState().datBaoCao(baoCao);
    check('F2 store hộp báo cáo giữ báo cáo tới khi đóng', useNhapPsd.getState().baoCao === baoCao);
    useNhapPsd.getState().datBaoCao(null);

    const { droppedPaths, importDropped, isPsdFile } = await import('../../src/lib/pick');
    const dir = tmpdir();
    const pAlbum = join(dir, 'album.PSD');
    const pHiddenAlbum = join(dir, '._album.psd');
    const pJpg = join(dir, 'a.jpg');
    const pTpl = join(dir, 'template.psd');
    const pHiddenTpl = join(dir, '._hidden.psd');
    check(
      'F3a `isPsdFile` nhận .psd/.psb và bỏ file ẩn ._*',
      isPsdFile(pAlbum) && isPsdFile('big.psb') && !isPsdFile(pHiddenAlbum) && !isPsdFile('a.jpg'),
    );
    const dropRes = await droppedPaths([pJpg, pTpl, pHiddenTpl]);
    check(
      'F3b `droppedPaths` tách riêng file .psd sang `psds`, không đưa vào `paths` và bỏ file ẩn',
      dropRes.paths.length === 1 && dropRes.paths[0] === pJpg && dropRes.psds?.length === 1 && dropRes.psds[0] === pTpl,
      JSON.stringify(dropRes),
    );
    const psdFile = new File([new Uint8Array([0x38, 0x42, 0x50, 0x53])], 'drop-web.psd', { type: 'image/vnd.adobe.photoshop' });
    const webDrop = await importDropped([psdFile]);
    check(
      'F3c `importDropped` (bản web) giữ nguyên File .psd vào `psds` thay vì cố đẩy qua /import',
      webDrop.paths.length === 0 && webDrop.projects.length === 0 && webDrop.psds?.length === 1 && webDrop.psds[0] === psdFile,
    );

    const bFx = await G.ghiPsd({
      rong: 200,
      cao: 100,
      gocSang: 90,
      lop: [
        {
          ten: 'Đủ 6 hiệu ứng',
          hop: { x: 20, y: 10, w: 60, h: 40 },
          rgba: G.dac(60, 40, 200, 120, 40),
          them: [
            [
              'lfx2',
              G.khoiLfx2ChiTiet([
                { khoa: 'DrSh', mau: [17, 34, 51], opct: 60, dungGocChung: true, goc: 120, khoangCach: 10, blur: 14 },
                { khoa: 'OrGl', mau: [255, 238, 136], opct: 80, blur: 18 },
                { khoa: 'FrFX', mau: [255, 255, 255], opct: 100, size: 6, viTri: 'InsF', kieuTo: 'SClr' },
                { khoa: 'IrSh', mau: [0, 0, 0], opct: 50, goc: 180, khoangCach: 8, blur: 10 },
                { khoa: 'SoFi', mau: [255, 51, 102], opct: 40 },
                { khoa: 'ebbl', blur: 10, goc: 135, srgR: 60 },
              ]),
            ],
          ],
        },
        {
          ten: 'Hỗn hợp + chưa hỗ trợ',
          hop: { x: 10, y: 10, w: 40, h: 30 },
          rgba: G.dac(40, 30, 80, 90, 100),
          them: [
            [
              'lfx2',
              G.khoiLfx2ChiTiet([
                { khoa: 'DrSh', mau: [0, 0, 0], opct: 50, goc: 120, khoangCach: 5, blur: 8 },
                { khoa: 'FrFX', mau: [255, 0, 0], opct: 100, size: 4, kieuTo: 'GrFl' },
                { khoa: 'IrGl', mau: [255, 255, 255], opct: 70, blur: 12 },
              ]),
            ],
          ],
        },
        {
          ten: 'Nhóm mang bóng',
          them: [['lfx2', G.khoiLfx2ChiTiet([{ khoa: 'DrSh', mau: [0, 0, 0], opct: 75, goc: 120, khoangCach: 6, blur: 10 }])]],
          nhom: {
            con: [{ ten: 'Con trong nhóm', hop: { x: 0, y: 0, w: 20, h: 20 }, rgba: G.dac(20, 20, 10, 20, 30) }],
          },
        },
      ],
    });
    const tFx = R.docPsd(bFx);
    const kqFx = await S.psdSangDesign(tFx, boVeGia, { tenFile: 'fx-live.psd' });
    const l6 = kqFx.doc.layers.find((x) => x.name === 'Đủ 6 hiệu ứng');
    const lMix = kqFx.doc.layers.find((x) => x.name === 'Hỗn hợp + chưa hỗ trợ');
    check(
      'F4a giữ sống Drop Shadow (dùng Global Light 90°) + Outer Glow từ `lfx2` vào `layer.fx`',
      !!l6 &&
        l6.fx.shadow.on &&
        l6.fx.shadow.color === '#112233' &&
        l6.fx.shadow.dx === 0 &&
        l6.fx.shadow.dy === 10 &&
        l6.fx.shadow.blur === 14 &&
        Math.abs(l6.fx.shadow.opacity - 0.6) < 1e-3 &&
        l6.fx.glow?.on === true &&
        l6.fx.glow.color === '#ffee88' &&
        l6.fx.glow.blur === 18 &&
        Math.abs(l6.fx.glow.opacity - 0.8) < 1e-3,
      JSON.stringify({ shadow: l6?.fx.shadow, glow: l6?.fx.glow }),
    );
    check(
      'F4b giữ sống Stroke (inside) + Inner Shadow + Color Overlay + Bevel từ `lfx2` vào `layer.fx`',
      !!l6 &&
        l6.fx.alphaStroke?.on === true &&
        l6.fx.alphaStroke.color === '#ffffff' &&
        l6.fx.alphaStroke.width === 6 &&
        l6.fx.alphaStroke.pos === 'inside' &&
        l6.fx.innerShadow?.on === true &&
        l6.fx.innerShadow.dx === 8 &&
        l6.fx.innerShadow.dy === 0 &&
        l6.fx.innerShadow.blur === 10 &&
        l6.fx.overlay?.on === true &&
        l6.fx.overlay.color === '#ff3366' &&
        Math.abs(l6.fx.overlay.opacity - 0.4) < 1e-3 &&
        l6.fx.bevel?.on === true &&
        l6.fx.bevel.size === 10 &&
        l6.fx.bevel.angle === 135 &&
        Math.abs(l6.fx.bevel.depth - 0.6) < 1e-3,
      JSON.stringify({ st: l6?.fx.alphaStroke, is: l6?.fx.innerShadow, ov: l6?.fx.overlay, bv: l6?.fx.bevel }),
    );
    const bao6 = kqFx.baoCao.muc.filter((m) => m.lop === 'Đủ 6 hiệu ứng' && m.ma === 'hieuUng');
    const baoMix = kqFx.baoCao.muc.find((m) => m.lop === 'Hỗn hợp + chưa hỗ trợ' && m.ma === 'hieuUng');
    const baoNhom = kqFx.baoCao.muc.find((m) => m.lop === 'Nhóm mang bóng' && m.ma === 'hieuUng');
    check(
      'F4c lớp chuyển đủ 6 hiệu ứng không bị báo bỏ; lớp hỗn hợp chỉ báo bỏ Gradient Stroke + Inner Glow; thư mục vẫn báo bỏ Drop Shadow',
      bao6.length === 0 &&
        lMix?.fx.shadow.on === true &&
        lMix?.fx.alphaStroke === undefined &&
        baoMix?.ds?.join(',') === 'Inner Glow,Stroke' &&
        baoNhom?.ds?.join(',') === 'Drop Shadow',
      JSON.stringify({ bao6, baoMix: baoMix?.ds, baoNhom: baoNhom?.ds }),
    );
  }

  console.log(`\n${failures.length ? '✗' : '✓'} check:design:psd — ${passed} phép xanh, ${failures.length} đỏ`);
  if (failures.length) {
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exitCode = 1;
  }
}
