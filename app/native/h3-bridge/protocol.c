/* Thân writer sự kiện JSONL v1 — xem hợp đồng ở protocol.h. */
#include "protocol.h"

#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* ── Escape chuỗi vào JSON ───────────────────────────────────────────────────────────────────
 * Chỉ escape đúng những gì RFC 8259 bắt buộc: `"` `\` và control < 0x20. Đường dẫn/message có
 * thể mang UTF-8 (tên file tiếng Việt) — byte >= 0x80 đi qua nguyên vẹn, JSON hợp lệ vì cả
 * dòng là UTF-8. KHÔNG escape `/`: không cần thiết và làm path khó đọc trong log. */
static void ghi_chuoi(FILE *out, const char *s) {
    fputc('"', out);
    for (const unsigned char *p = (const unsigned char *)s; s && *p; p++) {
        switch (*p) {
        case '"': fputs("\\\"", out); break;
        case '\\': fputs("\\\\", out); break;
        case '\n': fputs("\\n", out); break;
        case '\r': fputs("\\r", out); break;
        case '\t': fputs("\\t", out); break;
        default:
            if (*p < 0x20) fprintf(out, "\\u%04x", *p);
            else fputc(*p, out);
        }
    }
    fputc('"', out);
}

/* Một mutex cho MỌI writer: luồng generate (progress/preview/done) và luồng chính (status/
 * error) cùng nói vào stdout — dòng phải nguyên tử, xen kẽ nửa dòng là bên Rust coi như
 * protocol hỏng và restart bridge (đúng thiết kế, nhưng không được để nó xảy ra vì lỗi ta). */
static pthread_mutex_t khoa_stdout = PTHREAD_MUTEX_INITIALIZER;

/* Dựng dòng vào memstream rồi fwrite MỘT phát + fflush dưới khoá. */
static int phat(void (*than)(FILE *out, const void *ctx), const void *ctx) {
    char *buf = NULL;
    size_t n = 0;
    FILE *mem = open_memstream(&buf, &n);
    if (!mem) return -1;
    than(mem, ctx);
    fputc('\n', mem);
    fclose(mem);
    pthread_mutex_lock(&khoa_stdout);
    size_t wrote = fwrite(buf, 1, n, stdout);
    int ok = (wrote == n && fflush(stdout) == 0) ? 0 : -1;
    pthread_mutex_unlock(&khoa_stdout);
    free(buf);
    return ok;
}

sky_h3_command_kind sky_h3_command_from(const char *s, size_t len) {
    /* So cả độ dài — token jsmn không NUL-terminate, "statusx" không được khớp "status". */
    struct { const char *ten; sky_h3_command_kind kind; } bang[] = {
        {"probe", SKY_H3_CMD_PROBE},       {"load", SKY_H3_CMD_LOAD},
        {"generate", SKY_H3_CMD_GENERATE}, {"cancel", SKY_H3_CMD_CANCEL},
        {"release", SKY_H3_CMD_RELEASE},   {"status", SKY_H3_CMD_STATUS},
        {"shutdown", SKY_H3_CMD_SHUTDOWN},
    };
    for (size_t i = 0; i < sizeof(bang) / sizeof(bang[0]); i++) {
        if (strlen(bang[i].ten) == len && strncmp(bang[i].ten, s, len) == 0) return bang[i].kind;
    }
    return SKY_H3_CMD_INVALID;
}

/* ── One writer per event — each ctx struct carries the fields; the body writes the wire format ─ */

struct ready_ctx { const char *ver, *dev; };
static void than_ready(FILE *o, const void *c) {
    const struct ready_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"ready\",\"h3Version\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->ver);
    fputs(",\"device\":", o);
    ghi_chuoi(o, x->dev);
    fputc('}', o);
}
int sky_h3_write_ready(const char *h3_version, const char *device) {
    struct ready_ctx x = {h3_version, device};
    return phat(than_ready, &x);
}

struct status_ctx { const char *id, *dev; int loaded, busy, cache; uint64_t bytes; };
static void than_status(FILE *o, const void *c) {
    const struct status_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"status\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fprintf(o, ",\"loaded\":%s,\"busy\":%s,\"cacheEnabled\":%s",
            x->loaded ? "true" : "false", x->busy ? "true" : "false", x->cache ? "true" : "false");
    if (x->dev && *x->dev) {
        fputs(",\"device\":", o);
        ghi_chuoi(o, x->dev);
    }
    /* modelBytes chỉ có nghĩa sau một probe/load thành công — 0 là «chưa đo», không phát. */
    if (x->bytes > 0) fprintf(o, ",\"modelBytes\":%llu", (unsigned long long)x->bytes);
    fputc('}', o);
}
int sky_h3_write_status(const char *request_id, int loaded, int busy, int cache_enabled,
                        const char *device, uint64_t model_bytes) {
    struct status_ctx x = {request_id, device, loaded, busy, cache_enabled, model_bytes};
    return phat(than_status, &x);
}

struct progress_ctx { const char *id, *phase; int completed, total; };
static void than_progress(FILE *o, const void *c) {
    const struct progress_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"progress\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fputs(",\"phase\":", o);
    ghi_chuoi(o, x->phase);
    fprintf(o, ",\"completed\":%d,\"total\":%d}", x->completed, x->total);
}
int sky_h3_write_progress(const char *request_id, const char *phase, int completed, int total) {
    struct progress_ctx x = {request_id, phase, completed, total};
    return phat(than_progress, &x);
}

struct preview_ctx { const char *id, *path; int step, steps; };
static void than_preview(FILE *o, const void *c) {
    const struct preview_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"preview\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fputs(",\"path\":", o);
    ghi_chuoi(o, x->path);
    fprintf(o, ",\"step\":%d,\"steps\":%d}", x->step, x->steps);
}
int sky_h3_write_preview(const char *request_id, const char *path, int step, int steps) {
    struct preview_ctx x = {request_id, path, step, steps};
    return phat(than_preview, &x);
}

struct done_ctx { const char *id, *out; int w, h, frames, fps; uint64_t seed; };
static void than_done(FILE *o, const void *c) {
    const struct done_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"done\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fputs(",\"outputPath\":", o);
    ghi_chuoi(o, x->out);
    fprintf(o, ",\"width\":%d,\"height\":%d,\"frames\":%d,\"fps\":%d,\"seed\":%llu}",
            x->w, x->h, x->frames, x->fps, (unsigned long long)x->seed);
}
int sky_h3_write_done(const char *request_id, const char *output_path,
                      int width, int height, int frames, int fps, uint64_t seed) {
    struct done_ctx x = {request_id, output_path, width, height, frames, fps, seed};
    return phat(than_done, &x);
}

struct id_ctx { const char *id; };
static void than_cancelled(FILE *o, const void *c) {
    const struct id_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"cancelled\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fputc('}', o);
}
int sky_h3_write_cancelled(const char *request_id) {
    struct id_ctx x = {request_id};
    return phat(than_cancelled, &x);
}

struct error_ctx { const char *id, *code, *msg; };
static void than_error(FILE *o, const void *c) {
    const struct error_ctx *x = c;
    fprintf(o, "{\"v\":%d,\"type\":\"error\",\"requestId\":", SKY_H3_PROTOCOL_VERSION);
    ghi_chuoi(o, x->id);
    fputs(",\"code\":", o);
    ghi_chuoi(o, x->code);
    fputs(",\"message\":", o);
    ghi_chuoi(o, x->msg);
    fputc('}', o);
}
int sky_h3_write_error(const char *request_id, const char *code, const char *message) {
    struct error_ctx x = {request_id, code, message};
    return phat(than_error, &x);
}
