package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.config.XxlJobProperties;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.XxlJobAdminClient;
import com.xinsd.apiforge.module.aimodel.AiModelRecord;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobAnalysisResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobRunDetailResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobRunReportResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobRunResponse;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class XxlJobRunService {
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
  private static final int LOG_LIMIT = 8000;

  private final XxlJobAdminClient adminClient;
  private final XxlJobProperties properties;
  private final AiModelService aiModelService;
  private final LlmClient llmClient;

  public XxlJobRunService(XxlJobAdminClient adminClient, XxlJobProperties properties, AiModelService aiModelService, LlmClient llmClient) {
    this.adminClient = adminClient;
    this.properties = properties;
    this.aiModelService = aiModelService;
    this.llmClient = llmClient;
  }

  public XxlJobRunReportResponse report(int jobId) {
    requireJobId(jobId);
    Map<String, Object> recent = adminClient.jobLogs(jobId, -1, 0, 20);
    int jobGroup = 0;
    List<XxlJobRunResponse> runs = new ArrayList<>();
    for (Map<String, Object> row : adminClientMaps(recent.get("data"))) {
      if (jobGroup <= 0) jobGroup = Values.integer(row.get("jobGroup"), 0);
      runs.add(toRun(row));
    }
    if (jobGroup <= 0) jobGroup = findJobGroup(jobId);
    int total = Values.integer(recent.get("recordsTotal"), runs.size());
    int successCount = count(jobId, 1);
    int failCount = count(jobId, 2);
    int runningCount = count(jobId, 3);
    int pending = Math.max(0, total - successCount - failCount - runningCount);
    return new XxlJobRunReportResponse(
        jobId,
        jobGroup,
        pageUrl("jobinfo", jobGroup > 0 ? "jobGroup=" + jobGroup : ""),
        pageUrl("joblog", "jobId=" + jobId),
        total,
        successCount,
        failCount,
        runningCount + pending,
        runs
    );
  }

  public void trigger(int jobId) {
    requireJobId(jobId);
    Map<String, Object> target = null;
    for (Map<String, Object> job : adminClient.listJobs()) {
      if (Values.integer(job.get("id"), 0) == jobId) {
        target = job;
        break;
      }
    }
    if (target == null) {
      throw ApiException.badRequest("XXL-Job 调度中心中找不到任务 " + jobId + "，请重新保存任务以同步到调度中心");
    }
    adminClient.triggerJob(jobId, Values.trim(target.get("executorParam"), ""));
  }

  public XxlJobRunDetailResponse detail(int jobId, long logId) {
    requireJobId(jobId);
    if (logId <= 0) throw ApiException.badRequest("执行记录不存在");
    Map<String, Object> row = findRun(jobId, logId);
    String address = Values.trim(row.get("executorAddress"), "");
    long triggerMillis = epoch(row.get("triggerTime"));
    String log = "";
    if (!address.isBlank() && !"null".equals(address) && triggerMillis > 0) {
      try {
        log = clip(plain(adminClient.jobLogContent(logId, address, triggerMillis)), LOG_LIMIT);
      } catch (ApiException ex) {
        log = ex.getMessage() == null ? "" : ex.getMessage();
      }
    }
    XxlJobRunResponse run = toRun(row);
    return new XxlJobRunDetailResponse(logId, run.status(), run.triggerMessage(), run.handleMessage(), log);
  }

  public XxlJobAnalysisResponse analyze(int jobId, long logId) {
    XxlJobRunDetailResponse detail = detail(jobId, logId);
    AiModelRecord model = aiModelService.defaultChat();
    String modelId = model.getDefaultModelId() == null ? "" : model.getDefaultModelId().trim();
    if (modelId.isBlank()) throw ApiException.badRequest("对话模型还没有默认 Model ID");
    String prompt = """
        你是定时任务排障助手。根据下面的 XXL-Job 调度记录，用中文分段说明这次执行的结果、直接原因，以及可以核对的排查步骤。
        使用普通文本，不要使用 Markdown 标题、加粗或代码块。
        只依据给出的调度信息、执行信息和日志。信息不足时直接说明缺什么，不要补充没有出现的原因。
        """;
    String content = """
        执行结果：%s
        调度信息：
        %s
        执行信息：
        %s
        执行日志：
        %s
        """.formatted(
        statusLabel(detail.status()),
        blank(detail.triggerMessage()),
        blank(detail.handleMessage()),
        blank(detail.logContent())
    );
    String analysis = llmClient.requestContent(
        aiModelService.toRuntime(model),
        modelId,
        prompt,
        List.of(Map.of("role", "user", "content", content))
    );
    return new XxlJobAnalysisResponse(analysis == null ? "" : analysis.trim());
  }

  private int count(int jobId, int logStatus) {
    return Values.integer(adminClient.jobLogs(jobId, logStatus, 0, 1).get("recordsTotal"), 0);
  }

  private int findJobGroup(int jobId) {
    for (Map<String, Object> job : adminClient.listJobs()) {
      if (Values.integer(job.get("id"), 0) == jobId) {
        return Values.integer(job.get("jobGroup"), 0);
      }
    }
    return 0;
  }

  private Map<String, Object> findRun(int jobId, long logId) {
    Map<String, Object> page = adminClient.jobLogs(jobId, -1, 0, 100);
    for (Map<String, Object> row : adminClientMaps(page.get("data"))) {
      if (Values.integer(row.get("id"), 0) == logId) return row;
    }
    throw ApiException.notFound("没有找到这次执行记录");
  }

  private List<Map<String, Object>> adminClientMaps(Object value) {
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : Values.list(value)) {
      if (item instanceof Map<?, ?> map) {
        Map<String, Object> copy = new java.util.LinkedHashMap<>();
        map.forEach((key, entry) -> copy.put(String.valueOf(key), entry));
        result.add(copy);
      }
    }
    return result;
  }

  private XxlJobRunResponse toRun(Map<String, Object> row) {
    int triggerCode = Values.integer(row.get("triggerCode"), 0);
    int handleCode = Values.integer(row.get("handleCode"), 0);
    String status = handleCode == 200 ? "success" : handleCode == 0 && (triggerCode == 0 || triggerCode == 200) ? "running" : "failed";
    String triggerMessage = plain(row.get("triggerMsg"));
    String handleMessage = plain(row.get("handleMsg"));
    String reason = reasonLine(handleMessage, triggerMessage, status);
    return new XxlJobRunResponse(
        Values.integer(row.get("id"), 0),
        status,
        timeText(row.get("triggerTime")),
        timeText(row.get("handleTime")),
        triggerMessage,
        handleMessage,
        reason
    );
  }

  private String pageUrl(String page, String query) {
    String base = properties.consoleUrl();
    if (base.isBlank()) return "";
    while (base.endsWith("/")) base = base.substring(0, base.length() - 1);
    return query.isBlank() ? base + "/" + page : base + "/" + page + "?" + query;
  }

  private static void requireJobId(int jobId) {
    if (jobId <= 0) throw ApiException.badRequest("这个任务还没有同步到 XXL-Job");
  }

  private static String statusLabel(String status) {
    if ("success".equals(status)) return "成功";
    if ("running".equals(status)) return "执行中";
    return "失败";
  }

  private static String blank(String value) {
    return value == null || value.isBlank() ? "（无）" : value;
  }

  private static String reasonLine(String handle, String trigger, String status) {
    String source = handle == null || handle.isBlank() ? trigger : handle;
    if (source == null || source.isBlank()) return "";
    String[] lines = source.split("\\R");
    if ("failed".equals(status)) {
      for (int index = lines.length - 1; index >= 0; index -= 1) {
        String line = lines[index].trim();
        String lower = line.toLowerCase();
        if (line.contains("失败") || line.contains("异常") || lower.contains("exception") || lower.contains("error")) {
          return clip(line, 160);
        }
      }
    }
    for (String line : lines) {
      String trimmed = line.trim();
      if (!trimmed.isEmpty()) return clip(trimmed, 160);
    }
    return "";
  }

  private static String clip(String value, int limit) {
    if (value == null || value.length() <= limit) return value == null ? "" : value;
    return value.substring(0, limit);
  }

  private static String plain(Object value) {
    String text = value == null ? "" : String.valueOf(value);
    text = text.replaceAll("(?i)<br\\s*/?>", "\n");
    text = text.replaceAll("<[^>]+>", "");
    return text
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
        .trim();
  }

  private static long epoch(Object value) {
    if (value instanceof Number number) {
      long millis = number.longValue();
      if (millis > 0 && millis < 10_000_000_000L) return millis * 1000;
      return Math.max(millis, 0);
    }
    String text = value == null ? "" : String.valueOf(value).trim();
    if (text.isEmpty() || "null".equals(text)) return 0;
    try {
      return Instant.parse(text).toEpochMilli();
    } catch (Exception ignored) {
      return 0;
    }
  }

  private static String timeText(Object value) {
    if (value == null) return "";
    if (value instanceof Number number) {
      long millis = number.longValue();
      if (millis <= 0) return "";
      if (millis < 10_000_000_000L) millis *= 1000;
      return TIME.format(Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()));
    }
    String text = String.valueOf(value).trim();
    if ("null".equals(text) || text.isEmpty()) return "";
    if (text.contains("T")) {
      try {
        return TIME.format(Instant.parse(text).atZone(ZoneId.systemDefault()));
      } catch (Exception ignored) {
        return text;
      }
    }
    return text;
  }
}
