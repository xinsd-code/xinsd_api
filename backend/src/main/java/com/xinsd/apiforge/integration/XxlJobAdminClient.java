package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.config.XxlJobProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class XxlJobAdminClient {
  private final XxlJobProperties properties;
  private final CookieManager cookies = new CookieManager();
  private final HttpClient http;
  /** 登录态缓存：避免每个操作都强制 login 造成双倍往返与会话泛滥；失效时自动重登一次 */
  private volatile boolean loggedIn;

  public XxlJobAdminClient(XxlJobProperties properties) {
    this.properties = properties;
    this.cookies.setCookiePolicy(CookiePolicy.ACCEPT_ALL);
    this.http = HttpClient.newBuilder()
        .cookieHandler(cookies)
        .connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
  }

  public synchronized int addJob(String taskId, String name, String cron, String handler) {
    int groupId = requireGroupId();
    Map<String, Object> body = postAuthorized("/jobinfo/add", jobFields(groupId, null, taskId, name, cron, handler));
    return requireJobId(body);
  }

  public synchronized void updateJob(int jobId, String taskId, String name, String cron, String handler) {
    int groupId = requireGroupId();
    postAuthorized("/jobinfo/update", jobFields(groupId, jobId, taskId, name, cron, handler));
  }

  public synchronized List<Map<String, Object>> listGroups() {
    Map<String, Object> body = postAuthorized("/jobgroup/pageList", Map.of(
        "appname", "",
        "title", "",
        "start", "0",
        "length", "200"
    ));
    return maps(body.get("data"));
  }

  public synchronized List<Map<String, Object>> listJobs() {
    List<Map<String, Object>> all = new ArrayList<>();
    int start = 0;
    while (true) {
      Map<String, Object> body = postAuthorized("/jobinfo/pageList", Map.of(
          "jobGroup", "0",
          "triggerStatus", "-1",
          "jobDesc", "",
          "executorHandler", "",
          "author", "",
          "start", String.valueOf(start),
          "length", "500"
      ));
      List<Map<String, Object>> page = maps(body.get("data"));
      all.addAll(page);
      int total = Values.integer(body.get("recordsTotal"), all.size());
      if (page.isEmpty() || all.size() >= total || all.size() >= 5000) {
        break;
      }
      start += page.size();
    }
    return all;
  }

  public synchronized int addNativeJob(Map<String, String> fields) {
    return requireJobId(postAuthorized("/jobinfo/add", fields));
  }

  public synchronized void updateNativeJob(Map<String, String> fields) {
    postAuthorized("/jobinfo/update", fields);
  }

  public synchronized void startJob(int jobId) {
    postAuthorized("/jobinfo/start", Map.of("id", String.valueOf(jobId)));
  }

  public synchronized void stopJob(int jobId) {
    postAuthorized("/jobinfo/stop", Map.of("id", String.valueOf(jobId)));
  }

  public synchronized void removeJob(int jobId) {
    postAuthorized("/jobinfo/remove", Map.of("id", String.valueOf(jobId)));
  }

  public synchronized Map<String, Object> jobLogs(int jobId, int logStatus, int start, int length) {
    return postAuthorized("/joblog/pageList", Map.of(
        "jobGroup", "0",
        "jobId", String.valueOf(jobId),
        "logStatus", String.valueOf(logStatus),
        "filterTime", "",
        "start", String.valueOf(start),
        "length", String.valueOf(length)
    ));
  }

  public synchronized void triggerJob(int jobId, String executorParam) {
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("id", String.valueOf(jobId));
    fields.put("executorParam", executorParam == null ? "" : executorParam);
    fields.put("addressList", "");
    postAuthorized("/jobinfo/trigger", fields);
  }

  public synchronized String jobLogContent(long logId, String executorAddress, long triggerTime) {
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("executorAddress", executorAddress == null ? "" : executorAddress);
    fields.put("triggerTime", String.valueOf(triggerTime));
    fields.put("logId", String.valueOf(logId));
    fields.put("fromLineNum", "1");
    Map<String, Object> body = postAuthorized("/joblog/logDetailCat", fields);
    Object content = body.get("content");
    if (!(content instanceof Map<?, ?> map)) {
      return "";
    }
    Object text = map.get("logContent");
    return text == null ? "" : String.valueOf(text);
  }

  private Map<String, String> jobFields(int groupId, Integer jobId, String taskId, String name, String cron, String handler) {
    Map<String, String> fields = new LinkedHashMap<>();
    if (jobId != null) {
      fields.put("id", String.valueOf(jobId));
    }
    fields.put("jobGroup", String.valueOf(groupId));
    fields.put("jobDesc", name);
    fields.put("author", "apiforge");
    fields.put("scheduleType", "CRON");
    fields.put("scheduleConf", cron);
    fields.put("cronGen_display", cron);
    fields.put("schedule_conf_CRON", cron);
    fields.put("glueType", "BEAN");
    fields.put("executorHandler", handler);
    fields.put("executorParam", taskId);
    fields.put("executorRouteStrategy", "FIRST");
    fields.put("misfireStrategy", "DO_NOTHING");
    fields.put("executorBlockStrategy", "SERIAL_EXECUTION");
    fields.put("executorTimeout", "0");
    fields.put("executorFailRetryCount", "1");
    fields.put("glueRemark", "API Forge scheduled task");
    return fields;
  }

  private int requireJobId(Map<String, Object> body) {
    int jobId = Values.integer(body.get("content"), 0);
    if (jobId <= 0) {
      throw ApiException.badRequest("调度中心没有返回任务 ID");
    }
    return jobId;
  }

  private List<Map<String, Object>> maps(Object value) {
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : Values.list(value)) {
      result.add(Jsons.map(item));
    }
    return result;
  }

  private int requireGroupId() {
    String appname = properties.getAppname() == null || properties.getAppname().isBlank()
        ? "apiforge-executor"
        : properties.getAppname().trim();
    Map<String, Object> body = postAuthorized("/jobgroup/pageList", Map.of(
        "appname", appname,
        "title", "",
        "start", "0",
        "length", "1000"
    ));
    for (Object item : Values.list(body.get("data"))) {
      Map<String, Object> group = Jsons.map(item);
      if (appname.equals(Values.trim(group.get("appname"), ""))) {
        int id = Values.integer(group.get("id"), 0);
        if (id > 0) {
          return id;
        }
      }
    }
    throw ApiException.badRequest("请先在 XXL-Job Admin 中注册执行器 " + appname);
  }

  /** 带登录态的请求：会话失效（重定向/401/403/未登录提示）时强制重登一次再重试。 */
  private Map<String, Object> postAuthorized(String path, Map<String, String> fields) {
    ensureLogin();
    try {
      return postForm(path, fields);
    } catch (ApiException ex) {
      if (!looksLikeAuthFailure(ex.getMessage())) {
        throw ex;
      }
      loggedIn = false;
      ensureLogin();
      return postForm(path, fields);
    }
  }

  private boolean looksLikeAuthFailure(String message) {
    if (message == null) {
      return false;
    }
    String lower = message.toLowerCase();
    // 只把明确的登录态特征当作认证失败（3xx 跳转/401/403/登录相关），避免业务错误触发重复请求
    return message.contains("请求失败：3") || message.contains("请求失败：401") || message.contains("请求失败：403")
        || lower.contains("login") || lower.contains("user not login") || lower.contains("未登录");
  }

  private void ensureLogin() {
    if (!loggedIn) {
      doLogin();
      loggedIn = true;
    }
  }

  private void doLogin() {
    String username = properties.getUsername() == null ? "" : properties.getUsername().trim();
    String password = properties.getPassword() == null ? "" : properties.getPassword();
    if (username.isBlank() || password.isBlank()) {
      throw ApiException.badRequest("请配置 XXL-Job Admin 账号");
    }
    Map<String, Object> body = postForm("/login", Map.of(
        "userName", username,
        "password", password,
        "ifRemember", "on"
    ));
    int code = Values.integer(body.get("code"), 0);
    if (code != 200) {
      throw ApiException.badRequest("XXL-Job Admin 登录失败：" + Values.trim(body.get("msg"), "请检查账号密码"));
    }
  }

  private Map<String, Object> postForm(String path, Map<String, String> fields) {
    String payload = form(fields);
    HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(baseUrl() + path))
        .timeout(Duration.ofSeconds(15))
        .header("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
        .POST(HttpRequest.BodyPublishers.ofString(payload));
    String token = properties.getAccessToken() == null ? "" : properties.getAccessToken().trim();
    if (!token.isBlank()) {
      builder.header("XXL-JOB-ACCESS-TOKEN", token);
    }
    try {
      HttpResponse<String> response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw ApiException.badRequest("调度中心请求失败：" + response.statusCode());
      }
      Object parsed = Jsons.parse(response.body());
      if (!(parsed instanceof Map<?, ?>)) {
        throw ApiException.badRequest("调度中心返回了非 JSON 响应，请检查地址和登录状态");
      }
      Map<String, Object> body = Jsons.map(parsed);
      if (body.containsKey("code") && Values.integer(body.get("code"), 0) != 200 && !path.endsWith("/login")) {
        throw ApiException.badRequest("调度中心拒绝了任务同步：" + Values.trim(body.get("msg"), "未知错误"));
      }
      return body;
    } catch (ApiException ex) {
      throw ex;
    } catch (Exception ex) {
      throw ApiException.badRequest("无法连接 XXL-Job Admin：" + (ex.getMessage() == null ? "请求失败" : ex.getMessage()));
    }
  }

  private String baseUrl() {
    String raw = properties.getAdminAddresses() == null ? "" : properties.getAdminAddresses().trim();
    if (raw.isBlank()) {
      throw ApiException.badRequest("请配置 XXL-Job Admin 地址");
    }
    String first = raw.split(",")[0].trim();
    while (first.endsWith("/")) {
      first = first.substring(0, first.length() - 1);
    }
    return first;
  }

  private static String form(Map<String, String> fields) {
    StringBuilder builder = new StringBuilder();
    fields.forEach((key, value) -> {
      if (builder.length() > 0) {
        builder.append('&');
      }
      builder.append(URLEncoder.encode(key, StandardCharsets.UTF_8));
      builder.append('=');
      builder.append(URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8));
    });
    return builder.toString();
  }
}
