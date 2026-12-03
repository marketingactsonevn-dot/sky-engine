/**
 * Chọn ảnh bằng hộp thoại THẬT của hệ điều hành — trên cả hai bản dựng.
 *
 * Hai bản chạy trong hai môi trường khác nhau, và khác biệt duy nhất đáng kể là:
 *
 *   desktop (Tauri)   hộp thoại hệ thống trả thẳng ĐƯỜNG DẪN TUYỆT ĐỐI
 *   dev (trình duyệt) hộp thoại hệ thống chỉ trả NỘI DUNG; trình duyệt cố tình giấu đường dẫn
 *
 * Engine cần đường dẫn, vì lúc export nó đọc lại ảnh gốc để giữ đủ độ phân giải. Nên bản trình
 * duyệt gửi nội dung qua `POST /import`, engine ghi ra đĩa và trả đường dẫn. Từ đó hai bản chạy
 * chung một luồng.
 *
 * Bản trước bắt người dùng GÕ đường dẫn thư mục. Nó chạy được, nhưng bắt người ta làm việc của
 * máy — và nó rò rỉ chi tiết cài đặt ("engine đọc thư mục, không phải trình duyệt") ra tận giao
 * diện. Sự khác nhau giữa hai môi trường là việc của file này, không phải của người dùng.
 */
import { browseFolder, importPhoto } from './api';
import { isProjectFile, PROJECT_DOT_EXT } from './projectFile';

/**
 * Đuôi file cho hộp thoại hệ thống. PHẢI khớp `Handler.IMAGE_EXT` bên engine — và từ 30/08
 * (mũi F0) câu ấy KHÔNG còn chỉ là lời hứa: gate `check:raw:doikhop` đọc cả hai danh sách từ
 * mã nguồn và đỏ nếu lệch dù một đuôi.
 *
 * Chỉ liệt kê thứ engine THẬT SỰ mở được. Đây không phải khẩu hiệu — nó là lý do danh sách
 * này có ĐÚNG BỐN đuôi RAW chứ không phải bảy. 12/09 (mũi R3a) `rawpy` 0.27.1 / LibRaw 0.22.1
 * vào `engine/.venv` và `core._imread_raw` mở đường giải mã thật; bốn đuôi `cr3 arw nef cr2`
 * đã chạy qua một file MÁY ẢNH THẬT trên máy này, còn `raf dng orf` thì chưa — LibRaw khai là
 * đọc được, nhưng lời khai của thư viện không phải một lượt chạy. Chúng ở ngoài cho tới khi có
 * file thật. Cho người dùng chọn một định dạng rồi báo "không đọc được ảnh" tệ hơn không nhận nó.
 *
 * VÌ SAO PHẢI KHỚP, chứ không phải «nên khớp»: hai danh sách không phục vụ hai đường độc lập.
 * Chọn FILE thì lọc bằng danh sách NÀY; chọn THƯ MỤC thì `pickFolder` → `GET /browse` lọc bằng
 * danh sách BÊN ENGINE. Suốt nhiều bản cài engine giữ thêm bảy đuôi RAW «để về sau còn mở», nên
 * chọn một thư mục studio có `.CR3` là dải phim nạp đầy ô không mở được — trong khi hộp chọn
 * file ngay cạnh đó từ chối đúng những đuôi ấy. 30/08 engine đã thu về đúng chín đuôi này.
 *
 * RAW LÀ VẬT THỨ BA, KHÔNG PHẢI HAI: `core._RAW_ONLY` mới là nơi quyết định đuôi nào ĐƯỢC GIẢI
 * MÃ. Ba tập phải khớp; `check:raw:giaima` canh cả ba và giải mã thật một file mỗi đuôi.
 *
 * HEIC/HEIF CÓ ở đây: chúng đi qua Pillow + pillow-heif trong `core.imread`, không qua OpenCV.
 */
const EXTENSIONS = [
  'jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'bmp', 'heic', 'heif',
  'cr2', 'cr3', 'nef', 'arw',
];

