/**
 * STORE ALBUM — một store RIÊNG, tách hẳn khỏi `useStore` của Retouch (mục 9, phiên 3).
 *
 * ================================================================================================
 * VÌ SAO RIÊNG
 * ================================================================================================
 * Album sống ĐỘC LẬP với thư viện đang mở: đóng buổi A mở buổi B rồi hôm sau quay lại quyển của A
 * thì quyển đó phải còn nguyên. Nhét `albums` vào `useStore` là buộc vòng đời quyển vào vòng đời
 * một phiên ảnh — và là buộc mọi selector của Retouch phải vẽ lại mỗi lần người dùng kéo một ô
 * trong album.
 *
 * Store này KHÔNG BAO GIỜ ghi vào `useStore` (ranh giới mũi B). Nó chỉ ĐỌC — `photos` để lấy
 * `path`/`params`/`meta`, `buois` để lấy tên quyển — và đọc bằng `getState()` tại thời điểm cần,
 * không subscribe.
 *
 * ================================================================================================
 * UNDO: SNAPSHOT CẢ QUYỂN, KHÔNG PHẢI DIFF
 * ================================================================================================
 * Một `AlbumDoc` 30 trang ≈ 200 KB JSON, nhưng trong RAM nó là một cây object dùng CHUNG phần lớn
 * cấu trúc với bản trước (mọi hàm sửa ở `lib/album.ts` đều trả bản mới bằng cách chép NÔNG những
 * nhánh có đổi). Nên 40 bước undo không phải 40 × 200 KB mà là 40 × phần đã đổi — đúng cùng lẽ
 * với ngăn xếp `HistoryEntry` của Retouch. Diff thì rẻ hơn nữa nhưng phải viết một bộ áp-ngược,
 * và một bộ áp-ngược sai thì hỏng dữ liệu chứ không chỉ tốn RAM.
 *
 * MỘT THAO TÁC = MỘT BƯỚC (luật RT-06): rải ảnh cả quyển, đổi bố cục một trang, canh mặt cả trang
 * đều gói thành đúng một `capNhat`.
 */

import { create } from 'zustand';

import {
  anhMatKhoiThuVien,
  canhMatCaTrang,
  dongBoKhoTrang,
  gopHopMat,
  type AlbumDoc,
  type AnhVao,
  type HopMat,
  type ViTriO,
} from '../lib/album';
import {
  docChiMuc,
  luuAlbum,
  napAlbum,
  napChiMuc,
  xoaAlbumTrenDia,
  type MucAlbum,
} from '../lib/albumPersist';
import { landmarks, renderSize } from '../lib/api';
import { getLang, translate } from '../lib/i18n';
import { registerFlushOnClose } from '../lib/flushOnClose';
import { canPersistSessions } from '../lib/sessionPersist';
import { toPlainParams } from '../lib/types';
import { useStore } from './useStore';

/* ================================================================================================
 * HẰNG SỐ ĐÃ CÓ CĂN CỨ
 * ============================================================================================== */

/** Trần ngăn xếp undo. 40 = một buổi ngồi xếp album; có đáy nên không rò vô hạn. */
const UNDO_MAX = 40;

/** Debounce ghi đĩa. 1000 ms — cùng nhịp `design-session.json`; album đổi theo CÚ BẤM, không theo px kéo. */
const SAVE_DEBOUNCE_MS = 1000;

/**
 * Khổ ảnh xin engine khi dò mặt cho việc canh ô. 768 px cạnh dài.
 *
 * Không phải 1600 (sàn khổ khung xem) và cũng không phải 320: dưới ~500 px bộ dò bắt đầu
 * trượt mặt ở ảnh toàn thân — mà trượt mặt ở đây là canh SAI ô chứ không phải canh thiếu. 768 là
 * mức rẻ nhất còn bắt được mặt trong ảnh cưới chụp xa, và nó đi qua cùng worker với `/preview`
 * nên phải rẻ thật.
 */
const KHO_DO_MAT = 768;

/* ================================================================================================
 * TRẠNG THÁI
 * ============================================================================================== */

export interface TienTrinhQuetMat {
  chay: boolean;
  xong: number;
  tong: number;
  /**
   * ĐÃ BẤM HUỶ, vòng còn đang gỡ mình ra (thêm 30/08, mũi HUỶ-QUÉT).
   *
   * VÌ SAO PHẢI NẰM TRONG STATE chứ không phải một biến module như `huyQuet`: giữa cú bấm và
   * lúc vòng thật sự dừng có một khoảng — lời gọi đang bay phải nhận `abort` và bung ra. Khoảng
   * ấy ngắn, nhưng nếu màn hình không nói gì thì người dùng bấm lần hai, rồi lần ba. Chỉ có thứ
   * nằm trong state mới vẽ được ra màn hình.
   */
  huy: boolean;
}

/**
 * TRẠNG THÁI LƯU — thứ màn Album in ra một dòng chữ nhỏ (thêm 05/09, feedback 4.2 bước 5).
 *
 * VÌ SAO PHẢI CÓ: tự lưu chạy im lặng, và im lặng có hai mặt. Trên bản cài nó là «yên tâm»;
 * trên bản trình duyệt (`canPersistSessions()` = false) nó là «mất trắng mà không ai nói» — người
 * dùng xếp 30 trang, đóng tab, và quyển biến mất. Một dòng «Đã lưu 14:02» / «Không lưu được» là
 * chỗ duy nhất người dùng biết được điều đó.
 *
 *   `chua-co`       chưa mở quyển nào / quyển vừa dựng chưa kịp ghi
 *   `cho`           có sửa, đang đợi debounce
 *   `dang-ghi`      đang gọi Rust
 *   `da-ghi`        lượt ghi gần nhất thành công (`luuLuc` = lúc ấy)
 *   `loi`           Rust từ chối (đĩa đầy / quyền) — quyển vẫn sống trong RAM
 *   `loi-chi-muc`   quyển ĐÃ ra đĩa nhưng mục lục thì chưa (AUD-003) — nửa lưu, và nửa thiếu
 *                   là nửa quyết định quyển có hiện trong «Tất cả album» hay không
 *   `khong-ghi-duoc` môi trường không có Tauri (bản dev trong trình duyệt)
 */
