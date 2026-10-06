/**
 * KHỐI «ENGINE» CỦA CONFIG HUB MINIMAX (28/08, mũi UPDATE).
 *
 * VÌ SAO FILE NÀY NẰM Ở `components/` CHỨ KHÔNG Ở `minimax/components/`: Control Center cắm nó
 * thẳng vào thẻ MiniMax, cùng đường với `StorageCard` — một component TỰ đi hỏi Rust thì không
 * cần vỏ app bơm slot, và bắt `App.tsx` chuyền thêm một slot rỗng chỉ là thêm một chỗ có thể
 * quên nối (nguyên văn lý lẽ ở ghi chú `StorageCard` trong `ControlCenter.tsx`).
 * Nó gọi IPC qua `minimax/host.ts` — LUẬT MỘT CỬA của workspace MiniMax vẫn nguyên: mọi
 * `invoke` của nhánh MiniMax chỉ sống trong host.ts, ở đây chỉ gọi hàm đã bọc.
 *
 * ==========================================================================================
 * KHẢO SÁT: «ENGINE» CỦA MINIMAX LÀ GÌ, VÀ VÌ SAO KHÔNG CÓ NÚT TẢI
 * ==========================================================================================
 * Nó là HAI THỨ chồng nhau, và cả hai đều không tải nóng được:
 *
 *   1. **Runtime** — `sky-h3-bridge` (sidecar cạnh file thực thi) + h3 dựng từ nguồn tại một
 *      **revision PIN**. Đại ca đã cấm đổi pinned revision khi không có lý do và không có gate;
 *      `check:minimax:engine-pin` canh đúng điều đó. Một nút «Cập nhật engine» tải nóng chính là
 *      cách qua mặt lệnh ấy bằng giao diện, nên nút đó không được phép tồn tại.
 *   2. **Gói model** — 100+ GB weight. Chúng CÓ đường tải thật, nhưng đường ấy đã có nhà riêng
 *      ngay bên dưới trong cùng thẻ này (`ModelPanel`: tải · dừng · gỡ · cổng license). Vẽ thêm
 *      một nút tải thứ hai ở đây là hai cửa cho một việc — thứ mà mọi mục khác của app đã học
 *      cách không làm.
 *
 * Nên: `mode='withApp'`, và ô «Kiểm tra bản app mới» nối vào đúng `check_update` sẵn có.
 *
 * ==========================================================================================
 * MŨI DỌN 28/08 — «RUNTIME H3: KHÔNG TÌM THẤY» Ở BẢN DEV KHÔNG PHẢI LỖI RUNTIME
 * ==========================================================================================
 * Đại ca báo: mở Config Hub ở bản dev thấy runtime H3 «không tìm thấy». Truy ra thì con chữ ấy
 * KHÔNG BAO GIỜ đến từ Rust — trong vỏ Tauri, `minimax_status` luôn trả `pinnedRevision` nên ô
 * phiên bản luôn có số, còn «engine chưa cài» được nói ở dòng `ENGINE:` bên dưới. Chuỗi rỗng
 * (⇒ «không tìm thấy») chỉ xảy ra khi `engineStatus()` KHÔNG HỎI ĐƯỢC AI:
 *
 *   · **dev web** (`npm run dev` + trình duyệt): không có `__TAURI_INTERNALS__`, không có tiến
 *     trình Rust nào để hỏi. Đây là ca Đại ca gặp — và nó KHÔNG PHẢI LỖI: runtime là sidecar
 *     native, bản web không thể thấy nó dù engine có nằm sờ sờ trên đĩa.
 *   · **trong vỏ mà lệnh vẫn lỗi**: hiếm, nhưng lúc đó câu lỗi của Rust là thứ đáng đọc nhất —
 *     bản cũ nuốt nó trong `.catch(() => setStatus(null))` rồi in ra đúng hai chữ vô nghĩa.
 *
 * Nên khối này nay tách BỐN trạng thái: đang hỏi · hỏi được · **không có vỏ để hỏi** (chữ riêng
 * + câu giải thích, không dùng chữ «không tìm thấy») · hỏi mà lỗi (giữ «không tìm thấy» NHƯNG
 * in nguyên câu lỗi). Chữ thay thế đi qua prop `missingLabel` của `EngineBlock`.
 * Trong vỏ dev (`npm run desktop:dev`) engine vẫn đo được thật: `duong_bridge()` có nhánh
 * `src-tauri/binaries/…` và `san_h3()` có nhánh `src-tauri/resources/h3` — đo 28/08 tại máy Đại
 * ca: cả hai đều CÓ, nên bản dev-vỏ báo `READY` chứ không báo thiếu.
 */
