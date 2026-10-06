/**
 * GATE `check:vlm:json` — HỢP ĐỒNG JSON CỦA MÔ HÌNH NGÔN NGỮ LOCAL (HM-AI-20, lát 1).
 *
 * Canh phần của đường chữ AI mà KHÔNG cần bộ chạy để kiểm:
 *   A · model chữ = MỘT dòng của danh sách trắng Sinh ảnh (TS ↔ Rust), cửa `llm_san_sang` đủ hai đầu
 *   B · lý do nút chưa bấm được: đúng thứ tự sửa (bộ chạy TRƯỚC model), mỗi lý do có câu tiếng Việt
 *   C · lưới parse: rào ```json, khối <think>, câu dẫn, `{` lạc, bị cắt, JSON hỏng, rỗng
 *   D · gán nhãn theo ID ngắn: ID lạ / trùng / thiếu / nhãn ngoài bảng ⇒ TỪ CHỐI cả câu trả lời
 *   H · lát 2 (24/09): lệnh sinh/huỷ — khuôn hai đầu, trần token, kết cục; lát 2b (26/09): chốt bật CÙNG sidecar ghim
 *   E · gợi ý chữ cho ô chữ: câu lệnh chỉ mang dữ kiện đã điền, gợi ý bịa số / nhiều dòng / dài / ngoặc /
 *       lẫn chữ Anh / bị grammar cắt giữa từ bị bỏ (red controls: E3/E8b/E9/E11)
 *   F · khoá cache ổn định, nhạy với mtime / phiên bản câu lệnh
 *   G · hàng tuần tự: không chồng lượt, việc nặng khác đang chạy ⇒ từ chối, không gọi việc
 *
 * ĐỐI CHỨNG ĐỎ: trước mục này `src/lib/llm/hopDong.ts` không có ⇒ gate không nạp nổi. `LLM_PHA=1` thay
 * hai hàm bằng đúng khuôn Pixelle-Video (`JSON.parse` trần; ID lạ ⇒ gán tư liệu ĐẦU TIÊN, chỉ cảnh báo)
 * ⇒ các phép C và D phải ĐỎ.
 *
 *   npx tsx scripts/llm/verify-hop-dong.ts
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import * as HD from '../../src/lib/llm/hopDong';
import { DANH_SACH_TRANG } from '../../src/lib/sdcpp/model';
import { translate } from '../../src/lib/i18n';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = (p: string) => readFileSync(join(APP, p), 'utf8');
const PHA = process.env.LLM_PHA === '1';

/* ── Phá cố ý: khuôn Pixelle — parse trần + gán tư liệu đầu tiên khi ID lạ ─────────────────── */
const docJsonLlm: typeof HD.docJsonLlm = PHA
  ? (tho) => {
    try {
      const v: unknown = JSON.parse(tho);
      return { ok: true, giaTri: v };
    } catch (e) {
      return { ok: false, loi: { ma: 'json-hong', chiTiet: String(e) } };
    }
  }
  : HD.docJsonLlm;
const kiemGanNhan: typeof HD.kiemGanNhan = PHA
  ? (v, ids) => {
    const theoId: Record<string, string> = {};
    for (const m of ((v as { gan?: { id: string; nhan: string }[] })?.gan ?? [])) {
      const id = ids.includes(m.id) ? m.id : ids[0]; // «Unknown asset path, using fallback»
      theoId[id] = m.nhan;
    }
    return { ok: true, theoId };
  }
  : HD.kiemGanNhan;

