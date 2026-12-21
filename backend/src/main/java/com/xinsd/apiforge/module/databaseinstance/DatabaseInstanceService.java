package com.xinsd.apiforge.module.databaseinstance;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.SemanticModels;
import com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceResponse;
import com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceSummary;
import com.xinsd.apiforge.module.databaseinstance.dto.MetricMappingsResponse;
import com.xinsd.apiforge.security.CryptoService;
import com.xinsd.apiforge.security.SessionContext;
import com.xinsd.apiforge.security.SessionHolder;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.*;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class DatabaseInstanceService {
  private static final Set<String> TYPES = Set.of("mysql", "pgsql", "mongo", "redis");
  /** Mongo 的账号口令内嵌在 URI userinfo 里，展示地址仅保留用户名并掩码口令；jdbc / redis 地址本身不含凭据。 */
  private static final Pattern MONGO_URI_USERINFO = Pattern.compile("^(mongodb(?:\\+srv)?://)([^@/]+)@(.*)$", Pattern.CASE_INSENSITIVE);
  private final DatabaseInstanceMapper mapper;
  private final com.xinsd.apiforge.module.dependency.DependencyService dependencyService;
  private final CryptoService cryptoService;
  private final ExternalDatabaseClient databaseClient;

  public DatabaseInstanceService(DatabaseInstanceMapper mapper, CryptoService cryptoService, ExternalDatabaseClient databaseClient, com.xinsd.apiforge.module.dependency.DependencyService dependencyService) {
    this.dependencyService = dependencyService;
    this.mapper = mapper;
    this.cryptoService = cryptoService;
    this.databaseClient = databaseClient;
  }

  public List<DatabaseInstanceSummary> list() {
    SessionContext session = SessionHolder.require();
    List<DatabaseInstanceSummary> result = new ArrayList<>();
    for (DatabaseInstanceRecord record : mapper.findAll()) {
      String workspaceId = record.getWorkspaceId() == null ? "default-workspace" : record.getWorkspaceId();
      if (!workspaceId.equals(session.getWorkspaceId())) {
        continue;
      }
      // summary 只展示掩码，不消费明文；跳过解密，避免一行坏密文（如换过密钥的历史数据）拖垮整个列表
      result.add(toSummary(record));
    }
    return result;
  }

  public ResponseEntity<DatabaseInstanceResponse> create(@RequestBody Map<String, Object> body) {
    SessionContext session = SessionHolder.require();
    Map<String, Object> data = sanitize(body);
    String error = validate(data);
    if (error != null) {
      throw ApiException.badRequest(error);
    }
    DatabaseInstanceRecord record = new DatabaseInstanceRecord();
    record.setId(Ids.nanoid());
    // id 先于连接验证写入，保证验证与正式查询复用同一个连接池
    data.put("id", record.getId());
    Map<String, Object> availability = databaseClient.verify(data);
    if (!Boolean.TRUE.equals(availability.get("ok"))) {
      throw ApiException.badRequest(String.valueOf(availability.get("message")));
    }
    apply(record, data, true);
    record.setOwnerId(session.getUserId());
    record.setWorkspaceId(session.getWorkspaceId());
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    encrypt(record);
    mapper.insert(record);
    return ResponseEntity.status(201).body(toEntity(decrypt(mapper.findById(record.getId()))));
  }

  public DatabaseInstanceResponse get(@PathVariable String id) {
    return toEntity(requireAccess(id));
  }

  public DatabaseInstanceResponse update(@PathVariable String id, @RequestBody Map<String, Object> body) {
    DatabaseInstanceRecord existing = requireAccess(id);
    Map<String, Object> data = sanitize(merge(entityMap(existing), body));
    // 密码/连接地址掩码或空串表示沿用原值（详情接口不再回传明文，编辑表单原样提交的是掩码）；
    // 连接地址直接回填的是脱敏展示值（Mongo 口令打码），原样提交同样视为沿用
    if (Values.blank(data.get("password")) || cryptoService.isMasked(Values.str(data.get("password"), ""))) {
      data.put("password", existing.getPassword() == null ? "" : existing.getPassword());
    }
    if (keepOriginalConnectionUri(Values.str(data.get("connectionUri"), ""), existing)) {
      data.put("connectionUri", existing.getConnectionUri() == null ? "" : existing.getConnectionUri());
    }
    if (Values.blank(data.get("username"))) {
      data.put("username", existing.getUsername() == null ? "" : existing.getUsername());
    }
    data.put("id", id);
    String error = validate(data);
    if (error != null) {
      throw ApiException.badRequest(error);
    }
    Map<String, Object> availability = databaseClient.verify(data);
    if (!Boolean.TRUE.equals(availability.get("ok"))) {
      throw ApiException.badRequest(String.valueOf(availability.get("message")));
    }
    apply(existing, data, false);
    existing.setUpdatedAt(Ids.nowIso());
    encrypt(existing);
    mapper.update(existing);
    databaseClient.evict(id);
    return toEntity(decrypt(mapper.findById(id)));
  }

  public SuccessResponse delete(@PathVariable String id) {
    requireAccess(id);
    dependencyService.requireInstanceDeletable(id);
    mapper.delete(id);
    databaseClient.evict(id);
    return SuccessResponse.ok();
  }

  public Map<String, Object> validateEndpoint(@RequestBody Map<String, Object> body) {
    SessionHolder.require();
    Map<String, Object> data = sanitize(body);
    // 签名基于客户端提交的原始表单（密码留空即为空），与前端本地签名保持可比
    String signature = signature(data);
    // 编辑已有实例时密码/连接地址留空表示沿用原凭据：用存储的凭据完成连接验证，但不回传
    String instanceId = Values.trim(body.get("id"), "");
    if (!instanceId.isBlank()) {
      DatabaseInstanceRecord existing = requireAccess(instanceId);
      if (Values.blank(data.get("password")) || cryptoService.isMasked(Values.str(data.get("password"), ""))) {
        data.put("password", existing.getPassword() == null ? "" : existing.getPassword());
      }
      if (Values.blank(data.get("username"))) {
        data.put("username", existing.getUsername() == null ? "" : existing.getUsername());
      }
      if (keepOriginalConnectionUri(Values.str(data.get("connectionUri"), ""), existing)) {
        data.put("connectionUri", existing.getConnectionUri() == null ? "" : existing.getConnectionUri());
      }
    }
    String error = validate(data);
    if (error != null) {
      throw new ApiException(400, error);
    }
    Map<String, Object> result = new LinkedHashMap<>(databaseClient.verify(data));
    if (!Boolean.TRUE.equals(result.get("ok"))) {
      throw ApiException.badRequest(String.valueOf(result.get("message")));
    }
    result.put("signature", signature);
    result.remove("ok");
    return result;
  }

  public Map<String, Object> schema(@PathVariable String id) {
    return databaseClient.schema(toRuntime(requireAccess(id)));
  }

  public Map<String, Object> preview(@PathVariable String id, @RequestParam(value = "name", required = false) String name, @RequestBody(required = false) Map<String, Object> body) {
    DatabaseInstanceRecord record = requireAccess(id);
    String target = name;
    if ((target == null || target.isBlank()) && body != null) {
      target = Values.trim(body.get("name"), "");
    }
    if (target == null || target.isBlank()) {
      throw ApiException.badRequest("缺少要预览的表名或 Key 名");
    }
    return databaseClient.preview(toRuntime(record), target);
  }

  public Map<String, Object> query(@PathVariable String id, @RequestBody Map<String, Object> body) {
    DatabaseInstanceRecord record = requireAccess(id);
    String query = Values.trim(body.get("query"), "");
    return databaseClient.query(toRuntime(record), query, List.of());
  }

  public Map<String, Object> getSemantic(@PathVariable String id) {
    DatabaseInstanceRecord record = requireAccess(id);
    Map<String, Object> stored = SemanticModels.sanitizeSemanticModel(JsonColumns.object(record.getSemanticModel()));
    if (stored != null && !Values.list(stored.get("entities")).isEmpty()) {
      return stored;
    }
    Map<String, Object> schema = databaseClient.schema(toRuntime(record));
    return SemanticModels.deriveSnapshot(schema, SemanticModels.effectiveMappings(JsonColumns.object(record.getMetricMappings()), stored));
  }

  public Map<String, Object> generateSemantic(@PathVariable String id, @RequestBody(required = false) Map<String, Object> body) {
    DatabaseInstanceRecord record = requireAccess(id);
    Map<String, Object> schema = databaseClient.schema(toRuntime(record));
    Map<String, Object> mappings = SemanticModels.effectiveMappings(JsonColumns.object(record.getMetricMappings()), JsonColumns.object(record.getSemanticModel()));
    Map<String, Object> current = SemanticModels.sanitizeSemanticModel(JsonColumns.object(record.getSemanticModel()));
    if (current == null) {
      current = SemanticModels.deriveSnapshot(schema, mappings);
    }
    String tableName = body == null ? "" : Values.trim(body.get("collection"), "");
    List<Object> collections = Values.list(schema.get("collections"));
    if (tableName.isBlank()) {
      tableName = collections.stream()
          .map(Jsons::map)
          .filter(item -> "table".equals(item.get("category")))
          .map(item -> String.valueOf(item.get("name")))
          .findFirst()
          .orElse("");
    }
    if (tableName.isBlank()) {
      throw ApiException.badRequest("当前实例没有可生成语义的表");
    }
    String selectedTable = tableName;
    Map<String, Object> selected = collections.stream().map(Jsons::map).filter(item -> selectedTable.equals(item.get("name"))).findFirst()
        .orElseThrow(() -> ApiException.notFound("选中的表不存在"));
    Map<String, Object> generated = SemanticModels.buildEntity(selected, mappings);
    List<Object> entities = new ArrayList<>();
    for (Object item : Values.list(current.get("entities"))) {
      Map<String, Object> entity = Jsons.map(item);
      if (!tableName.equals(entity.get("table"))) {
        entities.add(entity);
      }
    }
    entities.add(generated);
    current.put("entities", entities);
    current.put("source", "generated");
    current.put("updatedAt", Ids.nowIso());
    current.put("message", "已基于 " + tableName + " 的库表结构生成语义草稿。");
    if (body != null && Boolean.TRUE.equals(body.get("persist"))) {
      record.setSemanticModel(JsonColumns.writeObject(current));
      record.setUpdatedAt(Ids.nowIso());
      updateCredentialsOnly(record);
    }
    return current;
  }

  public Map<String, Object> putSemantic(@PathVariable String id, @RequestBody Map<String, Object> body) {
    DatabaseInstanceRecord record = requireAccess(id);
    Map<String, Object> semanticModel = SemanticModels.sanitizeSemanticModel(body.getOrDefault("semanticModel", body));
    if (semanticModel == null) {
      throw ApiException.badRequest("语义模型格式不正确。");
    }
    semanticModel.put("source", "manual");
    semanticModel.put("updatedAt", Ids.nowIso());
    record.setSemanticModel(JsonColumns.writeObject(semanticModel));
    record.setMetricMappings(JsonColumns.writeObject(SemanticModels.mappingsFromSemantic(semanticModel)));
    record.setUpdatedAt(Ids.nowIso());
    updateCredentialsOnly(record);
    return semanticModel;
  }

  public MetricMappingsResponse getMappings(@PathVariable String id) {
    DatabaseInstanceRecord record = requireAccess(id);
    return new MetricMappingsResponse(SemanticModels.sanitizeMappings(JsonColumns.object(record.getMetricMappings())));
  }

  public DatabaseInstanceResponse putMappings(@PathVariable String id, @RequestBody Map<String, Object> body) {
    DatabaseInstanceRecord record = requireAccess(id);
    if ("redis".equals(record.getType())) {
      throw ApiException.badRequest("Redis 实例不支持指标映射");
    }
    Map<String, Object> mappings = SemanticModels.sanitizeMappings(body.getOrDefault("metricMappings", body));
    Map<String, Object> schema = databaseClient.schema(toRuntime(record));
    Map<String, Object> semanticModel = SemanticModels.deriveSnapshot(schema, mappings);
    record.setMetricMappings(JsonColumns.writeObject(mappings));
    record.setSemanticModel(JsonColumns.writeObject(semanticModel));
    record.setUpdatedAt(Ids.nowIso());
    updateCredentialsOnly(record);
    return toEntity(decrypt(mapper.findById(id)));
  }

  public DatabaseInstanceRecord requireAccess(String id) {
    SessionContext session = SessionHolder.require();
    DatabaseInstanceRecord record = getDecrypted(id);
    String workspaceId = record.getWorkspaceId() == null ? "default-workspace" : record.getWorkspaceId();
    if (!workspaceId.equals(session.getWorkspaceId())) {
      throw ApiException.forbidden("Forbidden");
    }
    return record;
  }

  public DatabaseInstanceRecord getDecrypted(String id) {
    DatabaseInstanceRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("数据库实例不存在");
    }
    return decrypt(record);
  }

  public Map<String, Object> toRuntime(DatabaseInstanceRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("name", record.getName());
    map.put("type", record.getType());
    map.put("connectionUri", record.getConnectionUri());
    map.put("username", record.getUsername() == null ? "" : record.getUsername());
    map.put("password", record.getPassword() == null ? "" : record.getPassword());
    List<String> enabledTables = enabledTablesOf(record);
    if (!enabledTables.isEmpty()) {
      map.put("enabledTables", enabledTables);
    }
    return map;
  }

  /** 实例开放表白名单；空列表 = 未配置（不限制），由执行漏斗读取 */
  public List<String> enabledTablesOf(DatabaseInstanceRecord record) {
    List<String> tables = normalizeEnabledTables(record.getEnabledTables());
    return tables;
  }

  private List<String> normalizeEnabledTables(Object value) {
    LinkedHashSet<String> out = new LinkedHashSet<>();
    // 输入两种形态：请求体的 List<String>，或 DB 列的 JSON 字符串（须先解析，convertValue 不吃文本）
    List<?> items;
    if (value instanceof Collection<?> collection) {
      items = new ArrayList<>(collection);
    } else if (value instanceof String text) {
      String trimmed = text.trim();
      if (trimmed.isEmpty() || "null".equals(trimmed)) {
        items = List.of();
      } else {
        items = Jsons.read(trimmed, new com.fasterxml.jackson.core.type.TypeReference<List<Object>>() {});
      }
    } else {
      items = Values.list(value);
    }
    if (items != null) {
      for (Object item : items) {
        String name = Values.trim(item, "");
        if (!name.isEmpty()) {
          out.add(name);
        }
      }
    }
    return new ArrayList<>(out);
  }

  /** 表开放配置单独保存（结构浏览面板的激活勾选），不影响连接信息校验；requireAccess 返回解密后的记录，须走加密更新避免明文凭据落库 */
  public DatabaseInstanceResponse setEnabledTables(String id, Object tables) {
    DatabaseInstanceRecord record = requireAccess(id);
    List<String> enabled = normalizeEnabledTables(tables);
    record.setEnabledTables(enabled.isEmpty() ? null : JsonColumns.writeList(enabled));
    record.setUpdatedAt(Ids.nowIso());
    updateCredentialsOnly(record);
    return get(id);
  }

  /** 面向 AI 取数的 schema 视图：配置了开放表时只保留白名单内的集合 */
  public Map<String, Object> filterSchemaToEnabled(DatabaseInstanceRecord record, Map<String, Object> schema) {
    List<String> enabled = enabledTablesOf(record);
    if (enabled.isEmpty() || schema == null) {
      return schema;
    }
    Set<String> allowed = new HashSet<>();
    for (String name : enabled) {
      allowed.add(name.toLowerCase(Locale.ROOT));
    }
    Map<String, Object> filtered = new LinkedHashMap<>(schema);
    List<Object> collections = new ArrayList<>();
    for (Object item : Values.list(schema.get("collections"))) {
      Map<String, Object> collection = Jsons.map(item);
      if (allowed.contains(Values.trim(collection.get("name"), "").toLowerCase(Locale.ROOT))) {
        collections.add(collection);
      }
    }
    filtered.put("collections", collections);
    return filtered;
  }

  public DatabaseInstanceResponse toEntity(DatabaseInstanceRecord record) {
    DatabaseInstanceSummary summary = toSummary(record);
    return new DatabaseInstanceResponse(
        summary.id(), summary.name(), summary.type(), cryptoService.maskSecret(summary.connectionUri()), summary.connectionUriDisplay(), summary.ownerId(), summary.workspaceId(),
        summary.metricMappings(), summary.semanticModel(), summary.enabledTables(), summary.createdAt(), summary.updatedAt(),
        record.getUsername() == null ? "" : record.getUsername(),
        cryptoService.maskSecret(record.getPassword())
    );
  }

  private Map<String, Object> entityMap(DatabaseInstanceRecord record) {
    DatabaseInstanceResponse entity = toEntity(record);
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", entity.id());
    map.put("name", entity.name());
    map.put("type", entity.type());
    map.put("connectionUri", entity.connectionUri());
    map.put("ownerId", entity.ownerId());
    map.put("workspaceId", entity.workspaceId());
    map.put("metricMappings", entity.metricMappings());
    map.put("enabledTables", entity.enabledTables());
    if (entity.semanticModel() != null) {
      map.put("semanticModel", entity.semanticModel());
    }
    map.put("createdAt", entity.createdAt());
    map.put("updatedAt", entity.updatedAt());
    map.put("username", entity.username());
    map.put("password", entity.password());
    return map;
  }

  public DatabaseInstanceSummary toSummary(DatabaseInstanceRecord record) {
    // connectionUri 仍回传掩码（更新请求以掩码表示沿用原值）；display 是脱敏展示地址。
    // 坏密文（如换过密钥的历史数据）只丢该行的展示地址，不能拖垮整个列表
    String connectionUriDisplay;
    try {
      connectionUriDisplay = toDisplayUri(cryptoService.decrypt(record.getConnectionUri()));
    } catch (Exception e) {
      connectionUriDisplay = null;
    }
    return new DatabaseInstanceSummary(
        record.getId(),
        record.getName(),
        record.getType(),
        cryptoService.maskSecret(record.getConnectionUri()),
        connectionUriDisplay,
        record.getOwnerId() == null ? "default-user" : record.getOwnerId(),
        record.getWorkspaceId() == null ? "default-workspace" : record.getWorkspaceId(),
        SemanticModels.sanitizeMappings(JsonColumns.object(record.getMetricMappings())),
        SemanticModels.sanitizeSemanticModel(JsonColumns.object(record.getSemanticModel())),
        enabledTablesOf(record).isEmpty() ? null : enabledTablesOf(record),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  /** 提交值等于脱敏展示地址（未修改回填值）时沿用存储原地址；existing 需为解密后的记录。 */
  private boolean keepOriginalConnectionUri(String submitted, DatabaseInstanceRecord existing) {
    if (submitted.isBlank() || cryptoService.isMasked(submitted)) {
      return true;
    }
    return submitted.equals(toDisplayUri(existing.getConnectionUri()));
  }

  private String toDisplayUri(String connectionUri) {
    if (connectionUri == null || connectionUri.isBlank()) {
      return "";
    }
    Matcher matcher = MONGO_URI_USERINFO.matcher(connectionUri);
    if (!matcher.matches()) {
      return connectionUri;
    }
    String userinfo = matcher.group(2);
    int separator = userinfo.indexOf(':');
    String safeUserinfo = separator >= 0 ? userinfo.substring(0, separator + 1) + "***" : "***";
    return matcher.group(1) + safeUserinfo + "@" + matcher.group(3);
  }

  private DatabaseInstanceRecord decrypt(DatabaseInstanceRecord record) {
    record.setPassword(cryptoService.decrypt(record.getPassword()));
    record.setConnectionUri(cryptoService.decrypt(record.getConnectionUri()));
    return record;
  }

  private void encrypt(DatabaseInstanceRecord record) {
    record.setPassword(cryptoService.encrypt(record.getPassword() == null ? "" : record.getPassword()));
    record.setConnectionUri(cryptoService.encrypt(record.getConnectionUri()));
  }

  /**
   * requireAccess 返回的是解密后的 record，直接 update 会把凭据明文落库；
   * 这类只改语义/映射的更新必须先重新加密凭据字段。
   */
  private void updateCredentialsOnly(DatabaseInstanceRecord record) {
    encrypt(record);
    mapper.update(record);
    decrypt(record);
  }

  private Map<String, Object> sanitize(Map<String, Object> input) {
    Map<String, Object> data = new LinkedHashMap<>();
    String type = Values.trim(input.get("type"), "mysql");
    if (!TYPES.contains(type)) {
      throw ApiException.badRequest("不支持的数据源类型：" + type + "（可选：" + String.join("/", TYPES) + "）");
    }
    boolean mongo = "mongo".equals(type);
    data.put("name", Values.trim(input.get("name"), ""));
    data.put("type", type);
    data.put("connectionUri", Values.trim(input.get("connectionUri"), ""));
    data.put("username", mongo ? "" : Values.trim(input.get("username"), ""));
    data.put("password", mongo ? "" : Values.str(input.get("password"), ""));
    data.put("metricMappings", SemanticModels.sanitizeMappings(input.get("metricMappings")));
    data.put("semanticModel", SemanticModels.sanitizeSemanticModel(input.get("semanticModel")));
    data.put("enabledTables", normalizeEnabledTables(input.get("enabledTables")));
    return data;
  }

  private String validate(Map<String, Object> data) {
    if (Values.blank(data.get("name"))) return "请输入实例名称";
    if (Values.blank(data.get("connectionUri"))) return "请输入连接地址";
    String type = String.valueOf(data.get("type"));
    if (("mysql".equals(type) || "pgsql".equals(type)) && Values.blank(data.get("username"))) {
      return "SQL 数据库用户名不能为空";
    }
    try {
      String uri = String.valueOf(data.get("connectionUri"));
      if ("mysql".equals(type) && !uri.startsWith("jdbc:mysql://")) {
        return "连接地址格式不正确，应以 jdbc:mysql:// 开头";
      }
      if ("pgsql".equals(type) && !uri.startsWith("jdbc:postgresql://")) {
        return "连接地址格式不正确，应以 jdbc:postgresql:// 开头";
      }
      if ("mongo".equals(type) && !uri.startsWith("mongodb")) {
        return "连接地址格式不正确，应以 mongodb:// 或 mongodb+srv:// 开头";
      }
      if ("mysql".equals(type) || "pgsql".equals(type)) {
        URI parsed = URI.create(uri.replaceFirst("^jdbc:", ""));
        String database = parsed.getPath() == null ? "" : parsed.getPath().replaceFirst("^/+", "");
        if (parsed.getHost() == null || parsed.getPort() <= 0 || database.isBlank()) {
          return "连接地址中缺少 host、port 或 database 信息";
        }
      }
    } catch (Exception e) {
      return e.getMessage() == null ? "连接地址格式不正确" : e.getMessage();
    }
    return null;
  }

  private String signature(Map<String, Object> data) {
    // 用 LinkedHashMap 固定键序并与前端 getDatabaseInstanceValidationSignature 的字段顺序一致，
    // 密码统一掩码（Map.of 的迭代顺序随 JVM 随机，字符串比对会漂移）
    Map<String, Object> signed = new LinkedHashMap<>();
    signed.put("name", data.get("name"));
    signed.put("type", data.get("type"));
    signed.put("connectionUri", data.get("connectionUri"));
    signed.put("username", data.getOrDefault("username", ""));
    signed.put("password", cryptoService.maskSecret(Values.str(data.getOrDefault("password", ""), "")));
    return Jsons.write(signed);
  }

  private Map<String, Object> merge(Map<String, Object> existing, Map<String, Object> body) {
    Map<String, Object> merged = new LinkedHashMap<>(existing);
    merged.putAll(body);
    return merged;
  }

  private void apply(DatabaseInstanceRecord record, Map<String, Object> data, boolean creating) {
    record.setName(String.valueOf(data.get("name")));
    record.setType(String.valueOf(data.get("type")));
    record.setConnectionUri(String.valueOf(data.get("connectionUri")));
    record.setUsername(String.valueOf(data.getOrDefault("username", "")));
    record.setPassword(String.valueOf(data.getOrDefault("password", "")));
    record.setMetricMappings(JsonColumns.writeObject(data.getOrDefault("metricMappings", Map.of())));
    Object semantic = data.get("semanticModel");
    record.setSemanticModel(semantic == null ? null : JsonColumns.writeObject(semantic));
    List<String> enabled = normalizeEnabledTables(data.get("enabledTables"));
    record.setEnabledTables(enabled.isEmpty() ? null : JsonColumns.writeList(enabled));
    if (creating && record.getOwnerId() == null) {
      record.setOwnerId("default-user");
    }
    if (creating && record.getWorkspaceId() == null) {
      record.setWorkspaceId("default-workspace");
    }
  }
}
