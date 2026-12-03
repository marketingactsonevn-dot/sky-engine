/**
 * KHỐI TỔNG QUAN CỦA MỘT ENGINE — dải số liệu ngang ở đầu tab «Engine & model» (06/09 vòng 7).
 *
 * =================================================================================================
 * BỆNH NÓ CHỮA, ĐO TRÊN BẢN 2.8
 * =================================================================================================
 * Câu hỏi đầu tiên người ta mở Config Hub để hỏi là «máy này đang chạy bằng gì, có mới không».
 * Trước hôm nay câu ấy được trả lời bằng một **danh sách nhãn–giá trị dựng đứng**, mỗi hàng một
 * dòng, và ở Fast Cut là NĂM hàng liền nhau (FFmpeg · dựng highlight · xoá watermark · chép lời ·
 * render và sóng âm). Ba trong năm hàng ấy đo được là **chip bị cắt cụt** — «ĐANG KIỂM…» — vì cột
 * giá trị của một hàng dọc trong drawer 448 px không đủ chỗ cho một chip có chữ.
 *
 * Một danh sách dọc còn nói sai về bản chất dữ liệu: năm con số ấy là MỘT bức ảnh chụp trạng thái
 * tại một thời điểm, không phải năm thiết lập rời nhau. Xếp ngang thì đọc được cả bức ảnh trong
 * một lượt liếc, và mỗi ô có nguyên bề rộng cột cho chữ của nó.
 *
 * =================================================================================================
 * BỐN QUYẾT ĐỊNH, MỖI CÁI MỘT LÝ DO
 * =================================================================================================
 * **(1) Số cột do NGƯỜI GỌI khai, không tự đếm.** `cot` là 2 · 3 · 4, và lớp được tra từ một bảng
 * TĨNH — Tailwind quét mã nguồn bằng chuỗi, nên `grid-cols-${n}` ghép lúc chạy là một lớp KHÔNG
 * BAO GIỜ được sinh ra; nó im lặng rơi về `grid-cols-1`. Bảng tĩnh là cách duy nhất chuyện ấy
 * không xảy ra được.
 *
 * **(2) Vạch ngăn là `divide-x`, không phải viền của từng ô.** Bốn ô có viền là bốn cái hộp; ba
 * vạch giữa năm ô là một dải. Cái ta muốn nói là «cùng một bức ảnh, đọc ngang», nên vạch.
 *
 * **(3) Giá trị mang `text-title` (15/600), nhãn mang `text-caption` (12/400 mờ).** Không dùng
 * `text-display` (28): thang ấy dành cho ĐÚNG MỘT con số lớn duy nhất của app (`LUAT-GIAO-DIEN.md`
 * §1), và bốn ô cùng lúc thì không ô nào còn là «con số lớn duy nhất» nữa.
 *
 * **(4) Chân khối là NƠI DUY NHẤT có nút.** Một câu giải thích bên trái, một hành động bên phải.
 * Không rải nút vào trong các ô số liệu: ô số liệu là thứ để ĐỌC, và một cái nút nằm giữa chúng
 * biến cả dải thành một bảng điều khiển phải dò.
 */
import React from 'react';
import { Card } from './Card';
import { cn } from './cn';

export interface OTongQuan {
  /** Nhãn dưới cùng cỡ chữ nhỏ, người gọi đã dịch. */
  nhan: string;
  /** Giá trị — chuỗi hoặc node (một `<Chip>`, một `<span title=…>`). */
  gia: React.ReactNode;
  /** Giá trị là mã máy (số bản, kiến trúc) ⇒ token mono. */
  mono?: boolean;
  /** `ok` tô mực xanh lá cho một trạng thái lành; `warn` mực hổ phách. */
  tone?: 'default' | 'ok' | 'warn' | 'muted';
  /**
   * Dòng phụ dưới giá trị — tên engine đứng sau một năng lực, vai của một con số.
   *
   * VÌ SAO CÓ (06/09 v7): mẫu Boss gửi chỉ có nhãn + giá trị, nhưng Fast Cut mang bốn NĂNG LỰC
   * mà mỗi cái có cả trạng thái LẪN tên engine chạy nó («Xoá watermark · LaMa + FFmpeg · SẴN
   * SÀNG»). Ép ba sự thật vào hai dòng là mất một — và lệnh thường trực của Boss là «design lại
   * UI, KHÔNG xoá chức năng». Nên ô có ba tầng, tầng ba mờ nhất.
   */
  phu?: React.ReactNode;
}

export interface HubTongQuanProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Glyph trước tên khối. */
  icon?: React.ReactNode;
  /** Tên khối — người gọi đã dịch. */
  title: string;
  /** Chip trạng thái ở mép phải hàng tiêu đề. */
  trangThai?: React.ReactNode;
  /** Các ô số liệu. Ô `null`/`false` bị bỏ — người gọi khỏi phải tự lọc. */
  soLieu: (OTongQuan | null | false | undefined)[];
  /** 2 · 3 · 4 cột. Xem quyết định (1). */
  cot?: 2 | 3 | 4;
  /** Câu giải thích ở chân khối, người gọi đã dịch. */
  ghiChu?: React.ReactNode;
  /** Hành động ở chân khối, mép phải. */
  hanhDong?: React.ReactNode;
}

