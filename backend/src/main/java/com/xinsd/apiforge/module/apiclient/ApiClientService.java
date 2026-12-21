package com.xinsd.apiforge.module.apiclient;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.ConfigSnapshots;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientRequest;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientResponse;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientSummary;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class ApiClientService {
  private final ApiClientMapper mapper;
  private final ApiClientVersionMapper versionMapper;
  private final com.xinsd.apiforge.module.dependency.DependencyService dependencyService;

  public ApiClientService(ApiClientMapper mapper, ApiClientVersionMapper versionMapper, com.xinsd.apiforge.module.dependency.DependencyService dependencyService) {
    this.dependencyService = dependencyService;
    this.mapper = mapper;
    this.versionMapper = versionMapper;
  }

  public List<ApiClientSummary> list() {
    List<ApiClientSummary> result = new ArrayList<>();
    for (ApiClientRecord record : mapper.findAll()) {
      result.add(toSummary(record));
    }
    return result;
  }

  public ApiClientResponse create(ApiClientRequest request) {
    Map<String, Object> body = present(request);
    if (Values.blank(body.get("name")) || Values.blank(body.get("url")) || Values.blank(body.get("method"))) {
      throw ApiException.badRequest("name, url, and method are required");
    }
    ApiClientRecord record = fromBody(new ApiClientRecord(), body, true);
    record.setId(Ids.nanoid());
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    mapper.insert(record);
    return toEntity(mapper.findById(record.getId()));
  }

  public ApiClientResponse get(String id) {
    ApiClientRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("API Client not found");
    }
    return toEntity(record);
  }

  public ApiClientRecord getRecord(String id) {
    return mapper.findById(id);
  }

  public ApiClientResponse update(String id, ApiClientRequest request) {
    return update(id, present(request));
  }

  /** update 直接吃原始 Map：字段缺省=保留旧值，显式传 null=清空（如 sample 置空），DTO 反序列化无法区分两者（同 ForwardController） */
  public ApiClientResponse update(String id, Map<String, Object> body) {
    ApiClientRecord existing = mapper.findById(id);
    if (existing == null) {
      throw ApiException.notFound("API Client not found");
    }
    ApiClientRecord next = fromBody(existing, body, false);
    next.setUpdatedAt(Ids.nowIso());
    mapper.update(next);
    return toEntity(mapper.findById(id));
  }

  public void delete(String id) {
    dependencyService.requireApiDeletable("api-client", id);
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("API Client not found");
    }
    versionMapper.deleteByClient(id);
  }

  /** 手动发布版本：把当前已保存配置（不含调试样例 sample）快照为新版本 */
  public Map<String, Object> publishVersion(String id, String comment) {
    ApiClientRecord record = requireRecord(id);
    String configJson = Jsons.write(versionConfig(record));
    ApiClientVersionRecord latest = versionMapper.findLatest(id);
    if (latest != null && ConfigSnapshots.sameJson(configJson, latest.getConfig())) {
      throw ApiException.badRequest("配置与最新版本 v" + latest.getVersion() + " 完全相同，未生成新版本");
    }
    ApiClientVersionRecord version = new ApiClientVersionRecord();
    version.setClientId(id);
    version.setVersion(latest == null ? 1 : latest.getVersion() + 1);
    version.setConfig(configJson);
    version.setComment(Values.trim(comment, ""));
    version.setCreatedAt(Ids.nowIso());
    versionMapper.insert(version);
    return versionItem(version, true);
  }

  public List<Map<String, Object>> versions(String id) {
    requireRecord(id);
    List<Map<String, Object>> result = new ArrayList<>();
    int latestVersion = latestVersion(id);
    for (ApiClientVersionRecord version : versionMapper.listByClient(id)) {
      result.add(versionItem(version, version.getVersion() != null && version.getVersion() == latestVersion));
    }
    return result;
  }

  public Map<String, Object> version(String id, Long versionId) {
    requireRecord(id);
    ApiClientVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> item = versionItem(version, version.getVersion() != null && version.getVersion() == latestVersion(id));
    item.put("config", JsonColumns.object(version.getConfig()));
    return item;
  }

  /** 把历史版本配置写回主表（进入编辑区），样例与时间戳保持不变 */
  public ApiClientResponse restoreVersion(String id, Long versionId) {
    ApiClientRecord existing = requireRecord(id);
    ApiClientVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    Map<String, Object> snapshot = JsonColumns.object(version.getConfig());
    ApiClientRecord next = fromBody(existing, snapshot, false);
    next.setUpdatedAt(Ids.nowIso());
    mapper.update(next);
    return toEntity(mapper.findById(id));
  }

  /**
   * 正式接口还原来源：把官方快照配置直接写回主表。
   * 快照含 id 等非 DTO 字段，绕过 ApiClientRequest 反序列化（Jackson 默认拒绝未知属性）。
   */
  public ApiClientResponse restoreFromSnapshot(String id, Map<String, Object> snapshot) {
    ApiClientRecord existing = requireRecord(id);
    ApiClientRecord next = fromBody(existing, snapshot, false);
    next.setUpdatedAt(Ids.nowIso());
    mapper.update(next);
    return toEntity(mapper.findById(id));
  }

  /** 删除历史版本：被固定引用（编排目标/fetch 节点/定时任务）时拒绝 */
  public Map<String, Object> deleteVersion(String id, Long versionId) {
    requireRecord(id);
    ApiClientVersionRecord version = versionMapper.findById(id, versionId);
    if (version == null) {
      throw ApiException.notFound("版本不存在");
    }
    dependencyService.requireVersionDeletable("api-client", id, version.getVersion());
    versionMapper.deleteById(id, versionId);
    return Map.of("success", true);
  }

  /**
   * 版本解析（跨模块引用统一规则）：指定版本号 → 该版本快照；null → 最新已发布版本；
   * 从未发布过版本 → 实时配置（存量数据行为不变）。
   */
  public ApiClientRecord resolveRecord(String id, Integer version) {
    ApiClientRecord live = requireRecord(id);
    ApiClientVersionRecord resolved = version == null
        ? versionMapper.findLatest(id)
        : versionMapper.findByVersion(id, version);
    if (resolved == null) {
      if (version != null) {
        throw ApiException.badRequest("API 接入版本 v" + version + " 不存在");
      }
      return live;
    }
    Map<String, Object> snapshot = JsonColumns.object(resolved.getConfig());
    ApiClientRecord record = new ApiClientRecord();
    record.setId(live.getId());
    record.setAgentMockId(live.getAgentMockId());
    record.setName(Values.str(snapshot.get("name"), ""));
    record.setUrl(Values.str(snapshot.get("url"), ""));
    record.setMethod(Values.upper(snapshot.get("method"), "GET"));
    record.setDescription(Values.str(snapshot.get("description"), ""));
    record.setRequestHeaders(JsonColumns.writeList(snapshot.get("requestHeaders")));
    record.setRequestParams(JsonColumns.writeList(snapshot.get("requestParams")));
    record.setRequestBody(Values.str(snapshot.get("requestBody"), "{}"));
    record.setApiGroup(Values.str(snapshot.get("apiGroup"), "未分组"));
    return record;
  }

  private ApiClientRecord requireRecord(String id) {
    ApiClientRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("API Client not found");
    }
    return record;
  }

  /** 最新已发布版本号，从未发布过返回 0（正式接口上架前校验用）；接口不存在抛 404 */
  public int latestPublishedVersion(String id) {
    requireRecord(id);
    return latestVersion(id);
  }

  /** 按配置内容反查版本号（正式接口展示「目前上架内容对应版本」用）；无匹配返回 null，多个命中取最大版本号 */
  public Integer findVersionByConfig(String id, String configJson) {
    requireRecord(id);
    Integer matched = null;
    for (ApiClientVersionRecord version : versionMapper.listByClient(id)) {
      if (ConfigSnapshots.sameJsonNormalized(configJson, version.getConfig())
          && (matched == null || version.getVersion() > matched)) {
        matched = version.getVersion();
      }
    }
    return matched;
  }

  private int latestVersion(String id) {
    ApiClientVersionRecord latest = versionMapper.findLatest(id);
    return latest == null ? 0 : latest.getVersion();
  }

  private Map<String, Object> versionItem(ApiClientVersionRecord version, boolean latest) {
    Map<String, Object> item = new LinkedHashMap<>();
    item.put("id", version.getId());
    item.put("version", version.getVersion());
    item.put("comment", version.getComment() == null ? "" : version.getComment());
    item.put("createdAt", version.getCreatedAt());
    item.put("latest", latest);
    return item;
  }

  /** 版本快照内容：接口定义配置，不含调试样例 sample 与 id/时间戳 */
  private Map<String, Object> versionConfig(ApiClientRecord record) {
    Map<String, Object> config = new LinkedHashMap<>();
    config.put("name", record.getName());
    config.put("url", record.getUrl());
    config.put("method", record.getMethod());
    config.put("description", record.getDescription() == null ? "" : record.getDescription());
    config.put("requestHeaders", JsonColumns.list(record.getRequestHeaders()));
    config.put("requestParams", JsonColumns.list(record.getRequestParams()));
    config.put("requestBody", record.getRequestBody());
    config.put("apiGroup", record.getApiGroup() == null ? "未分组" : record.getApiGroup());
    return config;
  }

  private Map<String, Object> present(ApiClientRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.name() != null) body.put("name", request.name());
    if (request.url() != null) body.put("url", request.url());
    if (request.method() != null) body.put("method", request.method());
    if (request.description() != null) body.put("description", request.description());
    if (request.requestHeaders() != null) body.put("requestHeaders", request.requestHeaders());
    if (request.requestParams() != null) body.put("requestParams", request.requestParams());
    if (request.requestBody() != null) body.put("requestBody", request.requestBody());
    if (request.sample() != null) body.put("sample", request.sample());
    if (request.apiGroup() != null) body.put("apiGroup", request.apiGroup());
    return body;
  }

  public ApiClientResponse toEntity(ApiClientRecord record) {
    return new ApiClientResponse(
        record.getId(),
        record.getName(),
        record.getUrl(),
        record.getMethod(),
        record.getDescription() == null ? "" : record.getDescription(),
        JsonColumns.list(record.getRequestHeaders()),
        JsonColumns.list(record.getRequestParams()),
        record.getRequestBody(),
        record.getSample() == null ? null : JsonColumns.object(record.getSample()),
        record.getApiGroup() == null ? "未分组" : record.getApiGroup(),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private ApiClientSummary toSummary(ApiClientRecord record) {
    return new ApiClientSummary(
        record.getId(),
        record.getName(),
        record.getUrl(),
        record.getMethod(),
        record.getDescription() == null ? "" : record.getDescription(),
        record.getApiGroup() == null ? "未分组" : record.getApiGroup(),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private ApiClientRecord fromBody(ApiClientRecord record, Map<String, Object> body, boolean creating) {
    if (creating || body.containsKey("name")) record.setName(Values.str(body.get("name"), record.getName()));
    if (creating || body.containsKey("url")) record.setUrl(Values.str(body.get("url"), record.getUrl()));
    if (creating || body.containsKey("method")) record.setMethod(Values.upper(body.get("method"), record.getMethod() == null ? "GET" : record.getMethod()));
    if (creating || body.containsKey("description")) record.setDescription(Values.str(body.get("description"), record.getDescription() == null ? "" : record.getDescription()));
    if (creating || body.containsKey("requestHeaders")) record.setRequestHeaders(JsonColumns.writeList(body.getOrDefault("requestHeaders", JsonColumns.list(record.getRequestHeaders()))));
    if (creating || body.containsKey("requestParams")) record.setRequestParams(JsonColumns.writeList(body.getOrDefault("requestParams", JsonColumns.list(record.getRequestParams()))));
    if (creating || body.containsKey("requestBody")) record.setRequestBody(Values.str(body.get("requestBody"), record.getRequestBody() == null ? "{}" : record.getRequestBody()));
    if (creating || body.containsKey("sample")) {
      // 样例允许为空：无样例时写 NULL 而不是 "{}"，避免前端把空对象当成已保存的样例
      Object sample = body.get("sample");
      record.setSample(sample == null ? null : JsonColumns.writeObject(sample));
    }
    if (creating || body.containsKey("apiGroup")) record.setApiGroup(Values.str(body.get("apiGroup"), record.getApiGroup() == null ? "未分组" : record.getApiGroup()));
    if (creating) {
      if (record.getDescription() == null) record.setDescription("");
      if (record.getRequestHeaders() == null) record.setRequestHeaders("[]");
      if (record.getRequestParams() == null) record.setRequestParams("[]");
      if (record.getRequestBody() == null) record.setRequestBody("{}");
      if (record.getApiGroup() == null) record.setApiGroup("未分组");
    }
    return record;
  }
}
