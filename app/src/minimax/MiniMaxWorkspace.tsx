/**
 * WORKSPACE MINIMAX — thân app của MINIMAX::ENGINE, dưới Header CHUNG (workspace thứ tư, 28/08).
 *
 * Không chui vào `<Shell>` của Retouch — cùng lý do với Cut/Download: rail · viewer · filmstrip
 * là hình học của một app sửa ảnh; MiniMax sinh video từ prompt, không có ảnh để rà. Thân tự vẽ,
 * HAI CỘT, cả hai CÓ MẶT Ở MỌI TRẠNG THÁI (§I-10 «khung không được nhảy»).
 *
 * BỐ CỤC ĐẢO CHIỀU 28/08 — «điểm 8» trong 12 điểm sửa của Đại ca. Trước: Create bên TRÁI, preview
 * bị đẩy sang phải. Giờ preview là VÙNG TRUNG TÂM và cụm Create đứng BÊN PHẢI, đúng hướng thị
 * giác của ba workspace kia — Retouch để cột thông số bên phải (`Shell` → prop `panel`), Download
 * cũng thế (`OptionsPanel`). Ba workspace một hướng, workspace thứ tư ngược hướng là người dùng
 * phải học lại chỗ để mắt mỗi lần đổi tab. Bề ngang cột là `w-shell-panel-fluid` (10/09, gói C —
 * clamp 280…360 theo bề ngang thân, cùng token với OptionsPanel của Download và panel Retouch;
 * trước đó là bộ ba cũ `w-shell-panel max-w-2/5 lg:max-w-none` mà `index.css` 04/09 đã tưởng là
 * thay xong). Brief §5.2: «Create phải cố định theo token panel hiện hành; hẹp thì không bóp
 * tới mức cắt control» — sàn 280 là chỗ bốn nấc mode + thanh tỉ lệ vẫn đứng vừa, gate
 * `check:minimax:bocuc:app` đo ở 1 024×640 thật.
 *
 * CỬA SỔ THẤP (10/09, gói C): gốc workspace đo chiều cao bằng `useShellNganDo` và bọc
 * `ShellNganProvider` — đúng điều doc `hooks/useShellNgan.ts` đã hứa từ 04/09 mà thân này chưa
 * làm (token `--spacing-shell-strip-ngan` 96 nằm không). Dải đáy đọc cờ ấy để về bản ngắn.
 *
 *   ┌──────────────────── header chung (prop `header`) ─────────────────────┐
 *   │ ┌──────── cột trái (flex-1) ─────────┐ ┌─ Create (360px, PHẢI) ─┐ │
 *   │ │ PreviewPanel — sân khấu, flex-1    │ │ ModeTabs               │ │
 *   │ │ MemoryStatus — dải RAM + Release   │ │ PromptPanel            │ │
 *   │ │                                    │ │ FrameInputs            │ │
 *   │ │                                    │ │ ReferenceTray          │ │
 *   │ │                                    │ │ UpscalePanel           │ │
 *   │ │                                    │ │ GenerateControls       │ │
 *   │ └────────────────────────────────────┘ └────────────────────────┘ │
 *   │ ┌──── MiniMaxFooter: Library/History + nút mở rộng (điểm 9) ─────┐ │
 *   └────────────────────────────────────────────────────────────────────┘
 *
 * CỘT CREATE do mũi TRÁI dựng: năm component prop-less TỰ ĐỌC store và TỰ GÁC CỬA theo tab
 * (FrameInputs/ReferenceTray/UpscalePanel `return null` ngoài mode của chúng) — workspace render
 * cả sáu vô điều kiện, không cầm một luật hiển thị nào. Đợt này chỉ DỜI CHỖ ĐẶT, không sửa ruột.
 *
 * KHÔNG CÒN TAB PHỤ NÀO TRONG THÂN — «điểm 1» + «điểm 9» của Đại ca gặp nhau ở đây:
 *   · History + Library xuống DẢI ĐÁY (`MiniMaxFooter`);
 *   · Models + Settings về CONTROL CENTER (`MiniMaxSettingsSection` qua slot `minimaxSlot`,
 *     xem `App.tsx`) — chúng là THIẾT LẬP (gói model nằm đâu, video ghi ra đâu), không phải
 *     việc-đang-làm, đúng chỗ của chúng là cùng nhà với thiết lập của Cut/Download.
 * Cái thẻ tab phụ `h-64` cũ vì thế BIẾN MẤT HẲN, và toàn bộ chiều cao nó ăn trả về cho sân
 * khấu preview — đó là nửa còn lại của «điểm 8: preview là trung tâm». Giữ lại một bản sao
 * thứ hai của hai panel ấy trong thân là hai cửa cho một sự thật, thứ mà mọi bất biến của
 * workspace này sinh ra để chặn.
 *
 * KHÔNG CÓ `overflow-y` Ở TẦNG THÂN (luật Download §3.1): các chỗ cuộn duy nhất nằm TRONG cột
 * Create, ngang trong dải đáy và trong ngăn mở rộng — một thanh cuộn ở tầng thân là cả app
 * trôi mất header.
 *
 * MOCK CHỈ VÀO QUA MỘT CỬA: `armMockFromLocation()` chạy đúng một lần lúc mount — nó tự khoá
 * bằng dev flag Vite (`import.meta.env.DEV`) + query `?mmDemo=…`, nên bản build production
 * không bao giờ kích hoạt được (gate soi cả import lẫn hành vi).
 *
 * IPC: mọi nhánh (model · generate · lịch sử · phóng to) đi dây thật qua host.ts — cửa invoke
 * duy nhất của workspace; các `init*Service()` dưới đây treo tai nghe sự kiện của từng nhánh.
 */
