/* Adapter between JSONL requests and h3-metal.
 *
 * Split from main.c so that: (1) parse/validate is PURE code, testable without Metal;
 * (2) main.c holds only lifecycle/threads and reads in one breath.
 */
#ifndef SKY_H3_ADAPTER_H
#define SKY_H3_ADAPTER_H

#include <stddef.h>
#include <stdint.h>

#include "h3.h"
#include "protocol.h"

/* Trần tham chiếu một request — thừa cho V1 (UI cho phép vài tấm), chặn JSON bịa 10k phần tử. */
#define SKY_H3_MAX_REFERENCES 16

/* Trần tham chiếu của ENGINE (`h3.c:582` ở pin ghim: `reference_count > 12`) — KHÁC hằng trên:
 * 16 là cỡ MẢNG TĨNH của request (hạ xuống là đổi khuôn bộ nhớ), 12 là số engine nhận. Nguồn sự
 * thật phía app: `src/minimax/core/capabilities.ts` (`maxReferences`); gate `check:minimax:nangluc`
 * giữ bảng ấy · hằng này · dòng mã engine cùng một số (HM-KT-14). C không import được TS, nên đổi
 * model thì sửa tay dòng này — gate chỉ đúng chỗ. */
#define SKY_H3_ENGINE_MAX_REFERENCES 12
_Static_assert(SKY_H3_ENGINE_MAX_REFERENCES <= SKY_H3_MAX_REFERENCES,
               "mang tham chieu cua request phai chua du tran engine");

/* Chữ số của một hằng, cho câu báo lỗi tĩnh không phải chép số lần hai. */
#define SKY_H3_STR_(x) #x
#define SKY_H3_XSTR(x) SKY_H3_STR_(x)

/* Request đã parse — mọi con trỏ char* do parser cấp phát, giải phóng bằng sky_h3_request_free. */
typedef struct {
    char *id;
    sky_h3_command_kind cmd;
    char *model_root;
    char *prompt;
    char *output_path;
    /* Thư mục preview do Rust cấp (Rust là chủ dọn dẹp + allowlist path); NULL = không preview. */
    char *preview_dir;
    /* -1 = not sent (cache on by default); 0/1 follow the Fast/Low memory mode. */
    int cache;

    /* params — mặc định đúng H3_PARAMS_DEFAULT, request chỉ đè field nó gửi. */
    int width, height, frames, steps;
    uint64_t seed;
    char *first_frame, *last_frame;
    h3_reference references[SKY_H3_MAX_REFERENCES];
    size_t reference_count;
    int denoise_reuse, dit_layers, core_reuse;
    int token_reduction, ssd_streaming, preview_denoise;
    /* KHUNG VẼ TRONG (h3.h:101-102). 0/0 = KHÔNG ĐẶT ⇒ engine chạy đúng khung ra, hành vi y hệt
     * bản chưa có hai trường này. Hai trường phải cùng 0 hoặc cùng khác 0 (h3.c:495-498). */
    int render_width, render_height;
} sky_h3_request;

/* Parse MỘT dòng JSON. Trả 0 + đổ vào *req; khác 0 là hỏng khuôn (v sai/cmd lạ/JSON gãy) và
 * loi_ma/loi_msg trỏ chuỗi tĩnh mô tả — caller phát error BAD_REQUEST rồi bỏ dòng.
 * `id` luôn được cố gắng rút ra kể cả khi request hỏng, để error event còn địa chỉ. */
int sky_h3_request_parse(const char *line, size_t len, sky_h3_request *req,
                         const char **loi_ma, const char **loi_msg);

void sky_h3_request_free(sky_h3_request *req);

/* Check generate params BEFORE touching the engine. Returns NULL when valid, otherwise a static
 * code/description pair (INVALID_PARAMS / UNSUPPORTED_MODE_COMBINATION). */
const char *sky_h3_validate_generate(const sky_h3_request *req, const char **msg);

/* Đổ request vào h3_params (KHÔNG gán callback — main.c gánh phần luồng). */
void sky_h3_fill_params(const sky_h3_request *req, h3_params *params);

/* Ghi một khung RGB thành BMP 24-bit (xem README «vì sao BMP chứ không PPM»). 0 = ok. */
int sky_h3_write_bmp(const char *path, int width, int height, int stride, const uint8_t *rgb);

#endif /* SKY_H3_ADAPTER_H */
