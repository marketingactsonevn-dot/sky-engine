/**
 * GATE `check:cut:watermark:ui` — LUỒNG XOÁ WATERMARK TRONG FAST CUT, CHẠY TRÊN DOM THẬT (jsdom).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VIẾT LẠI 28/08 (mũi FC-UX) — GATE CŨ CANH MỘT HỘP THOẠI KHÔNG CÒN TỒN TẠI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản cũ mount `WatermarkPanel` và đi qua ba bước của nó: bấm từng clip trong một danh sách
 * riêng (`data-wm-source`), bấm DETECT WATERMARK, bấm ADJUST rồi mới kéo được hộp, bấm CONFIRM,
 * bấm CONFIRM ALL, bấm REMOVE WATERMARK. Đại ca dùng bản cài 3.3 và báo đúng cái luồng ấy là
 * quá rối. `WatermarkPanel.tsx` đã XOÁ; mọi phép canh riêng hộp thoại ấy chết theo nó:
 *
 *   · «hộp thoại liệt kê đúng các nguồn đã nạp» / «chưa chọn clip nào ⇒ DETECT mờ» / «chọn hai
 *     clip ⇒ DETECT bật» — BỎ. Bước «chọn clip» không còn: vùng chọn đã có sẵn trên timeline, và
 *     phép thay thế nó là **C1** dưới đây (chọn một clip trên timeline ⇒ chỉ MỘT path đi xuống
 *     Rust), tức phép mạnh hơn: nó canh cả cái mapping clip→nguồn mà bản cũ không có.
 *   · «bấm ADJUST ⇒ mọc đúng bốn tay nắm» — ĐẢO NGƯỢC thành **C5**: bốn tay nắm phải có SẴN, và
 *     KHÔNG được còn nút nào tên ADJUST. Một phép canh sự tồn tại của bước vừa bị bỏ mà để lại
 *     thì lần refactor sau sẽ có người «sửa cho gate xanh» bằng cách dựng lại bước ấy.
 *   · «mở hộp thoại là đi hỏi lại hàng đợi» — GIỮ, đổi chỗ bấm (§N4 không đổi).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NĂM TẦNG — VÀ VÌ SAO KHÔNG TRÙNG `check:cut:watermark`
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * `check:cut:watermark` canh ENGINE: bộ lọc `removelogo` có trong sidecar không, cargo test chạy
 * thật, ARGV phát lại trên binary đóng gói và ĐO PIXEL. Nó không biết một chữ nào về giao diện.
 * Gate này canh nửa còn lại — cái nửa mà người dùng chạm vào:
 *
 *   TẦNG A · HỢP ĐỒNG SỐ VỚI RUST. `core/watermark.ts` giữ một bản chép mặc định của
 *     `watermark/thamso.rs`. Bản chép nào cũng trôi, nên ở đây ĐỌC `thamso.rs` bằng chữ và so
 *     từng con số.
 *   TẦNG B · HÌNH HỌC + MÁY TRẠNG THÁI, THUẦN. Kẹp hộp, kéo góc neo góc đối diện, đổi px màn
 *     hình sang px nguồn, reducer hàng đợi (§N1), VÀ (mới 28/08) `nguonChoLuot` — luật «vùng
 *     chọn trên timeline biến thành những file nào».
 *   TẦNG C · LUỒNG THẬT TRÊN DOM, ĐÚNG SÁU NHỊP ĐẠI CA YÊU CẦU: chọn clip trên timeline → bấm
 *     nút → dò → THẤY VÙNG TRÊN KHUNG XEM TRƯỚC → chỉnh thẳng trên đó → một nút xác nhận-và-xoá
 *     → hàng đợi. Rust giả cắt đúng cửa `window.__TAURI_INTERNALS__`.
 *   TẦNG D · CONFIG HUB ĐỔI ĐƯỢC HÀNH VI (vùng thủ công THẮNG máy dò).
 *   TẦNG E · CHỖ ĐỨNG CỦA HAI NÚT (mới 28/08, vấn đề 5). Mount CHÍNH `Timeline` và đòi hai nút
 *     «Dựng highlight» / «Xoá watermark» là ANH EM RUỘT của nút «Bỏ chọn tất cả». Đây là phép
 *     duy nhất chặn được việc ai đó lặng lẽ dời chúng về cột Phiên — chỗ Đại ca đã nói là không
 *     nhìn thấy.
 *
 * ⚠ KHÔNG MỘT PHÉP NÀO Ở ĐÂY PHÁT BIỂU VỀ HÌNH DẠNG/PIXEL. jsdom KHÔNG chạy layout
 * (§I-bis mục 16): `getBoundingClientRect()` trả 0 và `max-height` không được giải. Cái gate này ghim
 * là BẤT BIẾN SINH RA HÌNH DẠNG (class, THỨ TỰ và QUAN HỆ CHA-CON trong DOM, phần trăm ghi trong
 * `style`) và LOGIC. «Anh em ruột» ở tầng E là quan hệ DOM, không phải khoảng cách trên màn hình;
 * «hộp nằm đúng chỗ trên khung hình» thì vẫn phải một mắt người xem. Riêng cú kéo chuột: số đo
 * khung được BƠM VÀO (`getBoundingClientRect` giả) — thứ được đo là phép đổi px-màn-hình →
 * px-nguồn, KHÔNG phải khung ấy có thật rộng bấy nhiêu hay không.
 *
 * PHẦN ĐÃ ĐO BẰNG PIXEL THẬT NẰM Ở NGOÀI GATE NÀY, và đây là chỗ ghi lại để không ai đo lại từ
 * đầu (đo trong WebKit của chính app, dev server 5174, **28/08/2026**):
 *   · Thanh điều khiển timeline ở **1280×720**: «CHỌN TẤT CẢ» 278…374 · «DỰNG HIGHLIGHT»
 *     388…503 (115 px) · «XOÁ WATERMARK» 509…624 (115 px) — ba nút liền một hàng, cùng cha.
 *   · Thu cửa sổ về **1024×720** (đúng `minWidth` của cửa sổ Tauri): mép phải xa nhất của cụm
 *     vẫn là **624 px**, và `documentElement.scrollWidth === innerWidth` — không nút nào tràn ra
 *     ngoài cửa sổ. Đây là phép phải làm vì §I-bis-17: một cụm `shrink-0` cuối hàng flex không
 *     tràn ra thanh cuộn mà tràn RA NGOÀI CỬA SỔ, im lặng. Thanh này mang `wrap` nên nó xuống
 *     dòng thay vì trốn ra ngoài — nhưng «nên» không phải là một phép đo.
 *   · Khuôn letterbox của khung xem trước: ba số đo + một đối chứng âm, chép trong docstring của
 *     `src/cut/components/WatermarkStage.tsx`.
 *
 * ⚠ Ba con số trên HẾT HẠN khi điều kiện đo đổi (đổi nhãn nút, thêm nút vào cụm, đổi ngôn ngữ
 * mặc định, đổi cỡ chữ) — luật hằng-số-sinh-từ-phép-đo, §B. Chúng KHÔNG được gate canh.
 *
 * MŨI FC-LUỒNG (29/08) NỐI THÊM VÀO GATE NÀY (không gate mới — cùng một luồng người dùng):
 *   · Tầng A: hằng `DAU_SAN_XEM_TRUOC` (TS) so bằng CHỮ với `san_xem_truoc()` (Rust).
 *   · Tầng B: `xoaVung` (xoá hộp) + `vungTuKeo` (kéo vẽ hộp mới) + `yeuCauChay` mang
 *     `staging: true`, KHÔNG còn `outputDir` — bằng chứng đỏ của bản cũ: repro 29/08 cho thấy
 *     `watermark_run` nhận `outputDir: "/Users/.../Desktop/clips"` và không có `staging`.
 *   · Tầng C: nút ✕ + phím Delete xoá hộp · kéo vẽ hộp trên khung (rect bơm) · confirm ⇒ hàng
 *     nhận đúng N việc staging · `done` ⇒ NGUỒN TRONG STORE THAY sang bản sạch (giữ tên gốc,
 *     ⌘Z trả bản gốc) · lượt xoá thứ hai ⇒ bản staging cũ bị `watermark_discard_staged` ·
 *     đoạn chữ dài rời hiện-thường-trực vào InfoDot.
 *
 * 04/09 (lệnh Đại ca sau bản 2.0) NỐI THÊM, cùng một luồng người dùng:
 *   · C5-mượt: «nút Draw… giật lag» — đếm commit React (Profiler) + số lần hộp bị tháo-lắp trong
 *     40 pointermove; số ĐO TRƯỚC SỬA ghi ngay trong phép (40/40), hợp đồng mới 0/0 + 1 lúc thả.
 *   · C1-vỏ: «design lại giống Build highlight» — vỏ tách làm THANH (`WatermarkBar`, chuỗi class
 *     gốc phải TRÙNG chuỗi của `HighlightBar`) + HÌNH trên thẻ khung (`WatermarkStage`); thanh
 *     mang Rescan · Draw · Fast/Quality · Strength · Details · Clean · ✕; Details mở ra đệm/nhoè/
 *     giữ tiếng/độ nhạy/số khung ghi vào CÙNG cửa `ghiThamSoWatermark`.
 *   · Tầng E: hai công cụ LOẠI TRỪ NHAU (`congCuSanKhau`) và hai nút toolbar mang `aria-pressed`.
 *
 * Chạy: npm run check:cut:watermark:ui
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiDangGiuCapture, bamTrai, goInput, goPhim, moMoiTruong } from './dom-that';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let dem = 0;
const hong: string[] = [];
function check(ten: string, ok: boolean, chiTiet = ''): void {
  dem += 1;
  if (ok) console.log(`  ✓ ${ten}`);
  else {
    hong.push(`${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
    console.error(`  ✗ ${ten}${chiTiet ? ` — ${chiTiet}` : ''}`);
  }
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MÔI TRƯỜNG — jsdom + Rust giả. Dựng TRƯỚC mọi import của src/.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const { win } = moMoiTruong();

/* ── `requestVideoFrameCallback` GIẢ, CẮM TRƯỚC MỌI LƯỢT MOUNT (mũi FC-PREVIEW-WK, 29/08) ──
   jsdom không có API này, mà WKWebView của bản cài thì CÓ (đã đo trên macOS 27) — nên nếu
   không cắm, gate sẽ chạy đúng cái nhánh mà bản cài KHÔNG chạy, và bất biến quan trọng nhất
   của mũi này không được canh bởi phép nào.

   Bất biến ấy: `loadeddata`/`seeked` KHÔNG chứng minh có khung hình. Đo được trên WKWebView,
   file `start_time` 0,166, mồi `currentTime = 0`: cả hai sự kiện nổ, `readyState` lên 4, và
   canvas không có một pixel nào của video. `requestVideoFrameCallback` chỉ bắn khi một khung
   ĐÃ ĐƯỢC TRÌNH RA, nên ở đâu có nó thì nó là trọng tài duy nhất.

   Bản giả này KHÔNG tự bắn: nó chỉ giữ callback lại để phép thử tự bấm cò, tức gate quyết định
   được lúc nào «đã có khung» — đúng thứ cần để đối chứng ÂM (sự kiện nổ mà khung chưa có). */
const rvfcCho: Array<() => void> = [];
Object.defineProperty(win.HTMLVideoElement.prototype, 'requestVideoFrameCallback', {
  configurable: true,
  writable: true,
  value(cb: () => void) {
    rvfcCho.push(cb);
    return rvfcCho.length;
  },
});
Object.defineProperty(win.HTMLVideoElement.prototype, 'cancelVideoFrameCallback', {
  configurable: true,
  writable: true,
  value(id: number) {
    rvfcCho[id - 1] = () => {};
  },
});
/** Bấm cò khung hình đầu tiên — mô phỏng «media stack đã TRÌNH một khung ra màn hình». */
const banKhung = () => {
  const ds = rvfcCho.splice(0, rvfcCho.length);
  for (const cb of ds) cb();
};

type Handler = (e: { event: string; id: number; payload: unknown }) => void;
const nguoiNghe = new Map<string, Handler[]>();
let idNghe = 1;

/** Sổ Rust giả: mỗi lệnh một hàm. Lệnh không khai ⇒ null (đủ cho lệnh gate không dùng). */
const kichBan: Record<string, (arg: Record<string, unknown>) => Promise<unknown>> = {};
/** Nhật ký mọi lời gọi IPC — phép «gửi đúng cái gì xuống Rust» đọc từ đây. */
const nhatKy: Array<{ cmd: string; arg: Record<string, unknown> }> = [];

(win as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
  unregisterListener: () => {},
};
(win as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  transformCallback: (cb: unknown) => cb,
  // Đường swap dựng URL phát cho bản sạch qua `convertFileSrc` — bản thật trả `asset://…`.
  convertFileSrc: (p: string) => `asset://${p}`,
  invoke: async (cmd: string, arg: Record<string, unknown>) => {
    if (cmd === 'plugin:event|listen') {
      const ten = arg.event as string;
      const ds = nguoiNghe.get(ten) ?? [];
      ds.push(arg.handler as Handler);
      nguoiNghe.set(ten, ds);
      return idNghe++;
    }
    if (cmd === 'plugin:event|unlisten') return null;
    nhatKy.push({ cmd, arg });
    const f = kichBan[cmd];
    return f ? f(arg) : null;
  },
};

/** Rust giả phát một event lên webview. */
function phat(kenh: string, payload: unknown): void {
  for (const h of nguoiNghe.get(kenh) ?? []) h({ event: kenh, id: 0, payload });
}

const lanCuoi = (cmd: string) => [...nhatKy].reverse().find((x) => x.cmd === cmd);
/** Bóc chú thích cho phép quét-chữ-tìm-lời-gọi — cùng lý do với `verify-fc-state.ts::boChuThich`:
    kho này nhắc tên hàm trong chú thích rất nhiều, đếm trên văn bản thô là phép không đỏ được. */
const boChuThich = (ma: string) => ma.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const demGoi = (cmd: string) => nhatKy.filter((x) => x.cmd === cmd).length;

