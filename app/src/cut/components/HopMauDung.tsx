/**
 * HỘP «MẪU DỰNG» (HM-AI-25 + HM-FC-26, cụm C13) — cửa vào ở Fast Cut (quyết định 21): nút trên
 * header, cạnh MỞ/LƯU DỰ ÁN (hẹp ⇒ vào menu «…» cùng hai nút ấy).
 *
 * Ba màn trong MỘT vỏ `DialogShell lg` (khuôn §H; `lead` «‹» quay về danh sách):
 *   · DANH SÁCH — mẫu trong thư viện (tên · số ô · số ô chữ · độ dài), «Dùng mẫu», xuất ra thư mục gói
 *     (mang theo nhạc/logo/intro — lát 2), xoá (hỏi lại); chân: «Lưu dự án này làm mẫu» · «Nhập mẫu…».
 *   · LƯU — tên mẫu; mỗi nguồn của dự án đang mở là một hàng: công tắc «Ô» + tên ô; ô chữ `{{…}}` tìm
 *     thấy trong các lớp chữ; ghi đè khi trùng tên.
 *   · LẤP — mỗi ô một hàng (cần bao nhiêu giây · file đã chọn · «Từ giây» cho video); «Chọn nhiều file…»
 *     lấp lần lượt các ô còn trống; ô chữ; nhạc nền (giữ bài mẫu hoặc đổi bài — «nhạc chọn mỗi lần»);
 *     nền cho ô ảnh. Nút «Tạo dự án» MỜ + LÝ DO đầu tiên khi chưa đủ. Ô có tư liệu ngắn hơn cần ⇒ hiện
 *     ô chọn «Tư liệu ngắn hơn ô»: «Chặn» (mặc định, lát 1) hay «Giữ khung cuối» (lát 2, HM-FC-07) — chọn
 *     giữ thì dòng của từng ô nói giữ bao nhiêu giây TRƯỚC khi tạo; «Từ giây» vẫn sửa được và số giây giữ
 *     đi theo. Chữ khách rộng quá khung ⇒ lớp nhận hộp chữ HM-FC-19 lúc tạo (`vuaChuDaThay`).
 *
 * Luật lấp ở `core/mauDung.ts`; đĩa/probe/clip ảnh/áp store ở `services/mauDung.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, FilePlus2, Files, FolderInput, FolderOutput, LayoutTemplate, Music, Sparkles, SquareStop, Trash2 } from 'lucide-react';
import { getLang, translate, useT } from '../../lib/i18n';
import { CAU_LY_DO_LLM, cauLoiGoiY, oNhanGoiY } from '../../lib/llm/hopDong';
import { useGoiYChuAi, useLlmSanSang, type GoiYChuAi } from '../../lib/llm/cuaLlm';
import {
  Button,
  Callout,
  ConfirmPopover,
  DialogShell,
  Field,
  IconButton,
  Input,
  ListRow,
  PopoverAnchor,
  ProgressBar,
  SectionLabel,
  SegmentedControl,
  Switch,
  Toolbar,
} from './ui';
import { useStore } from '../store/useStore';
import { notify } from '../host';
import { cancelNativeTask } from '../engine';
import type { KieuNen } from '../engine/nenMo';
import type { FastCutProject } from '../services/projectSchema';
import {
  cacNhacCuaMau,
  cacOChu,
  cacOCuaMau,
  doDaiTimelineMau,
  giuCuoiCuaMau,
  lyDoChan,
  trungTenMau,
  type DienMau,
  type DienNhac,
  type DienO,
  type KhiNgan,
  type LyDoChan,
  type MucMau,
  type OCuaMau,
  type ThuVienMau,
} from '../core/mauDung';
import {
  chonBaiNhac,
  chonTuLieu,
  coThuVienMau,
  docMau,
  docThuVien,
  doTuLieu,
  giayClipAnhChoO,
  khungChoO,
  luuMauTuDuAn,
  nhapMauTuGoi,
  taiNguyenMatCuaMau,
  taoDuAnTuMau,
  xoaMauKhoiThuVien,
  xuatMauRaThuMuc,
} from '../services/mauDung';

type TFn = ReturnType<typeof useT>;

/** Giây hiện cho người đọc: một chữ số thập phân, dấu phẩy thập phân khi app nói tiếng Việt. */
function giay(x: number): string {
  const s = String(Number(x.toFixed(1)));
  return getLang() === 'vi' ? s.replace('.', ',') : s;
}

