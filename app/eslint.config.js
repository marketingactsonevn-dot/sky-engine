/**
 * CỔNG `check:lint` — MỘT NGƯỜI GÁC DUY NHẤT CHO LUẬT HOOKS
 *
 * VÌ SAO CÓ FILE NÀY (rà soát 12/09). Kho này 75 262 dòng Fast Cut, 101 lời gọi `useMemo` chỉ
 * riêng trong `src/cut/`, và cho tới hôm nay câu hỏi «có cái `useMemo`/`useEffect` nào deps sai
 * làm nó đọc giá trị CŨ không» KHÔNG có máy nào trả lời được. `tsc --noEmit` xanh, 171 cổng xanh,
 * mà `VideoPlayer.tsx` vẫn đang giữ một mảng deps sai suốt nhiều tháng — con bug ấy chính là
 * bằng chứng cửa này chưa từng có người gác.
 *
 * NGUYÊN TẮC: CỔNG NÀY CHỈ CANH ĐÚNG MỘT CÂU HỎI. Không phải cổng «định dạng mã», không phải
 * cổng «phong cách». Vì thế mọi luật đều TẮT trừ đúng hai luật hooks dưới đây. Ai muốn thêm luật
 * mới thì phải dọn sạch chỗ đỏ của luật ấy TRƯỚC, đúng nếp kho: cổng không bao giờ được nối vào
 * `check:tatca` khi còn đỏ.
 *
 * CÁI CỜ QUAN TRỌNG NHẤT LÀ `reportUnusedDisableDirectives`. Kho đang có 31 chú thích
 * `eslint-disable` viết cho một luật CHƯA TỪNG CHẠY. Bật cổng mà không bật cờ này thì cổng sẽ
 * xanh nhờ 31 cái miệng bị bịt, kể cả những cái đã mục — đúng thứ mà luật «màn hình không được
 * nói dối» của kho cấm. Có cờ này thì mỗi chú thích bịt miệng phải TỰ CHỨNG MINH nó còn canh
 * một chỗ đỏ thật; hết đỏ là cổng bắt xoá chú thích.
 *
 * `scripts/` — BỘ GATE VÀ BÀN ĐO — có bộ luật RIÊNG, cũng tối thiểu: `tsc` không đọc `.mjs/.js`
 * nên `no-unused-vars` + `no-undef` là tầng tĩnh duy nhất của gần trăm file ấy; và một luật của
 * kho (`sky/khong-exit-trong-try-finally`, §C-40 của `docs/BAY-NATIVE.md`): `process.exit()`
 * bên trong một `try` có `finally` là `finally` KHÔNG chạy — rác (liên kết mềm, file tạm) ở lại
 * `public/` và chui vào bản cài.
 *
 * ĐỐI CHỨNG DƯƠNG: xem `scripts/lint-doi-chung.mjs` (`node scripts/lint-doi-chung.mjs`). Nó chép
 * file thật sang thư mục tạm, bẻ ở bản chép rồi bắt cổng này phải ĐỎ — không đụng một byte nào
 * của kho. Bàn đo mà không có đối chứng dương thì chỉ là cái đồng hồ chờ.
 */
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Biến toàn cục của Node — đọc từ chính tiến trình đang chạy eslint, không cần gói `globals`. */
const NODE_GLOBALS = Object.fromEntries(
  Object.getOwnPropertyNames(globalThis).map((ten) => [ten, 'readonly']),
);

/** §C-40: `process.exit()` nằm TRỰC TIẾP trong khối `try` của một câu lệnh có `finally`. Một
 *  hàm lồng (callback) thì không tính — nó không chạy trong lượt thực thi của khối ấy. */
const khongExitTrongTryFinally = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      exit: 'process.exit() trong try có finally: finally KHÔNG chạy, rác ở lại (§C-40). Đặt process.exitCode rồi để hàm trả về.',
    },
  },
  create(ctx) {
    return {
      CallExpression(node) {
        const c = node.callee;
        const laExit =
          c.type === 'MemberExpression' &&
          c.object.type === 'Identifier' &&
          c.object.name === 'process' &&
          c.property.type === 'Identifier' &&
          c.property.name === 'exit';
        if (!laExit) return;
        for (let con = node, cha = node.parent; cha; con = cha, cha = cha.parent) {
          if (/Function/.test(cha.type)) return;
          if (cha.type === 'TryStatement' && cha.finalizer && con === cha.block) {
            ctx.report({ node, messageId: 'exit' });
            return;
          }
        }
      },
    };
  },
};
const sky = { rules: { 'khong-exit-trong-try-finally': khongExitTrongTryFinally } };

export default [
  {
    /* Ảnh, JSON, CSS, giấy phép — không phải mã. Liệt kê rõ để cổng không lặng lẽ bỏ sót .ts nào. */
    ignores: ['**/*.json', '**/*.css', '**/*.md', '**/*.png'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    linterOptions: {
      /* Một chú thích `eslint-disable` không còn bịt được chỗ nào = một lời nói dối còn sót.
         `error` chứ không `warn`: cổng chạy với `--max-warnings 0`, nhưng để `error` thì ai đọc
         kết quả cũng thấy ngay nó cùng hạng với hai luật kia, không phải hạng phụ. */
      reportUnusedDisableDirectives: 'error',
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
        /* KHÔNG khai `project`. Luật hooks đọc cây cú pháp, không cần kiểu — bật type-aware ở đây
           chỉ đổi 3 giây thành hơn một phút mà không bắt thêm được phép nào. `tsc --noEmit`
           (`check:ground`) vẫn là người canh kiểu, và nó đã canh cả `scripts/` lẫn `src/`. */
      },
    },
    plugins: {
      /* ĐÚNG MỘT plugin. Không `@eslint/js`, không `typescript-eslint` bộ luật — chỉ mượn
         PARSER của typescript-eslint ở trên để nó đọc được cú pháp .ts/.tsx. */
      'react-hooks': reactHooks,
    },
    rules: {
      /* HAI LUẬT, VÀ CHỈ HAI. */
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    /* Gate và bàn đo `.mjs/.js`: tầng tĩnh duy nhất của chúng. */
    files: ['scripts/**/*.{mjs,js}'],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: NODE_GLOBALS },
    plugins: { sky },
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-undef': 'error',
      'sky/khong-exit-trong-try-finally': 'error',
    },
  },
  {
    /* `do-khuon.js` là đoạn mã dán vào console của Chrome, không chạy trong Node. */
    files: ['scripts/do-khuon.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { document: 'readonly', window: 'readonly', getComputedStyle: 'readonly' },
    },
  },
  {
    /* Gate và bàn đo `.ts/.tsx`: `tsc` đã canh biến thừa và tên lạ; ở đây chỉ còn luật §C-40.
       Luật hooks KHÔNG áp cho `scripts/` — ở đó React chỉ là giàn dựng để đo. */
    files: ['scripts/**/*.{ts,tsx}'],
    plugins: { sky, 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'react-hooks/exhaustive-deps': 'off',
      'sky/khong-exit-trong-try-finally': 'error',
    },
  },
];