import React from 'react';
import type { ReactNode } from 'react';
import { Card } from '../components/ui';
import { useT } from '../lib/i18n';
import { ShellNganProvider, useShellNganDo } from '../hooks/useShellNgan';
import { armMockFromLocation } from './services/mockAdapter';
import { initModelService } from './services/modelService';
import { initGenerateService } from './services/generateService';
import { usePhimTatMiniMax } from './hooks/usePhimTatMiniMax';
import { initHistoryService } from './services/historyService';
import { initUpscaleService } from './services/upscaleService';
import { initChipNenMiniMax } from './services/chipNen';
import { initHangChoService } from './services/hangChoService';
import { initKiemDauVao } from './services/kiemDauVao';
import { dangKyCauRetouch } from './services/nhanKhungDau';
import { ModeTabs } from './components/ModeTabs';
import { PromptPanel } from './components/PromptPanel';
import { FrameInputs } from './components/FrameInputs';
import { ReferenceTray } from './components/ReferenceTray';
import { UpscalePanel } from './components/UpscalePanel';
import { GenerateControls } from './components/GenerateControls';
import { CreateAction } from './components/CreateAction';
import { PreviewPanel } from './components/PreviewPanel';
import { LuotDangChay } from './components/LuotDangChay';
import { MemoryStatus } from './components/MemoryStatus';
import { MiniMaxFooter } from './components/MiniMaxFooter';

/* CẦU RETOUCH → F2V (HM-AI-18): đăng ký ở MỨC MODULE, không trong effect — Boss bấm nút ở tab AI
   của Retouch khi workspace này CHƯA mount, còn store MiniMax thì sống suốt phiên. Xem đầu
   `services/nhanKhungDau.ts`. */
dangKyCauRetouch();

interface MiniMaxWorkspaceProps {
  /** Header CHUNG của app — `App.tsx` truyền vào, đã cắm wordmark + status + actions. */
  header: ReactNode;
  /** Control Center + khay toast của host, vẽ SAU CÙNG — cùng khuôn Cut/Download. */
  overlays?: ReactNode;
}

