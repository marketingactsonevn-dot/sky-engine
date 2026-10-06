/**
 * Gate cho bug 31/08: đổi nguồn video nhưng worker thumbnail vẫn chụp khung của nguồn cũ.
 *
 * Môi trường giả cố ý giữ `readyState = HAVE_METADATA` vài mili-giây sau khi đổi `src`, đúng
 * hành vi WebKit đã gây lỗi. Nếu service không đợi `loadedmetadata` của URL MỚI, ảnh B sẽ mang
 * nội dung của A và phép cuối sẽ đỏ.
 */
import { moMoiTruong } from './dom-that';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function waitFor(read: () => string | null | undefined): Promise<string | null | undefined> {
  for (let i = 0; i < 100; i += 1) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return undefined;
}

async function main(): Promise<void> {
  console.log('\n═══ GATE: THUMBNAIL THEO ĐÚNG NGUỒN VIDEO ═══');
  const { dom, win } = moMoiTruong();
  const proto = win.HTMLMediaElement.prototype as any;
  const assigned = new WeakMap<object, string>();
  const loaded = new WeakMap<object, string>();
  const ready = new WeakMap<object, number>();
  const current = new WeakMap<object, number>();
  /** Khung mà phần tử ĐANG TRÌNH — `<url>@<giây>`; đổi cùng nhịp `seeked`, không cùng nhịp gán. */
  const khungDangTrinh = new WeakMap<object, string>();
  const loadCalls: string[] = [];

  Object.defineProperty(proto, 'src', {
    configurable: true,
    get() {
      const raw = assigned.get(this) ?? '';
      // Getter đã resolve khác chuỗi gán — đúng cái bẫy `worker.src !== url`.
      return raw ? `http://asset.localhost/${encodeURIComponent(raw)}` : '';
    },
    set(value: string) {
      assigned.set(this, String(value));
      // Cố ý CHƯA reset readyState: WebKit có thể còn báo metadata của file trước.
    },
  });
  // `huyWorkerNgay` gỡ src rồi gọi `load()` để media stack nhả tài nguyên — cú load ấy KHÔNG phải
  // một lần nạp nguồn, nên môi trường giả phải quên src đi, không thì đếm thừa một lần «A».
  const removeAttributeGoc = proto.removeAttribute;
  proto.removeAttribute = function (name: string) {
    if (name === 'src') assigned.delete(this);
    return removeAttributeGoc.call(this, name);
  };
  Object.defineProperty(proto, 'readyState', {
    configurable: true,
    get() { return ready.get(this) ?? 0; },
  });
  /* ĐỘ DÀI PHẢI CÓ THẬT. Không khai `duration` thì jsdom trả 0, và `gioiHan` trong service rơi về
     `viec.giay` — tức trần seek bằng đúng mốc đang xin, nên SÀN 0,04 s («0 → 0 không phải một
     cú seek») bị kẹp mất và ô đầu tiên xin ở giây 0. Một phần tử `<video>` thật luôn biết độ dài
     của nó sau `loadedmetadata`; môi trường giả câm chỗ này là môi trường giả nói dối chỗ khác.
     MỘT GIỜ, không phải 120 s: lô LRU bên dưới xin tới giây 200, và một trần ngắn hơn sẽ KẸP cả
     đuôi lô ấy về cùng một mốc — cùng một khung cho nhiều khoá, tức chính cái ca «khung trùng»
     mà phép mới đang canh, dựng ra ở đây bởi dàn cảnh chứ không bởi bệnh. */
  Object.defineProperty(proto, 'duration', { configurable: true, get: () => 3600 });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 160 });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 90 });
  /*
   * ═════════════════════════════════════════════════════════════════════════════════════════════
   * KHUNG ĐANG TRÌNH ĐỔI **SAU** CÚ SEEK, KHÔNG ĐỔI LÚC GÁN `currentTime` (thêm 08/09)
   * ═════════════════════════════════════════════════════════════════════════════════════════════
   * Đây là điều mà môi trường giả cũ KHÔNG mô hình hoá, và vì thế 25 phép cũ mù hẳn với bệnh Boss
   * báo hai lần. Ở WebKit thật, gán `currentTime` chỉ ĐẶT HÀNG một cú seek: phần tử còn trình
   * khung CŨ cho tới khi `seeked` bắn. Bản cũ của môi trường giả cho `drawImage` đọc ngay giá trị
   * vừa gán, nên dù service chụp sớm cỡ nào thì «ảnh» vẫn đúng — một cổng tự trả lời hộ.
   *
   * `khungDangTrinh` là pixel THẬT SỰ đang nằm trên phần tử: chỉ đổi trong cùng nhịp với `seeked`.
   */
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get() { return current.get(this) ?? 0; },
    set(value: number) {
      current.set(this, Number(value));
      // Sau một cú seek thật, WebKit báo `seeked` với readyState ≥ HAVE_CURRENT_DATA — service
      // (5.4) chờ đúng mốc ấy trước khi chụp, nên môi trường giả phải nâng readyState theo.
      setTimeout(() => {
        ready.set(this, win.HTMLMediaElement.HAVE_CURRENT_DATA);
        khungDangTrinh.set(this, `${loaded.get(this) ?? ''}@${Number(value).toFixed(2)}`);
        this.dispatchEvent(new win.Event('seeked'));
      }, 0);
    },
  });
  proto.pause = function () {};
  proto.load = function () {
    const raw = assigned.get(this) ?? '';
    if (!raw) return; // load() lúc gỡ src — không nạp gì cả
    loadCalls.push(raw);
    setTimeout(() => {
      loaded.set(this, raw);
      ready.set(this, win.HTMLMediaElement.HAVE_METADATA);
      // Nguồn mới nạp thì phần tử chưa trình khung nào — mọi cú chụp trước cú seek đầu là khung
      // của nguồn TRƯỚC, đúng bug 31/08 mà phép «hai video khác nhau» đang canh.
      khungDangTrinh.set(this, `${raw}@init`);
      this.dispatchEvent(new win.Event('loadedmetadata'));
      /*
       * ═══════════════════════════════════════════════════════════════════════════════════════
       * `loadeddata` PHẢI BẮN — trước 09/09 môi trường giả này KHÔNG BAO GIỜ bắn nó (thêm 09/09)
       * ═══════════════════════════════════════════════════════════════════════════════════════
       * Bản cũ dừng ở `loadedmetadata` và để `readyState` nằm im ở 1 cho tới cú seek đầu tiên.
       * Hệ quả không ai thấy cho tới khi bản sửa hiệu năng 09/09 cắm một cú chờ HAVE_CURRENT_DATA
       * vào `layWorker`: trong jsdom cú chờ ấy LUÔN hết hạn, nên cổng đo ĐƯỜNG LUI chứ không đo
       * đường mà app thật đi. Same family as §C-46 of `docs/BAY-FAST-CUT.md`: a fake environment
       * that is silent here lies somewhere else (the same sentence written for `duration` above).
       *
       * Ở WebKit thật, khoảng cách `loadedmetadata` → `loadeddata` đo được là 3-9 ms trên cả năm
       * nguồn của `chay-do-veanh.mjs` (có 4K 58 MB). 3 ms ở đây là mô hình của khoảng ấy.
       *
       * KHÔNG đụng `khungDangTrinh`: `loadeddata` nói «đã có MỘT khung», và khung ấy vẫn là khung
       * mở đầu `@init` — chưa phải khung của giây đang xin. Cửa «mỗi ô một khung của chính nó»
       * (§C-46 of `docs/BAY-FAST-CUT.md`) therefore keeps its teeth: a capture before the seek still
       * gives `@init` and is still red.
       */
      setTimeout(() => {
        if (loaded.get(this) !== raw) return; // đã nạp nguồn khác chen ngang
        ready.set(this, win.HTMLMediaElement.HAVE_CURRENT_DATA);
        this.dispatchEvent(new win.Event('loadeddata'));
      }, 3);
    }, 8);
  };

  let frameSource = '';
  const canvasProto = win.HTMLCanvasElement.prototype as any;
  canvasProto.getContext = function () {
    return {
      fillRect() {},
      // Vẽ = chép KHUNG ĐANG TRÌNH, không phải «giây vừa xin». Xem khối `khungDangTrinh` ở trên.
      drawImage(video: object) { frameSource = khungDangTrinh.get(video) ?? ''; },
      /* PIXEL PHẢI PHỤ THUỘC KHUNG. Bản cũ trả một mảng 4 byte CỐ ĐỊNH, nên `coNoiDung` luôn xanh
         và vân tay khung (bản sửa 08/09) không có gì để phân biệt — cổng sẽ mù đúng chỗ vừa vá.
         Ở đây mỗi khung sinh một dải byte riêng, không byte nào bằng 0 để `coNoiDung` vẫn nhận. */
      getImageData() {
        let h = 2166136261;
        for (let i = 0; i < frameSource.length; i += 1) h = Math.imul(h ^ frameSource.charCodeAt(i), 16777619);
        const d = new Uint8ClampedArray(160 * 90 * 4);
        for (let i = 0; i < d.length; i += 4) {
          const x = (h ^ (i * 2654435761)) >>> 0;
          d[i] = 40 + (x & 63); d[i + 1] = 40 + ((x >>> 8) & 63); d[i + 2] = 40 + ((x >>> 16) & 63); d[i + 3] = 255;
        }
        return { data: d };
      },
    };
  };
  canvasProto.toDataURL = function () { return `data:image/jpeg,${encodeURIComponent(frameSource)}`; };
  /* ĐƯỜNG CHÍNH TỪ 04/09: `toBlob` + `createObjectURL`. Blob giả mang tên nguồn để phép «hai video
     khác nhau cho hai thumbnail khác nhau» vẫn đọc được nguồn từ chính URL trả về. */
  canvasProto.toBlob = function (cb: (b: unknown) => void) { cb({ nguon: frameSource }); };
  /* SỔ objectURL — phép «tạo == thu hồi». blob: URL không tự chết như dataURL: LRU đuổi, gỡ nguồn,
     dọn sạch đều phải nhả; jsdom không có DevTools nên đây là con số duy nhất nói được «có rò không». */
  let daTao = 0;
  let daNha = 0;
  const dangSong = new Set<string>();
  const taoUrl = (b: any) => {
    daTao += 1;
    const u = `blob:thumb/${daTao}/${encodeURIComponent(String(b?.nguon ?? ''))}`;
    dangSong.add(u);
    return u;
  };
  const nhaUrl = (u: string) => { if (dangSong.delete(u)) daNha += 1; };
  // Service gọi `URL` trần (global của Node), không phải `win.URL` — đè cả hai cho chắc.
  win.URL.createObjectURL = taoUrl;
  win.URL.revokeObjectURL = nhaUrl;
  (globalThis as any).URL.createObjectURL = taoUrl;
  (globalThis as any).URL.revokeObjectURL = nhaUrl;

  const thumbs = await import('../../src/cut/services/thumbnailService');
  const A = { url: 'asset://localhost/A.mov', path: '/media/A.mov' };
  const B = { url: 'asset://localhost/B.mov', path: '/media/B.mov' };
  const keyA = thumbs.thumbKey(A.path, 0);
  const keyB = thumbs.thumbKey(B.path, 0);

  thumbs.requestThumb(A, 0, 0);
  const imageA = await waitFor(() => thumbs.getThumb(keyA));
  thumbs.requestThumb(B, 0, 0);
  const imageB = await waitFor(() => thumbs.getThumb(keyB));

  check('nguồn A có thumbnail', typeof imageA === 'string');
  check('nguồn B có thumbnail', typeof imageB === 'string');
  check(
    'hai video khác nhau cho hai thumbnail khác nhau',
    imageA !== imageB && String(imageA).includes('A.mov') && String(imageB).includes('B.mov'),
    `A=${imageA} B=${imageB}`,
  );
  check(
    'worker nạp đúng hai URL theo thứ tự',
    loadCalls.length === 2 && loadCalls[0] === A.url && loadCalls[1] === B.url,
    loadCalls.join(' → '),
  );
  check('ô ảnh là blob: URL (toBlob + createObjectURL), không phải dataURL',
    String(imageA).startsWith('blob:') && String(imageB).startsWith('blob:'));

  // ── objectURL: tạo == thu hồi qua cả ba cửa ra (LRU đuổi · gỡ nguồn · dọn sạch) ─────────────
  console.log('\n═══ objectURL: tạo == thu hồi (hiệu năng 04/09) ═══');
  const TRAN = thumbs.TRAN_CACHE;
  // Đẩy đúng TRAN ô nữa của B (mốc giây khác nhau) ⇒ cache vượt trần 2 ⇒ LRU phải đuổi A@0 và B@0.
  for (let i = 1; i <= TRAN; i += 1) thumbs.requestThumb(B, i, 0);
  const cuoi = await waitFor(() => thumbs.getThumb(thumbs.thumbKey(B.path, TRAN)));
  check('ô cuối của lô LRU có ảnh', typeof cuoi === 'string');
  check(`LRU đuổi đúng 2 ô cũ nhất (A@0, B@0) khi vượt trần ${TRAN}`,
    thumbs.getThumb(keyA) === undefined && thumbs.getThumb(keyB) === undefined);
  check('ô bị LRU đuổi được revokeObjectURL ngay (đã nhả == 2)', daNha === 2, `đã nhả ${daNha}`);
  check(`số blob: URL còn sống == trần ${TRAN}`, dangSong.size === TRAN, `${dangSong.size}`);

  thumbs.clearThumbsFor(B.path);
  check('gỡ nguồn B nhả toàn bộ URL của B (không rò blob)', dangSong.size === 0, `${dangSong.size} còn sống`);

  // Nạp lại một ô rồi dọn sạch — cửa thứ ba.
  thumbs.requestThumb(A, 0, 0);
  const laiA = await waitFor(() => thumbs.getThumb(keyA));
  check('sau dọn theo nguồn vẫn chụp lại được', typeof laiA === 'string');
  thumbs.clearThumbs();
  check('clearThumbs nhả nốt', dangSong.size === 0, `${dangSong.size} còn sống`);
  check('TỔNG: objectURL tạo == thu hồi', daTao === daNha && daTao > 0, `tạo ${daTao} · nhả ${daNha}`);

  // ── đang phát thì không chụp; dừng phát thì hàng chờ tự chạy lại ──────────────────────────
  console.log('\n═══ không chụp khi timeline đang phát ═══');
  thumbs.setDangPhat(true);
  thumbs.requestThumb(A, 2, 0);
  await new Promise((r) => setTimeout(r, 60));
  check('đang phát: ô xin thêm chưa được chụp', thumbs.getThumb(thumbs.thumbKey(A.path, 2)) === undefined);
  thumbs.setDangPhat(false);
  const sauDung = await waitFor(() => thumbs.getThumb(thumbs.thumbKey(A.path, 2)));
  check('dừng phát: hàng chờ tự chạy lại và có ảnh', typeof sauDung === 'string');
  thumbs.clearThumbs();
  check('TỔNG (sau phép đang phát): objectURL tạo == thu hồi', daTao === daNha, `tạo ${daTao} · nhả ${daNha}`);

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // MỖI CLIP MỘT KHUNG CỦA CHÍNH NÓ — bệnh Boss báo 07/09 rồi báo lại 08/09
  // ══════════════════════════════════════════════════════════════════════════════════════════
  // Nguyên văn: «thumbnail của video size ngang hiện trên timeline cũng tiếp tục quay lại lỗi cũ»
  // — ô ảnh là một hình chữ nhật ĐEN có chấm xám nhỏ ở giữa.
  //
  // 25 PHÉP CŨ XANH TRONG KHI APP HỎNG, VÀ ĐÂY LÀ KHOẢNG CÁCH. Chúng hỏi «hai NGUỒN khác nhau có
  // ra hai ảnh khác nhau không» (bug 31/08) và không bao giờ hỏi «hai GIÂY khác nhau của CÙNG một
  // nguồn thì sao». Mà đường hỏng nằm đúng ở đó: sau ô ảnh đầu tiên, phần tử worker đứng ở
  // readyState 4 vĩnh viễn, nên `choTrangThaiMedia(v, HAVE_CURRENT_DATA, …)` — vốn mở đầu bằng
  // `if (v.readyState >= readyState) return Promise.resolve(true)` — trả về NGAY, trước cả khi cú
  // seek kịp bắt đầu. Khung chụp được là khung CŨ.
  //
  // ĐO ĐƯỢC TRONG WKWEBVIEW THẬT (`scripts/tukiem/chay-do-thumb.mjs`): một thang xám sáu bậc bốn
  // giây (20·60·100·140·180·220 trên 255) cắt thành bốn clip ở giây 0/6/12/18 cho bốn ô ảnh có
  // `lumaTb` = 19,06 · 19,06 · 19,06 · 19,06 — cả bốn là khung giây 0. Sau bản sửa: 19 · 68 · 150
  // · 188, tức đúng bốn bậc. Và đó cũng là lý do «nguồn ngang hỏng, nguồn dọc ổn»: nguồn ngang
  // của Boss mở màn bằng một cú fade từ đen, rồi MỌI clip của nó thừa kế đúng khung đen ấy.
  //
  // ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT — xem báo cáo: trả `choSeek` về `choTrangThaiMedia` cũ ⇒ ba phép
  // dưới đây ĐỎ.
  console.log('\n═══ mỗi clip một khung của CHÍNH NÓ (không thừa kế khung của clip trước) ═══');
  {
    thumbs.clearThumbs();
    const giay = [0, 6, 12, 18];
    /** Giây mà service THỰC SỰ phải chụp: sàn 0,04 s cho mốc 0 (0 → 0 không phải một cú seek). */
    const giayMongDoi = ['0.04', '6.00', '12.00', '18.00'];
    const anh: string[] = [];
    for (const g of giay) {
      thumbs.requestThumb(A, g, 0);
      const u = await waitFor(() => thumbs.getThumb(thumbs.thumbKey(A.path, g)));
      anh.push(typeof u === 'string' ? u : '(không có)');
    }
    const giayDo = anh.map((u) => {
      const m = /@([0-9.]+)$/.exec(decodeURIComponent(u));
      return m ? m[1] : '?';
    });
    check('bốn ô của cùng một nguồn đều có ảnh', anh.every((u) => u.startsWith('blob:')), anh.join(' · '));
    check(
      'bốn ô là BỐN ảnh khác nhau (không ô nào thừa kế khung của ô trước)',
      new Set(anh).size === 4,
      `${new Set(anh).size} ảnh riêng biệt trên 4`,
    );
    check(
      'mỗi ô mang ĐÚNG giây của clip mình (0,04 · 6 · 12 · 18)',
      giayDo.join(',') === giayMongDoi.join(','),
      `đo được ${giayDo.join(' · ')} — mong đợi ${giayMongDoi.join(' · ')}`,
    );
    thumbs.clearThumbs();
    check('TỔNG (sau phép mỗi-clip-một-khung): objectURL tạo == thu hồi', daTao === daNha, `tạo ${daTao} · nhả ${daNha}`);
  }


  // ══════════════════════════════════════════════════════════════════════════════════════════
  // MỌI THẺ TRÊN TIMELINE ĐỀU CÓ HÌNH (lỗi ④ của Đại ca, 04/09 chiều)
  // ══════════════════════════════════════════════════════════════════════════════════════════
  // Nguyên văn: «Các layer video hay overlay đang bị mất hình thumbnail; chỉ khi tôi split một
  // source ra thì thumbnail mới hiện ở từng clip.»
  //
  // Phần trên của gate này chứng minh DỊCH VỤ chụp đúng khung của đúng nguồn. Nó không bao giờ
  // đỏ vì lỗi ④, và đó chính là chỗ lỗi lọt qua: dịch vụ chưa từng được HỎI. `SegmentCard` khoá
  // `showThumb` bằng `!isSourceBar`, nên nguồn chưa cắt (một THANH NGUỒN) không gọi hook lần nào;
  // cắt nó ra thì các mảnh là clip thường và ảnh hiện — đúng câu «chỉ khi split».
  //
  // Nên phép ở đây hỏi ở tầng THẺ, trên `<Timeline>` thật, với ĐÚNG cảnh Đại ca mô tả: một nguồn
  // vừa nạp, chưa cắt lần nào, cộng một overlay ẢNH.
  //
  // ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: trả lại `&& !isSourceBar` vào `showThumb` ⇒ phép thanh nguồn ĐỎ;
  // trả lại `<ImageIcon>` thay ảnh thật ⇒ phép overlay ĐỎ. Hai phép độc lập, hai chỗ sửa khác nhau.
  console.log('\n═══ lỗi ④: thanh nguồn CHƯA CẮT và overlay ẢNH đều phải có hình ═══');
  {
    const g: any = globalThis;
    g.IS_REACT_ACT_ENVIRONMENT = false;
    win.Element.prototype.scrollTo = function () {};
    win.requestAnimationFrame = (cb: any) => setTimeout(() => cb(Date.now()), 0);
    win.cancelAnimationFrame = (id: any) => clearTimeout(id);
    g.requestAnimationFrame = win.requestAnimationFrame;
    g.cancelAnimationFrame = win.cancelAnimationFrame;
    Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1400, configurable: true });
    Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 240, configurable: true });

    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { useStore } = await import('../../src/cut/store/useStore');
    const { Timeline } = await import('../../src/cut/components/Timeline/Timeline');

    const tick = () => new Promise((r) => setTimeout(r, 0));
    const nhip = async () => { await tick(); await tick(); };

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);
    root.render(React.createElement(Timeline));
    for (let i = 0; i < 200 && host.querySelectorAll('*').length < 20; i += 1) await tick();

    const NG = { path: A.path, name: 'A.mov', sizeBytes: 30_000_000 };
    const st = useStore.getState();
    st.clearAll();
    st.setSourceRef(NG);
    st.setProbe({
      durationSec: 120, startTimeSec: 0, sizeBytes: 30_000_000, formatName: 'mov,mp4',
      bitrateBps: 0, streams: [], video: { width: 1920, height: 1080, fps: 30 },
    } as never);
    st.setVideoSource(A.url, NG.name, 120);
    /* NGUỒN VỪA NẠP, CHƯA AI CẮT — `loadSourceClip` đẻ đúng một THANH NGUỒN, không phải clip. */
    useStore.getState().loadSourceClip(NG.name, 120);
    useStore.getState().addOverlay({
      id: 'ov-anh', type: 'image', contentUrl: 'blob:overlay-logo',
      startTime: 5, duration: 20, positionX: 50, positionY: 20, opacity: 1,
    } as never);
    await nhip();
    /* ZOOM 100 = 16,9 px/s. Hai điều kiện phải cùng đúng và chúng KÉO NGƯỢC NHAU, nên con số này
       không tuỳ tiện: thẻ phải rộng hơn `THUMB_CARD_PX` (200 px — hẹp hơn thì thẻ CỐ Ý bỏ ảnh, và
       một phép đỏ vì thẻ quá hẹp là phép nói dối về lỗi ④), mà cửa sổ nhìn cũng phải với tới được
       overlay ở giây 5. Ở zoom 200 (3.577 px/s) cửa sổ 1400 px chỉ nhìn được 0,39 s đầu và khối
       overlay bị ảo hoá ra khỏi DOM — đo được, và đã làm lượt chạy đầu của phép này đỏ oan.
       Ở đây: thanh nguồn 120 s × 16,9 = 2.030 px (thừa ngưỡng ảnh), cửa sổ thấy tới giây 82. */
    for (let i = 0; i < 4 && useStore.getState().timelineZoom !== 100; i += 1) {
      useStore.getState().setTimelineZoom(100);
      await nhip();
    }
    check('dàn cảnh: khối overlay đã lên lane (không bị ảo hoá ra khỏi cửa sổ nhìn)',
      Boolean(host.querySelector('[data-overlay-id="ov-anh"]')));

    const thanhNguon = useStore.getState().segments.find((x) => x.isSource);
    check('dàn cảnh: timeline đang có ĐÚNG một thanh nguồn, chưa cắt lần nào',
      Boolean(thanhNguon) && useStore.getState().segments.length === 1);

    const theNguon = () => host.querySelector(`[data-seg-id="${thanhNguon?.id}"]`);
    check('dàn cảnh: thẻ thanh nguồn đã lên DOM', Boolean(theNguon()));

    /* Ảnh về theo hàng đợi bất đồng bộ (đúng như trong app), nên đợi nó chứ đừng đọc ngay. */
    let anhNguon: Element | null = null;
    for (let i = 0; i < 200 && !anhNguon; i += 1) {
      anhNguon = theNguon()?.querySelector('img') ?? null;
      if (!anhNguon) await new Promise((r) => setTimeout(r, 5));
    }
    check(
      '[lỗi ④] THANH NGUỒN chưa cắt vẫn đeo ô ảnh khung đầu',
      Boolean(anhNguon) && String(anhNguon?.getAttribute('src') ?? '').startsWith('blob:'),
      `src = ${anhNguon?.getAttribute('src') ?? '(không có <img> nào)'}`,
    );

    /* ══════════════════════════════════════════════════════════════════════════════════════
       Ô ẢNH PHẢI ĐÚNG TỈ LỆ NGUỒN — cả khi trần bề rộng cắn (Boss 08/09)
       ══════════════════════════════════════════════════════════════════════════════════════
       Dàn cảnh trên đã là 1920×1080, tức ĐÚNG ca hỏng, mà 22 phép cũ vẫn xanh: chúng chỉ hỏi
       «có <img> không» và «src có phải blob không», không hỏi ô ấy hình thù ra sao.

       Lỗi: bề rộng suy từ tỉ lệ rồi bị trần `THUMB_W_MAX_PX` = 96 chặn (16:9 đáng lẽ 142), còn
       bề cao thì cứng 80 — ô hoá ra 1,20 trong khi ảnh 1,78, và `object-cover` xén mất 32% bề
       ngang. Nguồn DỌC không bao giờ chạm trần nên nửa số ca vẫn đẹp, và lỗi sống sót.

       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: trả `height` về `inset-y-1` (bỏ bề cao inline) ⇒ phép này đỏ
       vì không đọc được `height`; giữ bề cao 80 cứng ⇒ đỏ vì tỉ lệ ra 1,20 ≠ 1,78. */
    {
      const el = anhNguon as HTMLElement | null;
      const w = el ? parseFloat(el.style.width) : NaN;
      const h = el ? parseFloat(el.style.height) : NaN;
      const tiLeNguon = 1920 / 1080;
      const tiLeO = w / h;
      check(
        'ô ảnh khai CẢ bề rộng LẪN bề cao (bề cao không còn dính hai mép thẻ)',
        Number.isFinite(w) && Number.isFinite(h),
        `width=${el?.style.width || '(trống)'} · height=${el?.style.height || '(trống)'}`,
      );
      check(
        'ô ảnh ĐÚNG tỉ lệ nguồn 16:9 — trần bề rộng không được biến nó thành ô xén',
        Number.isFinite(tiLeO) && Math.abs(tiLeO - tiLeNguon) / tiLeNguon < 0.02,
        `ô ${w}×${h} = ${Number.isFinite(tiLeO) ? tiLeO.toFixed(3) : '?'} · nguồn ${tiLeNguon.toFixed(3)}`,
      );
      check(
        'trần bề rộng VẪN có hiệu lực (chữ còn chỗ) — ô không phình quá 96',
        Number.isFinite(w) && w <= 96,
        `rộng ${w}`,
      );
    }

    const anhOverlay = host.querySelector('[data-overlay-thumb="ov-anh"]');
    check(
      '[lỗi ④] OVERLAY ẢNH lấy CHÍNH ảnh của nó làm hình, không phải một biểu tượng chung',
      anhOverlay?.getAttribute('src') === 'blob:overlay-logo',
      `src = ${anhOverlay?.getAttribute('src') ?? '(vẫn là glyph)'}`,
    );

    /* ĐỐI CHỨNG NGƯỢC: overlay CHỮ KHÔNG được đẻ ra một ô ảnh — chữ đã nằm ngay cạnh đó, in hai
       lần cùng một thứ là thừa, và một `<img src="">` là một lần media error. */
    useStore.getState().addOverlay({
      id: 'ov-chu', type: 'text', text: 'Một dòng chữ',
      startTime: 40, duration: 10, positionX: 50, positionY: 80, fontSize: 24, opacity: 1,
    } as never);
    await nhip();
    check('[đối chứng ngược] overlay CHỮ vẫn chỉ là một glyph, không sinh <img>',
      !host.querySelector('[data-overlay-thumb="ov-chu"]'));

    /* ══════════════════════════════════════════════════════════════════════════════════════
       KHÔNG Ô ẢNH NÀO TRÊN MÀN ĐƯỢC TRỎ VÀO MỘT blob: URL ĐÃ THU HỒI (08/09)
       — cùng luật «thôi thu hồi objectURL đang dùng» mà audit vòng 2 đã chữa cho Album
       ══════════════════════════════════════════════════════════════════════════════════════
       `ghiCache` đuổi LRU bằng `revokeObjectURL` NGAY và KHÔNG `baoTin` cho khoá bị đuổi — nên
       thẻ đang mounted giữ nguyên `src` đã chết trong DOM và không có đường nào tự chữa
       (`useSegmentThumbnail` chỉ xin lại khi deps đổi). Đo trong WKWebView thật: sau khi cache
       vượt trần, 8/8 ô ảnh trên màn có `fetch(src)` ném «Load failed».
       Phép cũ chỉ đếm tạo == thu hồi — một sổ CÂN BẰNG vẫn cân bằng khi ta thu hồi nhầm ô đang
       bày, nên nó mù hẳn với ca này. Phép ở đây hỏi DOM, không hỏi sổ.
       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: trả `ghiCache` về `cache.keys().next().value` ⇒ phép này ĐỎ. */
    {
      const truocNha = daNha;
      const tran = thumbs.TRAN_CACHE;
      for (let i = 1; i <= tran + 20; i += 1) thumbs.requestThumb(A, 100 + i * 0.01, 0);
      const khoaCuoi = thumbs.thumbKey(A.path, 100 + (tran + 20) * 0.01);
      for (let i = 0; i < 4000 && thumbs.getThumb(khoaCuoi) === undefined; i += 1) {
        await new Promise((r) => setTimeout(r, 2));
      }
      await nhip();
      const srcTrenMan = [...host.querySelectorAll('img')]
        .map((e) => e.getAttribute('src') ?? '')
        // Chỉ xét URL do CHÍNH service đẻ ra: `blob:overlay-logo` của overlay không thuộc sổ này.
        .filter((u) => u.startsWith('blob:thumb/'));
      const chet = srcTrenMan.filter((u) => !dangSong.has(u));
      check(
        `[LRU] trần vẫn có hiệu lực — cache đã thật sự đuổi (nhả thêm ${daNha - truocNha} ô)`,
        daNha > truocNha,
      );
      check('[LRU] có ít nhất một ô ảnh đang bày để hỏi', srcTrenMan.length > 0, `${srcTrenMan.length} ô`);
      check(
        '[LRU] KHÔNG ô ảnh nào trên màn trỏ vào blob: URL đã bị thu hồi',
        chet.length === 0,
        `${chet.length}/${srcTrenMan.length} ô đang bày một URL đã chết`,
      );
    }

    root.unmount();
    host.remove();
  }

  // ══════════════════════════════════════════════════════════════════════════════════════════
  // DẢI FILMSTRIP LIÊN TỤC — mỗi ô một thời điểm KHÁC NHAU, mật độ theo zoom,
  // §22 (cache · zoom không treo · playhead không sinh lại), §26 (không hở, cover, fill cao)
  // ══════════════════════════════════════════════════════════════════════════════════════════
  //
  // BA ĐIỀU LÀM CHO KHỐI NÀY KHÁC MỘT BÀI TEST TRANG TRÍ:
  //
  //   · A RULER INDEPENDENT OF THE OBJECT (§C-47 of `docs/BAY-FAST-CUT.md`). Không một phép nào dưới đây gọi lại `tinhDaiAnh` để so
  //     với chính nó. Con số được phán là GIÂY MÀ PHẦN TỬ `<video>` THẬT SỰ ĐÃ TRÌNH: môi trường
  //     giả ở đầu file dán `@<giây>` vào chính pixel (`khungDangTrinh`), pixel đi vào vân tay,
  //     vân tay đi vào blob, và blob: URL mang chuỗi ấy ra tới thuộc tính `src` trên DOM. Gate
  //     đọc ngược từ DOM về. Công thức của mã có sai thì con số này vẫn nói thật.
  //
  //   · MOUNT UNDER `StrictMode` (§C-45 of `docs/BAY-CHUNG.md`). `main.tsx` bọc `<App>` trong StrictMode, nên mọi
  //     effect chạy mount → dọn → mount lại ngay lần mở đầu tiên. Dải này xin ảnh TRONG effect và
  //     rút đơn trong lượt dọn — đúng lớp lỗi mà một bàn đo không-StrictMode mù hẳn.
  //
  //   · ĐỐI CHỨNG DƯƠNG TRƯỚC MỖI KẾT LUẬN. «Không ô nào trùng ô nào» là một câu ra XANH rất dễ:
  //     0 ô cũng không trùng, 1 ô cũng không trùng. Nên trước nó là một phép hỏi «máy đo có đếm
  //     được ô không», và một dải ĐỐI CHỨNG cố ý dựng hai ô cùng một giây để chứng minh máy đo
  //     BẮT ĐƯỢC trùng khi có trùng.
  //
  // ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT — xem báo cáo mũi A: (a) ép `tinhDaiAnh` cho mọi ô cùng `startTime`
  // ⇒ đỏ phép «N ô là N thời điểm khác nhau» + phép mật độ; (b) bỏ thang nhị phân, chia đều clip
  // theo N ⇒ đỏ ba phép dùng-lại-cache; (c) trả `cancelPending` về bản rút thẳng theo khoá ⇒ đỏ
  // phép «hai clip chung khoá».
  console.log('\n═══ dải filmstrip: N ô = N thời điểm KHÁC NHAU, mật độ đổi theo zoom ═══');
  {
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { Filmstrip } = await import('../../src/cut/components/Timeline/Filmstrip');

    const C = { url: 'asset://localhost/C.mov', path: '/media/C.mov' };
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const nhip = async () => { await tick(); await tick(); await tick(); };

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const root = createRoot(host);

    /** Mount y hệt `main.tsx`: qua `StrictMode`, tức có một lượt dọn effect thật. */
    const ve = async (node: unknown): Promise<void> => {
      root.render(React.createElement(React.StrictMode, null, node as never));
      await nhip();
    };
    const dai = (props: Record<string, unknown>) => React.createElement(Filmstrip as never, props as never);

    const anhTrong = (goc: Element | null): HTMLImageElement[] =>
      goc ? ([...goc.querySelectorAll('img[data-filmstrip-o]')] as HTMLImageElement[]) : [];
    /** GIÂY MÀ PHẦN TỬ ĐÃ TRÌNH, đọc ngược từ `src` — xem lý do ở đầu khối. */
    const giayDaTrinh = (el: Element): number => {
      const m = /@([0-9.]+)$/.exec(decodeURIComponent(el.getAttribute('src') ?? ''));
      return m ? Number(m[1]) : Number.NaN;
    };
    const choXong = async (goc: () => Element | null, lan = 3000): Promise<boolean> => {
      for (let i = 0; i < lan; i += 1) {
        const g = goc();
        if (g && g.querySelectorAll('[data-filmstrip-cho]').length === 0 && anhTrong(g).length > 0) {
          return true;
        }
        await new Promise((r) => setTimeout(r, 2));
      }
      return false;
    };

    const GOC = {
      sourceUrl: C.url,
      sourcePath: C.path,
      startTime: 8,
      endTime: 24,
      heightPx: 48,
      aspectRatio: 16 / 9,
      floorSec: 0,
    };
    const daiHost = () => host.querySelector('[data-filmstrip]');

    // ── ① mức zoom thưa: máy đo phải đếm được ô, và mỗi ô phải tốn ĐÚNG một lần mã hoá ────────
    thumbs.clearThumbs();
    let moc = daTao;
    await ve(dai({ ...GOC, pixelsPerSecond: 20 }));
    const xong20 = await choXong(daiHost);
    const o20 = anhTrong(daiHost());
    const tao20 = daTao - moc;
    check(
      '[đối chứng dương] máy đo ĐẾM ĐƯỢC ô trên dải (0 ô thì mọi kết luận dưới đây là rỗng)',
      xong20 && o20.length > 1,
      `${o20.length} ô · dải ${xong20 ? 'đã xong' : 'CÒN Ô TRỐNG'}`,
    );
    check(
      '[đối chứng dương] sổ objectURL có nhúc nhích — mỗi ô đúng một lần mã hoá',
      tao20 === o20.length && tao20 > 0,
      `${tao20} lần tạo / ${o20.length} ô`,
    );

    // ── ② ĐỔI ZOOM ⇒ ĐỔI MẬT ĐỘ, và một nửa số ô cũ phải được DÙNG LẠI ────────────────────────
    moc = daTao;
    await ve(dai({ ...GOC, pixelsPerSecond: 40 }));
    await choXong(daiHost);
    const o40 = anhTrong(daiHost());
    const tao40 = daTao - moc;
    moc = daTao;
    await ve(dai({ ...GOC, pixelsPerSecond: 80 }));
    const xong80 = await choXong(daiHost);
    const o80 = anhTrong(daiHost());
    const tao80 = daTao - moc;
    check(
      'mật độ ô TĂNG theo zoom (20 → 40 → 80 px/s, cùng một clip)',
      o20.length < o40.length && o40.length < o80.length,
      `${o20.length} → ${o40.length} → ${o80.length} ô`,
    );
    check(
      'zoom VÀO một bát độ chỉ mã hoá phần ô MỚI — phần trùng lưới dùng lại cache (§22)',
      tao40 === o40.length - o20.length && tao80 === o80.length - o40.length,
      `20→40: tạo ${tao40} cho ${o40.length - o20.length} ô mới · 40→80: tạo ${tao80} cho ${o80.length - o40.length} ô mới`,
    );

    // ── ③ N Ô LÀ N THỜI ĐIỂM KHÁC NHAU ──────────────────────────────────────────────
    const giay80 = o80.map(giayDaTrinh);
    check(
      'dàn cảnh: dải đông nhất đã lấp đủ ô để hỏi',
      xong80 && giay80.length >= 8 && giay80.every((g) => Number.isFinite(g)),
      `${giay80.length} ô · giây đọc được: ${giay80.join(' ')}`,
    );
    check(
      'N ô ảnh là N THỜI ĐIỂM KHÁC NHAU — không ô nào lặp lại ô nào (§3)',
      new Set(giay80.map((g) => g.toFixed(2))).size === giay80.length,
      `${new Set(giay80.map((g) => g.toFixed(2))).size} thời điểm riêng biệt trên ${giay80.length} ô`,
    );
    check(
      'các ô đi THEO THỨ TỰ THỜI GIAN từ trái sang phải (dải đọc được diễn biến cảnh)',
      giay80.every((g, i) => i === 0 || g > giay80[i - 1]),
      giay80.join(' · '),
    );
    check(
      'dải nằm TRONG cửa sổ nguồn của clip (8 → 24 s), không lấy khung ngoài clip',
      giay80.every((g) => g >= GOC.startTime - 1e-6 && g < GOC.endTime),
      `${giay80[0]} … ${giay80[giay80.length - 1]}`,
    );

    // ── ④ §26: KHÔNG HỞ GIỮA CÁC Ô · một ô = một khung nguồn nguyên vẹn (contain) · cao trọn dải ──
    const hinh = o80.map((el) => ({
      trai: parseFloat(el.style.left),
      rong: parseFloat(el.style.width),
      fit: el.style.objectFit,
      cao: el.style.height,
    }));
    check(
      '[đối chứng dương] đọc được hình học của ô (left/width có số thật)',
      hinh.length > 1 && hinh.every((h) => Number.isFinite(h.trai) && h.rong > 0),
      `${hinh.length} ô · ô đầu ${hinh[0]?.trai}px rộng ${hinh[0]?.rong}px`,
    );
    const khe = hinh
      .slice(1)
      .map((h, i) => Math.abs(h.trai - (hinh[i].trai + hinh[i].rong)))
      .filter((d) => d > 0.01);
    check(
      'KHÔNG HỞ giữa các ô — mép phải ô này là mép trái ô kia (§26)',
      khe.length === 0,
      `${khe.length} khe hở, lớn nhất ${khe.length ? Math.max(...khe).toFixed(3) : 0}px`,
    );
    /* LUẬT 25/09 THAY «COVER + BƯỚC TRÒN NHỊ PHÂN». Luật cũ cho ô rộng `bước × pps` với bước làm tròn
       về bậc nhị phân gần nhất, rồi `cover` xén phần lệch — tới 29 % bề ngang (bản cài 2.7: 99×62 cho
       16:9, 25×62 cho 9:16). Phép cũ hỏi «có phải cover không», tức canh ĐÚNG cái xén ấy. Nay: hộp ô
       rộng đúng `cao × tỉ lệ nguồn`, ảnh contain ⇒ trọn khung, kín hộp.
       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: `Filmstrip.tsx` + `tinhDaiAnh` của HEAD cũ ⇒ hai phép dưới ĐỎ (cover;
       ô 80 px = 1,667 so 1,778). */
    check(
      'ô ảnh dùng object-fit CONTAIN và cao trọn dải — trọn khung, không xén, không giãn (§26)',
      hinh.every((h) => h.fit === 'contain' && h.cao === '100%'),
      `fit=${hinh[0]?.fit} · cao=${hinh[0]?.cao}`,
    );
    {
      const rongKhung = GOC.heightPx * GOC.aspectRatio;
      const lechO = hinh.filter((h) => !(Math.abs(h.rong - rongKhung) / rongKhung <= 0.01));
      check(
        `mỗi ô ĐÚNG MỘT KHUNG NGUỒN: rộng = cao dải × tỉ lệ (${GOC.heightPx} × 16/9 = ${rongKhung.toFixed(2)} px, ±1 %)`,
        hinh.length > 1 && lechO.length === 0,
        `${lechO.length}/${hinh.length} ô lệch: ${lechO.slice(0, 4).map((h) => h.rong.toFixed(2)).join(' · ')}`,
      );
    }

    // ── ⑤ ZOOM RA KHÔNG GIẢI MÃ LẦN NÀO · PLAYHEAD KHÔNG SINH LẠI (§22) ───────────────────────
    moc = daTao;
    await ve(dai({ ...GOC, pixelsPerSecond: 20 }));
    await choXong(daiHost);
    check(
      'zoom RA về mức cũ: 0 lần mã hoá — lưới nhị phân trả lại đúng bộ ô đã có (§22)',
      daTao - moc === 0,
      `tạo thêm ${daTao - moc}`,
    );

    moc = daTao;
    const soTruocPlayhead = anhTrong(daiHost()).length;
    /* PLAYHEAD CHẠY = thẻ cha vẽ lại liên tục. Đổi một prop KHÔNG liên quan (className) để lượt
       vẽ lại là THẬT — nếu chỉ render y nguyên props thì `React.memo` chặn ngay từ cửa và phép
       này chỉ chứng minh được cái memo, không chứng minh được `useMemo` bên trong. */
    for (let i = 0; i < 24; i += 1) {
      await ve(dai({ ...GOC, pixelsPerSecond: 20, className: i % 2 ? 'opacity-100' : undefined }));
    }
    await nhip();
    check(
      'playhead chạy (24 lượt vẽ lại) KHÔNG sinh lại một ô nào — §22',
      daTao - moc === 0 && anhTrong(daiHost()).length === soTruocPlayhead,
      `tạo thêm ${daTao - moc} · ô ${anhTrong(daiHost()).length}/${soTruocPlayhead}`,
    );

    // ── ⑥ KÉO TAY TRIM: lưới neo vào nguồn nên điểm vào đổi cũng không đốt cả dải ─────────────
    moc = daTao;
    await ve(dai({ ...GOC, startTime: 8.6, endTime: 12.6, pixelsPerSecond: 80 }));
    const xongLech = await choXong(daiHost);
    const oLech = anhTrong(daiHost());
    const giayLech = oLech.map(giayDaTrinh);
    check(
      'clip có điểm vào LỆCH LƯỚI: ô mở dải lấy đúng KHUNG VÀO của clip (8,60 s)',
      xongLech && giayLech.length > 1 && Math.abs(giayLech[0] - 8.6) < 0.005,
      `ô đầu ở giây ${giayLech[0]} · cả dải ${giayLech.join(' ')}`,
    );
    check(
      'các ô còn lại vẫn nằm trên lưới của NGUỒN (dùng chung được với clip khác cùng master)',
      giayLech.slice(1).every((g) => Math.abs(g - Math.round(g)) < 0.005),
      giayLech.slice(1).join(' · '),
    );
    check(
      'trim chỉ tốn thêm số ô THẬT SỰ MỚI, không chụp lại cả dải (§22)',
      daTao - moc <= giayLech.length,
      `tạo thêm ${daTao - moc} cho ${giayLech.length} ô`,
    );

    // ── ⑦ ĐỐI CHỨNG DƯƠNG CHO MÁY DÒ TRÙNG: hai ô cố ý cùng một giây thì phải BỊ BẮT ─────────
    {
      const ODoiChung = () => {
        const a = thumbs.useSegmentThumbnail(C.url, C.path, 30, 0, true);
        const b = thumbs.useSegmentThumbnail(C.url, C.path, 30, 0, true);
        return React.createElement(
          'div',
          { id: 'doichung' },
          a ? React.createElement('img', { key: 'a', src: a, 'data-filmstrip-o': '30.00' }) : null,
          b ? React.createElement('img', { key: 'b', src: b, 'data-filmstrip-o': '30.00' }) : null,
        );
      };
      await ve(React.createElement(ODoiChung));
      for (let i = 0; i < 600 && anhTrong(host.querySelector('#doichung')).length < 2; i += 1) {
        await new Promise((r) => setTimeout(r, 2));
      }
      const oTrung = anhTrong(host.querySelector('#doichung'));
      const giayTrung = oTrung.map(giayDaTrinh);
      check(
        '[đối chứng dương] dải ĐỐI CHỨNG có đủ hai ô để hỏi',
        oTrung.length === 2,
        `${oTrung.length} ô`,
      );
      check(
        '[đối chứng dương] MÁY DÒ TRÙNG BẮT ĐƯỢC trùng khi có trùng (2 ô · 1 thời điểm)',
        new Set(giayTrung.map((g) => g.toFixed(2))).size === 1,
        `${new Set(giayTrung.map((g) => g.toFixed(2))).size} thời điểm trên 2 ô — nếu ra 2 thì máy dò hỏng`,
      );
    }

    // ── ⑧ HAI CLIP CHUNG KHOÁ: clip này rời màn KHÔNG được rút mất ô của clip kia ─────────────
    /* Lưới neo vào nguồn là chỗ cache tiết kiệm được, và cũng là chỗ đẻ ra bệnh mới: hai clip cắt
       từ MỘT master, chồng khúc nhau, xin CHUNG khoá `${path}|${giây}`. `cancelPending` bản cũ rút
       thẳng theo khoá ⇒ clip A cuộn khỏi màn là ô của clip B (vẫn mounted) trống VĨNH VIỄN — B
       không có đường xin lại. Dàn cảnh khoá hàng chờ bằng `setDangPhat(true)` để không có race:
       mọi việc chắc chắn còn nằm trong hàng lúc A rời màn. */
    {
      thumbs.clearThumbs();
      thumbs.setDangPhat(true);
      const veHai = async (coA: boolean) => {
        await ve(
          React.createElement(
            'div',
            null,
            coA ? dai({ key: 'a', ...GOC, pixelsPerSecond: 40 }) : null,
            React.createElement(
              'div',
              { id: 'daiB', key: 'b' },
              dai({ ...GOC, startTime: 16, endTime: 32, pixelsPerSecond: 40 }),
            ),
          ),
        );
      };
      await veHai(true);
      const cho = () => host.querySelector('#daiB [data-filmstrip]');
      const soOB = (cho()?.querySelectorAll('[data-filmstrip-cho], img[data-filmstrip-o]') ?? []).length;
      check(
        '[đối chứng dương] dàn cảnh: clip B đã lên dải với đủ ô để hỏi',
        soOB > 4,
        `${soOB} ô`,
      );
      await veHai(false); // clip A rời màn trong lúc hàng chờ đang bị khoá
      thumbs.setDangPhat(false);
      await choXong(cho, 4000);
      const oB = anhTrong(cho());
      check(
        'clip A rời màn KHÔNG rút mất ô của clip B (khoá dùng chung — sổ `soXin`)',
        oB.length === soOB,
        `clip B còn ${oB.length}/${soOB} ô có ảnh`,
      );
      check(
        'và các ô của clip B vẫn là các thời điểm khác nhau',
        oB.length > 1 && new Set(oB.map((e) => giayDaTrinh(e).toFixed(2))).size === oB.length,
        oB.map((e) => giayDaTrinh(e)).join(' · '),
      );
    }

    // ── ⑨ TỈ LỆ NGUỒN Ở ĐÚNG MỨC ZOOM BẢN CÀI ĐÃ ĐO XÉN (thước 2.7: 99×62 · 25×62) ─────────────
    /* `check:cut:thumb:app` trên bản cài 2.7 (dải cao 62, zoom 120 ≈ 49,5 px/s): ô 16:9 ra 99×62,
       ô 9:16 ra 25×62 — bước tròn nhị phân 2 s / 0,5 s nhân 49,5. Dựng lại ĐÚNG hai con số ấy ở đây,
       NGANG lẫn DỌC, để cổng jsdom đỏ trước khi phải chờ tới bản cài.
       Và phép thứ hai của mỗi hướng: KHUNG MỖI Ô TRÌNH NẰM TRONG KHOẢNG GIÂY CHÍNH Ô ẤY PHỦ trên
       thước — đọc từ DOM (left/width ÷ pps) và từ pixel đã trình (`@giây` trong src), không hỏi
       `tinhDaiAnh`. Luật khoá mới chọn điểm trong ô; một khoá lệch sang ô hàng xóm là dải nói dối.
       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: (a) mã HEAD cũ ⇒ hai phép tỉ lệ ĐỎ (99,00 · 24,75 px);
       (b) ép `tinhDaiAnh` lấy điểm của ô KẾ BÊN (`denO`→`denO + chuKy`) ⇒ phép «nằm trong ô» ĐỎ. */
    const PPS_BAN_CAI = 49.5;
    const CAO_BAN_CAI = 62;
    const trongO = (els: HTMLImageElement[], dau: number): { ngoai: string[]; soO: number } => {
      const ngoai: string[] = [];
      for (const el of els) {
        const tu = dau + parseFloat(el.style.left) / PPS_BAN_CAI;
        const den = tu + parseFloat(el.style.width) / PPS_BAN_CAI;
        const g = giayDaTrinh(el);
        // Nhãn `@giây` làm tròn 10 ms ⇒ dung sai 5 ms ở mép trái; sàn seek 0,04 s đẩy ô đầu clip lên.
        if (!(Number.isFinite(g) && g >= Math.max(tu, dau) - 0.005 && g < Math.max(den, 0.045))) {
          ngoai.push(`${g}∉[${tu.toFixed(2)},${den.toFixed(2)})`);
        }
      }
      return { ngoai, soO: els.length };
    };
    for (const [ten, tiLe, duongDan] of [
      ['NGANG 16:9', 16 / 9, '/media/ngang.mov'],
      ['DỌC 9:16', 9 / 16, '/media/doc.mov'],
    ] as const) {
      thumbs.clearThumbs();
      await ve(dai({
        sourceUrl: `asset://localhost${duongDan}`,
        sourcePath: duongDan,
        startTime: 0,
        endTime: 24,
        heightPx: CAO_BAN_CAI,
        aspectRatio: tiLe,
        floorSec: 0,
        pixelsPerSecond: PPS_BAN_CAI,
        cuaSoTraiPx: 0,
        cuaSoRongPx: 1200,
      }));
      const xong = await choXong(daiHost);
      const els = anhTrong(daiHost());
      const rongKhung = CAO_BAN_CAI * tiLe;
      const rong = els.map((el) => parseFloat(el.style.width));
      const lech = rong.filter((w) => !(Math.abs(w - rongKhung) / rongKhung <= 0.01));
      check(
        `[bản cài · ${ten}] ${els.length} ô, mỗi ô rộng ${rongKhung.toFixed(2)} px = ${CAO_BAN_CAI} × tỉ lệ, contain — không còn ô xén kiểu 2.7`,
        xong && els.length > 3 && lech.length === 0 && els.every((el) => el.style.objectFit === 'contain'),
        `${els.length} ô · ${lech.length} ô lệch (${lech.slice(0, 3).map((w) => w.toFixed(2)).join(' · ')}) · fit=${els[0]?.style.objectFit}`,
      );
      const { ngoai, soO } = trongO(els, 0);
      check(
        `[bản cài · ${ten}] khung mỗi ô trình NẰM TRONG khoảng giây chính ô ấy phủ trên thước`,
        soO > 3 && ngoai.length === 0,
        `${ngoai.length}/${soO} ô ngoài: ${ngoai.slice(0, 4).join(' · ')}`,
      );
    }

    // ── ⑩ ZOOM LỆCH BÁT ĐỘ KHÔNG ĐỐT CẢ DẢI (hiệu năng của luật khoá, 25/09) ──────────────────
    /* Ô theo tỉ lệ nguồn nghĩa là bề rộng ô không còn bậc thang: mỗi nấc zoom đổi chu kỳ ô. Cách hiển
       nhiên — chụp đúng mép trái mỗi ô — thì mỗi nấc zoom là MỘT BỘ KHOÁ MỚI gần như trọn vẹn, tức
       kéo zoom là giải mã lại cả timeline (Boss 09/09: «giật lag… khi kéo giãn ra mạnh»). Luật khoá
       «điểm nhị phân thô nhất trong ô» giữ các điểm thô qua nhiều mức zoom. Phép: một nấc +21 %
       (49,5 → 60 px/s, dải dọc — ca đông ô nhất) giải mã KHÔNG QUÁ MỘT NỬA số ô trên dải mới.
       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: ép `tinhDaiAnh` lấy mép trái ô (`giay = max(tuO, …)`) ⇒ ĐỎ. */
    {
      thumbs.clearThumbs();
      const doc = {
        sourceUrl: 'asset://localhost/media/doc-zoom.mov',
        sourcePath: '/media/doc-zoom.mov',
        startTime: 0,
        endTime: 24,
        heightPx: CAO_BAN_CAI,
        aspectRatio: 9 / 16,
        floorSec: 0,
        cuaSoTraiPx: 0,
        cuaSoRongPx: 1200,
      };
      await ve(dai({ ...doc, pixelsPerSecond: PPS_BAN_CAI }));
      await choXong(daiHost);
      const truoc = anhTrong(daiHost()).length;
      const moc2 = daTao;
      await ve(dai({ ...doc, pixelsPerSecond: 60 }));
      const xong60 = await choXong(daiHost);
      const sau = anhTrong(daiHost()).length;
      const giaiMa = daTao - moc2;
      check(
        `zoom lệch bát độ 49,5 → 60 px/s: giải mã ${giaiMa}/${sau} ô ≤ ½ số ô dải mới (§22 — không đốt lại cả dải)`,
        xong60 && truoc > 3 && sau > 3 && giaiMa <= sau / 2,
        `giải mã ${giaiMa} cho ${sau} ô (trước ${truoc} ô)`,
      );
    }

    // ── ⑪ ĐUÔI CLIP HẸP HƠN 1/32 s KHÔNG NONG Ô KẾ CUỐI (rà soát lane 25/09) ──────────────────
    /* Mép RA cắt ô cuối còn một khúc < 1/32 s không chứa điểm nhị phân nào ⇒ luật «ô không có khung
       riêng thì nhập vào ô trước» nong ô KẾ CUỐI ra gấp đôi; ảnh contain nằm GIỮA hộp nên khung dạt
       nửa ô sang phải và mép clip cắt mất nửa khung — xén thật, ở zoom THƯỜNG. Thử 400 clip ngẫu nhiên
       mỗi mức: 2–7 % số clip dính (16:9 và 9:16, 49,5–200 px/s). Hai clip dựng đúng ca ấy ở thước bản
       cài (cao 62, 49,5 px/s): mọi ô vẫn rộng đúng một khung, khung mỗi ô nằm trong khoảng giây ô phủ.
       ĐỐI CHỨNG ĐỎ ĐÃ CHẠY THẬT: `tinhDaiAnh` của lane trước bản vá ⇒ ô kế cuối rộng 220,44 / 69,76 px. */
    for (const [ten, tiLe, duongDan, ra] of [
      ['NGANG 16:9', 16 / 9, '/media/duoi-ngang.mov', 4.46],
      ['DỌC 9:16', 9 / 16, '/media/duoi-doc.mov', 2.12],
    ] as const) {
      thumbs.clearThumbs();
      await ve(dai({
        sourceUrl: `asset://localhost${duongDan}`,
        sourcePath: duongDan,
        startTime: 0,
        endTime: ra,
        heightPx: CAO_BAN_CAI,
        aspectRatio: tiLe,
        floorSec: 0,
        pixelsPerSecond: PPS_BAN_CAI,
        cuaSoTraiPx: 0,
        cuaSoRongPx: 1200,
      }));
      const xong = await choXong(daiHost);
      const els = anhTrong(daiHost());
      const rongKhung = CAO_BAN_CAI * tiLe;
      const lech = els.map((el) => parseFloat(el.style.width)).filter((w) => !(Math.abs(w - rongKhung) / rongKhung <= 0.01));
      const { ngoai, soO } = trongO(els, 0);
      const gCuoi = els.length ? giayDaTrinh(els[els.length - 1]) : Number.NaN;
      check(
        `[đuôi < 1/32 s · ${ten}] clip 0 → ${ra} s: mọi ô rộng đúng một khung (${rongKhung.toFixed(2)} px), khung trong ô, ô cuối trong clip`,
        xong && soO >= 2 && lech.length === 0 && ngoai.length === 0 && gCuoi < ra,
        `${soO} ô · ${lech.length} ô lệch (${lech.map((w) => w.toFixed(2)).join(' · ')}) · ${ngoai.length} ô ngoài · ô cuối @${gCuoi}`,
      );
    }

    root.unmount();
    host.remove();
    thumbs.clearThumbs();
    check(
      'TỔNG (sau dải filmstrip): objectURL tạo == thu hồi',
      daTao === daNha,
      `tạo ${daTao} · nhả ${daNha}`,
    );
  }

  dom.window.close();
  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} phép xanh, ${failed} phép đỏ\n`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
