/**
 * BẢNG PHÍM TẮT — MỘT HỘP CHO CẢ BỐN WORKSPACE (07/09, mẫu Boss gửi).
 *
 * ================================================================================================
 * BA BẢNG THÀNH MỘT
 * ================================================================================================
 * Trước hôm nay app có hai bảng và một khoảng trống:
 *   · `cut/components/ShortcutsDialog.tsx` — sửa được, nhưng chỉ Fast Cut và bố cục một cột dài.
 *   · `components/ShortcutsOverlay.tsx`    — hai cột CHỮ CHẾT, không sửa được một phím nào.
 *   · Download · MiniMax                    — không có gì.
 * Hộp này thay cả ba. Nó nhận `phamVi` và tự bày `chung` + phạm vi ấy, nên bốn workspace dùng
 * ĐÚNG một component, một luật gán phím, một luật dò xung đột.
 *
 * ================================================================================================
 * BỐ CỤC — THEO MẪU BOSS GỬI, VÀ VÌ SAO TỪNG MẢNH ĐỨNG Ở ĐÓ
 * ================================================================================================
 *   ┌ tìm kiếm ────────────────────────────┬ nhóm đang lọc ┬ Đặt lại tất cả ┐
 *   ├ rãnh nhóm ─┬ THẺ NHÓM ───────────────────────────────────────────────┤
 *   │ Tất cả  54 │ ▸ Ứng dụng          4      Trung tâm cấu hình      ⌘ , │
 *   │ Ứng dụng 4 │                            Sang Fast Cut           ⌘ 1 │
 *   │ Sửa      5 │ ▸ Sửa               5      …                           │
 *   │ …          │                                                        │
 *   │ ─────────  │                                                        │
 *   │ 🔒 Cố định │                                                        │
 *   │ [ Mẹo    ] │                                                        │
 *   └────────────┴────────────────────────────────────────────────────────┘
 *
 * · RÃNH TRÁI CÓ SỐ ĐẾM vì câu hỏi đầu tiên của người mở bảng này là «có bao nhiêu phím và chúng
 *   thuộc về đâu» — một danh sách nhóm không số là một mục lục không nói gì. Số đếm là số THẬT
 *   sau khi lọc, nên gõ vào ô tìm là thấy ngay nhóm nào còn dòng.
 * · NHÓM «PHÍM CỐ ĐỊNH» ĐỨNG DƯỚI MỘT VẠCH, có ổ khoá: chúng không gán lại được (Escape, mũi tên
 *   khi đang chọn lớp phủ…) nên trộn chúng vào danh sách gán được là mời người ta bấm vào một
 *   thứ không bấm được. Vạch ngăn nói điều đó mà không cần một câu chữ.
 * · THẺ MẸO Ở CHÂN RÃNH thay cho một dòng hướng dẫn dưới tiêu đề: rãnh chỉ cao chừng 300px cạnh
 *   một cột dài, và khoảng trống ấy đọc ra là «hộp bị hở». Cùng thủ pháp `divider` của
 *   `DialogColumn`.
 * · GẤP/MỞ TỪNG NHÓM: một workspace có tới 40 dòng, và người đi tìm một phím Playback không cần
 *   nhìn 9 dòng Editing trên đường xuống.
 *
 * ================================================================================================
 * BẮT PHÍM: NGHE Ở PHA CAPTURE, TRƯỚC CẢ ESCAPE CỦA VỎ
 * ================================================================================================
 * Đang gán phím thì Escape là «thôi gán», không phải «đóng hộp» — nếu nghe sau vỏ thì một cú
 * Escape vừa huỷ lượt gán vừa đóng luôn cái hộp. Đây là luật `ShortcutsDialog` của Fast Cut đã
 * chốt từ 04/09; giữ nguyên từng chữ.
 */

import React from 'react';
import {
  AlertTriangle,
  AppWindow,
  ChevronDown,
  Clapperboard,
  Clipboard,
  Cpu,
  Crop,
  Film,
  Flag,
  Folder,
  FolderOpen,
  Image,
  Keyboard,
  ListVideo,
  Lock,
  Monitor,
  PlayCircle,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
} from 'lucide-react';

import { Button, Callout, DialogShell, IconButton, KeyCap } from '../ui';
import { cn } from '../ui/cn';
import { useT } from '../../lib/i18n';
import {
  daDoiPhim,
  dinhNghiaCua,
  docPhim,
  datPhim,
  doiPhimCuaNguoiKhac,
  hopPhimTuSuKien,
  nhanHopPhim,
  phimCam,
  timXungDot,
  traVePhim,
  traVeTatCa,
  PHIM_TAT_CUT_DOI,
  PHIM_TAT_DOI,
  type DinhNghiaPhim,
  type PhamVi,
} from '../../lib/phimTat/dangKy';