/**
 * Đuôi LƯU-VÀ-PHỤC-VỤ: `/import` nhận (engine 07/08) nhưng KHÔNG BAO GIỜ được thành một tấm ảnh
 * trong filmstrip — SVG là đồ hoạ vector cho lớp design (logo), engine không `imread` nó như
 * ảnh. Vì thế danh sách này chỉ mở cửa `pickOnePath`/`canPickOnePath` (chọn MỘT file cho một
 * chỗ dùng cụ thể), tuyệt đối không được nhập vào `EXTENSIONS`: `uploadFrom` lọc lô kéo-thả
 * bằng `EXTENSIONS`, nhét svg vào đó là một «tấm ảnh» không mở nổi nằm trong dải phim.
 * Engine CŨ chưa nhận svg thì `/import` trả 400 — `pickOnePath` đã ném lỗi có tên file sẵn.
 */
const STORE_ONLY = ['svg'];

const ACCEPT = acceptAttr(EXTENSIONS);

/**
 * `'.JPG'` và `'jpg'` về cùng một dạng `'jpg'`.
 *
 * Hai nơi khai đuôi cho `pickOnePath` viết khác nhau — `ColorPanel` dùng `['cube']`, hộp thoại
 * Tauri cũng nhận dạng không chấm — nên so sánh chuỗi thô sẽ đúng ở một chỗ và sai ở chỗ kia.
 */
function normExt(ext: string): string {
  return ext.replace(/^\./, '').toLowerCase();
}

/** Đuôi → thuộc tính `accept` của `<input type="file">`. */
function acceptAttr(extensions: string[]): string {
  return extensions.map((e) => `.${normExt(e)}`).join(',');
}

/** Tên file có nằm trong bộ đuôi này không. Dùng cả cho lọc lô lẫn cho kiểm một file lẻ. */
function hasExt(name: string, extensions: string[]): boolean {
  const lower = name.toLowerCase();
  return extensions.some((e) => lower.endsWith(`.${normExt(e)}`));
}

/** Đang chạy trong vỏ Tauri hay trong tab trình duyệt. */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export interface PickProgress {
  /** Đã nạp xong bao nhiêu ảnh trên tổng số. Chỉ bắn ở bản trình duyệt, nơi phải truyền nội dung. */
  (done: number, total: number): void;
}

/**
 * Kết quả của MỘT lượt chọn/thả — hai họ file đi hai đường khác hẳn nhau:
 *
 *   `paths`     ẢNH, đã thành đường dẫn tuyệt đối trên máy engine → `addPhotos`.
 *   `projects`  file dự án `.retouchdesign` — GIỮ NGUYÊN dạng `File`, vì nó KHÔNG được đi qua
 *               `POST /import`: engine từ chối đuôi lạ bằng một câu lỗi về header, và kể cả
 *               nhận thì một đường dẫn trên đĩa engine cũng vô dụng — app cần NỘI DUNG JSON để
 *               dựng lại canvas (lib/projectFile.ts). App bóc từng File và tự mở.
 *
 * Trộn hai họ vào một mảng đường dẫn là file dự án hoặc bị `uploadFrom` lọc rơi IM LẶNG (chọn
 * xong không thấy gì xảy ra), hoặc thành một «tấm ảnh» không mở nổi trong filmstrip.
 */
export interface PickedBatch {
  paths: string[];
  projects: File[];
  /** File Photoshop (`.psd`/`.psb`) kéo-thả vào app — bản web là `File`, bản desktop là đường dẫn. */
  psds?: Array<File | string>;
  /**
   * Người dùng bấm Cancel ở hộp thoại — KHÁC «không tìm thấy ảnh» (RT-03). Bản cũ gộp hai ca vào
   * một nhánh im lặng, nên chọn thư mục buổi chụp chỉ có thư mục con là app trông như hỏng.
   */
  cancelled?: boolean;
  /** Số thư mục con đã gom ảnh từ đó (tầng ngoài không có ảnh) — để toast nói đúng chuyện vừa làm. */
  fromSubfolders?: number;
  /** Engine cắt lô ở trần 2000 file. */
  truncated?: boolean;
}

