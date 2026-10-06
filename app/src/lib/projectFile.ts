/**
 * FILE DỰ ÁN `.retouchdesign` — lưu một Blank Canvas đang làm dở ra MỘT file, mai mở làm tiếp.
 *
 * ==========================================================================================
 * ĐỊNH DẠNG: JSON MỘT FILE, TỰ ĐỦ
 * ==========================================================================================
 *   { version: 1, canvas: CanvasSpec, design: DesignDoc }
 *
 * `design` là ĐÚNG cái doc của `useDesignStore` — không phát minh schema thứ hai, vì hai schema
 * cho cùng một tấm thiết kế là hai chỗ phải sửa mỗi lần thêm loại layer, và chỗ bị quên sẽ là
 * chỗ mở file cũ ra thiếu layer. Chỉ MỘT phép biến đổi lúc lưu: mọi `src` của layer ảnh/logo
 * (objectURL sống theo phiên — tắt tab là chết) được nhúng thành dataURL. Không nhúng thì file
 * chép sang máy khác mở ra đủ chữ đủ hình mà MẤT SẠCH logo — đúng thứ dễ quên nhất, vì trên máy
 * vừa lưu thì objectURL còn sống và mọi thứ trông vẫn ổn.
 *
 * Mở lại đi đường NGƯỢC đúng một phép: dataURL → Blob → objectURL, rồi doc đi qua cửa
 * `migrateDoc` của store như mọi dữ liệu ngoài khác. Giữ dataURL làm src cũng vẽ được, nhưng
 * mỗi lần copy/paste doc là `structuredClone` chép lại cả megabyte chuỗi base64 — objectURL chỉ
 * là một cái tên.
 *
 * Bản TRÌNH DUYỆT: lưu = tải file xuống Downloads (trình duyệt không cho ghi đè file tại chỗ);
 * mở = chọn qua «Mở ảnh» hoặc kéo-thả (pick.ts nhận diện đuôi rồi đưa File về đây). Bản desktop
 * sau này muốn ghi thẳng ra đĩa thì thay MỖI `downloadProjectFile` — định dạng không đổi.
 */

import { giaiMaAnh } from '../components/design/nguonAnh';
import type { DesignDoc, DesignGroup, DesignLayer } from './design';
import { getLang, translate } from './i18n';
import type { CanvasBackground, CanvasSpec } from './types';

/** Câu lỗi theo ngôn ngữ giao diện lúc ném — nút Lưu đưa thẳng `message` vào toast. Khoá tiếng Anh, bản VI ở
 *  `i18n.retouch.ts` (khối LAYER-PRO); tên `tr` để `check:i18n` soát được khoá. */
const tr = (text: string, vars?: Record<string, string | number>): string => translate(getLang(), text, vars);

/** Đuôi file dự án. Chữ thường, so sánh không phân biệt hoa thường ở `isProjectFile`. */
export const PROJECT_EXTENSION = 'retouchdesign';
export const PROJECT_DOT_EXT = `.${PROJECT_EXTENSION}`;

/** File này có phải file dự án không — MỘT chỗ trả lời, pick.ts + Viewer + App cùng hỏi. */
export function isProjectFile(name: string): boolean {
  return name.toLowerCase().endsWith(PROJECT_DOT_EXT);
}

/** Hình dạng file trên đĩa. `version` để bản sau còn đường nâng cấp mà không đoán mò. */
interface ProjectFileV1 {
  version: 1;
  canvas: CanvasSpec;
  design: DesignDoc;
}

/* ================================================================================================
 * LƯU
 * ============================================================================================== */

/** Blob → dataURL. FileReader chứ không tự ghép base64 tay — mime giữ nguyên theo blob. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(blob);
  });
}

/**
 * Nhúng MỌI asset ảnh của doc thành dataURL — trả DOC MỚI, không đụng doc sống trong store
 * (đụng vào là mọi <img> đang vẽ đổi src giữa chừng).
 *
 * Layer nào nhúng KHÔNG được (src là asset:// desktop đã mất file, engine tắt…) thì NÉM lỗi kèm
 * tên layer thay vì lưu tiếp: một file «lưu thành công» mà mở ra thiếu logo là kiểu hỏng im lặng
 * tệ hơn một lời lỗi — người dùng chỉ phát hiện vào NGÀY MAI, khi phiên cũ đã không còn để lưu lại.
 *
 * «NHÚNG ĐƯỢC» = ĐỌC ĐƯỢC THÀNH ẢNH (R01, 24/09): `fetch` KHÔNG ném khi máy chủ trả 404, và `src` rỗng
 * của một layer mất nguồn fetch ra chính trang HTML của app (200) — bản trước nhúng nguyên trang ấy
 * thành `data:text/html` rồi báo «đã lưu». Nay mỗi ảnh phải qua ĐÚNG hai cửa của kho ảnh tầng vẽ:
 * `r.ok` rồi `giaiMaAnh` (giải mã bằng `<img>`, không soi nhãn MIME — ảnh `asset://` hợp lệ có thể mang
 * MIME rỗng). Áp cả cho `src` đã là `data:` (file cũ từng nhúng hỏng). Không lọt cửa ⇒ ném, không file.
 */
