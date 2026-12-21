package com.xinsd.apiforge.module.dependency;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.apiclient.ApiClientMapper;
import com.xinsd.apiforge.module.apiclient.ApiClientRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceMapper;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.dbapi.DbApiMapper;
import com.xinsd.apiforge.module.dbapi.DbApiRecord;
import com.xinsd.apiforge.module.forward.ForwardMapper;
import com.xinsd.apiforge.module.forward.ForwardRecord;
import com.xinsd.apiforge.module.mock.MockMapper;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.official.OfficialApiMapper;
import com.xinsd.apiforge.module.official.OfficialApiRecord;
import com.xinsd.apiforge.module.scheduledtask.ScheduledTaskMapper;
import com.xinsd.apiforge.module.scheduledtask.ScheduledTaskRecord;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 接口 / 数据库实例的引用关系查询与删除保护。
 * 引用来源：API 编排（target + orchestration fetch 节点）、定时任务（api + sink 实例）、
 * 正式接口（sourceType/sourceId + 自持 redisConfig 缓存实例）、DB API（databaseInstanceId）。
 */
@Service
public class DependencyService {
  private static final Set<String> API_TYPES = Set.of("mock", "api-client", "db-api", "forward");
  private static final Map<String, String> API_TYPE_LABEL = Map.of(
      "mock", "Mock 接口",
      "api-client", "API 接入",
      "db-api", "DB API",
      "forward", "API 编排"
  );

  /** kind：引用方的功能域；name：引用方名称；detail：补充说明（如引用位置）；apiType：kind=api 时的目标接口类型 */
  public record DependencyRef(String kind, String id, String name, String detail, String apiType) {
    public DependencyRef(String kind, String id, String name, String detail) {
      this(kind, id, name, detail, null);
    }
  }

  public record DependencyReport(List<DependencyRef> referencedBy, List<DependencyRef> references) {}

  private final ForwardMapper forwardMapper;
  private final ScheduledTaskMapper scheduledTaskMapper;
  private final OfficialApiMapper officialApiMapper;
  private final DbApiMapper dbApiMapper;
  private final DatabaseInstanceMapper databaseInstanceMapper;
  private final MockMapper mockMapper;
  private final ApiClientMapper apiClientMapper;

  public DependencyService(
      ForwardMapper forwardMapper,
      ScheduledTaskMapper scheduledTaskMapper,
      OfficialApiMapper officialApiMapper,
      DbApiMapper dbApiMapper,
      DatabaseInstanceMapper databaseInstanceMapper,
      MockMapper mockMapper,
      ApiClientMapper apiClientMapper
  ) {
    this.forwardMapper = forwardMapper;
    this.scheduledTaskMapper = scheduledTaskMapper;
    this.officialApiMapper = officialApiMapper;
    this.dbApiMapper = dbApiMapper;
    this.databaseInstanceMapper = databaseInstanceMapper;
    this.mockMapper = mockMapper;
    this.apiClientMapper = apiClientMapper;
  }

  public DependencyReport report(String apiType, String apiId) {
    requireValidApi(apiType, apiId);
    return new DependencyReport(referencedBy(apiType, apiId), referencesOf(apiType, apiId));
  }

  /** 谁引用了这个接口：编排（目标/fetch 节点）、定时任务、正式接口 */
  public List<DependencyRef> referencedBy(String apiType, String apiId) {
    requireValidApi(apiType, apiId);
    List<DependencyRef> result = new ArrayList<>();
    for (ForwardRecord forward : forwardMapper.findAll()) {
      if (apiType.equals(forward.getTargetType()) && apiId.equals(forward.getTargetId())) {
        result.add(new DependencyRef("forward", forward.getId(), forward.getName(), "后端服务绑定目标" + versionDetail(forward.getTargetVersion())));
      }
      for (FetchRef ref : fetchRefs(forward.getOrchestration(), apiType)) {
        if (apiId.equals(ref.targetId())) {
          result.add(new DependencyRef("forward", forward.getId(), forward.getName(), "编排 fetch 节点" + versionDetail(ref.version())));
        }
      }
    }
    for (ScheduledTaskRecord task : scheduledTaskMapper.findAll()) {
      if (apiType.equals(task.getApiType()) && apiId.equals(task.getApiId())) {
        result.add(new DependencyRef("scheduled-task", task.getId(), task.getName(), task.getApiVersion() == null ? "" : "固定 v" + task.getApiVersion()));
      }
    }
    for (OfficialApiRecord official : officialApiMapper.findAll()) {
      if (apiType.equals(official.getSourceType()) && apiId.equals(official.getSourceId())) {
        result.add(new DependencyRef("official", official.getId(), official.getName(), ""));
      }
    }
    return result;
  }

