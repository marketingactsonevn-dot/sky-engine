/* ══════════════════════════════════════════════════════════════════════════════════════════════
   PHÉP ĐO CỦA CHẾ ĐỘ TỰ KIỂM — chạy TRONG webview của bản .app đã ký (mũi APP-THẬT, 29/08/2026)
   ══════════════════════════════════════════════════════════════════════════════════════════════
   CÂU HỎI. Bản sửa «khung xem watermark đen tuyền» (29/08) đã được đo trên một WKWebView TỰ DỰNG
   và ăn. Nhưng bản CÀI có ba thứ mà harness tự dựng không có — CSP của Tauri, asset protocol
   thật (`asset://localhost/…` do `convertFileSrc` sinh), và bản build release. Trang này chạy
   ĐÚNG phép đo ấy ở BÊN TRONG cả ba thứ đó, rồi nộp một file JSON.

   Đây là mắt xích cuối của bẫy §L «bản cài không phải bản dev»: §L-5 đã dạy rằng đo trên Chrome
   là chưa đo; mục này dạy rằng đo trên một WKWebView tự dựng cũng vẫn là chưa đo.

   ══════════════════════════════════════════════════════════════════════════════════════════════
   NĂM NHÁNH, VÀ VÌ SAO CẦN CẢ NĂM
   ══════════════════════════════════════════════════════════════════════════════════════════════
     truoc     KHÔNG mồi — mã của bản 3.5. ĐỐI CHỨNG ÂM: nếu nhánh này cũng có khung thì phép đo
               không chứng minh được gì cả (nó không phân biệt được bản sửa với bản chưa sửa), và
               đó là ca duy nhất khiến một bảng số toàn màu xanh vẫn là một bảng số vô giá trị.
     sau       mồi tới `mocMoiKhung(duration, 12)` — ĐÚNG mã đang chạy trong `WatermarkStage`.
               Đây là nhánh phải xanh.
     moc0      mồi tới đúng số 0 trên file CÓ EDIT LIST — cái lỗ mà Chrome không bao giờ để lộ
               (§L-5 điều 2). Nó phải TIẾP TỤC ĐỎ: ngày nào nó tự xanh thì `SAN_MOI_GIAY` mất căn
               cứ và phải đo lại, chứ không phải mừng.
     san       mồi tới đúng `SAN_MOI_GIAY` trên cùng file edit list — bản vá của `moc0`. Phải xanh.
     sau-cors  như `sau` nhưng thẻ `<video>` có `crossOrigin="anonymous"`. KHÔNG phải để đo video —
               để đo CANVAS: nếu asset protocol làm canvas «nhiễm» (tainted) thì `getImageData`
               ném, và cả phép đo luma sụp. Nhánh này nói ngay cách chữa nếu điều đó xảy ra.

   ONE FILE PER BRANCH. `chay-tu-kiem.mjs` copies the fixture n times, one path per branch. A shared
   URL lets the previous branch's media cache prime the next one — a false positive for exactly the
   branch that has to be proven. An earlier WebKit harness already paid for this lesson.

   ══════════════════════════════════════════════════════════════════════════════════════════════
   NỀN HỒNG CÁNH SEN — Ô QUAN TRỌNG NHẤT CỦA BẢNG
   ══════════════════════════════════════════════════════════════════════════════════════════════
   Canvas được tô hồng `#ff00ff` TRƯỚC `drawImage(video)`. `hongConLai = 1,000` ⇒ webview KHÔNG
   trình khung nào; `= 0,000` ⇒ có khung thật. Đây là thứ DUY NHẤT tách «khung đen» khỏi «không có
   khung» — hai ca cùng cho luma 0 mà nguyên nhân và cách chữa khác hẳn nhau. Bỏ nó đi là quay về
   đúng chỗ mù đã đẻ ra bug này.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */

/** Bản chép của `src/cut/core/watermark.ts::mocKhungDaiDien` (chính nó là bản chép của
    `dovung.rs::moc_thoi_gian`). Gate `check:tukiem` so ba bản này bằng số, không bằng mắt. */
