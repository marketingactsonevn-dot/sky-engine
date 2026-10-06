/**
 * CỔNG «TỰ VỪA KHUNG» — timeline Fast Cut phải tự vừa tư liệu mới nạp, và phải IM khi người
 * dùng đã tự đổi zoom.  `npm run check:cut:vuakhung`
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 *
 * BỆNH ĐANG CANH (đo 30/08/2026, Chrome thật, dev server, cửa sổ 1440×900 — không phải jsdom):
 *   · bản cài mới có `timelineZoom = 40` ⇒ `zoomToPixelsPerSecond(40) = 0,681 px/s`. Thả 3 video
 *     6,016 s vào Fast Cut: mỗi clip đáng **4,1 px**. Thẻ clip có bề rộng tối thiểu nên ba thẻ
 *     được vẽ CHỒNG LÊN NHAU ở x = 160 / 164 / 168; thước trải **5 phút** cho **18 giây** tư
 *     liệu. Không đọc được tên clip, không đặt được đầu đọc, tay trim rộng 3,2 px. Muốn làm bất
 *     cứ việc gì phải tự tìm nút VỪA KHUNG trước — một cú bấm bắt buộc, mỗi lần nạp.
 *   · chiều ngược cũng sai: `timelineZoom` được `services/settingsService.ts` NHỚ THEO MÁY, nên
 *     buổi sau mở ra với zoom của lô trước; lần này clip tràn khỏi khung. Một con số nhớ theo
 *     máy không thể đúng cho một tư liệu nó chưa từng thấy.
 *   Sau bản vá, cùng phép thử ấy trên Chrome thật: zoom 40 → **104**, ba clip hiện đủ tên + độ
 *   dài + tay trim; rồi đặt tay zoom = 150 và thả thêm nguồn thứ tư → zoom **vẫn 150**.
 *
 * VÌ SAO GATE NÀY ĐO MỘT HÀM THUẦN CHỨ KHÔNG DỰNG `<Timeline>`: §I-bis 15/16 — jsdom KHÔNG chạy
 * layout, `clientWidth` luôn 0, nên nhánh tự-vừa-khung sẽ KHÔNG BAO GIỜ chạy trong một gate
 * jsdom. Gate ấy sẽ xanh kể cả khi luật bị xoá sạch — tức một cái lưới không có răng. Quyết định
 * vì thế nằm ở `quyetDinhTuVuaKhung()` trong `src/cut/components/Timeline/zoom.ts`, và gate này
 * đo đúng nó. Phần DÂY NỐI (Timeline có thật sự gọi hàm ấy không) được canh riêng ở cuối file.
 */
import { readFileSync } from 'node:fs';

import {
  quyetDinhTuVuaKhung,
  zoomToFitSpan,
  zoomToPixelsPerSecond,
  type TinhHinhVuaKhung,
} from '../../src/cut/components/Timeline/zoom';

const failures: string[] = [];
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures.push(label);
};

/** Khung timeline thật đo được trên cửa sổ 1440 px (cột nhãn track chiếm phần còn lại). */
const KHUNG = 1315;
/** Mặc định của bản cài mới — `store/useStore.ts` và `settingsService.ts` cùng khai 40. */
const ZOOM_MAC_DINH = 40;

/** Dấu vân tay tư liệu: «những file nào, mỗi file dài bao nhiêu» — xem `TinhHinhVuaKhung`. */
const LO_MOT = 'src-1:120';
const LO_HAI = 'src-1:120|src-2:90';

const nen = (p: Partial<TinhHinhVuaKhung> = {}): TinhHinhVuaKhung => ({
  coTuLieu: true,
  beRongKhung: KHUNG,
  rulerSec: 60,
  zoomHienTai: ZOOM_MAC_DINH,
  zoomTaVuaGhi: null,
  conDuocTuVua: true,
  dauVetTuLieu: LO_MOT,
  dauVetDaVua: null,
  ...p,
});

console.log('\nTỰ VỪA KHUNG — timeline Fast Cut\n');

