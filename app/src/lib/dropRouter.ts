/**
 * MỘT CỬA DUY NHẤT cho mọi cú thả TỪ NGOÀI vào app — hai đường vận chuyển, một hợp đồng.
 *
 * =================================================================================================
 * VÌ SAO PHẢI CÓ FILE NÀY (20/08)
 * =================================================================================================
 * Tới 19/08 mỗi vùng tự bắt `onDrop` của HTML5 rồi đọc `e.dataTransfer.files`. Cách đó CHẠY trong
 * trình duyệt và CHẾT trên bản cài, vì `File` của WKWebView không mang đường dẫn: engine cần path
 * tuyệt đối, còn app chỉ có nội dung. Bản vá 19/08 đi vòng — hỏi Rust đọc DRAG PASTEBOARD sau cú
 * thả rồi đối chiếu tên file. Đường đó là NGÕ CỤT, đã đo (xem doc `cut::source_ref_for_path`):
 * macOS trả `(null)` cho file-flavor của drag pasteboard với mọi tiến trình không phải đích kéo
 * đang hoạt động.
 *
 * Chỗ DUY NHẤT còn quyền đọc đường dẫn là callback `NSDraggingDestination`, và đó chính là chỗ
 * wry đọc khi `app.windows[].dragDropEnabled = true`. Cờ đó nay BẬT, nên trên bản cài:
 *
 *   • wry NUỐT TRỌN mọi cú kéo trước khi WKWebView nhìn thấy (handler của tauri-runtime-wry kết
 *     thúc bằng `true` cứng), tức KHÔNG còn một sự kiện DOM nào — `dataTransfer` chết hẳn;
 *   • đổi lại app nhận `tauri://drag-drop` với `paths: string[]` THẬT.
 *
 * Bản WEB (dev `vite --host`, và mọi lần soi giao diện ở localhost:5174) không có cờ đó, không có
 * sự kiện native, và vẫn phải kéo-thả được. Nên có ĐÚNG HAI đường vận chuyển, và cả hai sống
 * TRỌN trong file này. Đó là điều đáng giá nhất ở đây: `dataTransfer` chỉ còn xuất hiện ở một
 * chỗ trong cả `src/` (gate `scripts/check-drop.mjs` giữ đúng điều đó), thay vì rải ở sáu
 * component mà năm trong số đó là mã chết trên bản cài.
 *
 * =================================================================================================
 * HỢP ĐỒNG VỚI CÁC VÙNG
 * =================================================================================================
 * Vùng nào nhận thả thì làm hai việc: đặt `data-drop-zone="<id>"` lên phần tử của mình, và
 * `registerDropZone('<id>', …)`. Thiếu một trong hai là gate đỏ — không phải để cho đẹp, mà vì
 * thiếu vế nào cũng cho ra đúng một triệu chứng: cú thả biến mất không một lời.
 */
import type { PointerEvent as ReactPointerEvent } from 'react';

import { isDesktop } from './pick';

/** Tên các vùng nhận thả. Union đóng: thêm vùng mới là phải sửa ở đây, và gate soi đúng chuỗi này. */
export type DropZoneId =
  | 'retouch-photos'
  | 'design-overlay'
  /**
   * Vùng TRANG ALBUM (mục 9, phiên 3). Thả FILE từ Finder thẳng vào một ô: ảnh được nạp vào thư
   * viện trước (một ô album chỉ giữ `photoId`, nên khoá của một ảnh chưa có trong thư viện chết
   * ngay từ lúc sinh ra), rồi mới đặt vào ô dưới con trỏ.
   *
   * Kéo ảnh TRONG màn album (khay → ô, ô ↔ ô) KHÔNG đi qua router này — nó là cú kéo nội bộ và có
   * đường riêng ở `lib/albumDrag.ts`, cùng lý do khối «KÉO ẢNH NỘI BỘ» cuối file này
   * tồn tại.
   */
  | 'album-cell'
  | 'cut-source'
  | 'download';