  /** 这个接口引用了谁：DB API 引用数据库/Redis 实例；编排引用目标接口/fetch 接口/Redis 实例 */
  public List<DependencyRef> referencesOf(String apiType, String apiId) {
    requireValidApi(apiType, apiId);
    List<DependencyRef> result = new ArrayList<>();
    if ("db-api".equals(apiType)) {
      DbApiRecord record = dbApiMapper.findById(apiId);
      if (record == null) {
        throw ApiException.notFound("DB API 不存在");
      }
      addInstanceRef(result, record.getDatabaseInstanceId(), "查询数据源");
    }
    if ("forward".equals(apiType)) {
      ForwardRecord record = forwardMapper.findById(apiId);
      if (record == null) {
        throw ApiException.notFound("API 编排不存在");
      }
      addApiRef(result, record.getTargetType(), record.getTargetId(), "后端服务绑定目标" + versionDetail(record.getTargetVersion()));
      String orchestration = record.getOrchestration();
      Map<String, List<FetchRef>> fetchByType = new LinkedHashMap<>();
      collectFetchRefs(orchestration, fetchByType);
      for (Map.Entry<String, List<FetchRef>> entry : fetchByType.entrySet()) {
        for (FetchRef ref : entry.getValue()) {
          addApiRef(result, entry.getKey(), ref.targetId(), "编排 fetch 节点" + versionDetail(ref.version()));
        }
      }
      addInstanceRef(result, redisInstanceId(record.getRedisConfig()), "结果缓存");
      for (String instanceId : fetchCacheInstanceIds(orchestration)) {
        addInstanceRef(result, instanceId, "fetch 节点缓存");
      }
    }
    return result;
  }

  /** 删除保护：接口被编排/定时任务/正式接口引用时拒绝删除 */
  public void requireApiDeletable(String apiType, String apiId) {
    List<DependencyRef> refs = referencedBy(apiType, apiId);
    if (refs.isEmpty()) {
      return;
    }
    throw ApiException.badRequest(deleteBlockedMessage(refs));
  }

  /**
   * 版本删除保护：固定引用了该版本的引用方必须先解除引用或改绑其他版本。
   * api-client/db-api 版本被编排绑定目标、fetch 节点、定时任务固定；forward 版本被定时任务固定（生效指针由 Service 层另查）。
   */
  public void requireVersionDeletable(String apiType, String ownerId, int version) {
    List<DependencyRef> blockers = new ArrayList<>();
    switch (apiType) {
      case "api-client", "db-api" -> {
        for (ForwardRecord forward : forwardMapper.findAll()) {
          if (apiType.equals(forward.getTargetType()) && apiId(ownerId).equals(forward.getTargetId())
              && Integer.valueOf(version).equals(forward.getTargetVersion())) {
            blockers.add(new DependencyRef("forward", forward.getId(), forward.getName(), "后端服务绑定目标 · 固定 v" + version));
          }
          for (FetchRef ref : fetchRefs(forward.getOrchestration(), apiType)) {
            if (apiId(ownerId).equals(ref.targetId()) && Integer.valueOf(version).equals(ref.version())) {
              blockers.add(new DependencyRef("forward", forward.getId(), forward.getName(), "编排 fetch 节点 · 固定 v" + version));
            }
          }
        }
        for (ScheduledTaskRecord task : scheduledTaskMapper.findAll()) {
          if (apiType.equals(task.getApiType()) && apiId(ownerId).equals(task.getApiId())
              && Integer.valueOf(version).equals(task.getApiVersion())) {
            blockers.add(new DependencyRef("scheduled-task", task.getId(), task.getName(), "固定 v" + version));
          }
        }
      }
      case "forward" -> {
        for (ScheduledTaskRecord task : scheduledTaskMapper.findAll()) {
          if ("forward".equals(task.getApiType()) && apiId(ownerId).equals(task.getApiId())
              && Integer.valueOf(version).equals(task.getApiVersion())) {
            blockers.add(new DependencyRef("scheduled-task", task.getId(), task.getName(), "固定 v" + version));
          }
        }
      }
      default -> throw ApiException.badRequest("不支持的接口类型");
    }
    if (!blockers.isEmpty()) {
      throw ApiException.badRequest(deleteBlockedMessage(blockers));
    }
  }

  private String apiId(String id) {
    return id == null ? "" : id;
  }

