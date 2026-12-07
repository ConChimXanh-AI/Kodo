# Kodo (`v0.1.0`)

[![CI](https://github.com/ConChimXanh-AI/Kodo/actions/workflows/ci.yml/badge.svg)](https://github.com/ConChimXanh-AI/Kodo/actions/workflows/ci.yml)
[![Live Playground](https://img.shields.io/badge/Playground-M%E1%BB%9F%20Online-2563eb)](https://conchimxanh-ai.github.io/Kodo/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

**Ngôn ngữ lập trình AI-Native ít token, kiểm kiểu chặt, cấm `null`/`undefined` — biên dịch sạch sang cả TypeScript/JS và Python với độ khớp hành vi 100%.**

**[Mở Web Playground Online](https://conchimxanh-ai.github.io/Kodo/)** · [English (README.md)](./README.md) · [Đặc tả ngôn ngữ](./docs/SPEC.md) · [Grammar EBNF](./docs/GRAMMAR.ebnf) · [Kết quả Benchmark thật](./benchmarks/RESULTS.md) · [VS Code Extension](./editors/vscode/README.md) · [AI Skill](./ai-skill/SKILL.md) · [Hướng dẫn đóng góp](./CONTRIBUTING.md)

---

## Kodo giải quyết nỗi đau gì?

Khi AI sinh code bằng TypeScript hoặc Python, agent rất dễ tốn token vào boilerplate hoặc dính lỗi ngầm lúc chạy (`null`/`undefined`, phép chia `Int/Int` lệch giữa JS và Python, bỏ sót nhánh `enum`, hỏng thụt lề khi sửa patch). Kodo khóa chặt ngay từ lúc biên dịch:

1. **Cấm `null`/`undefined` & Bắt buộc xử lý lỗi:** Giá trị vắng mặt dùng `Option[T]`; hàm có thể lỗi trả `Result[T, E]` và không được phép bỏ rơi (`E3035`).
2. **Cú pháp gọn ít token, giữ ngoặc `{ ... }`:** Bỏ `;`, bỏ `()` quanh điều kiện `if`/`while`/`for`/`match`, ẩn `async/await` qua nhãn `!io`, nhưng giữ `{ ... }` để AI patch code không bao giờ lệch thụt lề.
3. **Parity 100% giữa Node và Python:** Chia nguyên `div` & `%` (floor division), định dạng `Float` (`1.0`), và danh sách/bản đồ bất biến chạy ra kết quả khớp từng byte trên Node 24+ và Python 3.10+.
4. **Báo lỗi chuẩn JSON (`kodo check --json`):** Trả `code`, `span`, `expected`, `found`, `hint` cố định giúp AI agent tự vá sạch ở vòng tiếp theo.

---

## Ví dụ so sánh nhanh

```kodo
struct User { name: Str, age: Int }

fn validate_user(raw: Str) -> Result[User, Str] {
  let doc = Json.parse(raw)?
  let name = Str.trim(Json.get_str(doc, "name")?)
  let age = Json.get_int(doc, "age")?
  if Str.len(name) == 0 { ret Err("empty name") }
  if age < 0 or age > 150 { ret Err("bad age") }
  Ok(User(name: name, age: age))
}
```

Xem bản đối chiếu đầy đủ: [Kodo](./examples/02_json_validate/main.kd) | [TypeScript](./examples/02_json_validate/main.ts) | [Python](./examples/02_json_validate/main.py).

---

## Số liệu Benchmark thực nghiệm (15 bài + 12 ca lỗi tĩnh)

Số liệu đo thật từ [`node benchmarks/run_bench.js`](./benchmarks/run_bench.js) trên `Node v24.19.0`, `Python 3.13.17`, và `gpt-tokenizer@4.1.2` ([raw JSON](./benchmarks/raw_results.json) · [báo cáo chi tiết](./benchmarks/RESULTS.md)):

| Chỉ số | Kodo (`.kd`) | TypeScript (`.ts`) | Kodo vs TS | Python (`.py`) | Kodo vs Py |
|---|---:|---:|---:|---:|---:|
| Tổng ký tự UTF-8 (15 bài) | `10315` | `13501` | `-23.6%` | `12843` | `-19.7%` |
| Tổng Token (`cl100k_base`) | `3520` | `4253` | `-17.2%` | `3688` | `-4.6%` |
| Tổng Token (`o200k_base`) | `3513` | `4254` | `-17.4%` | `3664` | `-4.1%` |
| Chặn lỗi lúc tĩnh (12 ca) | **`12/12`** | `2/12` (mặc định) / `5/12` (`--strict`) | — | `0/12` (`py_compile`) | — |
| Khớp đầu ra 4 chiều | **`15/15 PASS`** | `15/15` | — | `15/15` | — |

**Nhìn nhận thẳng thắn:** Ở các bài vòng lặp ngắn (`B01`, `B04`, `B06`, `B13`), Python vẫn ít token hơn Kodo do không có ngoặc `{ }` và không khai báo kiểu/Result tường minh. Kodo vượt trội về số token so với TypeScript và ở các bài có State Machine, AST, kiểm tra JSON + bắt lỗi tĩnh.

---

## Web Playground chạy 100% trên trình duyệt (`playground/`)

**[Dùng thử ngay Web Playground Online](https://conchimxanh-ai.github.io/Kodo/)** — biên dịch & chạy ngay trong trình duyệt không cần cài đặt hay backend (thực thi JS trong Web Worker cô lập, Dark/Light mode, Mobile `390px`, mã nguồn tĩnh tại [`playground/`](./playground/index.html)).

Chạy bản cục bộ:

```bash
npm install
npm run build
npm run build:playground
node scripts/serve_playground.js 4173
```

Mở `http://127.0.0.1:4173/`. Thư mục [`playground/`](./playground/index.html) có thể đẩy trực tiếp lên **GitHub Pages** hoặc **Cloudflare Pages**.

---

## Hướng dẫn lệnh CLI

```bash
npm install
npm run build

# Kiểm tra lỗi tĩnh (trả JSON cho AI agent)
node dist/cli/main.js check examples/02_json_validate/main.kd --json

# Biên dịch và chạy ngay trên Node hoặc Python
node dist/cli/main.js run examples/03_sales_report/main.kd --target js
node dist/cli/main.js run examples/03_sales_report/main.kd --target py

# Build ra file .ts hoặc .py vào thư mục an toàn
node dist/cli/main.js build examples/04_order_state_machine/main.kd --target py --out ./build_py

# Format code chuẩn 1 kiểu duy nhất
node dist/cli/main.js fmt examples/01_fibonacci/main.kd --check
```

## Giấy phép

Phát hành theo [Giấy phép MIT](./LICENSE).
