/**
 * HỘP «VẪN CÒN CHẠY TỪ LẦN TRƯỚC» (HM-KT-25) — hỏi người dùng về tiến trình con mồ côi.
 *
 * App sập / bị Force Quit thì `RunEvent::Exit` không chạy, và curl tải model, ffmpeg xuất video
 * sống tiếp (đo ở đầu `src-tauri/src/so_nhom.rs`). Rust giữ sổ trên đĩa; hộp này hỏi sổ MỘT lần
 * lúc mở app và CHỈ hiện khi có con mồ côi thật — lần mở bình thường không thấy gì, không tốn gì.
 *
 * BA LỐI RA, KHÔNG LỐI NÀO TỰ QUYẾT THAY NGƯỜI DÙNG (quyết định 32b — «hỏi trước khi giết»):
 *   · «Dừng tất cả» (nút chính): dừng có kiểm, rồi nói THẬT kết cục — dừng không sạch thì hộp ở
 *     lại và chỉ đúng dòng nào; file ffmpeg đang ghi dở thì kể tên để khỏi giao nhầm cho khách.
 *   · «Để chạy tiếp»: gạch khỏi sổ, không hỏi lại về đúng các tiến trình ấy.
 *   · × / Escape / bấm nền: chưa quyết — lần mở sau hỏi lại nếu chúng còn chạy.
 *
 * Mount MỘT lần ở `main.tsx`, NGOÀI `<App>`: đứng trên mọi workspace, đổi workspace không dựng lại
 * nó, và `hoiTienTrinhMoCoi` tự giữ một lời hỏi cho cả phiên trang (StrictMode dựng đôi effect).
 * Vỏ là `DialogShell` (khuôn §H, `LUAT-GIAO-DIEN.md`) — `aria-modal` nên phím tắt nghiệp vụ của
 * cả app nhả trong lúc hộp mở.
 */
import React from 'react';
import { Clapperboard, Captions, Cpu, Download, Gauge, Link, RefreshCw, ScanLine, Sparkles } from 'lucide-react';
import { useT } from '../lib/i18n';
import {
  boQuaTienTrinhMoCoi,
  deLaiFileDo,
  dungTienTrinhMoCoi,
  hoiTienTrinhMoCoi,
  nhanLoai,
  tenFile,
  tenGon,
  thoiGianDaChay,
  type KetQuaDungMoCoi,
  type TienTrinhMoCoi,
} from '../lib/tienTrinhMoCoi';
import { Button, Callout, Chip, DialogShell, ListRow, Toolbar } from './ui';

const ICON: Readonly<Record<string, React.ReactNode>> = {
  'xuat-video': <Clapperboard />,
  'do-am-luong': <Gauge />,
  'quet-chuyen-dong': <ScanLine />,
  'tai-model': <Download />,
  'sinh-anh': <Sparkles />,
  nghe: <Captions />,
  'tai-video': <Download />,
  'doc-link': <Link />,
  'chuyen-ma': <RefreshCw />,
  'cap-nhat-ytdlp': <Download />,
};

