/*
 * G1–G7 "SCREEN MATCHES FILE" — the BROWSER half of the harness.
 * The seven thresholds and their basis: `docs/BAY-RETOUCH.md` §D. Bare «§N» labels in this file
 * (§5, §6.3) are section numbers of the original Design export spec, which no longer exists; the live
 * rules are §C-18, §C-19 and §D of `docs/BAY-RETOUCH.md`.
 *
 * Why this half exists: A = designRaster(doc, P) only exists INSIDE the webview — it is exactly
 * `renderDesignLayer` (ONE SINGLE RENDERER — `docs/BAY-RETOUCH.md` §C-19), what the user sees
 * through DesignOverlay.
 * Python cannot rebuild it; rebuilding it with Pillow would invent a SECOND RENDERER — which was
 * measured to drift more than a 5× size change (IoU 0.949). So this half runs in the real app at
 * http://localhost:5174 and pushes each PNG through the SAME `POST /design/layer` — also the path
 * `buildDesignLayers` takes on a real export, not a test-only shortcut.
 *
 * CÁCH CHẠY (một trong hai):
 *   1. Mở http://localhost:5174 (app đã load xong), mở DevTools Console, dán NGUYÊN file này.
 *   2. Hoặc để agent chạy qua browser pane bằng javascript_tool — cùng một đoạn mã.
 * Xong sẽ thấy 16 file `g7h-*.png` trong engine/config/design/. Sau đó chạy nửa Python:
 *   engine/.venv/bin/python engine/tests/test_g1g7_man_hinh_khop_file.py
 *
 * SRC phải TỒN TẠI trước khi chạy (nửa Python tự tạo nó ở lần chạy đầu — chạy Python TRƯỚC,
 * nó sẽ báo thiếu ảnh trình duyệt và dựng sẵn ảnh nguồn).
 */
