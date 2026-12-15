# Сборка и развёртывание фронтенда

## Образ

`Dockerfile` собирает статический бандл (`npm run build`) и раздаёт его через nginx на порту **3000**
(`docker/nginx.conf`: SPA-fallback на `index.html`, долгий кеш для `/static/`, без кеша для
`index.html` и `env-config.js`).

Nginx в контейнере также **проксирует API на тот же origin**: `/backend`, `/meeting`, `/sso`,
`/oauth2`, `/login`, `/logout`, `/csrf` и `/session` уходят в `trackme-client-gateway:8081`
внутри compose-сети. Поэтому на стендах `REACT_APP_BACKEND_URI` должен совпадать с origin сайта
(`https://trackme.startup-poligon.com`, для dev — `https://trackme.test.startup-poligon.com`):
сессионная cookie остаётся host-only, а CORS и запросы к отдельному поддомену API не нужны
(важно для работы через VPN, прокси и строгие фильтры браузера).

Адрес API **не зашит в сборку**. При старте контейнера `docker/40-env-config.sh` пишет
`/env-config.js` (`window._env_`) из переменной окружения `REACT_APP_BACKEND_URI`, а код читает его
через `getBackendUri()` (`src/utils/runtime-env.js`). Поэтому один и тот же образ едет на dev и prod.

```bash
docker build -t trackme-frontend .
docker run --rm -p 3000:3000 -e REACT_APP_BACKEND_URI=http://localhost:8081 trackme-frontend
```

(Пример выше — отдельный запуск без compose: браузер ходит в gateway напрямую. В compose
удобнее указать origin сайта и ходить через встроенный прокси.)

Шрифты Montserrat и Mulish лежат в `src/fonts/` и собираются в бандл — внешние запросы
к `fonts.googleapis.com` не выполняются.

При `npm start` используется заглушка `public/env-config.js` и значение из `.env.local`
(fallback на `process.env.REACT_APP_BACKEND_URI`).

## Ветки и теги образов

| Ветка / ref | Образ (`ghcr.io/students-buisness-incubator-of-tusur/track-me-frontend`) | Куда |
|---|---|---|
| `develop` | `:<sha>`, `:develop`, `:latest` | dev — авто (`deploy-dev.yml`) |
| `main` | `:<sha>`, `:main` | — |
| тег `vX.Y.Z` (на `main`) | `:<sha>`, `:vX.Y.Z` | prod — по GitHub Release (`deploy-prod.yml`) |

`:latest` двигается только из `develop`.

Образ собирает отдельный workflow **`build-artifacts.yml`** («Build and Push Docker Image») на каждый
push в `develop`/`main` и тег `v*.*.*` — **независимо от тестов**. `ci.yml` (тесты, SonarCloud, сборка
бандла) идёт параллельно, как проверка; на образ его результат не влияет. `deploy-dev.yml` стартует
после успешной сборки образа из `develop`. Такая же схема в монорепо `track-me`
(`build-artifacts.yml` / `pr-checks.yml`).

## Релиз на prod

Prod-стенд (`~/track-me-prod`, домен `trackme.startup-poligon.com`) разворачивает монорепо
`track-me`; этот репозиторий обновляет в нём только сервис `trackme-frontend`.

1. Влить `develop → main` через PR, дождаться зелёного CI.
2. Тег на `main`: `git tag -a v1.2.3 -m "Release 1.2.3" && git push origin v1.2.3`; дождаться **Build and Push Docker Image** для тега (образ `:v1.2.3`).
3. Опубликовать GitHub Release из тега → **Deploy to PROD** → апрув в окружении `production`.

Workflow прописывает `FRONTEND_IMAGE=…:vX.Y.Z` в `~/track-me-prod/.env` и пересоздаёт только
`trackme-frontend` (`up -d --no-deps`). `REACT_APP_BACKEND_URI` берётся из того же `.env`
(`https://trackme.startup-poligon.com` — same-origin прокси). Для совместимости со старым `.env`
образ продолжает работать и с прямым адресом gateway.

**Откат:** Actions → Deploy to PROD → Run workflow → `tag` = предыдущий релиз.

> Same-origin на основном домене требует одновременно нового образа фронтенда с nginx-прокси
> в `docker/nginx.conf` **и** образа SSO с меткой `net.trackme.sso.runtime-config=true`
> (кнопки Яндекса берут gateway из `BACKEND_URI`). **До запуска отката** определите целевые
> образы, проверьте их совместимость и приведите `~/track-me-prod/.env` к согласованной паре:
> основной домен, только если оба образа новые, иначе — `api.trackme…` для обоих URI. Затем
> откатывайте образы и перезапустите весь compose-проект (не только `trackme-frontend`):
> ```bash
> cd "$HOME/track-me-prod"
> docker compose -p track-me-prod --project-directory . -f docker/docker-compose.prod.yaml up -d
> ```
> и убедитесь, что OAuth-callback соответствует выбранному `BACKEND_URI`. **Перед следующим
> обычным релизом** (workflow `Deploy to PROD` обновляет только `FRONTEND_IMAGE` и не меняет
> `REACT_APP_BACKEND_URI`/`BACKEND_URI`) верните оба URI на origin сайта
> `https://trackme.startup-poligon.com` и снова перезапустите весь compose-проект — но только
> после того, как и фронтенд, и SSO поддерживают same-origin. Подробнее —
> `docs/prod-deployment.md` в монорепо `track-me`.

## Разовая настройка GitHub

- Ветка релизов — `main` (Settings → Branches → переименовать `master`; защита ветки переносится).
- Environment **`production`**: required reviewers; Deployment branches and tags → `main` + тег `v*`.
- Секреты SSH (`SBI_SSH_HOST`, `SBI_SSH_USERNAME`, `SBI_SSH_PRIVATE_KEY`) — те же, что у dev.
