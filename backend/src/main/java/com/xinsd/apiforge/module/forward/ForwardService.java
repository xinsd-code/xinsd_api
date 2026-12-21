package com.xinsd.apiforge.module.forward;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.ConfigSnapshots;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.JsonBodies;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.OrchestrationEngine;
import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.integration.PathMatcher;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.integration.RedisCacheService;
import com.xinsd.apiforge.integration.RedisConfigs;
import com.xinsd.apiforge.integration.ServletSupport;
import com.xinsd.apiforge.integration.VariableResolver;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.apiclient.ApiClientRecord;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.mock.MockService;
import com.xinsd.apiforge.security.SessionHolder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;

import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class ForwardService {
  private final ForwardMapper mapper;
  private final ForwardVersionMapper versionMapper;
  private final com.xinsd.apiforge.module.dependency.DependencyService dependencyService;
  /** /forward 运行时按此匹配，增删改后失效 */
  private final com.xinsd.apiforge.common.RouteCache<ForwardRecord> routeCache;
  private final MockService mockService;
  private final ApiClientService apiClientService;
  private final DbApiService dbApiService;
  private final DatabaseInstanceService databaseInstanceService;
  private final GroupService groupService;
  private final OutboundHttpClient outboundHttpClient;
  private final RedisCacheService redisCacheService;
  private final AiModelService aiModelService;
  private final LlmClient llmClient;
  private final PromptLoader promptLoader;
  private final String publicBaseUrl;

  public ForwardService(
      com.xinsd.apiforge.module.dependency.DependencyService dependencyService,
      ForwardMapper mapper,
      ForwardVersionMapper versionMapper,
      MockService mockService,
      ApiClientService apiClientService,
      DbApiService dbApiService,
      DatabaseInstanceService databaseInstanceService,
      GroupService groupService,
      OutboundHttpClient outboundHttpClient,
      RedisCacheService redisCacheService,
      AiModelService aiModelService,
      LlmClient llmClient,
      PromptLoader promptLoader,
      @Value("${app.public-base-url}") String publicBaseUrl
  ) {
    this.dependencyService = dependencyService;
    this.mapper = mapper;
    this.versionMapper = versionMapper;
    this.routeCache = new com.xinsd.apiforge.common.RouteCache<>(mapper::findAll);
    this.mockService = mockService;
    this.apiClientService = apiClientService;
    this.dbApiService = dbApiService;
    this.databaseInstanceService = databaseInstanceService;
    this.groupService = groupService;
    this.outboundHttpClient = outboundHttpClient;
    this.redisCacheService = redisCacheService;
    this.aiModelService = aiModelService;
    this.llmClient = llmClient;
    this.promptLoader = promptLoader;
    this.publicBaseUrl = publicBaseUrl;
  }

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (ForwardRecord record : routeCache.get()) {
      result.add(toSummary(record));
    }
    return result;
  }

  public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    Map<String, Object> data = sanitize(body);
    validateOrThrow(data);
    ensurePathAvailable(String.valueOf(data.get("path")), null);
    ForwardRecord record = new ForwardRecord();
    record.setId(Ids.nanoid());
    // 新建未发布过编排版本：指针 0 = 按实时配置执行（列 NOT NULL，必须显式初始化）
    record.setCurrentOrchestrationVersion(0);
    apply(record, data);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    mapper.insert(record);
    routeCache.evict();
    return ResponseEntity.status(201).body(toEntity(mapper.findById(record.getId())));
  }

  public Map<String, Object> get(@PathVariable String id) {
    SessionHolder.require();
    return toEntity(require(id));
  }

  public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body) {
    SessionHolder.require();
    ForwardRecord existing = require(id);
    String oldRedisConfig = existing.getRedisConfig() == null ? "{}" : existing.getRedisConfig();
    Map<String, Object> merged = toEntity(existing);
    merged.putAll(body);
    Map<String, Object> data = sanitize(merged);
    validateOrThrow(data);
    ensurePathAvailable(String.valueOf(data.get("path")), id);
    apply(existing, data);
    existing.setUpdatedAt(Ids.nowIso());
    mapper.update(existing);
    routeCache.evict();
    // 目标/编排变更后清理该转发名下的旧缓存，避免 TTL 内"改了不生效"
    redisCacheService.evict(id, Jsons.map(Jsons.parse(oldRedisConfig)));
    evictFetchCaches(id, existing.getOrchestration());
    return toEntity(mapper.findById(id));
  }

  public Map<String, Object> delete(@PathVariable String id) {
    SessionHolder.require();
    dependencyService.requireApiDeletable("forward", id);
    ForwardRecord existing = require(id);
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("API Forward not found");
    }
    versionMapper.deleteByForward(id);
    routeCache.evict();
    redisCacheService.evict(id, Jsons.map(Jsons.parse(existing.getRedisConfig() == null ? "{}" : existing.getRedisConfig())));
    evictFetchCaches(id, existing.getOrchestration());
    return Map.of("success", true);
  }

  /** 手动发布编排版本：把当前已保存的编排设置快照为新版本，并把生效指针对齐到新版本 */
  public Map<String, Object> publishVersion(String id, String comment) {
    SessionHolder.require();
    ForwardRecord record = require(id);
    String configJson = Jsons.write(orchestrationSettings(record));
    ForwardVersionRecord latest = versionMapper.findLatest(id);
    if (latest != null && ConfigSnapshots.sameJson(configJson, latest.getConfig())) {
      throw ApiException.badRequest("编排设置与最新版本 v" + latest.getVersion() + " 完全相同，未生成新版本");
    }
    ForwardVersionRecord version = new ForwardVersionRecord();
    version.setForwardId(id);
    version.setVersion(latest == null ? 1 : latest.getVersion() + 1);
    version.setConfig(configJson);
    version.setComment(Values.trim(comment, ""));
    version.setCreatedAt(Ids.nowIso());
    versionMapper.insert(version);
    // 发布即生效：指针推进到新版本，运行时切换到新快照
    int previous = record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion();
    record.setCurrentOrchestrationVersion(version.getVersion());
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    routeCache.evict();
    if (previous != version.getVersion()) {
      evictRuntimeCaches(id, previous);
      evictRuntimeCaches(id, version.getVersion());
    }
    return versionItem(record, version, true);
  }

  public List<Map<String, Object>> versions(String id) {
    return versions(id, false);
  }

  /**
   * orchestrationOnly=true：编排画布的历史面板只列编排内容有变化的发布版本；
   * 仅服务绑定/返回缓存变化的发布（编排快照与上一保留版本相同）折叠不显示，生效版本始终保留。
   */
  public List<Map<String, Object>> versions(String id, boolean orchestrationOnly) {
    SessionHolder.require();
    ForwardRecord record = require(id);
    List<Map<String, Object>> result = new ArrayList<>();
    int latest = latestVersion(id);
    int effective = record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion();
    String keptOrchestration = null;
    for (ForwardVersionRecord version : versionMapper.listByForward(id)) {
      String orchestrationJson = Jsons.write(JsonColumns.object(version.getConfig()).get("orchestration"));
      boolean effectiveRow = version.getVersion() != null && version.getVersion() == effective;
      if (orchestrationOnly && !result.isEmpty() && !effectiveRow && ConfigSnapshots.sameJson(orchestrationJson, keptOrchestration)) {
        continue;
      }
      keptOrchestration = orchestrationJson;
      result.add(versionItem(record, version, version.getVersion() != null && version.getVersion() == latest));
    }
    return result;
  }

  public Map<String, Object> version(String id, Long versionId) {
    SessionHolder.require();
    ForwardRecord record = require(id);
    ForwardVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> item = versionItem(record, version, version.getVersion() != null && version.getVersion() == latestVersion(id));
    item.put("config", JsonColumns.object(version.getConfig()));
    return item;
  }

  /** 删除历史编排版本：生效版本不可删（运行时仍按它执行）；被定时任务固定时拒绝 */
  public Map<String, Object> deleteVersion(String id, Long versionId) {
    SessionHolder.require();
    ForwardRecord record = require(id);
    ForwardVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    if (Integer.valueOf(version.getVersion()).equals(record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion())) {
      throw ApiException.badRequest("生效版本不能删除；请先切换到其他版本再删除");
    }
    dependencyService.requireVersionDeletable("forward", id, version.getVersion());
    versionMapper.deleteById(id, versionId);
    return Map.of("success", true);
  }

  /** 切换生效版本：只移动指针，编辑区（主表）配置不动 */
  public Map<String, Object> activateVersion(String id, Long versionId) {
    SessionHolder.require();
    ForwardRecord record = require(id);
    ForwardVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    int previous = record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion();
    if (previous == version.getVersion()) {
      return versionItem(record, version, version.getVersion() == latestVersion(id));
    }
    record.setCurrentOrchestrationVersion(version.getVersion());
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    routeCache.evict();
    evictRuntimeCaches(id, previous);
    evictRuntimeCaches(id, version.getVersion());
    return versionItem(record, version, version.getVersion() == latestVersion(id));
  }

  /** 把历史版本的编排设置写回主表编辑区（复用 update 的校验），生效指针不动 */
  public Map<String, Object> restoreVersion(String id, Long versionId) {
    SessionHolder.require();
    ForwardVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    return update(id, JsonColumns.object(version.getConfig()));
  }

  /**
   * /forward 运行时与跨模块调用入口：按生效指针解析编排设置。
   * 指针为 0（从未发布过版本）时按实时配置执行；否则用指针版本的编排设置快照覆盖实时行，
   * 接口定义（method/path/customParams）始终取实时行。
   */
  public Map<String, Object> executeResolved(ForwardRecord record, Map<String, Object> runParams) {
    return executeResolved(record, null, runParams);
  }

  /** requestedVersion 非空时固定执行该编排版本（跨模块引用固定版本），否则跟随生效指针 */
  public Map<String, Object> executeResolved(ForwardRecord record, Integer requestedVersion, Map<String, Object> runParams) {
    int active = requestedVersion != null ? requestedVersion
        : (record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion());
    Map<String, Object> config = toEntity(record);
    if (active > 0) {
      ForwardVersionRecord version = versionMapper.findByVersion(record.getId(), active);
      if (version == null) {
        throw ApiException.badRequest("编排生效版本 v" + active + " 不存在");
      }
      config.putAll(JsonColumns.object(version.getConfig()));
    }
    return executeRuntime(config, runParams);
  }

  /** 校验编排版本存在（跨模块引用固定版本时的保存期校验） */
  public void requireVersion(String id, int version) {
    if (versionMapper.findByVersion(id, version) == null) {
      throw ApiException.badRequest("API 编排版本 v" + version + " 不存在");
    }
  }

  /** 编排版本解析结果：version 为实际命中的版本号 */
  public record ResolvedOrchestration(Integer version, Map<String, Object> settings) {}

  /**
   * 跨模块引用解析编排设置：指定版本→该版本；null→最新已发布版本；
   * 从未发布过版本→null（按实时配置）。供正式接口上架冻结等场景使用。
   */
  public ResolvedOrchestration resolveOrchestration(String id, Integer version) {
    ForwardVersionRecord resolved = version == null ? versionMapper.findLatest(id) : versionMapper.findByVersion(id, version);
    if (resolved == null) {
      if (version != null) {
        throw ApiException.badRequest("API 编排版本 v" + version + " 不存在");
      }
      return null;
    }
    return new ResolvedOrchestration(resolved.getVersion(), JsonColumns.object(resolved.getConfig()));
  }

  /** 最新已发布版本号，从未发布过返回 0（正式接口上架前校验用）；接口不存在抛 404 */
  public int latestPublishedVersion(String id) {
    require(id);
    return latestVersion(id);
  }

  /** 按编排设置内容反查版本号（正式接口展示「目前上架内容对应版本」用）；无匹配返回 null，多个命中取最大版本号 */
  public Integer findVersionBySettings(String id, String settingsJson) {
    require(id);
    Integer matched = null;
    for (ForwardVersionRecord version : versionMapper.listByForward(id)) {
      if (ConfigSnapshots.sameJsonNormalized(settingsJson, version.getConfig())
          && (matched == null || version.getVersion() > matched)) {
        matched = version.getVersion();
      }
    }
    return matched;
  }

  private int latestVersion(String id) {
    ForwardVersionRecord latest = versionMapper.findLatest(id);
    return latest == null ? 0 : latest.getVersion();
  }

  private Map<String, Object> versionItem(ForwardRecord record, ForwardVersionRecord version, boolean latest) {
    Map<String, Object> item = new LinkedHashMap<>();
    item.put("id", version.getId());
    item.put("version", version.getVersion());
    item.put("comment", version.getComment() == null ? "" : version.getComment());
    item.put("createdAt", version.getCreatedAt());
    item.put("latest", latest);
    item.put("active", version.getVersion() != null
        && version.getVersion().equals(record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion()));
    return item;
  }

  /** 编排设置快照内容：版本管理的口径，不含接口定义与 id/时间戳 */
  private Map<String, Object> orchestrationSettings(ForwardRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("targetType", record.getTargetType());
    map.put("targetId", record.getTargetId());
    map.put("targetVersion", record.getTargetVersion());
    map.put("paramBindings", JsonColumns.list(record.getParamBindings()));
    map.put("orchestration", JsonColumns.object(record.getOrchestration()));
    map.put("redisConfig", JsonColumns.object(record.getRedisConfig()));
    return map;
  }

  /** 清理某编排版本名下的结果缓存与 fetch 节点缓存（版本切换/发布时新旧两侧都要清） */
  private void evictRuntimeCaches(String forwardId, int version) {
    if (version <= 0) {
      return;
    }
    ForwardVersionRecord record = versionMapper.findByVersion(forwardId, version);
    if (record == null) {
      return;
    }
    Map<String, Object> settings = JsonColumns.object(record.getConfig());
    redisCacheService.evict(forwardId, Jsons.map(settings.get("redisConfig")));
    evictFetchCaches(forwardId, Jsons.write(settings.get("orchestration")));
  }

  public Map<String, Object> execute(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    Map<String, Object> config = Jsons.map(body.get("forwardConfig"));
    Map<String, Object> runParams = body.get("runParams") instanceof Map<?, ?> map ? Jsons.map(map) : Map.of();
    return executeRuntime(config, runParams);
  }

  public Map<String, Object> orchestrate(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    Map<String, Object> orchestration = Jsons.map(body.get("orchestration"));
    Object sampleData = body.get("sampleData");
    Map<String, Object> context = body.get("context") instanceof Map<?, ?> map ? Jsons.map(map) : new LinkedHashMap<>();
    // GAP-29：force=true 时调试强制真实执行（跳过 preview 缓存读取，仍照常写缓存）
    if (Boolean.TRUE.equals(body.get("force"))) {
      context.put("$force", Boolean.TRUE);
    }
    String mode = Values.trim(body.get("mode"), "full");
    String nodeId = Values.trim(body.get("nodeId"), "");
    if (Values.list(orchestration.get("nodes")).isEmpty()) {
      return Map.of("result", sampleData, "message", "No orchestration nodes configured");
    }
    if ("single".equals(mode) && !nodeId.isBlank()) {
      Map<String, Object> node = Values.list(orchestration.get("nodes")).stream()
          .map(Jsons::map)
          .filter(item -> nodeId.equals(item.get("id")))
          .findFirst()
          .orElseThrow(() -> ApiException.notFound("Node " + nodeId + " not found"));
      Map<String, Object> payload = new LinkedHashMap<>();
      payload.put("result", OrchestrationEngine.applyNode(sampleData, node, context, this::fetchSource));
      payload.put("nodeId", nodeId);
      payload.put("sources", OrchestrationEngine.sourcesSnapshot(context));
      return payload;
    }
    if ("upto".equals(mode) && !nodeId.isBlank()) {
      return OrchestrationEngine.applyOrchestrationUpTo(sampleData, orchestration, nodeId, context, this::fetchSource);
    }
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("result", OrchestrationEngine.applyOrchestration(sampleData, orchestration, context, this::fetchSource));
    payload.put("sources", OrchestrationEngine.sourcesSnapshot(context));
    return payload;
  }

  public Map<String, Object> aiChat(@RequestBody Map<String, Object> body) {
    Map<String, Object> selected = Jsons.map(body.get("selectedModel"));
    // 未选模型时 Jsons.map 返回 null，直接取值是空指针 500；与 NL2Data 一致提示先选模型
    if (selected == null) {
      throw new IllegalArgumentException("请先在模型管理中配置并选择可用模型。");
    }
    var profile = aiModelService.require(Values.trim(selected.get("profileId"), ""));
    // 上下文字段均可选，Map.of 遇 null 值会 NPE（DEF-13），改用允许空值的 LinkedHashMap
    Map<String, Object> dynamicContext = new LinkedHashMap<>();
    dynamicContext.put("currentConfig", body.get("currentConfig"));
    dynamicContext.put("forwardConfig", body.get("forwardConfig"));
    dynamicContext.put("customParams", body.get("customParams"));
    dynamicContext.put("sampleOutput", body.get("sampleOutput"));
    dynamicContext.put("validationIssues", body.get("validationIssues"));
    dynamicContext.put("availableSources", body.get("availableSources") == null ? List.of() : body.get("availableSources"));
    String prompt = promptLoader.render(promptLoader.load("orchestration-ai-chat.md"), Map.of(
        "DYNAMIC_CONTEXT", Jsons.writePretty(dynamicContext)
    ));
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> messages = (List<Map<String, Object>>) (List<?>) Values.list(body.get("messages"));
    String content = llmClient.requestContent(aiModelService.toRuntime(profile), Values.trim(selected.get("modelId"), ""), prompt, messages);
    Map<String, Object> parsed = Jsons.map(Jsons.parse(LlmClient.extractJsonPayload(content)));
    Map<String, Object> config = parsed.get("config") instanceof Map<?, ?> cfgMap ? Jsons.map(cfgMap) : parsed;
    // AI 生成/修复通常只回 nodes；edges 从当前配置补齐，防止前端全量替换时丢连线
    if (config.get("edges") == null) {
      Object currentConfig = body.get("currentConfig");
      Object edges = currentConfig instanceof Map<?, ?> cur ? Jsons.map(cur).get("edges") : null;
      config.put("edges", edges == null ? new ArrayList<>() : edges);
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("message", Values.trim(parsed.get("message"), "已根据你的要求更新工作流配置。"));
    result.put("config", config);
    return result;
  }

  public ResponseEntity<?> runtime(com.xinsd.apiforge.integration.RuntimeRequest request) {
    String requestPath = request.path();
    Match match = find(request.method(), requestPath);
    if (match == null) {
      Map<String, Object> error = new LinkedHashMap<>();
      error.put("error", "No matching API Forward found");
      error.put("path", requestPath);
      error.put("method", request.method());
      return ResponseEntity.status(404).body(error);
    }
    Object body = request.body();
    Map<String, Object> runParams = ServletSupport.inputMap(match.pathParams, request.query(), body);
    Map<String, Object> execution = executeResolved(match.record, runParams);
    return toResponseEntity(execution);
  }

  /** 把 executeRuntime 的执行结果（status/headers/data）转成 ResponseEntity，/forward 运行时与正式接口快照执行共用 */
  public ResponseEntity<?> toResponseEntity(Map<String, Object> execution) {
    int status = Values.integer(execution.get("status"), 200);
    @SuppressWarnings("unchecked")
    Map<String, String> headers = execution.get("headers") instanceof Map<?, ?> map
        ? map.entrySet().stream().collect(java.util.stream.Collectors.toMap(entry -> String.valueOf(entry.getKey()), entry -> String.valueOf(entry.getValue()), (a, b) -> b, LinkedHashMap::new))
        : Map.of();
    return ResponseEntity.status(status)
        .headers(http -> headers.forEach((key, value) -> {
          if (!List.of("connection", "content-encoding", "content-length", "transfer-encoding").contains(key.toLowerCase())) {
            http.add(key, value);
          }
        }))
        .body(execution.get("data"));
  }

  public record Match(ForwardRecord record, Map<String, String> pathParams) {}

  public Match find(String method, String path) {
    for (ForwardRecord record : routeCache.get()) {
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

  public Map<String, Object> executeRuntime(Map<String, Object> forwardConfig, Map<String, Object> runParams) {
    return executeRuntime(forwardConfig, runParams, null);
  }

  /** trace 非空时记录调用链路 span（/open 正式接口路径传入；/forward 运行时与调试传 null） */
  public Map<String, Object> executeRuntime(Map<String, Object> forwardConfig, Map<String, Object> runParams, com.xinsd.apiforge.module.official.OfficialTrace trace) {
    return executeRuntime(forwardConfig, runParams, trace, null);
  }

  /**
   * parentSeq 非空时本方法的所有 span 挂到该父 span 下（编排 fetch 并行场景，避免栈序竞态）；
   * parentSeq 为 null 时按请求线程的顺序栈推断 parent。
   */
  public Map<String, Object> executeRuntime(Map<String, Object> forwardConfig, Map<String, Object> runParams, com.xinsd.apiforge.module.official.OfficialTrace trace, Integer parentSeq) {
    String targetType = Values.trim(forwardConfig.get("targetType"), "");
    String targetId = Values.trim(forwardConfig.get("targetId"), "");
    // 目标版本固定：null=跟随最新已发布版本（无版本时按实时配置）；仅 api-client/db-api 目标生效
    Integer targetVersion = Values.integerOrNull(forwardConfig.get("targetVersion"));
    Map<String, Object> orchestration = forwardConfig.get("orchestration") instanceof Map<?, ?> map ? Jsons.map(map) : Map.of();
    Map<String, Object> context = new LinkedHashMap<>();
    // 对象/数组入参序列化为 JSON（而非 Java toString），保证 {{field}} 模板与 $param 引用拿到可解析的值
    runParams.forEach((key, value) -> context.put(key, value == null ? "" : stringify(value)));
    if (trace != null) {
      // 编排 fetch 节点在并行线程池执行，通过 context 把链路收集器带过去
      context.put(com.xinsd.apiforge.module.official.OfficialTrace.CONTEXT_KEY, trace);
    }

    // 缓存写入的是编排后的最终结果信封，命中时直接短路返回
    String cacheOwnerId = Values.str(forwardConfig.get("id"), "preview");
    // fetch 节点缓存 key 的作用域；$ 前缀 key 不会被 fetchSource 复制进子请求 runParams
    context.put("$scope", cacheOwnerId);
    com.xinsd.apiforge.module.official.OfficialTrace.Span cacheSpan = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, parentSeq, "cache", "Redis 缓存读取", Map.of());
    Map<String, Object> cacheRead;
    try {
      cacheRead = redisCacheService.read(cacheOwnerId, Jsons.map(forwardConfig.get("redisConfig")), runParams);
      cacheSpan.addDetail("result", Boolean.TRUE.equals(cacheRead.get("hit")) ? "hit" : "miss");
    } catch (RuntimeException e) {
      cacheSpan.setError(e.getMessage());
      throw e;
    } finally {
      cacheSpan.close();
    }
    if (Boolean.TRUE.equals(cacheRead.get("hit"))) {
      Object cached = Jsons.parse(String.valueOf(cacheRead.get("payload")));
      Map<String, Object> envelope = cached instanceof Map<?, ?> map && map.containsKey("data") ? Jsons.map(cached) : null;
      Map<String, Object> payload = new LinkedHashMap<>();
      payload.put("status", envelope == null ? 200 : Values.integer(envelope.get("status"), 200));
      payload.put("headers", envelope == null ? Map.of("content-type", "application/json; charset=utf-8") : Jsons.map(envelope.get("headers")));
      payload.put("data", envelope == null ? cached : envelope.get("data"));
      Map<String, Object> meta = new LinkedHashMap<>();
      meta.put("targetType", targetType);
      meta.put("cache", cacheRead);
      payload.put("meta", meta);
      return payload;
    }

    if ("db-api".equals(targetType)) {
      // 快照冻结：上架时已把目标 DB API 配置存入 targetSnapshot，运行时不再实时读取源接口；
      // 未冻结（/forward 运行时与定时任务）时按目标版本固定规则解析：固定版本→该版本快照，否则最新已发布/实时
      Map<String, Object> targetSnapshot = forwardConfig.get("targetSnapshot") instanceof Map<?, ?> snap ? Jsons.map(snap) : null;
      Map<String, Object> dbApi = targetSnapshot != null && !targetSnapshot.isEmpty()
          ? targetSnapshot
          : dbApiService.resolveConfig(targetId, targetVersion);
      com.xinsd.apiforge.module.official.OfficialTrace.Span sqlSpan = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, parentSeq, "sql", "SQL 执行（转发目标）",
          Map.of("targetId", targetId, "sql", com.xinsd.apiforge.module.official.OfficialTrace.snippet(dbApi.get("sqlTemplate"), 300)));
      Map<String, Object> execution;
      try {
        execution = dbApiService.executeConfig(dbApi, runParams, null);
      } catch (RuntimeException e) {
        sqlSpan.setError(e.getMessage());
        throw e;
      } finally {
        sqlSpan.close();
      }
      Map<String, Object> result = Jsons.map(execution.get("result"));
      Map<String, Object> responsePayload = new LinkedHashMap<>();
      responsePayload.put("data", result.get("rows"));
      responsePayload.put("columns", result.get("columns"));
      responsePayload.put("summary", result.get("summary"));
      Object finalData = applyOrchestrationTraced(responsePayload, orchestration, context, trace, parentSeq);
      // 与外呼分支一致：缓存写 {status,headers,data} 信封，命中侧按信封解包（否则编排结果内的 data 键会被误剥层）
      Map<String, Object> cacheEnvelope = new LinkedHashMap<>();
      cacheEnvelope.put("status", 200);
      cacheEnvelope.put("headers", Map.of("content-type", "application/json; charset=utf-8"));
      cacheEnvelope.put("data", finalData);
      Map<String, Object> cache = redisCacheService.write(cacheOwnerId, Jsons.map(forwardConfig.get("redisConfig")), runParams, cacheEnvelope);
      cache.put("hit", false);
      Map<String, Object> payload = new LinkedHashMap<>();
      payload.put("status", 200);
      payload.put("headers", Map.of("content-type", "application/json; charset=utf-8"));
      payload.put("data", finalData);
      payload.put("meta", Map.of(
          "forwardMethod", dbApi.get("method"),
          "forwardUrl", dbApi.get("path"),
          "forwardHeaders", Map.of(),
          "orchestrationApplied", !Values.list(orchestration.get("nodes")).isEmpty(),
          "cache", cache,
          "targetType", "db-api"
      ));
      return payload;
    }

    String targetMethod;
    String targetUrl;
    List<Object> targetHeaders;
    List<Object> targetParams;
    String expectedMockId = null;
    String targetBody;
    String apiGroup;
    Map<String, Object> targetSnapshot = forwardConfig.get("targetSnapshot") instanceof Map<?, ?> snap ? Jsons.map(snap) : null;
    if (targetSnapshot != null && !targetSnapshot.isEmpty()) {
      // 快照冻结：目标为 mock/api-client 时按上架时的目标配置执行，源接口后续修改不影响已上架接口
      String basePath = Values.str(targetSnapshot.get("path"), "/");
      if ("mock".equals(targetType)) {
        if (Values.bool(targetSnapshot.get("isStream"), false)) {
          throw ApiException.badRequest(streamingBlockedMessage(Values.trim(targetSnapshot.get("name"), "")));
        }
        targetUrl = publicBaseUrl.replaceAll("/+$", "") + "/mock" + (basePath.startsWith("/") ? basePath : "/" + basePath);
      } else {
        targetUrl = Values.str(targetSnapshot.get("url"), "");
      }
      targetMethod = Values.upper(targetSnapshot.get("method"), "GET");
      targetHeaders = JsonColumns.list(targetSnapshot.get("requestHeaders"));
      targetParams = JsonColumns.list(targetSnapshot.get("requestParams"));
      targetBody = targetSnapshot.get("requestBody") == null ? "" : String.valueOf(targetSnapshot.get("requestBody"));
      apiGroup = Values.trim(targetSnapshot.get("apiGroup"), "");
    } else if ("mock".equals(targetType)) {
      MockRecord mock = mockService.getRecord(targetId);
      expectedMockId = targetId;
      if (mock == null) throw new IllegalArgumentException("Target Mock API not found");
      if (isStreamingMock(mock)) {
        throw ApiException.badRequest(streamingBlockedMessage(mock.getName()));
      }
      targetUrl = publicBaseUrl.replaceAll("/+$", "") + "/mock" + (mock.getPath().startsWith("/") ? mock.getPath() : "/" + mock.getPath());
      targetMethod = mock.getMethod();
      targetHeaders = JsonColumns.list(mock.getRequestHeaders());
      targetParams = JsonColumns.list(mock.getRequestParams());
      targetBody = mock.getRequestBody() == null ? "" : mock.getRequestBody();
      apiGroup = mock.getApiGroup() == null ? "" : mock.getApiGroup();
    } else {
      // 按目标版本固定规则解析：固定版本→该版本快照，否则最新已发布/实时（resolveRecord 内部校验存在性）
      ApiClientRecord client = apiClientService.resolveRecord(targetId, targetVersion);
      targetUrl = client.getUrl();
      expectedMockId = client.getAgentMockId();
      targetMethod = client.getMethod();
      targetHeaders = JsonColumns.list(client.getRequestHeaders());
      targetParams = JsonColumns.list(client.getRequestParams());
      targetBody = client.getRequestBody() == null ? "" : client.getRequestBody();
      apiGroup = client.getApiGroup() == null ? "" : client.getApiGroup();
    }

    boolean frozenGroupVars = targetSnapshot != null && targetSnapshot.containsKey("groupVarsSnapshot");
    List<Object> frozenVars = frozenGroupVars ? Values.list(targetSnapshot.get("groupVarsSnapshot")) : null;
    List<Map<String, Object>> groupVars = new ArrayList<>();
    if (frozenVars != null) {
      for (Object item : frozenVars) {
        groupVars.add(Jsons.map(item));
      }
    } else if (!apiGroup.isBlank()) {
      for (Object item : groupService.getVariables(apiGroup)) {
        if (item instanceof Map<?, ?> map) {
          groupVars.add(Jsons.map(map));
        }
      }
    }
    List<Map<String, Object>> finalParams = new ArrayList<>();
    for (Object item : targetParams) {
      finalParams.add(new LinkedHashMap<>(Jsons.map(item)));
    }
    String resolvedBodyTemplate = VariableResolver.resolve(targetBody, groupVars);
    Object parsedBody = JsonBodies.parseOrNull(resolvedBodyTemplate);
    List<JsonBodies.Field> bodyFields = parsedBody == null ? new ArrayList<>() : new ArrayList<>(JsonBodies.flatten(parsedBody));
    for (Object bindingObj : Values.list(forwardConfig.get("paramBindings"))) {
      Map<String, Object> binding = Jsons.map(bindingObj);
      String nextValue = binding.containsKey("staticValue")
          ? String.valueOf(binding.get("staticValue"))
          : stringify(runParams.get(Values.trim(binding.get("customParamKey"), "")));
      if (nextValue == null) {
        continue;
      }
      String targetKey = Values.trim(binding.get("targetParamKey"), "");
      if ("body".equals(binding.get("targetLocation"))) {
        boolean found = false;
        List<JsonBodies.Field> nextFields = new ArrayList<>();
        for (JsonBodies.Field field : bodyFields) {
          if (field.path().equals(targetKey)) {
            nextFields.add(new JsonBodies.Field(field.path(), field.type(), nextValue));
            found = true;
          } else {
            nextFields.add(field);
          }
        }
        if (!found) {
          nextFields.add(new JsonBodies.Field(targetKey, "string", nextValue));
        }
        bodyFields = nextFields;
        continue;
      }
      boolean found = false;
      for (Map<String, Object> param : finalParams) {
        if (targetKey.equals(param.get("key"))) {
          param.put("value", nextValue);
          found = true;
        }
      }
      if (!found) {
        finalParams.add(new LinkedHashMap<>(Map.of("key", targetKey, "value", nextValue)));
      }
    }
    // fetch 节点追加的请求体字段（已在 fetchSourceInner 完成模板渲染）：按路径覆盖目标体同名字段或新增
    for (Object item : Values.list(forwardConfig.get("extraBodyFields"))) {
      Map<String, Object> field = Jsons.map(item);
      String path = Values.trim(field.get("path"), "");
      if (path.isBlank()) continue;
      List<JsonBodies.Field> merged = new ArrayList<>();
      boolean found = false;
      for (JsonBodies.Field existing : bodyFields) {
        if (existing.path().equals(path)) {
          merged.add(new JsonBodies.Field(path, Values.trim(field.get("type"), existing.type()), Values.str(field.get("value"), "")));
          found = true;
        } else {
          merged.add(existing);
        }
      }
      if (!found) {
        merged.add(new JsonBodies.Field(path, Values.trim(field.get("type"), "string"), Values.str(field.get("value"), "")));
      }
      bodyFields = merged;
    }

    String resolvedUrl = VariableResolver.resolve(targetUrl, groupVars);
    StringBuilder urlBuilder = new StringBuilder(resolvedUrl);
    boolean hasQuery = resolvedUrl.contains("?");
    for (Map<String, Object> param : finalParams) {
      String key = Values.trim(param.get("key"), "");
      if (key.isBlank()) continue;
      urlBuilder.append(hasQuery ? "&" : "?").append(key).append("=")
          .append(java.net.URLEncoder.encode(VariableResolver.resolve(Values.str(param.get("value"), ""), groupVars), StandardCharsets.UTF_8));
      hasQuery = true;
    }
    Map<String, String> headers = new LinkedHashMap<>();
    for (Object item : targetHeaders) {
      Map<String, Object> header = Jsons.map(item);
      String key = Values.trim(header.get("key"), "");
      if (!key.isBlank()) {
        headers.put(key, VariableResolver.resolve(Values.str(header.get("value"), ""), groupVars));
      }
    }
    // fetch 节点追加的请求头（已在 fetchSourceInner 完成模板渲染）：同名覆盖目标接口的头
    for (Object item : Values.list(forwardConfig.get("extraHeaders"))) {
      Map<String, Object> header = Jsons.map(item);
      String key = Values.trim(header.get("key"), "");
      if (!key.isBlank()) {
        headers.put(key, Values.str(header.get("value"), ""));
      }
    }
    if (!headers.containsKey("Content-Type") && List.of("POST", "PUT", "PATCH", "DELETE").contains(targetMethod)) {
      headers.put("Content-Type", "application/json");
    }
    if (expectedMockId != null) {
      headers.keySet().removeIf("X-Api-Forge-Expected-Mock"::equalsIgnoreCase);
      headers.put("X-Api-Forge-Expected-Mock", expectedMockId);
    }
    String bodyPayload = null;
    if (List.of("POST", "PUT", "PATCH", "DELETE").contains(targetMethod) && (!resolvedBodyTemplate.isBlank() || !bodyFields.isEmpty())) {
      // 对象体用字段编辑结果重建（应用入参绑定与 fetch 追加字段）；数组/标量/未解析模板原样透传，避免被静默改写成对象
      bodyPayload = parsedBody instanceof Map<?, ?> || (!bodyFields.isEmpty() && parsedBody instanceof List<?>)
          ? Jsons.write(JsonBodies.build(bodyFields))
          : resolvedBodyTemplate;
    }
    // 快照冻结的 mock 目标：直接本地渲染快照里的响应体（分组变量/路径参数已含在快照语义内），
    // 不再自调用 /mock 运行时——那会实时读取 mock 源配置，破坏「改源不影响已上架接口」语义
    if (targetSnapshot != null && !targetSnapshot.isEmpty() && "mock".equals(targetType)) {
      return renderFrozenMockSnapshot(targetSnapshot, runParams, orchestration, context, trace, parentSeq, cacheOwnerId, forwardConfig);
    }
    com.xinsd.apiforge.module.official.OfficialTrace.Span httpSpan = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, parentSeq, "http", targetMethod + " 外呼",
        Map.of("url", com.xinsd.apiforge.module.official.OfficialTrace.snippet(urlBuilder.toString(), 300), "targetType", targetType));
    HttpResponse<byte[]> response;
    try {
      // 编排调用本平台运行时端点（/mock、/db-api、/api-forward、/open）带内部令牌，不需要 api-forge-key；外部地址仍走普通出站
      response = outboundHttpClient.sendTrial(targetMethod, urlBuilder.toString(), headers, bodyPayload);
      httpSpan.addDetail("status", response.statusCode());
      if (response.statusCode() >= 400) {
        httpSpan.setError("上游返回 " + response.statusCode());
      }
    } catch (RuntimeException e) {
      httpSpan.setError(e.getMessage());
      throw e;
    } finally {
      httpSpan.close();
    }
    String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
    String contentType = response.headers().firstValue("content-type").orElse("");
    Object responseData = contentType.contains("application/json") ? Jsons.parse(text) : text;
    Object finalData = applyOrchestrationTraced(responseData, orchestration, context, trace, parentSeq);
    // 只缓存 2xx 成功响应（含状态与关键头），避免把上游瞬时错误固化成"200 + 错误体"
    Map<String, Object> cache;
    if (response.statusCode() >= 200 && response.statusCode() < 300) {
      Map<String, Object> envelope = new LinkedHashMap<>();
      envelope.put("status", response.statusCode());
      envelope.put("headers", outboundHttpClient.headerMap(response));
      envelope.put("data", finalData);
      cache = redisCacheService.write(cacheOwnerId, Jsons.map(forwardConfig.get("redisConfig")), runParams, envelope);
    } else {
      cache = new LinkedHashMap<>();
      Map<String, Object> config = RedisConfigs.sanitize(Jsons.map(forwardConfig.get("redisConfig")));
      cache.put("enabled", Boolean.TRUE.equals(config.get("enabled")));
      cache.put("skipped", true);
      cache.put("reason", "non-2xx:" + response.statusCode());
    }
    cache.put("hit", false);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("status", response.statusCode());
    payload.put("headers", outboundHttpClient.headerMap(response));
    payload.put("data", finalData);
    Map<String, Object> meta = new LinkedHashMap<>();
    meta.put("orchestrationApplied", !Values.list(orchestration.get("nodes")).isEmpty());
    meta.put("targetType", targetType);
    meta.put("forwardUrl", urlBuilder.toString());
    meta.put("forwardMethod", targetMethod);
    meta.put("cache", cache);
    payload.put("meta", meta);
    return payload;
  }

  /** 有编排节点时执行编排并记录 span；无节点直接返回原数据 */
  private Object applyOrchestrationTraced(Object data, Map<String, Object> orchestration, Map<String, Object> context,
                                          com.xinsd.apiforge.module.official.OfficialTrace trace, Integer parentSeq) {
    if (Values.list(orchestration.get("nodes")).isEmpty()) {
      return data;
    }
    com.xinsd.apiforge.module.official.OfficialTrace.Span span = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, parentSeq, "orchestration", "结果编排",
        Map.of("nodes", Values.list(orchestration.get("nodes")).size()));
    if (trace != null) {
      // 把编排 span 的 seq 交给 fetch 节点（可能跑在并行线程池）作为显式 parent，避免共享栈序竞态
      context.put(com.xinsd.apiforge.module.official.OfficialTrace.CONTEXT_PARENT_KEY, span.getSeq());
    }
    try {
      return OrchestrationEngine.applyOrchestration(data, orchestration, context, this::fetchSource);
    } catch (RuntimeException e) {
      span.setError(e.getMessage());
      throw e;
    } finally {
      span.close();
    }
  }

  /**
   * 正式接口用实际请求路径匹配冻结路径，同时认 {@code {id}} 和 {@code :id}。
   * fetch 子请求没有外层 {@code $requestPath}，未匹配上的模板变量改从已经绑定的入参取值。
   */
  static Map<String, String> frozenMockPathParams(String sourcePath, Map<String, Object> runParams, Map<String, Object> context) {
    Map<String, String> pathParams = new LinkedHashMap<>();
    String requestPath = context == null ? "" : Values.str(context.get("$requestPath"), "");
    if (!requestPath.isBlank()) {
      PathMatcher.MatchResult matched = PathMatcher.match(sourcePath, requestPath);
      if (matched.matched()) {
        pathParams.putAll(matched.params());
      }
    }
    if (runParams == null) {
      return pathParams;
    }
    java.util.regex.Matcher names = java.util.regex.Pattern.compile("\\{([A-Za-z0-9_]+)}|:([A-Za-z0-9_]+)").matcher(sourcePath == null ? "" : sourcePath);
    while (names.find()) {
      String name = names.group(1) != null ? names.group(1) : names.group(2);
      if (pathParams.containsKey(name) || !runParams.containsKey(name) || runParams.get(name) == null) {
        continue;
      }
      Object value = runParams.get(name);
      pathParams.put(name, value instanceof String text ? text : String.valueOf(value));
    }
    return pathParams;
  }

  private Map<String, String> snapshotResponseHeaders(Map<String, Object> snapshot, List<Map<String, Object>> groupVars) {
    Map<String, String> headers = new LinkedHashMap<>();
    for (Object item : Values.list(snapshot.get("responseHeaders"))) {
      Map<String, Object> header = Jsons.map(item);
      String key = Values.trim(header.get("key"), "");
      if (key.isBlank()) {
        continue;
      }
      headers.put(key, VariableResolver.resolve(Values.str(header.get("value"), ""), groupVars));
    }
    boolean hasType = headers.keySet().stream().anyMatch(key -> key.equalsIgnoreCase("content-type"));
    if (!hasType) {
      headers.put("content-type", "application/json; charset=utf-8");
    }
    return headers;
  }

  /**
   * 渲染冻结的 mock 目标快照：按快照 responseBody/headers/status 生成响应信封（结构与外呼路径一致），
   * 支持分组变量与 {{param}} 路径参数替换；之后照常走编排与缓存写入。
   */
  private Map<String, Object> renderFrozenMockSnapshot(Map<String, Object> targetSnapshot, Map<String, Object> runParams, Map<String, Object> orchestration,
                                          Map<String, Object> context, com.xinsd.apiforge.module.official.OfficialTrace trace, Integer parentSeq,
                                          String cacheOwnerId, Map<String, Object> forwardConfig) {
    // 分组变量已随快照冻结
    List<Map<String, Object>> groupVars = new ArrayList<>();
    for (Object item : Values.list(targetSnapshot.get("groupVarsSnapshot"))) {
      groupVars.add(Jsons.map(item));
    }
    com.xinsd.apiforge.module.official.OfficialTrace.Span renderSpan = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, parentSeq, "http", "冻结 Mock 渲染",
        Map.of("targetType", "mock"));
    int status;
    Object data;
    try {
      String responseBody = targetSnapshot.get("responseBody") == null ? "{}" : String.valueOf(targetSnapshot.get("responseBody"));
      String rendered = VariableResolver.resolve(responseBody, groupVars);
      String sourcePath = Values.str(targetSnapshot.get("path"), "/");
      Map<String, String> pathParams = frozenMockPathParams(sourcePath, runParams, context);
      rendered = VariableResolver.substitutePathParams(rendered, pathParams);
      data = Jsons.parse(rendered);
      Integer statusValue = Values.integerOrNull(targetSnapshot.get("responseStatus"));
      status = statusValue == null ? 200 : statusValue;
    } catch (RuntimeException e) {
      renderSpan.setError(e.getMessage());
      throw e;
    } finally {
      renderSpan.close();
    }
    Object finalData = applyOrchestrationTraced(data, orchestration, context, trace, parentSeq != null ? parentSeq : com.xinsd.apiforge.module.official.OfficialTrace.parentFromContext(context));
    // 与外呼分支一致：缓存写 {status,headers,data} 信封，命中侧按信封解包（否则快照体自带的 data 键会被误剥层）
    Map<String, Object> cacheEnvelope = new LinkedHashMap<>();
    cacheEnvelope.put("status", status);
    Map<String, String> responseHeaders = snapshotResponseHeaders(targetSnapshot, groupVars);
    cacheEnvelope.put("headers", responseHeaders);
    cacheEnvelope.put("data", finalData);
    Map<String, Object> cache = redisCacheService.write(cacheOwnerId, Jsons.map(forwardConfig.get("redisConfig")), runParams, cacheEnvelope);
    cache.put("hit", false);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("status", status);
    payload.put("headers", responseHeaders);
    payload.put("data", finalData);
    payload.put("meta", Map.of(
        "orchestrationApplied", !Values.list(orchestration.get("nodes")).isEmpty(),
        "targetType", "mock",
        "frozenTarget", true,
        "cache", cache));
    return payload;
  }

  private Object fetchSource(Map<String, Object> fetchConfig, Object currentData, Map<String, Object> context) {
    // fetch 节点可能在编排并行线程池执行，链路收集器通过 context 传递（无则 no-op）
    com.xinsd.apiforge.module.official.OfficialTrace trace = com.xinsd.apiforge.module.official.OfficialTrace.fromContext(context);
    com.xinsd.apiforge.module.official.OfficialTrace.Span span = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(
        trace, com.xinsd.apiforge.module.official.OfficialTrace.parentFromContext(context), "fetch", "编排取数",
        Map.of("sourceType", Values.trim(fetchConfig.get("sourceType"), ""), "nodeId", Values.trim(fetchConfig.get("nodeId"), "node")));
    try {
      return fetchSourceInner(fetchConfig, currentData, context, span, trace);
    } catch (RuntimeException e) {
      span.setError(e.getMessage());
      throw e;
    } finally {
      span.close();
    }
  }

  private Object fetchSourceInner(Map<String, Object> fetchConfig, Object currentData, Map<String, Object> context,
                                  com.xinsd.apiforge.module.official.OfficialTrace.Span span,
                                  com.xinsd.apiforge.module.official.OfficialTrace trace) {
    // fetch 节点缓存：key = <scope>:<nodeId>:<渲染后的 keyRule>。$scope 由 executeRuntime 写入（转发 id），
    // 试运行（orchestrate 端点）无 $scope 时固定 preview:orch 前缀，与运行时缓存空间隔离
    Map<String, Object> cacheConfig = RedisConfigs.sanitize(fetchConfig.get("cache"));
    String cacheOwner = null;
    String resolvedKeyRule = "";
    boolean cacheHit = false;
    if (Boolean.TRUE.equals(cacheConfig.get("enabled"))) {
      try {
        String scope = context == null ? "" : Values.trim(context.get("$scope"), "");
        // 固定版本时缓存 key 拼入版本号，避免不同版本配置共用同一 key 串味
        Integer fetchVersion = Values.integerOrNull(fetchConfig.get("targetVersion"));
        cacheOwner = (scope.isBlank() ? "preview:orch" : scope) + ":" + Values.trim(fetchConfig.get("nodeId"), "node")
            + (fetchVersion == null ? "" : ":v" + fetchVersion);
        resolvedKeyRule = OrchestrationEngine.renderTemplate(
            String.valueOf(cacheConfig.getOrDefault("keyRule", "")), currentData, context).trim();
        boolean forceRun = context != null && Boolean.TRUE.equals(context.get("$force"));
        if (!resolvedKeyRule.isEmpty() && !forceRun) {
          Map<String, Object> cached = redisCacheService.read(cacheOwner, withKeyRule(cacheConfig, resolvedKeyRule), Map.of());
          cacheHit = Boolean.TRUE.equals(cached.get("hit"));
          if (cacheHit) {
            return Jsons.parse(String.valueOf(cached.get("payload")));
          }
        } else if (forceRun) {
          cacheOwner = null;
        }
      } catch (Exception e) {
        cacheOwner = null;
      }
    }
    span.addDetail("cache", cacheHit ? "hit" : (Boolean.TRUE.equals(cacheConfig.get("enabled")) ? "miss" : "disabled"));
    String sourceType = Values.trim(fetchConfig.get("sourceType"), "");
    int status;
    Object data;
    if ("http".equals(sourceType)) {
      com.xinsd.apiforge.module.official.OfficialTrace.Span httpSpan = com.xinsd.apiforge.module.official.OfficialTrace.openChildOrNull(trace, span.getSeq(), "http", "HTTP 取数",
          Map.of("url", com.xinsd.apiforge.module.official.OfficialTrace.snippet(fetchConfig.get("url"), 300), "method", Values.upper(fetchConfig.get("method"), "GET")));
      try {
        FetchHttpResult result = fetchHttp(fetchConfig, currentData, context);
        status = result.status();
        data = result.data();
        httpSpan.addDetail("status", status);
        if (status >= 400) {
          httpSpan.setError("上游返回 " + status);
        }
      } catch (RuntimeException e) {
        httpSpan.setError(e.getMessage());
        throw e;
      } finally {
        httpSpan.close();
      }
    } else {
      if (!List.of("mock", "api-client", "db-api").contains(sourceType)) {
        throw ApiException.badRequest("不支持的数据源类型");
      }
      String targetId = Values.trim(fetchConfig.get("targetId"), "");
      if (targetId.isBlank()) {
        throw ApiException.badRequest("转发节点未选择目标接口");
      }
      Map<String, Object> runParams = new LinkedHashMap<>();
      if (context != null) {
        // applyFetch 在并行层会 synchronized(context) 写入 $sources，遍历必须持同一把锁
        synchronized (context) {
          context.forEach((key, value) -> {
            if (key != null && !key.startsWith("$")) {
              runParams.put(key, value);
            }
          });
        }
      }
      List<Map<String, Object>> bindings = new ArrayList<>();
      for (Object item : Values.list(fetchConfig.get("paramBindings"))) {
        Map<String, Object> binding = new LinkedHashMap<>(Jsons.map(item));
        String targetKey = Values.trim(binding.get("targetParamKey"), "");
        String dataPath = Values.trim(binding.get("dataPath"), "");
        if (!dataPath.isBlank()) {
          Object resolved = OrchestrationEngine.resolveRef(dataPath, currentData, context);
          if (resolved == null) {
            continue;
          }
          String text = stringify(resolved);
          binding.remove("dataPath");
          binding.remove("customParamKey");
          binding.put("staticValue", text);
          if (!targetKey.isBlank()) {
            runParams.put(targetKey, text);
          }
        } else if (binding.get("staticValue") != null && !targetKey.isBlank()) {
          runParams.put(targetKey, String.valueOf(binding.get("staticValue")));
        } else if (!targetKey.isBlank()) {
          String customKey = Values.trim(binding.get("customParamKey"), "");
          if (!customKey.isBlank() && runParams.containsKey(customKey)) {
            runParams.put(targetKey, runParams.get(customKey));
          }
        }
        bindings.add(binding);
      }
      Map<String, Object> config = new LinkedHashMap<>();
      config.put("id", "orch-fetch");
      config.put("targetType", sourceType);
      config.put("targetId", targetId);
      config.put("targetVersion", Values.integerOrNull(fetchConfig.get("targetVersion")));
      if (fetchConfig.get("targetSnapshot") instanceof Map<?, ?> frozenTarget) {
        config.put("targetSnapshot", Jsons.map(frozenTarget));
      }
      config.put("paramBindings", bindings);
      config.put("orchestration", Map.of("nodes", List.of()));
      // fetch 节点对 mock/api-client 目标可追加请求头与请求体：值支持 {{上游字段}}/{{$param.入参}}/{{$source.变量}} 模板，
      // 渲染后以 extraHeaders/extraBodyFields 并入外呼请求（db-api 走 SQL 变量，无 HTTP 头/体概念）
      if ("mock".equals(sourceType) || "api-client".equals(sourceType)) {
        List<Map<String, Object>> extraHeaders = new ArrayList<>();
        for (Object item : Values.list(fetchConfig.get("headers"))) {
          Map<String, Object> header = Jsons.map(item);
          String key = Values.trim(header.get("key"), "");
          if (key.isBlank()) continue;
          extraHeaders.add(Map.of("key", key, "value",
              OrchestrationEngine.renderTemplate(Values.str(header.get("value"), ""), currentData, context)));
        }
        config.put("extraHeaders", extraHeaders);
        String bodyTemplate = Values.trim(fetchConfig.get("body"), "");
        if (!bodyTemplate.isBlank()) {
          Object parsedExtraBody = JsonBodies.parseOrNull(
              OrchestrationEngine.renderTemplate(bodyTemplate, currentData, context));
          if (parsedExtraBody instanceof Map<?, ?>) {
            List<Map<String, Object>> extraBodyFields = new ArrayList<>();
            for (JsonBodies.Field field : JsonBodies.flatten(parsedExtraBody)) {
              extraBodyFields.add(Map.of("path", field.path(), "type", field.type(), "value", field.value()));
            }
            config.put("extraBodyFields", extraBodyFields);
          }
        }
      }
      Map<String, Object> execution = executeRuntime(config, runParams, trace, span.getSeq());
      status = Values.integer(execution.get("status"), 200);
      data = execution.get("data");
    }
    // 与转发级缓存策略一致：只缓存 2xx 成功结果
    if (cacheOwner != null && status >= 200 && status < 300) {
      redisCacheService.write(cacheOwner, withKeyRule(cacheConfig, resolvedKeyRule), Map.of(), data);
    }
    return data;
  }

  private Map<String, Object> withKeyRule(Map<String, Object> cacheConfig, String resolvedKeyRule) {
    Map<String, Object> config = new LinkedHashMap<>(cacheConfig);
    config.put("keyRule", resolvedKeyRule);
    return config;
  }

  /** fetch 节点缓存可配置独立 Redis 实例；按节点缓存实例逐个清理 <ownerId>:* 前缀（含 <ownerId>:<nodeId>:*）。正式接口版本切换复用此逻辑 */
  public void evictFetchCaches(String ownerId, String orchestrationJson) {
    Map<String, Object> orchestration = Jsons.map(Jsons.parse(orchestrationJson == null ? "{}" : orchestrationJson));
    java.util.Set<String> instanceIds = new java.util.LinkedHashSet<>();
    for (Object item : Values.list(orchestration.get("nodes"))) {
      Map<String, Object> node = Jsons.map(item);
      if (!"fetch".equals(node.get("type"))) {
        continue;
      }
      Map<String, Object> cache = RedisConfigs.sanitize(Jsons.map(node.get("config")).get("cache"));
      if (Boolean.TRUE.equals(cache.get("enabled")) && !Values.blank(cache.get("instanceId"))) {
        instanceIds.add(String.valueOf(cache.get("instanceId")));
      }
    }
    for (String instanceId : instanceIds) {
      redisCacheService.evict(ownerId, Map.of("enabled", true, "instanceId", instanceId));
    }
  }

  private record FetchHttpResult(int status, Object data) {}

  private FetchHttpResult fetchHttp(Map<String, Object> fetchConfig, Object currentData, Map<String, Object> context) {
    String method = Values.upper(fetchConfig.get("method"), "GET");
    String url = OrchestrationEngine.renderTemplate(Values.str(fetchConfig.get("url"), ""), currentData, context).trim();
    if (url.isBlank()) {
      throw ApiException.badRequest("转发节点未填写请求地址");
    }
    Map<String, String> headers = new LinkedHashMap<>();
    for (Object item : Values.list(fetchConfig.get("headers"))) {
      Map<String, Object> header = Jsons.map(item);
      String key = Values.trim(header.get("key"), "");
      if (key.isBlank()) {
        continue;
      }
      headers.put(key, OrchestrationEngine.renderTemplate(Values.str(header.get("value"), ""), currentData, context));
    }
    String bodyTemplate = Values.str(fetchConfig.get("body"), "");
    String bodyPayload = null;
    if (!bodyTemplate.isBlank() && !List.of("GET", "HEAD").contains(method)) {
      bodyPayload = OrchestrationEngine.renderTemplate(bodyTemplate, currentData, context);
      boolean hasContentType = headers.keySet().stream().anyMatch(key -> key.equalsIgnoreCase("Content-Type"));
      if (!hasContentType) {
        headers.put("Content-Type", "application/json");
      }
    }
    // fetch 节点指向本平台运行时端点时同样带内部令牌，不需要 api-forge-key
    HttpResponse<byte[]> response = outboundHttpClient.sendTrial(method, url, headers, bodyPayload);
    String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
    String contentType = response.headers().firstValue("content-type").orElse("");
    String trimmed = text.stripLeading();
    boolean jsonLike = contentType.contains("application/json")
        || (contentType.isBlank() && (trimmed.startsWith("{") || trimmed.startsWith("[")));
    if (!jsonLike || text.isBlank()) {
      return new FetchHttpResult(response.statusCode(), text);
    }
    return new FetchHttpResult(response.statusCode(), Jsons.parse(text));
  }

  private String stringify(Object value) {
    if (value == null) return null;
    if (value instanceof String text) return text;
    if (value instanceof Number || value instanceof Boolean) return String.valueOf(value);
    return Jsons.write(value);
  }

  public ForwardRecord require(String id) {
    ForwardRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("API Forward not found");
    }
    return record;
  }

  public Map<String, Object> toEntity(ForwardRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("apiGroup", record.getApiGroup() == null ? "未分组" : record.getApiGroup());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("method", record.getMethod());
    map.put("path", record.getPath());
    map.put("customParams", JsonColumns.list(record.getCustomParams()));
    map.put("targetType", record.getTargetType());
    map.put("targetId", record.getTargetId());
    map.put("targetVersion", record.getTargetVersion());
    map.put("paramBindings", JsonColumns.list(record.getParamBindings()));
    map.put("orchestration", JsonColumns.object(record.getOrchestration()));
    map.put("redisConfig", JsonColumns.object(record.getRedisConfig()));
    map.put("currentOrchestrationVersion", record.getCurrentOrchestrationVersion() == null ? 0 : record.getCurrentOrchestrationVersion());
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private Map<String, Object> toSummary(ForwardRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("method", record.getMethod());
    map.put("path", record.getPath());
    map.put("apiGroup", record.getApiGroup());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  /** 来源编排不保存上架时塞进 fetch 节点的 targetSnapshot，否则还原后会一直执行旧快照。 */
  static Object stripPublishSnapshots(Object orchestration) {
    if (!(orchestration instanceof Map<?, ?>)) {
      return Map.of("nodes", List.of());
    }
    Map<String, Object> copy = new LinkedHashMap<>(Jsons.map(orchestration));
    List<Object> nodes = new ArrayList<>();
    for (Object item : Values.list(copy.get("nodes"))) {
      Map<String, Object> node = new LinkedHashMap<>(Jsons.map(item));
      if (node.get("config") instanceof Map<?, ?>) {
        Map<String, Object> config = new LinkedHashMap<>(Jsons.map(node.get("config")));
        config.remove("targetSnapshot");
        node.put("config", config);
      }
      nodes.add(node);
    }
    copy.put("nodes", nodes);
    return copy;
  }

  private Map<String, Object> sanitize(Map<String, Object> input) {
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("name", Values.trim(input.get("name"), ""));
    data.put("apiGroup", Values.trim(input.get("apiGroup"), "未分组"));
    data.put("description", Values.trim(input.get("description"), ""));
    data.put("method", Values.upper(input.get("method"), "GET"));
    data.put("path", normalizeRoutePath(Values.trim(input.get("path"), "")));
    data.put("customParams", Values.list(input.get("customParams")));
    data.put("targetType", Values.trim(input.get("targetType"), ""));
    data.put("targetId", Values.trim(input.get("targetId"), ""));
    data.put("targetVersion", Values.integerOrNull(input.get("targetVersion")));
    data.put("paramBindings", Values.list(input.get("paramBindings")));
    data.put("orchestration", stripPublishSnapshots(input.get("orchestration")));
    data.put("redisConfig", RedisConfigs.sanitize(input.get("redisConfig")));
    return data;
  }

  private void validateOrThrow(Map<String, Object> data) {
    if (Values.blank(data.get("name")) || Values.blank(data.get("path")) || Values.blank(data.get("method"))
        || Values.blank(data.get("targetType")) || Values.blank(data.get("targetId"))) {
      throw ApiException.badRequest("Missing required fields");
    }
    // 固定目标版本时校验版本存在，避免保存了运行时必然失败的引用
    if (data.get("targetVersion") != null) {
      if ("api-client".equals(data.get("targetType"))) {
        apiClientService.resolveRecord(String.valueOf(data.get("targetId")), (Integer) data.get("targetVersion"));
      } else if ("db-api".equals(data.get("targetType"))) {
        dbApiService.resolveConfig(String.valueOf(data.get("targetId")), (Integer) data.get("targetVersion"));
      }
    }
    // 流式接口暂不支持接入编排：主目标与转发节点目标均不允许流式 Mock
    if ("mock".equals(data.get("targetType"))) {
      MockRecord target = mockService.getRecord(String.valueOf(data.get("targetId")));
      if (isStreamingMock(target)) {
        throw ApiException.badRequest(streamingBlockedMessage(target.getName()));
      }
    }
    Map<String, Object> redisConfig = Jsons.map(data.get("redisConfig"));
    String redisError = RedisConfigs.validate(redisConfig);
    if (redisError != null) throw ApiException.badRequest(redisError);
    if (Boolean.TRUE.equals(redisConfig.get("enabled"))) {
      DatabaseInstanceRecord redis = databaseInstanceService.getDecrypted(String.valueOf(redisConfig.get("instanceId")));
      if (!"redis".equals(redis.getType())) {
        throw ApiException.badRequest("请选择有效的 Redis 数据源");
      }
    }
    long fetchNodeCount = Values.list(Jsons.map(data.get("orchestration")).get("nodes")).stream()
        .filter(item -> "fetch".equals(Jsons.map(item).get("type")))
        .count();
    if (fetchNodeCount > OrchestrationEngine.MAX_FETCH_NODES) {
      throw ApiException.badRequest("数据源转发节点最多支持 " + OrchestrationEngine.MAX_FETCH_NODES + " 个");
    }
    for (Object item : Values.list(Jsons.map(data.get("orchestration")).get("nodes"))) {
      Map<String, Object> node = Jsons.map(item);
      if (!"fetch".equals(node.get("type"))) {
        continue;
      }
      Map<String, Object> fetchConfig = Jsons.map(node.get("config"));
      if ("mock".equals(Values.trim(fetchConfig.get("sourceType"), ""))) {
        MockRecord fetchMock = mockService.getRecord(Values.trim(fetchConfig.get("targetId"), ""));
        if (isStreamingMock(fetchMock)) {
          throw ApiException.badRequest(streamingBlockedMessage(fetchMock.getName()));
        }
      }
      Map<String, Object> fetchCache = RedisConfigs.sanitize(fetchConfig.get("cache"));
      if (!Boolean.TRUE.equals(fetchCache.get("enabled"))) {
        continue;
      }
      String fetchCacheError = RedisConfigs.validate(fetchCache);
      if (fetchCacheError != null) {
        throw ApiException.badRequest("转发节点结果缓存：" + fetchCacheError);
      }
      DatabaseInstanceRecord fetchRedis = databaseInstanceService.getDecrypted(String.valueOf(fetchCache.get("instanceId")));
      if (!"redis".equals(fetchRedis.getType())) {
        throw ApiException.badRequest("转发节点结果缓存需选择有效的 Redis 数据源");
      }
    }
  }

  /** 流式 Mock（isStream=1）暂不允许接入编排，与 Mock 列表「流式」徽标同口径 */
  private static boolean isStreamingMock(MockRecord mock) {
    return mock != null && mock.getIsStream() != null && mock.getIsStream() == 1;
  }

  private static String streamingBlockedMessage(String mockName) {
    return "流式接口暂不支持接入 API 编排（" + (mockName == null || mockName.isBlank() ? "流式 Mock" : mockName) + "）";
  }

  private void apply(ForwardRecord record, Map<String, Object> data) {
    record.setName(String.valueOf(data.get("name")));
    record.setApiGroup(String.valueOf(data.get("apiGroup")));
    record.setDescription(String.valueOf(data.get("description")));
    record.setMethod(String.valueOf(data.get("method")));
    record.setPath(String.valueOf(data.get("path")));
    record.setCustomParams(JsonColumns.writeList(data.get("customParams")));
    record.setTargetType(String.valueOf(data.get("targetType")));
    record.setTargetId(String.valueOf(data.get("targetId")));
    record.setTargetVersion((Integer) data.get("targetVersion"));
    record.setParamBindings(JsonColumns.writeList(data.get("paramBindings")));
    record.setOrchestration(JsonColumns.writeObject(data.get("orchestration")));
    record.setRedisConfig(JsonColumns.writeObject(data.get("redisConfig")));
  }

  /** 接口路径全局唯一：同一路径不允许存在多条转发配置（排除自身）。比较时去掉 /api-forward、/forward 前缀。 */
  private void ensurePathAvailable(String path, String excludeId) {
    String normalized = normalizeRoutePath(path);
    for (ForwardRecord item : mapper.findAll()) {
      if (excludeId != null && excludeId.equals(item.getId())) {
        continue;
      }
      if (normalizeRoutePath(item.getPath()).equals(normalized)) {
        throw ApiException.badRequest("接口路径 /api-forward" + normalized + " 已存在（" + item.getName() + "），请修改后重试");
      }
    }
  }

  /**
   * 配置只存 /api-forward 后面的后缀。历史数据可能把 /api-forward 或 /forward 写进 path，保存和匹配前都剥掉。
   */
  public static String normalizeRoutePath(String raw) {
    String path = raw == null ? "" : raw.trim();
    if (path.equals("/api-forward") || path.startsWith("/api-forward/")) {
      path = path.substring("/api-forward".length());
    } else if (path.equals("/forward") || path.startsWith("/forward/")) {
      path = path.substring("/forward".length());
    }
    return path;
  }
}