(async () => {
  // Repo đổi tên 'App chỉnh ảnh' → 'Code App/App Retouch Engine' (sửa path 20/08/2026 —
  // path cũ làm nửa trình duyệt gãy TRƯỚC khi đo, fixture không bao giờ dựng được).
  const SRC = '/Users/nguyenle/Documents/Code App/App Retouch Engine/tmp/g1g7-src-2560.png';
  // P = khổ màn hình. 1600 chứ không phải số nhỏ hơn vì G1 chỉ có nghĩa khi P ≥ 1200 (§6.3).
  const P_LONG = 1600;

  const D = await import('/src/lib/design.ts');
  const R = await import('/src/lib/designRender.ts');
  const api = await import('/src/lib/api.ts');
  const store = await import('/src/store/useDesignStore.ts');

  // Khổ file E hỏi CHÍNH /render-size — cùng đường buildDesignLayers đi lúc xuất thật, nên
  // khổ lớp và khổ file không thể lệch nhau (lệch là engine từ chối nạp, gate 9/11 đã canh).
  const rs = await api.renderSize(SRC, {}, null);
  const wE = rs.width, hE = rs.height;
  if (!(wE > 0 && hE > 0)) throw new Error(`/render-size trả khổ rỗng: ${JSON.stringify(rs)}`);
  const k = P_LONG / Math.max(wE, hE);
  const wP = Math.round(wE * k), hP = Math.round(hE * k);

  // Khung màn hình công bố cho bản dựng tĩnh: bản E sẽ nhân số đo DOM bằng measureK = wE/wP —
  // đúng hệ số mà đường xuất thật dùng khi người dùng đang xem ảnh ở khổ wP×hP.
  store.useDesignStore.getState().setFrame(wP, hP);

  // ── Hai ảnh nguồn cho layer ảnh/logo: vẽ bằng canvas → data URI ─────────────────────────
  // Data URI chứ không phải file trên đĩa: không phụ thuộc asset nào tồn tại, và cùng một
  // đoạn mã cho cùng một tấm ở mọi lần chạy — số đo lặp lại được.
  function logoUri() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.lineWidth = 24; g.strokeStyle = 'rgba(28,116,220,0.95)';
    g.beginPath(); g.arc(128, 128, 92, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(242,183,5,0.85)';
    g.beginPath(); g.moveTo(128, 62); g.lineTo(186, 176); g.lineTo(70, 176); g.closePath(); g.fill();
    return c.toDataURL('image/png');
  }
  function photoUri() {
    const c = document.createElement('canvas'); c.width = 300; c.height = 200;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 300, 200);
    gr.addColorStop(0, '#ff9f43'); gr.addColorStop(1, '#5f27cd');
    g.fillStyle = gr; g.fillRect(0, 0, 300, 200);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(90, 80, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(16,172,132,0.9)'; g.fillRect(170, 110, 100, 60);
    return c.toDataURL('image/png');
  }
  const logo = logoUri(), photo = photoUri();

  // ── Ba tài liệu đúng đơn của §6.3 ───────────────────────────────────────────────────────
  // (i) chỉ chữ + hiệu ứng đủ bộ. Chữ có dấu tiếng Việt cố ý: dấu mũ của "Ữ/Ớ" là đúng chỗ
  // ảnh chồng của §5 bắt được lệch rõ nhất.
  const t1 = Object.assign(D.makeText('GIỮ LỜI HỨA — KHỚP FILE'), {
    anchor: 'tc', dy: 0.06, size: 0.42, weight: 800,
    color: '#feca57', gradientTo: '#ff6b6b', gradientAngle: 135,
    strokeW: 3, strokeColor: '#1e272e', letterSpacing: 0.04,
    fx: D.makeEffects({
      shadow: { on: true, dx: 5, dy: 7, blur: 19, opacity: 0.55 },
      reflection: { on: true, size: 0.45, gap: 2, opacity: 0.3 },
    }),
  });
  const t2 = Object.assign(D.makeText('hotline 0900 123 456 · biên chữ nhỏ'), {
    anchor: 'bc', dy: -0.05, size: 0.16, weight: 600, color: '#ffffff', letterSpacing: 0.02,
    bgPill: D.makeTextPill({ on: true, color: '#10ac84', opacity: 0.85, padX: 18, padY: 8, radius: 14 }),
  });
  const t3 = Object.assign(D.makeText('CHỮ UỐN CONG THEO CUNG TRÒN'), {
    anchor: 'cc', dy: 0.16, size: 0.26, weight: 700, curve: 42,
    color: '#48dbfb', strokeW: 2, strokeColor: '#0a3d62',
    fx: D.makeEffects({ glow: { on: true, color: '#ffffff', blur: 16, opacity: 0.7 } }),
  });
  const doc1 = { layers: [t1, t2, t3] };

  // (ii) chỉ ảnh/logo + watermark lưới — lưới mờ 12% đúng mức spec đo (α≈30).
  const imgL = Object.assign(D.makeImage(photo, 1.5), {
    anchor: 'cl', dx: 0.04, dy: -0.1, size: 0.5, radius: 10, rotation: -6,
    fx: D.makeEffects({
      shadow: { on: true, dx: 0, dy: 6, blur: 24, opacity: 0.35 },
      reflection: { on: true, size: 0.5, gap: 2, opacity: 0.35 },
      border: { on: true, color: '#ffffff', width: 3, pos: 'outside' },
    }),
  });
  const logoL = D.makeLogo(logo, 1, wP, hP);
  const wmL = Object.assign(D.makeLogo(logo, 1, wP, hP), {
    anchor: 'cc', dx: 0, dy: 0, watermark: true, wmGap: 0.34, wmAngle: 24,
    opacity: 0.12, size: 0.12,
  });
  const doc2 = { layers: [wmL, imgL, logoL] };

  // (iii) hỗn hợp: clipping mask (ảnh cắt theo shape NGAY DƯỚI) + blend mode trên chữ.
  const shp = Object.assign(D.makeShape('rect'), {
    anchor: 'cc', dx: -0.07, dy: -0.02, size: 0.5, rotation: 8,
    fill: '#1e90ff', gradientTo: '#a29bfe', gradientAngle: 120,
    strokeW: 4, strokeColor: '#ffffff', cornerRadius: null,
  });
  const clipImg = Object.assign(D.makeImage(photo, 1.5), {
    anchor: 'cc', dx: -0.07, dy: -0.02, size: 0.55, radius: 0, clipped: true,
  });
  const blendTxt = Object.assign(D.makeText('BLEND OVERLAY'), {
    anchor: 'cc', dx: 0.02, dy: 0.05, size: 0.3, weight: 800, blend: 'overlay', color: '#ff7675',
  });
  const doc3 = { layers: [shp, clipImg, blendTxt] };

  // ── Năm khối solo cho G5/G6 — đúng danh sách khối §6.2 đã đo ────────────────────────────
  // (chữ tiêu đề · chữ nhỏ · chữ cong · logo · shape). Cùng OBJECT layer với doc đầy đủ nên
  // cùng hình học; solo để phase-correlate đo MỘT khối, không bị khối khác kéo lệch phổ.
  const solos = { s1: t1, s2: t2, s3: t3, s4: logoL, s5: shp };

  const jobs = [
    ['d1', doc1], ['d2', doc2], ['d3', doc3],
    ...Object.entries(solos).map(([n, l]) => [n, { layers: [l] }]),
  ];
  const uploaded = [];
  for (const [name, doc] of jobs) {
    for (const [tag, w, h] of [['p', wP, hP], ['e', wE, hE]]) {
      const png = await R.renderDesignLayer(doc, w, h);
      const ref = await api.uploadDesignLayer(png.blob, `g7h-${name}-${tag}`);
      // Khổ engine đọc lại từ IHDR phải trùng khổ vừa dựng — lệch là có tầng nào đó mã hoá lại.
      if (ref.w !== w || ref.h !== h) {
        throw new Error(`g7h-${name}-${tag}: dựng ${w}x${h} mà engine nhận ${ref.w}x${ref.h}`);
      }
      uploaded.push(`g7h-${name}-${tag} ${w}x${h}`);
    }
  }
  const out = { frameP: [wP, hP], frameE: [wE, hE], uploaded };
  console.log('G1G7 BROWSER XONG', out);
  return JSON.stringify(out);
})();
