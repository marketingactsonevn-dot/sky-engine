/* sky-h3-bridge — a small sidecar between Tauri and h3-metal.
 *
 * WHY IT EXISTS: a crash/OOM of the H3 engine must not take SKY Engine down, and the UI must not
 * depend on upstream CLI wording. The bridge links `libh3.a` at pin
 * 8974cc055ea9c02fcd14cc27dfda3e1027c05153 and speaks JSONL v1 over stdin/stdout (protocol.h);
 * stderr carries only human-readable log.
 *
 * LIFECYCLE INVARIANTS (`WS-MINIMAX.md` §3.2):
 *   · Start-up prints ONLY the `ready` event — NO h3_load_dir, no weight mapping.
 *   · probe loads metadata, then h3_free AT ONCE — no context is kept.
 *   · only generate creates a lasting context; the cache survives between runs in Fast mode.
 *   · release = h3_cache_clear + h3_free, no process restart.
 *   · stdin EOF (Tauri died) = shutdown — never an orphan process.
 *
 * THREADS: the main thread reads stdin; generate runs on ONE separate pthread so cancel/status
 * still get through. Three-tier cancel: the _Atomic flag here is tier 3 — the progress/frame
 * callbacks read it and return non-zero (UPSTREAM SEMANTICS AT THIS PIN: non-zero means CANCEL —
 * see h3.c:h3_progress_emit; the README spells it out because an early design sketch assumed the
 * opposite).
 */
#include <errno.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include <mach/mach.h>

#include "ffmpeg_shim.h"
#include "h3.h"
#include "h3_adapter.h"
#include "protocol.h"

/* ── Trạng thái bridge — một mutex cho ctx/model_root/cache, atomic cho cancel/busy ────────── */
typedef struct {
    pthread_mutex_t khoa;
    h3_ctx *ctx;
    char *model_root;
    int cache_enabled;
    _Atomic int cancel_requested;
    _Atomic int job_running;
    /* «audio VAE đã xong» — cửa thứ hai của mốc `video VAE decode`, xem on_progress. */
    _Atomic int audio_vae_xong;
    pthread_t job_thread;
    int job_thread_valid; /* đã spawn ít nhất một job → join được lúc shutdown */
} sky_h3_state;

static sky_h3_state TRANG_THAI = {
    .khoa = PTHREAD_MUTEX_INITIALIZER,
    .ctx = NULL,
    .model_root = NULL,
    .cache_enabled = 1,
};

/* Device name from device info — only known after one load; "unprobed" before that. */
static char TEN_DEVICE[128] = "unprobed";

/* RAM THẬT tiến trình này đang giữ (mũi H3 28/08 — «vì sao ô H3 Memory vẫn nói 0 GB»).
 *
 * KHÔNG dùng RSS: h3 để gần hết trọng số trong buffer Metal, mà buffer Metal KHÔNG được tính
 * vào resident size. Đo cùng một lượt render: `ps -o rss` nói 5,8 GB trong khi `footprint` nói
 * 32 GB — RSS sai lệch gần sáu lần. `phys_footprint` của TASK_VM_INFO là đúng con số macOS
 * dùng cho «bộ nhớ ứng dụng» (và cũng là con số 26,1 GB trong bản sample Đại ca gửi).
 *
 * Đây là RAM CỦA CẢ TIẾN TRÌNH chứ không riêng trọng số — và đó mới là câu người dùng hỏi:
 * «bấm Release Memory thì được trả lại bao nhiêu». */
static uint64_t ram_dang_giu(void) {
    task_vm_info_data_t tin;
    mach_msg_type_number_t so = TASK_VM_INFO_COUNT;
    if (task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&tin, &so) != KERN_SUCCESS)
        return 0;
    return (uint64_t)tin.phys_footprint;
}

