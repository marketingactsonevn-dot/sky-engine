/**
 * KHUNG APP — `<AppShell>`. Cây component nay LÀ chính thư mục `components/`;
 * luật khung dùng chung với FastCut: `docs/BAY-CHUNG.md` §I-7.
 *
 * This is the ONLY thing that decides the geometry of the RETOUCH WORKSPACE. Fast Cut does not use
 * it: it needs a 200–600 px sidebar and a DRAGGABLE 240–550 px timeline, which a 72 px filmstrip
 * slot would break. So the Cut workspace draws its own body (`src/cut/CutWorkspace.tsx`) under the
 * same `<Header>`; what is SHARED is the header, the three view buttons, the `ui/` kit, tokens,
 * Control Center and toasts — not this file (Fast Cut layout: `docs/WS-FAST-CUT.md`). Shell knows
 * nothing about photos, params or the engine — it takes five slots and arranges them, and no number
 * below changes per workspace.
 *
 *   header      64px, tràn ngang, nền surface
 *   ├ body      rail 64 · viewer co giãn · panel 360 (trần 40% khi cửa sổ hẹp), gap 20
 *   └ filmstrip 72px
 *
 * BỐN CON SỐ ĐÓ KHÔNG NẰM Ở ĐÂY. Chúng là `--spacing-shell-*` trong `index.css`, nên file này viết
 * `h-shell-header` chứ không viết `h-16`; đổi một con số là đổi ở token, và cả hai app đổi cùng lúc.
 *
 * TẠI SAO LÀ FLEX CHỨ KHÔNG PHẢI GRID VỚI `grid-template-rows: 64px 1fr`. Prototype dùng grid vì
 * nó viết CSS thuần. Ở đây một `grid-rows-[…]` phải nhét giá trị token vào ngoặc vuông — đúng thứ
 * cú pháp "giá trị tuỳ ý" mà luật dự án cấm. Flex diễn đạt cùng một bố cục bằng `h-shell-header`
 * + `flex-1`, toàn bộ bằng class ánh xạ token, và cho ra đúng cùng một pixel.
 *
 * NỀN CHẤM PHỦ CẢ THÂN, KHÔNG PHẢI RIÊNG VIEWER. Ba ô (rail, viewer, panel) cách nhau 20px và các
 * khe đó phải thấy chấm liền mạch — nếu chấm nằm trong viewer thì hai khe hở ra thành hai vệt trơn
 * và khung lộ ra là ba hộp rời. Đây cũng là lý do `.main` của prototype mang `.ds-canvas` chứ không
 * phải `.viewer`.
 *
 * KHÔNG CÓ `overflow-y: auto` Ở BẤT KỲ ĐÂU TRONG FILE NÀY. Cuộn là việc của panel tham số và của
 * danh sách thumbnail, bên trong ô của chúng. Một thanh cuộn ở tầng shell là cả app trôi đi mất
 * header — trạng thái không có đường quay lại bằng bàn phím.
 *
 * CỬA SỔ HẸP: PANEL CO, VIEWER KHÔNG BAO GIỜ VỀ 0. Rail 64 và panel 360 đều `shrink-0`, nên ô co
 * giãn ở giữa là thứ duy nhất chịu thiệt: ở bề ngang 447px thì 447 − 32 (padding) − 40 (hai khe)
 * − 64 − 360 = −49, và viewer đo được clientWidth 0. Ở 0, `geometry` của Viewer là null — ảnh
 * biến mất, thanh chia của chế độ split không vẽ, kéo ảnh chết. Ba triệu chứng rời nhau, một
 * nguyên nhân, và nó là nguyên nhân HÌNH HỌC nên nó thuộc về file này.
 *
 * CÁCH SỬA LÀ MỘT TRẦN THEO TỶ LỆ, KHÔNG PHẢI MỘT CON SỐ THỨ NĂM. Panel vẫn khai `w-shell-panel`
 * — 360 vẫn là bề ngang của nó — nhưng thêm `max-w-2/5`, nên bề ngang THẬT là min(360, 40% thân).
 * (Số dưới đây tính lại 16/08, khi thân lên nhịp p-4/gap-5 cho khớp Cut/Download — tổng lề+khe
 * từ 24+24 thành 32+40, mọi công thức dời theo.)
 * Trần chỉ bắt đầu cắn khi 0.4·(W − 32) < 360, tức W < 932. Từ đó:
 *   ≥ 932px  panel đúng 360 — viewer 528 ở 1024, 784 ở 1280, 1184 ở 1680.
 *   < 932px  hai ô cùng co theo tỷ lệ, viewer luôn giữ 0.6·(W − 32) − 104 — dương với mọi
 *            W > 206. Ở 800px: panel ~307 / viewer ~357 (bản cũ trước trần: 360 / 328 — viewer
 *            vẫn RỘNG HƠN, vì panel nhường chứ không phải viewer nhịn). Ở 447px: panel 166 /
 *            viewer 145 — chật, nhưng không gì biến mất.
 *
 * TẠI SAO TRẦN LIÊN TỤC CHỨ KHÔNG PHẢI VÀI BẬC BREAKPOINT. Cho panel một tỷ lệ khác nhau ở mỗi bậc
 * (1/3 ở `lg`, 2/5 ở `md`…) làm bề ngang panel KHÔNG còn đơn điệu theo bề ngang cửa sổ: kéo cửa sổ
 * RỘNG ra qua mốc 1024 lại thấy panel HẸP đi 27px. Người dùng đọc đó là app tự ý nhảy layout. Một
 * trần theo tỷ lệ cho cùng kết quả mà không có bậc nhảy nào.
 *
 * `lg:max-w-none` KHÔNG PHẢI CLASS THỪA. Với 360 của hôm nay trần không cắn ở ≥ 1024 (40% của
 * 1000 = 400 > 360) nên nó vô hại; nó tồn tại để CHỐT rằng từ laptop trở lên con số đã duyệt là
 * luật, không phải một tỷ lệ. Nâng `--spacing-shell-panel` lên 420 là trần 40% bắt đầu cắt panel
 * từ 1074 — tức là cắt ngay trên máy 1080p, đúng nơi không được phép — và class này chặn việc đó.
 *
 * TẠI SAO KHÔNG LÀM DRAWER / OVERLAY. Cả hai đều cần một trạng thái đóng-mở và một nút bật nằm ở
 * `Header`. Shell sẽ thôi là một hàm hình học thuần và bắt đầu giữ state, còn FastCut phải mọc
 * đúng cái nút đó ở đúng chỗ để dùng lại được file này. Trần theo tỷ lệ là thuần CSS: workspace
 * nào cũng thừa hưởng, không ai phải biết nó tồn tại.
 */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (xoá 02/08, không còn
   bản đọc lại); sổ mục của nó — tấm bản đồ duy nhất còn lại — ở đầu `src/App.tsx`. */