export type TrangThaiLuu =
  | 'chua-co' | 'cho' | 'dang-ghi' | 'da-ghi' | 'loi' | 'loi-chi-muc' | 'khong-ghi-duoc';

export interface AlbumState {
  /** Màn Album đang mở hay không — `App.tsx` đọc đúng cờ này để mount. */
  dangMo: boolean;

  /** Xem `TrangThaiLuu`. Cùng `luuLuc` (ms epoch của lượt ghi thành công gần nhất, `null` = chưa). */
  trangThaiLuu: TrangThaiLuu;
  /**
   * QUYỂN GHI KHÔNG ĐƯỢC — giữ lại để bản sửa không biến mất (08/09, audit Astra R2-002).
   *
   * BỆNH: `ghiDoc` gặp lỗi thì đặt cờ `trangThaiLuu` rồi **`return` bình thường**. `chotLuuNgay`
   * trả `Promise<void>`, nên `dongAlbum`/`moAlbum`/`datAlbum` chỉ biết «hàng đợi đã cạn», không
   * biết ghi có thành công không — và chúng thay `album` trong bộ nhớ, xoá ngăn xếp undo, rồi
   * đặt `trangThaiLuu: 'da-ghi'` cho quyển mới. Hết dung lượng hay mất quyền ghi giữa chừng là
   * mất trọn công sửa, trong khi màn hình vừa nói «Đã lưu» cho quyển kế tiếp.
   *
   * Nói ra lỗi thôi CHƯA ĐỦ (đó là phần đã làm ở AUD-003) — phải GIỮ LẠI bản chưa ghi. Nên khi
   * cờ này trỏ đúng quyển đang mở thì mọi cửa RỜI QUYỂN đều từ chối, và màn album hiện một dải
   * với hai đường thoát: thử lưu lại, hoặc bỏ thay đổi — **bỏ phải là một cú bấm chủ động**.
   */
  loiGhi: { id: string; ten: string } | null;
  luuLuc: number | null;

  /** Mục lục trên đĩa (id · tên · số trang). Không phải album đầy đủ — xem `albumPersist.ts`. */
  danhSach: MucAlbum[];
  /** Đã đọc mục lục lần nào chưa — trước lúc đó tuyệt đối không ghi (xem `scheduleSave`). */
  daNapDanhSach: boolean;

  /** Quyển đang mở. `null` = đang ở màn chọn album. */
  album: AlbumDoc | null;
  trangIdx: number;
  oDangChon: ViTriO | null;

  /**
   * HỘP MẶT đã đo, theo `photoId`. `null` = đã đo và KHÔNG có mặt; vắng khoá = CHƯA đo.
   *
   * Ba trạng thái, không hai: gộp «chưa đo» với «không có mặt» là mỗi lần mở album lại đi dò lại
   * từ đầu những tấm chụp phong cảnh.
   */
  mat: Record<string, HopMat | null>;
  quetMat: TienTrinhQuetMat;

  /**
   * Khổ ảnh SAU CHỈNH SỬA theo `photoId`, kèm số hiệu bản dựng đã đo (08/09, audit Astra R2-004).
   *
   * TRƯỚC 08/09 ĐÂY LÀ KHỔ FILE GỐC, và đó là một lỗi im lặng: `/render-size` được gọi với params
   * RỖNG, trong khi engine dán ảnh vào ô album bằng `img.shape` SAU crop (`retouch/collage.py`).
   * Một tấm ngang 3000×2000 crop thành dọc 1000×2000 thì frontend đặt khung theo 3:2 còn file
   * xuất theo 1:2 — xem trước và bản in là hai bố cục khác nhau. `object-fit` che được vết méo
   * nhưng không sửa được hộp cha, nên kéo/phóng trong ô cũng lệch theo.
   *
   * Nặng hơn: hộp MẶT (`mat`) VỐN ĐÃ đo có params (`landmarks(path, toPlainParams(...))`), nên
   * hai số này nằm ở hai hệ toạ độ khác nhau và `offsetCanhMat` trộn chúng lại. Đo có params là
   * đưa cả hai về CÙNG một hệ — canh mặt đúng hơn, không phải đánh đổi.
   *
   * `rev` = `photo.renderRev` lúc đo. Khác số hiện tại ⇒ ảnh đã bị chỉnh ⇒ số đo hết hạn, đo lại.
   */
  khoAnh: Record<string, { w: number; h: number; rev: number }>;

  canUndo: boolean;
  canRedo: boolean;