function mocKhungDaiDien(durationUs, sampleFrames) {
  if (!Number.isFinite(durationUs) || durationUs <= 0) return 0;
  if (!Number.isFinite(sampleFrames) || sampleFrames <= 0) return 0;
  const n = Math.floor(sampleFrames);
  const i = Math.floor(n / 2);
  return ((durationUs / 1e6) * (i + 0.5)) / n;
}

/** `src/cut/core/watermark.ts::SAN_MOI_GIAY`. Lệch số ở đây là gate `check:tukiem` đỏ. */
const SAN_MOI_GIAY = 0.25;
/** `MAC_DINH_DO.sampleFrames` / `watermark/thamso.rs::SO_KHUNG_MAC_DINH`. */
const SAMPLE_FRAMES = 12;
/** ms sau `loadstart`. Bốn mốc chứ không một: «chưa có khung» và «không bao giờ có khung» chỉ
    phân biệt được bằng cách nhìn cùng một thẻ ở bốn thời điểm. */
const MOC_DO = [400, 900, 1800, 3400];
/** ms: chốt sổ một nhánh dù chuyện gì xảy ra. Phải > mốc đo cuối. */
const HAN_NHANH = 4200;

const inv = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
const cfs = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.convertFileSrc;

const oTrangThai = document.getElementById('trangthai');
const stage = document.getElementById('stage');
function bao(s) { oTrangThai.textContent = s; }

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   SỔ TIẾN ĐỘ + ĐỒNG HỒ CANH CỦA CHÍNH TRANG NÀY (06/09)
   ══════════════════════════════════════════════════════════════════════════════════════════════
   BÀI HỌC VỪA TRẢ GIÁ. Gate `check:tukiem:app` báo `het-gio` hai lượt liền, và chữ ấy KHÔNG nói
   được gì cả — nó là chữ mà `tukiem.rs` ghi khi hạn giờ hết, đúng một dòng, không mốc nào. Tôi đã
   suýt kết luận sai hai lần từ chính sự im lặng ấy:

     · lần một: đổ cho bản sửa crop — trong khi `check:tukiem:app` chạy một TRANG TĨNH mà bản sửa
       ấy không đụng một dòng;
     · lần hai: đổ cho App Nap của macOS, vì mẫu `ps` cho thấy tiến trình đứng ở 0,0 % CPU suốt 56
       giây. Nhưng 0 % CPU là dáng chung của HAI ca khác hẳn nhau — «bị hệ điều hành đình chỉ» và
       «đang chờ một lời hứa không bao giờ về». Đo bằng `-NSAppSleepDisabled YES` thì vẫn đỏ y hệt
       ⇒ loại được ca thứ nhất. Xem `chay-app.mjs` cho toàn bộ phép đo ấy.

   CHỖ HỞ THẬT trong trang này: `chay()` là hàm `async` và được gọi TRẦN ở cuối file, không
   `.catch`. `window.onerror` KHÔNG bắt lời hứa bị từ chối — nên bất kỳ ngoại lệ nào sau `await`
   đầu tiên đều rơi vào hư không, và người gọi chỉ nhận được `het-gio`. Ba lối thoát dưới đây bịt
   đúng chỗ đó; `doCrop.tsx` đã có bản của nó từ tối 06/09, trang này thì chưa.

   Nộp sớm VẪN LÀ ĐỎ — nhưng là một cái đỏ CHỈ ĐƯỢC VÀO ĐÂU. */
const tienDo = { buoc: 'nạp trang', hang: [] };

