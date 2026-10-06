/**
 * BA NÚT «CÁCH NHÌN» CỦA HEADER — Control Center · ngôn ngữ · sáng/tối — dùng chung cho CẢ HAI
 * workspace (tách khỏi `Header.tsx` khi gộp FastCut, 15/08).
 *
 * Ba nút này đổi CÁCH NHÌN app, không đổi một pixel nào của ảnh hay một giây nào của clip, nên
 * chúng phải đứng y một chỗ, y một hình dạng, dù đang ở Retouch hay Cut — người dùng đổi workspace
 * mà nút sáng/tối nhảy chỗ là app «giật». Header của Retouch vẽ chúng giữa cụm nạp-ảnh và cụm
 * xuất; `CutHeaderActions` vẽ chúng giữa Undo/Redo và cụm render. Cả hai gọi đúng component này,
 * không có bản chép thứ hai để lệch.
 *
 * Mọi ghi chú về nút NGÔN NGỮ (nhãn là ngôn ngữ ĐANG DÙNG, không phải ngôn ngữ sẽ chuyển sang —
 * lệnh Đại ca 01/08) chuyển nguyên từ `Header.tsx` sang đây, xem ngay trên nút.
 */
import React from 'react';
import type { ReactNode } from 'react';
import { Moon, Settings2, Sun } from 'lucide-react';
/* `IconButton` không còn được gọi thẳng ở đây: ba nút đi qua `NutMuc`, thứ gọi đúng `IconButton`
   ấy với đúng các thuộc tính cũ — xem `mucCachNhin` phía dưới. */
import { HeaderOverflow, MucGomContext, NutMuc, useHeaderHep, type MucHeader } from './HeaderOverflow';
import { useI18n, type Lang, type TFunction } from '../lib/i18n';
/* Một bản `mod()` cho cả app (04/09): bản chép tay ở đây từng lệch được với `Header.tsx`. */
import { mod } from '../lib/platform';
/* Chỉ kiểu — `import type` bị xoá lúc biên dịch nên không có vòng import với Header.tsx. */
import type { Theme } from './Header';

export interface HeaderViewControlsProps {
  theme?: Theme;
  onToggleTheme?: () => void;
  onOpenControlCenter?: () => void;
  /**
   * Ổ cắm giữa nút Control Center và nút ngôn ngữ. Retouch cắm nút LƯỚI KHUÔN MẶT vào đây — đó là
   * đúng chỗ của nó trên bản 13/08 (Control Center · lưới mặt · VI/EN · sáng/tối), và giữ nguyên thứ
   * tự ấy là điều kiện «không dời một nút nào của Retouch» khi gộp. Cut không cắm gì → ba nút liền.
   */
  afterControlCenter?: ReactNode;
}

/**
 * BA NÚT CÁCH-NHÌN, DẠNG DỮ LIỆU — nguồn DUY NHẤT của cả hai hình dạng (mũi B4, 28/08).
 *
 * Trước mũi B4 ba nút này chỉ tồn tại dưới dạng JSX ngay trong component dưới đây. Khi header
 * hẹp lại (bug B-4) Retouch phải GOM chúng vào nút «…», mà một menu thì cần chính cái tên khả
 * truy cập ấy làm chữ. Viết lại lần thứ hai trong `Header.tsx` là mở đúng cái cửa mà đầu file
 * này đã cấm: «không có bản chép thứ hai để lệch». Nên ba nút thành ba `MucHeader`, và:
 *
 *   · component dưới đây vẽ chúng thành ba nút tròn (Cut · Download · MiniMax · Retouch-rộng);
 *   · `Header.tsx` khi hẹp đưa cùng ba mục ấy vào `<HeaderOverflow>`.
 *
 * DOM sinh ra KHÔNG ĐỔI một ký tự so với bản JSX cũ — `NutMuc` gọi đúng `IconButton` với đúng
 * `variant="secondary"`, đúng `aria-label`, đúng `title`, đúng `className`. Đó là điều kiện để
 * gate nào tra nút bằng `aria-label` cũng không phải sửa.
 *
 * `t` và `lang` đi vào bằng THAM SỐ chứ không gọi hook bên trong: hàm này còn được gọi từ
 * `Header.tsx` (đã có sẵn `t`), và một hàm thuần thì gate gọi thẳng được, không phải mount.
 */
