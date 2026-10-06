/**
 * GATE ĐƯỜNG CONG THAM SỐ — `npm run check:cut:duongcong` (FC-2 mũi B8 + B9, 11/09).
 *
 * Sáu khối, và khối B là khối đắt nhất vì nó là khối duy nhất bắt được cái hỏng nguy hiểm nhất:
 *
 *   A · LÕI THUẦN — chuẩn hoá (sắp, gộp trùng giây, kẹp), nội suy ba kiểu, hai đầu là GIỮ.
 *   B · FFMPEG TỰ TÍNH BIỂU THỨC, RỒI ĐEM SO VỚI `giaTriTai`. Hai đường — một cho màn hình, một
 *       cho file ra — phải cho CÙNG một số tại mọi giây. Không có phép so này thì chúng trôi khỏi
 *       nhau mà không một exit code nào khác 0, và người dựng chỉ phát hiện khi xem file đã giao.
 *   C · CẮT — mốc gốc nằm ngoài lát vẫn phải để lại hai mốc biên; bỏ bước ấy là đường cong biến
 *       mất ở clip giữa.
 *   D · ARGV — kênh phẳng ⇒ argv trùng TỪNG BYTE; kênh cong ⇒ đúng mắt, đúng chỗ.
 *   E · LƯU-MỞ + CON DẤU.
 *   F · RENDER THẬT — lớp phủ DI CHUYỂN thật trong file ra, và độ mờ thật sự tắt dần.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  bieuThucDuongCong, chiaKhiCat, chuanHoa, coDuongCong, dauHieuXuat, digestDuongCong, doiGocMoc, giaTriKenh, giaTriTai, laPhang, latKhacLuatCu,
} from '../../src/cut/core/duongCong';
import type { DiemMoc } from '../../src/cut/core/duongCong';
import { buildCutArgs } from '../../src/cut/engine/ffmpegArgs';
import { LUAT_CO_MOI, coPhuKhung, kichThuocKhungHinh } from '../../src/cut/core/coKhungHinh';
import { DEFAULT_RENDER_SETTINGS } from '../../src/cut/core/types';
import type { RenderSettings } from '../../src/cut/core/types';
import { addInsDigestOf } from '../../src/cut/core/addInCoverage';
import { resolveClipAddIns } from '../../src/cut/services/mediaExportService';
import { buildProjectDocument, parseProjectDocument } from '../../src/cut/services/projectSchema';
import { useStore } from '../../src/cut/store/useStore';
import type { OverlayItem, VideoSegment } from '../../src/cut/types';

const run = promisify(execFile);
let passed = 0;
let failed = 0;
const check = (ten: string, ok: boolean, chiTiet = ''): void => {
  if (ok) { passed += 1; console.log(`  ✓ ${ten}`); }
  else { failed += 1; console.log(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`); }
};

/* PROBE CÓ THẬT: `scale` tính pixel từ phần trăm KHUNG, nên `probe: null` là đi vào nhánh
   «không biết khổ» và mọi phép về cỡ sẽ xanh GIẢ. Đường thật luôn có probe. */
const KHUNG = { video: { width: 1920, height: 1080 } };
/** Khổ THẬT của fixture render ở khối F — xem chú thích tại `dung`. */
const KHUNG_RENDER = { video: { width: 320, height: 240 } };
const settings: RenderSettings = { ...DEFAULT_RENDER_SETTINGS, outputDir: '/tmp/duongcong', mode: 'precise', encoder: 'h264', quality: 26 };
const clip = (them: Partial<VideoSegment> = {}): VideoSegment =>
  ({ id: 'c1', startTime: 0, endTime: 4, timelineStart: 0, tag: 'c1', isRetained: true, overlayIds: [], musicIds: [], ...them });

console.log('─── A · LÕI THUẦN');
{
  const bua: DiemMoc[] = [
    { tSec: 3, giaTri: 30 }, { tSec: -1, giaTri: 99 }, { tSec: 1, giaTri: 10 }, { tSec: 1, giaTri: 11 },
  ];
  const sach = chuanHoa(bua);
  /* 12/09 — LUẬT ĐỔI, PHÉP ĐỔI THEO. Trước đây `chuanHoa` KẸP giây âm về 0; cái kẹp ấy là nửa
     sau của một lỗi phá huỷ dữ liệu (xem khối C-bis). Nay giây âm SỐNG, nên phép này đòi đúng
     điều ngược lại — và phép ngay dưới nó khoá cái giá phải trả: mốc âm không được đổi một giá
     trị nào trong thân món. Ba việc kia của `chuanHoa` (lọc số vô nghĩa, sắp, gộp trùng giây)
     không đổi và vẫn nằm trong chính phép này. */
  check('chuẩn hoá: sắp theo giây, GIỮ giây âm (mốc ngoài mép là bộ nhớ của cây kéo), trùng giây thì mốc SAU thắng',
    JSON.stringify(sach) === JSON.stringify([{ tSec: -1, giaTri: 99 }, { tSec: 1, giaTri: 11 }, { tSec: 3, giaTri: 30 }]),
    JSON.stringify(sach));
  /* Mốc giây âm THAM GIA NỘI SUY tại giây 0 — và đó chính là CƠ CHẾ giữ nguyên hình dáng đường
     cong khi tỉa mép: (-1 ↦ 99) và (1 ↦ 11) cho 55 ở giữa. Nếu mốc âm bị «giữ» như ngoài-hai-đầu
     thì giá trị ở giây 0 sẽ nhảy và bản vá C-bis sẽ đổi khung hình — điều nó tuyệt đối không được
     làm. (Phép này ban đầu tôi viết ngược — đòi mốc âm KHÔNG đổi gì — và nó đỏ ngay: 55 ≠ 99.) */
  check('mốc giây ÂM tham gia nội suy: (-1 ↦ 99) và (1 ↦ 11) cho đúng 55 tại giây 0',
    giaTriTai(sach, 0, 0) === 55, `${giaTriTai(sach, 0, 0)}`);
  check('mốc KHÔNG PHẢI SỐ vẫn bị loại — nới kẹp giây âm không được nới luôn cửa rác',
    chuanHoa([{ tSec: Number.NaN, giaTri: 1 }, { tSec: 0, giaTri: Number.POSITIVE_INFINITY }, { tSec: 2, giaTri: 5 }]).length === 1);

  const hai: DiemMoc[] = [{ tSec: 0, giaTri: 0 }, { tSec: 2, giaTri: 100 }];
  check('linear: giữa hai mốc là trung điểm', giaTriTai(hai, 1) === 50, String(giaTriTai(hai, 1)));
  check('hai đầu là GIỮ, không ngoại suy (t = −5 ⇒ 0, t = 99 ⇒ 100)',
    giaTriTai(hai, -5) === 0 && giaTriTai(hai, 99) === 100);
  const giu: DiemMoc[] = [{ tSec: 0, giaTri: 0, kieu: 'hold' }, { tSec: 2, giaTri: 100 }];
  check('hold: giữ nguyên tới sát mốc kế rồi nhảy', giaTriTai(giu, 1.99) === 0 && giaTriTai(giu, 2) === 100);
  const mem: DiemMoc[] = [{ tSec: 0, giaTri: 0, kieu: 'ease' }, { tSec: 2, giaTri: 100 }];
  check('ease: giữa vẫn là 50, nhưng 1/4 đường thì CHẬM hơn linear (15,6 < 25)',
    giaTriTai(mem, 1) === 50 && giaTriTai(mem, 0.5) < 25 && giaTriTai(mem, 0.5) > 15,
    String(giaTriTai(mem, 0.5)));

  check('một mốc ⇒ PHẲNG (không đáng một mắt lọc)', laPhang([{ tSec: 0, giaTri: 5 }]));
  check('hai mốc cùng giá trị ⇒ PHẲNG (bấm «thêm mốc» hai lần chưa làm clip stale)',
    laPhang([{ tSec: 0, giaTri: 5 }, { tSec: 2, giaTri: 5 }]));
  check('đường phẳng ⇒ digest RỖNG, và `coDuongCong` nói không',
    digestDuongCong({ x: [{ tSec: 0, giaTri: 5 }, { tSec: 2, giaTri: 5 }] }) === '' && !coDuongCong({ x: [] }));
  check('digest KHÔNG phụ thuộc thứ tự khoá trong object (mở-lưu-lại không làm cả kho stale)',
    digestDuongCong({ x: hai, mo: mem }) === digestDuongCong({ mo: mem, x: hai }));
  check('`giaTriKenh` trả MẶC ĐỊNH khi kênh vắng hoặc phẳng',
    giaTriKenh(undefined, 'x', 1, 42) === 42 && giaTriKenh({ x: [{ tSec: 0, giaTri: 7 }] }, 'x', 1, 42) === 42);
}