function nop(kq) {
  try { return inv && inv('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); }
  catch (e) { return null; }
}

/** Nộp một sổ ĐỎ mang theo mốc đang đứng, thay cho việc im lặng để Rust ghi `het-gio`. */
function nopKet(loi, phu) {
  nop(Object.assign({
    ok: false,
    loi,
    buoc: tienDo.buoc,
    daXongNhanh: tienDo.hang.slice(),
    url: location.href,
  }, phu || {}));
}

/** Hạn của TRANG, phải thấp hơn hạn của Rust (`max(30, HAN-20)`, tức 100 s ở HAN mặc định 120)
    một quãng đủ rộng để lời nộp kịp về đĩa. */
const HAN_TRANG_MS = 75_000;
setTimeout(() => nopKet('het-gio-trong-trang', { hanGiay: HAN_TRANG_MS / 1000 }), HAN_TRANG_MS);

/* Lời hứa bị từ chối mà không ai bắt — đường im lặng đã đẻ ra hai chẩn đoán sai ở trên. */
window.addEventListener('unhandledrejection', (e) => {
  const r = e && e.reason;
  bao('TỰ KIỂM · lời hứa bị từ chối: ' + (r && r.message ? r.message : String(r)));
  nopKet('loi-hua-bi-tu-choi', { msg: String(r && r.message ? r.message : r), stack: String(r && r.stack) });
});

/** Bọc hạn giờ quanh MỘT lời hứa không có hạn của riêng nó. Ba lời gọi trong `chay()` đi ra
    ngoài trang (hai lệnh Rust và một `fetch` lên asset protocol) đều không có hạn — mà đúng một
    trong số đó treo là cả trang treo. */
function hanCho(loiHua, ms, ten) {
  return Promise.race([
    loiHua,
    new Promise((_, tuChoi) => setTimeout(() => tuChoi(new Error(`quá hạn ${ms} ms: ${ten}`)), ms)),
  ]);
}

const CO = (nhanh, cq) => ('-' + nhanh + '-').indexOf('-' + cq + '-') >= 0;

/** Vẽ video lên canvas đã tô sẵn `nen`, trả về pixel — hoặc lý do KHÔNG đọc được.
    Hai lỗi phải tách bạch: `draw:` = webview từ chối vẽ; `read:` = canvas bị nhiễm (tainted),
    tức là một phát hiện về ASSET PROTOCOL chứ không phải về video. */
function veVaDoc(v, nen) {
  const w = 270, h = 480;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (!cx) return { loi: 'no2d' };
  cx.fillStyle = nen;
  cx.fillRect(0, 0, w, h);
  try { cx.drawImage(v, 0, 0, w, h); } catch (e) { return { loi: 'draw:' + e }; }
  try { return { d: cx.getImageData(0, 0, w, h).data, n: w * h }; }
  catch (e) { return { loi: 'read:' + e }; }
}

function doLuma(v) {
  const hg = veVaDoc(v, '#ff00ff');
  if (hg.loi) return { loi: hg.loi };
  let hong = 0;
  for (let i = 0; i < hg.d.length; i += 4) {
    if (hg.d[i] > 250 && hg.d[i + 1] < 5 && hg.d[i + 2] > 250) hong++;
  }
  const den = veVaDoc(v, '#000000');
  if (den.loi) return { loi: den.loi };
  let tong = 0, cuc = 0;
  for (let i = 0; i < den.d.length; i += 4) {
    const y = 0.2126 * den.d[i] + 0.7152 * den.d[i + 1] + 0.0722 * den.d[i + 2];
    tong += y; if (y > cuc) cuc = y;
  }
  return { tb: +(tong / den.n).toFixed(2), cuc: Math.round(cuc), hongConLai: +(hong / hg.n).toFixed(3) };
}

/** Chạy MỘT nhánh, trả một object kết quả. Luôn dọn thẻ `<video>` khi xong — một thẻ còn sống là
    một luồng giải mã còn chạy, và nhánh sau sẽ đo trong một cái máy đang bận. */
function chayNhanh(nhanh, duong) {
  return new Promise((xong) => {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    const nhatKy = [];
    const doDuoc = [];
    let daMoi = null;
    let rvfcBan = null;

    const khung = document.createElement('div');
    khung.className = 'khung';
    khung.style.aspectRatio = '1080 / 1920';
    stage.appendChild(khung);

    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    // ĐÚNG như app. Nâng lên `auto` là cú làm sập app trên master 6,5 GB (§I-bis-9) — và nó cũng
    // sẽ làm phép đo này xanh vì một lý do KHÁC lý do đang cần chứng minh.
    v.preload = 'metadata';
    if (CO(nhanh, 'cors')) v.crossOrigin = 'anonymous';

    let src;
    try { src = cfs ? cfs(duong) : duong; }
    catch (e) { src = duong; nhatKy.push({ ev: 'convertFileSrc-nem', t: 0, loi: String(e) }); }
    v.src = src;
    khung.appendChild(v);

    /** Bản chép của `WatermarkStage::moiKhung` — một cú seek cho mỗi cặp (clip, mốc). */
    function moiKhung() {
      if (CO(nhanh, 'truoc')) return;
      if (v.readyState < 1) return;
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      let moc;
      if (CO(nhanh, 'moc0')) moc = 0;                       // ca thời lượng KHÔNG đo được, chưa vá
      else if (CO(nhanh, 'san')) moc = SAN_MOI_GIAY;        // đúng bản vá
      else moc = Math.max(mocKhungDaiDien(dur * 1e6, SAMPLE_FRAMES), SAN_MOI_GIAY);
      const khoa = duong + '@' + moc;
      if (daMoi === khoa) return;
      try { v.currentTime = moc; }
      catch (e) { nhatKy.push({ ev: 'seek-nem', t: ms(), loi: String(e) }); return; }
      daMoi = khoa;
      nhatKy.push({ ev: 'moi', t: ms(), moc: +moc.toFixed(3) });
    }

    for (const ev of ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'seeking', 'seeked', 'error', 'stalled']) {
      v.addEventListener(ev, () => {
        nhatKy.push({ ev, t: ms(), rs: v.readyState, ct: +v.currentTime.toFixed(3) });
        if (ev === 'loadedmetadata') moiKhung();
      });
    }

    // TRỌNG TÀI THẬT (§L-5 điều 3): `loadeddata`/`seeked`/`readyState` KHÔNG chứng minh có khung.
    // `requestVideoFrameCallback` chỉ bắn khi một khung ĐÃ ĐƯỢC TRÌNH RA.
    const rvfcCo = typeof v.requestVideoFrameCallback === 'function';
    if (rvfcCo) {
      const cb = (now, meta) => {
        if (rvfcBan === null) rvfcBan = { t: ms(), mediaTime: +meta.mediaTime.toFixed(3) };
      };
      v.requestVideoFrameCallback(cb);
    }

    for (const moc of MOC_DO) {
      setTimeout(() => {
        doDuoc.push(Object.assign(
          { tai: moc, t: ms(), rs: v.readyState, ct: +v.currentTime.toFixed(3) },
          doLuma(v),
        ));
      }, moc);
    }

    let daChot = false;
    /** Chốt sổ một nhánh. `viCo` ghi lại ĐƯỜNG NÀO chốt — xem hai hẹn giờ ngay dưới. */
    const chot = (viCo) => {
      if (daChot) return;
      daChot = true;
      const cuoi = doDuoc.length ? doDuoc[doDuoc.length - 1] : {};
      const kq = {
        nhanh,
        viCo,
        tChot: ms(),
        duong,
        src,
        // Nhìn chuỗi này là biết phép đo đi đúng đường asset protocol hay không. Một `file://`
        // hay một `http://localhost:5174` ở đây nghĩa là toàn bộ bảng số nói về một app khác.
        giaoThuc: (src.split(':')[0] || '') + ':',
        dur: Number.isFinite(v.duration) ? +v.duration.toFixed(3) : String(v.duration),
        kho: v.videoWidth + 'x' + v.videoHeight,
        preload: v.preload,
        crossOrigin: v.crossOrigin || null,
        rvfcCo,
        rvfcBan,
        rsCuoi: v.readyState,
        ctCuoi: +v.currentTime.toFixed(3),
        err: v.error ? { code: v.error.code, msg: v.error.message } : null,
        // Ba con số kết luận, rút lên đầu để bảng đọc được bằng mắt mà không phải lội mảng `do`.
        coKhung: cuoi.hongConLai === 0,
        luma: typeof cuoi.tb === 'number' ? cuoi.tb : null,
        lumaCuc: typeof cuoi.cuc === 'number' ? cuoi.cuc : null,
        hongConLai: typeof cuoi.hongConLai === 'number' ? cuoi.hongConLai : null,
        loiDoc: cuoi.loi || null,
        do: doDuoc,
        nhatKy,
      };
      try { v.removeAttribute('src'); v.load(); } catch (e) { kq.loiDon = String(e); }
      try { khung.remove(); } catch (e) { kq.loiGo = String(e); }
      xong(kq);
    };

    /* HAI HẸN GIỜ, và cái thứ hai là một PHÉP ĐO chứ không phải một cái đai an toàn thừa (06/09).
       Lượt chạy đầu của bảng mở rộng treo ở đúng nhánh 3/5 và không ai biết vì sao: nếu hẹn giờ
       chính có nổ thì nhánh đã chốt sổ, nên chuyện nó KHÔNG chốt nghĩa là một trong hai — hẹn giờ
       không nổ (webview bị bóp nhịp), hay thân hẹn giờ ném giữa chừng. Cái thứ hai phân biệt được
       hai ca ấy: nó ghi `viCo` khác hẳn, nên lần treo sau sẽ tự khai nó thuộc ca nào. */
    setTimeout(() => chot('hạn nhánh'), HAN_NHANH);
    setTimeout(() => chot('hẹn-giờ-chính-KHÔNG-chốt'), HAN_NHANH + 3000);
  });
}

/** ĐO MÔI TRƯỜNG — bốn câu hỏi mà chỉ bản cài mới trả lời được, và cả bốn đều về CSP/asset. */
async function doMoiTruong(duongMau) {
  const mt = {
    ua: navigator.userAgent,
    webkit: !/Chrome\//.test(navigator.userAgent),
    tauriInternals: !!inv,
    convertFileSrcCo: !!cfs,
    // CSP mà trang NHÌN THẤY. Tauri gắn nó bằng HEADER (không phải thẻ meta), nên thẻ meta trống
    // là chuyện BÌNH THƯỜNG — ba phép dưới mới là thứ đo được CSP thật sự cho phép gì.
    cspMeta: (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || null,
    url: location.href,
  };
  const src = cfs ? cfs(duongMau) : duongMau;
  mt.srcMau = src;
  // (1) connect-src: `fetch` một range request lên asset protocol. Đây là đường mà
  //     `nhipService.ts` đã dùng thật, nên nó không phải một phép đo lý thuyết.
  try {
    const r = await hanCho(fetch(src, { headers: { Range: 'bytes=0-1023' } }), 8000, 'fetch range asset');
    mt.fetchAsset = { ok: r.ok, status: r.status, type: r.headers.get('content-type'), acao: r.headers.get('access-control-allow-origin') };
  } catch (e) { mt.fetchAsset = { loi: String(e) }; }
  // (2) media-src blob: — `projectFile.ts` và bản web đều đi đường này.
  try {
    const b = new Blob([new Uint8Array([0, 0, 0, 0])], { type: 'video/mp4' });
    const u = URL.createObjectURL(b);
    mt.blobUrlDuoc = u.startsWith('blob:');
    URL.revokeObjectURL(u);
  } catch (e) { mt.blobUrlDuoc = String(e); }
  // (3) canvas có bị nhiễm không — đo bằng một `<img>` data: URI, tách hẳn khỏi chuyện video.
  try {
    const cv = document.createElement('canvas');
    cv.width = 2; cv.height = 2;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#ff00ff'; cx.fillRect(0, 0, 2, 2);
    cx.getImageData(0, 0, 2, 2);
    mt.canvasDocDuoc = true;
  } catch (e) { mt.canvasDocDuoc = String(e); }
  return mt;
}

async function chay() {
  if (!inv) {
    bao('TỰ KIỂM · KHÔNG thấy window.__TAURI_INTERNALS__ — trang này chỉ chạy trong app.');
    return;
  }
  let cauHinh;
  tienDo.buoc = 'đọc cấu hình (tu_kiem_cau_hinh)';
  try { cauHinh = await hanCho(inv('tu_kiem_cau_hinh'), 10_000, 'tu_kiem_cau_hinh'); }
  catch (e) { bao('TỰ KIỂM · không đọc được cấu hình: ' + e); nopKet('khong-doc-duoc-cau-hinh', { msg: String(e) }); return; }

  const fixtures = Array.isArray(cauHinh.fixtures) ? cauHinh.fixtures : [];
  if (!fixtures.length) {
    await inv('tu_kiem_ket_qua', { json: JSON.stringify({ ok: false, loi: 'khong-co-fixture', cauHinh }) });
    return;
  }

  const t0 = Date.now();
  tienDo.buoc = 'đo môi trường (fetch/blob/canvas)';
  const moiTruong = await doMoiTruong(fixtures[0].path);

  /* MÓC KÉO-THẢ (29/08). Không phải một phép đo về webview — nó ở đây vì đây là chỗ DUY NHẤT
     chạy được mã của chính bản `.app` đã ký và nói lại kết quả bằng máy. Bản 3.8 ra lò với móc
     `performDragOperation:` không cài được (tra một tên lớp mà `define_class!` chưa từng đăng
     ký), và không một gate nào đo được điều đó: `cargo test` không dựng webview, còn cú kéo thật
     của Finder thì máy không dựng được. Trạng thái này thì đo được, và nó ĐỎ đúng lúc móc trượt.
     `setup` gọi `cai_moc_paths` TRƯỚC nhánh tự kiểm, nên tới đây câu trả lời đã chốt. */
  let mocKeoTha;
  tienDo.buoc = 'hỏi móc kéo-thả (drag_moc_trang_thai)';
  try { mocKeoTha = await hanCho(inv('drag_moc_trang_thai'), 10_000, 'drag_moc_trang_thai'); }
  catch (e) { mocKeoTha = { daCai: false, lyDo: 'không gọi được drag_moc_trang_thai: ' + e }; }
  const nhanhs = [];
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    bao(`TỰ KIỂM · nhánh ${i + 1}/${fixtures.length}: ${f.nhanh}`);
    tienDo.buoc = `nhánh ${i + 1}/${fixtures.length}: ${f.nhanh}`;
    const tNhanh = Date.now();
    nhanhs.push(await chayNhanh(f.nhanh, f.path));
    tienDo.hang.push(`${f.nhanh} (${Date.now() - tNhanh} ms)`);
  }

  const kq = {
    ok: true,
    ban: cauHinh.ban,
    release: cauHinh.release,
    giay: +((Date.now() - t0) / 1000).toFixed(1),
    moiTruong,
    mocKeoTha,
    nhanh: nhanhs,
  };
  bao('TỰ KIỂM · xong, đang nộp kết quả…');
  tienDo.buoc = 'nộp kết quả';
  try { await inv('tu_kiem_ket_qua', { json: JSON.stringify(kq) }); }
  catch (e) { bao('TỰ KIỂM · nộp kết quả HỎNG: ' + e); }
}

// `window.onerror` phải nộp sổ chứ không được im: một ngoại lệ ở đây mà không có đường về thì
// người gọi chỉ thấy «hết giờ», và «hết giờ» là chẩn đoán sai của gần như mọi lỗi trong trang này.
window.addEventListener('error', (e) => {
  bao('TỰ KIỂM · lỗi: ' + e.message);
  if (inv) inv('tu_kiem_ket_qua', { json: JSON.stringify({ ok: false, loi: 'ngoai-le', msg: e.message, stack: String(e.error && e.error.stack) }) });
});

/* `.catch` KHÔNG thừa dù đã có `unhandledrejection`: hai đường bắt hai đời khác nhau của WebKit,
   và đây là đường chắc chắn có. */
chay().catch((e) => {
  bao('TỰ KIỂM · chay() ném: ' + (e && e.message ? e.message : e));
  nopKet('chay-nem', { msg: String(e && e.message ? e.message : e), stack: String(e && e.stack) });
});