/* ── Job generate (chạy trên luồng riêng) ───────────────────────────────────────────────────── */
typedef struct {
    sky_h3_request req; /* job SỞ HỮU request — free ở cuối luồng */
} sky_h3_job;

/* Callback progress: tầng-3 của cancel + đường phát event. NGỮ NGHĨA UPSTREAM: khác-0 = huỷ. */
static int on_progress(const char *phase, int completed, int total, void *opaque) {
    sky_h3_job *job = opaque;
    if (atomic_load(&TRANG_THAI.cancel_requested)) return 1;
    sky_h3_write_progress(job->req.id, phase, completed, total);
    /* KHOẢNG CÂM CỦA h3 (đo thật 28/08, ca của Đại ca): giải mã video VAE cuối chạy trong
     * `h3_video_vae_decoder_decode` — hàm KHÔNG nhận callback tiến độ nào (h3.c:1618). Đo được
     * 208–215 giây LIỀN KHÔNG MỘT EVENT, trong khi màn hình đứng nguyên ở nhãn cũ 100%. Đại ca
     * đọc đúng như nó hiện: «đổi sang Audio VAE, chạy thêm ~10%, rồi chết».
     *
     * Bridge đặt MỐC cho đoạn ấy: `total = 0` nghĩa là «đang chạy, KHÔNG đo được» — thà một
     * thanh bất định còn hơn một phần trăm bịa.
     *
     * HAI CỬA VÀO đoạn câm, vì h3 rẽ nhánh theo `preview_denoise` (h3.c:1594-1620):
     *   · có xem-trước: decoder đã nạp từ trước → câm bắt đầu ngay sau «audio VAE 7/7»;
     *   · không xem-trước (mặc định mới): h3 nạp decoder tại chỗ, phát «video VAE load» 0…36,
     *     rồi mới câm. Đặt mốc sau audio VAE thôi là bị chính «video VAE load» ghi đè, và nhãn
     *     đứng ở «video VAE load» suốt 3 phút rưỡi (đo thật ở lượt nghiệm thu).
     * Nên: đánh dấu audio VAE đã xong, rồi đặt mốc ở CẢ HAI cửa.
     *
     * KHÔNG phải phỏng đoán: thứ tự nằm nguyên văn trong h3.c của ĐÚNG pin đang link
     * (gate check:minimax:engine-pin giữ pin ấy). */
    if (total > 0 && completed == total) {
        if (strcmp(phase, "audio VAE") == 0) {
            atomic_store(&TRANG_THAI.audio_vae_xong, 1);
            sky_h3_write_progress(job->req.id, "video VAE decode", 0, 0);
        } else if (strcmp(phase, "video VAE load") == 0 &&
                   atomic_load(&TRANG_THAI.audio_vae_xong)) {
            sky_h3_write_progress(job->req.id, "video VAE decode", 0, 0);
        }
    }
    return 0;
}

/* Callback frame: chỉ frame preview giữa-denoise (denoise_step >= 0) mới thành file BMP +
 * event; frame decode cuối (denoise_step < 0) đã có FFmpeg của h3 lo ghi MP4. */
static int on_frame(const h3_frame *frame, void *opaque) {
    sky_h3_job *job = opaque;
    if (atomic_load(&TRANG_THAI.cancel_requested)) return 1;
    if (frame->denoise_step < 0) {
        /* Khung CUỐI (denoise_step < 0): h3 giao từng frame đã decode trước khi gọi FFmpeg
         * (h3.c:1655). Trước bản này bridge im lặng nuốt hết — tức thêm một đoạn câm nữa ở
         * cuối vòng đời. Nó là tiến độ THẬT, đếm được, nên phát ra. */
        sky_h3_write_progress(job->req.id, "deliver frames", frame->frame_index + 1, frame->frame_count);
        return 0;
    }
    if (!job->req.preview_dir) return 0;
    char path[1024];
    snprintf(path, sizeof(path), "%s/step-%04d.bmp", job->req.preview_dir, frame->denoise_step);
    if (sky_h3_write_bmp(path, frame->width, frame->height, frame->stride, frame->rgb) == 0) {
        sky_h3_write_preview(job->req.id, path, frame->denoise_step, frame->denoise_steps);
    } else {
        /* Preview hỏng không được giết lượt render — chỉ ghi stderr rồi đi tiếp. */
        fprintf(stderr, "sky-h3-bridge: khong ghi duoc preview %s (errno=%d)\n", path, errno);
    }
    return 0;
}