  /** 删除保护：数据库实例被 DB API/编排/定时任务使用时拒绝删除 */
  public void requireInstanceDeletable(String instanceId) {
    List<DependencyRef> refs = instanceReferencedBy(instanceId);
    if (refs.isEmpty()) {
      return;
    }
    throw ApiException.badRequest(deleteBlockedMessage(refs));
  }

  private List<DependencyRef> instanceReferencedBy(String instanceId) {
    List<DependencyRef> result = new ArrayList<>();
    for (DbApiRecord dbApi : dbApiMapper.findAll()) {
      if (instanceId.equals(dbApi.getDatabaseInstanceId())) {
        result.add(new DependencyRef("db-api", dbApi.getId(), dbApi.getName(), "查询数据源"));
      }
    }
    // 正式接口自持的 Redis 结果缓存配置（全部来源可用）
    for (OfficialApiRecord official : officialApiMapper.findAll()) {
      if (instanceId.equals(redisInstanceId(official.getRedisConfig()))) {
        result.add(new DependencyRef("official", official.getId(), official.getName(), "结果缓存"));
      }
    }
    for (ForwardRecord forward : forwardMapper.findAll()) {
      if (instanceId.equals(redisInstanceId(forward.getRedisConfig()))) {
        result.add(new DependencyRef("forward", forward.getId(), forward.getName(), "结果缓存"));
      }
      for (String cacheInstanceId : fetchCacheInstanceIds(forward.getOrchestration())) {
        if (instanceId.equals(cacheInstanceId)) {
          result.add(new DependencyRef("forward", forward.getId(), forward.getName(), "fetch 节点缓存"));
        }
      }
    }
    for (ScheduledTaskRecord task : scheduledTaskMapper.findAll()) {
      if (instanceId.equals(Values.trim(JsonColumns.object(task.getDatabaseSink()).get("instanceId"), null))) {
        result.add(new DependencyRef("scheduled-task", task.getId(), task.getName(), "数据库入库"));
      }
      if (instanceId.equals(Values.trim(JsonColumns.object(task.getRedisSink()).get("instanceId"), null))) {
        result.add(new DependencyRef("scheduled-task", task.getId(), task.getName(), "Redis 缓存"));
      }
    }
    return result;
  }

  private String deleteBlockedMessage(List<DependencyRef> refs) {
    StringBuilder builder = new StringBuilder("该资源正在被使用，无法删除。引用方：");
    for (int i = 0; i < refs.size() && i < 5; i++) {
      DependencyRef ref = refs.get(i);
      builder.append(refLabel(ref.kind())).append("「").append(ref.name()).append('」');
      if (i < Math.min(refs.size(), 5) - 1) {
        builder.append('、');
      }
    }
    if (refs.size() > 5) {
      builder.append(" 等 ").append(refs.size()).append(" 处");
    }
    builder.append("。请先在对应功能中解除引用后再删除。");
    return builder.toString();
  }

  private Map<String, Object> safeMap(Object value) {
    return value instanceof Map<?, ?> ? Jsons.map(value) : Map.of();
  }

  private void addApiRef(List<DependencyRef> result, String targetType, String targetId, String detail) {
    if (targetId == null || targetId.isBlank() || !API_TYPES.contains(targetType)) {
      return;
    }
    String name = switch (targetType) {
      case "mock" -> mockName(targetId);
      case "api-client" -> apiClientName(targetId);
      case "db-api" -> dbApiName(targetId);
      case "forward" -> forwardName(targetId);
      default -> targetId;
    };
    String fullDetail = apiTypeLabel(targetType) + (detail.isBlank() ? "" : " · " + detail);
    result.add(new DependencyRef("api", targetId, name, fullDetail, targetType));
  }

  private void addInstanceRef(List<DependencyRef> result, String instanceId, String detail) {
    if (instanceId == null || instanceId.isBlank()) {
      return;
    }
    DatabaseInstanceRecord instance = databaseInstanceMapper.findById(instanceId);
    String name = instance != null ? instance.getName() : instanceId;
    String kind = instance != null && "redis".equals(instance.getType()) ? "redis-instance" : "database-instance";
    result.add(new DependencyRef(kind, instanceId, name, detail));
  }

  private String redisInstanceId(String redisConfigJson) {
    if (redisConfigJson == null || redisConfigJson.isBlank()) {
      return null;
    }
    Object value = JsonColumns.object(redisConfigJson).get("instanceId");
    return value == null ? null : String.valueOf(value);
  }

  /** 引用处的固定版本标注：null=跟随最新，不展示 */
  private String versionDetail(Integer version) {
    return version == null ? "" : " · 固定 v" + version;
  }

