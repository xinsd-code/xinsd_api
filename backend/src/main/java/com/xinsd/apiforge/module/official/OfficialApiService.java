package com.xinsd.apiforge.module.official;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.RouteCache;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.integration.PathMatcher;
import com.xinsd.apiforge.integration.RedisCacheService;
import com.xinsd.apiforge.integration.RedisConfigs;
import com.xinsd.apiforge.integration.RuntimeRequest;
import com.xinsd.apiforge.security.ApiForgeKeyFilter;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import com.xinsd.apiforge.integration.ServletSupport;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.project.ProjectAppApiMapper;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.mock.MockRuntime;
import com.xinsd.apiforge.module.mock.MockService;
import com.xinsd.apiforge.security.CryptoService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 正式接口：把 mock / db-api / 转发上架为对外稳定契约。
 * 核心语义：上架时把源接口完整配置快照进版本表，运行时按「当前生效版本」的快照执行，
 * 源接口后续修改不影响已上架接口；回退 = 切换生效版本指针。
 */
@Service
public class OfficialApiService {
  private static final Logger LOG = LoggerFactory.getLogger(OfficialApiService.class);
  private static final List<String> SOURCE_TYPES = List.of("mock", "db-api", "forward", "api-client");
  /** 有版本概念的来源：上架前必须已有已发布版本，上架时冻结所选/最新已发布版本 */
  private static final List<String> VERSIONED_SOURCE_TYPES = List.of("db-api", "forward", "api-client");
  private static final List<String> RUNTIME_PREFIXES = List.of("/open", "/mock", "/api-forward", "/db-api", "/forward", "/db");

  private final OfficialApiMapper mapper;
  private final OfficialApiVersionMapper versionMapper;
  /** /open 运行时按此匹配，上架/回退/启停后失效 */
  private final RouteCache<OfficialApiRecord> routeCache;
  private final MockService mockService;
  private final DbApiService dbApiService;
  private final ForwardService forwardService;
  private final com.xinsd.apiforge.module.apiclient.ApiClientService apiClientService;
  private final GroupService groupService;
  private final MockRuntime mockRuntime;
  private final RedisCacheService redisCacheService;
  private final OfficialCallLogStore callLogStore;
  private final OfficialCallMetrics callMetrics;
  private final AiModelService aiModelService;
  private final LlmClient llmClient;
  private final PromptLoader promptLoader;
  private final CryptoService cryptoService;
  private final ProjectAppApiMapper projectAppApiMapper;
  private final DatabaseInstanceService databaseInstanceService;
  private final com.xinsd.apiforge.module.webhook.WebhookService webhookService;
  /** 缓存回源并发收敛的分段锁：同 cache key 的并发 miss 只放行一个真实执行（防击穿） */
  private final Object[] cacheLocks;