export interface HopPhimTatProps {
  open: boolean;
  onClose: () => void;
  phamVi: Exclude<PhamVi, 'chung'>;
}

/** Nhóm «phím cố định» luôn xuống cuối và đứng dưới một vạch — xem khối BỐ CỤC ở đầu file. */
const NHOM_CO_DINH = 'Fixed keys';

/**
 * GLYPH CỦA TỪNG NHÓM — mẫu Boss gửi có một icon trước mỗi tên nhóm, ở CẢ rãnh trái lẫn đầu thẻ.
 *
 * Không phải trang trí: rãnh là một cột mười dòng chữ dài ngắn khác nhau, và mắt tìm một hình
 * nhanh hơn tìm một từ. Nhóm nào chưa có glyph rơi về `Keyboard` — thà một hình chung còn hơn
 * một hàng thụt vào so với các hàng khác.
 */
const GLYPH_NHOM: Record<string, React.ReactElement> = {
  App: <AppWindow />,
  Interface: <Monitor />,
  Tools: <Scissors />,
  Playback: <PlayCircle />,
  Navigation: <Film />,
  Editing: <Crop />,
  View: <Monitor />,
  Project: <Folder />,
  Photos: <Image />,
  Culling: <Flag />,
  Queue: <ListVideo />,
  Clipboard: <Clipboard />,
  Create: <Clapperboard />,
  Engine: <Cpu />,
  Library: <FolderOpen />,
  [NHOM_CO_DINH]: <Lock />,
};

function glyphNhom(ten: string): React.ReactElement {
  return GLYPH_NHOM[ten] ?? <Keyboard />;
}

interface Nhom {
  ten: string;
  dong: DinhNghiaPhim[];
}

/** Gom theo nhóm, GIỮ THỨ TỰ xuất hiện trong sổ (sổ đã xếp `chung` trước, phạm vi riêng sau). */
function gomNhom(ds: readonly DinhNghiaPhim[]): Nhom[] {
  const ra: Nhom[] = [];
  for (const d of ds) {
    const co = ra.find((g) => g.ten === d.nhom);
    if (co) co.dong.push(d);
    else ra.push({ ten: d.nhom, dong: [d] });
  }
  // Cố định xuống cuối, thứ tự các nhóm còn lại không đổi.
  return [...ra.filter((g) => g.ten !== NHOM_CO_DINH), ...ra.filter((g) => g.ten === NHOM_CO_DINH)];
}

