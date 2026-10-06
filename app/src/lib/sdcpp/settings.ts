/** Thiết lập mặc định của `sd-cli`, dùng chung giữa Config Hub và tab AI. */
export interface SdcppDefaults {
  rong: number;
  cao: number;
  buoc: number;
  cfg: number;
  seed: number;
}

export const SDCPP_DEFAULTS: SdcppDefaults = {
  rong: 1024,
  cao: 1024,
  buoc: 4,
  cfg: 1,
  seed: -1,
};

const KHOA = 'retouch.sdcpp.defaults.v1';
export const SDCPP_SETTINGS_EVENT = 'sky:sdcpp-settings';

function kep(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function docSdcppDefaults(): SdcppDefaults {
  const store = storage();
  if (!store) return { ...SDCPP_DEFAULTS };
  try {
    const raw = store.getItem(KHOA);
    if (!raw) return { ...SDCPP_DEFAULTS };
    const p = JSON.parse(raw) as Partial<SdcppDefaults>;
    const tron64 = (v: unknown, fallback: number) =>
      Math.round(kep(v, 256, 1024, fallback) / 64) * 64;
    return {
      rong: tron64(p.rong, SDCPP_DEFAULTS.rong),
      cao: tron64(p.cao, SDCPP_DEFAULTS.cao),
      buoc: Math.round(kep(p.buoc, 1, 50, SDCPP_DEFAULTS.buoc)),
      cfg: kep(p.cfg, 1, 20, SDCPP_DEFAULTS.cfg),
      seed: Math.round(kep(p.seed, -1, 2_147_483_647, SDCPP_DEFAULTS.seed)),
    };
  } catch {
    return { ...SDCPP_DEFAULTS };
  }
}

export function ghiSdcppDefaults(next: SdcppDefaults): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(KHOA, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent<SdcppDefaults>(SDCPP_SETTINGS_EVENT, { detail: next }));
    return true;
  } catch {
    return false;
  }
}
