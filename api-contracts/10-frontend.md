# 10 — Контракт фронтенда

Что фронтенд (`front/`) обязан делать и на что может рассчитывать. Бэкенд-контракты — файлы `00`–`03`.

## Стек

React 18 + React Router 6 + Vite. Без UI-фреймворков и без сторонних скриптов/шрифтов с CDN (CSP `script-src 'self'`). Язык интерфейса — польский, все строки в `src/i18n.js`.

Дизайн — нативный iOS (Human Interface Guidelines): системный шрифт SF (`-apple-system`), системные цвета UIKit со светлой и тёмной темой, inset grouped списки, большой заголовок, сворачивающийся в полупрозрачную панель, нижняя панель вкладок, листы (sheets) вместо модальных окон. Компоненты — `src/components/ios.jsx`, стили — `src/styles.css`.

## Хранилище браузера

| Ключ `localStorage` | Тип | Содержимое |
|---|---|---|
| `mt.token` | string | Токен сессии. Пишется только после успешного `/auth/login`, удаляется при logout и при любом `401` |
| `mt.user` | JSON | `user` из ответа логина (для шапки, без похода в сеть) |
| `mt.favStops` | JSON `string[]` | id избранных остановок, порядок = порядок показа, максимум 10 |
| `mt.pinnedBuses` | JSON `{ stopId, line, direction }[]` | Автобусы, закреплённые на экране Start (остановка + линия + направление), максимум 12. Невалидные записи отбрасываются при чтении |
| `mt.installDismissed` | `"1"` | Баннер «Dodaj do ekranu początkowego» закрыт на Start/Autobusy (строка в «Więcej» остаётся) |
| `mt.theme` | `"light"` / `"dark"` (нет ключа = автоматически) | Тема из «Więcej → Wygląd». Применяется до первого рендера как `data-theme` на `<html>`; все тёмные стили — и в `@media (prefers-color-scheme: dark)` под `:root:not([data-theme="light"])`, и под `:root[data-theme="dark"]`. Мета-теги `theme-color` переключаются вместе с темой |
| `mt.homeAttendance` | `"1"` / `"0"` | Виджет frekwencji на Start (по умолчанию показан; `"0"` — скрыт переключателем «Więcej → Ekran Start → Frekwencja») |

Пароль **никогда** не сохраняется во фронтенде (ни в storage, ни в state после отправки формы).

## HTTP-клиент (`src/api/client.js`)

- Единственное место с `fetch`. Базовый путь `/api/v1` (в dev — прокси Vite на `:3000`).
- Добавляет `Authorization: Bearer <mt.token>` ко всем `/auth/logout`, `/auth/session`, `/librus/*`.
- Ответ `!ok` → бросает `ApiError { status, code, message, details }` из тела `error` (если тела нет — `code: "NETWORK"`/`"INTERNAL"`).
- `401` с кодами `UNAUTHORIZED` или `LIBRUS_REAUTH_FAILED` на защищённом маршруте → очищает `mt.token`/`mt.user` и вызывает подписчиков `onUnauthorized` (редирект на `/login`).
- `429` → показывает сообщение «Zbyt wiele zapytań, spróbuj za N s» (N из `Retry-After`).

## Маршруты