  /* ── hành động ─────────────────────────────────────────────────────────────────────────── */
  moManAlbum(): void;
  dongManAlbum(): void;
  napDanhSach(): Promise<void>;
  moAlbum(id: string): Promise<void>;
  /**
   * ĐÓNG QUYỂN, VỀ MÀN «TẤT CẢ ALBUM» — nút «‹» và Escape trong editor nối vào đây (05/09).
   *
   * Từ 23/08 tới 05/09 hàm này là 0-caller («viết xong quên nối», sổ 30/08): «Quay lại» trong
   * editor gọi `dongManAlbum` — đóng CẢ màn — nên đã mở một quyển là không bao giờ về được danh
   * sách cho tới khi khởi động lại app (feedback 4.2 bước 6). Chốt lượt ghi cuối TRƯỚC khi thả
   * quyển, và chốt bằng BẢN CHỤP của quyển chứ không đọc lại store: `set({ album: null })` chạy
   * đồng bộ còn lượt ghi nằm sau một `.then` — đọc lại store lúc ấy là ghi một quyển đã null.
   */
  dongAlbum(): void;
  /** Ghi lại quyển đang mở sau một lượt ghi hỏng — cửa của nút «Thử lưu lại» (R2-002). */
  thuLuuLai(): void;
  /** Chấp nhận mất bản sửa chưa ghi và cho phép rời quyển. CHỈ gọi từ một cú bấm chủ động. */
  boThayDoiChuaGhi(): void;
  datAlbum(a: AlbumDoc): void;
  xoaAlbum(id: string): Promise<void>;
  /** Cửa DUY NHẤT sửa quyển: nhận hàm thuần của `lib/album.ts`, gói một bước undo, hẹn ghi đĩa. */
  capNhat(fn: (a: AlbumDoc) => AlbumDoc): void;
  /**
   * SỬA LIÊN TỤC TRONG MỘT CỬ CHỈ — kéo ảnh trong ô, lăn chuột phóng, rê thanh trượt.
   *
   * `capNhat` đẩy MỘT bước undo mỗi lần gọi. Một cú kéo pan bắn 60 lượt/giây, nên đi cửa ấy là
   * ngăn xếp undo (trần 40 bước) bị một cú kéo duy nhất xoá sạch, và Boss bấm ⌘Z ra giữa cú kéo
   * chứ không ra trước nó. Ở đây chỉ lượt ĐẦU của cử chỉ (`batDau`) chốt ảnh cũ vào ngăn xếp;
   * các lượt sau ghi đè thẳng. Một cử chỉ = đúng một bước undo.
   *
   * Người gọi phải tự giữ cờ «đã chốt chưa» của cử chỉ mình — store không đoán được cú kéo nào
   * nối tiếp cú nào (xem `AlbumScreen`, ref `daChotNet`).
   */
  capNhatNet(fn: (a: AlbumDoc) => AlbumDoc, batDau: boolean): void;
  undo(): void;
  redo(): void;
  chonTrang(i: number): void;
  chonO(v: ViTriO | null): void;
  /** Đo khổ + dò mặt cho một danh sách ảnh, rồi canh mặt lại cả quyển. */
  doVaCanhMat(photoIds: readonly string[]): Promise<void>;
  /**
   * ĐO KHỔ FILE, KHÔNG DÒ MẶT, KHÔNG SỬA QUYỂN — đường dành cho ảnh VỪA rơi vào một ô.
   *
   * VÌ SAO TÁCH KHỎI `doVaCanhMat` (lỗi Boss gửi 07/09): khổ file trước đây chỉ được đo MỘT lần
   * lúc mở quyển, nên mọi tấm kéo vào sau đó không có `khoAnh`, và `tileImageRect` không biết tỉ
   * lệ thì trả về đúng hộp ô — ảnh bị bóp. Gọi thẳng `doVaCanhMat` cho tấm mới thì vá được số đo
   * nhưng kèm theo một lượt canh mặt CẢ QUYỂN, tức một bước undo lạ và một cú dời ảnh mà người
   * dùng không hề bấm — «Fit faces» là nút của họ, không phải hệ quả của một cú thả.
   *
   * Không chạm `quetMat` (sổ tiến độ của lượt dò mặt) và không chạm ngăn xếp undo: đây là số ĐO,
   * không phải một sửa đổi của quyển.
   */
  doKhoAnh(photoIds: readonly string[]): Promise<void>;
  /**
   * HUỶ lượt quét mặt cả quyển. Nối vào nút Dừng cạnh thanh tiến độ của `AlbumScreen` (30/08).
   *
   * Bấm khi không có lượt nào đang chạy là VÔ HẠI và không để lại bia mộ: hàm ra về ngay, không
   * dựng cờ nào cho lượt sau ăn phải (cùng bài học XD-5 của nút Dừng lô xuất ⌘E).
   */
  huyQuetMat(): void;
}

/* ── ngăn xếp undo + hẹn giờ ghi: module-level, KHÔNG nằm trong state ─────────────────────────
   Chúng không phải thứ giao diện vẽ; để trong state là mỗi lần push một bước undo lại làm mọi
   component đăng ký store vẽ lại. Hai cờ `canUndo/canRedo` mới là thứ nút bấm cần, và chúng là
   nguyên thuỷ nên selector không bao giờ dựng object mới. */
let undoStack: AlbumDoc[] = [];
let redoStack: AlbumDoc[] = [];
let saveTimer: number | null = null;
let writeChain: Promise<void> = Promise.resolve();
/** Số hiệu lượt MỞ quyển — xem `moAlbum`. Cùng cơ chế «lượt mới thay lượt cũ» của `luotQuet`. */
let luotMo = 0;

/* ── ĐƯỜNG HUỶ CỦA LƯỢT QUÉT MẶT ────────────────────────────────────────────────────────────
 * HAI thứ, và phải là hai: cờ `huyQuet` cho VÒNG LẶP, `boHuyQuet` cho LỜI GỌI ĐANG BAY.
 *
 * Bản đầu chỉ có cái cờ, và đo ngày 30/08 cho thấy nó KHÔNG cắt được gì đáng kể: vòng chỉ đọc
 * cờ Ở GIỮA hai ảnh, nên một cú bấm Huỷ rơi vào lúc engine đang xử một tấm sẽ nằm chờ hết tấm
 * ấy. «Hết tấm ấy» không phải một phần nghìn giây: `/render-size` có hạn 120 s (nó có thể phải
 * dựng phiên preview 45 MP) còn `/landmarks` KHÔNG CÓ HẠN NÀO. Phép đo dựng một engine giả treo
 * lời gọi đầu: 500 ms sau cú bấm, `quetMat` vẫn `{chay:true, xong:0}` — tức nút Huỷ, nếu chỉ có
 * cái cờ, là một nút không làm gì trong mắt người dùng.
 *
 * `AbortController` cắt đúng chỗ ấy: `fetch` bung ra ngay, vòng thoát ngay. Cờ vẫn phải giữ vì
 * `abort` chỉ nói được với lời gọi ĐANG bay — nó không ngăn vòng bắn lời gọi tiếp theo.
 */
let huyQuet = false;
let boHuyQuet: AbortController | null = null;

