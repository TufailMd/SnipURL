# SnipURL — Performance Benchmark Report

## 1. Overview

This report documents the performance testing of SnipURL before and after implementing Redis caching, rate limiting, MongoDB index optimization, and Redis-based click analytics.

## 2. Test Environment

| Configuration            | Value             |
| ------------------------ | ----------------- |
| Load testing tool        | k6                |
| Virtual users            | 100               |
| Test duration            | 30 seconds        |
| Database                 | MongoDB Atlas     |
| Cache                    | Redis 7           |
| Backend                  | Node.js + Express |
| Expected redirect status | HTTP 302          |

## 3. Day 1 — Baseline Benchmark

Before Redis optimization.

| Metric          |       Result |
| --------------- | -----------: |
| Total requests  |        3,507 |
| Throughput      | 114.36 req/s |
| Average latency |    869.54 ms |
| Median latency  |    951.79 ms |
| P95 latency     |     1.14 sec |
| Maximum latency |     3.01 sec |
| Failed requests |           0% |

## 4. Day 6 — Random URL Benchmark

After implementing Redis caching and analytics, using 50,000 randomly selected URLs.

| Metric          |       Result |
| --------------- | -----------: |
| Total requests  |        3,582 |
| Throughput      | 116.31 req/s |
| Average latency |    847.70 ms |
| Median latency  |    935.28 ms |
| P95 latency     |     1.15 sec |
| Maximum latency |     3.07 sec |
| Failed requests |           0% |

## 5. Day 6 — Warm Cache Benchmark

Repeatedly accessing 100 URLs to evaluate Redis cache-hit performance.

| Metric          |         Result |
| --------------- | -------------: |
| Total requests  |         51,781 |
| Throughput      | 1,723.33 req/s |
| Average latency |       57.77 ms |
| Median latency  |       51.85 ms |
| P90 latency     |       74.02 ms |
| P95 latency     |       89.16 ms |
| Maximum latency |       1.63 sec |
| Failed requests |             0% |

## 6. Redis Statistics

Redis INFO stats reported:

| Metric                |  Value |
| --------------------- | -----: |
| Keyspace hits         | 55,183 |
| Keyspace misses       |  3,637 |
| Calculated hit ratio  | 93.82% |
| Calculated miss ratio |  6.18% |

**Note:** Redis INFO statistics are cumulative since Redis started. These values are not an isolated measurement of the warm-cache test.

## 7. Performance Analysis

- The random URL benchmark showed only modest improvement over the baseline.
- Random access across 50,000 URLs resulted in frequent cache misses.
- The warm-cache benchmark demonstrated significantly lower latency and higher throughput.
- Redis caching reduces repeated MongoDB lookup overhead for frequently accessed URLs.
- Redis click analytics reduces the need for MongoDB writes on every redirect by batching updates.

## 8. Benchmark Limitations

- Day 1 and Day 6 random benchmarks are comparable in workload, but machine and external database conditions may differ.
- The warm-cache benchmark uses a different workload and must not be treated as a direct baseline comparison.
- Redis statistics are cumulative, not isolated to one test.
- Results are from a local development environment and are not production capacity guarantees.
- The warm-cache benchmark used 100 repeatedly accessed URLs, so it represents a cache-friendly workload.

## 9. Conclusion

The benchmark demonstrates that Redis caching can substantially improve redirect performance for frequently accessed URLs.

The warm-cache test achieved approximately 1,723 requests per second with 57.77 ms average latency and zero failed requests.

Further testing is needed to evaluate cold-cache behavior, mixed workloads, sustained traffic, and production deployment performance.

## 10. Day 7 — Repeatability Benchmark

Three consecutive tests were conducted using the same k6 configuration:

- Virtual users: 100
- Duration: 30 seconds
- URL selection: 50,000 random seeded URLs
- Expected response: HTTP 302

### Results

| Metric               |    Run 1 |    Run 2 |    Run 3 |   Average |
| -------------------- | -------: | -------: | -------: | --------: |
| Requests             |   64,141 |   66,125 |   67,340 | 65,868.67 |
| Throughput (req/s)   | 2,135.13 | 2,196.97 | 2,242.79 |  2,191.63 |
| Average latency (ms) |    46.68 |    45.34 |    44.44 |     45.49 |
| Median latency (ms)  |    44.39 |    42.68 |    41.40 |     42.82 |
| P95 latency (ms)     |    70.61 |    68.64 |    62.42 |     67.22 |
| Failed requests      |       0% |       0% |       0% |        0% |

### Analysis

- All three benchmark runs completed without failed requests.
- Throughput increased across consecutive runs.
- P95 latency decreased across the three runs.
- Average throughput was approximately 2,191.63 requests per second.

### Conclusion

The repeated tests demonstrate consistent redirect performance under the tested local workload. Results should be interpreted alongside cache state, background job activity, and test environment conditions.
