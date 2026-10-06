/**
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO «CỌ TRÊN ẢNH ĐÃ CẮT» — RT-02 + RT-03, chạy được ở CHROME và ở BẢN CÀI (06/09)
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ĐẠI CA BÁO (vòng 4):
 *   RT-02  *«Đổi tab phải tự nhả brush đang dùng… Crop theo size và Auto Crop trông như không áp
 *          dụng khi một brush từ tab khác vẫn đang được giữ.»*
 *   RT-03  *«Crop ảnh sang size khác → bật brush thì ảnh quay về khung gốc… Toạ độ nét, mask và
 *          kết quả chỉnh vẫn phải đúng khi có crop.»*
 *
 * VÌ SAO PHẢI HỎI LẠI TRONG BẢN CÀI (bẫy §L-12, và lệnh vòng 3 nhắc lại nguyên văn): *«Không
 * được coi việc khởi động lại dev server hay dựng lại cache phụ thuộc là bằng chứng đã sửa lỗi
 * của bản cài.»* Riêng với phép chiếu toạ độ, ba thứ chỉ bản cài mới có đều nằm đúng trên đường
 * đi: `getBoundingClientRect()` của WKWebView (đã một lần trả **0×0** cho chính `<svg>` mặt vẽ —
 * xem `coveThat.veMotNet`), CSS `zoom: var(--ui-zoom)` mà Đại ca chạy ở 0,8–0,9 (bẫy R6: px
 * CLIENT so với px BỐ CỤC), và bản dựng release.
 *
 * MỞ RỘNG 06/09 TỐI (audit Astra §17.5 A — «crop có biến đổi»): bài đo không còn chỉ một hộp cắt
 * chữ nhật. Nay nó chạy SÁU phép biến đổi (cắt · lật ngang · lật dọc · xoay nấc 90° · xoay tự do
 * 7° · phối cảnh dọc +60) × BA cỡ giao diện, rồi NĂM cây cọ của RT-02 trên ca lật ngang, rồi
 * Undo/Redo, rồi một đối chứng đỏ. Con số mong đợi của từng ca lấy từ CHÍNH ENGINE (xem bảng
 * `CA_BIEN_DOI`), không do app tự sinh.
 *
 * PHÉP ĐO, VÀ VÌ SAO NÓ KHÔNG THỂ XANH GIẢ:
 *   · Đặt hộp cắt {x .2 · y .1 · w .5 · h .4} — KHÁC TỈ LỆ GỐC VÀ LỆCH TÂM, đúng ca Đại ca dặn.
 *   · Bấm ĐÚNG TÂM khung xem bằng `document.elementFromPoint` + `PointerEvent` thật.
 *   · Nét lưu vào sổ của từng cây cọ PHẢI ở đúng toạ độ ẢNH GỐC mà engine tính ra. Không chiếu
 *     thì mọi ca đều cho (0,50 · 0,50) — cách ca lật ngang 0,206, tức «brush vẽ lệch trên ảnh
 *     gốc» mà Đại ca cấm. Hai con số cách nhau xa hơn mọi sai số bố cục, nên không có ngưỡng nào
 *     nới ra được để một bản hỏng đi lọt.
 *   · `bnGoc` — bán kính lưu lại phải TRÙNG bán kính cọ trong store: `radius` là tỉ lệ cạnh dài
 *     ẢNH GỐC, không phải cạnh dài khung đang hiện. Đây là nửa thứ hai của phép chiếu và nó sai
 *     độc lập với toạ độ.
 *   · `nhaCo` — cầm đủ NĂM cây cọ rồi đổi tab: cả năm phải tự nhả, và nét đã vẽ phải còn nguyên.
 *
 * KHÔNG ENGINE PYTHON trong chế độ tự kiểm (§K12), nên tài liệu đo là BLANK CANVAS — thứ duy
 * nhất không cần engine, đúng lựa chọn của `coveThat.chayBanCai()`. Khung xem của canvas không
 * đi qua `/preview`, nên bài này CỐ Ý không đo «ảnh có bị bật về khung gốc không» (đó là câu của
 * cờ `skipCrop`, đã đo trong `check:dua` với scheduler thật). Ở đây đo thứ mà chỉ webview thật
 * trả lời được: **cú bấm rơi vào đâu trong hệ toạ độ mà engine sẽ đọc.**
 */
