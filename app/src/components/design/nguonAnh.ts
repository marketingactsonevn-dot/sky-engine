/**
 * ẢNH NGUỒN CỦA LAYER ẢNH/LOGO — một kho, cả màn hình lẫn đường xuất cùng đọc.
 *
 * VÌ SAO PHẢI ĐỔI SCHEME: layer ảnh mang `src` là `http://127.0.0.1:…` của engine hoặc `asset:`
 * của Tauri — KHÁC ORIGIN với trang. Vẽ thẳng một ảnh khác origin lên canvas là canvas BẨN
 * (tainted): `getImageData` ném — tức `perPixelTargetFind` (bấm xuyên phần bị cắt) chết, và
 * `toBlob` của đường xuất chết ở đúng máy khách. Bản cũ (`designRaster.loadBitmap`) đổi sang
 * `data:` — đúng nhưng phình base64 gấp 4/3. Ở đây fetch → Blob → `URL.createObjectURL`: blob:
 * là CÙNG origin với trang (không bẩn canvas), không mã hoá lại byte nào. Nguồn đã là data:/blob:
 * thì nạp thẳng.
 *
 * Trần 32 ảnh giải nén — cùng con số bản cũ; vượt thì bỏ mục cũ nhất (Map giữ thứ tự chèn).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * MỘT MAP, MỘT MỤC, MỘT VÒNG ĐỜI — ASTRA-AUD-012 (sửa 06/09/2026)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản trước giữ HAI Map: `kho` (Promise) và `san` (ảnh đã giải nén). Trần 32 chỉ đếm `kho`, và
 * đó là cả cái lỗ:
 *
 *   · Mục bị đuổi khỏi `kho` lúc còn ĐANG NẠP thì `san.delete` chạy trước khi ảnh về. Khi nó về,
 *     nhánh hoàn tất `san.set(src, img)` VÔ ĐIỀU KIỆN — ảnh quay lại một Map mà không còn entry
 *     tương ứng trong `kho`. Mọi lượt đuổi sau chỉ duyệt `kho`, nên `HTMLImageElement` ấy nằm
 *     NGOÀI mọi cơ chế giới hạn, giữ nguyên tới hết phiên. 33 nguồn nạp cùng lúc là đủ.
 *   · `catch` của một lượt nạp xoá theo KHOÁ `src`, không theo entry — lượt nạp lại của cùng
 *     `src` (đang chạy ngon) bị lượt cũ đã hỏng xoá mất khỏi kho.
 *   · Blob URL cấp ở bước fetch nhưng decode ném ⇒ chỉ đi tới `catch` xoá Map; URL không bao giờ
 *     được `revokeObjectURL`. Byte của ảnh nằm lại trong tiến trình.
 *
 * Nay CHỈ MỘT Map `kho: Map<string, Muc>`. `Muc` là danh tính: mọi nhánh hoàn tất/lỗi/thu hồi
 * đều so `kho.get(src) === muc` trước khi ghi hay xoá, nên một lượt nạp cũ không thể chạm vào
 * lượt hiện hành. Ảnh đã sẵn sàng nằm TRONG chính mục ấy (`muc.img`) ⇒ trần 32 đếm cả kết quả,
 * không chỉ Promise. `bo` đánh dấu mục đã rời kho: lượt nạp về sau đó tự thu hồi URL của mình
 * thay vì trèo ngược vào kho.
 *
 * Thu hồi URL sau khi ĐÃ decode xong là an toàn — ảnh đã nằm trong bộ nhớ của trình duyệt, và
 * `HTMLImageElement` mà canvas đang vẽ vẫn sống chừng nào đối tượng còn giữ tham chiếu. Cái
 * được thu hồi là byte blob, không phải ảnh.
 */