/* ── 1 · BỆNH: con số mặc định làm clip nhỏ tới mức không dùng được ────────────────────────── */
const ppsMacDinh = zoomToPixelsPerSecond(ZOOM_MAC_DINH);
const beRongClip6s = 6.016 * ppsMacDinh;
check(
  `bệnh còn tái hiện được: ở zoom mặc định ${ZOOM_MAC_DINH}, một clip 6 s chỉ đáng ${beRongClip6s.toFixed(1)} px`,
  beRongClip6s < 12,
  `đo được ${beRongClip6s.toFixed(1)} px — nếu con số này đã lớn thì đường cong zoom đã đổi, đọc lại gate`,
);

/* ── 2 · LƯỢT ĐẦU: có tư liệu + đã đo được khung ⇒ PHẢI vừa khung ──────────────────────────── */
const lanDau = quyetDinhTuVuaKhung(nen({ rulerSec: 60 }));
check('nạp tư liệu lần đầu thì tự vừa khung', lanDau.zoomMoi !== null, 'không ghi zoom nào');
check(
  'zoom tự ghi TRÙNG ĐÚNG con số nút VỪA KHUNG cho ra (một nguồn đáp án)',
  lanDau.zoomMoi === zoomToFitSpan(KHUNG, 60),
  `tự=${lanDau.zoomMoi} · nút=${zoomToFitSpan(KHUNG, 60)}`,
);
check(
  'sau lượt tự vừa khung, clip 6 s đã đủ rộng để đọc tên và nắm tay trim',
  6.016 * zoomToPixelsPerSecond(lanDau.zoomMoi ?? 0) > 60,
  `${(6.016 * zoomToPixelsPerSecond(lanDau.zoomMoi ?? 0)).toFixed(1)} px`,
);
check('lượt đầu vẫn giữ quyền tự vừa khung cho file kế tiếp', lanDau.conDuocTuVua, '');
check('lượt đầu nhớ lại đúng con số vừa ghi', lanDau.zoomTaVuaGhi === lanDau.zoomMoi, '');

/* ── 3 · NẠP LẦN LƯỢT NHIỀU FILE: mỗi lần thước dài ra thì vừa lại ─────────────────────────── */
const file2 = quyetDinhTuVuaKhung(
  nen({
    rulerSec: 120,
    zoomHienTai: lanDau.zoomMoi ?? 0,
    zoomTaVuaGhi: lanDau.zoomTaVuaGhi,
    // File thứ hai vào ⇒ dấu vân tay tư liệu ĐỔI. Đó là cò súng thật của luật này.
    dauVetTuLieu: LO_HAI,
    dauVetDaVua: lanDau.dauVetDaVua,
  }),
);
check(
  'thả file thứ hai (thước dài gấp đôi) thì vừa khung lại',
  file2.zoomMoi !== null && file2.zoomMoi < (lanDau.zoomMoi ?? 0),
  `zoomMoi=${file2.zoomMoi}`,
);

/* ── 4 · NGƯỜI DÙNG TỰ ĐỔI ZOOM ⇒ NHẢ QUYỀN, VĨNH VIỄN ─────────────────────────────────────── */
const sauTay = quyetDinhTuVuaKhung(
  nen({ rulerSec: 120, zoomHienTai: 150, zoomTaVuaGhi: lanDau.zoomMoi }),
);
check('người dùng tự kéo zoom thì lượt ấy KHÔNG bị ghi đè', sauTay.zoomMoi === null, `ghi ${sauTay.zoomMoi}`);
check('và quyền tự vừa khung bị nhả', sauTay.conDuocTuVua === false, '');
const themNguonSauTay = quyetDinhTuVuaKhung(
  nen({
    rulerSec: 300,
    zoomHienTai: 150,
    zoomTaVuaGhi: sauTay.zoomTaVuaGhi,
    conDuocTuVua: false,
    dauVetTuLieu: LO_HAI,
    dauVetDaVua: sauTay.dauVetDaVua,
  }),
);
check(
  'thả thêm nguồn SAU khi người dùng đã đặt tay thì vẫn im (không cãi tay người dùng)',
  themNguonSauTay.zoomMoi === null && themNguonSauTay.conDuocTuVua === false,
  `ghi ${themNguonSauTay.zoomMoi}`,
);

