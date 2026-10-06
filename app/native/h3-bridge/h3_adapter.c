/* Parse request JSONL bằng jsmn + validate + đổ sang h3_params + BMP preview.
 * Contract in h3_adapter.h; wire format in protocol.h; validation rules in `WS-MINIMAX.md` §3.4.
 */
#include "h3_adapter.h"

#define JSMN_HEADER
#include "jsmn.h"

#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Trần token jsmn cho một request: 82 file × gì đó không tồn tại ở đây — request lớn nhất là
 * generate với 16 reference ≈ vài trăm token. 2048 là dư một bậc, đứng yên trên stack thì to
 * quá nên malloc một lần mỗi parse. */
#define SO_TOKEN_TOI_DA 2048

/* ── Tiện ích token ─────────────────────────────────────────────────────────────────────────── */

static int tok_eq(const char *js, const jsmntok_t *t, const char *s) {
    size_t n = (size_t)(t->end - t->start);
    return t->type == JSMN_STRING && strlen(s) == n && strncmp(js + t->start, s, n) == 0;
}

/* Chép token chuỗi ra heap, GIẢI escape JSON (serde chỉ phát \" \\ \n \r \t \uXXXX cho control
 * — nhưng người có thể gõ prompt chứa bất kỳ escape hợp lệ nào, nên giải đủ bộ RFC 8259). */
static char *tok_strdup(const char *js, const jsmntok_t *t) {
    size_t n = (size_t)(t->end - t->start);
    char *out = malloc(n + 1); /* bản giải escape không bao giờ dài hơn bản thô */
    if (!out) return NULL;
    const char *p = js + t->start, *end = js + t->end;
    char *w = out;
    while (p < end) {
        if (*p != '\\') { *w++ = *p++; continue; }
        p++;
        if (p >= end) break;
        switch (*p) {
        case '"': *w++ = '"'; p++; break;
        case '\\': *w++ = '\\'; p++; break;
        case '/': *w++ = '/'; p++; break;
        case 'b': *w++ = '\b'; p++; break;
        case 'f': *w++ = '\f'; p++; break;
        case 'n': *w++ = '\n'; p++; break;
        case 'r': *w++ = '\r'; p++; break;
        case 't': *w++ = '\t'; p++; break;
        case 'u': {
            if (end - p < 5) { p = end; break; }
            unsigned cp = 0;
            if (sscanf(p + 1, "%4x", &cp) != 1) { p += 5; break; }
            p += 5;
            /* Cặp surrogate (emoji trong prompt) — ghép nếu nửa sau có mặt. */
            if (cp >= 0xD800 && cp <= 0xDBFF && end - p >= 6 && p[0] == '\\' && p[1] == 'u') {
                unsigned lo = 0;
                if (sscanf(p + 2, "%4x", &lo) == 1 && lo >= 0xDC00 && lo <= 0xDFFF) {
                    cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                    p += 6;
                }
            }
            /* UTF-8 encode. */
            if (cp < 0x80) *w++ = (char)cp;
            else if (cp < 0x800) { *w++ = (char)(0xC0 | (cp >> 6)); *w++ = (char)(0x80 | (cp & 0x3F)); }
            else if (cp < 0x10000) {
                *w++ = (char)(0xE0 | (cp >> 12));
                *w++ = (char)(0x80 | ((cp >> 6) & 0x3F));
                *w++ = (char)(0x80 | (cp & 0x3F));
            } else {
                *w++ = (char)(0xF0 | (cp >> 18));
                *w++ = (char)(0x80 | ((cp >> 12) & 0x3F));
                *w++ = (char)(0x80 | ((cp >> 6) & 0x3F));
                *w++ = (char)(0x80 | (cp & 0x3F));
            }
            break;
        }
        default: *w++ = *p++; break; /* escape lạ — giữ ký tự, đừng chết vì một prompt */
        }
    }
    *w = '\0';
    return out;
}

/* Số nguyên không âm từ token primitive; trả 0 nếu đọc được (đổ vào *out). */
static int tok_u64(const char *js, const jsmntok_t *t, uint64_t *out) {
    if (t->type != JSMN_PRIMITIVE) return -1;
    char buf[32];
    size_t n = (size_t)(t->end - t->start);
    if (n == 0 || n >= sizeof(buf)) return -1;
    memcpy(buf, js + t->start, n);
    buf[n] = '\0';
    char *cuoi = NULL;
    errno = 0;
    unsigned long long v = strtoull(buf, &cuoi, 10);
    if (errno != 0 || cuoi != buf + n) return -1;
    *out = (uint64_t)v;
    return 0;
}