export function MiniMaxWorkspace({ header, overlays }: MiniMaxWorkspaceProps) {
  const t = useT();
  const gocRef = React.useRef<HTMLDivElement | null>(null);
  const ngan = useShellNganDo(gocRef);

  /* PHÍM TẮT CỦA WORKSPACE NÀY (07/09). `true` vì component chỉ tồn tại khi workspace đang mở —
     cùng lẽ với `usePhimTatDownload` bên Download. */
  usePhimTatMiniMax(true);

  /* Cửa DUY NHẤT của mock (xem đầu file). Chạy một lần lúc mount; không có `?mmDemo=` hợp lệ
     thì đây là một no-op tuyệt đối — store giữ nguyên trạng thái thật.
     `initModelService`: trong vỏ Tauri thì hỏi status model + treo tai nghe event —
     idempotent nên StrictMode chạy effect hai lần vô hại; ngoài vỏ là no-op, nhường sân cho mock. */
  React.useEffect(() => {
    armMockFromLocation();
    initModelService();
    // The generate branch is wired for real too — ask minimax_status + listen to minimax://generate
    // (idempotent like initModelService; a no-op outside the Tauri shell, where the mock holds the stage).
    initGenerateService();
    // PERSISTENT history — read sessions/minimax-history.json into the store + probe which files are
    // gone + hook autosave (idempotent; a no-op outside the Tauri shell like the two services above).
    initHistoryService();
    // Mũi UPSCALE 28/08: nhánh phóng to nghe `minimax://upscale`. KHÔNG hỏi status gì —
    // đường này chạy ffmpeg đóng kèm, không có engine để dò (idempotent, ngoài vỏ là no-op).
    initUpscaleService();
    // HM-AI-02: gương ba việc dài (sinh · phóng to · tải gói) sang chip việc nền của
    // header — để rời workspace giữa lượt vẫn thấy việc đang chạy (idempotent, cả ngoài vỏ).
    initChipNenMiniMax();
    // HM-AI-16: hàng chờ nhiều lượt — đọc sổ Rust + nghe `minimax://queue`. SAU generate: lượt
    // mà thợ đang chạy được sân khấu nhận qua cửa của generateService (idempotent, ngoài vỏ no-op).
    initHangChoService();
    // 26/09: đổi tab trả lại nháp cất — đo lại file đầu vào, file đã mất thì gỡ và nói ra
    // (idempotent, ngoài vỏ no-op).
    initKiemDauVao();
  }, []);

  return (
    <ShellNganProvider value={ngan}>
    {/* `relative` là chỗ neo của ngăn mở rộng thư viện (MiniMaxFooter dựng nó bằng `absolute`,
        KHÔNG `fixed` — bẫy `--ui-zoom`, xem đầu file đó). Không có nó thì ngăn nhảy ra viewport. */}
    <div ref={gocRef} className="relative flex h-app-shell overflow-hidden bg-canvas font-sans text-ink">
      {/* Nền CHẤM phủ cả thân, như Cut/Download — cùng một cửa sổ, đổi workspace mà nền đổi
          chất là hai app đứng cạnh nhau. Các thẻ tự mang nền trắng của chúng. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-dots">
        {header}
        {/* Thân = hàng hai cột + dải đáy, xếp DỌC. Nhịp 16/20 (p-4 · gap-5) như Shell/Cut. */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 p-4">
          <main className="flex min-h-0 flex-1 gap-5">
            {/* ── CỘT TRÁI · SÂN KHẤU — chỉ còn preview + dải RAM. Thẻ tab phụ đã dọn đi
                  (Models/Settings → Control Center, History/Library → dải đáy), nên preview
                  `flex-1` ăn trọn phần cao ấy: đó là «điểm 8 · preview là trung tâm». ────── */}
            <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-5">
              {/* Dải «đang render» — TỰ GÁC CỬA như các component cột Create: nó chỉ hiện khi
                  có lượt chạy VÀ tab hiện tại không có sân khấu sinh (tức Phóng to). Đặt ở đây,
                  TRÊN cú rẽ tab của `PreviewPanel`, nên một lượt 15 phút không bao giờ biến mất
                  khỏi màn hình vì người dùng đổi tab — xem đầu `LuotDangChay.tsx`. */}
              <LuotDangChay />
              <PreviewPanel />
              <MemoryStatus />
            </section>

            {/* ── CỘT PHẢI · CREATE — sáu component prop-less, cuộn trong thẻ.
                  ĐỨNG SAU trong DOM = đứng bên phải trên màn (hàng `flex` xuôi chiều, không
                  `flex-row-reverse`): thứ tự đọc màn hình và thứ tự nhìn thấy là một. ────── */}
            <Card
              title={t('Create')}
              data-minimax-create-column=""
              className="flex min-h-0 w-shell-panel-fluid shrink-0 flex-col"
            >
              {/* Thân cuộn không phủ gradient ở mép. Gradient cũ tạo ra mảng tối giống một lớp
                  shadow ngay trên nút Generate; scrollbar là tín hiệu cuộn rõ và trung thực hơn. */}
              <div data-cuon-mo className="min-h-0 flex-1 overflow-y-auto pr-1">
                <div className="flex flex-col gap-4">
                  <ModeTabs />
                  <PromptPanel />
                  <FrameInputs />
                  <ReferenceTray />
                  {/* Mũi INPUT 28/08 (điểm 5): panel nhập của tab Upscale — TỰ GÁC CỬA như hai
                      component trên (`return null` ngoài tab của nó), workspace không cầm luật. */}
                  <UpscalePanel />
                  <GenerateControls />
                </div>
              </div>

              {/* ── CHÂN GHIM — ĐÚNG MỘT VIỆC ĐỂ BẤM, và nó không bao giờ trôi khỏi mắt.
                    `shrink-0` giữ nó nguyên chiều cao khi thân cuộn co lại; `pt-4` là khoảng thở
                    16 px cùng nhịp `gap-4` của thân, để chân không dính vào thông số cuối cùng.
                    KHÔNG có đường kẻ ngăn: vệt mờ của thân đã làm đúng việc của một đường ngăn,
                    và luật §4 nói hai nhóm trong một thẻ thì ngăn bằng mảng màu hoặc bóng chứ
                    không bằng `border`. */}
              <div data-minimax-create-action="" className="shrink-0 pt-4">
                <CreateAction />
              </div>
            </Card>
          </main>

          {/* ── DẢI ĐÁY · Library/History gọn + nút mở rộng (điểm 9) ───────────────────────── */}
          <MiniMaxFooter />
        </div>
      </div>
      {overlays}
    </div>
    </ShellNganProvider>
  );
}