/**
 * Một cú thả, mô tả bằng thứ mà đường vận chuyển THẬT SỰ có — không giả vờ đồng nhất hai bản.
 *
 * Đúng một trường có dữ liệu mỗi lần:
 *   `paths`  bản DESKTOP thả FILE — đường dẫn tuyệt đối, engine dùng thẳng, không chép byte nào.
 *   `files`  bản WEB thả FILE — trình duyệt giấu đường dẫn nên chỉ có nội dung.
 *   `text`   thả một ĐƯỜNG LINK (kéo từ Chrome). Có ở CẢ HAI bản: bản web đọc `text/uri-list`,
 *            bản desktop hỏi lệnh Rust `drag_text` — xem `dragText()` dưới.
 *
 * Vùng nào không hiểu một trường thì bỏ qua trường đó; đó là ca thật, không phải lỗi (Download
 * chỉ cần `text`, Cut chỉ cần một file).
 */
export interface DropPayload {
  paths: string[];
  files: File[];
  text: string | null;
  /**
   * Điểm thả trong hệ `clientX/clientY`. Không phải trang trí: thả ảnh lên một CANVAS đang mở
   * phải đặt lớp ĐÚNG chỗ con trỏ (Viewer §E4), mà sự kiện native không đi qua DOM nên vùng
   * không còn cách nào tự biết con trỏ ở đâu.
   */
  client: { x: number; y: number };
  /**
   * `true` CHỈ khi đây là một cú kéo THẬT từ ngoài app qua đường native (`initNative`). Cú giao
   * do chính app dựng — hàng chờ của Download (`cut/host.ts`), `deliverToZone` — KHÔNG có cờ này.
   *
   * Có mặt vì đúng một khách (29/08): câu nhắc «bản này chỉ nhận được 1 video» chỉ đúng với một
   * cú KÉO. Bắn nó cho một file vừa tải xong là nói sai chuyện với người dùng.
   */
  native?: boolean;
}

export interface DropZone {
  onDrop(payload: DropPayload): void | Promise<void>;
  /** Bật/tắt hiệu ứng «đang rê qua đây». Theo LUAT-GIAO-DIEN: độ nâng/nền, KHÔNG phải viền. */
  onHover?(over: boolean): void;
}

const zones = new Map<DropZoneId, DropZone>();

/**
 * Đăng ký một vùng; trả về hàm gỡ, gọi trong cleanup của `useEffect`.
 *
 * Gỡ có KIỂM DANH TÍNH (`zones.get(id) === zone`) chứ không xoá thẳng theo id: React 19 ở
 * StrictMode chạy effect hai lần theo thứ tự mount → mount → unmount, nên xoá mù sẽ gỡ mất bản
 * đăng ký CÒN SỐNG của lượt mount thứ hai và vùng đó im lặng ngừng nhận thả.
 */
export function registerDropZone(id: DropZoneId, zone: DropZone): () => void {
  zones.set(id, zone);
  return () => {
    if (zones.get(id) === zone) zones.delete(id);
  };
}

/**
 * GIAO MỘT CÚ «THẢ» DO CHÍNH APP TẠO RA cho một vùng — không có con trỏ, không có hit-test.
 *
 * Khách đầu tiên (22/08): nút «Mở trong Fast Cut» trên dòng DONE của Download. File vừa tải đi
 * vào Cut bằng ĐÚNG cửa mà một file thả từ Finder đi vào (`cut-source` → `loadDroppedPath`), nên
 * luật định tuyến nguồn của Cut không có bản sao thứ hai. `client` đặt (0,0): vùng nào cần toạ
 * độ (canvas Design) thì không phải khách của hàm này.
 *
 * Trả `false` khi vùng chưa đăng ký (workspace chưa mount) — người gọi tự chờ và thử lại; hàm
 * này KHÔNG xếp hàng, vì một cú thả «để dành» nổ ra sau khi người dùng đã đổi ý là bẫy.
 */
export function deliverToZone(id: DropZoneId, payload: Omit<DropPayload, 'client'>): boolean {
  const zone = zones.get(id);
  if (!zone) return false;
  void zone.onDrop({ ...payload, client: { x: 0, y: 0 } });
  return true;
}

