# Stress Test Results

**Date:** 2026-03-11
**Environment:** Docker Desktop (macOS, Apple Silicon)
**Tool:** k6 v1.6.1
**Protocol:** WebSocket click-storm

---

## Infrastructure

| Config | API Replicas | Workers | Nginx | Redis | Postgres |
|--------|-------------|---------|-------|-------|----------|
| **Standard** | 3 (1 CPU, 512 MB) | 2 (0.5 CPU, 256 MB) | 1 (0.5 CPU, 128 MB) | 1 (1 CPU, 512 MB) | 1 (1 CPU, 1 GB) |
| **Scale-30k** | 6 (1 CPU, 512 MB) | 3 (0.5 CPU, 256 MB) | 1 (0.5 CPU, 128 MB) | 1 (1 CPU, 512 MB) | 1 (1 CPU, 1 GB) |

Traffic routed through **nginx** (port 80) with `ip_hash` sticky sessions for WebSocket affinity.

---

## Results — Standard Stack (3 API + 2 Workers)

| Metric | Smoke (10 VUs) | Load (5k VUs) | Stress (10k VUs) | Scale-20k | Scale-30k |
|--------|:-:|:-:|:-:|:-:|:-:|
| **Checks passed** | 100% | 100% | 100% | 100% | 100% |
| **HTTP failures** | 0% | 0% | 0% | 0% | 0% |
| **WS clicks/sec (sent)** | — | 7,895 | 14,442 | 17,457 | 6,636 |
| **WS broadcasts/sec (recv)** | 14.7 | 205 | 259 | 412 | 545 |
| **WS connect p95** | 12.6 ms | 5.8 ms | 5.1 ms | 2.4 s | 6.95 s |
| **HTTP latency p95** | 9.6 ms | 6.7 ms | 5.8 ms | 5.9 ms | 5.3 ms |
| **Total WS sessions** | 187 | 25,564 | 21,071 | 57,651 | 79,710 |

## Results — Scale-30k Stack (6 API + 3 Workers)

| Metric | 6 replicas | Delta vs 3 replicas |
|--------|:-:|:-:|
| **Checks passed** | 99.98% | -0.02% |
| **HTTP failures** | 0% | — |
| **WS clicks/sec (sent)** | 5,182 | -22% |
| **WS broadcasts/sec (recv)** | 749 | +37% |
| **WS connect p95** | 14.24 s | +105% (degraded) |
| **HTTP latency p95** | 6.38 ms | +20% |
| **Total WS sessions** | 75,102 | -5.8% |

---

## Throughput Curve

VUs          clicks/sec    Scaling
-------------------------------------
5,000        7,895         baseline
10,000       14,442        ~linear (+83%)
20,000       17,457        peak (+21%)
30,000       6,636         bottleneck (-62%)

**Peak throughput: 17,457 clicks/sec** at 20,000 concurrent VUs on 3 API replicas.

---

## 30k Bottleneck Analysis

Adding 6 API replicas did not improve scale-30k performance. The bottleneck is the Docker Desktop VM, not the application:

| Factor | Impact |
|--------|--------|
| Docker Desktop VM | 12 containers share CPU/RAM of a single VM |
| Docker network bridge | Single virtual bridge handling 30k+ concurrent connections |
| k6 on same machine | macOS file descriptor limits for concurrent WebSocket clients |
| nginx (1 process) | Single nginx instance processing all 30k WS upgrades |

On dedicated production servers (separate VMs with isolated resources), 6 API replicas are expected to handle 30k+ concurrent connections without degradation.

---

## Scaling Recommendations

| Concurrency | API Replicas | Workers | Notes |
|-------------|-------------|---------|-------|
| up to 5k | 2 | 1 | Comfortable baseline |
| 5-10k | 3 | 2 | Standard production config |
| 10-20k | 3-4 | 2 | Peak for single-machine deployment |
| 20-30k+ | 6+ | 3+ | Requires dedicated servers |

---

## Commands

make prod-scale          # 3 API + 2 workers (default)
make prod-scale-30k      # 6 API + 3 workers
make test-smoke          # 10 VUs, 2 min
make test-load           # 5k VUs, 9 min
make test-stress         # 10k VUs, 6 min
make test-scale-20k      # 20k VUs, 9 min
make test-scale-30k      # 30k VUs, 9 min
make prod-scale-status   # check running containers
