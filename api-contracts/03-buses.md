# 03 — Buses (MZDiK Radom)

Публичные эндпоинты, без авторизации. Лимит 120 запросов/мин на IP.

Источники:
- список остановок — `STOPS.json` (698 записей `{ id, name }`, загружается в память при старте);
- онлайн-отправления — SOAP `CNR_GetRealDepartures` на `http://rkm.mzdik.radom.pl/PublicService.asmx` (см. `BUSES.md`).

Токены MZDiK (`cookieToken` = `ASP.NET_SessionId`, `requestToken` = параметр `s`) **получает и хранит сервер**, клиенту они не отдаются. При ответе без `CNR_GetRealDeparturesResult` (токен протух) бэкенд обновляет токены и повторяет запрос один раз. Обновление токенов — single-flight: параллельные запросы с одним протухшим токеном вызывают только одно обновление.

---

## GET `/api/v1/buses/stops?q=&limit=`

| Параметр | По умолчанию | Правила |
|---|---|---|
| `q` | `""` | строка ≤ 64; без `q` — все остановки |
| `limit` | `50` | 1–1000 |

Поиск: без учёта регистра и польских диакритиков (`ą→a`, `ł→l`, `ż/ź→z`, …), все слова запроса должны входить в название. Сортировка: сначала совпадения с начала названия, затем по алфавиту (`pl` collation).

```json
{
  "total": 3,
  "items": [
    { "id": "5", "name": "Warszawska / Barlickiego" },
    { "id": "13", "name": "Warszawska / Barlickiego" }
  ]
}
```

> Одинаковые названия с разными `id` — это разные стороны улицы (разные направления).

`Cache-Control: public, max-age=3600`.

## GET `/api/v1/buses/stops/:id/departures`

`id` — должен существовать в `STOPS.json`, иначе `404 NOT_FOUND`.

```json
{
  "stop": { "id": "5", "name": "Warszawska / Barlickiego" },
  "fetchedAt": "2026-12-03T10:15:00.000Z",
  "departures": [
    { "line": "5", "direction": "Firlej", "inText": "3 min", "time": "10:18", "inMinutes": 3, "live": true, "order": 37080 },
    { "line": "3", "direction": "Idalin", "inText": "10:29", "time": "10:29", "inMinutes": 14, "live": false, "order": 37100 }
  ]
}
```

| Поле | Тип | Источник в SOAP |
|---|---|---|
| `line` | string | `R@nr` |
| `direction` | string | `R@dir` |
| `inText` | string | Что показать крупно: «N min» (онлайн-прогноз, `0` → «<1 min») или «HH:MM» (только расписание) |
| `time` | string \| null | Время отправления `HH:MM` по Радому. Для онлайн-прогноза = сейчас + `inMinutes` |
| `inMinutes` | number \| null | Минут до отправления (через полночь считается правильно) |
| `live` | boolean | `true` — прогноз MZDiK по GPS, `false` — время из расписания |

MZDiK отдаёт два формата в `S@tm` / `S@t`, бэкенд их нормализует: онлайн — `tm="16 min"`, `t="16 min"` (или `t="<1min"`, `tm=">>"`); по расписанию — `tm="29"` (**только минуты часа**), `t="21:29"`.
| `order` | number | `S@s` — ключ сортировки (по возрастанию) |

- `departures` отсортированы по `order`; пустой массив, если отправлений нет.
- Бэкенд кеширует результат на 15 с на остановку.
- `stop.name` берётся из ответа MZDiK, при отсутствии — из `STOPS.json`.

`Cache-Control: public, max-age=15`. Ошибки: `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `429 RATE_LIMITED`, `502 BUSES_UNAVAILABLE`.
