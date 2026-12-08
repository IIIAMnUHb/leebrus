# 02 — Librus

Все эндпоинты: `Auth: Bearer`, `Cache-Control: no-store`, лимит 60 запросов/мин на сессию.
Общие ошибки для всех: `401 UNAUTHORIZED`, `401 LIBRUS_REAUTH_FAILED`, `429 RATE_LIMITED`, `502 LIBRUS_UNAVAILABLE`.

Данные — результат скрейпинга HTML (`librus-api`), нормализованные в `back/src/librus/mappers.js`. Строки — как в Librus (польский). Поля, которые не удалось распарсить, приходят как `""` / `null`, а не отсутствуют.

Бэкенд кеширует ответы на 60 с в памяти на сессию (ключ — путь+query), чтобы не нагружать Librus.

---

## GET `/librus/me`

```json
{
  "student": { "nameSurname": "Jan Kowalski", "class": "2 B", "index": "12", "educator": "Anna Nowak" },
  "account": { "nameSurname": "Jan Kowalski", "login": "1234567u" }
}
```

## GET `/librus/overview`

```json
{
  "luckyNumber": 17,
  "notifications": { "grades": 2, "absence": 0, "inbox": 1, "announcements": 0, "calendar": 3, "homework": 1 }
}
```

`luckyNumber: number | null`. Счётчики — неотрицательные целые (0, если не распарсилось).

## GET `/librus/timetable?from=YYYY-MM-DD`

`from` — любая дата недели (необязателен, по умолчанию сегодня). Бэкенд выравнивает на понедельник; `to` = воскресенье.

```json
{
  "from": "2026-11-30",
  "to": "2026-12-06",
  "hours": ["08:00 - 08:45", "08:55 - 09:40"],
  "days": [
    {
      "weekday": 1,
      "date": "2026-11-30",
      "lessons": [
        {
          "subject": "Matematyka",
          "teacher": "Anna Nowak",
          "room": "12",
          "time": "08:00 - 08:45",
          "cancelled": false,
          "flag": "zastępstwo",
          "original": { "subject": "Fizyka", "teacher": "Jan Zieliński", "room": "5", "time": "08:00 - 08:45" }
        },
        null
      ]
    }
  ]
}
```

- `days` — всегда 7 элементов, `weekday` 1 = понедельник … 7 = воскресенье.
- `lessons[i]` соответствует `hours[i]`; `null` — окно.
- `flag: string | null` («odwołane», «zastępstwo», …); `original: Lesson | null` — заменённый урок.

Ошибки: `400 VALIDATION_ERROR` при неверном `from`.

## GET `/librus/events?from=`

События Terminarza (kartkówki, sprawdziany, wycieczki…) за неделю (пн–вс), в которую попадает `from` (по умолчанию сегодня). Для плана уроков.

Источник, как в Szkolny.eu: JSON API `HomeWorks` + `HomeWorks/Categories` через шлюз Synergia (названия — `Subjects`, `Users`). Если шлюз недоступен — страница календаря Synergia за затронутые месяцы, текст ячеек разбирается эвристически (`Rodzaj:`, `Przedmiot:`, `Opis:`, `Nr lekcji:`, «Sprawdzian: Matematyka»).

```json
[
  { "id": 41, "date": "2026-12-04", "lessonNo": 2, "timeFrom": "08:55", "subject": "Matematyka",
    "category": "kartkówka", "content": "Funkcja kwadratowa", "teacher": "Anna Nowak" }
]
```

- `lessonNo`, `timeFrom` — `null`, если неизвестны; `subject`, `content`, `teacher` — `""`.
- Сортировка: дата, затем номер урока.

## GET `/librus/activity?days=`

Ответ: `{ "items": [...], "changes": [...] }`.

**`items`** — лента «Aktywność»: что добавили в Librus за последние `days` дней (1–120, по умолчанию 30), новые сверху, не больше 200 записей. Только JSON API через шлюз Synergia (у HTML-страниц нет времени добавления). У каждой записи `ref` — id, по которому её открывают другие экраны (у оценки ещё `semester`):