/* Delete partial output — the bridge cleans up itself when a job ends WITHOUT success. */
static void xoa_output_do(const char *path) {
    if (path && *path && unlink(path) == 0) {
        fprintf(stderr, "sky-h3-bridge: da xoa output do dang %s\n", path);
    }
}

static void *than_job(void *opaque) {
    sky_h3_job *job = opaque;
    sky_h3_request *req = &job->req;

    /* 1 · Bảo đảm context — đổi model root là context cũ vô nghĩa, free rồi load lại. */
    pthread_mutex_lock(&TRANG_THAI.khoa);
    if (TRANG_THAI.ctx && (!TRANG_THAI.model_root || strcmp(TRANG_THAI.model_root, req->model_root) != 0)) {
        h3_free(TRANG_THAI.ctx);
        TRANG_THAI.ctx = NULL;
        free(TRANG_THAI.model_root);
        TRANG_THAI.model_root = NULL;
    }
    if (!TRANG_THAI.ctx) {
        /* «prepare» 0/1 để UI có chữ ngay trong lúc h3_load_dir đọc metadata (giây đầu câm
         * là người dùng tưởng treo). Load chỉ map metadata/device — weights vẫn chưa (h3.h). */
        sky_h3_write_progress(req->id, "prepare", 0, 1);
        TRANG_THAI.ctx = h3_load_dir(req->model_root);
        if (!TRANG_THAI.ctx) {
            pthread_mutex_unlock(&TRANG_THAI.khoa);
            sky_h3_write_error(req->id, "MODEL_LAYOUT_INVALID",
                               "h3_load_dir failed - the model folder is missing or broken");
            goto het;
        }
        TRANG_THAI.model_root = strdup(req->model_root);
        const h3_device_info *dev = h3_device(TRANG_THAI.ctx);
        if (dev) snprintf(TEN_DEVICE, sizeof(TEN_DEVICE), "%s", dev->name);
        sky_h3_write_progress(req->id, "prepare", 1, 1);
    }
    /* Cache follows the memory mode: Fast turns it on so the next run skips prepare; Low turns it off. */
    TRANG_THAI.cache_enabled = req->cache != 0;
    h3_cache_set_enabled(TRANG_THAI.ctx, TRANG_THAI.cache_enabled);
    h3_ctx *ctx = TRANG_THAI.ctx;
    pthread_mutex_unlock(&TRANG_THAI.khoa);

    /* 2 · The request's own preview area — Rust assigns the path, the bridge only mkdirs it. */
    if (req->preview_dir && req->preview_denoise) {
        if (mkdir(req->preview_dir, 0700) != 0 && errno != EEXIST) {
            fprintf(stderr, "sky-h3-bridge: khong tao duoc preview dir %s\n", req->preview_dir);
            free(req->preview_dir);
            req->preview_dir = NULL;
        }
    }

    /* 3 · Generate — blocking, callback là đường sống duy nhất ra ngoài. */
    h3_params params;
    sky_h3_fill_params(req, &params);
    params.on_progress = on_progress;
    params.on_frame = on_frame;
    params.callback_opaque = job;

    h3_result *kq = h3_generate(ctx, req->prompt, &params);

    if (kq) {
        sky_h3_write_done(req->id, req->output_path, kq->width, kq->height, kq->frames,
                          kq->fps, kq->seed);
        h3_result_free(kq);
    } else if (atomic_load(&TRANG_THAI.cancel_requested)) {
        xoa_output_do(req->output_path);
        sky_h3_write_cancelled(req->id);
    } else {
        xoa_output_do(req->output_path);
        const char *ly_do = h3_last_error(ctx);
        sky_h3_write_error(req->id, "H3_GENERATE_FAILED",
                           ly_do && *ly_do ? ly_do : "h3_generate failed without a message");
    }

het:
    atomic_store(&TRANG_THAI.job_running, 0);
    sky_h3_request_free(&job->req);
    free(job);
    return NULL;
}