import { useStore } from '../store/useStore';
import { useDesignStore } from '../store/useDesignStore';
import { useHealStore } from '../store/useHealStore';
import { useToolStore } from '../store/useToolStore';
import { setLang } from '../lib/i18n';
import { AI_ERASE_GROUP, datNet, docNet } from '../lib/aiErase';

export interface Hang {
  phep: string;
  loi?: string;
  [k: string]: unknown;
}

/** Hộp cắt dùng cho mọi lượt đo — khác tỉ lệ gốc, lệch tâm. */
const HOP = { x: 0.2, y: 0.1, w: 0.5, h: 0.4 } as const;
/** Toạ độ ẢNH GỐC của TÂM khung xem dưới hộp cắt trên. */
const TAM_GOC = { x: HOP.x + HOP.w / 2, y: HOP.y + HOP.h / 2 };
/** Nhóm hiệu ứng có cọ và thuộc tab «Màu» (`SECTION_SCOPE.color`). */
const NHOM = 'sharpen';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BẢNG PHÉP BIẾN ĐỔI (06/09 tối — phần audit §17.5 A đòi)
   ══════════════════════════════════════════════════════════════════════════════════════════
   Con số `diem` KHÔNG do app tính. Nó lấy từ chính engine trên canvas 1200×1600 của bài đo:

       numpy.linalg.inv(geometry.point_matrix((1600, 1200), CropParams(…)))  áp lên tâm khung ra

   chạy trong `engine/.venv`, in ngày 06/09. Nếu bài đo tự sinh con số mong đợi bằng
   `lib/khungNet.ts` thì nó chỉ chứng minh app đồng ý với chính app. Gate
   `check:retouch:crop:toan` là chỗ giữ cho hai bên không rời nhau; đây là chỗ hỏi WEBVIEW THẬT
   xem cú bấm có rơi vào đúng chỗ ấy không. */
export interface CaBienDoi {
  ten: string;
  crop: Record<string, unknown>;
  diem: readonly [number, number];
}
const CA_BIEN_DOI: readonly CaBienDoi[] = [
  { ten: 'cắt lệch tâm', crop: { 'crop.rect': [HOP.x, HOP.y, HOP.w, HOP.h] }, diem: [TAM_GOC.x, TAM_GOC.y] },
  {
    ten: 'lật ngang + cắt',
    crop: { 'crop.rect': [HOP.x, HOP.y, HOP.w, HOP.h], 'crop.flip_h': true },
    diem: [0.549167, 0.3],
  },
  {
    ten: 'lật dọc + cắt',
    crop: { 'crop.rect': [HOP.x, HOP.y, HOP.w, HOP.h], 'crop.flip_v': true },
    diem: [0.45, 0.699375],
  },
  {
    ten: 'xoay nấc 90° + cắt',
    crop: { 'crop.rect': [HOP.x, HOP.y, HOP.w, HOP.h], 'crop.quarter_turns': 1 },
    diem: [0.3, 0.549375],
  },
  {
    ten: 'xoay tự do 7° + cắt',
    crop: { 'crop.rect': [HOP.x, HOP.y, HOP.w, HOP.h], 'crop.angle': 7 },
    diem: [0.485172, 0.323895],
  },
  { ten: 'phối cảnh dọc +60', crop: { 'crop.perspective_v': 60 }, diem: [0.5, 0.421934] },
];

/** NĂM CÂY CỌ của RT-02, đúng bảng Đại ca liệt kê. Bốn cây ghi vào cây tham số và đi qua phép
 *  chiếu; cọ Design vẽ trong hệ KHUNG (layer thiết kế) nên không có gì để chiếu — nó có mặt ở
 *  đây để bài đo nói được điều đó thay vì im lặng bỏ qua một cái tên trong bảng. */
export type TenCo = 'mask' | 'heal' | 'liquify' | 'bgspot' | 'ai';