| `kind` | Источник | `at` (когда добавлено) | `by` | `title` / `detail` | `date` |
|---|---|---|---|---|---|
| `grade` | `Grades` + `Grades/Categories` | `AddDate` | `AddedBy` | оценка / категория; плюс `final`, `proposed` | день оценки |
| `event` | `HomeWorks` + `HomeWorks/Categories` | `AddDate` | `CreatedBy` | категория (kartkówka…) / тема | день события |
| `attendance` | `Attendances` + `Attendances/Types` (без присутствия) | `AddDate` | `AddedBy` | символ (nb) / название; плюс `attendance` (вид), `lessonNo` | день урока |
| `homework` | `HomeWorkAssignments` | `Date` | `Teacher` | тема / текст | срок |
| `notice` | `SchoolNotices` | `CreationDate` | `AddedBy` | заголовок / текст | начало |

```json
[
  { "id": "event:41", "kind": "event", "at": "2026-12-04T07:58:30", "by": "Anna Nowak", "subject": "Matematyka",
    "title": "kartkówka", "detail": "Funkcja kwadratowa", "date": "2026-12-04" }
]
```

- `at` — местное время Варшавы `YYYY-MM-DDTHH:MM:SS` (как его отдаёт Librus); у `homework` только дата (`T00:00:00`).
- Имена: `Subjects`, `Users`, `Lessons`. Если не отвечает один источник — пропадает только его часть; если не отвечает ни один — `502 LIBRUS_UNAVAILABLE`.

**`changes`** — изменения на сегодня и 13 дней вперёд, по дате (Librus не сообщает, когда изменение внесли):

| `kind` | Источник | Поля |
|---|---|---|
| `cancelled` | план уроков Synergia (как «Plan lekcji») | `date`, `lessonNo` (индекс в `hours`), `hour`, `subject`, `teacher`, `note` (метка Librus) |
| `substitution` | то же, урок с `original` | плюс `original: { subject, teacher }` |
| `changed` | то же, урок только с меткой | `note` |
| `teacherAbsent` | JSON API `TeacherFreeDays` + `Users` (как Szkolny.eu) | `date`, `dateTo`, `timeFrom`/`timeTo` (`HH:MM` или `null`), `teacher`, `note` |

`TeacherFreeDays` недоступен → только изменения плана.

```json
{ "id": "lesson:2026-12-08:2", "kind": "cancelled", "date": "2026-12-08", "dateTo": null, "lessonNo": 2,
  "hour": "09:50 - 10:35", "subject": "Fizyka", "teacher": "Jan Zieliński", "original": null, "note": "odwołane" }
```

## GET `/librus/grades`

```json
{
  "subjects": [
    {
      "subject": "Matematyka",
      "semesters": [
        {
          "grades": [{ "id": 123, "value": "5", "info": "Kategoria: sprawdzian\nData: 2026-10-01 ..." }],
          "tempAverage": null, "average": null,
          "computedAverage": 4.1, "finalGrade": "4", "proposedGrade": null
        },
        { "grades": [], "tempAverage": null, "average": null, "computedAverage": null, "finalGrade": null, "proposedGrade": null }
      ],
      "tempAverage": null,
      "average": null
    }
  ],
  "summary": {
    "source": "api",
    "semesters": [
      { "average": 3.87, "expected": 3.67, "subjects": 9 },
      { "average": null, "expected": null, "subjects": 0 }
    ]
  }
}
```

- `subjects[].semesters` — ровно 2 элемента (I и II семестр). Оценки (`grades`) — со страницы Synergia (librus-api).
- `tempAverage` / `average` — средние, которые показывает сам Librus (`null`, если школа их скрывает).
- `computedAverage` — взвешенная средняя из REST API Librus, считается как в Szkolny.eu:
  - значения: `"4"` = 4, `"4+"` = 4,5, `"4-"` = 3,75; не-числа (`np`, `+`, `-`, `bz`…) имеют вес 0;
  - вес = `Weight` категории (`Grades/Categories`), если `CountToTheAverage`, иначе 0;
  - учитываются только обычные оценки (`IsConstituent`); средняя = Σ значение·вес / Σ вес, 2 знака;
  - если ни у одной оценки семестра нет веса (у категорий школы нет `Weight`), — простая средняя числовых оценок.