static int tok_int(const char *js, const jsmntok_t *t, int *out) {
    uint64_t v;
    if (tok_u64(js, t, &v) != 0 || v > 0x7fffffff) return -1;
    *out = (int)v;
    return 0;
}

/* true/false/null nhận diện theo ký tự đầu như chính jsmn khuyên. -1 = không phải bool. */
static int tok_bool(const char *js, const jsmntok_t *t) {
    if (t->type != JSMN_PRIMITIVE) return -1;
    char c = js[t->start];
    return c == 't' ? 1 : c == 'f' ? 0 : -1;
}

static int tok_is_null(const char *js, const jsmntok_t *t) {
    return t->type == JSMN_PRIMITIVE && js[t->start] == 'n';
}

/* Nhảy qua trọn một giá trị (kể cả object/array lồng) — trả index token KẾ TIẾP nó.
 * Quy ước jsmn: size của OBJECT đếm số KEY; key là STRING size=1 và value đứng ngay sau —
 * nên skip một key phải kéo theo value của nó (nhánh STRING size==1). */
static int tok_skip(const jsmntok_t *toks, int i) {
    int j = i + 1;
    if (toks[i].type == JSMN_OBJECT) {
        for (int k = 0; k < toks[i].size; k++) j = tok_skip(toks, j); /* từng key (kéo value) */
    } else if (toks[i].type == JSMN_ARRAY) {
        for (int k = 0; k < toks[i].size; k++) j = tok_skip(toks, j);
    } else if (toks[i].type == JSMN_STRING && toks[i].size == 1) {
        j = tok_skip(toks, j); /* key → nuốt luôn value */
    }
    return j;
}

/* ── Parse ──────────────────────────────────────────────────────────────────────────────────── */

static void mac_dinh(sky_h3_request *req) {
    memset(req, 0, sizeof(*req));
    req->cmd = SKY_H3_CMD_INVALID;
    req->cache = -1;
    /* Khớp H3_PARAMS_DEFAULT — request không gửi field nào thì hành vi = CLI mặc định. */
    req->width = H3_DEFAULT_WIDTH;
    req->height = H3_DEFAULT_HEIGHT;
    req->frames = H3_DEFAULT_FRAMES;
    req->steps = H3_DEFAULT_STEPS;
    req->seed = 42;
    req->denoise_reuse = 1;
    req->dit_layers = H3_DEFAULT_DIT_LAYERS;
    req->core_reuse = 1;
    req->preview_denoise = 1;
    /* Khung vẽ trong: 0/0 = KHÔNG ĐẶT. Đây là ĐƯỜNG LUI của cả tính năng — một request không
     * gửi hai trường này phải đi xuống engine y hệt như trước ngày 30/08, không lệch một byte.
     * H3_PARAMS_DEFAULT cũng để hai trường ấy bằng 0 (h3.h:134), nên hai bên khớp nhau. */
    req->render_width = 0;
    req->render_height = 0;
}

/* Một reference {kind,path,audioPath} → h3_reference. Trả 0 nếu ăn được. */
static int doc_reference(const char *js, const jsmntok_t *toks, int i, sky_h3_request *req) {
    if (toks[i].type != JSMN_OBJECT || req->reference_count >= SKY_H3_MAX_REFERENCES) return -1;
    h3_reference *ref = &req->references[req->reference_count];
    memset(ref, 0, sizeof(*ref));
    int muc = toks[i].size;
    int j = i + 1;
    char *kind = NULL, *path = NULL, *audio = NULL;
    for (int k = 0; k < muc; k++) {
        const jsmntok_t *key = &toks[j];
        const jsmntok_t *val = &toks[j + 1];
        if (tok_eq(js, key, "kind")) kind = tok_strdup(js, val);
        else if (tok_eq(js, key, "path")) path = tok_strdup(js, val);
        else if (tok_eq(js, key, "audioPath") && !tok_is_null(js, val)) audio = tok_strdup(js, val);
        j = tok_skip(toks, j + 1);
    }
    int ok = 0;
    if (kind && path && *path) {
        /* Bốn kind của UI (core/types.ts) → enum upstream. `video` mang audio nhúng theo đúng
         * ngữ nghĩa --ref-video của CLI; videoAudio thiếu audioPath thì rơi về video thường. */
        if (strcmp(kind, "image") == 0) { ref->kind = H3_REFERENCE_IMAGE; }
        else if (strcmp(kind, "video") == 0) { ref->kind = H3_REFERENCE_VIDEO; ref->include_embedded_audio = 1; }
        else if (strcmp(kind, "audio") == 0) { ref->kind = H3_REFERENCE_AUDIO; }
        else if (strcmp(kind, "videoAudio") == 0) {
            if (audio) { ref->kind = H3_REFERENCE_VIDEO_AUDIO; ref->audio_path = audio; audio = NULL; }
            else { ref->kind = H3_REFERENCE_VIDEO; ref->include_embedded_audio = 1; }
        } else goto het;
        ref->path = path;
        path = NULL;
        req->reference_count++;
        ok = 1;
    }
het:
    free(kind);
    free(path);
    free(audio);
    return ok ? 0 : -1;
}

