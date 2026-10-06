/**
 * QUÉT CHUYỂN ĐỘNG CHO HIGHLIGHT (V7, 25/08/2026) — phần BẨN.
 *
 * Cùng phân công với `nhipService.ts`: mọi thứ chạm invoke/sự kiện Tauri nằm ở đây, còn phần
 * đáng kiểm — chuẩn hoá điểm, trộn vào kho ứng viên — là hàm thuần `apDiemQuet` bên
 * `core/chonCanh.ts` để gate `verify-highlight` chạy được dưới Node.
 *
 * RANH CẢNH (HM-FC-21 + HM-AI-14): lượt quét gọi `quet_ranh_canh` — CÙNG lượt decode trả thêm ranh cảnh
 * + khung đen (`ranhTheoNguon`). Hai khách dùng chung đúng một lượt này: dải «Dựng highlight» (cắt
 * ứng viên theo cảnh — `apRanhCanh`) và nút «Gợi ý điểm cắt» của timeline (`goiYCatService.ts`).
 *
 * Đại ca chốt: quét là MỘT NÚT RIÊNG người dựng tự bấm, có thanh tiến
 * độ, huỷ được — không quét ngầm. Vì thế service này không tự chạy bao giờ; nó chỉ biết chạy khi
 * được gọi, báo tiến độ thật (đọc `time=` từ stderr ffmpeg, qua sự kiện `cut-progress`), và chết
 * ngay khi bị huỷ. Huỷ không để lại rác: lượt quét không ghi một byte nào ra đĩa (`-f null -`),
 * nên «dọn» chỉ là giết tiến trình — việc `cancel_cut` đã làm sẵn.
 */
import { cancelNativeTask, nativeQuetRanhCanh } from '../engine';
import { QUET_CUA_GIAY, type CuaQuet } from '../core/chonCanh';
import { goiYTuRanh, type GoiYCat } from '../core/ranhCanh';
import { newId } from '../core/id';

/** Một nguồn cần quét. `khoa` theo quy ước `sourceKeyOf`: '' = nguồn chính, id thật cho nguồn phụ. */
export interface NguonQuet {
  khoa: string;
  /** Đường dẫn thật trên đĩa — chỉ desktop có; bản web không vào được đây (nút đã mờ). */
  path: string;
  /** Tên hiện trên thanh tiến độ. */
  ten: string;
  /** Độ dài nguồn (giây) theo probe; 0 = chưa biết ⇒ nguồn này không đóng góp vào phần trăm. */
  giay: number;
}

export type KetQuaQuet =
  | {
      ok: true;
      theoNguon: Map<string, CuaQuet[]>;
      /**
       * Ranh cảnh + khung đen của từng nguồn, ĐÃ QUA luật `core/ranhCanh.ts` (HM-FC-21 + HM-AI-14).
       * Đo trong CÙNG lượt decode với điểm chuyển động (nhánh tách trước `fps`, xem `cut.rs`).
       */
      ranhTheoNguon: Map<string, GoiYCat>;
    }
  /** `huy` là người dựng đổi ý — không phải lỗi, đừng hiện đỏ. */
  | { ok: false; lyDo: 'huy' | 'loi'; chiTiet?: string };

export interface LuotQuet {
  /** Chạy tuần tự qua các nguồn. Gọi đúng MỘT lần trên một lượt. */
  chay(
    nguon: readonly NguonQuet[],
    onTienDo: (phanTramHoacNull: number | null, tenNguon: string) => void,
  ): Promise<KetQuaQuet>;
  /** Giết ffmpeg đang chạy và làm `chay()` kết thúc với `lyDo: 'huy'`. Gọi lúc nào cũng an toàn. */
  huy(): void;
}

/**
 * Một lượt quét huỷ được. Factory chứ không phải hàm trần vì cú huỷ cần với tay vào taskId của
 * ffmpeg ĐANG chạy — thứ chỉ sinh ra giữa chừng lượt chạy.
 *
 * Vì sao quét TUẦN TỰ chứ không song song: mỗi ffmpeg quét là một lượt decode trọn file (35–60 s
 * cho master 20 phút 4K); hai master song song là hai decode 4K giẫm nhau trên cùng số lõi, tổng
 * thời gian không ngắn hơn mà thanh tiến độ thành hai con số trộn lẫn. Tuần tự thì phần trăm là
 * thật và cú huỷ chỉ phải giết một tiến trình.
 */
export function taoLuotQuet(): LuotQuet {
  let daHuy = false;
  let taskDangChay: string | null = null;

  return {
    async chay(nguon, onTienDo) {
      const tongGiay = nguon.reduce((a, n) => a + (n.giay > 0 ? n.giay : 0), 0);
      let giayXong = 0;
      const theoNguon = new Map<string, CuaQuet[]>();
      const ranhTheoNguon = new Map<string, GoiYCat>();

      for (const n of nguon) {
        if (daHuy) return { ok: false, lyDo: 'huy' };
        const taskId = newId('quet');
        taskDangChay = taskId;
        try {
          const kq = await nativeQuetRanhCanh(taskId, n.path, QUET_CUA_GIAY, (outSeconds) => {
            // Không biết tổng thì trả null — thanh chuyển sang sọc «đang chạy», không đứng ở 0%
            // giả (bẫy I-bis-11: một thanh 0% đứng im đọc ra là «treo»).
            if (tongGiay <= 0) {
              onTienDo(null, n.ten);
              return;
            }
            const xong = giayXong + Math.min(outSeconds, n.giay > 0 ? n.giay : outSeconds);
            // Trần 99: giây cuối của ffmpeg (flush + thoát) không có time= mới — 100% là của
            // lúc TRẢ KẾT QUẢ, không phải của dòng stats cuối.
            onTienDo(Math.min(99, Math.round((xong / tongGiay) * 100)), n.ten);
          });
          theoNguon.set(n.khoa, kq.cua);
          if (kq.ranh) ranhTheoNguon.set(n.khoa, goiYTuRanh(kq.ranh));
          giayXong += n.giay > 0 ? n.giay : 0;
        } catch (e) {
          taskDangChay = null;
          const chiTiet = e instanceof Error ? e.message : String(e);
          // Rust trả «Cancelled» cho cả huỷ-trước-đăng-ký lẫn huỷ-giữa-chừng — một chuỗi, một quy
          // ước, xem `run_cut`. Huỷ thì bỏ luôn kết quả các nguồn đã xong: nửa kho có điểm nửa
          // không là một bảng xếp hạng thiên vị nguồn quét trước, tệ hơn là không có điểm.
          if (daHuy || chiTiet.includes('Cancelled')) return { ok: false, lyDo: 'huy' };
          return { ok: false, lyDo: 'loi', chiTiet };
        }
        taskDangChay = null;
      }
      if (daHuy) return { ok: false, lyDo: 'huy' };
      return { ok: true, theoNguon, ranhTheoNguon };
    },

    huy() {
      daHuy = true;
      const task = taskDangChay;
      if (task) {
        // Fire-and-forget: cancel_cut giết + reap; lời `chay()` đang chờ sẽ tự reject «Cancelled».
        void cancelNativeTask(task).catch(() => {});
      }
    },
  };
}
