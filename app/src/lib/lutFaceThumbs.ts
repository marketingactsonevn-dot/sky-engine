/**
 * KHO Ô MẪU LUT DỰNG TRÊN MẶT KHÁCH — phần KHÔNG phải React của tính năng RT-10.
 *
 * `LutPanel.tsx` là một component; mọi thứ trong file này là hàng đợi, bộ đệm và vòng đời blob —
 * thứ sống qua nhiều lần render và KHÔNG được dựng lại mỗi lần Fast Refresh nạp lại panel. Tách
 * ra file `.ts` riêng là luật của repo (hàm/trạng thái thuần rời khỏi file component), và ở đây
 * nó còn có nghĩa thứ hai: một `URL.revokeObjectURL` bị bỏ sót là một cái rò không ai thấy cho
 * tới khi RAM app phồng lên sau một buổi chụp — chỗ đúng để canh nó là MỘT lớp, không phải rải
 * trong thân component.
 *
 * =================================================================================================
 * VÌ SAO LÀ BLOB URL CHỨ KHÔNG PHẢI `data:` URI
 * =================================================================================================
 * Engine trả base64 (xem `POST /lut/thumbs`). Nhét thẳng chuỗi ấy vào `src` là xong và không phải
 * revoke gì cả — nhưng khi ấy 311 ô sống dưới dạng CHUỖI trong heap JS, và mỗi lần React render
 * lại một hàng thì trình duyệt phải giải mã lại cái `data:` đó. Blob URL cho trình duyệt giữ ảnh
 * ở dạng đã giải mã, dùng chung giữa mọi lần render, và cái giá là phải nhớ trả lại — đó chính là
 * việc của lớp này.
 *
 * =================================================================================================
 * BA THỨ ĐÃ CÓ TIỀN LỆ VÀ ĐƯỢC CANH Ở ĐÂY
 * =================================================================================================
 * 1. RÒ BLOB KHI ĐỔI ẢNH. `setPhoto()` revoke TOÀN BỘ url cũ trước khi đổi khoá. Không có nó thì
 *    một buổi chụp 300 ảnh × 311 look là 93 000 blob không ai thu.
 * 2. KẾT QUẢ VỀ SAU KHI ĐÃ ĐỔI ẢNH. Mỗi lô nhớ đường dẫn nó hỏi cho; về mà đường dẫn đã đổi thì
 *    VỨT (kèm revoke) chứ không ghi — ghi vào là ô mẫu của cô dâu A hiện trên bảng của cô dâu B.
 * 3. HỎI ĐI HỎI LẠI MỘT LOOK HỎNG. `missing` từ engine vào một sổ `failed` riêng; một look đã
 *    hỏng không bao giờ được xếp hàng lần nữa trong cùng một ảnh — không có sổ đó thì mỗi lần
 *    `IntersectionObserver` báo hàng ấy lộ ra là một lô mới bay đi cho một file `.cube` không
 *    tồn tại.
 */
import { LUT_THUMB_BATCH_MAX, lutThumbs } from './api';
import { LUT_THUMB_AMOUNT } from './lutThumbs';

/**
 * Cường độ LUT nung vào ô mẫu SỐNG — CỐ TÌNH bằng `LUT_THUMB_AMOUNT` của bộ ảnh demo, và
 * CỐ TÌNH khác thanh cường độ người dùng đang kéo.
 *
 * Hai lý do, cả hai đều đã có chỗ trả giá:
 *   · GIỐNG ẢNH DEMO: bảng chọn luôn là bảng TRỘN — look nào engine đã dựng thì hiện ô sống,
 *     look chưa tới lượt thì hiện ô demo. Hai bên khác cường độ là hai bên khác độ đậm, và mắt
 *     đọc thành "cái này ăn mạnh hơn cái kia" trong khi sự thật chỉ là "cái này về trước".
 *   · KHÔNG THEO THANH TRƯỢT: cường độ nằm trong khoá đệm của engine, nên mỗi nấc kéo là 311 ô
 *     phải dựng lại. Một thanh trượt realtime kéo qua 40 nấc sẽ đẻ ra 12 440 lượt tra LUT cho
 *     những ô 96px mà người dùng thậm chí không nhìn. Muốn xem look ở đúng cường độ của mình
 *     thì đã có ĐƯỜNG KHÁC và nó đúng hơn: rê chuột để xem CẢ KHUNG (xem `LutPanel`).
 */
