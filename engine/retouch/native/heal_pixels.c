/*
 * heal_pixels.c — lõi C của chế độ vá «giữ vân da» (HM-RT-12). Xem `retouch/heal_van.py`.
 *
 * NGUỒN: port từ `Compositor/Compositor/Rendering/HealPixels.c` (+ `HealPixels.h`) của Compositor —
 * MIT License, Copyright (c) 2026 Wonder Assembly LLC. File gốc KHÔNG có header nên notice MIT được
 * chép nguyên từ `Compositor/LICENSE` vào cuối khối này, đúng điều kiện của licence.
 *
 * KHÁC BẢN GỐC (có chủ ý, mỗi chỗ một lý do):
 *   · FLOAT32 BGR 3 kênh thang 0..1 thay cho RGBA 8-bit premultiplied — pipeline SKY là float, và vá
 *     trên bản 8-bit là lượng tử hoá cả mảnh (dải sọc trên má — bài học `_telea_delta`).
 *   · Mặt nạ `cov` là float 0..1 (mặt nạ mềm `_stroke_mask`), HOLE = cov > 0 như bản gốc (≠ 0).
 *   · TÁCH ĐÔI `spot_heal` thành `sky_heal_tim` (chọn mảnh) + `sky_heal_va` (màng Laplace + chép vân
 *     + hạt): Python chọn mảnh ở LƯỚI CHUẨN 1600 px rồi chỉ tinh chỉnh ở khổ thật, để khung xem và
 *     bản xuất chọn CÙNG một mảnh da (bản gốc chạy ở một khổ duy nhất nên không cần).
 *   · Bề rộng vành `ring` do người gọi đưa vào (tính ở lưới chuẩn rồi phóng) — bản gốc kẹp cứng
 *     [2, 16] px ở khổ đang chạy, tức 1600 px và 8192 px có hai vành khác tỉ lệ.
 *   · Hạt («tạo vân») băm theo toạ độ ẢNH ĐẦY ĐỦ (gx0, gy0, gW) + seed TẤT ĐỊNH do Python băm từ nét
 *     — bản gốc lấy `UInt32.random` mỗi lần (BrushStroke.swift), còn SKY phải trùng bit giữa hai lượt
 *     dựng cùng một công thức (ô đệm, preview ↔ xuất).
 *   · Kết quả kẹp [0, 1] thay cho [0, alpha].
 *
 * Biên dịch (arm64, cùng khuôn libmmapalloc — README-build.txt):
 *     cc -O2 -shared -fPIC -o libheal.dylib heal_pixels.c && codesign -s - -f libheal.dylib
 *
 * ---------------------------------------------------------------------------------------------
 * MIT License
 *
 * Copyright (c) 2026 Wonder Assembly LLC
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * ---------------------------------------------------------------------------------------------
 */
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define KENH 3

enum { OUTSIDE = 0, RING = 1, HOLE = 2 };

/* Phiên bản ABI — Python kiểm trước khi tin thư viện (đổi chữ ký hàm ⇒ tăng số này). */
int sky_heal_abi(void) { return 1; }

static inline uint32_t heal_hash(uint32_t x) {
    x ^= x >> 16; x *= 0x7feb352dU;
    x ^= x >> 15; x *= 0x846ca68bU;
    x ^= x >> 16;
    return x;
}
static inline double heal_unit(uint32_t key) { return (double)(heal_hash(key) >> 8) / 16777216.0; }

/* Hộp làm việc: vết + vành, kẹp trong vùng. */
typedef struct {
    long x0, y0, w, h, n;
    uint8_t *role;
    long ring_count;
} Hop;

static void hop_free(Hop *hp) { free(hp->role); hp->role = NULL; }

/*
 * Dựng vai trò từng pixel của hộp làm việc: HOLE (cov > 0), RING (cách vết ≤ `ring`, giãn vuông
 * hai lượt hàng/cột bằng tổng tiền tố — y bản gốc), OUTSIDE. Trả 1 có vết, 0 không có, -1 hết RAM.
 */