export function TienTrinhMoCoiDialog(): React.ReactElement | null {
  const t = useT();
  const [ds, setDs] = React.useState<TienTrinhMoCoi[]>([]);
  const [mo, setMo] = React.useState(false);
  const [dang, setDang] = React.useState(false);
  /** Kết cục theo pid — `null` khi chưa bấm «Dừng tất cả». */
  const [ketQua, setKetQua] = React.useState<Map<number, KetQuaDungMoCoi> | null>(null);
  /** Mốc «bây giờ» chụp MỘT lần lúc có danh sách — hộp không cần đồng hồ chạy. */
  const [bayGio, setBayGio] = React.useState(0);

  React.useEffect(() => {
    let song = true;
    void hoiTienTrinhMoCoi().then((r) => {
      if (!song || r.length === 0) return;
      setDs(r);
      setBayGio(Date.now());
      setMo(true);
    });
    return () => {
      song = false;
    };
  }, []);

  const dong = React.useCallback(() => setMo(false), []);

  const dungTatCa = React.useCallback(() => {
    void (async () => {
      setDang(true);
      const kq = await dungTienTrinhMoCoi(ds.map((m) => m.pid));
      setDang(false);
      const bang = new Map(kq.map((k) => [k.pid, k]));
      const heSach = ds.every((m) => bang.get(m.pid)?.sach === true);
      /* Sạch cả và không có file dở nào đáng kể ⇒ việc người dùng xin đã xong, đóng luôn. Còn lại
         thì ở lại để nói thật: dòng nào chưa dừng được, file nào ghi dở. */
      if (heSach && !ds.some(deLaiFileDo)) {
        setMo(false);
        return;
      }
      setKetQua(bang);
    })();
  }, [ds]);

  const deChay = React.useCallback(() => {
    void (async () => {
      setDang(true);
      await boQuaTienTrinhMoCoi(ds.map((m) => m.pid));
      setDang(false);
      setMo(false);
    })();
  }, [ds]);

  if (!mo || ds.length === 0) return null;

  const khongSach = ketQua ? ds.filter((m) => ketQua.get(m.pid)?.sach !== true) : [];
  const fileDo = ketQua ? ds.filter((m) => deLaiFileDo(m) && ketQua.get(m.pid)?.sach === true) : [];

  return (
    <DialogShell
      title={t('Still running from last time')}
      subtitle={t('{n} background task(s) outlived the app', { n: ds.length })}
      onClose={dong}
      closeLabel={t('Close')}
      closeDisabled={dang}
      width="md"
      footer={
        ketQua ? (
          <Toolbar className="justify-end">
            <Button variant="primary" onClick={dong}>
              {t('Done')}
            </Button>
          </Toolbar>
        ) : (
          <Toolbar className="justify-end">
            <Button variant="ghost" disabled={dang} onClick={deChay}>
              {t('Leave running')}
            </Button>
            <Button variant="primary" disabled={dang} onClick={dungTatCa}>
              {dang ? t('Stopping…') : t('Stop all')}
            </Button>
          </Toolbar>
        )
      }
    >
      <p className="text-body text-ink-soft">
        {t('SKY closed before it could stop these, so they are still using the processor, the network or the disk. Stop them unless you left them running on purpose.')}
      </p>

      <div className="flex flex-col gap-1">
        {ds.map((m) => {
          const k = ketQua?.get(m.pid);
          const tg = thoiGianDaChay(m.batDauMs, bayGio);
          const phu = [
            tenGon(m.ten),
            t('running for {time}', { time: t(tg.key, tg.vars) }),
            m.chiTiet ? tenFile(m.chiTiet) : '',
          ].filter(Boolean).join(' · ');
          return (
            <ListRow
              key={m.pid}
              icon={<span className="inline-flex text-ink-soft [&>svg]:size-4" aria-hidden="true">{ICON[m.loai] ?? <Cpu />}</span>}
              title={t(nhanLoai(m.loai))}
              subtitle={phu}
              tooltip={m.chiTiet || undefined}
              tone={k && !k.sach ? 'error' : 'default'}
              trailing={
                /* Số tiến trình LUÔN hiện, kể cả sau khi dừng: câu lỗi bảo tra nó trong Activity
                   Monitor, nên dòng không dừng được mà mất số là một lời chỉ đường cụt. */
                <span className="flex shrink-0 items-center gap-2">
                  {k ? (
                    <Chip size="micro" tone={k.sach ? 'green' : 'red'}>
                      {k.sach ? t('Stopped') : t('Still running')}
                    </Chip>
                  ) : null}
                  <span className="text-mono-sm text-ink-soft">{m.pid}</span>
                </span>
              }
            />
          );
        })}
      </div>

      {khongSach.length > 0 ? (
        <Callout tone="error">
          {t('{n} could not be stopped. Quit them in Activity Monitor (process numbers above).', { n: khongSach.length })}
        </Callout>
      ) : null}

      {fileDo.length > 0 ? (
        <Callout tone="warn">
          {t('These files were only half written. Delete them before delivering: {files}', {
            files: fileDo.map((m) => tenFile(m.chiTiet)).join(', '),
          })}
        </Callout>
      ) : null}
    </DialogShell>
  );
}
