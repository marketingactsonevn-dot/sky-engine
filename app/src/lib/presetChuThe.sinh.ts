/**
 * PRESET THEO NHÓM CHỦ THỂ — FILE SINH, ĐỪNG SỬA TAY (`TAY-A2`, Codex chốt 26/09 theo quyền Boss giao).
 *
 * Sinh từ `SUBJECT_PRESETS` của `engine/retouch/params.py` — bảng engine là CHỦ (đã quy đổi thang lực
 * wrinkle mới). Đường Auto (`auto.py` → `preset_for`) và chip chủ thể (`lib/types.ts`) đọc cùng bộ số.
 * Sửa bảng engine rồi chạy `engine/.venv/bin/python engine/tests/test_preset_chu_the_mot_nguon.py --ghi`;
 * cổng cùng tên đỏ khi file này lệch bảng engine.
 */

export const SUBJECT_PRESETS_SINH = {
  "female": {
    "blemish": {
      "blemish_amount": 55,
      "reduce_shine": 30,
      "dark_circles": 35,
      "eye_bags": 25
    },
    "wrinkle": {
      "forehead": 1,
      "eye_wrinkles": 5,
      "smile_line_l": 2,
      "smile_line_r": 2
    },
    "skin": {
      "freq_sep": 45,
      "even": 40,
      "sculpt": 25,
      "skin_softening": 20
    },
    "tone": {
      "unify_face": 40,
      "radiance": 15
    }
  },
  "male": {
    "blemish": {
      "blemish_amount": 45,
      "reduce_shine": 35,
      "dark_circles": 25,
      "eye_bags": 20
    },
    "wrinkle": {
      "forehead": 1,
      "eye_wrinkles": 1,
      "smile_line_l": 1,
      "smile_line_r": 1
    },
    "skin": {
      "freq_sep": 28,
      "high_frequency": 20,
      "even": 30,
      "sculpt": 15
    },
    "tone": {
      "unify_face": 30
    }
  },
  "child": {
    "blemish": {
      "blemish_amount": 30,
      "reduce_shine": 20
    },
    "wrinkle": {},
    "skin": {
      "freq_sep": 12,
      "even": 20,
      "sculpt": 0
    },
    "tone": {
      "unify_face": 20,
      "radiance": 10
    }
  },
  "elderly_female": {
    "blemish": {
      "blemish_amount": 40,
      "reduce_shine": 25,
      "dark_circles": 30,
      "eye_bags": 30
    },
    "wrinkle": {
      "forehead": 1,
      "eleven_lines": 14,
      "eye_wrinkles": 10,
      "nasal": 8,
      "smile_line_l": 5,
      "smile_line_r": 5,
      "cheek": 1,
      "marionette": 5,
      "perioral": 5,
      "neck": 11
    },
    "skin": {
      "freq_sep": 40,
      "even": 45,
      "sculpt": 20,
      "skin_softening": 25
    },
    "tone": {
      "unify_face": 45,
      "radiance": 20
    }
  },
  "elderly_male": {
    "blemish": {
      "blemish_amount": 35,
      "reduce_shine": 30,
      "dark_circles": 25,
      "eye_bags": 25
    },
    "wrinkle": {
      "forehead": 1,
      "eleven_lines": 7,
      "eye_wrinkles": 5,
      "nasal": 4,
      "smile_line_l": 2,
      "smile_line_r": 2,
      "cheek": 1,
      "marionette": 2,
      "perioral": 3,
      "neck": 6
    },
    "skin": {
      "freq_sep": 25,
      "high_frequency": 20,
      "even": 35,
      "sculpt": 12
    },
    "tone": {
      "unify_face": 35
    }
  }
};