/** File Photoshop `.psd` / `.psb` (bỏ qua file ẩn `._*.psd` trên ổ exFAT). */
export function isPsdFile(nameOrPath: string): boolean {
  const base = baseNameOf(nameOrPath);
  return !base.startsWith('.') && /\.ps[db]$/i.test(base);
}

/** Trần tầng con khi phải tự gom — khớp `Handler.BROWSE_MAX_DEPTH` bên engine. */
const SUBFOLDER_DEPTH = 2;

/**
 * Liệt kê ảnh của một thư mục, tự gom thư mục con khi tầng ngoài trống.
 *
 * Tầng ngoài có ảnh → đúng hành vi cũ (người chọn «JPG/» không bị nạp luôn «RAW/» bên cạnh). Tầng
 * ngoài KHÔNG có ảnh nhưng có thư mục con → quét tiếp 2 tầng: đó chính là thư mục buổi chụp.
 */
async function listFolder(dir: string): Promise<PickedBatch> {
  const top = await browseFolder(dir);
  if (top.count > 0 || !(top.subdirs ?? 0)) {
    return { paths: top.photos.map((p) => p.path), projects: [], truncated: top.truncated };
  }
  const deep = await browseFolder(dir, SUBFOLDER_DEPTH);
  return {
    paths: deep.photos.map((p) => p.path),
    projects: [],
    fromSubfolders: deep.count > 0 ? top.subdirs : undefined,
    truncated: deep.truncated,
  };
}

/** Tách file dự án và file PSD khỏi lô — một chỗ, cả chọn file lẫn kéo-thả cùng dùng. */
function splitProjects(files: File[]): { projects: File[]; psds: File[]; rest: File[] } {
  const projects: File[] = [];
  const psds: File[] = [];
  const rest: File[] = [];
  for (const f of files) {
    if (isProjectFile(f.name)) projects.push(f);
    else if (isPsdFile(f.name)) psds.push(f);
    else rest.push(f);
  }
  return { projects, psds, rest };
}

/**
 * Mở hộp thoại chọn FILE và trả về ảnh đã nạp + file dự án đã chọn.
 *
 * Phải gọi TRỰC TIẾP trong trình xử lý click. Bản trình duyệt dựng `<input type="file">` rồi
 * `click()` nó, và trình duyệt chỉ cho mở hộp thoại khi còn trong cử chỉ của người dùng — đặt
 * sau một `await` là hộp thoại bị chặn im lặng.
 *
 * Bản desktop hộp thoại trả ĐƯỜNG DẪN chứ không trả `File`, mà chưa có plugin-fs để đọc nội
 * dung từ đường dẫn — nên bộ lọc desktop CHƯA bày đuôi `.retouchdesign`: một đuôi chọn được mà
 * mở không nổi là tệ hơn không bày (cùng luật `canPickOnePath`). Nối đường desktop khi cài fs.
 */
export async function pickFiles(onProgress?: PickProgress): Promise<PickedBatch> {
  if (isDesktop()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({
      multiple: true,
      filters: [{ name: 'Photos', extensions: EXTENSIONS }],
    });
    if (!picked) return { paths: [], projects: [], cancelled: true };
    return { paths: Array.isArray(picked) ? picked : [picked], projects: [] };
  }
  const { projects, rest } = splitProjects(
    await chooseWithInput({ multiple: true, accept: `${ACCEPT},${PROJECT_DOT_EXT}` }),
  );
  return { paths: await uploadFrom(rest, onProgress), projects };
}