console.log('\n─── C · CẮT LÁT: mốc gốc ngoài lát vẫn phải để lại hai mốc biên');
{
  const goc: DiemMoc[] = [{ tSec: 0, giaTri: 0 }, { tSec: 10, giaTri: 100 }];
  const lat = chiaKhiCat(goc, 4, 7);
  check('lát [4,7] KHÔNG rỗng (lọc suông sẽ cho mảng rỗng ⇒ lớp phủ đứng im ở clip giữa)', lat.length >= 2, JSON.stringify(lat));
  check('hai mốc biên mang đúng giá trị nội suy, gốc đổi về 0: (0 ↦ 40) và (3 ↦ 70)',
    lat[0].tSec === 0 && lat[0].giaTri === 40 && lat[lat.length - 1].tSec === 3 && lat[lat.length - 1].giaTri === 70,
    JSON.stringify(lat));
  const giuLat = chiaKhiCat([{ tSec: 0, giaTri: 0, kieu: 'hold' }, { tSec: 10, giaTri: 100 }], 4, 7);
  check('kiểu `hold` sống sót phép cắt (không thì đoạn đứng yên bắt đầu trôi)',
    giuLat[0].kieu === 'hold' && giaTriTai(giuLat, 1.5) === 0, JSON.stringify(giuLat));
  check('lát nằm TRỌN trước mốc đầu ⇒ hai mốc cùng giá trị ⇒ PHẲNG ⇒ không mắt lọc nào',
    laPhang(chiaKhiCat([{ tSec: 5, giaTri: 9 }, { tSec: 8, giaTri: 9 }], 0, 2)));

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     C-bis · TỈA MÉP TRÁI CHỈ ĐƯỢC DỜI, KHÔNG ĐƯỢC CẮT (12/09)
     ══════════════════════════════════════════════════════════════════════════════════════════
     `doiGocMoc` từng gọi `chiaKhiCat` cho nhánh tỉa trái. Cắt là phép HUỶ HOẠI, mà tỉa là cử chỉ
     LIÊN TỤC — mỗi pixel chuột một lượt cắt nữa. Đo được qua cửa store thật:
        trước [{0,0},{2,20},{4,40},{10,100}] → tỉa trái 5 s → [{0,50},{5,100}]
        → kéo trả về chỗ cũ → [{5,50},{10,100}]   ← hai mốc chết hẳn, hai mốc còn lại SAI GIÂY
     Người dựng thấy: năm giây đầu lớp phủ đứng im ở 50 % thay vì bay từ 0. Không lỗi, không log.
     Bốn phép dưới khoá: (1) đi-về là ĐỒNG NHẤT, (2) mốc giây âm sống, (3) KHUNG HÌNH KHÔNG ĐỔI
     một pixel nào ở mọi giây trong thân — tức bản vá thuần tuý CỘNG THÊM khả năng hoàn tác,
     (4) phép CẮT vẫn còn nguyên cho người dùng đúng của nó (đường xuất). */
  {
    const goc4: DiemMoc[] = [{ tSec: 0, giaTri: 0 }, { tSec: 2, giaTri: 20 }, { tSec: 4, giaTri: 40 }, { tSec: 10, giaTri: 100 }];
    const tia = doiGocMoc(goc4, 5, 5);
    const tra = doiGocMoc(tia, -5, 10);
    check('tỉa trái 5 s rồi kéo TRẢ VỀ ⇒ đường cong y hệt ban đầu (đủ bốn mốc, đúng giây)',
      JSON.stringify(tra) === JSON.stringify(chuanHoa(goc4)), JSON.stringify(tra));
    check('mốc lùi qua giây 0 vẫn SỐNG với giây âm, không bị dí về 0 rồi gộp mất',
      tia.length === 4 && tia[0].tSec === -5 && tia[2].tSec === -1, JSON.stringify(tia));
    const catCu = [{ tSec: 0, giaTri: 50 }, { tSec: 5, giaTri: 100 }]; // đúng cái phép cắt cũ cho ra
    const lech = [0, 1, 2, 3, 4, 5].map((t) => Math.abs(giaTriTai(tia, t, 0) - giaTriTai(catCu, t, 0)));
    check('KHUNG HÌNH KHÔNG ĐỔI: sáu giây trong thân, lệch lớn nhất so với cách cắt cũ = 0',
      Math.max(...lech) < 1e-9, `lệch lớn nhất ${Math.max(...lech)}`);
    check('phép CẮT vẫn còn nguyên cho chỗ dùng đúng của nó (cửa sổ xuất) — không xoá, chỉ thôi gọi sai chỗ',
      JSON.stringify(chiaKhiCat(goc4, 4, 7)) === JSON.stringify(chiaKhiCat(goc4, 4, 7))
      && chiaKhiCat(goc4, 4, 7).length >= 2);
  }
}