static void doc_params(const char *js, const jsmntok_t *toks, int i, sky_h3_request *req) {
    int muc = toks[i].size;
    int j = i + 1;
    for (int k = 0; k < muc; k++) {
        const jsmntok_t *key = &toks[j];
        const jsmntok_t *val = &toks[j + 1];
        if (tok_eq(js, key, "width")) tok_int(js, val, &req->width);
        else if (tok_eq(js, key, "height")) tok_int(js, val, &req->height);
        else if (tok_eq(js, key, "frames")) tok_int(js, val, &req->frames);
        else if (tok_eq(js, key, "steps")) tok_int(js, val, &req->steps);
        else if (tok_eq(js, key, "seed")) tok_u64(js, val, &req->seed);
        else if (tok_eq(js, key, "denoiseReuse")) tok_int(js, val, &req->denoise_reuse);
        else if (tok_eq(js, key, "ditLayers")) tok_int(js, val, &req->dit_layers);
        else if (tok_eq(js, key, "coreReuse")) tok_int(js, val, &req->core_reuse);
        else if (tok_eq(js, key, "renderWidth")) tok_int(js, val, &req->render_width);
        else if (tok_eq(js, key, "renderHeight")) tok_int(js, val, &req->render_height);
        else if (tok_eq(js, key, "tokenReduction")) req->token_reduction = tok_bool(js, val) == 1;
        else if (tok_eq(js, key, "ssdStreaming")) req->ssd_streaming = tok_bool(js, val) == 1;
        else if (tok_eq(js, key, "previewDenoise")) req->preview_denoise = tok_bool(js, val) == 1;
        else if (tok_eq(js, key, "firstFrame") && !tok_is_null(js, val)) req->first_frame = tok_strdup(js, val);
        else if (tok_eq(js, key, "lastFrame") && !tok_is_null(js, val)) req->last_frame = tok_strdup(js, val);
        else if (tok_eq(js, key, "references") && val->type == JSMN_ARRAY) {
            int phan_tu = val->size;
            int m = j + 2;
            for (int r = 0; r < phan_tu; r++) {
                (void)doc_reference(js, toks, m, req);
                m = tok_skip(toks, m);
            }
        }
        j = tok_skip(toks, j + 1);
    }
}

int sky_h3_request_parse(const char *line, size_t len, sky_h3_request *req,
                         const char **loi_ma, const char **loi_msg) {
    mac_dinh(req);
    *loi_ma = NULL;
    *loi_msg = NULL;

    jsmn_parser p;
    jsmn_init(&p);
    jsmntok_t *toks = malloc(sizeof(jsmntok_t) * SO_TOKEN_TOI_DA);
    if (!toks) { *loi_ma = "BAD_REQUEST"; *loi_msg = "out of memory"; return -1; }
    int n = jsmn_parse(&p, line, len, toks, SO_TOKEN_TOI_DA);
    if (n < 1 || toks[0].type != JSMN_OBJECT) {
        free(toks);
        *loi_ma = "BAD_REQUEST";
        *loi_msg = "request is not one JSON object per line";
        return -1;
    }

    int co_v = 0;
    uint64_t v = 0;
    int muc = toks[0].size;
    int j = 1;
    for (int k = 0; k < muc; k++) {
        const jsmntok_t *key = &toks[j];
        const jsmntok_t *val = &toks[j + 1];
        if (tok_eq(line, key, "v")) co_v = tok_u64(line, val, &v) == 0;
        else if (tok_eq(line, key, "id")) req->id = tok_strdup(line, val);
        else if (tok_eq(line, key, "cmd") && val->type == JSMN_STRING)
            req->cmd = sky_h3_command_from(line + val->start, (size_t)(val->end - val->start));
        else if (tok_eq(line, key, "modelRoot") && !tok_is_null(line, val)) req->model_root = tok_strdup(line, val);
        else if (tok_eq(line, key, "prompt") && !tok_is_null(line, val)) req->prompt = tok_strdup(line, val);
        else if (tok_eq(line, key, "outputPath") && !tok_is_null(line, val)) req->output_path = tok_strdup(line, val);
        else if (tok_eq(line, key, "previewDir") && !tok_is_null(line, val)) req->preview_dir = tok_strdup(line, val);
        else if (tok_eq(line, key, "cache")) req->cache = tok_bool(line, val);
        else if (tok_eq(line, key, "params") && val->type == JSMN_OBJECT) doc_params(line, toks, j + 1, req);
        j = tok_skip(toks, j + 1);
    }
    free(toks);

    /* Three format gates: missing v · v not the exact integer version · unknown cmd. */
    if (!co_v || v != SKY_H3_PROTOCOL_VERSION) {
        *loi_ma = "BAD_REQUEST";
        *loi_msg = "missing or unsupported protocol version `v`";
        return -1;
    }
    if (req->cmd == SKY_H3_CMD_INVALID) {
        *loi_ma = "BAD_REQUEST";
        *loi_msg = "unknown cmd";
        return -1;
    }
    return 0;
}