/* ── SỐ HIỆU LƯỢT QUÉT — «AI ĐANG LÀ CHỦ CỦA SỔ TIẾN ĐỘ» (thêm 30/08, mũi SOÁT-CHÉO) ────────
 * HAI LƯỢT QUÉT CHỒNG NHAU LÀ CHUYỆN CÓ THẬT, và tái hiện được bằng một đường người dùng đi
 * hằng ngày: mở quyển 300 tấm ⇒ effect `[dangMo, album?.id]` của `AlbumScreen` bắn lượt 1;
 * bấm «Quay lại» (`dongManAlbum` chỉ hạ `dangMo`, KHÔNG dừng lượt quét — lượt ấy sống trong
 * store, không trong component) rồi mở lại màn album hoặc mở quyển khác ⇒ effect bắn lượt 2.
 *
 * ĐO ĐƯỢC 30/08 bằng engine giả có van (lượt 1 sáu tấm, lượt 2 một tấm):
 *     sau khi lượt 2 xong : {"chay":false,"xong":2,"tong":0,"huy":false}
 *     lượt 1 còn chạy?     lời gọi đã bắn = 5/6
 *     NÚT DỪNG CÒN HIỆN?   MẤT
 *     bấm Huỷ ⇒ huy = false        ← `huyQuetMat()` cổng theo `quetMat.chay`, nay đã false
 * Tức: lượt về đích trước ghi `QUET_RONG` đè lên sổ, thanh tiến độ và NÚT DỪNG VỪA THÊM biến
 * mất, trong khi lượt kia vẫn nối đuôi bắn `/landmarks` — và người dùng KHÔNG còn cách nào
 * dừng nó (đúng cái bệnh mũi HUỶ-QUÉT vừa chữa, mặc một cái áo khác). Kèm theo là một trạng
 * thái vô nghĩa lọt ra màn hình: `xong:2` trên `tong:0`.
 *
 * CHỮA THEO HƯỚNG «LƯỢT MỚI THAY LƯỢT CŨ», không phải «cho hai lượt cùng sống»: quét tiếp
 * quyển người dùng vừa rời là đốt pin cho một kết quả không ai xem. Nên lượt mới CẮT lượt cũ
 * (abort bộ huỷ của nó) và nhận số hiệu mới; lượt cũ thấy mình hết là chủ thì im lặng ra về —
 * KHÔNG ghi sổ tiến độ, KHÔNG gọi `capNhatCanhMat` (lượt đang sống sẽ gọi).
 *
 * VÌ SAO KHÔNG DÙNG LẠI CỜ `huyQuet` CHO VIỆC NÀY: cờ ấy nghĩa là «người dùng bấm Huỷ», và
 * nhánh `catch` đọc nó để biết ĐỪNG ghi `mat[id] = null`. Một lượt bị lượt sau cắt cũng phải
 * đi qua đúng nhánh ấy (nếu không thì nó bôi đen vĩnh viễn tấm đang dở — bệnh HQ-4), nhưng nó
 * KHÔNG được hạ cờ «đang huỷ» của lượt đang sống. Hai câu hỏi khác nhau ⇒ hai dữ kiện.
 */
let luotQuet = 0;

/** Tiến độ RỖNG — dùng chung cho lúc huỷ xong và lúc quét xong, xem `doVaCanhMat`. */
const QUET_RONG: TienTrinhQuetMat = { chay: false, xong: 0, tong: 0, huy: false };

/**
 * XẾP MỘT BẢN CHỤP vào hàng đợi ghi — cửa DUY NHẤT nối vào `writeChain`.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO MỌI LƯỢT XẾP HÀNG ĐỀU PHẢI CHỤP QUYỂN, KHÔNG ĐƯỢC ĐỌC STORE LÚC ĐẾN LƯỢT (AUD-004)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản cũ xếp `ghiNgay(get)` — một hàm ĐỌC `get().album` lúc `.then` chạy, tức lúc writer trước
 * đã xong, có thể là vài trăm ms sau. `chotLuuNgay` được vá để chụp, nhưng nó chỉ chạy khi
 * timer CHƯA NỔ; khe còn lại là ca timer ĐÃ nổ mà writer trước còn bận:
 *
 *     sửa quyển A ⇒ timer nổ, `saveTimer=null`, xếp `ghiNgay` sau một writer đang chạy
 *     người dùng bấm ‹ rồi mở quyển B  ⇒ `chotLuuNgay` thấy `saveTimer===null` nên KHÔNG làm gì
 *     writer trước xong ⇒ `ghiNgay` đọc store, thấy B ⇒ ghi B lần nữa
 *     ⇒ cú sửa cuối của A KHÔNG BAO GIỜ ra đĩa, và không một dòng nào trên màn hình nói thế.
 *
 * Chụp tại lúc XẾP thì mọi lượt xếp hàng đều mang theo đúng quyển của mình. Bản chụp là một
 * `AlbumDoc` bất biến (mọi hàm ở `lib/album.ts` trả bản mới), nên «chụp» ở đây là giữ một tham
 * chiếu — không tốn một byte sao chép nào.
 */
function xepGhi(a: AlbumDoc): Promise<void> {
  // `.catch` để một lượt ghi hỏng KHÔNG khoá vĩnh viễn hàng đợi của mọi lượt sau (`ghiDoc` đã
  // tự nuốt lỗi đĩa; đây là lưới đỡ cho một lỗi lập trình sau này).
  writeChain = writeChain.then(() => ghiDoc(a)).catch(() => {});
  return writeChain;
}

function scheduleSave(get: () => AlbumState): void {
  const s = get();
  /* CHỐT SỐNG CÒN: chưa đọc mục lục xong thì không ghi. Cùng cái bẫy `daNap` của
     `buoiChupPersist.ts` — một lượt ghi lúc state còn rỗng là đè mục lục của cả studio. */
  if (!s.daNapDanhSach || !s.album) return;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  useAlbumStore.setState({ trangThaiLuu: canPersistSessions() ? 'cho' : 'khong-ghi-duoc' });
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    const a = get().album;
    if (a) void xepGhi(a);
  }, SAVE_DEBOUNCE_MS);
}

/**
 * CHỐT NGAY lượt debounce đang chờ (nếu có) — dùng ở mọi cửa RỜI quyển: về danh sách, đóng màn,
 * mở quyển khác, ẩn app, ⌘Q. Chụp quyển TẠI LÚC GỌI rồi ghi bản chụp ấy: người gọi có thể
 * `set({ album: null })` ngay dòng sau, và một lượt ghi đọc lại store sau `.then` sẽ thấy null.
 *
 * TRẢ VỀ CẢ HÀNG ĐỢI, không chỉ lượt vừa xếp (AUD-004): người gọi nào sắp ĐỌC ĐĨA — `moAlbum`,
 * `xoaAlbum` — phải `await` cái này trước, nếu không nó đọc trong lúc writer còn đang ghi và
 * nhận về bản CŨ. Cửa nào chỉ rời quyển mà không đọc lại (`dongAlbum`, `dongManAlbum`) thì gọi
 * đồng bộ như trước, không phải chờ đĩa mới đóng được màn hình.
 */
