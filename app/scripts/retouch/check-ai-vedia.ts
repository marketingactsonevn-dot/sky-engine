/**
 * GATE `check:ai:vedia` — ĐƯỜNG KẾT QUẢ AI VỀ ĐĨA + CỬA HUỶ CỦA NÓ (mũi A1, 31/08).
 *
 * ==========================================================================================
 * NÓ CANH CÁI GÌ, VÀ VÌ SAO KHÔNG GATE NÀO KHÁC CANH ĐƯỢC
 * ==========================================================================================
 * Ba gate IPC hiện có (`check:cut:ipc`, `check:download:ipc`, `check:minimax:ipc`) **chỉ quét
 * workspace của mình**, và tab AI thuộc Retouch nên nằm NGOÀI cả ba. Thứ duy nhất chạm tới nó
 * là phép 5 của `check-drop.mjs` — mà phép ấy chỉ hỏi «lệnh có đăng ký không», không hỏi «lệnh
 * có ghi đè ảnh gốc không».
 *
 * Sáu luật, mỗi luật canh một thứ mất-là-mất-hẳn:
 *
 *   V1  ĐÚNG MỘT LỆNH GHI FILE KẾT QUẢ. Hai đường ghi = hai bộ cửa chặn phải nhớ giữ đồng bộ,
 *       và cái bị quên là cái đè lên ảnh cưới của khách.
 *   V2  BA LỆNH ĐỀU CÓ TRONG `generate_handler!`. Vết xe `drag_text` 20/08: hàm viết xong, JS
 *       gọi đúng tên, chỉ thiếu một dòng đăng ký — và cú bấm đơn giản là KHÔNG LÀM GÌ.
 *   V3  ĐƯỜNG GHI KHÔNG BAO GIỜ TRÙNG ĐƯỜNG GỐC. Cửa chặn phải có mặt trong `aive.rs`, và tên
 *       kết quả phải luôn mang hậu tố. Đây là lỗi MẤT DỮ LIỆU KHÔNG HOÀN TÁC ĐƯỢC — nó phải
 *       chết ở gate, không được chết ở ảnh cưới của khách.
 *   V4  NHÁNH «BỎ» CÓ GỌI XOÁ. Một nút Bỏ không xoá gì là một kho rác không ai biết (§10.2).
 *   V5  MẶT NẠ ĐÚNG HỢP ĐỒNG ENGINE — `mode:'ai'` (nét rà), không trường lạ, tô bớt gọt được.
 *   V6  CỬA HUỶ CÓ MẶT Ở CẢ BA KHOẢNH. §12.6 phép 1·2·3·4·5, diễn bằng bốn van treo được.
 *
 * ==========================================================================================
 * TỰ KIỂM — QUAN TRỌNG HƠN CHÍNH SÁU LUẬT
 * ==========================================================================================
 * *«Một phép nghịch chạy mà gate vẫn xanh nghĩa là gate đang canh nhầm chỗ»* (bài học 30/08).
 * Một gate quét bằng regex có thể CÂM HOÀN TOÀN: đổi một dấu ngoặc là nó ngừng khớp và vẫn in
 * «xanh» mãi mãi. Nên mọi luật TĨNH ở đây bị bắn một **bản mã ĐÃ BỊ PHÁ** và phải bắt được; và
 * mọi luật ĐỘNG có **đối chứng dương** (không bấm Huỷ thì việc phải chạy trọn) bên cạnh đối
 * chứng âm — thiếu nó thì một hàm ném ngay dòng đầu cũng «qua» mọi phép «không được gọi».
 *
 * PHÉP NGHỊCH CỦA KẾ HOẠCH, nguyên văn: *«Trỏ đường ghi về CHÍNH FILE GỐC ⇒ `check:ai:vedia`
 * phải đỏ»*. Đó là tự-kiểm V3 dưới đây: bản mã bị phá gỡ đúng cửa chặn `dich == source_that`
 * và gỡ hậu tố `_AI_`, và luật V3 phải đỏ trên nó.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  _resetSoLuot, boKetQua, canhRender, chayXoa, datNet, doiAnh, donGiaTu, dangChay, docNet,
  giuKetQua, gotMatNa, hopBao, huyXoa, paramsXoa, thanhNetVa, uocLuong,
  type CuaGhi, type CuaXoa,
} from '../../src/lib/aiErase';
import type { LocalMaskStroke } from '../../src/lib/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const RUST = join(APP, 'src-tauri', 'src');

const loi: string[] = [];
let phep = 0;
function soat(dieuKien: boolean, cau: string): void {
  phep += 1;
  if (!dieuKien) loi.push(cau);
}

const doc = (p: string): string => readFileSync(p, 'utf8');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỐN LUẬT TĨNH — viết thành HÀM để bắn được cả bản thật lẫn bản đã bị phá
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Tên ba lệnh của đường này. Đổi tên ở Rust mà quên ở đây thì V2 đỏ — đúng ý muốn. */
const LENH = ['ai_stage_result', 'ai_keep_result', 'ai_discard_result'];

