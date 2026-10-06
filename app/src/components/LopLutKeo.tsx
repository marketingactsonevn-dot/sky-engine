/**
 * LỚP KÉO MÀU (17/09) — canvas WebGL2 đè lên ảnh `after` của Viewer, CHỈ hiện trong lúc kéo một
 * thanh nhóm màu và CHỈ sau khi đã vẽ thành công. Shader dựng khung kéo từ hai ảnh xem thử và hai
 * khối màu tuyệt đối 33³ của `lib/lutKeo.ts`:
 *
 *     ra = After + α·( f_mới(Before) − f_cũ(Before) )
 *
 * `α` = hệ số ghép chủ thể của khung After khi công thức THAY NỀN bằng phép ghép tuyến tính (25/09, `lutGhepDuoc`):
 * nền mới đứng yên, mép tóc đổi đúng tỉ lệ. Không thay nền ⇒ α ≡ 1 (đúng phép cũ từng bit).
 *
 * Lớp tự nạp Before/After bằng `Image()` theo URL (objectURL cùng gốc, đã decode sẵn trong cache của
 * trình duyệt) — không bám vào cấu trúc DOM của Viewer. Backing = khổ tự nhiên của ảnh After.
 *
 * ĐƯỜNG LÙI (R3, review 17/09): canvas mặc định ẨN; chỉ bật `visibility` sau một lệnh vẽ thành công
 * cho ĐÚNG cặp ảnh đang hiện. Không có WebGL2 / link hỏng / vẽ ném / mất context ⇒ ẩn canvas và báo
 * `baoLopHong` — scheduler thấy `lutDungDuoc() === false` thì quay về đường khung nét. Có lại
 * context ⇒ dựng lại tài nguyên, báo lành. Ảnh `after` thật luôn nằm dưới lớp này, nên mọi ca hỏng
 * đều rơi về một ảnh HỢP LỆ chứ không phải khung trống.
 */
import React from 'react';

import { baoLopHong, baoLopLanh, docGoiYNenTruoc, docLutKeo, theoDoiGoiYNenTruoc, theoDoiLutKeo, type LutKeo, baoLopTamHong } from '../lib/lutKeo';