static int hop_dung(const float *cov, long W, long H, long ring, Hop *hp) {
    memset(hp, 0, sizeof(*hp));
    long bx0 = W, by0 = H, bx1 = 0, by1 = 0;
    for (long y = 0; y < H; ++y) {
        const float *row = cov + y * W;
        for (long x = 0; x < W; ++x) {
            if (!(row[x] > 0.0f)) continue;
            if (x < bx0) bx0 = x;
            if (x + 1 > bx1) bx1 = x + 1;
            if (y < by0) by0 = y;
            if (y + 1 > by1) by1 = y + 1;
        }
    }
    if (bx1 <= bx0 || by1 <= by0) return 0;
    if (ring < 1) ring = 1;
    long x0 = bx0 - ring < 0 ? 0 : bx0 - ring, y0 = by0 - ring < 0 ? 0 : by0 - ring;
    long x1 = bx1 + ring > W ? W : bx1 + ring, y1 = by1 + ring > H ? H : by1 + ring;
    long ww = x1 - x0, wh = y1 - y0, wn = ww * wh;
    uint8_t *role = calloc((size_t)wn, 1), *near = calloc((size_t)wn, 1);
    long *prefix = malloc((size_t)((ww > wh ? ww : wh) + 1) * sizeof(long));
    if (!role || !near || !prefix) { free(role); free(near); free(prefix); return -1; }
    for (long y = 0; y < wh; ++y)
        for (long x = 0; x < ww; ++x)
            role[y * ww + x] = cov[(y0 + y) * W + (x0 + x)] > 0.0f ? HOLE : OUTSIDE;
    for (long y = 0; y < wh; ++y) {
        prefix[0] = 0;
        for (long x = 0; x < ww; ++x) prefix[x + 1] = prefix[x] + (role[y * ww + x] == HOLE);
        for (long x = 0; x < ww; ++x) {
            long lo = x - ring < 0 ? 0 : x - ring, hi = x + ring + 1 > ww ? ww : x + ring + 1;
            near[y * ww + x] = prefix[hi] - prefix[lo] > 0;
        }
    }
    long rc = 0;
    for (long x = 0; x < ww; ++x) {
        prefix[0] = 0;
        for (long y = 0; y < wh; ++y) prefix[y + 1] = prefix[y] + near[y * ww + x];
        for (long y = 0; y < wh; ++y) {
            long lo = y - ring < 0 ? 0 : y - ring, hi = y + ring + 1 > wh ? wh : y + ring + 1;
            if (role[y * ww + x] == OUTSIDE && prefix[hi] - prefix[lo] > 0) { role[y * ww + x] = RING; ++rc; }
        }
    }
    free(near);
    free(prefix);
    hp->x0 = x0; hp->y0 = y0; hp->w = ww; hp->h = wh; hp->n = wn; hp->role = role; hp->ring_count = rc;
    return 1;
}

static inline int dm_co_nghia(const float *dmap, long nh, double he_van) { return dmap && nh > 0 && he_van > 0; }

/* Năng lượng chi tiết mịn từng pixel: Σ kênh (pixel − trung bình bốn láng giềng)² — cùng phép đo
   «detail» của nhánh tạo vân bên dưới. Dựng MỘT lần cho cả vùng rồi mọi ứng viên tra. */
static float *chi_tiet_dung(const float *img, long W, long H, long stride) {
    float *d = malloc((size_t)(W * H) * sizeof(float));
    if (!d) return NULL;
    for (long y = 0; y < H; ++y) {
        for (long x = 0; x < W; ++x) {
            const float *t = img + y * stride + x * KENH;
            double e = 0;
            for (int c = 0; c < KENH; ++c) {
                double around = 0; int n = 0;
                if (x > 0) { around += t[c - KENH]; ++n; }
                if (x + 1 < W) { around += t[c + KENH]; ++n; }
                if (y > 0) { around += t[c - stride]; ++n; }
                if (y + 1 < H) { around += t[c + stride]; ++n; }
                if (n) { double q = t[c] - around / n; e += q * q; }
            }
            d[y * W + x] = (float)e;
        }
    }
    return d;
}

/* Sai khác bình phương trung bình giữa vành quanh vết và vành quanh mảnh dời (dx, dy). Vô cực khi
   mảnh chồng lên vết hoặc thò ra ngoài vùng.
   SKY THÊM (HM-RT-12, có đo): nhân với (1 + he_van·|ln(E_mảnh / E_vành)|) — E là năng lượng chi
   tiết mịn (`chi_tiet_dung`) của phần SẼ ĐƯỢC CHÉP (HOLE dời) so với vành da quanh vết. Bản gốc chỉ
   so MÀU vành nên một mảnh cùng tông mà dính mép lông mày/tóc (hoặc trơn bóng) thắng ngang một
   mảnh da cùng vân; bàn `bench/do_heal_van.py` đo ra tỉ lệ vân lõi/vành trải từ 0,23 tới 6,8 lần.
   `he_van` = 0 ⇒ đúng công thức gốc. */
