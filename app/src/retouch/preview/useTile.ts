/**
 * Ô SOI 1:1 — nút «100%» thôi nói dối.
 *
 * ============================================================================================
 * BỆNH ĐANG CHỮA
 * ============================================================================================
 * Khung xem vẽ tấm proxy 1600px và zoom bằng `transform: scale()` (xem đầu `Viewer.tsx`, và đó
 * vẫn là quyết định đúng cho mọi mức phóng nhỏ). Nhưng nút «100%» hứa "về pixel thật", còn cái
 * nó làm là PHÓNG TO BẢN THU NHỎ: mọi chi tiết dưới 1600px không tồn tại trong dữ liệu, dù màn
 * hình có nét đến đâu. Thợ ảnh bấm nút đó chính là để kiểm da và kiểm nét ở mức pixel — tức nó
 * nói dối đúng ở chỗ người ta soi kỹ nhất. Đo trên demo_train_1: độ nét (std Laplacian) của bản
 * phóng to là **2,10**, của ô 1:1 thật là **11,12** — chênh **5,3 lần**.
 *
 * Hook này thay ĐÚNG VÙNG ĐANG NHÌN bằng một ô lấy từ `POST /tile`, tức từ khung 44,8 MP đã
 * chạy qua CHÍNH chuỗi của bản xuất (`engine/tests/test_tile.py` canh «0 pixel lệch so với bản
 * xuất»). Phần ảnh còn lại vẫn là proxy — nó nằm ngoài màn hình.
 *
 * ============================================================================================
 * HÌNH DẠNG CHI PHÍ QUYẾT ĐỊNH TOÀN BỘ THIẾT KẾ Ở ĐÂY
 * ============================================================================================
 * Đo trên demo_train_1.JPG (44,8 MP), preset màu+da+đốm+nhăn+bóp mặt+nét+vignette. Nói bằng TỈ
 * SỐ vì số giây phụ thuộc máy đang bận đến đâu, còn tỉ số thì không:
 *
 *     ô ĐẦU TIÊN của một bộ tham số   =  1,01 × MỘT LẦN BẤM EXPORT ảnh đó
 *     ô SAU, cùng bộ tham số          =  0,22 % của ô đầu   (rẻ hơn 447 lần)
 *
 * Vế trên đáng nhớ: soi 1:1 không đắt HƠN thứ người dùng vẫn trả mỗi lần xuất — nó đắt ĐÚNG
 * BẰNG, vì engine chạy đúng đoạn mã đó. Con số tuyệt đối để biết bậc: trên máy đo đang tải nặng,
 * ~67 giây cho ô đầu và 74–229 ms cho các ô sau.
 *
 * Bốn hệ quả, cả bốn nằm trong mã dưới đây:
 *
 *   1. XIN DƯ MỘT VIỀN (`BIEN`) — ô rộng hơn vùng nhìn ~14% mỗi phía, nên cú kéo nhỏ KHÔNG phải
 *      xin ô mới. Chỉ khi vùng nhìn trượt ra khỏi ô đang cầm mới xin tiếp.
 *   2. HOÃN (`HOAN_MS`) — trong lúc ngón tay còn kéo, vùng nhìn đổi 60 lần/giây.
 *   3. KHÔNG HUỶ Ô ĐANG BAY VÌ MỘT CÚ NHÍCH. Nếu ô đang bay vẫn phủ vùng nhìn thì để yên; huỷ
 *      rồi xin lại là bắt người dùng chờ lại từ đầu 16 giây vì họ lỡ động chuột.
 *   4. NÓI RA LẦN CHỜ ĐẦU (`dangTai`) — §3.3 cấm phủ spinner LÊN ẢNH, nhưng đứng hình câm 16
 *      giây thì tệ hơn; chip ở góc là thứ §3.3 cho phép.
 *
 * ============================================================================================
 * HAI CỔNG — VÌ SAO KHÔNG XIN Ô Ở MỨC PHÓNG NHỎ
 * ============================================================================================
 *   · PROXY CHƯA BỊ KÉO GIÃN thì nó vẫn đang nói thật — mỗi pixel màn hình còn có một pixel
 *     proxy đứng sau, không có gì để chữa, và một lần chờ ở đó là chi phí thuần.
 *   · VÙNG NHÌN QUÁ RỘNG thì ô vượt trần `TILE_MAX_SIDE` của engine (4096 px) và bị kẹp — ô chỉ
 *     phủ được một phần màn hình, để lại một đường ranh giữa vùng nét và vùng mờ. Thà không có
 *     ô còn hơn có một nửa.
 *
 * Ở mức phóng cao, vùng nhìn tính bằng pixel ảnh gốc CO LẠI, nên cổng thứ hai tự mở đúng lúc
 * cổng thứ nhất đã mở — hai điều kiện không đá nhau.
 */