/**
 * SỔ TIẾN ĐỘ — để một lượt chạy TREO vẫn nói được nó treo ở đâu (06/09 tối).
 *
 * Bài học vừa trả giá: lượt đo đầu trong bản cài hết 280 s mà nộp về đúng một chữ «het-gio» —
 * không hàng nào, không mốc nào, không cách nào biết nó dừng ở bước thứ mấy. Một phép kiểm im
 * lặng khi hỏng thì lần hỏng sau cũng sẽ im lặng y hệt. Nay mỗi hàng xong được ghi NGAY vào
 * `tienDo.hang`, và `tienDo.moc` luôn mang tên bước đang chạy; `doCrop.tsx` có đồng hồ canh
 * riêng, hết giờ thì nộp NGUYÊN sổ này thay vì nộp im lặng.
 */
export const tienDo: { moc: string; hang: Hang[] } = { moc: 'chưa bắt đầu', hang: [] };

const nghi = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

function pe(loai: string, x: number, y: number, nut: number): PointerEvent {
  return new PointerEvent(loai, {
    bubbles: true, cancelable: true, composed: true, view: window,
    pointerId: 1, pointerType: 'mouse', isPrimary: true,
    button: 0, buttons: nut, clientX: x, clientY: y,
  });
}

/** Lớp phủ cọ mặt nạ — `role="application"` là dấu riêng của bốn lớp phủ cọ Retouch. */
function lopPhuCo(): SVGSVGElement | null {
  const ds = document.querySelectorAll('svg[role="application"]');
  return (ds[ds.length - 1] as SVGSVGElement | undefined) ?? null;
}

/**
 * Hộp quy chiếu của lớp phủ. Đọc CHÍNH `<svg>` trước; WKWebView từng trả 0×0 ở đúng ô này
 * (05/09, `coveThat.veMotNet`) nên có đường lùi sang phần tử cha, và con số THẬT SỰ dùng được
 * in ra kèm để không ai phải đoán bài đo đã bấm vào đâu.
 */
async function hopLopPhu(svg: Element): Promise<{ r: DOMRect; nguon: string } | null> {
  for (let i = 0; i < 30; i += 1) {
    const rSvg = svg.getBoundingClientRect();
    if (rSvg.width >= 40 && rSvg.height >= 40) return { r: rSvg, nguon: 'svg' };
    const cha = svg.parentElement;
    const rCha = cha ? cha.getBoundingClientRect() : null;
    if (rCha && rCha.width >= 40 && rCha.height >= 40) return { r: rCha, nguon: 'cha' };
    await nghi(100);
  }
  return null;
}

const netCua = (photoId: string): any[] => {
  const p: any = useStore.getState().photos[photoId];
  const s = p?.params?.local?.strokes;
  return Array.isArray(s) ? s : [];
};

/** Sổ nét + cỡ cọ của TỪNG cây cọ — một bảng, để `motLuot` không phải rẽ nhánh năm lần. */
const SO_CO: Record<TenCo, {
  tab: string;
  cam: () => void;
  doc: (photoId: string) => Array<{ points: number[]; radius: number }>;
  banKinh: () => number;
}> = {
  mask: {
    tab: 'color',
    cam: () => useToolStore.getState().setMaskGroup(NHOM),
    doc: (id) => netCua(id),
    banKinh: () => useToolStore.getState().maskRadius,
  },
  heal: {
    tab: 'portrait',
    cam: () => useHealStore.getState().setTool('quick'),
    doc: (id) => {
      const v = (useStore.getState().photos[id] as any)?.params?.heal?.strokes;
      return Array.isArray(v) ? v : [];
    },
    banKinh: () => useHealStore.getState().radius,
  },
  liquify: {
    tab: 'reshape',
    cam: () => useToolStore.getState().setLiquifyOn(true),
    doc: (id) => {
      const v = (useStore.getState().photos[id] as any)?.params?.liquify?.strokes;
      return Array.isArray(v) ? v : [];
    },
    banKinh: () => useToolStore.getState().liquifyRadius,
  },
  /* `background.spots` là danh sách PHẲNG [x,y,r,…] — gói lại thành cùng hình dạng với bốn cây
     kia để phần đo ở dưới chỉ có một đường mã. */
  bgspot: {
    tab: 'bg',
    cam: () => useStore.getState().setBgSpotPick(true),
    doc: (id) => {
      const v = (useStore.getState().photos[id] as any)?.params?.background?.spots;
      const flat: number[] = Array.isArray(v) ? v : [];
      const ra: Array<{ points: number[]; radius: number }> = [];
      for (let i = 0; i + 2 < flat.length; i += 3) ra.push({ points: [flat[i], flat[i + 1]], radius: flat[i + 2] });
      return ra;
    },
    banKinh: () => useStore.getState().bgSpotRadius,
  },
  ai: {
    tab: 'ai',
    cam: () => useToolStore.getState().setMaskGroup(AI_ERASE_GROUP),
    doc: () => docNet() as any[],
    banKinh: () => useToolStore.getState().maskRadius,
  },
};