static double heal_score(const float *img, long stride, const Hop *hp, long dx, long dy, long W, long H,
                         const float *dmap, double e_vanh, double he_van) {
    long ww = hp->w, wh = hp->h;
    if (labs(dx) < ww && labs(dy) < wh) return INFINITY;
    if (hp->x0 + dx < 0 || hp->y0 + dy < 0 || hp->x0 + ww + dx > W || hp->y0 + wh + dy > H) return INFINITY;
    double sum = 0, ev = 0;
    long n = 0, nh = 0;
    for (long y = 0; y < wh; ++y) {
        const uint8_t *r = hp->role + y * ww;
        const float *t = img + (hp->y0 + y) * stride + hp->x0 * KENH;
        const float *s = img + (hp->y0 + y + dy) * stride + (hp->x0 + dx) * KENH;
        const float *dm = dmap ? dmap + (hp->y0 + y + dy) * W + (hp->x0 + dx) : NULL;
        for (long x = 0; x < ww; ++x) {
            if (r[x] == HOLE) { if (dm) { ev += dm[x]; ++nh; } continue; }
            if (r[x] != RING) continue;
            for (int c = 0; c < KENH; ++c) { double d = (double)t[x * KENH + c] - s[x * KENH + c]; sum += d * d; }
            ++n;
        }
    }
    if (!n) return INFINITY;
    double mse = sum / n;
    if (dm_co_nghia(dmap, nh, he_van)) {
        const double eps = 1e-7;
        mse *= 1.0 + he_van * fabs(log((ev / nh + eps) / (e_vanh + eps)));
    }
    return mse;
}

/*
 * Chọn mảnh nguồn. `kieu` 0 = vân thật (5 hệ số khoảng cách), 1 = lân cận (2 hệ số, gần thắng hoà).
 * `he_van` — trọng số phạt lệch vân (xem `heal_score`); 0 = công thức gốc Compositor.
 * `chi_tinh` = 1: bỏ lượt 120 ứng viên, chỉ tinh chỉnh ±`r_tinh` quanh (*ox, *oy) — dùng ở khổ thật
 * sau khi lưới chuẩn đã chọn. Trả 1 có mảnh (ghi *ox, *oy), 0 không có mảnh hợp lệ, -1 hết RAM.
 */
int sky_heal_tim(const float *img, long W, long H, long stride, const float *cov, long ring,
                 int kieu, int chi_tinh, long r_tinh, double he_van, long *ox, long *oy) {
    Hop hp;
    int st = hop_dung(cov, W, H, ring, &hp);
    if (st <= 0) return st;
    if (!hp.ring_count) { hop_free(&hp); return 0; }
    float *dmap = NULL;
    double e_vanh = 0;
    if (he_van > 0) {
        dmap = chi_tiet_dung(img, W, H, stride);
        if (!dmap) { hop_free(&hp); return -1; }
        for (long y = 0; y < hp.h; ++y)
            for (long x = 0; x < hp.w; ++x)
                if (hp.role[y * hp.w + x] == RING) e_vanh += dmap[(hp.y0 + y) * W + hp.x0 + x];
        e_vanh /= hp.ring_count;
    }
    long cx = *ox, cy = *oy;
    double best = INFINITY;
    if (!chi_tinh) {
        static const double factors[5] = {1.05, 1.35, 1.75, 2.25, 2.8};
        int count = kieu == 1 ? 2 : 5;
        for (int f = 0; f < count; ++f) {
            for (int a = 0; a < 24; ++a) {
                double angle = a * M_PI / 12.0;
                long dx = lround(cos(angle) * factors[f] * hp.w), dy = lround(sin(angle) * factors[f] * hp.h);
                double score = heal_score(img, stride, &hp, dx, dy, W, H, dmap, e_vanh, he_van);
                if (!isfinite(score)) continue;
                score *= kieu == 1 ? 1.0 + 0.6 * f : 1.0 + 0.1 * f;   /* mảnh gần thắng khi hoà */
                if (score < best) { best = score; cx = dx; cy = dy; }
            }
        }
        if (!isfinite(best)) { free(dmap); hop_free(&hp); return 0; }
        if (r_tinh < 1) r_tinh = 3;
    }
    /* Tinh chỉnh để vân lặp (sọc vải, lỗ chân lông theo thớ) khớp pha. */
    long bx = cx, by = cy;
    double refined = heal_score(img, stride, &hp, cx, cy, W, H, dmap, e_vanh, he_van);
    for (long j = -r_tinh; j <= r_tinh; ++j) {
        for (long i = -r_tinh; i <= r_tinh; ++i) {
            double score = heal_score(img, stride, &hp, cx + i, cy + j, W, H, dmap, e_vanh, he_van);
            if (score < refined) { refined = score; bx = cx + i; by = cy + j; }
        }
    }
    free(dmap);
    hop_free(&hp);
    if (!isfinite(refined)) return 0;
    *ox = bx; *oy = by;
    return 1;
}

