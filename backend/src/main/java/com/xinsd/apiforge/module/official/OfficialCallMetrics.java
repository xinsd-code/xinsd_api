package com.xinsd.apiforge.module.official;

import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * 正式接口调用的进程内实时计数（QPS / 调用量），为高并发场景设计：
 * - 写入为无锁队列外的 ConcurrentHashMap.compute（同一秒桶内原子），微秒级完成，不产生网络/磁盘 IO；
 * - 与 ES 调用日志互补：日志异步批量落 ES（可能延迟/丢弃），本计数器始终实时准确；
 * - 只保留最近 26 小时的秒桶（定时清理），内存上限 = 接口数 × 93600 桶。
 */
@Component
public class OfficialCallMetrics {
  private static final long RETENTION_MILLIS = 26 * 3_600_000L;
  private static final long CLEAN_INTERVAL_MINUTES = 10;

  /** apiId → (epochSecond → [total, failures])；compute 对同一 key 原子 */
  private final ConcurrentHashMap<String, ConcurrentHashMap<Long, long[]>> counters = new ConcurrentHashMap<>();
  /** projectAppId → apiId → 秒桶。只记带上该项目密钥的 /open 调用 */
  private final ConcurrentHashMap<String, ConcurrentHashMap<String, ConcurrentHashMap<Long, long[]>>> projectCounters = new ConcurrentHashMap<>();
  private final long startedAtMs = System.currentTimeMillis();
  private final ScheduledExecutorService cleaner = Executors.newSingleThreadScheduledExecutor(task -> {
    Thread thread = new Thread(task, "official-call-metrics-cleaner");
    thread.setDaemon(true);
    return thread;
  });

  public OfficialCallMetrics() {
    cleaner.scheduleAtFixedRate(this::evictExpired, CLEAN_INTERVAL_MINUTES, CLEAN_INTERVAL_MINUTES, TimeUnit.MINUTES);
  }

  /** 调用链路上记录一次调用（纳秒级，高并发安全） */
  public void record(String officialApiId, boolean success) {
    record(officialApiId, null, success);
  }

  /** projectAppId 非空时同时记入该项目密钥的计数，供项目维度的实时窗口使用 */
  public void record(String officialApiId, String projectAppId, boolean success) {
    if (officialApiId == null || officialApiId.isBlank()) {
      return;
    }
    bump(counters.computeIfAbsent(officialApiId, key -> new ConcurrentHashMap<>()), success);
    if (projectAppId != null && !projectAppId.isBlank()) {
      bump(projectCounters
          .computeIfAbsent(projectAppId, key -> new ConcurrentHashMap<>())
          .computeIfAbsent(officialApiId, key -> new ConcurrentHashMap<>()), success);
    }
  }

  private static void bump(ConcurrentHashMap<Long, long[]> seconds, boolean success) {
    long second = System.currentTimeMillis() / 1000;
    seconds.compute(second, (key, value) -> {
      long[] bucket = value == null ? new long[2] : value;
      bucket[0]++;
      if (!success) {
        bucket[1]++;
      }
      return bucket;
    });
  }

  public record WindowStat(long count, long failures, long peakQps, long peakSecond) {}

  /** 该项目密钥打到某一个正式接口的实时窗口 */
  public WindowStat windowInProject(String projectAppId, String officialApiId, long windowMillis) {
    ConcurrentHashMap<String, ConcurrentHashMap<Long, long[]>> apis = projectCounters.get(projectAppId);
    return windowOf(apis == null ? null : apis.get(officialApiId), windowMillis);
  }

  /** 该项目密钥打到全部正式接口的实时窗口（同一秒先加总再取峰值） */
  public WindowStat windowProject(String projectAppId, long windowMillis) {
    ConcurrentHashMap<String, ConcurrentHashMap<Long, long[]>> apis = projectCounters.get(projectAppId);
    if (apis == null || apis.isEmpty()) {
      return new WindowStat(0, 0, 0, 0);
    }
    long nowSec = System.currentTimeMillis() / 1000;
    long fromSec = nowSec - windowMillis / 1000;
    Map<Long, long[]> merged = new HashMap<>();
    for (ConcurrentHashMap<Long, long[]> seconds : apis.values()) {
      mergeWindow(seconds, fromSec, nowSec, merged);
    }
    return reduce(merged);
  }

  /** 窗口内的调用量与峰值 QPS（单秒最大请求数） */
  public WindowStat window(String officialApiId, long windowMillis) {
    return windowOf(counters.get(officialApiId), windowMillis);
  }

  private static WindowStat windowOf(ConcurrentHashMap<Long, long[]> seconds, long windowMillis) {
    long nowSec = System.currentTimeMillis() / 1000;
    long fromSec = nowSec - windowMillis / 1000;
    Map<Long, long[]> merged = new HashMap<>();
    mergeWindow(seconds, fromSec, nowSec, merged);
    return reduce(merged);
  }

  /** 窗口内的调用量与峰值 QPS（全部接口合计：逐秒跨接口求和后取最大秒） */
  public WindowStat windowAll(long windowMillis) {
    long nowSec = System.currentTimeMillis() / 1000;
    long fromSec = nowSec - windowMillis / 1000;
    Map<Long, long[]> merged = new HashMap<>();
    for (ConcurrentHashMap<Long, long[]> seconds : counters.values()) {
      mergeWindow(seconds, fromSec, nowSec, merged);
    }
    return reduce(merged);
  }

  private static void mergeWindow(ConcurrentHashMap<Long, long[]> seconds, long fromSec, long nowSec, Map<Long, long[]> merged) {
    if (seconds == null) {
      return;
    }
    for (Map.Entry<Long, long[]> entry : seconds.entrySet()) {
      if (entry.getKey() < fromSec || entry.getKey() > nowSec) {
        continue;
      }
      long[] bucket = entry.getValue();
      long[] total = merged.computeIfAbsent(entry.getKey(), key -> new long[2]);
      total[0] += bucket[0];
      total[1] += bucket[1];
    }
  }

  private static WindowStat reduce(Map<Long, long[]> merged) {
    long count = 0;
    long failures = 0;
    long peak = 0;
    long peakSecond = 0;
    for (Map.Entry<Long, long[]> entry : merged.entrySet()) {
      count += entry.getValue()[0];
      failures += entry.getValue()[1];
      if (entry.getValue()[0] > peak) {
        peak = entry.getValue()[0];
        peakSecond = entry.getKey();
      }
    }
    return new WindowStat(count, failures, peak, peakSecond);
  }

  /** 计数器启动时间早于窗口起点时，内存数据完整覆盖该窗口 */
  public boolean covers(long windowMillis) {
    return startedAtMs <= System.currentTimeMillis() - windowMillis;
  }

  private void evictExpired() {
    long expireBefore = System.currentTimeMillis() / 1000 - RETENTION_MILLIS / 1000;
    for (ConcurrentHashMap<Long, long[]> seconds : counters.values()) {
      seconds.keySet().removeIf(second -> second < expireBefore);
    }
    for (ConcurrentHashMap<String, ConcurrentHashMap<Long, long[]>> apis : projectCounters.values()) {
      for (ConcurrentHashMap<Long, long[]> seconds : apis.values()) {
        seconds.keySet().removeIf(second -> second < expireBefore);
      }
    }
  }

  @PreDestroy
  public void shutdown() {
    cleaner.shutdownNow();
  }
}