import React from 'react';
import { ShellNganProvider, useShellNganDo } from '../hooks/useShellNgan';

export interface ShellProps {
  /** `<Header>` — tự mang chiều cao 64 và nền của nó. */
  header: React.ReactNode;
  /** `<Rail>` — card 64px, chỉ icon. */
  rail: React.ReactNode;
  /** Vùng ảnh. Tự lo bo góc và bóng của stage; ô này chỉ là chỗ trống có nền chấm. */
  viewer: React.ReactNode;
  /** Panel tham số: 360px từ 932px cửa sổ trở lên, dưới đó co theo tỷ lệ. Phải tự chịu được bề
      ngang nhỏ hơn 360 — xem khối "CỬA SỔ HẸP" ở đầu file. */
  panel: React.ReactNode;
  /** `<Filmstrip>` — card 72px. */
  filmstrip: React.ReactNode;
  /**
   * Dialog, drawer, toast. Render SAU thân và ngoài mọi `overflow`, để một overlay không bị ô cha
   * cắt mất góc — lỗi kinh điển khi nhét dialog vào trong vùng cuộn.
   */
  overlays?: React.ReactNode;
}

export function Shell({ header, rail, viewer, panel, filmstrip, overlays }: ShellProps) {
  /* CỬA SỔ THẤP (04/09): gốc shell tự đo chiều cao, cờ «ngắn» chảy xuống rail (ô 40 thay
     48) qua context — một phép đo cho cả cây, xem `hooks/useShellNgan.ts`. Shell vẫn không giữ
     state nghiệp vụ nào: đây là hình học, đúng việc của file này. */
  const gocRef = React.useRef<HTMLDivElement | null>(null);
  const ngan = useShellNganDo(gocRef);
  return (
    <ShellNganProvider value={ngan}>
    {/* `h-app-shell` chứ không phải `h-screen`: nó chia cho `--ui-zoom`, nên Shift+Plus không đẩy
        filmstrip xuống dưới mép cửa sổ. Xem ghi chú ở `index.css`. */}
    <div ref={gocRef} className="flex h-app-shell flex-col overflow-hidden bg-canvas">
      {header}

      {/* Thân: nền chấm phủ kín, padding 16, gap 20.
          KHÔNG còn là «padding 12, gap 12 — đúng .main của prototype»: prototype được ký TRƯỚC đợt
          bo tròn thứ hai, khi `shadow-resting` còn là vũng 8px. Từ đợt đó vũng bóng kết thúc
          14 + 16 − 10 = 20px dưới thẻ (xem chú thích sidebar `CutWorkspace.tsx`) — ở gap 12, tám
          trong hai mươi pixel bóng rơi lên thẻ bên cạnh, nơi không ai thấy được. Cut rồi Download
          đã đứng ở nhịp 16/20 từ 15–16/08; Retouch đứng lại ở 12 là ba workspace hai nhịp thở —
          Đại ca nhìn ra ngay («responsive của Retouch đang khác với 2 tab còn lại», 16/08). */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 bg-dots p-4">
        <div className="flex min-h-0 flex-1 gap-5">
          <div className="w-shell-rail shrink-0">{rail}</div>
          {/* `min-w-0` là thứ giữ cho ảnh rộng không đẩy panel ra khỏi màn hình: một ô flex mặc
              định không co nhỏ hơn nội dung của nó. */}
          <div className="min-w-0 flex-1">{viewer}</div>
          {/* `w-shell-panel-fluid` (04/09) = min(360, 40% thân) viết MỘT LẦN ở token trong `index.css`,
              thay cho bộ ba `w-shell-panel max-w-2/5 lg:max-w-none`. Lý do trần theo tỷ lệ ở khối
              "CỬA SỔ HẸP" đầu file vẫn nguyên; chỉ chỗ viết con số đổi — Download và MiniMax dùng
              cùng một class, nên ba cột 360 của ba workspace không thể lệch nhau nữa. */}
          <div className="w-shell-panel-fluid shrink-0">{panel}</div>
        </div>

        <div className="h-shell-filmstrip shrink-0">{filmstrip}</div>
      </div>

      {overlays}
    </div>
    </ShellNganProvider>
  );
}