import React from 'react';

import { tile as apiTile, type TileMeta } from '../../lib/api';

/** Ô xin rộng hơn vùng nhìn bao nhiêu, mỗi phía. Đủ để một cú kéo nhỏ không phải xin lại. */
const BIEN = 0.14;

/** Hoãn bao lâu sau nhịp kéo/cuộn cuối. Nhỏ hơn thì mỗi cú kéo bắn vài request thừa. */
const HOAN_MS = 220;

/**
 * Trần cạnh ô của engine (`pipeline.TILE_MAX_SIDE`). Xin quá số này là bị kẹp và ô chỉ phủ được
 * một phần — nên app tự gác ở đây thay vì để engine kẹp rồi mới biết.
 */
export const TRAN_CANH_O = 4096;

type Rect = readonly [number, number, number, number];

export interface TileWant {
  /** Ảnh đang mở. `null` = không có gì để soi. */
  path: string | null;
  /** Bộ tham số cho ô. Chế độ xem ảnh gốc truyền `{}` — cùng thứ `beforeUrl` đang dùng. */
  params: Record<string, unknown> | null;
  /** Vùng ĐANG NHÌN THẤY, chuẩn hoá 0..1 theo khung ảnh. `null` = chưa đo được hình học. */
  view: Rect | null;
  /** Khổ khung ở ĐỘ PHÂN GIẢI THẬT, để biết ô xin ra bao nhiêu pixel. `null` = chưa biết. */
  frame: { w: number; h: number } | null;
  /** Cổng ngoài: proxy chưa bị kéo giãn, tab Crop đang mở, canvas trắng… đều tắt hẳn ô. */
  enabled: boolean;
}

export interface TileState {
  /** objectURL của ô. `null` = chưa có ô nào. */
  url: string | null;
  /** Ô đang cầm nằm ở đâu, chuẩn hoá 0..1 theo khung — `Viewer` đặt ảnh theo bộ này. */
  rect: Rect | null;
  /** Engine nói gì về ô đang cầm. Khổ pixel thật hiện trên chip lấy từ đây. */
  meta: TileMeta | null;
  /**
   * Ô đang cầm có phủ KÍN vùng đang nhìn không.
   *
   * BẮT ĐƯỢC LÚC KIỂM SỐNG, và nó là đúng cái bệnh đợt này đi chữa, chỉ khác chỗ đứng: kéo ảnh
   * đi xa, ô cũ trôi hẳn ra ngoài màn hình, người dùng đang nhìn 100% proxy phóng to — mà badge
   * vẫn ghi «1:1» vì `url` còn đó. Tức badge nói dối ở đúng cái nó sinh ra để nói thật. Chỉ chỗ
   * này biết cả hai vùng, nên nó trả lời luôn thay vì để `Viewer` tự đoán.
   */
  phu: boolean;
  /** Đang xin ô — `Viewer` hiện chip «đang tải ô». */
  dangTai: boolean;
  /** Xin ô hỏng (engine tắt, ảnh biến mất…). Giữ ảnh cũ trên màn hình, chỉ nói ra bằng chip. */
  loi: boolean;
}

const RONG: TileState = { url: null, rect: null, meta: null, phu: false, dangTai: false, loi: false };

/** Vùng `a` có nằm gọn trong vùng `b` không (cả hai chuẩn hoá 0..1). */
function namTrong(a: Rect, b: Rect): boolean {
  return a[0] >= b[0] - 1e-6 && a[1] >= b[1] - 1e-6
    && a[0] + a[2] <= b[0] + b[2] + 1e-6
    && a[1] + a[3] <= b[1] + b[3] + 1e-6;
}

/** Nới vùng nhìn ra mỗi phía `BIEN`, kẹp trong 0..1. */
function noiBien(v: Rect): [number, number, number, number] {
  const px = v[2] * BIEN;
  const py = v[3] * BIEN;
  const x = Math.max(0, v[0] - px);
  const y = Math.max(0, v[1] - py);
  return [x, y, Math.min(1 - x, v[2] + px * 2), Math.min(1 - y, v[3] + py * 2)];
}

