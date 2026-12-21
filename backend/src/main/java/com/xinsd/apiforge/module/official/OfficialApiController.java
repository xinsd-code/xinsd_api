package com.xinsd.apiforge.module.official;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.project.ProjectAppApiMapper;
import com.xinsd.apiforge.module.project.ProjectAppApiRecord;
import com.xinsd.apiforge.module.project.ProjectAppMapper;
import com.xinsd.apiforge.module.project.ProjectAppRecord;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

@RestController
public class OfficialApiController {
  private static final List<String> WINDOW_KEYS = List.of("minute", "hour", "day", "week", "month", "year");

  private final OfficialApiService officialApiService;
  private final OfficialCallLogStore callLogStore;
  private final OfficialCallMetrics callMetrics;
  private final ProjectAppMapper projectAppMapper;
  private final ProjectAppApiMapper projectAppApiMapper;

  public OfficialApiController(
      OfficialApiService officialApiService,
      OfficialCallLogStore callLogStore,
      OfficialCallMetrics callMetrics,
      ProjectAppMapper projectAppMapper,
      ProjectAppApiMapper projectAppApiMapper
  ) {
    this.officialApiService = officialApiService;
    this.callLogStore = callLogStore;
    this.callMetrics = callMetrics;
    this.projectAppMapper = projectAppMapper;
    this.projectAppApiMapper = projectAppApiMapper;
  }

  @RequestMapping(path = "/api/official-apis", method = RequestMethod.GET)
  public List<Map<String, Object>> list() {
    return officialApiService.list();
  }

  @RequestMapping(path = "/api/official-apis", method = RequestMethod.POST)
  public Map<String, Object> publish(@RequestBody Map<String, Object> body) {
    return officialApiService.publish(
        Values.trim(body.get("sourceType"), ""),
        Values.trim(body.get("sourceId"), ""),
        Values.integerOrNull(body.get("sourceVersion")),
        Values.trim(body.get("comment"), "")
    );
  }

  @RequestMapping(path = "/api/official-apis/{id}", method = RequestMethod.GET)
  public Map<String, Object> get(@PathVariable String id) {
    return officialApiService.get(id);
  }

  /** 详情页：概要 + 生效版本来源配置快照 */
  @RequestMapping(path = "/api/official-apis/{id}/detail", method = RequestMethod.GET)
  public Map<String, Object> detail(@PathVariable String id) {
    return officialApiService.detail(id);
  }

  @RequestMapping(path = "/api/official-apis/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    officialApiService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/official-apis/{id}/toggle", method = RequestMethod.POST)
  public Map<String, Object> toggle(@PathVariable String id) {
    return officialApiService.toggle(id);
  }

  /** 配置 Redis 结果缓存（body 为缓存配置对象，传 null/空关闭；全部来源可用，流式响应跳过缓存） */
  @RequestMapping(path = "/api/official-apis/{id}/cache-config", method = RequestMethod.PUT)
  public Map<String, Object> updateCacheConfig(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
    return officialApiService.updateCacheConfig(id, body);
  }

  @RequestMapping(path = "/api/official-apis/{id}/versions", method = RequestMethod.GET)
  public List<Map<String, Object>> versions(@PathVariable String id) {
    return officialApiService.versions(id);
  }

  @RequestMapping(path = "/api/official-apis/{id}/versions/{versionId}", method = RequestMethod.GET)
  public Map<String, Object> version(@PathVariable String id, @PathVariable Long versionId) {
    return officialApiService.version(id, versionId);
  }

  /** 用历史版本快照还原来源接口（覆盖源 mock/db-api/forward 的当前配置） */
  @RequestMapping(path = "/api/official-apis/{id}/versions/{versionId}/restore-source", method = RequestMethod.POST)
  public Map<String, Object> restoreSource(@PathVariable String id, @PathVariable Long versionId) {
    return officialApiService.restoreSourceFromVersion(id, versionId);
  }

  /** 用历史版本快照新建来源接口备份（不覆盖原接口） */
  @RequestMapping(path = "/api/official-apis/{id}/versions/{versionId}/clone-source", method = RequestMethod.POST)
  public Map<String, Object> cloneSource(@PathVariable String id, @PathVariable Long versionId) {
    return officialApiService.cloneSourceFromVersion(id, versionId);
  }

  @RequestMapping(path = "/api/official-apis/{id}/versions/{versionId}", method = RequestMethod.DELETE)
  public Map<String, Object> deleteVersion(@PathVariable String id, @PathVariable Long versionId) {
    return officialApiService.deleteVersion(id, versionId);
  }