/**
 * Mở hộp thoại chọn THƯ MỤC và trả về mọi ảnh trong đó — kèm mọi file dự án tìm thấy: nút
 * «Mở ảnh» trên header đi đường thư mục, nên đây cũng là một cửa mở lại `.retouchdesign`.
 *
 * Bản desktop chỉ lấy đường dẫn thư mục rồi để engine liệt kê — không đụng tới nội dung file,
 * nên chọn thư mục 400 ảnh cũng tức thì. Bản trình duyệt buộc phải truyền nội dung từng ảnh.
 */
export async function pickFolder(onProgress?: PickProgress): Promise<PickedBatch> {
  if (isDesktop()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const dir = await open({ directory: true, multiple: false });
    if (!dir) return { paths: [], projects: [], cancelled: true };
    return listFolder(dir as string);
  }
  const { projects, rest } = splitProjects(await chooseWithInput({ directory: true }));
  return { paths: await uploadFrom(rest, onProgress), projects };
}

/**
 * Chọn được MỘT file với bộ đuôi này trong môi trường đang chạy hay không.
 *
 * Câu trả lời phụ thuộc ĐUÔI, không chỉ phụ thuộc môi trường — nên nó là một hàm chứ không phải
 * một hằng số. Desktop mở được mọi thứ. Trình duyệt chỉ đi được với thứ `/import` chịu nhận —
 * ẢNH (`Handler.IMAGE_EXT` bên `service.py`) cộng các đuôi lưu-và-phục-vụ (`STORE_ONLY`, svg
 * cho logo từ 07/08); mọi đuôi khác `/import` từ chối bằng 400 "thiếu hoặc sai 'X-Filename'".
 *
 * Nghĩa là gửi một `.cube` qua đó KHÔNG làm hỏng file — nó chỉ trả về một câu lỗi nói về một
 * header HTTP, thứ chẳng nói được gì cho người đang tìm cái LUT của mình. Chặn ngay từ đây để
 * nút bị tắt kèm lý do đọc được, thay vì mở hộp thoại rồi báo lỗi sau khi người ta đã chọn xong.
 *
 * Người gọi dùng hàm này để quyết định BẬT/TẮT nút; `pickOnePath` cũng tự kiểm lại, vì một nút
 * bấm được mà đường đi không tồn tại là kiểu hỏng im lặng đã sinh ra chính lỗi này.
 */
export function canPickOnePath(extensions: string[]): boolean {
  if (isDesktop()) return true;
  return (
    extensions.length > 0 &&
    extensions.every((e) => {
      const ext = normExt(e);
      return EXTENSIONS.includes(ext) || STORE_ONLY.includes(ext);
    })
  );
}

/**
 * Chọn ĐÚNG MỘT file với bộ đuôi tuỳ ý — dùng cho LUT `.cube`, ảnh nền, và logo SVG.
 *
 * ẢNH và các đuôi lưu-và-phục-vụ (`STORE_ONLY` — svg) đi được ở CẢ HAI môi trường; LUT chỉ ở
 * desktop. Xem `canPickOnePath` để biết vì sao ranh giới nằm ở đuôi file chứ không ở môi trường.
 *
 * Bản trước trả `null` ngay khi không phải desktop, cho MỌI đuôi. Hệ quả đo được: chạy vite ở
 * localhost:5174, nút "Choose…" của Background Image bị tắt cứng — người dùng báo đúng nguyên
 * văn "có nút tải ảnh thay nền nhưng ko tải đc". Đường vòng cho ảnh đã có sẵn ngay trong file
 * này (`pickFiles` dùng nó), chỉ là `pickOnePath` không gọi tới.
 *
 * BA KẾT CỤC, và người gọi phải phân biệt được cả ba:
 *   trả `string`  chọn xong, đây là đường dẫn tuyệt đối trên máy engine.
 *   trả `null`    người dùng HUỶ, hoặc đuôi này không đi được ở đây. Im lặng, không phải lỗi.
 *   NÉM lỗi       hỏng thật: sai đuôi, engine không trả lời, file không đọc được.
 * Gộp huỷ vào một trong hai kết cục kia là cách chắc chắn để hoặc nuốt mất lỗi thật, hoặc nháy
 * một dòng đỏ mỗi lần người dùng đổi ý.
 *
 * `onProgress` chỉ bắn ở bản trình duyệt, nơi nội dung file phải đi qua dây — một ảnh nền 15 MB
 * mất vài giây. Bản desktop không truyền gì nên không bắn: một thanh "đang tải" cho một thao tác
 * tức thì là nói dối.
 */
