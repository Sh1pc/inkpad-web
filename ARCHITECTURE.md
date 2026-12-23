# Inkpad Web — архитектура

PWA для iPad (Vite 8, TypeScript, Preact; холст — чистый Canvas 2D). План функций — `PLAN.md`, эталон — Android (`../inkpad`).
`npm run dev` · `npm test` · `npm run build`. Push в `main` → GitHub Actions → https://sh1pc.github.io/inkpad-web/

## Модули (`src/`)

| Папка | Что там | Зависит от |
|---|---|---|
| `model/` | типы (как в Kotlin), цвета ARGB int32, id, чистые операции библиотеки | — |
| `ink/` | форма штриха и сглаживание — копия Android, менять только вместе с ним | model |
| `format/` | `.inkp` (`pageCodec`), `.inkpad` (`backup`) | model |
| `storage/` | `FileStore` (IndexedDB / память), `NotebookRepository`, воркер сжатия | format, model |
| `history/` | `EditCommand`, `UndoStack`, `DocumentSession` (открытая тетрадь, автосохранение) | storage |
| `engine/` | холст: слои, тайлы, пространственный индекс, ввод, жесты, viewport | ink, model |
| `tools/` | инструменты и их реестр | ink, history (типы) |
| `state/` | настройки (localStorage), синглтоны `repository`, `prefs`, `toolSettings` | — |
| `ui/` | Preact: `library/`, `editor/` (панели), `styles.css` | всё |
| `lecture/` | запись лекций: `recorder` (MediaRecorder), `marks` (штрих ↔ время, чистые), `player`, `controller` (связывает с сессией) | model, storage, history |
| `pwa/` | service worker, подсказка установки | — |

## Ключевые интерфейсы

- **Документ**: `Page { id, width, height (0×0 = бесконечный), template, strokes, background }`. Всё неизменяемое:
  изменение = новый объект. `Stroke.id` — строка с int64; `color` — знаковый ARGB. Незнакомые поля `library.json` сохраняются.
- **Изменения штрихов** только через `session.commit(pageId, cmd)`, `cmd`: `add | remove | replace` — отмена и сохранение сами.
  Изменения тетрадей/папок — через `repository` (новый метод = `this.commit(...)`, индекс и файлы пишутся одной транзакцией).
- **Хранилище**: `FileStore { read, write(writes[]) атомарно, list(prefix) }`, пути как на Android: `library.json`, `pages/<id>.inkp`, `assets/<имя>`.
  Перед каждой записью `library.json` перечитывается под общей блокировкой, поэтому две вкладки не затирают друг друга.
  Файлы PDF и аудио удаляются вместе с последней ссылкой на них.
  Во время записи лекции звук пишется частями в `recording/<id>/`; после сбоя `recoverRecordings` собирает их при запуске (`lecture/drafts.ts`).
  Миниатюры фонов лежат в `thumbs/<файл>/<страница>`, в резервную копию не входят.
- **Общие с Android поля**: `lastPlace` (точка в центре экрана; `scale` в физических пикселях, `null` = по ширине),
  `sidePdfs`, `pdfLinks` (`pdfPage` с нуля, `pdfY` — доля высоты страницы, `file: null` = текущий `sidePdf`).
- **Движок**: `new CanvasEngine(div, host: EngineHost)`; `refresh()`, `resetView()`, `scrollToPage(i)`, `setDark()`, `viewport`, `setViewport()`.
  Слои: готовое (тайлы 512×512) / живой штрих + хвост-предсказание / overlay.
- **Инструмент** (`tools/types.ts`): `ToolDefinition { id, title, icon, kind, defaultStyle, widthRange, hasColor, begin(env, first) }`,
  `begin` возвращает `ToolSession { move(points, predicted), end(), cancel() }`.
  `env`: `page`, `style`, `scale`, `dark`, `startInk(type)`, `preview(page)`, `commit(cmd)`, `overlay(draw)`. Координаты — в системе страницы.
- **Панель**: компонент с пропсами `EditorContext { session, engine, zoom, dark, close }`.

## Как добавить

- **Инструмент** (лассо, фигуры, указка): файл в `tools/`, строка в `TOOLS` (`tools/registry.ts`). Кнопка и настройки появятся сами.
  Логику (геометрию) — чистыми функциями с тестом. Поиск штрихов в области — `engine/strokeIndex.ts`.
- **Панель** (мини-карта, миниатюры, оглавление): файл в `ui/editor/`, строка в `PANELS` (`ui/editor/panels.ts`), стили в `styles.css`.
- **Настройка**: поле в `state/prefs.ts` + значение по умолчанию; читать `useStore(prefs)`.
- **Жест**: `engine/gestures.ts` (чистый, с тестом), действие — новым методом `EngineHost`.
- **Фон из PDF/картинки**: рисовать в `Scene.paintRegion` после бумаги; `page.background` уже читается и пишется.

## Правила холста (не ломать — это защита от лагов и пропаж)

- Пока перо на экране: никаких перерисовок Preact по каждой точке, никакого сохранения, дорисовывается только новый отрезок.
- Готовые штрихи — только через `Scene`/тайлы и кэш `Path2D`; кэши по объекту штриха (`WeakMap`).
- Брать `getCoalescedEvents`; предсказанные точки рисовать временно, не хранить.
- `pointercancel` = конец штриха, а не отмена. `touch-action: none` и `preventDefault` на touch-событиях.
- Canvas ≤ 16,7 Мп; ненужные обнулять (`release`). Во время масштабирования — CSS `transform`, чётко после жеста.
- Тяжёлое (сжатие, экспорт) — в воркер, передавая готовый буфер, а не объект страницы: клонирование объекта занимает основной поток.
- При сдвиге новые тайлы рисуются в пределах бюджета кадра, остальные временно показаны цветом бумаги; соседние готовятся в простое.
- Стирание и отмена перерисовывают только изменившийся прямоугольник тайла.

## Ещё нет

Фигуры, оглавление.
Не проверено на живом iPad: задержка, наклон/азимут Pencil, `desynchronized`, Scribble.
Не проверено на настоящем `.inkpad` из Android (тесты — по описанию формата).

## PDF и экспорт

`pdf/` — pdf.js (грузится по требованию), кэш картинок фона `PageImages` (видимые не вытесняются, у вытесненных остаётся превью).
`export/` — диапазоны, области, растр → PDF/PNG/JPEG, Web Share. UI: `SendSheet`, `PdfPane`, `library/FileActions`, стили `ui/docs.css`.
Страница с фоном всегда светлая (и в тёмной теме). PDF в экспорте — растровый (JPEG на страницу).
