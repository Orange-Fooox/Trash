![Trash — меньше кода, больше смысла](art/logo-readme.jpg)

# Trash

**Язык программирования для людей и искусственного интеллекта.**

![Язык программирования: Trash (.trash)](art/language-trash.svg)

Trash — экспериментальный компилятор компактного синтаксиса в WebAssembly. Поддерживает ввод на русском, английском и китайском языках, функции, массивы, условия, циклы, целые i32 и явно типизированные дробные f64, диагностику ошибок. Не требует нейросети или платного API для компиляции.

Литерал `-2147483648`, записи f64 `1.`, `.5`, `1e3`, комментарии `/* ... */` и функции `abs_i32` / `min_i32` / `max_i32` / `clamp_i32` входят в язык. Для ИИ также принимаются `true`/`false`, hex `0x10`, `else if` и `a[i]+=e`. Пример: `node examples/core/run.cjs`. Все основные проверки: `node tests/run.cjs`.

Условия распространения кода Trash — [Apache-2.0](LICENSE). Компоненты третьих сторон сохраняют свои уведомления и условия.

Сборка и тесты рассчитаны на Node 24. Команда `npm test` проверяет ядро. Для AI Shell установи `python -m pip install -r requirements-ai.txt` и запусти `npm run test:ai`. Если команда python3 недоступна, укажи путь к интерпретатору в TRASH_TOKENIZER_PYTHON.

## R48–R54 · [Справочник языка](LANGUAGE.md)

- [Самокомпилятор на Trash](selfhost/compiler.trash) собирает собственный исходник в WASM. Для проверки запусти `node selfhost/parity.cjs`.
- [Пример для Windows и Linux x64](examples/native/score.trash) собирается командой `node native.cjs examples/native/score.trash score score.exe`. В Windows нужны MSVC и Windows SDK. Запусти `./score.exe 8`, программа выведет 68.
- Структуры, строки, массивы f64, глобальные скаляры, break/continue, обобщённые функции и анализ эффектов доступны в основном компиляторе. Границы поддержки нативной сборки и самокомпилятора перечислены в справочнике.
- Модульные проекты поддерживают общую память, обработку срезов в воркерах и генерацию тестов с уменьшением входов для воспроизведения ошибки.

## Проверяемые правки и x64 · r39–r45

Запусти `node examples/verified/demo.cjs` на Node.js 24. Демо покажет, как сохранить ошибку инвентаря в тест, отклонить сломанную правку, обновить функцию во время игры и сравнить скорость двух реализаций.

[Команды, протокол и ограничения](VERIFIED.md) · [Модульные проекты](PROJECTS.md)

## Trash 0.7 RC2 для ИИ

В этой ветке доступны поиск функций по русским, английским и китайским именам, точные координаты ошибок, повторная проверка по ID черновика и операции над векторами i32 и упакованными i16. Для обоих форматов можно задать независимые смещения в двух массивах.

```sh
python3 -m pip install -r requirements-ai.txt
node trash-ai.cjs --root .
```

Проверка через JSONL

```json
{"s":"$f(test){^tset}","m":"check"}
{"i":1856660544795674,"e":[[1,11,"tset","test"]],"c":[["f",42]]}
```

Во второй строке используется поле `draft` из первой ошибки. Ответ содержит 42. Обе строки должны попасть в один процесс.

[Протокол и ограничения](AI-SHELL.md) · [Базовые замеры RC1](tests/benchmarks/ai/README.md) · [Trash и Blood на крупных задачах](tests/benchmarks/large/README.md) · [Орлан над горами, 1080p60](tests/benchmarks/flight/README.md)

[Модули и инкрементальная сборка 100 000 строк](PROJECTS.md)

[100 000 агентов и миллион блоков](tests/benchmarks/scale/simulation/README.md)

[Внимание и кеш K/V](tests/benchmarks/scale/attention/README.md)

[Навигация 16 384 агентов и смена маршрута](tests/benchmarks/navigation/README.md)

## Скачать

- [Trash Studio](https://github.com/Orange-Fooox/Trash/raw/refs/heads/main/Trash-Studio.html) — редактор, компиляция, запуск и экспорт WASM.
- [Исходники](https://github.com/Orange-Fooox/Trash/archive/refs/heads/main.zip)

## Для разработчиков

- [Краткий синтаксис](AI-COMPACT.txt) · [Правила для ИИ и MCP](AI-RULES.md) · [Подсветка Trash в VS Code](editors/vscode/README.md)
- [Компилятор на самом Trash](selfhost).
- Компилятор: `compiler.js`. JSONL: `node trash-cli.cjs`. MCP STDIO: `node trash-mcp.cjs`.
- Версия AI Shell **0.7.0-rc.2**. Прежние CLI и MCP сохраняют версию протокола 0.4.0.
- [Проверки и воспроизведение](tests/README.md).
