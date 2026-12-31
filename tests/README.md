# Проверки Trash

Запуск из корня репозитория (Node.js 22+):

```sh
node tests/tests.cjs
node tests/tests-03.cjs
node tests/tests-04-f64.cjs
# Дополнительно: независимый Rust-оракул (нужен rustc)
node tests/tests-04-f64.cjs --rust
node tests/chess-test.cjs
node tests/benchmarks/perf/tests-perf.cjs
```

Браузерная проверка (установить Playwright и Chromium или указать путь через `CHROME_BIN`):

```sh
npm install --no-save playwright
npx playwright install chromium
node tests/studio-browser-test.cjs
node tests/chess-browser-test.cjs
```

`browser-test.cjs` — исходный дополнительный сценарий Studio. Скриншоты и временный WASM сохраняются в `tests/results/`.

## Бенчмарки

```sh
node tests/benchmark.cjs
node tests/benchmarks/perf/array-perf.cjs
node tests/benchmarks/perf/perf-warm.cjs
node tests/bench-opt.cjs
```

Первый требует Rust (`RUSTC` или доступный `rustc`), последний — Binaryen 134 (`npm install --no-save binaryen@134.0.0` или `WASM_OPT`). Результаты записываются в этот каталог и подкаталоги, не в корень.

Для сравнительного эксперимента Rust/Blood нужны установленные компиляторы и WASM-таргеты. Переменные `RUSTC`, `BLOOD`, `BLOOD_CC`, `BLOOD_WASM_LD` могут переопределять пути; инструкции установки и лицензии принадлежат соответствующим upstream-проектам. 

```sh
node tests/translate-compact.cjs
python tests/compile-benchmark-compact.py
node tests/compare-engines-compact.cjs
python tests/benchmarks/chess/compact-equivalent/verify_python.py
```

Второй шаг создаёт локальные `rust.wasm` и `blood.wasm`, которых нет в Git. Исторические отчёты: [шахматы](benchmarks/chess/REPORT-0.3.md) и [исполнение](benchmarks/perf/REPORT-0.3.1.md).

Файлы шахматной игры перенесены в [games/chess](../games/chess/). Команды тестов выше сохраняются.