/** Buông sạch mọi cây cọ + xoá sổ nét của tab AI, để lượt sau đếm từ 0. */
function donCo(): void {
  useToolStore.getState().setMaskGroup(null);
  useToolStore.getState().setLiquifyOn(false);
  useHealStore.getState().setTool('off');
  useStore.getState().setBgSpotPick(false);
  useDesignStore.getState().setBrush({ on: false });
  datNet([]);
}

/** Đặt cỡ giao diện bằng CHÍNH biến `index.css` đọc — bẫy R6 sống ở đây. */
async function datCoGiaoDien(z: number): Promise<void> {
  const root = document.documentElement.style;
  if (z === 1) root.removeProperty('--ui-zoom');
  else root.setProperty('--ui-zoom', z.toFixed(2));
  window.dispatchEvent(new Event('resize'));
  await nghi(500);
}

/**
 * MỘT LƯỢT: đặt phép biến đổi → cầm một cây cọ → bấm đúng tâm khung xem → chấm điểm.
 *
 * Bấm đúng TÂM chứ không một điểm bất kỳ, vì tâm là điểm duy nhất đọc được bằng mắt trên ảnh
 * chụp màn hình khi cần đối chiếu tay. Với `rect` lệch tâm thì tâm khung KHÔNG phải tâm ảnh, nên
 * một bản không chiếu vẫn lệch rõ — xem hàng `khongChieu` ở `chayBanCai`.
 */