export async function pickOnePath(
  name: string,
  extensions: string[],
  onProgress?: PickProgress,
): Promise<string | null> {
  if (isDesktop()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({ multiple: false, filters: [{ name, extensions }] });
    return typeof picked === 'string' ? picked : null;
  }

  if (!canPickOnePath(extensions)) return null;

  // KHÔNG được `await` gì trước lời gọi này — xem ghi chú ở `pickFiles`: hộp thoại chỉ mở được
  // khi còn nằm trong cử chỉ click, và nhánh desktop ở trên không chạy nên không có await nào.
  const [file] = await chooseWithInput({ accept: acceptAttr(extensions) });
  if (!file) return null;

  // `accept` chỉ là GỢI Ý lọc: mọi hộp thoại hệ thống đều có mục "All files" và người dùng chọn
  // được một `.psd`. Bắt ở đây thì lỗi nói đúng tên file và đúng thứ đang thiếu, thay vì để
  // `/import` trả về câu nói về header `X-Filename`.
  if (!hasExt(file.name, extensions)) {
    throw new Error(`${file.name} is not a ${name} file — expected ${acceptAttr(extensions)}`);
  }

  onProgress?.(0, 1);
  try {
    const r = await importPhoto(file);
    onProgress?.(1, 1);
    return r.path;
  } catch (cause) {
    // `importPhoto` gọi `fetch` trần chứ không qua lớp `request()` của `api.ts`, nên engine tắt
    // hiện ra ở đây thành `TypeError: Failed to fetch` — một câu không chỉ được về phía nào. Chỉ
    // `TypeError` mới là lỗi mạng theo spec của fetch; mọi lỗi khác đã là câu của `importPhoto`
    // ("Import X failed: …"), giữ nguyên vì nó mang nguyên văn lời engine nói.
    const text =
      cause instanceof TypeError
        ? 'Cannot reach the retouch engine. Is the service running?' // cùng khoá dịch với `ApiError` (R-05)
        : cause instanceof Error
          ? unwrapEngineError(cause.message)
          : String(cause);
    throw new Error(text, { cause });
  }
}

/**
 * Rút câu của engine ra khỏi lớp JSON mà `importPhoto` dán nguyên vào lời lỗi.
 *
 * `api.ts` dựng câu bằng `r.text()` thô, nên một ảnh nền quá khổ hiện ra nguyên văn
 * `Import bg.jpg failed: {"error": "file quá lớn (250 MB)"}` — câu trả lời đúng, bọc trong dấu
 * ngoặc nhọn mà người đọc không có việc gì phải nhìn. Hợp đồng `api.ts` đã khoá, nên chỗ gỡ lớp
 * bọc phải nằm ở đây. Không khớp thì trả lại nguyên văn: một lời lỗi lạ vẫn hơn một lời lỗi cụt.
 */
function unwrapEngineError(message: string): string {
  return message.replace(/\{\s*"error"\s*:\s*("(?:[^"\\]|\\.)*")\s*\}/, (whole, quoted: string) => {
    try {
      return JSON.parse(quoted) as string;
    } catch {
      return whole;
    }
  });
}

