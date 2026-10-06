/**
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * ĐO HAI ĐIỂM P-B CỦA AUDIT ASTRA — TRONG CHROME CÓ COMPOSITOR THẬT (08/09)
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Audit vòng 2 §3 P-B nêu hai điểm mà nó CHƯA đo, và nói thẳng là chưa đo:
 *   (a) `VideoPlayer` đăng ký `useStore((s) => s.currentTime)` trong một component lớn — nghi là
 *       mỗi nhịp đồng hồ kéo cả cây dựng lại;
 *   (b) vòng rAF màu vẫn thức khi KHÔNG có khung hình mới — nghi là đốt CPU lúc dừng.
 *
 * Tôi đã từ chối sửa cả hai vì «chưa có số». Đây là chỗ lấy số đó: jsdom không có đồng hồ video
 * (§L-10), còn bản `.app` ở chế độ tự kiểm KHÔNG composite cửa sổ nên WKWebView treo cả rAF lẫn
 * rVFC (xem khối nguồn ở cuối file). Người lái là `node scripts/tukiem/chay-do-pb-chrome.mjs`
 * (chạy tay, không có khoá npm): trang này ĐO và TRẢ HÀNG, người lái phán.
 *
 * ═══ ĐO GÌ ═══════════════════════════════════════════════════════════════════════════════════
 *   · `commitPhat` / `commitDung` — số lượt React commit của cây `VideoPlayer` trong 4 giây PHÁT
 *     và 4 giây DỪNG, đếm bằng `<Profiler>`. Đây là câu trả lời cho (a): nếu lúc dừng vẫn có
 *     hàng chục commit mỗi giây thì đăng ký `currentTime` đúng là đang kéo cây; nếu ≈ 0 thì
 *     không.
 *   · `rafDung` / `msTrongRafDung` — số nhịp rAF và TỔNG thời gian trang tiêu trong callback
 *     trong 4 giây DỪNG. Đây là câu trả lời cho (b) bằng con số, không bằng lập luận.
 *
 * Trang KHÔNG phán. Một trang đo tự phán là một trang đo tự bào chữa — luật của `doBed.tsx`.
 *
 * KHÔNG StrictMode: bàn này CÂN ms dựng của `VideoPlayer` bằng `<Profiler>.actualDuration`, và
 * StrictMode (dev) gọi mỗi thân component HAI lần trong cùng lượt dựng — đo trong jsdom: 10 commit
 * vẫn 10 commit nhưng 51 ms thành 102 ms. Bản cài (production) bỏ StrictMode, nên bọc nó vào đây là
 * nộp giá gấp đôi cái app trả. Vòng đời gắn → gỡ → gắn của `VideoPlayer` đã có `check:cut:swap`,
 * `check:cut:stage`, `check:cut:giutieng` soát dưới StrictMode.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';

import { VideoPlayer } from '../components/VideoPlayer';
import { useStore } from '../store/useStore';

const ngu = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** Nguồn đã sẵn sàng để nạp vào store. */
interface Nguon { url: string; ten: string; dai: number; nap: () => void }