/** Câu của MỘT lý do chặn — dòng tóm tắt ở chân hộp và `title` của nút chính. */
export function cauLyDo(t: TFn, l: LyDoChan): string {
  switch (l.loai) {
    case 'thieuO':
      return t('Choose a file for slot "{name}".', { name: l.ten });
    case 'chuaDo':
      return t('The file for slot "{name}" could not be read. Choose another file.', { name: l.ten });
    case 'ngan':
      return t('Slot "{name}" needs {need} s from its start point, but the file is only {have} s long.', {
        name: l.ten, need: giay(l.can), have: giay(l.co),
      });
    case 'khongGiuDuoc': {
      const p = { name: l.ten, miss: giay(l.can - l.co), max: 10 };
      if (l.vi === 'quaTran') return t('Slot "{name}" is {miss} s short, and one of its clips would hold its last frame longer than {max} s.', p);
      if (l.vi === 'broll') return t('Slot "{name}" is {miss} s short for the B-roll taken from it - a B-roll layer cannot hold a frame.', p);
      return t('Slot "{name}" is {miss} s short, and one of its clips starts after the new file ends - there is no frame to hold.', p);
    }
    case 'thieuChu':
      return t('Fill in the text field "{name}".', { name: l.khoa });
    case 'nhacChuaDo':
      return t('The new song for "{name}" could not be read. Choose another file.', { name: l.ten });
    case 'nhacNgan':
      return t('The music track "{name}" plays {need} s, but the new song is only {have} s long.', {
        name: l.ten, need: giay(l.can), have: giay(l.co),
      });
  }
}

/**
 * HM-AI-20 — gợi ý chữ cho ô chữ bằng mô hình ngôn ngữ local. Component riêng để lời hỏi IPC
 * (`useLlmSanSang`) chỉ chạy khi mẫu CÓ ô chữ. Mờ + `title` = lý do thật (bộ chạy trước, model sau —
 * `lyDoLlm`). Lát 2 (24/09): `lyDo === null` (Rust có lệnh sinh VÀ bản cài có bộ chạy `llama-server`
 * VÀ có model) ⇒ bấm được: gợi ý cho ô rỗng đầu tiên (`oNhanGoiY`); đang viết ⇒ nút thành Dừng.
 * Bản cài hôm nay CHƯA đóng kèm bộ chạy ⇒ nút vẫn mờ với lý do thật (luật KHÔNG NÚT GIẢ).
 */
function NutGoiYChuAi({
  dangBan,
  gy,
  oDich,
  daDien,
}: {
  dangBan: boolean;
  gy: GoiYChuAi;
  oDich: string | null;
  daDien: Readonly<Record<string, string>>;
}) {
  const t = useT();
  const { lyDo } = useLlmSanSang();
  if (gy.dangChay) {
    return (
      <IconButton size="sm" variant="ghost" aria-label={t('Stop suggesting')} title={t('Stop suggesting')} onClick={gy.huy}>
        <SquareStop />
      </IconButton>
    );
  }
  const bamDuoc = lyDo === null && !dangBan && oDich !== null;
  return (
    <IconButton
      size="sm"
      variant="ghost"
      aria-label={t('Suggest text with local AI')}
      title={
        lyDo !== null
          ? t(CAU_LY_DO_LLM[lyDo])
          : oDich !== null
            ? t('Suggest text for “{field}” with local AI', { field: oDich })
            : t('Suggest text with local AI')
      }
      data-llm-ly-do={lyDo ?? 'san-sang'}
      disabled={!bamDuoc}
      onClick={bamDuoc && oDich !== null ? () => gy.chay(oDich, daDien) : undefined}
    >
      <Sparkles />
    </IconButton>
  );
}

/** Dòng kết quả dưới lưới ô chữ: đang viết · các gợi ý (bấm để điền) · lỗi. Không có gì ⇒ không vẽ. */
function DongGoiYChuAi({ gy, onChon }: { gy: GoiYChuAi; onChon: (o: string, chu: string) => void }) {
  const t = useT();
  if (gy.oDich === null) return null;
  if (gy.dangChay) {
    return <p className="text-caption text-ink-soft">{t('Writing suggestions for “{field}”…', { field: gy.oDich })}</p>;
  }
  if (gy.loi !== null) {
    return <p className="text-caption text-danger">{t(cauLoiGoiY(gy.loi))}</p>;
  }
  if (gy.goiY.length === 0) return null;
  const o = gy.oDich;
  return (
    <div className="flex flex-col gap-1" aria-label={t('Suggestions for “{field}”', { field: o })}>
      <span className="text-caption text-ink-soft">{t('Suggestions for “{field}”', { field: o })}</span>
      <div className="flex flex-wrap gap-1">
        {gy.goiY.map((g) => (
          <Button key={g} size="sm" variant="secondary" onClick={() => onChon(o, g)}>
            {g}
          </Button>
        ))}
      </div>
    </div>
  );
}

/* ================================================================================================
 * MÀN LẤP
 * ============================================================================================== */

interface ChonCuaO {
  tuLieu: { path: string; name: string; sizeBytes: number; laAnh: boolean; doDai: number | null };
  diemVao: number;
}