- `finalGrade` / `proposedGrade` — семестровая и предложенная оценки (`IsSemester` / `IsSemesterProposition`).
- `summary.semesters[i]`:
  - `average` — среднее по предметам от (`computedAverage` ?? `average` ?? `tempAverage`);
  - `expected` — «przewidywana średnia»: среднее по предметам от (`finalGrade`, иначе средняя, округлённая по правилу Szkolny: дробная часть ≥ 0,75 → вверх);
  - `subjects` — сколько предметов вошло;
  - `weighted` — была ли хоть одна средняя взвешенной (иначе это простые средние).
- `summary.source`: `"api"` — средние посчитаны по REST API; `"librus"` — REST недоступен, взяты средние Librus.

## GET `/librus/grades/:id?kind=regular|point`

`id` — целое > 0. `kind` по умолчанию `regular`.

```json
{
  "grade": "5", "category": "sprawdzian", "date": "2026-10-01", "teacher": "Anna Nowak",
  "lesson": "Matematyka", "inAverage": true, "multiplier": "2", "user": "Anna Nowak", "comment": ""
}
```

`inAverage: boolean | null`, `multiplier: string | null` (у некоторых оценок отсутствуют). Не найдено → `404 NOT_FOUND`.

## GET `/librus/absences`

Вся frekwencja за учебный год: отметки по дням, разбитые на семестры, и посчитанная посещаемость.

Источник, как в Szkolny.eu: JSON API Librus (через шлюз `synergia.librus.pl/gateway/api/2.0`, авторизация — cookie `oauth_token` из `/refreshToken` по сессии Synergia) `Attendances` + `Attendances/Types` (+ `Lessons`, `Subjects`, `Users` для названий). Семестр берётся из поля `Semester` отметки. Если REST API отказал (не сетевая ошибка), используется разбор HTML-страницы `przegladaj_nb/uczen` (`source: "html"`).

```json
{
  "source": "api",
  "semesters": [
    [
      {
        "date": "2026-10-05",
        "entries": [
          {
            "id": 5068489, "type": "u", "kind": "excused", "category": "Nieobecność usprawiedliwiona",
            "subject": "Fizyka", "lessonNo": 3, "teacher": "Jan Zieliński", "topic": "Ruch jednostajny", "trip": false
          }
        ]
      }
    ],
    []
  ],
  "stats": {
    "presenceListed": true,
    "semesters": [Stats, Stats],
    "year": Stats
  }
}
```

`Stats`:

```json
{
  "lessons": 412, "present": 398, "absent": 14, "excused": 10, "late": 3, "released": 6,
  "percent": 96.6,
  "subjects": [
    { "subject": "Fizyka", "lessons": 40, "present": 37, "absent": 3, "excused": 2, "late": 0, "percent": 92.5 }
  ]
}
```

- `semesters` — 2 массива (I, II) дней, **новые сверху**, отметки дня — по `lessonNo`. В HTML-режиме семестр определяется по заголовкам «Okres 1/2», без них — по дате (сентябрь–январь → I).
- `type` — символ Librus (`Short` типа: `ob`, `nb`, `u`, `sp`, `zw`, … или свой символ школы). `category` — полное название типа.
- `kind` — базовый тип (как `Attendance.TYPE_*` в Szkolny): `present` | `late` | `absent` | `excused` | `released` | `unknown`. В REST-режиме — из `StandardType.Id` типа (1 → absent, 2 → late, 3 → excused, 4 → released, иначе present). В HTML-режиме — по символу, затем по названию.
- `subject`, `lessonNo`, `teacher`, `topic`, `trip` — `null`/`false`, если источник их не дал. `id` — ключ записи (настоящий id Synergia только в HTML-режиме).
- `stats.*.lessons` — все отметки, кроме `unknown`. `present = present + late + released` (как в Szkolny), `absent = absent + excused`; `late`, `excused`, `released` — отдельные счётчики. `percent = present / lessons · 100`, 1 знак, `null` при 0 уроков.
- `subjects` — по предмету (без предмета → `"Inne"`), худшие сверху.
- `stats.presenceListed: false` — нет ни одной отметки присутствия (школа их не показывает) → все `percent` = `null`.

