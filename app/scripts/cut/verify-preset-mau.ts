/**
 * GATE PRESET MÀU FAST CUT — hợp đồng + giao diện thật + SỐ ĐO thật.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO GATE NÀY TỒN TẠI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Preset là một cú bấm ghi ĐÈ ba trường màu của (có thể) ba mươi clip cùng lúc. Ba kiểu hỏng
 * của nó đều IM LẶNG — không toast, không đỏ, chỉ sai ở file ra sau bốn mươi phút render:
 *
 *   1. SỐ TRONG PRESET KHÔNG PHẢI SỐ MÀ ARGV DÙNG. Preset nằm trong `localStorage` (sửa tay
 *      được, bản cũ ghi được). Một `phoiSang: 0.30000000000000004` lọt vào clip thì màn hình
 *      hiện «0.3» còn `mauSteps` làm tròn về 0 — clip stale vĩnh viễn. Tầng A canh.
 *   2. ÁP PRESET KHÔNG RA ĐÚNG PRESET. Hợp đồng chép của Retouch: «áp preset X luôn cho ra
 *      đúng X», nên preset không mang LUT phải GỠ LUT của clip đích. Bỏ sót vế ấy thì hai clip
 *      cùng một preset ra hai cái nhìn. Tầng B canh, bằng store thật.
 *   3. TÁM PRESET ĐÓNG KÈM KHÔNG LÀM ĐÚNG CÁI TÊN NÓ MANG. «Nắng chiều» mà lạnh đi, «Nét căng»
 *      mà không nét thêm — không phép so bit nào bắt được, chỉ pixel bắt được. Tầng C canh, chạy
 *      CHÍNH `chuoiChinhMau` qua CHÍNH ffmpeg sidecar.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐỐI CHỨNG: MỘT ÂM, MỘT DƯƠNG, ĐO CÙNG LƯỢT
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * A pixel measurement easily gives nice numbers because the instrument is broken (§C-39 of
 * `docs/BAY-NATIVE.md`). So layer C always measures two samples outside the preset list, in the
 * SAME run with the SAME instrument:
 *   · ÂM — preset rỗng: `chuoiChinhMau` phải trả 0 mắt lọc, và khung ra phải TRÙNG MD5 khung
 *     gốc. Ra khác 0 ⇒ luật «0 là không có gì» đã vỡ (và cả kho clip đã cắt thành stale).
 *   · DƯƠNG — `baoHoa: 100`: Δbão-hoà phải ≥ 0,05. Ra 0 ⇒ MÁY ĐO HỎNG, mọi số của lượt này vô
 *     giá trị, và gate đỏ với đúng câu ấy thay vì báo «tám preset đều ổn».
 *
 * KHUNG ĐO TỰ SINH (không cần kho asset, nên gate chạy được trên máy trắng): `testsrc2` cho
 * vùng chi tiết + ba ô da phẳng lấy ĐÚNG màu da trung bình đo được trên bốn khung hình thật của
 * studio. Nhờ hai vùng tách bạch, phép thử «da ấm lên» không phải đoán pixel nào là da.
 *
 * Chạy: npm run check:cut:presetmau     (1,2 s đo được, cần sidecar ffmpeg)
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
/* Kiểu thôi (bị xoá lúc biên dịch), nên import TĨNH ở đây không kéo module nào vào trước jsdom. */
import type { ChinhMau } from '../../src/cut/engine/types';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..', '..');
const FFMPEG = join(APP, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

let failed = 0;
let passed = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label} — ${detail}`);
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * MÁY ĐO
 * ══════════════════════════════════════════════════════════════════════════════════════════ */

const RONG = 480;
/**
 * BA DẢI, mỗi dải trả lời một loại câu hỏi — và chúng phải TÁCH BẠCH, không trộn:
 *   · CHI TIẾT (`testsrc2`, 270 hàng) — sáng/tối, bão hoà, và |Laplacian| (núm `net`).
 *   · DA (ba ô phẳng, 60 hàng) — mọi câu về màu da, không phải đoán pixel nào là da.
 *   · SÁNG (một ô phẳng 245/255, 30 hàng) — chỗ DUY NHẤT đo được «cắt trắng». Không có dải này
 *     thì hai bộ số `phoiSang 8` và `phoiSang 18` cùng ra 0,00% cắt trên khung đo, và phép đối
 *     chứng so sánh ở cuối tầng C không phân biệt được cái gì (đã gặp thật, 08/09).
 *     245 chọn bằng số học chứ không bằng cảm giác: `eq=brightness` cộng `0,3·k` trên dải 0…1,
 *     nên `phoiSang 8` cộng 6,1 mức (245 → 251, chưa chạm trần) còn `phoiSang 18` cộng 13,8 mức
 *     (245 → 259, CHẠM). Đúng cái ranh giới mà quyết định «dồn việc sang `vungToi`» nằm trên.
 */
const CAO_CHI_TIET = 270;
const CAO_DA = 60;
const CAO_SANG = 30;
const CAO = CAO_CHI_TIET + CAO_DA + CAO_SANG;

/**
 * BA MÀU DA của khung đo — KHÔNG bịa: đây là RGB trung bình của vùng da trên ba trong bốn khung
 * hình thật đã đo đêm 08/09 (V1 184/138/119 · V6 216/181/154 · V10 199/161/141). Một ô da bịa
 * theo trí nhớ («cứ cam cam là da») nằm sai chỗ trên trục lục↔tím, và phép thử sắc ám sẽ đo một
 * thứ không tồn tại trong footage của studio.
 */
const MAU_DA = ['0xB88A77', '0xD8B59A', '0xC7A18D'];

/** Khung đo thô RGB24, đã đi qua cụm chỉnh màu thật (hoặc gốc khi `mau` rỗng). */
async function khungDo(
  chuoiChinhMau: (mau: ChinhMau | null | undefined, vao: string, ra: string) => string[],
  mau: ChinhMau | null,
): Promise<Buffer> {
  const cum = chuoiChinhMau(mau && Object.keys(mau).length > 0 ? mau : null, 'v0', 'vmau');
  const vao = cum.length > 0 ? 'vmau' : 'v0';
  const chains = [
    // Khung ĐO dựng ngay trong filtergraph: không file tạm, không phụ thuộc kho asset.
    `[0:v][1:v][2:v]hstack=inputs=3[da]`,
    /* HẠ BÃO HOÀ CỦA `testsrc2` XUỐNG 0,35 — và đây KHÔNG phải trang trí, nó là điều kiện để máy
       đo còn đo được. `testsrc2` nguyên bản là các ô màu BÃO HOÀ HẾT CỠ: đo ra bão-hoà trung
       bình 0,987, nên núm Bão hoà +100 (đối chứng DƯƠNG) chỉ nhích được +0,007 — trần đã chạm,
       và cả lượt đo sẽ báo «máy đo hỏng». Bốn khung hình thật của studio đo ra 0,094…0,301, nên
       0,35 là dải mà footage thật sống, chứ không phải một con số vặn cho gate xanh.
       `eq` này chạy TRƯỚC cụm chỉnh màu (nó dựng khung đo, không nằm trong phép thử). */
    `[4:v]eq=saturation=0.35:contrast=0.9[ct]`,
    `[ct][da][3:v]vstack=inputs=3[v0]`,
    ...cum,
    `[${vao}]format=rgb24[vout]`,
  ];
  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...MAU_DA.flatMap((c) => ['-f', 'lavfi', '-i', `color=c=${c}:s=${RONG / 3}x${CAO_DA}:d=1`]),
    '-f', 'lavfi', '-i', `color=c=0xF5F5F5:s=${RONG}x${CAO_SANG}:d=1`,
    '-f', 'lavfi', '-i', `testsrc2=s=${RONG}x${CAO_CHI_TIET}:d=1`,
    '-frames:v', '1',
    '-filter_complex', chains.join(';'),
    '-map', '[vout]',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
  ];
  const { stdout } = await run(FFMPEG, args, { maxBuffer: 1 << 28, encoding: 'buffer' });
  return stdout as unknown as Buffer;
}

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

interface SoDo {
  Y: number;
  sat: number;
  /**
   * Chênh lệch kênh TUYỆT ĐỐI trung bình (max−min, tính bằng mức 0…255) trên dải chi tiết.
   *
   * Có nó vì `sat` = (max−min)/max KHÔNG dùng được để hỏi «đã xám hẳn chưa»: ở pixel tối, mx=3
   * mn=2 cho sat 0,33 chỉ vì một mức làm tròn của vòng YUV↔RGB. Đo `eq=saturation=0` bằng `sat`
   * ra 0,036 — không phải vì còn màu, mà vì máy đo hỏi sai câu. Chênh lệch tuyệt đối thì không
   * phóng đại vùng tối, và «xám» có một con số thật: ≈ 1 mức.
   */
  chroma: number;
  /** |Laplacian| trung bình trên kênh sáng — chỉ số DUY NHẤT bắt được núm `net`. */
  net: number;
  da: { r: number; g: number; b: number };
  /** % pixel MỚI chạm trần 255 (mất chi tiết vùng sáng) và MỚI chạm đáy 0. */
  catMoi: number;
  denMoi: number;
  /** |Δ| trung bình mỗi kênh so với khung gốc — «preset này có làm gì không». */
  dTB: number;
}

function doKhung(buf: Buffer, goc: Buffer | null): SoDo {
  const nChiTiet = RONG * CAO_CHI_TIET;
  let sY = 0, sSat = 0, sChroma = 0, dTong = 0;
  for (let p = 0; p < nChiTiet; p++) {
    const i = p * 3;
    const r = buf[i], g = buf[i + 1], b = buf[i + 2];
    sY += luma(r, g, b);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sSat += mx === 0 ? 0 : (mx - mn) / mx;
    sChroma += mx - mn;
    if (goc) {
      dTong += (Math.abs(r - goc[i]) + Math.abs(g - goc[i + 1]) + Math.abs(b - goc[i + 2])) / 3;
    }
  }

  /* CẮT TRẮNG / BẸT ĐEN đếm trên CẢ khung (gồm dải sáng 245) — đó là chỗ duy nhất chúng xảy ra,
     và một phép đếm chỉ nhìn dải chi tiết là một phép đếm luôn ra 0,00%. */
  const nTong = RONG * CAO;
  let catMoi = 0, denMoi = 0;
  if (goc) {
    for (let p = 0; p < nTong; p++) {
      const i = p * 3;
      const tran = buf[i] === 255 || buf[i + 1] === 255 || buf[i + 2] === 255;
      const day = buf[i] === 0 && buf[i + 1] === 0 && buf[i + 2] === 0;
      const tranGoc = goc[i] === 255 || goc[i + 1] === 255 || goc[i + 2] === 255;
      const dayGoc = goc[i] === 0 && goc[i + 1] === 0 && goc[i + 2] === 0;
      if (tran && !tranGoc) catMoi++;
      if (day && !dayGoc) denMoi++;
    }
  }

  // Nét chỉ đo trên vùng chi tiết: ba ô da phẳng có |Laplacian| = 0 nên trộn vào là pha loãng.
  let lap = 0, dem = 0;
  for (let y = 1; y < CAO_CHI_TIET - 1; y++) {
    for (let x = 1; x < RONG - 1; x++) {
      const p = y * RONG + x;
      const Yp = luma(buf[p * 3], buf[p * 3 + 1], buf[p * 3 + 2]);
      const Yl = luma(buf[(p - 1) * 3], buf[(p - 1) * 3 + 1], buf[(p - 1) * 3 + 2]);
      const Yr = luma(buf[(p + 1) * 3], buf[(p + 1) * 3 + 1], buf[(p + 1) * 3 + 2]);
      const Yu = luma(buf[(p - RONG) * 3], buf[(p - RONG) * 3 + 1], buf[(p - RONG) * 3 + 2]);
      const Yd = luma(buf[(p + RONG) * 3], buf[(p + RONG) * 3 + 1], buf[(p + RONG) * 3 + 2]);
      lap += Math.abs(4 * Yp - Yl - Yr - Yu - Yd);
      dem++;
    }
  }

  let dr = 0, dg = 0, db = 0;
  const nDa = RONG * CAO_DA;
  for (let p = nChiTiet; p < nChiTiet + nDa; p++) {
    dr += buf[p * 3]; dg += buf[p * 3 + 1]; db += buf[p * 3 + 2];
  }

  return {
    Y: sY / nChiTiet,
    sat: sSat / nChiTiet,
    net: lap / dem,
    da: { r: dr / nDa, g: dg / nDa, b: db / nDa },
    chroma: sChroma / nChiTiet,
    catMoi: (100 * catMoi) / nTong,
    denMoi: (100 * denMoi) / nTong,
    dTB: goc ? dTong / nChiTiet : 0,
  };
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
 * ĐIỀU TÁM PRESET ĐÓNG KÈM TỰ HỨA — mỗi cái một câu, và câu ấy phải ĐO ĐƯỢC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Phần lớn là phép thử DẤU (sáng lên / ấm lên / nét hơn), không phải ngưỡng: một ngưỡng số là
 * thứ người sau nới ra cho xanh, còn dấu thì hoặc đúng hoặc sai. Chỗ nào cần biên độ thì lấy
 * biên độ TỐI THIỂU đọc được bằng mắt (≈1/255 trên trung bình vùng), không lấy số vừa khít.
 */
const HUA: Record<string, { cau: string; dat: (s: SoDo, g: SoDo) => boolean }> = {
  'goc:trong-treo': {
    cau: 'sáng lên thật (ΔY ≥ +2) mà không đổi chiều bão hoà',
    dat: (s, g) => s.Y - g.Y >= 2,
  },
  'goc:da-am': {
    cau: 'da ẤM lên: đỏ tăng ≥ 3, lam giảm ≥ 3',
    dat: (s, g) => s.da.r - g.da.r >= 3 && g.da.b - s.da.b >= 3,
  },
  'goc:dien-anh-lanh': {
    cau: 'tối đi (ΔY < 0) và da LẠNH đi (đỏ−lam co lại)',
    dat: (s, g) => s.Y < g.Y && s.da.r - s.da.b < g.da.r - g.da.b,
  },
  'goc:nang-chieu': {
    cau: 'bão hoà tăng và da ấm lên (đỏ−lam nở ra ≥ 5)',
    dat: (s, g) => s.sat > g.sat && s.da.r - s.da.b - (g.da.r - g.da.b) >= 5,
  },
  'goc:trong-nha': {
    cau: 'sáng lên (ΔY ≥ +2) — vùng tối là chỗ nó nâng',
    dat: (s, g) => s.Y - g.Y >= 2,
  },
  'goc:net-cang': {
    cau: 'NÉT hơn ≥ 5% theo |Laplacian| (trung bình kênh gần như không đổi)',
    dat: (s, g) => s.net / g.net - 1 >= 0.05,
  },
  'goc:bac-mau': {
    cau: 'mềm đi (nét giảm) và nhạt đi (bão hoà giảm)',
    dat: (s, g) => s.net < g.net && s.sat < g.sat,
  },
  'goc:den-trang': {
    /* Đo bằng CHÊNH LỆCH KÊNH TUYỆT ĐỐI, không bằng `sat` — xem chú thích trường `chroma`. Ngưỡng
       3/255 là mức làm tròn của vòng YUV↔RGB, không phải một con số vặn cho xanh: khung gốc đo
       ra 88 mức, tức đây là hai bậc độ lớn khác nhau. */
    cau: 'xám THẬT: chênh lệch kênh ≤ 3/255 trên cả dải chi tiết lẫn ô da',
    dat: (s) => s.chroma <= 3 && Math.max(s.da.r, s.da.g, s.da.b) - Math.min(s.da.r, s.da.g, s.da.b) <= 3,
  },
};

async function main(): Promise<void> {
  console.log('\n═══ PRESET MÀU FAST CUT (N9): hợp đồng · store thật · số đo qua ffmpeg\n');

  /* ── TẦNG A · HỢP ĐỒNG (không DOM, không ffmpeg) ────────────────────────────────────── */
  console.log('─── A · Hợp đồng của preset: số phải là số mà argv dùng');
  const { PRESET_MAU_GOC, chuanHoaPresetMau, laPresetGoc, presetRong, truongMauCuaClip } =
    await import('../../src/cut/core/presetMau');
  const { chinhMauCuaClip } = await import('../../src/cut/core/fingerprint');
  const { VI_MANH_CUT } = await import('../../src/lib/i18n.cut');

  check('tám preset đóng kèm có mặt', PRESET_MAU_GOC.length === 8, `${PRESET_MAU_GOC.length}`);
  check('id preset đóng kèm không trùng nhau',
    new Set(PRESET_MAU_GOC.map((p) => p.id)).size === PRESET_MAU_GOC.length);

  /* Bảng hằng số phải ĐÃ CHUẨN HOÁ SẴN. Một `net: -5` hay `phoiSang: 0` gõ nhầm vào bảng thì
     `chinhMauCuaClip` lặng lẽ bỏ nó lúc nung, và preset ấy hứa một núm mà file ra không mang. */
  for (const p of PRESET_MAU_GOC) {
    const chuan = chinhMauCuaClip({ mau: p.mau });
    check(`«${p.ten}» đã chuẩn hoá sẵn (chín núm sống sót nguyên vẹn qua chinhMauCuaClip)`,
      JSON.stringify(chuan) === JSON.stringify(p.mau), `${JSON.stringify(chuan)} ≠ ${JSON.stringify(p.mau)}`);
    check(`«${p.ten}» có bản dịch VI`, typeof VI_MANH_CUT[p.ten] === 'string', p.ten);
    check(`«${p.ten}» mang id đóng kèm`, laPresetGoc(p.id), p.id);
  }

  // Số thực từ file sửa tay phải bị NẮN, không bị nhận nguyên.
  const banTay = chuanHoaPresetMau({
    id: 'x', ten: ' Tay ', lutId: 'khong-co-that/abc.cube', lutCuong: 0.4567,
    mau: { phoiSang: 0.30000000000000004, tuongPhan: 12.7, net: -5, khoaLa: 9 } as never,
  });
  check('preset sửa tay: tên trim, núm làm tròn, núm 0 biến mất, khoá lạ bị loại',
    banTay?.ten === 'Tay' && JSON.stringify(banTay?.mau) === JSON.stringify({ tuongPhan: 13 }),
    JSON.stringify(banTay));
  check('preset trỏ vào LUT KHÔNG CÓ THẬT ⇒ lutId về null (ffmpeg bỏ CẢ CLIP nếu .cube vắng)',
    banTay?.lutId === null && banTay?.lutCuong === null, JSON.stringify(banTay));
  check('preset rỗng đọc từ đĩa ⇒ null (không sống lại thành một nút chỉ biết xoá màu)',
    chuanHoaPresetMau({ id: 'y', ten: 'Rỗng', mau: { phoiSang: 0 } }) === null);
  check('preset thiếu tên / thiếu id ⇒ null',
    chuanHoaPresetMau({ id: 'z', ten: '  ' }) === null && chuanHoaPresetMau({ ten: 'A' }) === null);
  check('presetRong nói đúng về clip chưa cân màu',
    presetRong(truongMauCuaClip({ lutId: null, lutCuong: null, mau: null })));
  check('cường độ LUT mồ côi (không có lutId) không được giữ lại',
    truongMauCuaClip({ lutId: null, lutCuong: 0.5, mau: null }).lutCuong === null);

  /* ── TẦNG B · STORE THẬT (jsdom, vì store chạm window) ──────────────────────────────── */
  console.log('\n─── B · Store thật: lưu · áp · áp cả vùng chọn · xoá');
  const { moMoiTruong, bamTrai } = await import('./dom-that');
  const { win } = moMoiTruong();
  const { useStore } = await import('../../src/cut/store/useStore');

  const NGUON = { path: '/tmp/n9-nguon.mp4', name: 'n9.mp4', sizeBytes: 1 };
  const s = useStore.getState();
  s.clearAll();
  s.setSourceRef(NGUON);
  s.loadSourceClip(NGUON.name, 120);
  s.splitSegmentAt(useStore.getState().segments[0].id, 40);
  s.splitSegmentAt(useStore.getState().segments[1].id, 80);
  const [c1, c2] = useStore.getState().segments;
  check('dàn cảnh: ba clip thật trên timeline', useStore.getState().segments.length === 3);

  // Cân màu clip 1 rồi cất thành preset.
  useStore.getState().updateSegment(c1.id, { mau: { phoiSang: 9, nhietMau: -14 }, lutId: null });
  useStore.getState().saveMauPreset(c1.id, '  Cưới trong nhà  ');
  const luu = useStore.getState().mauPresets;
  check('lưu preset từ clip: đúng một preset, tên đã trim',
    luu.length === 1 && luu[0].ten === 'Cưới trong nhà', JSON.stringify(luu));
  check('preset chụp đúng chín núm của clip',
    JSON.stringify(luu[0].mau) === JSON.stringify({ phoiSang: 9, nhietMau: -14 }),
    JSON.stringify(luu[0].mau));

  // Trùng tên là GHI ĐÈ, không đẻ bản thứ hai cùng tên.
  useStore.getState().updateSegment(c1.id, { mau: { phoiSang: 20 } });
  useStore.getState().saveMauPreset(c1.id, 'Cưới trong nhà');
  check('lưu trùng tên ⇒ ghi đè, giữ nguyên id (không hai dòng cùng tên)',
    useStore.getState().mauPresets.length === 1 &&
      useStore.getState().mauPresets[0].id === luu[0].id &&
      useStore.getState().mauPresets[0].mau?.phoiSang === 20,
    JSON.stringify(useStore.getState().mauPresets));

  // Clip chưa cân gì thì không lưu được — không có preset rỗng nào ra đời.
  useStore.getState().saveMauPreset(c2.id, 'Rỗng');
  check('clip chưa cân màu ⇒ KHÔNG tạo được preset rỗng',
    useStore.getState().mauPresets.length === 1);

  /* HỢP ĐỒNG «áp X ra đúng X»: clip đích đang mang LUT, preset thì không — LUT phải BIẾN MẤT. */
  useStore.getState().updateSegment(c2.id, { lutId: 'film-luts/A.cube', lutCuong: 0.5 });
  useStore.getState().applyMauPreset(useStore.getState().mauPresets[0].id, c2.id);
  const sauAp = useStore.getState().segments.find((x) => x.id === c2.id)!;
  check('áp preset KHÔNG có LUT lên clip ĐANG có LUT ⇒ LUT bị gỡ (không lai hai cái nhìn)',
    sauAp.lutId === null && sauAp.lutCuong === null, `${sauAp.lutId} @ ${sauAp.lutCuong}`);
  check('áp preset ghi đúng chín núm', sauAp.mau?.phoiSang === 20, JSON.stringify(sauAp.mau));

  // Preset đóng kèm áp được y như preset người dùng.
  useStore.getState().applyMauPreset('goc:den-trang', c2.id);
  check('preset đóng kèm áp được (Đen trắng ⇒ baoHoa −100)',
    useStore.getState().segments.find((x) => x.id === c2.id)?.mau?.baoHoa === -100);

  /* VÙNG CHỌN NHIỀU: một cú bấm, MỘT bước hoàn tác. Đây là vế dễ hỏng nhất — `updateSegment`
     gọi ba mươi lần cũng «chạy được», chỉ là ⌘Z phải bấm ba mươi lần mới về được chỗ cũ. */
  useStore.setState({ selectedSegmentIds: [c1.id, c2.id] });
  const truocLo = useStore.getState().segments.map((x) => JSON.stringify(x.mau)).join('|');
  useStore.getState().applyMauPreset('goc:nang-chieu', c1.id);
  const sauLo = useStore.getState().segments;
  check('bấm preset khi đang chọn 2 clip ⇒ CẢ HAI đổi',
    sauLo.find((x) => x.id === c1.id)?.mau?.nhietMau === 22 &&
      sauLo.find((x) => x.id === c2.id)?.mau?.nhietMau === 22);
  check('clip thứ ba (ngoài vùng chọn) KHÔNG bị đụng',
    sauLo[2].mau == null, JSON.stringify(sauLo[2].mau));
  useStore.getState().undo();
  check('MỘT bước hoàn tác trả lại cả lô (không phải hai bước)',
    useStore.getState().segments.map((x) => JSON.stringify(x.mau)).join('|') === truocLo,
    useStore.getState().segments.map((x) => JSON.stringify(x.mau)).join('|'));

  // Xoá: preset người dùng xoá được, preset đóng kèm thì không.
  useStore.getState().deleteMauPreset('goc:den-trang');
  check('preset ĐÓNG KÈM không xoá được', PRESET_MAU_GOC.length === 8);
  useStore.getState().deleteMauPreset(useStore.getState().mauPresets[0].id);
  check('preset người dùng xoá được', useStore.getState().mauPresets.length === 0);

  /* ── TẦNG C · SỐ ĐO THẬT ────────────────────────────────────────────────────────────── */
  console.log('\n─── C · Số đo qua CHÍNH `chuoiChinhMau` + ffmpeg sidecar (khung tự sinh)');
  const { chuoiChinhMau } = await import('../../src/cut/engine/ffmpegArgs');

  const goc = await khungDo(chuoiChinhMau, null);
  const gocSo = doKhung(goc, null);
  const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');
  console.log(
    `    khung gốc: Y=${gocSo.Y.toFixed(1)} bão-hoà=${gocSo.sat.toFixed(3)} nét=${gocSo.net.toFixed(2)} ` +
    `da=(${gocSo.da.r.toFixed(0)},${gocSo.da.g.toFixed(0)},${gocSo.da.b.toFixed(0)}) md5=${md5(goc).slice(0, 8)}`,
  );

  // ĐỐI CHỨNG ÂM — và nó là hai phép, không một: argv rỗng VÀ pixel trùng bit.
  check('đối chứng ÂM (argv): preset rỗng ⇒ 0 mắt lọc («0 là không có gì»)',
    chuoiChinhMau(null, 'a', 'b').length === 0 && chuoiChinhMau({}, 'a', 'b').length === 0);
  const rong = await khungDo(chuoiChinhMau, {});
  check('đối chứng ÂM (pixel): khung không-chỉnh TRÙNG MD5 khung gốc',
    md5(rong) === md5(goc), `${md5(rong).slice(0, 8)} ≠ ${md5(goc).slice(0, 8)}`);

  // ĐỐI CHỨNG DƯƠNG — ra 0 nghĩa là máy đo hỏng, không phải preset hiền.
  const duong = doKhung(await khungDo(chuoiChinhMau, { baoHoa: 100 }), goc);
  const mayDoSong = duong.sat - gocSo.sat >= 0.05 && duong.dTB >= 1;
  check('đối chứng DƯƠNG: baoHoa +100 làm Δbão-hoà ≥ 0,05 (máy đo còn sống)',
    mayDoSong, `Δsat=${(duong.sat - gocSo.sat).toFixed(3)} ΔTB=${duong.dTB.toFixed(2)}`);
  if (!mayDoSong) {
    console.log('\n✗ MÁY ĐO HỎNG — vứt cả lượt C, không đọc số nào dưới đây.');
    failed += 1;
  } else {
    for (const p of PRESET_MAU_GOC) {
      const so = doKhung(await khungDo(chuoiChinhMau, p.mau), goc);
      console.log(
        `    «${p.ten}»: ΔTB=${so.dTB.toFixed(2)} ΔY=${(so.Y - gocSo.Y).toFixed(1)} ` +
        `Δsat=${(so.sat - gocSo.sat).toFixed(3)} chroma=${so.chroma.toFixed(1)} nét=${((so.net / gocSo.net - 1) * 100).toFixed(0)}% ` +
        `daΔ=(${(so.da.r - gocSo.da.r).toFixed(1)},${(so.da.g - gocSo.da.g).toFixed(1)},${(so.da.b - gocSo.da.b).toFixed(1)}) ` +
        `cắtMới=${so.catMoi.toFixed(2)}% đenMới=${so.denMoi.toFixed(2)}%`,
      );
      check(`«${p.ten}» LÀM một cái gì đó (ΔTB ≥ 1/255)`, so.dTB >= 1, `ΔTB=${so.dTB.toFixed(2)}`);
      const hua = HUA[p.id];
      check(`«${p.ten}» ${hua.cau}`, hua.dat(so, gocSo), 'số ở dòng trên');
      /* Không preset nào được BẸT ĐEN: mất vùng tối là mất thứ không lấy lại được ở hậu kỳ, và
         nó không có trong lời hứa của bất kỳ cái tên nào trong tám cái. */
      check(`«${p.ten}» không bẹt đen (< 0,5% pixel mới chạm đáy)`, so.denMoi < 0.5,
        `${so.denMoi.toFixed(2)}%`);
    }

    /* ĐỐI CHỨNG SO SÁNH — ghim lại đúng QUYẾT ĐỊNH đo được đêm 08/09, không phải một ngưỡng.
       «Trong nhà thiếu sáng» bản đầu nâng bằng `phoiSang 18`; bản chốt dồn việc sang `vungToi`
       vì `curves` không chạm được trần. Ai sửa lại thành `phoiSang` cao sẽ đỏ ngay tại đây. */
    const banBiLoai = doKhung(
      await khungDo(chuoiChinhMau, { phoiSang: 18, baoHoa: 8, vungToi: 22, net: 12 }), goc);
    const banChot = doKhung(
      await khungDo(chuoiChinhMau, PRESET_MAU_GOC.find((p) => p.id === 'goc:trong-nha')!.mau),
      goc);
    check('«Trong nhà thiếu sáng» bản chốt CẮT TRẮNG ít hơn bản `phoiSang 18` đã bị loại',
      banChot.catMoi < banBiLoai.catMoi,
      `chốt ${banChot.catMoi.toFixed(2)}% vs loại ${banBiLoai.catMoi.toFixed(2)}%`);
    check('… mà vẫn sáng lên thật (ΔY ≥ +2)', banChot.Y - gocSo.Y >= 2,
      `ΔY=${(banChot.Y - gocSo.Y).toFixed(1)}`);
  }

  /* ── TẦNG D · BẤM THẬT TRÊN GIAO DIỆN ────────────────────────────────────────────────
     Ba tầng trên đều xanh được với một khay preset KHÔNG AI BẤM TỚI ĐƯỢC. Tầng này dựng
     `BangChonMau` trong jsdom và bấm bằng CHUỖI SỰ KIỆN THẬT (`bamTrai`: pointerdown → mousedown
     → pointerup → mouseup → click, xem `dom-that.ts`) — đúng loại phép thử đã bắt được bug bảng
     màu chuột phải 21/08, thứ mà một cú `dispatch('click')` thẳng vào nút không bao giờ thấy. */
  console.log('\n─── D · Bấm THẬT: mở khay → bấm một preset → clip đổi màu');
  {
    const React = await import('react');
    const { act } = React;
    const { createRoot } = await import('react-dom/client');
    const { BangChonMau } = await import('../../src/cut/components/BangChonMau');

    const clipUI = useStore.getState().segments[0];
    useStore.setState({ selectedSegmentIds: [] });
    useStore.getState().updateSegment(clipUI.id, { mau: null, lutId: null, lutCuong: null });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(React.createElement(BangChonMau, { clip: useStore.getState().segments[0] }));
    });

    // Khay ĐÓNG lúc đầu — nếu nó mở sẵn thì chín thanh trượt và cặp ô mẫu bị đẩy khỏi màn.
    check('D1 · khay preset đóng lúc đầu, chỉ có một cửa mở',
      host.querySelector('[data-preset-mau]') === null &&
        host.querySelector('[data-preset-open]') !== null);

    await act(async () => {
      bamTrai(win, host.querySelector('[data-preset-open]') as Element);
    });
    const nut = host.querySelectorAll('[data-preset-mau]');
    check('D2 · mở khay ra thấy đủ tám preset đóng kèm', nut.length === PRESET_MAU_GOC.length,
      `${nut.length} nút`);
    check('D3 · nhãn hiện BẢN VIỆT, không phải khoá tiếng Anh',
      (host.querySelector('[data-preset-mau="goc:nang-chieu"]') as Element | null)?.textContent ===
        VI_MANH_CUT['Golden hour'],
      String((host.querySelector('[data-preset-mau="goc:nang-chieu"]') as Element | null)?.textContent));

    await act(async () => {
      bamTrai(win, host.querySelector('[data-preset-mau="goc:den-trang"]') as Element);
    });
    check('D4 · bấm «Đen trắng» ⇒ clip nhận đúng bộ núm của preset',
      JSON.stringify(useStore.getState().segments[0].mau) ===
        JSON.stringify(PRESET_MAU_GOC.find((p) => p.id === 'goc:den-trang')!.mau),
      JSON.stringify(useStore.getState().segments[0].mau));

    /* Nút Lưu phải XÁM khi clip chưa có màu gì — nếu không, người dùng gõ một cái tên rồi bấm và
       không có gì xảy ra, kiểu từ chối tệ nhất (im lặng). Ở đây clip VỪA nhận preset nên nút
       phải SÁNG; ta thử cả hai chiều trên cùng một khay. */
    /* VẼ LẠI với clip MỚI của store — đúng việc mà cha nó làm: `BangThuocTinhClip` suy `clip` ra
       từ `segments` mỗi lượt vẽ (dòng 135), nên nó không bao giờ cầm một bản chụp cũ. Giữ bản
       chụp cũ ở đây là phép thử tự dựng một cái bẫy không có trong app rồi kêu app sai. */
    await act(async () => {
      root.render(React.createElement(BangChonMau, { clip: useStore.getState().segments[0] }));
    });
    check('D5 · clip ĐÃ có màu ⇒ ô tên preset mở cho gõ',
      (host.querySelector('input[placeholder]') as HTMLInputElement | null)?.disabled === false,
      String((host.querySelector('input[placeholder]') as HTMLInputElement | null)?.disabled));
    await act(async () => {
      useStore.getState().updateSegment(useStore.getState().segments[0].id, { mau: null });
      root.render(React.createElement(BangChonMau, { clip: useStore.getState().segments[0] }));
    });
    check('D6 · clip KHÔNG còn màu ⇒ ô tên khoá lại (không hứa một cú lưu không xảy ra)',
      (host.querySelector('input[placeholder]') as HTMLInputElement | null)?.disabled === true,
      String((host.querySelector('input[placeholder]') as HTMLInputElement | null)?.disabled));

    await act(async () => root.unmount());
  }

  console.log('\n─── E · Nguồn giữ những lời hứa mà một cú bấm không chứng minh được');
  const { readFileSync } = await import('node:fs');
  const tsx = readFileSync(join(APP, 'src', 'cut', 'components', 'BangChonMau.tsx'), 'utf8');
  check('E1 · gọi đủ ba hành động của store',
    tsx.includes('applyMauPreset') && tsx.includes('saveMauPreset') && tsx.includes('deleteMauPreset'));
  check('E2 · NÓI RA khi một cú bấm ăn cả vùng chọn (dòng đếm clip)',
    tsx.includes('Applies to all {n} selected clips.'));
  check('E3 · xoá preset phải hỏi lại (ConfirmPopover, khuôn Retouch)', tsx.includes('ConfirmPopover'));

  /* E4 — BA CHỖ trong `host.ts`, và thiếu chỗ nào cũng hỏng IM LẶNG theo một kiểu riêng: thiếu
     lúc NẠP thì mở app lại là kho preset trống; thiếu ở phép so của subscriber thì lưu một
     preset không đánh thức lượt ghi (mất khi tắt app, trừ khi vô tình đổi một thiết lập khác);
     thiếu ở gói ghi thì ghi đè blob bằng một bản KHÔNG có preset. Không cái nào có toast. */
  const host = readFileSync(join(APP, 'src', 'cut', 'host.ts'), 'utf8');
  check('E4 · host.ts nối preset màu đủ ba chỗ: nạp · đánh thức · ghi',
    host.includes('restored.mauPresets') &&
      host.includes('state.mauPresets === previous.mauPresets') &&
      host.includes('mauPresets: latest.mauPresets'));

  console.log(
    failed === 0
      ? `\n✓ Preset màu Fast Cut: ${passed} phép xanh — hợp đồng, store, số đo (kèm đối chứng âm/dương) và cửa giao diện.`
      : `\n✗ ${failed} phép ĐỎ / ${passed + failed}.`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

void main();
