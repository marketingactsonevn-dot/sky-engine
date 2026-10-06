/**
 * GATE «NÚT HUỶ CỦA LƯỢT QUÉT MẶT CẢ QUYỂN» — `npm run check:album:huy` (mũi HUỶ-QUÉT, 30/08).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BỐN BỆNH, CẢ BỐN ĐỀU ĐO ĐƯỢC TRƯỚC KHI VÁ
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bấm «Canh mặt» trên một quyển album cưới là bắn hàng trăm lượt `/render-size` + `/landmarks`
 * NỐI ĐUÔI nhau. Trước mũi này:
 *
 * 1. KHÔNG CÓ NÚT NÀO. `useAlbumStore.huyQuetMat` là hàm 0-caller từ lúc sinh ra (chú thích
 *    ngay trên nó thừa nhận: «thiếu đúng một cái nút»). Thanh tiến độ chạy mà không có đường
 *    thoát — lỡ bấm trên quyển 300 tấm thì chỉ còn cách ngồi đợi hoặc tắt app.
 *
 * 2. CÁI CỜ KHÔNG CẮT ĐƯỢC GÌ. `huyQuetMat` chỉ dựng một biến module, và vòng lặp chỉ đọc biến
 *    ấy Ở GIỮA hai ảnh. Đo ngày 30/08 bằng engine giả treo lời gọi đầu: **500 ms sau cú bấm
 *    Huỷ, `quetMat` vẫn `{chay:true, xong:0}`** — vòng nằm chờ lời gọi đang bay. Chờ bao lâu?
 *    `/render-size` có hạn 120 s (nó có thể phải dựng phiên preview 45 MP), còn `/landmarks`
 *    KHÔNG CÓ HẠN NÀO. Tức nút Huỷ, nếu chỉ có cái cờ, là một nút không làm gì trong mắt
 *    người dùng — đúng hình dạng bug §N6 mà đợt 1 vừa vá cho MiniMax.
 *
 * 3. TIẾN ĐỘ MA. Vòng cũ ra về bằng `set({...quetMat, chay:false})`, để `{xong:7, tong:240}`
 *    nằm lại trong state. Đo được: state cuối đúng là số cũ.
 *
 * 4. HUỶ LÀM HỎNG DỮ LIỆU — bệnh nặng nhất và im lặng nhất. Nhánh `catch` của vòng dò mặt ghi
 *    `mat[id] = null`, mà `null` trong sổ ấy nghĩa là «ĐÃ ĐO, không có mặt». Một cú abort đi
 *    vào đúng nhánh đó. Bộ lọc `canDo` bỏ qua mọi khoá đã có trong sổ ⇒ tấm bị cắt giữa chừng
 *    VĨNH VIỄN không được đo lại: bấm Huỷ một lần rồi bấm «Canh mặt» lại cũng vô ích, ô đó
 *    thôi bám mặt cho tới khi xoá cả quyển.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * BẢY PHÉP
 * ══════════════════════════════════════════════════════════════════════════════════════════
 *   HQ-1  CẮT THẬT: bấm Huỷ lúc engine đang giữ một lời gọi ⇒ `abort` bắn ra, vòng dừng NGAY
 *         (không đợi lời gọi ấy trả lời), và KHÔNG một lời gọi nào bay tiếp sau đó.
 *   HQ-2  MÀN HÌNH NÓI «ĐANG HUỶ»: `quetMat.huy` bật NGAY trong cú bấm (đồng bộ), không phải
 *         sau khi vòng đã gỡ xong.
 *   HQ-3  HUỶ XONG THÌ TIẾN ĐỘ BIẾN MẤT SẠCH: `{chay:false, xong:0, tong:0, huy:false}`.
 *   HQ-4  KHÔNG BÔI ĐEN TẤM BỊ CẮT: `mat[tấm đang dở]` phải còn TRỐNG (chưa đo), và lượt quét
 *         sau phải đo lại chính tấm ấy.
 *   HQ-5  NÚT CÓ THẬT TRÊN MÀN ALBUM và bấm được: mount `<AlbumScreen>` thật, đang quét ⇒ nút
 *         có mặt, bấm là store nhận cú huỷ, và `huy` bật thì nút MỜ ĐI. Không quét ⇒ nút phải
 *         VẮNG (đối chứng âm — một nút Dừng thường trực là một nút chết).
 *   HQ-6  BIA MỘ KHÔNG GIẾT LƯỢT SAU: bấm Huỷ khi chẳng có lượt nào, rồi quét — lượt ấy phải
 *         chạy trọn.
 *   HQ-7  I18N EN+VI: hai khoá nút đọc được ở cả hai thứ tiếng.
 *
 * ĐỎ ĐƯỢC — bốn phép nghịch, chạy thật ngày 30/08, mỗi cái trả một con số:
 *   · bỏ `coHuy` khỏi hai lời gọi `renderSize`/`landmarks`   ⇒ 3 ✗ (HQ-1 hai phép + HQ-3).
 *   · trả cửa ra về về `set({...s.quetMat, chay:false})`     ⇒ 1 ✗ (HQ-3: `tong` 12 nằm lại).
 *   · bỏ `if (huyQuet) break;` trong `catch` của vòng dò mặt ⇒ 2 ✗ (HQ-4).
 *   · gỡ nút khỏi `AlbumScreen`                              ⇒ 3 ✗ (HQ-5).
 *
 * MỘT CÁI BẪY ĐÃ SẬP MỘT LẦN, ghi lại để người sau khỏi sập lại: bản đầu của HQ-4 dùng chung
 * khoảnh huỷ với HQ-1, mà HQ-1 cắt lúc `/render-size` đang bay — tức vòng THỨ NHẤT. Nhánh
 * `catch` ghi `mat[id] = null` nằm ở vòng THỨ HAI, nên phép nghịch số ba chạy mà gate VẪN XANH:
 * nó đang canh một đoạn mã nó không hề đi qua. HQ-4 nay nạp sẵn `khoAnh` để lượt quét vào thẳng
 * `/landmarks`, và tự kiểm điều đó bằng một phép riêng («đang treo ở /landmarks»).
 *
 * Chạy qua run-vite (màn album kéo theo asset/CSS của cây React thật):
 *   node scripts/retouch/run-vite.mjs scripts/retouch/check-huy-quet.ts
 */