/**
 * Toạ độ CLIENT (px CSS, đúng hệ của `clientX/clientY`) → vùng nhận.
 *
 * ĐÃ ĐO 20/08 trong chính app ở localhost:5174, và kết quả NGƯỢC với dự đoán ban đầu nên viết
 * lại đây kèm số: `elementFromPoint` dùng CÙNG hệ toạ độ với `getBoundingClientRect`, tức hệ đã
 * TÍNH SẴN `zoom` của `:root` (index.css đặt `zoom: var(--ui-zoom)`, Cut đổi biến đó). Thả một
 * ô mốc `position:fixed;left:300px;top:200px` rồi hỏi:
 *
 *   zoom 1.0 → rect (300,200): elementFromPoint(rect) TRÚNG, elementFromPoint(rect/zoom) trúng
 *   zoom 0.8 → rect (240,160): elementFromPoint(rect) TRÚNG, elementFromPoint(rect/zoom) TRƯỢT
 *   zoom 1.5 → rect (450,300): elementFromPoint(rect) TRÚNG, elementFromPoint(rect/zoom) TRƯỢT
 *
 * Nên KHÔNG chia cho zoom. Chia thêm một lần nữa là làm hỏng đúng workspace Cut — nơi duy nhất
 * đặt `--ui-zoom` khác 1.
 */
function zoneAt(clientX: number, clientY: number): DropZoneId | null {
  const el = document.elementFromPoint(clientX, clientY);
  const hit = el?.closest<HTMLElement>('[data-drop-zone]');
  const id = hit?.dataset.dropZone as DropZoneId | undefined;
  return id && zones.has(id) ? id : null;
}

/**
 * Vùng ăn cú thả này — hình học trước, workspace sau.
 *
 * Hit-test KHÔNG được quyền quyết định một mình: nó phụ thuộc phép quy đổi toạ độ ở trên, và một
 * phép quy đổi sai thì im lặng. Trượt (rơi vào header, vào panel tham số, vào một chỗ không ai
 * đăng ký) thì rơi về vùng mặc định của workspace đang mở — thà thả nhầm chỗ trong ĐÚNG workspace
 * còn hơn nuốt im cú thả rồi để người dùng đoán.
 */
function zoneFor(clientX: number, clientY: number, fallback: () => DropZoneId | null): DropZoneId | null {
  return zoneAt(clientX, clientY) ?? fallback();
}

function setHover(active: DropZoneId | null): void {
  for (const [id, zone] of zones) zone.onHover?.(id === active);
}

/**
 * Chữ trên drag pasteboard, hỏi qua Rust — CHỈ gọi khi `paths` rỗng.
 *
 * `DragDropEvent` của Tauri chỉ mang `paths`, nên nếu dừng ở đó thì «kéo link từ Chrome vào
 * Download» chết cùng lúc với việc bật cờ. Nó không phải chết: cổng chặn của macOS chỉ đóng với
 * FILE-flavor, còn `public.utf8-plain-text` thì tiến trình khác VẪN đọc được — đã đo, số nằm ở
 * doc của `drag_text` trong `src-tauri/src/lib.rs`.
 */
async function dragText(): Promise<string | null> {
  try {
    const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    return await invoke<string | null>('drag_text');
  } catch {
    return null; // lệnh chưa có (bản cũ) hay pasteboard rỗng: coi như không có link, đừng nổ
  }
}

/**
 * Danh sách path ĐẦY ĐỦ của cú thả — chữa vụ «thả 3 video chỉ vào 1» (mũi D3, 27/08).
 *
 * `paths` của sự kiện Tauri đi qua `collect_paths` của wry 0.55.1, nơi đọc pasteboard bằng
 * NSFilenamesPboardType — type legacy mà macOS 27 chỉ tổng hợp được MỘT phần tử khi Finder kéo
 * nhiều file (mỗi item mang sandbox extension riêng). Rust đã móc `performDragOperation:` và
 * chất danh sách đọc theo đường hiện đại (`public.file-url` từng item) vào một KHO ngay TRONG
 * callback drop — thời điểm duy nhất còn quyền đọc (phép đo 20/08); lệnh `drag_paths` chỉ mở
 * kho, KHÔNG đọc pasteboard (ngõ cụt `dropped_paths` cũ mà gate check-drop phép 4 vẫn canh).
 *
 * Luật hoà: kho dài ít nhất bằng danh sách wry thì tin kho (kho là của ĐÚNG cú thả này — móc
 * ghi đè trước khi sự kiện được phát, lệnh lấy-là-xoá); kho thiếu/lỗi/không có (móc không cài
 * được, bản cũ) thì giữ nguyên của wry — không bao giờ tệ hơn hiện trạng.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * PHẢI HỎI KHO CẢ KHI WRY VỀ TAY KHÔNG — bug bản 3.9, chữa 30/08
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 3.9 phát hành với hàm này chỉ được gọi TRONG nhánh `if (paths.length)`. Tức danh sách của
 * wry vẫn là kẻ trả lời câu hỏi «cú thả này có file hay không» — đúng cái câu hỏi mà cả mũi D3
 * tồn tại để nói rằng wry KHÔNG trả lời được. Đại ca thả 3 file .mp4 và nhận:
 *
 *   «That is not a video file - drop an mp4/mov/mkv, or use the SOURCE button.»
 *
 * Truy ngược bằng chính mã, không phải bằng phỏng đoán — câu ấy nổ ở MỘT chỗ duy nhất
 * (`CutWorkspace.tsx`, nhánh `!keep.length`), và `keep` chỉ rỗng khi `names` rỗng, mà `names`
 * chỉ rỗng khi `paths` VÀ `files` cùng rỗng. Vùng `cut-source` không bao giờ nhận `files` trên
 * bản cài, và nhánh `dragPaths` ở dưới không thể trả mảng rỗng khi `paths.length > 0`. Còn đúng
 * MỘT đường vào: nhánh `dragText` — tức wry đã đưa về `paths: []` cho một cú thả BA FILE, cú
 * thả file bị định tuyến thành cú thả CHỮ, và Cut nói đúng câu nó phải nói cho một cú thả chữ.
 *
 * Nên từ 30/08 kho được hỏi TRƯỚC, vô điều kiện, và `dragText` chỉ còn là nhánh của «cả kho lẫn
 * wry đều không có file nào». Vế Rust đi kèm: `keotha::gom_tu_pasteboard` nay đọc thêm đường
 * legacy khi đường hiện đại về rỗng, để kho không bao giờ NGHÈO HƠN danh sách của wry.
 */