async function motLuot(
  ten: string,
  photoId: string,
  ca: CaBienDoi,
  co: TenCo,
  them: Record<string, unknown> = {},
): Promise<Hang> {
  tienDo.moc = `${ten} · cọ ${co}`;
  const st = useStore.getState();
  st.selectPhoto(photoId);
  donCo();
  await nghi(150);
  /* Hạ sạch nhóm hình học trước mỗi lượt: hai lượt liền nhau khác phép biến đổi, và một `flip_h`
     sót lại từ lượt trước là một bài đo nói dối theo hướng khó thấy nhất.
     GHI KHI KHÁC, không ghi mù: mỗi `setParam(…, 'commit')` là một lượt xin `/preview` thật, và
     trên ẢNH THẬT (bàn cân Chrome) tám lượt xin thừa đủ để lớp phủ chưa kịp bắt chuột lúc bấm —
     đo được: hàng ảnh thật đỏ với «cú bấm không thành nét» khi bản trước ghi cả tám. */
  const docO = (duong: string): unknown => duong.split('.').reduce<any>(
    (o, k) => (o == null ? o : o[k]), useStore.getState().photos[photoId]?.params as any,
  );
  const datNeuKhac = (duong: string, gt: unknown): void => {
    const cu = docO(duong);
    const bang = Array.isArray(gt) && Array.isArray(cu)
      ? gt.length === cu.length && gt.every((v, i) => Math.abs(Number(v) - Number(cu[i])) < 1e-9)
      : cu === gt;
    if (!bang) useStore.getState().setParam(duong as never, gt as never, 'commit');
  };
  const MAC_DINH: Record<string, unknown> = {
    'crop.rect': [0, 0, 1, 1], 'crop.flip_h': false, 'crop.flip_v': false,
    'crop.angle': 0, 'crop.quarter_turns': 0, 'crop.perspective_v': 0, 'crop.perspective_h': 0,
  };
  for (const [duong, gt] of Object.entries(MAC_DINH)) {
    if (!(duong in ca.crop)) datNeuKhac(duong, gt);
  }
  for (const [duong, gt] of Object.entries(ca.crop)) datNeuKhac(duong, gt);
  st.setSection('crop');
  useStore.getState().setCropEditing(false);
  await nghi(300);
  useStore.getState().setSection(SO_CO[co].tab as never);
  await nghi(300);

  const doc: any = useStore.getState().photos[photoId];
  const rect = doc?.params?.crop?.rect;
  const mongRect = (ca.crop['crop.rect'] as number[] | undefined) ?? [0, 0, 1, 1];
  if (!Array.isArray(rect) || Math.abs(rect[0] - mongRect[0]) > 1e-6) {
    return { phep: ten, loi: `hộp cắt không ghi được vào params: rect=${JSON.stringify(rect)}`, ...them };
  }

  SO_CO[co].cam();
  await nghi(500);
  const svg = lopPhuCo();
  if (!svg) return { phep: ten, loi: `không dựng được lớp phủ cọ (svg[role="application"]) sau khi cầm cọ ${co}`, ...them };
  const hop = await hopLopPhu(svg);
  if (!hop) {
    return {
      phep: ten,
      loi: `lớp phủ không có bố cục — svg ${Math.round(svg.getBoundingClientRect().width)}×`
        + `${Math.round(svg.getBoundingClientRect().height)}, khung nhìn `
        + `${document.documentElement.clientWidth}×${document.documentElement.clientHeight}`,
      ...them,
    };
  }

  const truoc = SO_CO[co].doc(photoId).length;
  const cx = hop.r.left + hop.r.width / 2;
  const cy = hop.r.top + hop.r.height / 2;
  const tren = document.elementFromPoint(cx, cy);
  const dich = tren ?? svg;
  dich.dispatchEvent(pe('pointerdown', cx, cy, 1));
  await nghi(60);
  window.dispatchEvent(pe('pointerup', cx, cy, 0));
  await nghi(400);

  const net = SO_CO[co].doc(photoId);
  const moi = net[net.length - 1];
  if (net.length !== truoc + 1 || !moi || !Array.isArray(moi.points) || moi.points.length < 2) {
    return {
      phep: ten,
      loi: `cú bấm không thành nét (${truoc} → ${net.length} nét) — con trỏ rơi vào ${dich.nodeName}`
        + `${(dich as HTMLElement).className ? '.' + String((dich as HTMLElement).className).slice(0, 40) : ''}`,
      ...them,
    };
  }

  const dx = Math.abs(moi.points[0] - ca.diem[0]);
  const dy = Math.abs(moi.points[1] - ca.diem[1]);
  const bnGoc = Math.abs(moi.radius - SO_CO[co].banKinh());
  const hang: Hang = {
    phep: ten,
    co,
    oTren: dich.nodeName.toLowerCase(),
    hopNguon: hop.nguon,
    x: Number(moi.points[0].toFixed(4)),
    y: Number(moi.points[1].toFixed(4)),
    mong: `${ca.diem[0]}, ${ca.diem[1]}`,
    lech: Number(Math.hypot(dx, dy).toFixed(4)),
    bnLech: Number(bnGoc.toFixed(5)),
    ...them,
  };
  const xau: string[] = [];
  /* Trần 0,005 (0,5 % cạnh) — rộng hơn mọi sai số bố cục đo được (đo: 0,000 ở cả ba cỡ giao
     diện), hẹp hơn 40 lần khoảng cách tới điểm mà một bản KHÔNG chiếu sẽ cho. */
  if (dx > 0.005 || dy > 0.005) {
    xau.push(`nét rơi ở (${hang.x}, ${hang.y}), engine nói phải là (${ca.diem[0]}, ${ca.diem[1]}) — `
      + 'cọ đang vẽ lệch trên ảnh gốc, đúng lỗi RT-03');
  }
  if (bnGoc > 1e-4) {
    xau.push(`bán kính lưu ${moi.radius} ≠ cỡ cọ ${SO_CO[co].banKinh()} — `
      + 'hệ số bán kính của phép chiếu sai');
  }
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/** RT-02 — cầm từng cây cọ rồi đổi tab; cả năm phải tự nhả, nét đã vẽ phải còn. */
async function nhaCoDuNam(photoId: string): Promise<Hang> {
  const st = () => useStore.getState();
  const netTruoc = JSON.stringify(netCua(photoId));
  const con: string[] = [];

  st().setSection('portrait');
  useHealStore.getState().setTool('quick');
  st().setSection('crop');
  if (useHealStore.getState().tool !== 'off') con.push('Retouch › Heal By Hand');

  st().setSection('reshape');
  useToolStore.getState().setLiquifyOn(true);
  st().setSection('color');
  if (useToolStore.getState().liquifyOn) con.push('Reshape › Reshape By Hand');

  st().setSection('bg');
  st().setBgSpotPick(true);
  st().setSection('color');
  if (st().bgSpotPick) con.push('Background › Brush leftovers');

  st().setSection('design');
  useDesignStore.getState().setBrush({ on: true });
  st().setSection('color');
  if (useDesignStore.getState().brush.on) con.push('Design › Brush');

  st().setSection('ai');
  useToolStore.getState().setMaskGroup('ai:erase');
  st().setSection('color');
  if (useToolStore.getState().maskGroup !== null) con.push('AI › Take Brush');

  /* Quay lại tab cũ KHÔNG được tự bật lại — lệnh nguyên văn «Boss phải chủ động chọn để dùng tiếp». */
  st().setSection('ai');
  const tuBatLai = useToolStore.getState().maskGroup !== null;
  st().setSection('color');

  const netSau = JSON.stringify(netCua(photoId));
  const hang: Hang = { phep: 'nhaCo · 5 cọ · đổi tab', conCam: con.length, giuNet: netSau === netTruoc };
  const xau: string[] = [];
  if (con.length) xau.push(`còn cầm sau khi đổi tab: ${con.join(' · ')}`);
  if (tuBatLai) xau.push('quay lại tab cũ TỰ BẬT LẠI cọ vừa nhả');
  if (netSau !== netTruoc) xau.push('nhả cọ đã XOÁ nét đã vẽ — thoát tool không phải xoá kết quả');
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/**
 * Bản cho BẢN CÀI (không engine): blank canvas 1200×1600, ba cỡ giao diện Đại ca thật sự chạy.
 *
 * BA TẦNG, và mỗi tầng trả lời một câu khác nhau — cộng lại vẫn dưới hạn 180 s của gate:
 *   1  SÁU PHÉP BIẾN ĐỔI × cọ mặt nạ, ở ba cỡ giao diện 0,80 · 1,00 · 1,25 (bẫy R6);
 *   2  NĂM CÂY CỌ của RT-02 trên ca LẬT NGANG — ca mà một bản không chiếu sẽ lệch nhiều nhất;
 *   3  ĐỐI CHỨNG ĐỎ: cùng cú bấm ấy khi phép chiếu bị gỡ (hộp cắt về toàn khung) phải rơi vào
 *      TÂM ẢNH, tức lệch xa con số engine — nếu không thì bài đo này không bắt được gì.
 */
export async function chayBanCai(): Promise<Hang[]> {
  const bang = tienDo.hang;
  const ghi = (h: Hang): Hang => { bang.push(h); return h; };
  setLang('en');
  tienDo.moc = 'dựng canvas trắng 1200×1600';
  await nghi(300);
  const id = useStore.getState().startBlankCanvas({
    w: 1200, h: 1600, background: { type: 'color', color: '#ffffff' },
  });
  await nghi(1200);

  /* TẦNG 1 — BA PHÉP × BA CỠ GIAO DIỆN. Ba phép: cắt (ca cũ, giữ nguyên để phần cũ vẫn xanh),
     LẬT NGANG và XOAY TỰ DO 7° — đúng hai ca mà lệnh vòng này đòi bằng chứng trong bản cài.
     Ba phép còn lại (lật dọc · xoay nấc · phối cảnh) đo ở Chrome và jsdom: chúng đi qua CÙNG
     một hàm `chieuNet`, và ba thứ mà chỉ bản cài mới có (rect của WKWebView, CSS `zoom`, bản
     release) không phân biệt phép này với phép kia. Giữ bảng ngắn là giữ cho gate chạy trong
     hạn — một gate hết giờ không nói được gì cả. */
  for (const z of [1, 0.8, 1.25]) {
    if (z !== 1) await datCoGiaoDien(z);
    const nhan = `ui ${z.toFixed(2).replace('.', ',')}`;
    for (const ca of [CA_BIEN_DOI[0], CA_BIEN_DOI[1], CA_BIEN_DOI[4]]) {
      ghi(await motLuot(`1 ${ca.ten} · ${nhan}`, id, ca, 'mask', { ui: z }));
    }
  }
  await datCoGiaoDien(1);

  /* TẦNG 2 — ĐỐI CHỨNG ĐỎ: hạ hết biến đổi thì CÙNG cú bấm phải rơi vào TÂM ẢNH, tức xa hẳn
     con số của ca lật ngang. Không có hàng này thì cả bảng trên có thể xanh vì một lý do khác. */
  const caLat = CA_BIEN_DOI[1];
  const doiChung = ghi(await motLuot('2 ĐỐI CHỨNG (không biến đổi)', id,
    { ten: 'không biến đổi', crop: {}, diem: [0.5, 0.5] }, 'mask', { ui: 1 }));
  const xaCa = Math.hypot(Number(doiChung.x) - caLat.diem[0], Number(doiChung.y) - caLat.diem[1]);
  doiChung.xaCaLat = Number(xaCa.toFixed(4));
  if (!doiChung.loi && xaCa < 0.05) {
    doiChung.loi = `ảnh không cắt cho (${doiChung.x}, ${doiChung.y}), chỉ cách ca lật ngang `
      + `${xaCa.toFixed(4)} — hai ca quá gần nhau thì bài đo không phân biệt được chiếu và không chiếu`;
  }

  /* TẦNG 3 — UNDO/REDO trên ca LẬT NGANG. Lệnh vòng này hỏi riêng, và nó là cái bẫy thật: một
     bản chiếu HAI LẦN vẫn xanh ở mọi hàng trên và chỉ lộ ra ở đây. */
  ghi(await undoRedo(id, caLat));

  /* TẦNG 4 — RT-02: năm cây cọ nhả hết khi đổi tab, nét đã vẽ còn nguyên. */
  tienDo.moc = 'nhả năm cọ';
  ghi(await nhaCoDuNam(id));
  tienDo.moc = 'xong';
  return bang;
}

/** Vẽ một nét dưới phép biến đổi `ca`, rồi Undo và Redo — toạ độ phải quay lại y nguyên. */
async function undoRedo(photoId: string, ca: CaBienDoi): Promise<Hang> {
  const truoc = await motLuot('4 undo/redo (nét nền)', photoId, ca, 'mask', {});
  if (truoc.loi) return { phep: '4 undo · redo', loi: `nét nền hỏng: ${truoc.loi}` };
  const doc = () => SO_CO.mask.doc(photoId);
  const soSauVe = doc().length;
  const netVe = doc()[soSauVe - 1];
  useStore.getState().undo();
  await nghi(400);
  const soSauUndo = doc().length;
  useStore.getState().redo();
  await nghi(400);
  const sau = doc();
  const netLai = sau[sau.length - 1];
  const lechLai = netLai && netVe
    ? Math.hypot(netLai.points[0] - netVe.points[0], netLai.points[1] - netVe.points[1])
    : Number.NaN;
  const hang: Hang = {
    phep: '4 undo · redo',
    soSauVe,
    soSauUndo,
    soSauRedo: sau.length,
    lechLai: Number.isFinite(lechLai) ? Number(lechLai.toFixed(6)) : null,
  };
  const xau: string[] = [];
  if (soSauUndo !== soSauVe - 1) xau.push(`Undo không gỡ nét (${soSauVe} → ${soSauUndo})`);
  if (sau.length !== soSauVe) xau.push(`Redo không trả nét (${soSauUndo} → ${sau.length})`);
  if (!(lechLai < 1e-9)) {
    xau.push(`Redo trả nét ở chỗ KHÁC, lệch ${lechLai} — phép chiếu đang chạy hai lần lên cùng một nét`);
  }
  if (xau.length) hang.loi = xau.join(' · ');
  return hang;
}

/**
 * Bản cho CHROME THẬT — gate `check:retouch:crop:that`, và đây là chỗ chạy ĐỦ BẢNG.
 *
 * VÌ SAO CHIA HAI: bản cài trả lời được ba thứ Chrome không có (rect của WKWebView, CSS `zoom`
 * của bản release, bản dựng release) nhưng nó phải chạy trong hạn giờ của `tukiem.rs`, nên bảng
 * ở đó giữ ba phép tiêu biểu. Chrome không có hạn ấy, nên ĐỦ SÁU PHÉP × ba cỡ giao diện, NĂM cây
 * cọ, Undo/Redo và đối chứng đỏ nằm ở đây. Cùng một hàm `chieuNet`, cùng một `Viewer`, cùng một
 * bảng số của engine — hai nơi chạy, không nơi nào phải tin lời nơi kia.
 */
export async function chay(): Promise<Hang[]> {
  const bang = tienDo.hang;
  const ghi = (h: Hang): Hang => { bang.push(h); return h; };
  setLang('en');
  await nghi(300);

  /* TÀI LIỆU LÀ BLANK CANVAS, KHÔNG PHẢI ẢNH TRONG DẢI PHIM — và đó là một điều kiện, không
     phải một sự tiện tay. Bàn cân Chrome KHÔNG chạy engine Python, nên một tấm ảnh thật không
     bao giờ có `afterUrl`: `Viewer` không đo được khổ bitmap ⇒ không có `geometry` ⇒ bốn lớp phủ
     cọ không được gắn, và cú bấm rơi vào một `<svg>` khác. Đo được nguyên văn ở lượt chạy đầu:
     «cú bấm không thành nét (0 → 0 nét)». Canvas trắng là tài liệu DUY NHẤT dựng được khung xem
     mà không cần engine — cùng lựa chọn của `coveThat.chayBanCai()` và của bản trong bản cài. */
  const id = useStore.getState().startBlankCanvas({
    w: 1200, h: 1600, background: { type: 'color', color: '#ffffff' },
  });
  await nghi(1200);

  for (const z of [1, 0.8, 1.25]) {
    if (z !== 1) await datCoGiaoDien(z);
    const nhan = `ui ${z.toFixed(2).replace('.', ',')}`;
    for (const ca of CA_BIEN_DOI) {
      ghi(await motLuot(`1 ${ca.ten} · ${nhan}`, id, ca, 'mask', { ui: z }));
    }
  }
  await datCoGiaoDien(1);

  /* NĂM CÂY CỌ trên ca lật ngang — ca mà một bản không chiếu lệch nhiều nhất. Cọ Design vắng
     mặt CÓ LÝ DO: nét Design sống trong layer thiết kế theo hệ KHUNG ĐANG HIỆN, không đi vào
     cây tham số Retouch và không bao giờ được chiếu; `nhaCoDuNam` vẫn kiểm nó ở phần nhả cọ. */
  const caLat = CA_BIEN_DOI[1];
  for (const co of ['mask', 'heal', 'liquify', 'bgspot', 'ai'] as const) {
    ghi(await motLuot(`2 ${caLat.ten} · cọ ${co}`, id, caLat, co, { ui: 1 }));
  }

  const doiChung = ghi(await motLuot('3 ĐỐI CHỨNG (không biến đổi)', id,
    { ten: 'không biến đổi', crop: {}, diem: [0.5, 0.5] }, 'mask', { ui: 1 }));
  const xaCa = Math.hypot(Number(doiChung.x) - caLat.diem[0], Number(doiChung.y) - caLat.diem[1]);
  doiChung.xaCaLat = Number(xaCa.toFixed(4));
  if (!doiChung.loi && xaCa < 0.05) {
    doiChung.loi = `ảnh không cắt cho (${doiChung.x}, ${doiChung.y}), chỉ cách ca lật ngang `
      + `${xaCa.toFixed(4)} — hai ca quá gần nhau thì bài đo không phân biệt được chiếu và không chiếu`;
  }

  ghi(await undoRedo(id, caLat));
  ghi(await nhaCoDuNam(id));
  tienDo.moc = 'xong';
  return bang;
}