function chotLuuNgay(get: () => AlbumState): Promise<void> {
  if (saveTimer === null) return writeChain;
  window.clearTimeout(saveTimer);
  saveTimer = null;
  const a = get().album;
  if (!a) return writeChain;
  return xepGhi(a);
}

async function ghiDoc(a: AlbumDoc): Promise<void> {
  if (!canPersistSessions()) {
    useAlbumStore.setState({ trangThaiLuu: 'khong-ghi-duoc' });
    return;
  }
  /* CỜ TRẠNG THÁI LÀ CỦA QUYỂN ĐANG MỞ, không phải của hàng đợi (AUD-004). Một lượt ghi của
     quyển A về đích sau khi người dùng đã mở quyển B thì nó KHÔNG được vẽ «Đang lưu…/Đã lưu»
     lên dòng trạng thái của B — B có lịch sử lưu riêng. Việc ghi vẫn chạy đủ; chỉ cái nhãn là
     có chủ. */
  const cuaQuyenDangMo = (): boolean => useAlbumStore.getState().album?.id === a.id;
  if (cuaQuyenDangMo()) useAlbumStore.setState({ trangThaiLuu: 'dang-ghi' });
  /* `danhSach` = mục lục đã đọc thành công gần nhất. Nó là ĐƯỜNG PHỤC HỒI khi `index.json` đọc
     không được — xem `luuAlbum`. */
  const kq = await luuAlbum(a, useAlbumStore.getState().danhSach);
  if (kq !== 'ok') {
    /* HAI LỖI KHÁC NHAU, HAI CÂU KHÁC NHAU (AUD-003). Bản cũ bỏ hẳn kết quả ghi mục lục và trả
       «đã lưu» — quyển nằm trên đĩa mà không có dòng nào trong danh sách, người dùng mở lại app
       là không thấy nó đâu, trong khi màn hình vừa nói «Đã lưu». */
    if (cuaQuyenDangMo()) {
      useAlbumStore.setState({ trangThaiLuu: kq === 'loi-album' ? 'loi' : 'loi-chi-muc' });
    }
    /* GIỮ LẠI quyển ghi hỏng (R2-002) — kể cả khi nó KHÔNG còn là quyển đang mở: một lượt ghi
       của A về đích sau khi người dùng đã sang B thì bản sửa của A vẫn là bản chưa nằm trên đĩa,
       và cờ này là thứ duy nhất còn nhớ điều đó. */
    useAlbumStore.setState({ loiGhi: { id: a.id, ten: a.ten } });
    return;
  }
  // Ghi được rồi thì bỏ cờ của ĐÚNG quyển ấy — không đụng cờ của quyển khác đang chờ.
  if (useAlbumStore.getState().loiGhi?.id === a.id) useAlbumStore.setState({ loiGhi: null });
  // Mục lục vừa đổi (tên/số trang/thời điểm) — đọc lại để màn chọn album không nói dối.
  const muc = await docChiMuc();
  useAlbumStore.setState((s) => ({
    // Đọc lại hỏng thì GIỮ danh sách cũ: nó vừa được dùng làm nền để ghi, nên nó đúng.
    ...(muc.muc ? { danhSach: muc.muc } : {}),
    /* Một lượt sửa MỚI có thể đã xếp hàng trong lúc lượt này bay — đừng ghi đè «đang chờ» của
       nó bằng «đã ghi» của lượt cũ. */
    ...(s.album?.id === a.id && s.trangThaiLuu === 'dang-ghi'
      ? { trangThaiLuu: 'da-ghi' as const, luuLuc: Date.now() }
      : {}),
  }));
}