  public OfficialApiService(
      OfficialApiMapper mapper,
      OfficialApiVersionMapper versionMapper,
      MockService mockService,
      DbApiService dbApiService,
      ForwardService forwardService,
      com.xinsd.apiforge.module.apiclient.ApiClientService apiClientService,
      GroupService groupService,
      MockRuntime mockRuntime,
      RedisCacheService redisCacheService,
      OfficialCallLogStore callLogStore,
      OfficialCallMetrics callMetrics,
      AiModelService aiModelService,
      LlmClient llmClient,
      PromptLoader promptLoader,
      CryptoService cryptoService,
      ProjectAppApiMapper projectAppApiMapper,
      DatabaseInstanceService databaseInstanceService,
      com.xinsd.apiforge.module.webhook.WebhookService webhookService
  ) {
    this.mapper = mapper;
    this.versionMapper = versionMapper;
    this.routeCache = new RouteCache<>(mapper::findAll);
    this.mockService = mockService;
    this.dbApiService = dbApiService;
    this.forwardService = forwardService;
    this.apiClientService = apiClientService;
    this.groupService = groupService;
    this.mockRuntime = mockRuntime;
    this.redisCacheService = redisCacheService;
    this.callLogStore = callLogStore;
    this.callMetrics = callMetrics;
    this.aiModelService = aiModelService;
    this.llmClient = llmClient;
    this.promptLoader = promptLoader;
    this.cryptoService = cryptoService;
    this.webhookService = webhookService;
    this.cacheLocks = java.util.stream.IntStream.range(0, 64).mapToObj(ignored -> new Object()).toArray();
    this.projectAppApiMapper = projectAppApiMapper;
    this.databaseInstanceService = databaseInstanceService;
  }

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (OfficialApiRecord record : routeCache.get()) {
      result.add(toSummary(record));
    }
    return result;
  }

  public Map<String, Object> get(String id) {
    return toSummary(require(id));
  }

  /** 详情页：概要 + 生效版本的来源接口配置快照 + 自持 Redis 结果缓存配置 */
  public Map<String, Object> detail(String id) {
    OfficialApiRecord record = require(id);
    Map<String, Object> result = new LinkedHashMap<>(toSummary(record));
    OfficialApiVersionRecord active = versionMapper.findByVersion(record.getId(), record.getCurrentVersion());
    result.put("sourceConfig", active == null ? Map.of() : JsonColumns.object(active.getConfig()));
    result.put("sourceConfigVersion", active == null ? null : active.getVersion());
    result.put("sourceConfigComment", active == null ? "" : Values.str(active.getComment(), ""));
    result.put("redisConfig", JsonColumns.object(record.getRedisConfig()));
    return result;
  }

  /** 配置正式接口自持的 Redis 结果缓存（全部来源可用；流式响应跳过缓存）。body 传 null 视为关闭。 */
  public Map<String, Object> updateCacheConfig(String id, Map<String, Object> body) {
    OfficialApiRecord record = require(id);
    // GAP-24：流式接口禁用结果缓存（与前端/运行时口径对齐），API 直调不再可绕过
    if (body != null) {
      Object rc = body.containsKey("redisConfig") ? body.get("redisConfig") : body;
      if (rc instanceof Map<?, ?> cfg && Boolean.TRUE.equals(cfg.get("enabled")) && streaming(record)) {
        throw ApiException.badRequest("流式接口不支持结果缓存，请勿开启。");
      }
    }
    Object input = body == null ? null : (body.containsKey("redisConfig") ? body.get("redisConfig") : body);
    Map<String, Object> redisConfig = RedisConfigs.sanitize(input);
    String redisError = RedisConfigs.validate(redisConfig);
    if (redisError != null) {
      throw ApiException.badRequest(redisError);
    }
    if (Boolean.TRUE.equals(redisConfig.get("enabled"))) {
      DatabaseInstanceRecord redis = databaseInstanceService.getDecrypted(String.valueOf(redisConfig.get("instanceId")));
      if (!"redis".equals(redis.getType())) {
        throw ApiException.badRequest("请选择有效的 Redis 数据源");
      }
    }
    // 换实例/换 Key 规则后旧 Key 名下的缓存一并清理，避免命中陈旧数据
    try {
      redisCacheService.evict(id, JsonColumns.object(record.getRedisConfig()));
    } catch (Exception e) {
      LOG.warn("正式接口 {} 旧结果缓存清理失败: {}", id, e.getMessage());
    }
    mapper.updateRedisConfig(id, JsonColumns.writeObject(redisConfig), Ids.nowIso());
    routeCache.evict();
    Map<String, Object> result = new LinkedHashMap<>(toSummary(require(id)));
    result.put("redisConfig", redisConfig);
    return result;
  }

  /**
   * 上架 / 上架新版本：把源接口配置快照为新版本。
   * sourceVersion 非空时冻结源接口的该版本（db-api/forward/api-client 有版本概念），否则冻结最新已发布版本；
   * 有版本概念的来源从未发布过版本时不允许上架。mock 无版本概念，始终冻结实时配置。
   * 首次上架确定对外路径（默认取源路径，去掉运行时前缀）；再次上架只刷新行为快照与名称，对外路径保持稳定。
   */
  public Map<String, Object> publish(String sourceType, String sourceId, Integer sourceVersion, String comment) {
    String type = Values.trim(sourceType, "");
    if (!SOURCE_TYPES.contains(type)) {
      throw ApiException.badRequest("不支持的来源类型");
    }
    if (Values.blank(sourceId)) {
      throw ApiException.badRequest("请选择要上架的接口");
    }
    // 发布说明强制：调用方需要能感知每次上架的变更内容（前端同步必填）
    String publishNote = Values.trim(comment, "");
    if (publishNote.isEmpty()) {
      throw ApiException.badRequest("请填写发布说明，说明本次上架的变更内容");
    }
    // 从未发布过版本的接口不允许上架：避免把一份会随编辑漂移的实时配置冻结成对外契约
    if (VERSIONED_SOURCE_TYPES.contains(type) && latestPublishedVersion(type, sourceId) <= 0) {
      String label = switch (type) {
        case "db-api" -> "DB API";
        case "forward" -> "API 编排";
        default -> "API 接入";
      };
      throw ApiException.badRequest("该" + label + "尚未发布任何版本，无法上架；请先在「" + label + "」模块发布版本");
    }
    Map<String, Object> snapshot = loadSnapshot(type, sourceId, sourceVersion);
    OfficialApiRecord existing = findBySource(type, sourceId);
    String now = Ids.nowIso();
    if (existing == null) {
      String path = normalizePath(Values.str(snapshot.get("path"), ""));
      String method = Values.upper(snapshot.get("method"), "GET");
      ensurePathAvailable(path, method, null);
      OfficialApiRecord record = new OfficialApiRecord();
      record.setId(Ids.nanoid());
      record.setName(Values.trim(snapshot.get("name"), "未命名接口"));
      record.setMethod(method);
      record.setPath(path);
      record.setSourceType(type);
      record.setSourceId(sourceId);
      record.setSourceName(Values.trim(snapshot.get("name"), ""));
      record.setDescription(Values.str(snapshot.get("description"), ""));
      record.setApiGroup(Values.trim(snapshot.get("apiGroup"), "未分组"));
      record.setCurrentVersion(0);
      record.setEnabled(1);
      record.setCreatedAt(now);
      record.setUpdatedAt(now);
      mapper.insert(record);
      saveVersion(record.getId(), Jsons.write(snapshot), publishNote);
      record.setCurrentVersion(latestVersion(record.getId()));
      record.setUpdatedAt(Ids.nowIso());
      mapper.update(record);
      routeCache.evict();
      return toSummary(require(record.getId()));
    }
    OfficialApiRecord record = existing;
    Map<String, Object> oldSnapshot = activeSnapshot(record);
    // 再次上架会跟随源接口更新 method，需重新校验 (method, path) 占用，避免运行时匹配歧义
    String newMethod = Values.upper(snapshot.get("method"), record.getMethod());
    if (!newMethod.equalsIgnoreCase(record.getMethod())) {
      ensurePathAvailable(normalizePath(record.getPath()), newMethod, record.getId());
    }
    boolean saved = saveVersion(record.getId(), Jsons.write(snapshot), publishNote);
    record.setName(Values.trim(snapshot.get("name"), record.getName()));
    record.setMethod(newMethod);
    record.setSourceName(Values.trim(snapshot.get("name"), record.getSourceName()));
    record.setDescription(Values.str(snapshot.get("description"), record.getDescription() == null ? "" : record.getDescription()));
    // 分组跟随源接口（与名称/描述一致），源接口换组后再次上架即同步
    record.setApiGroup(Values.trim(snapshot.get("apiGroup"), record.getApiGroup() == null ? "未分组" : record.getApiGroup()));
    // 生效版本一律对齐最新版本：既推进正常上架，也自愈「版本已写、currentVersion 未推进」的半失败状态
    int latest = latestVersion(record.getId());
    boolean versionChanged = saved || latest != (record.getCurrentVersion() == null ? 0 : record.getCurrentVersion());
    record.setCurrentVersion(latest);
    if (versionChanged) {
      evictSnapshotCache(record.getId(), oldSnapshot);
      evictSnapshotCache(record.getId(), snapshot);
    }
    record.setUpdatedAt(now);
    mapper.update(record);
    routeCache.evict();
    return toSummary(require(record.getId()));
  }

  public List<Map<String, Object>> versions(String id) {
    OfficialApiRecord record = require(id);
    List<Map<String, Object>> result = new ArrayList<>();
    for (OfficialApiVersionRecord version : versionMapper.listByApi(id)) {
      Map<String, Object> item = new LinkedHashMap<>();
      item.put("id", version.getId());
      item.put("version", version.getVersion());
      item.put("comment", version.getComment() == null ? "" : version.getComment());
      item.put("createdAt", version.getCreatedAt());
      item.put("active", version.getVersion() != null && version.getVersion().equals(record.getCurrentVersion()));
      result.add(item);
    }
    return result;
  }

  public Map<String, Object> version(String id, Long versionId) {
    OfficialApiRecord record = require(id);
    OfficialApiVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    return toVersionResponse(record, version);
  }

  /** 快照中不属于来源接口本身、还原/备份时需要剔除的冻结键 */
  private static final List<String> SNAPSHOT_EXTRA_KEYS = List.of("groupVarsSnapshot", "targetSnapshot", "sourceVersionResolved", "id", "createdAt", "updatedAt");

  /** 正式快照转回来源配置：去掉顶层冻结字段，并去掉 fetch 节点里的 targetSnapshot。 */
  static Map<String, Object> sourceConfigFromSnapshot(Map<String, Object> snapshot, String sourceId) {
    Map<String, Object> copy = new LinkedHashMap<>(snapshot);
    SNAPSHOT_EXTRA_KEYS.forEach(copy::remove);
    if (copy.containsKey("orchestration")) {
      copy.put("orchestration", stripFetchSnapshots(copy.get("orchestration")));
    }
    copy.putIfAbsent("id", sourceId);
    return copy;
  }

  private Map<String, Object> versionSnapshot(OfficialApiRecord record, Long versionId) {
    OfficialApiVersionRecord version = versionMapper.findById(record.getId(), versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> snapshot = sourceConfigFromSnapshot(JsonColumns.object(version.getConfig()), record.getSourceId());
    return snapshot;
  }

  /**
   * 用历史版本快照还原来源接口：覆盖源 mock/db-api/forward 的当前配置。
   * 生效版本与对外行为不变（快照本就来自该版本），变的是来源接口可继续编辑的配置。
   */
  public Map<String, Object> restoreSourceFromVersion(String id, Long versionId) {
    OfficialApiRecord record = require(id);
    Map<String, Object> snapshot = versionSnapshot(record, versionId);
    Object restored = switch (record.getSourceType() == null ? "" : record.getSourceType()) {
      case "mock" -> mockService.update(record.getSourceId(),
          Jsons.read(Jsons.write(snapshot), com.xinsd.apiforge.module.mock.dto.MockRequest.class));
      case "db-api" -> dbApiService.update(record.getSourceId(), snapshot);
      case "forward" -> forwardService.update(record.getSourceId(), snapshot);
      // 快照含 id 等非 DTO 字段，走 Map 版还原绕开 Jackson 未知属性限制
      case "api-client" -> apiClientService.restoreFromSnapshot(record.getSourceId(), snapshot);
      default -> throw ApiException.badRequest("不支持的来源类型");
    };
    return Map.of("success", true, "restored", String.valueOf(restored != null));
  }

  /**
   * 用历史版本快照新建来源接口备份：不覆盖原接口，创建一个新副本。
   * 名称与路径追加版本标记避免冲突（各模块路径唯一）。
   */
  public Map<String, Object> cloneSourceFromVersion(String id, Long versionId) {
    OfficialApiRecord record = require(id);
    OfficialApiVersionRecord version = versionMapper.findById(record.getId(), versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> snapshot = versionSnapshot(record, versionId);
    String suffix = "-v" + version.getVersion() + "bak" + Ids.nanoid().substring(0, 4).toLowerCase();
    snapshot.put("name", Values.trim(snapshot.get("name"), record.getName()) + "（v" + version.getVersion() + " 备份）");
    if (snapshot.containsKey("path")) {
      snapshot.put("path", Values.trim(snapshot.get("path"), "") + "-" + suffix);
    }
    snapshot.remove("id");
    String newId = switch (record.getSourceType() == null ? "" : record.getSourceType()) {
      case "mock" -> mockService.create(
          Jsons.read(Jsons.write(snapshot), com.xinsd.apiforge.module.mock.dto.MockRequest.class)).id();
      case "db-api" -> extractCreatedId(dbApiService.create(snapshot).getBody());
      case "forward" -> extractCreatedId(forwardService.create(snapshot).getBody());
      case "api-client" -> apiClientService.create(
          Jsons.read(Jsons.write(snapshot), com.xinsd.apiforge.module.apiclient.dto.ApiClientRequest.class)).id();
      default -> throw ApiException.badRequest("不支持的来源类型");
    };
    return Map.of("success", true, "newId", newId, "newName", String.valueOf(snapshot.get("name")));
  }

  private String extractCreatedId(Object body) {
    if (body instanceof Map<?, ?> map && map.get("id") != null) {
      return String.valueOf(map.get("id"));
    }
    return "";
  }

  /** 删除历史版本：生效版本不可删（删除后对外无可用配置）；非生效版本删除不影响运行 */
  public Map<String, Object> deleteVersion(String id, Long versionId) {
    OfficialApiRecord record = require(id);
    OfficialApiVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    if (version.getVersion() != null && version.getVersion().equals(record.getCurrentVersion())) {
      throw ApiException.badRequest("生效版本不能删除；请先回退到其他版本再删除");
    }
    versionMapper.deleteById(id, versionId);
    return Map.of("success", true);
  }

  /** 回退 = 把生效版本指针切回历史版本；历史版本本身不变，之后仍可切回新版本 */
  public Map<String, Object> rollback(String id, Long versionId) {
    OfficialApiRecord record = require(id);
    OfficialApiVersionRecord target = versionMapper.findById(id, versionId);
    if (target == null) {
      throw ApiException.notFound("版本不存在");
    }
    if (target.getVersion() != null && target.getVersion().equals(record.getCurrentVersion())) {
      throw ApiException.badRequest("该版本已是生效版本");
    }
    Map<String, Object> oldSnapshot = activeSnapshot(record);
    Map<String, Object> config = JsonColumns.object(target.getConfig());
    String method = Values.upper(config.get("method"), record.getMethod());
    if (!method.equalsIgnoreCase(record.getMethod() == null ? "" : record.getMethod())) {
      ensurePathAvailable(normalizePath(record.getPath()), method, record.getId());
    }
    record.setMethod(method);
    record.setCurrentVersion(target.getVersion());
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    routeCache.evict();
    evictSnapshotCache(id, oldSnapshot);
    evictSnapshotCache(id, JsonColumns.object(target.getConfig()));
    return toSummary(require(id));
  }

  public Map<String, Object> toggle(String id) {
    OfficialApiRecord record = require(id);
    record.setEnabled(record.getEnabled() != null && record.getEnabled() == 1 ? 0 : 1);
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    routeCache.evict();
    return toSummary(require(id));
  }

  public void delete(String id) {
    OfficialApiRecord record = require(id);
    evictSnapshotCache(id, activeSnapshot(record));
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("正式接口不存在");
    }
    versionMapper.deleteByApi(id);
    projectAppApiMapper.deleteByOfficialApi(id);
    routeCache.evict();
  }

  public OfficialApiRecord requireRecord(String id) {
    return require(id);
  }

  /** 生效快照里的 isStream。只有 Mock 来源会带这个字段。 */
  public boolean streaming(OfficialApiRecord record) {
    int version = record.getCurrentVersion() == null ? 0 : record.getCurrentVersion();
    OfficialApiVersionRecord active = versionMapper.findByVersion(record.getId(), version);
    if (active == null) {
      return false;
    }
    return Values.bool(JsonColumns.object(active.getConfig()).get("isStream"), false);
  }

  public String externalPath(OfficialApiRecord record) {
    return "/open" + normalizePath(record.getPath());
  }

  /** /open 之后的运行时路径（不带前缀），临时密钥签发记录与网关校验同口径 */
  public String runtimePath(OfficialApiRecord record) {
    return normalizePath(record.getPath());
  }

  // ---------- /open 运行时 ----------

  public ResponseEntity<?> runtime(RuntimeRequest request) {
    long start = System.currentTimeMillis();
    OfficialTrace trace = OfficialTrace.start();
    String requestPath = request.path();
    Match match = find(request.method(), requestPath);
    if (match == null) {
      OfficialTrace.Span route = trace.open("route", "路由匹配", Map.of("method", request.method(), "path", requestPath));
      route.setError("未匹配到正式接口");
      route.close();
      logCall(null, null, request, requestPath, 404, start, null, "未匹配到正式接口", false, trace);
      Map<String, Object> error = new LinkedHashMap<>();
      error.put("error", "No matching official API found");
      error.put("path", requestPath);
      error.put("method", request.method());
      return ResponseEntity.status(404).body(error);
    }
    OfficialApiRecord record = match.record();
    OfficialTrace.Span root = trace.open("open-api", request.method() + " " + record.getName(),
        Map.of("officialApiId", record.getId(), "version", record.getCurrentVersion() == null ? 0 : record.getCurrentVersion()));
    if (record.getEnabled() == null || record.getEnabled() != 1) {
      root.setError("正式接口已下架");
      root.close();
      logCall(record, null, request, requestPath, 404, start, null, "正式接口已下架", true, trace);
      return ResponseEntity.status(404).body(Map.of("error", "正式接口已下架", "path", requestPath));
    }
    OfficialApiVersionRecord active = versionMapper.findByVersion(record.getId(), record.getCurrentVersion());
    if (active == null) {
      root.setError("正式接口暂无生效版本");
      root.close();
      logCall(record, null, request, requestPath, 404, start, null, "正式接口暂无生效版本", true, trace);
      return ResponseEntity.status(404).body(Map.of("error", "正式接口暂无生效版本", "path", requestPath));
    }
    Map<String, Object> snapshot = JsonColumns.object(active.getConfig());
    try {
      ResponseEntity<?> response = cachedDispatch(record, snapshot, match.pathParams(), request, trace);
      int status = response.getStatusCode().value();
      String error = status >= 400 ? "调用返回 " + status : null;
      if (error != null) {
        root.setError(error);
      }
      root.close();
      logCall(record, active, request, requestPath, status, start, response.getBody(), error, true, trace);
      notifyCallFailed(record, request, status, error);
      return response;
    } catch (RuntimeException e) {
      // 与 GlobalExceptionHandler 的映射保持一致：ApiException 带状态码，IllegalArgumentException 按 400，其余 500
      int status = e instanceof ApiException apiException ? apiException.getStatus()
          : e instanceof IllegalArgumentException ? 400 : 500;
      String message = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
      root.setError(message);
      root.close();
      logCall(record, active, request, requestPath, status, start, null, message, true, trace);
      notifyCallFailed(record, request, status, message);
      throw e;
    }
  }

  /** 5xx 失败推 official.call.failed 事件（WebhookService 内部节流，不影响响应） */
  private void notifyCallFailed(OfficialApiRecord record, RuntimeRequest request, int status, String message) {
    if (status < 500) {
      return;
    }
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("officialApiId", record.getId());
    payload.put("name", record.getName());
    payload.put("method", request.method());
    payload.put("path", request.path());
    payload.put("status", status);
    payload.put("message", message == null ? "" : message);
    payload.put("failedAt", Ids.nowIso());
    webhookService.dispatch(com.xinsd.apiforge.module.webhook.WebhookService.EVENT_OFFICIAL_CALL_FAILED, payload);
  }

  /**
   * 正式接口自持 Redis 结果缓存：全部来源统一包一层，Key 按入参生成（keyRule 模板 + 入参指纹）、TTL 整体配置。
   * 流式响应跳过缓存；仅缓存 2xx，命中时还原状态码与响应体。
   * miss 后按 cache key 收敛并发（分段锁）：只放行一个真实执行，其余等首个写回后命中，防止热 key 过期瞬间全部回源。
   */
  private ResponseEntity<?> cachedDispatch(OfficialApiRecord record, Map<String, Object> snapshot,
                                           Map<String, String> pathParams, RuntimeRequest request, OfficialTrace trace) {
    Map<String, Object> redisConfig = JsonColumns.object(record.getRedisConfig());
    if (Values.bool(snapshot.get("isStream"), false) || !Boolean.TRUE.equals(redisConfig.get("enabled"))) {
      return dispatch(record, snapshot, pathParams, request, trace);
    }
    Map<String, Object> input = ServletSupport.inputMap(pathParams, request.query(), request.body());
    OfficialTrace.Span cacheSpan = OfficialTrace.openOrNull(trace, "cache", "Redis 缓存读取", Map.of());
    Map<String, Object> cacheRead;
    try {
      cacheRead = redisCacheService.read(record.getId(), redisConfig, input);
      cacheSpan.addDetail("result", Boolean.TRUE.equals(cacheRead.get("hit")) ? "hit" : "miss");
    } catch (RuntimeException e) {
      cacheSpan.setError(e.getMessage());
      throw e;
    } finally {
      cacheSpan.close();
    }
    if (Boolean.TRUE.equals(cacheRead.get("hit"))) {
      return restoreCached(String.valueOf(cacheRead.get("payload")));
    }
    String cacheKey = Values.str(cacheRead.get("key"), "");
    if (cacheKey.isEmpty()) {
      // 缓存层故障（read 已降级为 miss 且无 key）：直接回源，不做并发收敛
      return dispatchAndCache(record, snapshot, pathParams, request, trace, redisConfig, input);
    }
    synchronized (cacheLocks[Math.floorMod(cacheKey.hashCode(), cacheLocks.length)]) {
      Map<String, Object> recheck = redisCacheService.read(record.getId(), redisConfig, input);
      if (Boolean.TRUE.equals(recheck.get("hit"))) {
        return restoreCached(String.valueOf(recheck.get("payload")));
      }
      return dispatchAndCache(record, snapshot, pathParams, request, trace, redisConfig, input);
    }
  }

  /** 缓存命中还原：状态码 + Content-Type + 响应体 */
  private static ResponseEntity<?> restoreCached(String payload) {
    Map<String, Object> cached = Jsons.map(Jsons.parse(payload));
    Integer cachedStatus = Values.integerOrNull(cached.get("status"));
    ResponseEntity.BodyBuilder builder = ResponseEntity.status(cachedStatus == null ? 200 : cachedStatus);
    String contentType = Values.str(cached.get("contentType"), "");
    if (!contentType.isBlank()) {
      builder.header(org.springframework.http.HttpHeaders.CONTENT_TYPE, contentType);
    }
    return builder.body(Values.str(cached.get("body"), ""));
  }

  /** 真实执行 + 2xx 结果写回缓存 */
  private ResponseEntity<?> dispatchAndCache(OfficialApiRecord record, Map<String, Object> snapshot,
                                             Map<String, String> pathParams, RuntimeRequest request, OfficialTrace trace,
                                             Map<String, Object> redisConfig, Map<String, Object> input) {
    ResponseEntity<?> response = dispatch(record, snapshot, pathParams, request, trace);
    Object body = response.getBody();
    if (response.getStatusCode().is2xxSuccessful() && body != null
        && !(body instanceof org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody)) {
      Map<String, Object> cached = new LinkedHashMap<>();
      cached.put("status", response.getStatusCode().value());
      cached.put("contentType", Values.str(response.getHeaders().getFirst(org.springframework.http.HttpHeaders.CONTENT_TYPE), ""));
      cached.put("body", body instanceof String text ? text : Jsons.write(body));
      redisCacheService.write(record.getId(), redisConfig, input, cached);
    }
    return response;
  }

  /** 按生效版本快照分发执行 */
  private ResponseEntity<?> dispatch(OfficialApiRecord record, Map<String, Object> snapshot,
                                     Map<String, String> pathParams, RuntimeRequest request, OfficialTrace trace) {
    Object body = request.body();
    return switch (record.getSourceType() == null ? "" : record.getSourceType()) {
      case "mock" -> respondMock(snapshot, pathParams, request, trace);
      case "db-api" -> respondDbApi(snapshot, pathParams, request.query(), body, trace);
      case "forward" -> {
        Map<String, Object> config = new LinkedHashMap<>(snapshot);
        config.put("id", record.getId());
        Map<String, Object> runParams = ServletSupport.inputMap(pathParams, request.query(), body);
        // 实际请求路径供冻结 mock 渲染提取 {pathParam}
        runParams.put("$requestPath", request.path());
        yield forwardService.toResponseEntity(forwardService.executeRuntime(config, runParams, trace, null));
      }
      // api-client 源：按冻结快照发起真实 HTTP 外呼，复用 forward 的 api-client 执行分支（含分组变量冻结渲染）
      case "api-client" -> {
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("id", record.getId());
        config.put("targetType", "api-client");
        config.put("targetId", record.getSourceId());
        config.put("targetSnapshot", snapshot);
        config.put("paramBindings", List.of());
        config.put("orchestration", Map.of("nodes", List.of()));
        config.put("redisConfig", Map.of());
        Map<String, Object> runParams = ServletSupport.inputMap(pathParams, request.query(), body);
        yield forwardService.toResponseEntity(forwardService.executeRuntime(config, runParams, trace, null));
      }
      default -> ResponseEntity.status(500).body(Map.of("error", "未知来源类型: " + record.getSourceType()));
    };
  }

  /** 调用日志异步入库；构建失败只记日志，不影响调用本身 */
  private void logCall(OfficialApiRecord record, OfficialApiVersionRecord version, RuntimeRequest request,
                       String requestPath, int statusCode, long start, Object responseBody, String errorMessage, boolean matched, OfficialTrace trace) {
    // 进程内实时计数先于异步落库：高并发下 QPS/调用量始终可查，不受 ES 写入延迟影响
    String projectAppId = currentProjectAppId();
    if (record != null) {
      callMetrics.record(record.getId(), projectAppId, statusCode < 400 && errorMessage == null);
    }
    try {
      List<Map<String, Object>> spans = trace.snapshot();
      Map<String, Object> doc = new LinkedHashMap<>();
      doc.put("officialApiId", record == null ? null : record.getId());
      if (projectAppId != null) {
        doc.put("projectAppId", projectAppId);
      }
      doc.put("officialApiName", record == null ? null : record.getName());
      doc.put("version", version == null ? (record == null || record.getCurrentVersion() == null ? null : record.getCurrentVersion()) : version.getVersion());
      doc.put("sourceType", record == null ? null : record.getSourceType());
      doc.put("method", request.method());
      doc.put("path", record == null ? null : record.getPath());
      doc.put("requestPath", requestPath);
      doc.put("statusCode", statusCode);
      doc.put("success", statusCode < 400 && errorMessage == null);
      doc.put("matched", matched);
      doc.put("durationMs", (int) (System.currentTimeMillis() - start));
      doc.put("requestQuery", request.query() == null || request.query().isEmpty() ? null : Jsons.write(request.query()));
      doc.put("requestBody", truncateBody(request.body()));
      doc.put("responseSnippet", truncateBody(responseBody));
      doc.put("errorMessage", errorMessage == null ? null : cryptoService.redact(errorMessage));
      doc.put("clientIp", request.clientIp());
      doc.put("calledAt", Ids.nowIso());
      doc.put("spans", spans);
      doc.put("spanCount", spans.size());
      doc.put("hasSpanErrors", trace.hasErrors());
      callLogStore.indexAsync(doc);
    } catch (Exception e) {
      LOG.warn("构建调用日志失败: {}", e.getMessage());
    }
  }

  private static String currentProjectAppId() {
    if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs)) {
      return null;
    }
    Object value = attrs.getRequest().getAttribute(ApiForgeKeyFilter.PROJECT_APP_ID);
    if (value == null) {
      return null;
    }
    String id = String.valueOf(value).trim();
    return id.isEmpty() ? null : id;
  }

  private String truncateBody(Object body) {
    if (body == null) {
      return null;
    }
    if (body instanceof org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody) {
      return "[streaming response]";
    }
    String text = body instanceof String stringBody ? stringBody : Jsons.write(body);
    return text.length() > 4000 ? text.substring(0, 4000) + "…(已截断)" : text;
  }

  public record Match(OfficialApiRecord record, Map<String, String> pathParams) {}

  public Match find(String method, String path) {
    for (OfficialApiRecord record : routeCache.get()) {
      if (!method.equalsIgnoreCase(record.getMethod()) && !"*".equals(record.getMethod())) {
        continue;
      }
      String storedPath = normalizePath(record.getPath());
      PathMatcher.MatchResult result = PathMatcher.match(storedPath, path);
      if (result.matched()) {
        return new Match(record, result.params());
      }
    }
    return null;
  }

  private ResponseEntity<?> respondMock(Map<String, Object> snapshot, Map<String, String> pathParams,
                                        RuntimeRequest request, OfficialTrace trace) {
    MockRecord mock = new MockRecord();
    mock.setId(Values.str(snapshot.get("id"), ""));
    mock.setName(Values.str(snapshot.get("name"), ""));
    mock.setApiGroup(Values.trim(snapshot.get("apiGroup"), "未分组"));
    mock.setResponseStatus(resolveStatus(snapshot.get("responseStatus")));
    mock.setResponseHeaders(JsonColumns.writeList(snapshot.get("responseHeaders")));
    mock.setResponseBody(snapshot.get("responseBody") == null ? "{}" : String.valueOf(snapshot.get("responseBody")));
    Integer delay = Values.integerOrNull(snapshot.get("responseDelay"));
    mock.setResponseDelay(delay == null ? 0 : delay);
    mock.setIsStream(Values.bool(snapshot.get("isStream"), false) ? 1 : 0);
    mock.setStreamConfig(JsonColumns.writeObject(snapshot.get("streamConfig")));
    // 场景规则随快照冻结；与 /mock 运行时同口径按入参评估（headers + query/body 合并参数 + 请求体包含）
    mock.setScenarios(JsonColumns.writeList(snapshot.get("scenarios")));
    // 分组变量上架时已冻结进快照（旧版本快照无该字段则回退实时读取）
    List<Map<String, Object>> groupVars = new ArrayList<>();
    // 键缺失是旧快照，回退实时变量；空列表是上架时就没有变量，不能再去读当前分组
    if (!snapshot.containsKey("groupVarsSnapshot")) {
      for (Object item : groupService.getVariables(mock.getApiGroup())) {
        if (item instanceof Map<?, ?> map) {
          groupVars.add(Jsons.map(map));
        }
      }
    } else {
      for (Object item : Values.list(snapshot.get("groupVarsSnapshot"))) {
        groupVars.add(Jsons.map(item));
      }
    }
    OfficialTrace.Span span = OfficialTrace.openOrNull(trace, "mock-render", "Mock 渲染",
        Map.of("stream", mock.getIsStream() == 1, "delayMs", mock.getResponseDelay()));
    try {
      // 场景评估参数与 MockController 同口径：对象 body 展平进 params 供键值匹配
      Map<String, String> params = new LinkedHashMap<>(request.query());
      Object body = request.body();
      if (body instanceof Map<?, ?> map) {
        map.forEach((key, value) -> params.put(String.valueOf(key), value == null
            ? ""
            : (value instanceof String text ? text : value instanceof Number || value instanceof Boolean ? String.valueOf(value) : Jsons.write(value))));
      }
      Map<String, Object> scenario = MockRuntime.matchScenario(mock, request.headers(), params, body);
      return mockRuntime.respond(mock, pathParams, groupVars, scenario);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      span.setError("响应延迟被中断");
      return ResponseEntity.status(500).body(Map.of("error", "响应延迟被中断"));
    } catch (RuntimeException e) {
      span.setError(e.getMessage());
      throw e;
    } finally {
      span.close();
    }
  }

  private ResponseEntity<?> respondDbApi(Map<String, Object> snapshot,
                                         Map<String, String> pathParams, Map<String, String> query, Object body, OfficialTrace trace) {
    Map<String, Object> input = ServletSupport.inputMap(pathParams, query, body);
    String sqlTemplate = String.valueOf(snapshot.getOrDefault("sqlTemplate", ""));
    OfficialTrace.Span sqlSpan = OfficialTrace.openOrNull(trace, "sql", "SQL 执行",
        Map.of("instanceId", Values.str(snapshot.get("databaseInstanceId"), ""), "sql", snippet(sqlTemplate, 300)));
    Map<String, Object> execution;
    try {
      execution = dbApiService.executeConfig(snapshot, input, null);
    } catch (RuntimeException e) {
      sqlSpan.setError(e.getMessage());
      throw e;
    } finally {
      sqlSpan.close();
    }
    Map<String, Object> result = Jsons.map(execution.get("result"));
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("data", result.get("rows"));
    payload.put("columns", result.get("columns"));
    payload.put("summary", result.get("summary"));
    return ResponseEntity.ok().body(payload);
  }

  private String snippet(String text, int max) {
    if (text == null) {
      return "";
    }
    String trimmed = text.strip();
    return trimmed.length() > max ? trimmed.substring(0, max) + "…" : trimmed;
  }

  private static String streamingBlockedMessage(String mockName) {
    return "流式接口暂不支持接入 API 编排（" + (mockName == null || mockName.isBlank() ? "流式 Mock" : mockName) + "）";
  }

  // ---------- AI 诊断 ----------

  /**
   * 调用排查与优化建议。callId 非空时针对单条调用（含链路）诊断；否则按接口 + 时间窗聚合诊断。
   */
  public Map<String, Object> diagnose(Map<String, Object> body) {
    Map<String, Object> selected = body.get("selectedModel") instanceof Map<?, ?> selectedMap ? Jsons.map(selectedMap) : Map.of();
    String profileId = Values.trim(selected.get("profileId"), "");
    // 未指定模型时回退到「模型管理」的默认对话模型；一个都没配则给出明确报错
    com.xinsd.apiforge.module.aimodel.AiModelRecord profile = profileId.isBlank()
        ? aiModelService.defaultChat()
        : aiModelService.require(profileId);
    String modelId = Values.trim(selected.get("modelId"), profile.getDefaultModelId());
    String callId = Values.trim(body.get("callId"), "");
    String officialApiId = Values.trim(body.get("officialApiId"), "");
    String projectAppId = Values.trim(body.get("projectAppId"), "");
    int windowMinutes = Math.min(Math.max(Values.integer(body.get("windowMinutes"), 60), 5), 10080);

    String dynamicContext;
    if (!callId.isBlank()) {
      Map<String, Object> doc = callLogStore.docById(callId);
      if (doc == null) {
        throw ApiException.badRequest("调用记录不存在：" + callId);
      }
      OfficialApiRecord record = doc.get("officialApiId") == null ? null : mapper.findById(String.valueOf(doc.get("officialApiId")));
      dynamicContext = Jsons.writePretty(Map.of(
          "mode", "single-call",
          "callRecord", redactDocForAi(doc),
          "officialApiConfig", record == null ? Map.of("note", "该调用未匹配到正式接口或接口已删除") : configSummary(record)
      ));
    } else {
      OfficialApiRecord record = officialApiId.isBlank() ? null : require(officialApiId);
      String from = java.time.Instant.now().minus(windowMinutes, java.time.temporal.ChronoUnit.MINUTES).toString();
      Map<String, Object> stats = callLogStore.stats(
          officialApiId.isBlank() ? null : officialApiId,
          projectAppId.isBlank() ? null : projectAppId,
          null,
          from,
          null);
      redactStatsSamples(stats);
      String aggregateNote = projectAppId.isBlank()
          ? "未指定接口，统计覆盖全部正式接口"
          : "未指定接口，统计覆盖使用该项目密钥的调用";
      dynamicContext = Jsons.writePretty(Map.of(
          "mode", "aggregate",
          "windowMinutes", windowMinutes,
          "officialApiConfig", record == null ? Map.of("note", aggregateNote) : configSummary(record),
          "stats", stats
      ));
    }
    String prompt = promptLoader.render(promptLoader.load("official-call-diagnose.md"), Map.of("DYNAMIC_CONTEXT", dynamicContext));
    String content = llmClient.requestContent(aiModelService.toRuntime(profile), modelId, prompt, List.of());
    Map<String, Object> parsed = Jsons.map(Jsons.parse(LlmClient.extractJsonPayload(content)));
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("message", Values.trim(parsed.get("message"), "诊断完成。"));
    result.put("findings", Values.list(parsed.get("findings")));
    result.put("suggestions", Values.list(parsed.get("suggestions")));
    return result;
  }

  /** 送入 LLM 前脱敏并压缩请求/响应/错误文本：/open 是匿名入口，调用方数据视为不可信 */
  private Map<String, Object> redactDocForAi(Map<String, Object> doc) {
    Map<String, Object> copy = new LinkedHashMap<>(doc);
    for (String key : List.of("requestBody", "responseSnippet", "errorMessage")) {
      Object value = copy.get(key);
      if (value instanceof String text && !text.isBlank()) {
        copy.put(key, OfficialTrace.snippet(cryptoService.redact(text), 1024));
      }
    }
    return copy;
  }

  @SuppressWarnings("unchecked")
  private void redactStatsSamples(Map<String, Object> stats) {
    for (String key : List.of("slowestCalls", "recentFailures")) {
      List<Map<String, Object>> items = (List<Map<String, Object>>) (List<?>) Values.list(stats.get(key));
      stats.put(key, items.stream().map(this::redactDocForAi).toList());
    }
  }

  /** 当前生效版本的配置摘要（供 AI 理解接口形态；不含敏感信息） */
  private Map<String, Object> configSummary(OfficialApiRecord record) {
    OfficialApiVersionRecord version = versionMapper.findByVersion(record.getId(), record.getCurrentVersion());
    Map<String, Object> config = version == null ? Map.of() : JsonColumns.object(version.getConfig());
    Map<String, Object> summary = new LinkedHashMap<>();
    summary.put("id", record.getId());
    summary.put("name", record.getName());
    summary.put("method", record.getMethod());
    summary.put("path", record.getPath());
    summary.put("sourceType", record.getSourceType());
    summary.put("currentVersion", record.getCurrentVersion());
    summary.put("enabled", record.getEnabled());
    Map<String, Object> redisConfig = JsonColumns.object(record.getRedisConfig());
    summary.put("redisCacheEnabled", Boolean.TRUE.equals(redisConfig.get("enabled")));
    if (Boolean.TRUE.equals(redisConfig.get("enabled"))) {
      summary.put("redisTtlSeconds", redisConfig.get("expireSeconds"));
      summary.put("redisKeyRule", Values.trim(redisConfig.get("keyRule"), ""));
    }
    switch (record.getSourceType() == null ? "" : record.getSourceType()) {
      case "mock" -> {
        summary.put("responseStatus", config.get("responseStatus"));
        summary.put("responseDelayMs", config.get("responseDelay"));
        summary.put("isStream", config.get("isStream"));
      }
      case "db-api" -> {
        summary.put("sqlTemplate", OfficialTrace.snippet(config.get("sqlTemplate"), 500));
        summary.put("databaseInstanceId", config.get("databaseInstanceId"));
        summary.put("customParamCount", Values.list(config.get("customParams")).size());
      }
      case "forward" -> {
        summary.put("targetType", config.get("targetType"));
        summary.put("targetId", config.get("targetId"));
        List<Object> nodes = Values.list(Jsons.map(config.get("orchestration")).get("nodes"));
        summary.put("orchestrationNodeCount", nodes.size());
        summary.put("fetchNodeCount", nodes.stream().filter(node -> "fetch".equals(Jsons.map(node).get("type"))).count());
      }
      case "api-client" -> {
        summary.put("targetUrl", OfficialTrace.snippet(config.get("url"), 200));
        summary.put("targetMethod", config.get("method"));
      }
      default -> {
      }
    }
    return summary;
  }

  // ---------- 内部辅助 ----------

  private Map<String, Object> loadSnapshot(String sourceType, String sourceId, Integer sourceVersion) {
    Map<String, Object> snapshot = switch (sourceType) {
      case "mock" -> {
        com.xinsd.apiforge.module.mock.MockRecord record = mockService.getRecord(sourceId);
        if (record == null) {
          throw ApiException.notFound("Mock 接口不存在，无法上架");
        }
        Map<String, Object> mock = Jsons.map(mockService.toEntity(record));
        // 分组变量一并冻结进快照，保证「改源不影响已上架接口」语义完整
        mock.put("groupVarsSnapshot", currentGroupVars(record.getApiGroup()));
        yield mock;
      }
      // 有版本概念的三类源：按所选版本冻结（null=最新已发布版本，无版本则实时配置）
      case "db-api" -> dbApiService.resolveConfig(sourceId, sourceVersion);
      case "forward" -> {
        Map<String, Object> forward = forwardService.toEntity(forwardService.require(sourceId));
        ForwardService.ResolvedOrchestration resolved = forwardService.resolveOrchestration(sourceId, sourceVersion);
        if (resolved != null) {
          forward.putAll(resolved.settings());
        }
        yield forward;
      }
      case "api-client" -> Jsons.map(apiClientService.toEntity(apiClientService.resolveRecord(sourceId, sourceVersion)));
      default -> throw ApiException.badRequest("不支持的来源类型");
    };
    // 版本号不落快照：展示时按生效快照内容反查绑定接口的版本历史（resolveSourceVersion）
    // forward 源：目标接口配置按编排设置中的 targetVersion 固定一并冻结，运行时按快照执行
    if ("forward".equals(sourceType)) {
      String targetType = Values.trim(snapshot.get("targetType"), "");
      String targetId = Values.trim(snapshot.get("targetId"), "");
      Integer targetVersion = Values.integerOrNull(snapshot.get("targetVersion"));
      Map<String, Object> target = loadTargetEntity(targetType, targetId, targetVersion);
      if (target != null) {
        // 流式接口暂不支持接入编排：上架含流式 Mock 目标的编排直接拦截
        if ("mock".equals(targetType) && Values.bool(target.get("isStream"), false)) {
          throw ApiException.badRequest(streamingBlockedMessage(Values.trim(target.get("name"), "")) + "，无法上架");
        }
        target.put("groupVarsSnapshot", currentGroupVars(Values.trim(target.get("apiGroup"), "未分组")));
        snapshot.put("targetSnapshot", target);
      }
      freezeFetchTargets(snapshot);
    }
    // api-client 源与 mock 同样冻结分组变量，{{变量}} 渲染不受源接口换组影响
    if ("api-client".equals(sourceType)) {
      snapshot.put("groupVarsSnapshot", currentGroupVars(Values.trim(snapshot.get("apiGroup"), "未分组")));
    }
    return snapshot;
  }

  /** 来源接口的最新已发布版本号；mock 无版本概念返回 0 */
  private int latestPublishedVersion(String sourceType, String sourceId) {
    return switch (sourceType) {
      case "db-api" -> dbApiService.latestPublishedVersion(sourceId);
      case "forward" -> forwardService.latestPublishedVersion(sourceId);
      case "api-client" -> apiClientService.latestPublishedVersion(sourceId);
      default -> 0;
    };
  }

  /** forward 编排版本快照的字段：官方快照中与编排版本配置可比的子集 */
  private static final List<String> FORWARD_SETTING_KEYS = List.of("targetType", "targetId", "targetVersion", "paramBindings", "orchestration", "redisConfig");

  /**
   * 反查绑定接口版本号：拿生效版本的快照内容到来源接口的版本历史中匹配。
   * 不落库、读取时计算——上架后来源接口新发布的版本不影响已匹配到的结果（内容不变则版本号不变）。
   * mock 无版本概念；快照内容匹配不到任何历史版本（如上架自从未发布过的实时配置）返回 null。
   */
  private Integer resolveSourceVersion(OfficialApiRecord record) {
    if (record.getCurrentVersion() == null || record.getCurrentVersion() <= 0) {
      return null;
    }
    OfficialApiVersionRecord active = versionMapper.findByVersion(record.getId(), record.getCurrentVersion());
    if (active == null) {
      return null;
    }
    try {
      Map<String, Object> snapshot = new LinkedHashMap<>(JsonColumns.object(active.getConfig()));
      SNAPSHOT_EXTRA_KEYS.forEach(snapshot::remove);
      return switch (record.getSourceType() == null ? "" : record.getSourceType()) {
        case "db-api" -> dbApiService.findVersionByConfig(record.getSourceId(), Jsons.write(snapshot));
        case "api-client" -> apiClientService.findVersionByConfig(record.getSourceId(), Jsons.write(snapshot));
        case "forward" -> {
          Map<String, Object> settings = new LinkedHashMap<>();
          for (String key : FORWARD_SETTING_KEYS) {
            settings.put(key, snapshot.get(key));
          }
          settings.put("orchestration", stripFetchSnapshots(settings.get("orchestration")));
          yield forwardService.findVersionBySettings(record.getSourceId(), Jsons.write(settings));
        }
        default -> null;
      };
    } catch (RuntimeException e) {
      LOG.warn("反查正式接口 {} 的绑定接口版本失败: {}", record.getId(), e.getMessage());
      return null;
    }
  }

  /** 编排里的取数节点也按上架当时的目标配置冻结，避免源接口后改把已上架契约带跑。 */
  private void freezeFetchTargets(Map<String, Object> snapshot) {
    if (!(snapshot.get("orchestration") instanceof Map<?, ?>)) {
      return;
    }
    Map<String, Object> orchestration = new LinkedHashMap<>(Jsons.map(snapshot.get("orchestration")));
    List<Object> nodes = new ArrayList<>();
    boolean changed = false;
    for (Object item : Values.list(orchestration.get("nodes"))) {
      Map<String, Object> node = new LinkedHashMap<>(Jsons.map(item));
      if ("fetch".equals(String.valueOf(node.get("type"))) && node.get("config") instanceof Map<?, ?>) {
        Map<String, Object> config = new LinkedHashMap<>(Jsons.map(node.get("config")));
        String sourceType = Values.trim(config.get("sourceType"), "");
        if (List.of("mock", "db-api", "api-client").contains(sourceType)) {
          Map<String, Object> target = loadTargetEntity(sourceType, Values.trim(config.get("targetId"), ""), Values.integerOrNull(config.get("targetVersion")));
          if ("mock".equals(sourceType) && Values.bool(target.get("isStream"), false)) {
            throw ApiException.badRequest(streamingBlockedMessage(Values.trim(target.get("name"), "")) + "，无法上架");
          }
          target.put("groupVarsSnapshot", currentGroupVars(Values.trim(target.get("apiGroup"), "未分组")));
          config.put("targetSnapshot", target);
          node.put("config", config);
          changed = true;
        }
      }
      nodes.add(node);
    }
    if (changed) {
      orchestration.put("nodes", nodes);
      snapshot.put("orchestration", orchestration);
    }
  }

  /** 反查来源版本、以及还原/备份时去掉取数节点里的冻结目标。 */
  private static Object stripFetchSnapshots(Object orchestration) {
    if (!(orchestration instanceof Map<?, ?>)) {
      return orchestration;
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

  private Map<String, Object> loadTargetEntity(String targetType, String targetId, Integer targetVersion) {
    if (Values.blank(targetId)) {
      throw ApiException.badRequest("转发未选择目标接口，无法上架");
    }
    return switch (targetType) {
      case "mock" -> {
        MockRecord record = mockService.getRecord(targetId);
        if (record == null) {
          throw ApiException.notFound("转发的目标 Mock 接口不存在，无法上架");
        }
        yield Jsons.map(mockService.toEntity(record));
      }
      // 目标版本固定：resolveConfig/resolveRecord 按 targetVersion 解析（null=最新已发布/实时）
      case "db-api" -> dbApiService.resolveConfig(targetId, targetVersion);
      case "api-client" -> Jsons.map(apiClientService.toEntity(apiClientService.resolveRecord(targetId, targetVersion)));
      default -> throw ApiException.badRequest("不支持的转发目标类型，无法上架");
    };
  }

  private List<Object> currentGroupVars(String groupName) {
    List<Object> vars = new ArrayList<>();
    for (Object item : groupService.getVariables(groupName == null || groupName.isBlank() ? "未分组" : groupName)) {
      if (item instanceof Map<?, ?> map) {
        vars.add(Jsons.map(map));
      }
    }
    return vars;
  }

  private OfficialApiRecord findBySource(String sourceType, String sourceId) {
    for (OfficialApiRecord record : routeCache.get()) {
      if (sourceType.equals(record.getSourceType()) && sourceId.equals(record.getSourceId())) {
        return record;
      }
    }
    return null;
  }

  private void ensurePathAvailable(String path, String method, String excludeId) {
    for (OfficialApiRecord record : routeCache.get()) {
      if (excludeId != null && excludeId.equals(record.getId())) {
        continue;
      }
      if (method.equalsIgnoreCase(record.getMethod()) && path.equals(normalizePath(record.getPath()))) {
        throw ApiException.badRequest("对外路径 /open" + path + "（" + method + "）已被正式接口「" + record.getName() + "」占用");
      }
    }
  }

  /** 存储路径去掉运行时前缀（转发/db-api 历史数据可能带前缀），保证以 / 开头 */
  private String normalizePath(String rawPath) {
    String path = Values.trim(rawPath, "");
    for (String prefix : RUNTIME_PREFIXES) {
      if (path.equals(prefix) || path.startsWith(prefix + "/")) {
        path = path.substring(prefix.length());
        break;
      }
    }
    if (!path.startsWith("/")) {
      path = "/" + path;
    }
    return path;
  }

  /** 与最新版本比对，内容一致不产生新版本；JSON 列键序可能与序列化顺序不同，按 JSON 树语义比较 */
  private boolean saveVersion(String officialApiId, String configJson, String comment) {
    OfficialApiVersionRecord latest = versionMapper.findLatest(officialApiId);
    if (latest != null && sameConfig(configJson, latest.getConfig())) {
      return false;
    }
    OfficialApiVersionRecord record = new OfficialApiVersionRecord();
    record.setOfficialApiId(officialApiId);
    record.setVersion(latest == null ? 1 : latest.getVersion() + 1);
    record.setConfig(configJson);
    record.setComment(comment);
    record.setCreatedAt(Ids.nowIso());
    versionMapper.insert(record);
    return true;
  }

  private int latestVersion(String officialApiId) {
    OfficialApiVersionRecord latest = versionMapper.findLatest(officialApiId);
    return latest == null ? 0 : latest.getVersion();
  }

  private Map<String, Object> activeSnapshot(OfficialApiRecord record) {
    OfficialApiVersionRecord active = versionMapper.findByVersion(record.getId(), record.getCurrentVersion());
    return active == null ? Map.of() : JsonColumns.object(active.getConfig());
  }

  /** 版本切换后清掉 Redis 结果缓存：正式接口自持配置 + 快照内继承配置（forward 内部缓存）+ 编排 fetch 节点的独立实例缓存 */
  private void evictSnapshotCache(String officialApiId, Map<String, Object> snapshot) {
    OfficialApiRecord record = mapper.findById(officialApiId);
    if (record != null) {
      try {
        redisCacheService.evict(officialApiId, JsonColumns.object(record.getRedisConfig()));
      } catch (Exception e) {
        LOG.warn("正式接口 {} 自持结果缓存清理失败: {}", officialApiId, e.getMessage());
      }
    }
    if (snapshot.isEmpty()) {
      return;
    }
    try {
      redisCacheService.evict(officialApiId, Jsons.map(snapshot.get("redisConfig")));
    } catch (Exception e) {
      LOG.warn("正式接口 {} 顶层结果缓存清理失败: {}", officialApiId, e.getMessage());
    }
    Object orchestration = snapshot.get("orchestration");
    if (orchestration != null) {
      // fetch 节点可配置独立 Redis 实例，需按节点配置逐实例清理（与 ForwardService 删除/更新行为一致）
      try {
        forwardService.evictFetchCaches(officialApiId, Jsons.write(orchestration));
      } catch (Exception e) {
        LOG.warn("正式接口 {} fetch 节点缓存清理失败: {}", officialApiId, e.getMessage());
      }
    }
  }

  private boolean sameConfig(String incoming, String stored) {
    try {
      return Jsons.MAPPER.readTree(incoming).equals(Jsons.MAPPER.readTree(stored));
    } catch (Exception e) {
      return incoming.equals(stored);
    }
  }

  private Integer resolveStatus(Object value) {
    Integer status = Values.integerOrNull(value);
    return status == null ? 200 : status;
  }

  private OfficialApiRecord require(String id) {
    OfficialApiRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("正式接口不存在");
    }
    return record;
  }

  private Map<String, Object> toSummary(OfficialApiRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("method", record.getMethod());
    map.put("path", record.getPath());
    map.put("externalPath", "/open" + normalizePath(record.getPath()));
    map.put("sourceType", record.getSourceType());
    map.put("sourceId", record.getSourceId());
    map.put("sourceName", record.getSourceName() == null ? "" : record.getSourceName());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("apiGroup", record.getApiGroup() == null ? "未分组" : record.getApiGroup());
    map.put("currentVersion", record.getCurrentVersion() == null ? 0 : record.getCurrentVersion());
    // 目前上架内容对应的绑定接口版本号：按生效快照内容反查来源版本历史（不落库）；mock/匹配不到为 null
    map.put("sourceVersion", resolveSourceVersion(record));
    // 绑定接口当前最新已发布版本号（「有新版本」提醒用）；来源已删除或 mock 源为 null
    Integer sourceLatestVersion = null;
    if (record.getSourceType() != null && VERSIONED_SOURCE_TYPES.contains(record.getSourceType())) {
      try {
        sourceLatestVersion = latestPublishedVersion(record.getSourceType(), record.getSourceId());
      } catch (RuntimeException e) {
        // 来源接口可能已删除：按无版本处理
      }
    }
    map.put("sourceLatestVersion", sourceLatestVersion);
    map.put("enabled", record.getEnabled() != null && record.getEnabled() == 1);
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private Map<String, Object> toVersionResponse(OfficialApiRecord record, OfficialApiVersionRecord version) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", version.getId());
    map.put("version", version.getVersion());
    map.put("comment", version.getComment() == null ? "" : version.getComment());
    map.put("createdAt", version.getCreatedAt());
    map.put("active", version.getVersion() != null && version.getVersion().equals(record.getCurrentVersion()));
    map.put("config", JsonColumns.object(version.getConfig()));
    return map;
  }
}