async function dragPaths(paths: string[]): Promise<string[]> {
  try {
    const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
    const kho = await invoke<string[] | null>('drag_paths');
    return kho && kho.length >= paths.length ? kho : paths;
  } catch {
    return paths;
  }
}

/**
 * `file://…` → đường dẫn tuyệt đối, hoặc `null` nếu đây không phải một URL file.
 *
 * SONG SINH CÓ CHỦ Ý của `keotha.rs::duong_dan_tu_file_url` — cùng luật, hai bên biên giới, vì
 * hai bên có hai cú thả khác nhau để chữa. Bên Rust chữa cú thả mà móc ĐỌC ĐƯỢC; bên này chữa
 * cú thả mà móc KHÔNG cài được (bản 3.8 là một bản như thế): khi đó kho rỗng, wry rỗng, và thứ
 * duy nhất còn lại là chuỗi `drag_text` đọc từ drag pasteboard — mà với một cú kéo file từ
 * Finder chuỗi ấy là một `file://…`. Đưa nguyên nó cho vùng nhận như một «đường link» là bắt
 * Cut từ chối một file video có thật bằng câu «đây không phải file video».
 *
 * Giải %XX theo BYTE rồi mới ghép UTF-8 (`decodeURIComponent` làm đúng điều đó); chuỗi hỏng thì
 * `null` chứ không đoán.
 */
