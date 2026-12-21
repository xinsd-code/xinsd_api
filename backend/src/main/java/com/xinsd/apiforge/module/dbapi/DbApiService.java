package com.xinsd.apiforge.module.dbapi;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.ConfigSnapshots;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.PathMatcher;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.integration.ServletSupport;
import com.xinsd.apiforge.integration.SqlCompiler;
import com.xinsd.apiforge.integration.SqlSupport;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class DbApiService {
  /** DB API 只暴露查询语义，仅支持 GET / POST（POST 用于 JSON 请求体入参） */
  private static final Set<String> METHODS = Set.of("GET", "POST");
  private final DbApiMapper mapper;
  private final DbApiVersionMapper versionMapper;
  private final com.xinsd.apiforge.module.dependency.DependencyService dependencyService;
  /** /db-api 运行时按此匹配，增删改后失效 */
  private final com.xinsd.apiforge.common.RouteCache<DbApiRecord> routeCache;
  private final DatabaseInstanceService databaseInstanceService;
  private final ExternalDatabaseClient databaseClient;
  private final AiModelService aiModelService;
  private final LlmClient llmClient;
  private final PromptLoader promptLoader;
  private final org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

  public DbApiService(
      com.xinsd.apiforge.module.dependency.DependencyService dependencyService,
      DbApiMapper mapper,
      DbApiVersionMapper versionMapper,
      DatabaseInstanceService databaseInstanceService,
      ExternalDatabaseClient databaseClient,
      AiModelService aiModelService,
      LlmClient llmClient,
      PromptLoader promptLoader,
      org.springframework.jdbc.core.JdbcTemplate jdbcTemplate) {
    this.dependencyService = dependencyService;
    this.mapper = mapper;
    this.versionMapper = versionMapper;
    this.routeCache = new com.xinsd.apiforge.common.RouteCache<>(mapper::findAll);
    this.databaseInstanceService = databaseInstanceService;
    this.databaseClient = databaseClient;
    this.aiModelService = aiModelService;
    this.llmClient = llmClient;
    this.promptLoader = promptLoader;
    this.jdbcTemplate = jdbcTemplate;
  }

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (DbApiRecord record : routeCache.get()) {
      result.add(toSummary(record));
    }
    return result;
  }

  public ResponseEntity<Map<String, Object>> create(Map<String, Object> body) {
    Map<String, Object> data = sanitize(body);
    validateOrThrow(data);
    ensurePathAvailable(String.valueOf(data.get("path")), null);
    DbApiRecord record = new DbApiRecord();
    record.setId(Ids.nanoid());
    apply(record, data);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    insertRecord(record, String.valueOf(data.get("path")));
    routeCache.evict();
    return ResponseEntity.status(201).body(toEntity(mapper.findById(record.getId())));
  }

  public Map<String, Object> get(String id) {
    return toEntity(require(id));
  }

  public DbApiRecord require(String id) {
    DbApiRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("DB API 不存在");
    }
    return record;
  }

  public Map<String, Object> update(String id, Map<String, Object> body) {
    DbApiRecord existing = require(id);
    Map<String, Object> merged = toEntity(existing);
    merged.putAll(body);
    Map<String, Object> data = sanitize(merged);
    validateOrThrow(data);
    ensurePathAvailable(String.valueOf(data.get("path")), id);
    apply(existing, data);
    existing.setUpdatedAt(Ids.nowIso());
    updateRecord(existing, String.valueOf(data.get("path")));
    routeCache.evict();
    return toEntity(mapper.findById(id));
  }

  @Transactional
  public Map<String, Object> delete(String id) {
    dependencyService.requireApiDeletable("db-api", id);
    // GAP-12a 双向引用一致性：删除 DB API 时回清查询资产侧的发布引用
    jdbcTemplate.update("UPDATE query_assets SET published_api_id=NULL WHERE published_api_id=?", id);
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("DB API 不存在");
    }
    versionMapper.deleteByApi(id);
    routeCache.evict();
    return Map.of("success", true);
  }

  /** 手动发布版本：把当前已保存配置快照为新版本（不含 id/时间戳） */
  public Map<String, Object> publishVersion(String id, String comment) {
    DbApiRecord record = require(id);
    Map<String, Object> config = versionConfig(record);
    String configJson = Jsons.write(config);
    DbApiVersionRecord latest = versionMapper.findLatest(id);
    if (latest != null && ConfigSnapshots.sameJson(configJson, latest.getConfig())) {
      throw ApiException.badRequest("配置与最新版本 v" + latest.getVersion() + " 完全相同，未生成新版本");
    }
    DbApiVersionRecord version = new DbApiVersionRecord();
    version.setDbApiId(id);
    version.setVersion(latest == null ? 1 : latest.getVersion() + 1);
    version.setConfig(configJson);
    version.setComment(Values.trim(comment, ""));
    version.setCreatedAt(Ids.nowIso());
    versionMapper.insert(version);
    return versionItem(version, true);
  }

  public List<Map<String, Object>> versions(String id) {
    require(id);
    List<Map<String, Object>> result = new ArrayList<>();
    int latestVersion = latestVersion(id);
    for (DbApiVersionRecord version : versionMapper.listByApi(id)) {
      result.add(versionItem(version, version.getVersion() != null && version.getVersion() == latestVersion));
    }
    return result;
  }

  public Map<String, Object> version(String id, Long versionId) {
    require(id);
    DbApiVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> item = versionItem(version, version.getVersion() != null && version.getVersion() == latestVersion(id));
    item.put("config", JsonColumns.object(version.getConfig()));
    return item;
  }

  /** 把历史版本配置写回主表（进入编辑区），复用 update 的校验与路径唯一性检查 */
  public Map<String, Object> restoreVersion(String id, Long versionId) {
    DbApiVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    return update(id, JsonColumns.object(version.getConfig()));
  }

  /** 删除历史版本：被固定引用时拒绝；删除最新版本后运行时回退到次新版本 */
  public Map<String, Object> deleteVersion(String id, Long versionId) {
    require(id);
    DbApiVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    dependencyService.requireVersionDeletable("db-api", id, version.getVersion());
    versionMapper.deleteById(id, versionId);
    return Map.of("success", true);
  }

  /**
   * 版本解析（跨模块引用统一规则）：指定版本号 → 该版本快照；null → 最新已发布版本；
   * 从未发布过版本 → 实时配置（存量数据行为不变）。返回可直接交给 executeConfig 的配置。
   */
  public Map<String, Object> resolveConfig(String id, Integer version) {
    DbApiRecord live = require(id);
    DbApiVersionRecord resolved = version == null
        ? versionMapper.findLatest(id)
        : versionMapper.findByVersion(id, version);
    if (resolved == null) {
      if (version != null) {
        throw ApiException.badRequest("DB API 版本 v" + version + " 不存在");
      }
      return toEntity(live);
    }
    return JsonColumns.object(resolved.getConfig());
  }

  /** 最新已发布版本号，从未发布过返回 0（正式接口上架前校验用）；接口不存在抛 404 */
  public int latestPublishedVersion(String id) {
    require(id);
    return latestVersion(id);
  }

  /** 按配置内容反查版本号（正式接口展示「目前上架内容对应版本」用）；无匹配返回 null，多个命中取最大版本号 */
  public Integer findVersionByConfig(String id, String configJson) {
    require(id);
    Integer matched = null;
    for (DbApiVersionRecord version : versionMapper.listByApi(id)) {
      if (ConfigSnapshots.sameJsonNormalized(configJson, version.getConfig())
          && (matched == null || version.getVersion() > matched)) {
        matched = version.getVersion();
      }
    }
    return matched;
  }

  private int latestVersion(String id) {
    DbApiVersionRecord latest = versionMapper.findLatest(id);
    return latest == null ? 0 : latest.getVersion();
  }

  private Map<String, Object> versionItem(DbApiVersionRecord version, boolean latest) {
    Map<String, Object> item = new LinkedHashMap<>();
    item.put("id", version.getId());
    item.put("version", version.getVersion());
    item.put("comment", version.getComment() == null ? "" : version.getComment());
    item.put("createdAt", version.getCreatedAt());
    item.put("latest", latest);
    return item;
  }

  /** 版本快照内容：与 sanitize 后的保存口径一致的完整配置 */
  private Map<String, Object> versionConfig(DbApiRecord record) {
    return sanitize(toEntity(record));
  }

  public Map<String, Object> execute(Map<String, Object> body) {
    Map<String, Object> config = Jsons.map(body.get("config"));
    databaseInstanceService.requireAccess(Values.trim(config.get("databaseInstanceId"), ""));
    Map<String, Object> runParams = body.get("runParams") instanceof Map<?, ?> map ? Jsons.map(map) : Map.of();
    Integer previewLimit = Values.integerOrNull(body.get("previewLimit"));
    Map<String, Object> execution = executeConfig(config, runParams, previewLimit);
    Map<String, Object> result = Jsons.map(execution.get("result"));
    Map<String, Object> responsePayload = new LinkedHashMap<>();
    responsePayload.put("columns", result.get("columns"));
    responsePayload.put("rows", result.get("rows"));
    responsePayload.put("summary", result.get("summary"));
    Map<String, Object> payload = new LinkedHashMap<>(responsePayload);
    payload.put("_meta", Jsons.map(execution.get("debug")));
    return payload;
  }

  public Map<String, Object> aiChat(Map<String, Object> body) {
    Map<String, Object> selected = Jsons.map(body.get("selectedModel"));
    // 未选模型时 Jsons.map 返回 null，直接取值是空指针 500；与 NL2Data 一致提示先选模型
    if (selected == null) {
      throw new IllegalArgumentException("请先在模型管理中配置并选择可用模型。");
    }
    var profile = aiModelService.require(Values.trim(selected.get("profileId"), ""));
    String modelId = Values.trim(selected.get("modelId"), "");
    String prompt = Values.str(body.get("promptOverride"), "");
    if (prompt.isBlank()) {
      // 上下文字段均可选，Map.of 遇 null 值会 NPE（DEF-13），改用允许空值的 LinkedHashMap
      Map<String, Object> dynamicContext = new LinkedHashMap<>();
      dynamicContext.put("engine", body.get("databaseEngine"));
      dynamicContext.put("currentSql", body.get("currentSql"));
      dynamicContext.put("customParams", body.get("customParams"));
      dynamicContext.put("schema", body.get("schema"));
      dynamicContext.put("metricMappings", body.get("metricMappings"));
      prompt = promptLoader.render(promptLoader.load("db-api-ai-chat.md"), Map.of(
          "DYNAMIC_CONTEXT", Jsons.writePretty(dynamicContext)
      ));
    }
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> messages = (List<Map<String, Object>>) (List<?>) Values.list(body.get("messages"));
    String content = llmClient.requestContent(aiModelService.toRuntime(profile), modelId, prompt, messages);
    Map<String, Object> parsed = Jsons.map(Jsons.parse(LlmClient.extractJsonPayload(content)));
    String sql = Values.trim(parsed.get("sql"), "");
    if (sql.isBlank()) {
      throw ApiException.badRequest("AI 没有返回可用的 SQL");
    }
    String engine = Values.trim(body.get("databaseEngine"), "");
    if ("mysql".equals(engine) || "pgsql".equals(engine)) {
      sql = SqlSupport.normalizeSqlForExecution(engine, sql);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("message", Values.trim(parsed.get("message"), "SQL 已生成。"));
    result.put("sql", sql);
    result.put("variables", parsed.get("variables") instanceof List<?> list ? list : SqlSupport.extractVariables(sql));
    result.put("prompt", prompt);
    return result;
  }

  public ResponseEntity<?> runtime(com.xinsd.apiforge.integration.RuntimeRequest request) {
    String requestPath = request.path();
    Match match = find(request.method(), requestPath);
    if (match == null) {
      Map<String, Object> error = new LinkedHashMap<>();
      error.put("error", "No matching DB API found");
      error.put("path", requestPath);
      error.put("method", request.method());
      return ResponseEntity.status(404).body(error);
    }
    Object body = request.body();
    Map<String, Object> input = ServletSupport.inputMap(match.pathParams, request.query(), body);
    // 运行时按最新已发布版本执行（无版本时按实时配置），与跨模块引用的版本解析规则一致；编辑器调试仍走传入的实时配置
    Map<String, Object> resolved = resolveConfig(match.record.getId(), null);
    Map<String, Object> execution = executeConfig(resolved, input, null);
    Map<String, Object> result = Jsons.map(execution.get("result"));
    Map<String, Object> responsePayload = new LinkedHashMap<>();
    responsePayload.put("data", result.get("rows"));
    responsePayload.put("columns", result.get("columns"));
    responsePayload.put("summary", result.get("summary"));
    return ResponseEntity.ok()
        .header("X-DB-API-ID", match.record.getId())
        .header("X-DB-API-Name", java.net.URLEncoder.encode(match.record.getName(), java.nio.charset.StandardCharsets.UTF_8))
        .body(responsePayload);
  }

  public Map<String, Object> executeConfig(Map<String, Object> config, Map<String, Object> inputValues, Integer previewLimit) {
    DatabaseInstanceRecord instance = databaseInstanceService.getDecrypted(String.valueOf(config.get("databaseInstanceId")));
    if (!"mysql".equals(instance.getType()) && !"pgsql".equals(instance.getType()) && !"redis".equals(instance.getType())) {
      throw ApiException.badRequest("请选择可执行查询的数据源（MySQL / PostgreSQL / Redis）");
    }
    return SqlCompiler.executeWithPreview(
        databaseClient,
        databaseInstanceService.toRuntime(instance),
        String.valueOf(config.getOrDefault("sqlTemplate", "")),
        Values.list(config.get("paramBindings")),
        Values.list(config.get("customParams")),
        inputValues,
        previewLimit
    );
  }

  public record Match(DbApiRecord record, Map<String, String> pathParams) {}

  public Match find(String method, String path) {
    for (DbApiRecord record : routeCache.get()) {
      if (!method.equalsIgnoreCase(record.getMethod()) && !"*".equals(record.getMethod())) {
        continue;
      }
      PathMatcher.MatchResult result = PathMatcher.match(normalizeRoutePath(record.getPath()), path);
      if (result.matched()) {
        return new Match(record, result.params());
      }
    }
    return null;
  }

  public Map<String, Object> toEntity(DbApiRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("apiGroup", record.getApiGroup() == null ? "未分组" : record.getApiGroup());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("method", record.getMethod());
    map.put("path", record.getPath());
    map.put("customParams", JsonColumns.list(record.getCustomParams()));
    map.put("databaseInstanceId", record.getDatabaseInstanceId());
    map.put("sqlTemplate", record.getSqlTemplate() == null ? "" : record.getSqlTemplate());
    map.put("paramBindings", JsonColumns.list(record.getParamBindings()));
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private Map<String, Object> toSummary(DbApiRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("method", record.getMethod());
    map.put("path", record.getPath());
    map.put("apiGroup", record.getApiGroup());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("databaseInstanceId", record.getDatabaseInstanceId());
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private Map<String, Object> sanitize(Map<String, Object> input) {
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("name", Values.trim(input.get("name"), ""));
    data.put("apiGroup", Values.trim(input.get("apiGroup"), "未分组"));
    data.put("description", Values.trim(input.get("description"), ""));
    data.put("method", Values.upper(input.get("method"), "GET"));
    data.put("path", normalizeRoutePath(Values.trim(input.get("path"), "")));
    data.put("customParams", Values.list(input.get("customParams")));
    data.put("databaseInstanceId", Values.trim(input.get("databaseInstanceId"), ""));
    data.put("sqlTemplate", Values.str(input.get("sqlTemplate"), ""));
    data.put("paramBindings", Values.list(input.get("paramBindings")));
    return data;
  }

  private void validateOrThrow(Map<String, Object> data) {
    if (Values.blank(data.get("name"))) throw ApiException.badRequest("请输入 DB API 名称");
    if (Values.blank(data.get("path"))) throw ApiException.badRequest("请输入接口路径");
    if (!String.valueOf(data.get("path")).startsWith("/")) throw ApiException.badRequest("接口路径需以 / 开头");
    if (!METHODS.contains(String.valueOf(data.get("method")))) throw ApiException.badRequest("DB API 仅支持 GET / POST 请求方法");
    if (Values.blank(data.get("databaseInstanceId"))) throw ApiException.badRequest("请选择数据库数据源");
    DatabaseInstanceRecord instance = databaseInstanceService.requireAccess(String.valueOf(data.get("databaseInstanceId")));
    if (!"mysql".equals(instance.getType()) && !"pgsql".equals(instance.getType()) && !"redis".equals(instance.getType())) {
      throw ApiException.badRequest("请选择可执行查询的数据源（MySQL / PostgreSQL / Redis）");
    }
  }

  private void apply(DbApiRecord record, Map<String, Object> data) {
    record.setName(String.valueOf(data.get("name")));
    record.setApiGroup(String.valueOf(data.get("apiGroup")));
    record.setDescription(String.valueOf(data.get("description")));
    record.setMethod(String.valueOf(data.get("method")));
    record.setPath(String.valueOf(data.get("path")));
    record.setCustomParams(JsonColumns.writeList(data.get("customParams")));
    record.setDatabaseInstanceId(String.valueOf(data.get("databaseInstanceId")));
    record.setSqlTemplate(String.valueOf(data.get("sqlTemplate")));
    record.setParamBindings(JsonColumns.writeList(data.get("paramBindings")));
  }

  private void insertRecord(DbApiRecord record, String path) {
    try {
      mapper.insert(record);
    } catch (DuplicateKeyException ex) {
      throw pathConflict(path);
    }
  }

  private void updateRecord(DbApiRecord record, String path) {
    try {
      mapper.update(record);
    } catch (DuplicateKeyException ex) {
      throw pathConflict(path);
    }
  }

  private ApiException pathConflict(String path) {
    return ApiException.badRequest("接口路径 /db-api" + normalizeRoutePath(path) + " 已存在，请修改后重试");
  }

  /** 接口路径全局唯一：同一路径不允许存在多条 DB API（排除自身）。比较时去掉 /db、/db-api 前缀。 */
  private void ensurePathAvailable(String path, String excludeId) {
    String normalized = normalizeRoutePath(path);
    for (DbApiRecord item : mapper.findAll()) {
      if (excludeId != null && excludeId.equals(item.getId())) {
        continue;
      }
      if (normalizeRoutePath(item.getPath()).equals(normalized)) {
        throw ApiException.badRequest("接口路径 /db-api" + normalized + " 已存在（" + item.getName() + "），请修改后重试");
      }
    }
  }

  /**
   * 配置只存 /db-api 后面的后缀。历史数据可能把 /db-api 或 /db 写进 path，保存和匹配前都剥掉。
   * 不以 / 开头的非法路径原样返回，交给校验报错。
   */
  public static String normalizeRoutePath(String raw) {
    String path = raw == null ? "" : raw.trim();
    if (path.equals("/db-api") || path.startsWith("/db-api/")) {
      path = path.substring("/db-api".length());
    } else if (path.equals("/db") || path.startsWith("/db/")) {
      path = path.substring("/db".length());
    }
    return path;
  }
}