import { getLang, translate } from '../../lib/i18n';

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — lỗi nạp được giữ ở `loiNap` / `loiNguon`
 *  của lớp; câu nào tới tay người dùng thì phải theo ngôn ngữ giao diện.
 *  Khoá tiếng Anh, bản VI ở `i18n.retouch.ts` (khối câu lỗi vẽ/xuất Thiết kế); tên `tr` để
 *  `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

const KHO_MAX = 32;

interface Muc {
  /** Lượt nạp — mọi người gọi cùng `src` chờ chung một Promise này. */
  p: Promise<HTMLImageElement>;
  /** Ảnh đã giải nén, hay `null` khi còn đang nạp / đã hỏng. Đường đồng bộ của `_render` đọc đây. */
  img: HTMLImageElement | null;
  /** blob: đã cấp cho lượt này — thu hồi khi mục rời kho hoặc khi lượt nạp hỏng. */
  blobUrl: string | null;
  /** Mục đã rời kho (bị đuổi hoặc bị thay) — nhánh hoàn tất đọc cờ này để không quay lại. */
  bo: boolean;
}

const kho = new Map<string, Muc>();

function thoiUrl(muc: Muc): void {
  if (muc.blobUrl) {
    URL.revokeObjectURL(muc.blobUrl);
    muc.blobUrl = null;
  }
}

/** Ảnh đã giải nén — đường đồng bộ cho `_render` (chưa có thì vẽ trống, `napAnh` sẽ gọi vẽ lại). */
export function anhSan(src: string): HTMLImageElement | null {
  return kho.get(src)?.img ?? null;
}

/**
 * Lỗi của lượt nạp GẦN NHẤT cho `src`, hay `null` khi đang nạp / đã xong.
 *
 * Kho KHÔNG giữ mục hỏng (xem `napAnh`: lỗi tạm — engine chưa dậy — không được đóng đinh vào
 * kho, lần mount sau phải thử lại). Nên lỗi được ghi ở một sổ RIÊNG, và mỗi lượt nạp mới cho
 * cùng `src` xoá sổ ấy đi: hàm này luôn nói về lượt gần nhất, không phải một cái xác cũ.
 */
const loi = new Map<string, string>();

export function loiNap(src: string): string | null {
  return loi.get(src) ?? null;
}

function thuHoi(src: string): void {
  const muc = kho.get(src);
  if (!muc) return;
  muc.bo = true;
  kho.delete(src);
  // Đang nạp thì URL chưa chắc đã cấp và ảnh chưa decode xong — nhánh hoàn tất sẽ thấy `bo` và
  // tự thu hồi. Đã xong thì thu hồi ngay tại đây.
  if (muc.img) thoiUrl(muc);
}

/** Bỏ mục cũ nhất khi kho vượt trần — Map giữ thứ tự chèn nên `keys().next()` là cái cũ nhất. */
function donKho(giu: string): void {
  while (kho.size > KHO_MAX) {
    const cu = kho.keys().next().value;
    if (cu === undefined || cu === giu) break;
    thuHoi(cu);
  }
}

/**
 * PHÉP GIẢI MÃ CỦA KHO — «đọc được thành ảnh không» là câu hỏi của `<img>` (đúng bộ giải mã tầng vẽ dùng), không
 * phải của nhãn MIME: `asset://` hay trả ảnh thật với MIME rỗng, còn một trang HTML 200 thì mang MIME rất «đàng
 * hoàng». `napAnh` và lượt nhúng file dự án (`projectFile.embedAssets`) cùng hỏi ĐÚNG hàm này. `ten` chỉ để câu lỗi
 * nói nguồn gốc thay vì một `blob:` vô danh.
 */
export function giaiMaAnh(url: string, ten = url): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  return new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(tr('Could not decode the layer image: {src}', { src: ten.slice(0, 120) })));
    img.src = url;
  });
}

export function napAnh(src: string): Promise<HTMLImageElement> {
  const dang = kho.get(src);
  if (dang) return dang.p;

  loi.delete(src);
  // Mục được dựng TRƯỚC khi chạy phần bất đồng bộ để mọi nhánh bên trong so được danh tính:
  // `p` là trường duy nhất phải điền sau, vì chính lượt nạp cần đọc `muc`.
  const muc = { img: null, blobUrl: null, bo: false } as Omit<Muc, 'p'> as Muc;
  muc.p = (async (): Promise<HTMLImageElement> => {
    const truc = src.startsWith('data:') || src.startsWith('blob:');
    let url = src;
    if (!truc) {
      const r = await fetch(src);
      if (!r.ok) {
        throw new Error(tr('Could not read the layer image ({status}): {src}', { status: r.status, src: src.slice(0, 120) }));
      }
      const u = URL.createObjectURL(await r.blob());
      muc.blobUrl = u;
      url = u;
    }
    let img: HTMLImageElement;
    try {
      img = await giaiMaAnh(url, src);
    } catch (e) {
      // DECODE HỎNG VẪN PHẢI TRẢ URL LẠI (AUD-012): bản cũ chỉ xoá Map rồi để byte blob nằm đó.
      thoiUrl(muc);
      throw e;
    }
    if (muc.bo) {
      // Về muộn sau khi đã bị đuổi: KHÔNG trèo ngược vào kho — đó chính là đường vượt trần 32.
      // Ảnh vẫn được trả cho người đang chờ (họ đã xin nó), chỉ là kho không giữ nữa.
      thoiUrl(muc);
      return img;
    }
    // URL SỐNG TỚI LÚC MỤC RỜI KHO, không thu hồi ngay tại đây — giữ đúng vòng đời của bản
    // trước 06/09. Một số webview huỷ bitmap đã giải mã rồi nạp lại từ `src` khi cần vẽ lại;
    // thu hồi sớm là ảnh trống ở lượt vẽ thứ hai, một lỗi chỉ hiện trên máy thật.
    muc.img = img;
    return img;
  })();

  kho.set(src, muc);
  donKho(src);

  // Lỗi tạm (engine chưa dậy) không được đóng đinh vào kho — lần mount sau thử lại. Chỉ xoá khi
  // ĐÚNG mục này còn đang nằm trong kho: lượt nạp lại của cùng `src` không phải nạn nhân của một
  // lượt cũ đã hỏng.
  muc.p.catch((e: unknown) => {
    loi.set(src, e instanceof Error ? e.message : String(e));
    if (kho.get(src) === muc) {
      muc.bo = true;
      kho.delete(src);
    }
    thoiUrl(muc);
  });
  return muc.p;
}

/** Chỉ dùng cho gate/kiểm thử: số mục đang giữ trong kho. */
export function _soMucTrongKho(): number {
  return kho.size;
}

/** Chỉ dùng cho gate/kiểm thử: dọn sạch kho giữa hai kịch bản. */
export function _donSachKho(): void {
  for (const src of [...kho.keys()]) thuHoi(src);
  loi.clear();
}