  @RequestMapping(path = "/api/official-apis/{id}/versions/{versionId}/rollback", method = RequestMethod.POST)
  public Map<String, Object> rollback(@PathVariable String id, @PathVariable Long versionId) {
    return officialApiService.rollback(id, versionId);
  }

  /** 调用记录查询（存于 ES）：officialApiId 不传查全部；projectAppId 只保留使用该项目密钥的调用 */
  @RequestMapping(path = "/api/official-call-logs", method = RequestMethod.GET)
  public Map<String, Object> callLogs(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId,
      @org.springframework.web.bind.annotation.RequestParam(defaultValue = "all") String status,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String keyword,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to,
      @org.springframework.web.bind.annotation.RequestParam(defaultValue = "1") int page,
      @org.springframework.web.bind.annotation.RequestParam(defaultValue = "20") int size
  ) {
    return callLogStore.search(blankToNull(officialApiId), presentProject(projectAppId), status, keyword, from, to, page, size);
  }

  /** ES 采集状态，用于前端健康展示 */
  @RequestMapping(path = "/api/official-call-logs/status", method = RequestMethod.GET)
  public Map<String, Object> callLogStatus() {
    return callLogStore.status();
  }

  /** 调用情况统计：总量/失败率/耗时分位/每分钟峰值/Top 错误/慢调用与最近失败样本；status=all|success|failure */
  @RequestMapping(path = "/api/official-call-logs/stats", method = RequestMethod.GET)
  public Map<String, Object> callLogStats(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String status,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to
  ) {
    String projectId = presentProject(projectAppId);
    return callLogStore.stats(blankToNull(officialApiId), projectId, status, from, to);
  }

  /** 按接口分组统计（单次聚合）：供「按接口」视图批量渲染卡片；projectAppId 只统计该项目密钥的调用 */
  @RequestMapping(path = "/api/official-call-logs/stats/by-api", method = RequestMethod.GET)
  public List<Map<String, Object>> callLogStatsByApi(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String status,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to
  ) {
    return callLogStore.statsByApi(presentProject(projectAppId), status, from, to);
  }

  /** 六个滚动时间窗（分钟/小时/日/周/月/年）的调用量计数 */
  @RequestMapping(path = "/api/official-call-logs/counts", method = RequestMethod.GET)
  public Map<String, Object> callLogCounts(@org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId) {
    return callLogStore.countsByWindows(officialApiId);
  }

  /** QPS 时间序列（窗口内按自适应粒度的每秒请求数曲线点） */
  @RequestMapping(path = "/api/official-call-logs/qps-series", method = RequestMethod.GET)
  public Map<String, Object> callLogQpsSeries(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to
  ) {
    return callLogStore.qpsSeries(officialApiId, from, to);
  }

  /**
   * 实时窗口统计（调用量 + 峰值 QPS）：分钟/小时窗口优先取进程内计数器（高并发下实时准确、不受 ES 写入延迟影响），
   * 计数器未覆盖完整窗口（如刚重启）时回退 ES 聚合；更长窗口始终取 ES（重启不丢历史）。
   */
  @RequestMapping(path = "/api/official-call-logs/live-counts", method = RequestMethod.GET)
  public Map<String, Object> callLogLiveCounts(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId
  ) {
    String apiId = blankToNull(officialApiId);
    String projectId = presentProject(projectAppId);
    Map<String, Object> counts = callLogStore.countsByWindows(apiId, projectId);
    Map<String, Object> peaks = callLogStore.qpsPeaks(apiId, projectId);
    Map<String, Object> sources = new LinkedHashMap<>();
    paintLive(apiId, projectId, counts, peaks, sources);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("counts", counts);
    result.put("qpsPeaks", peaks);
    result.put("sources", sources);
    return result;
  }