async function main(): Promise<void> {
  /* Nạp mã app qua VITE: `host.ts` của Cut đọc store của host, mà store ấy đọc
     `import.meta.env.DEV` lúc import — tsx không có biến đó (cùng lý do `check-row.tsx` làm thế).
     Vite cũng là trình nạp duy nhất cho `react`, để component và `act` là MỘT React. */
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    root: APP,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false },
    define: { __APP_VERSION__: '"0.0.0"' },
  });

  /* React nạp bằng `import()` của Node, KHÔNG qua `ssrLoadModule`: react là CJS và
     `ssrLoadModule('react')` chết với «module is not defined». Vite externalize `react` cho SSR,
     nên module mà component nạp và module ở đây là MỘT — điều kiện để `act()` bao được lượt vẽ
     của chính cây ấy. */
  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.ts');
  i18n.setLang('en'); // khoá = câu tiếng Anh; so chuỗi không phụ thuộc bản dịch
  const wm = await vite.ssrLoadModule('/src/cut/core/watermark.ts');
  const { useStore } = await vite.ssrLoadModule('/src/cut/store/useStore.ts');
  const { useCongCu } = await vite.ssrLoadModule('/src/cut/store/congCu.ts');
  const { WatermarkStage } = await vite.ssrLoadModule('/src/cut/components/WatermarkStage.tsx');
  /* 04/09: vỏ tách làm hai mảnh anh em — gate mount CẢ HAI vào một host, như `CutWorkspace` mount
     chúng vào cùng một cột (thẻ khung xem trước + thanh dưới nó). */
  const { WatermarkBar } = await vite.ssrLoadModule('/src/cut/components/WatermarkBar.tsx');
  const { docThamSoWatermark, ghiThamSoWatermark: ghiTsWm } = await vite.ssrLoadModule('/src/cut/services/watermarkSettings.ts');
  /* Tai nghe THAY NGUỒN — CutWorkspace cắm nó lúc mount; gate cắm y như thế (tầng E có phép
     chữ canh đúng cái dây này trong CutWorkspace.tsx). */
  const { initWatermarkSwap } = await vite.ssrLoadModule('/src/cut/services/watermarkSwap.ts');
  initWatermarkSwap();
  /* Store của HOST — nơi toast rơi vào; cùng module graph với `host.ts` nhờ ssrLoadModule cache. */
  const hostStore = await vite.ssrLoadModule('/src/store/useStore.ts');

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG A · MẶC ĐỊNH CỦA TS PHẢI BẰNG MẶC ĐỊNH CỦA RUST
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nTẦNG A — hợp đồng số với watermark/thamso.rs');
  {
    const rs = readFileSync(join(APP, 'src-tauri', 'src', 'watermark', 'thamso.rs'), 'utf8');
    /** Đọc `ten: <giá trị>,` trong khối `impl Default` — chỉ khối ấy, không phải cả file. */
    const docKhoi = (sau: string): Record<string, string> => {
      const i = rs.indexOf(sau);
      const doan = rs.slice(i, i + 900);
      const ra: Record<string, string> = {};
      for (const m of doan.matchAll(/^\s{12}([a-z_]+):\s*([^,\n]+),/gm)) ra[m[1]] = m[2].trim();
      return ra;
    };
    /** Hằng `pub const TEN: <kiểu> = <số>;` — mặc định khai gián tiếp qua hằng. */
    const hang = (ten: string): string => {
      const m = rs.match(new RegExp(`pub const ${ten}:[^=]+=\\s*([^;]+);`));
      return m ? m[1].trim() : '';
    };
    const soCua = (v: string): number => (/^\d+$/.test(v) ? Number(v) : Number(hang(v)));

    const doRs = docKhoi('impl Default for ThamSoDo');
    const xoaRs = docKhoi('impl Default for ThamSoXoa');
    const camel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

    const soTruong = Object.keys(doRs).length + Object.keys(xoaRs).length;
    check(
      'đọc được cả hai khối `impl Default` của thamso.rs (đối chứng âm của chính tầng này)',
      soTruong === 14,
      `đọc ra ${soTruong} trường, mong 14`,
    );
    for (const [ten, giaTri] of Object.entries(doRs)) {
      const ts = (wm.MAC_DINH_DO as Record<string, number>)[camel(ten)];
      check(`ThamSoDo.${ten} — Rust ${giaTri} = TS ${ts}`, soCua(giaTri) === ts, `${giaTri} ≠ ${ts}`);
    }
    for (const [ten, giaTri] of Object.entries(xoaRs)) {
      const ts = (wm.MAC_DINH_XOA as Record<string, number | boolean | string>)[camel(ten)];
      // Ba dạng giá trị của Default bên Rust: bool · số (trực tiếp hoặc qua hằng) · biến thể
      // enum (`PhuongPhapXoa::Quality` — serde camelCase nên chuỗi TS là biến thể viết thường).
      const bang =
        giaTri === 'true' || giaTri === 'false'
          ? (giaTri === 'true') === ts
          : giaTri.includes('::')
            ? (giaTri.split('::').pop() ?? '').toLowerCase() === String(ts).toLowerCase()
            : soCua(giaTri) === ts;
      check(`ThamSoXoa.${ten} — Rust ${giaTri} = TS ${String(ts)}`, bang, `${giaTri} ≠ ${String(ts)}`);
    }
    const wmRs = readFileSync(join(APP, 'src-tauri', 'src', 'watermark.rs'), 'utf8');
    const kenhRs = wmRs.match(/pub const KENH: &str = "([^"]+)"/)?.[1];
    check(
      `kênh sự kiện trùng nhau (${String(kenhRs)})`,
      kenhRs === wm.KENH_WATERMARK,
      `Rust ${String(kenhRs)} ≠ TS ${wm.KENH_WATERMARK}`,
    );
    /* Mũi FC-LUỒNG: TS nhận diện «đường ra là bản xem trước» bằng mẩu tên sân — mẩu ấy phải là
       ĐÚNG chuỗi mà `san_xem_truoc()` format bên Rust, nếu không cú thay-nguồn im lặng không
       bao giờ chạy (một bản trôi là đúng hình dạng «bấm mà không thấy gì»). */
    check(
      `sân xem trước trùng tên hai bên (${wm.DAU_SAN_XEM_TRUOC})`,
      wmRs.includes(`"${wm.DAU_SAN_XEM_TRUOC}{}"`),
      `watermark.rs không còn format!("${wm.DAU_SAN_XEM_TRUOC}{}", …)`,
    );

    /* MŨI FC-PREVIEW (29/08) — ĐỒNG HỒ LẤY MẪU LÀ MỘT BẢN CHÉP NỮA, NÊN CANH NÓ NHƯ CANH thamso.rs.
       `mocKhungDaiDien` (TS) chép công thức của `dovung.rs::moc_thoi_gian` để khung xem trước dừng
       ĐÚNG mốc máy dò đã chấm. Đổi công thức bên Rust mà quên bên TS thì Đại ca duyệt một khung
       khác với khung máy chấm — im lặng, không lỗi nào. Nên đọc `dovung.rs` bằng CHỮ. */
    const doRsFile = readFileSync(join(APP, 'src-tauri', 'src', 'watermark', 'dovung.rs'), 'utf8');
    check(
      'công thức mốc lấy mẫu bên Rust vẫn là `dur * (i + 0,5) / n` (đối chứng chữ)',
      doRsFile.includes('dur * (f64::from(i) + 0.5) / f64::from(n)'),
      'dovung.rs::moc_thoi_gian đã đổi công thức — `mocKhungDaiDien` bên TS phải đổi theo',
    );
    {
      /* Cùng bộ số với `#[test] moc_thoi_gian_nam_giua_khoang` bên Rust: 12 mẫu trên 3 s.
         Mẫu GIỮA là i = ⌊12/2⌋ = 6 ⇒ 3 × 6,5 / 12 = 1,625 s. */
      const ts = wm.mocKhungDaiDien(3_000_000, 12) as number;
      check(
        'TS tính mốc mẫu GIỮA đúng bằng công thức Rust (12 mẫu / 3 s ⇒ 1,625 s)',
        Math.abs(ts - 1.625) < 1e-9,
        String(ts),
      );
    }
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG B · HÌNH HỌC + REDUCER HÀNG ĐỢI + LUẬT «VÙNG CHỌN → NGUỒN» (thuần)
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nTẦNG B — hình học hộp, reducer hàng đợi, và vùng chọn → nguồn');
  {
    const KHO_W = 1920;
    const KHO_H = 1080;
    const v = { x: 1600, y: 980, w: 260, h: 60 };

    const dich = wm.dichVung(v, 50, 50, KHO_W, KHO_H);
    check(
      'kéo hộp ra ngoài mép phải/dưới thì KẸP lại, không tràn khung',
      dich.x + dich.w <= KHO_W && dich.y + dich.h <= KHO_H,
      JSON.stringify(dich),
    );
    check('kẹp KHÔNG được đổi cỡ hộp khi chỉ di chuyển', dich.w === v.w && dich.h === v.h, JSON.stringify(dich));

    const keoTT = wm.doiCoVung(v, 'tt', -100, -20, KHO_W, KHO_H);
    check(
      'kéo góc trên-trái thì góc DƯỚI-PHẢI đứng yên',
      keoTT.x + keoTT.w === v.x + v.w && keoTT.y + keoTT.h === v.y + v.h,
      JSON.stringify(keoTT),
    );
    check('kéo góc trên-trái ra ngoài thì hộp TO ra', keoTT.w > v.w && keoTT.h > v.h, JSON.stringify(keoTT));

    const beo = wm.doiCoVung(v, 'dp', -10_000, -10_000, KHO_W, KHO_H);
    check(
      'kéo lộn mép thì giữ cạnh tối thiểu, không sinh hộp âm',
      beo.w >= wm.CANH_TOI_THIEU_PX && beo.h >= wm.CANH_TOI_THIEU_PX,
      JSON.stringify(beo),
    );

    check('khung chưa layout (bề rộng 0) ⇒ cú kéo dịch 0 px, không Infinity', wm.pxManHinhSangNguon(37, 0, 1920) === 0);
    check('đổi px màn hình sang px nguồn theo đúng tỉ lệ', wm.pxManHinhSangNguon(10, 480, 1920) === 40);

    /* ── MỐC KHUNG ĐEM RA XEM (mũi FC-PREVIEW, 29/08) ────────────────────────────────────
       Phép QUAN TRỌNG NHẤT ở đây là phép «KHÔNG được là 0»: bản 3.5 để thẻ <video> đứng ở
       t=0 và đó là toàn bộ chuyện «khung xem trống» Đại ca chụp lại — t=0 của clip Gemini/
       Flow/CapCut là khung đen hoặc fade-in, và cũng đúng là mốc mà `moc_thoi_gian` cố tình
       không lấy. Ba phép còn lại canh ba ca chia-cho-0 (thời lượng/số mẫu không đo được). */
    {
      const moc = wm.mocKhungDaiDien(6_000_000, 12) as number;
      check(
        'clip 6 s + 12 mẫu ⇒ khung xem trước dừng ở 3,25 s (mẫu GIỮA), TUYỆT ĐỐI không phải 0',
        moc === 3.25,
        String(moc),
      );
      check('mốc luôn nằm TRONG clip, không rơi ra sau đuôi', moc > 0 && moc < 6);
      check('thời lượng không đo được ⇒ 0 (người gọi tự lo), không NaN', wm.mocKhungDaiDien(0, 12) === 0);
      check('số mẫu 0 ⇒ 0, không chia cho 0', wm.mocKhungDaiDien(6_000_000, 0) === 0);
      check(
        'thời lượng `Infinity` (mp4 phân mảnh — bẫy đã có ở VideoPlayer) ⇒ 0, không Infinity',
        wm.mocKhungDaiDien(Number.POSITIVE_INFINITY, 12) === 0,
      );

      /* ── SÀN CỦA CÚ MỒI (mũi FC-PREVIEW-WK, 29/08 — đo trên WKWebView, không phải Chrome) ──
         `mocKhungDaiDien` trả 0 là ĐÚNG hợp đồng bản-chép-của-Rust của nó. Nhưng người gọi thì
         KHÔNG được mồi tới đúng số 0 ấy: đo được trên WKWebView, `currentTime = 0` trên một file
         có edit list (`start_time` 0,166 — clip điện thoại quay dọc) cho `seeked` + `readyState 4`
         mà KHÔNG một pixel video nào được vẽ. Chrome tự kẹp 0 lên 0,166 nên ở `npm run dev` ca
         này KHÔNG tồn tại — đây là bug chỉ bản cài mới có. Bảng đo ở `core/watermark.ts`. */
      check(
        'thời lượng chưa đo được ⇒ mốc MỒI vẫn > 0 — 0 là mốc đã ĐO ĐƯỢC là không ra khung nào trên WebKit',
        (wm.mocMoiKhung(0, 12) as number) > 0,
        String(wm.mocMoiKhung(0, 12)),
      );
      check(
        'sàn ấy đúng bằng `SAN_MOI_GIAY`, không phải một số gõ tay ở chỗ khác',
        wm.mocMoiKhung(0, 12) === wm.SAN_MOI_GIAY && (wm.SAN_MOI_GIAY as number) > 0,
        String(wm.SAN_MOI_GIAY),
      );
      check(
        '`Infinity` (mp4 phân mảnh) cũng đi qua sàn, không rơi về 0',
        (wm.mocMoiKhung(Number.POSITIVE_INFINITY, 12) as number) > 0,
      );
      check(
        'ĐO ĐƯỢC THỜI LƯỢNG thì sàn ĐỨNG NGOÀI — mốc vẫn là mẫu GIỮA của máy dò, không bị kẹp lên',
        wm.mocMoiKhung(6_000_000, 12) === 3.25,
        String(wm.mocMoiKhung(6_000_000, 12)),
      );
      check(
        'sàn không được to hơn chính mốc của clip ngắn — clip 2 s vẫn dừng ở mẫu giữa (1,083 s)',
        Math.abs((wm.mocMoiKhung(2_000_000, 12) as number) - (2 * 6.5) / 12) < 1e-9,
        String(wm.mocMoiKhung(2_000_000, 12)),
      );
    }

    /* ── LUẬT MỚI CỦA MŨI FC-UX: vùng chọn trên timeline biến thành những FILE nào ─────────
       Đây là thứ thay cho cả bước «chọn clip» của hộp thoại cũ, nên nó phải được canh kỹ hơn
       cái nó thay: ba ca, kể cả hai ca «không có gì được chọn». */
    const nguon = [
      { id: 'n1', ref: { path: '/videos/a.mp4', name: 'a.mp4', sizeBytes: 1 }, probe: null, url: 'asset://a' },
      { id: 'n2', ref: { path: '/videos/b.mp4', name: 'b.mp4', sizeBytes: 1 }, probe: null, url: 'asset://b' },
    ];
    const segs = [
      { id: 's1', sourceId: 'n1' },
      { id: 's2', sourceId: 'n1' },
      { id: 's3', sourceId: 'n2' },
      { id: 's4' }, // không mang sourceId = NGUỒN CHÍNH (quy ước multi-source có sẵn)
    ];
    const ten = (ds: Array<{ id: string }>) => ds.map((x) => x.id).join(',');
    check(
      'không chọn clip nào ⇒ MỌI nguồn đã nạp (nút không bao giờ mờ câm)',
      ten(wm.nguonChoLuot(nguon, segs, [])) === 'n1,n2',
    );
    check(
      'chọn một clip của nguồn 2 ⇒ ĐÚNG một file đi xuống Rust',
      ten(wm.nguonChoLuot(nguon, segs, ['s3'])) === 'n2',
    );
    check(
      'hai clip cắt từ CÙNG một master ⇒ MỘT lượt xoá, không phải hai',
      ten(wm.nguonChoLuot(nguon, segs, ['s1', 's2'])) === 'n1',
    );
    check(
      'clip không mang sourceId trỏ về nguồn chính (quy ước multi-source), không bị bỏ rơi',
      ten(wm.nguonChoLuot(nguon, segs, ['s4'])) === 'n1',
    );
    check(
      'vùng chọn không dính clip nào (chỉ overlay/nhạc) ⇒ lùi về mọi nguồn, không trả rỗng',
      ten(wm.nguonChoLuot(nguon, segs, ['khong-co-that'])) === 'n1,n2',
    );
    check('chưa nạp nguồn nào ⇒ rỗng, và đó là ca DUY NHẤT nút được mờ', wm.nguonChoLuot([], segs, []).length === 0);
    check(
      'thứ tự ra theo thứ tự NẠP, không theo thứ tự chọn',
      ten(wm.nguonChoLuot(nguon, segs, ['s3', 's1'])) === 'n1,n2',
    );

    /* Reducer — §N1: kết cục phải nhận được ở MỌI pha, kể cả khi mục còn `pending`. */
    /* Kiểu NỚI TAY có chủ ý (`status: string`): `wm` nạp qua `ssrLoadModule` nên là `any`, và
       nếu để tsc suy `status` thành literal `'pending'` thì mọi phép so với `'cancelled'` bị nó
       gạt là «không bao giờ trùng» — một lỗi biên dịch cho một phép thử ĐÚNG. */
    interface MucThu {
      clipId: string;
      sourcePath: string;
      outputPath: string;
      status: string;
      error: string | null;
      bytes: number;
      outUs: number;
      totalUs: number;
      regions: unknown[];
    }
    const muc: MucThu = {
      clipId: 'c1',
      sourcePath: '/a/c1.mp4',
      outputPath: '',
      status: 'pending',
      error: null,
      bytes: 0,
      outUs: 0,
      totalUs: 0,
      regions: [],
    };
    let anh: { items: MucThu[]; running: boolean } = { items: [muc], running: true };
    anh = wm.gopSuKien(anh, { type: 'cancelled', clipId: 'c1' });
    check('huỷ tới lúc mục CÒN CHỜ vẫn được ghi nhận (§N1)', anh.items[0].status === 'cancelled');
    check('huỷ KHÔNG để lại câu lỗi (§N4 — Dừng không phải một hỏng hóc)', anh.items[0].error === null);

    const lac = wm.gopSuKien(anh, { type: 'progress', clipId: 'khong-co', outUs: 5, totalUs: 10, speed: null });
    check('event của clipId lạ KHÔNG mọc thêm hàng, và trả về CHÍNH object cũ', lac === anh);

    let anh2 = wm.gopSuKien({ items: [{ ...muc, status: 'running' }], running: true }, {
      type: 'progress',
      clipId: 'c1',
      outUs: 3_000_000,
      totalUs: 6_000_000,
      speed: '2x',
    });
    check('tiến độ 3/6 s ⇒ 50%', wm.phanTramMuc(anh2.items[0]) === 50);
    anh2 = wm.gopSuKien(anh2, { type: 'progress', clipId: 'c1', outUs: 1, totalUs: 0, speed: null });
    check('totalUs = 0 ⇒ phần trăm là null (thanh KHÔNG XÁC ĐỊNH, không phải 0%)', wm.phanTramMuc(anh2.items[0]) === null);
    anh2 = wm.gopSuKien(anh2, { type: 'finished', done: 0, failed: 0, cancelled: 0 });
    check('`finished` chỉ hạ cờ chạy, KHÔNG tự chốt mục nào', anh2.running === false && anh2.items[0].status === 'running');

    /* «Xác nhận tất cả» không được bịa vùng cho clip chưa có vùng. */
    const clips = [
      { ...wm.clipTuNguon({ id: 'a', path: '/a.mp4', name: 'a', url: '' }), pha: 'daDo', width: 100, height: 100, regions: [{ x: 1, y: 1, w: 9, h: 9, confidence: 0.9, auto: true }] },
      { ...wm.clipTuNguon({ id: 'b', path: '/b.mp4', name: 'b', url: '' }), pha: 'khongThay', width: 100, height: 100 },
    ];
    const kq = wm.xacNhanTatCa(clips);
    check('CONFIRM ALL xác nhận clip có vùng', kq.clips[0].pha === 'daXacNhan' && kq.daXacNhan === 1);
    check('CONFIRM ALL KHÔNG bịa vùng cho clip không tìm thấy gì', kq.clips[1].pha === 'khongThay' && kq.boLai === 1);
    check('chỉ clip đã xác nhận mới vào hàng', wm.yeuCauChay(kq.clips).length === 1);
    /* Mũi FC-LUỒNG — «xem trong app trước, render sau». Bằng chứng đỏ của bản cũ (repro 29/08,
       mount thật + serde nghiêm): watermark_run nhận `outputDir: "/Users/…/Desktop/clips"` và
       không có `staging` — tức CONFIRM ghi thẳng vào thư mục người dùng. */
    const mucStaging = wm.yeuCauChay(kq.clips)[0];
    check('luồng mới: mọi mục xin STAGING (bản sạch vào sân app)', mucStaging.staging === true);
    check('…và KHÔNG mục nào còn mang outputDir', !('outputDir' in mucStaging));

    /* ── XOÁ HỘP (`xoaVung`) — Đại ca không xoá được hộp dư, thiếu sót phải bù ──────────── */
    const haiHop = {
      ...wm.clipTuNguon({ id: 'x', path: '/x.mp4', name: 'x', url: '' }),
      pha: 'daDo',
      width: 100,
      height: 100,
      regions: [
        { x: 1, y: 1, w: 9, h: 9, confidence: 0.9, auto: true },
        { x: 50, y: 50, w: 20, h: 20, confidence: 0.6, auto: true },
      ],
    };
    const conMot = wm.xoaVung(haiHop, 0);
    check('xoá hộp thứ nhất ⇒ còn ĐÚNG hộp thứ hai, pha giữ daDo', conMot.regions.length === 1 && conMot.regions[0].x === 50 && conMot.pha === 'daDo');
    const hetHop = wm.xoaVung(conMot, 0);
    check('xoá hộp CUỐI CÙNG ⇒ clip về khongThay (mở lối DRAW A BOX, và không còn vào được hàng)', hetHop.pha === 'khongThay' && hetHop.regions.length === 0 && !wm.xacNhanDuoc(hetHop));
    check('chỉ số bậy ⇒ trả nguyên clip, không nổ', wm.xoaVung(haiHop, 7) === haiHop);

    /* ── VẼ HỘP TỪ CÚ KÉO (`vungTuKeo`) — px màn hình → px nguồn, cùng tỉ lệ với cú kéo hộp ── */
    check(
      'kéo (20,20)→(120,70) trên khung 480×270 của nguồn 1920×1080 ⇒ hộp 80,80,400,200 px nguồn',
      JSON.stringify(wm.vungTuKeo(20, 20, 120, 70, 480, 270, 1920, 1080)) === JSON.stringify({ x: 80, y: 80, w: 400, h: 200 }),
      JSON.stringify(wm.vungTuKeo(20, 20, 120, 70, 480, 270, 1920, 1080)),
    );
    check(
      'kéo NGƯỢC chiều (120,70)→(20,20) vẫn ra đúng hộp ấy',
      JSON.stringify(wm.vungTuKeo(120, 70, 20, 20, 480, 270, 1920, 1080)) === JSON.stringify({ x: 80, y: 80, w: 400, h: 200 }),
    );
    check('khung chưa layout (jsdom) ⇒ null, không Infinity', wm.vungTuKeo(0, 0, 50, 50, 0, 0, 1920, 1080) === null);
    check('cú bấm hụt (< cạnh tối thiểu px nguồn) ⇒ null — không đẻ hộp từ một cú click', wm.vungTuKeo(0, 0, 1, 1, 480, 270, 1920, 1080) === null);
  }

  /* ── MŨI WM-UI (29/08) · «LƯỚT TIMELINE THÌ KHUNG XEM ĐI THEO» — PHẦN THUẦN ────────────────
     Đại ca báo trên bản cài 3.7 THẬT: «timeline vẫn hiện những clip còn lại nhưng khi lướt
     timeline để xem thì ko xem đc». Chẩn đoán + số đo trên Chrome thật nằm ở khối «MŨI WM-UI»
     trong `core/watermark.ts`; hai hàm dưới đây là chỗ luật ấy sống, nên chúng được canh ở đây
     chứ không phải trong một handler. */
  {
    const nguon = [
      { id: 'nA', ref: { path: '/v/a.mp4', name: 'a.mp4', sizeBytes: 1 }, probe: null, url: null },
      { id: 'nB', ref: { path: '/v/b.mp4', name: 'b.mp4', sizeBytes: 1 }, probe: null, url: null },
    ];
    /* Hai clip nối nhau trên timeline, và clip B CẮT TỪ GIỮA nguồn (startTime 4): đây là ca
       phân biệt «giây trên timeline» với «giây trong file», tức ca mà một phép chỉ trả timeline
       sẽ trượt. */
    const doan = [
      { id: 's1', sourceId: 'nA', tag: 'A', startTime: 0, endTime: 6, timelineStart: 0, isRetained: true },
      { id: 's2', sourceId: 'nB', tag: 'B', startTime: 4, endTime: 10, timelineStart: 6, isRetained: true },
    ];
    const tai = (giay: number) => wm.nguonDuoiPlayhead(nguon, doan, giay) as { id: string; giaySo: number } | null;
    check('playhead giây 2 ⇒ nguồn A, giây nguồn 2', JSON.stringify(tai(2)) === JSON.stringify({ id: 'nA', giaySo: 2 }), JSON.stringify(tai(2)));
    check(
      'playhead giây 9 ⇒ ĐỔI sang nguồn B, và giây NGUỒN là 7 chứ không phải 9 (clip cắt từ giữa file)',
      JSON.stringify(tai(9)) === JSON.stringify({ id: 'nB', giaySo: 7 }),
      JSON.stringify(tai(9)),
    );
    check('mép nối (giây 6) thuộc về clip SAU, không phải clip trước', tai(6)?.id === 'nB' && tai(6)?.giaySo === 4);
    check('playhead ngoài mọi clip ⇒ null (không đoán bừa một nguồn)', tai(99) === null);
    check('playhead NaN ⇒ null, không ném', tai(Number.NaN) === null);
    /* Clip trỏ vào một nguồn không còn trong danh sách: câu trả lời là CÁI MÀ `sourceOf` nói —
       rơi về nguồn chính. Đây là quy ước multi-source có sẵn của app; dựng một quy ước thứ hai
       ở đây («không thấy thì trả null») là hai bản chép của một luật, tức hai chỗ để lệch nhau.
       Phép này ghim rằng hàm mới KHÔNG tự nghĩ ra luật riêng. */
    check(
      'clip trỏ vào nguồn đã bị gỡ ⇒ đi theo đúng quy ước `sourceOf` (rơi về nguồn chính), không tự chế luật mới',
      wm.nguonDuoiPlayhead(nguon, [{ ...doan[0], sourceId: 'nMat' }], 2)?.id === 'nA',
    );
    check('chưa nạp nguồn nào ⇒ null', wm.nguonDuoiPlayhead([], doan, 2) === null);

    /* MỐC SEEK: sàn `SAN_MOI_GIAY` (0 không sinh ra khung nào trên WebKit — bảng đo ở hằng ấy)
       và trần `dài − 0,05` (đúng `duration` là mốc SAU mẫu hình cuối). */
    check('playhead giữa clip ⇒ mốc đúng bằng giây ấy', wm.mocTheoPlayhead(3.5, 6) === 3.5);
    check(
      `playhead ở đầu file (0) ⇒ mốc nâng lên sàn ${wm.SAN_MOI_GIAY} s, KHÔNG mồi vào 0`,
      wm.mocTheoPlayhead(0, 6) === wm.SAN_MOI_GIAY,
      String(wm.mocTheoPlayhead(0, 6)),
    );
    check('playhead ở hết đuôi ⇒ lùi khỏi mép (5,95 chứ không phải 6)', Math.abs((wm.mocTheoPlayhead(6, 6) as number) - 5.95) < 1e-9, String(wm.mocTheoPlayhead(6, 6)));
    check(
      'clip NGẮN HƠN cả cái sàn ⇒ trần thắng, mốc không bị đẩy ra ngoài file',
      Math.abs((wm.mocTheoPlayhead(0, 0.1) as number) - 0.05) < 1e-9,
      String(wm.mocTheoPlayhead(0, 0.1)),
    );
    check('chưa biết thời lượng ⇒ chỉ áp sàn, không kẹp trần bừa', wm.mocTheoPlayhead(12, 0) === 12);
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG C · LUỒNG THẬT TRÊN DOM — SÁU NHỊP ĐẠI CA YÊU CẦU
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nTẦNG C — chọn clip trên timeline → bấm → dò → vùng HIỆN TRÊN PREVIEW → một nút xác nhận-và-xoá');

  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  const ve = async (node: React.ReactNode) => {
    await act(async () => {
      root.render(React.createElement(React.StrictMode, null, node));
    });
  };
  const nhip = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  };
  const chu = () => host.textContent ?? '';
  const nut = (nhan: string) =>
    [...host.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === nhan) as
      | HTMLButtonElement
      | undefined;
  const theoData = (ten: string, giaTri: string) =>
    host.querySelector(`[data-${ten}="${giaTri}"]`) as HTMLElement | null;

  /* Hai nguồn đã nạp + ba clip trên timeline: đúng thứ mà `nguonChoLuot` đọc. */
  useStore.setState({
    sources: [
      { id: 'n1', ref: { path: '/videos/flow-1.mp4', name: 'flow-1.mp4', sizeBytes: 10 }, probe: null, url: 'asset://flow-1' },
      { id: 'n2', ref: { path: '/videos/flow-2.mp4', name: 'flow-2.mp4', sizeBytes: 10 }, probe: null, url: 'asset://flow-2' },
    ],
    segments: [
      { id: 's1', sourceId: 'n1', tag: 'A', startTime: 0, endTime: 1, timelineStart: 0, retained: true },
      { id: 's2', sourceId: 'n2', tag: 'B', startTime: 0, endTime: 1, timelineStart: 1, retained: true },
    ],
    selectedSegmentIds: [],
  });
  useStore.setState({ cutSettings: { ...useStore.getState().cutSettings, outputDir: '/ra' } });

  /** Sân xem trước GIẢ — mang đúng mẩu tên hợp đồng để `watermarkSwap` nhận diện. */
  const SAN = '/tmp/sky-watermark-clean-777';
  /** Đường ra staging duy nhất cho mỗi lượt — lượt sau khác lượt trước, như `duong_ra_khong_va_cham` thật. */
  let soLanRa = 0;

  kichBan.watermark_queue_status = async () => ({ items: [], running: false });
  kichBan.watermark_detect = async (arg) => {
    const paths = arg.paths as string[];
    // `includes` chứ không `endsWith`: lượt dò THỨ HAI chạy trên bản sạch «flow-1 - no watermark…»
    // (nguồn đã bị thay), và nó vẫn phải dò ra vùng như file gốc.
    return paths.map((p) =>
      p.includes('flow-1')
        ? {
            status: 'ok',
            sourcePath: p,
            width: 1920,
            height: 1080,
            durationUs: 6_000_000,
            regions: [{ x: 1600, y: 980, w: 260, h: 60, confidence: 0.82, auto: true }],
            framesAnalysed: 12,
            note: null,
          }
        : {
            status: 'ok',
            sourcePath: p,
            width: 1920,
            height: 1080,
            durationUs: 6_000_000,
            regions: [],
            framesAnalysed: 12,
            note: 'No steady corner overlay stood out from the moving picture.',
          },
    );
  };
  /* Cái mà UI GỬI XUỐNG `watermark_run`. Kiểu khai tường minh: biến chỉ được gán trong một
     callback, và tsc thu hẹp nó về `null` ở chỗ đọc nếu để nó tự suy. */
  let daXepHang: { items?: Array<Record<string, unknown>>; options?: Record<string, number> } | null = null;
  /** `accepted` của lượt `watermark_run` gần nhất — sự kiện `done` giả phải phát ĐÚNG outputPath
      mà «Rust» đã trả, không phải một chuỗi bịa trong test. */
  let ranNhat: Array<Record<string, unknown>> = [];
  kichBan.watermark_run = async (arg) => {
    daXepHang = arg as typeof daXepHang;
    const items = (arg.items as Array<Record<string, unknown>>).map((y) => ({
      clipId: y.clipId,
      sourcePath: y.sourcePath,
      // Mục staging vào SÂN của app với hậu tố thật; mục không staging (không còn tồn tại trong
      // luồng mới — nhưng mock nói đúng hợp đồng cũ) ra thư mục người dùng.
      outputPath: y.staging === true
        ? `${SAN}/${String(String(y.sourcePath).split('/').pop()).replace(/\.mp4$/, '')} - no watermark (${++soLanRa}).mp4`
        : `/ra/${String(y.sourcePath).split('/').pop()}`,
      status: 'pending',
      error: null,
      bytes: 0,
      outUs: 0,
      totalUs: 6_000_000,
      regions: y.regions,
    }));
    ranNhat = items;
    return { accepted: items, rejected: [] };
  };
  kichBan.watermark_cancel = async () => null;
  /* Ba lệnh của đường THAY NGUỒN (mũi FC-LUỒNG): dựng ref cho bản sạch, probe nó, và dọn bản
     staging cũ. `probe_source` trả NGUYÊN VĂN JSON ffprobe như Rust thật (TS tự parse). */
  kichBan.source_ref_for_path = async (arg) => ({
    path: arg.path,
    name: String(arg.path).split('/').pop(),
    sizeBytes: 4321,
  });
  kichBan.probe_source = async () =>
    JSON.stringify({
      streams: [{ index: 0, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080 }],
      format: { duration: '6.0', size: '4321', format_name: 'mov,mp4' },
    });
  kichBan.watermark_discard_staged = async (arg) => (arg.paths as string[]).length;
  /* `watermark_retry` trả về ẢNH CHỤP CẢ SỔ (không phải phần thêm) — đúng như Rust: mục hỏng về
     `pending`, mục đã xong giữ nguyên. Trả một mảng rỗng ở đây là mô tả sai engine, và §N5 đã
     ghi giá của việc mock nói khác engine. */
  kichBan.watermark_retry = async () => [
    { clipId: 'n1', sourcePath: '/videos/flow-1.mp4', outputPath: '/ra/flow-1.mp4', status: 'done', error: null, bytes: 1234, outUs: 0, totalUs: 6_000_000, regions: [] },
    { clipId: 'n2', sourcePath: '/videos/flow-2.mp4', outputPath: '', status: 'pending', error: null, bytes: 0, outUs: 0, totalUs: 6_000_000, regions: [] },
  ];

  /* ĐẾM LƯỢT COMMIT của cả khung duyệt — `Profiler` của React gọi `onRender` mỗi lần cây con
     commit. Đây là thước đo cho phép «kéo mượt» (C5-mượt): giật lag = mỗi pointermove là một
     lượt vẽ lại cả khung (video + chip + callout). React nạp qua `import()` của Node không đặt
     NODE_ENV=production nên Profiler sống thật, không phải no-op. */
  let soCommit = 0;
  await ve(
    React.createElement(
      React.Profiler,
      { id: 'wm', onRender: () => { soCommit += 1; } },
      React.createElement(React.Fragment, null, React.createElement(WatermarkStage), React.createElement(WatermarkBar)),
    ),
  );
  await nhip();

  /* C0 — NHỊP ĐẦU TIÊN CỦA ĐẠI CA: chưa bấm gì thì KHÔNG có gì bung ra. Đây là phép chống tái
     phát của chính vấn đề 6 («hộp thoại to phức tạp mở ra ngay»). */
  check('chưa bấm nút ⇒ khung xem trước KHÔNG bị chiếm, không có gì bung ra', theoData('wm-stage', '') === null && host.querySelector('[data-wm-stage]') === null);
  check('…và thanh «Xoá watermark» cũng chưa hiện (một `null` sạch, như HighlightBar)', host.querySelector('[data-testid="watermark-bar"]') === null);
  check('…và chưa gọi một lệnh dò nào', demGoi('watermark_detect') === 0);

  /* C1 — chọn ĐÚNG MỘT clip trên timeline (clip của nguồn 2) rồi bấm nút. */
  useStore.setState({ selectedSegmentIds: ['s2'] });
  await act(async () => {
    useCongCu.getState().moWatermark();
  });
  await nhip();

  check('bấm nút ⇒ chế độ chiếm khung xem trước', host.querySelector('[data-wm-stage]') !== null);

  /* ── C1-vỏ · MỘT GIẢI PHẪU VỚI «DỰNG HIGHLIGHT» (lệnh Đại ca 04/09) ─────────────────────────
     Bản 2.0: watermark là một KHUNG lớn có thanh tiêu đề riêng (tên · ? · Clean · ✕) đè lên khung
     xem trước; highlight là một THANH dưới khung. Nay watermark cũng là thanh ấy: chuỗi class gốc
     của thanh phải TRÙNG chuỗi của HighlightBar (đọc từ chính file HighlightBar.tsx — đổi khuôn
     một bên là gate đỏ ngay), thanh KHÔNG nằm trong khung, và mọi quyết định (Rescan · Draw ·
     Fast/Quality · Strength · Details · Clean · ✕) ở trên thanh; khung chỉ còn hình + thanh tua. */
  {
    const bar = host.querySelector('[data-testid="watermark-bar"]') as HTMLElement | null;
    const stage = host.querySelector('[data-wm-stage]') as HTMLElement | null;
    check('bấm nút ⇒ THANH «Xoá watermark» hiện dưới khung (cùng cách mở với HighlightBar)', bar !== null);
    const hlSrc = readFileSync(join(APP, 'src', 'cut', 'components', 'HighlightBar.tsx'), 'utf8');
    const hlClass = hlSrc.match(/data-testid="highlight-bar"\s*\n\s*className="([^"]+)"/)?.[1] ?? null;
    check('đối chứng — đọc được chuỗi class gốc của HighlightBar từ chính file ấy', typeof hlClass === 'string' && hlClass.length > 20, String(hlClass));
    check(
      'thanh watermark mang ĐÚNG chuỗi class gốc của HighlightBar (một khuôn, không phải «na ná»)',
      bar !== null && hlClass !== null && bar.className === hlClass,
      `${bar?.className} ≠ ${hlClass}`,
    );
    check('thanh KHÔNG nằm trong khung xem trước — nó là em của thẻ khung, như HighlightBar', bar !== null && stage !== null && !stage.contains(bar) && !bar.contains(stage));
    check('khung KHÔNG còn thanh tiêu đề riêng (chữ «Remove watermark» cỡ title chỉ ở trên thanh)', stage !== null && stage.querySelector('.text-title') === null && bar !== null && bar.querySelector('.text-title')?.textContent === 'Remove watermark');
    const trongBar = (nhan: string) => [...(bar?.querySelectorAll('button') ?? [])].find((b) => (b.textContent ?? '').trim() === nhan);
    check('thanh có nút Rescan (dò lại theo vùng chọn hiện tại)', trongBar('Rescan') !== undefined || trongBar('Scanning…') !== undefined);
    check('thanh có nút Draw', trongBar('Draw') !== undefined);
    check('thanh có Fast pass | Quality pass', trongBar('Fast pass') !== undefined && trongBar('Quality pass') !== undefined);
    check('thanh có thanh kéo Strength', bar?.querySelector('[data-wm-domanh]') !== null);
    const nutChiTiet = trongBar('Details');
    check('thanh có nút Details (aria-expanded, đóng mặc định — như Highlight)', nutChiTiet !== undefined && nutChiTiet.getAttribute('aria-expanded') === 'false');
    check('thanh có nút chính Clean và nút ✕', trongBar('Clean') !== undefined && [...(bar?.querySelectorAll('button') ?? [])].some((b) => b.getAttribute('aria-label') === 'Leave watermark mode'));
    check('nút chính là nút primary DUY NHẤT trên thanh (phân cấp hành động)', [...(bar?.querySelectorAll('button') ?? [])].filter((b) => b.className.includes('bg-brand')).length === 1);
    check('khung chỉ còn HÌNH + THANH TUA: không nút chính, không hàng đợi, không callout trong khung', stage !== null && ![...stage.querySelectorAll('button')].some((b) => (b.textContent ?? '').trim().startsWith('Clean')) && stage.querySelector('[data-wm-queue]') === null);

    /* Details mở ra đệm/nhoè/giữ tiếng/độ nhạy/số khung — ghi vào CÙNG cửa với Config Hub. */
    await act(async () => {
      bamTrai(win, nutChiTiet!);
    });
    const chiTiet = host.querySelector('[data-wm-chitiet]') as HTMLElement | null;
    check('bấm Details ⇒ hàng chi tiết mở (đệm · nhoè · giữ tiếng · độ nhạy · số khung)',
      chiTiet !== null && ['Padding (px)', 'Feather (px)', 'Keep audio', 'Sensitivity', 'Frames sampled'].every((c) => (chiTiet.textContent ?? '').includes(c)),
      chiTiet?.textContent ?? 'không có hàng chi tiết');
    const oDem = chiTiet?.querySelector('input[type="number"]') as HTMLInputElement | null;
    if (oDem) {
      await act(async () => {
        goInput(win, oDem, '33');
        oDem.dispatchEvent(new win.FocusEvent('blur'));
        oDem.dispatchEvent(new win.Event('focusout', { bubbles: true }));
      });
    }
    check('gõ đệm 33 rồi rời ô ⇒ ghi vào CHÍNH bộ tham số của Config Hub (một cửa ghi)', docThamSoWatermark().xoa.paddingPx === 33, String(docThamSoWatermark().xoa.paddingPx));
    const doManh = bar?.querySelector('[data-wm-domanh]') as HTMLInputElement | null;
    if (doManh) {
      await act(async () => {
        goInput(win, doManh, '77');
      });
    }
    check('kéo Strength trên thanh ⇒ cùng cửa ghi (strength 77)', docThamSoWatermark().xoa.strength === 77, String(docThamSoWatermark().xoa.strength));
    await act(async () => {
      bamTrai(win, trongBar('Quality pass')!);
    });
    check('bấm Quality pass ⇒ method = quality', docThamSoWatermark().xoa.method === 'quality', String(docThamSoWatermark().xoa.method));
    // Trả bộ số về mặc định để các phép sau (C9 so `paddingPx` với Rust) không đọc nhầm.
    ghiTsWm(wm.MAC_DINH_THAM_SO);
    await act(async () => {
      bamTrai(win, trongBar('Details')!);
    });
    check('bấm Details lần nữa ⇒ hàng chi tiết gập lại', host.querySelector('[data-wm-chitiet]') === null);
  }
  check('mở chế độ là đi hỏi lại hàng đợi của Rust (§N4)', demGoi('watermark_queue_status') >= 1);
  check(
    'chọn MỘT clip trên timeline ⇒ gửi xuống Rust ĐÚNG file của clip ấy, không phải cả hai nguồn',
    JSON.stringify((lanCuoi('watermark_detect')?.arg.paths as string[]) ?? []) === JSON.stringify(['/videos/flow-2.mp4']),
    JSON.stringify(lanCuoi('watermark_detect')?.arg.paths),
  );

  /* C2 — đổi vùng chọn rồi bấm lần nữa TRONG LÚC chế độ đang mở. Một cờ boolean sẽ trượt phép
     này (state không đổi ⇒ không effect nào chạy); con đếm `luotWatermark` là thứ làm nó xanh. */
  useStore.setState({ selectedSegmentIds: ['s1', 's2'] });
  await act(async () => {
    useCongCu.getState().moWatermark();
  });
  await nhip();
  check(
    'bấm lại khi chế độ ĐANG MỞ ⇒ dò lại theo vùng chọn MỚI (cả hai file)',
    JSON.stringify((lanCuoi('watermark_detect')?.arg.paths as string[]) ?? []) ===
      JSON.stringify(['/videos/flow-1.mp4', '/videos/flow-2.mp4']),
    JSON.stringify(lanCuoi('watermark_detect')?.arg.paths),
  );
  check(
    'gửi kèm ĐÚNG bộ tham số dò của Config Hub (mặc định)',
    (lanCuoi('watermark_detect')?.arg.options as Record<string, number>)?.sensitivity === wm.MAC_DINH_DO.sensitivity,
    JSON.stringify(lanCuoi('watermark_detect')?.arg.options),
  );

  check('clip dò ra vùng ⇒ pha `daDo`', theoData('wm-clip', 'n1')?.dataset.wmPha === 'daDo');
  check('clip KHÔNG dò ra gì ⇒ pha `khongThay`, KHÔNG phải `hong`', theoData('wm-clip', 'n2')?.dataset.wmPha === 'khongThay');

  /* C3/C4 — NHỊP (d): vùng hiện NGAY TRÊN KHUNG XEM TRƯỚC, trong cùng khung hình có video. */
  const khungEl = host.querySelector('[data-wm-frame]') as HTMLElement | null;
  const hop = theoData('wm-region', 'auto');
  check('có khung hình xem trước mang đúng khổ nguồn', khungEl?.dataset.wmFrame === '1920x1080', String(khungEl?.dataset.wmFrame));
  check('vùng máy dò được vẽ ra, và mang dấu TỰ DÒ', hop !== null);
  check(
    'hộp nằm TRONG chính khung hình (cùng cha với thẻ <video>), không phải trong một popup riêng',
    hop !== null && khungEl !== null && khungEl.contains(hop) && khungEl.querySelector('video') !== null,
  );
  check(
    'hộp tự dò vẽ bằng NÉT ĐỨT — phân biệt bằng hình, không chỉ bằng màu',
    (hop?.className ?? '').includes('border-dashed'),
    hop?.className,
  );
  /* 04/09: lý lịch vùng KHÔNG còn là một dải Callout chiếm trọn một hàng — nó là chip cuối hàng
     `[data-wm-lylich]`, câu đầy đủ (cỡ · AUTO/ADJUSTED · độ tin cậy) nằm trong `title`. Phép giữ
     nguyên Ý: lý lịch phải NÓI RA cả cỡ lẫn độ tin cậy — chỉ đổi chỗ tra từ text sang title. */
  const lyLich = () => (host.querySelector('[data-wm-lylich]') as HTMLElement | null)?.getAttribute('title') ?? '';
  check('lý lịch vùng nói ra cả cỡ lẫn độ tin cậy', lyLich().includes('260×60') && lyLich().includes('82% sure'));

  /* ── C4-bis · KHUNG HÌNH PHẢI CÓ HÌNH (mũi FC-PREVIEW, 29/08) ───────────────────────────
     Đại ca mở bản 3.5 và chụp lại một khung xem TRỐNG HOÀN TOÀN. Ba căn nguyên + số đo pixel
     trên trình duyệt thật nằm trong docstring của `WatermarkStage.tsx`. Bốn phép dưới đây là
     phần jsdom CÓ THỂ canh: một cú GÁN `currentTime`, một dòng trạng thái, và luật cấm đụng
     `preload`.

     ⚠ KHÔNG MỘT PHÉP NÀO Ở ĐÂY ĐO PIXEL. jsdom không chạy layout, không giải mã video, không
     có `videoWidth` thật — nó không biết khung hình sáng hay đen. «Có hình thật hay không» đã
     được đo trên trình duyệt thật (luma trung bình 0,00 trước sửa → 64,34 sau sửa) và số đo ấy
     nằm trong docstring của component, KHÔNG nằm trong gate này. Cái gate này ghim là BẤT BIẾN
     SINH RA cái ảnh ấy: cú seek có xảy ra không, và nó seek tới ĐÚNG mốc nào. */
  {
    /* Chọn thẻ qua CHÍNH khung hình chứ không qua `data-wm-video`: một bản mã không mang thuộc
       tính ấy vẫn phải chạy hết khối này và ĐỎ ở đúng phép bị vi phạm, chứ không nổ ở dòng đầu
       rồi bỏ trống mọi phép sau (một gate nổ giữa chừng là một gate nói dối về số phép). */
    const vid = (khungEl?.querySelector('video') ?? null) as HTMLVideoElement | null;
    check('khung xem trước có thẻ <video> mang đúng nguồn của clip đang xem', vid !== null && vid.getAttribute('src') === 'asset://flow-1');
    check('…và nó được đánh dấu `data-wm-video` để gate/UI khác gọi tên được', vid?.hasAttribute('data-wm-video') === true);
    check(
      '`preload` vẫn là "metadata" — nâng lên "auto" là cú làm sập webview trên master 6,5 GB',
      vid?.getAttribute('preload') === 'metadata',
      String(vid?.getAttribute('preload')),
    );

    /* Dòng trạng thái: chưa có khung nào được giải mã ⇒ phải NÓI ra, và phải nói ĐÈ LÊN khung
       hình chứ không THAY khung hình (lệnh của Đại ca: «đừng để trống»). */
    const tt = host.querySelector('[data-wm-trangthai]') as HTMLElement | null;
    check('chưa có khung hình nào ⇒ khung nói «đang mở khung hình», không im lặng', tt?.dataset.wmTrangthai === 'dangMo', String(tt?.dataset.wmTrangthai));
    check(
      'dòng trạng thái nằm ĐÈ LÊN khung hình (cùng khung, thẻ <video> vẫn còn), không thay thế nó',
      tt !== null && khungEl !== null && khungEl.contains(tt) && khungEl.querySelector('video') !== null,
    );

    /* CÚ MỒI. jsdom không tự nổ `loadedmetadata` và không có setter `currentTime` thật, nên
       bơm cả hai: element được cho một `readyState`/`duration` giả rồi nghe xem component có
       GÁN `currentTime` hay không. Bản 3.5 KHÔNG gán một lần nào — phép này đỏ trên nó. */
    let daSeek: number | null = null;
    if (vid) {
      Object.defineProperty(vid, 'readyState', { value: 1, configurable: true });
      Object.defineProperty(vid, 'duration', { value: 6, configurable: true });
      Object.defineProperty(vid, 'videoWidth', { value: 1920, configurable: true });
      Object.defineProperty(vid, 'videoHeight', { value: 1080, configurable: true });
      Object.defineProperty(vid, 'currentTime', {
        get: () => daSeek ?? 0,
        set: (v: number) => {
          daSeek = v;
        },
        configurable: true,
      });
      await act(async () => {
        vid.dispatchEvent(new win.Event('loadedmetadata'));
      });
    }
    const mongDoi = wm.mocKhungDaiDien(6_000_000, wm.MAC_DINH_DO.sampleFrames) as number;
    check(
      `có metadata ⇒ khung được MỒI bằng một cú seek tới đúng mốc máy dò chấm (${mongDoi} s)`,
      daSeek === mongDoi,
      `gán currentTime = ${String(daSeek)}, mong ${mongDoi}`,
    );
    check('…và mốc ấy KHÔNG phải 0 — t=0 là mốc `moc_thoi_gian` cố tình không lấy', daSeek !== 0 && daSeek !== null);

    /* ── TRỌNG TÀI «ĐÃ CÓ KHUNG» (mũi FC-PREVIEW-WK, 29/08) ─────────────────────────────────
       Đây là bài học của `VideoPlayer.tsx::noteFrameReady` (trả giá 20/08) ra đời lần thứ hai
       trong một file mới, nên lần này nó có gate. ĐO ĐƯỢC trên WKWebView, file `start_time`
       0,166, mồi `currentTime = 0`: `loadeddata` nổ · `seeked` nổ · `readyState` lên 4 · canvas
       KHÔNG có một pixel video nào (nền hồng đặt trước `drawImage` còn nguyên 100%). Tin ba tín
       hiệu ấy là gỡ dòng trạng thái xuống rồi để lại ĐÚNG MỘT Ô ĐEN CÂM — chính thứ Đại ca
       chụp lại. Nên ở đâu có `requestVideoFrameCallback`, nó là trọng tài duy nhất.

       Phép ÂM đứng trước phép DƯƠNG: một bản mã tin sự kiện vẫn qua được phép dương (dòng biến
       mất) mà chết ở phép âm. Bỏ phép âm đi là bỏ đúng cái bug này. */
    await act(async () => {
      vid?.dispatchEvent(new win.Event('loadeddata'));
      vid?.dispatchEvent(new win.Event('seeked'));
    });
    check(
      '`loadeddata` + `seeked` mà CHƯA trình khung nào ⇒ dòng trạng thái Ở LẠI (WebKit bắn cả hai với khung trống)',
      (host.querySelector('[data-wm-trangthai]') as HTMLElement | null)?.dataset.wmTrangthai === 'dangMo',
      String((host.querySelector('[data-wm-trangthai]') as HTMLElement | null)?.dataset.wmTrangthai),
    );
    check('…và khung đã ĐĂNG KÝ một `requestVideoFrameCallback` để có đường biết sự thật', rvfcCho.length > 0);
    await act(async () => {
      banKhung();
    });
    check('có khung hình rồi ⇒ dòng trạng thái BIẾN MẤT, không đứng che hình mãi', host.querySelector('[data-wm-trangthai]') === null);

    await act(async () => {
      vid?.dispatchEvent(new win.Event('error'));
    });
    check(
      'trình duyệt từ chối file ⇒ nói ra bằng chữ, không để lại một ô đen câm (finding 2 của VideoPlayer)',
      (host.querySelector('[data-wm-trangthai]') as HTMLElement | null)?.dataset.wmTrangthai === 'loi',
    );

    /* Trả element về đúng trạng thái lúc vào khối này, để các phép sau không đọc nhầm câu lỗi. */
    await act(async () => {
      vid?.dispatchEvent(new win.Event('loadstart'));
    });
  }

  /* ── C4-ter · MŨI WM-UI (29/08) — HAI CHUYỆN ĐẠI CA BÁO TRÊN BẢN CÀI 3.7 ────────────────
     (A) «nút play với thanh chạy video nó nằm trên canvas như vậy sẽ rất khó nhìn khó xem»
     (B) «timeline vẫn hiện những clip còn lại nhưng khi lướt timeline để xem thì ko xem đc»

     ⚠ GEOMETRY IS NOT CHECKED HERE. jsdom runs no layout (§I-bis mục 16), so «does the control bar
     overlap the frame» must be measured in pixels in a real browser. It was measured (point (A) in the
     `WatermarkStage.tsx` docstring): before, a 34 860 px² overlap at 1512×950 and the whole cover box;
     after, 0 px² at both sizes. This gate pins the INVARIANTS THAT PRODUCE that shape: `controls` must
     not come back, and the control strip must NOT be a descendant of the frame. jsdom answers
     parent-child relations correctly; on-screen distances it cannot. */
  {
    const khungWm = host.querySelector('[data-wm-frame]') as HTMLElement | null;
    const vidWm = (khungWm?.querySelector('video') ?? null) as HTMLVideoElement | null;
    check(
      '`<video controls>` KHÔNG còn — bộ điều khiển native vẽ BÊN TRONG hộp video, tức đè lên canvas và lên hộp phủ',
      vidWm !== null && !vidWm.hasAttribute('controls'),
    );
    const dai = host.querySelector('[data-wm-dieukhien]') as HTMLElement | null;
    check('có một dải điều khiển video riêng', dai !== null);
    check(
      '…và nó KHÔNG nằm trong khung hình (đây là thứ làm cho «đè lên canvas» không xảy ra được ở mọi cỡ cửa sổ)',
      dai !== null && khungWm !== null && !khungWm.contains(dai),
    );
    check(
      '…nó là ANH EM của ô chứa khung trong cùng cột flex của chế độ, không phải một lớp nổi',
      dai !== null &&
        khungWm !== null &&
        dai.parentElement === host.querySelector('[data-wm-stage]') &&
        khungWm.parentElement?.parentElement === dai.parentElement,
    );
    check('dải có nút Play và một thanh kéo dùng được bằng phím', dai?.querySelector('button') != null && dai?.querySelector('[data-wm-thanhchay]') != null);

    /* (B) LƯỚT TIMELINE. `currentTime` của store là ĐÚNG thứ mà cú rê con trỏ trên thước
       timeline ghi vào (`Timeline::updateTimeFromPointer` → `setCurrentTime`), nên ghi thẳng
       vào nó là phát lại đúng cú rê ấy — không phải một cửa sau.

       SỐ ĐO CỦA BẢN CŨ (Chrome thật, 1280×800): playhead đi 0 → 9,011 mà `[data-wm-video]` vẫn
       là clipA ở 3,25 và màu khung trên màn không đổi một pixel. Ba phép dưới đây đỏ trên nó. */
    await act(async () => {
      useStore.setState({ currentTime: 1.5 }); // giữa clip của NGUỒN 2 (timeline 1..2)
    });
    await nhip();
    /* 05/09 (lỗi 2.6): chip in TÊN CLIP TRÊN TIMELINE («B» — `segment.tag`), KHÔNG in tên file;
       tên file chỉ còn ở `title` để rê chuột đọc. `chu().includes('flow-2.mp4')` của bản cũ nay
       phải ĐỎ trên thân chip — đó đúng là lời Đại ca: «hiện tên file NGUỒN dài ngoằng». */
    check(
      'rê playhead sang clip của nguồn khác ⇒ khung duyệt ĐỔI SANG chính clip ấy',
      theoData('wm-clip', 'n2')?.getAttribute('aria-pressed') === 'true',
      String(theoData('wm-clip', 'n2')?.getAttribute('aria-pressed')),
    );
    check(
      'chip của lô in TÊN CLIP trên timeline («B»), tên file chỉ ở title',
      (theoData('wm-clip', 'n2')?.textContent ?? '').trim() === 'B' &&
        !(theoData('wm-clip', 'n2')?.textContent ?? '').includes('flow-2.mp4') &&
        (theoData('wm-clip', 'n2')?.getAttribute('title') ?? '').includes('flow-2.mp4'),
      `text=«${theoData('wm-clip', 'n2')?.textContent}» title=«${theoData('wm-clip', 'n2')?.getAttribute('title')}»`,
    );
    check(
      '…và thẻ <video> của khung duyệt phát ĐÚNG nguồn ấy',
      (host.querySelector('[data-wm-frame] video') as HTMLVideoElement | null)?.getAttribute('src') === 'asset://flow-2',
      String((host.querySelector('[data-wm-frame] video') as HTMLVideoElement | null)?.getAttribute('src')),
    );

    /* Rê VỀ clip cũ, rồi đo cú SEEK: mốc phải là giây mà playhead chỉ vào, không phải mốc mẫu
       GIỮA của máy dò. Đây là phép phân biệt «đổi clip» (dễ) với «đi theo playhead» (thứ Đại ca
       thật sự đòi) — một bản mã chỉ đổi clip vẫn xanh hai phép trên và đỏ ở đây. */
    await act(async () => {
      useStore.setState({ currentTime: 0.5 }); // giây 0,5 của NGUỒN 1
    });
    await nhip();
    const vidLai = host.querySelector('[data-wm-frame] video') as HTMLVideoElement | null;
    let seekTheoPlayhead: number | null = null;
    if (vidLai) {
      Object.defineProperty(vidLai, 'readyState', { value: 1, configurable: true });
      Object.defineProperty(vidLai, 'duration', { value: 6, configurable: true });
      Object.defineProperty(vidLai, 'currentTime', {
        get: () => seekTheoPlayhead ?? 0,
        set: (v: number) => {
          seekTheoPlayhead = v;
        },
        configurable: true,
      });
      await act(async () => {
        vidLai.dispatchEvent(new win.Event('loadedmetadata'));
      });
    }
    check(
      'khung MỒI tới đúng giây playhead đang chỉ (0,5 s), KHÔNG phải mốc mẫu giữa của máy dò',
      seekTheoPlayhead === 0.5,
      `gán currentTime = ${String(seekTheoPlayhead)}`,
    );
    check('…và clip đang duyệt trở lại đúng nguồn dưới playhead', theoData('wm-clip', 'n1')?.getAttribute('aria-pressed') === 'true');
    /* Trọng tài khung hình cho element mới, để các phép sau không đọc nhầm dòng «đang mở». */
    await act(async () => {
      banKhung();
    });
  }

  /* C5 — BƯỚC «ADJUST» ĐÃ BỎ. Đảo ngược phép cũ: tay nắm phải có SẴN, và nút ấy phải BIẾN MẤT. */
  check('bốn tay nắm góc có SẴN — không phải bấm ADJUST trước mới kéo được', host.querySelectorAll('[data-wm-handle]').length === 4);
  check('…và nút ADJUST của hộp thoại cũ KHÔNG còn tồn tại', nut('ADJUST') === undefined);

  const truoc = theoData('wm-region', 'auto')!.dataset.wmBox;
  await act(async () => {
    goPhim(win, theoData('wm-region', 'auto')!, 'ArrowRight');
  });
  const sau = theoData('wm-region', 'manual')?.dataset.wmBox;
  check('phím mũi tên nhích hộp một pixel nguồn', truoc === '1600,980,260,60' && sau === '1601,980,260,60', `${truoc} → ${String(sau)}`);
  check('hộp đã kéo tay đổi sang dấu ĐÃ CHỈNH (auto = false)', theoData('wm-region', 'manual') !== null);
  check(
    'hộp đã chỉnh vẽ bằng NÉT LIỀN, khác hẳn hộp tự dò',
    (theoData('wm-region', 'manual')?.className ?? '').includes('border-solid'),
  );
  check('nhãn trên mặt cũng đổi từ AUTO sang ADJUSTED',
    (lyLich() + chu()).includes('ADJUSTED') && !(lyLich() + chu()).includes('AUTO'));

  /* Cú «kéo» không nhích được pixel nguồn nào (khung chưa layout) KHÔNG được đổi gì. */
  const truocKeo = theoData('wm-region', 'manual')!.dataset.wmBox;
  await act(async () => {
    const el = theoData('wm-region', 'manual')!;
    el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, pointerId: 1 }));
    el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 90, clientY: 90, pointerId: 1 }));
    el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 90, clientY: 90, pointerId: 1 }));
  });
  check(
    'kéo trên một khung CHƯA CÓ KÍCH THƯỚC không dời hộp (không Infinity, không NaN)',
    theoData('wm-region', 'manual')!.dataset.wmBox === truocKeo,
  );

  /* Cùng cú kéo ấy, nhưng khung ĐƯỢC BƠM số đo: đo phép đổi px-màn-hình → px-nguồn. */
  {
    const khung = host.querySelector('[data-wm-frame]') as HTMLElement;
    const cu = khung.getBoundingClientRect;
    // 480×270 css cho một nguồn 1920×1080 ⇒ tỉ lệ 4: kéo 20 px màn hình = 80 px nguồn.
    khung.getBoundingClientRect = () => ({ width: 480, height: 270, x: 0, y: 0, top: 0, left: 0, right: 480, bottom: 270, toJSON: () => ({}) }) as DOMRect;
    await act(async () => {
      const el = theoData('wm-region', 'manual')!;
      el.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, pointerId: 1 }));
      el.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: -20, clientY: 0, pointerId: 1 }));
      el.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: -20, clientY: 0, pointerId: 1 }));
    });
    check(
      'kéo 20 px màn hình trên khung 480 px ⇒ hộp lùi 80 px nguồn',
      theoData('wm-region', 'manual')!.dataset.wmBox === '1521,980,260,60',
      theoData('wm-region', 'manual')!.dataset.wmBox,
    );
    khung.getBoundingClientRect = cu;
  }

  /* ── C5-mượt · KÉO HỘP PHẢI MƯỢT (lệnh Đại ca 04/09, bản 2.0: «nút Draw của chế độ Remove
     watermark đang bug: khi chọn để chỉnh thì nó bị giật lag, khó chỉnh vị trí») ─────────────
     ĐO TRƯỚC KHI SỬA, CHÍNH PHÉP NÀY (04/09): 40 pointermove ⇒ **40 lượt commit** React của cả
     khung, và hộp bị **THÁO-LẮP LẠI 40 lần** — `key` của hộp là toạ độ (`${x}-${y}-${i}`), nên
     nhích một pixel là React huỷ element cũ dựng element mới; element giữ pointer capture bị gỡ
     khỏi DOM ⇒ trình duyệt THẢ capture ⇒ pointermove kế rơi vào thứ đang nằm dưới con trỏ (khi
     kéo nhanh: KHÔNG phải hộp) ⇒ cú kéo đứt, và pointerup không về được `thaKeo` ⇒ `keo.current`
     không được xoá ⇒ rê chuột KHÔNG bấm mà hộp vẫn chạy theo. Đó chính là «giật, khó chỉnh».
     HỢP ĐỒNG MỚI: trong lúc kéo KHÔNG lượt commit nào (hộp vẽ bằng ref + rAF), hộp là MỘT
     element từ đầu tới cuối, và store chỉ nhận ĐÚNG MỘT lượt ghi lúc thả. */
  {
    const khung = host.querySelector('[data-wm-frame]') as HTMLElement;
    const cu = khung.getBoundingClientRect;
    khung.getBoundingClientRect = () => ({ width: 480, height: 270, x: 0, y: 0, top: 0, left: 0, right: 480, bottom: 270, toJSON: () => ({}) }) as DOMRect;
    const hopDau = theoData('wm-region', 'manual')!;
    const boxDau = hopDau.dataset.wmBox;
    /* Mục tiêu của mỗi pointermove theo ĐÚNG luật trình duyệt: phần tử đang giữ capture — nhưng
       chỉ khi nó CÒN TRONG DOM (element bị gỡ là trình duyệt thả capture); không thì thứ nằm dưới
       con trỏ, tức hộp hiện tại. Bản cũ đi đúng nhánh sau 40 lần. */
    const mucTieu = () => {
      const giu = aiDangGiuCapture(1);
      return giu && giu.isConnected ? giu : theoData('wm-region', 'manual')!;
    };
    await act(async () => {
      hopDau.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100, pointerId: 1 }));
    });
    soCommit = 0;
    let soThaoLap = 0;
    let truocDo: Element = theoData('wm-region', 'manual')!;
    for (let i = 1; i <= 40; i++) {
      await act(async () => {
        mucTieu().dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 100 - i, clientY: 100, pointerId: 1 }));
      });
      const bayGio = theoData('wm-region', 'manual')!;
      if (bayGio !== truocDo) soThaoLap += 1;
      truocDo = bayGio;
    }
    const commitKhiKeo = soCommit;
    check(
      `40 pointermove ⇒ KHÔNG lượt commit React nào (đo được ${commitKhiKeo}; bản 2.0: 40)`,
      commitKhiKeo === 0,
      `${commitKhiKeo} lượt commit`,
    );
    check(
      `hộp là MỘT element suốt cú kéo — không bị tháo-lắp (đo được ${soThaoLap} lần; bản 2.0: 40)`,
      soThaoLap === 0 && theoData('wm-region', 'manual') === hopDau,
      `${soThaoLap} lần tháo-lắp`,
    );
    check(
      'pointer capture còn nguyên trên hộp tới tận lúc thả (cú kéo không rơi vào thứ khác dưới con trỏ)',
      aiDangGiuCapture(1) === hopDau,
      String(aiDangGiuCapture(1)?.tagName),
    );
    check('trong lúc kéo, store CHƯA bị ghi — toạ độ đã xác nhận vẫn là toạ độ lúc bấm', theoData('wm-region', 'manual')!.dataset.wmBox === boxDau);
    soCommit = 0;
    await act(async () => {
      mucTieu().dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 60, clientY: 100, pointerId: 1 }));
    });
    check(
      `thả tay ⇒ ĐÚNG MỘT lượt commit (đo được ${soCommit}), và hộp lùi 40 px màn hình = 160 px nguồn`,
      soCommit === 1 && theoData('wm-region', 'manual')!.dataset.wmBox === '1361,980,260,60',
      `${soCommit} commit · ${theoData('wm-region', 'manual')!.dataset.wmBox}`,
    );
    /* ĐỐI CHỨNG «không dính chuột»: thả rồi thì rê chuột KHÔNG bấm không được dời hộp. Đây là
       triệu chứng thứ hai của bản 2.0 (pointerup lạc ⇒ `keo.current` không bao giờ xoá). */
    await act(async () => {
      theoData('wm-region', 'manual')!.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0, pointerId: 1 }));
    });
    check('sau khi thả, rê chuột không bấm KHÔNG dời hộp (không «dính chuột»)', theoData('wm-region', 'manual')!.dataset.wmBox === '1361,980,260,60');
    check('khung mang `touch-action: none` — trình duyệt không cướp cú kéo làm cuộn/zoom trên trackpad/cảm ứng', khung.className.includes('touch-none'), khung.className);

    /* CÙNG HỢP ĐỒNG CHO CÚ KÉO VẼ HỘP MỚI: 40 pointermove trên window ⇒ hộp nháp vẽ bằng ref,
       không phải 40 lượt `setState`. Một lượt commit được phép — lượt dựng hộp nháp lúc bấm. */
    soCommit = 0;
    await act(async () => {
      khung.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 40, pointerId: 1 }));
    });
    const commitLucBam = soCommit;
    soCommit = 0;
    for (let i = 1; i <= 40; i++) {
      await act(async () => {
        win.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 200 + i, clientY: 40 + i, pointerId: 1 }));
      });
    }
    check(
      `kéo VẼ hộp mới: 40 pointermove ⇒ KHÔNG lượt commit nào (đo được ${soCommit}; lúc bấm ${commitLucBam} ≤ 1; bản 2.0: 40)`,
      soCommit === 0 && commitLucBam <= 1,
      `${soCommit} lượt commit khi kéo`,
    );
    check('…và hộp nháp CÓ MẶT trên khung trong lúc kéo', host.querySelector('[data-wm-nhap]') !== null);
    await act(async () => {
      win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 240, clientY: 80, pointerId: 1 }));
    });
    check(
      'thả ⇒ hộp thật mọc đúng toạ độ nguồn (200,40)→(240,80) màn hình = 800,160,160,160',
      host.querySelectorAll('[data-wm-region]').length === 2 &&
        [...host.querySelectorAll('[data-wm-region]')].some((el) => (el as HTMLElement).dataset.wmBox === '800,160,160,160'),
      [...host.querySelectorAll('[data-wm-region]')].map((el) => (el as HTMLElement).dataset.wmBox).join(' | '),
    );
    /* Dọn hộp vừa vẽ để các phép sau (C5b đếm «mỗi hộp mang nút ✕» = 1) đọc đúng lô cũ. */
    await act(async () => {
      goPhim(win, [...host.querySelectorAll('[data-wm-region]')].find((el) => (el as HTMLElement).dataset.wmBox === '800,160,160,160') as HTMLElement, 'Delete');
    });
    khung.getBoundingClientRect = cu;
  }

  /* ── C5b · XOÁ HỘP + KÉO VẼ HỘP (mũi FC-LUỒNG, 29/08) ────────────────────────────────────
     Ảnh của Đại ca: máy dò chấm 3 «hộp» thì 2 cái là vùng tĩnh của SẢN PHẨM — phải xoá được
     ngay trên preview. Bản 3.4 KHÔNG có một đường xoá nào (không nút, không phím): mọi phép
     dưới đây đỏ trên bản ấy vì `data-wm-xoa` không tồn tại trong DOM. */
  check('mỗi hộp mang nút ✕ của chính nó', host.querySelectorAll('[data-wm-xoa]').length === 1);
  await act(async () => {
    goPhim(win, theoData('wm-region', 'manual')!, 'Delete');
  });
  check(
    'phím Delete xoá hộp đang focus',
    theoData('wm-region', 'manual') === null && theoData('wm-region', 'auto') === null,
  );
  check('xoá hộp CUỐI ⇒ clip về «không thấy gì», lối DRAW A BOX mở lại', nut('Draw') !== undefined);

  {
    const khung = host.querySelector('[data-wm-frame]') as HTMLElement;
    const cu = khung.getBoundingClientRect;
    // Cùng rect bơm với phép kéo ở trên: 480×270 cho nguồn 1920×1080 ⇒ tỉ lệ 4.
    khung.getBoundingClientRect = () => ({ width: 480, height: 270, x: 0, y: 0, top: 0, left: 0, right: 480, bottom: 270, toJSON: () => ({}) }) as DOMRect;
    await act(async () => {
      khung.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 40, clientY: 40, pointerId: 1 }));
      win.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 140, clientY: 90, pointerId: 1 }));
    });
    check('đang kéo ⇒ hộp NHÁP hiện trên khung', host.querySelector('[data-wm-nhap]') !== null);
    await act(async () => {
      win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 140, clientY: 90, pointerId: 1 }));
    });
    check(
      'thả tay ⇒ nháp biến, hộp THẬT mọc đúng toạ độ nguồn (40,40)→(140,90) màn hình = 160,160,400,200',
      host.querySelector('[data-wm-nhap]') === null &&
        theoData('wm-region', 'manual')?.dataset.wmBox === '160,160,400,200',
      String(theoData('wm-region', 'manual')?.dataset.wmBox),
    );
    /* MŨI WM-UI (29/08) — PHÉP CŨ Ở ĐÂY BỊ ĐẢO NGƯỢC, KHÔNG BỊ XOÁ.
       Bản trước cấm vẽ hộp trong dải đáy 48 px của khung (`RANH_CONTROLS_PX`) để nhường chỗ cho
       bộ điều khiển của `<video controls>`, và phép cũ canh đúng cái cấm ấy — tức nó ghim một
       TRIỆU CHỨNG. Cái cấm chưa bao giờ vô hại: watermark nằm ở GÓC DƯỚI là ca phổ biến nhất
       (đúng ảnh Đại ca gửi), nên dải bị cấm chính là dải hay phải khoanh nhất. Bộ điều khiển nay
       ra hẳn ngoài khung (điểm (A)), nên dải ấy trả lại cho người dựng. */
    await act(async () => {
      khung.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 40, clientY: 250, pointerId: 1 }));
      win.dispatchEvent(new win.PointerEvent('pointermove', { bubbles: true, clientX: 140, clientY: 265, pointerId: 1 }));
      win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 140, clientY: 265, pointerId: 1 }));
    });
    check(
      'kéo Ở DẢI ĐÁY khung (chỗ thanh play cũ ngồi đè) NAY VẼ ĐƯỢC hộp — góc dưới là chỗ watermark hay nằm nhất',
      host.querySelectorAll('[data-wm-region]').length === 2,
      `${host.querySelectorAll('[data-wm-region]').length} hộp`,
    );
    /* Đường chuột: nút ✕ trên hộp. Xoá SẠCH rồi VẼ LẠI một hộp — C6 phía dưới cần đúng một hộp.
       Vòng lặp CÓ TRẦN chứ không phải hai cú bấm cứng: phép ngay trên có thể đỏ (đúng cái nó
       sinh ra để bắt), và lúc ấy số hộp là 1 chứ không phải 2 — một `bamTrai(null)` ở đây sẽ
       làm cả gate NỔ giữa chừng, tức một gate nói dối về số phép nó đã chạy. */
    for (let i = 0; i < 8 && host.querySelector('[data-wm-xoa]') !== null; i++) {
      await act(async () => {
        bamTrai(win, host.querySelector('[data-wm-xoa]') as HTMLElement);
      });
    }
    check('nút ✕ trên hộp xoá được hộp', host.querySelectorAll('[data-wm-region]').length === 0);
    await act(async () => {
      khung.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, clientX: 40, clientY: 40, pointerId: 1 }));
      win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true, clientX: 140, clientY: 90, pointerId: 1 }));
    });
    check(
      '…và kéo vẽ lại được ngay, không cần bấm nút chế độ nào',
      theoData('wm-region', 'manual')?.dataset.wmBox === '160,160,400,200',
      String(theoData('wm-region', 'manual')?.dataset.wmBox),
    );
    khung.getBoundingClientRect = cu;
  }

  /* C6 — NÚT CHÍNH NÓI THẬT SỐ FILE SẼ GHI. `flow-2` chưa có vùng ⇒ chỉ một file. */
  check(
    'clip chưa có vùng KHÔNG được đếm vào nút chính (nút nói 1, không nói 2)',
    nut('Clean') !== undefined && nut('Clean (2)') === undefined,
  );

  /* ── C6b · ĐOẠN CHỮ DÀI RỜI HIỆN-THƯỜNG-TRỰC, VÀO InfoDot (lệnh «bỏ chữ dưới panel») ──
     Bản 3.4 in hai câu «Cleaned copies go to…» + «Advanced settings…» thường trực dưới panel —
     đúng ảnh Đại ca chụp. Phép «không còn trong chữ đứng» đỏ trên bản ấy. */
  check(
    'đoạn giải thích KHÔNG còn hiện thường trực dưới panel',
    !chu().includes('Advanced settings:') && !chu().includes('Cleaned copies go to'),
  );
  const chamInfo = [...host.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === 'About watermark cleanup',
  ) as HTMLButtonElement | undefined;
  check('…nó CẤT trong một chấm ? (InfoDot) cạnh nút chính, không bị xoá mất', chamInfo !== undefined);
  await act(async () => {
    bamTrai(win, chamInfo!);
  });
  /* InfoDot nay PORTAL lên `document.body` (mũi NỀN 04/09) nên đọc chữ ở body, không ở host. */
  const chuBody = () => win.document.body.textContent ?? '';
  check(
    'bấm chấm ? ⇒ đọc được luồng mới + bộ số đang chạy',
    chuBody().includes('nothing is written to your folders until Start render') && chuBody().includes('sensitivity 50'),
  );
  await act(async () => {
    bamTrai(win, chamInfo!);
  });

  /* C7 — lối ra của pha `khongThay`: vẽ tay một hộp, ngay trên preview. */
  await act(async () => {
    bamTrai(win, theoData('wm-clip', 'n2')!);
  });
  check('chuyển sang clip không tìm thấy gì ⇒ được MỜI vẽ tay, không bị bỏ mặc', nut('Draw') !== undefined);
  /* ── C7-gọn · «KHÔNG THẤY GÌ» LÀ MỘT CHIP TRÊN THANH, KHÔNG PHẢI MỘT HÀNG (lệnh Đại ca 04/09
     chiều: «thông báo “Không có watermark nào nổi lên” đang rất to, chiếm mất một hàng — không
     cần to như vậy, không tách hàng riêng»). Trạng thái VẪN PHẢI NÓI RA: chip có chữ,
     và câu đầy đủ của máy dò nằm ở `title`. Lỗi engine thật vẫn được một Callout riêng (C13). */
  {
    const bar = host.querySelector('[data-testid="watermark-bar"]') as HTMLElement | null;
    const chip = bar?.querySelector('[data-wm-khongthay]') as HTMLElement | null;
    check('không thấy gì ⇒ có chip trạng thái [data-wm-khongthay] trên thanh', chip !== null);
    check('…chip nằm TRONG HÀNG ĐẦU của thanh (cạnh nút Draw), không chiếm hàng riêng',
      chip !== null && bar !== null && bar.firstElementChild !== null && bar.firstElementChild.contains(chip));
    check('…chip có chữ, và câu đầy đủ của máy dò nằm ở title (vẫn nói ra, chỉ không to)',
      (chip?.textContent ?? '').trim().length > 0 && (chip?.getAttribute('title') ?? '').includes('stood out'),
      `text=«${chip?.textContent}» title=«${chip?.getAttribute('title')}»`);
    const hangRieng = [...(bar?.children ?? [])].filter((el) => el !== bar?.firstElementChild && (el.textContent ?? '').includes('stood out'));
    check('…và KHÔNG còn hàng Callout riêng nào nói câu ấy', hangRieng.length === 0, `${hangRieng.length} hàng`);
    check('…nút Skip vẫn với tay được (đứng cạnh chip)', nut('Skip') !== undefined && bar?.firstElementChild?.contains(nut('Skip')!) === true);
  }
  await act(async () => {
    bamTrai(win, nut('Draw')!);
  });
  check('vẽ tay ⇒ có hộp, và hộp ấy mang dấu ĐÃ CHỈNH ngay từ đầu', theoData('wm-region', 'manual') !== null);
  check('…và nút chính lập tức đếm đủ hai clip', nut('Clean (2)') !== undefined);

  /* C8 — «BỎ QUA CLIP NÀY»: gạt một clip khỏi lô mà không đụng file của nó. */
  await act(async () => {
    bamTrai(win, nut('Skip')!);
  });
  check('bỏ qua một clip ⇒ clip ấy rời khỏi lô', theoData('wm-clip', 'n2') === null);
  check('…và nút chính tụt về đúng một file', nut('Clean') !== undefined);

  /* Bấm nút trên thanh timeline lần nữa để lấy lại cả lô (và dò lại). */
  await act(async () => {
    useCongCu.getState().moWatermark();
  });
  await nhip();
  check('bấm nút lần nữa ⇒ lô dựng lại đủ hai clip', theoData('wm-clip', 'n2') !== null);
  /* ĐỐI CHỨNG ÂM của phép «lượt hai nói ra bản sạch», và nó là phần QUAN TRỌNG HƠN của cặp phép: ở đây nguồn vẫn trỏ
     file gốc, nên lời nhắc «đang là bản sạch của lượt trước» PHẢI KHÔNG có. Không có phép này thì
     mẹo rẻ tiền «in câu ấy ra vô điều kiện» đủ làm phép ở C12 xanh — một cổng mù. */
  check('lượt MỘT: KHÔNG có lời nhắc «bản sạch của lượt trước» (đối chứng âm của N52)',
    host.querySelector('[data-wm-dasach]') === null && !/already cleaned/i.test(chu()), chu().slice(0, 200));
  await act(async () => {
    bamTrai(win, theoData('wm-clip', 'n2')!);
  });
  await act(async () => {
    bamTrai(win, nut('Draw')!);
  });

  /* C9 — MỘT NÚT: xác nhận tất cả RỒI CHẠY. Nhịp (e) + (f) của Đại ca gộp làm một. */
  await act(async () => {
    bamTrai(win, nut('Clean (2)')!);
  });
  await nhip();

  const xepHang = daXepHang as { items?: Array<Record<string, unknown>>; options?: Record<string, number> } | null;
  const guiDi = xepHang?.items ?? [];
  check('MỘT cú bấm xác nhận cả lô rồi xếp hàng luôn — không qua một hộp thoại nào', guiDi.length === 2, JSON.stringify(guiDi));
  check('mỗi mục mang clipId của UI (khoá nối event về đúng hàng)', guiDi.every((y) => typeof y.clipId === 'string' && y.clipId));
  /* Bằng chứng đỏ của bản 3.4 (repro 29/08): chỗ này từng là `outputDir: '/ra'` — file ghi
     thẳng vào thư mục người dùng ngay ở CONFIRM, và preview không đổi gì. */
  check('mỗi mục xin STAGING — bản sạch vào sân của app, không vào thư mục người dùng', guiDi.every((y) => y.staging === true), JSON.stringify(guiDi));
  check('…và không mục nào còn mang outputDir', guiDi.every((y) => !('outputDir' in y)));
  check(
    'vùng gửi đi giữ nguyên cờ auto/tay — Rust ghi lại được đã dùng hộp nào',
    (guiDi.find((y) => String(y.sourcePath).endsWith('flow-2.mp4'))?.regions as Array<{ auto: boolean }>)[0].auto === false,
  );
  check(
    'gửi kèm bộ tham số XOÁ của Config Hub',
    xepHang?.options?.paddingPx === wm.MAC_DINH_XOA.paddingPx,
  );
  /* ── FC-05 vòng 4 (05/09): KHAY TÁC VỤ ĐÓNG MẶC ĐỊNH ────────────────────────────────────
     Lệnh Đại ca: «Gom tiến trình/tác vụ thành trạng thái ngắn ngay trên hàng; chi tiết mở khi
     cần, không mặc định trải thành nhiều hàng rời làm đẩy timeline xuống.» Nên phép «bảng hàng
     đợi ở đâu» đổi hình: tổng kết phải là MỘT chip trên hàng đầu, và danh sách chỉ hiện sau khi
     bấm chip ấy. Mọi phép về từng mục bên dưới giữ nguyên câu chữ — chỉ thêm cú bấm mở khay. */
  {
    const chip = () => host.querySelector('[data-wm-tacvu]') as HTMLElement | null;
    check('lô vừa nhận ⇒ tổng kết là MỘT chip trên hàng thao tác, không phải một dải riêng', chip() !== null);
    check('…và khay danh sách ĐÓNG mặc định (không tự đẩy timeline xuống)',
      chip()?.getAttribute('aria-expanded') === 'false' && host.querySelector('[data-wm-khaytacvu]') === null);
    await act(async () => {
      bamTrai(win, chip()!);
    });
    check('bấm chip ⇒ khay tác vụ mở ra', host.querySelector('[data-wm-khaytacvu]') !== null && chip()?.getAttribute('aria-expanded') === 'true');
  }
  check('bảng hàng đợi hiện ngay TRONG chế độ này, không phải một cửa sổ thứ hai', theoData('wm-queue', 'n1')?.dataset.wmStatus === 'pending');

  await act(async () => {
    phat('watermark://queue', { type: 'started', clipId: 'n1' });
    phat('watermark://queue', { type: 'progress', clipId: 'n1', outUs: 3_000_000, totalUs: 6_000_000, speed: '2x' });
  });
  check('event `started`/`progress` đẩy mục sang ĐANG CHẠY', theoData('wm-queue', 'n1')?.dataset.wmStatus === 'running');
  check('mục đang chạy có thanh tiến độ', host.querySelector('[data-wm-queue="n1"] [role="progressbar"]') !== null);

  const raN1 = String(ranNhat.find((i) => i.clipId === 'n1')?.outputPath);
  await act(async () => {
    phat('watermark://queue', { type: 'done', clipId: 'n1', outputPath: raN1, bytes: 1234 });
    phat('watermark://queue', { type: 'failed', clipId: 'n2', message: 'ffmpeg exited with code 1' });
    phat('watermark://queue', { type: 'finished', done: 1, failed: 1, cancelled: 0 });
  });
  await nhip();
  await nhip();
  /* 04/09: hàng xong chỉ còn Chip «DONE» + dung lượng; câu giải thích luồng nói MỘT lần
     trong chấm «?» ở đầu khung (phép C6b ở trên đã mở chấm ấy và đọc được câu). */
  check(
    'mục xong chỉ còn chip XONG + dung lượng, không khoe đường sân tạm',
    (theoData('wm-queue', 'n1')?.textContent ?? '').includes('DONE') &&
      (theoData('wm-queue', 'n1')?.textContent ?? '').includes('1.2 KB') &&
      !chu().includes(SAN),
  );
  check('mục hỏng hiện NGUYÊN VĂN câu lỗi của engine', chu().includes('ffmpeg exited with code 1'));
  check('một mục hỏng KHÔNG kéo mục xong xuống theo', theoData('wm-queue', 'n1')?.dataset.wmStatus === 'done');
  /* FC-05 vòng 4: dòng tổng KHÔNG còn là một dải chiếm hàng — nó là chip trên hàng thao tác.
     Câu đếm đầy đủ ba số sống trong `title` của chip (đọc được bằng chuột và trình đọc màn
     hình); nhãn nhìn thấy rút còn hai số để lọt một hàng. Kiểm CẢ HAI, không nới phép. */
  {
    const chip = host.querySelector('[data-wm-tacvu]') as HTMLElement | null;
    check('dòng tổng đếm đúng — câu đầy đủ trong title của chip tác vụ',
      chip?.getAttribute('title') === '1 done · 1 failed · 0 left', String(chip?.getAttribute('title')));
    check('…và nhãn nhìn thấy của chip rút gọn, không chiếm một hàng riêng',
      (chip?.textContent ?? '').trim() === '1 done · 1 failed', String(chip?.textContent));
  }

  /* ── C9b · `done` ⇒ NGUỒN TRONG PROJECT THAY SANG BẢN SẠCH — trái tim của luồng mới ────
     Bản 3.4 không có cú thay nào: các phép này đỏ trên bản ấy (nguồn vẫn trỏ file gốc). */
  {
    type Nguon = { id: string; ref: { path: string; name: string }; url: string | null; probe: { durationSec: number } | null };
    const n1 = (useStore.getState().sources as Nguon[]).find((e) => e.id === 'n1');
    check('nguồn n1 trỏ sang bản sạch trong sân app', n1?.ref.path === raN1, String(n1?.ref.path));
    check('…tên hiển thị GIỮ tên gốc, không phải tên file sân tạm', n1?.ref.name === 'flow-1.mp4', String(n1?.ref.name));
    check('…url phát dựng lại cho bản sạch (preview đổi ngay)', n1?.url === `asset://${raN1}`, String(n1?.url));
    check('…probe đo lại từ bản sạch', n1?.probe?.durationSec === 6, String(n1?.probe?.durationSec));
    await act(async () => {
      useStore.getState().undo();
    });
    check(
      '⌘Z trả lại NGUYÊN nguồn gốc — lời hứa «hoàn tác được» của luồng mới',
      (useStore.getState().sources as Nguon[]).find((e) => e.id === 'n1')?.ref.path === '/videos/flow-1.mp4',
    );
    await act(async () => {
      useStore.getState().redo();
    });
    check('redo đưa bản sạch trở lại', (useStore.getState().sources as Nguon[]).find((e) => e.id === 'n1')?.ref.path === raN1);

    /* MỘT câu tóm tắt khi lô ngưng — hồi đáp nhìn-thấy-được của cú CONFIRM, sống cả khi khung
       duyệt đã đóng. KHÔNG toast từng clip (bài toast-gộp của chính đợt này). */
    const toasts = (hostStore.useStore.getState().toasts as Array<{ text: string }>).map((x) => x.text);
    check(
      'lô ngưng ⇒ MỘT toast tóm tắt số clip đã sạch + đã thay vào timeline',
      toasts.some((x) => x.includes('1 clip(s) cleaned - the timeline now plays the cleaned copies')),
      JSON.stringify(toasts),
    );
    check(
      '…và một toast lỗi cho số clip hỏng, chỉ đường quay lại khung duyệt',
      toasts.some((x) => x.includes('1 clip(s) could not be cleaned')),
    );
  }

  const nutThuLai = [...host.querySelectorAll('button')].filter(
    (b) => b.getAttribute('aria-label') === 'Retry flow-2.mp4',
  );
  check('mục hỏng có nút THỬ LẠI của riêng nó', nutThuLai.length === 1);
  await act(async () => {
    bamTrai(win, nutThuLai[0]);
  });
  await nhip();
  check(
    'bấm thử lại gửi đúng clipId xuống `watermark_retry`',
    JSON.stringify(lanCuoi('watermark_retry')?.arg.clipIds) === JSON.stringify(['n2']),
    JSON.stringify(lanCuoi('watermark_retry')?.arg),
  );

  check('thử lại xong ⇒ mục hỏng quay về ĐANG CHỜ, mục đã xong KHÔNG bị đụng',
    theoData('wm-queue', 'n2')?.dataset.wmStatus === 'pending' &&
      theoData('wm-queue', 'n1')?.dataset.wmStatus === 'done');

  /* Huỷ: phải đi kèm một lượt hỏi lại trạng thái — nhánh dọn của Rust không phát event (§N4). */
  const truocHuy = demGoi('watermark_queue_status');
  const nutHuy = [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Cancel flow-2.mp4');
  check('mục còn chờ có nút HUỶ của riêng nó', nutHuy !== undefined);
  await act(async () => {
    bamTrai(win, nutHuy!);
  });
  await nhip();
  check('huỷ gửi đúng clipId', lanCuoi('watermark_cancel')?.arg.clipId === 'n2');
  check('…và tự đi hỏi lại trạng thái, vì nhánh dọn của Rust không phát event (§N4)', demGoi('watermark_queue_status') > truocHuy);

  /* ── C12 · LƯỢT XOÁ THỨ HAI ⇒ BẢN STAGING CŨ ĐƯỢC DỌN («thay bằng lượt xoá mới») ────── */
  {
    await act(async () => {
      useCongCu.getState().moWatermark();
    });
    await nhip();
    check(
      'lượt dò thứ hai chạy trên BẢN SẠCH đang là nguồn, không phải file gốc',
      ((lanCuoi('watermark_detect')?.arg.paths as string[]) ?? []).includes(raN1),
      JSON.stringify(lanCuoi('watermark_detect')?.arg.paths),
    );
    /* ── LƯỢT HAI PHẢI NÓI RA LÀ NÓ ĐANG CHẠY TRÊN BẢN SẠCH ───────────────────────────────
       Hai phép làm thành một cặp và phải đọc cùng nhau: app NÓI (phép một) mà KHÔNG CHẶN
       (phép hai). Bỏ phép hai thì lượt sau «cải tiến» thành một guard mờ nút, và ca thật —
       clip có dấu THỨ HAI — chết câm. Đối chứng âm nằm ở C8 phía trên. */
    check(
      'lượt HAI: thanh NÓI RA rằng nguồn đang là bản sạch của lượt trước (N52)',
      host.querySelector('[data-wm-dasach]')?.getAttribute('data-wm-dasach') === '1' &&
        /already cleaned/i.test(chu()),
      chu().slice(0, 300),
    );
    check(
      '…nhưng nút Clean VẪN bấm được — ca «clip có dấu thứ hai» không bị giết',
      nut('Clean') !== undefined && nut('Clean')!.disabled === false,
    );
    await act(async () => {
      bamTrai(win, nut('Clean')!);
    });
    await nhip();
    const raN1b = String(ranNhat.find((i) => i.clipId === 'n1')?.outputPath);
    check(
      'đường ra lượt hai KHÁC lượt một — không đè lên bản đang phát trong preview',
      raN1b !== raN1 && raN1b.includes('sky-watermark-clean-'),
      raN1b,
    );
    await act(async () => {
      phat('watermark://queue', { type: 'done', clipId: 'n1', outputPath: raN1b, bytes: 999 });
      phat('watermark://queue', { type: 'finished', done: 1, failed: 0, cancelled: 0 });
    });
    await nhip();
    await nhip();
    check(
      'nguồn thay tiếp sang bản của lượt hai',
      (useStore.getState().sources as Array<{ id: string; ref: { path: string } }>).find((e) => e.id === 'n1')?.ref.path === raN1b,
    );
    check(
      '…và bản staging của lượt MỘT được dọn qua watermark_discard_staged',
      JSON.stringify(lanCuoi('watermark_discard_staged')?.arg.paths) === JSON.stringify([raN1]),
      JSON.stringify(lanCuoi('watermark_discard_staged')?.arg),
    );
  }

  /* ── C13 · ĐƯỜNG LỖI PHẢI RA CHỮ NGƯỜI, VÀ PHẢI KÊU TO (điều tra «bấm mà không thấy gì») ──
     Bản 3.4 nuốt lỗi engine vào MỘT Callout nhỏ dưới đáy khung — người đang nhìn timeline
     không thấy gì hết. Nay lỗi vừa đứng ở Callout (có ngữ cảnh) vừa kêu thành toast. */
  {
    const chayGoc = kichBan.watermark_run;
    kichBan.watermark_run = async () => {
      throw new Error('No usable ffmpeg was found.');
    };
    await act(async () => {
      bamTrai(win, nut('Clean')!);
    });
    await nhip();
    check(
      'engine ném ⇒ câu lỗi hiện NGUYÊN VĂN trong khung duyệt',
      chu().includes('No usable ffmpeg was found.'),
    );
    const toastLoi = (hostStore.useStore.getState().toasts as Array<{ text: string }>).map((x) => x.text);
    check(
      '…và kêu thành toast chữ người — không im lặng dù người dùng đang nhìn timeline',
      toastLoi.some((x) => x.includes('The watermark engine refused the batch: No usable ffmpeg was found.')),
      JSON.stringify(toastLoi),
    );
    kichBan.watermark_run = chayGoc;
  }

  /* C10 — lối ra: đóng chế độ trả khung xem trước lại cho người dựng. */
  await act(async () => {
    useCongCu.getState().dongWatermark();
  });
  check('đóng chế độ ⇒ khung xem trước được trả lại, không còn lớp nào chiếm chỗ', host.querySelector('[data-wm-stage]') === null);
  check('…và thanh cũng biến mất cùng lượt', host.querySelector('[data-testid="watermark-bar"]') === null);

  /* ── C11 · CLIP ĐÃ XOÁ KHÔNG BAO GIỜ ĐI XUỐNG RUST ───────────────────────────────────────
     ĐÂY LÀ MỐI NỐI GIỮA HAI MŨI, và nó là chỗ duy nhất trong gate này chạy một action THẬT của
     `useStore` (`deleteSegment`) thay vì `setState` một ảnh chụp. Vì sao phải thế: lời hứa «xoá
     clip là xoá khỏi dự án» KHÔNG sống trong mã của tôi. Nó sống trong `goNguonMoCoi`
     (`store/useStore.ts`, mũi FC-STATE) — và `nguonChoLuot` của tôi ĐỌC THẲNG `state.sources`,
     nên nếu lời hứa ấy gãy thì công cụ xoá watermark là chỗ nó lộ ra: một file Đại ca tưởng đã
     xoá khỏi dự án bị ffmpeg ghi đi ghi lại. Chính Đại ca đã báo triệu chứng ấy trên bản cài 3.3
     («Remove Watermark vẫn thấy clip đã xoá»).

     CHỌN ĐÚNG CÁI CLIP SẮP XOÁ, KHÔNG PHẢI MỘT CLIP KHÁC — đó là điểm của phép này. Xoá xong,
     vùng chọn còn RỖNG, tức lượt dò rơi vào nhánh lùi «mọi nguồn đã nạp». Nhánh lùi là chỗ một
     nguồn mồ côi LỌT ĐƯỢC: nhánh «có chọn» lọc theo segment nên cái xác tự rụng, còn nhánh lùi
     thì tin `sources` không điều kiện. Chọn một clip khác là phép vẫn xanh dù `goNguonMoCoi` bị
     gỡ — tức một phép không bao giờ đỏ được. */
  {
    check(
      'trước khi xoá: cả hai nguồn còn trong dự án (đối chứng âm của C11)',
      useStore.getState().sources.length === 2,
    );
    useStore.setState({ selectedSegmentIds: ['s2'], selectionAnchorId: 's2' });
    await act(async () => {
      useStore.getState().deleteSegment('s2');
    });
    await nhip();

    const sau = useStore.getState();
    check(
      'xoá clip cuối cùng của một nguồn ⇒ nguồn ấy rời khỏi dự án (lời hứa của `goNguonMoCoi`)',
      sau.sources.map((s: { id: string }) => s.id).join(',') === 'n1',
      sau.sources.map((s: { id: string }) => s.id).join(','),
    );
    check(
      '…và cái xác không ở lại trong vùng chọn',
      !sau.selectedSegmentIds.includes('s2') && sau.selectionAnchorId !== 's2',
      JSON.stringify(sau.selectedSegmentIds),
    );

    await act(async () => {
      useCongCu.getState().moWatermark();
    });
    await nhip();
    const daGui = (lanCuoi('watermark_detect')?.arg.paths as string[]) ?? [];
    /* n1 giờ trỏ vào bản sạch của lượt hai (C12) — kỳ vọng đọc từ store, không hard-code path
       gốc: điều phép này canh là «flow-2 đã xoá thì KHÔNG đi xuống Rust», không phải n1 tên gì. */
    const duongN1 = (useStore.getState().sources as Array<{ ref: { path: string } }>)[0].ref.path;
    check(
      'mở lại chế độ ⇒ file của clip ĐÃ XOÁ không đi xuống Rust, kể cả qua nhánh lùi «mọi nguồn»',
      JSON.stringify(daGui) === JSON.stringify([duongN1]),
      JSON.stringify(daGui),
    );
    check(
      '…và nó cũng không hiện ra trên dải clip của khung duyệt',
      !chu().includes('flow-2.mp4'),
    );
    await act(async () => {
      useCongCu.getState().dongWatermark();
    });
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG D · CONFIG HUB ĐỔI ĐƯỢC HÀNH VI
     ════════════════════════════════════════════════════════════════════════════════════════ */
  console.log('\nTẦNG D — vùng thủ công của Config Hub thắng máy dò');
  {
    const { ghiThamSoWatermark } = await vite.ssrLoadModule('/src/cut/services/watermarkSettings.ts');
    ghiThamSoWatermark({
      ...wm.MAC_DINH_THAM_SO,
      do: { ...wm.MAC_DINH_DO, sensitivity: 77 },
      thuCong: { bat: true, x: 100, y: 200, w: 300, h: 80 },
    });
    // Tham số được đọc LẠI ở MỖI lượt bấm nút, không nhớ từ lượt trước.
    useStore.setState({ selectedSegmentIds: ['s1'] });
    await act(async () => {
      useCongCu.getState().moWatermark();
    });
    await nhip();
    check(
      'ngưỡng dò của Config Hub đi thẳng xuống lệnh dò',
      (lanCuoi('watermark_detect')?.arg.options as Record<string, number>)?.sensitivity === 77,
    );
    check(
      'vùng thủ công THẮNG vùng máy dò',
      theoData('wm-region', 'manual')?.dataset.wmBox === '100,200,300,80',
      theoData('wm-region', 'manual')?.dataset.wmBox,
    );
    check('vùng thủ công được tính là ĐÃ CHỈNH TAY, không phải máy dò', theoData('wm-region', 'auto') === null);
    await act(async () => {
      useCongCu.getState().dongWatermark();
    });
  }

  /* ════════════════════════════════════════════════════════════════════════════════════════
     TẦNG E · CHỖ ĐỨNG CỦA HAI NÚT — VẤN ĐỀ 5 CỦA ĐẠI CA
     ════════════════════════════════════════════════════════════════════════════════════════
     Mount CHÍNH `Timeline` và hỏi DOM, không grep chữ: một phép grep xanh khi ai đó chép nhãn
     nút sang chỗ khác. «Anh em ruột» ở đây là quan hệ CHA-CON trong DOM — nó KHÔNG đo khoảng
     cách trên màn hình (jsdom không chạy layout, §I-bis mục 16); nó ghim rằng hai nút nằm trong
     ĐÚNG cụm điều khiển chứa «Bỏ chọn tất cả», tức không thể lùi về cột Phiên mà gate vẫn xanh. */
  console.log('\nTẦNG E — hai nút công cụ đứng cạnh «Bỏ chọn tất cả» trên thanh timeline');
  {
    check(
      'hộp thoại `WatermarkPanel.tsx` đã XOÁ khỏi cây mã (không còn hai đường vào cho một việc)',
      !existsSync(join(APP, 'src', 'cut', 'components', 'WatermarkPanel.tsx')),
    );

    /* Cột Phiên không được giữ một bản sao nào của hai nút — đọc CHÍNH file `CutWorkspace.tsx`.
       Phép này là phép CHỮ, và nó nói thẳng ra thế: nó canh «không còn cửa vào cũ», một điều
       không có mặt trên DOM nào để mà hỏi. */
    const cw = readFileSync(join(APP, 'src', 'cut', 'CutWorkspace.tsx'), 'utf8');
    check(
      'cột Phiên KHÔNG còn nút «Build highlight» nào (phép chữ trên CutWorkspace.tsx)',
      !cw.includes("t('Build highlight')"),
    );
    check(
      'cột Phiên KHÔNG còn nút mở hộp thoại watermark nào (phép chữ)',
      !cw.includes('setIsWatermarkOpen'),
    );
    check(
      'CutWorkspace CẮM tai nghe thay-nguồn (initWatermarkSwap) lúc mount — thiếu dây này thì bản sạch không bao giờ vào timeline',
      /initWatermarkSwap\(\)/.test(boChuThich(cw)),
    );
    check(
      'khung xem trước là ô NEO của chế độ watermark: thẻ Card bọc `VideoPlayer` mang `relative` và `WatermarkStage` nằm trong nó',
      /<Card[^>]*className="relative[^"]*"[\s\S]{0,900}?<VideoPlayer \/>[\s\S]{0,600}?<WatermarkStage \/>[\s\S]{0,80}?<\/Card>/.test(cw),
    );
    /* 04/09: thanh watermark là EM của thẻ khung, đứng ngay cạnh thanh highlight — cùng cột, cùng
       khuôn. Một trong hai bị dời đi chỗ khác là hai công cụ lại hai giải phẫu. */
    check(
      '`<WatermarkBar />` mount ngay cạnh `<HighlightBar />` (cùng cột dưới thẻ khung xem trước)',
      /<HighlightBar \/>\s*<WatermarkBar \/>/.test(boChuThich(cw)),
    );

    const { Timeline } = await vite.ssrLoadModule('/src/cut/components/Timeline/Timeline.tsx');
    await ve(React.createElement(Timeline));
    await nhip();

    const nutBoChon = nut('Deselect all') ?? nut('Select all');
    const nutHl = nut('Build highlight');
    const nutWm = nut('Remove watermark');
    check('thanh điều khiển timeline có nút «Bỏ chọn tất cả» (đối chứng âm của tầng này)', nutBoChon !== undefined);
    check('…và có nút «Dựng highlight»', nutHl !== undefined);
    check('…và có nút «Xoá watermark»', nutWm !== undefined);
    check(
      '«Dựng highlight» là ANH EM RUỘT của «Bỏ chọn tất cả» — cùng một cụm điều khiển, không phải cột Phiên',
      nutHl !== undefined && nutBoChon !== undefined && nutHl.parentElement === nutBoChon.parentElement,
    );
    check(
      '«Xoá watermark» cũng vậy',
      nutWm !== undefined && nutBoChon !== undefined && nutWm.parentElement === nutBoChon.parentElement,
    );
    check(
      'tooltip của «Dựng highlight» NÓI NÓ LÀM GÌ (nhạc · nhịp · bản nháp), không chỉ nhắc lại tên nút',
      /music|beat/i.test(nutHl?.getAttribute('title') ?? '') && (nutHl?.getAttribute('title') ?? '').length > 80,
      nutHl?.getAttribute('title') ?? '',
    );
    check(
      'tooltip của «Xoá watermark» nói ra CẢ HAI ca của vùng chọn (đang chọn / không chọn gì)',
      /SELECTED/.test(nutWm?.getAttribute('title') ?? '') && /nothing selected/i.test(nutWm?.getAttribute('title') ?? ''),
      nutWm?.getAttribute('title') ?? '',
    );

    /* Nút phải THẬT SỰ mở chế độ — một nút đúng chỗ mà không nối dây là bug tệ hơn nút sai chỗ. */
    useCongCu.setState({ watermarkMo: false });
    await act(async () => {
      bamTrai(win, nutWm!);
    });
    check('bấm «Xoá watermark» trên thanh timeline THẬT SỰ mở chế độ', useCongCu.getState().watermarkMo === true);
    check('nút «Xoá watermark» ĐANG BẤM (aria-pressed) khi chế độ mở', nut('Remove watermark')?.getAttribute('aria-pressed') === 'true', String(nut('Remove watermark')?.getAttribute('aria-pressed')));
    await act(async () => {
      bamTrai(win, nutHl!);
    });
    check('bấm «Dựng highlight» THẬT SỰ mở hộp thoại highlight', useCongCu.getState().highlightMo === true);
    /* HAI CÔNG CỤ LOẠI TRỪ NHAU (lệnh Đại ca 04/09: «chọn cái này thì tự đóng cái kia»). */
    check(
      '…và watermark TỰ ĐÓNG trong cùng lượt — cờ chung `congCuSanKhau` = highlight',
      useCongCu.getState().watermarkMo === false && useCongCu.getState().congCuSanKhau === 'highlight',
      `watermarkMo=${useCongCu.getState().watermarkMo} congCuSanKhau=${useCongCu.getState().congCuSanKhau}`,
    );
    check(
      'hai nút toolbar phản ánh trạng thái: «Dựng highlight» đang bấm, «Xoá watermark» không',
      nut('Build highlight')?.getAttribute('aria-pressed') === 'true' && nut('Remove watermark')?.getAttribute('aria-pressed') === 'false',
      `hl=${nut('Build highlight')?.getAttribute('aria-pressed')} wm=${nut('Remove watermark')?.getAttribute('aria-pressed')}`,
    );
    await act(async () => {
      bamTrai(win, nut('Remove watermark')!);
    });
    check(
      'bấm «Xoá watermark» khi highlight đang mở ⇒ highlight TỰ ĐÓNG, cờ chung = watermark, aria-pressed đảo',
      useCongCu.getState().highlightMo === false &&
        useCongCu.getState().watermarkMo === true &&
        useCongCu.getState().congCuSanKhau === 'watermark' &&
        nut('Build highlight')?.getAttribute('aria-pressed') === 'false' &&
        nut('Remove watermark')?.getAttribute('aria-pressed') === 'true',
      `highlightMo=${useCongCu.getState().highlightMo} congCuSanKhau=${useCongCu.getState().congCuSanKhau}`,
    );
    await act(async () => {
      useCongCu.getState().dongWatermark();
    });
    check('đóng watermark ⇒ cờ chung về null, không nút nào đang bấm', useCongCu.getState().congCuSanKhau === null && nut('Remove watermark')?.getAttribute('aria-pressed') === 'false');

    /* Chưa nạp nguồn nào là ca DUY NHẤT nút xoá watermark được mờ. Lượt ghi store bọc trong
       `act` vì `Timeline` đang mount: một `setState` trần ở đây là React kêu «not wrapped in
       act» và gate mất tiếng — một gate ồn là một gate không ai đọc. */
    await act(async () => {
      useStore.setState({ sources: [] });
    });
    await nhip();
    check('chưa nạp nguồn nào ⇒ nút «Xoá watermark» mờ', nut('Remove watermark')?.disabled === true);
  }

  /* Tháo cây React TRƯỚC khi đóng Vite: `Timeline` còn hẹn giờ/observer đang bay, và một effect
     nổ sau khi module graph đã đóng là một stack trace vô nghĩa dán vào cuối gate. */
  await act(async () => {
    root.unmount();
  });

  await vite.close();

  console.log(
    `\n${hong.length === 0 ? '✓' : '✗'} watermark UI: ${dem} phép thử, ${hong.length} hỏng.`,
  );
  if (hong.length > 0) {
    for (const h of hong) console.error(`   · ${h}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