async function doThat(lay: () => Promise<Nguon>): Promise<Record<string, unknown>> {
  const st = useStore.getState();
  st.clearAll();
  const { ten, dai, nap } = await lay();
  nap();

  /* ── ĐẾM COMMIT bằng `<Profiler>` bọc CHÍNH `VideoPlayer` ─────────────────────────────── */
  let commit = 0;
  /* KHÔNG CHỈ ĐẾM, PHẢI CÂN. «20 commit mỗi giây» tự nó không nói được là đắt hay rẻ — cùng con
     số ấy có thể là 0,2 ms hay 12 ms mỗi lượt, và chỉ cái thứ hai mới đáng đi sửa. `onRender`
     đưa sẵn `actualDuration` (ms React thật sự tiêu cho lượt dựng ấy), nên cộng luôn. */
  let msCommit = 0;
  let msCommitLonNhat = 0;
  /* HOST RIÊNG, KHÔNG MƯỢN `#root`: trang `do-chrome.html` đã `createRoot` trên `#root` rồi, và
     một `createRoot` thứ hai trên cùng nút là hai bản React tranh nhau một cây — React kêu lên
     đúng như thế ở lượt chạy đầu. Một `<div>` mới thì không tranh với ai. */
  const host = document.body.appendChild(document.createElement('div'));
  host.style.width = '960px';
  host.style.height = '600px';
  const root = createRoot(host);
  root.render(
    React.createElement(
      React.Profiler,
      {
        id: 'pb',
        onRender: (_id: string, _pha: unknown, thuc: number) => {
          commit += 1;
          msCommit += thuc;
          if (thuc > msCommitLonNhat) msCommitLonNhat = thuc;
        },
      },
      React.createElement(VideoPlayer),
    ),
  );

  const khung = (): HTMLVideoElement | null =>
    host.querySelector<HTMLVideoElement>('video[data-video-role="active"]');
  const cho0 = performance.now();
  while (performance.now() - cho0 < 20_000) {
    const v = khung();
    if (v && v.readyState >= 1) break;
    await ngu(100);
  }
  if (!khung()) return { ok: false, loi: 'không có thẻ <video> sau 20 s' };
  /* CHỐT SỚM: `<Profiler>` phải đã bắn ít nhất một lần khi cây gắn xong. Chưa bắn = máy đo chưa
     gắn được, và mọi con số dưới đây sẽ là số 0 vô nghĩa — dừng ngay chứ đừng đo tiếp rồi nộp. */
  const commitGan = commit;
  if (commitGan === 0) return { ok: false, loi: '<Profiler> không bắn lần nào lúc gắn cây — máy đo hỏng' };

  /* ── PHA 1 · PHÁT 4 giây ──────────────────────────────────────────────────────────────── */
  useStore.getState().setCurrentTime(0);
  await ngu(300);
  commit = 0; msCommit = 0; msCommitLonNhat = 0;
  useStore.getState().setIsPlaying(true);
  await ngu(4000);
  const commitPhat = commit;
  const msPhat = msCommit;
  const msPhatLonNhat = msCommitLonNhat;
  const playheadSauPhat = useStore.getState().currentTime;

  /* ── PHA 2 · DỪNG 4 giây, đo cả commit LẪN nhịp rAF ───────────────────────────────────── */
  useStore.getState().setIsPlaying(false);
  await ngu(400);              // để cú dừng lắng, không tính commit của chính nó
  commit = 0; msCommit = 0;
  let rafDung = 0;
  let msTrongRaf = 0;
  let chay = true;
  const buoc = (): void => {
    if (!chay) return;
    const t = performance.now();
    rafDung += 1;
    /* Mô phỏng ĐÚNG thân vòng màu lúc không có khung mới: đọc `currentTime` rồi so. Không gọi
       được vòng thật (nó nằm trong closure của effect), nên đo một bản sao cùng phép — và nói
       rõ đây là bản sao, đừng đọc con số này như thể đã đo vòng thật. */
    const v = khung();
    if (v) { const _ = v.currentTime; void _; }
    msTrongRaf += performance.now() - t;
    requestAnimationFrame(buoc);
  };
  requestAnimationFrame(buoc);
  /* ĐỐI CHỨNG NHỊP: `setTimeout` KHÔNG bị treo theo compositor, `requestAnimationFrame` thì có.
     Chạy song song cùng 4 giây ấy: hẹn ~60 Hz và đếm thật. `hen` cao mà `rafDung` = 0 nghĩa là
     cửa sổ không được vẽ, KHÔNG phải vòng rAF đã tự tắt. */
  let hen = 0;
  const nhipHen = setInterval(() => { hen += 1; }, 16);
  await ngu(4000);
  clearInterval(nhipHen);
  chay = false;
  const commitDung = commit;

  /* ── PHA 3 · ĐỐI CHỨNG DƯƠNG — BẮT BUỘC ────────────────────────────────────────────────
     `commitDung === 0` và `commitPhat === 0` có HAI cách đọc: «đồng hồ không kéo cây dựng lại»
     (câu trả lời tôi muốn) hoặc «máy đo không chạy» (một phép đo tự bào chữa). Không phân biệt
     được hai cái ấy thì con số vô giá trị.
     Nên: đổi một thứ mà `VideoPlayer` CHẮC CHẮN đọc — `videoScale`, có selector riêng
     `useStore((s) => s.videoScale)` — rồi đếm lại. Ra 0 ở đây nghĩa là `<Profiler>` không gắn
     được, và mọi số trên phải vứt. */
  commit = 0;
  useStore.getState().setVideoScale(1.35);
  await ngu(400);
  useStore.getState().setVideoScale(1.0);
  await ngu(400);
  const commitDoiChung = commit;

  /* rAF: trong chế độ tự kiểm, cửa sổ KHÔNG được hiện nên WKWebView không composite trang, và
     `requestAnimationFrame` bị treo — `rafDung === 0` là dấu hiệu của môi trường đo, KHÔNG phải
     một kết luận về vòng màu. Nộp kèm cờ để người gọi đọc đúng. */
  const rafChayDuoc = rafDung > 0;

  return {
    ok: true,
    rafChayDuoc,
    henTrong4s: hen,
    commitGan,
    commitDoiChung,
    mayDoChay: commitDoiChung > 0,
    nguon: ten,
    /* Điều kiện đo, phải đọc được cùng con số: một trình giải mã không theo kịp thời gian thực
       trình ít khung hơn ⇒ ít rVFC hơn ⇒ ít commit hơn — số đẹp mà vô nghĩa. */
    khungHinh: (() => { const v = khung(); return v ? `${v.videoWidth}×${v.videoHeight}` : '?'; })(),
    daiNguon: Number(dai.toFixed(2)),
    playheadSauPhat: Number(playheadSauPhat.toFixed(3)),
    daPhatThat: playheadSauPhat > 0.5,
    commitPhat,
    commitDung,
    commitMoiGiayKhiPhat: Number((commitPhat / 4).toFixed(1)),
    /* GIÁ THẬT của điểm (a): tổng ms React tiêu trong 4 s phát, quy ra phần trăm một lõi, cộng
       lượt dựng ĐẮT NHẤT — một lượt 12 ms là một khung hình rớt, dù trung bình có đẹp. */
    msReactKhiPhat: Number(msPhat.toFixed(1)),
    phanTramCpuCuaReactKhiPhat: Number(((msPhat / 4000) * 100).toFixed(2)),
    msMoiCommit: commitPhat ? Number((msPhat / commitPhat).toFixed(2)) : 0,
    msCommitDatNhat: Number(msPhatLonNhat.toFixed(2)),
    commitMoiGiayKhiDung: Number((commitDung / 4).toFixed(1)),
    rafDung,
    msTrongRafDung: Number(msTrongRaf.toFixed(2)),
    phanTramCpuCuaRaf: Number(((msTrongRaf / 4000) * 100).toFixed(3)),
  };
}