/**
 * V1 · Trong `aive.rs`, đúng MỘT lệnh gọi tới hàm ghi file thật (`keep_in`).
 *
 * Cắt bỏ `#[cfg(test)]` trước khi đếm: bộ kiểm Rust trong cùng file gọi `keep_in` để tự nghiệm
 * thu, và đếm nó vào đây thì luật này đỏ vì một lý do không liên quan gì tới đường ghi thật.
 */
function v1(aive: string): boolean {
  const than = aive.split('#[cfg(test)]')[0];
  const khoi = than.split('#[tauri::command]').slice(1);
  const soGhi = khoi.filter((k) => /\bkeep_in\s*\(/.test(k)).length;
  return soGhi === 1;
}

/** V2 · Bốn lệnh đều nằm trong `generate_handler!` của `lib.rs`. */
function v2(libRs: string): boolean {
  const i = libRs.indexOf('generate_handler!');
  if (i < 0) return false;
  const khoi = libRs.slice(i);
  return LENH.every((ten) => new RegExp(`aive::${ten}\\s*,`).test(khoi));
}

/**
 * V3 · Đường ghi KHÔNG BAO GIỜ trùng đường gốc. Hai điều kiện, và phải có CẢ HAI:
 *   (a) tên kết quả luôn mang hậu tố `_AI_` — `ten_ket_qua` không thể trả về chính ảnh gốc;
 *   (b) vẫn còn một cửa chặn so đích với nguồn rồi `Err` — vì (a) là «hàm kia chắc làm đúng»,
 *       và một cửa chặn dựa vào niềm tin ấy sẽ mở ra vào ngày ai đó sửa hàm kia.
 */
function v3(aive: string): boolean {
  const coHauTo = /_AI_\{n:02\}\.jpg/.test(aive);
  const coCua = /if\s+dich\s*==\s*source_that\s*\{[\s\S]{0,300}?return\s+Err/.test(aive);
  return coHauTo && coCua;
}

/** V4 · Nhánh «Bỏ» có gọi xoá — cả ở tầng lô-gic lẫn ở cái nút. */
function v4(aiErase: string, panel: string): boolean {
  const loGic = /export async function boKetQua[\s\S]{0,600}?cua\.discard\(/.test(aiErase);
  const nut = /onClick=\{bo\}/.test(panel) && /boKetQua\(cuaGhiThat\)/.test(panel);
  return loGic && nut;
}

const aiveThat = doc(join(RUST, 'aive.rs'));
const libThat = doc(join(RUST, 'lib.rs'));
const aiEraseThat = doc(join(APP, 'src', 'lib', 'aiErase.ts'));
const panelThat = doc(join(APP, 'src', 'components', 'panels', 'AiPanel.tsx'));

/* ── TỰ KIỂM TRƯỚC MỌI CON SỐ KHÁC ────────────────────────────────────────────────────────
   In trước để không ai tin vào một con số do một cái lưới thủng đếm ra. */
const tuKiem: Array<[string, boolean]> = [
  ['V1 sạch', v1(aiveThat)],
  ['V1 bắt được hai đường ghi',
    !v1(aiveThat.replace('#[cfg(test)]',
      '#[tauri::command]\npub fn ai_keep_result_2(a: String, b: String) -> Result<String, String> { keep_in(&san_tam(), &a, &b) }\n#[cfg(test)]'))],
  ['V2 sạch', v2(libThat)],
  ['V2 bắt được lệnh quên đăng ký', !v2(libThat.replace('aive::ai_keep_result,', ''))],
  ['V3 sạch', v3(aiveThat)],
  /* ⇦ ĐÂY LÀ PHÉP NGHỊCH CỦA KẾ HOẠCH: trỏ đường ghi về chính file gốc. */
  ['V3 bắt được ca ghi đè ảnh gốc',
    !v3(aiveThat.replace('_AI_{n:02}.jpg', '.jpg').replace(/if\s+dich\s*==\s*source_that/, 'if false'))],
  ['V4 sạch', v4(aiEraseThat, panelThat)],
  ['V4 bắt được nút Bỏ không xoá gì', !v4(aiEraseThat.replace('cua.discard(kq.duongTam)', 'Promise.resolve(true)'), panelThat)],
];
for (const [ten, ok] of tuKiem) {
  if (!ok) loi.push(`TỰ KIỂM TRƯỢT: ${ten} — gate này đang canh nhầm chỗ, đừng tin số của nó`);
}

soat(v1(aiveThat), 'V1 · phải có ĐÚNG MỘT lệnh Rust gọi `keep_in` (đường ghi file kết quả)');
soat(v2(libThat), `V2 · bốn lệnh ${LENH.join(', ')} phải nằm trong generate_handler! của lib.rs`);
soat(v3(aiveThat), 'V3 · đường ghi phải luôn có hậu tố `_AI_nn` VÀ còn cửa chặn `dich == source_that`');
soat(v4(aiEraseThat, panelThat), 'V4 · nhánh «Bỏ» phải gọi `ai_discard_result` (lô-gic + cái nút)');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   V5 · MẶT NẠ ĐÚNG HỢP ĐỒNG ENGINE
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const KHO = { w: 8000, h: 6000 };

function net(points: number[], radius = 0.01, erase = false): LocalMaskStroke {
  return { group: 'ai:erase', radius, points, enabled: true, erase };
}

{
  /* Nét rà → `mode:'ai'`. Chọn `'nen'` là engine `fillPoly` đường rà thành đa giác méo. */
  const ra = thanhNetVa([net([0.1, 0.1, 0.2, 0.2])]);
  soat(ra.length === 1 && ra[0].mode === 'ai', 'V5 · nét cọ phải gửi đi với mode "ai" (nét rà)');
  soat(!('group' in ra[0]) && !('erase' in ra[0]),
    'V5 · nét gửi engine không được mang trường lạ (`group`/`erase` không có trong HealStrokeAny)');
  soat(JSON.stringify(paramsXoa(ra)) === JSON.stringify({ heal: { strokes: ra } }),
    'V5 · params lượt vá CHỈ được có `heal.strokes` — kéo cả cây params vào là phép nghiệm thu '
    + '«chỉ khác trong vùng mặt nạ» hết đo được');
}

{
  /* Tô bớt gọt đúng CHẤM nằm trong lòng nó, và cắt nét làm hai thay vì nối thẳng qua chỗ vừa gọt. */
  const them = net([0.10, 0.5, 0.20, 0.5, 0.30, 0.5], 0.01);
  const bot = net([0.20, 0.5], 0.02, true);       // 0.02 × 8000 = 160 px quanh x = 1600 px
  const ra = gotMatNa([them, bot], KHO);
  soat(ra.length === 2, `V5 · tô bớt giữa nét phải CẮT nét làm hai (được ${ra.length})`);
  soat(ra.every((s) => !s.erase), 'V5 · sau khi gọt không được còn nét tô bớt nào');
  soat(gotMatNa([net([0.1, 0.1]), net([0.1, 0.1], 0.05, true)], KHO).length === 0,
    'V5 · tô bớt trùm hết nét tô thêm phải ra danh sách rỗng');
  soat(gotMatNa([them], KHO).length === 1, 'V5 · không có nét bớt thì nét thêm đi nguyên vẹn');
}

{
  /* Hộp bao NỞ theo bán kính cọ (mặt nạ là đường rà nở, không phải đường mảnh) và kẹp vào khung. */
  const box = hopBao([net([0.5, 0.5], 0.01)], KHO);
  soat(box !== null && box.w === 160 && box.h === 160,
    `V5 · hộp bao phải nở theo bán kính cọ (được ${JSON.stringify(box)})`);
  const mep = hopBao([net([0, 0], 0.05)], KHO);
  soat(mep !== null && mep.x === 0 && mep.y === 0, 'V5 · hộp bao phải kẹp vào biên khung');
  soat(hopBao([], KHO) === null, 'V5 · không nét nào thì không có hộp bao');
}

{
  /* Ước lượng nói ra SỐ Ô — con số phải nói trước cú bấm, không để «bấm rồi chờ vô vọng». */
  const u = uocLuong({ x: 0, y: 0, w: 2048, h: 2048 }, 2000, 0);
  soat(u.o === 16, `V5 · 2048×2048 phải ra 16 ô lõi 512 px (được ${u.o})`);
  soat(u.ms === 32000, `V5 · 16 ô × 2000 ms phải ra 32000 ms (được ${u.ms})`);
  soat(u.lau, 'V5 · 16 ô phải vượt ngưỡng cảnh báo — màn hình phải nói trước một câu');
  soat(uocLuong({ x: 0, y: 0, w: 300, h: 300 }, null, 0).ms === null,
    'V5 · engine không cho đơn giá thì KHÔNG được bịa một con số giây');
  soat(!uocLuong({ x: 0, y: 0, w: 300, h: 300 }, 2000, 0).lau, 'V5 · vết nhỏ không được cảnh báo');
  soat(donGiaTu({ model_available: true, model_loaded: false, next_ai_ms: 4803, last_ai_ms: 0 }).gia === null,
    'V5 · model chưa nạp và phiên chưa chạy lượt nào ⇒ KHÔNG đoán, trả null');
  soat(donGiaTu({ model_available: true, model_loaded: true, next_ai_ms: 2082, last_ai_ms: 0 }).gia === 2082,
    'V5 · model đã nạp thì `next_ai_ms` chính là giá một lượt');
  soat(canhRender({ w: 9504, h: 6336 }) === 9504,
    'V5 · phải xin engine render ở CẠNH DÀI THẬT — 1600 px là một bản proxy đội lốt file thật');
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   V6 · CỬA HUỶ — bốn van TREO ĐƯỢC, đúng khuôn `check-huy-xuat-hop.ts`
   ══════════════════════════════════════════════════════════════════════════════════════════
   Van treo, không phải `setTimeout` hy vọng chạy kịp: mỗi khoảnh được giữ mở đúng bằng ý muốn
   của gate. Một `async () => null` chép cho tiện là chỗ một nhánh chết trốn cả bộ gate. */

interface So {
  render: number;
  stage: number;
  discard: number;
  daBo: string[];
  keep: Array<[string, string]>;
}

function dungCua(van: { render?: Promise<void>; stage?: Promise<void> }, so: So): CuaXoa {
  return {
    async render() {
      so.render += 1;
      if (van.render) await van.render;
      return { arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 0x00]).buffer } as unknown as Blob;
    },
    async stage() {
      so.stage += 1;
      if (van.stage) await van.stage;
      return '/tmp/retouch-ai-test/ai-000000.jpg';
    },
    async discard(d) {
      so.discard += 1;
      so.daBo.push(d);
      return true;
    },
    taoUrl: () => 'blob:gia',
    thuHoiUrl: () => {},
  };
}

function cuaGhi(so: So): CuaGhi {
  return {
    async keep(a, b) { so.keep.push([a, b]); return '/anh/co-dau_AI_01.jpg'; },
    async discard(d) { so.discard += 1; so.daBo.push(d); return true; },
    thuHoiUrl: () => {},
  };
}

function soMoi(): So {
  return { render: 0, stage: 0, discard: 0, daBo: [], keep: [] };
}

const YC = {
  duongGoc: '/anh/co-dau.jpg',
  strokes: [net([0.4, 0.4, 0.5, 0.5])],
  kho: KHO,
  maxSize: 8000,
};

async function chay(): Promise<void> {
  /* ── ĐỐI CHỨNG DƯƠNG (bắt buộc, và nó đứng TRƯỚC) ────────────────────────────────────
     Không có nó thì mọi phép «X không được gọi» dưới đây cũng qua khi hàm ném ngay dòng đầu. */
  {
    _resetSoLuot();
    const so = soMoi();
    await chayXoa(YC, dungCua({}, so));
    soat(so.render === 1 && so.stage === 1 && so.discard === 0,
      `V6 · đối chứng dương: không bấm Huỷ thì việc phải chạy TRỌN (render=${so.render} stage=${so.stage} discard=${so.discard})`);
    /* Và kết quả phải đi tiếp được ra đĩa qua ĐÚNG hai đối số của §10.2. */
    const ghi = cuaGhi(so);
    const duong = await giuKetQua(ghi);
    soat(so.keep.length === 1 && so.keep[0][1] === '/anh/co-dau.jpg',
      'V6 · «Giữ bản này» phải gọi ai_keep_result với ĐÚNG đường ảnh gốc');
    soat(duong === '/anh/co-dau_AI_01.jpg', 'V6 · «Giữ» phải trả về đường file THẬT');
  }

  /* ── PHÉP 1 · Huỷ trong khoảnh [A] (dựng mặt nạ) ⇒ KHÔNG BAO GIỜ gọi engine ────────── */
  {
    _resetSoLuot();
    const so = soMoi();
    const p = chayXoa(YC, dungCua({}, so));
    /* Đồng bộ, ngay sau cú bấm — đúng khoảnh mà bốn bản sao của lỗi §N6 nuốt mất cú Huỷ. */
    soat(dangChay(), 'V6 · luật 9: cờ «đang chạy» phải bật NGAY từ khoảnh [A], không phải từ [E]');
    huyXoa();
    await p;
    soat(so.render === 0, `V6 · phép 1: huỷ ở [A] thì KHÔNG được gọi engine (được ${so.render})`);
    soat(!dangChay(), 'V6 · huỷ xong thì cờ «đang chạy» phải hạ — không để một «busy ma» khoá tab');
  }

  /* ── PHÉP 2 · Huỷ trong lúc engine đang vá ⇒ không hạ cánh file nào ─────────────────── */
  {
    _resetSoLuot();
    const so = soMoi();
    let moVan = (): void => {};
    const van = new Promise<void>((r) => { moVan = r; });
    const p = chayXoa(YC, dungCua({ render: van }, so));
    await Promise.resolve();
    await Promise.resolve();
    soat(so.render === 1, 'V6 · phép 2: van phải giữ đúng khoảnh «engine đang vá» mở');
    huyXoa();
    moVan();
    await p;
    soat(so.stage === 0, `V6 · phép 2: huỷ khi engine đang vá thì KHÔNG được hạ cánh file (được ${so.stage})`);
  }

  /* ── PHÉP 3 · Huỷ SAU khi file tạm đã hạ cánh ⇒ file bị xoá NGAY, không để rác ──────── */
  {
    _resetSoLuot();
    const so = soMoi();
    let moVan = (): void => {};
    const van = new Promise<void>((r) => { moVan = r; });
    const p = chayXoa(YC, dungCua({ stage: van }, so));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    huyXoa();
    moVan();
    await p;
    soat(so.discard === 1 && so.daBo[0] === '/tmp/retouch-ai-test/ai-000000.jpg',
      `V6 · phép 3: huỷ sau cú hạ cánh phải XOÁ NGAY bản tạm (discard=${so.discard})`);
  }

  /* ── PHÉP 4 · Huỷ lô A rồi chạy lô B ⇒ B chạy bình thường (luật 7: bia mộ theo LƯỢT) ── */
  {
    _resetSoLuot();
    const so = soMoi();
    const a = chayXoa(YC, dungCua({}, so));
    huyXoa();
    await a;
    const truoc = so.stage;
    await chayXoa(YC, dungCua({}, so));
    soat(so.stage === truoc + 1,
      'V6 · phép 4: cú huỷ lô TRƯỚC không được giết lô SAU (bia mộ phải là số lượt, không phải cờ)');
  }

  /* ── PHÉP 4-bis · ĐỔI ẢNH thì nét cũ + bản tạm cũ phải đi theo ─────────────────────────
     `points` chuẩn hoá 0..1 nên mặt nạ của ảnh A **vẫn hợp lệ** trên ảnh B: không có gì ném ra,
     chỉ có một vùng giữa ảnh B bị vá đi vì người lạ đứng ở đó trong ảnh A. Hỏng im lặng. */
  {
    _resetSoLuot();
    const so = soMoi();
    const ghi = cuaGhi(so);
    doiAnh('/anh/a.jpg', ghi);
    datNet([net([0.4, 0.4, 0.5, 0.5])]);
    await chayXoa(YC, dungCua({}, so));
    soat(docNet().length === 1, 'V6 · phép 4-bis: cùng một ảnh thì nét phải Ở LẠI');
    soat(!doiAnh('/anh/a.jpg', ghi), 'V6 · phép 4-bis: chọn lại CHÍNH ảnh đang mở không được dọn gì');
    soat(doiAnh('/anh/b.jpg', ghi), 'V6 · phép 4-bis: đổi sang ảnh khác PHẢI dọn');
    soat(docNet().length === 0, 'V6 · phép 4-bis: đổi ảnh thì nét cọ cũ phải biến mất');
    soat(so.discard >= 1, 'V6 · phép 4-bis: bản tạm của ảnh cũ phải bị xoá, không để rác');
  }

  /* ── PHÉP 5 · «Bỏ» xoá bản tạm và dọn kết quả khỏi màn hình ────────────────────────── */
  {
    _resetSoLuot();
    const so = soMoi();
    await chayXoa(YC, dungCua({}, so));
    const ghi = cuaGhi(so);
    await boKetQua(ghi);
    soat(so.discard === 1, 'V6 · «Bỏ» phải gọi ai_discard_result đúng một lần');
    soat((await giuKetQua(ghi)) === null, 'V6 · bỏ rồi thì không còn gì để giữ');
  }
}

await chay();

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KẾT
   ══════════════════════════════════════════════════════════════════════════════════════════ */

console.log(`[check:ai:vedia] tự kiểm: ${tuKiem.length} phép, tất cả bắt được bản mã bị phá.`);
if (loi.length > 0) {
  console.error(`\n[check:ai:vedia] ĐỎ — ${loi.length}/${phep} phép trượt:\n`);
  for (const c of loi) console.error(`  ✗ ${c}`);
  process.exit(1);
}
console.log(`[check:ai:vedia] XANH — ${phep} phép.`);
