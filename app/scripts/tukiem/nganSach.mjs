/**
 * NGÂN SÁCH HIỆU NĂNG TRÊN BẢN CÀI (HM-KT-11) — bảng + người chấm cho `chay-do-hieusuat.mjs --check`.
 *
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-hieusuat.mjs --retouch --check
 *   SKY_APP_PATH="…/SKY Engine.app" node app/scripts/tukiem/chay-do-hieusuat.mjs --cut --check
 *   node app/scripts/tukiem/chay-do-hieusuat.mjs --kiem=<biên nhận .json>     (chấm biên nhận ĐÃ CÓ — không dựng app)
 *
 * Trước hôm nay người lái chỉ IN số; một bản cài chậm đi 2–3 lần vẫn in ra một bảng trông y như cũ. Ý học từ bàn đo
 * hiệu năng của repo Concat (AGPL-3, CHỈ học ý): mỗi con số Boss phải chờ mang MỘT ngân sách «tối đa» (thời gian) hoặc
 * «tối thiểu» (tốc độ), vượt thì thoát 1. Phần engine (không cần bản cài) ở `engine/bench/ngan_sach.py`; hai bảng đo
 * HAI thứ khác nhau (bản cài đo tới màn hình, engine đo `render_preview`) nên không trùng sự thật.
 *
 * NGÂN SÁCH = `HE_SO` × CƠ SỞ (tối đa) hoặc CƠ SỞ ÷ `HE_SO` (tối thiểu). CƠ SỞ = biên nhận của bản 2.3 (`DIEU_KIEN_DO`)
 * — MỘT lượt mỗi chế độ (chưa đủ ba lượt để thấy dao động: đặt lại bằng ba lượt mới khi Boss chạy tay, sửa số ở đây).
 * Luôn in số thật cạnh ngân sách. Khoá THIẾU trong biên nhận là ĐỎ — trang đo đổi tên trường mà bảng không theo thì
 * đỏ, không lặng lẽ xanh.
 */

import { availableParallelism, loadavg } from 'node:os';

export const HE_SO = 2.5;

/** Điều kiện đo của CƠ SỞ, theo chế độ — in ở đầu bảng để số hôm nay so được với số hôm đặt bảng. */
const BAN_23 = 'biên nhận bản 2.3 (dấu bfdc98d0, 21/09/2026) · Apple M5 Max 18 lõi · 128 GB · macOS 27.0 · màn mở khoá';
export const DIEU_KIEN_DO = {
  retouch: `${BAN_23} · một lượt \`--retouch\` (phiên Boss 16/09, đóng dấu bản 5)`,
  cut: `${BAN_23} · một lượt \`--cut\` (dự án Boss 16/09)`,
  mayCut: 'Apple M5 Max 18 lõi · 24/09/2026 · 4 lượt liền, load 1 phút 20–22 (máy bận ⇒ cơ sở lệch cao) · tsx + sidecar',
  retouchReact: 'jsdom + React dev (run-vite) · <App> 100 ảnh · 60 thao tác mỗi dòng · 24/09/2026 · trùng khít 8 lượt',
};

const td = (khoa, coSo, viec, donVi = 'ms') => ({ khoa, kieu: 'toiDa', coSo, donVi, viec });
const tt = (khoa, coSo, viec, donVi = 'khung/s') => ({ khoa, kieu: 'toiThieu', coSo, donVi, viec });
/** SỐ ĐẾM (lần ghi store, lần commit React mỗi thao tác): gần tất định, không phụ thuộc tải ⇒ hệ số RIÊNG 1,25 — đủ
 *  nuốt dao động đo được (1,9–2,0 commit), đủ chặt để MỘT commit thừa mỗi lần ghi là đỏ. Cơ sở 0 ⇒ trần 0. */
const HE_SO_DEM = 1.25;
const dm = (khoa, coSo, viec) => ({ khoa, kieu: 'toiDa', coSo, donVi: 'lần', viec, heSo: HE_SO_DEM });