/* ── Xử lý từng lệnh (main thread) ──────────────────────────────────────────────────────────── */

static const char *id_hoac_rong(const sky_h3_request *req) {
    return req->id ? req->id : "";
}

static void lam_probe(sky_h3_request *req) {
    if (atomic_load(&TRANG_THAI.job_running)) {
        sky_h3_write_error(id_hoac_rong(req), "BUSY", "a generation is running");
        return;
    }
    if (!req->model_root || !*req->model_root) {
        sky_h3_write_error(id_hoac_rong(req), "BAD_REQUEST", "probe needs modelRoot");
        return;
    }
    h3_ctx *ctx = h3_load_dir(req->model_root);
    if (!ctx) {
        sky_h3_write_error(id_hoac_rong(req), "MODEL_LAYOUT_INVALID",
                           "h3_load_dir failed - the model folder is missing or broken");
        return;
    }
    const h3_device_info *dev = h3_device(ctx);
    const h3_model_info *model = h3_model(ctx);
    if (dev) snprintf(TEN_DEVICE, sizeof(TEN_DEVICE), "%s", dev->name);
    uint64_t bytes = 0;
    if (model) {
        bytes = model->text_encoder.bytes + model->fl2va_transformer.bytes +
                model->ref2va_transformer.bytes + model->video_vae.bytes + model->audio_vae.bytes;
    }
    /* Probe keeps NO context — status says loaded:false outright. */
    h3_free(ctx);
    sky_h3_write_status(id_hoac_rong(req), 0, 0, TRANG_THAI.cache_enabled, TEN_DEVICE, bytes);
}

static void lam_load(sky_h3_request *req) {
    if (atomic_load(&TRANG_THAI.job_running)) {
        sky_h3_write_error(id_hoac_rong(req), "BUSY", "a generation is running");
        return;
    }
    if (!req->model_root || !*req->model_root) {
        sky_h3_write_error(id_hoac_rong(req), "BAD_REQUEST", "load needs modelRoot");
        return;
    }
    pthread_mutex_lock(&TRANG_THAI.khoa);
    if (TRANG_THAI.ctx) {
        h3_free(TRANG_THAI.ctx);
        TRANG_THAI.ctx = NULL;
        free(TRANG_THAI.model_root);
        TRANG_THAI.model_root = NULL;
    }
    TRANG_THAI.ctx = h3_load_dir(req->model_root);
    if (!TRANG_THAI.ctx) {
        pthread_mutex_unlock(&TRANG_THAI.khoa);
        sky_h3_write_error(id_hoac_rong(req), "MODEL_LAYOUT_INVALID",
                           "h3_load_dir failed - the model folder is missing or broken");
        return;
    }
    TRANG_THAI.model_root = strdup(req->model_root);
    TRANG_THAI.cache_enabled = req->cache != 0; /* load không nói gì (cache=-1) thì bật */
    h3_cache_set_enabled(TRANG_THAI.ctx, TRANG_THAI.cache_enabled);
    const h3_device_info *dev = h3_device(TRANG_THAI.ctx);
    if (dev) snprintf(TEN_DEVICE, sizeof(TEN_DEVICE), "%s", dev->name);
    pthread_mutex_unlock(&TRANG_THAI.khoa);
    sky_h3_write_status(id_hoac_rong(req), 1, 0, TRANG_THAI.cache_enabled, TEN_DEVICE, ram_dang_giu());
}