/**
 * Bảng TĨNH — xem quyết định (1) ở đầu file.
 *
 * Ngưỡng đo bằng `@container` (bề rộng CỦA THẺ), không `md:` (bề rộng cửa sổ): app phóng giao diện
 * bằng CSS `zoom` và media query đo viewport thật, nên một ngưỡng viewport nói dối ở mọi mức zoom
 * khác 1 — cùng lý do `DialogColumns` đã chọn `@container`.
 *
 * DƯỚI NGƯỠNG THÌ HAI CỘT VÀ **KHÔNG VẠCH**. `divide-x` trong CSS là `> * + *`, nên trên lưới hai
 * cột nó vẽ một vạch bên trái ô thứ ba — tức một vạch dọc mọc giữa đầu hàng thứ hai, đúng chỗ
 * không có gì để ngăn. Đo được ngay lượt đầu ở drawer 448 px.
 */
const COT: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 @min-[460px]:grid-cols-3',
  4: 'grid-cols-2 @min-[460px]:grid-cols-4',
};

const MUC: Record<NonNullable<OTongQuan['tone']>, string> = {
  default: 'text-ink',
  ok: 'text-ok-ink',
  warn: 'text-warn-ink',
  muted: 'text-ink-soft',
};

export const HubTongQuan = React.forwardRef<HTMLDivElement, HubTongQuanProps>(function HubTongQuan(
  { icon, title, trangThai, soLieu, cot = 4, ghiChu, hanhDong, className, children, ...rest },
  ref,
) {
  const o = soLieu.filter((x): x is OTongQuan => !!x);
  /* Ít ô hơn số cột khai ⇒ hạ số cột, nếu không dải để lại một ô trống toác ở mép phải. Kẹp
     xuống 2 là sàn: một ô đứng một mình trong lưới thì không còn là dải số liệu nữa. */
  const soCot: 2 | 3 | 4 = o.length >= 4 && cot === 4 ? 4 : o.length >= 3 && cot >= 3 ? 3 : 2;
  return (
    <Card ref={ref} {...rest} className={cn('flex min-w-0 flex-col gap-4 border border-hairline', className)} padding="md">
      {/* Hàng tiêu đề dựng tại chỗ chứ không mượn `title` của `Card`: `Card` bọc tiêu đề trong một
          `truncate` không có chỗ cho glyph, mà glyph mới là thứ phân biệt khối này với một thẻ
          thường khi mắt quét dọc cả tab. */}
      <div className="flex min-w-0 items-center gap-2">
        {icon ? (
          <span className="inline-flex shrink-0 items-center text-ink-soft [&>svg]:size-4" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <h4 className="min-w-0 truncate text-title text-ink" title={title}>{title}</h4>
        {trangThai !== undefined ? <span className="ml-auto shrink-0">{trangThai}</span> : null}
      </div>

      {o.length > 0 ? (
        <div className="@container">
        <div
          className={cn(
            'grid min-w-0 gap-y-4 divide-hairline @min-[460px]:gap-y-0 @min-[460px]:divide-x',
            COT[soCot],
          )}
        >
          {o.map((x, i) => (
            <div
              key={`${x.nhan}-${i}`}
              className={cn(
                'flex min-w-0 flex-col gap-1',
                /* Đệm chỉ mọc cùng lúc với vạch: dưới ngưỡng, khe của lưới đã làm việc ấy rồi, và
                   thêm đệm nữa là ăn mất bề rộng chữ ở đúng chỗ hẹp nhất. */
                i === 0 ? '@min-[460px]:pr-3' : i === o.length - 1 ? '@min-[460px]:pl-3' : '@min-[460px]:px-3',
              )}
            >
              <span className="truncate text-caption text-ink-soft" title={x.nhan}>{x.nhan}</span>
              {/* GIÁ TRỊ XUỐNG DÒNG, KHÔNG CẮT (06/09 v7). Bản đầu của dải này dùng `truncate` và
                  đo được ngay: «chỉ có ở bản cài» ra «chỉ có ở bản …», «ĐANG KIỂM…» ra «ĐANG
                  KIỂ…». Cắt một NHÃN còn chấp nhận được vì `title` đọc lại được; cắt một GIÁ TRỊ
                  là giấu đúng câu trả lời mà người ta mở hub ra để đọc. Ô cao thêm một dòng rẻ
                  hơn nhiều so với một câu trả lời mất chữ. */}
              <span
                className={cn('min-w-0 break-words', x.mono ? 'text-mono' : 'text-title', MUC[x.tone ?? 'default'])}
              >
                {x.gia}
              </span>
              {x.phu !== undefined ? (
                <span
                  className="min-w-0 truncate text-caption text-ink-mute"
                  title={typeof x.phu === 'string' ? x.phu : undefined}
                >
                  {x.phu}
                </span>
              ) : null}
            </div>
          ))}
        </div>
        </div>
      ) : null}

      {/* CON CỦA KHỐI — thứ CHỈ engine ấy có: một `Callout` giải thích, thanh tiến độ khi đang
          tải, dòng kết quả sau lượt kiểm, dải «cần khởi động lại».
          ⚠ BẢN ĐẦU CỦA COMPONENT NÀY KHÔNG VẼ `children` (07/09 v8). Nó không hỏng lúc biên
          dịch — `children` là prop hợp lệ của mọi component — nên `EngineBlock` lồng bốn khối vào
          đây và cả bốn BIẾN MẤT không một lời báo. `check:engineupdate` bắt được (4 phép đỏ: thanh
          tiến độ, báo cáo sau tải, câu lỗi, dải khởi động lại). Bài học đúng họ «cửa mở rồi không
          ai dùng», chỉ ngược chiều: người gọi dùng một cửa CHƯA MỞ. */}
      {children}

      {ghiChu !== undefined || hanhDong !== undefined ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          {ghiChu !== undefined ? (
            <p className="min-w-0 flex-1 text-caption text-ink-soft">{ghiChu}</p>
          ) : (
            <span />
          )}
          {hanhDong !== undefined ? <span className="shrink-0">{hanhDong}</span> : null}
        </div>
      ) : null}
    </Card>
  );
});