export function ManLapMau({
  mau,
  tenMau,
  onQuayLai,
  onDong,
}: {
  mau: FastCutProject;
  tenMau: string;
  onQuayLai: () => void;
  onDong: () => void;
}) {
  const t = useT();
  const cacO = useMemo(() => cacOCuaMau(mau), [mau]);
  const cacKhoaChu = useMemo(() => cacOChu(mau), [mau]);
  const cacNhac = useMemo(() => cacNhacCuaMau(mau), [mau]);
  const coDuAnDangMo = useStore((s) => s.segments.length > 0);

  const [chon, setChon] = useState<Record<string, ChonCuaO | undefined>>({});
  const [chu, setChu] = useState<Record<string, string>>({});
  // HM-AI-20 lát 2: máy trạng thái gợi ý chữ — chỉ chạy khi nút ✦ bấm được (xem `NutGoiYChuAi`).
  const goiY = useGoiYChuAi();
  const [nhac, setNhac] = useState<Record<string, DienNhac | undefined>>({});
  const [nen, setNen] = useState<KieuNen>('mo');
  /* Lát 2 — mặc định CHẶN (hành vi lát 1): Boss phải tự chọn cho máy đứng khung. */
  const [khiNgan, setKhiNgan] = useState<KhiNgan>('chan');
  const [dangTao, setDangTao] = useState<{ thu: number; tong: number; ten: string } | null>(null);
  const [dangDo, setDangDo] = useState(false);
  const dung = useRef<{ taskId: string | null; huy: boolean }>({ taskId: null, huy: false });
  const taskIdRef = useRef<string | null>(null);
  /* Tài nguyên thiết kế (logo, nhạc nền, intro) đã rời chỗ cũ — hỏi MỘT lần lúc mở màn. */
  const [matTaiNguyen, setMatTaiNguyen] = useState<{ id: string; duong: string }[]>([]);
  useEffect(() => {
    let song = true;
    void taiNguyenMatCuaMau(mau).then((ds) => { if (song) setMatTaiNguyen(ds); }).catch(() => {});
    return () => { song = false; };
  }, [mau]);
  // Dải nhạc nền Boss đã chọn bài thay thì bài cũ mất cũng không sao.
  const matConLai = matTaiNguyen.filter((x) => !nhac[x.id]);

  const dienO = useCallback((o: OCuaMau, c: ChonCuaO | undefined): DienO | undefined => {
    if (!c) return undefined;
    const { tuLieu } = c;
    if (tuLieu.laAnh) {
      // Ảnh ⇒ clip dựng ĐỦ độ dài ô cần (tròn lên một khung), luôn từ giây 0.
      const g = giayClipAnhChoO(o, khungChoO(o, mau).fps);
      return { duong: tuLieu.path, ten: tuLieu.name, sizeBytes: tuLieu.sizeBytes, doDai: g, laClipAnh: true };
    }
    return { duong: tuLieu.path, ten: tuLieu.name, sizeBytes: tuLieu.sizeBytes, doDai: tuLieu.doDai, diemVao: c.diemVao };
  }, [mau]);

  const dien: DienMau = useMemo(() => ({
    o: Object.fromEntries(cacO.map((o) => [o.nguonId, dienO(o, chon[o.nguonId])])),
    chu,
    nhac,
    ...(khiNgan === 'giuKhung' ? { khiNgan } : {}),
  }), [cacO, chon, chu, nhac, dienO, khiNgan]);
  const lyDo = useMemo(() => lyDoChan(mau, dien), [mau, dien]);
  /* Ô chọn «Tư liệu ngắn hơn ô» chỉ hiện khi có ô ngắn thật (hỏi bằng luật lát 1) — hoặc Boss đã chọn giữ,
     để còn đổi lại được. Dòng của ô sẽ đứng khung đọc số giây giữ từ cùng kế hoạch mà `lapMau` áp. */
  const coONgan = useMemo(
    () => khiNgan === 'giuKhung' || lyDoChan(mau, { ...dien, khiNgan: 'chan' }).some((l) => l.loai === 'ngan'),
    [mau, dien, khiNgan],
  );
  const giuTheoO = useMemo(() => giuCuoiCuaMau(mau, dien), [mau, dien]);
  const lyDoTheoO = useMemo(() => {
    const m = new Map<string, LyDoChan>();
    for (const l of lyDo) if ('nguonId' in l && !m.has(l.nguonId)) m.set(l.nguonId, l);
    return m;
  }, [lyDo]);
  const coAnh = cacO.some((o) => chon[o.nguonId]?.tuLieu.laAnh);
  const soDaChon = cacO.filter((o) => chon[o.nguonId]).length;

  /** Chọn file: một ô ⇒ file đầu; không chỉ ô ⇒ lấp LẦN LƯỢT các ô còn trống theo thứ tự. */
  const chonFile = async (nguonId?: string) => {
    const refs = await chonTuLieu().catch(() => []);
    if (refs.length === 0) return;
    setDangDo(true);
    try {
      const dich = nguonId ? [nguonId] : cacO.filter((o) => !chon[o.nguonId]).map((o) => o.nguonId);
      const moi: Record<string, ChonCuaO> = {};
      for (let i = 0; i < Math.min(dich.length, refs.length); i++) {
        const tl = await doTuLieu(refs[i]);
        moi[dich[i]] = {
          tuLieu: { path: tl.ref.path, name: tl.ref.name, sizeBytes: tl.ref.sizeBytes, laAnh: tl.laAnh, doDai: tl.doDai },
          diemVao: 0,
        };
      }
      setChon((c) => ({ ...c, ...moi }));
      if (!nguonId && refs.length > dich.length) {
        notify('warn', translate(getLang(), '{n} file(s) were left over - every empty slot already has a file.', { n: refs.length - dich.length }));
      }
    } finally {
      setDangDo(false);
    }
  };

  const doiBai = async (musicId: string) => {
    const bai = await chonBaiNhac().catch(() => null);
    if (!bai) return;
    setNhac((n) => ({ ...n, [musicId]: { duong: bai.ref.path, ten: bai.ref.name, sizeBytes: bai.ref.sizeBytes, doDai: bai.doDai } }));
  };

  const tao = async () => {
    dung.current = { taskId: null, huy: false };
    setDangTao({ thu: 0, tong: 0, ten: '' });
    const kq = await taoDuAnTuMau(mau, dien, {
      nen,
      taskIdRef,
      huy: () => dung.current.huy,
      onTienDo: (thu, tong, ten) => setDangTao({ thu, tong, ten }),
    });
    setDangTao(null);
    if (!kq.ok) {
      if (kq.loi !== 'Cancelled') notify('error', translate(getLang(), kq.loi, kq.params));
      return;
    }
    notify('info', translate(getLang(), 'New project made from template {name} - {n} slot(s) filled.', { name: tenMau, n: kq.soO }));
    if (kq.boDaiTieng > 0) {
      notify('warn', translate(getLang(), '{n} detached audio track(s) were removed because their slot now holds a photo, which has no sound.', { n: kq.boDaiTieng }));
    }
    if (kq.giuCuoi > 0) {
      notify('info', translate(getLang(), '{n} clip(s) hold their last frame because the new footage is shorter than the slot. The held part is silent.', { n: kq.giuCuoi }));
    }
    if (kq.vuaChu > 0) {
      notify('info', translate(getLang(), '{n} text layer(s) got a text box: the new text is wider than the frame, so it wraps and shrinks to fit.', { n: kq.vuaChu }));
    }
    onDong();
  };

  const huy = () => {
    if (!dangTao) return onDong();
    dung.current.huy = true;
    if (taskIdRef.current) void cancelNativeTask(taskIdRef.current).catch(() => {});
  };

  const chan = lyDo[0] ? cauLyDo(t, lyDo[0]) : null;
  const tomTat = chan ?? t('{filled}/{n} slot(s) · {k} text field(s) · ready', { filled: soDaChon, n: cacO.length, k: cacKhoaChu.length });

  return (
    <DialogShell
      width="lg"
      title={tenMau}
      subtitle={t('Fill every slot, then make a new project from this template.')}
      lead={
        <IconButton size="sm" aria-label={t('Back to templates')} title={t('Back to templates')} disabled={dangTao !== null} onClick={onQuayLai}>
          <ChevronLeft />
        </IconButton>
      }
      onClose={huy}
      closeLabel={t('Close')}
      closeDisabled={dangTao !== null}
      summary={<span className={chan ? 'text-warn-ink' : undefined}>{tomTat}</span>}
      actions={
        <Toolbar className="shrink-0">
          <Button variant="secondary" onClick={huy}>
            {dangTao ? t('Stop') : t('Cancel')}
          </Button>
          <Button
            variant="primary"
            icon={<FilePlus2 />}
            disabled={dangTao !== null || dangDo || lyDo.length > 0}
            title={chan ?? undefined}
            onClick={() => void tao()}
          >
            {t('Make project')}
          </Button>
        </Toolbar>
      }
    >
      {matConLai.length > 0 && (
        <Callout tone="warn" size="xs" title={t('{n} file(s) of the template are no longer where the template expects them', { n: matConLai.length })}>
          {t('The new project will miss them until you pick them again: {files}', {
            files: matConLai.map((x) => x.duong.split(/[\\/]/).pop()).join(' · '),
          })}
        </Callout>
      )}
      {coDuAnDangMo && (
        <Callout tone="warn" size="xs">
          {t('The new project replaces the one that is open now. Save it first if you want to keep it.')}
        </Callout>
      )}

      <section className="flex flex-col gap-2" aria-label={t('Slots')}>
        <div className="flex items-center justify-between gap-2">
          <SectionLabel size="xs" info={t('Every clip that uses a slot keeps its place, length and speed from the template, so the cuts stay on the beat. The earliest clip of a slot starts at "From" in the new file; the others keep their distance from it.')}>
            {t('Slots')}
          </SectionLabel>
          <Button size="sm" variant="secondary" icon={<Files />} disabled={dangTao !== null || dangDo} onClick={() => void chonFile()}>
            {t('Choose several files…')}
          </Button>
        </div>
        {cacO.map((o) => {
          const c = chon[o.nguonId];
          const l = lyDoTheoO.get(o.nguonId);
          const loiO = l && l.loai !== 'thieuO';
          const giu = giuTheoO.get(o.nguonId);
          const moTa = c
            ? c.tuLieu.laAnh
              ? t('{file} · photo → {s} s clip', { file: c.tuLieu.name, s: giay(giayClipAnhChoO(o, khungChoO(o, mau).fps)) })
              : giu !== undefined
                ? t('{file} · {s} s · holds the last frame {h} s', { file: c.tuLieu.name, s: giay(c.tuLieu.doDai ?? 0), h: giay(giu) })
                : t('{file} · {s} s', { file: c.tuLieu.name, s: c.tuLieu.doDai === null ? '?' : giay(c.tuLieu.doDai) })
            : t('Template file: {file}', { file: o.tenFileMau });
          return (
            <ListRow
              key={o.nguonId}
              data-o-mau={o.thu}
              data-giu-cuoi={giu !== undefined ? String(giu) : undefined}
              icon={<span className="text-mono-sm text-ink-soft">{o.thu}</span>}
              title={`${o.ten} · ${t('needs {s} s', { s: giay(o.doDaiCan) })}`}
              subtitle={loiO ? cauLyDo(t, l!) : moTa}
              tone={loiO ? 'warn' : 'default'}
              trailing={
                <div className="flex items-center gap-2">
                  {c && !c.tuLieu.laAnh && (
                    <span className="text-label-lc text-ink-soft" aria-hidden="true">{t('From (s)')}</span>
                  )}
                  {c && !c.tuLieu.laAnh && (
                    <Input
                      size="sm"
                      mono
                      type="number"
                      min={0}
                      step={0.1}
                      className="w-16"
                      aria-label={t('From (s)')}
                      title={t('From (s)')}
                      value={String(c.diemVao)}
                      disabled={dangTao !== null}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setChon((cu) => ({ ...cu, [o.nguonId]: { ...c, diemVao: v } }));
                      }}
                    />
                  )}
                  <Button size="sm" variant="secondary" disabled={dangTao !== null || dangDo} onClick={() => void chonFile(o.nguonId)}>
                    {c ? t('Change…') : t('Choose…')}
                  </Button>
                </div>
              }
            />
          );
        })}
        {coONgan && (
          <Field
            label={t('Footage shorter than its slot')}
            info={t('Block keeps the button off and says which slot is short. Hold last frame cuts the clip where the new file ends and holds that frame for the missing seconds, silent - the same freeze frame as in the clip panel, up to 10 s per clip. Every slot that holds says for how long.')}
          >
            <SegmentedControl<KhiNgan>
              options={[
                { value: 'chan', label: t('Block'), disabled: dangTao !== null },
                { value: 'giuKhung', label: t('Hold last frame'), disabled: dangTao !== null },
              ]}
              value={khiNgan}
              onChange={setKhiNgan}
              fullWidth
            />
          </Field>
        )}
      </section>

      {cacKhoaChu.length > 0 && (
        <section className="flex flex-col gap-2" aria-label={t('Text fields')}>
          <SectionLabel
            size="xs"
            info={t('Each {{name}} typed in a text layer of the template becomes a field here, and every layer that uses it gets what you type.')}
            actions={
              <NutGoiYChuAi dangBan={dangTao !== null} gy={goiY} oDich={oNhanGoiY(cacKhoaChu, chu)} daDien={chu} />
            }
          >
            {t('Text fields')}
          </SectionLabel>
          <div className="grid grid-cols-2 gap-3">
            {cacKhoaChu.map((k, i) => (
              <Field key={k} label={k} htmlFor={`mau-chu-${i}`}>
                <Input
                  id={`mau-chu-${i}`}
                  size="sm"
                  value={chu[k] ?? ''}
                  disabled={dangTao !== null}
                  onChange={(e) => setChu((cu) => ({ ...cu, [k]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
          <DongGoiYChuAi
            gy={goiY}
            onChon={(o, g) => {
              setChu((cu) => ({ ...cu, [o]: g }));
              goiY.xoa();
            }}
          />
        </section>
      )}

      {cacNhac.length > 0 && (
        <section className="flex flex-col gap-2" aria-label={t('Music')}>
          <SectionLabel size="xs" info={t('Keep the song of the template, or pick another one for this couple. A new song plays from its start; cuts stay where the template put them.')}>
            {t('Music')}
          </SectionLabel>
          {cacNhac.map((n) => {
            const bai = nhac[n.musicId];
            return (
              <ListRow
                key={n.musicId}
                icon={<Music />}
                title={bai ? bai.ten : n.ten}
                subtitle={bai ? t('New song · {s} s', { s: bai.doDai === null ? '?' : giay(bai.doDai) }) : t('Song of the template · plays {s} s', { s: giay(n.doDaiCan) })}
                trailing={
                  <div className="flex items-center gap-2">
                    {bai && (
                      <Button size="sm" variant="ghost" disabled={dangTao !== null} onClick={() => setNhac((cu) => ({ ...cu, [n.musicId]: undefined }))}>
                        {t('Keep template song')}
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" disabled={dangTao !== null} onClick={() => void doiBai(n.musicId)}>
                      {t('Change…')}
                    </Button>
                  </div>
                }
              />
            );
          })}
        </section>
      )}

      {coAnh && (
        <Field label={t('Background')} info={t('Blurred fill uses the same photo, zoomed to cover the frame, blurred and darkened slightly. Black bars leave the empty part black.')}>
          <SegmentedControl<KieuNen>
            options={[
              { value: 'mo', label: t('Blurred'), disabled: dangTao !== null },
              { value: 'den', label: t('Black bars'), disabled: dangTao !== null },
            ]}
            value={nen}
            onChange={setNen}
            fullWidth
          />
        </Field>
      )}

      {dangTao && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="min-w-0 truncate text-caption text-ink-soft">
            {dangTao.tong > 0
              ? t('Building photo clip {i} of {n} · {name}', { i: dangTao.thu, n: dangTao.tong, name: dangTao.ten })
              : t('Opening the new project…')}
          </span>
          <ProgressBar value={dangTao.tong > 0 ? ((dangTao.thu - 1) / dangTao.tong) * 100 : 100} size="sm" />
        </div>
      )}
    </DialogShell>
  );
}

/* ================================================================================================
 * MÀN LƯU
 * ============================================================================================== */

export function ManLuuMau({
  thuVien,
  onQuayLai,
  onDaLuu,
}: {
  thuVien: ThuVienMau;
  onQuayLai: () => void;
  onDaLuu: (tv: ThuVienMau) => void;
}) {
  const t = useT();
  const sources = useStore((s) => s.sources);
  const segments = useStore((s) => s.segments);
  const overlays = useStore((s) => s.overlays);
  const csvFileName = useStore((s) => s.csvFileName);
  const [ten, setTen] = useState(() => (csvFileName ? csvFileName.replace(/\.[^.]+$/, '') : t('Recap template')));
  const [bat, setBat] = useState<Record<string, boolean>>({});
  const [tenO, setTenO] = useState<Record<string, string>>({});
  const [dangLuu, setDangLuu] = useState(false);

  /* Nguồn theo lần xuất hiện đầu trên timeline — cùng thứ tự ô mà màn LẤP sẽ bày. */
  const nguon = useMemo(() => {
    const idChinh = sources[0]?.id;
    const dau = new Map<string, number>();
    for (const s of segments) {
      if (s.isSource) continue;
      const id = s.sourceId ?? idChinh;
      if (id) dau.set(id, Math.min(dau.get(id) ?? Infinity, s.timelineStart));
    }
    return [...sources].sort((a, b) => (dau.get(a.id) ?? Infinity) - (dau.get(b.id) ?? Infinity));
  }, [sources, segments]);
  const soClip = (id: string) => {
    const idChinh = sources[0]?.id;
    return segments.filter((s) => !s.isSource && (s.sourceId ?? idChinh) === id).length;
  };
  const cacKhoaChu = useMemo(() => cacOChu({ overlays }), [overlays]);
  const laO = (id: string) => bat[id] !== false;
  const tenCuaO = (id: string, i: number) => tenO[id] ?? t('Slot {n}', { n: i + 1 });
  const soO = nguon.filter((s) => laO(s.id)).length;
  const trung = trungTenMau(thuVien, ten);

  const chanLuu = !ten.trim()
    ? t('Give the template a name.')
    : soO === 0
      ? t('Mark at least one source as a slot.')
      : nguon.some((s, i) => laO(s.id) && !tenCuaO(s.id, i).trim())
        ? t('Every slot needs a name.')
        : null;

  const luu = async () => {
    setDangLuu(true);
    const cacO = nguon.flatMap((s, i) => {
      if (!laO(s.id)) return [];
      const v = s.probe?.video;
      return [{
        nguonId: s.id,
        ten: tenCuaO(s.id, i).trim(),
        ...(v?.width && v.height ? { khung: { width: v.width, height: v.height, fps: v.fps && v.fps > 0 ? v.fps : 30 } } : {}),
      }];
    });
    const kq = await luuMauTuDuAn(ten, cacO);
    setDangLuu(false);
    if (!kq.ok) {
      notify('error', translate(getLang(), kq.loi, kq.params));
      return;
    }
    notify('info', translate(getLang(), 'Template {name} saved - {n} slot(s).', { name: ten.trim(), n: cacO.length }));
    onDaLuu(kq.tv);
  };

  return (
    <DialogShell
      width="lg"
      title={t('Save as template')}
      subtitle={t('Mark the sources that change for every couple. Everything else stays as designed.')}
      lead={
        <IconButton size="sm" aria-label={t('Back to templates')} title={t('Back to templates')} onClick={onQuayLai}>
          <ChevronLeft />
        </IconButton>
      }
      onClose={onQuayLai}
      closeLabel={t('Close')}
      summary={chanLuu ?? t('{n} slot(s) · {k} text field(s)', { n: soO, k: cacKhoaChu.length })}
      actions={
        <Toolbar className="shrink-0">
          <Button variant="secondary" onClick={onQuayLai}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" icon={<LayoutTemplate />} disabled={dangLuu || chanLuu !== null} title={chanLuu ?? undefined} onClick={() => void luu()}>
            {trung ? t('Replace template') : t('Save template')}
          </Button>
        </Toolbar>
      }
    >
      <Field label={t('Name of this template')} htmlFor="mau-ten" hint={trung ? t('A template with this name exists - saving replaces it.') : undefined}>
        <Input id="mau-ten" value={ten} maxLength={60} onChange={(e) => setTen(e.target.value)} />
      </Field>

      <section className="flex flex-col gap-2" aria-label={t('Slots')}>
        <SectionLabel size="xs" info={t('A slot is a source the next couple replaces with their own photo or clip. Sources left off - a studio intro, a logo clip - stay in every project made from the template.')}>
          {t('Slots')}
        </SectionLabel>
        {nguon.map((s, i) => (
          <ListRow
            key={s.id}
            title={s.ref.name}
            subtitle={t('{n} clip(s)', { n: soClip(s.id) })}
            trailing={
              <div className="flex items-center gap-2">
                {laO(s.id) && (
                  <Input
                    size="sm"
                    className="w-40"
                    aria-label={t('Slot name')}
                    maxLength={60}
                    value={tenCuaO(s.id, i)}
                    onChange={(e) => setTenO((cu) => ({ ...cu, [s.id]: e.target.value }))}
                  />
                )}
                <button
                  type="button"
                  className="inline-flex rounded-control"
                  aria-pressed={laO(s.id)}
                  aria-label={t('Slot')}
                  onClick={() => setBat((cu) => ({ ...cu, [s.id]: !laO(s.id) }))}
                >
                  <Switch name="" on={laO(s.id)} />
                </button>
              </div>
            }
          />
        ))}
      </section>

      <section className="flex flex-col gap-2" aria-label={t('Text fields')}>
        <SectionLabel size="xs">{t('Text fields')}</SectionLabel>
        <p className="text-caption text-ink-soft">
          {cacKhoaChu.length > 0
            ? cacKhoaChu.join(' · ')
            : t('None yet. Type {{Bride name}} or any {{name}} into a text layer to make a field.')}
        </p>
      </section>
    </DialogShell>
  );
}

/* ================================================================================================
 * HỘP — DANH SÁCH
 * ============================================================================================== */

export function HopMauDung({ onDong }: { onDong: () => void }) {
  const t = useT();
  const coNguon = useStore((s) => s.sources.length > 0);
  const [man, setMan] = useState<{ ten: 'danhSach' } | { ten: 'luu' } | { ten: 'lap'; muc: MucMau; mau: FastCutProject }>({ ten: 'danhSach' });
  const [tv, setTv] = useState<ThuVienMau | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [hoiXoa, setHoiXoa] = useState<string | null>(null);
  /* Xuất/nhập gói đang chạy (chép tài nguyên qua FFmpeg) — khoá cả hai nút cho tới khi xong. */
  const [dangGoi, setDangGoi] = useState(false);

  useEffect(() => {
    let song = true;
    void docThuVien().then((kq) => {
      if (!song) return;
      setTv(kq.tv);
      setLoi(kq.loi);
    });
    return () => {
      song = false;
    };
  }, []);

  const moTa = useMemo(() => {
    const m = new Map<string, { mau: FastCutProject | null }>();
    for (const muc of tv?.mau ?? []) m.set(muc.id, { mau: docMau(muc) });
    return m;
  }, [tv]);

  if (man.ten === 'lap') {
    return <ManLapMau mau={man.mau} tenMau={man.muc.ten} onQuayLai={() => setMan({ ten: 'danhSach' })} onDong={onDong} />;
  }
  if (man.ten === 'luu' && tv) {
    return <ManLuuMau thuVien={tv} onQuayLai={() => setMan({ ten: 'danhSach' })} onDaLuu={(moi) => { setTv(moi); setMan({ ten: 'danhSach' }); }} />;
  }

  const xoa = async (id: string) => {
    setHoiXoa(null);
    const kq = await xoaMauKhoiThuVien(id);
    if (!kq.ok) notify('error', translate(getLang(), kq.loi, kq.params));
    else setTv(kq.tv);
  };

  const xuat = async (muc: MucMau) => {
    setDangGoi(true);
    const kq = await xuatMauRaThuMuc(muc).finally(() => setDangGoi(false));
    if (!kq.ok) {
      if (kq.loi !== 'Cancelled') notify('error', translate(getLang(), kq.loi, kq.params));
      return;
    }
    notify('info', translate(getLang(), 'Template {name} exported with {n} file(s) to {path}', { name: muc.ten, n: kq.soTep, path: kq.duong }));
  };

  const nhap = async () => {
    setDangGoi(true);
    const kq = await nhapMauTuGoi().finally(() => setDangGoi(false));
    if (!kq.ok) {
      if (kq.loi !== 'Cancelled') notify('error', translate(getLang(), kq.loi, kq.params));
      return;
    }
    setTv(kq.tv);
    notify('info', translate(getLang(), 'Template {name} imported with {n} file(s).', { name: kq.ten, n: kq.soTep }));
  };

  const banCai = coThuVienMau();
  const chanLuu = !banCai
    ? t('Templates need the desktop app.')
    : loi
      ? t('The template library could not be read.')
      : !coNguon
        ? t('Open or build a project first - a template is made from the project on the timeline.')
        : null;
  const chanNhap = !banCai
    ? t('Templates need the desktop app.')
    : loi
      ? t('The template library could not be read.')
      : null;

  return (
    <DialogShell
      width="lg"
      title={t('Project templates')}
      subtitle={t('Build a recap once, then pour each couple\'s photos and clips into its slots.')}
      onClose={onDong}
      closeLabel={t('Close')}
      summary={tv ? t('{n} template(s)', { n: tv.mau.length }) : t('Loading…')}
      actions={
        <Toolbar className="shrink-0">
          <Button variant="secondary" icon={<LayoutTemplate />} disabled={chanLuu !== null || !tv} title={chanLuu ?? undefined} onClick={() => setMan({ ten: 'luu' })}>
            {t('Save this project as a template')}
          </Button>
          <Button variant="secondary" icon={<FolderInput />} disabled={chanNhap !== null || !tv || dangGoi} title={chanNhap ?? t('Import a template folder exported from SKY, with its files.')} onClick={() => void nhap()}>
            {t('Import template…')}
          </Button>
          <Button variant="secondary" onClick={onDong}>
            {t('Close')}
          </Button>
        </Toolbar>
      }
    >
      {!banCai && <Callout tone="info" size="xs">{t('Templates need the desktop app: they point at real files on this Mac.')}</Callout>}
      {loi && (
        <Callout tone="error" size="xs" title={t('The template library could not be read.')}>
          {loi}
        </Callout>
      )}
      {banCai && tv && tv.mau.length === 0 && !loi && (
        <p className="text-caption text-ink-soft">
          {t('No templates yet. Build a recap - music, cuts on the beat, titles, logo - then save it here as a template.')}
        </p>
      )}
      {tv && tv.mau.length > 0 && (
        <div className="flex flex-col gap-2" role="list" aria-label={t('Project templates')}>
          {tv.mau.map((muc) => {
            const mau = moTa.get(muc.id)?.mau ?? null;
            const sub = mau
              ? t('{n} slot(s) · {k} text field(s) · {s} s', { n: cacOCuaMau(mau).length, k: cacOChu(mau).length, s: giay(doDaiTimelineMau(mau)) })
              : t('This template could not be read by this version of the app.');
            return (
              <ListRow
                key={muc.id}
                role="listitem"
                icon={<LayoutTemplate />}
                title={muc.ten}
                subtitle={sub}
                tone={mau ? 'default' : 'error'}
                trailing={
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" disabled={!mau} onClick={() => mau && setMan({ ten: 'lap', muc, mau })}>
                      {t('Use template')}
                    </Button>
                    <IconButton
                      size="sm"
                      variant="secondary"
                      aria-label={t('Export template {name}…', { name: muc.ten })}
                      title={t('Export to a folder with its music, logo and other files, for another machine.')}
                      disabled={!mau || !banCai || dangGoi}
                      onClick={() => void xuat(muc)}
                    >
                      <FolderOutput />
                    </IconButton>
                    <PopoverAnchor
                      onDismiss={() => setHoiXoa(null)}
                      popover={hoiXoa === muc.id ? (
                        <ConfirmPopover
                          title={t('Delete template {name}?', { name: muc.ten })}
                          detail={t('Only the template is removed. Projects already made from it are not touched.')}
                          confirmLabel={t('Delete template')}
                          cancelLabel={t('Cancel')}
                          onCancel={() => setHoiXoa(null)}
                          onConfirm={() => void xoa(muc.id)}
                        />
                      ) : null}
                    >
                      <IconButton
                        size="sm"
                        variant="secondary"
                        aria-label={t('Delete template {name}?', { name: muc.ten })}
                        title={t('Delete template')}
                        className={hoiXoa === muc.id ? 'border-danger-line bg-danger-tint text-danger' : 'hover:border-danger-line hover:bg-danger-tint hover:text-danger'}
                        onClick={() => setHoiXoa(muc.id)}
                      >
                        <Trash2 />
                      </IconButton>
                    </PopoverAnchor>
                  </div>
                }
              />
            );
          })}
        </div>
      )}
    </DialogShell>
  );
}
