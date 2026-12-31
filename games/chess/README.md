# Trash Chess

Отдельная автономная игра на Trash/WebAssembly для двух игроков.

[Открыть или скачать HTML](Trash-Chess.html)

Исходники и готовые WASM размещены рядом. Из корня репозитория:

```sh
node games/chess/build-chess.cjs --verify
python games/chess/pack-chess.py
node tests/chess-test.cjs
node tests/chess-browser-test.cjs
```

Тесты и сравнительные эксперименты остаются в каталоге [tests](../../tests/README.md).