/** Dựng một `<input type="file">` tạm, mở hộp thoại, và chờ người dùng chọn xong. */
function chooseWithInput(opts: {
  multiple?: boolean;
  directory?: boolean;
  /** Bộ lọc riêng cho lượt chọn này. Thiếu thì nhận mọi đuôi ảnh engine mở được. */
  accept?: string;
}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = opts.accept ?? ACCEPT;
    if (opts.multiple) input.multiple = true;
    if (opts.directory) {
      input.multiple = true;
      // Không có trong kiểu chuẩn của TS nhưng mọi trình duyệt nền Chromium và Safari đều hiểu.
      (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
    }
    input.style.display = 'none';
    document.body.append(input);

    // Trình duyệt hiện đại bắn 'cancel' khi người dùng đóng hộp thoại tay trắng — chính xác,
    // không cần đoán. Chỉ khi KHÔNG có nó mới phải dùng tới mẹo blur/focus bên dưới, vốn có một
    // kiểu sai riêng: người dùng chuyển sang app khác rồi quay lại trong lúc hộp thoại đang mở
    // cũng sinh ra đúng cặp blur→focus đó, và lượt chọn bị huỷ oan.
    const hasCancelEvent = 'oncancel' in HTMLInputElement.prototype;

    // Cửa sổ phải MẤT focus trước đã. Hộp thoại hệ thống cướp focus khi mở và trả lại khi đóng,
    // nên "focus mà chưa từng blur" KHÔNG phải là hộp thoại vừa đóng — nó là một sự kiện focus
    // bất kỳ khác. Không có điều kiện này thì mọi lượt chọn bị huỷ ngay lập tức, và nút chọn ảnh
    // trông như hoàn toàn không hoạt động.
    let blurred = false;
    const onBlur = () => {
      blurred = true;
    };
    const onFocus = () => {
      if (!blurred || hasCancelEvent) return;
      // Chờ một nhịp: 'focus' quay về TRƯỚC 'change' trên vài trình duyệt.
      setTimeout(() => {
        if (document.body.contains(input) && !input.files?.length) done([]);
      }, 500);
    };

    const done = (files: File[]) => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(files);
    };

    input.addEventListener('change', () => done([...(input.files ?? [])]), { once: true });
    // Bấm Cancel KHÔNG bắn 'change'. Không có nhánh này thì Promise treo mãi mãi và nút chọn ảnh
    // chết hẳn cho tới khi tải lại trang. `cancel` chưa có ở mọi nơi, nên còn chốt chặn ở trên.
    input.addEventListener('cancel', () => done([]), { once: true });
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    input.click();
  });
}

/**
 * Nạp một lô `File` vừa thả — CHỈ bản web/dev còn đi lối này.
 *
 * Trình duyệt cố tình giấu đường dẫn, nên không có cách nào khác ngoài truyền nội dung. Bản cài
 * KHÔNG bao giờ tới đây nữa: từ 20/08 cú thả trên desktop về dưới dạng đường dẫn thật qua
 * `lib/dropRouter.ts` và đi tiếp bằng `droppedPaths` ngay dưới.
 */
export async function importDropped(files: File[], onProgress?: PickProgress): Promise<PickedBatch> {
  const { projects, psds, rest } = splitProjects(files);
  return {
    paths: await uploadFrom(rest, onProgress),
    projects,
    ...(psds.length ? { psds } : {}),
  };
}

/**
 * Nạp một lô ĐƯỜNG DẪN vừa thả (bản cài) — cùng hình dạng kết quả với `importDropped`.
 *
 * Đây là chỗ thu về khoản lãi của cả mũi: không một byte nào bị chép. Bản 19/08 đẩy từng tấm
 * 15 MB qua `POST /import` rồi mới có đường dẫn; ở đây đường dẫn ĐÃ LÀ thứ hệ điều hành đưa
 * sang, engine mở thẳng file gốc.
 *
 * File dự án `.retouchdesign` vẫn phải về dạng `File`, vì `parseProjectFile` cần NỘI DUNG JSON
 * chứ không cần một đường dẫn (xem doc của `PickedBatch`). Đọc bằng `read_text_file` — lệnh
 * Rust có sẵn, đã chặn trần 50 MB và trả lỗi thành câu đọc được; một file dự án hỏng chỉ mất
 * chính nó, cả lô ảnh còn lại vẫn vào.
 */
