/* Xem ffmpeg_shim.h cho bằng chứng + lý do tồn tại. File này chỉ có phép, không có chính sách:
 * «ffmpeg thật có libx264 hay không» do Rust đo một lần và nói qua SKY_H3_FFMPEG_X264. */
#include "ffmpeg_shim.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int sky_h3_ffmpeg_shim_can_chay(int argc, char **argv) {
    (void)argv;
    const char *that = getenv(SKY_H3_ENV_FFMPEG_REAL);
    return argc > 1 && that && *that;
}

int sky_h3_ffmpeg_viet_lai(int argc, char **argv, char **ra, int *ra_len) {
    int n = 0, doi = 0;
    for (int i = 0; i < argc; i++) {
        const char *tok = argv[i];
        /* -c:v libx264 → encoder có thật. CHỈ nhánh video: `-c:a aac` không bao giờ khớp. */
        if (i + 1 < argc && strcmp(tok, "-c:v") == 0 && strcmp(argv[i + 1], "libx264") == 0) {
            ra[n++] = (char *)"-c:v";
            ra[n++] = (char *)SKY_H3_VENC_THAY_THE;
            i++;
            doi++;
            continue;
        }
        /* -preset là cờ RIÊNG của x264/x265. ffmpeg không có encoder ấy sẽ chết ngay lúc đọc
         * argv với «Unrecognized option 'preset'» — đúng dòng stderr đã bắt được. Bỏ hẳn. */
        if (i + 1 < argc && strcmp(tok, "-preset") == 0) {
            i++;
            doi++;
            continue;
        }
        /* -crf cũng của x264; videotoolbox nói thang khác. Đổi cờ chứ không bỏ — bỏ là để
         * bitrate mặc định quyết chất lượng, tức mỗi bản ffmpeg cho một chất lượng khác nhau. */
        if (i + 1 < argc && strcmp(tok, "-crf") == 0) {
            ra[n++] = (char *)"-q:v";
            ra[n++] = (char *)SKY_H3_VQ_THAY_THE;
            i++;
            doi++;
            continue;
        }
        ra[n++] = argv[i];
    }
    ra[n] = NULL;
    if (ra_len) *ra_len = n;
    return doi;
}

int sky_h3_ffmpeg_shim_chay(int argc, char **argv) {
    const char *that = getenv(SKY_H3_ENV_FFMPEG_REAL);
    if (!that || !*that) return 127;
    const char *co_x264 = getenv(SKY_H3_ENV_FFMPEG_X264);
    int giu_nguyen = co_x264 && strcmp(co_x264, "1") == 0;

    char **moi = argv;
    char **cap = NULL;
    if (!giu_nguyen) {
        /* +2: viết lại KHÔNG BAO GIỜ dài hơn bản gốc (mỗi luật đổi 2 token thành ≤ 2), cộng NULL. */
        cap = calloc((size_t)argc + 2, sizeof(*cap));
        if (!cap) return 127;
        int len = 0;
        int doi = sky_h3_ffmpeg_viet_lai(argc, argv, cap, &len);
        if (doi > 0)
            fprintf(stderr,
                    "sky-h3-bridge: ffmpeg dong goi khong co libx264 - doi %d cho sang %s\n",
                    doi, SKY_H3_VENC_THAY_THE);
        moi = cap;
    }
    execv(that, moi);
    /* execv chỉ trả về khi HỎNG — nói rõ đường nào hỏng, đừng để h3 chỉ thấy «Broken pipe». */
    fprintf(stderr, "sky-h3-bridge: khong chay duoc ffmpeg that '%s'\n", that);
    free(cap);
    return 127;
}