export function useTile(want: TileWant): TileState {
  const [state, setState] = React.useState<TileState>(RONG);

  /* BA Ô GHI NHỚ, và cả ba đều PHẢI là ref chứ không phải state.
     Effect dưới đây đọc chúng để quyết định "có cần xin nữa không". Lấy chúng làm phụ thuộc là
     mỗi lần đặt ô mới lại chạy lại chính effect vừa đặt nó — vòng lặp vô tận. */
  //: Ô đang HIỂN THỊ: khoá (ảnh+params) và vùng nó phủ.
  const dangCam = React.useRef<{ key: string; rect: Rect } | null>(null);
  //: Ô đang BAY: cùng hình dạng, cộng cần huỷ. Có nó thì một cú nhích chuột không huỷ lần chờ.
  const dangBay = React.useRef<{ key: string; rect: Rect; ac: AbortController } | null>(null);
  //: objectURL đang hiển thị — phải tự thu hồi, trình duyệt không làm hộ.
  const urlRef = React.useRef<string | null>(null);
  const henRef = React.useRef<number | null>(null);

  /* Khoá "ô này thuộc về ai": đổi ảnh hoặc đổi một thanh trượt là ô cũ hết giá trị NGAY, kể cả
     khi nó vẫn phủ đúng vùng đang nhìn. */
  const key = want.path && want.params ? `${want.path} ${JSON.stringify(want.params)}` : null;

  /* Vùng cần xin, đã nới biên. Tính ở ĐÂY chứ không trong effect, để effect phụ thuộc BỐN SỐ
     thay vì một mảng dựng mới mỗi lượt render (mảng mới = effect chạy lại 60 lần/giây khi kéo). */
  let can: [number, number, number, number] | null = null;
  if (want.enabled && key && want.view && want.frame) {
    const nen = noiBien(want.view);
    // Vượt trần engine ⇒ đứng yên. Xem cổng thứ hai ở khối ghi chú đầu file.
    const vua = nen[2] * want.frame.w <= TRAN_CANH_O && nen[3] * want.frame.h <= TRAN_CANH_O;
    can = vua ? nen : null;
  }
  const [rx, ry, rw, rh] = can ?? [0, 0, 0, 0];
  const coCan = can !== null;

  /* Vùng đang nhìn, đọc trong effect nhưng KHÔNG phải phụ thuộc: mọi thay đổi đáng kể của nó đã
     hiện ra ở bốn số trên. Đi qua ref để effect không phải khai một mảng làm phụ thuộc. */
  const viewRef = React.useRef<Rect | null>(want.view);
  viewRef.current = want.view;

  /* Dọn khi component chết. Tách riêng khỏi effect chính: effect chính chạy lại mỗi lần vùng
     nhìn đổi, và thu hồi URL trong cleanup của nó là gỡ đúng tấm ảnh đang hiển thị. */
  React.useEffect(() => () => {
    if (henRef.current !== null) window.clearTimeout(henRef.current);
    /* ĐÓNG CỬA `.then` TRƯỚC KHI HUỶ (sửa 12/09, C58). `ac.abort()` bắn vào một fetch ĐÃ hoàn tất
       là lệnh rỗng: `api.ts::tile` chỉ resolve sau `await response.blob()`, nên có một khe
       microtask mà blob đã đọc xong còn `.then` thì chưa chạy. Không xoá `dangBay.current` ở đây
       thì cửa `dangBay.current !== phien` vẫn MỞ sau unmount ⇒ `.then` sinh một objectURL mới
       (ô 1:1 của tấm 44,8 MP là vài MB) gán vào ref của component đã chết — không còn ai cầm
       đường để thu hồi nó. Nhánh tắt-cổng bên dưới đã xoá hai ô này từ đầu; đây là chỗ bị sót.
       Gate canh: `check:retouch:osoi` · OS-02. */
    dangBay.current?.ac.abort();
    dangBay.current = null;
    dangCam.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  React.useEffect(() => {
    const view = viewRef.current;
    if (!coCan || !key || !view || !want.path || !want.params) {
      // Tắt cổng (thoát 100%, mở tab Crop, đổi ảnh khác…): vứt ô NGAY. Giữ lại là để một tấm
      // ảnh của bộ tham số CŨ nằm đè lên preview mới — sai một cách rất khó nhìn ra.
      if (henRef.current !== null) window.clearTimeout(henRef.current);
      henRef.current = null;
      dangBay.current?.ac.abort();
      dangBay.current = null;
      if (dangCam.current !== null || urlRef.current !== null) {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
        dangCam.current = null;
      }
      setState((s) => (s === RONG ? s : RONG));
      return;
    }

    const rect: Rect = [rx, ry, rw, rh];

    // ── ĐỔI THAM SỐ ⇒ VỨT Ô CŨ NGAY, KHÔNG ĐỢI Ô MỚI VỀ ──────────────────────────────────
    // BẮT ĐƯỢC LÚC KIỂM SỐNG: kéo thanh Phơi sáng lúc đang soi 1:1. Preview bên dưới sáng lên
    // trong ~1 giây, còn ô 1:1 phải dựng lại 16 giây — và suốt 16 giây đó ô CŨ vẫn nằm đè lên
    // đúng vùng người dùng đang soi, tức họ đang nhìn một tấm ảnh của bộ tham số ĐÃ BỎ mà mọi
    // thứ trên màn hình đều báo là ổn.
    //
    // Vứt ngay là để lộ preview bên dưới: mờ hơn, nhưng ĐÚNG. Đây không phải vi phạm §3.3 ("cấm
    // xoá ảnh") — ảnh không mất, chỉ là lớp nét nhất thời rút đi cho tới khi nó đúng trở lại,
    // và badge nói ra bằng chip «đang tải». Đúng-mà-mờ luôn thắng nét-mà-sai.
    const cam = dangCam.current;
    if (cam && cam.key !== key) {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      dangCam.current = null;
      setState(RONG);
    }

    // Ô ĐANG HIỂN THỊ còn dùng được ⇒ 0 request. Đây là toàn bộ tác dụng của `BIEN`.
    if (cam && cam.key === key && namTrong(view, cam.rect)) return;

    // Ô ĐANG BAY còn phủ đủ ⇒ để yên mà chờ. Huỷ rồi xin lại chỉ vì con trỏ nhích một chút là
    // bắt người dùng chờ lại 16 giây từ đầu — đúng thứ khiến người ta bỏ một tính năng.
    const bay = dangBay.current;
    if (bay && bay.key === key && namTrong(view, bay.rect)) return;

    if (henRef.current !== null) window.clearTimeout(henRef.current);
    henRef.current = window.setTimeout(() => {
      henRef.current = null;
      // Ô cũ đang bay đã hết giá trị (khác params, hoặc không còn phủ đủ) — giờ mới huỷ.
      dangBay.current?.ac.abort();
      const ac = new AbortController();
      const phien = { key, rect, ac };
      dangBay.current = phien;
      setState((s) => ({ ...s, dangTai: true, loi: false }));
      apiTile(want.path as string, want.params as Record<string, unknown>, rect, ac.signal)
        .then(({ blob, meta }) => {
          if (dangBay.current !== phien) return;      // đã bị thay bằng lượt xin mới hơn
          dangBay.current = null;
          const url = URL.createObjectURL(blob);
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          urlRef.current = url;
          // ĐẶT THEO Ô ENGINE TRẢ VỀ, không theo ô đã xin: engine kẹp vào biên khung, và ở mép
          // ảnh hai bộ số khác nhau. Đặt theo bộ đã xin là ô lệch đúng bằng phần bị kẹp.
          const that: Rect = [
            meta.x / meta.frameWidth,
            meta.y / meta.frameHeight,
            meta.w / meta.frameWidth,
            meta.h / meta.frameHeight,
          ];
          dangCam.current = { key, rect: that };
          // `phu` không lưu trong state — nó đổi theo TỪNG cú kéo, còn state chỉ đổi khi có ô
          // mới. Tính lại ở câu `return` cuối hook, xem ở đó.
          setState({ url, rect: that, meta, phu: false, dangTai: false, loi: false });
        })
        .catch((err: unknown) => {
          if (dangBay.current === phien) dangBay.current = null;
          // Huỷ là quyết định của chính hook này (vùng nhìn đã đổi), không phải lỗi — báo lỗi ở
          // đây là một chip đỏ nhấp nháy theo từng cú kéo.
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setState((s) => ({ ...s, dangTai: false, loi: true }));
        });
    }, HOAN_MS);
    // `want.view` cố ý KHÔNG nằm trong danh sách — xem `viewRef` ở trên.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coCan, key, rx, ry, rw, rh]);

  /* `phu` tính ở ĐÂY, mỗi lượt render, chứ không nằm trong state: nó là quan hệ giữa ô đang cầm
     và vùng đang nhìn, mà vùng đang nhìn đổi theo từng khung hình của một cú kéo. Nhét vào state
     là một `setState` mỗi khung hình — đúng khoản chi phí mà cả `Viewer` lẫn store đang tránh. */
  return state.rect && want.view && namTrong(want.view, state.rect)
    ? { ...state, phu: true }
    : state;
}