export async function droppedPaths(paths: string[]): Promise<PickedBatch> {
  // RT-04: `._IMG_0001.JPG` kéo từ ổ exFAT vào cũng là metadata, không phải ảnh — cùng luật với `/browse`.
  const visible = paths.filter((p) => !baseNameOf(p).startsWith('.'));
  const photos = visible.filter((p) => hasExt(baseNameOf(p), EXTENSIONS));
  const projectPaths = visible.filter((p) => isProjectFile(baseNameOf(p)));
  const psdPaths = visible.filter((p) => isPsdFile(baseNameOf(p)));
  /* THẢ THƯ MỤC (RT-03): đường dẫn không có đuôi ảnh/dự án/PSD có thể là một thư mục — Finder cho kéo
     cả thư mục «Lan&Nam» vào app, và bản cũ lọc nó rụng im lặng vì không có đuôi. Hỏi engine
     (`/browse` trả 404 «Không phải thư mục» cho file lạ → bỏ qua đúng như trước). Thả thư mục là
     ý muốn «nạp cả buổi chụp», nên gom luôn 2 tầng con. */
  let fromSubfolders = 0;
  let truncated = false;
  for (const p of visible) {
    const name = baseNameOf(p);
    // Không đoán theo «có dấu chấm»: thư mục «Shoot v1.2» hợp lệ — engine trả lời là thư mục hay không.
    if (hasExt(name, EXTENSIONS) || isProjectFile(name) || isPsdFile(name)) continue;
    try {
      const r = await browseFolder(p, SUBFOLDER_DEPTH);
      photos.push(...r.photos.map((x) => x.path));
      fromSubfolders += r.subdirs ?? 0;
      truncated ||= Boolean(r.truncated);
    } catch {
      /* không phải thư mục, hoặc engine chưa dậy — file lạ bị bỏ như trước, không chặn cả lô */
    }
  }
  const extra = {
    ...(fromSubfolders ? { fromSubfolders, truncated } : { truncated }),
    ...(psdPaths.length ? { psds: psdPaths } : {}),
  };
  if (!projectPaths.length) return { paths: photos, projects: [], ...extra };

  const { invoke } = await import(/* @vite-ignore */ '@tauri-apps/api/core');
  const projects: File[] = [];
  for (const p of projectPaths) {
    try {
      const text = await invoke<string>('read_text_file', { path: p });
      projects.push(new File([text], baseNameOf(p), { type: 'application/json' }));
    } catch {
      // Bỏ đúng file đó. Người gọi (App.tsx) đã có nhánh báo lỗi cho file dự án hỏng, nhưng ở
      // đây còn chưa parse được nên chưa có gì để nói ngoài "không đọc nổi" — im lặng bỏ qua
      // còn hơn dựng một File rỗng để tầng sau ném một câu lỗi về JSON sai.
    }
  }
  return { paths: photos, projects, ...extra };
}

/** Tên file cuối một đường dẫn — cắt cả `/` lẫn `\` để bản Windows sau này khỏi phải sửa lại. */
function baseNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Truyền nội dung lên engine, tuần tự, và trả về đường dẫn engine đã ghi. */
async function uploadFrom(files: File[], onProgress?: PickProgress): Promise<string[]> {
  const photos = files.filter((f) => hasExt(f.name, EXTENSIONS));
  if (photos.length === 0) return [];

  const paths: string[] = [];
  onProgress?.(0, photos.length);
  for (const [i, file] of photos.entries()) {
    // Tuần tự chứ không song song. Ảnh studio cỡ 15 MB; đẩy 40 ảnh cùng lúc là dựng 600 MB
    // trong bộ nhớ và cả hai tiến trình cùng nghẹt — trong khi đây là localhost, chạy nối
    // tiếp đã đủ nhanh.
    const r = await importPhoto(file);
    paths.push(r.path);
    onProgress?.(i + 1, photos.length);
  }
  return paths;
}