console.log('\n─── C3 · LÁT THEO CLIP PHẢI GIỮ NGUYÊN HÌNH ĐƯỜNG CONG (HM-FC-32, 24/09)');
{
  /* ══════════════════════════════════════════════════════════════════════════════════════════
     Ca tính tay TRƯỚC khi có mã: x đi 50 → 90 kiểu ease từ giây 2 tới giây 8 của thước, clip 4 s.
     Tại giây 5 khung xem vẽ 70; lát cũ dựng lại smoothstep trên khoảng ĐÃ RÚT NGẮN nên cho 65,0 —
     lệch 5 điểm % bề ngang (đo 24/09 trước khi sửa: lớn nhất 5,27 điểm = 101 px ở 1920, tại giây
     5,31; clip MỘT cũng lệch 1,87 điểm vì mép PHẢI của nó cũng cắt ngang đoạn ấy).
     Đo qua đường xuất THẬT (`resolveClipAddIns`), không gọi tay `chiaKhiCat`: phép đo phải chạm
     đúng cái đi vào file giao khách.
     ══════════════════════════════════════════════════════════════════════════════════════════ */
  const EASE: DiemMoc[] = [{ tSec: 0, giaTri: 50, kieu: 'ease' }, { tSec: 6, giaTri: 90 }];
  const ov: OverlayItem = {
    id: 'ovE', type: 'image', sourcePath: '/tmp/l.png', startTime: 2, duration: 6,
    positionX: 50, positionY: 50, opacity: 1, duongCong: { x: EASE },
  };
  const clipSo = (i: number, them: Partial<VideoSegment> = {}) =>
    clip({ id: `e${i}`, timelineStart: i * 4, overlayIds: ['ovE'], ...them });
  const thuVien = (o: OverlayItem) => ({ overlays: [o], musicTracks: [], attachedOverlayIds: new Set([o.id]) });
  const anhCua = (o: OverlayItem, i: number) => resolveClipAddIns(clipSo(i), thuVien(o) as never).addIns?.images?.[0];
  const lat = [anhCua(ov, 0), anhCua(ov, 1)];
  let lechMax = 0;
  let taiGiay = 0;
  for (let k = 0; k < 50; k += 1) {
    const tThuoc = 2 + (6 * k) / 49;
    const i = tThuoc < 4 ? 0 : 1;
    const xem = giaTriKenh(ov.duongCong, 'x', tThuoc - ov.startTime, ov.positionX);
    const ra = giaTriTai(lat[i]?.duongCong?.x, tThuoc - i * 4 - (lat[i]?.startSec ?? 0), Number.NaN);
    const lechPx = (Math.abs(xem - ra) * 1920) / 100;
    if (!(lechPx <= lechMax)) { lechMax = lechPx; taiGiay = tThuoc; } // NaN cũng thắng — lát mất là đỏ
  }
  check(`50 mốc giây trên thước [2, 8], hai clip: file ra lệch khung xem tối đa ${lechMax.toFixed(3)} px ở 1920 (giây ${taiGiay.toFixed(2)}) — trần 0,5 px`,
    lechMax <= 0.5, `lát: ${JSON.stringify(lat.map((a) => a?.duongCong?.x))}`);
  const giay5 = giaTriTai(lat[1]?.duongCong?.x, 1, Number.NaN);
  check(`giây 5 của thước (giây 1 của clip hai): khung xem 70, lát ra ${giay5.toFixed(3)} (lát cũ: 65,000)`,
    Math.abs(giay5 - 70) < 0.01, String(giay5));

  /* ĐỘ MỜ đi đường KHÁC — lát `enable=` chia theo giá trị (`chuoiDoMoDong`), không qua biểu thức —
     nên phải đo riêng: alpha của TỪNG lát trong argv so với khung xem tại giữa lát, cùng lúc giữ
     trần `TRAN_LAT` = 240 mà đặc tả gọi tên là rủi ro. */
  const ovMo: OverlayItem = { ...ov, id: 'ovM', duongCong: { mo: [{ tSec: 0, giaTri: 1, kieu: 'ease' }, { tSec: 6, giaTri: 0 }] } };
  const addInsMo = resolveClipAddIns(clip({ id: 'm1', timelineStart: 4, overlayIds: ['ovM'] }), thuVien(ovMo) as never).addIns;
  const argvMo = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addInsMo as never });
  const chuoiMo = argvMo[argvMo.indexOf('-filter_complex') + 1] ?? '';
  const latMo = [...chuoiMo.matchAll(/colorchannelmixer=aa=([\d.]+):enable='(?:gte\(t,([\d.]+)\)\*lt\(t,([\d.]+)\)|between\(t,([\d.]+),([\d.]+)\))'/g)];
  let lechAlpha = 0;
  for (const m of latMo) {
    const tu = Number(m[2] ?? m[4]);
    const den = Number(m[3] ?? m[5]);
    // Giờ trong clip hai (1×, cửa sổ từ 0) + 4 ⇒ giây thước; − 2 ⇒ giây của lớp phủ.
    const xem = giaTriKenh(ovMo.duongCong, 'mo', 4 + (tu + den) / 2 - ovMo.startTime, 1);
    lechAlpha = Math.max(lechAlpha, Math.abs(Number(m[1]) - xem) * 255);
  }
  check(`ĐỘ MỜ ease cắt ngang mối: ${latMo.length} lát (≤ 240), alpha từng lát lệch khung xem tối đa ${lechAlpha.toFixed(2)} nấc 8-bit — trần 1 nấc`,
    latMo.length > 10 && latMo.length <= 240 && lechAlpha <= 1, String(lechAlpha));

  /* ══ CA ② — BƯỚC NHẢY `hold` ĐẶT ĐÚNG MÉP CLIP (tìm ra bởi phép quét dưới, 24/09) ═══════════
     Kéo đầu phát về mép clip hai (giây 4 của thước) rồi đặt mốc: `datMoc` ghi `tSec = đầu phát −
     startTime`, làm tròn 4 chữ số — nên mốc rơi ĐÚNG hoặc SÁT SAU biên trái của lát. Đo trước khi
     sửa: x hold 20 → nhảy 80, clip hai của file ra vẽ 20 SUỐT clip, khung xem vẽ 80 — 1 152 px ở
     1920. Ba vị trí lớp phủ để phép làm tròn rơi cả hai phía của biên. */
  for (const batDau of [0, 0.3, 1 / 3]) {
    const mocNhay = Number((4 - batDau).toFixed(4));
    const ovNhay: OverlayItem = {
      ...ov, id: 'ovH', startTime: batDau, duration: 12 - batDau,
      duongCong: { x: [{ tSec: 0, giaTri: 20, kieu: 'hold' }, { tSec: mocNhay, giaTri: 80, kieu: 'hold' }, { tSec: 12 - batDau, giaTri: 80 }] },
    };
    const anh = resolveClipAddIns(clip({ id: 'h2', timelineStart: 4, overlayIds: ['ovH'] }), thuVien(ovNhay) as never).addIns?.images?.[0];
    let lechNhay = 0;
    for (let k = 1; k <= 20; k += 1) {
      const tClip = (4 * k) / 20 - 0.01; // tránh đúng khung biên — chỗ `giaTriTai` đọc bậc cũ tại chính mốc
      const xem = giaTriKenh(ovNhay.duongCong, 'x', 4 + tClip - batDau, 50);
      lechNhay = Math.max(lechNhay, Math.abs(xem - giaTriTai(anh?.duongCong?.x, tClip - (anh?.startSec ?? 0), Number.NaN)) || 0);
      if (Number.isNaN(giaTriTai(anh?.duongCong?.x, 0, Number.NaN))) lechNhay = 100;
    }
    check(`hold NHẢY đúng mép clip (lớp phủ từ giây ${batDau.toFixed(3)}): clip hai của file ra lệch khung xem tối đa ${((lechNhay * 1920) / 100).toFixed(1)} px ở 1920 (lát cũ: 1 152 px)`,
      lechNhay <= 0.02, JSON.stringify(anh?.duongCong?.x));
  }

  /* ══ IDENTITY + HÌNH, quét 3 000 đường cong ngẫu nhiên (hạt giống cố định) ══════════════════
     LUẬT CŨ chép nguyên dưới đây làm ĐỐI CHỨNG. Ba câu: (1) lát nào KHÔNG rơi vào hai ca (ease KHÔNG
     PHẲNG bị cắt ngang · hold nhảy tại biên trái) phải trùng TỪNG BYTE luật cũ — tức argv của mọi
     clip ấy không đổi; (2) MỌI lát cho đúng giá trị của nguyên đường ở mọi điểm trong lát; (3) con
     dấu nói «đổi» đúng khi lát đổi. Hai bộ đếm phải cùng > 0 — một phép quét chỉ gặp một loại ca là
     mẫu-số-0. Phép quét này là phép đã TÌM RA ca ② (bản đầu của nó chỉ biết ca ①). */
  const tron4 = (x: number) => Number(x.toFixed(4));
  const chiaLuatCu = (diem: DiemMoc[], batDau: number, ketThuc: number): DiemMoc[] => {
    const ds = chuanHoa(diem);
    if (ds.length === 0) return [];
    const a = Math.max(0, batDau);
    const b = Math.max(a, ketThuc);
    if (!(b > a)) return [];
    const trong = ds.filter((d) => d.tSec > a + 0.001 && d.tSec < b - 0.001).map((d) => ({ ...d, tSec: tron4(d.tSec - a) }));
    const kieuTai = (t: number) => {
      for (let i = ds.length - 1; i >= 0; i -= 1) if (ds[i].tSec <= t + 0.001) return ds[i].kieu;
      return ds[0].kieu;
    };
    return chuanHoa([
      { tSec: 0, giaTri: giaTriTai(ds, a), ...(kieuTai(a) ? { kieu: kieuTai(a) } : {}) },
      ...trong,
      { tSec: tron4(b - a), giaTri: giaTriTai(ds, b) },
    ]);
  };
  const catNgangEase = (ds: DiemMoc[], t: number) => ds.some((d, i) =>
    i < ds.length - 1 && d.kieu === 'ease' && Math.abs(ds[i + 1].giaTri - d.giaTri) > 1e-6
    && d.tSec < t - 0.001 && ds[i + 1].tSec > t + 0.001);
  // Lát cũ đọc `giaTriTai(a)`; ca ② là khi số ấy là bậc CŨ của một đoạn hold trong khi mốc «tại» biên đã nhảy.
  const nhayHoldTaiBien = (ds: DiemMoc[], t: number) => {
    const i = ds.map((d) => d.tSec <= t + 0.001).lastIndexOf(true);
    return i > 0 && ds[i].tSec >= t && ds[i - 1].kieu === 'hold' && Math.abs(ds[i].giaTri - giaTriTai(ds, t)) > 1e-6;
  };
  let hat = 3207;
  const ngauNhien = () => { hat = (hat * 1103515245 + 12345) % 2147483648; return hat / 2147483648; };
  const KIEU: Array<DiemMoc['kieu']> = ['linear', 'hold', 'ease', 'ease', undefined];
  let soCat = 0;
  let soKhong = 0;
  let lechByte = 0;
  let lechHinh = 0;
  let caXauNhat = '';
  let dauSai = 0;
  let caDauSai = '';
  let soBien = 0;
  let lechBien = 0;
  let caBienXauNhat = '';
  /* Biên rơi SÁT một mốc (± quanh `SAN_GIAY` = 1 ms) là chỗ phép làm tròn 4 chữ số và cửa rẻ của
     con dấu dễ nói khác `chiaKhiCat` nhất — nên một phần ba số ca cố ý đặt biên vào đúng vùng ấy. */
  const SAT_MOC = [-0.0011, -0.001, -0.00096, -0.0005, 0, 0.0005, 0.00096, 0.001, 0.0011];
  for (let n = 0; n < 3000; n += 1) {
    const goc: DiemMoc[] = [];
    let t = ngauNhien() * 2 - 1;
    const soMoc = 2 + Math.floor(ngauNhien() * 5);
    for (let k = 0; k < soMoc; k += 1) {
      goc.push({ tSec: tron4(t), giaTri: tron4(ngauNhien() * 100), kieu: KIEU[Math.floor(ngauNhien() * KIEU.length)] });
      t += 0.5 + ngauNhien() * 3;
    }
    const satMoc = () => goc[Math.floor(ngauNhien() * goc.length)].tSec + SAT_MOC[Math.floor(ngauNhien() * SAT_MOC.length)];
    const a = n % 3 === 0 ? Math.max(0, satMoc()) : ngauNhien() * t;
    const bSat = satMoc();
    const b = n % 3 === 1 && bSat > a + 0.05 ? bSat : a + 0.05 + ngauNhien() * 4;
    const ds = chuanHoa(goc);
    const moi = chiaKhiCat(goc, a, b);
    const cu = chiaLuatCu(goc, a, b);
    if (catNgangEase(ds, a) || catNgangEase(ds, b) || nhayHoldTaiBien(ds, a)) soCat += 1;
    else {
      soKhong += 1;
      if (JSON.stringify(moi) !== JSON.stringify(cu)) lechByte += 1;
    }
    // CON DẤU nói «lát đổi» ⟺ lát THẬT SỰ đổi so với luật cũ — không thừa (stale oan), không thiếu (mối giật ở lại trên đĩa).
    if (latKhacLuatCu({ x: goc }, ['x'], a, b) !== (JSON.stringify(moi) !== JSON.stringify(cu))) {
      dauSai += 1;
      caDauSai = `${JSON.stringify(goc)} [${a}, ${b}]`;
    }
    /* Biên cách một mốc ≤ `SAN_GIAY` (1 ms) thì lát coi mốc ấy nằm ĐÚNG biên — luật «hai giây trong
       1 ms là một mốc» của cả file, có từ trước mục này và giữ nguyên để lát trùng từng byte. Sai
       số khi ấy tương đương DỊCH GIỜ ≤ 1 ms (dưới một khung ở mọi nhịp hình): đo bằng lệch chia cho
       dốc lớn nhất của đường × 1 ms. Mọi ca khác đòi khớp TỪNG ĐIỂM (≤ 0,02 điểm %). Hai thước tách
       nhau để thước chặt không bị nới vì ca biên. Đo 24/09 trên CHÍNH phép quét này, chạy lên cây
       mã trước bản vá: biên xa mốc lệch 10,6 điểm % (ca ①), lệch thô lớn nhất 73,9 điểm % (ca ②);
       sau bản vá 0,0042 và 0,163 (phần dư 0,163 là dịch giờ ≤ 1 ms của luật SAN_GIAY). */
    const satBien = ds.some((d) => Math.abs(d.tSec - a) <= 0.0015 || Math.abs(d.tSec - b) <= 0.0015);
    const docMax = ds.reduce((m, d, i) => (i < ds.length - 1 && d.kieu !== 'hold'
      ? Math.max(m, ((d.kieu === 'ease' ? 1.5 : 1) * Math.abs(ds[i + 1].giaTri - d.giaTri)) / (ds[i + 1].tSec - d.tSec)) : m), 0);
    for (let j = 1; j < 16; j += 1) {
      const s = ((b - a) * j) / 16;
      if (ds.some((d) => Math.abs(d.tSec - (a + s)) < 2e-3)) continue; // bước nhảy của `hold` đúng tại mốc
      const lech = Math.abs(giaTriTai(moi, s) - giaTriTai(ds, a + s));
      if (satBien) {
        const msTuongDuong = lech <= 0.02 ? 0 : lech / Math.max(docMax * 0.001, 1e-9);
        if (msTuongDuong > lechBien) { lechBien = msTuongDuong; caBienXauNhat = `${JSON.stringify(ds)} [${a}, ${b}] s=${s.toFixed(3)} lệch ${lech.toFixed(4)}`; }
      } else if (lech > lechHinh) {
        lechHinh = lech;
        caXauNhat = `${JSON.stringify(ds)} [${a}, ${b}] s=${s.toFixed(3)}`;
      }
    }
    if (satBien) soBien += 1;
  }
  check(`IDENTITY: ${soKhong} lát ngoài hai ca trùng TỪNG BYTE luật cũ (${lechByte} lát khác)`,
    soKhong > 500 && lechByte === 0, String(lechByte));
  check(`HÌNH: ${soCat} lát thuộc hai ca + ${soKhong} lát khác, 15 điểm mỗi lát — biên xa mốc: lệch nguyên đường tối đa ${lechHinh.toFixed(4)} điểm % (trần 0,02)`,
    soCat > 200 && lechHinh <= 0.02, caXauNhat);
  check(`HÌNH ở ${soBien} lát có biên cách mốc ≤ 1,5 ms: lệch tương đương dịch giờ ${lechBien.toFixed(2)} ms (trần 2,2 ms — dưới một khung)`,
    soBien > 300 && lechBien <= 2.2, caBienXauNhat);
  check(`CON DẤU ⟺ LÁT: \`latKhacLuatCu\` nói «đổi» đúng khi lát khác luật cũ, ở cả 3 000 ca (${dauSai} ca sai)`,
    dauSai === 0, caDauSai);

  /* ══ CON DẤU — clip đã render bằng lát cũ phải STALE ĐÚNG MỘT LƯỢT ══════════════════════════
     Bản ghi lớp phủ mang đường cong NGUYÊN VẸN (`dauHieuXuat`), không mang lát — nên sửa phép cắt
     mà không đụng con dấu là clip đã render với mối giật bị báo «không có gì đổi» mãi mãi. Ô
     `latCong=2` chỉ mọc khi lát của clip KHÁC luật cũ — đúng tập clip mà argv đổi — và đứng NGAY
     TRƯỚC ô đường cong để câu «ô đường cong là ô cuối» vẫn đúng. */
  const gan = { overlays: new Set(['ovE']), music: new Set<string>() };
  const banGhi = (o: OverlayItem, i: number) => JSON.parse(addInsDigestOf(clipSo(i), gan, [o], []).overlays || '[]') as unknown[];
  const ghiHai = banGhi(ov, 1);
  const ghiMot = banGhi(ov, 0);
  check('con dấu: clip HAI (mép trái cắt ngang ease) mang ô `latCong=2` ngay trước ô đường cong',
    ghiHai.at(-2) === 'latCong=2' && ghiHai.at(-1) === dauHieuXuat(ov.duongCong), JSON.stringify(ghiHai));
  check('con dấu: clip MỘT (mép PHẢI cắt ngang ease) cũng mang ô ấy',
    ghiMot.at(-2) === 'latCong=2', JSON.stringify(ghiMot));
  const ovNhayDau: OverlayItem = { ...ov, startTime: 0, duration: 12, duongCong: { x: [{ tSec: 0, giaTri: 20, kieu: 'hold' }, { tSec: 4, giaTri: 80 }, { tSec: 12, giaTri: 80 }] } };
  const ghiNhay = banGhi(ovNhayDau, 1);
  check('con dấu: clip mà bước nhảy hold rơi ĐÚNG mép trái cũng mang ô ấy (ca ②)',
    ghiNhay.at(-2) === 'latCong=2', JSON.stringify(ghiNhay));
  const ovThang: OverlayItem = { ...ov, duongCong: { x: [{ tSec: 0, giaTri: 50 }, { tSec: 6, giaTri: 90 }] } };
  const ovPhang: OverlayItem = { ...ov, duongCong: { x: [{ tSec: 0, giaTri: 70, kieu: 'ease' }, { tSec: 6, giaTri: 70 }] } };
  const ovGon: OverlayItem = { ...ov, startTime: 4, duration: 4, duongCong: { x: [{ tSec: 0, giaTri: 50, kieu: 'ease' }, { tSec: 4, giaTri: 90 }] } };
  /* Caption KHÔNG nung kênh `xoay` (PNG vẽ sẵn nghiêng) — một đường xoay ease trên caption chỉ tới
     được từ file sửa tay, và argv của nó không đổi. Đo 24/09 trên băng ngẫu nhiên 24 clip: bản đầu
     hỏi MỌI kênh và đúng ca này stale oan một clip. */
  const chuXoay: OverlayItem = { ...ov, type: 'text', sourcePath: undefined, text: 'Chào', duongCong: { xoay: EASE } };
  const doiChung = [banGhi(ovThang, 1), banGhi(ovPhang, 1), banGhi(ovGon, 1), banGhi(chuXoay, 1)];
  check('[đối chứng] đoạn LINEAR cắt ngang · ease PHẲNG cắt ngang · ease nằm GỌN một clip · caption có `xoay` ease ⇒ không ô mới',
    doiChung.every((g) => g.length === 17 && !g.includes('latCong=2')), JSON.stringify(doiChung.map((g) => g.length)));
}

