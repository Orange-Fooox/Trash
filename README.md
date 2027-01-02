![Trash — меньше кода, больше смысла](art/logo-readme.jpg)

# Trash

**Язык программирования для ИИ-агентов: меньше контекста, проверяемые правки.**

[![Проверки main](https://github.com/Orange-Fooox/Trash/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Orange-Fooox/Trash/actions/workflows/ci.yml)

Версия **0.7.0 RC3 (R59)** · [Справочник](docs/reference/README.md) · [Документация](docs/README.md) · [Apache-2.0](LICENSE)

Автор: [Orange-Fooox](https://github.com/Orange-Fooox) · Участник разработки: [Алиса (ИИ)](docs/CONTRIBUTORS.md)

Агент пишет программу, получает структурированную диагностику, исправляет нужный участок и проверяет результат. Trash компилирует код локально в WebAssembly, без платных API. Для человека есть редактор и варианты синтаксиса на русском, английском и китайском.

**Почему это важно:** модель может запросить только нужную функцию и её зависимости, а не весь исходник. Если контекста мало, его можно расширить. Ошибочная правка не заменяет работающую программу. Экономия токенов зависит от задачи и токенизатора.

## Возможности

- Функции, массивы, условия, циклы, строки, целые числа `i32` и дробные `f64`, `f32`.
- Типизированные массивы, проверка границ, SIMD-операции для `f32` в WASM.
- Самокомпилятор на Trash, нативный backend x64 для поддерживаемого подмножества.
- AI Shell: карта зависимостей, точный подсчёт токенов, адресные правки с проверкой и возможность запросить полный контекст.
- Редактор Trash Studio, расширение VS Code, JSONL CLI и MCP.

Поддержка `f32` доступна в WASM, самокомпиляторе и проверяемом нативном x64-подмножестве; границы ABI и типов описаны в [справочнике](docs/LANGUAGE.md).

Поддерживаются настраиваемые лимиты основной реализации (до 80 000 UTF-16 единиц, 64 000 токенов лексера, 448 функций), предупреждения и локальные зависимости с точными версиями. [Настройки](docs/LANGUAGE.md#настраиваемые-лимиты) · [Пакеты](docs/PACKAGES.md).

[Приложения для Windows x64](docs/WIN64.md) можно собрать в экспериментальном режиме с прямым доступом к WinAPI. Используйте его только для доверенного кода.

## Быстрый старт

Требуется Node.js 24 или новее. Скачай исходники, открой терминал в папке Trash и выполни:

```sh
node examples/verified/demo.cjs
```

Демо показывает практический сценарий: неверный патч даёт 11 вместо 5, система его отклоняет и сохраняет тест. После исправления результат — 5. ИИ-сервис или ключ API для этого не нужны. [Подробнее о проверяемых правках](docs/VERIFIED.md).

Минимальный пример расчёта через CLI:

```json
{"action":"run","source":"$sq(n){^n*n}>sq(9)"}
```

Передай строку в `node trash-cli.cjs` через стандартный ввод; результат — 81.

Основные проверки: `npm test`.

Для AI Shell:

```sh
python -m pip install -r requirements-ai.txt
node trash-ai.cjs --root .
```

Если команда `python3` недоступна, укажи путь к Python в переменной `TRASH_TOKENIZER_PYTHON`.

[Скачать автономную Trash Studio](https://github.com/Orange-Fooox/Trash/raw/refs/heads/main/Trash-Studio.html) · [Скачать исходники](https://github.com/Orange-Fooox/Trash/archive/refs/heads/main.zip)

[Быстрый старт Studio и однофайловый CLI](docs/QUICKSTART.md) · [Автономный Linux x64 CLI](docs/LINUX-SEA.md) · [Обсуждения](https://github.com/Orange-Fooox/Trash/discussions).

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

- [Справочник по темам](docs/reference/README.md) · [Спецификация](docs/LANGUAGE.md)
- [AI Shell](docs/AI-SHELL.md)
- [Правила ИИ и MCP](docs/AI-RULES.md)
- [VS Code](editors/vscode/README.md)
- [Сравнение с Python, Rust и Lua](docs/COMPARISON.md)
- [Как участвовать в разработке](CONTRIBUTING.md)
- [История изменений](CHANGELOG.md)
- [Дорожная карта](ROADMAP.md)
- [Лицензия](LICENSE)