/** Khoá = đường trong biên nhận tính từ `buoc` (số = chỉ số mảng). */
export const NGAN_SACH = {
  retouch: [
    td('K1_mau.doTreKhungDauMs', 44, 'kéo Exposure: khung đầu'),
    td('K1_mau.veCuoiSauBuongMs', 384, 'kéo Exposure: chốt thật sau buông'),
    tt('K1_mau.khungMoiGiayThuc', 62.5, 'kéo Exposure: khung/s khi kéo'),
    td('K2_da.doTreKhungDauMs', 104, 'kéo Da: khung đầu'),
    td('K2_da.veCuoiSauBuongMs', 305, 'kéo Da: chốt thật sau buông'),
    td('K2_da.engineMsTrungVi', 69, 'kéo Da: engine trung vị'),
    tt('K2_da.khungMoiGiayThuc', 12.3, 'kéo Da: khung/s khi kéo'),
    td('K3_bopMat.doTreKhungDauMs', 112, 'kéo Bóp mặt: khung đầu'),
    td('K3_bopMat.veCuoiSauBuongMs', 245, 'kéo Bóp mặt: chốt thật sau buông'),
    td('K3_bopMat.engineMsTrungVi', 78, 'kéo Bóp mặt: engine trung vị'),
    tt('K3_bopMat.khungMoiGiayThuc', 11, 'kéo Bóp mặt: khung/s khi kéo'),
    td('K4_mauLan2.doTreKhungDauMs', 43, 'kéo Nhiệt màu: khung đầu'),
    td('K4_mauLan2.veCuoiSauBuongMs', 419, 'kéo Nhiệt màu: chốt thật sau buông'),
    td('K5_mauNhe.doTreKhungDauMs', 38, 'kéo Tương phản: khung đầu'),
    td('K5_mauNhe.veCuoiSauBuongMs', 404, 'kéo Tương phản: chốt thật sau buông'),
    td('ABA.tBHienMs', 53, 'đổi sang ảnh B: hiện B'),
    td('ABA.tAChotMs', 47, 'quay lại ảnh A: chốt'),
  ],
  cut: [
    td('nap.ms', 374, 'nạp dự án'),
    tt('A_tuaDoiChung.khungMoiGiayKhiKeo', 59, 'tua (đối chứng): khung/s'),
    td('A_tuaDoiChung.khoangKhungP95', 50, 'tua (đối chứng): khoảng khung p95'),
    tt('B_tuaBroll.khungMoiGiayKhiKeo', 56, 'tua B-roll: khung/s'),
    td('B_tuaBroll.khoangKhungP95', 47, 'tua B-roll: khoảng khung p95'),
    tt('C_tuaMoiNoi.khungMoiGiayKhiKeo', 69, 'tua qua mối nối: khung/s'),
    td('C_tuaMoiNoi.khoangKhungP95', 34, 'tua qua mối nối: khoảng khung p95'),
    tt('B2_tuaBrollCoLop.khungMoiGiayKhiKeo', 68, 'tua B-roll có lớp: khung/s'),
    tt('C2_tuaMoiNoiCoLop.khungMoiGiayKhiKeo', 70.5, 'tua mối nối có lớp: khung/s'),
    tt('E1_phat.fpsTrinh', 29, 'phát qua mối nối: khung trình/s'),
    td('E1_phat.khoangKhungP95', 50, 'phát qua mối nối: khoảng khung p95'),
    tt('E2_phatCoLop.fpsTrinh', 28.8, 'phát có lớp: khung trình/s'),
    tt('G_phatDoiChung.fpsTrinh', 27.8, 'phát (đối chứng): khung trình/s'),
    td('G_phatDoiChung.khoangKhungP95', 51, 'phát (đối chứng): khoảng khung p95'),
    td('F_quayLai.0.tKhungDauMs', 298, 'quay lại workspace: khung đầu'),
  ],
  /* Fast Cut KHÔNG cần bản cài — hai kịch bản của `scripts/cut/nganSachCut.ts` (`npm run do:muot:cut -- --check`).
     Cơ sở = trung vị của 4 lượt liền 24/09 (M5 Max, load 1 phút 20–22 ⇒ MÁY BẬN, lệch cao — đặt lại khi máy rảnh):
     H 3,57 · 3,98 · 3,99 · 4,28 ms; I 42,1 · 42,3 · 44,9 · 47,6 ms. */
  mayCut: [
    td('H_argv500.msTrungVi', 4, 'dựng argv 500 clip (buildExportScript: plan → task → argv)'),
    td('I_catCopy4k.msTrungVi', 44, 'cắt copy 4 s của một clip 4K (ffmpeg sidecar)'),
  ],
  /* PHÉP ĐẾM React của Retouch — `scripts/retouch/do-perf.ts` (`npm run do:perf -- --check`): <App> THẬT trong jsdom,
     100 ảnh, mỗi thao tác 60 lần. Số lần ghi store và số commit MỖI lần ghi — thứ «vặn núm thì cái gì vẽ lại». Cơ sở =
     số đo 24/09, TRÙNG KHÍT qua 8 lượt liền. Dòng «kéo Exposure» (`setParam … drag`) CỐ Ý KHÔNG vào bảng: số lần ghi của
     nó đi theo đồng hồ debounce của bộ điều phối xem thử nên trôi theo tải máy (8 lượt: 1,13–1,5 lần ghi · 1,9–2,25
     commit) — một «phép đếm» trôi theo đồng hồ là đồng hồ, không phải phép đếm. */
  retouchReact: [
    dm('zoom.storeWrites', 1.03, 'đổi zoom: lần ghi store'),
    dm('zoom.commitsPerWrite', 1.05, 'đổi zoom: commit / lần ghi'),
    dm('trangThaiXemThu.storeWrites', 0.98, 'trạng thái xem thử: lần ghi store'),
    dm('trangThaiXemThu.commitsPerWrite', 1.48, 'trạng thái xem thử: commit / lần ghi'),
    dm('hoverThanh.storeWrites', 1.48, 'rê chuột lên thanh: lần ghi store'),
    dm('hoverThanh.commitsPerWrite', 0, 'rê chuột lên thanh: KHÔNG vẽ lại <App>'),
    dm('toast.storeWrites', 2, 'hiện + tắt toast: lần ghi store'),
    dm('toast.commitsPerWrite', 2, 'hiện + tắt toast: commit / lần ghi'),
    dm('khungVe.storeWrites', 2, 'một khung xem thử về: lần ghi store'),
    dm('khungVe.commitsPerWrite', 1.5, 'một khung xem thử về: commit / lần ghi'),
    dm('pan.storeWrites', 1, 'kéo khung nhìn: lần ghi store'),
    dm('pan.commitsPerWrite', 1, 'kéo khung nhìn: commit / lần ghi'),
  ],
};