  /** orchestration JSON 中 fetch 节点对指定类型的引用（含固定版本） */
  private record FetchRef(String targetId, Integer version) {}

  private List<FetchRef> fetchRefs(String orchestrationJson, String sourceType) {
    List<FetchRef> result = new ArrayList<>();
    if (orchestrationJson == null || orchestrationJson.isBlank()) {
      return result;
    }
    for (Object node : nodeList(orchestrationJson)) {
      Map<String, Object> nodeMap = safeMap(node);
      Map<String, Object> config = safeMap(nodeMap.get("config"));
      if (!"fetch".equals(nodeMap.get("type"))) {
        continue;
      }
      if (sourceType.equals(String.valueOf(config.getOrDefault("sourceType", "")))) {
        String targetId = Values.trim(config.get("targetId"), "");
        if (!targetId.isBlank()) {
          result.add(new FetchRef(targetId, Values.integerOrNull(config.get("targetVersion"))));
        }
      }
    }
    return result;
  }

  private void collectFetchRefs(String orchestrationJson, Map<String, List<FetchRef>> byType) {
    if (orchestrationJson == null || orchestrationJson.isBlank()) {
      return;
    }
    for (Object node : nodeList(orchestrationJson)) {
      Map<String, Object> nodeMap = safeMap(node);
      Map<String, Object> config = safeMap(nodeMap.get("config"));
      if (!"fetch".equals(nodeMap.get("type"))) {
        continue;
      }
      String sourceType = Values.trim(config.get("sourceType"), "");
      String targetId = Values.trim(config.get("targetId"), "");
      if (!sourceType.isBlank() && !targetId.isBlank() && API_TYPES.contains(sourceType)) {
        byType.computeIfAbsent(sourceType, (key) -> new ArrayList<>())
            .add(new FetchRef(targetId, Values.integerOrNull(config.get("targetVersion"))));
      }
    }
  }

  private List<String> fetchCacheInstanceIds(String orchestrationJson) {
    List<String> result = new ArrayList<>();
    if (orchestrationJson == null || orchestrationJson.isBlank()) {
      return result;
    }
    for (Object node : nodeList(orchestrationJson)) {
      Map<String, Object> nodeMap = safeMap(node);
      Map<String, Object> config = safeMap(nodeMap.get("config"));
      if (!"fetch".equals(nodeMap.get("type"))) {
        continue;
      }
      Map<String, Object> cache = safeMap(config.get("cache"));
      if (!Values.bool(cache.get("enabled"), false)) {
        continue;
      }
      String instanceId = Values.trim(cache.get("instanceId"), "");
      if (!instanceId.isBlank()) {
        result.add(instanceId);
      }
    }
    return result;
  }

  private List<Object> nodeList(String orchestrationJson) {
    Object parsed = Jsons.parse(orchestrationJson);
    Map<String, Object> root = parsed instanceof Map<?, ?> map ? Jsons.map(parsed) : Map.of();
    Object nodes = root.get("nodes");
    return nodes instanceof List<?> list ? new ArrayList<>(list) : List.of();
  }

  private String mockName(String id) {
    MockRecord record = mockMapper.findById(id);
    return record != null ? record.getName() : "已删除的 Mock 接口";
  }

  private String apiClientName(String id) {
    ApiClientRecord record = apiClientMapper.findById(id);
    return record != null ? record.getName() : "已删除的 API 接入";
  }

  private String dbApiName(String id) {
    DbApiRecord record = dbApiMapper.findById(id);
    return record != null ? record.getName() : "已删除的 DB API";
  }

  private String forwardName(String id) {
    ForwardRecord record = forwardMapper.findById(id);
    return record != null ? record.getName() : "已删除的 API 编排";
  }

  private void requireValidApi(String apiType, String apiId) {
    if (!API_TYPES.contains(apiType)) {
      throw ApiException.badRequest("不支持的接口类型");
    }
    if (apiId == null || apiId.isBlank()) {
      throw ApiException.badRequest("缺少接口 ID");
    }
  }

  private String apiTypeLabel(String apiType) {
    return API_TYPE_LABEL.getOrDefault(apiType, apiType);
  }

  private String refLabel(String kind) {
    return switch (kind) {
      case "forward" -> "API 编排";
      case "scheduled-task" -> "定时任务";
      case "official" -> "正式接口";
      case "db-api" -> "DB API";
      case "redis-instance" -> "Redis 实例使用方";
      case "database-instance" -> "数据库使用方";
      default -> "引用方";
    };
  }
}