export function mucCachNhin(opts: {
  t: TFunction;
  lang: Lang;
  toggleLang: () => void;
  theme: Theme;
  onToggleTheme?: () => void;
  onOpenControlCenter?: () => void;
}): [MucHeader, MucHeader, MucHeader] {
  const { t, lang, toggleLang, theme, onToggleTheme, onOpenControlCenter } = opts;
  return [
    {
      key: 'control-center',
      icon: <Settings2 />,
      label: t('Open Control Center'),
      title: t('Control Center ({key})', { key: mod(',') }),
      onClick: onOpenControlCenter,
    },
    /* ═══ NÚT NGÔN NGỮ — NHÃN LÀ NGÔN NGỮ ĐANG DÙNG, KHÔNG PHẢI NGÔN NGỮ SẼ CHUYỂN SANG ═══
       LỆNH ĐẠI CA 01/08, nguyên văn: «nếu giao diện đang là tiếng anh thì ghi EN, nếu đang
       là tiếng việt thì ghi VI; bấm để chuyển».

         giao diện tiếng Việt  → nút ghi  VI
         giao diện tiếng Anh   → nút ghi  EN

       AI ĐỌC ĐẾN ĐÂY MÀ ĐỊNH "SỬA LẠI CHO ĐÚNG": ĐỪNG. Bản cũ ghi ngôn ngữ SẼ chuyển sang
       (đang tiếng Việt thì in "EN"), và Đại ca đã bắt tận tay đúng chỗ này. Nút này KHÔNG
       theo quy ước của nút sáng/tối bên cạnh — nút sáng/tối vẽ MẶT TRỜI khi đang tối vì
       hình mặt trời không tự xưng "đây là chủ đề đang bật", còn hai chữ cái thì có: "VI"
       đọc thẳng ra là "tiếng Việt", và người dùng đọc nó như một CÁI NHÃN TRẠNG THÁI chứ
       không như một lời hứa. Việc bấm vào sẽ ra gì nằm ở tooltip, chỗ có đủ chữ để nói.

       Nút CHỮ chứ không phải icon: lucide không có hình nào nói "ngôn ngữ" mà không bị đọc
       nhầm thành quả địa cầu / trợ giúp. Trong menu «…» hai chữ cái ấy vào ô icon 16px và
       vẫn đọc được — chính vì thế `MucHeader.icon` là `ReactNode` chứ không phải một icon. */
    {
      key: 'lang',
      icon: lang === 'vi' ? 'VI' : 'EN',
      label: lang === 'vi' ? 'Switch to English' : t('Switch to Vietnamese'),
      title: lang === 'vi' ? 'Switch to English' : t('Switch to Vietnamese'),
      onClick: toggleLang,
      className: 'text-label',
    },
    {
      key: 'theme',
      icon: theme === 'dark' ? <Sun /> : <Moon />,
      label: theme === 'dark' ? t('Switch to the light theme') : t('Switch to the dark theme'),
      title: t('Toggle light / dark'),
      onClick: onToggleTheme,
    },
  ];
}

export function HeaderViewControls({
  theme = 'light',
  onToggleTheme,
  onOpenControlCenter,
  afterControlCenter,
}: HeaderViewControlsProps) {
  /* LANGUAGE SWITCH IN THE HEADER — language is an APP-WIDE matter, and Control Center is a drawer
     you must open to see. Both places read/write the same state; there is no second copy. */
  const { t, lang, toggle: toggleLang } = useI18n();
  const [cc, ngonNgu, chuDe] = mucCachNhin({
    t,
    lang,
    toggleLang,
    theme,
    onToggleTheme,
    onOpenControlCenter,
  });

  /* ── HEADER HẸP: BA NÚT (VÀ NHỮNG GÌ CỤM WORKSPACE GỬI KÈM) GOM VÀO MỘT NÚT «…» (04/09) ────
     Cùng khuôn với cụm Retouch trong `Header.tsx`: mục là DỮ LIỆU, `<HeaderOverflow>` vẽ nó
     thành menu. `MucGomContext` là chỗ Cut đưa mở/lưu dự án (đứng TRƯỚC) và thư-mục-ra (đứng
     SAU) vào — thứ tự trong menu y thứ tự trên thanh rộng. Ổ `afterControlCenter` (Retouch cắm
     lưới mặt, nhưng Retouch không đi qua component này) vẫn được vẽ để không mất một nút nào. */
  const hep = useHeaderHep();
  const gom = React.useContext(MucGomContext);
  if (hep) {
    return (
      <>
        {afterControlCenter}
        <HeaderOverflow
          nhan={t('More actions')}
          muc={[...(gom?.truoc ?? []), cc, ngonNgu, chuDe, ...(gom?.sau ?? [])]}
        />
      </>
    );
  }

  return (
    <>
      <NutMuc muc={cc} />

      {afterControlCenter}

      <NutMuc muc={ngonNgu} />
      <NutMuc muc={chuDe} />
    </>
  );
}
