/**
 * PROGRESS PARSER for `sd-cli`.
 *
 * ⛔ HAI CÁI BẪY BIẾT TRƯỚC, cả hai đều KHÔNG làm mã chạy sai — chúng chỉ làm GIAO DIỆN NÓI DỐI.
 * Đó là loại lỗi bộ kiểm thường không bắt được, nên bộ đọc này tách hẳn ra thành một hàm THUẦN
 * để `check:sdcpp:tiendo` soi được từng nhịp một.
 *
 * ── BẪY 1 · ký tự `\r` ────────────────────────────────────────────────────────────────────────
 * Engine in tiến độ ra **stdout** (không phải stderr) và kết mỗi lần in bằng **`\r`**, chỉ bước
 * CUỐI mới có `\n`:
 *     src/core/util.cpp:526-533 — printf("\r%s %i/%i - %s\033[K%s", …); fflush(stdout);
 *                                 const char* lf = (step == steps ? "\n" : "");
 * ⇒ App đọc theo **readline** sẽ ngồi chờ tới khi ảnh xong mới thấy gì: thanh tiến độ ĐỨNG IM
 * suốt lượt rồi NHẢY PHẮT lên 100 %. Phải đọc theo **khối byte** và tự tách bằng `\r`.
 *
 * Dạng chữ: `|=====>     | 7/20 - 1.23s/it`. Khi nhanh hơn 1 giây/bước engine **tự đổi đơn vị**
 * sang `it/s` (`src/core/util.cpp:544-549`) ⇒ mẫu dò phải nhận **cả hai**.
 *
 * ── BẪY 2 · khoảng lặng đầu ───────────────────────────────────────────────────────────────────
 * Bước 0 **không in gì** (`if (step == 0) { return; }` trong cùng hàm), mà trước bước 1 engine
 * phải nạp ~7 GB trọng số từ đĩa. Vẽ thanh CHỈ theo số bước là suốt lúc nạp Đại ca thấy một màn
 * hình chết. ⇒ «đang nạp model» phải là một **TRẠNG THÁI RIÊNG**, không phải 0 %.
 *
 * ── LUẬT §N-ter-3 (đã trả giá một lần) ────────────────────────────────────────────────────────
 * «Phần trăm của pha hiện tại là một lời nói dối có hình dạng của sự thật» — thanh từng chạm
 * 100 % khi lượt render mới đi được 82 % thời gian. Luật ở lại, áp thẳng vào đây:
 *   · thanh phải **ĐƠN ĐIỆU** (không bao giờ tụt);
 *   · thanh **KHÔNG BAO GIỜ chạm 100 %** trước sự kiện xong THẬT — nên `phanTram` bị chặn ở 99
 *     cho tới khi ai đó gọi `xong()`;
 *   · đoạn engine câm thì thanh **BẤT ĐỊNH**, đừng bịa phần trăm.
 */

/** Đơn vị tốc độ engine tự đổi qua lại — bộ đọc phải nhận cả hai (util.cpp:544-549). */
export type DonViTocDo = 's/it' | 'it/s';

export type TrangThaiTienDo =
  /** Engine đã spawn nhưng CHƯA in dòng nào: đang nạp ~7 GB. Thanh BẤT ĐỊNH, không phải 0 %. */
  | { readonly pha: 'nap-model' }
  /** Đã có ít nhất một dòng tiến độ thật. `phanTram` chặn ở 99 — xem luật §N-ter-3 trên. */
  | {
      readonly pha: 'dang-chay';
      readonly buoc: number;
      readonly tong: number;
      readonly phanTram: number;
      readonly tocDo: number;
      readonly donVi: DonViTocDo;
    }
  /** Sự kiện xong THẬT (tiến trình thoát 0 + có file ra). Chỉ đây mới được 100 %. */
  | { readonly pha: 'xong'; readonly phanTram: 100 };

/**
 * The progress-line pattern. Deliberately NOT anchored at line start: the engine prints the bar
 * `|====>   |` in front and an ANSI escape `\033[K` after it.
 */
const MAU = /(\d+)\/(\d+) - ([\d.]+)(s\/it|it\/s)/;

/** Trần của thanh khi chưa có sự kiện xong thật — 99, không phải 100. Luật §N-ter-3. */
export const TRAN_KHI_CHUA_XONG = 99;

/**
 * Bộ đọc có trạng thái. Nuôi bằng khối byte (chuỗi) đúng như chúng về từ stdout — KHÔNG cắt sẵn
 * theo dòng ở chỗ gọi, vì cắt theo dòng là chính cái bẫy này.
 */
