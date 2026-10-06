#!/usr/bin/env node
/**
 * GATE «PYTEST GOM NHẦM HÀM TIỆN ÍCH» — `npm run check:pytest-gom`.
 *
 * WHY THIS GATE EXISTS. Several files in `engine/tests/` share one pattern: a decorator that
 * REGISTERS a bare name `test` (`def test(group)` → `TESTS.append(...)`) to declare cases for a
 * standalone `main()`. Pytest sees a module-level `test`, treats it as a test, asks for fixtures
 * named after its parameters and fails at setup with «fixture 'group' not found». No other check
 * notices: engine gates (`check:autocrop` … `check:cheo-cay`) run `python test_x.py` directly,
 * `engine/tests/run_all.py` does not need pytest, and the only npm script that calls pytest is
 * `check:baomat`, which targets `test_cors_policy.py` alone. The pattern spreads to new files,
 * so this gate guards existing files and future ones.
 *
 * HAI TẦNG, TẦNG NÀO ĐỎ CŨNG ĐỎ:
 *
 *   A. TĨNH — quét mọi `engine/tests/test_*.py`: file nào có `def test(` ở mức module mà trong
 *      15 dòng kế tiếp không có `test.__test__ = False` là đỏ. Tầng này bắt FILE MỚI ngay lúc
 *      viết, không phải đợi ai đó tình cờ gõ pytest. Đây là tầng ngăn bệnh lan tiếp (3 → 5 rồi).
 *
 *   B. CHẠY THẬT — `pytest tests --collect-only -q` trong `engine/`. Ba điều kiện đỏ: có node id
 *      tận cùng `::test` (hàm tiện ích bị gom); mã thoát ≠ 0 hoặc dòng tổng khai «N errors»; số
 *      phép gom được tụt dưới sàn.
 *
 * ⚠️ BẪY ĐÃ ĐO, ĐỪNG VIẾT LẠI CỔNG THEO MÃ THOÁT. `--collect-only` KHÔNG hề đỏ vì ca này:
 * pytest gom `::test` như một phép bình thường và chỉ nổ ở lúc setup, nên hôm 08/09 cây mã hỏng
 * nguyên vẹn vẫn cho mã thoát 0. Cổng nào trông vào mã thoát sẽ XANH đúng trên cái lỗi nó sinh
 * ra để bắt. Phải bắt bằng regex node id `/::test$/`.
 *
 * ⚠️ BẪY THỨ HAI — CHỮ «error» THÔ. Trong cây này có một phép tên
 * `test_roi_brush.py::test_r1_ghi_vao_mang_memo_nem_valueerror`; grep chữ «error» thô là đỏ giả
 * mỗi lượt. Chỉ đọc dòng TỔNG bằng `/(\d+) errors?\b/`.
 *
 * ⚠️ SÀN CHỈ ĐƯỢC TĂNG. `SAN_PHEP` là cận dưới số phép gom được — nó bắt cái vỡ IM LẶNG ngược
 * lại: một file test biến mất, một module hỏng import làm cả file rụng khỏi lượt gom. Ai «sửa
 * cho xanh» bằng cách hạ số này là đã tháo đúng nửa giá trị của gate.
 *
 * Máy không có `engine/.venv/bin/python` hay pytest → ĐỎ RÕ LỜI, tuyệt đối không exit 0 im
 * lặng. Gate tự miễn cho mình là gate không tồn tại (cùng lẽ với check:dondep khi thiếu cargo).
 *
 * HAI TẦNG THÊM 19/09 — bẫy §C-24 («file pytest thiếu khối chạy ⇒ run_all xanh với 0 assert») đã TÁI PHẠM
 * dù luật có từ 23/08: đo 19/09 ra 16 file / 142 case xanh giả + 3 file hỏng nhập khi gọi thẳng. Luật trên
 * giấy không có cổng nào soi, nên nó tái phạm. Nay có:
 *
 *   C. TĨNH, dùng lại lượt gom của tầng B (không tốn thêm) —
 *      C1: file pytest gom được ≥ 1 case mà KHÔNG có khối `if __name__ == "__main__"` là đỏ;
 *      C2: file nhập gói của engine ở cấp module (`retouch`, `server`, `tools`, `bench`, `bootstrap`) mà
 *          KHÔNG nạp `sys.path` TRƯỚC câu nhập ấy là đỏ — `python tests/<file>` chỉ nạp `tests/`, nên file
 *          ấy chết `ModuleNotFoundError` khi gọi thẳng (pytest thì không thấy vì nó tự nạp rootdir).
 *      Positive control (run when C2 was built): three files with this fault were each caught at the import line.
 *
 *   D. ĐỐI CHỨNG KÍN CHO CHÍNH TRÌNH CHẠY — chép ĐÚNG hai file `run_all.py` + `_chay_mot.py` vào một thư
 *      mục tạm cùng các file giả rồi chạy thật, đòi đúng từng phán quyết. Bản sáng 19/09 («dấu vết hàm» +
 *      «cửa pytest» suy từ AST) qua năm đối chứng đầu nhưng review Codex cùng ngày tìm thêm bốn xanh giả:
 *      tham số hoá (main gọi một tham số), assert của hàm bọc, hai lớp trùng tên phương thức, và mã thoát
 *      của lượt gom bị bỏ. Nay có đủ: 13 file giả (9 phải HỎNG, 2 kiểu cũ phải chạy thật, 1 bỏ-qua-hết
 *      phải HỎNG) + đếm lần chạy (bộ «đắt» sau cửa `assert main() == 0` đúng 1 lần — không chạy hai lần;
 *      kiểm kiểu cũ đúng 1 lần — vẫn được chạy) + một lượt conftest nổ phải thoát ≠ 0 không in ĐẠT.
 *      Positive control (run when D was built): an older `run_all.py` without these verdicts turns this layer red.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = resolve(APP, '..', 'engine');
const TESTS = join(ENGINE, 'tests');
const PY = join(ENGINE, '.venv', 'bin', 'python');

// Đo 08/09: trước khi vá, pytest gom 922 — trong đó 5 nút GIẢ (`::test`), tức 917 phép thật.
// Đặt sàn ở 917 chứ không ở con số đọc được lúc dựng gate (921, vì mũi khác cùng đêm vừa thêm
// 4 phép vào test_cors_policy.py): sàn phải là con số mũi này TỰ chứng minh được, để nếu mũi kia
// bị trả lại thì gate không đỏ oan. Sàn thấp hơn thực tế chỉ làm gate nhạy kém đi 4 phép; sàn
// cao hơn thực tế làm gate đỏ vì lý do sai — mà một gate đỏ oan là gate sắp bị nới ngưỡng.
// CHỈ ĐƯỢC TĂNG — xem cảnh báo «SÀN CHỈ ĐƯỢC TĂNG» ở đầu file.
const SAN_PHEP = 917;

// Khoảng cách tối đa từ `def test(` tới lá chắn: đủ cho thân decorator hai tầng + chú thích.
const TAM_LA_CHAN = 15;

let hong = 0;
const loi = (m) => {
  hong += 1;
  console.error(`  ✗ ${m}`);
};

/* ── TẦNG A · TĨNH — bắt file mới trước cả khi pytest chạy ──────────────────────────────── */

