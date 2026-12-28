<div align="center">

# Angular Template Fullstack

**Production-ready Angular starter with SSR, TypeScript, Tailwind CSS, and
modern testing**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-24.15+-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-11+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular)](https://angular.dev)

Part of the [@teo-garcia/stack](https://github.com/teo-garcia/stack) ecosystem

</div>

---

## Features

| Category         | Technologies                                              |
| ---------------- | --------------------------------------------------------- |
| **Framework**    | Angular 22 with standalone components and signals         |
| **Rendering**    | `@angular/ssr` with Express and zoneless change detection |
| **UI**           | Tailwind CSS 4, Lucide Angular                            |
| **Data**         | Stable TanStack Query Angular adapter                     |
| **Type Safety**  | TypeScript with strict shared presets                     |
| **Testing**      | Vitest, Playwright smoke e2e                              |
| **Code Quality** | ESLint, Prettier, Husky, lint-staged                      |

---

## Requirements

- Node.js 24.15+
- pnpm 11+

---

## Quick Start

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm dev
```

The app starts on `http://localhost:3000`.

---

Run `make help` to list the available shortcuts for the pnpm scripts.

---

## Scripts

| Command           | Description                            |
| ----------------- | -------------------------------------- |
| `pnpm dev`        | Start Angular dev server               |
| `pnpm build`      | Create production SSR build            |
| `pnpm start`      | Run production Express SSR server      |
| `pnpm test`       | Run unit tests with Vitest             |
| `pnpm test:e2e`   | Run Playwright smoke tests             |
| `pnpm coverage`   | Run tests with coverage                |
| `pnpm check`      | Run lint, typecheck, format, and tests |
| `pnpm lint:es`    | Lint and fix with ESLint               |
| `pnpm lint:ts`    | TypeScript type checking               |
| `pnpm format`     | Format with Prettier                   |
| `pnpm api:types`  | Generate client types from the backend |
| `pnpm docker:dev` | Start Docker Compose dev stack         |

---

## Project Structure

| Path                  | Purpose                               |
| --------------------- | ------------------------------------- |
| `src/app/`            | Application shell, routes, pages      |
| `src/app/components/` | Shared UI components                  |
| `src/app/services/`   | Injectable services and query hooks   |
| `src/lib/`            | Server utilities and shared contracts |
| `src/server.ts`       | Express SSR server and API routes     |
| `public/`             | Static assets                         |
| `e2e/`                | Playwright smoke tests                |
| `docker/`             | Production and development images     |

---

## Environment

Copy `.env.example` and adjust values as needed.

| Variable                      | Purpose                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| `APP_PORT`                    | Development Compose host port (default 3000)                       |
| `PORT`                        | Production server port                                             |
| `NODE_ENV`                    | Runtime environment                                                |
| `NG_APP_PUBLIC_URL`           | Optional base URL for `getCanonicalUrl()` during server rendering  |
| `API_BASE_URL`                | Backend that `/api/v1/*` is forwarded to (server-only, optional)   |
| `NG_ALLOWED_HOSTS`            | Comma-separated additional hostnames allowed for server rendering  |
| `NG_TRUST_PROXY_HEADERS`      | Comma-separated proxy headers to trust (empty by default)          |
| `METRICS_ENABLED`             | Set to `false` to disable `/api/metrics` (enabled by default)      |
| `OTEL_ENABLED`                | Set to `true` to enable OpenTelemetry traces (disabled by default) |
| `OTEL_SERVICE_NAME`           | Trace service name (defaults to `angular-template-fullstack`)      |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OTLP collector base URL for HTTP trace export                      |

The sample home sets the page title and omits a canonical link. To render one,
use `getCanonicalUrl()` from `src/lib/seo.ts`.

Angular permits `localhost`, `127.0.0.1`, and `[::1]` by default. Set
`NG_ALLOWED_HOSTS` to the deployment hostnames (without ports), for example
`example.com,www.example.com`. Angular combines these with the local hosts and
validates hostnames used for rendering. Include internal hostnames used by
Kubernetes services and load-balancer health checks; wildcard subdomains such as
`*.example.com` are supported. Configure this variable in Docker too. An
incorrect host makes pages return HTTP 400, while `/api/health` still returns
200; check page requests as well as health checks when deploying.

Proxy headers are untrusted by default. Set `NG_TRUST_PROXY_HEADERS` only when
the app is behind a trusted proxy that overwrites them. Provide a
comma-separated list of `forwarded` or `x-forwarded-*` header names. Invalid
names stop the server at startup. See
[Angular's trusted proxy headers guidance](https://angular.dev/best-practices/security#configuring-trusted-proxy-headers).

---

## Connecting a Backend

Any backend template that serves `/api/v1/tasks` works (Nest, Adonis, FastAPI,
Django, Spring, Gin, ...). Set the server-only `API_BASE_URL` and the browser
keeps calling same-origin `/api/v1/*`:

```bash
# in the backend: run it on another port (several default to 3000)
PORT=3001 pnpm start        # or the backend's equivalent

# in this app, in production mode (the Express server runs the proxy)
pnpm build
API_BASE_URL=http://localhost:3001 PORT=3000 pnpm start
```

`pnpm dev` runs the same Express server, so the proxy works there too.

`src/lib/api/proxy.ts` forwards the method, query, body, `content-type`,
`accept`, `x-request-id` and `x-forwarded-for` to `API_BASE_URL` when the
request arrives (not at build time). It never forwards cookies or authorization,
only calls `API_BASE_URL`, accepts bodies up to 1 MiB, and does not follow
redirects. Failures use the standard error envelope: `503` when `API_BASE_URL`
is unset, `502` when the backend is unreachable or redirects, `504` after 10
seconds. `/api/health` and `/api/metrics` are not affected, and metrics count
the proxy as one route.

`src/lib/api/client.ts` has `listTasks` and `createTask`, and `TasksService`
(`src/app/services/tasks.service.ts`) wraps them as TanStack Query
`tasksQuery()` and `createTaskMutation()`. Failures throw `ApiError` with the
status, message, request id and `errors`, a map of field name to messages
(`{ title: ['must not be empty'] }`) for a 422. The client works in the browser
and during server rendering. In the browser it uses a relative URL. On the
server a relative URL does not resolve, and the request's `Host` header must not
decide where the server calls, so `TasksService` calls `API_BASE_URL` directly
(keeping any base path) and fails with the same `503` `ApiError` when it is
unset. Each server render gets its own query cache. Successful task queries
transfer their cached data to the browser during hydration.

The types come from the backend. `src/lib/api/schema.d.ts` is generated and
committed; never edit it. After the backend API changes, regenerate it:

```bash
API_BASE_URL=http://localhost:3001 pnpm api:types   # reads $API_BASE_URL/openapi.json
API_SPEC=./openapi.json pnpm api:types              # or a file or URL
```

`src/lib/api/types.ts` reads each type from the schema by path, so a changed
backend shows up as a type error here rather than at runtime. There is no
authentication.

`x-forwarded-for` is passed through as received. Behind a reverse proxy that
appends the client address, set `TRUST_PROXY_HOPS=1` in the backend so rate
limits follow each client; otherwise the backend sees every user as this server.

---

## Docker

```bash
pnpm docker:dev
```

Compose starts just the Angular app. If Docker runs out of memory during
startup, try allocating 6 GiB to the VM. The home page and `/api/health` work
without a backend. Use `APP_PORT=3100 pnpm docker:dev` to open the app at
`http://localhost:3100`. The container listens on 3000. With a numeric
`APP_PORT`, `NG_APP_PUBLIC_URL` defaults to `http://localhost:<port>`. To bind
to loopback, set the matching public URL explicitly.

```bash
APP_PORT=127.0.0.1:3100 NG_APP_PUBLIC_URL=http://127.0.0.1:3100 pnpm docker:dev
```

When upgrading, remove the old `NG_APP_PUBLIC_URL` default from `.env` if you
want the automatic public URL with a numeric `APP_PORT`.

For API forwarding, set `API_BASE_URL` to an address reachable from the
container. On Docker Desktop, a backend running on the host can use
`http://host.docker.internal:3001`. Inside the container, `localhost` points to
the Angular app.

## Renaming the project

Update the package name in `package.json` and the display text in
`src/lib/seo.ts` and `src/index.html`. Set `OTEL_SERVICE_NAME` in the Compose
environment and the production process. `pnpm start` does not load `.env`
automatically. If you rename the Angular project, change its key and both
`buildTarget` values in `angular.json`. Keep `dist/<project>/server/server.mjs`
in sync in `package.json`, `docker/Dockerfile` and `.github/workflows/ci.yml`.
Run `pnpm build` and `pnpm start` to verify the new output path.

---

## Server Telemetry

`GET /api/metrics` exposes Prometheus request and Node process metrics. Block
public access to it at the proxy. Request IDs are accepted in `x-request-id`
when valid or generated by the server, and returned in the response. Production
requests are logged as JSON. Collect stdout and stderr. Disconnects log
status 499. Warnings cover 4xx responses and errors cover 5xx. Development uses
one readable line per request. To export server request traces, set
`OTEL_ENABLED=true` and configure the OTLP HTTP collector endpoint; the server
remains available if the collector is offline.

---

## Security Headers

`src/lib/security-headers.ts` is the header baseline: Content Security Policy,
Cross-Origin-Opener-Policy, Permissions-Policy, Referrer-Policy,
X-Content-Type-Options, and X-Frame-Options. `src/server.ts` sends them on every
response, including static assets and errors. HSTS is deployment-owned.

`pnpm test:e2e` also runs an axe-core accessibility check (serious and critical
violations fail) on the home and not-found pages in light and dark mode.

## Health Endpoint

`GET /api/health` returns a typed health payload from the SSR server. The home
page reads it through TanStack Query.

---

## Additional Resources

- [Angular documentation](https://angular.dev)
- [Angular SSR guide](https://angular.dev/guide/ssr)