  /** 项目应用维度：只统计使用该项目密钥的调用，含合计和每个接口 */
  @RequestMapping(path = "/api/official-call-logs/project-windows", method = RequestMethod.GET)
  public Map<String, Object> projectWindows(@org.springframework.web.bind.annotation.RequestParam String projectAppId) {
    ProjectAppRecord app = requireProject(projectAppId);
    Map<String, Object> bundled = callLogStore.windowsByProject(app.getId());
    Map<String, Object> totalCounts = windowMap(bundled, "total", "counts");
    Map<String, Object> totalPeaks = windowMap(bundled, "total", "qpsPeaks");
    Map<String, Object> totalSources = new LinkedHashMap<>();
    paintLive(null, app.getId(), totalCounts, totalPeaks, totalSources);
    Map<String, Object> byApi = new LinkedHashMap<>();
    if (bundled.get("apis") instanceof Map<?, ?> raw) {
      raw.forEach((key, value) -> byApi.put(String.valueOf(key), value));
    }
    LinkedHashSet<String> ids = new LinkedHashSet<>(projectApiIds(app.getId()));
    ids.addAll(byApi.keySet());
    List<Map<String, Object>> apis = new ArrayList<>();
    for (String id : ids) {
      OfficialApiRecord official = findOfficial(id);
      Object row = byApi.get(id);
      Map<String, Object> counts = row instanceof Map<?, ?> map && map.get("counts") instanceof Map<?, ?> countsRaw
          ? copyMap(countsRaw) : zeroWindows();
      Map<String, Object> peaks = row instanceof Map<?, ?> map && map.get("qpsPeaks") instanceof Map<?, ?> peaksRaw
          ? copyMap(peaksRaw) : zeroWindows();
      Map<String, Object> sources = new LinkedHashMap<>();
      paintLive(id, app.getId(), counts, peaks, sources);
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("officialApiId", id);
      item.put("name", official == null ? "已删除的接口" : official.getName());
      item.put("method", official == null ? "GET" : official.getMethod());
      item.put("path", official == null ? "" : official.getPath());
      item.put("externalPath", official == null ? "" : officialApiService.externalPath(official));
      item.put("enabled", official != null && official.getEnabled() != null && official.getEnabled() == 1);
      item.put("counts", counts);
      item.put("qpsPeaks", peaks);
      item.put("sources", sources);
      apis.add(item);
    }
    Map<String, Object> total = new LinkedHashMap<>();
    total.put("counts", totalCounts);
    total.put("qpsPeaks", totalPeaks);
    total.put("sources", totalSources);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("projectId", app.getId());
    result.put("projectName", app.getName());
    result.put("total", total);
    result.put("apis", apis);
    return result;
  }

  /** QPS 峰值趋势折线：granularity=second|minute|hour|week|month|year，每桶为桶内峰值 QPS */
  @RequestMapping(path = "/api/official-call-logs/qps-peak-trend", method = RequestMethod.GET)
  public Map<String, Object> callLogQpsPeakTrend(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId,
      @org.springframework.web.bind.annotation.RequestParam String granularity,
      @org.springframework.web.bind.annotation.RequestParam String timeZone,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to
  ) {
    return callLogStore.qpsPeakTrend(blankToNull(officialApiId), presentProject(projectAppId), granularity, timeZone, from, to);
  }

  /** 五个滚动时间窗（小时/天/周/月/年）的峰值 QPS */
  @RequestMapping(path = "/api/official-call-logs/qps-peaks", method = RequestMethod.GET)
  public Map<String, Object> callLogQpsPeaks(@org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId) {
    return callLogStore.qpsPeaks(officialApiId);
  }

  /** 调用量趋势：granularity=day|month|year，分别为近 30 天/12 个月/5 年；timeZone 为 IANA 时区，决定桶边界 */
  @RequestMapping(path = "/api/official-call-logs/trend", method = RequestMethod.GET)
  public Map<String, Object> callLogTrend(
      @org.springframework.web.bind.annotation.RequestParam(required = false) String officialApiId,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String projectAppId,
      @org.springframework.web.bind.annotation.RequestParam String granularity,
      @org.springframework.web.bind.annotation.RequestParam String timeZone,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String from,
      @org.springframework.web.bind.annotation.RequestParam(required = false) String to
  ) {
    return callLogStore.trend(blankToNull(officialApiId), presentProject(projectAppId), granularity, timeZone, from, to);
  }

  /** AI 排查与优化建议：callId 非空时诊断单条调用，否则按接口+时间窗聚合诊断 */
  @RequestMapping(path = "/api/official-call-logs/ai-diagnose", method = RequestMethod.POST)
  public Map<String, Object> aiDiagnose(@RequestBody Map<String, Object> body) {
    return officialApiService.diagnose(body);
  }

  /** 对外调用入口：/open/{path}，按生效版本快照执行 */
  @RequestMapping(path = "/open/**")
  public ResponseEntity<?> runtime(HttpServletRequest request, jakarta.servlet.http.HttpServletResponse response) throws Exception {
    ResponseEntity<?> result = officialApiService.runtime(com.xinsd.apiforge.integration.RuntimeRequest.from(request, "/open"));
    // 流式 mock 渲染的响应由 servlet 输出流直接写回（声明 ResponseEntity<?> 时 Spring 流式返回值处理器不生效）
    if (com.xinsd.apiforge.module.mock.MockRuntime.writeStreamingTo(result, response)) {
      return null;
    }
    return result;
  }

