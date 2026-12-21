package com.xinsd.apiforge.module.webhook;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.security.SsrfGuard;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Webhook 事件通知：定时任务完成（task.completed）与正式接口 5xx（official.call.failed）时向
 * 订阅方主动外推。出站走统一 SsrfGuard + OutboundHttpClient；secret 配置时按
 * HMAC-SHA256(body) 签名（X-Webhook-Signature）。MVP 不做投递重试，失败记日志。
 */
@Service
public class WebhookService {
  public static final String EVENT_TASK_COMPLETED = "task.completed";
  public static final String EVENT_OFFICIAL_CALL_FAILED = "official.call.failed";
  public static final List<String> EVENTS = List.of(EVENT_TASK_COMPLETED, EVENT_OFFICIAL_CALL_FAILED);

  private static final Logger LOG = LoggerFactory.getLogger(WebhookService.class);
  /** call.failed 节流：同一 webhook + 接口 60s 内只推一次，避免故障刷屏 */
  private static final long FAILED_THROTTLE_MILLIS = 60_000L;

  private final WebhookMapper mapper;
  private final SsrfGuard ssrfGuard;
  private final OutboundHttpClient outboundHttpClient;
  private final ExecutorService executor = Executors.newFixedThreadPool(2, runnable -> {
    Thread thread = new Thread(runnable, "webhook-dispatch");
    thread.setDaemon(true);
    return thread;
  });
  private final ConcurrentHashMap<String, Long> lastFailedSent = new ConcurrentHashMap<>();

  public WebhookService(WebhookMapper mapper, SsrfGuard ssrfGuard, OutboundHttpClient outboundHttpClient) {
    this.mapper = mapper;
    this.ssrfGuard = ssrfGuard;
    this.outboundHttpClient = outboundHttpClient;
  }

  // ---------- 管理面 CRUD ----------

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (WebhookRecord record : mapper.findAll()) {
      result.add(toMap(record));
    }
    return result;
  }

  public Map<String, Object> create(String name, String url, String secret, Object events, Boolean enabled) {
    WebhookRecord record = new WebhookRecord();
    record.setId(Ids.nanoid());
    applyFields(record, name, url, secret, events, enabled);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    mapper.insert(record);
    return toMap(record);
  }

  public Map<String, Object> update(String id, String name, String url, String secret, Object events, Boolean enabled) {
    WebhookRecord record = require(id);
    applyFields(record, name, url, secret, events, enabled);
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    return toMap(record);
  }

  public void delete(String id) {
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("Webhook 不存在");
    }
  }

  /** 配置页「发送测试」：以当前配置推送一条 test 事件样例（同步执行，便于直接反馈结果） */
  public Map<String, Object> test(String id) {
    WebhookRecord record = require(id);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("webhookId", record.getId());
    payload.put("webhookName", record.getName());
    payload.put("sentAt", Ids.nowIso());
    return deliver(record, "test", payload);
  }

  // ---------- 事件分发 ----------

  /** 入口不抛错：事件投递失败只记日志，不影响业务主流程 */
  public void dispatch(String event, Map<String, Object> payload) {
    for (WebhookRecord record : mapper.findEnabled()) {
      if (!subscribes(record.getEvents(), event)) {
        continue;
      }
      if (EVENT_OFFICIAL_CALL_FAILED.equals(event) && throttled(record.getId(), payload)) {
        continue;
      }
      executor.execute(() -> {
        try {
          deliver(record, event, payload);
        } catch (RuntimeException e) {
          LOG.warn("[webhook] 投递失败 webhook={} event={} : {}", record.getName(), event, e.getMessage());
        }
      });
    }
  }

  private Map<String, Object> deliver(WebhookRecord record, String event, Map<String, Object> payload) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("event", event);
    body.put("sentAt", Ids.nowIso());
    body.put("payload", payload);
    String serialized = Jsons.write(body);
    Map<String, String> headers = new LinkedHashMap<>();
    headers.put("X-Webhook-Event", event);
    headers.put("X-Webhook-Timestamp", String.valueOf(System.currentTimeMillis()));
    if (record.getSecret() != null && !record.getSecret().isBlank()) {
      headers.put("X-Webhook-Signature", hmacSha256Hex(record.getSecret(), serialized));
    }
    try {
      java.net.URI validated = ssrfGuard.validate(record.getUrl());
      HttpResponse<byte[]> response = outboundHttpClient.send("POST", validated.toString(), headers, serialized);
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("ok", response.statusCode() >= 200 && response.statusCode() < 300);
      result.put("status", response.statusCode());
      return result;
    } catch (RuntimeException e) {
      throw ApiException.badRequest("Webhook 投递失败：" + e.getMessage());
    }
  }

  private boolean throttled(String webhookId, Map<String, Object> payload) {
    String key = webhookId + ":" + String.valueOf(payload.get("officialApiId"));
    long now = System.currentTimeMillis();
    Long previous = lastFailedSent.put(key, now);
    return previous != null && now - previous < FAILED_THROTTLE_MILLIS;
  }

  static boolean subscribes(String events, String event) {
    for (String subscribed : String.valueOf(events == null ? "" : events).split(",")) {
      if (event.equals(subscribed.trim())) {
        return true;
      }
    }
    return false;
  }

  private static String hmacSha256Hex(String secret, String content) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      return HexFormat.of().formatHex(mac.doFinal(content.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException("HMAC 计算失败", e);
    }
  }

  // ---------- 校验与映射 ----------

  private void applyFields(WebhookRecord record, String name, String url, String secret, Object events, Boolean enabled) {
    String trimmedName = Values.trim(name, "");
    if (trimmedName.isEmpty()) {
      throw ApiException.badRequest("Webhook 名称不能为空");
    }
    String trimmedUrl = Values.trim(url, "");
    if (trimmedUrl.isEmpty()) {
      throw ApiException.badRequest("回调地址不能为空");
    }
    try {
      ssrfGuard.validate(trimmedUrl);
    } catch (RuntimeException e) {
      throw ApiException.badRequest("回调地址不可用：" + e.getMessage());
    }
    List<String> subscribed = new ArrayList<>();
    for (String event : String.valueOf(events == null ? "" : events).split(",")) {
      String trimmed = event.trim();
      if (trimmed.isEmpty()) continue;
      if (!EVENTS.contains(trimmed)) {
        throw ApiException.badRequest("不支持的事件类型：" + trimmed);
      }
      subscribed.add(trimmed);
    }
    if (subscribed.isEmpty()) {
      throw ApiException.badRequest("至少选择一个订阅事件");
    }
    String trimmedSecret = Values.trim(secret, "");
    if (trimmedSecret.length() > 128) {
      throw ApiException.badRequest("签名密钥过长（上限 128 字符）");
    }
    record.setName(trimmedName.length() > 128 ? trimmedName.substring(0, 128) : trimmedName);
    record.setUrl(trimmedUrl);
    record.setSecret(trimmedSecret.isEmpty() ? null : trimmedSecret);
    record.setEvents(String.join(",", subscribed));
    record.setEnabled(enabled == null || enabled ? 1 : 0);
  }

  private WebhookRecord require(String id) {
    WebhookRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("Webhook 不存在");
    }
    return record;
  }

  private static Map<String, Object> toMap(WebhookRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("url", record.getUrl());
    map.put("secret", record.getSecret() == null || record.getSecret().isBlank() ? "" : "••••••");
    map.put("secretSet", record.getSecret() != null && !record.getSecret().isBlank());
    map.put("events", List.of(String.valueOf(record.getEvents()).split(",")));
    map.put("enabled", record.getEnabled() != null && record.getEnabled() == 1);
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }
}
