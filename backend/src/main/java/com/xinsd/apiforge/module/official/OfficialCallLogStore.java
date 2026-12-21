package com.xinsd.apiforge.module.official;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.format.DateTimeParseException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * 正式接口调用日志的 ES 存取。写入走独立线程池（审计不阻塞 /open 响应），
 * 写失败只记 WARN 日志与计数、不中断调用；查询失败直接抛错给前端展示，不做静默降级。
 * 写入路径同样先 ensureIndex：避免启动时 ES 未就绪、首条写入按动态映射定型后与显式 mapping 冲突。
 */
@Service
public class OfficialCallLogStore {
  private static final Logger LOG = LoggerFactory.getLogger(OfficialCallLogStore.class);
  private final String baseUrl;
  private final boolean enabled;
  private final String index;
  private final HttpClient client;
  private final ThreadPoolExecutor writerPool;
  /** 连接失败原因，供前端状态展示；null 表示最近一次交互正常 */
  private volatile String lastError;
  private volatile long failedWrites;
  private volatile long droppedWrites;
  /** 索引已在当前进程内确认过（存在或创建成功），避免每次查询都 PUT */
  private volatile boolean indexReady;

  public OfficialCallLogStore(
      @Value("${app.elasticsearch.base-url}") String baseUrl,
      @Value("${app.elasticsearch.enabled}") boolean enabled,
      @Value("${app.elasticsearch.index}") String index,
      @Value("${app.http.connect-timeout-ms:5000}") long connectTimeoutMs
  ) {
    this.baseUrl = baseUrl.replaceAll("/+$", "");
    this.enabled = enabled;
    this.index = index;
    this.client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofMillis(connectTimeoutMs))
        .build();
    // 拒绝策略显式计数：丢弃也计入 failedWrites，与前端健康面板语义一致
    this.writerPool = new ThreadPoolExecutor(1, 1, 60, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(2000), r -> {
          Thread thread = new Thread(r, "official-call-log-writer");
          thread.setDaemon(true);
          return thread;
        }, (runnable, executor) -> droppedWrites++);
  }

  @PostConstruct
  public void init() {
    try {
      ensureIndex();
    } catch (Exception e) {
      // 启动时 ES 不可用不阻断应用，但必须把状态暴露给前端与日志
      lastError = e.getMessage();
      LOG.warn("[official-call-log] ES 索引初始化失败，将在下次查询/写入时重试: {}", e.getMessage());
    }
  }

  /** 建索引（不存在则创建），并补齐 mapping；幂等 */
  public synchronized void ensureIndex() {
    if (!enabled || indexReady) {
      return;
    }
    String properties = """
        {
          "properties": {
            "officialApiId": {"type": "keyword"},
            "projectAppId": {"type": "keyword"},
            "officialApiName": {"type": "keyword"},
            "sourceType": {"type": "keyword"},
            "method": {"type": "keyword"},
            "path": {"type": "keyword"},
              "requestPath": {"type": "text", "fields": {"keyword": {"type": "keyword", "ignore_above": 512}}},
            "statusCode": {"type": "integer"},
            "success": {"type": "boolean"},
            "matched": {"type": "boolean"},
            "durationMs": {"type": "integer"},
            "requestQuery": {"type": "text"},
            "requestBody": {"type": "text"},
            "responseSnippet": {"type": "text"},
              "errorMessage": {"type": "text", "fields": {"keyword": {"type": "keyword", "ignore_above": 1024}}},
              "clientIp": {"type": "ip"},
              "calledAt": {"type": "date"},
              "spanCount": {"type": "integer"},
              "hasSpanErrors": {"type": "boolean"},
              "spans": {"type": "object", "enabled": false}
          }
        }
        """;
    if (!indexExists()) {
      // 建索引时需要外层 mappings 包装
      execute("PUT", "/" + index, "{\"mappings\": " + properties + "}");
    } else {
      try {
        // _mapping 端点直接收 properties，不能带 mappings 包装
        execute("PUT", "/" + index + "/_mapping", properties);
      } catch (IllegalStateException e) {
        // 典型场景：索引曾被动态映射定型（启动时 ES 未就绪就写入），与显式 mapping 冲突且不可在线修复
        throw new IllegalStateException("调用日志索引 " + index + " 的 mapping 与当前定义冲突（"
            + e.getMessage() + "）。请删除该索引后重启应用重建：" + baseUrl + "/" + index, e);
      }
    }
    indexReady = true;
  }

  private boolean indexExists() {
    try {
      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(baseUrl + "/" + index))
          .timeout(Duration.ofSeconds(10))
          .GET()
          .build();
      HttpResponse<byte[]> response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
      if (response.statusCode() == 200) {
        return true;
      }
      if (response.statusCode() == 404) {
        return false;
      }
      throw new IllegalStateException("ES HEAD " + index + " -> " + response.statusCode());
    } catch (java.io.IOException e) {
      lastError = e.getMessage();
      throw new IllegalStateException("ES 连接失败（" + baseUrl + "）：" + e.getMessage(), e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("ES 请求被中断", e);
    }
  }

  private void startBulkSchedulerOnce() {
    if (bulkSchedulerStarted) {
      return;
    }
    synchronized (pendingBodies) {
      if (bulkSchedulerStarted) {
        return;
      }
      bulkSchedulerStarted = true;
    }
    bulkScheduler.scheduleAtFixedRate(this::flushBulk, BULK_FLUSH_INTERVAL_MILLIS, BULK_FLUSH_INTERVAL_MILLIS, java.util.concurrent.TimeUnit.MILLISECONDS);
  }

  /** 把缓冲中的日志一次性 _bulk 写入 ES；空缓冲与 ES 不可用时静默跳过（下轮重试） */
  private void flushBulk() {
    List<String> batch;
    synchronized (pendingBodies) {
      if (pendingBodies.isEmpty()) {
        return;
      }
      batch = new ArrayList<>(pendingBodies);
      pendingBodies.clear();
    }
    try {
      ensureIndex();
      StringBuilder ndjson = new StringBuilder();
      for (String body : batch) {
        ndjson.append("{\"index\":{}}\n").append(body).append('\n');
      }
      execute("POST", "/" + index + "/_bulk", ndjson.toString());
      lastError = null;
    } catch (Exception e) {
      failedWrites += batch.size();
      lastError = e.getMessage();
      LOG.warn("[official-call-log] ES 批量写入失败(累计失败 {}): {}", failedWrites, e.getMessage());
    }
  }

  /** 批量写入缓冲：满 BATCH_SIZE 或到达 FLUSH_INTERVAL_MILLIS 时一次 _bulk 提交，显著降低高并发下的 ES 请求数 */
  private static final int BULK_BATCH_SIZE = 200;
  private static final long BULK_FLUSH_INTERVAL_MILLIS = 5000;
  /** ES 默认 max_result_window，深分页钳制依据 */
  private static final int ES_MAX_RESULT_WINDOW = 10_000;
  private final List<String> pendingBodies = new ArrayList<>();
  private final ScheduledExecutorService bulkScheduler = Executors.newSingleThreadScheduledExecutor(task -> {
    Thread thread = new Thread(task, "official-call-log-bulk-flusher");
    thread.setDaemon(true);
    return thread;
  });
  private volatile boolean bulkSchedulerStarted = false;

  public void indexAsync(Map<String, Object> doc) {
    if (!enabled || doc == null) {
      return;
    }
    startBulkSchedulerOnce();
    try {
      writerPool.execute(() -> {
        boolean shouldFlush;
        synchronized (pendingBodies) {
          pendingBodies.add(Jsons.write(doc));
          shouldFlush = pendingBodies.size() >= BULK_BATCH_SIZE;
        }
        if (shouldFlush) {
          flushBulk();
        }
      });
    } catch (RejectedExecutionException e) {
      droppedWrites++;
      failedWrites++;
      LOG.warn("[official-call-log] ES 写入队列已满，丢弃日志(累计丢弃 {})", droppedWrites);
    }
  }

  /** 分页查询调用记录；ES 不可用时抛错给前端，不做静默降级 */
  public Map<String, Object> search(String officialApiId, String status, String keyword, String from, String to, int page, int size) {
    return search(officialApiId, null, status, keyword, from, to, page, size);
  }

  public Map<String, Object> search(String officialApiId, String projectAppId, String status, String keyword, String from, String to, int page, int size) {
    requireEnabled();
    ensureIndex();
    Map<String, Object> bool = buildQuery(officialApiId, projectAppId, status, keyword, from, to);
    int safeSize = Math.min(Math.max(size, 1), 100);
    int safePage = Math.max(page, 1);
    // ES 默认 max_result_window=10000：深翻页越界会 500，钳制在窗口内并提示改用时间/状态过滤
    int maxOffset = ES_MAX_RESULT_WINDOW - safeSize;
    if ((safePage - 1) * safeSize > maxOffset) {
      throw com.xinsd.apiforge.common.ApiException.badRequest("分页过深（最多支持前 " + (maxOffset + safeSize) + " 条），请缩小时间范围或按状态过滤后查看");
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("query", Map.of("bool", bool));
    body.put("from", (safePage - 1) * safeSize);
    body.put("size", safeSize);
    body.put("sort", List.of(Map.of("calledAt", Map.of("order", "desc"))));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> hits = Jsons.map(response.get("hits"));
    List<Map<String, Object>> items = new ArrayList<>();
    for (Object item : Jsons.list(hits.get("hits"))) {
      Map<String, Object> hit = Jsons.map(item);
      Map<String, Object> source = Jsons.map(hit.get("_source"));
      source.put("id", String.valueOf(hit.get("_id")));
      items.add(source);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("total", ((Map<?, ?>) hits.getOrDefault("total", Map.of("value", items.size()))).get("value"));
    result.put("page", safePage);
    result.put("size", safeSize);
    result.put("items", items);
    return result;
  }

  /** 单条调用记录（含链路 spans），供单调用 AI 诊断与详情展示 */
  public Map<String, Object> docById(String callId) {
    requireEnabled();
    ensureIndex();
    String encoded = URLEncoder.encode(callId == null ? "" : callId, StandardCharsets.UTF_8);
    // 文档不存在是正常业务分支（DEF-03：此前 ES 404 被 execute 当异常抛出，永远到不了下面的 notFound 文案）
    String text = executeOrNullOn404("GET", "/" + index + "/_doc/" + encoded);
    if (text == null) {
      throw com.xinsd.apiforge.common.ApiException.notFound("调用记录不存在：" + callId);
    }
    Map<String, Object> response = Jsons.map(Jsons.parse(text));
    if (Boolean.TRUE.equals(response.get("found"))) {
      Map<String, Object> source = Jsons.map(response.get("_source"));
      source.put("id", String.valueOf(response.get("_id")));
      return source;
    }
    throw com.xinsd.apiforge.common.ApiException.notFound("调用记录不存在");
  }

  /**
   * 调用情况统计聚合：总量/失败数/耗时分位/每分钟峰值/Top 错误/最慢与最近失败样本（含 spans），供概览与 AI 诊断。
   */
  /** 六个滚动时间窗的调用量计数（分钟/小时/日/周/月/年），单次 ES filters 聚合返回 */
  public Map<String, Object> countsByWindows(String officialApiId) {
    return countsByWindows(officialApiId, null);
  }

  public Map<String, Object> countsByWindows(String officialApiId, String projectAppId) {
    requireEnabled();
    ensureIndex();
    Map<String, Object> bool = buildQuery(officialApiId, projectAppId, "all", null, null, null);
    long now = System.currentTimeMillis();
    Map<String, Object> filters = new LinkedHashMap<>();
    filters.put("minute", rangeSince(now - 60_000L));
    filters.put("hour", rangeSince(now - 3_600_000L));
    filters.put("day", rangeSince(now - 86_400_000L));
    filters.put("week", rangeSince(now - 7L * 86_400_000L));
    filters.put("month", rangeSince(now - 30L * 86_400_000L));
    filters.put("year", rangeSince(now - 365L * 86_400_000L));
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", bool));
    body.put("aggs", Map.of("windows", Map.of("filters", Map.of("filters", filters))));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    // filters 聚合（keyed）结果位于 aggregations.windows.buckets.<name>.doc_count
    Map<String, Object> buckets = Jsons.map(Jsons.map(aggregations.get("windows")).get("buckets"));
    Map<String, Object> result = new LinkedHashMap<>();
    for (String key : filters.keySet()) {
      result.put(key, totalValue(Jsons.map(buckets.get(key)).get("doc_count")));
    }
    return result;
  }

  /**
   * 调用量趋势：按日（近 30 天）/月（近 12 个月）/年（近 5 年）分桶，空桶补 0。
   * 桶边界按调用方时区对齐（如 Asia/Shanghai），返回桶起点 epoch 毫秒，由前端格式化。
   */
  public Map<String, Object> trend(String officialApiId, String granularity, String timeZone) {
    return trend(officialApiId, granularity, timeZone, null, null);
  }

  /** 支持自定义时间窗（from/to ISO，可选）：滚动加载分页查看时按窗口取数 */
  public Map<String, Object> trend(String officialApiId, String granularity, String timeZone, String from, String to) {
    return trend(officialApiId, null, granularity, timeZone, from, to);
  }

  public Map<String, Object> trend(String officialApiId, String projectAppId, String granularity, String timeZone, String from, String to) {
    requireEnabled();
    ensureIndex();
    ZoneId zone;
    try {
      zone = ZoneId.of(timeZone);
    } catch (java.time.DateTimeException e) {
      throw ApiException.badRequest("时区参数 timeZone 不合法：" + timeZone);
    }
    ZonedDateTime now = ZonedDateTime.now(zone);
    ZonedDateTime today = now.truncatedTo(ChronoUnit.DAYS);
    ZonedDateTime start = null;
    ZonedDateTime customEnd = null;
    if (from != null && !from.isBlank()) {
      // 自定义窗口：start 取 from 所在天起始，end 取 to（缺省 now）
      start = java.time.Instant.parse(parseInstantOrThrow(from, "from")).atZone(zone).toLocalDate().atStartOfDay(zone);
      if (to != null && !to.isBlank()) {
        customEnd = java.time.Instant.parse(parseInstantOrThrow(to, "to")).atZone(zone);
      }
    }
    String interval = switch (granularity) {
      case "day" -> "1d";
      case "month" -> "1M";
      case "year" -> "1y";
      default -> throw ApiException.badRequest("granularity 仅支持 day/month/year");
    };
    if (start == null) {
      switch (granularity) {
        case "day" -> start = today.minusDays(29);
        case "month" -> start = today.withDayOfMonth(1).minusMonths(11);
        case "year" -> start = today.withDayOfYear(1).minusYears(4);
      }
    } else {
      long spanMs = (customEnd != null ? customEnd.toInstant().toEpochMilli() : now.toInstant().toEpochMilli()) - start.toInstant().toEpochMilli();
      Long max = MAX_SPAN_MILLIS.get(granularity);
      if (max != null && spanMs > max + 86_400_000L) {
        throw ApiException.badRequest("该维度最大查询跨度为 " + spanLabel(max) + "，请缩小时间范围");
      }
    }
    Map<String, Object> bool = buildQuery(officialApiId, projectAppId, "all", null, start.toInstant().toString(),
        customEnd != null ? customEnd.toInstant().toString() : null);
    Map<String, Object> histogram = new LinkedHashMap<>();
    histogram.put("field", "calledAt");
    histogram.put("calendar_interval", interval);
    histogram.put("time_zone", zone.getId());
    histogram.put("min_doc_count", 0);
    Object boundMax = customEnd != null ? customEnd.toInstant().toEpochMilli() : now.toInstant().toEpochMilli();
    histogram.put("extended_bounds", Map.of("min", start.toInstant().toEpochMilli(), "max", boundMax));
    Map<String, Object> subAggs = new LinkedHashMap<>();
    subAggs.put("failures", Map.of("filter", Map.of("term", Map.of("success", false))));
    subAggs.put("avg_duration", Map.of("avg", Map.of("field", "durationMs")));
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", bool));
    body.put("aggs", Map.of("trend", Map.of("date_histogram", histogram, "aggs", subAggs)));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    List<Map<String, Object>> buckets = new ArrayList<>();
    for (Object bucket : Jsons.list(Jsons.map(aggregations.get("trend")).get("buckets"))) {
      Map<String, Object> b = Jsons.map(bucket);
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("start", ((Number) b.get("key")).longValue());
      item.put("total", totalValue(b.get("doc_count")));
      item.put("failures", totalValue(Jsons.map(b.get("failures")).get("doc_count")));
      item.put("avgMs", avgOrNull(Jsons.map(b.get("avg_duration")).get("value")));
      buckets.add(item);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("granularity", granularity);
    result.put("timeZone", zone.getId());
    result.put("buckets", buckets);
    return result;
  }

  /**
   * QPS 时间序列：按窗口长度自适应粒度（≤2h 用 1s、≤2d 用 30s、≤8d 用 5m、其余 1h），
   * 返回 {intervalSeconds, points: [{ts, qps}]}，qps = 桶计数 / 粒度秒数（即平均每秒请求数）。
   */
  public Map<String, Object> qpsSeries(String officialApiId, String from, String to) {
    requireEnabled();
    ensureIndex();
    long start = java.time.Instant.parse(parseInstantOrThrow(from, "from")).toEpochMilli();
    long end = to == null || to.isBlank() ? System.currentTimeMillis()
        : java.time.Instant.parse(parseInstantOrThrow(to, "to")).toEpochMilli();
    if (end <= start) {
      throw ApiException.badRequest("结束时间需晚于开始时间");
    }
    long spanMs = end - start;
    long intervalSeconds;
    if (spanMs <= 2 * 3_600_000L) {
      intervalSeconds = 1;
    } else if (spanMs <= 2 * 86_400_000L) {
      intervalSeconds = 30;
    } else if (spanMs <= 8 * 86_400_000L) {
      intervalSeconds = 300;
    } else {
      intervalSeconds = 3600;
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", buildQuery(officialApiId, "all", null, from, to)));
    body.put("aggs", Map.of("series", Map.of(
        "date_histogram", Map.of(
            "field", "calledAt",
            "fixed_interval", intervalSeconds + "s",
            "min_doc_count", 1))));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> buckets = Jsons.map(Jsons.map(response.get("aggregations")).get("series"));
    List<Map<String, Object>> points = new ArrayList<>();
    for (Object bucket : buckets.get("buckets") instanceof List<?> list ? list : List.of()) {
      Map<String, Object> item = Jsons.map(bucket);
      long count = totalValue(item.get("doc_count"));
      points.add(Map.of(
          "ts", String.valueOf(item.getOrDefault("key_as_string", "")),
          "qps", Math.round(count * 10000.0 / intervalSeconds) / 10000.0));
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("intervalSeconds", intervalSeconds);
    result.put("from", java.time.Instant.ofEpochMilli(start).toString());
    result.put("to", java.time.Instant.ofEpochMilli(end).toString());
    result.put("points", points);
    return result;
  }

  /** 六个滚动时间窗（分钟起）的峰值 QPS：单次查询，filters 每桶内 per-second 直方图 + max_bucket 管道聚合 */
  public Map<String, Object> qpsPeaks(String officialApiId) {
    return qpsPeaks(officialApiId, null);
  }

  public Map<String, Object> qpsPeaks(String officialApiId, String projectAppId) {
    requireEnabled();
    ensureIndex();
    long now = System.currentTimeMillis();
    Map<String, Object> filters = new LinkedHashMap<>();
    filters.put("minute", rangeSince(now - 60_000L));
    filters.put("hour", rangeSince(now - 3_600_000L));
    filters.put("day", rangeSince(now - 86_400_000L));
    filters.put("week", rangeSince(now - 7L * 86_400_000L));
    filters.put("month", rangeSince(now - 30L * 86_400_000L));
    filters.put("year", rangeSince(now - 365L * 86_400_000L));
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", buildQuery(officialApiId, projectAppId, "all", null, null, null)));
    body.put("aggs", Map.of("windows", Map.of(
        "filters", Map.of("filters", filters),
        "aggs", Map.of(
            "per_second", Map.of("date_histogram", Map.of("field", "calledAt", "fixed_interval", "1s", "min_doc_count", 1)),
            "peak_qps", Map.of("max_bucket", Map.of("buckets_path", "per_second._count"))))));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Object bucketsRaw = Jsons.map(Jsons.map(response.get("aggregations")).get("windows")).get("buckets");
    Map<String, Object> buckets = bucketsRaw instanceof Map<?, ?> map ? Jsons.map(map) : Map.of();
    Map<String, Object> result = new LinkedHashMap<>();
    for (String key : List.of("minute", "hour", "day", "week", "month", "year")) {
      Map<String, Object> window = Jsons.map(buckets.get(key));
      Object peak = Jsons.map(window.get("peak_qps")).get("value");
      result.put(key, peak instanceof Number number ? number.intValue() : 0);
    }
    return result;
  }

  /** 使用该项目密钥的调用：合计，以及按正式接口拆开。没有调用的接口不会出现。 */
  public Map<String, Object> windowsByProject(String projectAppId) {
    requireEnabled();
    ensureIndex();
    long now = System.currentTimeMillis();
    Map<String, Object> filters = new LinkedHashMap<>();
    filters.put("minute", rangeSince(now - 60_000L));
    filters.put("hour", rangeSince(now - 3_600_000L));
    filters.put("day", rangeSince(now - 86_400_000L));
    filters.put("week", rangeSince(now - 7L * 86_400_000L));
    filters.put("month", rangeSince(now - 30L * 86_400_000L));
    filters.put("year", rangeSince(now - 365L * 86_400_000L));
    Map<String, Object> windowAggs = Map.of(
        "per_second", Map.of("date_histogram", Map.of("field", "calledAt", "fixed_interval", "1s", "min_doc_count", 1)),
        "peak_qps", Map.of("max_bucket", Map.of("buckets_path", "per_second._count")));
    Map<String, Object> windowsAgg = new LinkedHashMap<>();
    windowsAgg.put("filters", Map.of("filters", filters));
    windowsAgg.put("aggs", windowAggs);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", buildQuery(null, projectAppId, "all", null, null, null)));
    body.put("aggs", Map.of(
        "windows", windowsAgg,
        "by_api", Map.of(
            "terms", Map.of("field", "officialApiId", "size", 1000),
            "aggs", Map.of("windows", windowsAgg))));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    Map<String, Object> totalCounts = new LinkedHashMap<>();
    Map<String, Object> totalPeaks = new LinkedHashMap<>();
    readWindows(Jsons.map(aggregations.get("windows")).get("buckets"), totalCounts, totalPeaks);
    Map<String, Object> apis = new LinkedHashMap<>();
    Object byApi = Jsons.map(aggregations.get("by_api")).get("buckets");
    if (byApi instanceof List<?> list) {
      for (Object bucket : list) {
        Map<String, Object> item = Jsons.map(bucket);
        Map<String, Object> counts = new LinkedHashMap<>();
        Map<String, Object> peaks = new LinkedHashMap<>();
        readWindows(Jsons.map(item.get("windows")).get("buckets"), counts, peaks);
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("counts", counts);
        row.put("qpsPeaks", peaks);
        apis.put(String.valueOf(item.get("key")), row);
      }
    }
    Map<String, Object> total = new LinkedHashMap<>();
    total.put("counts", totalCounts);
    total.put("qpsPeaks", totalPeaks);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("total", total);
    result.put("apis", apis);
    return result;
  }

  private void readWindows(Object bucketsRaw, Map<String, Object> counts, Map<String, Object> peaks) {
    Map<String, Object> buckets = bucketsRaw instanceof Map<?, ?> map ? Jsons.map(map) : Map.of();
    for (String key : List.of("minute", "hour", "day", "week", "month", "year")) {
      Map<String, Object> window = Jsons.map(buckets.get(key));
      counts.put(key, totalValue(window.get("doc_count")));
      Object peak = Jsons.map(window.get("peak_qps")).get("value");
      peaks.put(key, peak instanceof Number number ? number.intValue() : 0);
    }
  }

  /**
   * QPS 峰值趋势：按维度分桶（秒/分/时/周/月/年），每桶值为桶内最大单秒请求数（峰值 QPS）。
   * 秒维度桶值即该秒请求数；其余维度用嵌套聚合（外层 date_histogram + 桶内 per-second + max_bucket 管道）。
   * 空桶补 0 并对齐到当前时间（extended_bounds），折线图时间轴最右端即当前时刻。
   * 支持自定义时间窗（from/to ISO，可选）：滚动加载分页查看时按窗口取数。
   */
  public Map<String, Object> qpsPeakTrend(String officialApiId, String granularity, String timeZone, String from, String to) {
    return qpsPeakTrend(officialApiId, null, granularity, timeZone, from, to);
  }

  public Map<String, Object> qpsPeakTrend(String officialApiId, String projectAppId, String granularity, String timeZone, String from, String to) {
    requireEnabled();
    ensureIndex();
    ZoneId zone;
    try {
      zone = ZoneId.of(timeZone);
    } catch (java.time.DateTimeException e) {
      throw ApiException.badRequest("时区参数 timeZone 不合法：" + timeZone);
    }
    ZonedDateTime now = ZonedDateTime.now(zone);
    ZonedDateTime today = now.truncatedTo(ChronoUnit.DAYS);
    ZonedDateTime customStart = null;
    ZonedDateTime customEnd = null;
    if (from != null && !from.isBlank()) {
      customStart = java.time.Instant.parse(parseInstantOrThrow(from, "from")).atZone(zone);
      customEnd = to != null && !to.isBlank()
          ? java.time.Instant.parse(parseInstantOrThrow(to, "to")).atZone(zone)
          : now;
    }
    // 每个维度的桶间隔与窗口（与调用量趋势的窗口规模对齐）
    final String interval;
    final boolean fixedInterval;
    final ZonedDateTime start;
    if (customStart != null) {
      start = customStart;
      long spanMs = (customEnd != null ? customEnd.toInstant().toEpochMilli() : now.toInstant().toEpochMilli()) - customStart.toInstant().toEpochMilli();
      Long max = MAX_SPAN_MILLIS.get(granularity);
      if (max != null && spanMs > max + 5_000L) {
        throw ApiException.badRequest("该维度最大查询跨度为 " + spanLabel(max) + "，请缩小时间范围");
      }
      switch (granularity) {
        case "second" -> {
          interval = "1s";
          fixedInterval = true;
        }
        case "minute" -> {
          interval = "1m";
          fixedInterval = true;
        }
        case "hour" -> {
          interval = "1h";
          fixedInterval = true;
        }
        case "week" -> {
          interval = "1w";
          fixedInterval = false;
        }
        case "month" -> {
          interval = "1M";
          fixedInterval = false;
        }
        case "year" -> {
          interval = "1y";
          fixedInterval = false;
        }
        default -> throw ApiException.badRequest("granularity 仅支持 second/minute/hour/week/month/year");
      }
    } else {
      switch (granularity) {
        case "second" -> {
          interval = "1s";
          fixedInterval = true;
          start = now.minusMinutes(10);
        }
        case "minute" -> {
          interval = "1m";
          fixedInterval = true;
          start = today.minusDays(1);
        }
        case "hour" -> {
          interval = "1h";
          fixedInterval = true;
          start = today.minusDays(30);
        }
        case "week" -> {
          interval = "1w";
          fixedInterval = false;
          start = today.withDayOfMonth(1).minusMonths(11);
        }
        case "month" -> {
          interval = "1M";
          fixedInterval = false;
          start = today.withDayOfYear(1).minusYears(4);
        }
        case "year" -> {
          interval = "1y";
          fixedInterval = false;
          start = today.withDayOfYear(1).minusYears(9);
        }
        default -> throw ApiException.badRequest("granularity 仅支持 second/minute/hour/week/month/year");
      }
    }
    Map<String, Object> bool = buildQuery(officialApiId, projectAppId, "all", null, start.toInstant().toString(),
        customEnd != null ? customEnd.toInstant().toString() : null);
    Map<String, Object> histogram = new LinkedHashMap<>();
    histogram.put("field", "calledAt");
    if (fixedInterval) {
      histogram.put("fixed_interval", interval);
    } else {
      histogram.put("calendar_interval", interval);
    }
    histogram.put("time_zone", zone.getId());
    histogram.put("min_doc_count", 0);
    Object boundMax = customEnd != null ? customEnd.toInstant().toEpochMilli() : now.toInstant().toEpochMilli();
    histogram.put("extended_bounds", Map.of("min", start.toInstant().toEpochMilli(), "max", boundMax));
    // 秒维度的桶计数就是 QPS；其余维度取桶内 per-second 的最大计数（峰值 QPS）
    Map<String, Object> subAggs = new LinkedHashMap<>();
    if (!"second".equals(granularity)) {
      subAggs.put("per_second", Map.of("date_histogram", Map.of("field", "calledAt", "fixed_interval", "1s", "min_doc_count", 1)));
      subAggs.put("peak", Map.of("max_bucket", Map.of("buckets_path", "per_second._count")));
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", bool));
    Map<String, Object> trendAggs = new LinkedHashMap<>();
    trendAggs.put("date_histogram", histogram);
    if (!subAggs.isEmpty()) {
      trendAggs.put("aggs", subAggs);
    }
    body.put("aggs", Map.of("trend", trendAggs));
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    List<Map<String, Object>> buckets = new ArrayList<>();
    for (Object bucket : Jsons.list(Jsons.map(aggregations.get("trend")).get("buckets"))) {
      Map<String, Object> b = Jsons.map(bucket);
      long peak;
      if ("second".equals(granularity)) {
        peak = totalValue(b.get("doc_count"));
      } else {
        Object value = Jsons.map(b.get("peak")).get("value");
        peak = value instanceof Number number ? number.longValue() : 0;
      }
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("start", ((Number) b.get("key")).longValue());
      item.put("peak", peak);
      buckets.add(item);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("granularity", granularity);
    result.put("timeZone", zone.getId());
    result.put("buckets", buckets);
    return result;
  }

  /** 各维度允许的最大查询跨度（毫秒）：秒=10分钟、分=5小时、时=5天、天=100天、周=50周、月=24个月、年=10年 */
  private static final Map<String, Long> MAX_SPAN_MILLIS = Map.of(
      "second", 10L * 60_000,
      "minute", 5L * 3_600_000,
      "hour", 5L * 86_400_000,
      "day", 100L * 86_400_000,
      "week", 50L * 7 * 86_400_000,
      "month", 24L * 31 * 86_400_000,
      "year", 10L * 366 * 86_400_000);

  /** 跨度文案：<1 小时用分钟、<1 天用小时、其余用天 */
  private static String spanLabel(long millis) {
    if (millis < 3_600_000L) {
      return (millis / 60_000L) + " 分钟";
    }
    if (millis < 86_400_000L) {
      return (millis / 3_600_000L) + " 小时";
    }
    if (millis <= 100L * 86_400_000L) {
      return (millis / 86_400_000L) + " 天";
    }
    // 月/年维度上限：按固定文案（天数近似值不适合直接展示）
    return millis <= 24L * 31 * 86_400_000L ? "24 个月" : "10 年";
  }

  /** calledAt >= since 的 range 查询子句（filters 聚合的每个桶是一个查询子句） */
  private static Map<String, Object> rangeSince(long since) {
    return Map.of("range", Map.of("calledAt", Map.of("gte", java.time.Instant.ofEpochMilli(since).toString())));
  }

  public Map<String, Object> stats(String officialApiId, String status, String from, String to) {
    return stats(officialApiId, null, status, from, to);
  }

  public Map<String, Object> stats(String officialApiId, String projectAppId, String status, String from, String to) {
    requireEnabled();
    ensureIndex();
    Map<String, Object> bool = buildQuery(officialApiId, projectAppId, status, null, from, to);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", bool));
    Map<String, Object> aggs = new LinkedHashMap<>();
    aggs.put("failures", Map.of(
        "filter", Map.of("term", Map.of("success", false)),
        "aggs", Map.of("top_errors", Map.of("terms", Map.of("field", "errorMessage.keyword", "size", 5)))));
    aggs.put("avg_duration", Map.of("avg", Map.of("field", "durationMs")));
    aggs.put("duration_percentiles", Map.of("percentiles", Map.of("field", "durationMs", "percents", List.of(50, 95, 99))));
    aggs.put("per_minute", Map.of("date_histogram", Map.of("field", "calledAt", "calendar_interval", "1m", "min_doc_count", 1)));
    aggs.put("slowest", Map.of(
        "top_hits", Map.of("size", 5, "sort", List.of(Map.of("durationMs", Map.of("order", "desc"))),
            "_source", List.of("officialApiId", "officialApiName", "version", "method", "requestPath", "statusCode", "success", "durationMs", "errorMessage", "clientIp", "calledAt", "spans", "spanCount"))));
    aggs.put("recent_failures", Map.of(
        "filter", Map.of("term", Map.of("success", false)),
        "aggs", Map.of("latest", Map.of("top_hits", Map.of("size", 5, "sort", List.of(Map.of("calledAt", Map.of("order", "desc"))),
            "_source", List.of("officialApiId", "officialApiName", "version", "method", "requestPath", "statusCode", "success", "durationMs", "errorMessage", "clientIp", "calledAt", "spans", "spanCount"))))));
    body.put("aggs", aggs);
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> hits = Jsons.map(response.get("hits"));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    Map<String, Object> failuresAgg = Jsons.map(aggregations.get("failures"));
    long total = totalValue(hits.get("total"));
    long failureCount = totalValue(failuresAgg.get("doc_count"));
    List<Map<String, Object>> topErrors = new ArrayList<>();
    for (Object bucket : Jsons.map(failuresAgg.get("top_errors")).get("buckets") instanceof List<?> list ? list : List.of()) {
      Map<String, Object> b = Jsons.map(bucket);
      topErrors.add(Map.of("error", String.valueOf(b.get("key")), "count", b.get("doc_count")));
    }
    List<Integer> perMinuteCounts = new ArrayList<>();
    for (Object bucket : Jsons.map(aggregations.get("per_minute")).get("buckets") instanceof List<?> list ? list : List.of()) {
      perMinuteCounts.add(((Number) Jsons.map(bucket).get("doc_count")).intValue());
    }
    Map<String, Object> percentiles = Jsons.map(Jsons.map(aggregations.get("duration_percentiles")).get("values"));
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("total", total);
    result.put("failures", failureCount);
    result.put("failureRate", total == 0 ? 0.0 : Math.round(failureCount * 1000.0 / total) / 10.0);
    result.put("avgMs", avgOrNull(Jsons.map(aggregations.get("avg_duration")).get("value")));
    result.put("p50Ms", percentileOrNull(percentiles, "50.0"));
    result.put("p95Ms", percentileOrNull(percentiles, "95.0"));
    result.put("p99Ms", percentileOrNull(percentiles, "99.0"));
    result.put("peakPerMinute", perMinuteCounts.stream().mapToInt(Integer::intValue).max().orElse(0));
    result.put("topErrors", topErrors);
    result.put("slowestCalls", topHitsItems(Jsons.map(aggregations.get("slowest"))));
    result.put("recentFailures", topHitsItems(Jsons.map(Jsons.map(aggregations.get("recent_failures")).get("latest"))));
    return result;
  }

  /**
   * 按接口分组统计：单次 ES 聚合返回每个接口的 total/failures/avg/p95。
   * 供「按接口」视图批量渲染卡片，避免前端逐接口并发请求 stats 造成聚合风暴。
   * status/from/to 语义与 {@link #stats} 一致；无调用的接口不出现在结果里。
   */
  public List<Map<String, Object>> statsByApi(String status, String from, String to) {
    return statsByApi(null, status, from, to);
  }

  public List<Map<String, Object>> statsByApi(String projectAppId, String status, String from, String to) {
    requireEnabled();
    ensureIndex();
    Map<String, Object> bool = buildQuery(null, projectAppId, status, null, from, to);
    Map<String, Object> subAggs = new LinkedHashMap<>();
    subAggs.put("failures", Map.of("filter", Map.of("term", Map.of("success", false))));
    subAggs.put("avg_duration", Map.of("avg", Map.of("field", "durationMs")));
    subAggs.put("duration_percentiles", Map.of("percentiles", Map.of("field", "durationMs", "percents", List.of(50, 95, 99))));
    Map<String, Object> aggs = new LinkedHashMap<>();
    // officialApiId 在索引 mapping 中是 keyword 类型，可直接 terms 聚合
    aggs.put("by_api", Map.of(
        "terms", Map.of("field", "officialApiId", "size", 1000),
        "aggs", subAggs));
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("size", 0);
    body.put("query", Map.of("bool", bool));
    body.put("aggs", aggs);
    Map<String, Object> response = Jsons.map(Jsons.parse(execute("POST", "/" + index + "/_search", Jsons.write(body))));
    Map<String, Object> aggregations = Jsons.map(response.get("aggregations"));
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object bucket : Jsons.map(aggregations.get("by_api")).get("buckets") instanceof List<?> list ? list : List.of()) {
      Map<String, Object> b = Jsons.map(bucket);
      long total = totalValue(b.get("doc_count"));
      long failureCount = totalValue(Jsons.map(b.get("failures")).get("doc_count"));
      Map<String, Object> percentiles = Jsons.map(Jsons.map(b.get("duration_percentiles")).get("values"));
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("officialApiId", String.valueOf(b.get("key")));
      item.put("total", total);
      item.put("failures", failureCount);
      item.put("failureRate", total == 0 ? 0.0 : Math.round(failureCount * 1000.0 / total) / 10.0);
      item.put("avgMs", avgOrNull(Jsons.map(b.get("avg_duration")).get("value")));
      item.put("p95Ms", percentileOrNull(percentiles, "95.0"));
      result.add(item);
    }
    return result;
  }

  /** ISO 时间校验：非法值直接 400，避免 ES 侧 400 被包装成 500 */
  private String parseInstantOrThrow(String value, String field) {
    try {
      return OffsetDateTime.parse(value).toInstant().toString();
    } catch (DateTimeParseException e) {
      throw ApiException.badRequest("时间参数 " + field + " 格式不合法，应为 ISO-8601（如 2026-10-03T08:00:00Z）");
    }
  }

  private long totalValue(Object total) {
    if (total instanceof Number number) {
      return number.longValue();
    }
    if (total instanceof Map<?, ?> map && map.get("value") instanceof Number value) {
      return value.longValue();
    }
    return 0L;
  }

  private List<Map<String, Object>> topHitsItems(Map<String, Object> agg) {
    List<Map<String, Object>> items = new ArrayList<>();
    Map<String, Object> hits = Jsons.map(agg.get("hits"));
    for (Object item : Jsons.list(hits.get("hits"))) {
      Map<String, Object> hit = Jsons.map(item);
      Map<String, Object> source = Jsons.map(hit.get("_source"));
      source.put("id", String.valueOf(hit.get("_id")));
      items.add(source);
    }
    return items;
  }

  private Double avgOrNull(Object value) {
    return value instanceof Number number && !Double.isNaN(number.doubleValue()) ? Math.round(number.doubleValue() * 10.0) / 10.0 : null;
  }

  private Double percentileOrNull(Map<String, Object> values, String key) {
    Object value = values.containsKey(key) ? values.get(key) : values.get(key.replace(".0", ""));
    return avgOrNull(value);
  }

  private Map<String, Object> buildQuery(String officialApiId, String status, String keyword, String from, String to) {
    return buildQuery(officialApiId, null, status, keyword, from, to);
  }

  private Map<String, Object> buildQuery(String officialApiId, String projectAppId, String status, String keyword, String from, String to) {
    List<Map<String, Object>> filters = new ArrayList<>();
    if (projectAppId != null && !projectAppId.isBlank()) {
      filters.add(Map.of("term", Map.of("projectAppId", projectAppId)));
    }
    if (officialApiId != null && !officialApiId.isBlank()) {
      if (officialApiId.contains(",")) {
        List<String> ids = java.util.Arrays.stream(officialApiId.split(","))
            .map(String::trim)
            .filter(id -> !id.isEmpty())
            .toList();
        filters.add(ids.isEmpty()
            ? Map.of("term", Map.of("officialApiId", "__none__"))
            : Map.of("terms", Map.of("officialApiId", ids)));
      } else {
        filters.add(Map.of("term", Map.of("officialApiId", officialApiId)));
      }
    }
    if ("success".equals(status)) {
      filters.add(Map.of("term", Map.of("success", true)));
    } else if ("failure".equals(status)) {
      filters.add(Map.of("term", Map.of("success", false)));
    }
    if ((from != null && !from.isBlank()) || (to != null && !to.isBlank())) {
      Map<String, Object> range = new LinkedHashMap<>();
      if (from != null && !from.isBlank()) {
        range.put("gte", parseInstantOrThrow(from, "from"));
      }
      if (to != null && !to.isBlank()) {
        range.put("lte", parseInstantOrThrow(to, "to"));
      }
      filters.add(Map.of("range", Map.of("calledAt", range)));
    }
    Map<String, Object> bool = new LinkedHashMap<>();
    if (!filters.isEmpty()) {
      bool.put("filter", filters);
    }
    if (keyword != null && !keyword.isBlank()) {
      String kw = keyword.trim();
      // 路径/接口名按子串匹配（keyword 通配符，大小写不敏感）；错误信息按分词容错匹配
      String escaped = kw.replace("\\", "\\\\").replace("*", "\\*").replace("?", "\\?");
      List<Object> should = new ArrayList<>();
      should.add(Map.of("wildcard", Map.of("requestPath.keyword", Map.of("value", "*" + escaped + "*", "case_insensitive", true))));
      should.add(Map.of("wildcard", Map.of("path", Map.of("value", "*" + escaped + "*", "case_insensitive", true))));
      should.add(Map.of("wildcard", Map.of("officialApiName", Map.of("value", "*" + escaped + "*", "case_insensitive", true))));
      should.add(Map.of("wildcard", Map.of("errorMessage.keyword", Map.of("value", "*" + escaped + "*", "case_insensitive", true))));
      should.add(Map.of("simple_query_string", Map.of("fields", List.of("errorMessage"), "query", kw)));
      bool.put("should", should);
      bool.put("minimum_should_match", 1);
    }
    return bool;
  }

  /** ES 连接状态，用于前端展示采集是否正常 */
  public Map<String, Object> status() {
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("enabled", enabled);
    if (!enabled) {
      result.put("connected", false);
      result.put("error", "调用日志采集未启用（app.elasticsearch.enabled=false）");
      return result;
    }
    try {
      execute("GET", "/", null);
      result.put("connected", true);
      result.put("index", index);
      result.put("error", lastError);
      result.put("failedWrites", failedWrites);
      result.put("droppedWrites", droppedWrites);
    } catch (Exception e) {
      result.put("connected", false);
      result.put("index", index);
      result.put("error", lastError != null ? lastError : e.getMessage());
      result.put("failedWrites", failedWrites);
      result.put("droppedWrites", droppedWrites);
    }
    return result;
  }

  private void requireEnabled() {
    if (!enabled) {
      throw ApiException.badRequest("调用日志采集未启用（app.elasticsearch.enabled=false）");
    }
  }

  /** 允许 404 的 ES GET：文档不存在返回 null，其余错误照常抛 IllegalStateException。 */
  private String executeOrNullOn404(String method, String pathAndQuery) {
    try {
      return execute(method, pathAndQuery, null);
    } catch (IllegalStateException e) {
      if (e.getMessage() != null && e.getMessage().contains(" -> 404:")) {
        return null;
      }
      throw e;
    }
  }

  private String execute(String method, String pathAndQuery, String body) {
    try {
      HttpRequest.Builder builder = HttpRequest.newBuilder()
          .uri(URI.create(baseUrl + pathAndQuery))
          .timeout(Duration.ofSeconds(10));
      if ("GET".equals(method)) {
        builder.GET();
      } else {
        builder.header("Content-Type", "application/json")
            .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
      }
      HttpResponse<byte[]> response = client.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
      String text = response.body() == null ? "" : new String(response.body());
      if (response.statusCode() >= 400) {
        // 业务级错误（如查询语法错）由 ES 的 4xx/5xx 状态码表达；200 响应里可能含文档自身的 "error" 字段，不能按文本猜测
        throw new IllegalStateException("ES " + method + " " + pathAndQuery + " -> " + response.statusCode() + ": " + extractEsError(text, response.statusCode()));
      }
      return text;
    } catch (java.io.IOException e) {
      lastError = e.getMessage();
      throw new IllegalStateException("ES 连接失败（" + baseUrl + "）：" + e.getMessage(), e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("ES 请求被中断", e);
    }
  }

  private String extractEsError(String text, int statusCode) {
    try {
      Map<String, Object> map = Jsons.map(Jsons.parse(text));
      Object error = map.get("error");
      if (error instanceof Map<?, ?> errorMap) {
        Object type = errorMap.get("type");
        Object reason = errorMap.get("reason");
        if (reason != null) {
          return (type == null ? "" : type + ": ") + reason;
        }
      }
      if (error != null) {
        return String.valueOf(error);
      }
    } catch (Exception ignored) {
      // 响应不是 JSON 时按原文返回
    }
    String snippet = text.length() > 300 ? text.substring(0, 300) : text;
    return snippet.isBlank() ? "HTTP " + statusCode : snippet;
  }

  @PreDestroy
  public void shutdown() {
    bulkScheduler.shutdownNow();
    writerPool.shutdown();
    // 退出前尽力把缓冲中的日志落库
    flushBulk();
  }
}
