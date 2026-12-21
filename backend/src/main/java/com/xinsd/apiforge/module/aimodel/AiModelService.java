package com.xinsd.apiforge.module.aimodel;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.module.aimodel.dto.AiModelRequest;
import com.xinsd.apiforge.module.aimodel.dto.AiModelResponse;
import com.xinsd.apiforge.module.aimodel.dto.AiModelSummary;
import com.xinsd.apiforge.module.aimodel.dto.AiModelValidation;
import com.xinsd.apiforge.security.CryptoService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class AiModelService {
  private final AiModelMapper mapper;
  private final CryptoService cryptoService;
  private final LlmClient llmClient;

  public AiModelService(AiModelMapper mapper, CryptoService cryptoService, LlmClient llmClient) {
    this.mapper = mapper;
    this.cryptoService = cryptoService;
    this.llmClient = llmClient;
  }

  public List<AiModelSummary> list() {
    List<AiModelSummary> result = new ArrayList<>();
    for (AiModelRecord record : mapper.findAll()) {
      // summary 不含 authToken 明文；跳过解密，避免一行坏密文（如换过密钥的历史数据）拖垮整个列表
      result.add(toSummary(record));
    }
    return result;
  }

  @Transactional
  public AiModelSummary create(AiModelRequest request) {
    Map<String, Object> body = present(request);
    Map<String, Object> data = sanitize(body);
    String error = validate(data);
    if (error != null) {
      throw ApiException.badRequest(error);
    }
    if (Boolean.TRUE.equals(data.get("isDefault"))) {
      mapper.clearDefault(String.valueOf(data.get("modelType")));
    }
    AiModelRecord record = new AiModelRecord();
    record.setId(Ids.nanoid());
    apply(record, data);
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    encrypt(record);
    mapper.insert(record);
    return toSummary(decrypt(mapper.findById(record.getId())));
  }

  public AiModelResponse get(String id) {
    return toResponse(require(id));
  }

  public AiModelRecord defaultChat() {
    String fallback = null;
    for (AiModelRecord record : mapper.findAll()) {
      if (!"chat".equals(record.getModelType())) continue;
      if (fallback == null) fallback = record.getId();
      if (record.getIsDefault() != null && record.getIsDefault() == 1) {
        return require(record.getId());
      }
    }
    if (fallback == null) {
      throw ApiException.badRequest("请先在模型管理里配置一个对话模型");
    }
    return require(fallback);
  }

  public AiModelRecord require(String id) {
    AiModelRecord record = mapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("模型配置不存在");
    }
    return decrypt(record);
  }

  public Map<String, Object> toRuntime(AiModelRecord record) {
    AiModelResponse entity = toResponse(record);
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", entity.id());
    map.put("name", entity.name());
    map.put("modelType", entity.modelType());
    map.put("baseUrl", entity.baseUrl());
    map.put("authType", entity.authType());
    map.put("modelIds", entity.modelIds());
    map.put("defaultModelId", entity.defaultModelId());
    map.put("isDefault", entity.isDefault());
    map.put("createdAt", entity.createdAt());
    map.put("updatedAt", entity.updatedAt());
    map.put("authToken", record.getAuthToken() == null ? "" : record.getAuthToken());
    map.put("authHeaderName", entity.authHeaderName());
    return map;
  }

  @Transactional
  public AiModelSummary update(String id, AiModelRequest request) {
    Map<String, Object> body = present(request);
    AiModelRecord existing = require(id);
    Map<String, Object> merged = toRuntime(existing);
    merged.putAll(body);
    // 详情接口不再回传明文 Token：提交掩码或空串表示沿用原 Token
    if (!body.containsKey("authToken") || Values.blank(merged.get("authToken"))
        || cryptoService.isMasked(Values.str(merged.get("authToken"), ""))) {
      merged.put("authToken", existing.getAuthToken() == null ? "" : existing.getAuthToken());
    }
    Map<String, Object> data = sanitize(merged);
    String error = validate(data);
    if (error != null) {
      throw ApiException.badRequest(error);
    }
    if (Boolean.TRUE.equals(data.get("isDefault"))) {
      mapper.clearDefault(String.valueOf(data.get("modelType")));
    }
    apply(existing, data);
    existing.setUpdatedAt(Ids.nowIso());
    encrypt(existing);
    mapper.update(existing);
    return toSummary(decrypt(mapper.findById(id)));
  }

  public void delete(String id) {
    AiModelRecord existing = mapper.findById(id);
    if (existing == null) {
      throw ApiException.notFound("模型配置不存在");
    }
    // 模型没有落库的静态引用（编排/nl2data 等按请求选择），但运行分析、正式接口诊断依赖「存在可用的对话模型」
    if ("chat".equals(existing.getModelType())) {
      long chatCount = mapper.findAll().stream().filter(record -> "chat".equals(record.getModelType())).count();
      if (chatCount <= 1) {
        throw ApiException.badRequest("该模型是当前唯一的对话模型，运行分析、接口诊断等功能仍在使用，无法删除。请先新增其他对话模型。");
      }
    }
    // GAP-39b：embedding 与 chat 同口径的最后一个删除保护
    if ("embedding".equals(existing.getModelType())) {
      long embeddingCount = mapper.findAll().stream().filter(record -> "embedding".equals(record.getModelType())).count();
      if (embeddingCount <= 1) {
        throw ApiException.badRequest("该模型是当前唯一的 Embedding 模型，相关功能仍在使用，无法删除。请先新增其他 Embedding 模型。");
      }
    }
    if (mapper.delete(id) == 0) {
      throw ApiException.notFound("模型配置不存在");
    }
  }

  public AiModelValidation validate(AiModelRequest request) {
    Map<String, Object> body = present(request);
    Map<String, Object> data = sanitize(body);
    // 编辑已有模型时 Token 留空/掩码表示沿用原值：用存储的 Token 完成校验，但不回传
    String profileId = request.id() == null ? "" : request.id().trim();
    if (!profileId.isBlank()
        && (Values.blank(data.get("authToken")) || cryptoService.isMasked(Values.str(data.get("authToken"), "")))) {
      String storedToken = require(profileId).getAuthToken();
      data.put("authToken", storedToken == null ? "" : storedToken);
    }
    String error = validate(data);
    if (error != null) {
      throw new ApiException(400, error);
    }
    Map<String, Object> result = new LinkedHashMap<>(llmClient.verify(data));
    Map<String, Object> signed = new LinkedHashMap<>(data);
    signed.put("authToken", cryptoService.maskSecret(Values.str(data.get("authToken"), "")));
    result.put("signature", Jsons.write(signed));
    if (!Boolean.TRUE.equals(result.get("ok"))) {
      // 校验失败无 signature 可返回（签名仅成功路径产出），失败信息经异常透出
      throw new ApiException(400, String.valueOf(result.get("message")));
    }
    return new AiModelValidation(true, result.get("message"), result.get("signature"));
  }

  private Map<String, Object> present(AiModelRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.id() != null) body.put("id", request.id());
    if (request.name() != null) body.put("name", request.name());
    if (request.modelType() != null) body.put("modelType", request.modelType());
    if (request.baseUrl() != null) body.put("baseUrl", request.baseUrl());
    if (request.authType() != null) body.put("authType", request.authType());
    if (request.authToken() != null) body.put("authToken", request.authToken());
    if (request.authHeaderName() != null) body.put("authHeaderName", request.authHeaderName());
    if (request.modelIds() != null) body.put("modelIds", request.modelIds());
    if (request.defaultModelId() != null) body.put("defaultModelId", request.defaultModelId());
    if (request.isDefault() != null) body.put("isDefault", request.isDefault());
    return body;
  }

  public AiModelResponse toResponse(AiModelRecord record) {
    AiModelSummary summary = toSummary(record);
    return new AiModelResponse(
        summary.id(), summary.name(), summary.modelType(), summary.baseUrl(), summary.authType(),
        summary.modelIds(), summary.defaultModelId(), summary.isDefault(), summary.createdAt(), summary.updatedAt(),
        cryptoService.maskSecret(record.getAuthToken()),
        record.getAuthHeaderName() == null ? "" : record.getAuthHeaderName()
    );
  }

  private AiModelSummary toSummary(AiModelRecord record) {
    return new AiModelSummary(
        record.getId(),
        record.getName(),
        record.getModelType(),
        record.getBaseUrl(),
        record.getAuthType(),
        JsonColumns.list(record.getModelIds()),
        record.getDefaultModelId() == null ? "" : record.getDefaultModelId(),
        record.getIsDefault() != null && record.getIsDefault() == 1,
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private Map<String, Object> sanitize(Map<String, Object> input) {
    Set<String> modelIds = new LinkedHashSet<>();
    for (Object item : Values.list(input.get("modelIds"))) {
      String id = Values.trim(item, "");
      if (!id.isBlank()) {
        modelIds.add(id);
      }
    }
    String defaultModelId = Values.trim(input.get("defaultModelId"), "");
    if (!modelIds.contains(defaultModelId)) {
      defaultModelId = modelIds.stream().findFirst().orElse("");
    }
    String authType = Values.trim(input.get("authType"), "bearer");
    if (!Set.of("none", "bearer", "custom-header").contains(authType)) {
      authType = "bearer";
    }
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("name", Values.trim(input.get("name"), ""));
    data.put("modelType", "embedding".equals(input.get("modelType")) ? "embedding" : "chat");
    data.put("baseUrl", LlmClient.normalizeBaseUrl(Values.trim(input.get("baseUrl"), "")));
    data.put("authType", authType);
    data.put("authToken", Values.trim(input.get("authToken"), ""));
    data.put("authHeaderName", Values.trim(input.get("authHeaderName"), ""));
    data.put("modelIds", new ArrayList<>(modelIds));
    data.put("defaultModelId", defaultModelId);
    data.put("isDefault", Boolean.TRUE.equals(input.get("isDefault")));
    return data;
  }

  private String validate(Map<String, Object> data) {
    if (Values.blank(data.get("name"))) return "模型名称不能为空";
    if (Values.blank(data.get("baseUrl"))) return "Base URL 不能为空";
    if (Values.list(data.get("modelIds")).isEmpty()) return "请至少配置一个 Model ID";
    if (Values.blank(data.get("defaultModelId"))) return "请选择默认 Model ID";
    String authType = String.valueOf(data.get("authType"));
    if ("bearer".equals(authType) && Values.blank(data.get("authToken"))) return "Bearer Token 不能为空";
    if ("custom-header".equals(authType)) {
      if (Values.blank(data.get("authHeaderName"))) return "自定义鉴权 Header 名称不能为空";
      if (Values.blank(data.get("authToken"))) return "自定义鉴权值不能为空";
    }
    return null;
  }

  private void apply(AiModelRecord record, Map<String, Object> data) {
    record.setName(String.valueOf(data.get("name")));
    record.setModelType(String.valueOf(data.get("modelType")));
    record.setBaseUrl(String.valueOf(data.get("baseUrl")));
    record.setAuthType(String.valueOf(data.get("authType")));
    record.setAuthToken(String.valueOf(data.getOrDefault("authToken", "")));
    record.setAuthHeaderName(String.valueOf(data.getOrDefault("authHeaderName", "")));
    record.setModelIds(JsonColumns.writeList(data.get("modelIds")));
    record.setDefaultModelId(String.valueOf(data.get("defaultModelId")));
    record.setIsDefault(Boolean.TRUE.equals(data.get("isDefault")) ? 1 : 0);
  }

  private AiModelRecord decrypt(AiModelRecord record) {
    record.setAuthToken(cryptoService.decrypt(record.getAuthToken()));
    return record;
  }

  private void encrypt(AiModelRecord record) {
    record.setAuthToken(cryptoService.encrypt(record.getAuthToken() == null ? "" : record.getAuthToken()));
  }
}
