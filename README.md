![Trash — меньше кода, больше смысла](art/logo-readme.jpg)

# Trash

**Язык программирования для людей и искусственного интеллекта.**

![Язык программирования: Trash (.trash)](art/language-trash.svg)

Trash — экспериментальный компилятор компактного синтаксиса в WebAssembly. Поддерживает ввод на русском, английском и китайском языках, функции, массивы, условия, циклы, целые i32 и явно типизированные дробные f64, диагностику ошибок. Не требует нейросети или платного API для компиляции.

## Скорость Trash x64 · r47

[Сравнение с Rust, Blood и WASM](tests/benchmarks/r47/README.md) на 100 000 агентов и 1 048 576 блоков. На одном логическом процессоре Xeon Platinum 8573C медиана такта сократилась с 8,97 до 7,04 мс, генерация мира с 3,91 до 1,45 мс. Для проверки на своём процессоре можно собрать автономный тест r46 и r47 под Windows x64 или Linux x64.

## Нативная симуляция x64 · r46

[Пример и команды сборки](examples/native-world/README.md) запускают 100 000 агентов и генерируют 1 048 576 блоков из того же исходника Trash, что и версия WASM. Режим `--checked` добавляет в нативный код контроль границ массивов, арифметических ошибок и бюджета шагов.

## Проверяемые правки и x64 · r39–r45

Запусти `node examples/verified/demo.cjs` на Node.js 24. Демо покажет, как сохранить ошибку инвентаря в тест, отклонить сломанную правку, обновить функцию во время игры и сравнить скорость двух реализаций.

[Команды, протокол и ограничения](VERIFIED.md) · [Модульные проекты](PROJECTS.md)

## Trash 0.6 RC2 для ИИ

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
- [Экспериментальный компилятор на самом Trash](https://github.com/Orange-Fooox/Trash/tree/trash-selfhost-candidate/selfhost).
- Компилятор: `compiler.js`. JSONL: `node trash-cli.cjs`. MCP STDIO: `node trash-mcp.cjs`.
- Версия AI Shell **0.6.0-rc.1**. Прежние CLI и MCP сохраняют версию протокола 0.4.0.
- [Проверки и воспроизведение](tests/README.md).