import * as React from 'react';
import { Disclosure } from './ui';
import { EngineBlock } from './EngineBlock';
import { useKiemBanApp } from '../lib/useKiemBanApp';
import { useT } from '../lib/i18n';
import { engineStatus, isTauri, type MiniMaxEngineStatusWire } from '../minimax/host';
import { MODEL_PACKAGES } from '../minimax/core/presets';

/** Băm dài 40 ký tự không đọc được bằng mắt; bảy ký tự đầu là quy ước git và đủ để đối chiếu. */
function revisionNgan(rev: string): string {
  return rev.length > 7 ? rev.slice(0, 7) : rev;
}

export function MiniMaxEngineBlock() {
  const t = useT();
  const kiemApp = useKiemBanApp();
  /* `undefined` = CHƯA HỎI XONG · `null` = hỏi rồi mà Rust từ chối (không ở trong Tauri, hoặc
     lệnh lỗi). Ba trạng thái chứ không hai — xem §I-9: «chưa biết» và «không có» là hai màn
     hình khác nhau. */
  const [status, setStatus] = React.useState<MiniMaxEngineStatusWire | null | undefined>(undefined);
  /* Câu lỗi của lượt hỏi hỏng — `null` = chưa có lỗi nào. KHÔNG nuốt: xem khối MŨI DỌN đầu file. */
  const [loi, setLoi] = React.useState<string | null>(null);
  /* Có vỏ native để mà hỏi không. Đọc MỘT LẦN lúc render đầu: `__TAURI_INTERNALS__` được vỏ bơm
     vào trước khi bundle chạy, nó không mọc ra giữa phiên. */
  const trongVo = isTauri();

  /* Hỏi lại MỖI LẦN khối này mount (= mỗi lần mở Control Center ở workspace MiniMax), cùng lệ
     với yt-dlp bên Download và FFmpeg bên Cut: người dùng có thể vừa cài lại app xong và đây là
     chỗ họ vào kiểm tra. `minimax_status` chỉ dò đường dẫn + đọc RAM, không đụng weight. */
  React.useEffect(() => {
    /* Không có vỏ thì KHÔNG gọi — gọi để nhận một promise reject rồi hiển thị nó như lỗi engine
       chính là cách bản cũ biến «đang xem bằng trình duyệt» thành «runtime hỏng». */
    if (!trongVo) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    engineStatus()
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
        setLoi(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setStatus(null);
        /* Rust trả `{ code, message }` (LoiModel); thứ khác thì cứ in ra như nó là. */
        const o = e as { code?: unknown; message?: unknown } | null;
        const ma = typeof o?.code === 'string' ? o.code : '';
        const cau = typeof o?.message === 'string' ? o.message : String(e);
        setLoi(ma ? `${ma} — ${cau}` : cau);
      });
    return () => {
      cancelled = true;
    };
  }, [trongVo]);

  /* Phiên bản hiển thị = REVISION PIN mà Rust gửi lên, không phải một hằng chép trong TS.
     Chưa hỏi xong ⇒ `null` (khối tự hiện «đang hỏi…»); HỎI ĐƯỢC ⇒ luôn có số, kể cả khi engine
     chưa cài — ca ấy nói bằng dòng `ENGINE: NOT INSTALLED` bên dưới chứ không bằng ô phiên bản.
     Chuỗi rỗng CHỈ còn nghĩa «không hỏi được ai», và `missingLabel` bên dưới nói ra vì sao
     (sửa 28/08 mũi DỌN — chú thích cũ ở đây khai sai chính điểm đó).
     `bridgePath` có mặt mà `engine === 'missing'` là ca thiếu shader — `detail` nói ra. */
  const version = status === undefined ? null : status === null ? '' : revisionNgan(status.pinnedRevision);

  return (
    <EngineBlock
      engineName={t('MiniMax H3 runtime (sky-h3-bridge)')}
      version={version}
      /* Không có vỏ ⇒ KHÔNG viết «không tìm thấy»: chưa ai đi tìm cả. */
      missingLabel={trongVo ? undefined : t('installed app only')}
      /* BA Ô, CÙNG KHUÔN VỚI FAST CUT (07/09 v8, lệnh Boss). Trước hôm nay khối này có ĐÚNG MỘT
         ô (phiên bản runtime) cộng một `StatRow` «Engine» chứa một chip — tức một chip trạng thái
         NẰM TRONG một hàng, ngay dưới một chip trạng thái khác ở góc phải khối. Hai chip nói cùng
         một điều, cách nhau một dòng. Nay trạng thái chỉ ở chip góc phải, còn dải nói ba sự thật
         rời nhau: runtime nào · ghim ở revision nào · có mấy gói model. */
      /* KHÔNG có dòng phụ cho ô phiên bản ở đây (khác Fast Cut và Download): nhãn của ô đã là
         «Runtime MiniMax H3 (sky-h3-bridge)» — thêm «Runtime sinh video» ngay dưới là nói lại
         cùng một điều bằng chữ khác. `check:chu` đếm văn xuôi thường trực của hub và bắt đúng
         chỗ này (630/615 ký); bỏ dòng thừa là cách sửa đúng, không phải nới trần. */
      soLieu={[
        status ? { nhan: t('Pinned revision'), gia: status.pinnedRevision, mono: true } : null,
        /* Không dòng phụ «tải riêng»: hai thẻ gói ngay dưới đã mang nút «Tải về», tức đã nói
           đúng điều ấy bằng một thứ bấm được. `check:chu` đếm văn xuôi thường trực của hub — chữ
           nào nói lại điều màn hình đã nói thì nó là chữ phải bớt, không phải trần phải nới. */
        { nhan: t('Model packs'), gia: String(Object.keys(MODEL_PACKAGES).length) },
      ]}
      detail={status ? (
        <>
          {/* Đường bridge là chi tiết kỹ thuật thuần — giữ trong khối gập, không lên dải. */}
          <Disclosure summary={t('Technical details')}>
            <div className="flex flex-col gap-1">
              {status.bridgePath ? (
                <span className="block break-all text-mono text-ink-soft">{status.bridgePath}</span>
              ) : null}
            </div>
          </Disclosure>
        </>
      ) : status === null ? (
        /* Hai ca «không có số», hai câu khác nhau — đây là toàn bộ điểm của MŨI DỌN. */
        <>
          <span className="block">
            {trongVo
              ? t('The app could not read the runtime status. The message below is what the native side said.')
              : /* MŨI TEXT2 (29/08): rút 148 → ~105 ký, giữ đúng hai vế mà check:engineupdate
                   canh («browser preview» + «Nothing is missing on disk»); vế «sidecar native»
                   là chi tiết kiến trúc, không giúp người đọc quyết định gì. */
                t('This browser preview cannot see the H3 runtime — only the installed SKY Engine app can. Nothing is missing on disk.')}
          </span>
          {loi ? <span className="mt-1 block break-all text-mono text-ink-soft">{loi}</span> : null}
        </>
      ) : undefined}
      mode="withApp"
      checking={kiemApp.checking}
      checkResult={kiemApp.message}
      checkFound={kiemApp.found}
      onCheck={kiemApp.check}
    />
  );
}
