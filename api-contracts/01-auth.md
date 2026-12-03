# 01 — Auth

## POST `/api/v1/auth/login`

Логинится в Librus Synergia (через SOCKS5-прокси) и создаёт зашифрованную сессию.

**Request**

```json
{ "login": "1234567u", "password": "secret" }
```

| Поле | Тип | Правила |
|---|---|---|
| `login` | string | trim, 1–64 символа |
| `password` | string | 1–256 символов, не trim |

**200 OK**

```json
{
  "token": "<342 chars base64url>",
  "expiresAt": "2027-01-02T10:00:00.000Z",
  "user": {
    "nameSurname": "Jan Kowalski",
    "class": "2 B",
    "login": "1234567u"
  }
}
```

`user` — best effort: если страница «informacja» не распарсилась, поля — пустые строки, логин всё равно успешен.

**Ошибки:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`, `502 LIBRUS_UNAVAILABLE`.

### Что хранит сервер

| Колонка | Значение |
|---|---|
| `id` | `hex(SHA-256(token))` |
| `payload` | `AES-256-GCM(key=HKDF-SHA256(token, SESSION_PEPPER, "multitool/session/v1"))` от `{ v:1, login, password, cookies, proxy }` |
| `created_at`, `last_used_at`, `expires_at` | timestamps |

Токен в открытом виде на сервере не хранится и не логируется.

---

## POST `/api/v1/auth/logout`

Auth: Bearer. Удаляет сессию.

**204 No Content.** Идемпотентно: неизвестный токен → тоже `204`.

---

## GET `/api/v1/auth/session`

Auth: Bearer. Проверка, что токен жив (без обращения к Librus). Продлевает скользящее окно.

**200 OK**

```json
{ "createdAt": "2026-12-03T10:00:00.000Z", "expiresAt": "2027-01-02T10:00:00.000Z" }
```

**Ошибки:** `401 UNAUTHORIZED`.