/* ── 5 · DỰ ÁN RỖNG TRỞ LẠI ⇒ NẠP LẠI QUYỀN ───────────────────────────────────────────────── */
const rong = quyetDinhTuVuaKhung(
  nen({ coTuLieu: false, conDuocTuVua: false, zoomTaVuaGhi: 104, dauVetDaVua: LO_HAI }),
);
check('đóng hết nguồn thì không ghi zoom', rong.zoomMoi === null, '');
check(
  'đóng hết nguồn thì NẠP LẠI quyền tự vừa khung cho lô sau',
  rong.conDuocTuVua === true && rong.zoomTaVuaGhi === null && rong.dauVetDaVua === null,
  'một lần dùng tay ở lô A không được tắt tự-vừa-khung của mọi lô về sau',
);
const loSau = quyetDinhTuVuaKhung(
  nen({
    rulerSec: 45,
    zoomHienTai: 150,
    conDuocTuVua: rong.conDuocTuVua,
    zoomTaVuaGhi: rong.zoomTaVuaGhi,
    dauVetDaVua: rong.dauVetDaVua,
  }),
);
check('lô sau lại tự vừa khung', loSau.zoomMoi !== null, '');

/* ── 6 · ĐỐI CHỨNG ÂM — những ca PHẢI im lặng ─────────────────────────────────────────────── */
check(
  'chưa đo được khung (lượt vẽ đầu, hoặc jsdom) thì không ghi gì và GIỮ quyền',
  (() => {
    const r = quyetDinhTuVuaKhung(nen({ beRongKhung: 0 }));
    return r.zoomMoi === null && r.conDuocTuVua === true;
  })(),
  '',
);
check(
  'thước dài 0 s thì không ghi gì',
  quyetDinhTuVuaKhung(nen({ rulerSec: 0 })).zoomMoi === null,
  '',
);
check(
  'zoom đã đúng bằng con số vừa khung thì KHÔNG ghi lại (không sinh vòng lặp vẽ)',
  quyetDinhTuVuaKhung(nen({ rulerSec: 60, zoomHienTai: zoomToFitSpan(KHUNG, 60) ?? 0 })).zoomMoi === null,
  '',
);

/* ── 6-bis · CÒ SÚNG LÀ TƯ LIỆU, KHÔNG PHẢI ĐỘ DÀI THƯỚC ──────────────────────────────────
   LỖI ① CỦA ĐẠI CA, 04/09 chiều: «thu gọn đoạn video 1 cho ngắn lại thì sau khi thu xong nó TỰ
   ĐỘNG BUNG RA LẠI, và nhảy thanh timeline tùm lum chỗ». Nguyên nhân thật KHÔNG nằm ở cú trim —
   store ghi đúng — mà ở chính luật này: nó nhận `rulerSec` làm cò súng, mà `rulerSec` tụt xuống
   sau MỌI cú trim/xoá/dời. Đo được trên jsdom (khung 1400, nguồn 120 s + 90 s): kéo mép phải
   clip 1 vào 20 s ⇒ thước 210 → 190 s ⇒ luật vừa khung lại ⇒ zoom 82 → 84 ⇒ pps +11,3 % ⇒ thẻ
   được vẽ lại 718 px thay vì 645 px. Đúng chữ «bung ra lại», kèm cả thước dời chỗ.

   Hai phép dưới đây là cái lưới: cùng một lô tư liệu thì luật phải IM, dù thước dài hay ngắn đi
   bao nhiêu; tư liệu mới vào thì lại vừa khung. */