/** Trần (tối đa) / sàn (tối thiểu) của một dòng — hệ số riêng của dòng (`heSo`, phép đếm) hoặc `HE_SO`. */
export const mucCua = (d) => (d.kieu === 'toiDa' ? d.coSo * (d.heSo ?? HE_SO) : d.coSo / (d.heSo ?? HE_SO));

/** Giá trị số tại `khoa` (đường chấm) trong `buoc`; không có / không phải số hữu hạn ⇒ `null`. */
export function layGiaTri(buoc, khoa) {
  let v = buoc;
  for (const phan of khoa.split('.')) {
    if (v === null || typeof v !== 'object') return null;
    v = v[phan];
  }
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Biên nhận của chế độ nào — theo KHOÁ đo có mặt, không theo tên file. `null` = chưa có bảng cho loại này. */
export function nhanCheDo(kq) {
  const b = kq?.buoc ?? {};
  if (b.dai || b.R1) return null; // kịch bản dài / mối nối: chưa có bảng (xem đầu file)
  if (b.K1_mau || b.K2_da) return 'retouch';
  if (b.A_tuaDoiChung || b.E1_phat) return 'cut';
  if (b.H_argv500 || b.I_catCopy4k) return 'mayCut';
  if (b.zoom || b.khungVe) return 'retouchReact';
  return null;
}

/** Máy bận = load 1 phút > nửa số lõi (cùng ngưỡng `TAI_MOI_LOI` của `engine/bench/ngan_sach.py`). Tham số để thử. */
export function mayBan(tai = loadavg()[0], loi = availableParallelism()) {
  const nguong = 0.5 * loi;
  return { ban: tai > nguong, moTa: `load 1 phút ${tai.toFixed(1)} / ${loi} lõi (ngưỡng bận ${nguong.toFixed(1)})` };
}

/** Chấm — thuần. Trả mỗi dòng `{…dòng, giaTri, muc, trangThai: 'dat'|'vuot'|'thieu'}`. */
export function danhGia(kq, cheDo, bang = NGAN_SACH) {
  const b = kq?.buoc ?? {};
  return (bang[cheDo] ?? []).map((d) => {
    const giaTri = layGiaTri(b, d.khoa);
    const muc = mucCua(d);
    const dat = giaTri !== null && (d.kieu === 'toiDa' ? giaTri <= muc : giaTri >= muc);
    return { ...d, giaTri, muc, trangThai: giaTri === null ? 'thieu' : dat ? 'dat' : 'vuot' };
  });
}

/** Phép đếm in hai số lẻ (1,98 commit không được hiện thành «2»); thời gian/tốc độ một số lẻ. */
const so = (v, donVi) => {
  if (v === null) return '—';
  const k = donVi === 'lần' ? 100 : 10;
  return `${Math.round(v * k) / k} ${donVi}`;
};

/** In bảng; trả số dòng vượt/thiếu. */
export function inBangNganSach(dong, cheDo, log = console.log) {
  const heSo = [...new Set(dong.map((d) => d.heSo ?? HE_SO))].join(' / ');
  log(`\n══ NGÂN SÁCH ${cheDo} (HM-KT-11) — ${heSo} × cơ sở · cơ sở: ${DIEU_KIEN_DO[cheDo] ?? '—'}`);
  for (const d of dong) {
    const ky = d.trangThai === 'dat' ? '✓' : '✗';
    const dau = d.kieu === 'toiDa' ? '≤' : '≥';
    const them = d.trangThai === 'thieu' ? '  ← THIẾU SỐ trong biên nhận' : '';
    log(`${ky} ${d.khoa.padEnd(36)} ${so(d.giaTri, d.donVi).padStart(12)}  ${dau} ${so(d.muc, d.donVi).padStart(12)}`
      + `  (cơ sở ${so(d.coSo, d.donVi)})  ${d.viec}${them}`);
  }
  const hong = dong.filter((d) => d.trangThai !== 'dat').length;
  log(`${hong ? '✗' : '✓'} ngân sách ${cheDo}: ${dong.length - hong} đạt · ${hong} vượt/thiếu`);
  return hong;
}
