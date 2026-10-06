/**
 * ĐỒNG HỒ CỦA MỘT LƯỢT SINH — «đã chạy m:ss» và «còn khoảng m:ss», MỘT bản duy nhất.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO LÀ MỘT HOOK RIÊNG (12/09) — TRƯỚC ĐÂY NÓ LÀ MỘT `useRef` TRONG `PreviewPanel`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản cũ đặt mốc bằng `useRef` ngay trong `PreviewPanel` với lý lẽ «đồng hồ là thứ SUY RA từ
 * đồng hồ máy, không phải thứ engine gửi — nhét vào store là dựng một sự thật thứ hai». Lý lẽ
 * ấy đúng CHỪNG NÀO chỉ có một chỗ đọc. Từ khi dải «đang render» phải hiện được ở tab Phóng to
 * (chỗ mà sân khấu sinh KHÔNG có mặt), có hai chỗ cần con số này — và một cái ref thì chỗ thứ
 * hai không đọc được. Đường sai hiển nhiên là cho chỗ thứ hai tự đặt mốc riêng: mốc ấy bắt đầu
 * lúc CHUYỂN TAB, nên một lượt đã chạy 10 phút sẽ khoe «đã chạy 5 giây» — màn hình nói dối.
 * Nên MỐC lên store (`genStartedAt`, đặt ở `beginGenerate`, dọn ở cả ba cửa kết cục + reset),
 * còn PHÉP TÍNH ở đây, và hai chỗ vẽ cùng gọi một hàm. Một vật, một luật.
 *
 * ⚠ ƯỚC LƯỢNG LÀ CHO **CẢ LƯỢT**, KHÔNG PHẢI CHO BƯỚC ĐANG CHẠY — ĐỔI 29/08, ĐỌC KỸ TRƯỚC KHI SỬA.
 * Bản đầu (28/08) ước cho RIÊNG BƯỚC ĐANG CHẠY, vì lúc ấy `genPercent` đúng là «phần trăm của pha
 * hiện tại». Cùng đêm ấy mũi H3 đổi `generateService`: `overallPercent` (`core/phases.ts`) nay trả
 * phần trăm CỦA CẢ LƯỢT, đơn điệu, đắp từ trọng số ĐO ĐƯỢC chứ không đoán. Hai đổi thay gặp nhau
 * tạo một phép tính vô nghĩa: tử số là thời gian TRONG PHA, mẫu số là phần trăm CẢ LƯỢT.
 * ĐO ĐƯỢC cái vô nghĩa ấy trên số thật của lượt đo trong `phases.ts` (887,9 s): vào
 * `video VAE decode` — pha cuối, 23,4% cuối — thanh đứng ở 76%, mà thời gian trong pha mới ~5 s ⇒
 * bản cũ nói «bước này còn ~2 giây» trong khi thực tế còn **208 giây**. Sai 100 lần, và sai đúng ở
 * pha người dùng ngồi chờ lâu thứ nhì. Nay cả tử lẫn mẫu cùng thuộc CẢ LƯỢT: `daChay` (từ lúc bấm
 * Tạo) trên `genPercent` (cả lượt) — và câu chữ ở chỗ vẽ bỏ hẳn bốn chữ «cho bước này», vì giữ lại
 * mới là nói dối. Gate `check:minimax:layout` nhóm 7 đóng đinh đúng con số ấy (≥ 3:00, không «0:02»).
 *
 * ĐIỀU KIỆN DÁM NÓI (nếu không thì IM, chứ không đoán): lượt đã chạy ≥ 4 giây VÀ phần trăm ≥ 5.
 * Dưới ngưỡng đó một phép chia cho số nhỏ nhảy từ «còn 4 tiếng» xuống «còn 20 giây» trong hai
 * nhịp — thà không có gì. Trần của thanh là 99 (`H3_PROGRESS_CAP`) nên mẫu không bao giờ là 0.
 *
 * NHỊP VẼ LẠI tách khỏi MỐC có chủ đích: `nhipDongHo` là thứ ép lượt render mỗi giây, mốc thì
 * nằm yên trong store — tách hai vai thì đồng hồ không bao giờ tự nhân đôi.
 */
import React from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import { useStore } from '../store/useStore';

/** Ngưỡng «dám nói» — khai một lần, không chép tay ở chỗ vẽ. */
const TOI_THIEU_GIAY = 4;
const TOI_THIEU_PHAN_TRAM = 5;

export interface DongHoLuot {
  /** Giây đã trôi từ lúc bấm Tạo; 0 khi không có lượt nào chạy. */
  daChay: number;
  /** Giây còn lại ước cho CẢ LƯỢT; `null` = chưa đủ mẫu để dám nói. */
  conLai: number | null;
}

export function useDongHoLuot(): DongHoLuot {
  const genStartedAt = useStore((s) => s.genStartedAt);
  const genPercent = useStore((s) => s.genPercent);
  const dangChay = genStartedAt !== null;

  const [nhipDongHo, setNhipDongHo] = React.useState(0);
  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13, 12/09). Nhịp này không tính gì cả — nó chỉ ép một
     lượt render để `daChay`/`conLai` (đều dẫn xuất từ `genStartedAt`, một mốc tuyệt đối) được
     tính lại. Lúc cửa sổ hiện lại, hook chạy ngay một lượt nên đồng hồ nhảy thẳng tới giây thật;
     lượt tạo bên MiniMax chạy nguyên vẹn suốt thời gian bị che. */
  useNhipKhiHien(() => setNhipDongHo((n) => n + 1), dangChay, { msHien: 1000 });
  /* Đọc `nhipDongHo` để lint không coi nó là biến chết — nó tồn tại đúng để ép lượt render này. */
  void nhipDongHo;

  const daChay = genStartedAt === null ? 0 : (Date.now() - genStartedAt) / 1000;
  const conLai =
    genStartedAt !== null && daChay >= TOI_THIEU_GIAY && genPercent >= TOI_THIEU_PHAN_TRAM && genPercent < 100
      ? (daChay * (100 - genPercent)) / genPercent
      : null;
  return { daChay, conLai };
}

/** «1:07» — đồng hồ của người, luôn hai chữ số phần giây (cùng khuôn `MediaThumb.thoiLuong`). */
export function dongHo(sec: number): string {
  const tong = Math.max(0, Math.round(sec));
  const phut = Math.floor(tong / 60);
  return `${phut}:${String(tong % 60).padStart(2, '0')}`;
}