const daVuaLoMot = quyetDinhTuVuaKhung(nen({ rulerSec: 210, dauVetDaVua: null }));
check(
  'lô mới: vừa khung một lần và ĐÓNG DẤU lô ấy',
  daVuaLoMot.zoomMoi !== null && daVuaLoMot.dauVetDaVua === LO_MOT,
  JSON.stringify(daVuaLoMot),
);
const sauKhiTrim = quyetDinhTuVuaKhung(
  nen({
    // Thước NGẮN ĐI 20 s vì người dựng vừa tỉa một clip — tư liệu thì y nguyên.
    rulerSec: 190,
    zoomHienTai: daVuaLoMot.zoomMoi ?? 0,
    zoomTaVuaGhi: daVuaLoMot.zoomTaVuaGhi,
    dauVetTuLieu: LO_MOT,
    dauVetDaVua: daVuaLoMot.dauVetDaVua,
  }),
);
check(
  'TRIM XONG THÌ KHÔNG VỪA KHUNG LẠI — thước ngắn đi không phải là tư liệu mới',
  sauKhiTrim.zoomMoi === null && sauKhiTrim.conDuocTuVua === true,
  `ghi zoom ${sauKhiTrim.zoomMoi} ⇒ thang đo đổi ngay sau cú thả tay: clip vừa tỉa BUNG RA LẠI`,
);
const themFileThat = quyetDinhTuVuaKhung(
  nen({
    rulerSec: 280,
    zoomHienTai: daVuaLoMot.zoomMoi ?? 0,
    zoomTaVuaGhi: daVuaLoMot.zoomTaVuaGhi,
    dauVetTuLieu: LO_HAI,
    dauVetDaVua: daVuaLoMot.dauVetDaVua,
  }),
);
check(
  '…nhưng THẢ THÊM MỘT FILE thì vẫn vừa khung như cũ (cái chốt không được khoá luôn cửa chính)',
  themFileThat.zoomMoi !== null && themFileThat.dauVetDaVua === LO_HAI,
  JSON.stringify(themFileThat),
);
check(
  'probe trả về độ dài thật của một nguồn cũng là tư liệu mới (thanh provisional 60 s → 6023 s)',
  quyetDinhTuVuaKhung(
    nen({
      rulerSec: 6023,
      zoomHienTai: daVuaLoMot.zoomMoi ?? 0,
      zoomTaVuaGhi: daVuaLoMot.zoomTaVuaGhi,
      dauVetTuLieu: 'src-1:6023',
      dauVetDaVua: LO_MOT,
    }),
  ).zoomMoi !== null,
  'dấu vân tay có mang độ dài từng nguồn nên probe muộn vẫn kích hoạt được',
);

check(
  'zoom vừa khung luôn nằm trong dải store kẹp (2…200) — hai bên không được lệch',
  (() => {
    // Master 4 tiếng: vừa khung «đúng» rơi xuống dưới 2, store sẽ kẹp về 2.
    const dai = quyetDinhTuVuaKhung(nen({ rulerSec: 4 * 3600 }));
    // Thước cực ngắn: vừa khung «đúng» vượt 200.
    const ngan = quyetDinhTuVuaKhung(nen({ rulerSec: 0.2 }));
    const trong = (z: number | null) => z === null || (z >= 2 && z <= 200);
    return trong(dai.zoomMoi) && trong(ngan.zoomMoi)
      && dai.zoomTaVuaGhi === dai.zoomMoi && ngan.zoomTaVuaGhi === ngan.zoomMoi;
  })(),
  'ghi một con số store không giữ ⇒ lượt sau luật tưởng người dùng vừa đổi zoom và tự nhả quyền',
);

/* ── 7 · DÂY NỐI — Timeline.tsx phải THẬT SỰ gọi luật này ──────────────────────────────────
   Không có phép này thì cả sáu nhóm trên vẫn xanh khi ai đó gỡ lời gọi khỏi component: một luật
   đúng mà không ai gọi là mã chết, và mã chết không chữa được cái bệnh 4,1 px ở trên. */
