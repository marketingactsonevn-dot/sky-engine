/**
 * GATE «BẢNG LAYER CHUYÊN NGHIỆP» — LAYER-PRO (24/09/2026), phần LOGIC (không cần pixel).
 *
 *   node scripts/retouch/run-vite.mjs scripts/design/check-layer-pro.ts   (npm run check:design:layerpro)
 *
 * Phần PIXEL (độ đặc tách khỏi độ mờ, thư mục tắt mắt ⇒ file không có, chế độ hoà trộn mới, màn
 * hình = file) đo trong Chrome thật: `npm run check:design:layerpro:that` (`src/tukiem/layerPro.ts`).
 *
 * BỐN KHỐI:
 *   A · IDENTITY — doc đời trước (không lồng, nhóm phẳng ≥ 2, logo, chuỗi clipping) đi qua cây rồi
 *       trải phẳng ra ĐÚNG THAM CHIẾU doc cũ; `hienThat` ≡ `visible`; `thuTuVe` ≡ bản sao hành vi cũ;
 *       `moveSetOf` có/không đối số nhóm ra cùng một tập.
 *   B · BẤT BIẾN dưới phép đổi ngẫu nhiên (fuzz 3 000 bước, hạt cố định): cây con liền kề, không
 *       groupId mồ côi, không thư mục rỗng, không vòng cha-con, không mất/thừa layer, logo ở đuôi.
 *       ĐỐI CHỨNG ĐỎ: bản sao `nudgeLayer` PHẲNG trước LAYER-PRO chạy trên đúng ca mép nhóm và PHẢI
 *       làm máy canh bất biến kêu — không kêu thì máy canh mù, cả khối vô nghĩa.
 *   C · NGỮ NGHĨA từng phép (gom kiểu Photoshop, thả vào/ra thư mục, nhích vào/ra, lên đỉnh, mắt
 *       và khoá theo thư mục, gộp vector, thay bằng lớp gộp, hàng hiển thị + ô tìm không dấu).
 *       ĐỐI CHỨNG ĐỎ: `thuTuVe` bản cũ (chỉ đọc `visible` của layer) vẽ layer nằm trong thư mục tắt
 *       mắt — đúng lỗi phép C4 canh.
 *   D · STORE — các action mới đi đúng đường cây; `hasVisibleDesign` biết thư mục tắt mắt.
 *   E · GỘP XUỐNG AN TOÀN (R02/R03, 24/09) — `lyDoKhongGop` là MỘT quyết định cho nút, menu và cửa store:
 *       năm họ vỡ hình (bàn đo kiểm độc lập 24/09, 16 ca) bị từ chối, các ca giữ được hình thì cho;
 *       `mergeDown` gọi bằng mã trên cặp bị từ chối KHÔNG đổi doc (đối chứng dương: cặp hợp lệ thì đổi);
 *       gộp vector không nuốt mặt nạ lớp; `srcToPath` qua ba vòng lưu→mở với đúng công thức `convertFileSrc`
 *       của Tauri 2 không mọc thêm dấu gạch (đối chứng đỏ: bản giải mã cũ mọc `//`, `///`).
 *       Phần PIXEL (giữ hình, lưu→mở lại, hoàn tác) ở `src/tukiem/layerProGop.ts` (P9/P10 của bàn Chrome).
 */
import { moMoiTruong } from '../cut/dom-that';
import { makeEmoji, makeLogo, makePaint, makeShape, makeText, moveSetOf, styleOf, applyStyle, fillOf, type DesignDoc, type DesignGroup, type DesignLayer, type PaintLayer } from '../../src/lib/design';
import {
  apCay,
  chuanHoa,
  chuanTim,
  dayCung,
  diChuyen,
  dungCay,
  dungHang,
  gomNhom,
  gopVeVector,
  hienThat,
  khoaCung,
  khoaDiemAnh,
  khoaTatCa,
  khoaViTri,
  lopDuoi,
  lopTrongNhom,
  lyDoKhongGop,
  nhanBanNhom,
  nhich,
  raNhom,
  thayBangLopGop,
  xoaNhom,
} from '../../src/lib/designCay';
import { thuTuVe } from '../../src/components/design/dongBo';

/* Khối D nạp store chính (qua `designRender`) — nó chạm `window` lúc import. Ba khối đầu thuần. */
moMoiTruong();