async function docAnhNhung(src: string): Promise<Blob> {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  try {
    await giaiMaAnh(url, src);
  } finally {
    URL.revokeObjectURL(url);
  }
  return ganMime(blob);
}

/** Ảnh ĐÃ giải mã được mà nhãn MIME rỗng/lạ: dán nhãn theo chữ ký byte để dataURL trong file tự mô tả
 *  (`data:application/octet-stream` chỉ mở được nhờ trình duyệt đoán hộ). Không nhận ra thì giữ nguyên. */
async function ganMime(blob: Blob): Promise<Blob> {
  if (blob.type.startsWith('image/')) return blob;
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const mime =
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      ? 'image/png'
      : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
        ? 'image/jpeg'
        : b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
          ? 'image/webp'
          : null;
  return mime ? new Blob([blob], { type: mime }) : blob;
}

async function embedAssets(doc: DesignDoc): Promise<DesignDoc> {
  const missing: string[] = [];
  const layers: DesignLayer[] = [];
  for (const layer of doc.layers) {
    if (layer.kind === 'image' || layer.kind === 'logo') {
      try {
        // fetch nuốt được cả blob:, data:, http(s):, asset: — đúng các dạng src mà tab Design sinh ra.
        const blob = await docAnhNhung(layer.src);
        layers.push(layer.src.startsWith('data:') ? layer : { ...layer, src: await blobToDataUrl(blob) });
      } catch {
        const ten = layer.name.trim() || layer.kind;
        if (!missing.includes(ten)) missing.push(ten);
      }
    } else {
      layers.push(layer);
    }
  }
  if (missing.length) {
    throw new Error(tr('Project not saved — could not read the image of: {layers}.', { layers: missing.join(', ') }));
  }
  // `...doc` giữ `groups` (và mọi field doc sau này) — cùng bài học migrateDoc đã ghi.
  return { ...doc, layers };
}