| Путь | Доступ | Вкладка | Экран | Эндпоинты |
|---|---|---|---|---|
| `/login` | гость | Zaloguj | Логин/пароль, пояснение о хранении данных | `POST /auth/login` |
| `/` | auth | Start | «Nowe w Librusie»: для каждого раздела со счётчиком Librus — его N (до 3) новейших записей из `/librus/activity` со ссылкой на саму запись; если записей нет или запрос не удался — строка со счётчиком, как раньше; «Wszystkie zmiany» → `/activity`. Виджеты (счастливый номер, следующий урок, frekwencja за текущий семестр — число отметок каждого типа, ссылка на `/absences`; все избранные остановки (★, до 10): одна — плитка на всю ширину с 3 ближайшими отъездами и направлением; несколько — по плитке на остановку в пол-ширины, только номер линии и время, без направления; время по расписанию белым, онлайн — зелёным), «Nowe w Librusie», уроки на сегодня | `/librus/overview`, `/librus/timetable`, `/librus/absences`, `/buses/stops/:id/departures` |
| `/timetable?from=` | auth | Plan lekcji | Полоса дней недели (как в Календаре iOS), уроки выбранного дня; свайп влево/вправо в любом месте экрана (список, заголовок, полоса дней; кроме 20 px у краёв, нижней панели и открытого листа) — следующий/предыдущий день (список едет за пальцем без перерисовки; направление по первым 8 px, до 45° — горизонталь; переключение от 60 px или быстрым движением; выходные без уроков пропускаются; переход через границу недели загружает её, пока она грузится — индикатор, а не день старой недели; вертикальная прокрутка не мешает, `touch-action: pan-y`); идущий сейчас урок (только сегодня, по часам урока, обновление раз в минуту, без отменённых) выделен карточкой с отступом и тенью в цвете предмета — так же в «Dzisiejsze lekcje» на Start; справа у урока — отметка посещаемости («obecny», «nieobecny», «spóźniony»…) и события Terminarza («Kartkówka», «Sprawdzian»; под учителем — тема, по нажатию — лист с деталями). Событие ставится на урок, идущий во время `timeFrom`, иначе на первый урок того же предмета; остальные (wycieczka…) — в группе «Wydarzenia» над уроками | `/librus/timetable`, `/librus/absences`, `/librus/events` |
| `/grades` | auth | Oceny | Сегменты «Semestr 1/2», оценки-пилюли, лист с деталями | `/librus/grades`, `/librus/grades/:id` |
| `/buses` | все | Autobusy | Поиск, избранные, все остановки | `/buses/stops` |
| `/buses/:id` | все | Autobusy | Табло остановки, звезда «в избранное» | `/buses/stops/:id/departures` |
| `/more` | auth | Więcej | Список разделов, «Ekran Start» (frekwencja), «Wygląd» (Automatyczny / Jasny / Ciemny), установка, аккаунт и выход | `/librus/overview` (бейджи) |
| `/activity` | auth | Aktywność (вкладка) | Сверху «Zmiany w planie» (`changes`: odwołane, zastępstwa, nieobecni nauczyciele на 2 недели). Ниже лента изменений по дням («Dziś», «Wczoraj», дата): оценки, записи в Terminarzu, nieobecności, zadania domowe, ogłoszenia. В строке: что (иконка в цвете вида, у оценки — сама оценка), подробности, кто добавил, справа время. Нажатие открывает саму запись (см. «Прямые ссылки») | `/librus/activity` |
| `/homework` | auth | Więcej | «Zadania domowe», **только просмотр** (сдавать задания нельзя). Один запрос за учебный год (с 1 сентября до +60 дней; раньше 1 сентября Synergia фильтр не принимает), делится на сегменты «Do zrobienia» (срок сегодня или позже, ближайшие сверху, «dziś / jutro / za N dni») и «Minione» (срок прошёл, новые сверху); фильтр по предмету; лист с текстом задания | `/librus/homework*` |
| `/absences` | auth | Więcej | Сегменты «Procent obecności / Nieobecności» и «Semestr 1 / Semestr 2 / Cały rok». Проценты: кольцо с общей посещаемостью, счётчики, список предметов (худшие сверху) с полосой. Список: дни с отметками кроме `ob` (до 3 отметок — справа, больше — строкой под датой, чтобы не сжимать предметы), лист с деталями отметки | `/librus/absences` |
| `/calendar` | auth | Więcej | Месяц, события по дням, лист с деталями | `/librus/calendar*` |
| `/messages?tab=&id=` | auth | Więcej | Сегменты «Odebrane / Wysłane / Ogłoszenia», письмо, вложения | `/librus/messages*`, `/librus/announcements`, `/librus/attachments` |

Панель вкладок: для гостя — «Autobusy» и «Zaloguj», после входа — Start / Plan lekcji / Oceny / Aktywność / Autobusy / Więcej.

\* `/librus/me` — если `mt.user` уже есть, не обязателен.

Неавторизованный пользователь на auth-маршруте → редирект на `/login?next=<путь>`. Раздел «Autobusy» доступен без входа.

## Поведение

- Каждая страница показывает три состояния: загрузка (skeleton/спиннер), ошибка (текст по `code` + кнопка «Spróbuj ponownie»), данные. Пустые данные — явный текст «Brak danych».
- **Закреплённые автобусы.** На экране остановки (`/buses/:id`) вошедший пользователь нажимает на отправление → action sheet «Przypnij do ekranu Start» / «Odepnij z ekranu Start». Закреплённые линии помечены значком булавки и перечислены в секции «Przypięte do ekranu Start» с кнопкой «Odepnij». На Start записи идут парами в порядке закрепления: каждая пара — один виджет из двух строк (номер линии и крупно ближайший отъезд, без направления и остановки; строка ведёт на свою остановку). Если записей нечётное число, последняя — полный виджет: линия, направление, остановка, крупно ближайший отъезд (`inText`), ниже его время и время следующего. Если виджетов нечётное число, рядом плитка «+». Время по расписанию (`live: false`) — белым, онлайн-прогноз — зелёным. Отправление совпадает с записью по `line` и `direction`. Виджеты одной остановки делят один запрос `/departures` (ответ переиспользуется 5 с). Если отправлений нет — «Brak odjazdów w najbliższym czasie» (в строке пары — «–»). Лимит 12, при превышении — сообщение.
- **Отметка у урока в «Plan lekcji».** В расписании нет номеров уроков, поэтому отметка сопоставляется по дате и предмету: k-й урок предмета в этот день ↔ k-я отметка этого предмета (по `lessonNo`). Отменённые уроки и уроки без отметки остаются без метки. Ошибка `/absences` только скрывает метки.
- Табло автобусов автообновляется каждые 20 с, пока вкладка видима (`document.visibilityState === "visible"`).
- Скачивание вложения: `fetch` с Bearer → `blob` → временная ссылка `URL.createObjectURL` (токен не попадает в URL).
- Текст из Librus выводится только как текст (никакого `dangerouslySetInnerHTML`), переносы строк — CSS `white-space: pre-line`.
- Мобильная вёрстка в приоритете (ширина от 360 px), одна колонка до 680 px на любых экранах, нижняя панель вкладок всегда. Учитываются `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast`, safe-area iPhone.