void sky_h3_request_free(sky_h3_request *req) {
    free(req->id);
    free(req->model_root);
    free(req->prompt);
    free(req->output_path);
    free(req->preview_dir);
    free(req->first_frame);
    free(req->last_frame);
    for (size_t i = 0; i < req->reference_count; i++) {
        free((char *)req->references[i].path);
        free((char *)req->references[i].audio_path);
    }
    memset(req, 0, sizeof(*req));
}

/* ── Validate generate — block BEFORE the engine, with the app's error-group codes ─────────── */

const char *sky_h3_validate_generate(const sky_h3_request *req, const char **msg) {
    if (!req->model_root || !*req->model_root) { *msg = "modelRoot is required"; return "BAD_REQUEST"; }
    if (!req->prompt || !*req->prompt) { *msg = "prompt is required"; return "BAD_REQUEST"; }
    if (!req->output_path || !*req->output_path) { *msg = "outputPath is required"; return "BAD_REQUEST"; }
    if (req->width <= 0 || req->width % 32 != 0) { *msg = "width must be a positive multiple of 32"; return "INVALID_PARAMS"; }
    if (req->height <= 0 || req->height % 32 != 0) { *msg = "height must be a positive multiple of 32"; return "INVALID_PARAMS"; }
    if ((long)req->width * (long)req->height > 768L * 1344L) { *msg = "width*height exceeds the 768*1344 pixel cap"; return "INVALID_PARAMS"; }
    if (req->frames < 1) { *msg = "frames must be >= 1"; return "INVALID_PARAMS"; }
    if (req->steps < 1) { *msg = "steps must be >= 1"; return "INVALID_PARAMS"; }
    /* ── KHUNG VẼ TRONG — SOI GƯƠNG h3.c:495-512, CÙNG THỨ TỰ LUẬT ─────────────────────────
     * VÌ SAO CHÉP LẠI Ở ĐÂY thay vì để engine tự từ chối: `h3_valid_params` chạy SAU KHI ĐÃ
     * NẠP MODEL (vài phút). Một cạnh lệch 16 pixel mà bắt người dùng chờ hết chừng ấy rồi mới
     * báo là một lỗi thiết kế, không phải một lỗi tham số. Bốn luật, không luật nào có dung sai:
     *   ① cùng 0 hoặc cùng khác 0    ② ≥ 32 và bội 32    ③ ≤ khung ra    ④ nhân chéo bằng nhau */
    if ((req->render_width == 0) != (req->render_height == 0)) {
        *msg = "renderWidth and renderHeight must be set together (both zero to disable)";
        return "INVALID_PARAMS";
    }
    if (req->render_width != 0) {
        if (req->render_width < 32 || req->render_height < 32 ||
            req->render_width % 32 != 0 || req->render_height % 32 != 0) {
            *msg = "render canvas sides must be multiples of 32 and at least 32";
            return "INVALID_PARAMS";
        }
        if (req->render_width > req->width || req->render_height > req->height) {
            *msg = "render canvas cannot be larger than the output canvas";
            return "INVALID_PARAMS";
        }
        /* ④ bằng SỐ NGUYÊN, không bằng phép chia — cùng phép engine dùng (h3.c:506-507).
         * long ở đây đủ: cả hai vế ≤ 1344*1344 < 2^31, nhưng ép long cho khỏi phải nghĩ lại. */
        if ((long)req->render_width * (long)req->height !=
            (long)req->render_height * (long)req->width) {
            *msg = "render canvas must have exactly the same aspect ratio as the output canvas";
            return "INVALID_PARAMS";
        }
    }
    /* Trần tham chiếu của ENGINE (SKY_H3_ENGINE_MAX_REFERENCES = 12, h3.c:582), KHÔNG phải
     * SKY_H3_MAX_REFERENCES=16 của mảng tĩnh trong request. Tham chiếu vượt trần lọt cầu thì chết
     * sau khi nạp model — chặn tại đây. Câu báo lỗi trùng nguyên văn câu của engine. */
    if (req->reference_count > SKY_H3_ENGINE_MAX_REFERENCES) {
        *msg = "Ref2VA supports at most " SKY_H3_XSTR(SKY_H3_ENGINE_MAX_REFERENCES) " references";
        return "INVALID_PARAMS";
    }
    /* First/Last (FL2VA) mixed with ordered references (Ref2VA) — the upstream pin does not support it. */
    if ((req->first_frame || req->last_frame) && req->reference_count > 0) {
        *msg = "first/last frame anchors cannot mix with Ref2VA references";
        return "UNSUPPORTED_MODE_COMBINATION";
    }
    return NULL;
}