export function duongDanTuFileUrl(text: string): string | null {
  const sau = text.trim();
  if (!/^file:\/\//i.test(sau)) return null;
  const conLai = sau.slice('file://'.length);
  const batDau = conLai.indexOf('/');
  if (batDau < 0) return null;
  const host = conLai.slice(0, batDau);
  if (!(host === '' || host.toLowerCase() === 'localhost')) return null;
  let path: string;
  try {
    path = decodeURIComponent(conLai.slice(batDau));
  } catch {
    return null; // %XX hỏng — URL hỏng, đừng đoán ra một đường dẫn
  }
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path || null;
}

/**
 * MÓC BÊN RUST CÓ CÀI ĐƯỢC KHÔNG — và vì sao câu hỏi này phải trả lời được TỪ GIAO DIỆN (29/08).
 *
 * Bản cài 3.8 chạy với móc KHÔNG cài được (`AnyClass::get(c"WryWebView")` tra một cái tên mà
 * `define_class!` chưa từng đăng ký — xem đầu `src-tauri/src/keotha.rs`). Hậu quả với Đại ca:
 * thả 3 video vào Fast Cut thì đúng 1 video vào, y hệt trước khi có mũi D3 — và app không nói một
 * lời, vì cả «cách báo lỗi» hôm ấy là một dòng `eprintln!` mà stderr của một app mở từ Finder đi
 * vào hư không.
 *
 * Nên trạng thái ấy nay là DỮ LIỆU hỏi được. `false` = wry sẽ chỉ đưa về một đường dẫn mỗi cú
 * thả, và vùng nhận phải NÓI RA điều đó kèm lối đi thật (nút mở file chọn được nhiều).
 *
 * Hỏi MỘT lần mỗi phiên: trạng thái được chốt trong `setup` và không đổi nữa, còn một chuyến IPC
 * cho mỗi cú thả là một chuyến IPC nằm trên đường tới lúc nạp video.
 *
 * Bản WEB không đi đường native nên câu hỏi vô nghĩa — trả `true` (không nhắc gì). Ngoại lệ đọc
 * cũng trả `true`: lệnh này được `check-drop.mjs` canh ở cả phép 5 (có trong `generate_handler!`)
 * lẫn phép 6 (còn được gọi từ đây), nên nó luôn có mặt — và một câu nhắc nổ ra vì lỗi IPC thì tệ
 * hơn im lặng.
 */
let mocDaCai: Promise<boolean> | null = null;
export function mocKeoThaDaCai(): Promise<boolean> {
  if (!isDesktop()) return Promise.resolve(true);
  mocDaCai ??= (async () => {
    try {
      const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
      const tt = await invoke<{ daCai?: boolean; lop?: string | null; lyDo?: string | null }>(
        'drag_moc_trang_thai',
      );
      if (tt && tt.daCai === false) {
        // Console của webview là chỗ đọc được khi Đại ca gửi log về — stderr thì không.
        console.warn('[keotha] móc gom path KHÔNG cài được:', tt.lyDo);
      }
      return !!(tt && tt.daCai);
    } catch {
      return true;
    }
  })();
  return mocDaCai;
}

/** Đường DESKTOP: sự kiện native của wry — thứ duy nhất còn nhìn thấy đường dẫn thật. */
async function initNative(fallback: () => DropZoneId | null): Promise<() => void> {
  const { getCurrentWebview } = await import(/* @vite-ignore */ '@tauri-apps/api/webview');
  // `position` là PHYSICAL PIXEL so với góc trên-trái webview; chia `devicePixelRatio` ra px CSS
  // là xong — xem phép đo ở `zoneAt`, KHÔNG chia thêm cho zoom.
  const toClient = (p: { x: number; y: number }) => {
    const dpr = window.devicePixelRatio || 1;
    return [p.x / dpr, p.y / dpr] as const;
  };

  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'leave') {
      setHover(null);
      return;
    }
    if (payload.type === 'enter' || payload.type === 'over') {
      const [x, y] = toClient(payload.position);
      setHover(zoneFor(x, y, fallback));
      return;
    }
    setHover(null);
    const [x, y] = toClient(payload.position);
    const id = zoneFor(x, y, fallback);
    if (!id) return;
    const client = { x, y };
    void (async () => {
      /* KHO TRƯỚC, VÔ ĐIỀU KIỆN (chữa 30/08 — xem khối bằng chứng trong doc `dragPaths`).
         Danh sách của wry KHÔNG được quyền quyết định «cú thả này có file hay không»: nó đọc
         pasteboard bằng type legacy và trả về 1/N — có khi 0/N — cho đúng cú thả nhiều file mà
         cả mũi này sinh ra để chữa. Kho thì được móc chất từ TRONG callback drop, chỗ duy nhất
         còn quyền đọc. */
      const paths = await dragPaths(payload.paths ?? []);
      if (paths.length) {
        void zones.get(id)?.onDrop({ paths, files: [], text: null, client, native: true });
        return;
      }
      // Không kho, không wry ⇒ cú kéo này KHÔNG PHẢI file (đường link đi lối này) — hoặc là một
      // cú thả file trên một bản mà móc không cài được, và khi ấy chuỗi kia là một `file://…`.
      const text = await dragText();
      if (!text) return;
      const path = duongDanTuFileUrl(text);
      void zones
        .get(id)
        ?.onDrop(
          path
            ? { paths: [path], files: [], text: null, client, native: true }
            : { paths: [], files: [], text, client, native: true },
        );
    })();
  });
}

