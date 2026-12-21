package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.CronSupport;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.ScheduledTaskMapping;
import com.xinsd.apiforge.integration.XxlJobAdminClient;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskDebugRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskDebugResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskRunResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskSummary;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskVersionResponse;
import com.xinsd.apiforge.security.SessionHolder;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class ScheduledTaskService {
  private static final Set<String> API_TYPES = Set.of("db-api", "forward", "api-client", "mock");

  private final ScheduledTaskMapper mapper;
  private final ScheduledTaskVersionMapper versionMapper;
  private final ScheduledTaskApiCaller apiCaller;
  private final ScheduledTaskSink sink;
  private final XxlJobAdminClient adminClient;
  private final DatabaseInstanceService databaseInstanceService;
  private final XxlJobHandlerCatalog handlerCatalog;
  private final TaskSyncService sync;

  public ScheduledTaskService(
      ScheduledTaskMapper mapper,
      ScheduledTaskVersionMapper versionMapper,
      ScheduledTaskApiCaller apiCaller,
      ScheduledTaskSink sink,
      XxlJobAdminClient adminClient,
      DatabaseInstanceService databaseInstanceService,
      XxlJobHandlerCatalog handlerCatalog,
      TaskSyncService sync
  ) {
    this.mapper = mapper;
    this.versionMapper = versionMapper;
    this.apiCaller = apiCaller;
    this.sink = sink;
    this.adminClient = adminClient;
    this.databaseInstanceService = databaseInstanceService;
    this.handlerCatalog = handlerCatalog;
    this.sync = sync;
  }

  public List<String> handlers() {
    return handlerCatalog.names();
  }

  public List<ScheduledTaskSummary> list() {
    List<ScheduledTaskSummary> result = new ArrayList<>();
    for (ScheduledTaskRecord record : mapper.findByWorkspace(SessionHolder.require().getWorkspaceId())) {
      result.add(toSummary(record));
    }
    return result;
  }

  public ScheduledTaskResponse get(String id) {
    return toResponse(require(id));
  }

  public ScheduledTaskResponse create(ScheduledTaskRequest request) {
    Map<String, Object> data = sanitize(request);
    validate(data);
    ScheduledTaskRecord record = new ScheduledTaskRecord();
    record.setId(Ids.nanoid());
    apply(record, data);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    record.setWorkspaceId(SessionHolder.require().getWorkspaceId());
    record.setOwnerId(SessionHolder.require().getUserId());
    mapper.insert(record);
    Integer jobId = null;
    try {
      jobId = adminClient.addJob(record.getId(), record.getName(), record.getCron(), record.getJobHandler());
      record.setXxlJobId(jobId);
      mapper.update(record);
      if (record.getEnabled() != null && record.getEnabled() == 1) {
        adminClient.startJob(jobId);
      }
    } catch (RuntimeException exception) {
      try {
        rollbackCreate(record.getId(), jobId);
      } catch (RuntimeException rollback) {
        throw ApiException.badRequest(exception.getMessage() + "；" + rollback.getMessage());
      }
      throw exception;
    }
    saveVersion(record.getId(), Jsons.write(data), "初始版本");
    return toResponse(mapper.findById(record.getId()), 1, true);
  }

  public ScheduledTaskResponse update(String id, ScheduledTaskRequest request) {
    ScheduledTaskRecord existing = require(id);
    sync.assertIdle(id);
    Map<String, Object> data = sanitize(request);
    validate(data);
    Integer jobId = existing.getXxlJobId();
    if (jobId == null) {
      jobId = adminClient.addJob(existing.getId(), String.valueOf(data.get("name")), String.valueOf(data.get("cron")), String.valueOf(data.get("jobHandler")));
    } else {
      adminClient.updateJob(jobId, existing.getId(), String.valueOf(data.get("name")), String.valueOf(data.get("cron")), String.valueOf(data.get("jobHandler")));
    }
    if (Values.bool(data.get("enabled"), false)) {
      adminClient.startJob(jobId);
    } else {
      adminClient.stopJob(jobId);
    }
    apply(existing, data);
    existing.setXxlJobId(jobId);
    existing.setUpdatedAt(Ids.nowIso());
    mapper.update(existing);
    boolean saved = saveVersion(id, Jsons.write(data), Values.trim(request.versionComment(), "保存修改"));
    return toResponse(mapper.findById(id), currentVersion(id), saved);
  }

  public void delete(String id) {
    ScheduledTaskRecord existing = require(id);
    sync.assertIdle(id);
    if (existing.getXxlJobId() != null) {
      adminClient.removeJob(existing.getXxlJobId());
    }
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("定时任务不存在");
    }
    versionMapper.deleteByTask(id);
  }

  public List<ScheduledTaskVersionResponse> versions(String id) {
    require(id);
    ScheduledTaskVersionRecord latest = versionMapper.findLatest(id);
    List<ScheduledTaskVersionResponse> result = new ArrayList<>();
    for (ScheduledTaskVersionRecord record : versionMapper.listByTask(id)) {
      result.add(toVersionResponse(record, latest != null && record.getId().equals(latest.getId()), false));
    }
    return result;
  }

  public ScheduledTaskVersionResponse version(String id, Long versionId) {
    require(id);
    ScheduledTaskVersionRecord latest = versionMapper.findLatest(id);
    ScheduledTaskVersionRecord record = versionMapper.findById(id, versionId);
    if (record == null) {
      throw ApiException.notFound("版本不存在");
    }
    return toVersionResponse(record, latest != null && record.getId().equals(latest.getId()), true);
  }

  public ScheduledTaskResponse restore(String id, Long versionId) {
    ScheduledTaskRecord existing = require(id);
    sync.assertIdle(id);
    ScheduledTaskVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> data = JsonColumns.object(version.getConfig());
    validate(data);
    Integer jobId = existing.getXxlJobId();
    if (jobId == null) {
      jobId = adminClient.addJob(existing.getId(), String.valueOf(data.get("name")), String.valueOf(data.get("cron")), String.valueOf(data.get("jobHandler")));
    } else {
      adminClient.updateJob(jobId, existing.getId(), String.valueOf(data.get("name")), String.valueOf(data.get("cron")), String.valueOf(data.get("jobHandler")));
    }
    if (Values.bool(data.get("enabled"), false)) {
      adminClient.startJob(jobId);
    } else {
      adminClient.stopJob(jobId);
    }
    apply(existing, data);
    existing.setXxlJobId(jobId);
    existing.setUpdatedAt(Ids.nowIso());
    mapper.update(existing);
    boolean saved = saveVersion(id, Jsons.write(data), "回退至 v" + version.getVersion());
    return toResponse(mapper.findById(id), currentVersion(id), saved);
  }

  /** 与最新版本比对，内容一致则不产生新版本；返回是否保存了新版本。JSON 列读回的键序与序列化顺序可能不同，需按 JSON 树语义比较 */
  private boolean saveVersion(String taskId, String configJson, String comment) {
    ScheduledTaskVersionRecord latest = versionMapper.findLatest(taskId);
    if (latest != null && sameConfig(configJson, latest.getConfig())) {
      return false;
    }
    ScheduledTaskVersionRecord record = new ScheduledTaskVersionRecord();
    record.setTaskId(taskId);
    record.setVersion(latest == null ? 1 : latest.getVersion() + 1);
    record.setConfig(configJson);
    record.setComment(comment);
    record.setCreatedAt(Ids.nowIso());
    versionMapper.insert(record);
    return true;
  }

  private int currentVersion(String taskId) {
    ScheduledTaskVersionRecord latest = versionMapper.findLatest(taskId);
    return latest == null ? 0 : latest.getVersion();
  }

  private boolean sameConfig(String incoming, String stored) {
    try {
      return Jsons.MAPPER.readTree(incoming).equals(Jsons.MAPPER.readTree(stored));
    } catch (Exception exception) {
      return incoming.equals(stored);
    }
  }

  private ScheduledTaskVersionResponse toVersionResponse(ScheduledTaskVersionRecord record, boolean current, boolean withConfig) {
    return new ScheduledTaskVersionResponse(
        record.getId(),
        record.getVersion(),
        record.getComment() == null ? "" : record.getComment(),
        record.getCreatedAt(),
        current,
        withConfig ? JsonColumns.object(record.getConfig()) : null
    );
  }

  public ScheduledTaskRunResponse run(String id) {
    return sync.execute(require(id), "manual");
  }

  public ScheduledTaskDebugResponse debug(ScheduledTaskDebugRequest request) {
    String action = Values.trim(request == null ? null : request.action(), "invoke");
    String apiType = Values.trim(request == null ? null : request.apiType(), "");
    String apiId = Values.trim(request == null ? null : request.apiId(), "");
    if (!API_TYPES.contains(apiType) || apiId.isBlank()) {
      throw ApiException.badRequest("请选择接口");
    }
    apiCaller.requireApi(apiType, apiId);
    Integer apiVersion = request == null ? null : request.apiVersion();
    if (apiVersion != null) {
      apiCaller.requireApiVersion(apiType, apiId, apiVersion);
    }
    Map<String, Object> params = request == null || request.runParams() == null ? new LinkedHashMap<>() : new LinkedHashMap<>(request.runParams());
    List<Map<String, Object>> mappings = sanitizeMappings(request == null ? null : request.mappings());
    if ("database".equals(action) || "redis".equals(action)) {
      return debugSink(action, apiType, params, mappings, request);
    }
    if (!"invoke".equals(action)) {
      throw ApiException.badRequest("不支持的调试操作");
    }
    Object response = apiCaller.invoke(apiType, apiId, apiVersion, params);
    if (response == null) {
      return new ScheduledTaskDebugResponse(null, List.of(), List.of(), null, null, "接口没有返回数据", List.of());
    }
    String recordPath = sanitizeRecordPath(request.recordPath());
    List<Map<String, Object>> fields = debugFields(apiType, params, response, recordPath);
    boolean emptyRows = ScheduledTaskMapping.records(response, "db-api".equals(apiType), recordPath).isEmpty();
    String message = emptyRows ? "接口调试完成，本次没有数据行" : "接口调试完成";
    return new ScheduledTaskDebugResponse(response, fields, previewRows(apiType, params, response, mappings, recordPath), null, null, message, ScheduledTaskMapping.listPaths(response));
  }

  private ScheduledTaskDebugResponse debugSink(String action, String apiType, Map<String, Object> params, List<Map<String, Object>> mappings, ScheduledTaskDebugRequest request) {
    if (request.response() == null) {
      throw ApiException.badRequest("请先调试接口");
    }
    Map<String, Object> databaseSink = "database".equals(action)
        ? sanitizeDatabaseSink(request.databaseSink())
        : Map.of("enabled", false);
    Map<String, Object> redisSink = "redis".equals(action)
        ? sanitizeRedisSink(request.redisSink())
        : Map.of("enabled", false);
    if ("database".equals(action) && !Values.bool(databaseSink.get("enabled"), false)) {
      throw ApiException.badRequest("请先启用数据库入库");
    }
    if ("redis".equals(action) && !Values.bool(redisSink.get("enabled"), false)) {
      throw ApiException.badRequest("请先启用 Redis 缓存");
    }
    if (Values.bool(databaseSink.get("enabled"), false)) {
      databaseInstanceService.requireAccess(String.valueOf(databaseSink.get("instanceId")));
    }
    if (Values.bool(redisSink.get("enabled"), false)) {
      databaseInstanceService.requireAccess(String.valueOf(redisSink.get("instanceId")));
    }
    Map<String, Object> activeSink = "database".equals(action) ? databaseSink : redisSink;
    String recordPath = ScheduledTaskSink.effectiveRecordPath(activeSink, request.recordPath());
    List<Map<String, Object>> databaseMappings = sinkMappings(databaseSink, mappings);
    List<Map<String, Object>> redisMappings = sinkMappings(redisSink, mappings);
    List<Map<String, Object>> activeMappings = "database".equals(action) ? databaseMappings : redisMappings;
    ScheduledTaskSink.Result result = sink.write(apiType, params, request.response(), databaseSink, redisSink, databaseMappings, redisMappings, request.recordPath());
    return new ScheduledTaskDebugResponse(
        request.response(),
        List.of(),
        previewRows(apiType, params, request.response(), activeMappings, recordPath),
        result.databaseRows(),
        result.redisKeys(),
        result.message(),
        ScheduledTaskMapping.listPaths(request.response())
    );
  }

  private List<Map<String, Object>> debugFields(String apiType, Map<String, Object> params, Object response, String recordPath) {
    List<Map<String, Object>> fields = new ArrayList<>();
    boolean expandRows = "db-api".equals(apiType);
    List<Object> records = ScheduledTaskMapping.records(response, expandRows, recordPath);
    Object sample = records.isEmpty() ? null : records.get(0);
    if (sample != null) {
      for (Map<String, Object> field : ScheduledTaskMapping.sampleFields(sample, 60)) {
        Map<String, Object> item = new LinkedHashMap<>(field);
        item.put("source", "response");
        fields.add(item);
      }
    } else if (expandRows && response instanceof Map<?, ?> envelope && envelope.get("columns") instanceof List<?> columns) {
      for (Object column : columns) {
        if (fields.size() >= 60) {
          break;
        }
        String name = column instanceof Map<?, ?> columnMap ? String.valueOf(columnMap.get("name")) : String.valueOf(column);
        if (!name.matches("[A-Za-z0-9_]+")) {
          continue;
        }
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("path", name);
        item.put("sample", "");
        item.put("source", "response");
        fields.add(item);
      }
    }
    for (Map<String, Object> field : ScheduledTaskMapping.sampleFields(params, 20)) {
      Map<String, Object> item = new LinkedHashMap<>(field);
      item.put("source", "params");
      fields.add(item);
    }
    return fields;
  }

  private List<Map<String, Object>> previewRows(String apiType, Map<String, Object> params, Object response, List<Map<String, Object>> mappings, String recordPath) {
    List<Map<String, Object>> usable = new ArrayList<>();
    for (Map<String, Object> mapping : mappings) {
      String column = String.valueOf(mapping.getOrDefault("column", "")).trim();
      String source = String.valueOf(mapping.getOrDefault("source", "")).trim();
      if (column.matches("[A-Za-z0-9_]+") && ScheduledTaskMapping.validSource(source)) {
        usable.add(mapping);
      }
    }
    if (usable.isEmpty() || response == null) {
      return List.of();
    }
    List<Object> records = ScheduledTaskMapping.records(response, "db-api".equals(apiType), recordPath);
    List<Map<String, Object>> rows = new ArrayList<>();
    int limit = Math.min(records.size(), 8);
    for (int index = 0; index < limit; index++) {
      rows.add(ScheduledTaskMapping.mapRow(usable, params, records.get(index)));
    }
    return rows;
  }

  public ScheduledTaskRunResponse runScheduled(String id) {
    ScheduledTaskRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("定时任务不存在");
    }
    return sync.execute(record, "scheduled");
  }

  private void rollbackCreate(String id, Integer jobId) {
    if (jobId != null) {
      try {
        adminClient.removeJob(jobId);
      } catch (RuntimeException removeFailure) {
        throw ApiException.badRequest("调度中心同步失败，且回滚任务失败：" + removeFailure.getMessage());
      }
    }
    mapper.delete(id);
  }

  ScheduledTaskRecord require(String id) {
    String workspaceId = SessionHolder.require().getWorkspaceId();
    ScheduledTaskRecord record = mapper.findById(id);
    String recordWorkspace = record == null || record.getWorkspaceId() == null ? "" : record.getWorkspaceId();
    if (record == null || !workspaceId.equals(recordWorkspace)) {
      throw ApiException.notFound("定时任务不存在");
    }
    return record;
  }

  private Map<String, Object> sanitize(ScheduledTaskRequest request) {
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("name", Values.trim(request == null ? null : request.name(), ""));
    data.put("description", Values.trim(request == null ? null : request.description(), ""));
    data.put("cron", Values.trim(request == null ? null : request.cron(), ""));
    data.put("enabled", request != null && Boolean.TRUE.equals(request.enabled()));
    data.put("apiType", Values.trim(request == null ? null : request.apiType(), ""));
    data.put("apiId", Values.trim(request == null ? null : request.apiId(), ""));
    data.put("apiVersion", Values.integerOrNull(request == null ? null : request.apiVersion()));
    data.put("runParams", request == null || request.runParams() == null ? new LinkedHashMap<>() : new LinkedHashMap<>(request.runParams()));
    data.put("mappings", sanitizeMappings(request == null ? null : request.mappings()));
    data.put("databaseSink", sanitizeDatabaseSink(request == null ? null : request.databaseSink()));
    data.put("redisSink", sanitizeRedisSink(request == null ? null : request.redisSink()));
    String jobHandler = Values.trim(request == null ? null : request.jobHandler(), "scheduledApiTask");
    data.put("jobHandler", jobHandler.isBlank() ? "scheduledApiTask" : jobHandler);
    data.put("recordPath", sanitizeRecordPath(request == null ? null : request.recordPath()));
    return data;
  }

  private String sanitizeRecordPath(String recordPath) {
    String path = Values.trim(recordPath, "");
    if (path.isBlank() || "$".equals(path) || ".".equals(path) || path.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*")) {
      return path;
    }
    throw ApiException.badRequest("列表路径不合法");
  }

  private List<Map<String, Object>> sanitizeMappings(Object value) {
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : Values.list(value)) {
      Map<String, Object> mapping = Jsons.map(item);
      if (mapping == null) {
        continue;
      }
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("column", Values.trim(mapping.get("column"), ""));
      entry.put("source", Values.trim(mapping.get("source"), ""));
      if (Values.blank(entry.get("column")) && Values.blank(entry.get("source"))) {
        continue;
      }
      result.add(entry);
    }
    return result;
  }

  /** sink 内独立映射为空时回退到顶层旧版共享映射（兼容历史任务/历史版本） */
  private List<Map<String, Object>> sinkMappings(Map<String, Object> sink, List<Map<String, Object>> legacy) {
    List<Map<String, Object>> mappings = mappingList(sink.get("mappings"));
    return mappings.isEmpty() ? legacy : mappings;
  }

  private Map<String, Object> sanitizeDatabaseSink(Map<String, Object> input) {
    Map<String, Object> source = input == null ? Map.of() : input;
    boolean enabled = Values.bool(source.get("enabled"), false);
    if (!enabled) {
      return Map.of("enabled", false);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("enabled", true);
    result.put("instanceId", Values.trim(source.get("instanceId"), ""));
    result.put("table", Values.trim(source.get("table"), ""));
    List<String> matchColumns = new ArrayList<>();
    for (Object item : Values.list(source.get("matchColumns"))) {
      String column = Values.trim(item, "");
      if (!column.isBlank() && !matchColumns.contains(column)) {
        matchColumns.add(column);
      }
    }
    result.put("matchColumns", matchColumns);
    result.put("mappings", sanitizeMappings(source.get("mappings")));
    String recordPath = sanitizeRecordPath(Values.trim(source.get("recordPath"), ""));
    // 仅在显式配置了路径时写入：无条件写空串会在运行期遮蔽任务级 recordPath
    if (!recordPath.isBlank()) {
      result.put("recordPath", recordPath);
    }
    return result;
  }

  private Map<String, Object> sanitizeRedisSink(Map<String, Object> input) {
    Map<String, Object> source = input == null ? Map.of() : input;
    boolean enabled = Values.bool(source.get("enabled"), false);
    if (!enabled) {
      return Map.of("enabled", false);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("enabled", true);
    result.put("instanceId", Values.trim(source.get("instanceId"), ""));
    result.put("key", Values.trim(source.get("key"), ""));
    Integer expireSeconds = Values.integerOrNull(source.get("expireSeconds"));
    if (expireSeconds != null) {
      result.put("expireSeconds", expireSeconds);
    }
    result.put("mappings", sanitizeMappings(source.get("mappings")));
    String recordPath = sanitizeRecordPath(Values.trim(source.get("recordPath"), ""));
    if (!recordPath.isBlank()) {
      result.put("recordPath", recordPath);
    }
    return result;
  }

  private void validate(Map<String, Object> data) {
    if (Values.blank(data.get("name"))) {
      throw ApiException.badRequest("请输入任务名称");
    }
    validateCron(String.valueOf(data.get("cron")));
    if (!API_TYPES.contains(String.valueOf(data.get("apiType")))) {
      throw ApiException.badRequest("请选择接口类型");
    }
    if (Values.blank(data.get("apiId"))) {
      throw ApiException.badRequest("请选择接口");
    }
    apiCaller.requireApi(String.valueOf(data.get("apiType")), String.valueOf(data.get("apiId")));
    // 固定版本时校验版本存在（null=跟随最新，无需校验）
    if (data.get("apiVersion") != null) {
      apiCaller.requireApiVersion(String.valueOf(data.get("apiType")), String.valueOf(data.get("apiId")), (Integer) data.get("apiVersion"));
    }
    Map<String, Object> databaseSink = Jsons.map(data.get("databaseSink"));
    Map<String, Object> redisSink = Jsons.map(data.get("redisSink"));
    if (Values.bool(databaseSink.get("enabled"), false)) {
      if (Values.blank(databaseSink.get("instanceId"))) {
        throw ApiException.badRequest("请选择数据库数据源");
      }
      databaseInstanceService.requireAccess(String.valueOf(databaseSink.get("instanceId")));
    }
    if (Values.bool(redisSink.get("enabled"), false)) {
      if (Values.blank(redisSink.get("instanceId"))) {
        throw ApiException.badRequest("请选择 Redis 数据源");
      }
      databaseInstanceService.requireAccess(String.valueOf(redisSink.get("instanceId")));
    }
    if (!handlerCatalog.contains(String.valueOf(data.get("jobHandler")))) {
      throw ApiException.badRequest("请选择已注册的 JobHandler");
    }
    List<Map<String, Object>> legacyMappings = mappingList(data.get("mappings"));
    sink.validate(databaseSink, redisSink, sinkMappings(databaseSink, legacyMappings), sinkMappings(redisSink, legacyMappings));
  }

  private void validateCron(String cron) {
    try {
      CronSupport.validate(cron);
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest(e.getMessage());
    }
  }

  private void apply(ScheduledTaskRecord record, Map<String, Object> data) {
    record.setName(String.valueOf(data.get("name")));
    record.setDescription(String.valueOf(data.get("description")));
    record.setCron(String.valueOf(data.get("cron")));
    record.setEnabled(Values.bool(data.get("enabled"), false) ? 1 : 0);
    record.setApiType(String.valueOf(data.get("apiType")));
    record.setApiId(String.valueOf(data.get("apiId")));
    record.setApiVersion((Integer) data.get("apiVersion"));
    record.setRunParams(JsonColumns.writeObject(data.get("runParams")));
    record.setMappings(JsonColumns.writeList(data.get("mappings")));
    record.setDatabaseSink(JsonColumns.writeObject(data.get("databaseSink")));
    record.setRedisSink(JsonColumns.writeObject(data.get("redisSink")));
    record.setJobHandler(String.valueOf(data.get("jobHandler")));
    String recordPath = String.valueOf(data.get("recordPath"));
    record.setRecordPath(recordPath.isBlank() ? null : recordPath);
  }

  @SuppressWarnings("unchecked")
  private List<Map<String, Object>> mappingList(Object value) {
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : Values.list(value)) {
      result.add((Map<String, Object>) Jsons.map(item));
    }
    return result;
  }

  private ScheduledTaskSummary toSummary(ScheduledTaskRecord record) {
    Map<String, Object> databaseSink = JsonColumns.object(record.getDatabaseSink());
    Map<String, Object> redisSink = JsonColumns.object(record.getRedisSink());
    return new ScheduledTaskSummary(
        record.getId(),
        record.getName(),
        record.getDescription() == null ? "" : record.getDescription(),
        record.getCron(),
        record.getEnabled() != null && record.getEnabled() == 1,
        record.getApiType(),
        record.getApiId(),
        record.getJobHandler() == null || record.getJobHandler().isBlank() ? "scheduledApiTask" : record.getJobHandler(),
        record.getRecordPath() == null ? "" : record.getRecordPath(),
        Values.bool(databaseSink.get("enabled"), false),
        Values.bool(redisSink.get("enabled"), false),
        record.getXxlJobId(),
        record.getLastRunAt(),
        record.getLastRunStatus(),
        record.getLastRunMessage(),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private ScheduledTaskResponse toResponse(ScheduledTaskRecord record) {
    return toResponse(record, currentVersion(record.getId()), true);
  }

  private ScheduledTaskResponse toResponse(ScheduledTaskRecord record, int currentVersion, boolean versionSaved) {
    return new ScheduledTaskResponse(
        record.getId(),
        record.getName(),
        record.getDescription() == null ? "" : record.getDescription(),
        record.getCron(),
        record.getEnabled() != null && record.getEnabled() == 1,
        record.getApiType(),
        record.getApiId(),
        record.getApiVersion(),
        record.getJobHandler() == null || record.getJobHandler().isBlank() ? "scheduledApiTask" : record.getJobHandler(),
        record.getRecordPath() == null ? "" : record.getRecordPath(),
        Values.bool(JsonColumns.object(record.getDatabaseSink()).get("enabled"), false),
        Values.bool(JsonColumns.object(record.getRedisSink()).get("enabled"), false),
        JsonColumns.object(record.getRunParams()),
        mappingList(JsonColumns.list(record.getMappings())),
        JsonColumns.object(record.getDatabaseSink()),
        JsonColumns.object(record.getRedisSink()),
        record.getXxlJobId(),
        record.getLastRunAt(),
        record.getLastRunStatus(),
        record.getLastRunMessage(),
        record.getCreatedAt(),
        record.getUpdatedAt(),
        currentVersion,
        versionSaved
    );
  }
}