let soPhep = 0;
const hong: string[] = [];
function phep(nhan: string, ok: boolean, chiTiet = '') {
  soPhep += 1;
  if (ok) console.log(`  ✓ ${nhan}`);
  else {
    hong.push(nhan);
    console.log(`  ✗ ${nhan}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}
const loiMa = (k: HD.KetQuaDoc) => (k.ok ? 'ok' : k.loi.ma);

/* ══ A · model chữ + cửa hai đầu ═══════════════════════════════════════════════════════════ */
console.log('A · model chữ dùng chung kho Sinh ảnh + cửa llm_san_sang');
{
  const qwen = DANH_SACH_TRANG.filter((m) => m.ten.startsWith(HD.TIEN_TO_MODEL_CHU));
  phep('A1 đúng MỘT dòng Qwen trong danh sách trắng Sinh ảnh, MODEL_CHU là chính dòng ấy',
    qwen.length === 1 && HD.MODEL_CHU === qwen[0], `${qwen.length} dòng`);
  phep('A2 giấy phép apache-2.0, file .gguf', HD.MODEL_CHU.giayPhep === 'apache-2.0' && HD.MODEL_CHU.ten.endsWith('.gguf'));

  const rs = doc('src-tauri/src/chu_llm.rs');
  const sd = doc('src-tauri/src/sdcpp.rs');
  const lib = doc('src-tauri/src/lib.rs');
  const cua = doc('src/lib/llm/cuaLlm.ts');
  const tienToRs = /const TIEN_TO_MODEL_CHU: &str = "([^"]+)"/.exec(rs)?.[1];
  phep('A3 tiền tố model chữ Rust ↔ TS trùng từng chữ', tienToRs === HD.TIEN_TO_MODEL_CHU, `rs=${tienToRs}`);

  const khoi = /static TRONG_SO: \[TrongSo; 3\] = \[([\s\S]*?)\n\];/.exec(sd)?.[1] ?? '';
  const tenRs = [...khoi.matchAll(/ten: "([^"]+)"/g)].map((m) => m[1]);
  const chiSo = Number(/fn trong_so_chu\(\)[^{]*\{\s*&TRONG_SO\[(\d+)\]/.exec(sd)?.[1] ?? -1);
  phep('A4 `sdcpp::trong_so_chu` trỏ đúng dòng Qwen của TRONG_SO bên Rust', tenRs[chiSo] === HD.MODEL_CHU.ten,
    `TRONG_SO[${chiSo}] = ${tenRs[chiSo]}`);

  const truongRs = [...(/pub struct LlmSanSang \{([\s\S]*?)\n\}/.exec(rs)?.[1] ?? '').matchAll(/pub (\w+):/g)].map((m) => m[1]);
  const truongTs = [...(/export interface LlmSanSang \{([\s\S]*?)\n\}/.exec(doc('src/lib/llm/hopDong.ts'))?.[1] ?? '')
    .matchAll(/readonly (\w+):/g)].map((m) => m[1]);
  phep('A5 hình `LlmSanSang` Rust ↔ TS trùng tên trường và thứ tự',
    truongRs.length === 6 && truongRs.join() === truongTs.join(), `rs=${truongRs} ts=${truongTs}`);
  phep('A6 lệnh `chu_llm::llm_san_sang` đăng ký ở generate_handler! và cuaLlm gõ thẳng tên lệnh',
    /^\s*chu_llm::llm_san_sang,/m.test(lib) && /invoke<LlmSanSang>\('llm_san_sang'\)/.test(cua));
  phep('A7 chốt KHÔNG NÚT GIẢ: `co_engine` chỉ đúng khi bản dựng có đường sinh (`CO_DUONG_SINH && …`)',
    /let co_engine = CO_DUONG_SINH && tim_bo_chay\(\)\.is_some\(\);/.test(rs));
}

/* ══ B · lý do nút chưa bấm được ═════════════════════════════════════════════════════════ */
console.log('B · lý do theo thứ tự sửa');
{
  const tt = (co_engine: boolean, co_model: boolean, san_sang = co_engine && co_model): HD.LlmSanSang => ({
    san_sang, co_engine, co_model, model: HD.MODEL_CHU.ten, model_byte: HD.MODEL_CHU.byte, kho: '/k',
  });
  phep('B1 bản web ⇒ ban-web (kể cả khi có trạng thái)', HD.lyDoLlm(tt(true, true), false) === 'ban-web');
  phep('B2 chưa hỏi xong ⇒ dang-hoi', HD.lyDoLlm(null, true) === 'dang-hoi');
  phep('B3 thiếu CẢ bộ chạy lẫn model ⇒ nói bộ chạy trước (không mời tải 7 GB cho nút vẫn mờ)',
    HD.lyDoLlm(tt(false, false), true) === 'chua-co-bo-chay');
  phep('B4 có bộ chạy, thiếu model ⇒ thieu-model', HD.lyDoLlm(tt(true, false), true) === 'thieu-model');
  phep('B5 đủ ⇒ null (bấm được)', HD.lyDoLlm(tt(true, true), true) === null);
  phep('B6 cờ lệch (đủ hai mà san_sang=false) ⇒ vẫn mờ', HD.lyDoLlm(tt(true, true, false), true) === 'chua-co-bo-chay');
  const thieuDich = [...Object.values(HD.CAU_LY_DO_LLM), ...Object.values(HD.NHAN_LY_DO_LLM)].filter((c) => translate('vi', c) === c);
  phep('B7 mọi câu lý do + nhãn ngắn có bản tiếng Việt', thieuDich.length === 0, thieuDich.join(' | '));
  phep('B8 hai nhãn UI mới có bản tiếng Việt',
    translate('vi', 'Suggest text with local AI') !== 'Suggest text with local AI' && translate('vi', 'Local text AI') !== 'Local text AI');
  const dai = Object.values(HD.NHAN_LY_DO_LLM).map((c) => translate('vi', c)).filter((c) => [...c].length >= 25);
  phep('B9 nhãn ngắn dưới 25 ký (hàng số liệu Config Hub không thành văn xuôi — `check:chu`)', dai.length === 0, dai.join(' | '));
}

/* ══ C · lưới parse ══════════════════════════════════════════════════════════════════════ */
console.log('C · lưới parse an toàn');
{
  const json = '{"goiY": ["Lan & Minh", "Ngày chung đôi"]}';
  phep('C1 JSON trơn', loiMa(docJsonLlm(json)) === 'ok');
  phep('C2 rào ```json + câu dẫn trước/sau', loiMa(docJsonLlm(`Đây là kết quả:\n\`\`\`json\n${json}\n\`\`\`\nChúc vui.`)) === 'ok');
  phep('C3 khối <think> có dấu ngoặc bên trong', loiMa(docJsonLlm(`<think>thử {"x": 1 rồi bỏ</think>\n${json}`)) === 'ok');
  const lac = docJsonLlm(`Mẫu {tên} đã điền: ${json}`);
  phep('C4 `{` lạc trong câu dẫn không làm hỏng lượt đọc', lac.ok && Array.isArray((lac.giaTri as { goiY?: unknown }).goiY));
  phep('C5 bị cắt giữa chừng ⇒ bi-cat', loiMa(docJsonLlm('{"goiY": ["Lan & Minh", "Ngày ch')) === 'bi-cat');
  const catLong = docJsonLlm('{"gan": [{"id": "a1", "nhan": "le"}, {"id": "a2", "nh');
  phep('C6 bị cắt khi đã có đối tượng con trọn ⇒ bi-cat, KHÔNG trả đối tượng con', loiMa(catLong) === 'bi-cat', loiMa(catLong));
  phep('C7 dấu phẩy thừa ⇒ json-hong (không vá)', loiMa(docJsonLlm('{"goiY": ["a",],}')) === 'json-hong');
  phep('C8 rỗng / chỉ khoảng trắng ⇒ rong', loiMa(docJsonLlm('  \n ')) === 'rong');
  phep('C9 không có JSON ⇒ khong-thay-json', loiMa(docJsonLlm('Xin lỗi, tôi không làm được.')) === 'khong-thay-json');
  const trongChuoi = docJsonLlm('{"goiY": ["Nhà {trai} } và \\"gái\\""]}');
  phep('C10 ngoặc và nháy thoát TRONG chuỗi không làm lệch phép đếm', trongChuoi.ok
    && (trongChuoi.giaTri as { goiY: string[] }).goiY[0] === 'Nhà {trai} } và "gái"');
}

/* ══ D · gán nhãn theo ID ngắn ═══════════════════════════════════════════════════════════ */
console.log('D · gán nhãn theo ID ngắn — kiểm cứng, không nhánh đoán');
{
  const ids = [0, 1, 2].map(HD.idNgan);
  const nhan = ['chuan-bi', 'le', 'tiec'];
  const sc = HD.schemaGanNhan(ids, nhan) as { properties: { gan: { minItems: number; maxItems: number; items: { properties: { id: { enum: string[] }; nhan: { enum: string[] } } } } } };
  phep('D1 schema: đúng n mục, id/nhan là enum', sc.properties.gan.minItems === 3 && sc.properties.gan.maxItems === 3
    && sc.properties.gan.items.properties.id.enum.join() === 'a1,a2,a3' && sc.properties.gan.items.properties.nhan.enum.join() === nhan.join());
  const dung = kiemGanNhan({ gan: [{ id: 'a2', nhan: 'le' }, { id: 'a1', nhan: 'chuan-bi' }, { id: 'a3', nhan: 'tiec' }] }, ids, nhan);
  phep('D2 câu trả lời đúng (khác thứ tự) ⇒ nhận', dung.ok && dung.theoId.a1 === 'chuan-bi' && dung.theoId.a3 === 'tiec');
  const la = kiemGanNhan({ gan: [{ id: 'a1', nhan: 'le' }, { id: 'a2', nhan: 'le' }, { id: '/Users/x/IMG_0003.jpg', nhan: 'tiec' }] }, ids, nhan);
  phep('D3 ID lạ (mô hình trả đường dẫn) ⇒ TỪ CHỐI, nêu ID lạ + ID thiếu — không gán tạm cái đầu',
    !la.ok && la.loi.la.includes('/Users/x/IMG_0003.jpg') && la.loi.thieu.join() === 'a3');
  const trung = kiemGanNhan({ gan: [{ id: 'a1', nhan: 'le' }, { id: 'a1', nhan: 'tiec' }, { id: 'a2', nhan: 'le' }] }, ids, nhan);
  phep('D4 ID trùng ⇒ từ chối, nêu ID trùng + thiếu', !trung.ok && trung.loi.trung.join() === 'a1' && trung.loi.thieu.join() === 'a3');
  const thieu = kiemGanNhan({ gan: [{ id: 'a1', nhan: 'le' }] }, ids, nhan);
  phep('D5 thiếu ID ⇒ từ chối', !thieu.ok && thieu.loi.thieu.join() === 'a2,a3');
  const nl = kiemGanNhan({ gan: [{ id: 'a1', nhan: 'le' }, { id: 'a2', nhan: 'trao nhẫn' }, { id: 'a3', nhan: 'tiec' }] }, ids, nhan);
  phep('D6 nhãn ngoài bảng ⇒ từ chối', !nl.ok && nl.loi.nhanLa.join() === 'a2:trao nhẫn');
  const hh = kiemGanNhan({ gan: [{ id: 'a1' }, { id: 'a2', nhan: 'le' }, { id: 'a3', nhan: 'tiec' }] }, ids, nhan);
  phep('D7 mục sai hình ⇒ từ chối', !hh.ok && hh.loi.hong === 1);
  const khung = kiemGanNhan([{ id: 'a1', nhan: 'le' }], ids, nhan);
  phep('D8 cả khung sai (mảng trần) ⇒ từ chối, mọi ID là thiếu', !khung.ok && khung.loi.hong === -1 && khung.loi.thieu.length === 3);
  /* Đầu cuối: mảng trần mà lưới parse trả đối tượng con đầu tiên ⇒ kiểm vẫn chặn. */
  const mangTran = docJsonLlm('[{"id": "a1", "nhan": "le"}]');
  phep('D9 đầu cuối: đầu ra mảng trần không lọt qua (parse → kiểm)', !mangTran.ok || !kiemGanNhan(mangTran.giaTri, ids, nhan).ok);

  /* Đo: lô 3 000 ảnh (một lượt parse + kiểm cho cả lô). */
  const idsLon = Array.from({ length: 3000 }, (_, i) => HD.idNgan(i));
  const tho = JSON.stringify({ gan: idsLon.map((id, i) => ({ id, nhan: nhan[i % 3] })) });
  const mau: number[] = [];
  for (let l = 0; l < 30; l++) {
    const t0 = performance.now();
    const k = docJsonLlm(tho);
    if (k.ok) kiemGanNhan(k.giaTri, idsLon, nhan);
    mau.push(performance.now() - t0);
  }
  mau.sort((a, b) => a - b);
  console.log(`    (đo) parse + kiểm 3 000 ID: trung vị ${mau[15].toFixed(2)} ms · p90 ${mau[27].toFixed(2)} ms · ${(tho.length / 1024).toFixed(0)} KB`);
}

/* ══ E · gợi ý chữ cho ô chữ ═════════════════════════════════════════════════════════════ */
console.log('E · gợi ý chữ cho ô chữ của mẫu dựng');
{
  const daDien = { 'Tên cô dâu': 'Lan', 'Tên chú rể': 'Minh', 'Ngày cưới': '24/09/2026', 'Địa điểm': ' ', 'Tiêu đề': 'cũ' };
  const cl = HD.cauLenhGoiYChu('Tiêu đề', daDien);
  phep('E1 câu lệnh mang dữ kiện đã điền, bỏ ô trống và chính ô cần viết',
    cl.nguoi.includes('- Tên cô dâu: Lan') && cl.nguoi.includes('- Ngày cưới: 24/09/2026')
    && !cl.nguoi.includes('Địa điểm') && !cl.nguoi.includes('cũ') && cl.nguoi.startsWith('## Ô cần viết: Tiêu đề'));
  phep('E2 lời hệ thống cấm bịa + nói khuôn JSON', /Không bịa/.test(cl.he) && cl.he.includes('{"goiY"'));
  const sc = HD.schemaGoiYChu() as { properties: { goiY: { maxItems: number; items: { maxLength: number } } } };
  phep('E3 schema: ≤ 3 gợi ý, trần schema = trần hiển thị + 1 (chuỗi bị grammar ép đóng phải lộ ra)',
    sc.properties.goiY.maxItems === HD.SO_GOI_Y_CHU && sc.properties.goiY.items.maxLength === HD.TRAN_GOI_Y_CHU + 1);
  const k = HD.kiemGoiYChu({ goiY: ['  Lan & Minh — 24/09/2026 ', 'Lan & Minh — 25/09/2026', 'Hai dòng\nchữ', 'Có {{ngoặc}}', 'x'.repeat(61), 'Lan & Minh — 24/09/2026', 'Ngày chung đôi'] }, daDien);
  phep('E4 giữ gợi ý sạch (đã cắt trắng hai đầu), đúng thứ tự', k.ok && k.goiY.join('|') === 'Lan & Minh — 24/09/2026|Ngày chung đôi', k.ok ? k.goiY.join('|') : '');
  phep('E5 bỏ đúng lý do: số bịa · nhiều dòng · ngoặc nhọn · quá dài · trùng',
    k.bo.map((b) => b.lyDo).join() === 'so-bia,nhieu-dong,ngoac-nhon,qua-dai,trung', k.bo.map((b) => b.lyDo).join());
  const het = HD.kiemGoiYChu({ goiY: ['Đám cưới 2027'] }, daDien);
  phep('E6 mọi gợi ý hỏng ⇒ khong-con-goi-y (không trả rỗng như thành công)', !het.ok && het.lyDo === 'khong-con-goi-y');
  const sai = HD.kiemGoiYChu({ goiy: ['a'] }, daDien);
  phep('E7 sai khuôn ⇒ sai-khuon', !sai.ok && sai.lyDo === 'sai-khuon');

  /* Hai lỗi đo được 24/09 (Qwen3-4B, 12 gợi ý) mà bộ kiểm cũ cho qua — mẫu thật, không bịa. */
  const that = { 'Tên dâu': 'Ngọc Lan', 'Tên rể': 'Minh Khang', 'Ngày cưới': '12/10/2026', 'Nơi': 'Đà Lạt' };
  const du60 = 'Lan và Minh '.repeat(5); // đúng 60 ký tự thô
  const cat = HD.kiemGoiYChu({ goiY: ['Hành trình yêu thương của Ngọc Lan và Minh Khang tại Đà Lạt n', du60] }, that);
  phep('E8 chuỗi chạm trần schema (61 = grammar ép đóng giữa từ) ⇒ qua-dai; đúng 60 thì giữ',
    cat.ok && cat.bo.map((b) => b.lyDo).join() === 'qua-dai' && cat.goiY.join() === du60.trim(), JSON.stringify(cat));
  const tron = HD.kiemGoiYChu({ goiY: [` ${du60}`] }, that);
  phep('E8b chuỗi THÔ 61 mà cắt trắng còn 59 vẫn là bị ép đóng ⇒ qua-dai (đo sau trim là mất dấu cắt)',
    !tron.ok && tron.bo[0]?.lyDo === 'qua-dai', JSON.stringify(tron));
  const anh = HD.kiemGoiYChu({ goiY: ['Ngọc Lan và Minh Khang wed tại Đà Lạt 12/10/2026', 'Our love story ở Đà Lạt', 'Ngọc Lan và Minh Khang hạnh phúc tại Đà Lạt ngày 12/10/2026'] }, that);
  phep('E9 lẫn chữ Anh («wed», «Our love story») ⇒ chu-ngoai; câu Việt sạch giữ',
    anh.ok && anh.bo.map((b) => b.lyDo).join() === 'chu-ngoai,chu-ngoai' && anh.goiY.length === 1, JSON.stringify(anh));
  const han = HD.kiemGoiYChu({ goiY: ['Ngọc Lan và Minh Khang: Khi tình yêu ngọt ngào hóa thành lễ婚', 'Ngọc Lan & Minh Khang: Cưới nhau, bắt đầu cuộc sống mới'] }, that);
  phep('E9b chữ ngoài hệ Latin (mẫu thật 26/09: «lễ婚») ⇒ chu-ngoai', han.ok && han.bo.map((b) => b.lyDo).join() === 'chu-ngoai' && han.goiY.length === 1, JSON.stringify(han));
  const ten = HD.kiemGoiYChu({ goiY: ['Anna & John — Sunset Garden'] }, { 'Tên dâu': 'Anna', 'Tên rể': 'John', 'Nơi': 'Sunset Garden' });
  phep('E10 tên riêng Boss gõ trong dữ kiện không phải chữ ngoại', ten.ok && ten.goiY.length === 1, JSON.stringify(ten));
  /* Đối chứng dương cho khuôn âm tiết: mọi chữ có dấu trong kho i18n VI, BỎ DẤU, phải được nhận là
     âm tiết Việt — khuôn hụt vần nào thì câu Việt sạch bị bỏ oan. Đo 26/09: 693 dạng bỏ dấu, hụt 3
     (hđh, đc, milimét — viết tắt/ngoại lai). */
  const vi = ['i18n.ts', 'i18n.cut.ts', 'i18n.hub.ts', 'i18n.retouch.ts'].map((f) => doc(`src/lib/${f}`)).join('\n');
  const boDau = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const tuCoDau = [...new Set((vi.match(/\p{L}+/gu) ?? []).filter((t) => /[^\x00-\x7f]/.test(t)).map((t) => boDau(t.toLowerCase())))].filter((t) => /^[a-z]+$/.test(t));
  const oan = tuCoDau.filter((t) => !HD.kiemGoiYChu({ goiY: [t] }, {}).ok);
  phep('E11 khuôn âm tiết nhận ≥ 99 % chữ Việt (bỏ dấu) của kho i18n', tuCoDau.length > 500 && oan.length / tuCoDau.length < 0.01, `${oan.length}/${tuCoDau.length}: ${oan.join(' ')}`);
  /* Review 26/09: ba lối viết Việt sạch từng bị bỏ oan là chu-ngoai — dạng NFD (dấu rời cắt đôi chữ), chữ đầu tên
     («L & K»), chữ tắt «x»/«TP». Đối chứng: chữ cái lẻ KHÔNG phải chữ đầu tên nào vẫn là ngoại. */
  const sachViet = ['Ngọc Lan và Minh Khang hạnh phúc tại Đà Lạt'.normalize('NFD'), 'Ngọc Lan x Minh Khang — Đà Lạt',
    'L & K — Đà Lạt 12/10/2026', 'N ♥ K: mãi bên nhau', 'Ngày 12/10/2026 tại TP Đà Lạt', 'TP. Đà Lạt ngày 12/10/2026'];
  const oanViet = sachViet.filter((c) => !HD.kiemGoiYChu({ goiY: [c] }, that).ok);
  phep('E12 NFD · chữ đầu tên · «x»/«TP» không bị bỏ oan', oanViet.length === 0, JSON.stringify(oanViet));
  const le = HD.kiemGoiYChu({ goiY: ['B & K — Đà Lạt'] }, that);
  phep('E12b chữ cái lẻ không là chữ đầu tên nào ⇒ vẫn chu-ngoai', !le.ok && le.bo[0]?.lyDo === 'chu-ngoai', JSON.stringify(le));
  /* L1 (27/09): vần không có trong chính tả Việt — mẫu lọt đã ghi sổ «ring». Đối chứng dương là E11 (693 chữ Việt)
     + câu Việt có «inh/anh/ach/iêng/ong» dưới đây phải GIỮ. */
  const van = HD.kiemGoiYChu({ goiY: ['Ngọc Lan và Minh Khang ring tại Đà Lạt', 'Minh Khang king của Ngọc Lan', 'Minh Khang yêu Ngọc Lan so much',
    'Hành trình xinh đẹp, riêng Lan và Khang ở Đà Lạt', 'Lòng Minh Khang mãi bên Ngọc Lan'] }, that);
  phep('E13 vần sai chính tả Việt (-ing · -och/-uch · -onh/-unh) ⇒ chu-ngoai; câu Việt «inh/anh/iêng/ong» giữ',
    van.ok && van.bo.map((b) => b.lyDo).join() === 'chu-ngoai,chu-ngoai,chu-ngoai' && van.goiY.length === 2, JSON.stringify(van));
}

/* ══ F · khoá cache ═════════════════════════════════════════════════════════════════════ */
console.log('F · khoá cache');
{
  const a = HD.khoaCacheLlm('nhan-anh', 1, { duong: '/a.jpg', mtimeMs: 1000, exif: { f: 2.8, iso: 400 } });
  const b = HD.khoaCacheLlm('nhan-anh', 1, { exif: { iso: 400, f: 2.8 }, mtimeMs: 1000, duong: '/a.jpg' });
  phep('F1 cùng dữ kiện, khác thứ tự khoá ⇒ cùng khoá', a === b);
  phep('F2 đổi mtime ⇒ khoá khác', a !== HD.khoaCacheLlm('nhan-anh', 1, { duong: '/a.jpg', mtimeMs: 1001, exif: { f: 2.8, iso: 400 } }));
  phep('F3 đổi phiên bản câu lệnh ⇒ khoá khác', a !== HD.khoaCacheLlm('nhan-anh', 2, { duong: '/a.jpg', mtimeMs: 1000, exif: { f: 2.8, iso: 400 } }));
  phep('F4 khoá mang dấu model (đổi model ⇒ cache cũ không dùng)', a.includes(HD.MODEL_CHU.sha256.slice(0, 16)));
}

/* ══ G · hàng tuần tự ═══════════════════════════════════════════════════════════════════ */
console.log('G · hàng tuần tự');
{
  let nang: string | null = null;
  const hang = new HD.HangLlm(() => nang);
  let dangChay = 0;
  let dinh = 0;
  const thuTu: number[] = [];
  const viec = (i: number, hongViec = false) => async () => {
    dangChay++;
    dinh = Math.max(dinh, dangChay);
    await new Promise((r) => setTimeout(r, 5));
    thuTu.push(i);
    dangChay--;
    if (hongViec) throw new Error('hong');
    return i;
  };
  const kq = await Promise.allSettled([hang.chay(viec(1)), hang.chay(viec(2, true)), hang.chay(viec(3))]);
  phep('G1 không chồng lượt (đỉnh 1), đúng thứ tự gửi', dinh === 1 && thuTu.join() === '1,2,3', `đỉnh ${dinh} · ${thuTu}`);
  phep('G2 một lượt hỏng không chặn lượt sau', kq[1].status === 'rejected' && kq[2].status === 'fulfilled');
  nang = 'minimax-h3';
  let daGoi = false;
  const bi = await hang.chay(async () => { daGoi = true; return 1; }).then(() => null, (e: unknown) => e);
  phep('G3 việc nặng khác đang chạy ⇒ từ chối bằng LoiHangLlm, KHÔNG gọi việc',
    bi instanceof HD.LoiHangLlm && bi.viecNang === 'minimax-h3' && !daGoi);
  nang = null;
  phep('G4 việc nặng xong ⇒ chạy lại được', (await hang.chay(async () => 7)) === 7);
}

/* ══ H · lát 2 — lệnh sinh `llm_sinh`/`llm_huy`: khuôn hai đầu, trần, kết cục, chốt (lát 2b: bật cùng sidecar ghim) ════ */
console.log('H · lát 2: lệnh sinh + huỷ');
{
  const rs = doc('src-tauri/src/chu_llm.rs');
  const lib = doc('src-tauri/src/lib.rs');
  const cua = doc('src/lib/llm/cuaLlm.ts');
  const truong = (khoi: string | undefined) => [...(khoi ?? '').matchAll(/pub (\w+):/g)].map((m) => m[1]);
  const yRs = truong(/pub struct YeuCauLlm \{([\s\S]*?)\n\}/.exec(rs)?.[1]);
  const kRs = truong(/pub struct KetQuaLlm \{([\s\S]*?)\n\}/.exec(rs)?.[1]);
  const yc = HD.yeuCauGoiYChu('Tiêu đề', { 'Tên dâu': 'Lan' });
  phep('H1 YeuCauLlm hai đầu cùng bộ trường', yRs.join() === Object.keys(yc).join(), `rs=${yRs} ts=${Object.keys(yc)}`);
  const mau: HD.KetQuaLlm = { noi_dung: '', ly_do_dung: '', so_token: 0, ms_nap: 0, ms_sinh: 0 };
  phep('H2 KetQuaLlm hai đầu cùng bộ trường', kRs.join() === Object.keys(mau).join(), `rs=${kRs}`);
  const tranRs = Number(/pub const TRAN_TOKEN: u32 = (\d+);/.exec(rs)?.[1] ?? NaN);
  phep('H3 trần token TS ≤ trần Rust kẹp lại', HD.TOKEN_GOI_Y_CHU <= tranRs && yc.toi_da_token === HD.TOKEN_GOI_Y_CHU, `ts=${HD.TOKEN_GOI_Y_CHU} rs=${tranRs}`);
  phep('H4 yêu cầu mang ĐÚNG schema + câu lệnh của hợp đồng (không dựng lại)',
    JSON.stringify(yc.schema) === JSON.stringify(HD.schemaGoiYChu()) && yc.he === HD.cauLenhGoiYChu('Tiêu đề', { 'Tên dâu': 'Lan' }).he);
  phep('H5 hai lệnh đăng ký + cuaLlm gõ thẳng tên lệnh',
    /^\s*chu_llm::llm_sinh,/m.test(lib) && /^\s*chu_llm::llm_huy,/m.test(lib) && cua.includes("invoke<KetQuaLlm>('llm_sinh'") && cua.includes("invoke('llm_huy')"));
  const dso = /pub fn doi_so_bo_chay[\s\S]*?\n\}/.exec(rs)?.[0] ?? '';
  phep('H6 bộ chạy chỉ nghe 127.0.0.1, một khe, không web UI',
    dso.includes('"127.0.0.1".into()') && dso.includes('"--no-webui".into()') && /"-np"\.into\(\),\s*"1"\.into\(\)/.test(dso) && !dso.includes('0.0.0.0'));
  /* Lát 2b (26/09, TAY-B8): chốt BẬT chỉ khi bản cài đóng kèm bộ chạy GHIM — externalBin + sổ ghim có
     commit 40 hex + resources/llama (MIT) đi theo. Tắt chốt thì không đòi gì (đường cũ vẫn hợp lệ). */
  const conf = JSON.parse(doc('src-tauri/tauri.conf.json')) as { bundle: { externalBin: string[]; resources: Record<string, string> } };
  const soGhim = JSON.parse(doc('src-tauri/binaries/llama-server.lock.json')) as { tag?: string; commit?: string };
  const chotBat = /const CO_DUONG_SINH: bool = true;/.test(rs);
  phep('H7 chốt bật ⇒ externalBin đóng llama-server + sổ ghim tag/commit + LICENSE theo bundle; `llm_sinh` hỏi chốt + bộ chạy TRƯỚC khi spawn',
    rs.includes('tim_bo_chay().filter(|_| CO_DUONG_SINH)') && (!chotBat || (conf.bundle.externalBin.includes('binaries/llama-server')
      && /^b\d+$/.test(soGhim.tag ?? '') && /^[0-9a-f]{40}$/.test(soGhim.commit ?? '') && conf.bundle.resources['resources/llama'] === 'llama')),
    `chốt=${chotBat} externalBin=${conf.bundle.externalBin.join(',')}`);
  phep('H8 huỷ/thoát dừng CẢ NHÓM, spawn đứng đầu nhóm riêng', rs.includes('crate::lenh::lenh_nhom(bo_chay)') && /fn llm_huy[\s\S]*dung_nhom/.test(rs) && lib.includes('chu_llm::dong_het(app);'));

  const daDien = { 'Tên dâu': 'Ngọc Lan', 'Ngày cưới': '12/10/2026' };
  const kq = (noi_dung: string, ly_do_dung = 'stop'): HD.KetQuaLlm => ({ ...mau, noi_dung, ly_do_dung });
  const tot = HD.ketCucGoiY(kq('{"goiY": ["Ngọc Lan · 12/10/2026", "Ngày chung đôi"]}'), daDien);
  phep('H9 trả lời sạch ⇒ xong, đủ gợi ý', tot.loai === 'xong' && tot.goiY.length === 2, JSON.stringify(tot));
  const cut = HD.ketCucGoiY(kq('{"goiY": ["Ngọc Lan', 'length'), daDien);
  phep('H10 chạm trần token + JSON cụt ⇒ lỗi het-token (không vá)', cut.loai === 'loi' && cut.ma === 'het-token', JSON.stringify(cut));
  const bia = HD.ketCucGoiY(kq('{"goiY": ["Cưới ngày 13/10/2026"]}'), daDien);
  phep('H11 mọi gợi ý bịa số ⇒ khong-con-goi-y', bia.loai === 'loi' && bia.ma === 'khong-con-goi-y', JSON.stringify(bia));
  const mot = HD.ketCucGoiY(kq('{"goiY": ["Cưới ngày 13/10/2026", "Ngọc Lan"]}'), daDien);
  phep('H12 một gợi ý bịa số bị BỎ, phần sạch giữ lại', mot.loai === 'xong' && mot.goiY.join() === 'Ngọc Lan' && mot.boDi === 1, JSON.stringify(mot));
  phep('H13 Cancelled ⇒ huỷ (không phải lỗi)', HD.ketCucTuLoi('Cancelled').loai === 'huy');
  const ma = ['chua-co-bo-chay', 'thieu-model', 'llm-ban:minimax', 'llm-ban:dang-chay', 'bo-chay-chet-khi-nap: x', 'het-han-nap', 'het-token', 'json:bi-cat', 'khong-con-goi-y', 'la-hoan'];
  const cau = ma.map((m) => HD.cauLoiGoiY(m));
  phep('H14 mỗi mã lỗi có câu, câu nào cũng có bản VI', cau.every((c) => c !== '' && translate('vi', c) !== c), cau.filter((c) => translate('vi', c) === c).join(' | '));
  phep('H15 ô nhận gợi ý: ô RỖNG đầu tiên, hết ô rỗng thì ô đầu', HD.oNhanGoiY(['A', 'B'], { A: 'x' }) === 'B' && HD.oNhanGoiY(['A', 'B'], { A: 'x', B: 'y' }) === 'A' && HD.oNhanGoiY([], {}) === null);
}

console.log(`\n${hong.length === 0 ? '✓' : '✗'} check:vlm:json — ${soPhep - hong.length}/${soPhep} phép${PHA ? ' (LLM_PHA=1: đối chứng đỏ)' : ''}`);
if (hong.length > 0) process.exit(1);
