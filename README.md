![Trash — меньше кода, больше смысла](art/logo-readme.jpg)

# Trash

**Язык программирования для людей и искусственного интеллекта.**

![Язык программирования: Trash (.trash)](art/language-trash.svg)

Trash — экспериментальный компилятор компактного синтаксиса в WebAssembly. Поддерживает ввод на русском, английском и китайском языках, функции, массивы, условия, циклы, целые i32 и явно типизированные дробные f64, диагностику ошибок. Не требует нейросети или платного API для компиляции.

## Скачать

- [Trash Studio](https://github.com/Orange-Fooox/Trash/raw/refs/heads/main/Trash-Studio.html) — редактор, компиляция, запуск и экспорт WASM.
- [Исходники](https://github.com/Orange-Fooox/Trash/archive/refs/heads/main.zip)

## Для разработчиков

- [Краткий синтаксис](AI-COMPACT.txt) · [Правила для ИИ и MCP](AI-RULES.md) · [Подсветка Trash в VS Code](editors/vscode/README.md)
- [Экспериментальный компилятор на самом Trash](https://github.com/Orange-Fooox/Trash/tree/trash-selfhost-candidate/selfhost).
- Компилятор: `compiler.js`. JSONL: `node trash-cli.cjs`. MCP STDIO: `node trash-mcp.cjs`.
- Текущая экспериментальная версия: **0.4.0**.
- [Проверки и воспроизведение](tests/README.md).
