<div align="center">

<img src="front/public/icons/icon-192.png" width="96" height="96" alt="Leebrus">

# Leebrus

**Librus Synergia и автобусы Радома — в одном приложении, которое выглядит как родное на iPhone.**

### 🌐 [lb.inot.dev](https://lb.inot.dev/) — официальный адрес приложения

<sub>Откройте на телефоне и добавьте на экран «Домой». Попробовать без аккаунта Librus: логин <b>aaa</b>, пароль <b>bbb</b>.</sub>

![Node](https://img.shields.io/badge/Node.js-20.19+-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white)
![Tests](https://img.shields.io/badge/tests-74%20passing-brightgreen)

</div>

<p align="center">
  <img src="docs/screenshots/start.png" width="200" alt="Ekran Start">
  <img src="docs/screenshots/timetable.png" width="200" alt="Plan lekcji z frekwencją">
  <img src="docs/screenshots/grades.png" width="200" alt="Oceny ze średnią semestru">
</p>
<p align="center">
  <img src="docs/screenshots/attendance.png" width="200" alt="Frekwencja">
  <img src="docs/screenshots/stop.png" width="200" alt="Odjazdy z przystanku">
  <img src="docs/screenshots/start-dark.png" width="200" alt="Tryb ciemny">
</p>

<p align="center"><sub>Скриншоты сняты на тестовых данных: ученица и оценки выдуманы.</sub></p>

> [!TIP]
> **Демо без аккаунта Librus** — на [lb.inot.dev](https://lb.inot.dev/). Логин **`aaa`**, пароль **`bbb`** — откроется выдуманная ученица «Zuzanna Wiśniewska, klasa 2 B». Неделя, оценки, frekwencja, Terminarz, задания, сообщения и изменения в плане строятся вокруг сегодняшней даты, поэтому всегда выглядят актуально. Сервер при этом **ни разу не обращается к Librus**; автобусы — настоящие, онлайн.

---

## Что умеет

### 📚 Librus Synergia

| Экран | Что внутри |
|---|---|
| **Start** | Счастливый номер, следующий урок, frekwencja за семестр, закреплённые автобусы, новое в Librus, уроки на сегодня |
| **Plan lekcji** | Неделя как в Календаре iOS, замены и отмены, **у каждого прошедшего урока — отметка посещаемости** («obecny», «nieobecny», «spóźniony»…), **kartkówki и sprawdziany из Terminarza** прямо на уроках |
| **Oceny** | Оценки по семестрам, **средняя за семестр** и «przewidywana średnia na świadectwie», средняя по каждому предмету, семестровые и предложенные оценки |
| **Frekwencja** | Процент посещаемости (кольцо, как в «Активности»), по каждому предмету, список пропусков с деталями; I / II семестр / весь год |
| **Aktywność** | Отменённые уроки, замены и отсутствующие учителя на 2 недели; лента изменений: кто и когда поставил оценку, добавил kartkówkę в Terminarz, отметил nieobecność, задал задание. Нажатие открывает саму запись — как и «Nowe w Librusie» на Start |
| **Zadania domowe** | Только просмотр: «Do zrobienia» с подписью «jutro / za 3 dni» и «Minione», фильтр по предмету, полный текст задания |
| **Terminarz, Wiadomości** | Календарь, сообщения с вложениями, объявления |

### 🚌 Автобусы MZDiK Radom (без входа)

- поиск по 698 остановкам без учёта регистра и польских букв (`zeromskiego` → `Żeromskiego`);
- онлайн-табло: **зелёные минуты** — прогноз по GPS, обычное время — «według rozkładu»;
- **все избранные остановки на экране Start**: одна — широкая плитка с направлениями, несколько — по плитке на остановку, только номер линии и минуты;
- **закреплённые автобусы** (до 12): два складываются в одну плитку — номер линии и минуты.

### 📱 Как приложение

- интерфейс по Human Interface Guidelines: SF-шрифт, системные цвета, светлая и тёмная тема, листы, сворачивающийся заголовок;
- **PWA**: «Dodaj do ekranu początkowego» — системная установка на Android/Chrome и пошаговая инструкция для Safari на iPhone;
- service worker кэширует только оболочку и список остановок. **Данные ученика и табло не кэшируются никогда**.

---

## Быстрый старт

```bash
git clone https://github.com/IIIAMnUHb/leebrus.git
cd leebrus/back
cp .env.example .env
```

Заполните в `back/.env`:

```ini
SESSION_PEPPER=   # node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
POSTGRES_PASSWORD=   # любой надёжный пароль
```

Прокси (необязательно) — не в `.env`, а в папке [`proxies/`](proxies/README.md): `proxies/socks5.txt`, `proxies/http.txt` и/или `proxies/https.txt` (HTTP поверх TLS), по одной на строку (`host:port`, `host:port:user:pass`, `user:pass@host:port`).

Затем из корня репозитория:

```bash
./DEPLOY.sh        # сборка → остановка старой версии → запуск → ожидание healthcheck
```

Приложение откроется на `http://localhost:3000` (порт меняется через `PORT` в `.env`).

> [!IMPORTANT]
> Service worker и установка на главный экран работают только по **HTTPS**. Поставьте перед приложением reverse proxy (nginx, Caddy) с сертификатом и включите `TRUST_PROXY=true`.

<details>
<summary><b>Локальная разработка без Docker-образа</b></summary>

```bash
cd back && docker compose up -d db   # только PostgreSQL
npm install && npm run dev           # бэкенд на :3000

cd ../front
npm install && npm run dev           # фронт на :5173, /api проксируется на :3000
```

Тесты: `cd back && npm test` — 74 теста: шифрование сессий, разбор Librus и MZDiK, frekwencja и средние, релогин и смена прокси, HTTP-уровень, rate limit.

</details>

<details>
<summary><b><code>DEPLOY.sh</code> — параметры</b></summary>

| Команда | Что делает |
|---|---|
| `./DEPLOY.sh` | собрать образ, перезапустить приложение, дождаться `healthy` |
| `./DEPLOY.sh --no-cache` | то же, без кэша Docker |
| `./DEPLOY.sh --all` | перезапустить и PostgreSQL (данные остаются в volume) |

Образ собирается **до** остановки старой версии: если сборка упала, продолжает работать прежняя.

</details>

---

## Безопасность данных учеников

```
login + password ──▶ вход в Librus ──▶ token = randomBytes(256)  ──▶ клиенту (342 символа base64url)
                                          │
                       id  = SHA-256(token)          ← по нему ищется сессия
                       key = HKDF-SHA256(token, SESSION_PEPPER)
                       payload = AES-256-GCM(key, { login, password, cookies, proxy })
```

- **Токен на сервере не хранится.** Утечка базы без токенов бесполезна; токен без `SESSION_PEPPER` — тоже.
- Пароль не логируется; логгер вырезает `password`, `authorization`, `cookie`.
- Строгий CSP (`script-src 'self'`), никаких сторонних скриптов и CDN.
- Rate limit: вход — 5 попыток / 15 мин на IP, Librus — 60 запросов / мин на сессию, автобусы — 120 / мин на IP.
- Ответы с персональными данными — `Cache-Control: no-store`. Выход из аккаунта удаляет сессию безвозвратно.

Все запросы к Librus идут через **SOCKS5-, HTTP- или HTTPS-прокси** из [`proxies/`](proxies/README.md) (файлы в `.gitignore`, перечитываются раз в минуту). Прокси закрепляется за сессией; при сетевой ошибке берётся другая, а сессия перелогинивается; прокси, отвергшая логин/пароль, откладывается на 30 минут. Проверить все и удалить мёртвые (3 попытки на каждую): `docker exec -u root multitool_app node scripts/check-proxies.js`.

---

## Как устроено

```
┌───────────────────────┐   Bearer token   ┌──────────────────────────┐
│  front/  React + Vite │ ───────────────▶ │  back/  Node + Express   │──▶ SOCKS5 ──▶ synergia.librus.pl
│  PWA, iOS-интерфейс   │ ◀─────────────── │  /api/v1/{auth,librus,   │
└───────────────────────┘       JSON       │          buses}          │──▶ rkm.mzdik.radom.pl (SOAP)
                                           │  PostgreSQL: только      │
                                           │  зашифрованные сессии    │
                                           └──────────────────────────┘
```

- **HTML Synergia** (оценки, расписание, сообщения…) — через [`librus-api`](https://www.npmjs.com/package/librus-api), расширенный под SOCKS5-прокси.
- **Frekwencja и средние** — из JSON API Librus, как в [Szkolny.eu](https://github.com/szkolny-eu/szkolny-android): `Attendances`, `Attendances/Types`, `Grades`, `Grades/Categories`. Доступ — через шлюз веб-версии `synergia.librus.pl/gateway/api/2.0`: cookie `oauth_token` из `/refreshToken` по обычной сессии. Процент считается как в Szkolny: присутствие + опоздания + освобождения, делённые на все уроки. Средняя взвешенная, а если школа не задаёт весов — простая.
- **Автобусы** — SOAP MZDiK. Оба формата времени (прогноз «16 min» и расписание «21:29») приводятся к одному виду.

Проект ведётся **contract-first**: [`api-contracts/`](api-contracts/) — источник правды для бэкенда и фронтенда.

<details>
<summary><b>Структура репозитория</b></summary>

```
├── DEPLOY.sh               пересборка и перезапуск
├── api-contracts/          контракты API и фронтенда
├── back/
│   ├── docker-compose.yml  PostgreSQL + приложение
│   ├── Dockerfile          собирает front и back в один образ
│   ├── src/
│   │   ├── security/       токены, HKDF, AES-GCM
│   │   ├── sessions/       хранилище зашифрованных сессий
│   │   ├── librus/         клиент + прокси, сервис сессий, frekwencja, средние
│   │   ├── buses/          SOAP MZDiK, поиск остановок
│   │   └── routes/         /auth, /librus, /buses
│   └── test/               node:test
├── front/
│   ├── public/             manifest, иконки
│   ├── sw/                 service worker
│   └── src/                страницы, iOS-компоненты, i18n (польский)
├── icons/icon.png          исходник иконки
├── STOPS.json              список остановок MZDiK
└── docs/screenshots/
```

</details>

<details>
<summary><b>Переменные окружения</b></summary>

| Переменная | По умолчанию | Описание |
|---|---|---|
| `PORT` | `3000` | Внешний порт (в контейнере всегда 3000) |
| `POSTGRES_PASSWORD` | — **обязательно** | Пароль PostgreSQL для `docker compose` |
| `DATABASE_URL` | — | Строка подключения, когда бэкенд запускается без Docker |
| `SESSION_PEPPER` | — **обязательно**, ≥ 32 байт | Серверный секрет HKDF. Смена = все сессии становятся нечитаемыми |
| `SESSION_TTL_DAYS` | `30` | Срок жизни неактивной сессии |
| `CLIENT_CACHE_TTL_SEC` | `600` | Сколько держать расшифрованный клиент Librus в памяти |
| `LIBRUS_TIMEOUT_MS` | `30000` | Таймаут запросов к Librus |
| `TRUST_PROXY` | `false` | `true` за reverse proxy (правильный IP для rate limit) |
| `DEMO_LOGIN` / `DEMO_PASSWORD` | `aaa` / `bbb` | Демо-аккаунт с выдуманными данными, без Librus. `DEMO_LOGIN=` (пусто) — выключить |

</details>

<details>
<summary><b>API</b></summary>

| Метод | Путь | Auth | Назначение |
|---|---|---|---|
| POST | `/api/v1/auth/login` | — | Вход в Librus, выдача токена |
| POST | `/api/v1/auth/logout` | Bearer | Удаление сессии |
| GET | `/api/v1/auth/session` | Bearer | Проверка токена |
| GET | `/api/v1/librus/me` | Bearer | Ученик и аккаунт |
| GET | `/api/v1/librus/overview` | Bearer | Счастливый номер, уведомления |
| GET | `/api/v1/librus/timetable?from=` | Bearer | Расписание недели |
| GET | `/api/v1/librus/grades` | Bearer | Оценки + средние за семестр |
| GET | `/api/v1/librus/absences` | Bearer | Frekwencja + статистика |
| GET | `/api/v1/librus/homework` | Bearer | Домашние задания |
| GET | `/api/v1/librus/calendar?month=&year=` | Bearer | События месяца |
| GET | `/api/v1/librus/messages?folder=` | Bearer | Сообщения |
| GET | `/api/v1/buses/stops?q=` | — | Поиск остановок |
| GET | `/api/v1/buses/stops/:id/departures` | — | Онлайн-табло |
| GET | `/api/v1/health` | — | Healthcheck |

Полные схемы ответов и коды ошибок — в [`api-contracts/`](api-contracts/).

</details>

---

## Связь

Что-то не работает или есть идея — пишите:

- E-mail: [me@inot.dev](mailto:me@inot.dev)
- Telegram: [@devinot](https://t.me/devinot)
- GitHub: [issues](https://github.com/IIIAMnUHb/leebrus/issues)

---

## Благодарности

- [Szkolny.eu](https://github.com/szkolny-eu/szkolny-android) — образец работы с API Librus для frekwencji и средних.
- [`librus-api`](https://www.npmjs.com/package/librus-api) — разбор страниц Synergia.
- MZDiK Radom — онлайн-табло автобусов.

> [!NOTE]
> Leebrus — неофициальный проект и не связан с Librus Sp. z o.o. или MZDiK Radom. Приложение работает с данными ученика только по его логину и паролю и не передаёт их третьим лицам.
