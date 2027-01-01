![Trash — меньше кода, больше смысла](art/logo-readme.jpg)

# Trash

**Язык программирования для людей и искусственного интеллекта.**

Версия **0.7.0 RC2 (R55)** · [Справочник](docs/LANGUAGE.md) · [Документация](docs/README.md) · [Apache-2.0](LICENSE)

Автор: [Orange-Fooox](https://github.com/Orange-Fooox) · Участник разработки: [Алиса (ИИ)](docs/CONTRIBUTORS.md)

Trash — экспериментальный язык с компактным синтаксисом, компиляцией в WebAssembly и инструментами для работы ИИ с кодом. Поддерживает русский, английский и китайский синтаксис. Компиляция работает локально, без обращения к платным API.

## Возможности

- Функции, массивы, условия, циклы, строки, целые числа `i32` и дробные `f64`, `f32`.
- Типизированные массивы, проверка границ, SIMD-операции для `f32` в WASM.
- Самокомпилятор на Trash, нативный backend x64 для поддерживаемого подмножества.
- AI Shell: карта зависимостей, точный подсчёт токенов, адресные правки с проверкой и возможность запросить полный контекст.
- Редактор Trash Studio, расширение VS Code, JSONL CLI и MCP.

Поддержка `f32` пока доступна в основном WASM-компиляторе, но не в самокомпиляторе и нативном x64 backend. [Детали и ограничения](docs/LANGUAGE.md).

## Быстрый старт

Требуется Node.js 24 или новее.

```sh
node examples/core/run.cjs
npm test
```

Для AI Shell:

```sh
python -m pip install -r requirements-ai.txt
node trash-ai.cjs --root .
```

Если команда `python3` недоступна, укажи путь к Python в переменной `TRASH_TOKENIZER_PYTHON`.

[Открыть Trash Studio](https://github.com/Orange-Fooox/Trash/raw/refs/heads/main/Trash-Studio.html) · [Скачать исходники](https://github.com/Orange-Fooox/Trash/archive/refs/heads/main.zip)

## Структура проекта

| Папка | Назначение |
| --- | --- |
| [src/](src/) | Внутренние модули компилятора, AI и среды выполнения |
| [selfhost/](selfhost/) | Самокомпилятор на Trash |
| [docs/](docs/) | Справочник, инструкции, сведения об участниках |
| [studio/](studio/) | Шаблон редактора |
| [editors/](editors/) | Интеграции с редакторами |
| [examples/](examples/) | Примеры кода |
| [tests/](tests/) | Тесты и воспроизводимые измерения |
| [games/](games/) | Отдельные проекты |
| [art/](art/) | Оформление |

В корне остаются публичные точки входа: `compiler.js`, `trash-cli.cjs`, `trash-ai.cjs`, `trash-mcp.cjs`, `native.cjs`, `x64.cjs`, `project.cjs`, готовая Studio и файлы установки.

## Документация

- [Язык](docs/LANGUAGE.md)
- [AI Shell](docs/AI-SHELL.md)
- [Правила ИИ и MCP](docs/AI-RULES.md)
- [VS Code](editors/vscode/README.md)
- [Лицензия](LICENSE)