/* Giải giá trị trơn trên HOLE, cố định theo RING quanh nó (màng Laplace). Bản thô giải trước làm điểm
   xuất phát nên vết lớn lắng trong ít lượt. SOR ω = 1,8 — y bản gốc. */
static void heal_solve(float *value, const uint8_t *role, long w, long h, int depth) {
    int iterations = 300;
    if (w > 32 && h > 32 && depth < 16) {
        long cw = (w + 1) / 2, ch = (h + 1) / 2;
        float *coarse = calloc((size_t)(cw * ch * KENH), sizeof(float));
        uint8_t *coarseRole = calloc((size_t)(cw * ch), 1);
        if (coarse && coarseRole) {
            for (long y = 0; y < ch; ++y) {
                for (long x = 0; x < cw; ++x) {
                    int known = 0, hole = 0;
                    float knownSum[KENH] = {0}, holeSum[KENH] = {0};
                    for (long j = 0; j < 2; ++j) {
                        for (long i = 0; i < 2; ++i) {
                            long fx = x * 2 + i, fy = y * 2 + j;
                            if (fx >= w || fy >= h) continue;
                            long p = fy * w + fx;
                            if (role[p] == RING) { ++known; for (int c = 0; c < KENH; ++c) knownSum[c] += value[p * KENH + c]; }
                            else if (role[p] == HOLE) { ++hole; for (int c = 0; c < KENH; ++c) holeSum[c] += value[p * KENH + c]; }
                        }
                    }
                    long q = y * cw + x;
                    if (known) { coarseRole[q] = RING; for (int c = 0; c < KENH; ++c) coarse[q * KENH + c] = knownSum[c] / known; }
                    else if (hole) { coarseRole[q] = HOLE; for (int c = 0; c < KENH; ++c) coarse[q * KENH + c] = holeSum[c] / hole; }
                }
            }
            heal_solve(coarse, coarseRole, cw, ch, depth + 1);
            for (long y = 0; y < h; ++y) {
                for (long x = 0; x < w; ++x) {
                    long p = y * w + x, q = (y / 2) * cw + x / 2;
                    if (role[p] == HOLE && coarseRole[q] == HOLE) memcpy(value + p * KENH, coarse + q * KENH, KENH * sizeof(float));
                }
            }
            iterations = 40;
        }
        free(coarse);
        free(coarseRole);
    }
    const float omega = 1.8f;
    for (int it = 0; it < iterations; ++it) {
        for (long y = 0; y < h; ++y) {
            for (long x = 0; x < w; ++x) {
                long p = y * w + x;
                if (role[p] != HOLE) continue;
                float sum[KENH] = {0};
                int n = 0;
                long nb[4][2] = {{x - 1, y}, {x + 1, y}, {x, y - 1}, {x, y + 1}};
                for (int k = 0; k < 4; ++k) {
                    long nx = nb[k][0], ny = nb[k][1];
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                    long q = ny * w + nx;
                    if (role[q] == OUTSIDE) continue;
                    for (int c = 0; c < KENH; ++c) sum[c] += value[q * KENH + c];
                    ++n;
                }
                if (!n) continue;
                for (int c = 0; c < KENH; ++c) value[p * KENH + c] += omega * (sum[c] / n - value[p * KENH + c]);
            }
        }
    }
}

/*
 * Vá TẠI CHỖ. `co_nguon` = 1: chép vân từ mảnh dời (ox, oy) rồi cộng màng Laplace của chênh lệch ở
 * vành (vân thật, tông khớp mép tuyệt đối). `co_nguon` = 0: màng trơn từ chính mép + hạt Gauss có
 * biên độ = RMS chi tiết vành × 0,9 («tạo vân»). Pixel ngoài HOLE KHÔNG được ghi. Trả 0, -1 hết RAM.
 * (gx0, gy0, gW) = gốc vùng trong ảnh đầy đủ + bề rộng ảnh — khoá hạt theo toạ độ ảnh, không theo vùng.
 */