export const useAlbumStore = create<AlbumState>((set, get) => ({
  dangMo: false,
  trangThaiLuu: 'chua-co',
  loiGhi: null,
  luuLuc: null,
  danhSach: [],
  daNapDanhSach: false,
  album: null,
  trangIdx: 0,
  oDangChon: null,
  mat: {},
  quetMat: { ...QUET_RONG },
  khoAnh: {},
  canUndo: false,
  canRedo: false,

  moManAlbum() {
    set({ dangMo: true });
    if (!get().daNapDanhSach) void get().napDanhSach();
  },

  dongManAlbum() {
    // R2-002: còn bản chưa ghi được của quyển đang mở ⇒ KHÔNG rời (xem docstring `loiGhi`).
    if (get().loiGhi && get().loiGhi?.id === get().album?.id) return;
    /* Chốt một lượt ghi TRƯỚC khi rời màn: người dùng đóng album rồi tắt app trong vòng một giây
       là mất lượt debounce cuối. Rẻ và không có mặt trái. */
    void chotLuuNgay(get);
    set({ dangMo: false });
  },

  async napDanhSach() {
    const muc = await napChiMuc();
    set({ danhSach: muc, daNapDanhSach: true });
  },

  async moAlbum(id) {
    // R2-002: còn bản chưa ghi được của quyển đang mở ⇒ KHÔNG thay quyển (xem docstring `loiGhi`).
    if (get().loiGhi && get().loiGhi?.id === get().album?.id) return;
    /* SỐ HIỆU LƯỢT MỞ (AUD-004) — cùng một lẽ với `luotQuet` của lượt quét mặt: hai cú bấm mở
       hai quyển khác nhau là hai lời gọi đĩa cùng bay, và lời gọi VỀ SAU chưa chắc là lời gọi
       BẤM SAU (ổ ngoài ngủ ⇒ quyển A về sau quyển B). Lượt cũ thấy mình hết là chủ thì ra về
       im lặng: không `set` quyển, không toast «ảnh thiếu» của một quyển không ai mở. */
    luotMo += 1;
    const luot = luotMo;
    try {
      /* Quyển đang mở (nếu có) chốt lượt ghi cuối trước khi bị thay — đường bình thường đi qua
         `dongAlbum` rồi mới tới đây, nhưng một cửa thứ hai (gate, phím tắt mai sau) thì không.
         `await`: chốt xong mới ĐỌC. Bản cũ chỉ xếp hàng rồi đọc ngay — đọc song song với chính
         writer đang ghi quyển ấy, nên «sửa → ‹ → mở lại thật nhanh» nhận về bản CŨ, và lượt
         tự-lưu kế tiếp ghi bản cũ ấy đè lên cú sửa vừa rồi (AUD-004). */
      await chotLuuNgay(get);
      const a = await napAlbum(id);
      if (luot !== luotMo) return;
      if (!a) {
        useStore.getState().pushToast('warn', translate(getLang(), 'That album is no longer on disk.'));
        return;
      }
      undoStack = [];
      redoStack = [];
      /* ĐỒNG BỘ KHỔ TRANG ngay lúc mở: một bản app sau có thể đổi phép làm tròn cm→px, và một
         `doc.w/h` cũ lệch với `albumPx` hiện tại là lớp design bị `load_layer` từ chối giữa lô. */
      set({
        album: dongBoKhoTrang(a),
        trangIdx: 0,
        oDangChon: null,
        canUndo: false,
        canRedo: false,
        /* Vừa đọc từ đĩa = bản trên đĩa và bản trong RAM là một; «lưu lúc» là lần sửa cuối đã ghi. */
        trangThaiLuu: 'da-ghi',
        luuLuc: a.suaLuc,
      });
      const thieu = anhMatKhoiThuVien(a, useStore.getState().photos);
      if (thieu.length) {
        useStore.getState().pushToast(
          'warn',
          translate(
            getLang(),
            '{n} photos in this album are no longer in the library — those cells are empty.',
            { n: String(thieu.length) },
          ),
        );
      }
    } catch (e) {
      useStore.getState().pushToast('error', e instanceof Error ? e.message : String(e));
    }
  },

  thuLuuLai() {
    const a = get().album;
    if (!a) return;
    set({ trangThaiLuu: 'dang-ghi' });
    void xepGhi(a); // ghi được thì `ghiDoc` tự xoá `loiGhi`
  },

  boThayDoiChuaGhi() {
    /* Người dùng CHỦ ĐỘNG chấp nhận mất bản sửa. Chỉ hạ cờ; các cửa rời quyển sẽ đi qua được ở
       cú bấm kế tiếp — không tự rời thay họ, vì «bỏ thay đổi» và «đi đâu» là hai quyết định. */
    set({ loiGhi: null });
  },

  dongAlbum() {
    // R2-002: quyển đang mở còn bản chưa ghi được ⇒ KHÔNG rời. Màn album hiện dải hai lựa chọn.
    if (get().loiGhi && get().loiGhi?.id === get().album?.id) return;
    void chotLuuNgay(get);
    luotMo += 1;                 // huỷ mọi lượt `moAlbum` còn đang bay — xem `moAlbum`
    undoStack = [];
    redoStack = [];
    set({
      album: null,
      trangIdx: 0,
      oDangChon: null,
      canUndo: false,
      canRedo: false,
      trangThaiLuu: 'chua-co',
      luuLuc: null,
    });
  },

  datAlbum(a) {
    // R2-002: còn bản chưa ghi được của quyển đang mở ⇒ KHÔNG rời (xem docstring `loiGhi`).
    if (get().loiGhi && get().loiGhi?.id === get().album?.id) return;
    /* Quyển đang mở (nếu còn) chốt lượt ghi của nó trước — cùng lẽ với `moAlbum`. */
    void chotLuuNgay(get);
    luotMo += 1;                 // huỷ mọi lượt `moAlbum` còn đang bay — xem `moAlbum`
    undoStack = [];
    redoStack = [];
    set({ album: a, trangIdx: 0, oDangChon: null, canUndo: false, canRedo: false, trangThaiLuu: 'chua-co', luuLuc: null });
    /* Ghi NGAY, không debounce: quyển vừa dựng mà app tắt trong một giây là mất trọn công rải
       ảnh. Mọi sửa SAU đó mới đi đường debounce. */
    void xepGhi(a);
  },

  async xoaAlbum(id) {
    /* XOÁ PHẢI ĐI CHUNG HÀNG ĐỢI VỚI GHI (AUD-004). Bản cũ xoá thẳng, không ngó `writeChain`:
       một lượt tự-lưu của chính quyển ấy còn đang chờ sẽ chạy SAU lệnh xoá và dựng lại cả file
       lẫn dòng mục lục — quyển «đã xoá» hiện lại ở lần mở app sau. `chotLuuNgay` chốt lượt
       debounce đang chờ, `await` chờ hàng đợi cạn, rồi lệnh xoá tự nối vào cuối hàng đợi ấy. */
    await chotLuuNgay(get);
    const xong = writeChain.then(() => xoaAlbumTrenDia(id, useAlbumStore.getState().danhSach));
    writeChain = xong.catch(() => {});
    await xong;
    if (get().album?.id === id) luotMo += 1;   // quyển đang mở vừa bị xoá: chặn lượt mở đang bay
    const muc = await napChiMuc();
    set((s) => ({ danhSach: muc, ...(s.album?.id === id ? { album: null, trangIdx: 0 } : {}) }));
  },

  capNhat(fn) {
    const cu = get().album;
    if (!cu) return;
    const moi = fn(cu);
    if (moi === cu) return; // hàm thuần trả chính nó = «không có gì đổi», đừng đẩy một bước undo rỗng
    undoStack.push(cu);
    if (undoStack.length > UNDO_MAX) undoStack.shift();
    redoStack = [];
    set((s) => ({
      album: moi,
      canUndo: true,
      canRedo: false,
      // Xoá trang cuối trong khi đang đứng ở đó ⇒ kéo con trỏ về trang còn tồn tại.
      trangIdx: Math.min(s.trangIdx, Math.max(0, moi.trang.length - 1)),
    }));
    scheduleSave(get);
  },

  capNhatNet(fn, batDau) {
    const cu = get().album;
    if (!cu) return;
    const moi = fn(cu);
    if (moi === cu) return;
    if (batDau) {
      undoStack.push(cu);
      if (undoStack.length > UNDO_MAX) undoStack.shift();
      redoStack = [];
    }
    set({ album: moi, canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });
    scheduleSave(get);
  },

  undo() {
    const cu = undoStack.pop();
    const dang = get().album;
    if (!cu || !dang) return;
    redoStack.push(dang);
    set((s) => ({
      album: cu,
      canUndo: undoStack.length > 0,
      canRedo: true,
      trangIdx: Math.min(s.trangIdx, Math.max(0, cu.trang.length - 1)),
      oDangChon: null,
    }));
    scheduleSave(get);
  },

  redo() {
    const moi = redoStack.pop();
    const dang = get().album;
    if (!moi || !dang) return;
    undoStack.push(dang);
    set((s) => ({
      album: moi,
      canUndo: true,
      canRedo: redoStack.length > 0,
      trangIdx: Math.min(s.trangIdx, Math.max(0, moi.trang.length - 1)),
      oDangChon: null,
    }));
    scheduleSave(get);
  },

  chonTrang(i) {
    const a = get().album;
    if (!a) return;
    set({ trangIdx: Math.max(0, Math.min(a.trang.length - 1, i)), oDangChon: null });
  },

  chonO(v) {
    set({ oDangChon: v });
  },

  huyQuetMat() {
    /* KHÔNG có lượt nào đang chạy ⇒ ra về sạch. Dựng `huyQuet = true` ở đây là để lại một BIA
       MỘ: lượt quét kế tiếp sẽ đọc phải nó và chết ngay ở ảnh đầu. (`doVaCanhMat` có hạ cờ lúc
       mở màn, nhưng chỉ trên nhánh CÓ việc — nhánh «không có gì để đo» đi thẳng ra cửa.) */
    if (!get().quetMat.chay) return;
    huyQuet = true;
    boHuyQuet?.abort();
    set((s) => ({ quetMat: { ...s.quetMat, huy: true } }));
  },

  async doKhoAnh(photoIds) {
    const { photos } = useStore.getState();
    /* Đo lại khi CHƯA có số, hoặc khi số đã cũ hơn bản dựng hiện tại của ảnh (R2-003/R2-004).
       Không còn đường tắt qua `photo.meta`: `meta.width/height` là khổ FILE GỐC (`full_w/full_h`
       trong `retouch/pipeline.py`), tức đúng con số sai khi ảnh có crop. */
    const can = [...new Set(photoIds)].filter((id) => {
      const p = photos[id];
      if (!p || !p.path) return false;
      const co = get().khoAnh[id];
      return !co || co.rev !== p.renderRev;
    });
    for (const id of can) {
      const p = photos[id];
      if (!p) continue;
      const rev = p.renderRev;
      try {
        const r = await renderSize(p.path, toPlainParams(p.params));
        if (r.width > 0 && r.height > 0) {
          set((s) => ({ khoAnh: { ...s.khoAnh, [id]: { w: r.width, h: r.height, rev } } }));
        }
      } catch {
        /* Không đo được một tấm thì bỏ qua tấm ấy và đo tiếp: `object-fit` trong `AlbumCell` đã
           giữ cho nó không méo, chỉ là chưa pan/zoom theo đúng tỉ lệ thật được. */
      }
    }
  },

  async doVaCanhMat(photoIds) {
    const { photos } = useStore.getState();
    const canDo = [...new Set(photoIds)].filter((id) => {
      const p = photos[id];
      return !!p && !!p.path && get().mat[id] === undefined;
    });
    /* Khổ file thì ai thiếu mới hỏi — `photo.meta` chỉ có sau một lượt `/preview` của chính tấm
       ấy, mà đường dùng thường nhất của album (kéo từ dải phim) không đi qua đó. */
    const canKho = [...new Set(photoIds)].filter((id) => {
      const p = photos[id];
      if (!p || !p.path) return false;
      const co = get().khoAnh[id];
      return !co || co.rev !== p.renderRev; // cùng luật với `doKhoAnh` — xem docstring `khoAnh`
    });

    if (!canDo.length && !canKho.length) {
      capNhatCanhMat();
      return;
    }

    /* CẮT LƯỢT CŨ TRƯỚC KHI MỞ LƯỢT MỚI — xem khối «SỐ HIỆU LƯỢT QUÉT» ở đầu file. Đặt SAU
       nhánh «không có gì để đo» ở trên là cố ý: một lời gọi rỗng (mở lại quyển đã đo xong) thì
       không được phép giết một lượt đang chạy dở của quyển khác. */
    boHuyQuet?.abort();
    luotQuet += 1;
    const luot = luotQuet;
    /** Lượt này còn là CHỦ của sổ tiến độ không, hay đã bị một lượt sau thay? */
    const conLaChu = (): boolean => luotQuet === luot;

    huyQuet = false;
    boHuyQuet = new AbortController();
    const coHuy = boHuyQuet.signal;
    set({ quetMat: { chay: true, xong: 0, tong: canDo.length + canKho.length, huy: false } });
    /** Cộng một nấc tiến độ — CHỈ khi lượt này còn là chủ sổ, không cộng vào sổ của lượt sau. */
    const themMotNac = (): void => {
      if (conLaChu()) set((s) => ({ quetMat: { ...s.quetMat, xong: s.quetMat.xong + 1 } }));
    };

    const nhoKho = (id: string, w: number, h: number, rev: number): void =>
      set((s) => ({ khoAnh: { ...s.khoAnh, [id]: { w, h, rev } } }));

    // Khổ file trước: rẻ (chỉ đọc header) và `offsetCanhMat` cần nó để tính hộp ảnh.
    for (const id of canKho) {
      if (huyQuet || !conLaChu()) break;
      const p = photos[id];
      if (!p) continue;
      try {
        // CÓ params — cùng lẽ với `doKhoAnh`: khổ phải là khổ SAU chỉnh sửa (R2-004).
        const r = await renderSize(p.path, toPlainParams(p.params), undefined, coHuy);
        if (r.width > 0 && r.height > 0) nhoKho(id, r.width, r.height, p.renderRev);
      } catch {
        /* Cú BẤM HUỶ đi vào đây dưới lốt một lỗi (`fetch` bị abort thì ném) — thoát ngay, đừng
           cộng thêm một nấc tiến độ cho việc chưa hề làm xong. `!conLaChu()` là cùng ca ấy nhưng
           do một lượt SAU cắt (xem khối «SỐ HIỆU LƯỢT QUÉT»). */
        if (huyQuet || !conLaChu()) break;
        /* engine cũ / ảnh không đọc được — ô đó canh theo hộp ô, không nổ và không chặn 29 tấm kia */
      }
      themMotNac();
    }

    /* Dò mặt — NỐI ĐUÔI, đúng một lượt bay. Engine có ĐÚNG MỘT worker cho `/preview`/`/landmarks`
       (xem `usePreviewScheduler`), nên bắn song song chỉ xếp hàng ở phía engine mà lại đẩy chính
       khung hình người dùng đang chờ ra sau. Nối đuôi ở phía app thì huỷ được và đo được. */
    for (const id of canDo) {
      if (huyQuet || !conLaChu()) break;
      const p = photos[id];
      if (!p) continue;
      let hop: HopMat | null = null;
      try {
        const r = await landmarks(p.path, toPlainParams(p.params), KHO_DO_MAT, coHuy);
        hop = gopHopMat(
          (r.faces ?? [])
            .map((f) => {
              const b = f.bbox;
              if (!Array.isArray(b) || b.length < 2) return null;
              const [a0, a1] = b as [number, number][];
              if (!a0 || !a1) return null;
              return { x0: Math.min(a0[0], a1[0]), y0: Math.min(a0[1], a1[1]),
                       x1: Math.max(a0[0], a1[0]), y1: Math.max(a0[1], a1[1]) };
            })
            .filter((x): x is HopMat => x !== null),
        );
      } catch {
        /* HUỶ KHÔNG PHẢI «ẢNH NÀY KHÔNG CÓ MẶT» — và đây là chỗ dễ nhầm nhất của cả hàm.
           Nhánh dưới ghi `mat[id] = null`, mà `null` trong sổ này nghĩa là «ĐÃ ĐO, không có
           mặt» (xem khai báo `mat`). Bộ lọc `canDo` bỏ qua mọi khoá đã có mặt trong sổ, nên
           một tấm bị cắt giữa chừng mà ghi `null` là tấm ấy VĨNH VIỄN không được đo lại: bấm
           Huỷ một lần rồi bấm «Canh mặt» lại cũng vô ích, ô đó thôi bám mặt cho tới khi xoá cả
           quyển. Bỏ trống khoá là đúng: nó chỉ nghĩa «chưa đo», và chưa đo thì đo lại.
           `!conLaChu()` là CÙNG một ca: lượt này vừa bị một lượt sau cắt (abort), và cú abort ấy
           cũng ném vào đây — bôi đen tấm đang dở thì hỏng y hệt. */
        if (huyQuet || !conLaChu()) break;
        /* Không dò được thì coi như KHÔNG có mặt và ghi nhớ điều đó: nếu để trống khoá thì mỗi
           lần mở album lại đi dò lại một tấm đã biết là dò không được. */
        hop = null;
      }
      set((s) => ({ mat: { ...s.mat, [id]: hop } }));
      themMotNac();
    }

    /* TIẾN ĐỘ BIẾN MẤT SẠCH, không treo số cũ — cho CẢ hai đường ra.
       Bản cũ chỉ hạ `chay` và để `{xong:7, tong:240}` nằm lại trong state. Màn hình che được vì
       nó cổng theo `chay`, nhưng đó là che chứ không phải sạch: mọi thứ đọc `quetMat` sau đó
       (nhãn «7/240» của nút Dừng vừa thêm, một gate, một màn mai sau) đều thấy một lượt quét ma
       đã kết thúc từ đời nào. Rỗng ở đây thì không ai phải nhớ luật «chỉ tin số khi chay». */
    /* Dọn bộ huỷ CỦA CHÍNH LƯỢT NÀY, không dọn bừa: nếu một lượt thứ hai đã kịp bắt đầu (màn
       album có một effect tự bắn `doVaCanhMat` lúc mở quyển) thì `boHuyQuet` đang là của NÓ, và
       gán `null` ở đây là tước mất đường huỷ của một lượt đang chạy. So bằng chính `signal`. */
    /* LƯỢT CŨ RA VỀ IM LẶNG. Đã có một lượt sau thay chỗ ⇒ sổ tiến độ là của NÓ: ghi `QUET_RONG`
       ở đây là tự tay xoá thanh tiến độ và nút Dừng của một lượt đang chạy (tái hiện được, số đo
       ở khối «SỐ HIỆU LƯỢT QUÉT» đầu file). `capNhatCanhMat` cũng để lượt ấy gọi — nó sẽ gọi khi
       xong, với sổ mặt đầy đủ hơn. */
    if (!conLaChu()) return;
    if (boHuyQuet?.signal === coHuy) boHuyQuet = null;
    const daHuy = huyQuet;
    set({ quetMat: { ...QUET_RONG } });
    if (!daHuy) capNhatCanhMat();
  },
}));

