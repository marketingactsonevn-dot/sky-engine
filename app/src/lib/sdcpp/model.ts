/**
 * DANH SÁCH TRẮNG MODEL của tab Sinh ảnh (sd.cpp) — bản để GIAO DIỆN bày (tên, dung lượng, tổng
 * byte, kho mặc định). Bảng TẢI THẬT là `TRONG_SO` ở `src-tauri/src/sdcpp.rs`: Rust tự tải qua
 * máy tải chung `kho_model::tai`, không nhận tên/URL từ webview. Gate `check:sdcpp:day` ghim hai
 * bảng khớp nhau từng tên · byte · SHA-256 · URL; `check:sdcpp:model` canh giấy phép.
 *
 * ── VÌ SAO CÓ DANH SÁCH TRẮNG CỨNG TRONG MÃ, KHÔNG CÓ Ô «CHỌN FILE MODEL» TỰ DO ───────────────
 * (a) LÝ DO CỨNG — GIẤY PHÉP. Ảnh cưới là ảnh khách trả tiền. Trọng số phi thương mại là dùng
 *     sai luật dù kỹ thuật có tốt. Cái bẫy rất cụ thể: tài liệu của sd.cpp **CÓ SẴN câu lệnh
 *     mẫu** cho `FLUX.1-Kontext-dev` ở `docs/kontext.md`, mà bản v1.1 của giấy phép ấy đã xoá câu
 *     cho phép dùng ảnh ra để kiếm tiền và loại trừ cả tiền **gián tiếp**. Ai tiện tay chép mẫu
 *     ấy là app dính.
 * (b) LÝ DO THẬN TRỌNG — Metal của sd.cpp còn phiếu lỗi ĐÚNG-SAI đang mở (#1847: một model nén
 *     Q8 ra ảnh trắng). Phiếu ấy là về **HiDream-O1-image**, KHÔNG phải họ FLUX — nó **không**
 *     là bằng chứng klein-4B sẽ hỏng. Nhưng nó là bằng chứng rằng Metal có lỗi đúng-sai **theo
 *     cặp (model, mức nén)**, nên mỗi cặp phải được tự nghiệm thu trên chính máy này trước khi
 *     vào danh sách. Đừng để người sau đọc thành «klein-4B đã bị bắt lỗi».
 *
 *     ✅ ĐÃ NGHIỆM THU 06:22 ngày 31/08 trên chính máy này. Cặp (FLUX.2-klein-4B, Q8_0) chạy
 *     Metal ra **ảnh có nội dung đúng đề bài**, không phải ảnh trắng: 256×256, 4 bước, seed 42,
 *     `-p "a red apple on a white table"`, xong trong **5,86 s**. Vậy phiếu #1847 KHÔNG chạm cặp
 *     này. Ghi ngày và số đo ở đây vì câu «đã tự nghiệm thu» mà không có số là câu không kiểm
 *     lại được — và cả file này tồn tại để chống đúng loại câu ấy.
 */

/** Một mục trong danh sách trắng: một CẶP (model, mức nén) đã tự nghiệm thu. */
export interface MucModel {
  readonly khoHF: string;
  /** Tên file khi HẠ CÁNH xuống kho — có thể KHÁC tên trên HF (xem `duongHF`). */
  readonly ten: string;
  /**
   * Đường của file TRONG kho HF. Tách khỏi `ten` vì file VAE hạ cánh dưới một tên khác; gộp hai
   * thứ này làm một là cách chắc chắn nhất để ai đó tải nhầm file 7,75 GB cùng tên ở thư mục kia.
   */
  readonly duongHF: string;
  /**
   * Số byte THẬT, đo bằng `content-length` của chính đường tải (06:19 ngày 31/08).
   *
   * ⛔ BA CON SỐ Ở ĐÂY TRƯỚC ĐÂY SAI. Bản A2 ghi 4_616_000_000 cho file Q8 vì lấy con số «4,30 GB»
   * trong tài liệu rồi nhân theo **GiB**, trong khi HF đếm theo **GB thập phân** — lệch 315 MB.
   * Sai kiểu này không lộ ra lúc đọc mã: nó lộ ra ở cuối một lượt tải 4 GB, dưới dạng «thiếu byte,
   * tải lại từ đầu». Nay mỗi con số là content-length đo thật, và có sha256 canh phía sau.
   */
  readonly byte: number;
  /** sha256 của file, lấy từ `https://huggingface.co/api/models/<kho>/tree/main?recursive=1`. */
  readonly sha256: string;
  /** Chỉ Apache-2.0 mới được vào đây. Trường này tồn tại để gate soi được, không phải để trang trí. */
  readonly giayPhep: 'apache-2.0';
}

/**
 * Bộ ba file của FLUX.2-klein-4B — 4,30 + 2,50 + 0,17 = **6,97 GB**, cả ba Apache-2.0 (đo lại
 * 30/08 bằng `curl -s "https://huggingface.co/api/models/<kho>/tree/main?recursive=1"`).
 *
 * ⚠️ FILE VAE PHẢI ĐỔI TÊN KHI HẠ CÁNH. Câu lệnh của upstream (`docs/flux2.md`) dùng
 * `--vae flux2_ae.safetensors`, nhưng HF **không có file nào tên thế**: kho ship nó ở đường
 * `vae/diffusion_pytorch_model.safetensors`. Tên đích là hằng ở đây, KHÔNG phải một chuỗi gõ tay
 * ở hai chỗ. Và cẩn thận: cùng kho còn có `transformer/diffusion_pytorch_model.safetensors`
 * **7,75 GB** — lấy nhầm cái đó là tải thừa 7,75 GB.
 */
export const DANH_SACH_TRANG: readonly MucModel[] = [
  {
    khoHF: 'leejet/FLUX.2-klein-4B-GGUF',
    ten: 'flux-2-klein-4b-Q8_0.gguf',
    duongHF: 'flux-2-klein-4b-Q8_0.gguf',
    byte: 4_300_629_440,
    sha256: '0bba6951258ec8f92d51114a8fa13e66828297bfff58a738f52729b3ef66fa28',
    giayPhep: 'apache-2.0',
  },
  {
    khoHF: 'unsloth/Qwen3-4B-Instruct-2507-GGUF',
    ten: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    duongHF: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    byte: 2_497_281_120,
    sha256: '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
    giayPhep: 'apache-2.0',
  },
  {
    khoHF: 'black-forest-labs/FLUX.2-klein-4B',
    ten: 'flux2_ae.safetensors',
    duongHF: 'vae/diffusion_pytorch_model.safetensors',
    byte: 168_120_878,
    sha256: 'ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04',
    giayPhep: 'apache-2.0',
  },
];

/**
 * Tổng byte phải tải — **6 966 031 438 B ≈ 6,97 GB**. Là hàm, không phải hằng gõ tay: một hằng
 * gõ tay sẽ lệch âm thầm ngay lần đầu ai đó thêm/bớt một dòng trong danh sách trắng, và màn hình
 * sẽ hứa với Đại ca một con số không còn đúng.
 */
export function tongByte(ds: readonly MucModel[] = DANH_SACH_TRANG): number {
  return ds.reduce((t, m) => t + m.byte, 0);
}

/** Kho model dùng chung của cả máy. `/Users/Shared` là quy ước RIÊNG của macOS. */
export const KHO_CHUNG = '/Users/Shared/AI_LIBRARY/SKY_Engine/SDCPP';
