/* JSONL v1 protocol of sky-h3-bridge — constants + event writers.
 *
 * stdout CONTRACT: EVERY event is EXACTLY ONE UTF-8 JSON object on ONE line, flushed at once —
 * no log line may leak into stdout (human-readable log goes to stderr). The other end of the wire
 * is `src-tauri/src/minimax/protocol.rs` (serde) and the gate `scripts/minimax/check-protocol.mjs`:
 * the three must match command/event/field names LETTER FOR LETTER — change one letter here and
 * change all three.
 */
#ifndef SKY_H3_PROTOCOL_H
#define SKY_H3_PROTOCOL_H

#include <stddef.h>
#include <stdint.h>

/* Phiên bản giao thức — request `v` khác số này bị từ chối BAD_REQUEST. */
#define SKY_H3_PROTOCOL_VERSION 1
/* Trần một dòng request (1 MiB): prompt + đường dẫn + params không bao giờ tới gần mức này;
 * một dòng dài hơn là caller hỏng, cắt sớm hơn là để lỗi lộ ra thay vì nuốt nửa dòng. */
#define SKY_H3_MAX_LINE (1024 * 1024)

/* The seven commands — order carries no meaning; INVALID is the net for unknown strings. */
typedef enum {
    SKY_H3_CMD_PROBE,
    SKY_H3_CMD_LOAD,
    SKY_H3_CMD_GENERATE,
    SKY_H3_CMD_CANCEL,
    SKY_H3_CMD_RELEASE,
    SKY_H3_CMD_STATUS,
    SKY_H3_CMD_SHUTDOWN,
    SKY_H3_CMD_INVALID
} sky_h3_command_kind;

/* Chuỗi lệnh (đúng chữ trên dây) → enum. `len` vì chuỗi đến từ token jsmn, không NUL-terminate. */
sky_h3_command_kind sky_h3_command_from(const char *s, size_t len);

/* ── Writer sự kiện — mỗi hàm ghi ĐÚNG MỘT dòng JSON + '\n' rồi fflush(stdout) ──────────────
 * An toàn đa luồng: luồng job (generate) và luồng chính (status/error) cùng ghi — mọi writer
 * dựng trọn dòng vào buffer rồi fwrite MỘT phát dưới mutex nội bộ, không bao giờ xen kẽ nửa
 * dòng. Trả 0 nếu ghi được, -1 nếu stdout hỏng (Tauri chết — bridge nên thoát). */

int sky_h3_write_ready(const char *h3_version, const char *device);
int sky_h3_write_status(const char *request_id, int loaded, int busy, int cache_enabled,
                        const char *device, uint64_t model_bytes);
int sky_h3_write_progress(const char *request_id, const char *phase, int completed, int total);
int sky_h3_write_preview(const char *request_id, const char *path, int step, int steps);
int sky_h3_write_done(const char *request_id, const char *output_path,
                      int width, int height, int frames, int fps, uint64_t seed);
int sky_h3_write_cancelled(const char *request_id);
int sky_h3_write_error(const char *request_id, const char *code, const char *message);

#endif /* SKY_H3_PROTOCOL_H */
