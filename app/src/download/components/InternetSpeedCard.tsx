/**
 * THẺ «TỐC ĐỘ INTERNET» — nhóm ③ của cột tuỳ chọn, giữa Save to và Extras (DL-01, gói D 10/09;
 * dựng lại 11/09; DỰNG LẠI LẦN HAI 13/09).
 *
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * 13/09 — BOSS: «Speed test UI đang ko đẹp, cũng ko hiển thị tiến trình thông số khi đang test
 * mà chỉ hiện kết quả cuối khi test xong, design lại»
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * HAI LỖI, KHÁC TẦNG:
 *   ① DỮ LIỆU — 40 giây đo mà ba ô đứng «—»: adapter chỉ điền số khi engine báo XONG, còn trong
 *      lúc chạy thứ duy nhất đổi là một sparkline 64 px. Người dùng đứng nhìn một thẻ chết. Chữa
 *      ở `adapter.ts`/`trongKhung.ts`: engine vốn tính được tổng kết giữa chừng, nay nó được
 *      chuyển lên thành `tam…` (tạm tính) và `tienDo`.
 *   ② HÌNH — ba hàng như một bảng gỡ lỗi. Các app đo tốc độ người ta quen (Speedtest, Fast) đều có
 *      MỘT con số lớn đang chạy ở giữa và một cái đồng hồ cho mắt bám theo. Bố cục mới:
 *
 *        ┌ Internet speed ……………………………… (?) [Run test] ┐
 *        │         ╭──── đồng hồ bán nguyệt ────╮          │  ← cung = chiều ĐANG đo, thang log
 *        │              ↓ TẢI XUỐNG · đang đo              │
 *        │                 325,4  Mbps                    │  ← `text-display`, số sống ~4 lần/giây
 *        │  ▰▰▰▰▰▰▰▰▰▱▱▱▱▱▱▱   Ping · Tải xuống · Tải lên   │  ← tiến độ cả lượt, ba chặng
 *        │ ┌ ↓ Tải xuống ┐┌ ↑ Tải lên ┐┌ ◷ Ping ┐           │  ← ba ô kết quả, sparkline dưới số
 *        │ └─────────────┘└───────────┘└────────┘           │
 *        └ Đang đo tải xuống… · 12 s ……………………………………………┘
 *
 * GIỮ NGUYÊN MỌI LUẬT §7.2 CỦA BRIEF, không nới một cái nào:
 *   · CHƯA ĐO là «—», không phải 0 — và lúc idle thẻ có ĐÚNG ba «—» (ba ô); đồng hồ lúc idle không
 *     in thêm gạch nào (gate `.app` đếm đúng ba).
 *   · số cuối lấy từ tổng kết engine; số TẠM TÍNH hiện KHÁC MÀU (mờ hơn) cho tới khi chốt, để «đang
 *     chạy» không bao giờ đọc nhầm thành «đã chốt».
 *   · sparkline chỉ vẽ từ mẫu thật; < 2 mẫu thì không vẽ.
 *   · lỗi TỪNG metric: ô ấy ghi «không đo được», hai ô kia GIỮ số. Không khối đỏ nào.
 *   · đang có lượt tải thì nhắc kết quả có thể thấp — không chặn đo.
 *
 * Không gõ cỡ chữ, màu hay khoảng cách riêng (§3.1). Mọi câu qua `t()`; khoá mới ở `i18n.download.ts`.
 */
import { ArrowDownToLine, ArrowUpFromLine, Play, Square, Timer, Wifi } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, InfoDot } from '../../components/ui';
import { cn } from '../../components/ui/cn';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import { useT } from '../../lib/i18n';
import { formatHistoryDate } from '../core/format';
import { useStore } from '../store/useStore';
import { useSpeedtest } from '../speedtest/useSpeedtest';
import type { SpeedTestPhase } from '../speedtest/cauHinhDo';
import { Section } from './OptionsPanel';
import { Sparkline } from './Sparkline';

const DANG_CHAY: ReadonlySet<SpeedTestPhase> = new Set(['latency', 'download', 'upload']);