if (!existsSync(TESTS)) {
  loi(`không thấy ${TESTS} — engine/tests biến mất thì gate này vô nghĩa, dừng ở đây`);
  process.exit(1);
}

const files = readdirSync(TESTS)
  .filter((f) => f.startsWith('test_') && f.endsWith('.py'))
  .sort();

let soLaChan = 0;
for (const f of files) {
  const dong = readFileSync(join(TESTS, f), 'utf8').split('\n');
  for (let i = 0; i < dong.length; i += 1) {
    if (!/^def test\s*\(/.test(dong[i])) continue;
    const quanh = dong.slice(i, i + TAM_LA_CHAN + 1);
    if (quanh.some((l) => /^test\.__test__\s*=\s*False\b/.test(l))) soLaChan += 1;
    else loi(`engine/tests/${f}:${i + 1} — \`def test(\` không có lá chắn \`test.__test__ = False\` trong ${TAM_LA_CHAN} dòng sau`);
  }
}

/* ── TẦNG B · CHẠY THẬT ────────────────────────────────────────────────────────────────── */

let soPhep = 0;
if (!existsSync(PY)) {
  loi(`không có ${PY} — dựng venv engine rồi chạy lại; gate pytest không được tự miễn`);
} else {
  const r = spawnSync(PY, ['-m', 'pytest', 'tests', '--collect-only', '-q'], {
    cwd: ENGINE,
    encoding: 'utf8',
    timeout: 5 * 60 * 1000,
  });
  const out = r.stdout ?? '';
  const err = r.stderr ?? '';

  if (r.error) {
    loi(`không chạy được pytest (${r.error.message})`);
  } else {
    // B1 — nút giả: hàm tiện ích tên trần bị gom thành phép thử.
    const nutGia = out.split('\n').filter((l) => /::test$/.test(l.trim()));
    for (const nut of nutGia) loi(`pytest gom nhầm hàm tiện ích: ${nut.trim()} — thiếu \`test.__test__ = False\``);

    // B2 — hai ca hỏng KHÁC nhau, tách bạch để người sau không chẩn nhầm.
    const tong = out.match(/(\d+) errors?\b/);
    if (tong) loi(`lượt gom có ${tong[1]} lỗi gom (lỗi NHẬP module, không phải hàm bị gom nhầm) — xem log pytest`);
    if (r.status !== 0 && !tong) {
      loi(`pytest --collect-only thoát ${r.status}:\n${`${out}${err}`.split('\n').slice(-15).join('\n')}`);
    }

    // B3 — sàn: bắt cái vỡ im lặng ngược lại (file test rụng khỏi lượt gom).
    const dem = out.match(/(\d+) tests? collected/);
    if (!dem) loi(`pytest không in dòng «N tests collected» — log cuối:\n${`${out}${err}`.split('\n').slice(-15).join('\n')}`);
    else {
      soPhep = Number(dem[1]);
      if (soPhep < SAN_PHEP) loi(`chỉ gom được ${soPhep}/${SAN_PHEP} phép — có file test biến mất khỏi lượt gom`);
    }

    /* ── TẦNG C · TĨNH — lối vào khi gọi thẳng (§C-24) ─────────────────────────────────── */
    const gomTheoFile = new Map();
    for (const l of out.split('\n')) {
      const m = /^(?:tests\/)?(test_[^/:]+\.py)::/.exec(l.trim());
      if (m) gomTheoFile.set(m[1], (gomTheoFile.get(m[1]) ?? 0) + 1);
    }
    const GOI_ENGINE = /^(from|import)\s+(retouch|server|tools|bench|bootstrap)\b/;
    for (const f of files) {
      const src = readFileSync(join(TESTS, f), 'utf8');
      const n = gomTheoFile.get(f) ?? 0;
      if (n > 0 && !/if\s+__name__\s*==\s*["']__main__["']/.test(src)) {
        loi(`engine/tests/${f} — ${n} case pytest mà KHÔNG có khối \`if __name__ == "__main__"\`: gọi thẳng chỉ định nghĩa hàm rồi thoát 0 (§C-24)`);
      }
      const dong = src.split('\n');
      let nap = -1;
      for (let i = 0; i < dong.length; i += 1) {
        if (nap < 0 && /^\s*sys\.path\.(insert|append)\(/.test(dong[i])) nap = i;
        if (GOI_ENGINE.test(dong[i])) {
          if (nap < 0 || nap > i) loi(`engine/tests/${f}:${i + 1} — nhập gói engine mà chưa nạp \`sys.path\` ở trên: \`python tests/${f}\` sẽ chết ModuleNotFoundError`);
          break;
        }
      }
    }
  }
}

/* ── TẦNG D · ĐỐI CHỨNG KÍN CHO CHÍNH TRÌNH CHẠY ─────────────────────────────────────── */

let soDoiChung = 0;
let tongDoiChung = 0;
const RUN_ALL = join(TESTS, 'run_all.py');
const CHAY_MOT = join(TESTS, '_chay_mot.py');

/** Chép ĐÚNG hai file trình chạy + các file giả vào một `engine/tests` kín rồi chạy `run_all --only zz_dc`. */
function chayKin(gia, them = {}) {
  const tam = mkdtempSync(join(tmpdir(), 'sky-run-all-'));
  try {
    const tDir = join(tam, 'engine', 'tests');
    mkdirSync(tDir, { recursive: true });
    copyFileSync(RUN_ALL, join(tDir, 'run_all.py'));
    copyFileSync(CHAY_MOT, join(tDir, '_chay_mot.py'));
    for (const [ten, [noiDung]] of Object.entries(gia)) writeFileSync(join(tDir, ten), noiDung);
    for (const [ten, noiDung] of Object.entries(them)) writeFileSync(join(tDir, ten), noiDung);
    const r = spawnSync(PY, [join(tDir, 'run_all.py'), '--only', 'zz_dc'], { cwd: join(tam, 'engine'), encoding: 'utf8', timeout: 3 * 60 * 1000 });
    // Đọc bộ đếm TRƯỚC khi `finally` xoá thư mục tạm.
    const soLan = Object.fromEntries(readdirSync(tDir).filter((f) => f.endsWith('.dem'))
      .map((f) => [f.slice(0, -4), readFileSync(join(tDir, f), 'utf8').length]));
    return { r, ra: `${r.stdout ?? ''}${r.stderr ?? ''}`, dem: (ten) => soLan[ten] ?? 0 };
  } finally {
    rmSync(tam, { recursive: true, force: true });
  }
}

// Mỗi hàm «đắt» ghi một ký tự vào `<file>.dem` mỗi lần nó thật sự chạy — đếm được chạy 0, 1 hay 2 lần.
const DEM = (ten) => `open(__file__ + ".dem", "a").write("x")  # đếm lần chạy của ${ten}`;
if (existsSync(PY) && existsSync(RUN_ALL) && existsSync(CHAY_MOT)) {
  const gia = {
    // — năm đối chứng có từ sáng 19/09 —
    'test_zz_dc_khongmain_do.py': ['def test_se_do():\n    assert 1 == 2\n', 'HỎNG'],
    'test_zz_dc_main_do.py': ['def test_se_do():\n    assert 1 == 2\n\n\nif __name__ == "__main__":\n    import pytest\n    raise SystemExit(pytest.main([__file__, "-q"]))\n', 'HỎNG'],
    'test_zz_dc_nhap_hong.py': ['from retouch_khong_ton_tai import gi_do  # noqa: F401\n\n\ndef test_khong_toi():\n    assert True\n', 'HỎNG'],
    'test_zz_dc_xanh_khongmain.py': ['def test_a():\n    assert 1 + 1 == 2\n\n\ndef test_b():\n    assert True\n', 'ĐẠT'],
    'test_zz_dc_cua.py': [`import sys\n\n\ndef kiem():\n    ${DEM('main')}\n    assert 2 * 2 == 4\n    return True\n\n\ndef main() -> int:\n    return 0 if kiem() else 1\n\n\ndef test_cua():\n    assert main() == 0\n\n\nif __name__ == "__main__":\n    sys.exit(main())\n`, 'ĐẠT'],
    // — bốn lỗ Codex chỉ ra ở bản sáng (review 19/09): bản sáng phán cả bốn là ĐẠT —
    'test_zz_dc_tham_so.py': ['import pytest\n\n\n@pytest.mark.parametrize("v", [1, 2])\ndef test_v(v):\n    assert v == 1\n\n\nif __name__ == "__main__":\n    test_v(1)\n', 'HỎNG'],
    'test_zz_dc_boc_assert.py': ['def giup():\n    return False\n\n\ndef test_ket_qua():\n    assert giup()\n\n\nif __name__ == "__main__":\n    giup()\n', 'HỎNG'],
    'test_zz_dc_trung_ten.py': ['class TestA:\n    def test_x(self):\n        assert True\n\n\nclass TestB:\n    def test_x(self):\n        assert False\n\n\nif __name__ == "__main__":\n    TestA().test_x()\n', 'HỎNG'],
    'test_zz_dc_loi_gom.py': ['import sys\n\nif "pytest" in sys.modules and __name__ != "__main__":\n    raise RuntimeError("chỉ hỏng khi pytest nhập")\n\n\ndef test_a():\n    assert True\n\n\nif __name__ == "__main__":\n    test_a()\n', 'HỎNG'],
    // — lối kiểu cũ (pytest gom 0) phải VẪN chạy thật —
    'test_zz_dc_kieucu_xanh.py': [`def kiem_a():\n    ${DEM('kieucu_xanh')}\n    assert 3 > 2\n\n\nif __name__ == "__main__":\n    kiem_a()\n`, 'ĐẠT'],
    'test_zz_dc_kieucu_do.py': ['import sys\n\nTESTS = []\n\n\ndef kiem_a():\n    assert 1 == 2, "kiểu cũ đỏ có chủ đích"\n\n\nif __name__ == "__main__":\n    kiem_a()\n    sys.exit(0)\n', 'HỎNG'],
    'test_zz_dc_kieucu_rong.py': ['def kiem_a():\n    assert True\n', 'HỎNG'],
    // — bỏ qua hết = chưa kiểm gì —
    'test_zz_dc_bo_qua_het.py': ['import pytest\n\n\n@pytest.mark.skip(reason="đối chứng")\ndef test_a():\n    assert False\n', 'HỎNG'],
  };
  const { r, ra, dem } = chayKin(gia);
  for (const [ten, [, doi]] of Object.entries(gia)) {
    tongDoiChung += 1;
    const m = new RegExp(`^\\s+(ĐẠT|HỎNG)\\s+${ten.replace(/\./g, '\\.')}\\b(.*)$`, 'm').exec(ra);
    if (!m) loi(`run_all không in dòng cho ${ten} — đầu ra:\n${ra.split('\n').slice(-12).join('\n')}`);
    else if (m[1] !== doi) loi(`run_all phán ${ten} là ${m[1]}, phải là ${doi}${ten.includes('khongmain_do') ? ' — đây ĐÚNG là bẫy §C-24: file đỏ mà không có khối chạy bị báo xanh' : ''}`);
    else soDoiChung += 1;
  }
  tongDoiChung += 2;
  const nCua = dem('test_zz_dc_cua.py');
  if (nCua !== 1) loi(`bộ «đắt» sau cửa \`assert main() == 0\` chạy ${nCua} lần, phải đúng 1 — ${nCua > 1 ? 'chạy lại bộ nặng lần hai' : 'không chạy'}`);
  else soDoiChung += 1;
  const nCu = dem('test_zz_dc_kieucu_xanh.py');
  if (nCu !== 1) loi(`phép kiểm kiểu cũ (pytest gom 0) chạy ${nCu} lần, phải đúng 1 — lối kiểu cũ không còn được chạy thật`);
  else soDoiChung += 1;
  if (r.status === 0) loi('run_all thoát 0 dù có chín file đỏ có chủ đích');

  // Lượt thu gom HỎNG CẢ LƯỢT (conftest nổ lúc nạp): không file nào phán được ⇒ phải DỪNG ≠ 0, không «ĐẠT».
  // Bản sáng bỏ mã thoát của lượt gom, rơi về «kiểu cũ» cho mọi file và in ĐẠT HẾT.
  tongDoiChung += 1;
  const hongGom = chayKin(
    { 'test_zz_dc_xanh.py': ['def test_a():\n    assert True\n\n\nif __name__ == "__main__":\n    test_a()\n', ''] },
    { 'conftest.py': 'raise ImportError("conftest hỏng có chủ đích")\n' },
  );
  if (hongGom.r.status === 0 || /ĐẠT HẾT/.test(hongGom.ra)) loi(`lượt thu gom hỏng cả lượt (conftest nổ) mà run_all thoát ${hongGom.r.status}${/ĐẠT HẾT/.test(hongGom.ra) ? ' và in «ĐẠT HẾT»' : ''} — mã thoát lượt gom đang bị bỏ qua`);
  else soDoiChung += 1;
} else {
  loi(`thiếu ${!existsSync(RUN_ALL) ? RUN_ALL : CHAY_MOT} — tầng D không có gì để soát`);
}

if (hong > 0) {
  console.error(`✗ check:pytest-gom — ${hong} lỗi`);
  process.exit(1);
}
console.log(`✓ pytest-gom: ${soPhep} phép gom sạch · 0 hàm tiện ích bị gom nhầm · ${soLaChan} lá chắn tại chỗ / ${files.length} file · lối vào gọi-thẳng đủ (C1+C2) · ${soDoiChung}/${tongDoiChung} đối chứng trình chạy đúng`);