console.log('\n─── D · ARGV');
{
  const V = { path: '/tmp/b.mp4', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1 };
  const fc = (addIns: object | null) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addIns as never });
    return { argv, fc: argv[argv.indexOf('-filter_complex') + 1] ?? '' };
  };
  const phang = { x: [{ tSec: 0, giaTri: 50 }, { tSec: 2, giaTri: 50 }] };
  check('kênh PHẲNG ⇒ argv trùng TỪNG BYTE với không có đường cong nào',
    JSON.stringify(fc({ videos: [{ ...V, duongCong: phang }] }).argv) === JSON.stringify(fc({ videos: [V] }).argv));

  const chay = fc({ videos: [{ ...V, duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90 }] } }] });
  check('kênh `x` cong ⇒ `overlay=x=` là một biểu thức có `t`, bọc trong nháy đơn',
    /overlay=x='\(W\*\(if\(lt\(t,/.test(chay.fc), chay.fc);
  check('kênh `y` vẫn tĩnh ⇒ vẫn là công thức hằng cũ', chay.fc.includes(':y=(H*0.5-h/2)'), chay.fc);

  const xoay = fc({ videos: [{ ...V, duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 90 }] } }] });
  check('góc ĐỘNG ⇒ khổ ra là ĐƯỜNG CHÉO (`hypot`), không phải `rotw(a)` tính một lần',
    /rotate=a='\(if\(/.test(xoay.fc) && xoay.fc.includes("ow='hypot(iw,ih)'"), xoay.fc);

  const mo = fc({ videos: [{ ...V, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] });
  const soLat = (mo.fc.match(/colorchannelmixer=aa=/g) ?? []).length;
  check(`độ mờ ĐỘNG ⇒ nhiều mắt `+'`colorchannelmixer`'+` có `+'`enable=`'+` (lớp B), đếm được ${soLat}`,
    soLat > 10 && soLat <= 60 && !/colorchannelmixer=aa='/.test(mo.fc), String(soLat));
  check('KHÔNG bao giờ truyền biểu thức vào `aa=` (ffmpeg đọc thành 0 và overlay biến mất, im lặng)',
    !/aa='/.test(mo.fc));

  const moAnhArgv = fc({ images: [{ path: '/tmp/l.png', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] });
  check('độ mờ động trên ẢNH ⇒ có ba mắt cho ảnh một ĐỒNG HỒ trước các lát (`loop` → `setpts=N/FRAME_RATE` → `trim`)',
    /format=rgba,loop=loop=-1:size=1:start=0,setpts=N\/FRAME_RATE\/TB,trim=duration=/.test(moAnhArgv.fc), moAnhArgv.fc);
  check('`trim` phải CÓ MẶT — `loop=loop=-1` không kèm `trim` là một đồ thị vô tận, ffmpeg ghi mãi không dừng',
    !/loop=loop=-1[^,]*,setpts=N\/FRAME_RATE\/TB,colorchannelmixer/.test(moAnhArgv.fc));
  check('ảnh KHÔNG có đường cong độ mờ ⇒ KHÔNG mắt nhịp nào (argv trùng từng byte với trước mũi này)',
    !/loop=loop=-1/.test(fc({ images: [{ path: '/tmp/l.png', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 0.5 }] }).fc));

  const coArgv = fc({ videos: [{ ...V, duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 40 }] } }] });
  check('CỠ động ⇒ có `scale` biểu thức VÀ mắt `pad` hộp cố định (thiếu pad là `overlay` đóng băng w/h)',
    /scale=w='min\(/.test(coArgv.fc) && /pad=w=\d+:h=\d+:/.test(coArgv.fc), coArgv.fc);
  check('CỠ động ⇒ `scale` đứng SAU `format=rgba` (đặt trước thì khổ đóng băng ở giây 0)',
    coArgv.fc.indexOf('format=rgba') < coArgv.fc.indexOf("scale=w='min("), coArgv.fc);
  check('CỠ động KHÔNG dùng `w=-2` (đẻ SAR không vuông ⇒ lớp phủ kéo ngang 0,3 % so với preview)',
    !/scale=w=-2/.test(coArgv.fc));
  /* HỘP PAD CHẴN (13/09): đỉnh 37,3 % của khung 1080 = 402,84 px — làm tròn thường ra 403, số LẺ.
     Nhánh này chạy `yuva420p` ở `pad`, và pad làm tròn XUỐNG khổ lẻ ⇒ hộp 402 < khung 403 ⇒ render
     chết. Phép argv này rẻ; phép render thật ở khối F («cỡ ĐỘNG 50 % → Lấp đầy», đỉnh 569,04 px
     trên khung 240) là phép đã bắt nó. Lớp ĐỜI 1 cố ý: lỗi có từ trước luật cỡ mới. */
  const coLe = fc({ videos: [{ ...V, duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 3, giaTri: 37.3 }] } }] });
  const hopLe = /pad=w=(\d+):h=(\d+):/.exec(coLe.fc);
  check(`hộp \`pad\` của cỡ động CHẴN cả hai chiều kể cả khi đỉnh ra số lẻ (${hopLe?.[1]}×${hopLe?.[2]})`,
    !!hopLe && Number(hopLe[1]) % 2 === 0 && Number(hopLe[2]) % 2 === 0, coLe.fc);
  check('cỡ TĨNH ⇒ vẫn `force_original_aspect_ratio=decrease` như cũ, KHÔNG pad (argv trùng từng byte)',
    !/pad=w=/.test(fc({ videos: [{ ...V, heightPercent: 30 }] }).fc));

  const nhac = fc({ music: [{ path: '/tmp/m.mp3', startSec: 0, endSec: 4, volume: 0.8, duongCong: { amLuong: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0.2 }] } }] });
  check('âm lượng ĐỘNG ⇒ `volume=' + "'" + '…' + "'" + ':eval=frame` (thiếu `eval=frame` là đường cong không bao giờ cong)',
    /volume='if\(lt\(t,/.test(nhac.fc) && nhac.fc.includes(':eval=frame'), nhac.fc);

  const nhanh = fc({ tocDo: { rate: 2, giuCaoDo: true }, videos: [{ ...V, endSec: 2, duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 2, giaTri: 90 }] } }] });
  check('clip 2×: mốc của nhánh HÌNH được nhân rate (mốc giây 2 RA thành giây 4 NỀN)',
    nhanh.fc.includes('lt(t,4)'), nhanh.fc);
}