/** Đẩy một file JSON xuống máy người dùng — đường lưu duy nhất của bản trình duyệt. */
function downloadProjectFile(name: string, json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Revoke TRỄ một nhịp: revoke ngay trong cùng tick thì vài trình duyệt huỷ luôn cú tải.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Lưu canvas + doc thành một file `.retouchdesign` tự đủ. Trả về TÊN FILE để toast nói đúng
 * người dùng vừa nhận được gì.
 */
export async function saveProjectFile(spec: CanvasSpec, doc: DesignDoc): Promise<string> {
  const payload: ProjectFileV1 = {
    version: 1,
    canvas: spec,
    design: await embedAssets(doc),
  };
  const name = `design-${spec.w}x${spec.h}${PROJECT_DOT_EXT}`;
  downloadProjectFile(name, JSON.stringify(payload));
  return name;
}

/* ================================================================================================
 * MỞ
 * ============================================================================================== */

/** dataURL → objectURL. Ai tạo thì phía dùng phải revoke — cùng khế ước objectURL của cả app. */
async function dataUrlToObjectUrl(dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  return URL.createObjectURL(blob);
}

const LAYER_KINDS = new Set(['text', 'image', 'logo', 'shape', 'emoji', 'paint']);

/** Nền không đọc được thì về trắng — mất MÀU nền còn sửa lại được một cú bấm, mất cả file thì không. */
function readBackground(raw: unknown): CanvasBackground {
  if (raw && typeof raw === 'object') {
    const b = raw as { type?: unknown; color?: unknown };
    if (b.type === 'transparent') return { type: 'transparent' };
    if (b.type === 'color' && typeof b.color === 'string') return { type: 'color', color: b.color };
  }
  return { type: 'white' };
}

/**
 * Đọc + kiểm một file dự án. File là JSON do NGƯỜI KHÁC (phiên khác, máy khác, tay ai đó sửa)
 * sinh ra, nên mọi field đều bị nghi cho tới khi kiểm xong:
 *   · khổ canvas sai/thiếu → NÉM (không có khổ thì không có gì để dựng);
 *   · nền hỏng → rơi về trắng (xem readBackground);
 *   · layer không ra hình dạng layer → BỎ QUA layer đó, các layer lành vẫn vào — một mục rác
 *     không được quyền kéo cả tấm thiết kế xuống theo. Phần field-thiếu-đời-cũ đã có
 *     `migrateDoc` ở cửa store lo, đây không lặp lại việc đó.
 *
 * Lời lỗi nói bằng tiếng người («not a Retouch design project file»), không phải lời JSON.parse —
 * người vừa chọn nhầm file cần biết mình chọn nhầm, không cần biết token nào lỗi ở cột mấy.
 */
export async function parseProjectFile(file: File): Promise<{ spec: CanvasSpec; doc: DesignDoc }> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error(`${file.name} is not a Retouch design project file.`);
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error(`${file.name} is not a Retouch design project file.`);
  }
  const data = raw as { version?: unknown; canvas?: unknown; design?: unknown };
  if (data.version !== 1) {
    // File của bản APP MỚI HƠN mở trên bản cũ: nói thẳng, đừng dựng ra một canvas sai một nửa.
    throw new Error(`${file.name} was saved by a newer version of this app.`);
  }

  const canvas = (data.canvas ?? {}) as { w?: unknown; h?: unknown; background?: unknown };
  const w = typeof canvas.w === 'number' && Number.isFinite(canvas.w) ? Math.round(canvas.w) : 0;
  const h = typeof canvas.h === 'number' && Number.isFinite(canvas.h) ? Math.round(canvas.h) : 0;
  if (w <= 0 || h <= 0) {
    throw new Error(`${file.name} has no canvas size — the file is damaged.`);
  }
  const spec: CanvasSpec = { w, h, background: readBackground(canvas.background) };

  const design = (data.design ?? {}) as { layers?: unknown; groups?: unknown };
  const rows = Array.isArray(design.layers) ? design.layers : [];
  const layers: DesignLayer[] = [];
  /* ẢNH NHÚNG HỎNG KHÔNG ĐƯỢC MỞ RA NHƯ «THÀNH CÔNG» (B-T1, 25/09). Lượt LƯU đã có cửa «đọc được thành ảnh»
     (`docAnhNhung`, R01) nhưng lượt MỞ thì chưa: một `data:image/png;base64,…` mang byte không phải ảnh (file sửa
     tay, truyền hỏng, bản cũ từng nhúng trang HTML) đi thẳng thành objectURL → `giuAnhCuaDoc` ghi nó vào
     `imported/` (engine không giải mã `/import`) → canvas mở ra, toast im, và lớp ấy chỉ lộ ra là hỏng ở lượt XUẤT
     hôm sau. Nay mỗi ảnh nhúng phải qua ĐÚNG cửa giải mã của tầng vẽ (`giaiMaAnh`); lớp nào không qua ⇒ KHÔNG mở
     gì, câu lỗi nêu tên lớp — cùng luật «không có tài liệu nửa sống» của cửa mở dự án bên `App.tsx`. File trên đĩa
     không bị đụng. */
  const hong: string[] = [];
  const daTao: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const l = row as DesignLayer;
    if (typeof l.id !== 'string' || !LAYER_KINDS.has(l.kind)) continue;
    if (l.kind === 'image' || l.kind === 'logo') {
      if (typeof l.src !== 'string') continue; // layer ảnh không có ảnh — không có gì để vẽ
      // Chỉ đổi dataURL đã nhúng; src dạng khác (http của file ai đó tự chế) giữ nguyên mà thử.
      if (!l.src.startsWith('data:')) {
        layers.push(l);
        continue;
      }
      const ten = (typeof l.name === 'string' && l.name.trim()) || l.kind;
      try {
        const url = await dataUrlToObjectUrl(l.src);
        daTao.push(url);
        await giaiMaAnh(url, ten);
        layers.push({ ...l, src: url });
      } catch {
        if (!hong.includes(ten)) hong.push(ten);
      }
    } else {
      layers.push(l);
    }
  }
  if (hong.length) {
    for (const url of daTao) URL.revokeObjectURL(url);
    throw new Error(
      tr('{file} was not opened — the embedded image of {layers} is damaged or is not an image.', {
        file: file.name,
        layers: hong.join(', '),
      }),
    );
  }

  // Groups cùng lệ với layer: mục không ra hình dạng nhóm thì BỎ RIÊNG NÓ (layer mang groupId
  // mồ côi chỉ mất nhóm, không mất layer) — migrateDoc không soi groups nên đây là chốt duy nhất.
  const groups = Array.isArray(design.groups)
    ? design.groups.filter(
        (g): g is DesignGroup =>
          !!g &&
          typeof g === 'object' &&
          typeof (g as DesignGroup).id === 'string' &&
          typeof (g as DesignGroup).name === 'string',
      )
    : undefined;
  return { spec, doc: groups ? { layers, groups } : { layers } };
}