/** Đỉnh thang của đồng hồ, Mbps. Thang LOG: 10 Mbps và 1 000 Mbps đều phải đọc được trên cùng một cung. */
const DINH_THANG_MBPS = 1000;
const MOC_THANG = [0, 10, 100, 1000] as const;
/** Bán kính và tâm cung, đơn vị viewBox = px (SVG vẽ đúng khổ, chữ trong nó không bị phóng). */
const R = 80;
const CX = 100;
const CY = 96;

/** Phần của cung cho một giá trị Mbps, 0…1, thang log. */
function phanCung(mbps: number | null): number {
  if (mbps === null || !(mbps > 0)) return 0;
  return Math.min(1, Math.log10(1 + mbps) / Math.log10(1 + DINH_THANG_MBPS));
}

/** Toạ độ trên cung cho phần `p` (0 = trái, 1 = phải). */
function diemCung(p: number, r = R): [number, number] {
  const goc = Math.PI * (1 - p);
  return [CX + r * Math.cos(goc), CY - r * Math.sin(goc)];
}

/** Số hiển thị: ≥ 100 thì bỏ phần lẻ (325 chứ không 325,4 — chữ số thứ tư không ai đọc), dưới 100 giữ một số lẻ. */
function soGon(v: number): string {
  return v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

function DongHo({
  phase,
  metric,
  giaTri,
  donVi,
  nhanPha,
  iconPha,
  tamTinh,
  loi,
}: {
  phase: SpeedTestPhase;
  /** Metric đồng hồ ĐANG NÓI — khác `phase` khi lượt đã dừng (lúc ấy `phase` là 'cancelled'/'partial'…). */
  metric: 'latency' | 'download' | 'upload';
  giaTri: number | null;
  donVi: string;
  nhanPha: string;
  iconPha: ReactNode;
  tamTinh: boolean;
  /** Lỗi của CHÍNH metric đồng hồ đang nói — có thì đồng hồ nói «Không đo được», không nói số. */
  loi?: string;
}) {
  const t = useT();
  /* Cung chỉ nói về BĂNG THÔNG. Khi đồng hồ nói ping (mili-giây, «thấp là tốt») cung đứng trống — kéo
     một thang Mbps lên cho một con số ms là vẽ một thứ sai nghĩa. Hỏi METRIC đang nói, không hỏi PHA
     của lượt (soát lại 13/09): lượt dừng/hỏng ở đầu chặng tải xuống cho đồng hồ nói «Ping 14 ms» với
     `phase` = 'cancelled'/'partial', và cửa cũ để 14 ms tô 39 % cung. */
  const p = metric === 'latency' ? 0 : phanCung(giaTri);
  const [x0, y0] = diemCung(0);
  const [x1, y1] = diemCung(1);
  const cung = `M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`;
  return (
    <div className="relative mx-auto flex w-50 flex-col items-center" data-download-speed-dongho="">
      <svg viewBox="0 0 200 112" className="h-28 w-50" aria-hidden="true">
        <path d={cung} fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" className="text-hairline" />
        {p > 0 ? (
          <path
            d={cung}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${(p * 100).toFixed(2)} 100`}
            className="text-brand motion-safe:transition-[stroke-dasharray] motion-safe:duration-300"
          />
        ) : null}
        {/* NHÃN THANG: hai mốc giữa nằm TRONG lòng cung (vùng trên, trống), hai mốc đầu nằm DƯỚI hai
            đầu cung — đặt cả bốn trong lòng cung là «0» và «1000» đè lên con số ở giữa (đo trên
            Browser pane 13/09: «0 Not measured yet 1000» dính thành một dòng). */}
        {MOC_THANG.map((moc, i) => {
          const dau = i === 0 || i === MOC_THANG.length - 1;
          const [x, y] = dau ? [diemCung(phanCung(moc))[0], CY + 12] : diemCung(phanCung(moc), R - 17);
          return (
            <text key={moc} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-ink-mute text-label-xs-lc">
              {moc}
            </text>
          );
        })}
      </svg>
      <div className="absolute inset-x-8 bottom-1 flex flex-col items-center">
        {/* IDLE: không chữ nào trong lòng đồng hồ — dòng trạng thái dưới thẻ đã nói «Chưa đo», và
            một gạch «—» ở đây sẽ thành gạch thứ tư mà gate `.app` đếm đúng ba. */}
        {phase === 'idle' ? (
          <span className="text-ink-mute [&>svg]:size-6" aria-hidden="true">
            <Wifi />
          </span>
        ) : (
          <span className="flex items-center gap-1 text-label-xs text-ink-soft [&>svg]:size-3">
            {iconPha}
            {nhanPha}
          </span>
        )}
        {/* «Đang đo…» CHỈ khi lượt còn chạy (soát chéo 13/09: bản đầu hỏi mỗi `giaTri === null`, nên
            sau Stop / lỗi / kết quả một phần cái khối to nhất thẻ vẫn khẳng định đang đo). */}
        {phase === 'idle' ? null : loi ? (
          <span className="text-caption text-ink-soft">{t('Could not measure')}</span>
        ) : giaTri === null ? (
          <span className="text-caption text-ink-mute">
            {DANG_CHAY.has(phase) ? t('Measuring…') : phase === 'cancelled' ? t('Stopped') : null}
          </span>
        ) : (
          <span className="flex items-baseline gap-1">
            <span
              className={cn('text-display tabular-nums', tamTinh ? 'text-ink-soft' : 'text-ink')}
              data-download-speed-song=""
            >
              {soGon(giaTri)}
            </span>
            <span className="text-body text-ink-soft">{donVi}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * MỘT Ô KẾT QUẢ. `dangDo` = chặng ĐANG chạy là của ô này (viền sáng). `tamTinh` = số là số tạm tính
 * của lượt đang chạy (mờ hơn) — số chốt thì đậm.
 */
function O({
  nhan,
  icon,
  gia,
  donVi,
  loi,
  mau,
  mauNhan,
  dangDo,
  tamTinh,
}: {
  nhan: string;
  icon: ReactNode;
  gia: number | null;
  donVi: string;
  loi?: string;
  mau?: number[];
  mauNhan?: string;
  dangDo: boolean;
  tamTinh: boolean;
}) {
  const t = useT();
  return (
    <div
      data-download-speed-o={nhan}
      data-dang-do={dangDo ? '' : undefined}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-control bg-surface px-2.5 py-2 transition-shadow',
        dangDo && 'ring-1 ring-brand',
      )}
    >
      <span className="flex min-w-0 items-center gap-1 text-label-xs-lc text-ink-soft [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-brand">
        {icon}
        <span className="truncate">{nhan}</span>
      </span>
      {loi ? (
        <span className="text-caption text-ink-soft" title={loi === 'not-measured' || loi === 'timeout' ? undefined : loi}>
          {t('Could not measure')}
        </span>
      ) : (
        <span className="flex min-w-0 items-baseline gap-1">
          {/* `—` là «chưa đo», không phải 0 — brief §7.2. */}
          <span
            className={cn('text-heading tabular-nums', gia !== null && tamTinh ? 'text-ink-soft' : 'text-ink')}
            data-download-speed-so=""
            data-tam-tinh={gia !== null && tamTinh ? '' : undefined}
          >
            {gia === null ? '—' : soGon(gia)}
          </span>
          <span className="truncate text-caption text-ink-soft">{donVi}</span>
        </span>
      )}
      {mau && mauNhan && !loi ? <Sparkline mau={mau} nhan={mauNhan} /> : null}
    </div>
  );
}

export function InternetSpeedCard() {
  const t = useT();
  const phase = useSpeedtest((s) => s.phase);
  const downloadMbps = useSpeedtest((s) => s.downloadMbps);
  const uploadMbps = useSpeedtest((s) => s.uploadMbps);
  const pingMs = useSpeedtest((s) => s.pingMs);
  const tamDownMbps = useSpeedtest((s) => s.tamDownMbps);
  const tamUpMbps = useSpeedtest((s) => s.tamUpMbps);
  const tamPingMs = useSpeedtest((s) => s.tamPingMs);
  const tienDo = useSpeedtest((s) => s.tienDo);
  const mauDown = useSpeedtest((s) => s.mauDown);
  const mauUp = useSpeedtest((s) => s.mauUp);
  const loi = useSpeedtest((s) => s.loi);
  const doLuc = useSpeedtest((s) => s.doLuc);
  const runId = useSpeedtest((s) => s.runId);
  const batDau = useSpeedtest((s) => s.batDau);
  const dung = useSpeedtest((s) => s.dung);
  /* Đang có lượt tải thật — nhắc kết quả có thể thấp; KHÔNG chặn đo. */
  const dangTai = useStore((s) => s.items.some((i) => i.state === 'downloading' || i.state === 'merging'));

  const chay = DANG_CHAY.has(phase);
  const daCoKetQua = doLuc !== null || phase === 'cancelled' || phase === 'error';

  /* ĐỒNG HỒ GIÂY của lượt đang chạy — mốc là lúc `runId` đổi, đếm lại mỗi giây. Chỉ sống khi đang
     chạy: thẻ đứng yên thì không một timer nào (luật «không nhịp nào khi không có gì đổi»).
     Qua tay cầm chung `useNhipKhiHien`, không `setInterval` trần (check:pin PIN-07 bắt được bản đầu
     13/09): đây là nhịp chỉ-để-VẼ ⇒ cửa sổ bị che thì ngủ hẳn; hiện lại là đếm ngay từ MỐC nên con
     số không lùi, không trễ. Lượt đo thật chạy trong iframe engine, không đi qua nhịp này. */
  const [giay, datGiay] = useState(0);
  const mocGiayRef = useRef(0);
  useEffect(() => {
    if (!chay) return;
    mocGiayRef.current = Date.now();
    datGiay(0);
  }, [chay, runId]);
  useNhipKhiHien(() => datGiay(Math.floor((Date.now() - mocGiayRef.current) / 1000)), chay, { msHien: 1000 });

  /* Số của mỗi ô: số CHỐT nếu có; đang chạy thì số TẠM TÍNH; dừng giữa chừng thì giữ số tạm tính
     đã đo được (mờ) — «Stop — the numbers measured so far stay». */
  const giuTam = chay || phase === 'cancelled';
  const soDown = downloadMbps ?? (giuTam ? tamDownMbps : null);
  const soUp = uploadMbps ?? (giuTam ? tamUpMbps : null);
  const soPing = pingMs ?? (giuTam ? tamPingMs : null);

  /* Đồng hồ nói về CHẶNG ĐANG CHẠY; không chạy thì nói về số ĐẦU TIÊN có thật theo thứ tự Tải xuống →
     Tải lên → Ping (một lượt hỏng tải xuống mà đo được tải lên thì đồng hồ nói tải lên, không nói
     «Tải xuống · không đo được» trong khi thẻ có số). */
  const phaDongHo: 'latency' | 'download' | 'upload' =
    phase === 'latency' || phase === 'download' || phase === 'upload'
      ? phase
      : soDown !== null
        ? 'download'
        : soUp !== null
          ? 'upload'
          : soPing !== null
            ? 'latency'
            : 'download';
  const dongHo =
    phaDongHo === 'latency'
      ? { gia: soPing, donVi: 'ms', nhan: t('Ping'), icon: <Timer />, tam: pingMs === null }
      : phaDongHo === 'upload'
        ? { gia: soUp, donVi: 'Mbps', nhan: t('Upload'), icon: <ArrowUpFromLine />, tam: uploadMbps === null }
        : { gia: soDown, donVi: 'Mbps', nhan: t('Download'), icon: <ArrowDownToLine />, tam: downloadMbps === null };

  const trangThai =
    phase === 'latency'
      ? t('Measuring ping…')
      : phase === 'download'
        ? t('Measuring download…')
        : phase === 'upload'
          ? t('Measuring upload…')
          : phase === 'cancelled'
            ? t('Stopped')
            : phase === 'error'
              ? t('Could not measure — check the connection')
              : doLuc !== null
                ? phase === 'partial'
                  ? t('Partly measured {time}', { time: formatHistoryDate(doLuc) })
                  : t('Measured {time}', { time: formatHistoryDate(doLuc) })
                : t('Not measured yet');

  const phanTram = Math.round(Math.min(1, Math.max(0, tienDo)) * 100);
  const chang = [
    { khoa: 'latency', nhan: t('Ping') },
    { khoa: 'download', nhan: t('Download') },
    { khoa: 'upload', nhan: t('Upload') },
  ] as const;

  return (
    <Section
      title={t('Internet speed')}
      icon={<Wifi />}
      data-download-speedtest=""
      data-phase={phase}
      actions={
        <>
          <InfoDot label={t('Internet speed')}>
            {t('The test sends and receives its own traffic through Cloudflare speed servers. Results depend on their location and on your line right now — nothing from your downloads is sent.')}
          </InfoDot>
          <Button
            size="sm"
            variant="secondary"
            icon={chay ? <Square /> : <Play />}
            aria-label={chay ? t('Stop the speed test') : t('Run the speed test')}
            title={chay ? t('Stop — the numbers measured so far stay') : t('Uses about 85 MB of traffic and up to 40 seconds')}
            onClick={() => (chay ? dung() : batDau())}
          >
            {chay ? t('Stop') : daCoKetQua ? t('Test again') : t('Run test')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 rounded-control bg-surface px-3 pb-3 pt-2">
        <DongHo
          phase={phase}
          metric={phaDongHo}
          giaTri={phase === 'idle' ? null : dongHo.gia}
          donVi={dongHo.donVi}
          nhanPha={dongHo.nhan}
          iconPha={dongHo.icon}
          tamTinh={dongHo.tam}
          loi={phase === 'idle' || dongHo.gia !== null ? undefined : loi[phaDongHo]}
        />
        {/* TIẾN ĐỘ CẢ LƯỢT — ba chặng ghi dưới thanh; chặng đang chạy đậm. Chỉ hiện khi đã có lượt nào
            chạy: lúc idle một thanh 0 % chỉ là một đường kẻ thừa. */}
        {phase !== 'idle' ? (
          <div className="flex flex-col gap-1">
            <div
              role="progressbar"
              aria-label={t('Speed test progress')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={phanTram}
              data-download-speed-tiendo={phanTram}
              className="h-1.5 w-full overflow-hidden rounded-control bg-sunken"
            >
              <div
                className={cn('h-full rounded-control motion-safe:transition-[width] motion-safe:duration-300', phase === 'error' ? 'bg-ink-mute' : 'bg-brand')}
                style={{ width: `${phanTram}%` }}
              />
            </div>
            <div className="grid grid-cols-3 text-label-xs-lc">
              {chang.map((c, i) => (
                <span
                  key={c.khoa}
                  className={cn(
                    i === 0 ? 'text-left' : i === 1 ? 'text-center' : 'text-right',
                    phase === c.khoa ? 'text-ink' : 'text-ink-mute',
                  )}
                >
                  {c.nhan}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <O
          nhan={t('Download')}
          icon={<ArrowDownToLine />}
          gia={soDown}
          donVi="Mbps"
          loi={loi.download}
          mau={mauDown}
          mauNhan={t('Download samples')}
          dangDo={phase === 'download'}
          tamTinh={downloadMbps === null}
        />
        <O
          nhan={t('Upload')}
          icon={<ArrowUpFromLine />}
          gia={soUp}
          donVi="Mbps"
          loi={loi.upload}
          mau={mauUp}
          mauNhan={t('Upload samples')}
          dangDo={phase === 'upload'}
          tamTinh={uploadMbps === null}
        />
        <O
          nhan={t('Ping')}
          icon={<Timer />}
          gia={soPing}
          donVi="ms"
          loi={loi.latency}
          dangDo={phase === 'latency'}
          tamTinh={pingMs === null}
        />
      </div>
      <span className="truncate text-caption text-ink-soft" data-download-speed-trangthai="">
        {trangThai}
        {chay ? ` · ${t('{seconds} s', { seconds: giay })}` : ''}
        {chay && dangTai ? ` · ${t('A download is running — the result may read low')}` : ''}
      </span>
    </Section>
  );
}
