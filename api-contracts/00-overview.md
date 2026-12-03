# 00 — Общие правила API

Контракты в этой папке — **источник правды** для `back/` и `front/`. Любое изменение API начинается с правки контракта.

## База

- Префикс: `/api/v1`
- Формат: JSON, `Content-Type: application/json; charset=utf-8` (исключение — `GET /librus/attachments`, бинарный поток).
- Даты: `YYYY-MM-DD`; моменты времени: ISO-8601 UTC (`2026-12-03T10:15:00.000Z`).
- Строки от Librus/MZDiK отдаются как есть (польский язык), без перевода.

## Авторизация

Защищённые эндпоинты требуют заголовок:

```
Authorization: Bearer <token>
```

`token` — 342 символа base64url (256 случайных байт), выдаётся `POST /auth/login`.
Нет заголовка / неверный / истёкший токен → `401 UNAUTHORIZED`. Клиент обязан удалить токен и показать экран входа.

## Формат ошибки

Любой ответ с кодом ≥ 400 (кроме бинарных) имеет вид:

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Human readable message (EN)",
    "details": {}
  }
}
```

`details` — необязательное поле (например, список невалидных полей).

| HTTP | `code` | Когда |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Неверные параметры запроса. `details.fields: { [name]: reason }` |
| 401 | `UNAUTHORIZED` | Нет/неверный/истёкший токен сессии |
| 401 | `INVALID_CREDENTIALS` | Librus отклонил логин/пароль (только `/auth/login`) |
| 401 | `LIBRUS_REAUTH_FAILED` | Сохранённые учётные данные больше не подходят (пароль сменён). Сессия удалена, клиент → экран входа |
| 404 | `NOT_FOUND` | Ресурс/маршрут не найден |
| 429 | `RATE_LIMITED` | Превышен лимит. Заголовок `Retry-After` (сек) |
| 502 | `LIBRUS_UNAVAILABLE` | Librus или все прокси недоступны / вернули неожиданный HTML |
| 502 | `BUSES_UNAVAILABLE` | Сервис MZDiK недоступен |
| 500 | `INTERNAL` | Непредвиденная ошибка (подробности только в логах сервера) |

## Заголовки ответа

- Все `/librus/*` и `/auth/*`: `Cache-Control: no-store`.
- `/buses/*`: `Cache-Control: public, max-age=15` для отправлений, `max-age=3600` для списка остановок.

## Лимиты

| Группа | Лимит | Ключ |
|---|---|---|
| `POST /auth/login` | 5 / 15 мин | IP |
| `/librus/*` | 60 / мин | сессия |
| `/buses/*` | 120 / мин | IP |

## Healthcheck

`GET /api/v1/health` → `200 { "status": "ok", "db": true }` (или `503 { "status": "degraded", "db": false }`).