/**
 * Áp `offsetCanhMat` cho MỌI trang bằng số đo vừa có — đúng MỘT bước undo cho cả quyển.
 *
 * Ở ngoài `create()` vì nó gọi ngược vào `capNhat`; để trong thân store là một vòng tham chiếu
 * `get()` bên trong chính hàm khởi tạo.
 */
function capNhatCanhMat(): void {
  const st = useAlbumStore.getState();
  const a = st.album;
  if (!a) return;
  const nguon: AnhVao[] = [];
  for (const t of a.trang) {
    for (const o of t.doc.tiles) {
      if (!o.photoId) continue;
      const kho = st.khoAnh[o.photoId];
      // Cùng luật với màn album: không rơi về `meta` (khổ file GỐC) — xem docstring `khoAnh`.
      nguon.push({ photoId: o.photoId, w: kho?.w ?? null, h: kho?.h ?? null });
    }
  }
  st.capNhat((cu) => {
    const trang = cu.trang.map((t) => ({
      ...t,
      doc: { ...t.doc, tiles: t.doc.tiles.map((x) => ({ ...x })) },
    }));
    for (const t of trang) canhMatCaTrang(t, nguon, st.mat);
    return { ...cu, trang, suaLuc: Date.now() };
  });
}

/* ================================================================================================
 * CHỐT LÚC RỜI APP
 * ============================================================================================== */

let daCam = false;

/** Gọi MỘT lần từ effect mount của `App` — cùng chỗ với `initBuoiChupPersistence`. */
export function initAlbumPersistence(): void {
  if (daCam) return;
  daCam = true;

  /* ⌘Q là cuộc đua thua nếu chỉ trông vào `visibilitychange` — xem `lib/flushOnClose.ts`. */
  registerFlushOnClose(async () => {
    chotLuuNgay(() => useAlbumStore.getState());
    await writeChain;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    chotLuuNgay(() => useAlbumStore.getState());
  });
}