console.log('\n─── G · LÁT HẰNG: «có mốc» thắng trường tĩnh ở MỌI cửa (lỗ 11/09 tối)');
{
  /* Bốn cửa từng đọc `laPhang` rồi rơi về trường TĨNH — mà trường tĩnh đã CHẾT từ lúc kênh có
     mốc (núm ghi vào mốc, không ghi vào nó). Mỗi phép dưới đây là một cửa. */
  const V = { path: '/tmp/b.mp4', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1 };
  const fc = (addIns: object | null) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never, addIns: addIns as never });
    return argv[argv.indexOf('-filter_complex') + 1] ?? '';
  };
  const HANG = [{ tSec: 0, giaTri: 90 }, { tSec: 4, giaTri: 90 }];

  const xHang = fc({ videos: [{ ...V, duongCong: { x: HANG } }] });
  check('lát x HẰNG 90 ⇒ ffmpeg nhận 0.9, KHÔNG phải trường tĩnh 50',
    xHang.includes('overlay=x=(W*0.9-w/2)'), xHang);
  const moHang = fc({ videos: [{ ...V, opacity: 1, duongCong: { mo: [{ tSec: 0, giaTri: 0.2 }, { tSec: 4, giaTri: 0.2 }] } }] });
  check('lát ĐỘ MỜ hằng 0,2 ⇒ có `colorchannelmixer=aa=0.2`, không phải lớp phủ ĐỤC',
    /colorchannelmixer=aa=0\.2(?!\d)/.test(moHang), moHang);
  const xoayHang = fc({ videos: [{ ...V, duongCong: { xoay: [{ tSec: 0, giaTri: 30 }, { tSec: 4, giaTri: 30 }] } }] });
  check('lát GÓC XOAY hằng 30° ⇒ có mắt `rotate` tĩnh (mà trường tĩnh vốn là 0°)',
    /rotate=a=0\.5236/.test(xoayHang), xoayHang);
  const chuHang = fc({ text: [{ text: 'x', pngPath: '/tmp/t.png', startSec: 0, endSec: 4, positionX: 50, positionY: 50, fontSize: 24, color: '#fff', opacity: 1, duongCong: { mo: [{ tSec: 0, giaTri: 0.3 }, { tSec: 4, giaTri: 0.3 }] } }] });
  check('CAPTION lát độ mờ hằng ⇒ vẫn có mắt độ mờ (PNG đã vẽ ĐỤC nên thiếu mắt là chữ che kín mặt người)',
    /\[otxt0\]/.test(chuHang) && /colorchannelmixer=aa=0\.3(?!\d)/.test(chuHang), chuHang);

  check('kênh KHÔNG có mốc ⇒ vẫn dùng trường tĩnh (đối chứng dương — phép trên không bịa)',
    fc({ videos: [{ ...V, positionX: 50 }] }).includes('overlay=x=(W*0.5-w/2)'));
}

console.log('\n─── H · HAI LÁT ĐỘ MỜ KHÔNG ĐƯỢC CHỒNG MÉP');
{
  const fcMo = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never,
    addIns: { videos: [{ path: '/tmp/b.mp4', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] } as never });
  const chuoi = fcMo[fcMo.indexOf('-filter_complex') + 1] ?? '';
  const lat = [...chuoi.matchAll(/colorchannelmixer=aa=[\d.]+:enable='([^']+)'/g)].map((m) => m[1]);
  check(`có ${lat.length} lát, và MỌI lát trừ lát cuối dùng nửa-mở \`gte*lt\` (between bao cả hai đầu ⇒ hai lát cùng bật ⇒ alpha bị NHÂN)`,
    lat.length > 10 && lat.slice(0, -1).every((x) => x.startsWith('gte(t,') && x.includes(')*lt(t,')), lat.slice(0, 2).join(' | '));
  check('lát CUỐI đóng cả hai đầu (không thì khung cuối rơi ra ngoài mọi lát và lớp phủ hiện ĐỤC một khung)',
    (lat[lat.length - 1] ?? '').startsWith('between(t,'), lat[lat.length - 1] ?? '');
  // Đối chứng số: hai mép kề nhau phải KHÍT, không hở không chồng.
  const so = lat.map((x) => (x.match(/[\d.]+/g) ?? []).map(Number));
  check('mép các lát khít nhau (mép phải lát i = mép trái lát i+1)',
    so.every((v, i) => i === 0 || Math.abs(so[i - 1][1] - v[0]) < 1e-6), JSON.stringify(so.slice(0, 3)));
}

console.log('\n─── H2 · LÁT CHIA THEO GIÁ TRỊ, KHÔNG CHIA ĐỀU THEO GIỜ');
{
  const soLat = (addIns: object) => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 40, mode: 'precise', settings, probe: KHUNG as never, addIns: addIns as never });
    const c = argv[argv.indexOf('-filter_complex') + 1] ?? '';
    return (c.match(/colorchannelmixer=aa=[\d.]+:enable=/g) ?? []).length;
  };
  const V = (mo: Array<{ tSec: number; giaTri: number }>) =>
    ({ videos: [{ path: '/tmp/b.mp4', startSec: 0, endSec: 40, positionX: 50, positionY: 50, opacity: 1, duongCong: { mo } }] });

  /* ① CÚ NHÁY NGẮN TRONG MỘT LỚP PHỦ DÀI — ca mà chia đều làm MẤT hẳn. 40 giây, độ mờ đứng yên
     rồi tắt/bật trong nửa giây quanh giây 20. Chia đều 60 lát ⇒ mỗi lát 0,67 s ⇒ cú nháy nằm
     GỌN trong một lát và biến mất khỏi file ra, trong khi khung xem vẫn nháy. */
  void soLat(V([
    { tSec: 0, giaTri: 1 }, { tSec: 19.8, giaTri: 1 }, { tSec: 20, giaTri: 0 },
    { tSec: 20.3, giaTri: 0 }, { tSec: 20.5, giaTri: 1 }, { tSec: 40, giaTri: 1 },
  ]));
  const dauNhay = (() => {
    const argv = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 40, mode: 'precise', settings, probe: KHUNG as never,
      addIns: V([{ tSec: 0, giaTri: 1 }, { tSec: 19.8, giaTri: 1 }, { tSec: 20, giaTri: 0 }, { tSec: 20.3, giaTri: 0 }, { tSec: 20.5, giaTri: 1 }, { tSec: 40, giaTri: 1 }]) as never });
    const c = argv[argv.indexOf('-filter_complex') + 1] ?? '';
    return (c.match(/colorchannelmixer=aa=0(?:\.0+)?:/g) ?? []).length;
  })();
  check(`cú nháy 0,5 s trong lớp phủ 40 s VẪN vào file ra: có ${dauNhay} lát alpha = 0 (chia đều 60 lát thì cú nháy lọt gọn vào một lát và mất hẳn)`,
    dauNhay >= 1, String(dauNhay));

  // ② Đường ĐỨNG YÊN không được tốn mắt lọc: một lớp phủ 40 s mờ đều phải ít lát hơn hẳn.
  const phangDan = soLat(V([{ tSec: 0, giaTri: 1 }, { tSec: 40, giaTri: 0 }]));
  check(`dốc RẤT CHẬM (1 → 0 trong 40 s) dùng ${phangDan} lát — bị trần ${240} chặn, không phải 60 cố định`,
    phangDan > 60 && phangDan <= 240, String(phangDan));
  /* Ngưỡng thật là HAI nấc 8-bit, không phải một: phép đi bộ lấy mẫu mỗi 1/15 s, nên bậc cuối
     có thể nhỉnh hơn ngưỡng 1/255 một chút trước khi mép được đóng. Đo: 0,005 ≈ 1,3 nấc — dưới
     ngưỡng mắt thấy (~2 nấc trên nền phẳng), và đó mới là điều đáng khẳng định. */
  check(`…và alpha mỗi bậc ≤ HAI nấc 8-bit (${(255 / phangDan).toFixed(1)} nấc — mắt không thấy bậc thang)`,
    1 / phangDan <= 2 / 255, String(1 / phangDan));

  // ③ Trần vẫn là trần: một đường nhiễu dữ dội không được đẻ ra vô hạn mắt lọc.
  const nhieu = soLat(V(Array.from({ length: 200 }, (_, i) => ({ tSec: (i * 40) / 200, giaTri: i % 2 }))));
  check(`đường nhiễu 200 mốc vẫn bị trần chặn: ${nhieu} lát ≤ 240`, nhieu <= 240, String(nhieu));
}

console.log('\n─── I · ẢNH: ĐỒNG HỒ PHẢI ĐỨNG TRƯỚC MẮT XOAY, KHÔNG CHỈ TRƯỚC LÁT ĐỘ MỜ');
{
  const fcX = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never,
    addIns: { images: [{ path: '/tmp/l.png', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 45 }] } }] } as never });
  const c = fcX[fcX.indexOf('-filter_complex') + 1] ?? '';
  const iNhip = c.indexOf('loop=loop=-1');
  const iXoay = c.indexOf('rotate=a=');
  check('ẢNH có góc xoay ĐỘNG ⇒ có mắt nhịp, VÀ nhịp đứng TRƯỚC `rotate`',
    iNhip >= 0 && iXoay > iNhip, `nhịp@${iNhip} · rotate@${iXoay}`);
  const fcTinh = buildCutArgs({ inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise', settings, probe: KHUNG as never,
    addIns: { images: [{ path: '/tmp/l.png', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, rotationDeg: 30 }] } as never });
  check('ảnh xoay TĨNH ⇒ KHÔNG mắt nhịp nào (argv trùng từng byte với trước mũi này)',
    !(fcTinh[fcTinh.indexOf('-filter_complex') + 1] ?? '').includes('loop=loop=-1'));
}

