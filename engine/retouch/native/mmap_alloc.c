/*
 * BỘ CẤP PHÁT MẢNG LỚN CHO NUMPY — trả RAM về hệ điều hành ngay khi free (EN-03, 22/08/2026).
 *
 * VÌ SAO: libmalloc macOS 26 giữ lại MỌI khối «large» đã free trong «large cache» KHÔNG giới
 * hạn theo dung lượng (đo: free 22×537 MB → RSS giữ nguyên 11,8 GB; 45×537 MB → 24 GB; cấp
 * thêm 128×2 MB không đuổi được; malloc_zone_pressure_relief trả 0; malloc_destroy_zone cũng
 * không trả). Engine xuất xong một ảnh 45 MP là ngồi không với 9–10 GB. Hai biến môi trường
 * MallocLargeCache=0 / MallocSpaceEfficient=1 chữa được nhưng đánh vào MỌI cỡ khối: cấp+ghi
 * 30 MB (khổ preview 1600) 0,24 → 1,6 ms, tức preview chậm 2× — không dùng được toàn cục.
 *
 * CÁCH NÀY: chỉ mảng ≥ NGƯỠNG (32 MB — trên mọi mảng preview 1600 px: 3 kênh float32 ≈ 20 MB,
 * 4 kênh ≈ 27 MB) đi mmap/munmap, còn lại vào malloc y như cũ. Cắm vào numpy qua
 * PyDataMem_Handler (mảng nhớ bộ cấp phát của chính nó nên free luôn đúng đường); cv2 trả
 * kết quả bằng mảng numpy (NumpyAllocator) nên cũng đi qua đây. Giá: page-fault lần chạm đầu
 * ≈ 28 ms mỗi 537 MB (đo 20×537 MB: 121 → 681 ms), chỉ trả ở đường xuất/ô soi 1:1.
 *
 * Nhận diện con trỏ khi free/realloc bằng `malloc_size(p) == 0` (libmalloc trả 0 cho con trỏ
 * không phải của nó) — không tin vào `size` numpy đưa vì vài đường nội bộ đưa 0.
 *
 * Biên dịch (arm64, không phụ thuộc gì ngoài libSystem):
 *   cc -O2 -shared -fPIC -o libmmapalloc.dylib mmap_alloc.c
 */
#include <malloc/malloc.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>

#define HDR 4096u                  /* một trang đầu ghi tổng cỡ để munmap đúng */
#define MAGIC 0x4D4D41504E504Au    /* "MMAPNPJ" */

static size_t g_thresh = 32u << 20;
static size_t g_live = 0;          /* byte đang mmap — để Python đọc và test canh */
static size_t g_calls = 0;

static void *big_alloc(size_t n) {
    size_t tot = (n + HDR + 4095u) & ~(size_t)4095u;
    void *p = mmap(NULL, tot, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON, -1, 0);
    if (p == MAP_FAILED) return NULL;
    ((size_t *)p)[0] = tot;
    ((size_t *)p)[1] = MAGIC;
    __sync_fetch_and_add(&g_live, tot);
    __sync_fetch_and_add(&g_calls, 1);
    return (char *)p + HDR;
}

static int is_big(const void *p) {
    if (!p || ((uintptr_t)p & 4095u) != 0) return 0;
    if (malloc_size(p) != 0) return 0;
    return ((const size_t *)((const char *)p - HDR))[1] == MAGIC;
}

static void big_free(void *p) {
    size_t *h = (size_t *)((char *)p - HDR);
    size_t tot = h[0];
    __sync_fetch_and_sub(&g_live, tot);
    munmap(h, tot);
}

void *rt_malloc(void *ctx, size_t n) {
    (void)ctx;
    return n >= g_thresh ? big_alloc(n) : malloc(n);
}

void *rt_calloc(void *ctx, size_t ne, size_t sz) {
    (void)ctx;
    size_t n = ne * sz;
    return n >= g_thresh ? big_alloc(n) /* mmap đã bằng 0 */ : calloc(ne, sz);
}

void rt_free(void *ctx, void *p, size_t size) {
    (void)ctx; (void)size;
    if (!p) return;
    if (is_big(p)) big_free(p); else free(p);
}

void *rt_realloc(void *ctx, void *p, size_t n) {
    (void)ctx;
    if (!p) return rt_malloc(ctx, n);
    if (is_big(p)) {
        size_t old = ((size_t *)((char *)p - HDR))[0] - HDR;
        void *q = rt_malloc(ctx, n);
        if (!q) return NULL;
        memcpy(q, p, old < n ? old : n);
        big_free(p);
        return q;
    }
    if (n >= g_thresh) {
        size_t old = malloc_size(p);
        void *q = big_alloc(n);
        if (!q) return NULL;
        memcpy(q, p, old < n ? old : n);
        free(p);
        return q;
    }
    return realloc(p, n);
}

void rt_set_threshold(size_t n) { g_thresh = n; }
size_t rt_get_threshold(void) { return g_thresh; }
size_t rt_live_bytes(void) { return g_live; }
size_t rt_calls(void) { return g_calls; }