## GET `/librus/homework?subjectId=&from=&to=`

Только чтение модуля «Zadania domowe». Источник, как в Szkolny.eu:

1. JSON API `HomeWorkAssignments` через шлюз Synergia (как frekwencja): весь учебный год сразу, с текстом задания (`content`); предмет — `Subject` или `Lesson → Subject`, учитель — `Teacher` → `Users`. Фильтр `subjectId` здесь не применяется (фронт фильтрует по названию предмета сам), `from`/`to` фильтруют по сроку.
2. Если шлюз недоступен — HTML `moje_zadania` с фильтром Synergia (`content: null`, текст — через `/homework/:id`). Строки без ссылки `podglad/<id>` пропускаются. Synergia не принимает `from` раньше начала учебного года.


| Параметр | По умолчанию | Правила |
|---|---|---|
| `subjectId` | `-1` (все) | целое |
| `from` | сегодня − 14 дней | `YYYY-MM-DD` |
| `to` | сегодня + 30 дней | `YYYY-MM-DD`, `to ≥ from`, диапазон ≤ 366 дней |

```json
[
  { "id": 257478, "subject": "Matematyka", "teacher": "Anna Nowak", "title": "Zadania 1-5",
    "type": "Zadanie domowe", "from": "2026-12-01", "to": "2026-12-08", "status": "", "content": "str. 45, zad. 1–5" }
]
```

## GET `/librus/homework/:id`

```json
{ "teacher": "Anna Nowak", "title": "Zadania 1-5", "type": "Zadanie domowe",
  "from": "2026-12-01", "to": "2026-12-08", "content": "Strona 45, zadania 1-5" }
```

## GET `/librus/calendar?month=1..12&year=YYYY`

По умолчанию — текущий месяц.

```json
[
  { "id": 4242342, "date": "2026-12-10", "title": "Sprawdzian: Matematyka", "info": "Nr lekcji: 3\n..." }
]
```

`id: number | null` — `null`, если у события нет страницы деталей.

## GET `/librus/calendar/:id`

```json
{ "date": "2026-12-10", "lessonNumber": "3", "teacher": "Anna Nowak", "type": "sprawdzian",
  "subject": "Matematyka", "room": "12", "description": "Funkcje", "added": "2026-12-01", "timespan": "" }
```

## GET `/librus/messages?folder=inbox|sent`

`folder` по умолчанию `inbox`.

```json
[{ "id": 2133726, "user": "Anna Nowak", "title": "Wycieczka", "date": "2026-12-01 10:00:00", "read": true }]
```

## GET `/librus/messages/:folder/:id`

```json
{
  "id": 2133726, "folder": "inbox", "title": "Wycieczka", "user": "Anna Nowak",
  "date": "2026-12-01 10:00:00", "read": true, "content": "Treść wiadomości…",
  "files": [{ "name": "zgoda.pdf", "path": "wiadomosci/pobierz_zalacznik/2133726/555" }]
}
```

Только текст (`content`), HTML сообщения намеренно не отдаётся (XSS).

## GET `/librus/attachments?path=wiadomosci/pobierz_zalacznik/<id>/<id>&name=<file name>`

Ответ — бинарный поток, `Content-Type: application/octet-stream`, `Content-Disposition: attachment; filename*=UTF-8''<name>`.
`path` должен соответствовать `^wiadomosci/pobierz_zalacznik/\d+/\d+$`, иначе `400`.

## GET `/librus/announcements`

```json
[{ "title": "Dzień otwarty", "user": "Dyrekcja", "date": "2026-11-20", "content": "…" }]
```

---

## Planned (не реализовано в v1)

- `GET /librus/messages/receivers`, `POST /librus/messages` — отправка сообщений.
- `DELETE /librus/messages/:id`.