export function HopPhimTat({ open, onClose, phamVi }: HopPhimTatProps): React.ReactElement | null {
  const t = useT();
  const [tim, setTim] = React.useState('');
  const [nhomLoc, setNhomLoc] = React.useState<string | null>(null);
  const [dangBat, setDangBat] = React.useState<string | null>(null);
  const [gap, setGap] = React.useState<Record<string, boolean>>({});
  const [vaCham, setVaCham] = React.useState<{ id: string; hop: string; idKhac: string } | null>(null);
  /** Tổ hợp vừa bị từ chối + khoá i18n của lý do (§4.7). */
  const [biCam, setBiCam] = React.useState<{ hop: string; lyDo: string } | null>(null);
  const [bang, setBang] = React.useState(() => docPhim(phamVi));

  const dinhNghia = React.useMemo(() => dinhNghiaCua(phamVi), [phamVi]);

  /* Mở lại hộp là một tờ giấy trắng: lượt trước có thể đã bỏ dở giữa một cú gán, và một hộp nhớ
     trạng thái dở dang của lần trước là một hộp làm người dùng giật mình. */
  React.useEffect(() => {
    if (!open) return;
    setBang(docPhim(phamVi));
    setTim('');
    setNhomLoc(null);
    setDangBat(null);
    setVaCham(null);
    setBiCam(null);
    setGap({});
  }, [open, phamVi]);

  React.useEffect(() => {
    const lam = (): void => setBang(docPhim(phamVi));
    window.addEventListener(PHIM_TAT_DOI, lam);
    window.addEventListener(PHIM_TAT_CUT_DOI, lam);
    return () => {
      window.removeEventListener(PHIM_TAT_DOI, lam);
      window.removeEventListener(PHIM_TAT_CUT_DOI, lam);
    };
  }, [phamVi]);

  /* ── BẮT PHÍM ─────────────────────────────────────────────────────────────────────────────── */
  React.useEffect(() => {
    if (!open || dangBat === null) return undefined;
    const bat = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        setDangBat(null);
        return;
      }
      const hop = hopPhimTuSuKien(e);
      if (!hop) return; // chỉ mới nhấn ⌘/⇧ — chờ tiếp, đừng gán một tổ hợp nửa vời
      /* TỪ CHỐI NGAY, KHÔNG LƯU RỒI IM (08/09, audit §4.7). Khác hẳn va chạm ở dưới: va chạm là
         «phím này đang của việc khác, có muốn cướp không» — còn đây là «phím này KHÔNG dùng
         được», nên không có nút Thay, chỉ có một câu nói vì sao. */
      const cam = phimCam(hop, phamVi);
      if (cam) {
        setBiCam({ hop, lyDo: cam });
        setDangBat(null);
        return;
      }
      const khac = timXungDot(dangBat, hop, phamVi, bang);
      if (khac) {
        setVaCham({ id: dangBat, hop, idKhac: khac });
        setDangBat(null);
        return;
      }
      datPhim(dangBat, hop);
      setBang(docPhim(phamVi));
      setDangBat(null);
    };
    window.addEventListener('keydown', bat, true);
    return () => window.removeEventListener('keydown', bat, true);
  }, [open, dangBat, phamVi, bang]);

  const q = tim.trim().toLowerCase();
  const hop = (d: DinhNghiaPhim): readonly string[] => bang[d.id] ?? d.macDinh;
  const lot = React.useCallback(
    (d: DinhNghiaPhim): boolean => {
      if (!q) return true;
      if (t(d.nhan).toLowerCase().includes(q)) return true;
      if (t(d.nhom).toLowerCase().includes(q)) return true;
      return (bang[d.id] ?? d.macDinh).some((c) => nhanHopPhim(c).toLowerCase().includes(q));
    },
    [q, t, bang],
  );

  const nhomTatCa = React.useMemo(
    () => gomNhom(dinhNghia.filter(lot)),
    [dinhNghia, lot],
  );
  const nhomBay = nhomLoc ? nhomTatCa.filter((g) => g.ten === nhomLoc) : nhomTatCa;
  const tong = nhomTatCa.reduce((n, g) => n + g.dong.length, 0);
  const dinhNghiaVaCham = vaCham ? dinhNghia.find((d) => d.id === vaCham.idKhac) : null;

  if (!open) return null;

  return (
    <DialogShell
      width="wide"
      title={t('Keyboard shortcuts')}
      subtitle={t('Click a shortcut, then press the new key combination.')}
      onClose={onClose}
      closeLabel={t('Close')}
    >
      <div className="flex flex-col gap-3">
        {/* ── HÀNG CÔNG CỤ ─────────────────────────────────────────────────────────────────
            Ô tìm · nhóm đang lọc · Đặt lại tất cả. Ba thứ đều tác động lên CẢ danh sách nên
            chúng đứng cùng một hàng, trên danh sách — header của vỏ chỉ có tiêu đề và nút ×. */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-control-md min-w-0 flex-1 items-center gap-2 rounded-control bg-sunken px-3">
            <Search aria-hidden className="size-4 shrink-0 text-ink-soft" />
            <input
              value={tim}
              onChange={(e) => setTim(e.currentTarget.value)}
              placeholder={t('Search actions or keys')}
              aria-label={t('Search keyboard shortcuts')}
              className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-mute"
            />
          </label>
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw />}
            onClick={() => {
              traVeTatCa(phamVi);
              setBang(docPhim(phamVi));
              setDangBat(null);
              setVaCham(null);
            }}
          >
            {t('Reset all')}
          </Button>
        </div>

        {/* ── TỔ HỢP KHÔNG DÙNG ĐƯỢC — nói lý do, không có nút «Thay» ───────────────────── */}
        {biCam ? (
          <Callout tone="warn" size="xs" actions={
            <Button size="sm" variant="ghost" onClick={() => setBiCam(null)}>{t('OK')}</Button>
          }>
            {t('{key} cannot be used here.', { key: nhanHopPhim(biCam.hop) })} {t(biCam.lyDo)}
          </Callout>
        ) : null}

        {/* ── BÁO VA CHẠM ──────────────────────────────────────────────────────────────────
            Một phím một việc. Không tự cướp: hỏi, rồi mới tước của dòng kia. */}
        {vaCham && dinhNghiaVaCham ? (
          <div className="flex flex-wrap items-center gap-3 rounded-control bg-warn-tint px-3 py-2 text-body text-ink">
            <AlertTriangle className="size-4 shrink-0 text-warn-ink" aria-hidden />
            <span className="min-w-0 flex-1">
              {t('{key} is used by {action}.', {
                key: nhanHopPhim(vaCham.hop),
                action: t(dinhNghiaVaCham.nhan),
              })}
            </span>
            <Button
              size="sm"
              onClick={() => {
                doiPhimCuaNguoiKhac(vaCham.id, vaCham.hop, vaCham.idKhac);
                setBang(docPhim(phamVi));
                setVaCham(null);
              }}
            >
              {t('Replace')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setVaCham(null)}>
              {t('Cancel')}
            </Button>
          </div>
        ) : null}

        {/* ⚠ `@container` LÀ BẮT BUỘC, KHÔNG PHẢI TRANG TRÍ (sửa 07/09, Boss chụp lại).
            Tailwind chỉ khớp `@min-[720px]:` khi có một TỔ TIÊN khai `@container`; thiếu nó thì
            biến thể không bao giờ đúng và lưới rơi về MỘT cột — rãnh nhóm bị kéo ngang hết bảng
            rồi các thẻ nhóm xếp xuống dưới nó, đúng tấm ảnh Boss gửi. `DialogColumns` của hệ có
            sẵn lớp bọc này; bảng phím tự gõ lưới (nó có ngưỡng riêng 720 và một cột số cố định)
            nên phải tự khai. */}
        <div className="@container">
        <div className="grid gap-4 @min-[720px]:grid-cols-[minmax(0,208px)_minmax(0,1fr)]">
          {/* ── RÃNH NHÓM ──────────────────────────────────────────────────────────────── */}
          <div className="flex flex-col gap-1">
            <RanhMuc
              ten={t('All shortcuts')}
              glyph={<Keyboard />}
              so={tong}
              chon={nhomLoc === null}
              onClick={() => setNhomLoc(null)}
            />
            {nhomTatCa
              .filter((g) => g.ten !== NHOM_CO_DINH)
              .map((g) => (
                <RanhMuc
                  key={g.ten}
                  ten={t(g.ten)}
                  glyph={glyphNhom(g.ten)}
                  so={g.dong.length}
                  chon={nhomLoc === g.ten}
                  onClick={() => setNhomLoc(nhomLoc === g.ten ? null : g.ten)}
                />
              ))}
            {nhomTatCa.some((g) => g.ten === NHOM_CO_DINH) ? (
              <>
                <div className="my-1 border-t border-hairline" />
                <RanhMuc
                  ten={t(NHOM_CO_DINH)}
                  glyph={<Lock />}
                  so={nhomTatCa.find((g) => g.ten === NHOM_CO_DINH)?.dong.length ?? 0}
                  chon={nhomLoc === NHOM_CO_DINH}
                  onClick={() => setNhomLoc(nhomLoc === NHOM_CO_DINH ? null : NHOM_CO_DINH)}
                />
              </>
            ) : null}

            {/* THẺ MẸO — xem khối BỐ CỤC. `mt-auto` để nó tì xuống chân rãnh chứ không lửng lơ. */}
            <div className="mt-auto hidden gap-2 rounded-card bg-sunken p-3 @min-[720px]:flex @min-[720px]:flex-col">
              <Sparkles className="size-4 text-brand" aria-hidden />
              <span className="text-label-lc text-ink">{t('Tip')}</span>
              <span className="text-caption text-ink-soft">
                {t('Click any shortcut, then press the new key combination.')}
              </span>
            </div>
          </div>

          {/* ── CỘT THẺ NHÓM ───────────────────────────────────────────────────────────── */}
          <div className="flex max-h-dialog-col flex-col gap-3 overflow-y-auto pr-1">
            {nhomBay.map((g) => {
              const daGap = gap[g.ten] === true;
              const coDinh = g.ten === NHOM_CO_DINH;
              return (
                <section key={g.ten} className="rounded-card bg-surface">
                  <button
                    type="button"
                    aria-expanded={!daGap}
                    onClick={() => setGap((v) => ({ ...v, [g.ten]: !daGap }))}
                    className="flex w-full items-center gap-2 rounded-card px-3 py-2 text-left transition-colors hover:bg-sunken"
                  >
                    <span className={cn('shrink-0 [&>svg]:size-4', coDinh ? 'text-ink-mute' : 'text-brand')} aria-hidden>
                      {glyphNhom(g.ten)}
                    </span>
                    <span className="text-title text-ink">{t(g.ten)}</span>
                    <span className="rounded-chip bg-sunken px-1.5 text-label-xs tabular-nums text-ink-soft">
                      {g.dong.length}
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={cn('ml-auto size-4 text-ink-soft transition-transform', !daGap && 'rotate-180')}
                    />
                  </button>
                  {daGap ? null : (
                    <ul className="px-1 pb-1">
                      {g.dong.map((d) => (
                        <DongPhim
                          key={d.id}
                          d={d}
                          hop={hop(d)}
                          daDoi={daDoiPhim(d, bang)}
                          dangBat={dangBat === d.id}
                          onBat={() => {
                            setVaCham(null);
                            setBiCam(null);
                            setDangBat(d.id);
                          }}
                          onTraVe={() => {
                            traVePhim(d.id);
                            setBang(docPhim(phamVi));
                          }}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
            {nhomBay.length === 0 ? (
              <p className="p-5 text-center text-body text-ink-soft">{t('No shortcuts found.')}</p>
            ) : null}
          </div>
        </div>
        </div>
      </div>
    </DialogShell>
  );
}

/* ── MỘT MỤC CỦA RÃNH ───────────────────────────────────────────────────────────────────────── */

function RanhMuc({
  ten, so, chon, glyph, onClick,
}: {
  ten: string;
  so: number;
  chon: boolean;
  glyph?: React.ReactElement;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      aria-pressed={chon}
      onClick={onClick}
      className={cn(
        'flex min-h-control-md items-center gap-2 rounded-control px-2 text-left transition-colors',
        chon ? 'bg-brand text-on-brand' : 'text-ink-soft hover:bg-sunken',
      )}
    >
      {glyph ? (
        <span className="shrink-0 [&>svg]:size-4" aria-hidden>
          {glyph}
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate text-body">{ten}</span>
      <span
        className={cn(
          'rounded-chip px-1.5 text-label-xs tabular-nums',
          chon ? 'bg-white/20 text-on-brand' : 'bg-sunken text-ink-soft',
        )}
      >
        {so}
      </span>
    </button>
  );
}

/* ── MỘT DÒNG PHÍM ──────────────────────────────────────────────────────────────────────────── */

function DongPhim({
  d, hop, daDoi, dangBat, onBat, onTraVe,
}: {
  d: DinhNghiaPhim;
  hop: readonly string[];
  daDoi: boolean;
  dangBat: boolean;
  onBat: () => void;
  onTraVe: () => void;
}): React.ReactElement {
  const t = useT();
  const nhanHop = hop.length ? hop.map(nhanHopPhim).join(' / ') : t('Unassigned');
  return (
    <li
      className={cn(
        'group flex min-h-control-lg items-center gap-3 rounded-control px-2',
        dangBat ? 'bg-brand-tint ring-2 ring-brand-line' : 'hover:bg-sunken',
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body text-ink">{t(d.nhan)}</span>
        {/* Câu ngữ cảnh CHỈ hiện khi có: nó là thứ trả lời «vì sao bấm mà không thấy gì», và ép
            mọi dòng phải có một câu là ép ra 40 câu thừa. */}
        {d.ghiChu ? <span className="text-caption text-ink-mute">{t(d.ghiChu)}</span> : null}
      </span>
      {daDoi ? (
        <IconButton
          size="sm"
          variant="ghost"
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onTraVe}
          title={t('Reset this shortcut')}
          aria-label={t('Reset {action}', { action: t(d.nhan) })}
        >
          <RotateCcw />
        </IconButton>
      ) : null}
      {d.coDinh ? (
        /* KHÔNG PHẢI MỘT CÁI NÚT. Một dòng không gán lại được mà vẫn bấm vào được là một cái nút
           không làm gì — tệ hơn hẳn một dòng chữ tĩnh có ổ khoá bên cạnh. */
        <span className="flex shrink-0 items-center gap-1.5 px-2 py-1" title={t('This key cannot be rebound.')}>
          <Lock className="size-3 text-ink-mute" aria-hidden />
          <KeyCap className="text-ink-mute">{nhanHop}</KeyCap>
        </span>
      ) : (
        <button
          type="button"
          onClick={onBat}
          className={cn(
            'min-w-32 shrink-0 rounded-control px-2 py-1 text-right outline-none transition-colors',
            dangBat ? 'text-brand' : 'hover:bg-canvas focus-visible:ring-2 focus-visible:ring-brand-line',
          )}
          aria-label={t('Change shortcut for {action}', { action: t(d.nhan) })}
        >
          {dangBat ? (
            <span className="text-caption">{t('Press keys…')}</span>
          ) : (
            <KeyCap className={cn(!hop.length && 'text-ink-mute')}>{nhanHop}</KeyCap>
          )}
        </button>
      )}
    </li>
  );
}
