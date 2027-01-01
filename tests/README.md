# Проверки Trash

Запуск из корня репозитория (Node.js 24):

```sh
node tests/run.cjs
node tests/run.cjs --ai
node tests/tests.cjs
node tests/tests-03.cjs
node tests/tests-04-f64.cjs
node tests/improvements.cjs
node examples/core/run.cjs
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

## R48–R54

[Справочник, сборка и ограничения](../docs/LANGUAGE.md). Для нативной проверки под Windows используй Developer PowerShell x64, под Linux нужны cc и objcopy.

~~~sh
node tests/projects/x64-checked.cjs
node tests/native-exe.cjs
node selfhost/parity.cjs
node selfhost/bootstrap.cjs
~~~

## Компилятор и AI Shell 0.7 RC1

```sh
python3 -m pip install -r requirements-ai.txt
node tests/ai-shell/syntax.cjs
node tests/ai-shell/numeric.cjs
node tests/ai-shell/array-proof-random.cjs
node tests/ai-shell/repair.cjs
node tests/ai-shell/graph-test.cjs
node tests/ai-shell/scoped-patch.cjs
node tests/ai-shell/restart-mcp.cjs
node tests/ai-shell/bench.cjs
node tests/ai-shell/chess-wire.cjs
```

[Сравнение Trash и Blood, исправления ошибок и повторные запросы](benchmarks/ai/README.md).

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