export const LUT_FACE_THUMB_AMOUNT = LUT_THUMB_AMOUNT;

/** Cạnh ô, pixel — cùng con số với bộ ảnh demo (`LUT_THUMB_PX`), nên hai bên xếp thẳng hàng. */
export const LUT_FACE_THUMB_PX = 96;

/**
 * Chờ bao lâu rồi mới hỏi lại khi engine báo `faceKnown:false`.
 *
 * `faceKnown:false` nghĩa là `/preview` chưa dò xong mặt cho ảnh này. Khung nét đầu tiên của một
 * ảnh 45 MP đo được ~1,3 s, nên 900 ms là hỏi lại sớm hơn một nhịp: hai lượt là gần như chắc
 * chắn có mặt. Ngắn hơn nữa thì đi giành CPU với đúng cái khung đang dựng.
 */
const RETRY_MS = 900;

/**
 * Số lần hỏi lại tối đa. Bốn lượt ≈ 3,6 s — dài hơn mọi khung đầu tiên đã đo. Hết lượt mà vẫn
 * `faceKnown:false` thì đó là ảnh engine không dựng phiên (canvas, ảnh lỗi): giữ ô cắt giữa và
 * IM LẶNG, chứ không hỏi mãi một câu không bao giờ có câu trả lời.
 */
const RETRY_MAX = 4;

/**
 * Gom yêu cầu bao lâu trước khi bắn một lô.
 *
 * `IntersectionObserver` báo từng hàng một khi người dùng cuộn, và bắn ngay từng hàng là 311
 * request. 80 ms là quá ngưỡng "một nhịp cuộn" (một cú lăn chuột đẩy 3–7 hàng qua trong ~50 ms)
 * mà vẫn dưới ngưỡng mắt thấy chậm.
 */
const COALESCE_MS = 80;

/** Trạng thái một ô, theo cách giao diện cần đọc nó. */
export type LutThumbState =
  /** Có ô sống — dùng url này. */
  | { kind: 'live'; url: string }
  /** Engine không dựng được (thiếu/hỏng file `.cube`) — rơi về ảnh demo. */
  | { kind: 'failed' }
  /** Chưa có — rơi về ảnh demo, và đã xếp hàng nếu hàng đang lộ ra. */
  | { kind: 'pending' };

export class LutFaceThumbStore {
  /** Ảnh đang phục vụ. `null` = chưa có ảnh nào, mọi lời xin bị bỏ qua. */
  private path: string | null = null;
  private readonly urls = new Map<string, string>();
  private readonly failed = new Set<string>();
  private readonly queue = new Set<string>();
  private inflight: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  /** Lô gần nhất có cắt trúng mặt không — panel hiện tooltip khác khi ô là ảnh cắt giữa. */
  private faceCrop = false;
  private disposed = false;

  /** Gọi khi có ô mới về — panel truyền một hàm ép render. */
  constructor(private readonly onChange: () => void) {}

  /** Ô mẫu đang cắt quanh MẶT (true) hay cắt giữa khung (false). */
  get onFace(): boolean {
    return this.faceCrop;
  }

  /**
   * Đổi ảnh đang phục vụ. Revoke sạch rồi mới đổi khoá — xem khối đầu file, mục 1.
   *
   * Gọi lại với CÙNG đường dẫn là không-làm-gì: panel gọi hàm này mỗi lần render, và dọn sạch ở
   * mỗi lần render là một bảng chọn không bao giờ tải xong.
   */
  setPhoto(path: string | null): void {
    if (path === this.path) return;
    this.reset();
    this.path = path;
  }