import { moMoiTruong } from '../cut/dom-that';

const { win } = moMoiTruong();
const g: any = globalThis;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
});
g.matchMedia = g.window.matchMedia;
g.URL.createObjectURL = () => 'blob:huyquet';
g.URL.revokeObjectURL = () => {};

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/* ── ENGINE GIẢ CÓ VAN ─────────────────────────────────────────────────────────────────────
   Mọi lời gọi tới `/landmarks` và `/render-size` bị GIỮ LẠI cho tới khi gate tự mở van. Van là
   thứ làm phép thử không phải một phép đo giờ: khoảnh «đang có một lời gọi bay» được giữ mở
   đúng bằng ý muốn của gate, không bằng một `setTimeout` hy vọng chạy kịp. `treo=false` thì
   engine trả lời ngay — dùng cho những phép cần một lượt quét chạy trọn. */
const so: string[] = [];
let treo = true;
let abortDem = 0;
let vanDangCho: Array<() => void> = [];

const traLoi = (data: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: { get: () => 'application/json' },
  json: async () => data,
  text: async () => JSON.stringify(data),
  blob: async () => ({ size: 0, type: 'image/jpeg' }),
  body: null,
  url: 'http://engine',
});

g.fetch = async (url: string, init?: RequestInit) => {
  const u = String(url).replace(/^https?:\/\/[^/]+/, '');
  const laViecQuet = u.includes('/landmarks') || u.includes('/render-size');
  if (laViecQuet) so.push(u);

  if (laViecQuet && treo) {
    const sig = init?.signal;
    await new Promise<void>((res, rej) => {
      vanDangCho.push(res);
      if (sig) {
        // `fetch` thật ném `AbortError` khi bị cắt — engine giả phải ném đúng thứ ấy, không thì
        // gate đang thử một đường lỗi không tồn tại.
        const cat = (): void => {
          abortDem += 1;
          rej(new DOMException('aborted', 'AbortError'));
        };
        if (sig.aborted) cat();
        else sig.addEventListener('abort', cat);
      }
    });
  }

  if (u.includes('/landmarks')) return traLoi({ faces: [] });
  if (u.includes('/render-size')) return traLoi({ width: 6000, height: 4000, exact: true });
  return traLoi({});
};
g.window.fetch = g.fetch;

const moHetVan = (): void => {
  const v = vanDangCho;
  vanDangCho = [];
  v.forEach((f) => f());
};