/* ── NGUỒN TRONG CHROME ────────────────────────────────────────────────────────────────────────
   VÌ SAO KHÔNG ĐO TRONG BẢN `.app`. Lượt đo đầu trong bản `.app` trả về TOÀN SỐ 0 — kể cả `rafDung`,
   thứ không thể bằng 0 khi chính tôi mở vòng lặp. Căn nguyên: chế độ tự kiểm KHÔNG hiện cửa sổ, mà
   WKWebView treo cả `requestAnimationFrame` LẪN `requestVideoFrameCallback` cho một trang không
   được composite — và rVFC chính là thứ đăng playhead vào store. Không composite ⇒ không có nhịp
   ⇒ không có commit. Con số 0 ấy nói về CÁI CỬA SỔ, không nói gì về cái app.
   Chrome `--headless=new` có compositor thật nên cả hai nhịp đều chạy. Và câu hỏi P-B là câu hỏi
   về LUỒNG ĐIỀU KHIỂN JS của chính tôi (vòng có tự hẹn lại không, store bị ghi mấy lần một giây)
   — nó không đổi theo engine. Đây là chỗ đúng để lấy số. */
const NGUON_CHROME = '/_pb_test.mp4';

async function nguonTuChrome(): Promise<Nguon> {
  const dai = await new Promise<number>((xong, hong) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.src = NGUON_CHROME;
    v.onloadedmetadata = () => xong(v.duration);
    v.onerror = () => hong(new Error(`không nạp được ${NGUON_CHROME} — người lái đã đặt liên kết chưa?`));
  });
  if (!(dai > 0)) throw new Error('không đọc được độ dài');
  const ten = 'pb-test.mp4';
  return {
    url: NGUON_CHROME,
    ten,
    dai,
    nap: () => {
      useStore.getState().setVideoSource(NGUON_CHROME, ten, dai);
      useStore.getState().loadSourceClip(ten, dai);
    },
  };
}

/** Điểm vào của `chay-do-pb-chrome.mjs`. Trả HÀNG cho người lái bàn cân; `loi` = cả lượt ĐỎ. */
export async function chayPBChrome(): Promise<{ phep: string; [k: string]: unknown }[]> {
  try {
    const kq = await doThat(nguonTuChrome);
    if (!kq.ok) return [{ phep: 'PB do', loi: String(kq.loi) }];
    if (!kq.mayDoChay) return [{ phep: 'PB doi-chung', loi: 'đối chứng dương trượt — máy đo không gắn được' }];
    return [{ phep: 'PB do', ...kq }];
  } catch (e) {
    return [{ phep: 'PB do', loi: String(e instanceof Error ? e.stack || e.message : e) }];
  }
}