  /** 平台内试运行入口：会话鉴权即可，不需要 api-forge-key；执行与调用日志口径与 /open 一致 */
  @RequestMapping(path = "/api/official-apis/{id}/debug-run")
  public ResponseEntity<?> debugRun(@PathVariable String id, HttpServletRequest request, jakarta.servlet.http.HttpServletResponse response) throws Exception {
    OfficialApiRecord record = officialApiService.requireRecord(id);
    String path = officialApiService.externalPath(record).substring("/open".length());
    com.xinsd.apiforge.integration.RuntimeRequest runtimeRequest = new com.xinsd.apiforge.integration.RuntimeRequest(
        request.getMethod(), path,
        com.xinsd.apiforge.integration.ServletSupport.queryParams(request),
        com.xinsd.apiforge.integration.ServletSupport.headers(request),
        com.xinsd.apiforge.integration.ServletSupport.readBody(request),
        request.getRemoteAddr());
    ResponseEntity<?> result = officialApiService.runtime(runtimeRequest);
    if (com.xinsd.apiforge.module.mock.MockRuntime.writeStreamingTo(result, response)) {
      return null;
    }
    return result;
  }

  /** 项目参数非空时确认项目存在，并返回去掉空白后的 id。 */
  private String presentProject(String projectAppId) {
    String id = blankToNull(projectAppId);
    if (id != null) {
      requireProject(id);
    }
    return id;
  }

  private static String blankToNull(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    return value.trim();
  }

  private OfficialApiRecord findOfficial(String id) {
    try {
      return officialApiService.requireRecord(id);
    } catch (ApiException ex) {
      return null;
    }
  }

  private ProjectAppRecord requireProject(String projectAppId) {
    ProjectAppRecord app = projectAppMapper.findByIdAndWorkspace(projectAppId,
        com.xinsd.apiforge.security.SessionHolder.require().getWorkspaceId());
    if (app == null) {
      throw ApiException.notFound("项目应用不存在");
    }
    return app;
  }

  private List<String> projectApiIds(String projectAppId) {
    List<String> ids = new ArrayList<>();
    for (ProjectAppApiRecord binding : projectAppApiMapper.findByProject(projectAppId)) {
      ids.add(binding.getOfficialApiId());
    }
    return ids;
  }

  /**
   * 分钟/小时优先用本进程计数，但本进程是 0 时保留 ES。
   * 流量打在官方运行时进程、或管理进程刚重启时，本地窗口是空的，不能把已经查到的调用量写成 0。
   */
  private void paintLive(String officialApiId, String projectAppId, Map<String, Object> counts, Map<String, Object> peaks, Map<String, Object> sources) {
    overlayLive(counts, peaks, sources, "minute", liveStat(officialApiId, projectAppId, 60_000L));
    overlayLive(counts, peaks, sources, "hour", liveStat(officialApiId, projectAppId, 3_600_000L));
  }

  static void overlayLive(Map<String, Object> counts, Map<String, Object> peaks, Map<String, Object> sources, String key, OfficialCallMetrics.WindowStat live) {
    long storedCount = counts.get(key) instanceof Number number ? number.longValue() : 0L;
    long storedPeak = peaks.get(key) instanceof Number number ? number.longValue() : 0L;
    boolean changed = false;
    if (live.count() > storedCount) {
      counts.put(key, live.count());
      changed = true;
    }
    if (live.peakQps() > storedPeak) {
      peaks.put(key, live.peakQps());
      changed = true;
    }
    if (changed) {
      sources.put(key, "live");
    }
  }

  private OfficialCallMetrics.WindowStat liveStat(String officialApiId, String projectAppId, long windowMillis) {
    boolean project = projectAppId != null && !projectAppId.isBlank();
    boolean api = officialApiId != null && !officialApiId.isBlank();
    if (project && api) {
      return callMetrics.windowInProject(projectAppId, officialApiId, windowMillis);
    }
    if (project) {
      return callMetrics.windowProject(projectAppId, windowMillis);
    }
    if (api) {
      return callMetrics.window(officialApiId, windowMillis);
    }
    return callMetrics.windowAll(windowMillis);
  }

  private Map<String, Object> windowMap(Map<String, Object> bundled, String group, String field) {
    Object groupValue = bundled.get(group);
    if (!(groupValue instanceof Map<?, ?> groupMap)) {
      return zeroWindows();
    }
    Object fieldValue = groupMap.get(field);
    if (!(fieldValue instanceof Map<?, ?> fieldMap)) {
      return zeroWindows();
    }
    return copyMap(fieldMap);
  }

  private static Map<String, Object> zeroWindows() {
    Map<String, Object> map = new LinkedHashMap<>();
    for (String key : WINDOW_KEYS) {
      map.put(key, 0);
    }
    return map;
  }

  private static Map<String, Object> copyMap(Map<?, ?> raw) {
    Map<String, Object> map = zeroWindows();
    raw.forEach((key, value) -> map.put(String.valueOf(key), value));
    return map;
  }
}
