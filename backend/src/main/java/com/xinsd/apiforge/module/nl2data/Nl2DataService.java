package com.xinsd.apiforge.module.nl2data;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.integration.SemanticModels;
import com.xinsd.apiforge.integration.SqlCompiler;
import com.xinsd.apiforge.integration.SqlSupport;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.security.SessionHolder;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class Nl2DataService {
  /** 执行失败后的自动修复轮数上限（参考 Datus fix loop 的最小版） */
  private static final int MAX_FIX_ROUNDS = 2;
  /** SQL prompt 里 schema 上下文的软上限；超限时显式标注而不是静默截断 */
  private static final int SCHEMA_CONTEXT_LIMIT = 12000;
  /** 参考 SQL 回灌条数上限 */
  private static final int MAX_REFERENCE_SQL = 3;

  private static final String[] CONNECTION_ERROR_MARKERS = {"无法与目标数据源建立连接", "连接验证失败"};

  private final DatabaseInstanceService databaseInstanceService;
  private final AiModelService aiModelService;
  private final ExternalDatabaseClient databaseClient;
  private final LlmClient llmClient;
  private final PromptLoader promptLoader;
  private final Nl2DataHistoryMapper historyMapper;

  public Nl2DataService(
      DatabaseInstanceService databaseInstanceService,
      AiModelService aiModelService,
      ExternalDatabaseClient databaseClient,
      LlmClient llmClient,
      PromptLoader promptLoader,
      Nl2DataHistoryMapper historyMapper
  ) {
    this.databaseInstanceService = databaseInstanceService;
    this.aiModelService = aiModelService;
    this.databaseClient = databaseClient;
    this.llmClient = llmClient;
    this.promptLoader = promptLoader;
    this.historyMapper = historyMapper;
  }

  public Map<String, Object> chat(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    if (!(body.get("selectedModel") instanceof Map<?, ?>)) {
      throw new IllegalArgumentException("请先在模型管理中配置并选择可用模型。");
    }
    Map<String, Object> selected = Jsons.map(body.get("selectedModel"));
    String profileId = Values.trim(selected.get("profileId"), "");
    String modelId = Values.trim(selected.get("modelId"), "");
    if (profileId.isBlank() || modelId.isBlank()) {
      throw new IllegalArgumentException("请先在模型管理中配置并选择可用模型。");
    }
    String databaseInstanceId = Values.trim(body.get("databaseInstanceId"), "");
    if (databaseInstanceId.isBlank()) {
      throw new IllegalArgumentException("请先选择数据源。");
    }
    DatabaseInstanceRecord instance = databaseInstanceService.requireAccess(databaseInstanceId);
    if (!List.of("mysql", "pgsql", "mongo").contains(instance.getType())) {
      throw new IllegalArgumentException("NL2DATA 暂时仅支持 MySQL、PostgreSQL 和 MongoDB 数据源。");
    }
    var profile = aiModelService.require(profileId);
    // 只把开放出来的表喂给 AI：配置了开放表白名单时，NER 与 SQL 生成都看不见白名单外的集合
    Map<String, Object> schema = databaseInstanceService.filterSchemaToEnabled(instance, databaseClient.schema(databaseInstanceService.toRuntime(instance)));
    Map<String, Object> comments = databaseClient.sqlComments(databaseInstanceService.toRuntime(instance));
    Map<String, Object> mappings = SemanticModels.effectiveMappings(JsonColumns.object(instance.getMetricMappings()), JsonColumns.object(instance.getSemanticModel()));
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> messages = (List<Map<String, Object>>) (List<?>) Values.list(body.get("messages"));
    String latestUser = messages.stream().filter(item -> "user".equals(item.get("role"))).reduce((a, b) -> b).map(item -> String.valueOf(item.get("content"))).orElse("");
    String currentSql = Values.trim(body.get("currentSql"), "");
    // 前端一直有传，此前后端未消费；修正场景让模型能看到上一次查出的结果
    Map<String, Object> currentResult = body.get("currentResult") instanceof Map<?, ?> raw ? Jsons.map(raw) : null;
    String today = todayLine();
    Set<String> keywords = keywords(latestUser, currentSql);
    List<Map<String, Object>> candidates = nerCandidates(schema, mappings, keywords);
    List<Map<String, Object>> references = referenceSqls(instance.getName(), keywords);
    String nerPrompt = promptLoader.render(promptLoader.load("nl2data-ner.md"), Map.of(
        "DYNAMIC_CONTEXT", String.join("\n", List.of(
            "动态上下文如下：",
            "当前日期: " + today,
            "数据库实例 ID: " + instance.getId(),
            "数据库名称: " + instance.getName(),
            "数据库类型: " + instance.getType(),
            "用户原始问句: " + latestUser,
            "当前 SQL 草稿：",
            currentSql,
            "第一轮 NER 候选实体：",
            Jsons.write(candidates)
        ))
    ));
    String nerContent = llmClient.requestContent(aiModelService.toRuntime(profile), modelId, nerPrompt, List.of(Map.of("role", "user", "content", latestUser)));
    Object nerPayload = Jsons.parse(LlmClient.extractJsonPayload(nerContent));
    // 两级 schema：NER 命中表/当前 SQL 引用表/问句直接点名表给全量列，其余表只留表名，避免 8000 字符静默截断丢 schema
    Set<String> focusTables = focusTables(schema, nerPayload, currentSql, keywords);
    String schemaContext = schemaContext(schema, focusTables, comments);
    String metricContext = metricContext(mappings, nerPayload);
    String referenceContext = referenceContext(references);
    String resultContext = currentResultContext(currentResult);
    String sqlPrompt = promptLoader.render(promptLoader.load("nl2data-agent.md"), Map.of(
        "DYNAMIC_CONTEXT", String.join("\n", List.of(
            "动态上下文如下：",
            "当前日期: " + today,
            "数据库实例: " + instance.getName() + " (" + instance.getType() + ")",
            "NER 结果: " + Jsons.write(nerPayload),
            metricContext,
            referenceContext,
            "Schema:",
            schemaContext,
            "当前 SQL: " + currentSql,
            resultContext
        ))
    ));
    String content = llmClient.requestContent(aiModelService.toRuntime(profile), modelId, sqlPrompt, messages);
    Map<String, Object> aiPayload = Jsons.map(Jsons.parse(LlmClient.extractJsonPayload(content)));
    String sql = Values.trim(aiPayload.get("sql"), "");
    if (sql.isBlank()) {
      throw new IllegalArgumentException("AI 没有返回可用的 SQL");
    }
    if ("mysql".equals(instance.getType()) || "pgsql".equals(instance.getType())) {
      sql = SqlSupport.normalizeSqlForExecution(instance.getType(), sql);
    }
    SqlSupport.ensureNl2DataGuardrails(sql);
    // 执行 + 自修循环：数据库报错回传 LLM 修复再执行，最多 MAX_FIX_ROUNDS 轮
    StringBuilder fixLog = new StringBuilder();
    Map<String, Object> execution;
    try {
      execution = executeSql(instance, sql);
    } catch (Exception firstError) {
      Map<String, Object> repaired = repairLoop(instance, aiModelService.toRuntime(profile), modelId, latestUser, sql, firstError.getMessage(), schemaContext, metricContext, referenceContext, fixLog);
      sql = Values.trim(repaired.get("sql"), sql);
      execution = Jsons.map(repaired.get("execution"));
    }
    Map<String, Object> result = Jsons.map(execution.get("result"));
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("message", Values.trim(aiPayload.get("message"), "已生成查询。"));
    payload.put("sql", sql);
    payload.put("execution", Map.of(
        "sql", sql,
        "columns", result.get("columns"),
        "rows", result.get("rows"),
        "summary", result.get("summary"),
        "datasource", instance.getName(),
        "engine", instance.getType(),
        "previewSql", Jsons.map(execution.get("debug")).get("previewSql")
    ));
    String promptDebug = "[NER Prompt]\n" + nerPrompt + "\n\n[NER Result]\n" + Jsons.writePretty(nerPayload) + "\n\n[SQL Prompt]\n" + sqlPrompt;
    if (fixLog.length() > 0) {
      promptDebug += "\n\n" + fixLog;
    }
    payload.put("prompt", promptDebug);
    return payload;
  }

  /** 执行失败自修循环：把原 SQL + 数据库原始错误回传 LLM，修复后重新执行；连接类错误不修直接抛 */
  private Map<String, Object> repairLoop(
      DatabaseInstanceRecord instance,
      Map<String, Object> profileRuntime,
      String modelId,
      String question,
      String failedSql,
      String firstError,
      String schemaContext,
      String metricContext,
      String referenceContext,
      StringBuilder fixLog
  ) {
    String lastError = firstError == null ? "" : firstError;
    for (String marker : CONNECTION_ERROR_MARKERS) {
      if (lastError.contains(marker)) {
        throw new IllegalArgumentException("SQL 执行失败：" + lastError);
      }
    }
    String sql = failedSql;
    Map<String, Object> execution = null;
    int attempted = 0;
    for (int round = 1; round <= MAX_FIX_ROUNDS; round++) {
      String fixPrompt = promptLoader.render(promptLoader.load("nl2data-fix.md"), Map.of(
          "DYNAMIC_CONTEXT", String.join("\n", List.of(
              "动态上下文如下：",
              "数据库实例: " + instance.getName() + " (" + instance.getType() + ")",
              "原始问句: " + question,
              "上一版 SQL（执行失败）：",
              sql,
              "数据库错误信息:",
              lastError,
              metricContext,
              referenceContext,
              "Schema:",
              schemaContext
          ))
      ));
      String fixContent = llmClient.requestContent(profileRuntime, modelId, fixPrompt, List.of(Map.of(
          "role", "user",
          "content", "请修复上面执行失败的 SQL。\n原始问句: " + question + "\n数据库错误: " + lastError
      )));
      Map<String, Object> fixPayload = Jsons.map(Jsons.parse(LlmClient.extractJsonPayload(fixContent)));
      String fixedSql = Values.trim(fixPayload.get("sql"), "");
      attempted = round;
      fixLog.append("[Fix Round ").append(round).append("]\n").append(fixPrompt).append("\n\n[Fix Result]\n")
          .append(fixedSql.isBlank() ? "（模型未返回 SQL，终止自修）" : fixedSql).append("\n");
      if (fixedSql.isBlank()) {
        break;
      }
      if ("mysql".equals(instance.getType()) || "pgsql".equals(instance.getType())) {
        fixedSql = SqlSupport.normalizeSqlForExecution(instance.getType(), fixedSql);
      }
      SqlSupport.ensureNl2DataGuardrails(fixedSql);
      sql = fixedSql;
      try {
        execution = executeSql(instance, sql);
        fixLog.append("[Fix Round ").append(round).append(" 执行] 成功\n");
        break;
      } catch (Exception retryError) {
        lastError = retryError.getMessage() == null ? retryError.getClass().getSimpleName() : retryError.getMessage();
        fixLog.append("[Fix Round ").append(round).append(" 执行] 仍失败: ").append(lastError).append("\n");
      }
    }
    if (execution == null) {
      throw new IllegalArgumentException("SQL 执行失败（已自动尝试 " + attempted + " 次修复）：" + lastError);
    }
    Map<String, Object> wrapped = new LinkedHashMap<>();
    wrapped.put("sql", sql);
    wrapped.put("execution", execution);
    return wrapped;
  }

  public Map<String, Object> execute(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    String databaseInstanceId = Values.trim(body.get("databaseInstanceId"), "");
    String sql = Values.trim(body.get("sql"), "");
    if (databaseInstanceId.isBlank()) throw ApiException.badRequest("请先选择数据源。");
    if (sql.isBlank()) throw ApiException.badRequest("请输入要执行的 SQL。");
    DatabaseInstanceRecord instance = databaseInstanceService.requireAccess(databaseInstanceId);
    if (!List.of("mysql", "pgsql", "mongo").contains(instance.getType())) {
      throw new IllegalArgumentException("NL2DATA 暂时仅支持 MySQL、PostgreSQL 和 MongoDB 数据源。");
    }
    SqlSupport.ensureNl2DataGuardrails(sql);
    Map<String, Object> execution = executeSql(instance, sql);
    Map<String, Object> result = Jsons.map(execution.get("result"));
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("sql", sql);
    payload.put("columns", result.get("columns"));
    payload.put("rows", result.get("rows"));
    payload.put("summary", result.get("summary"));
    payload.put("datasource", instance.getName());
    payload.put("engine", instance.getType());
    payload.put("previewSql", Jsons.map(execution.get("debug")).get("previewSql"));
    return payload;
  }

  /** 标记/取消参考 SQL（P1 闭环：参考记录同数据源回灌 few-shot） */
  public Map<String, Object> setHistoryReference(@PathVariable String id, @RequestBody Map<String, Object> body) {
    if (id == null || id.isBlank()) {
      throw ApiException.badRequest("缺少历史记录 ID。");
    }
    boolean isReference = Boolean.TRUE.equals(body.get("isReference"));
    if (historyMapper.updateReference(SessionHolder.require().getWorkspaceId(), id, isReference, Ids.nowIso()) == 0) {
      throw ApiException.notFound("会话历史不存在。");
    }
    return Map.of("success", true, "isReference", isReference);
  }

  public List<Map<String, Object>> history() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (Nl2DataHistoryRecord record : historyMapper.findRecent(SessionHolder.require().getWorkspaceId(), 24)) {
      result.add(toHistory(record));
    }
    return result;
  }

  public ResponseEntity<Map<String, Object>> createHistory(@RequestBody Map<String, Object> body) {
    if (Values.blank(body.get("id")) || Values.blank(body.get("timestamp")) || Values.blank(body.get("sql"))) {
      throw ApiException.badRequest("历史记录参数不完整。");
    }
    Nl2DataHistoryRecord record = new Nl2DataHistoryRecord();
    record.setId(String.valueOf(body.get("id")));
    record.setTimestamp(String.valueOf(body.get("timestamp")));
    record.setQuestion(Values.str(body.get("question"), ""));
    record.setTitle(Values.str(body.get("title"), Values.str(body.get("question"), "")));
    record.setTrigger("manual".equals(body.get("trigger")) ? "manual" : "ai");
    record.setSql(Values.trim(body.get("sql"), ""));
    record.setSummary(Values.str(body.get("summary"), ""));
    record.setDatasource(Values.str(body.get("datasource"), ""));
    String engine = Values.trim(body.get("engine"), "mysql");
    record.setEngine(List.of("mysql", "pgsql", "mongo").contains(engine) ? engine : "mysql");
    String columnsJson = JsonColumns.writeList(body.getOrDefault("columns", List.of()));
    String rowsJson = JsonColumns.writeList(body.getOrDefault("rows", List.of()));
    String summary = Values.str(body.get("summary"), "");
    // GAP-12b：结果集落库上限 512KB，超限不落明细只留结构，防无上限膨胀
    if (rowsJson.length() > 512 * 1024) {
      rowsJson = "[]";
      summary = (summary.isBlank() ? "" : summary + "；") + "结果集过大，明细未存入历史";
    }
    if (columnsJson.length() > 256 * 1024) {
      columnsJson = "[]";
    }
    record.setColumnsJson(columnsJson);
    record.setRowsJson(rowsJson);
    record.setPrompt(Values.str(body.get("prompt"), ""));
    record.setSummary(summary);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    // 服务端幂等：同问句+同 SQL+同数据源重复保存不新增行
    var dup = historyMapper.findRecent(SessionHolder.require().getWorkspaceId(), 500).stream()
        .filter(h -> java.util.Objects.equals(h.getQuestion(), record.getQuestion())
            && java.util.Objects.equals(h.getSql(), record.getSql())
            && java.util.Objects.equals(h.getDatasource(), record.getDatasource()))
        .findFirst();
    if (dup.isPresent()) {
      return ResponseEntity.status(200).body(toHistory(dup.get()));
    }
    historyMapper.insert(SessionHolder.require().getWorkspaceId(), record);
    return ResponseEntity.status(201).body(toHistory(record));
  }

  public Map<String, Object> deleteHistory(@PathVariable String id) {
    if (id == null || id.isBlank()) {
      throw ApiException.badRequest("缺少历史记录 ID。");
    }
    if (historyMapper.delete(SessionHolder.require().getWorkspaceId(), id) == 0) {
      throw ApiException.notFound("会话历史不存在。");
    }
    return Map.of("success", true);
  }

  private Map<String, Object> executeSql(DatabaseInstanceRecord instance, String sql) {
    Map<String, Object> config = new LinkedHashMap<>();
    config.put("sqlTemplate", sql);
    config.put("paramBindings", List.of());
    config.put("customParams", List.of());
    return SqlCompiler.executeWithPreview(databaseClient, databaseInstanceService.toRuntime(instance), sql, List.of(), List.of(), Map.of(), 200);
  }

  private Map<String, Object> toHistory(Nl2DataHistoryRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("timestamp", record.getTimestamp());
    map.put("question", record.getQuestion());
    map.put("title", record.getTitle());
    map.put("trigger", record.getTrigger());
    map.put("sql", record.getSql());
    map.put("summary", record.getSummary());
    map.put("datasource", record.getDatasource());
    map.put("engine", record.getEngine());
    map.put("columns", JsonColumns.list(record.getColumnsJson()));
    map.put("rows", JsonColumns.list(record.getRowsJson()));
    map.put("prompt", record.getPrompt());
    map.put("isReference", Boolean.TRUE.equals(record.getIsReference()));
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private Set<String> keywords(String... values) {
    Set<String> keywords = new LinkedHashSet<>();
    Pattern pattern = Pattern.compile("[\\p{IsHan}a-zA-Z0-9_]+");
    for (String value : values) {
      Matcher matcher = pattern.matcher(value == null ? "" : value.toLowerCase());
      while (matcher.find()) {
        String token = matcher.group();
        if (token.length() >= 2) {
          keywords.add(token);
        }
      }
    }
    return keywords;
  }

  @SuppressWarnings("unchecked")
  private List<Map<String, Object>> nerCandidates(Map<String, Object> schema, Map<String, Object> mappings, Set<String> keywords) {
    List<Map<String, Object>> candidates = new ArrayList<>();
    for (Object collectionObj : Values.list(schema.get("collections"))) {
      Map<String, Object> collection = Jsons.map(collectionObj);
      if (!"table".equals(collection.get("category"))) continue;
      Map<String, Object> tableMetrics = Jsons.map(mappings.getOrDefault(collection.get("name"), Map.of()));
      Map<String, Object> fields = Jsons.map(tableMetrics.getOrDefault("fields", Map.of()));
      for (Object columnObj : Values.list(collection.get("columns"))) {
        Map<String, Object> column = Jsons.map(columnObj);
        Map<String, Object> metric = Jsons.map(fields.getOrDefault(column.get("name"), Map.of()));
        if (!Boolean.TRUE.equals(metric.get("enableForNer"))) continue;
        Map<String, Object> candidate = new LinkedHashMap<>();
        candidate.put("table", collection.get("name"));
        candidate.put("column", column.get("name"));
        candidate.put("metricName", metric.get("metricName"));
        candidate.put("description", metric.get("description"));
        candidate.put("aliases", metric.getOrDefault("aliases", List.of()));
        candidates.add(candidate);
      }
    }
    // 与问句相关的候选优先（按 table/column/metricName/aliases/description 匹配关键词），其余按原顺序补齐
    if (keywords == null || keywords.isEmpty()) {
      return candidates.stream().limit(24).toList();
    }
    List<Map<String, Object>> matched = new ArrayList<>();
    List<Map<String, Object>> rest = new ArrayList<>();
    for (Map<String, Object> candidate : candidates) {
      (matchesKeywords(candidate, keywords) ? matched : rest).add(candidate);
    }
    List<Map<String, Object>> result = new ArrayList<>(matched);
    for (Map<String, Object> candidate : rest) {
      if (result.size() >= 24) {
        break;
      }
      result.add(candidate);
    }
    return result.size() > 24 ? result.subList(0, 24) : result;
  }

  private boolean matchesKeywords(Map<String, Object> candidate, Set<String> keywords) {
    // Values.str 统一 null→""，避免字面量 "null" 混进匹配池
    String haystack = String.join(" ",
        Values.str(candidate.get("table"), ""),
        Values.str(candidate.get("column"), ""),
        Values.str(candidate.get("metricName"), ""),
        Values.str(candidate.get("description"), ""),
        Jsons.write(candidate.getOrDefault("aliases", List.of()))
    ).toLowerCase();
    for (String keyword : keywords) {
      if (keyword.length() >= 2 && haystack.contains(keyword)) {
        return true;
      }
    }
    return false;
  }

  /** 当前日期 + 星期，供模型解析「今天/上个月/最近7天」等相对时间 */
  private String todayLine() {
    LocalDate today = LocalDate.now();
    String week = switch (today.getDayOfWeek()) {
      case MONDAY -> "星期一";
      case TUESDAY -> "星期二";
      case WEDNESDAY -> "星期三";
      case THURSDAY -> "星期四";
      case FRIDAY -> "星期五";
      case SATURDAY -> "星期六";
      case SUNDAY -> "星期日";
    };
    return today + "（" + week + "）";
  }

  /**
   * NER 命中表 / 当前 SQL 引用表 / 问句直接点名表 → 全量列；其余表只留表名。
   * 兜底：一个命中都没有时全部表视为命中（与既有全量行为一致，交给 schemaContext 的显式截断兜底）。
   */
  @SuppressWarnings("unchecked")
  private Set<String> focusTables(Map<String, Object> schema, Object nerPayload, String currentSql, Set<String> keywords) {
    Set<String> focus = new HashSet<>();
    Map<String, Object> ner = nerPayload instanceof Map<?, ?> payload ? Jsons.map(payload) : Map.of();
    for (Object item : Values.list(ner.get("matchedMetrics"))) {
      Map<String, Object> match = Jsons.map(item);
      String table = Values.str(match.get("table"), "");
      if (!table.isBlank()) {
        focus.add(table.toLowerCase(Locale.ROOT));
      }
    }
    if (currentSql != null && !currentSql.isBlank()) {
      try {
        for (String table : SqlSupport.extractSqlTables(currentSql)) {
          focus.add(table.toLowerCase(Locale.ROOT));
        }
      } catch (Exception ignored) {
        // 表名解析失败不阻断主流程，仍依赖 NER/关键词命中
      }
    }
    List<Object> collections = Values.list(schema.get("collections"));
    for (Object collectionObj : collections) {
      Map<String, Object> collection = Jsons.map(collectionObj);
      String name = Values.str(collection.get("name"), "");
      if (name.isBlank()) continue;
      String lowered = name.toLowerCase(Locale.ROOT);
      if (keywords.stream().anyMatch(keyword -> lowered.contains(keyword))) {
        focus.add(lowered);
      }
    }
    if (focus.isEmpty()) {
      for (Object collectionObj : collections) {
        Map<String, Object> collection = Jsons.map(collectionObj);
        String name = Values.str(collection.get("name"), "");
        if (!name.isBlank()) {
          focus.add(name.toLowerCase(Locale.ROOT));
        }
      }
    }
    return focus;
  }

  /** 两级 schema 构建：命中表全量列（补注释），其余表仅表名；超限显式标注 */
  @SuppressWarnings("unchecked")
  private String schemaContext(Map<String, Object> schema, Set<String> focusTables, Map<String, Object> comments) {
    Map<String, Object> tableComments = comments.get("tables") instanceof Map<?, ?> t ? Jsons.map(t) : Map.of();
    Map<String, Object> columnComments = comments.get("columns") instanceof Map<?, ?> c ? Jsons.map(c) : Map.of();
    List<Object> slim = new ArrayList<>();
    for (Object collectionObj : Values.list(schema.get("collections"))) {
      Map<String, Object> collection = Jsons.map(collectionObj);
      String name = Values.str(collection.get("name"), "");
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("name", name);
      out.put("category", collection.get("category"));
      if (focusTables.contains(name.toLowerCase(Locale.ROOT))) {
        Object tableComment = tableComments.get(name);
        if (tableComment != null && !String.valueOf(tableComment).isBlank()) {
          out.put("tableComment", tableComment);
        }
        List<Object> columns = new ArrayList<>();
        for (Object columnObj : Values.list(collection.get("columns"))) {
          Map<String, Object> column = Jsons.map(columnObj);
          Object columnComment = columnComments.get(name + "." + Values.str(column.get("name"), ""));
          if (columnComment != null && !String.valueOf(columnComment).isBlank() && Values.str(column.get("comment"), "").isBlank()) {
            Map<String, Object> enriched = new LinkedHashMap<>(column);
            enriched.put("comment", columnComment);
            columns.add(enriched);
          } else {
            columns.add(column);
          }
        }
        out.put("columns", columns);
      } else {
        out.put("note", "未与本问句命中，仅列出表名；不要引用该表的字段");
      }
      slim.add(out);
    }
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("engine", schema.get("engine"));
    payload.put("collections", slim);
    String text = Jsons.write(payload);
    if (text.length() <= SCHEMA_CONTEXT_LIMIT) {
      return text;
    }
    return text.substring(0, SCHEMA_CONTEXT_LIMIT) + "\n...<schema 超长已截断：仅保留部分内容，如信息不足请围绕命中的表生成>";
  }

  /** 指标口径：把 NER 命中的字段对应的 metricType/calcMode/description 带进 SQL 轮 */
  private String metricContext(Map<String, Object> mappings, Object nerPayload) {
    Map<String, Object> ner = nerPayload instanceof Map<?, ?> payload ? Jsons.map(payload) : Map.of();
    List<Map<String, Object>> defs = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (Object item : Values.list(ner.get("matchedMetrics"))) {
      Map<String, Object> match = Jsons.map(item);
      String table = Values.str(match.get("table"), "");
      String column = Values.str(match.get("column"), "");
      if (table.isBlank() || column.isBlank()) continue;
      String key = (table + "." + column).toLowerCase(Locale.ROOT);
      if (!seen.add(key)) continue;
      Map<String, Object> tableMetrics = Jsons.map(mappings.getOrDefault(table, Map.of()));
      Map<String, Object> fields = Jsons.map(tableMetrics.getOrDefault("fields", Map.of()));
      Map<String, Object> metric = Jsons.map(fields.getOrDefault(column, Map.of()));
      if (metric.isEmpty()) continue;
      Map<String, Object> def = new LinkedHashMap<>();
      def.put("table", table);
      def.put("column", column);
      def.put("metricName", metric.get("metricName"));
      def.put("description", metric.get("description"));
      def.put("metricType", metric.get("metricType"));
      def.put("calcMode", metric.get("calcMode"));
      defs.add(def);
      if (defs.size() >= 12) break;
    }
    if (defs.isEmpty()) {
      return "指标口径: （本轮 NER 未命中带口径定义的指标）";
    }
    return "指标口径（生成聚合 SQL 时必须遵守以下计算方式，不得自行改口径）:\n" + Jsons.write(defs);
  }

  /** 参考 SQL 检索：同数据源且被用户标记为参考的历史，按问句/SQL 关键词命中打分取 top N */
  private List<Map<String, Object>> referenceSqls(String datasource, Set<String> keywords) {
    if (keywords == null || keywords.isEmpty() || datasource == null || datasource.isBlank()) {
      return List.of();
    }
    List<Nl2DataHistoryRecord> records = historyMapper.findReferences(SessionHolder.require().getWorkspaceId(), datasource, 30);
    List<Map<String, Object>> scored = new ArrayList<>();
    for (Nl2DataHistoryRecord record : records) {
      String question = Values.str(record.getQuestion(), "").toLowerCase(Locale.ROOT);
      String sql = Values.str(record.getSql(), "").toLowerCase(Locale.ROOT);
      int score = 0;
      for (String keyword : keywords) {
        if (keyword.length() < 2) continue;
        if (question.contains(keyword)) score += 2;
        if (sql.contains(keyword)) score += 1;
      }
      if (score <= 0) continue;
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("record", record);
      item.put("score", score);
      scored.add(item);
    }
    scored.sort((a, b) -> Integer.compare((int) b.get("score"), (int) a.get("score")));
    List<Map<String, Object>> result = new ArrayList<>();
    for (Map<String, Object> item : scored) {
      if (result.size() >= MAX_REFERENCE_SQL) break;
      Nl2DataHistoryRecord record = (Nl2DataHistoryRecord) item.get("record");
      Map<String, Object> ref = new LinkedHashMap<>();
      ref.put("question", record.getQuestion());
      ref.put("sql", record.getSql());
      if (!Values.str(record.getSummary(), "").isBlank()) {
        ref.put("summary", record.getSummary());
      }
      result.add(ref);
    }
    return result;
  }

  private String referenceContext(List<Map<String, Object>> references) {
    if (references.isEmpty()) {
      return "参考 SQL: （没有匹配的参考 SQL）";
    }
    return "参考 SQL（来自历史验证过的查询，语义匹配时优先复用或最小改写，不要照抄不相关部分）:\n" + Jsons.write(references);
  }

  /** 上一次查询结果摘要（修正场景），最多 5 行、2000 字符 */
  @SuppressWarnings("unchecked")
  private String currentResultContext(Map<String, Object> currentResult) {
    if (currentResult == null) {
      return "";
    }
    Map<String, Object> digest = new LinkedHashMap<>();
    digest.put("columns", Values.list(currentResult.get("columns")));
    List<Object> rows = Values.list(currentResult.get("rows"));
    digest.put("rows", rows.subList(0, Math.min(rows.size(), 5)));
    String summary = Values.str(currentResult.get("summary"), "");
    if (!summary.isBlank()) {
      digest.put("summary", summary);
    }
    String text = Jsons.write(digest);
    if (text.length() > 2000) {
      text = text.substring(0, 2000) + "...<当前结果已截断>";
    }
    return "上一次查询结果（用户基于该结果提出修正，请结合它理解意图）:\n" + text;
  }
}
