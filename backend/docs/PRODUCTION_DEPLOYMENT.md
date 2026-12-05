# SnipURL — Production Deployment & Verification Report

## 1. Overview

SnipURL is a URL shortener deployed using a cloud-based architecture.

This document records the production infrastructure, deployment configuration, end-to-end verification, and production load-testing results.

## 2. Production Architecture

| Component    | Technology          | Hosting               |
| ------------ | ------------------- | --------------------- |
| Frontend     | React 19 + Vite     | Vercel                |
| Backend      | Node.js + Express 5 | Render                |
| Database     | MongoDB Atlas       | Mumbai                |
| Cache        | Redis               | Upstash (Mumbai)      |
| Load Testing | k6                  | Local Windows machine |

### Production URLs

- Frontend: https://snip-url-five.vercel.app
- Backend: https://snipurl-5nv0.onrender.com

## 3. Deployment Configuration

### Frontend — Vercel

- Connected GitHub repository.
- Production branch: `main`.
- Configured production environment variable `VITE_API_URL`.
- Configured SPA rewrites for client-side routing.
- Verified production deployment status: Ready.

### Backend — Render

- Root directory: `backend`.
- Build command: `npm ci`.
- Start command: `npm start`.
- Node.js application listens on the port provided by Render.
- Production environment configured using environment variables.

### Database — MongoDB Atlas

- Production database hosted on MongoDB Atlas.
- Mumbai region selected.
- Backend database connection verified through production logs.

### Redis — Upstash

- Redis hosted on Upstash in Mumbai.
- TLS connection configured using `rediss://`.
- Redis connection and readiness verified through backend logs.

## 4. Environment Configuration

The following environment variables are configured for production:

| Variable       | Purpose                          |
| -------------- | -------------------------------- |
| `NODE_ENV`     | Production environment           |
| `PORT`         | Render-provided application port |
| `MONGO_URI`    | MongoDB Atlas connection         |
| `JWT_SECRET`   | JWT signing secret               |
| `APP_URL`      | Production backend URL           |
| `FRONTEND_URL` | Production frontend origin       |
| `REDIS_URL`    | Upstash Redis connection         |

No production secrets or credentials should be committed to Git.

## 5. Production End-to-End Testing

The following workflows were manually verified:

| Test                              | Result |
| --------------------------------- | ------ |
| Production login                  | PASS   |
| Session persistence after refresh | PASS   |
| Short URL creation                | PASS   |
| Short URL redirection             | PASS   |
| Click analytics update            | PASS   |
| Logout                            | PASS   |
| Dashboard protection after logout | PASS   |

All seven production end-to-end checks passed.

## 6. Production Load Testing

### Test Configuration

| Configuration     | Value                       |
| ----------------- | --------------------------- |
| Tool              | k6                          |
| Virtual users     | 5                           |
| Duration          | 30 seconds                  |
| Endpoint          | `GET /UYkOBKq`              |
| Expected response | HTTP 302                    |
| Environment       | Production                  |
| Dataset           | One existing production URL |

### Results

| Metric             |      Result |
| ------------------ | ----------: |
| Total requests     |         470 |
| Throughput         | 15.64 req/s |
| Average latency    |   307.86 ms |
| Median latency     |   296.01 ms |
| P90 latency        |   355.93 ms |
| P95 latency        |   403.67 ms |
| Maximum latency    |   574.25 ms |
| Failed requests    |           0 |
| HTTP checks passed |     470/470 |

### Analysis

- All 470 requests returned HTTP 302.
- No HTTP request failures occurred.
- The service sustained approximately 15.64 requests per second during this test.
- P95 latency was approximately 404 ms.

This was a low-intensity production validation test using a single repeatedly accessed URL. It is not a maximum-capacity benchmark.

## 7. Analytics Verification

After the production load test, the dashboard showed:

| Activity                | Clicks |
| ----------------------- | -----: |
| Initial manual redirect |      1 |
| Production k6 requests  |    470 |
| Expected total          |    471 |
| Dashboard total         |    471 |

The dashboard count matched the expected total.

Render logs also showed successful analytics flush operations:

`Analytics flushed successfully: 1 URLs`

This verified that the tested URL's click analytics were reflected in the dashboard and flushed to the database.

## 8. Production Monitoring

The following services were verified through Render logs:

- Node.js application started successfully.
- MongoDB connection established.
- Redis connection and readiness established.
- Analytics flush job scheduled.
- Analytics flush operations completed successfully.

### Observed Issue

A transient Redis error was observed during deployment:

`Redis error: read ECONNRESET`

Redis subsequently reconnected and reported ready.

The later log excerpts did not show recurring instances of this error. Continued monitoring is recommended.

## 9. Known Limitations

- Production load testing was limited to 5 virtual users and 30 seconds.
- The test used one repeatedly accessed URL.
- Maximum production capacity has not been established.
- Cold-cache and mixed-workload production performance have not been benchmarked.
- Redis transient connection stability requires continued monitoring.
- Free-tier hosting performance may vary with resource availability and cold starts.

## 10. Future Improvements

1. Run controlled tests with progressively higher virtual-user counts.
2. Benchmark mixed URL workloads and cache misses.
3. Monitor Redis connection stability and reconnection behavior.
4. Add production monitoring and alerting.
5. Evaluate backend and database resource utilization.
6. Optimize frontend bundle size.
7. Establish performance thresholds and regression testing.

## 11. Conclusion

SnipURL has been deployed successfully using Vercel, Render, MongoDB Atlas, and Upstash Redis.

All seven production end-to-end checks passed.

The initial controlled production load test processed 470 requests with zero HTTP failures and a P95 latency of 403.67 ms.

Click analytics were successfully verified against the production dashboard.

The deployment is operational and has passed its initial production verification. Further testing is required before making claims about maximum capacity or sustained high-traffic performance.

---

**Project:** SnipURL  
**Repository:** https://github.com/TufailMd/SnipURL  
**Frontend:** Vercel  
**Backend:** Render  
**Status:** Initial production verification completed