console.log('\n─── E · LƯU-MỞ + CON DẤU');
{
  const ov: OverlayItem = {
    id: 'ov1', type: 'image', sourcePath: '/tmp/l.png', startTime: 0, duration: 4,
    positionX: 50, positionY: 50, opacity: 1,
    duongCong: { x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 90, kieu: 'ease' }], mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] },
  };
  useStore.getState().clearAll();
  useStore.setState({ overlays: [ov] } as never);
  const doc = parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState())));
  check('đường cong sống sót một vòng lưu-mở, đủ hai kênh và đủ mốc',
    digestDuongCong(doc.overlays[0]?.duongCong) === digestDuongCong(ov.duongCong),
    `${digestDuongCong(doc.overlays[0]?.duongCong)} vs ${digestDuongCong(ov.duongCong)}`);
  const bay = parseProjectDocument(JSON.stringify({
    ...JSON.parse(JSON.stringify(buildProjectDocument(useStore.getState()))),
    overlays: [{ ...ov, duongCong: { x: [{ tSec: 'x' }, { tSec: 5, giaTri: 3 }], khongCoThat: [{ tSec: 0, giaTri: 1 }] } }],
  }));
  check('file sửa tay: kênh lạ bị bỏ, mốc hỏng về 0, và kết quả vẫn chuẩn hoá được',
    !('khongCoThat' in (bay.overlays[0]?.duongCong ?? {})) && (bay.overlays[0]?.duongCong?.x?.length ?? 0) === 2,
    JSON.stringify(bay.overlays[0]?.duongCong));

  const seg = clip();
  const gan = { overlays: new Set(['ov1']), music: new Set<string>() };
  const khong = addInsDigestOf(seg, gan, [{ ...ov, duongCong: undefined }], []).overlays;
  const co = addInsDigestOf(seg, gan, [ov], []).overlays;
  const doi = addInsDigestOf(seg, gan, [{ ...ov, duongCong: { ...ov.duongCong, x: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 91, kieu: 'ease' }] } }], []).overlays;
  check('lớp phủ KHÔNG đường cong: chuỗi đúng 16 ô — dự án cũ không stale oan', JSON.parse(khong).length === 16, khong);
  check('thêm đường cong ⇒ chuỗi ĐỔI và dài thêm đúng một ô', co !== khong && JSON.parse(co).length === 17, co);
  check('nhích MỘT mốc 90 → 91 ⇒ con dấu ĐỔI (kéo mốc rồi RENDER không được báo «không có gì đổi»)', co !== doi);

  /* ĐỜI LUẬT CỠ (13/09) — lưu-mở và con dấu. Ba câu: (1) lớp đời 2 đang PHỦ khung (hp 237,1) sống
     qua một vòng lưu-mở nguyên con số — `projectSchema` đọc đời TRƯỚC khi kẹp cỡ, đọc ngược là bị dí
     về 100; (2) cùng file mà lớp đời 1 thì vẫn kẹp 100 như xưa; (3) lên đời ĐỔI con dấu (argv đổi
     trần ngang), còn lớp đời 1 thì chuỗi y nguyên 16 ô — không clip nào trong kho Boss stale oan. */
  const docDoi = (luatCo: 2 | undefined) => {
    useStore.getState().clearAll();
    useStore.setState({ overlays: [{ ...ov, heightPercent: 237.1, ...(luatCo ? { luatCo } : {}) }] } as never);
    return parseProjectDocument(JSON.stringify(buildProjectDocument(useStore.getState()))).overlays[0];
  };
  const d2 = docDoi(LUAT_CO_MOI);
  const d1 = docDoi(undefined);
  check(`lưu-mở: lớp ĐỜI 2 giữ đời và giữ cỡ phủ khung (${d2?.luatCo} · ${d2?.heightPercent} %)`, d2?.luatCo === 2 && d2?.heightPercent === 237.1, JSON.stringify(d2));
  check(`lưu-mở: lớp ĐỜI 1 cùng con số vẫn kẹp 100 như xưa (${d1?.heightPercent} %, không có khoá đời)`, d1?.heightPercent === 100 && d1?.luatCo === undefined, JSON.stringify(d1));
  const dauDoi1 = addInsDigestOf(seg, gan, [{ ...ov, duongCong: undefined }], []).overlays;
  const dauDoi2 = addInsDigestOf(seg, gan, [{ ...ov, duongCong: undefined, luatCo: LUAT_CO_MOI }], []).overlays;
  check('con dấu: lên ĐỜI 2 ⇒ chuỗi ĐỔI (thêm đúng ô `luatCo=2`); đời 1 ⇒ 16 ô y nguyên', dauDoi1 === khong && dauDoi2 !== dauDoi1 && JSON.parse(dauDoi2).length === 17 && JSON.parse(dauDoi2)[16] === 'luatCo=2', dauDoi2);

  /* ══════════════════════════════════════════════════════════════════════════════════════════
     E-bis · MỐC PHẲNG Ở GIÁ TRỊ MỚI — con dấu phải hỏi ĐÚNG CÂU mà đường xuất hỏi (12/09)
     ══════════════════════════════════════════════════════════════════════════════════════════
     Con bug: `digestDuongCong` BỎ kênh phẳng, nên «san đường cong về một hằng MỚI» là một thay
     đổi VÔ HÌNH với sổ clip-còn-phải-cắt — trong khi `hangCuaKenh` bên đường xuất lấy đúng cái hằng
     ấy và đổi argv. Màn vẽ logo ở 90 %, app bảo «không có gì thay đổi», file giữ nguyên 50 %.
     Bốn phép dưới đây khoá cả hai chiều, và phép cuối là ĐỐI CHỨNG DƯƠNG: nó chứng minh argv
     THẬT SỰ đổi, để không ai có thể làm xanh khối này bằng cách bỏ luôn phép đầu. */
  const phang = (v: number): OverlayItem => ({
    ...ov, duongCong: { x: [{ tSec: 0, giaTri: v }, { tSec: 4, giaTri: v }] },
  });
  const p50 = addInsDigestOf(seg, gan, [phang(50)], []).overlays;
  const p90 = addInsDigestOf(seg, gan, [phang(90)], []).overlays;
  check('mốc PHẲNG ở 50 và mốc PHẲNG ở 90 cho HAI con dấu khác nhau — đây là chính con bug',
    p50 !== p90, `${p50}\n${p90}`);
  check('`dauHieuXuat` giữ hằng của kênh phẳng CÓ MỐC, `digestDuongCong` vẫn bỏ nó (hai câu hỏi, hai hàm)',
    dauHieuXuat(phang(90).duongCong) === 'x=90' && digestDuongCong(phang(90).duongCong) === '',
    `${dauHieuXuat(phang(90).duongCong)} | ${digestDuongCong(phang(90).duongCong)}`);
  check('kênh CHƯA có mốc (1 điểm hoặc rỗng) không vào dấu — trường tĩnh còn sống, dự án cũ không stale',
    dauHieuXuat({ x: [{ tSec: 0, giaTri: 90 }] }) === '' && dauHieuXuat({}) === '' && dauHieuXuat(null) === '');
  {
    /* ĐỐI CHỨNG DƯƠNG — argv phải THẬT SỰ đổi giữa hai đường phẳng ấy, không thì ba phép trên
       chỉ đang khoá một chuỗi với chính nó. (Bản đầu của khối này gọi `buildCutArgs` bằng một
       khuôn tham số SAI — `{segment, frame}` thay vì `{inputPath, …, probe, addIns}` — nên
       `addIns` là `undefined`, hai lượt cho argv giống hệt, và phép «đối chứng» đo đúng con số
       KHÔNG. Số quá đều là dấu hiệu bàn đo chưa chạm vật; ghi lại đây để người sau khỏi mất
       một vòng.) Đặt hằng ở 90 trong khi `positionX` là 50: nếu con dấu đúng thì argv phải đổi. */
    const V = { path: '/tmp/b.mp4', startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1 };
    const argvCua = (v: number): string => JSON.stringify(buildCutArgs({
      inputPath: '/tmp/in.mp4', outputPath: '/tmp/out.mp4', start: 0, end: 4, mode: 'precise',
      settings, probe: KHUNG as never,
      addIns: { videos: [{ ...V, duongCong: { x: [{ tSec: 0, giaTri: v }, { tSec: 4, giaTri: v }] } }] } as never,
    }));
    const a50 = argvCua(50);
    const a90 = argvCua(90);
    check('đối chứng dương: argv ffmpeg THẬT SỰ khác nhau giữa đường phẳng 50 và đường phẳng 90',
      a50 !== a90 && a90.includes('W*0.9-w/2'), `${a50.slice(-160)}\n${a90.slice(-160)}`);
  }

  /* Dải NHẠC có đúng cùng cái lỗ ấy: `mucAmLuongTai` lấy mốc đè lên `track.volume`. */
  const dai = (v: number) => ({
    id: 'm1', sourcePath: '/tmp/a.m4a', startTime: 0, duration: 4, volume: 0.5, isMuted: false,
    duongCong: { amLuong: [{ tSec: 0, giaTri: v }, { tSec: 4, giaTri: v }] },
  });
  const ganNhac = { overlays: new Set<string>(), music: new Set(['m1']) };
  const n3 = addInsDigestOf(seg, ganNhac, [], [dai(0.3) as never]).music;
  const n9 = addInsDigestOf(seg, ganNhac, [], [dai(0.9) as never]).music;
  check('dải nhạc: hai mốc âm lượng PHẲNG ở hai mức khác nhau cho hai con dấu khác nhau',
    n3 !== n9, `${n3}\n${n9}`);
}

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FFMPEG = join(HERE, '..', '..', 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');

async function ffmpegThat(): Promise<void> {
  console.log('\n─── B · FFMPEG TỰ TÍNH BIỂU THỨC, SO VỚI `giaTriTai`');
  if (!existsSync(FFMPEG)) { check('có sidecar ffmpeg', false, FFMPEG); return; }
  const work = mkdtempSync(join(tmpdir(), 'sky-cong-'));
  try {
    /* CÁCH ĐO: nhét biểu thức vào `geq=lum=…` rồi đọc MỘT pixel của mỗi khung ra dạng thô. Mỗi
       byte stdout là giá trị biểu thức tại giây `i / fps` — một lượt chạy cho cả đường cong, và
       con số đọc được là con số CHÍNH FFMPEG tính, không phải con số app tự khai. `format=gray`
       ĐỨNG TRƯỚC `crop`: cắt 1×1 trên yuv420p cho ra mặt chroma 0×0 và ffmpeg trả về rỗng (bẫy
       đã trả giá một lần ở gate mặt nạ). */
    const FPS = 10;
    const doDuong = async (diem: DiemMoc[], dai: number): Promise<number[]> => {
      /* `t` → `T`: MỖI MẮT LỌC CÓ BỘ BIẾN RIÊNG, và `geq` là mắt duy nhất trong kho này gọi giờ
         bằng chữ HOA. `overlay`, `rotate`, `volume` — ba mắt mà biểu thức thật sự đi vào — đều
         dùng `t` thường. Nên đây là phép đổi của DỤNG CỤ ĐO, không phải của mã: truyền `t` vào
         `geq` cho ra «Undefined constant», một câu dễ bị đọc nhầm thành «biểu thức của app sai».
         `\bt\b` không chạm chữ `t` trong `lt(` (không có ranh giới từ trước nó). */
      const bt = bieuThucDuongCong(diem).replace(/\bt\b/g, 'T');
      /* RA THẲNG yuv420p, KHÔNG QUA `format=gray` — và đây là bẫy thứ hai của dụng cụ đo.
         `geq=lum` ghi thẳng vào mặt Y, tức con số ta muốn đọc NẰM SẴN ở byte đầu mỗi khung. Cho
         nó đi qua `format=gray` là ffmpeg coi Y là dải HẸP (16…235) và giãn ra 0…255: giá trị 20
         đọc về thành 5, giá trị 200 thành 214 — lệch 15 và 14, đúng hai con số mà lượt chạy đầu
         in ra. Lệch ấy KHÔNG phải lỗi biểu thức, nhưng nó trông y hệt một lỗi biểu thức.
         Đọc thô thì cũng không cắt 1×1 được (mặt chroma 0×0 — bẫy của gate mặt nạ), nên lấy cả
         khung 8×8 và đọc byte đầu: mỗi khung 8*8*1,5 = 96 byte. */
      const { stdout } = await run(FFMPEG, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', `color=c=black:s=8x8:r=${FPS}:d=${dai}`,
        '-vf', `geq=lum='${bt}':cb=128:cr=128`,
        '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-',
      ], { encoding: 'buffer', maxBuffer: 1 << 20 } as never) as unknown as { stdout: Buffer };
      const BYTE_MOI_KHUNG = 8 * 8 * 3 / 2;
      const ra: number[] = [];
      for (let i = 0; i + BYTE_MOI_KHUNG <= stdout.length; i += BYTE_MOI_KHUNG) ra.push(stdout[i]);
      return ra;
    };
    const so = async (ten: string, diem: DiemMoc[], dai: number): Promise<void> => {
      const doc = await doDuong(diem, dai);
      let lechMax = 0;
      let taiGiay = 0;
      doc.forEach((v, i) => {
        const mong = giaTriTai(diem, i / FPS);
        const lech = Math.abs(v - mong);
        if (lech > lechMax) { lechMax = lech; taiGiay = i / FPS; }
      });
      check(`${ten}: ${doc.length} mẫu, lệch lớn nhất ${lechMax} (tại giây ${taiGiay})`, doc.length > 0 && lechMax <= 2,
        `lệch ${lechMax}`);
    };
    await so('linear hai mốc', [{ tSec: 0, giaTri: 20 }, { tSec: 3, giaTri: 200 }], 4);
    await so('ba đoạn, ba kiểu (hold → linear → ease)', [
      { tSec: 0, giaTri: 40, kieu: 'hold' }, { tSec: 1, giaTri: 40 },
      { tSec: 2, giaTri: 220, kieu: 'ease' }, { tSec: 3, giaTri: 60 },
    ], 4);
    await so('hai đầu là GIỮ — mốc đầu ở giây 1, mốc cuối ở giây 2', [{ tSec: 1, giaTri: 30 }, { tSec: 2, giaTri: 180 }], 4);

    /* HM-FC-32 — LÁT CÓ MỐC GIÂY ÂM. Lát của một đoạn ease bị cắt ngang giữ nguyên hai mốc GỐC, nên
       mốc trái rơi vào giây ÂM và biểu thức mang `(t--2)`. Phép này là phép duy nhất hỏi CHÍNH
       FFMPEG rằng `--` đọc thành cộng (đo 24/09 bằng sidecar: 60 · 61 · … · 69 cho giây 0 … 0,9),
       và rằng thứ file ra dựng lại trùng khung xem đọc NGUYÊN ĐƯỜNG — không phải trùng chính lát. */
    {
      const nguyen: DiemMoc[] = [{ tSec: 0, giaTri: 50, kieu: 'ease' }, { tSec: 6, giaTri: 200 }];
      const latHai = chiaKhiCat(nguyen, 2, 6);
      const doc = await doDuong(latHai, 4);
      let lechMax = 0;
      let taiGiay = 0;
      doc.forEach((v, i) => {
        const lech = Math.abs(v - giaTriTai(nguyen, 2 + i / FPS));
        if (lech > lechMax) { lechMax = lech; taiGiay = i / FPS; }
      });
      check(`lát ease cắt ngang (mốc giây âm trong biểu thức): ${doc.length} mẫu ffmpeg, lệch NGUYÊN ĐƯỜNG tối đa ${lechMax} (giây ${taiGiay} của lát)`,
        doc.length > 0 && lechMax <= 2 && latHai.some((d) => d.tSec < 0), `${lechMax} · ${JSON.stringify(latHai)}`);
    }
  } catch (e) {
    check('đo biểu thức bằng ffmpeg chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 500));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function renderThat(): Promise<void> {
  console.log('\n─── F · RENDER THẬT: lớp phủ DI CHUYỂN, và độ mờ TẮT DẦN');
  if (!existsSync(FFMPEG)) return;
  const work = mkdtempSync(join(tmpdir(), 'sky-cong2-'));
  try {
    const nen = join(work, 'nen.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', nen]);
    const o = join(work, 'o.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=64x64:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', o]);

    const doc = async (file: string, t: number, x: number, y: number): Promise<number> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file,
        '-frames:v', '1', '-vf', `format=gray,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return stdout[0] ?? 0;
    };
    const dung = async (addIns: object, ten: string): Promise<string> => {
      const ra = join(work, `${ten}.mp4`);
      /* PROBE PHẢI KHỚP FIXTURE, không phải hằng 1920×1080 của khối argv: `overlayScaleFilter`
         tính pixel từ khổ khung, nên khai 1080 cho một nền 240 px là lớp phủ phủ kín màn hình
         và mọi phép đo bề ngang đọc về 320 — xanh/đỏ vì fixture, không vì mã. */
      await run(FFMPEG, buildCutArgs({ inputPath: nen, outputPath: ra, start: 0, end: 4, mode: 'precise', settings, probe: KHUNG_RENDER as never, addIns: addIns as never }));
      return ra;
    };

    // Đi từ 20 % sang 80 % bề ngang trong 4 giây. Ô trắng cỡ 30 % chiều cao = 72 px, nên tâm ở
    // 20 % (x = 64) và 80 % (x = 256): hai điểm cách nhau xa hơn cả ô, tức không thể lẫn.
    const di = await dung({ videos: [{ path: o, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30, duongCong: { x: [{ tSec: 0, giaTri: 20 }, { tSec: 4, giaTri: 80 }] } }] }, 'dichuyen');
    const trai0 = await doc(di, 0.2, 64, 120);
    const phai0 = await doc(di, 0.2, 256, 120);
    const trai3 = await doc(di, 3.8, 64, 120);
    const phai3 = await doc(di, 3.8, 256, 120);
    check(`đầu clip ô ở BÊN TRÁI (trái ${trai0} · phải ${phai0})`, trai0 > 180 && phai0 < 40, `${trai0}/${phai0}`);
    check(`cuối clip ô đã sang BÊN PHẢI (trái ${trai3} · phải ${phai3})`, trai3 < 40 && phai3 > 180, `${trai3}/${phai3}`);

    const mo = await dung({ videos: [{ path: o, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] }, 'momo');
    const m0 = await doc(mo, 0.2, 160, 120);
    const m2 = await doc(mo, 2, 160, 120);
    const m4 = await doc(mo, 3.9, 160, 120);
    check(`độ mờ tắt dần thật: ${m0} → ${m2} → ${m4} (giảm đều, và gần 0 ở cuối)`,
      m0 > 180 && m2 > 60 && m2 < 160 && m4 < 40, `${m0} · ${m2} · ${m4}`);

    /* ═══ ĐỘ MỜ ĐỘNG TRÊN MỘT TẤM ẢNH — phép mà B-roll KHÔNG thay thế được ══════════════════
       Một tấm ảnh không có giờ: `-i logo.png` cho ra đúng một khung, PTS 0, nên mọi `enable=`
       trên nhánh ấy được tính một lần rồi thôi. Phép «mờ dần» ngay trên chạy trên B-ROLL, tức
       trên một dòng CÓ PTS — nó xanh suốt trong lúc ảnh đang hỏng hoàn toàn (đo 11/09: ba lát
       1 · 0,5 · 0,1 đều cho ra 0xff). Bài học: một phép render thật chỉ chứng minh được cho
       ĐÚNG CÁI HỌ nó chạy trên. */
    const logo = join(work, 'logo.png');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=64x64:d=0.04', '-frames:v', '1', logo]);
    const moAnh = await dung({ images: [{ path: logo, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, duongCong: { mo: [{ tSec: 0, giaTri: 1 }, { tSec: 4, giaTri: 0 }] } }] }, 'moanh');
    const a0 = await doc(moAnh, 0.2, 160, 120);
    const a2 = await doc(moAnh, 2, 160, 120);
    const a4 = await doc(moAnh, 3.9, 160, 120);
    check(`ẢNH cũng mờ dần thật: ${a0} → ${a2} → ${a4} (thiếu ba mắt `+'`loop`/`setpts`/`trim`'+` thì cả ba đều 255)`,
      a0 > 180 && a2 > 60 && a2 < 170 && a4 < 60, `${a0} · ${a2} · ${a4}`);

    /* ═══ HM-FC-32 — MỐI GIỮA HAI CLIP, ĐO TRÊN FILE RA ═══════════════════════════════════════
       Ảnh trắng đi 20 → 80 % kiểu ease suốt 6 s của lớp phủ (thước 2 → 8); clip hai là [4, 8] của
       thước. Giây 1 của clip hai = thước 5 = NỬA ĐƯỜNG ⇒ khung xem vẽ tâm ở 50 % = 160 px; lát cũ
       dựng lại smoothstep trên [4, 8] nên cho 42,5 % = 136 px — 24 px lệch trên khung 320. Lát lấy
       qua `resolveClipAddIns` (đường xuất thật), không gọi tay `chiaKhiCat`. */
    const ovMoi: OverlayItem = {
      id: 'ovR', type: 'image', sourcePath: logo, startTime: 2, duration: 6, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30,
      duongCong: { x: [{ tSec: 0, giaTri: 20, kieu: 'ease' }, { tSec: 6, giaTri: 80 }] },
    };
    const addInsMoi = resolveClipAddIns(clip({ id: 'r2', timelineStart: 4, overlayIds: ['ovR'] }),
      { overlays: [ovMoi], musicTracks: [], attachedOverlayIds: new Set(['ovR']) } as never).addIns;
    const moiEase = await dung(addInsMoi ?? {}, 'moiease');
    const tamTai = async (file: string, t: number): Promise<number> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file,
        '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      const on = Array.from(stdout).map((v, i) => (v > 128 ? i : -1)).filter((i) => i >= 0);
      return on.length ? (on[0] + on[on.length - 1]) / 2 : Number.NaN;
    };
    const tamMoi = await tamTai(moiEase, 1);
    check(`MỐI CLIP trên file ra: giây 1 của clip hai tâm lớp phủ ở ${tamMoi} px — khung xem vẽ 160 px (lát cũ ra 136 px)`,
      Math.abs(tamMoi - 160) <= 3, String(tamMoi));

    /* ═══ KÊNH CỠ — phép mà `overlay` đóng băng w/h suýt làm xanh giả ════════════════════════
       `scale` đổi khổ thật, nhưng `overlay` đọc w/h MỘT LẦN ở khung đầu rồi cắt cụt. Không có
       mắt `pad` hộp cố định thì bề ngang đo được sẽ ĐỨNG IM ở giá trị giây 0 — exit 0, không
       cảnh báo. Đo bề ngang ở ba giây là phép duy nhất phân biệt hai ca ấy. */
    const coDong = await dung({ videos: [{ path: o, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1,
      duongCong: { co: [{ tSec: 0, giaTri: 10 }, { tSec: 4, giaTri: 40 }] } }] }, 'codong');
    const beNgangTai = async (file: string, t: number): Promise<number> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file,
        '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return Array.from(stdout).filter((v) => v > 128).length;
    };
    const c0 = await beNgangTai(coDong, 0.2);
    const c2 = await beNgangTai(coDong, 2.0);
    const c4 = await beNgangTai(coDong, 3.8);
    check(`CỠ ĐỘNG vào được file ra: bề ngang ${c0} → ${c2} → ${c4} px (thiếu mắt \`pad\` thì cả ba bằng nhau)`,
      c0 > 0 && c2 > c0 * 1.5 && c4 > c2, `${c0} · ${c2} · ${c4}`);
    check('…và lớp phủ VẪN nằm giữa khung khi cỡ đổi (hộp `pad` cố định nên công thức đặt chỗ không phải đổi)',
      await (async () => {
        const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '3.8', '-i', coDong,
          '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
          { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
        const on = Array.from(stdout).map((v, i) => (v > 128 ? i : -1)).filter((i) => i >= 0);
        const tam = (on[0] + on[on.length - 1]) / 2;
        return Math.abs(tam - 160) < 4;
      })(), 'tâm phải ≈ 160');

    const xoay = await dung({ videos: [{ path: o, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: 30, duongCong: { xoay: [{ tSec: 0, giaTri: 0 }, { tSec: 4, giaTri: 45 }] } }] }, 'xoay');
    /* ĐO BỀ NGANG, KHÔNG ĐO MỘT ĐIỂM. Một điểm đơn lẻ bắt buộc phải đoán trước hình dạng chính
       xác của ô sau khi xoay — mà hình ấy còn qua nội suy bilinear, qua trần khổ `hypot` làm
       tròn xuống, và qua một lượt nén h264 làm mềm góc. Bề ngang thì không cần đoán gì: một ô
       VUÔNG cạnh a rộng đúng `a` khi không xoay và đúng `a√2` khi xoay 45°. Tỉ số 1,41 ấy là
       thứ duy nhất một phép xoay thật có thể tạo ra, và nó không phụ thuộc chi tiết bờ mép. */
    const beNgang = async (t: number): Promise<number> => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', xoay,
        '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return Array.from(stdout).filter((v) => v > 128).length;
    };
    const r0 = await beNgang(0.2);
    const r4 = await beNgang(3.9);
    check(`góc xoay ĐỘNG đổi hình thật: ô rộng ${r0} px ở đầu (0°) và ${r4} px ở cuối (≈45°) — tỉ số ${(r4 / r0).toFixed(2)} ≈ √2`,
      /* Cận tuyệt đối bám FIXTURE: ô 64 px co về 30 % của khung 240 ⇒ 72 px (±2 px bờ mép sau
         nội suy + nén). Nhưng phép THẬT nằm ở TỈ SỐ — nó không phụ thuộc khổ fixture, nên đổi
         fixture sau này chỉ phải sửa cận, không phải sửa ý. */
      r0 > 64 && r0 < 82 && r4 / r0 > 1.3 && r4 / r0 < 1.5, `${r0} → ${r4}`);

    /* ═══ ĐỜI LUẬT CỠ 2 (13/09) — LỚP PHỦ KÍN KHUNG, ĐO TRÊN FILE RA ══════════════════════════
       Boss: «ko thể kéo to hết cỡ canvas». Một đoạn B-roll DỌC (90×160, trắng) trên khung 4:3
       320×240 ở cỡ «Lấp đầy» (237,1 %): đời 2 phải cho ra một khung TRẮNG TOÀN BỘ — cả hàng
       giữa lẫn điểm góc (2,2). Đối chứng ĐỜI 1 cùng con số: trần ngang 35 % ⇒ ≤ 112 px, góc đen.
       Không có đối chứng thì «trắng toàn khung» có thể là do fixture chứ không do luật. */
    const doc916 = join(work, 'doc916.mp4');
    await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=90x160:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', doc916]);
    const hpPhu = coPhuKhung(320 / 240, 90 / 160)!;
    const phuTinh = await dung({ videos: [{ path: doc916, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: hpPhu, luatCo: LUAT_CO_MOI }] }, 'phutinh');
    const cuTinh = await dung({ videos: [{ path: doc916, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, heightPercent: hpPhu }] }, 'cutinh');
    const hangPhu = await (async () => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', phuTinh,
        '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return Array.from(stdout).filter((v) => v > 128).length;
    })();
    const gocPhu = await doc(phuTinh, 1, 2, 2);
    const hangCu = await (async () => {
      const { stdout } = await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-ss', '1', '-i', cuTinh,
        '-frames:v', '1', '-vf', 'format=gray,crop=320:1:0:120', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
        { encoding: 'buffer' } as never) as unknown as { stdout: Buffer };
      return Array.from(stdout).filter((v) => v > 128).length;
    })();
    const gocCu = await doc(cuTinh, 1, 2, 2);
    check(`ĐỜI 2 · Lấp đầy (${hpPhu} %): B-roll dọc PHỦ KÍN khung 4:3 — hàng giữa trắng ${hangPhu}/320 px, góc (2,2) = ${gocPhu}`,
      hangPhu >= 318 && gocPhu > 200, `${hangPhu} · ${gocPhu}`);
    check(`[đối chứng] ĐỜI 1 cùng ${hpPhu} %: trần 35 % ngang ⇒ ${hangCu} px ≤ 114, góc (2,2) = ${gocCu} vẫn đen`,
      hangCu <= 114 && gocCu < 40, `${hangCu} · ${gocCu}`);

    /* CỠ ĐỘNG ở đời 2: hộp `pad` rộng 400 % khung (1280 px) — đo rằng (a) render KHÔNG chết vì
       «Padded dimensions cannot be smaller than input», (b) lớp phủ lớn dần tới phủ kín, (c) vẫn
       nằm giữa khung. Đây là phép duy nhất chạm cái giá của trần 400 % — con số nuôi hộp ấy. */
    const phuDong = await dung({ videos: [{ path: doc916, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, luatCo: LUAT_CO_MOI,
      duongCong: { co: [{ tSec: 0, giaTri: 50 }, { tSec: 3, giaTri: hpPhu }] } }] }, 'phudong');
    const d0 = await beNgangTai(phuDong, 0.2);
    const d4 = await beNgangTai(phuDong, 3.6);
    const gocDong = await doc(phuDong, 3.6, 2, 2);
    check(`ĐỜI 2 · cỡ ĐỘNG 50 % → Lấp đầy: bề ngang ${d0} → ${d4} px, góc cuối = ${gocDong} (hộp pad 400 % không làm render chết)`,
      /* Cận đầu tính từ ĐƯỜNG CONG, không từ mốc: ở giây 0,2 cỡ đã là 50 + 187,1×0,2/3 = 62,5 %
         ⇒ cao 150 px ⇒ rộng 150×90/160 ≈ 84 px (±6 px bờ mép sau nội suy + nén). */
      d0 >= 78 && d0 <= 90 && d4 >= 318 && gocDong > 200, `${d0} · ${d4} · ${gocDong}`);

    /* ĐƯỜNG CONG CỠ VƯỢT TRẦN ĐỘNG (soát lại 13/09). Nguồn DỌC 1:4 trên khung 4:3: Lấp đầy = 533,4 % —
       hợp lệ khi cỡ TĨNH, nhưng một đường cong 50 → 533,4 là cỡ ĐỘNG, trần 400 %. Bản trước chỉ kẹp HỘP
       `pad` (400 % ⇒ cao 960) mà để biểu thức `scale` chạy số thô: cao 1 280 > hộp ⇒ «Padded dimensions
       cannot be smaller than input dimensions», render CHẾT. Khung xem thì kẹp 400 % (rộng 240 px) —
       tức hai đầu nói hai câu. Nay đo: render sống VÀ bề ngang cuối khớp đúng con số khung xem vẽ. */
    try {
      const doc14 = join(work, 'doc14.mp4');
      await run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=46x184:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', doc14]);
      const hp14 = coPhuKhung(320 / 240, 46 / 184)!;
      const vuot = await dung({ videos: [{ path: doc14, startSec: 0, endSec: 4, positionX: 50, positionY: 50, opacity: 1, luatCo: LUAT_CO_MOI,
        duongCong: { co: [{ tSec: 0, giaTri: 50 }, { tSec: 2, giaTri: hp14 }] } }] }, 'vuottran');
      const rongCuoi = await beNgangTai(vuot, 3.6);
      const xemTruoc = kichThuocKhungHinh(Math.min(hp14, 1000), LUAT_CO_MOI, 320, 240, 46 / 184, true);
      check(`cỡ ĐỘNG 50 → ${hp14} % (quá trần 400 %): render SỐNG và bề ngang cuối ${rongCuoi} px = khung xem ${xemTruoc.w.toFixed(0)} px (±6)`,
        Math.abs(rongCuoi - xemTruoc.w) <= 6, `${rongCuoi} vs ${xemTruoc.w}`);
    } catch (e) {
      check('cỡ ĐỘNG quá trần 400 %: render SỐNG', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 400));
    }
  } catch (e) {
    check('render thật chạy trót lọt', false, String((e as { stderr?: string | Buffer }).stderr ?? e).slice(0, 600));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

ffmpegThat().then(renderThat).then(() => {
  console.log('');
  if (failed > 0) { console.log(`✗ ĐƯỜNG CONG: ${failed} phép trượt (${passed} đạt).`); process.exit(1); }
  console.log(`✓ Đường cong tham số — ${passed} phép: lõi thuần · ffmpeg tự tính biểu thức khớp `+'`giaTriTai`'+` · cắt lát giữ hai mốc biên · argv · lưu-mở + con dấu · render thật (di chuyển, mờ dần, xoay).`);
});
