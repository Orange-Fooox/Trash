# Модули и локальные пакеты

[Оглавление](README.md) · [Модульные проекты](../PROJECTS.md) · [Локальные пакеты](../PACKAGES.md)

## Манифест

В RC3 связывание файлов задаётся JSON-манифестом, не оператором `import` в исходнике .trash. Модуль — файл с функциями и объявлениями массивов. Исполняемые команды верхнего уровня в модульном проекте запрещены. Импорты связываются по сигнатуре, числовые параметры и результаты могут быть i32/f32/f64; строки не переходят границу модулей. Граф зависимостей без циклов.

Пример реального манифеста из [tests/projects/demo](../../tests/projects/demo/):

<!-- manifest: "tests/projects/demo/project.json" -->
~~~json
{
  "entry":"game.score",
  "modules":{
    "math":{"file":"math.trash"},
    "game":{"file":"game.trash","use":{"reward":"math.bonus"}}
  }
}
~~~

Команда запуска из корня репозитория возвращает 140:

~~~sh
node project.cjs tests/projects/demo/project.json 8
~~~

`use` сопоставляет локальное имя вызова `reward` с экспортом `math.bonus`. Не нужно объявлять функцию-заглушку. Компилятор проверит количество и типы аргументов.

## Состояние и ABI

Каждый модуль обычно имеет собственную память WASM. При одном запуске число шагов общих зависимых вызовов учитывается в едином бюджете. CLI создаёт чистый экземпляр при каждом отдельном вызове; для состояния между вызовами используй один runtime:

~~~js
const {Project}=require('./project.cjs');
const project=new Project();
project.load('tests/projects/demo/project.json');
const runtime=project.runtime();
console.log(runtime.call('game.score',8).value); // 140
~~~

Модули с одинаковым идентификатором `memory` могут разделять память в одном runtime, если массивы имеют совпадающие имена, порядок, типы и размеры. Инициализированные глобальные переменные и статические строки в такой группе отклоняются. Доверенный хост получает типизированные представления памяти через `runtime.slice`. Точный порядок сборки, shared memory, fork/join и проверяемые патчи описаны в [PROJECTS.md](../PROJECTS.md) и [LANGUAGE.md](../LANGUAGE.md#общая-память-и-параллельность).

## Vendor: локальные версии пакетов

Пакет копируется в `vendor/<name>/<version>/` рядом с манифестом. В пакете находится `trash.json`, модули и их файлы. Версия задаётся точно как X.Y.Z, без диапазонов и сетевых URL. Загрузка сети, установочные hooks и выполнение скриптов resolver-ом отсутствуют.

Манифест проекта [examples/vendor](../../examples/vendor/):

<!-- manifest: "examples/vendor/project.json" -->
~~~json
{
  "entry":"app.score",
  "dependencies":{
    "math":{"name":"math-kit","version":"1.0.0"}
  },
  "modules":{
    "app":{"file":"app.trash","use":{"reward":"math/points.bonus"}}
  }
}
~~~

~~~sh
node project.cjs examples/vendor/project.json 8
~~~

Ожидаемый результат — 140. Импорт из проекта использует `alias/module.function`; внутри пакета — `module.function` того же пакета. Разные алиасы пакетов изолированы, в том числе при одинаковом имени/версии. Точные правила версий, путей, лимитов, запрета обхода каталогов и записи vendor-модулей из дисковой правки — в [PACKAGES.md](../PACKAGES.md).

## Проверки и запуск

~~~sh
node tests/projects/test.cjs
node tests/projects/shared.cjs
node tests/projects/vendor.cjs
~~~

[Лимиты и диагностика →](limits-errors.md)