const timelineSrc = readFileSync(
  new URL('../../src/cut/components/Timeline/Timeline.tsx', import.meta.url),
  'utf8',
);
check(
  'Timeline.tsx có gọi quyetDinhTuVuaKhung()',
  /quyetDinhTuVuaKhung\s*\(/.test(timelineSrc),
  'component không còn gọi luật — luật thành mã chết',
);
check(
  'lời gọi ấy nhận bề rộng ĐO ĐƯỢC của khung (view.width), không phải một hằng số',
  /beRongKhung:\s*view\.width/.test(timelineSrc),
  'vừa khung theo một con số bịa thì kết quả không khớp nút VỪA KHUNG',
);
check(
  'và nhận CHÍNH rulerDuration mà nút VỪA KHUNG dùng',
  /rulerSec:\s*rulerDuration/.test(timelineSrc),
  'hai đường vừa khung sẽ cho hai kết quả khác nhau',
);
check(
  'và nhận DẤU VÂN TAY TƯ LIỆU dựng từ danh sách nguồn (không phải từ thước)',
  /dauVetTuLieu\b/.test(timelineSrc)
    && /probe\?\.durationSec/.test(timelineSrc)
    && /dauVetDaVua:\s*boNhoVuaKhung\.dauVetDaVua/.test(timelineSrc),
  'không có cò súng này thì mỗi cú trim lại vừa khung lại — clip vừa tỉa bung ra lại',
);

/* ── 8 · BỘ NHỚ CỦA LUẬT PHẢI SỐNG QUA MỘT LẦN UNMOUNT ─────────────────────────────────────
   HỒI QUY ĐÃ XẢY RA THẬT trong chính mũi này, bắt được bằng đo trên Chrome 30/08: bản vá đầu
   giữ hai con số trong `useRef`, mà `<Timeline>` thì UNMOUNT mỗi lần rời workspace Fast Cut.
   Kịch bản: nạp 2 video → tự vừa khung (104) → người dựng phóng lên 160 để tỉa → sang Retouch
   → quay lại → zoom bị kéo về **104**. Tức bản vá chữa một cái vấp rồi đẻ ra một cái tệ hơn.
   Sau khi dời bộ nhớ lên tầng mô-đun, đo lại cùng kịch bản: 160 · 160 (vòng qua Retouch) ·
   160 (vòng qua Download). Hai phép dưới đây giữ cho nó không lặng lẽ trở về `useRef`. */
/** Khối tham số của lời gọi luật — đọc THẲNG từ mã, để phép dưới soi đúng chỗ. */
const khoiThamSo = timelineSrc.match(/quyetDinhTuVuaKhung\(\{([\s\S]*?)\}\)/)?.[1] ?? '';
check(
  'bộ nhớ của luật KHÔNG đọc từ một ref của component (unmount là mất, cãi tay người dùng)',
  khoiThamSo.length > 0 && !/\.current\b/.test(khoiThamSo),
  `mọi ref reset mỗi lần đổi workspace — khối tham số hiện là: ${khoiThamSo.replace(/\s+/g, ' ').slice(0, 120)}`,
);
check(
  'bộ nhớ ấy là một object ở TẦNG MÔ-ĐUN, sống bằng tuổi phiên làm việc',
  /const\s+boNhoVuaKhung\s*:/.test(timelineSrc)
    && /zoomTaVuaGhi:\s*boNhoVuaKhung\.zoomTaVuaGhi/.test(timelineSrc)
    && /conDuocTuVua:\s*boNhoVuaKhung\.conDuocTuVua/.test(timelineSrc),
  'không thấy boNhoVuaKhung được đọc vào lời gọi luật',
);

console.log('');
if (failures.length) {
  console.log(`✗ ${failures.length} KIỂM TRA THẤT BẠI`);
  process.exit(1);
}
console.log('✓ Tự vừa khung: nạp tư liệu thì vừa, người dùng đặt tay thì im, lô mới thì vừa lại.');
console.log('  Phần MẮT (ba clip hiện đủ tên + tay trim) đã đo trên Chrome thật 30/08 — xem đầu file.');