const VS = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  uv = vec2((p.x + 1.0) * 0.5, 1.0 - (p.y + 1.0) * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D anhSau;
uniform sampler2D anhTruoc;
uniform sampler3D khoiCu;
uniform sampler3D khoiMoi;
uniform sampler2D heSoGhep;
uniform float n;
uniform float heSo;
uniform float coGhep;
in vec2 uv;
out vec4 ra;
void main() {
  vec3 a = texture(anhSau, uv).rgb;
  vec3 b = texture(anhTruoc, uv).rgb;
  vec3 q = b * (n - 1.0) / n + 0.5 / n;
  float g = coGhep > 0.5 ? texture(heSoGhep, uv).r : 1.0;
  ra = vec4(clamp(a + heSo * g * (texture(khoiMoi, q).rgb - texture(khoiCu, q).rgb), 0.0, 1.0), 1.0);
}`;

interface Ctx {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  texSau: WebGLTexture;
  texTruoc: WebGLTexture;
  texCu: WebGLTexture;
  texMoi: WebGLTexture;
  texGhep: WebGLTexture;
  uN: WebGLUniformLocation | null;
  uHeSo: WebGLUniformLocation | null;
  uCoGhep: WebGLUniformLocation | null;
  ghepDaTai: Uint8Array | null;
  sauDaTai: string | null;
  truocDaTai: string | null;
  cuDaTai: Uint8Array | null;
  moiDaTai: Uint8Array | null;
}

function taoCtx(canvas: HTMLCanvasElement): Ctx | string {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false });
  } catch {
    gl = null;
  }
  if (!gl || gl.isContextLost()) return 'khong-co-webgl2';
  const sh = (kieu: number, src: string): WebGLShader | null => {
    const s = gl.createShader(kieu);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VS);
  const fs = sh(gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return 'khong-tao-duoc-shader';
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return `link-hong: ${gl.getProgramInfoLog(prog) ?? ''}`;
  const tex2 = (): WebGLTexture | null => {
    const t = gl.createTexture();
    if (!t) return null;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const tex3 = (): WebGLTexture | null => {
    const t = gl.createTexture();
    if (!t) return null;
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    return t;
  };
  const texSau = tex2();
  const texTruoc = tex2();
  const texCu = tex3();
  const texMoi = tex3();
  const texGhep = tex2();
  if (!texSau || !texTruoc || !texCu || !texMoi || !texGhep) return 'khong-tao-duoc-texture';
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); // hàng RGB 33×3 = 99 byte, không chia hết cho 4
  gl.useProgram(prog);
  gl.uniform1i(gl.getUniformLocation(prog, 'anhSau'), 0);
  gl.uniform1i(gl.getUniformLocation(prog, 'anhTruoc'), 1);
  gl.uniform1i(gl.getUniformLocation(prog, 'khoiCu'), 2);
  gl.uniform1i(gl.getUniformLocation(prog, 'khoiMoi'), 3);
  gl.uniform1i(gl.getUniformLocation(prog, 'heSoGhep'), 4);
  return {
    gl, prog, texSau, texTruoc, texCu, texMoi, texGhep,
    uN: gl.getUniformLocation(prog, 'n'), uHeSo: gl.getUniformLocation(prog, 'heSo'), uCoGhep: gl.getUniformLocation(prog, 'coGhep'),
    sauDaTai: null, truocDaTai: null, cuDaTai: null, moiDaTai: null, ghepDaTai: null,
  };
}

/** Ảnh đã decode theo URL — hai mục là đủ (Before + After của ảnh đang mở). */
const khoAnh = new Map<string, Promise<HTMLImageElement>>();
function napAnh(url: string): Promise<HTMLImageElement> {
  let p = khoAnh.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((ok, loi) => {
      const img = new Image();
      img.onload = () => ok(img);
      // Hỏng thì QUÊN: giữ promise đã reject là phát lại đúng cú hỏng ấy cho URL này mãi mãi (review 17/09).
      img.onerror = () => { khoAnh.delete(url); loi(new Error('anh-khong-nap-duoc')); };
      img.src = url;
    });
    khoAnh.set(url, p);
    while (khoAnh.size > 4) khoAnh.delete(khoAnh.keys().next().value as string);
  }
  return p;
}

function taiAnh(ctx: Ctx, don: number, tex: WebGLTexture, img: HTMLImageElement): void {
  const { gl } = ctx;
  gl.activeTexture(gl.TEXTURE0 + don);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
}
function taiKhoi(ctx: Ctx, don: number, tex: WebGLTexture, khoi: Uint8Array, n: number): void {
  const { gl } = ctx;
  gl.activeTexture(gl.TEXTURE0 + don);
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, n, n, n, 0, gl.RGB, gl.UNSIGNED_BYTE, khoi);
}

export function LopLutKeo({
  afterUrl,
  clipLeft,
}: {
  afterUrl: string | null;
  clipLeft: number;
}): React.ReactElement | null {
  const lut = React.useSyncExternalStore(theoDoiLutKeo, docLutKeo, docLutKeo);
  /** Ảnh «trước màu» mà cú kéo KẾ sẽ dùng (scheduler báo sau mỗi khung nét) — để nạp trước lên GPU. */
  const goiYNen = React.useSyncExternalStore(theoDoiGoiYNenTruoc, docGoiYNenTruoc, docGoiYNenTruoc);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const ctxRef = React.useRef<Ctx | null>(null);
  /** Đổi mỗi lần context có lại — ép các effect dưới chạy lại trên tài nguyên mới. */
  const [doiCtx, setDoiCtx] = React.useState(0);

  const layCtx = React.useCallback((): Ctx | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    /* Context phải thuộc ĐÚNG canvas đang mount (review 17/09): một context của canvas ĐÃ THÁO vẫn «sống», vẽ vào
       nó không sinh lỗi GL nào — canvas mới thì trống trơn mà vẫn được bật `visible`, scheduler tưởng đường LUT đang
       chạy và thôi không xin khung nét. Canvas nay luôn mount (xem cuối file) nên nhánh này chỉ là chốt an toàn. */
    const cu = ctxRef.current;
    if (cu && cu.gl.canvas === canvas && !cu.gl.isContextLost()) return cu;
    if (cu && cu.gl.canvas !== canvas) {
      cu.gl.getExtension('WEBGL_lose_context')?.loseContext();
      ctxRef.current = null;
    }
    const c = taoCtx(canvas);
    if (typeof c === 'string') {
      ctxRef.current = null;
      baoLopHong(c);
      return null;
    }
    ctxRef.current = c;
    baoLopLanh();
    return c;
  }, []);

  /* Nạp hai ảnh lên GPU. `luc`: 0 = ngay (đang có LUT chờ vẽ), > 0 = làm ấm lúc rảnh sau khung nét —
     cú kéo ĐẦU của phiên từng trả 325 ms + khe rAF 305 ms cho tạo context + nạp ảnh (đo 17/09). */
  const chuanBi = React.useCallback(async (beforeUrl: string | null): Promise<Ctx | null> => {
    if (!afterUrl) return null;
    const ctx = layCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return null;
    const [sau, truoc] = await Promise.all([napAnh(afterUrl), beforeUrl ? napAnh(beforeUrl) : Promise.resolve(null)]);
    if (ctxRef.current !== ctx || ctx.gl.isContextLost()) return null;
    if (ctx.sauDaTai !== afterUrl) {
      if (canvas.width !== sau.naturalWidth || canvas.height !== sau.naturalHeight) {
        canvas.width = sau.naturalWidth;
        canvas.height = sau.naturalHeight;
      }
      taiAnh(ctx, 0, ctx.texSau, sau);
      ctx.sauDaTai = afterUrl;
    }
    if (truoc && ctx.truocDaTai !== beforeUrl) {
      taiAnh(ctx, 1, ctx.texTruoc, truoc);
      ctx.truocDaTai = beforeUrl;
    }
    return ctx;
  }, [afterUrl, layCtx]);

  // Làm ấm lúc rảnh: context + ảnh After sẵn trên GPU trước khi ngón tay chạm thanh (ảnh «trước màu»
  // chỉ biết khi có bản ghi LUT — nó có thể là B′ của scheduler chứ không phải Before của Viewer).
  React.useEffect(() => {
    if (!afterUrl) return;
    const id = window.setTimeout(() => { void chuanBi(goiYNen).catch(() => { /* ảnh chưa nạp được: lượt vẽ sẽ thử lại */ }); }, 400);
    return () => window.clearTimeout(id);
  }, [afterUrl, goiYNen, chuanBi, doiCtx]);

  // Vẽ: chỉ khi cặp khối thuộc ĐÚNG hai ảnh đang hiện; thành công mới lộ canvas.
  React.useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const hop = (l: LutKeo | null): l is LutKeo => !!l && l.nenAfterUrl === afterUrl;
    if (!hop(lut)) {
      canvas.style.visibility = 'hidden';
      return;
    }
    let conSong = true;
    void (async () => {
      try {
        const ctx = await chuanBi(lut.nenBeforeUrl);
        if (!conSong || !ctx || !hop(docLutKeo()) || docLutKeo() !== lut) return;
        const { gl } = ctx;
        if (ctx.cuDaTai !== lut.khoiCu) { taiKhoi(ctx, 2, ctx.texCu, lut.khoiCu, lut.n); ctx.cuDaTai = lut.khoiCu; }
        if (ctx.moiDaTai !== lut.khoiMoi) { taiKhoi(ctx, 3, ctx.texMoi, lut.khoiMoi, lut.n); ctx.moiDaTai = lut.khoiMoi; }
        const ghep = lut.alpha ?? null;
        if (ghep) {
          // Hệ số ghép phải là của ĐÚNG khung After đang nạp (cùng khổ) — lệch khổ là hệ số của khung khác: không vẽ.
          if (ghep.w !== canvas.width || ghep.h !== canvas.height) throw new Error('he-so-ghep-lech-kho');
          if (ctx.ghepDaTai !== ghep.data) {
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D, ctx.texGhep);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ghep.w, ghep.h, 0, gl.RED, gl.UNSIGNED_BYTE, ghep.data);
            ctx.ghepDaTai = ghep.data;
          }
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(ctx.prog);
        gl.uniform1f(ctx.uN, lut.n);
        gl.uniform1f(ctx.uHeSo, lut.heSo);
        gl.uniform1f(ctx.uCoGhep, ghep ? 1 : 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ctx.texSau);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ctx.texTruoc);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, ctx.texCu);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, ctx.texMoi);
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, ctx.texGhep);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('ve-hong');
        canvas.style.visibility = 'visible';
        canvas.dataset.lopLutKeo = 'bat';
        canvas.dataset.soLanVe = String(Number(canvas.dataset.soLanVe ?? 0) + 1); // thước đo `rthieusuat` đếm VẼ XONG, không đếm thông báo
      } catch (e) {
        if (!conSong) return; // lượt vẽ đã bị thay: lỗi của nó không còn nói gì về lớp hiện tại
        canvas.style.visibility = 'hidden';
        canvas.dataset.lopLutKeo = 'tat';
        const lyDo = e instanceof Error ? e.message : 've-hong';
        // Ảnh nền chưa nạp được là hỏng TẠM (mạng/blob vừa bị thu hồi) — nghỉ rồi thử lại; hỏng GPU mới đóng hẳn.
        // Hệ số ghép lệch khổ khung (khung After đổi khổ giữa chừng) cũng là TẠM: khung nét về, lần sau xin lại.
        if (lyDo === 'anh-khong-nap-duoc' || lyDo === 'he-so-ghep-lech-kho') baoLopTamHong();
        else baoLopHong(lyDo);
      }
    })();
    return () => { conSong = false; };
  }, [lut, afterUrl, chuanBi, doiCtx]);

  // Mất / có lại context: ẩn ngay, đóng đường LUT, dựng lại khi trình duyệt trả context.
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mat = (e: Event): void => {
      e.preventDefault(); // không thế thì `webglcontextrestored` không bao giờ bắn
      ctxRef.current = null;
      canvas.style.visibility = 'hidden';
      baoLopHong('mat-context');
    };
    const coLai = (): void => {
      ctxRef.current = null;
      if (layCtx()) setDoiCtx((k) => k + 1);
    };
    canvas.addEventListener('webglcontextlost', mat);
    canvas.addEventListener('webglcontextrestored', coLai);
    return () => {
      canvas.removeEventListener('webglcontextlost', mat);
      canvas.removeEventListener('webglcontextrestored', coLai);
      const c = ctxRef.current;
      ctxRef.current = null;
      c?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [layCtx]);

  /* Canvas LUÔN mount, ẩn sẵn (review 17/09). Bản đầu `return null` khi chưa có After: thẻ canvas bị tháo/dựng
     lại trong khi instance + `ctxRef` + listener mất-context còn sống ⇒ (1) context trỏ vào canvas đã tháo,
     (2) mở ảnh nguội thì effect listener chạy lúc CHƯA có canvas và không bao giờ chạy lại ⇒ mất context là mất
     hẳn đường LUT. Một canvas — một context — một bộ listener, sống đúng bằng component. Không After thì
     `chuanBi` trả null và effect vẽ giữ nó ẩn; chưa ai gọi `layCtx` thì cũng chưa có context nào được tạo. */
  return (
    <canvas
      ref={canvasRef}
      data-lop-lut-keo="tat"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full select-none"
      style={{ clipPath: `inset(0 0 0 ${clipLeft}%)`, visibility: 'hidden' }}
    />
  );
}