/** Đường WEB/dev: HTML5 — chỗ DUY NHẤT trong `src/` còn được đụng tới `dataTransfer`. */
function initWeb(fallback: () => DropZoneId | null): () => void {
  const carries = (dt: DataTransfer | null) =>
    !!dt && (dt.types.includes('Files') || dt.types.includes('text/uri-list') || dt.types.includes('text/plain'));

  const onOver = (e: DragEvent) => {
    if (!carries(e.dataTransfer)) return;
    // Thiếu preventDefault là trình duyệt từ chối cú thả, và ở vùng không ai nhận thì nó ĐIỀU
    // HƯỚNG cả trang sang `file://` — mất nguyên phiên (lỗi 19/08). Lưới cuối ở `main.tsx` còn
    // đỡ vế thứ hai, nhưng vế thứ nhất thì phải làm ở đây.
    e.preventDefault();
    setHover(zoneFor(e.clientX, e.clientY, fallback));
  };
  const onLeave = (e: DragEvent) => {
    // `relatedTarget` null = con trỏ rời hẳn cửa sổ. Không lọc thì mỗi lần đi qua ranh giới hai
    // phần tử con là một `dragleave` và hiệu ứng nhấp nháy suốt cú kéo.
    if (e.relatedTarget === null) setHover(null);
  };
  const onDrop = (e: DragEvent) => {
    const dt = e.dataTransfer;
    if (!carries(dt)) return;
    e.preventDefault();
    setHover(null);
    const id = zoneFor(e.clientX, e.clientY, fallback);
    if (!id) return;
    const files = [...(dt?.files ?? [])];
    const text = files.length ? null : dt?.getData('text/uri-list') || dt?.getData('text/plain') || null;
    if (!files.length && !text) return;
    void zones.get(id)?.onDrop({ paths: [], files, text, client: { x: e.clientX, y: e.clientY } });
  };

  document.addEventListener('dragover', onOver);
  document.addEventListener('dragleave', onLeave);
  document.addEventListener('drop', onDrop);
  return () => {
    document.removeEventListener('dragover', onOver);
    document.removeEventListener('dragleave', onLeave);
    document.removeEventListener('drop', onDrop);
  };
}

/**
 * Bật router. Gọi MỘT lần ở `main.tsx`.
 *
 * `defaultZoneOf` do người gọi cấp vì router không được biết về store: nó chỉ hỏi «workspace nào
 * đang mở» và nhận về vùng mặc định của workspace đó.
 */