static void lam_generate(sky_h3_request *req, int *da_chuyen) {
    if (atomic_load(&TRANG_THAI.job_running)) {
        sky_h3_write_error(id_hoac_rong(req), "BUSY", "a generation is already running");
        return;
    }
    const char *msg = NULL;
    const char *ma = sky_h3_validate_generate(req, &msg);
    if (ma) {
        sky_h3_write_error(id_hoac_rong(req), ma, msg);
        return;
    }
    if (!req->id) req->id = strdup("");

    sky_h3_job *job = malloc(sizeof(*job));
    if (!job) {
        sky_h3_write_error(id_hoac_rong(req), "H3_GENERATE_FAILED", "out of memory");
        return;
    }
    job->req = *req; /* job nhận quyền sở hữu mọi con trỏ trong req */
    *da_chuyen = 1;

    atomic_store(&TRANG_THAI.cancel_requested, 0);
    atomic_store(&TRANG_THAI.audio_vae_xong, 0); /* mỗi lượt một vòng đời — không nhớ lượt trước */
    atomic_store(&TRANG_THAI.job_running, 1);
    /* Job trước (nếu có) đã kết thúc — join để không rò tài nguyên luồng. */
    if (TRANG_THAI.job_thread_valid) pthread_join(TRANG_THAI.job_thread, NULL);
    if (pthread_create(&TRANG_THAI.job_thread, NULL, than_job, job) != 0) {
        atomic_store(&TRANG_THAI.job_running, 0);
        sky_h3_write_error(job->req.id ? job->req.id : "", "H3_GENERATE_FAILED",
                           "could not start the generation thread");
        sky_h3_request_free(&job->req);
        free(job);
        TRANG_THAI.job_thread_valid = 0;
        return;
    }
    TRANG_THAI.job_thread_valid = 1;
}

static void lam_cancel(sky_h3_request *req) {
    if (!atomic_load(&TRANG_THAI.job_running)) {
        sky_h3_write_error(id_hoac_rong(req), "NO_ACTIVE_JOB", "nothing is generating");
        return;
    }
    /* Only raise the flag — the job thread emits `cancelled` when h3 really stops («cancelling»
     * and «cancelled» are two real moments; never claim the second early). */
    atomic_store(&TRANG_THAI.cancel_requested, 1);
}

static void lam_release(sky_h3_request *req) {
    if (atomic_load(&TRANG_THAI.job_running)) {
        sky_h3_write_error(id_hoac_rong(req), "BUSY", "stop the running generation first");
        return;
    }
    pthread_mutex_lock(&TRANG_THAI.khoa);
    if (TRANG_THAI.ctx) {
        h3_cache_clear(TRANG_THAI.ctx);
        h3_free(TRANG_THAI.ctx);
        TRANG_THAI.ctx = NULL;
        free(TRANG_THAI.model_root);
        TRANG_THAI.model_root = NULL;
    }
    pthread_mutex_unlock(&TRANG_THAI.khoa);
    /* Idempotent: release khi chưa load vẫn trả loaded:false — «đã ở trạng thái em muốn».
     * Con số đi kèm là RAM CÒN LẠI sau khi buông — để UI khoe đúng phần đã trả, không phải 0 giả. */
    sky_h3_write_status(id_hoac_rong(req), 0, 0, TRANG_THAI.cache_enabled, TEN_DEVICE,
                        ram_dang_giu());
}

static void lam_status(sky_h3_request *req) {
    pthread_mutex_lock(&TRANG_THAI.khoa);
    int loaded = TRANG_THAI.ctx != NULL;
    int cache = TRANG_THAI.cache_enabled;
    pthread_mutex_unlock(&TRANG_THAI.khoa);
    sky_h3_write_status(id_hoac_rong(req), loaded, atomic_load(&TRANG_THAI.job_running), cache,
                        TEN_DEVICE, ram_dang_giu());
}