void sky_h3_fill_params(const sky_h3_request *req, h3_params *params) {
    h3_params mau = H3_PARAMS_DEFAULT;
    *params = mau;
    params->width = req->width;
    params->height = req->height;
    params->frames = req->frames;
    params->steps = req->steps;
    params->seed = req->seed;
    params->output_path = req->output_path;
    params->first_frame = req->first_frame;
    params->last_frame = req->last_frame;
    params->references = req->reference_count > 0 ? req->references : NULL;
    params->reference_count = req->reference_count;
    params->denoise_reuse = req->denoise_reuse;
    params->dit_layers = req->dit_layers;
    params->core_reuse = req->core_reuse;
    params->token_reduction = req->token_reduction;
    params->ssd_streaming = req->ssd_streaming;
    params->preview_denoise = req->preview_denoise;
    /* 0/0 đi thẳng xuống nghĩa là «không đặt» — h3_params_default cũng để 0, nên gán vô hại. */
    params->render_width = req->render_width;
    params->render_height = req->render_height;
}

/* ── BMP 24-bit — xem README «vì sao BMP» ───────────────────────────────────────────────────── */

int sky_h3_write_bmp(const char *path, int width, int height, int stride, const uint8_t *rgb) {
    if (width <= 0 || height <= 0 || !rgb) return -1;
    FILE *f = fopen(path, "wb");
    if (!f) return -1;
    int row = (width * 3 + 3) & ~3; /* mỗi hàng BMP đệm về bội 4 byte */
    uint32_t data = (uint32_t)row * (uint32_t)height;
    uint32_t off = 54;
    uint8_t hdr[54] = {0};
    hdr[0] = 'B'; hdr[1] = 'M';
    uint32_t tong = off + data;
    memcpy(hdr + 2, &tong, 4);
    memcpy(hdr + 10, &off, 4);
    uint32_t bi = 40;
    memcpy(hdr + 14, &bi, 4);
    memcpy(hdr + 18, &width, 4);
    memcpy(hdr + 22, &height, 4);
    hdr[26] = 1;             /* planes */
    hdr[28] = 24;            /* bpp */
    memcpy(hdr + 34, &data, 4);
    if (fwrite(hdr, 1, 54, f) != 54) { fclose(f); return -1; }
    uint8_t *hang = malloc((size_t)row);
    if (!hang) { fclose(f); return -1; }
    memset(hang, 0, (size_t)row);
    /* BMP lưu từ hàng DƯỚI lên, kênh BGR. */
    for (int y = height - 1; y >= 0; y--) {
        const uint8_t *src = rgb + (size_t)y * (size_t)stride;
        for (int x = 0; x < width; x++) {
            hang[x * 3 + 0] = src[x * 3 + 2];
            hang[x * 3 + 1] = src[x * 3 + 1];
            hang[x * 3 + 2] = src[x * 3 + 0];
        }
        if (fwrite(hang, 1, (size_t)row, f) != (size_t)row) { free(hang); fclose(f); return -1; }
    }
    free(hang);
    return fclose(f) == 0 ? 0 : -1;
}