  /**
   * Xin ô cho một look. Gọi từ `IntersectionObserver` — an toàn khi gọi lặp lại.
   *
   * Bỏ qua ÊM cho: chưa có ảnh · đã có url · đã biết hỏng · đang trong hàng đợi. Bốn cửa này là
   * lý do panel không cần nhớ gì cả, nó chỉ việc nói "hàng này đang lộ ra".
   */
  request(id: string): void {
    if (this.disposed || this.path === null) return;
    if (this.urls.has(id) || this.failed.has(id) || this.queue.has(id)) return;
    this.queue.add(id);
    if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, COALESCE_MS);
    }
  }

  /** Trạng thái một ô — xem `LutThumbState`. */
  state(id: string): LutThumbState {
    const url = this.urls.get(id);
    if (url) return { kind: 'live', url };
    return this.failed.has(id) ? { kind: 'failed' } : { kind: 'pending' };
  }

  /** Dọn sạch — gọi khi panel rời màn hình. Sau lời gọi này store không nhận việc nữa. */
  dispose(): void {
    this.disposed = true;
    this.reset();
  }

  /* ── phần trong ────────────────────────────────────────────────────────────────────────── */

  private reset(): void {
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    this.failed.clear();
    this.queue.clear();
    this.retries = 0;
    this.faceCrop = false;
    this.path = null;
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.timer = this.retryTimer = null;
    this.inflight?.abort();
    this.inflight = null;
  }

  /**
   * Bắn MỘT lô và chỉ một lô tại một thời điểm.
   *
   * Hàng đợi sâu tuỳ ý nhưng đường bay sâu ĐÚNG MỘT — cùng luật với bộ điều phối `/preview`
   * (§I-1 của `BAY-RETOUCH.md`). Engine là một tiến trình Python với `ThreadingHTTPServer`;
   * ba lô song song không nhanh hơn ba lô nối đuôi (cùng chừng ấy phép tra LUT) nhưng chúng
   * giành đúng số nhân với khung `/preview` mà người dùng đang chờ.
   */
  private async flush(): Promise<void> {
    if (this.disposed || this.inflight || this.queue.size === 0) return;
    const path = this.path;
    if (path === null) return;

    const batch = [...this.queue].slice(0, LUT_THUMB_BATCH_MAX);
    for (const id of batch) this.queue.delete(id);

    const ctl = new AbortController();
    this.inflight = ctl;
    try {
      const out = await lutThumbs(path, batch, LUT_FACE_THUMB_PX, LUT_FACE_THUMB_AMOUNT, ctl.signal);
      // ĐỔI ẢNH GIỮA CHỪNG — xem khối đầu file, mục 2. `reset()` đã revoke những url CŨ; những
      // ô vừa về thuộc về một ảnh không còn ai xem, nên chúng không được sinh url nào cả.
      if (this.disposed || this.path !== path) return;

      for (const [id, b64] of Object.entries(out.thumbs)) {
        const bytes = decodeBase64(b64);
        if (bytes === null) {
          this.failed.add(id);
          continue;
        }
        // Chỉ một url cho một id: lô lặp lại (hỏi lại sau khi có mặt) phải trả url cũ trước.
        const old = this.urls.get(id);
        if (old) URL.revokeObjectURL(old);
        this.urls.set(id, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' })));
      }
      for (const id of out.missing) this.failed.add(id);
      this.faceCrop = out.face;

      // CHƯA DÒ XONG MẶT: những ô vừa nhận là ô cắt giữa. Giữ chúng (có còn hơn không) nhưng
      // XOÁ SỔ để lượt sau dựng lại bằng khung mặt thật — engine đã đổi khoá đệm theo cờ `face`
      // nên lượt sau không trúng lại ô cũ.
      if (!out.faceKnown && this.retries < RETRY_MAX) {
        this.retries += 1;
        const again = [...this.urls.keys()];
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          if (this.disposed || this.path !== path) return;
          for (const id of again) this.queue.add(id);
          void this.flush();
        }, RETRY_MS);
      }
      this.onChange();
    } catch (err) {
      // HỎNG PHẢI IM. Đây là đường trang trí: engine tắt, route 404 (engine cũ lọt qua cờ), hay
      // một lô bị huỷ đều phải cho ra "bảng chọn hiện ảnh demo", không phải một hộp lỗi. Nhưng
      // KHÔNG được thử lại vô hạn: cả lô vào sổ hỏng, panel giữ ảnh demo cho đúng những id đó.
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        for (const id of batch) this.failed.add(id);
        this.onChange();
      }
    } finally {
      if (this.inflight === ctl) this.inflight = null;
      // Hàng đợi còn thì đi tiếp NGAY — người dùng đã cuộn qua đó rồi, không đợi thêm 80 ms nữa.
      if (!this.disposed && this.queue.size > 0) void this.flush();
    }
  }
}

/**
 * base64 → bytes. Trả `null` thay vì ném khi chuỗi hỏng.
 *
 * `atob` ném `InvalidCharacterError` cho một ký tự lạ, và một lô 24 ô sẽ mất trọn vì một ô hỏng.
 * Trả `null` để người gọi đánh dấu ĐÚNG cái ô ấy là hỏng rồi đi tiếp — cùng nết với `load_cube`
 * phía engine (một look hỏng là một ô rơi về ảnh demo, không phải một bảng trống).
 */
function decodeBase64(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}
