/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO CỌ TAB THIẾT KẾ TRONG BẢN CÀI — `?kichban=cove` (mũi R3-CỌ, 05/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * VÌ SAO PHẢI ĐO TRONG BẢN CÀI, KHÔNG PHẢI TRONG DEV. Lệnh vòng 3 của Đại ca nói thẳng: «Không
 * được coi việc khởi động lại dev server hay dựng lại cache phụ thuộc là bằng chứng đã sửa lỗi
 * của bản cài.» Câu ấy có gốc: bẫy §L đã ghi rằng bản cài có ba thứ mà một trang dev không có —
 * CSP của Tauri, asset protocol thật, bản build release — và ba thứ ấy đủ để lật ngược một kết
 * luận (đó chính là lý do `check:tukiem:app` ra đời 29/08).
 *
 * Riêng với hồi quy này, «bản build release» KHÔNG phải một chi tiết trang trí: bệnh nằm ở THỨ
 * TỰ DOM giữa cây con React và canvas Fabric mà `CanvasSky` `appendChild` trong layout-effect,
 * còn Fabric thì được `import()` ĐỘNG (`design/napFabric.ts`). Trong bản dựng, chunk Fabric là
 * một file khác, về vào một thời điểm khác — nên câu «mặt vẽ nằm trên hay dưới canvas» phải
 * được hỏi lại ở đây, không suy từ dev sang.
 *
 * ĐƯỜNG VÀO (cùng đường `doBed` đã đi 04/09, `src-tauri/src/tukiem.rs`):
 *   SKY_SELFTEST=1 SKY_SELFTEST_OUT=… SKY_SELFTEST_TRANG=/index.html?kichban=cove
 * App không mở giao diện thường: nó lái webview `main` sang trang trên, ta mount `<App>` THẬT ở
 * đây, chạy `chayBanCai()` rồi nộp JSON qua lệnh `tu_kiem_ket_qua`. Người lái là
 * `scripts/tukiem/chay-do-cove.mjs` (gate `check:design:cove:app`).
 *
 * MOUNT CẢ `<App>` CHỨ KHÔNG MỘT MẢNH — khác `doBed` có chủ đích. Thứ đang đo là VỊ TRÍ của mặt
 * vẽ giữa cây thật: Viewer + DesignOverlay + CanvasSky + bảng Thiết kế (nơi có nút Brush người
 * dùng bấm). Dựng một cây rút gọn là dựng lại đúng cái phòng thí nghiệm đã để lọt hồi quy này.
 * Không có engine Python trong chế độ tự kiểm (§K12) — nên tài liệu đo là BLANK CANVAS, thứ duy
 * nhất không cần engine; xem `chayBanCai()`.
 *
 * KHÔNG `console.log`: stdout của một app GUI trên macOS đi vào hư không — người gọi cần một
 * file để `JSON.parse`, cùng lý lẽ với `tu_kiem_ket_qua`.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { initUiScale } from '../lib/uiScale';
import { chayBanCai } from './coveThat';

async function tauriCore(): Promise<typeof import('@tauri-apps/api/core')> {
  return import(/* @vite-ignore */ '@tauri-apps/api/core');
}

const ngu = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Khổ khung nhìn THẬT của webview — ba nguồn, vì một cái bằng 0 thì hai cái kia nói vì sao. */
function khungNhin(): { inner: number[]; client: number[]; body: number[] } {
  const b = document.body.getBoundingClientRect();
  return {
    inner: [window.innerWidth, window.innerHeight],
    client: [document.documentElement.clientWidth, document.documentElement.clientHeight],
    body: [Math.round(b.width), Math.round(b.height)],
  };
}

/**
 * ĐÁNH THỨC CỬA SỔ TRƯỚC KHI ĐO — bài học của chính lượt chạy đầu (05/09).
 *
 * Người lái spawn THẲNG binary trong `.app` (không qua `open`), nên tiến trình không được kích
 * hoạt như một app GUI thường: cửa sổ có thật, DOM dựng đủ 911 node, Fabric nạp xong — nhưng
 * MỌI `getBoundingClientRect()` trả 0, vì WKWebView chưa từng chạy một lượt bố cục. Một phép đo
 * hình học trên một view chưa bố cục thì mọi con số của nó là 0 và mọi kết luận của nó là rác.
 * Nên: gọi show/unminimize/setFocus (bọc try/catch — thiếu quyền thì chỉ mất một lời mời, không
 * mất phép đo), rồi CHỜ tới khi khung nhìn khác 0 thay vì tin là nó khác 0.
 */
async function danhThucCuaSo(): Promise<string> {
  try {
    const w = await import(/* @vite-ignore */ '@tauri-apps/api/window');
    const cs = w.getCurrentWindow();
    await cs.show();
    await cs.unminimize();
    await cs.setFocus();
  } catch (e) {
    return `không đánh thức được cửa sổ: ${String(e)}`;
  }
  return 'đã gọi show + unminimize + setFocus';
}

export async function chayDoCove(): Promise<void> {
  const core = await tauriCore();
  const nop = async (kq: unknown): Promise<void> => {
    try {
      await core.invoke('tu_kiem_ket_qua', { json: JSON.stringify(kq) });
    } catch (e) {
      console.error('[COVE-PROBE] không nộp được kết quả', e);
    }
  };
  try {
    const t0 = performance.now();
    const host = document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
    const loiMoi = await danhThucCuaSo();
    /* Cỡ giao diện áp TRƯỚC lượt vẽ đầu — y như `main.tsx`; nó ghi biến bố cục nên bỏ nó là đo
       một app có bố cục khác. */
    initUiScale();
    createRoot(host).render(React.createElement(App));
    /* Chờ cây lắng: `<App>` trong chế độ tự kiểm không có engine, nên nó dựng xong nhanh — nhưng
       Fabric về qua một chunk `import()` ĐỘNG và ĐÓ mới là thứ phải đợi. Hỏi bằng SỐ NODE chứ
       không bằng đồng hồ: một cây 50 node là một cây đã dựng. */
    for (let i = 0; i < 200 && host.querySelectorAll('*').length < 50; i += 1) await ngu(100);
    /* … rồi chờ BỐ CỤC, thứ khác hẳn: cây có node không có nghĩa là view đã được đo. */
    const khungTruoc = khungNhin();
    for (let i = 0; i < 300 && document.documentElement.clientWidth < 1; i += 1) await ngu(100);
    try {
      await document.fonts.ready;
    } catch {
      /* không có Font Loading API — chỉ mất một điều kiện chờ */
    }
    await ngu(1500);
    const khungSau = khungNhin();

    const bang = await chayBanCai();
    const hong = bang.filter((h) => h.loi);
    await nop({
      ok: hong.length === 0,
      loi: hong.length ? `${hong.length} phép đỏ` : null,
      giay: Math.round((performance.now() - t0) / 100) / 10,
      moiTruong: {
        url: location.href,
        webkit: /AppleWebKit/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent),
        cspMeta: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? null,
        node: host.querySelectorAll('*').length,
        /* Fabric có thật sự nạp trong bản cài không — nếu KHÔNG thì `CanvasSky` chưa từng mount
           và mọi hàng dưới nói về một app khác. Hỏi bằng chính DOM mà Fabric đẻ ra. */
        canvasFabric: document.querySelectorAll('canvas.upper-canvas').length,
        loiMoi,
        khungTruoc,
        khungSau,
      },
      bang,
    });
  } catch (e) {
    await nop({ ok: false, loi: String(e instanceof Error ? (e.stack ?? e.message) : e) });
  }
}