int sky_heal_va(float *img, long W, long H, long stride, const float *cov, long ring,
                int co_nguon, long ox, long oy, float opacity, uint32_t seed,
                long gx0, long gy0, long gW) {
    Hop hp;
    int st = hop_dung(cov, W, H, ring, &hp);
    if (st < 0) return -1;
    if (st == 0 || !hp.ring_count) { hop_free(&hp); return 0; }
    long ww = hp.w, wh = hp.h, wn = hp.n, wx0 = hp.x0, wy0 = hp.y0;
    const uint8_t *role = hp.role;
    /* Mảnh phải NẰM TRONG vùng và KHÔNG chồng hộp làm việc — chồng thì lượt ghi HOLE bên dưới sẽ
       đọc lại chính pixel vừa ghi. `sky_heal_tim` đã bảo đảm cả hai; kiểm lại vì offset có thể đến
       từ phép phóng lưới chuẩn → khổ thật. */
    if (co_nguon && ((labs(ox) < ww && labs(oy) < wh)
                     || wx0 + ox < 0 || wy0 + oy < 0 || wx0 + ww + ox > W || wy0 + wh + oy > H)) co_nguon = 0;
    float *value = malloc((size_t)wn * KENH * sizeof(float));
    if (!value) { hop_free(&hp); return -1; }

    double mean[KENH] = {0}, detail[KENH] = {0};
    for (long y = 0; y < wh; ++y) {
        for (long x = 0; x < ww; ++x) {
            long p = y * ww + x;
            if (role[p] != RING) { memset(value + p * KENH, 0, KENH * sizeof(float)); continue; }
            long ix = wx0 + x, iy = wy0 + y;
            const float *t = img + iy * stride + ix * KENH;
            const float *s = co_nguon ? img + (iy + oy) * stride + (ix + ox) * KENH : NULL;
            for (int c = 0; c < KENH; ++c) {
                value[p * KENH + c] = t[c] - (s ? s[c] : 0.0f);
                mean[c] += value[p * KENH + c];
            }
            if (!co_nguon) {
                /* Chi tiết mịn quanh vết: mỗi pixel so với trung bình bốn láng giềng. */
                for (int c = 0; c < KENH; ++c) {
                    double around = 0; int n = 0;
                    long off[4][2] = {{ix - 1, iy}, {ix + 1, iy}, {ix, iy - 1}, {ix, iy + 1}};
                    for (int k = 0; k < 4; ++k) {
                        if (off[k][0] < 0 || off[k][1] < 0 || off[k][0] >= W || off[k][1] >= H) continue;
                        around += img[off[k][1] * stride + off[k][0] * KENH + c];
                        ++n;
                    }
                    if (n) { double d = t[c] - around / n; detail[c] += d * d; }
                }
            }
        }
    }
    for (int c = 0; c < KENH; ++c) mean[c] /= hp.ring_count;
    for (long p = 0; p < wn; ++p)
        if (role[p] == HOLE) for (int c = 0; c < KENH; ++c) value[p * KENH + c] = (float)mean[c];
    heal_solve(value, role, ww, wh, 0);
    for (int c = 0; c < KENH; ++c) detail[c] = sqrt(detail[c] / hp.ring_count) * 0.9;

    for (long y = 0; y < wh; ++y) {
        for (long x = 0; x < ww; ++x) {
            long p = y * ww + x;
            if (role[p] != HOLE) continue;
            long ix = wx0 + x, iy = wy0 + y;
            float *t = img + iy * stride + ix * KENH;
            const float *s = co_nguon ? img + (iy + oy) * stride + (ix + ox) * KENH : NULL;
            double amount = (double)cov[iy * W + ix] * opacity;
            if (amount > 1.0) amount = 1.0;
            double grain = 0;
            if (!co_nguon) {
                uint32_t key = heal_hash(seed ^ heal_hash((uint32_t)((gy0 + iy) * gW + (gx0 + ix))));
                double u1 = heal_unit(key), u2 = heal_unit(key ^ 0x68e31da4U);
                grain = sqrt(-2.0 * log(1.0 - u1)) * cos(2.0 * M_PI * u2);
            }
            for (int c = 0; c < KENH; ++c) {
                double healed = (s ? s[c] : 0.0) + value[p * KENH + c] + grain * detail[c];
                double o = t[c] + (healed - t[c]) * amount;
                t[c] = (float)(o < 0.0 ? 0.0 : o > 1.0 ? 1.0 : o);
            }
        }
    }
    free(value);
    hop_free(&hp);
    return 0;
}