export async function initDropRouter(defaultZoneOf: () => DropZoneId | null): Promise<() => void> {
  return isDesktop() ? initNative(defaultZoneOf) : initWeb(defaultZoneOf);
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KÉO ẢNH NỘI BỘ: DẢI PHIM → Ô COLLAGE
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng nhà với router vì cùng một câu hỏi — «dưới con trỏ đang là vùng nào» — và vì cùng một
   nguyên nhân: bật `dragDropEnabled` là wry nuốt MỌI cú kéo, kể cả cú kéo NỘI BỘ giữa hai phần
   tử trong chính trang. Cú kéo thumbnail → ô collage trước đây dùng HTML5 `draggable` +
   `dataTransfer('application/x-retouch-photo')`; trên bản cài nó chết câm, không một sự kiện
   nào tới. Không có đường vòng: phải viết lại bằng PointerEvent.

   Đó cũng là con đường DesignPanel đã đi từ 31/07 cho danh sách layer, với lý do ghi sẵn ở đầu
   file đó: «ghost image mờ xấu, sự kiện không đáng tin». Nay có thêm lý do thứ ba, nặng hơn cả
   hai: HTML5 DnD không tồn tại trong app đã đóng gói. */

export type PhotoDragEvent =
  | { type: 'move'; photoId: string; cell: number | null }
  | { type: 'drop'; photoId: string; cell: number }
  | { type: 'end' };

const photoDragListeners = new Set<(e: PhotoDragEvent) => void>();

/** Nghe một phiên kéo ảnh. Đích (lưới collage) tự vẽ ô sáng và tự ghi ảnh vào ô khi có `drop`. */
export function subscribePhotoDrag(fn: (e: PhotoDragEvent) => void): () => void {
  photoDragListeners.add(fn);
  return () => photoDragListeners.delete(fn);
}

function emitPhotoDrag(e: PhotoDragEvent): void {
  for (const fn of photoDragListeners) fn(e);
}

/** Ngưỡng px phân biệt BẤM và KÉO — cùng con số `DRAG_THRESHOLD` của ô collage, hơi rộng hơn
 *  vì đây là cú kéo bắt đầu trên một cái nút: dưới ngưỡng phải còn là một cú bấm chọn ảnh. */
const PHOTO_DRAG_SLOP = 4;

/**
 * Bắt đầu (đúng hơn: ARM) một phiên kéo ảnh từ `pointerdown` trên thumbnail.
 *
 * "Arm" chứ không phải "start": chưa dựng gì cho tới khi con trỏ đi quá ngưỡng. Bấm-rồi-thả tại
 * chỗ vẫn là một cú CHỌN ẢNH bình thường — đây là cùng một phần tử phục vụ hai thao tác, và
 * dựng thẻ ma ngay từ pointerdown là mỗi cú bấm chọn ảnh lại nháy một bóng ma.
 */
export function beginPhotoDrag(photoId: string, event: ReactPointerEvent<HTMLElement>): void {
  if (event.button !== 0) return;
  const origin = event.currentTarget;
  const startX = event.clientX;
  const startY = event.clientY;
  let ghost: HTMLElement | null = null;
  let cell: number | null = null;

  const cellUnder = (x: number, y: number): number | null => {
    // Thẻ ma phải `pointer-events:none`, nếu không nó tự che đích và hit-test luôn trả về nó.
    const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-collage-cell]');
    const raw = hit?.dataset.collageCell;
    return raw === undefined ? null : Number(raw);
  };

  const makeGhost = () => {
    /* Nhân bản chính thumbnail thay vì dựng một thẻ riêng: hai chỗ gọi (dải phim thấp 40×52 và
       lưới ảnh) có hai hình dạng khác nhau, và bản sao thì luôn giống thứ người ta vừa cầm lên
       — không phải nhớ đồng bộ hai chỗ mỗi lần đổi giao diện thumbnail. */
    const rect = origin.getBoundingClientRect();
    const node = origin.cloneNode(true) as HTMLElement;
    node.style.cssText =
      `position:fixed;left:0;top:0;width:${rect.width}px;height:${rect.height}px;` +
      'pointer-events:none;opacity:0.75;z-index:2147483647;transform:translate(-9999px,-9999px)';
    document.body.appendChild(node);
    return node;
  };

  const onMove = (e: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < PHOTO_DRAG_SLOP) return;
      ghost = makeGhost();
    }
    const rect = ghost.getBoundingClientRect();
    ghost.style.transform = `translate(${e.clientX - rect.width / 2}px, ${e.clientY - rect.height / 2}px)`;
    const next = cellUnder(e.clientX, e.clientY);
    if (next !== cell) {
      cell = next;
      emitPhotoDrag({ type: 'move', photoId, cell });
    }
  };

  const finish = (e: PointerEvent, dropped: boolean) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (!ghost) return; // chưa từng qua ngưỡng: đây là một cú bấm, không phải cú kéo
    ghost.remove();
    const target = dropped ? cellUnder(e.clientX, e.clientY) : null;
    if (target !== null) emitPhotoDrag({ type: 'drop', photoId, cell: target });
    emitPhotoDrag({ type: 'end' });
    /* Nuốt cú `click` sinh ra ngay sau `pointerup`: không có khối này thì kéo một ảnh vào ô
       collage cũng đồng thời MỞ tấm ảnh đó trên khung xem — hai việc từ một thao tác. Bắt ở pha
       CAPTURE và chỉ đúng một lần.

       CHỈ ở nhánh `pointerup` (audit 20/08): `pointercancel` (OS cướp cử chỉ — vuốt 4 ngón
       Mission Control giữa lúc kéo) KHÔNG sinh click nào, nên bộ nuốt cài lúc đó sẽ nằm phục
       và ăn mất CÚ BẤM KẾ TIẾP không liên quan (bấm Export một lần không ăn, hai lần mới ăn). */
    if (!dropped) return;
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    /* Lưới an toàn: `pointerup` cũng có thể KHÔNG kéo theo click (thả ngoài cửa sổ — AppKit vẫn
       giao mouseup cho cửa sổ giữ mouseDown nhưng click thì không chắc). Click, nếu có, được
       phát ngay trong chính lượt xử lý input này — trước mọi timer; sang macrotask kế mà chưa
       thấy thì không bao giờ tới nữa, gỡ đi để khỏi nuốt oan. Gỡ hai lần vô hại (once đã tự gỡ). */
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  };
  const onUp = (e: PointerEvent) => finish(e, true);
  const onCancel = (e: PointerEvent) => finish(e, false);

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}