## Сообщения об ошибках (по `error.code`)

| code | Текст |
|---|---|
| `INVALID_CREDENTIALS` | Nieprawidłowy login lub hasło |
| `LIBRUS_UNAVAILABLE` | Librus jest teraz niedostępny. Spróbuj za chwilę |
| `LIBRUS_REAUTH_FAILED` | Sesja wygasła — zaloguj się ponownie |
| `UNAUTHORIZED` | Sesja wygasła — zaloguj się ponownie |
| `BUSES_UNAVAILABLE` | Nie udało się pobrać odjazdów |
| `RATE_LIMITED` | Zbyt wiele zapytań, spróbuj za chwilę |
| `VALIDATION_ERROR` | Nieprawidłowe dane |
| `NOT_FOUND` | Nie znaleziono |
| прочие | Coś poszło nie tak |

## PWA: установка на главный экран

- `public/manifest.webmanifest` (`display: standalone`, иконки 192/512 + maskable 512, ярлыки «Autobusy» и «Plan lekcji»), `apple-touch-icon` 180×180 и мета-теги `apple-mobile-web-app-*` для iOS. Исходник иконки — `icons/icon.png` в корне проекта (1254×1254); из него сделаны `public/icons/*.png` (192, 512, maskable 512, apple-touch 180, favicon 32/64).
- **Кнопка установки** (`src/components/Install.jsx`, логика — `src/lib/install.js`):
  - Chrome / Edge / Android: событие `beforeinstallprompt` перехватывается при старте (`initInstall()` до рендера React), по кнопке «Dodaj» вызывается системный диалог;
  - iPhone / iPad (Safari, нет API установки): лист с тремя шагами «Udostępnij → Do ekranu początkowego → Dodaj»;
  - уже установлено (`display-mode: standalone` или `navigator.standalone`) или браузер не умеет устанавливать — кнопка не показывается.
  - Места: закрываемый баннер на Start (и на «Autobusy» для гостя), постоянная строка «Aplikacja → Dodaj do ekranu początkowego» в «Więcej».
- **Service worker** (`sw/sw.js` → собирается в `dist/sw.js` плагином в `vite.config.js`, регистрируется только в production):
  - precache оболочки: `index.html`, JS/CSS с хешем, иконки, manifest; версия кэша = хеш содержимого сборки, старые кэши удаляются при активации;
  - навигация: сеть, офлайн — закэшированный `index.html`;
  - `GET /api/v1/buses/stops` без `q` — stale-while-revalidate (публичные данные);
  - **никогда не кэшируются**: `/api/v1/auth/*`, `/api/v1/librus/*` (личные данные ученика) и `/departures` (должны быть живыми).
- Бэкенд отдаёт `sw.js` и `manifest.webmanifest` с `Cache-Control: no-cache`, файлы `/assets/*` — `max-age=31536000, immutable`.

## Прямые ссылки на запись

Из «Aktywność» и «Nowe w Librusie» (`lib/links.js`, `linkFor`). Экран открывает лист записи, когда данные загружены, и убирает эти параметры из адреса (`replace`), чтобы «назад» и перезагрузка не открывали его снова.

| Запись | Адрес | Что открывается |
|---|---|---|
| оценка | `/grades?grade=<id>&s=<1|2>&v=<оценка>&subject=` | нужный семестр и лист оценки; если id не найден среди оценок страницы — лист по `v`/`subject` |
| посещаемость | `/absences?entry=<id>&date=` | вид «Nieobecności», семестр записи, лист отметки |
| событие Terminarza | `/timetable?from=<date>&day=<date>&event=<id>` | этот день и лист события |
| задание | `/homework?id=<id>` | «Do zrobienia» или «Minione» и лист задания |
| объявление | `/messages?tab=announcements` | список объявлений |
| изменение плана | `/timetable?from=<date>&day=<date>` | этот день |

## Контакты

«Więcej → Pomoc i kontakt»: E-mail `me@inot.dev` (`mailto:`), Telegram `@devinot` (`https://t.me/devinot`), GitHub `IIIAMnUHb/leebrus`; внешние ссылки — новая вкладка, `rel="noopener noreferrer"`. На экране входа — строка «Problem z logowaniem? Napisz:» с e-mail и Telegram. Адреса — в `lib/contact.js`.