let passed = 0;
const failures: string[] = [];
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${ten}`);
  } else {
    failures.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.log(`  ✗ ${ten}${chiTiet ? `\n      ${chiTiet}` : ''}`);
  }
};

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   DỰNG DOC MẪU
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

function lop(ten: string, extra: Partial<DesignLayer> = {}): DesignLayer {
  const l = makeShape('rectangle');
  return { ...l, name: ten, ...extra } as DesignLayer;
}
function nhom(id: string, extra: Partial<DesignGroup> = {}): DesignGroup {
  return { id, name: id, collapsed: false, ...extra };
}

/** Doc đời trước: phẳng, một nhóm 3 layer liền kề, một chuỗi clip, hai logo ở đuôi. */
function docCu(): DesignDoc {
  const a = lop('a');
  const b = lop('b', { groupId: 'g1' });
  const c = lop('c', { groupId: 'g1', clipped: true });
  const d = lop('d', { groupId: 'g1' });
  const e = { ...makeText('Tiêu đề'), name: 'Tiêu đề' } as DesignLayer;
  const f = makeEmoji('🌸');
  const lg1 = makeLogo('blob:x', 1);
  const lg2 = { ...makeLogo('blob:y', 2), watermark: true } as DesignLayer;
  return { layers: [a, b, c, d, e, f, lg1, lg2], groups: [{ id: 'g1', name: '3 layers', collapsed: false }] };
}

/* ── Máy canh bất biến ─────────────────────────────────────────────────────────────────────── */
function batBien(doc: DesignDoc): string | null {
  const groups = doc.groups ?? [];
  const ids = new Set(groups.map((g) => g.id));
  if (ids.size !== groups.length) return 'id nhóm trùng';
  const cha = new Map(groups.map((g) => [g.id, g.parentId ?? null]));
  for (const g of groups) {
    if (g.parentId && !ids.has(g.parentId)) return `nhóm ${g.id} trỏ cha mồ côi ${g.parentId}`;
    const qua = new Set<string>([g.id]);
    for (let p = cha.get(g.id) ?? null; p; p = cha.get(p) ?? null) {
      if (qua.has(p)) return `vòng cha-con ở ${g.id}`;
      qua.add(p);
    }
  }
  // Logo ở đuôi.
  let thayLogo = false;
  for (const l of doc.layers) {
    if (l.kind === 'logo') thayLogo = true;
    else if (thayLogo) return `layer thường ${l.id} đứng SAU logo`;
  }
  const thuong = doc.layers.filter((l) => l.kind !== 'logo');
  for (const l of thuong) if (l.groupId && !ids.has(l.groupId)) return `layer ${l.name} mang groupId mồ côi ${l.groupId}`;
  // Chuỗi tổ tiên của từng layer.
  const toTien = (l: DesignLayer): string[] => {
    const out: string[] = [];
    for (let g = l.groupId ?? null; g; g = cha.get(g) ?? null) out.push(g);
    return out;
  };
  const dsToTien = thuong.map(toTien);
  for (const g of groups) {
    const vt: number[] = [];
    dsToTien.forEach((t, i) => {
      if (t.includes(g.id)) vt.push(i);
    });
    if (!vt.length) return `thư mục rỗng ${g.id}`;
    for (let i = 1; i < vt.length; i += 1) if (vt[i] !== vt[i - 1] + 1) return `thư mục ${g.id} bị CHẺ (vị trí ${vt.join(',')})`;
  }
  return null;
}

/* ── Bản sao HÀNH VI CŨ (đối chứng đỏ) ──────────────────────────────────────────────────────── */
/** `nudgeLayer` trước LAYER-PRO: hoán vị phẳng, nhảy qua logo. */
function nudgeCu(doc: DesignDoc, id: string, dir: 1 | -1): DesignDoc {
  const i = doc.layers.findIndex((l) => l.id === id);
  if (i < 0) return doc;
  let j = i + dir;
  while (j >= 0 && j < doc.layers.length && doc.layers[j].kind === 'logo') j += dir;
  if (j < 0 || j >= doc.layers.length) return doc;
  const layers = doc.layers.slice();
  [layers[i], layers[j]] = [layers[j], layers[i]];
  return { ...doc, layers };
}
/** `thuTuVe` trước LAYER-PRO — chép nguyên, chỉ đọc `visible` của chính layer. */
function thuTuVeCu(doc: DesignDoc) {
  const normal = doc.layers.filter((l) => l.kind !== 'logo');
  const logos = doc.layers.filter((l) => l.kind === 'logo');
  const groups: Array<{ base: DesignLayer | null; members: DesignLayer[] }> = [];
  for (const l of normal) {
    const last = groups[groups.length - 1];
    if (l.clipped && last && last.base) last.members.push(l);
    else if (l.clipped) groups.push({ base: null, members: [l] });
    else groups.push({ base: l, members: [] });
  }
  const out: Array<{ layer: DesignLayer; base: DesignLayer | null; anTheoNen: boolean }> = [];
  for (const g of groups) {
    if (!g.base) {
      for (const m of g.members) out.push({ layer: m, base: null, anTheoNen: false });
      continue;
    }
    out.push({ layer: g.base, base: null, anTheoNen: false });
    const nen = g.base.kind === 'paint' ? null : g.base;
    for (const m of g.members) out.push({ layer: m, base: nen, anTheoNen: !g.base.visible });
  }
  for (const l of logos) out.push({ layer: l, base: null, anTheoNen: false });
  return out;
}
/** «Layer này có được VẼ không» theo bản cũ của dongBo: `layer.visible && !anTheoNen`. */
const veCu = (doc: DesignDoc, id: string): boolean => {
  const m = thuTuVeCu(doc).find((x) => x.layer.id === id)!;
  return m.layer.visible && !m.anTheoNen;
};
const veMoi = (doc: DesignDoc, id: string): boolean => {
  const m = thuTuVe(doc).find((x) => x.layer.id === id)!;
  return hienThat(doc, m.layer) && !m.anTheoNen;
};

/* ── Sinh ngẫu nhiên có hạt ────────────────────────────────────────────────────────────────── */
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 0x100000000;
  };
}


export async function main(): Promise<void> {
  /* ════════════════════════════════════════════════════════════════════════════════════════
     A · IDENTITY
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nA · IDENTITY — doc đời trước đi qua cây không đổi một tham chiếu');
  {
    const d = docCu();
    check('A1 · apCay(dungCay(doc)) trả NGUYÊN tham chiếu doc (có nhóm phẳng + clip + logo)', apCay(d, dungCay(d)) === d);
    const khongNhom: DesignDoc = { layers: d.layers.map((l) => ({ ...l, groupId: undefined })) };
    check('A1b · doc KHÔNG có mục groups: vẫn nguyên tham chiếu, không đẻ `groups: []`', apCay(khongNhom, dungCay(khongNhom)) === khongNhom);
    check('A2 · chuanHoa(doc cũ) === doc', chuanHoa(d) === d);
    check('A3 · hienThat ≡ visible trên doc không thư mục tắt mắt', d.layers.every((l) => hienThat(d, l) === l.visible));
    const an = { ...d, layers: d.layers.map((l, i) => (i % 2 ? { ...l, visible: false } : l)) };
    check('A3b · … kể cả khi một nửa layer tắt mắt', an.layers.every((l) => hienThat(an, l) === l.visible));
    const moi = thuTuVe(d);
    const cu = thuTuVeCu(d);
    check(
      'A4 · thuTuVe ≡ bản sao hành vi cũ (cùng layer, cùng nền cắt, cùng cờ ẩn-theo-nền)',
      moi.length === cu.length && moi.every((m, i) => m.layer === cu[i].layer && m.base === cu[i].base && m.anTheoNen === cu[i].anTheoNen),
    );
    const seed = [d.layers[1].id];
    const a = [...moveSetOf(d.layers, seed)].sort().join();
    const b = [...moveSetOf(d.layers, seed, d.groups)].sort().join();
    check('A5 · moveSetOf có/không đối số nhóm cho CÙNG tập trên nhóm phẳng', a === b && a.split(',').length === 3, `${a} | ${b}`);
    const t = makeText('x');
    check('A6 · fillOf(layer đời cũ) = 1', fillOf(t) === 1 && fillOf({ ...t, fillOpacity: 0.4 }) === 0.4 && fillOf({ ...t, fillOpacity: 7 }) === 1);
    const st = styleOf(t);
    const cuStyle = { ...st };
    delete (cuStyle as { fillOpacity?: number }).fillOpacity;
    const dan = applyStyle({ ...t, fillOpacity: 0.3 }, cuStyle);
    check('A7 · dán style ĐỜI TRƯỚC (không có độ đặc) GIỮ độ đặc của layer đích', dan.fillOpacity === 0.3);
    const dan2 = applyStyle(t, { ...st, fillOpacity: 0.25 });
    check('A7b · dán style có độ đặc thì áp độ đặc', fillOf(dan2) === 0.25);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     B · BẤT BIẾN — đối chứng đỏ trước, rồi fuzz
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nB · BẤT BIẾN — cây con liền kề, không mồ côi, không rỗng, không vòng');
  {
    const d = docCu();
    const bMep = d.layers[1]; // 'b' — thành viên DƯỚI CÙNG của g1
    check('B0 · doc mẫu thoả bất biến', batBien(d) === null, batBien(d) ?? '');
    const hong = nudgeCu(d, bMep.id, -1);
    const loiCu = batBien(hong);
    check('B1 · ĐỐI CHỨNG ĐỎ: nudge PHẲNG cũ ở mép nhóm làm máy canh kêu «bị CHẺ»', loiCu !== null && loiCu.includes('CHẺ'), loiCu ?? 'máy canh im — MÙ');
    const lanh = nhich(d, bMep.id, -1);
    check('B2 · nhích trên cây cùng ca ấy: bất biến giữ nguyên', batBien(lanh) === null, batBien(lanh) ?? '');
    check('B2b · … và layer ra NGOÀI thư mục, đứng ngay dưới nó', (lanh.layers.find((l) => l.id === bMep.id)!.groupId ?? null) === null && lanh.layers[1].id === bMep.id);

    // Fuzz.
    const r = rng(20260924);
    let doc: DesignDoc = { layers: Array.from({ length: 12 }, (_, i) => lop(`L${i}`)) };
    let gid = 0;
    let loi: string | null = null;
    let buoc = 0;
    let soLop = doc.layers.length;
    /* Đo SỨC của chính phép thử: fuzz mà không bao giờ sinh thư mục lồng thì «xanh» chẳng chứng
       minh gì về cây — đếm số bước đang có thư mục lồng và mức lồng cao nhất đã gặp. */
    let maxLong = 0;
    let buocCoLong = 0;
    const bangId = () => new Set(doc.layers.map((l) => l.id));
    for (buoc = 0; buoc < 3000 && !loi; buoc += 1) {
      const thuong = doc.layers.filter((l) => l.kind !== 'logo');
      const groups = doc.groups ?? [];
      const bat = (n: number) => Math.floor(r() * n);
      const layerNgauNhien = () => thuong[bat(thuong.length)];
      const op = bat(9);
      const truoc = bangId();
      let ky = 0; // số layer kỳ vọng thay đổi
      if (op === 0 && thuong.length) {
        const chon = thuong.filter(() => r() < 0.3).map((l) => l.id);
        const kq = gomNhom(doc, chon.length ? chon : [layerNgauNhien().id], `G${(gid += 1)}`);
        if (kq) doc = kq.doc;
      } else if (op === 1 && groups.length) {
        doc = raNhom(doc, groups[bat(groups.length)].id);
      } else if (op === 2 && thuong.length > 1) {
        const muc = layerNgauNhien();
        const keoNhom = groups.length && r() < 0.4 ? [groups[bat(groups.length)].id] : [];
        const keoLop = keoNhom.length ? [] : [layerNgauNhien().id];
        const dichLaNhom = groups.length && r() < 0.4;
        const dich = dichLaNhom
          ? { loai: 'nhom' as const, id: groups[bat(groups.length)].id, viTri: (['tren', 'duoi', 'vao'] as const)[bat(3)] }
          : { loai: 'lop' as const, id: muc.id, viTri: (['tren', 'duoi'] as const)[bat(2)] };
        doc = diChuyen(doc, { lop: keoLop, nhom: keoNhom }, dich);
      } else if (op === 3 && thuong.length) {
        doc = nhich(doc, layerNgauNhien().id, r() < 0.5 ? 1 : -1);
      } else if (op === 4 && thuong.length) {
        doc = dayCung(doc, layerNgauNhien().id, r() < 0.5 ? 1 : -1);
      } else if (op === 5 && groups.length && soLop < 40) {
        const kq = nhanBanNhom(doc, groups[bat(groups.length)].id, ' copy');
        if (kq) {
          ky = kq.doc.layers.length - doc.layers.length;
          doc = kq.doc;
        }
      } else if (op === 6 && groups.length && soLop > 6) {
        const kq = xoaNhom(doc, groups[bat(groups.length)].id);
        ky = -kq.daXoa.length;
        doc = kq.doc;
      } else if (op === 7 && thuong.length > 6) {
        const di = layerNgauNhien().id;
        doc = chuanHoa({ ...doc, layers: doc.layers.filter((l) => l.id !== di) });
        ky = -1;
      } else if (op === 8 && soLop < 40) {
        doc = { ...doc, layers: [...doc.layers, lop(`N${buoc}`)] };
        ky = 1;
      }
      loi = batBien(doc);
      const sau = bangId();
      if (!loi && sau.size !== truoc.size + ky) loi = `bước ${buoc} op ${op}: số layer ${truoc.size} → ${sau.size}, kỳ vọng ${ky >= 0 ? '+' : ''}${ky}`;
      if (!loi && ky <= 0) for (const id of sau) if (!truoc.has(id)) loi = `bước ${buoc}: đẻ id lạ ${id}`;
      if (!loi && apCay(doc, dungCay(doc)) !== doc) loi = `bước ${buoc}: doc sau phép chưa ở dạng chuẩn (apCay∘dungCay ≠ id)`;
      soLop = sau.size;
      const long = (doc.groups ?? []).filter((g) => g.parentId).length;
      if (long > maxLong) maxLong = long;
      if (long > 0) buocCoLong += 1;
    }
    check(
      `B3 · fuzz ${buoc} bước (9 phép, hạt cố định) giữ bất biến — ${buocCoLong} bước có thư mục lồng, tối đa ${maxLong} thư mục lồng cùng lúc`,
      loi === null && buocCoLong >= 300 && maxLong >= 2,
      loi ?? `sức phép thử yếu: ${buocCoLong} bước có lồng (cần ≥ 300), tối đa ${maxLong} (cần ≥ 2)`,
    );
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     C · NGỮ NGHĨA
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nC · NGỮ NGHĨA từng phép');
  {
    // Cây: root[a, P{b, S{c, d}, e}, f]
    const a = lop('a');
    const b = lop('b', { groupId: 'P' });
    const c = lop('c', { groupId: 'S' });
    const d = lop('d', { groupId: 'S' });
    const e = lop('e', { groupId: 'P' });
    const f = lop('f');
    const doc: DesignDoc = { layers: [a, b, c, d, e, f], groups: [nhom('P'), nhom('S', { parentId: 'P' })] };
    check('C0 · doc lồng mẫu thoả bất biến', batBien(doc) === null, batBien(doc) ?? '');

    // C1 gom: chọn c, d (cả S) + e ⇒ thư mục mới trong P chứa S nguyên khối + e.
    const g1 = gomNhom(doc, [c.id, d.id, e.id], 'N')!;
    const gN = g1.doc.groups!.find((g) => g.id === g1.gid)!;
    const S1 = g1.doc.groups!.find((g) => g.id === 'S')!;
    check('C1 · gom lồng: thư mục mới nằm trong thư mục chung sâu nhất (P)', gN.parentId === 'P');
    check('C1b · thư mục con chọn trọn (S) vào NGUYÊN KHỐI', S1.parentId === g1.gid && g1.doc.layers.find((l) => l.id === c.id)!.groupId === 'S');
    check('C1c · layer chọn lẻ (e) vào thẳng thư mục mới; z-order giữ nguyên', g1.doc.layers.find((l) => l.id === e.id)!.groupId === g1.gid && g1.doc.layers.map((l) => l.name).join('') === 'abcdef');
    // chọn b + c (c lẻ trong S) ⇒ c rút khỏi S, S còn d.
    const g2 = gomNhom(doc, [b.id, c.id], 'M')!;
    check('C1d · layer chọn lẻ trong thư mục con được RÚT ra, thư mục con giữ phần còn lại', g2.doc.layers.find((l) => l.id === c.id)!.groupId === g2.gid && g2.doc.layers.find((l) => l.id === d.id)!.groupId === 'S' && batBien(g2.doc) === null);
    const g3 = gomNhom(doc, [f.id], 'Một')!;
    check('C1e · gom MỘT layer được (thư mục một layer là thư mục thật, như Photoshop)', !!g3 && g3.doc.layers.find((l) => l.id === f.id)!.groupId === g3.gid);

    // C2 thả.
    const vao = diChuyen(doc, { lop: [a.id], nhom: [] }, { loai: 'nhom', id: 'S', viTri: 'vao' });
    check('C2 · thả VÀO thư mục ⇒ lên ĐỈNH thư mục đó', vao.layers.find((l) => l.id === a.id)!.groupId === 'S' && vao.layers.map((l) => l.name).join('') === 'bcdaef');
    const ra = diChuyen(doc, { lop: [c.id], nhom: [] }, { loai: 'lop', id: f.id, viTri: 'tren' });
    check('C2b · thả TRÊN một layer gốc ⇒ ra khỏi thư mục, đứng trên nó', (ra.layers.find((l) => l.id === c.id)!.groupId ?? null) === null && ra.layers[ra.layers.length - 1].id === c.id);
    check('C2c · kéo thư mục vào CHÍNH cây con của nó ⇒ không đổi gì (nguyên tham chiếu)', diChuyen(doc, { lop: [], nhom: ['P'] }, { loai: 'nhom', id: 'S', viTri: 'vao' }) === doc);
    const nguyenKhoi = diChuyen(doc, { lop: [], nhom: ['S'] }, { loai: 'lop', id: a.id, viTri: 'duoi' });
    check('C2d · kéo thư mục ra gốc: đi NGUYÊN KHỐI, giữ thứ tự bên trong', nguyenKhoi.layers.map((l) => l.name).join('') === 'cdabef' && (nguyenKhoi.groups!.find((g) => g.id === 'S')!.parentId ?? null) === null);

    // C3 nhích.
    const len = nhich(doc, a.id, 1);
    check('C3 · ⌘] cạnh một thư mục ⇒ chui VÀO đáy thư mục', len.layers.find((l) => l.id === a.id)!.groupId === 'P' && len.layers.map((l) => l.name).join('') === 'abcdef');
    const raNgoai = nhich(doc, e.id, 1);
    check('C3b · ⌘] ở đỉnh thư mục ⇒ ra NGOÀI, đứng ngay trên thư mục', (raNgoai.layers.find((l) => l.id === e.id)!.groupId ?? null) === null);
    const vaoS = nhich(doc, b.id, 1);
    check('C3c · ⌘] ngay dưới thư mục con ⇒ vào thư mục con', vaoS.layers.find((l) => l.id === b.id)!.groupId === 'S');
    const dinh = dayCung(doc, c.id, 1);
    check('C3d · ⌘⇧] lên ĐỈNH trong thư mục đang chứa (không ra ngoài)', dinh.layers.find((l) => l.id === c.id)!.groupId === 'S' && dinh.layers.map((l) => l.name).join('') === 'abdcef');

    // C4 mắt thư mục.
    const tat: DesignDoc = { ...doc, groups: [nhom('P', { visible: false }), nhom('S', { parentId: 'P' })] };
    check('C4 · thư mục cha tắt mắt ⇒ layer cháu KHÔNG hiện thật', !hienThat(tat, c) && !hienThat(tat, b) && hienThat(tat, a));
    check('C4b · ĐỐI CHỨNG ĐỎ: thuTuVe bản cũ VẪN vẽ layer trong thư mục tắt mắt', veCu(tat, c.id) === true);
    check('C4c · thuTuVe + hienThat (đường của dongBo) KHÔNG vẽ nó', veMoi(tat, c.id) === false && veMoi(tat, a.id) === true);
    const clipTat: DesignDoc = {
      layers: [lop('n', { groupId: 'P' }), lop('m', { clipped: true })],
      groups: [nhom('P', { visible: false })],
    };
    check('C4d · nền cắt nằm trong thư mục tắt mắt ⇒ cả chuỗi cắt ẩn', thuTuVe(clipTat)[1].anTheoNen === true);

    // C5 khoá.
    const kh: DesignDoc = { ...doc, groups: [nhom('P', { locked: true }), nhom('S', { parentId: 'P' })] };
    check('C5 · thư mục khoá ⇒ cháu khoá tất cả/vị trí/điểm ảnh/cứng', khoaTatCa(kh, c) && khoaViTri(kh, c) && khoaDiemAnh(kh, c) && khoaCung(kh, c) && !khoaTatCa(kh, a));
    const lp = { ...a, lockPos: true } as DesignLayer;
    const lx = { ...a, lockPx: true } as DesignLayer;
    const la = { ...a, locked: true } as DesignLayer;
    check('C5b · khoá VỊ TRÍ: không dời (kể cả kéo theo), nội dung vẫn sửa được', khoaViTri(doc, lp) && khoaCung(doc, lp) && !khoaDiemAnh(doc, lp) && !khoaTatCa(doc, lp));
    check('C5c · khoá ĐIỂM ẢNH: nội dung khoá, vẫn dời được', khoaDiemAnh(doc, lx) && !khoaViTri(doc, lx) && !khoaCung(doc, lx));
    check('C5d · ổ khoá cũ (tất cả): nghĩa cũ — không cầm trực tiếp, nhưng KHÔNG khoá cứng (vẫn đi theo nền cắt)', khoaViTri(doc, la) && khoaDiemAnh(doc, la) && !khoaCung(doc, la));
    const ms = moveSetOf(doc.layers, [c.id], doc.groups);
    check('C5e · moveSetOf lồng: cầm layer trong S kéo theo CẢ S (không kéo P)', ms.has(d.id) && !ms.has(b.id));
    const ms2 = moveSetOf(doc.layers, [b.id], doc.groups);
    check('C5f · cầm layer trực tiếp trong P kéo theo cả cây con của P', ms2.has(c.id) && ms2.has(d.id) && ms2.has(e.id) && !ms2.has(a.id));

    // C6 gộp vector.
    const p1 = { ...makePaint('P1'), strokes: [{ mode: 'paint', pts: [0, 0, 1, 1], r: 0.01, color: '#fff', opacity: 1, soft: 0, tip: 'round' }] } as PaintLayer;
    const p2 = { ...makePaint('P2'), strokes: [{ mode: 'paint', pts: [0.5, 0.5], r: 0.02, color: '#000', opacity: 1, soft: 0, tip: 'round' }] } as PaintLayer;
    const v = gopVeVector(p2, p1);
    check('C6 · gộp hai lớp vẽ trơn = nối nét, dưới trước trên sau', !!v && v.id === p1.id && v.strokes.length === 2 && v.strokes[1] === p2.strokes[0]);
    check('C6b · lớp trên có nét TẨY ⇒ không gộp vector (tẩy sẽ khoét cả lớp dưới)', gopVeVector({ ...p2, strokes: [{ ...p2.strokes[0], mode: 'erase' }] }, p1) === null);
    check('C6c · độ mờ/độ đặc/hoà trộn/hiệu ứng khác trơn ⇒ không gộp vector', gopVeVector({ ...p2, opacity: 0.5 }, p1) === null && gopVeVector({ ...p2, fillOpacity: 0.5 }, p1) === null && gopVeVector(p2, { ...p1, blend: 'multiply' }) === null);
    check('C6d · không phải hai lớp vẽ ⇒ null', gopVeVector(a, p1) === null);

    // C7 thay bằng lớp gộp + lớp dưới.
    check('C7 · lopDuoi = anh em ngay dưới trong CÙNG thư mục; dưới là thư mục ⇒ null', lopDuoi(doc, d.id)?.id === c.id && lopDuoi(doc, e.id) === null && lopDuoi(doc, c.id) === null);
    const gop = { ...lop('gop'), id: 'gop1' } as DesignLayer;
    const sauGop = thayBangLopGop(doc, d.id, c.id, gop);
    check('C7b · lớp gộp đứng đúng chỗ lớp dưới, cùng thư mục; lớp trên đi', sauGop.layers.map((l) => l.name).join('') === 'abgopef' && sauGop.layers.find((l) => l.id === 'gop1')!.groupId === 'S' && batBien(sauGop) === null);

    // C8 hàng hiển thị.
    const hang = dungHang(doc);
    check('C8 · hàng trên→dưới, thụt theo độ sâu', hang.map((h) => (h.t === 'lop' ? h.layer.name : `[${h.id}]`) + h.sau).join(' ') === 'f0 [P]0 e1 [S]1 d2 c2 b1 a0');
    const dong: DesignDoc = { ...doc, groups: [nhom('P'), nhom('S', { parentId: 'P', collapsed: true })] };
    check('C8b · thư mục ĐÓNG ẩn hàng con (đóng ≠ ẩn trên ảnh)', dungHang(dong).every((h) => h.t !== 'lop' || h.layer.groupId !== 'S') && hienThat(dong, c));
    const tim = dungHang({ ...doc, layers: [...doc.layers, { ...makeText('Tiêu đề'), name: 'Tiêu đề chính' } as DesignLayer] }, 'tieu de');
    check('C8c · ô tìm không dấu: «tieu de» ra «Tiêu đề chính»', tim.length === 1 && tim[0].t === 'lop' && tim[0].layer.name === 'Tiêu đề chính');
    const timNhom = dungHang(dong, 'S');
    check('C8d · tìm trúng tên THƯ MỤC ⇒ bày đủ cây con (kể cả khi thư mục đang đóng) + tổ tiên', timNhom.map((h) => (h.t === 'lop' ? h.layer.name : h.id)).join('') === 'PSdc');
    check('C8e · chuanTim bỏ dấu + đ', chuanTim('  Đường Viền ') === 'duong vien');

    // C9 rã / nhân bản / xoá.
    const r1 = raNhom(doc, 'S');
    check('C9 · rã S ⇒ c, d lên P tại chỗ', r1.layers.map((l) => l.name).join('') === 'abcdef' && r1.layers.find((l) => l.id === c.id)!.groupId === 'P' && !r1.groups!.some((g) => g.id === 'S'));
    const nb = nhanBanNhom(doc, 'S', ' copy')!;
    check('C9b · nhân bản thư mục: sao sâu, id mới, chèn ngay TRÊN bản gốc, cùng cha', nb.doc.layers.length === 8 && nb.doc.groups!.find((g) => g.id === nb.gid)!.parentId === 'P' && nb.doc.groups!.find((g) => g.id === nb.gid)!.name === 'S copy' && batBien(nb.doc) === null && lopTrongNhom(nb.doc, nb.gid).length === 2);
    const xo = xoaNhom(doc, 'P');
    check('C9c · xoá thư mục cùng nội dung (cả thư mục con)', xo.daXoa.length === 4 && xo.doc.layers.map((l) => l.name).join('') === 'af' && !(xo.doc.groups ?? []).length);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     D · STORE + ĐƯỜNG XUẤT
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nD · STORE — action mới đi đúng đường cây');
  {
    const { useDesignStore } = await import('../../src/store/useDesignStore');
    const { hasVisibleDesign } = await import('../../src/lib/designRender');
    const st = useDesignStore.getState;
    const d = docCu();
    st().setDoc('ph', d);
    const b = d.layers[1];
    st().nudgeLayer('ph', b.id, -1);
    check('D1 · nudgeLayer (⌘[) ở mép nhóm KHÔNG chẻ nhóm nữa', batBien(st().docs.ph) === null, batBien(st().docs.ph) ?? '');
    st().setDoc('ph', d);
    st().select(d.layers[0].id);
    st().toggleSelect(d.layers[4].id);
    const gid = st().groupSelected('ph', 'Nhóm 1');
    check('D2 · groupSelected trả id thư mục mới, tên do panel đặt', !!gid && st().docs.ph.groups!.some((g) => g.id === gid && g.name === 'Nhóm 1') && batBien(st().docs.ph) === null);
    st().setGroup('ph', gid!, { name: '   ', visible: false });
    const g = st().docs.ph.groups!.find((x) => x.id === gid)!;
    check('D3 · setGroup: tên rỗng giữ tên cũ; tắt mắt ghi đúng thư mục', g.name === 'Nhóm 1' && g.visible === false);
    const truoc = st().docs.ph;
    st().selectGroup('ph', gid!);
    check('D4 · selectGroup chọn trọn cây con', st().selectedIds.length === 2);
    st().deleteGroup('ph', gid!);
    check('D5 · deleteGroup gỡ layer + dọn lựa chọn', st().docs.ph.layers.length === truoc.layers.length - 2 && st().selectedIds.length === 0 && st().selectedId === null);
    st().restoreDoc('ph', truoc);
    check('D6 · restoreDoc (nút Hoàn tác của toast) trả đúng bản chụp', st().docs.ph === truoc);
    const chiNhomAn: DesignDoc = { layers: [lop('x', { groupId: 'h' })], groups: [nhom('h', { visible: false })] };
    check('D7 · hasVisibleDesign biết thư mục tắt mắt (doc chỉ có layer trong thư mục ẩn ⇒ rỗng)', !hasVisibleDesign(chiNhomAn) && hasVisibleDesign(docCu()));
    const p1 = { ...makePaint('P1'), strokes: [{ mode: 'paint', pts: [0, 0], r: 0.01, color: '#fff', opacity: 1, soft: 0, tip: 'round' }] } as PaintLayer;
    const p2 = { ...makePaint('P2'), strokes: [{ mode: 'paint', pts: [1, 1], r: 0.01, color: '#000', opacity: 1, soft: 0, tip: 'round' }] } as PaintLayer;
    st().setDoc('pv', { layers: [p1, p2] });
    st().mergeDown('pv', p2.id, p1.id, gopVeVector(p2, p1)!);
    const pv = st().docs.pv;
    check('D8 · mergeDown: còn một lớp, đủ nét, được chọn', pv.layers.length === 1 && (pv.layers[0] as PaintLayer).strokes.length === 2 && st().selectedId === p1.id);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     E · GỘP XUỐNG AN TOÀN — một quyết định, hai cửa (R02) + đường dẫn tài sản bền (R03)
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nE · GỘP XUỐNG — lyDoKhongGop, cửa store, mặt nạ, srcToPath');
  {
    const { useDesignStore } = await import('../../src/store/useDesignStore');
    const { srcToPath } = await import('../../src/lib/designSession');
    const { makeMask } = await import('../../src/lib/designLopPro');
    const st = useDesignStore.getState;
    const r = (id: string, extra: Partial<DesignLayer> = {}): DesignLayer => ({ ...makeShape('rectangle'), id, name: id, ...extra }) as DesignLayer;
    const ca: Array<[string, DesignDoc, boolean]> = [
      ['đối chứng: hai lớp thường', { layers: [r('d'), r('t')] }, true],
      ['lớp dưới mờ 0,5 / độ đặc 0,5 (nung giữ hình)', { layers: [r('d', { opacity: 0.5, fillOpacity: 0.5 }), r('t')] }, true],
      ['H lớp trên cắt theo lớp dưới', { layers: [r('d', { opacity: 0.5 }), r('t', { clipped: true })] }, true],
      ['I cả hai trong một chuỗi cắt (nền b0 ở dưới)', { layers: [r('b0'), r('d', { clipped: true }), r('t', { clipped: true })] }, true],
      ['I2 chuỗi cắt tiếp tục phía trên (nền b0 không đổi)', { layers: [r('b0'), r('d', { clipped: true }), r('t', { clipped: true }), r('c', { clipped: true })] }, true],
      ['D1 multiply, không có gì bên dưới', { layers: [r('d'), r('t', { blend: 'multiply' })] }, true],
      ['D1b multiply, lớp bên dưới đang ẨN (không phải nền)', { layers: [r('n', { visible: false }), r('d'), r('t', { blend: 'multiply' })] }, true],
      ['F lớp trên ẩn', { layers: [r('d'), r('t', { visible: false })] }, false],
      ['G lớp dưới ẩn', { layers: [r('d', { visible: false }), r('t')] }, false],
      ['J lớp dưới cắt, lớp trên không', { layers: [r('b0'), r('d', { clipped: true }), r('t')] }, false],
      ['K lớp trên là nền của lớp cắt C', { layers: [r('d'), r('t'), r('c', { clipped: true })] }, false],
      ['K2 trên cắt theo dưới, C cũng cắt (nền = lớp dưới đổi hình)', { layers: [r('d'), r('t', { clipped: true }), r('c', { clipped: true })] }, false],
      ['D2 lớp trên multiply, có nền đang hiện', { layers: [r('n'), r('d'), r('t', { blend: 'multiply' })] }, false],
      ['E lớp dưới multiply, có nền đang hiện', { layers: [r('n'), r('d', { blend: 'multiply' }), r('t')] }, false],
      ['khoá điểm ảnh lớp dưới (luật cũ giữ nguyên)', { layers: [r('d', { lockPx: true }), r('t')] }, false],
      ['thư mục khoá (luật cũ giữ nguyên)', { layers: [r('d', { groupId: 'K' }), r('t', { groupId: 'K' })], groups: [nhom('K', { locked: true })] }, false],
      ['lớp đáy — không có gì để gộp vào', { layers: [r('t')] }, false],
      ['dưới là thư mục (luật cũ giữ nguyên)', { layers: [r('x', { groupId: 'S' }), r('t')], groups: [nhom('S')] }, false],
    ];
    const sai = ca.filter(([, doc, duoc]) => (lyDoKhongGop(doc, 't') === null) !== duoc).map(([ten, doc]) => `${ten} → ${lyDoKhongGop(doc, 't') ?? 'cho gộp'}`);
    check(`E1 · lyDoKhongGop đúng ${ca.length} ca (${ca.filter((c) => !c[2]).length} từ chối kèm lý do, ${ca.filter((c) => c[2]).length} cho gộp)`, sai.length === 0, sai.join(' | '));

    const bi = ca.filter(([, doc, duoc]) => !duoc && doc.layers.some((l) => l.id === 'd'));
    const loGoi: string[] = [];
    for (const [ten, doc] of bi) {
      st().setDoc('gx', doc);
      const truoc = st().docs.gx;
      st().mergeDown('gx', 't', 'd', r('gop'));
      if (st().docs.gx !== truoc) loGoi.push(ten);
    }
    check(`E2 · mergeDown gọi bằng mã trên ${bi.length} cặp bị từ chối KHÔNG đổi doc (không bước hoàn tác rỗng)`, loGoi.length === 0, loGoi.join(' | '));
    st().setDoc('gx', { layers: [r('d'), r('t')] });
    const truoc = st().docs.gx;
    st().mergeDown('gx', 't', 'khong-phai-lop-duoi', r('gop'));
    const saiDuoi = st().docs.gx === truoc;
    st().mergeDown('gx', 't', 'd', r('gop'));
    check('E3 · lowerId không phải lớp ngay dưới ⇒ không đổi; ĐỐI CHỨNG DƯƠNG: cặp hợp lệ thì thay bằng lớp gộp', saiDuoi && st().docs.gx.layers.map((l) => l.id).join() === 'gop');

    const net = [{ mode: 'paint' as const, pts: [0, 0], r: 0.01, color: '#fff', opacity: 1, soft: 0, tip: 'round' as const }];
    const v1 = { ...makePaint('V1'), strokes: net } as PaintLayer;
    const v2 = { ...makePaint('V2'), strokes: net } as PaintLayer;
    check('E4 · gộp vector không nuốt mặt nạ lớp (có mặt nạ ⇒ đi đường nung); đối chứng: không mặt nạ vẫn vector', gopVeVector({ ...v2, mask: makeMask() }, v1) === null && gopVeVector(v2, { ...v1, mask: makeMask() }) === null && gopVeVector(v2, v1) !== null);

    /* `convertFileSrc` THẬT của @tauri-apps/api 2.x (core.js): gốc + encodeURIComponent(path). Mac/Linux `asset://localhost/`,
       Windows `http://asset.localhost/`. Ba vòng: path → src → srcToPath → src … */
    const mac = (p: string) => `asset://localhost/${encodeURIComponent(p)}`;
    const win = (p: string) => `http://asset.localhost/${encodeURIComponent(p)}`;
    const vong = (p: string, conv: (x: string) => string): string[] => {
      const ra: string[] = [];
      let cur = p;
      for (let i = 0; i < 3; i += 1) {
        cur = srcToPath(conv(cur)) ?? '∅';
        ra.push(cur);
      }
      return ra;
    };
    const mau: Array<[string, string, (x: string) => string]> = [
      ['POSIX có dấu cách', '/Users/nguyenle/Pictures/chua dang ky.png', mac],
      ['POSIX Unicode', '/Users/nguyenle/Ảnh/Đà Lạt – bìa.png', mac],
      ['POSIX thư mục imported', '/Users/x/Library/Application Support/RetouchEngine/imported/design-merge-0a1b2c3d4e5f.png', mac],
      ['Windows ổ đĩa', 'C:\\Users\\x\\Ảnh\\a b.png', win],
    ];
    const lech = mau.filter(([, p, conv]) => vong(p, conv).some((x) => x !== p)).map(([ten, p, conv]) => `${ten}: ${vong(p, conv).join(' → ')}`);
    check(`E5 · srcToPath ba vòng lưu→mở giữ NGUYÊN đường dẫn (${mau.length} mẫu: dấu cách, Unicode, Windows)`, lech.length === 0, lech.join(' | '));
    /* ĐỐI CHỨNG ĐỎ: bản giải mã trước 24/09 (decode cả pathname) trên cùng mẫu POSIX PHẢI mọc gạch — không mọc thì phép E5 mù. */
    const cu = (src: string) => decodeURIComponent(new URL(src).pathname);
    const cuVong = [cu(mac(mau[0][1]))];
    cuVong.push(cu(mac(cuVong[0])));
    check('E5b · ĐỐI CHỨNG ĐỎ: bản giải mã cũ mọc gạch ở chính mẫu ấy (`//…`, `///…`)', cuVong[0].startsWith('//') && cuVong[1].startsWith('///'), cuVong.join(' → '));
  }

  console.log(`\n${passed} phép xanh · ${failures.length} đỏ`);
  if (failures.length) {
    console.error('\nĐỎ:\n  ' + failures.join('\n  '));
    process.exitCode = 1;
  }
}