/* Shutdown chung cho lệnh `shutdown` lẫn EOF stdin: huỷ job sống, join, free, exit 0. */
static void thoat_sach(void) {
    if (atomic_load(&TRANG_THAI.job_running)) {
        atomic_store(&TRANG_THAI.cancel_requested, 1);
        fprintf(stderr, "sky-h3-bridge: shutdown giua generate - dang cho h3 dung...\n");
    }
    if (TRANG_THAI.job_thread_valid) pthread_join(TRANG_THAI.job_thread, NULL);
    pthread_mutex_lock(&TRANG_THAI.khoa);
    if (TRANG_THAI.ctx) {
        h3_free(TRANG_THAI.ctx);
        TRANG_THAI.ctx = NULL;
    }
    pthread_mutex_unlock(&TRANG_THAI.khoa);
}

int main(int argc, char **argv) {
    /* CỬA THỨ HAI CỦA BINARY NÀY — «ffmpeg» của h3 (xem ffmpeg_shim.h cho toàn bộ bằng chứng).
     * Đứng TRƯỚC mọi thứ: ở cửa này không có giao thức JSONL, không có stdout của bridge, chỉ
     * có execv. Bridge thật luôn được Rust chạy KHÔNG tham số nên hai cửa không đụng nhau. */
    if (sky_h3_ffmpeg_shim_can_chay(argc, argv)) return sky_h3_ffmpeg_shim_chay(argc, argv);
    (void)argc;
    (void)argv;

    /* stdout là DÂY GIAO THỨC — không buffer theo block kẻo event nằm kẹt khi pipe. */
    setvbuf(stdout, NULL, _IOLBF, 0);

    /* Start-up: exactly ONE ready event, device "unprobed" because NOTHING is loaded yet. */
    if (sky_h3_write_ready(H3_VERSION, TEN_DEVICE) != 0) return 1;

    char *line = malloc(SKY_H3_MAX_LINE);
    if (!line) return 1;

    while (fgets(line, SKY_H3_MAX_LINE, stdin)) {
        size_t n = strlen(line);
        while (n > 0 && (line[n - 1] == '\n' || line[n - 1] == '\r')) line[--n] = '\0';
        if (n == 0) continue;

        sky_h3_request req;
        const char *loi_ma = NULL, *loi_msg = NULL;
        if (sky_h3_request_parse(line, n, &req, &loi_ma, &loi_msg) != 0) {
            sky_h3_write_error(req.id ? req.id : "", loi_ma, loi_msg);
            sky_h3_request_free(&req);
            continue;
        }

        int da_chuyen = 0; /* generate chuyển quyền sở hữu req sang luồng job */
        switch (req.cmd) {
        case SKY_H3_CMD_PROBE: lam_probe(&req); break;
        case SKY_H3_CMD_LOAD: lam_load(&req); break;
        case SKY_H3_CMD_GENERATE: lam_generate(&req, &da_chuyen); break;
        case SKY_H3_CMD_CANCEL: lam_cancel(&req); break;
        case SKY_H3_CMD_RELEASE: lam_release(&req); break;
        case SKY_H3_CMD_STATUS: lam_status(&req); break;
        case SKY_H3_CMD_SHUTDOWN:
            sky_h3_request_free(&req);
            thoat_sach();
            free(line);
            return 0;
        case SKY_H3_CMD_INVALID: break; /* parse đã chặn */
        }
        if (!da_chuyen) sky_h3_request_free(&req);
    }

    /* EOF: bên kia dây đã chết — dừng tử tế y như shutdown (không tiến trình mồ côi, §8.6). */
    fprintf(stderr, "sky-h3-bridge: stdin dong - thoat theo Tauri\n");
    thoat_sach();
    free(line);
    return 0;
}
