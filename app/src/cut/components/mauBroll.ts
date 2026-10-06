/** Một context dùng chung cho mọi B-roll; giữ tối đa tám LUT, không mở context mỗi layer. */
import type { OverlayItem } from '../types';
import { LopXemThuMau, napCubeTheoId, thongSoXemThu } from './xemThuMau';
import type { CubeDaDoc } from './xemThuMau';

export class MauBroll {
  private canvas: HTMLCanvasElement | null = null;
  private lop: LopXemThuMau | null = null;
  private cubes = new Map<string, CubeDaDoc | null>();
  private dangNap = new Set<string>();
  private daHuy = false;
  private daBao = false;
  constructor(private readonly baoLoi: () => void) {}
  private canhBao(): void { if (!this.daBao) { this.daBao = true; this.baoLoi(); } }

  ve(video: HTMLVideoElement, overlay: OverlayItem, veLai: () => void): CanvasImageSource {
    if (this.daHuy || !overlay.lutId || (overlay.lutCuong ?? 1) <= 0) return video;
    const id = overlay.lutId;
    if (!this.cubes.has(id) && !this.dangNap.has(id)) {
      this.dangNap.add(id);
      void napCubeTheoId(id).then((cube) => {
        if (this.daHuy) return;
        this.cubes.set(id, cube);
        if (!cube) this.canhBao();
        while (this.cubes.size > 8) this.cubes.delete(this.cubes.keys().next().value!);
        veLai();
      }).catch(() => { if (!this.daHuy) { this.cubes.set(id, null); this.canhBao(); veLai(); } }).finally(() => this.dangNap.delete(id));
    }
    const cube = this.cubes.get(id);
    if (!cube) return video;
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.lop = LopXemThuMau.mo(this.canvas);
      this.canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.lop?.huy(false); this.lop = null; this.canhBao(); });
      this.canvas.addEventListener('webglcontextrestored', () => {
        if (this.daHuy || !this.canvas) return;
        this.lop = LopXemThuMau.mo(this.canvas);
        veLai();
      });
    }
    if (!this.lop?.dangSong) { this.canhBao(); return video; }
    try {
      this.lop.datThongSo(thongSoXemThu(overlay), cube, null, true);
      return this.lop.ve(video) ? this.canvas! : video;
    } catch {
      this.canhBao(); this.lop.huy(false); this.lop = null;
      return video;
    }
  }

  huy(): void {
    this.daHuy = true;
    this.lop?.huy();
    this.lop = null;
    this.canvas = null;
    this.cubes.clear();
  }
}
