# SnipURL

**Shorten links. Track journeys. Understand your audience.**

SnipURL is a full-stack URL shortener built with React, Express, MongoDB, and Redis. It supports anonymous and authenticated link creation, optional custom aliases for signed-in users, link management, aggregate click analytics, and cached redirects.

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)](https://mongoosejs.com/)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)](https://redis.io/)

[Live Application](https://snip-url-five.vercel.app) · [Backend API](https://snipurl-5nv0.onrender.com) · [Repository](https://github.com/TufailMd/SnipURL)

## Table of Contents

- [Overview](#overview)
- [Screenshots](#screenshots)
- [Features](#features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Docker Setup](#docker-setup)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Database Design](#database-design)
- [Application Workflows](#application-workflows)
- [Security and Reliability](#security-and-reliability)
- [Testing](#testing)
- [Performance Benchmarks](#performance-benchmarks)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Author](#author)

## Overview

SnipURL converts long destination URLs into compact links. Visitors can use links without creating an account, while signed-in users can create custom aliases and manage their saved links through a dashboard.

The backend uses Redis to cache frequently accessed short URLs and to enforce URL-creation rate limits. Redirect clicks are counted in Redis and persisted to MongoDB in batches using a recoverable transactional pipeline. MongoDB remains the durable source of URL and analytics data.

Analytics currently provide aggregate click counts and link rankings. SnipURL does not currently collect individual visitor profiles, device attributes, or geographic locations.

## Screenshots

| Landing page                                          | Dashboard                                       |
| ----------------------------------------------------- | ----------------------------------------------- |
| ![Landing page](backend/docs/images/landing-page.png) | ![Dashboard](backend/docs/images/dashboard.png) |

| My Links                                      | Create short URL                                              |
| --------------------------------------------- | ------------------------------------------------------------- |
| ![My Links](backend/docs/images/my-links.png) | ![Create short URL](backend/docs/images/create-short-url.png) |

| Analytics overview                                                | Link analytics                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------- |
| ![Analytics overview](backend/docs/images/analytics-overview.png) | ![Link analytics](backend/docs/images/link-analytics.png) |

| Login                                   | Registration                                      |
| --------------------------------------- | ------------------------------------------------- |
| ![Login](backend/docs/images/login.png) | ![Registration](backend/docs/images/register.png) |

**Responsive layout**

![Mobile view](backend/docs/images/mobile-view.png)

## Features

### URL management

- Create short links from valid `http://` and `https://` destination URLs.
- Generate seven-character Nano ID aliases by default.
- Allow signed-in users to choose a unique custom alias (3–64 characters; letters, numbers, hyphens, and underscores).
- Support anonymous link creation.
- Redirect visitors to the original destination.
- Cache redirect lookups in Redis using a cache-aside strategy with a 24-hour TTL.
- Copy generated short links from the interface.

The current API supports link creation and listing. Link editing and deletion endpoints are not currently provided.

### Authentication

- Register and sign in using email and password.
- Issue 15-minute access tokens and seven-day refresh tokens.
- Store refresh-token session hashes in MongoDB rather than storing raw refresh tokens.
- Rotate refresh tokens on successful refresh requests.
- Revoke the refresh session on logout.
- Store the refresh token in an HTTP-only cookie.

### Dashboard and link management

- View account-owned links and aggregate click counts.
- Review total links, total clicks, recent links, and top-performing links.
- Search, sort, paginate, and export link data.
- Use responsive dashboard layouts for desktop and mobile.

### Analytics

- Increment click counters in Redis during redirects.
- Persist click counts through a scheduled background job.
- Move pending counters into processing batches atomically using Redis Lua scripts.
- Use MongoDB transactions and a unique batch ledger to prevent duplicate click increments during retries.
- Recover from interrupted persistence/cleanup operations without losing a committed batch or counting it twice.

Analytics are aggregate-based. Time-series, unique-visitor, device, and geographic analytics are not currently implemented.

### Operational reliability

- Structured JSON logging with Pino and request logging with `pino-http`.
- Redaction of sensitive authentication-related log fields.
- Health endpoint that checks MongoDB and Redis.
- Graceful shutdown for the HTTP server, analytics job, MongoDB, and Redis.
- Redis reconnection handling and health degradation when Redis is unavailable.

## Technology Stack

| Area                       | Technologies                                 |
| -------------------------- | -------------------------------------------- |
| Frontend                   | React 19, JavaScript, Vite 6                 |
| Routing and state          | TanStack Router, Redux Toolkit, React Redux  |
| Data fetching              | TanStack Query, Axios                        |
| Styling                    | Tailwind CSS 4                               |
| Backend                    | Node.js, Express 5                           |
| Database                   | MongoDB, Mongoose 8                          |
| Cache and rate-limit store | Redis 7, ioredis                             |
| Authentication             | JSON Web Tokens, bcryptjs, HTTP-only cookies |
| Background jobs            | node-cron                                    |
| Logging                    | Pino, pino-http                              |
| Testing                    | Vitest, Supertest                            |
| Load testing               | k6                                           |
| Containerization           | Docker, Docker Compose                       |
| Web serving                | Nginx                                        |

## Architecture

### High-level system architecture

![SnipURL system architecture](backend/docs/images/architecture.png)

```mermaid
flowchart LR
    Visitor[User or visitor] --> UI[React SPA]
    UI -->|REST API| API[Express API]
    API --> Auth[Authentication middleware]
    API --> Controllers[Controllers]
    Controllers --> Services[Services]
    Services --> DAO[Data access layer]
    DAO --> Models[Mongoose models]
    Models --> Mongo[(MongoDB)]
    API --> Redis[(Redis)]
    API --> Logger[Pino logging]
    API --> Health[Health checks]
```

### Redis cache-aside redirect flow

![Redis caching architecture](backend/docs/images/redis-caching-architecture.png)

1. A visitor requests a short URL.
2. The backend checks Redis for the short URL.
3. On a cache hit, the cached destination is used.
4. On a cache miss, the backend fetches the URL from MongoDB and populates Redis.
5. The visitor is redirected to the destination.

Cached URL records use a 24-hour TTL.

### Transactional analytics pipeline

![Transactional analytics pipeline](backend/docs/images/analytics-pipeline.png)

The analytics worker periodically moves pending Redis click counters into a processing batch. It then writes a unique batch ledger entry and increments the corresponding MongoDB URL click count in a transaction. Redis processing data is removed only after the database operation is confirmed. Batch identifiers and conditional cleanup make retries safe against duplicate increments.

## Project Structure

```text
SnipURL/
├── backend/
│   ├── docs/
│   │   ├── images/
│   │   └── PERFORMANCE.md
│   ├── scripts/
│   │   ├── loadtest.js
│   │   ├── loadtest-cache.js
│   │   ├── loadtest-production.js
│   │   ├── seedLoadTest.js
│   │   ├── test-analytics-integration.js
│   │   ├── test-analytics-recovery.js
│   │   └── test-analytics-transaction.js
│   ├── src/
│   │   ├── config/
│   │   ├── controller/
│   │   ├── dao/
│   │   ├── jobs/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── tests/
│   │   └── utils/
│   ├── .env.example
│   ├── Dockerfile
│   ├── app.js
│   ├── server.js
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── app/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── routing/
│   │   └── utils/
│   ├── Dockerfile
│   ├── vite.config.js
│   └── package.json
├── docker-compose.yml
└── README.md
```

## Getting Started

### Prerequisites

- Node.js and npm.
- MongoDB, either a local instance or a reachable MongoDB deployment.
- Redis, either locally or through Docker.
- Git.

### 1. Clone the repository

```powershell
git clone https://github.com/TufailMd/SnipURL.git
cd SnipURL
```

### 2. Configure the backend environment

```powershell
Copy-Item backend\.env.example backend\.env
```

Open `backend/.env` and set the connection strings and secrets for your environment. Do not commit this file.

### 3. Install dependencies

```powershell
Set-Location backend
npm install

Set-Location ..\frontend
npm install
```

### 4. Start MongoDB and Redis

Make sure MongoDB is reachable using the configured MongoDB URI.

For a local Redis instance, you can start Redis with Docker:

```powershell
docker run --name snipurl-redis -p 6379:6379 -d redis:7-alpine
```

If the container already exists, start it with:

```powershell
docker start snipurl-redis
```

### 5. Start the backend

In a terminal:

```powershell
Set-Location backend
npm run dev
```

The backend uses `PORT` when configured; otherwise, it defaults to port `3000`.

### 6. Start the frontend

In a second terminal:

```powershell
Set-Location frontend
npm run dev
```

Vite prints the local frontend URL in the terminal. Set the backend CORS origin to match that exact URL.

### Available scripts

| Package  | Command              | Description                               |
| -------- | -------------------- | ----------------------------------------- |
| Backend  | `npm run dev`        | Start the backend with Node.js watch mode |
| Backend  | `npm start`          | Start the backend                         |
| Backend  | `npm test`           | Run the Vitest test suite                 |
| Backend  | `npm run test:watch` | Run Vitest in watch mode                  |
| Frontend | `npm run dev`        | Start the Vite development server         |
| Frontend | `npm run build`      | Build the frontend                        |
| Frontend | `npm run preview`    | Preview the production build              |
| Frontend | `npm run lint`       | Run ESLint                                |

## Docker Setup

The repository includes a Docker Compose configuration for the frontend, backend, and Redis services.

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f
```

Stop the services:

```powershell
docker compose down
```

**Important:** MongoDB is not defined as a service in the current Compose file. Configure a reachable MongoDB instance separately. The current Compose file also references an external, pre-existing Redis data volume; on a fresh machine, that volume must be created or the Compose volume configuration must be adjusted before startup.

## Environment Variables

Configure the backend values in `backend/.env`. The checked-in `backend/.env.example` is the starting point; use values appropriate to your local or hosted environment.

| Variable         | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `MONGO_URI`      | MongoDB connection string                                               |
| `MONGO_URI_TEST` | MongoDB connection string for test use, where configured                |
| `ATLASDB_URL`    | MongoDB Atlas connection string, where configured                       |
| `APP_URL`        | Public/base URL used when constructing generated short links            |
| `FRONTEND_URL`   | Allowed frontend origin for credentialed CORS requests                  |
| `NODE_ENV`       | Runtime environment                                                     |
| `JWT_SECRET`     | Secret used to sign and verify JWTs                                     |
| `REDIS_URL`      | Redis connection string; use `rediss://` when the provider requires TLS |
| `PORT`           | Backend listening port; defaults to `3000`                              |

For local development, use a local MongoDB URI and `redis://localhost:6379`. For hosted Redis providers that require TLS, use the provider's TLS connection URL.

Never commit real credentials, tokens, or secrets.

## API Reference

The examples below assume the backend is running at `http://localhost:3000`.

### Authentication

| Method | Endpoint             | Description                                         | Authentication       |
| ------ | -------------------- | --------------------------------------------------- | -------------------- |
| `POST` | `/api/auth/register` | Register a user                                     | Public               |
| `POST` | `/api/auth/login`    | Sign in                                             | Public               |
| `POST` | `/api/auth/refresh`  | Rotate refresh session and issue a new access token | Refresh-token cookie |
| `POST` | `/api/auth/logout`   | Revoke refresh session and clear cookie             | Refresh-token cookie |
| `GET`  | `/api/auth/me`       | Get current user profile                            | Bearer access token  |

Registration body:

```json
{
  "username": "sam",
  "email": "sam@example.com",
  "password": "a-long-password"
}
```

Login accepts `email` and `password`.

### URL management

| Method | Endpoint      | Description                          | Authentication               |
| ------ | ------------- | ------------------------------------ | ---------------------------- |
| `POST` | `/api/create` | Create a short URL                   | Optional bearer access token |
| `GET`  | `/{alias}`    | Redirect to the original destination | Public                       |

Create-link body:

```json
{
  "url": "https://example.com/a/long/path",
  "slug": "docs"
}
```

The `slug` is optional. Authenticated users can provide a custom alias that follows the allowed length and character rules. Anonymous requests receive a generated Nano ID alias.

A successful create request returns the generated short URL as plain text.

### User links

| Method | Endpoint         | Description                                | Authentication      |
| ------ | ---------------- | ------------------------------------------ | ------------------- |
| `POST` | `/api/user/urls` | List links owned by the authenticated user | Bearer access token |

The endpoint returns the user's saved URL records, including each link's aggregate `clicks` count.

### Health

| Method | Endpoint  | Description                              | Authentication |
| ------ | --------- | ---------------------------------------- | -------------- |
| `GET`  | `/health` | Check backend, MongoDB, and Redis health | Public         |

The health endpoint returns HTTP `200` when MongoDB and Redis are healthy, and HTTP `503` when a dependency check fails.

## Database Design

SnipURL uses three main MongoDB models:

| Model            | Responsibility                                                                  |
| ---------------- | ------------------------------------------------------------------------------- |
| `User`           | Stores account details and password hash                                        |
| `ShortUrl`       | Stores destination URL, short alias, owner reference, and aggregate click count |
| `AnalyticsBatch` | Stores unique analytics batch records to make persistence retries idempotent    |

![Authentication flow](backend/docs/images/authentication-flow.png)

![Database ER diagram](backend/docs/images/database-er-diagram.png)

The `ShortUrl` owner reference is optional so anonymous users can create links. The analytics batch ledger records processed click batches and supports safe retry/recovery behavior.

## Application Workflows

### Authentication and refresh-token rotation

1. The user registers or signs in.
2. The backend validates credentials and hashes passwords with bcryptjs.
3. The backend issues a short-lived access token and a refresh token.
4. A hash of the refresh token is stored as a session record; the raw refresh token is sent in an HTTP-only cookie.
5. On refresh, the backend validates the existing session and rotates the refresh token.
6. On logout, the corresponding refresh session is revoked.

### URL creation and redirection

1. The client sends a destination URL to `POST /api/create`.
2. The backend validates the destination and optional custom alias.
3. The backend saves the short URL in MongoDB.
4. On redirect, the backend checks Redis first.
5. On a cache miss, it loads the URL from MongoDB and populates Redis.
6. The backend redirects the visitor to the original destination.

### Click analytics persistence

1. Redirect requests increment Redis click counters.
2. A scheduled job moves pending counters into a processing batch atomically.
3. The worker persists the batch ledger and click increments in a MongoDB transaction.
4. The worker removes the Redis processing data only after verifying the matching batch.
5. If a failure occurs, the retained batch can be retried without double-counting committed clicks.

## Security and Reliability

- Passwords are hashed using bcryptjs with 12 salt rounds.
- Access tokens expire after 15 minutes; refresh tokens expire after seven days.
- Refresh tokens are stored server-side as SHA-256 hashes.
- Refresh tokens are rotated on successful refresh requests.
- Logout revokes the associated refresh session.
- Refresh tokens are sent in HTTP-only cookies; production cookies use secure settings and `SameSite=None` for cross-site frontend/backend deployment.
- Protected routes validate bearer access tokens.
- URL creation is protected by a Redis-backed rate limit of 10 requests per minute.
- JSON request bodies are limited to 16 KB.
- Pino logging redacts sensitive authentication fields and avoids logging query strings, cookies, and request bodies.
- `/health` checks MongoDB and Redis readiness.
- Graceful shutdown stops the analytics job, drains HTTP requests, and closes database/cache connections.
- Analytics persistence uses MongoDB transactions, unique batch IDs, and conditional Redis cleanup to support safe retries.

## Testing

The backend uses Vitest and Supertest.

Run the full backend test suite:

```powershell
npm test --prefix backend
```

Run tests in watch mode:

```powershell
Set-Location backend
npm run test:watch
```

### Latest verified test results

| Test suite             |         Tests |
| ---------------------- | ------------: |
| Analytics service      |            10 |
| Authentication service |            11 |
| Short URL routes       |             9 |
| Authentication routes  |             8 |
| Rate limiting          |             1 |
| **Total**              | **39 passed** |

Latest recorded run: **5 test files passed, 39 tests passed, 0 failed.**

## Performance Benchmarks

SnipURL uses [k6](https://k6.io/) to benchmark redirect performance.

### Recorded local benchmark results

| Benchmark                                     |     Throughput | Average latency | p95 latency | Failed requests |
| --------------------------------------------- | -------------: | --------------: | ----------: | --------------: |
| Baseline                                      |   114.36 req/s |       869.54 ms |      1.14 s |              0% |
| Random URL access (Day 6)                     |   116.31 req/s |       847.70 ms |      1.15 s |              0% |
| Warm-cache access (Day 6)                     | 1,723.33 req/s |        57.77 ms |    89.16 ms |              0% |
| Repeated random URL tests (average of 3 runs) | 2,191.63 req/s |        45.49 ms |    67.22 ms |              0% |

### Benchmark methodology

- Local tests used 100 virtual users over 30 seconds.
- The seeded MongoDB dataset contains 50,000 URL records, inserted in batches of 1,000.
- The warm-cache script repeatedly accesses a subset of 100 seeded URLs.
- The Day 7 repeated benchmark used 50,000 randomly selected seeded URLs across three runs.
- The production smoke benchmark used 5 virtual users for 30 seconds against one known short URL and recorded 15.64 req/s, 307.86 ms average latency, 403.67 ms p95 latency, and 0% failures.

**Interpretation:** The warm-cache test is a cache-friendly workload and should not be compared directly with the baseline or random-access tests. The repeated random-access results are a separate set of runs. Results depend on cache state, database conditions, background activity, and environment; local results are not production capacity guarantees.

For individual runs, Redis statistics, test details, and limitations, see [`backend/docs/PERFORMANCE.md`](backend/docs/PERFORMANCE.md).

### Run a local load test

Seed the test dataset:

```powershell
node backend/scripts/seedLoadTest.js
```

Run the local redirect test:

```powershell
k6 run backend/scripts/loadtest.js
```

Run the production smoke test:

```powershell
k6 run -e BASE_URL=https://snipurl-5nv0.onrender.com backend/scripts/loadtest-production.js
```

Only run load tests against systems you own or have permission to test.

## Deployment

The current deployment uses:

| Component   | Deployment                                  |
| ----------- | ------------------------------------------- |
| Frontend    | [Vercel](https://snip-url-five.vercel.app)  |
| Backend API | [Render](https://snipurl-5nv0.onrender.com) |
| MongoDB     | MongoDB Atlas                               |
| Redis       | Upstash Redis                               |

Production configuration considerations:

- Set the backend MongoDB and Redis connection strings in the hosting provider's environment settings.
- Use the Redis TLS URL (`rediss://`) when required by the Redis provider.
- Set `APP_URL` to the deployed backend origin.
- Set `FRONTEND_URL` to the exact deployed frontend origin.
- Set `VITE_API_URL` to the deployed backend origin before building the frontend.
- Configure the frontend host to serve the SPA entry point for client-side routes.
- Use HTTPS so secure refresh cookies can be set correctly.

A production health check is available at:

`https://snipurl-5nv0.onrender.com/health`

## Roadmap

Potential future improvements:

- Add click time-series and daily analytics.
- Add unique visitor, device, and geographic analytics with appropriate privacy controls.
- Add link expiration and password-protected links.
- Generate QR codes and support custom domains.
- Add link editing and deletion.
- Add team workspaces and shared link management.
- Expand load testing to mixed workloads, cold-cache behavior, and sustained traffic.

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a focused feature branch.
3. Make your changes and update relevant documentation.
4. Run backend tests with `npm test --prefix backend`.
5. Run frontend checks with `npm run lint` and `npm run build` from `frontend/`.
6. Submit a pull request describing the change and how it was verified.

## License

No repository-level `LICENSE` file is currently documented. Add a license file before specifying reuse and redistribution terms.

## Author

**Tufail Md** · [GitHub](https://github.com/TufailMd) · [Portfolio](https://md-tufail-portfolio.vercel.app/)