export class BoDocTienDo {
  /** Phần đuôi chưa gặp dấu tách — giữ lại để ghép với khối sau. */
  private duoi = '';
  /** Bước cao nhất đã thấy. Giữ để ép thanh ĐƠN ĐIỆU: engine in lại một bước cũ thì mặc kệ. */
  private buocCaoNhat = 0;
  private daXong = false;
  private trangThai: TrangThaiTienDo = { pha: 'nap-model' };

  /** Trạng thái hiện thời — dùng cho lúc mới mở panel, trước khi có khối nào. */
  hienTai(): TrangThaiTienDo {
    return this.trangThai;
  }

  /**
   * Nuôi một khối byte từ stdout. Trả về DANH SÁCH trạng thái mới sinh ra trong khối này (một
   * khối có thể chứa nhiều nhịp `\r`), để chỗ gọi vẽ đủ mọi nhịp chứ không chỉ nhịp cuối.
   */
  nap(khoi: string): TrangThaiTienDo[] {
    const ra: TrangThaiTienDo[] = [];
    // Tách bằng CẢ `\r` LẪN `\n`: engine dùng `\r` cho mọi bước và `\n` cho bước cuối, còn các
    // dòng log khác của nó thì xuống dòng bình thường.
    const manh = (this.duoi + khoi).split(/[\r\n]/);
    // Mảnh cuối có thể là một dòng in DỞ (engine chưa fflush hết) — giữ lại, đừng đoán.
    this.duoi = manh.pop() ?? '';
    for (const m of manh) {
      const tt = this.mot(m);
      if (tt) ra.push(tt);
    }
    // ⚠️ VÀ PHẢI ĐỌC CẢ PHẦN ĐUÔI CHƯA CÓ DẤU TÁCH. Engine in `\r` **ĐẦU** mỗi lần
    // (`printf("\r%s %i/%i …")`), nên nhịp của bước N chỉ được «đóng» bởi `\r` của bước N+1.
    // Chỉ đọc phần đã có dấu tách là bộ đọc LÚC NÀO CŨNG CHẬM MỘT BƯỚC — và nhịp cuối cùng
    // trước một khoảng lặng dài (đúng lúc Đại ca nhìn nhất) thì KHÔNG BAO GIỜ hiện.
    // Đuôi vẫn được giữ nguyên trong `this.duoi`; lần nạp sau nó được đọc lại, và luật ĐƠN ĐIỆU
    // ở `mot()` tự nuốt bản trùng — không cần cờ «đã phát rồi» nào cả.
    const duoiTT = this.mot(this.duoi);
    if (duoiTT) ra.push(duoiTT);
    return ra;
  }

  /**
   * Đóng lượt bằng SỰ KIỆN XONG THẬT (tiến trình thoát 0 + file ảnh đã nằm trên đĩa). Đây là chỗ
   * DUY NHẤT thanh được chạm 100 %. Không suy ra từ «buoc === tong»: engine in `20/20` xong vẫn
   * còn giải mã VAE và ghi file, và người sau sẽ hỏi vì sao thanh đầy mà app còn quay.
   */
  xong(): TrangThaiTienDo {
    this.daXong = true;
    this.trangThai = { pha: 'xong', phanTram: 100 };
    return this.trangThai;
  }

  private mot(dong: string): TrangThaiTienDo | null {
    if (this.daXong) return null;
    const khop = MAU.exec(dong);
    if (!khop) return null;
    const buoc = Number(khop[1]);
    const tong = Number(khop[2]);
    // `tong` là mẫu số — 0 thì phép chia ra Infinity/NaN và thanh nhảy loạn. Bỏ nhịp, không đoán.
    if (!Number.isFinite(buoc) || !Number.isFinite(tong) || tong <= 0) return null;
    // ĐƠN ĐIỆU: engine in lại một bước đã qua (hoặc hai luồng chồng nhau) thì giữ nguyên thanh.
    if (buoc <= this.buocCaoNhat) return null;
    this.buocCaoNhat = buoc;
    const tho = Math.round((buoc / tong) * 100);
    this.trangThai = {
      pha: 'dang-chay',
      buoc,
      tong,
      // Chặn ở 99 kể cả khi buoc === tong — sự kiện xong thật mới được mở khoá 100 %.
      phanTram: Math.min(tho, TRAN_KHI_CHUA_XONG),
      tocDo: Number(khop[3]),
      donVi: khop[4] as DonViTocDo,
    };
    return this.trangThai;
  }
}