const nghi = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * ĐỢI CÓ HẠN. Mọi chỗ gate `await` một lượt quét đều đi qua đây.
 *
 * VÌ SAO BẮT BUỘC: gate này cố ý dựng những khoảnh mà mã hỏng sẽ KHÔNG BAO GIỜ dừng — bỏ
 * `AbortController` đi thì lượt quét nằm chờ engine giả tới hết đời. Một gate treo là gate tệ
 * hơn gate đỏ: `check:tatca` mất luôn, không ai biết vì sao. Có hạn thì mã hỏng cho ra một dòng
 * ✗ đọc được, còn mã đúng thì không bao giờ chạm tới cái hạn này.
 */
const doiCoHan = async (p: Promise<unknown>, ms = 1500): Promise<void> => {
  await Promise.race([p.catch(() => undefined), nghi(ms)]);
};

export async function main(): Promise<void> {
  console.log('\n═══ NÚT HUỶ CỦA LƯỢT QUÉT MẶT CẢ QUYỂN\n');

  const React = await import('react');
  const { act } = React;
  const { createRoot } = await import('react-dom/client');
  const { useAlbumStore } = await import('../../src/store/useAlbumStore');
  const { useStore } = await import('../../src/store/useStore');
  const { dungAlbum } = await import('../../src/lib/album');
  const { AlbumScreen } = await import('../../src/components/album/AlbumScreen');
  const i18n = await import('../../src/lib/i18n');

  /** Sáu ảnh không có `meta` ⇒ mỗi tấm ăn CẢ HAI vòng (`/render-size` rồi `/landmarks`). */
  const ANH = Array.from({ length: 6 }, (_, i) => `/tmp/huyquet/${i}.jpg`);
  useStore.getState().addPhotos(ANH);

  const datLai = (): void => {
    so.length = 0;
    abortDem = 0;
    vanDangCho = [];
    useAlbumStore.setState({ mat: {}, khoAnh: {}, quetMat: { chay: false, xong: 0, tong: 0, huy: false } });
  };

  // ── HQ-1 · Huỷ CẮT THẬT lời gọi đang bay ────────────────────────────────────────────────
  console.log('─── HQ-1. Cú bấm Huỷ cắt được lời gọi đang bay, không đợi nó trả lời');
  {
    datLai();
    treo = true;
    const chay = useAlbumStore.getState().doVaCanhMat(ANH);
    await nghi(30);
    check('lượt quét đã chạy và đang treo ở lời gọi đầu', useAlbumStore.getState().quetMat.chay && so.length === 1, so.join('|'));
    const soTruocHuy = so.length;

    useAlbumStore.getState().huyQuetMat();
    check('cú bấm bắn abort vào lời gọi đang bay', abortDem === 1, `abort=${abortDem}`);

    const ketCuc = await Promise.race([
      chay.then(() => 'DỪNG'),
      nghi(500).then(() => 'VẪN TREO 500ms'),
    ]);
    check('vòng dừng NGAY, không nằm chờ engine trả lời', ketCuc === 'DỪNG', String(ketCuc));
    check('không lời gọi nào bay thêm sau cú huỷ', so.length === soTruocHuy, `${soTruocHuy} → ${so.length}`);

    // ── HQ-3 · tiến độ biến mất sạch ──────────────────────────────────────────────────────
    console.log('─── HQ-3. Huỷ xong thì tiến độ biến mất sạch, không treo số cũ');
    const q = useAlbumStore.getState().quetMat;
    check('quetMat rỗng trọn vẹn', !q.chay && q.xong === 0 && q.tong === 0 && !q.huy, JSON.stringify(q));

    moHetVan();
    await nghi(50);
  }

  // ── HQ-4 · Tấm bị cắt KHÔNG bị ghi là «đã đo, không có mặt» ─────────────────────────────
  console.log('─── HQ-4. Tấm bị cắt giữa chừng KHÔNG bị ghi là «đã đo, không có mặt»');
  {
    /* PHẢI CẮT ĐÚNG TRONG VÒNG DÒ MẶT, không phải vòng đo khổ — và đây là chỗ bản đầu của gate
       này SAI. HQ-1 cắt lúc `/render-size` đang bay, tức vòng THỨ NHẤT, nên nhánh `catch` của
       vòng dò mặt (chỗ ghi `mat[id] = null`) chưa bao giờ được chạm tới: thử gỡ van an toàn ra
       thì gate vẫn xanh. Nạp sẵn `khoAnh` cho cả 6 tấm ⇒ `canKho` rỗng ⇒ lượt quét đi thẳng vào
       `/landmarks`, đúng chỗ cần thử. */
    datLai();
    useAlbumStore.setState({
      khoAnh: Object.fromEntries(ANH.map((id) => [id, { w: 6000, h: 4000, rev: 0 }])),
    });
    treo = true;
    const chay = useAlbumStore.getState().doVaCanhMat(ANH);
    await nghi(30);
    check('lượt quét đang treo ở /landmarks (không phải /render-size)',
      so.length === 1 && so[0]!.includes('/landmarks'), so.join('|'));

    useAlbumStore.getState().huyQuetMat();
    await doiCoHan(chay);

    const daBoiDen = ANH.filter((id) => useAlbumStore.getState().mat[id] !== undefined);
    check('tấm bị cắt KHÔNG bị ghi vào sổ mặt', daBoiDen.length === 0, `bôi đen ${daBoiDen.length} tấm`);

    moHetVan();
    await nghi(50);

    // Quét lại: phải đo LẠI đúng những tấm vừa bị cắt — đây là hệ quả người dùng chạm được.
    so.length = 0;
    treo = false;
    await doiCoHan(useAlbumStore.getState().doVaCanhMat(ANH));
    await nghi(20);
    const daDo = ANH.filter((id) => useAlbumStore.getState().mat[id] !== undefined).length;
    check('lượt quét sau đo lại đủ 6 tấm', daDo === 6, `${daDo}/6`);
    check('và có bắn lời gọi thật cho chúng', so.filter((u) => u.includes('/landmarks')).length === 6,
      `${so.filter((u) => u.includes('/landmarks')).length} lượt /landmarks`);
  }

  // ── HQ-2 · «đang huỷ» hiện ra NGAY trong cú bấm ─────────────────────────────────────────
  console.log('─── HQ-2. Trạng thái «đang huỷ» bật đồng bộ, không đợi vòng gỡ xong');
  {
    datLai();
    treo = true;
    const chay = useAlbumStore.getState().doVaCanhMat(ANH);
    await nghi(30);
    check('trước khi bấm: huy = false', useAlbumStore.getState().quetMat.huy === false);
    useAlbumStore.getState().huyQuetMat();
    check('ngay sau cú bấm (chưa await gì): huy = true', useAlbumStore.getState().quetMat.huy === true);
    await doiCoHan(chay);
    moHetVan();
    await nghi(20);
  }

  // ── HQ-5 · Nút có thật trên màn Album ───────────────────────────────────────────────────
  console.log('─── HQ-5. Nút Huỷ có thật trên màn Album, bấm được, và vắng khi không quét');
  {
    datLai();
    const quyen = dungAlbum({
      ten: 'Cưới An-Bình',
      buoiId: 'b_1',
      kho: { rongCm: 30, caoCm: 45 },
      khoId: '30x45',
      traiHaiTrang: false,
      soTrang: 3,
      anh: ANH.map((id) => ({ photoId: id, w: 6000, h: 4000 })),
      mat: {},
    });
    if (!quyen) throw new Error('gate hỏng: không dựng được quyển mẫu');
    useAlbumStore.setState({ dangMo: true, album: quyen, daNapDanhSach: true, danhSach: [] });

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    const veLai = async (): Promise<void> => {
      await act(async () => {
        root.render(React.createElement(AlbumScreen));
      });
    };

    /* Nút Dừng = IconButton mang đúng `title` của mũi này (hai câu, tuỳ trạng thái).
       DÒ THEO CẢ HAI THỨ TIẾNG có chủ ý: `t()` trong component đọc ngôn ngữ ĐANG chạy, và một
       gate chỉ biết tiếng Anh sẽ đỏ oan trên máy đặt tiếng Việt (chính nó đã đỏ như vậy lúc
       viết). Dò theo `title` chứ không theo icon vì `title` là thứ người dùng thật đọc được. */
    const NHAN_HUY = (['Stop fitting faces', 'Stopping…'] as const).flatMap((k) => [
      i18n.translate('en', k),
      i18n.translate('vi', k),
    ]);
    const nutHuy = (): HTMLButtonElement | null => {
      const ds = [...host.querySelectorAll('button')] as HTMLButtonElement[];
      return ds.find((b) => NHAN_HUY.includes(b.getAttribute('title') ?? '')) ?? null;
    };

    /* (a) KHÔNG có lượt quét ⇒ nút phải VẮNG.
       PHẢI ĐỂ ENGINE TRẢ LỜI NGAY (`treo = false`) cho khúc này: `AlbumScreen` có một effect
       tự bắn `doVaCanhMat` NGAY KHI MỞ QUYỂN, nên vừa mount là đã có một lượt quét đang chạy —
       đối chứng âm đo lúc ấy sẽ thấy nút và đỏ oan (nó đã đỏ đúng như vậy lúc viết gate). Để
       lượt tự động ấy chạy hết, rồi mới hỏi «không quét thì có nút không». */
    treo = false;
    await veLai();
    await act(async () => {
      await nghi(60);
    });
    useAlbumStore.setState({ quetMat: { chay: false, xong: 0, tong: 0, huy: false } });
    await veLai();
    check('không quét ⇒ nút Huỷ VẮNG mặt (đối chứng âm)', nutHuy() === null);

    // (b) Đang quét ⇒ nút có mặt, bấm được, và cú bấm tới được store.
    //     `datLai()` xoá sổ mặt: không xoá thì `doVaCanhMat` thấy đủ cả 6 tấm và ra về ngay.
    datLai();
    treo = true;
    const chay = useAlbumStore.getState().doVaCanhMat(ANH);
    await nghi(30);
    await veLai();
    const nut = nutHuy();
    check('đang quét ⇒ nút Huỷ có mặt và bấm được', nut !== null && !nut.disabled);
    check('cạnh nút có con số tiến độ thật', host.textContent?.includes(`0/${useAlbumStore.getState().quetMat.tong}`) === true,
      `tong=${useAlbumStore.getState().quetMat.tong}`);

    await act(async () => {
      nut?.click();
    });
    check('bấm nút ⇒ store nhận cú huỷ (huy bật)', useAlbumStore.getState().quetMat.huy === true || !useAlbumStore.getState().quetMat.chay);

    // (c) Đang huỷ ⇒ nút MỜ ĐI (không bấm lần hai). Dựng lại đúng khoảnh ấy bằng state.
    useAlbumStore.setState({ quetMat: { chay: true, xong: 2, tong: 12, huy: true } });
    await veLai();
    const nut2 = nutHuy();
    check('đang huỷ ⇒ nút mờ đi, không bấm được lần hai', nut2?.disabled === true);
    check(
      'và màn hình NÓI RA là đang dừng',
      host.textContent?.includes(i18n.translate(i18n.getLang(), 'Stopping…')) === true,
    );

    await act(async () => {
      await doiCoHan(chay);
      moHetVan();
      await nghi(20);
    });
    await act(async () => {
      root.unmount();
    });
    host.remove();
    useAlbumStore.setState({ dangMo: false, album: null, quetMat: { chay: false, xong: 0, tong: 0, huy: false } });
  }

  // ── HQ-6 · Bia mộ không giết lượt sau ───────────────────────────────────────────────────
  console.log('─── HQ-6. Cú Huỷ lạc chỗ không được giết lượt quét kế tiếp');
  {
    datLai();
    useAlbumStore.getState().huyQuetMat(); // chẳng có lượt nào — phải là cú bấm vô hại
    check('bấm lúc rảnh không để lại «đang huỷ»', useAlbumStore.getState().quetMat.huy === false);
    treo = false;
    await doiCoHan(useAlbumStore.getState().doVaCanhMat(ANH));
    await nghi(20);
    const daDo = ANH.filter((id) => useAlbumStore.getState().mat[id] !== undefined).length;
    check('lượt quét sau vẫn chạy TRỌN 6 tấm', daDo === 6, `${daDo}/6`);
  }

  // ── HQ-8 · Hai lượt quét chồng nhau ─────────────────────────────────────────────────────
  console.log('─── HQ-8. Lượt sau THAY lượt trước — không để nút Huỷ rơi vào khoảng không');
  {
    /* ĐƯỜNG NGƯỜI DÙNG THẬT (tái hiện 30/08, mũi SOÁT-CHÉO): mở quyển 300 tấm ⇒ effect
       `[dangMo, album?.id]` của `AlbumScreen` bắn lượt 1. Bấm «Quay lại» — `dongManAlbum` chỉ
       hạ `dangMo`, KHÔNG dừng lượt quét, vì lượt ấy sống trong store chứ không trong component
       — rồi mở lại màn album / mở quyển khác ⇒ effect bắn lượt 2. Hai lượt cùng chạy.

       BỆNH ĐO ĐƯỢC TRƯỚC KHI VÁ (lượt 1 sáu tấm, lượt 2 một tấm, engine giả có van):
           sau khi lượt 2 xong : {"chay":false,"xong":2,"tong":0,"huy":false}
           lượt 1 còn chạy?     lời gọi đã bắn 5/6, và bắn tiếp tới 7
           NÚT DỪNG CÒN HIỆN?   MẤT   ·   bấm Huỷ ⇒ huy = false
       Tức lượt về đích trước ghi `QUET_RONG` đè lên sổ ⇒ thanh tiến độ và NÚT DỪNG VỪA THÊM
       biến mất trong khi lượt kia vẫn nối đuôi bắn `/landmarks`, và `huyQuetMat()` (cổng theo
       `quetMat.chay`) thành một nút không làm gì. Kèm một trạng thái vô nghĩa lọt ra màn hình:
       `xong:2` trên `tong:0`.

       ĐỎ ĐƯỢC: gỡ `boHuyQuet?.abort()` + `luotQuet` khỏi `doVaCanhMat` (hoặc chỉ gỡ một dòng
       `if (!conLaChu()) return;` ở cửa ra) là bốn phép dưới đây đỏ. */
    datLai();
    const QUYEN_B = ['/tmp/huyquet/b0.jpg'];
    useStore.getState().addPhotos(QUYEN_B);
    useAlbumStore.setState({
      khoAnh: Object.fromEntries([...ANH, ...QUYEN_B].map((id) => [id, { w: 6000, h: 4000, rev: 0 }])),
    });
    treo = true;

    const luot1 = useAlbumStore.getState().doVaCanhMat(ANH);
    await nghi(30);
    check('lượt 1 (quyển 6 tấm) đang chạy', useAlbumStore.getState().quetMat.chay && so.length === 1, so.join('|'));

    const luot2 = useAlbumStore.getState().doVaCanhMat(QUYEN_B);
    await nghi(20);
    check('mở lượt 2 ⇒ lượt 1 bị CẮT ngay (abort), không nằm quét tiếp cho một quyển đã rời',
      abortDem >= 1, `abort=${abortDem}`);

    /* Cho engine trả lời hết rồi đợi CẢ HAI lượt. Lượt 1 đã bị cắt nên nó phải về ngay; nếu nó
       còn sống thì `so` sẽ phình lên và phép dưới đỏ. */
    for (let i = 0; i < 8; i += 1) {
      moHetVan();
      await nghi(20);
    }
    await doiCoHan(Promise.all([luot1, luot2]));
    await nghi(30);
    moHetVan();
    await nghi(30);

    check('lượt 1 KHÔNG quét tiếp sau khi bị thay', so.length <= 2, `${so.length} lời gọi: ${so.join('|')}`);
    const q = useAlbumStore.getState().quetMat;
    check('sổ tiến độ sạch, không có trạng thái vô nghĩa «xong > tong»',
      !q.chay && q.xong === 0 && q.tong === 0 && !q.huy, JSON.stringify(q));
    /* Tấm mà lượt 1 đang dở lúc bị cắt KHÔNG được ghi `null` — cùng bệnh HQ-4, lối vào khác. */
    const boiDen = ANH.filter((id) => useAlbumStore.getState().mat[id] !== undefined);
    check('tấm bị lượt sau cắt giữa chừng KHÔNG bị bôi đen trong sổ mặt', boiDen.length === 0,
      `bôi đen ${boiDen.length} tấm`);

    moHetVan();
    await nghi(30);
  }

  // ── HQ-7 · i18n EN + VI ─────────────────────────────────────────────────────────────────
  console.log('─── HQ-7. Chuỗi của nút có đủ hai thứ tiếng');
  {
    for (const khoa of ['Stop', 'Stopping…', 'Stop fitting faces'] as const) {
      const en = i18n.translate('en', khoa);
      const vi = i18n.translate('vi', khoa);
      check(`«${khoa}» có bản EN`, en === khoa, en);
      check(`«${khoa}» có bản VI khác EN`, !!vi && vi !== khoa, vi);
    }
  }

  console.log(`\n${passed} ✓ · ${failed} ✗`);
  if (failed > 0) throw new Error(`check:album:huy ĐỎ — ${failed} phép hỏng`);
  console.log('✓ XANH: lượt quét mặt cả quyển CẮT được giữa chừng, và nút Huỷ có thật trên màn Album.');
}
