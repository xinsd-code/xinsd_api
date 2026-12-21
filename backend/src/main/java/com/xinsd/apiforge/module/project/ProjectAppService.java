package com.xinsd.apiforge.module.project;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.access.ApiForgeKeyMapper;
import com.xinsd.apiforge.module.access.ApiForgeKeyService.Gate;
import com.xinsd.apiforge.module.official.OfficialApiRecord;
import com.xinsd.apiforge.module.official.OfficialApiService;
import com.xinsd.apiforge.security.SessionHolder;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class ProjectAppService {
  public static final String HEADER = "api-forge-key";

  private static final SecureRandom RANDOM = new SecureRandom();

  private final ProjectAppMapper mapper;
  private final ProjectAppApiMapper apiMapper;
  private final OfficialApiService officialApiService;
  private final ApiForgeKeyMapper apiForgeKeyMapper;

  public ProjectAppService(
      ProjectAppMapper mapper,
      ProjectAppApiMapper apiMapper,
      OfficialApiService officialApiService,
      ApiForgeKeyMapper apiForgeKeyMapper
  ) {
    this.mapper = mapper;
    this.apiMapper = apiMapper;
    this.officialApiService = officialApiService;
    this.apiForgeKeyMapper = apiForgeKeyMapper;
  }

  private String workspace() { return SessionHolder.require().getWorkspaceId(); }

  public List<Map<String, Object>> list() {
    List<Map<String, Object>> result = new ArrayList<>();
    for (ProjectAppRecord record : mapper.findByWorkspace(workspace())) {
      result.add(toSummary(record));
    }
    return result;
  }

  public Map<String, Object> get(String id) {
    return toDetail(require(id));
  }

  /** 真实密钥只给内部转发用（如测试中心执行正式接口用例）；对外展示一律是 get()/list() 里的掩码值。 */
  public String tokenOf(String id) {
    return require(id).getToken();
  }

  public Map<String, Object> create(String name, String description) {
    String trimmed = requireName(name);
    String now = Ids.nowIso();
    ProjectAppRecord record = new ProjectAppRecord();
    record.setId(Ids.nanoid());
    record.setName(trimmed);
    record.setDescription(description == null ? "" : description.trim());
    record.setToken(randomToken());
    record.setEnabled(1);
    record.setWorkspaceId(workspace());
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    mapper.insert(record);
    Map<String, Object> result = toDetail(record);
    result.put("apiKey", record.getToken());
    return result;
  }

  public Map<String, Object> update(String id, String name, String description) {
    ProjectAppRecord record = require(id);
    record.setName(requireName(name));
    record.setDescription(description == null ? "" : description.trim());
    record.setUpdatedAt(Ids.nowIso());
    mapper.update(record);
    return toDetail(record);
  }

  public Map<String, Object> toggle(String id) {
    ProjectAppRecord record = require(id);
    record.setEnabled(record.getEnabled() != null && record.getEnabled() == 1 ? 0 : 1);
    record.setUpdatedAt(Ids.nowIso());
    mapper.updateEnabled(record);
    return toDetail(record);
  }

  public Map<String, Object> rotateKey(String id) {
    ProjectAppRecord record = require(id);
    record.setToken(randomToken());
    record.setUpdatedAt(Ids.nowIso());
    mapper.updateToken(record);
    Map<String, Object> result = toDetail(record);
    result.put("apiKey", record.getToken());
    return result;
  }

  public void delete(String id) {
    ProjectAppRecord record = require(id);
    apiMapper.deleteByProject(id);
    mapper.delete(record);
  }

  public Map<String, Object> addApi(String projectId, String officialApiId, Map<String, Object> body) {
    require(projectId);
    OfficialApiRecord official = officialApiService.requireRecord(officialApiId);
    if (apiMapper.find(projectId, official.getId()) != null) {
      throw ApiException.badRequest("该正式接口已在项目中");
    }
    Limits limits = limitsFor(official, body);
    String now = Ids.nowIso();
    ProjectAppApiRecord binding = new ProjectAppApiRecord();
    binding.setId(Ids.nanoid());
    binding.setProjectAppId(projectId);
    binding.setOfficialApiId(official.getId());
    binding.setQps(limits.qps());
    binding.setQpm(limits.qpm());
    binding.setDailyLimit(limits.dailyLimit());
    binding.setConcurrentLimit(limits.concurrentLimit());
    binding.setCreatedAt(now);
    binding.setUpdatedAt(now);
    apiMapper.insert(binding);
    return toApi(binding, official);
  }

  public Map<String, Object> updateApi(String projectId, String officialApiId, Map<String, Object> body) {
    require(projectId);
    ProjectAppApiRecord binding = apiMapper.find(projectId, officialApiId);
    if (binding == null) {
      throw ApiException.notFound("项目中没有该正式接口");
    }
    OfficialApiRecord official = officialApiService.requireRecord(officialApiId);
    Limits limits = limitsFor(official, body);
    binding.setQps(limits.qps());
    binding.setQpm(limits.qpm());
    binding.setDailyLimit(limits.dailyLimit());
    binding.setConcurrentLimit(limits.concurrentLimit());
    binding.setUpdatedAt(Ids.nowIso());
    apiMapper.updateLimits(binding);
    return toApi(binding, official);
  }

  public void removeApi(String projectId, String officialApiId) {
    require(projectId);
    ProjectAppApiRecord binding = apiMapper.find(projectId, officialApiId);
    if (binding == null) {
      throw ApiException.notFound("项目中没有该正式接口");
    }
    apiMapper.delete(binding.getId());
  }

  /** 项目密钥用在 /open 以外：关闭则无效，开启则无权。不是项目密钥时返回 null。 */
  public Gate rejectElsewhere(String token) {
    ProjectAppRecord app = mapper.findByToken(token);
    if (app == null) {
      return null;
    }
    return live(app) ? Gate.forbidden() : Gate.disabled();
  }

  /** 永久密钥只放行本项目已绑定的正式接口。配额在鉴权通过后的运行时过滤器执行。 */
  public Gate gateOfficial(String token, String method, String path) {
    ProjectAppRecord app = mapper.findByToken(token);
    if (app == null) {
      return apiForgeKeyMapper.findByToken(token) == null ? Gate.invalid() : Gate.forbidden();
    }
    if (!live(app)) {
      return Gate.disabled();
    }
    OfficialApiService.Match match = officialApiService.find(method, path);
    if (match == null || apiMapper.find(app.getId(), match.record().getId()) == null) {
      return Gate.forbidden();
    }
    return Gate.allowProject(app.getId());
  }

  private Limits limitsFor(OfficialApiRecord official, Map<String, Object> body) {
    Map<String, Object> payload = body == null ? Map.of() : body;
    boolean stream = officialApiService.streaming(official);
    Integer daily = limitValue(payload.get("dailyLimit"), "每日额度");
    Integer concurrent = limitValue(payload.get("concurrentLimit"), "并发上限");
    if (!stream && concurrent != null) throw ApiException.badRequest("仅流式接口支持并发上限");
    Integer qps = limitValue(payload.get("qps"), "QPS");
    Integer qpm = limitValue(payload.get("qpm"), "QPM");
    if (stream) {
      if (qps != null) {
        throw ApiException.badRequest("流式接口请配置 QPM");
      }
      return new Limits(null, qpm, daily, concurrent);
    }
    if (qpm != null) {
      throw ApiException.badRequest("非流式接口请配置 QPS");
    }
    return new Limits(qps, null, daily, null);
  }

  private Integer limitValue(Object raw, String label) {
    if (raw == null || String.valueOf(raw).isBlank()) {
      return null;
    }
    if (raw instanceof Number number) {
      double value = number.doubleValue();
      if (!Double.isFinite(value) || value < 0 || value != Math.rint(value) || value > Integer.MAX_VALUE) {
        throw ApiException.badRequest(label + " 必须是大于等于 0 的整数");
      }
      return number.intValue();
    }
    Integer parsed = Values.integerOrNull(raw);
    if (parsed == null || parsed < 0) {
      throw ApiException.badRequest(label + " 必须是大于等于 0 的整数");
    }
    return parsed;
  }

  private String requireName(String name) {
    String trimmed = name == null ? "" : name.trim();
    if (trimmed.isEmpty()) {
      throw ApiException.badRequest("项目名称不能为空");
    }
    if (trimmed.length() > 255) {
      throw ApiException.badRequest("项目名称不能超过 255 个字符");
    }
    return trimmed;
  }

  private ProjectAppRecord require(String id) {
    ProjectAppRecord record = mapper.findByIdAndWorkspace(id, workspace());
    if (record == null) {
      throw ApiException.notFound("项目应用不存在");
    }
    return record;
  }

  private Map<String, Object> toSummary(ProjectAppRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("workspaceId", record.getWorkspaceId());
    map.put("name", record.getName());
    map.put("description", record.getDescription() == null ? "" : record.getDescription());
    map.put("key", maskToken(record.getToken()));
    map.put("keyMasked", true);
    map.put("header", HEADER);
    map.put("permanent", true);
    map.put("enabled", live(record));
    map.put("apiCount", apiMapper.countByProject(record.getId()));
    map.put("createdAt", record.getCreatedAt());
    map.put("updatedAt", record.getUpdatedAt());
    return map;
  }

  private static String maskToken(String token) {
    if (token == null || token.length() <= 8) {
      return "••••••";
    }
    return token.substring(0, 4) + "••••••" + token.substring(token.length() - 4);
  }

  private Map<String, Object> toDetail(ProjectAppRecord record) {
    Map<String, Object> map = toSummary(record);
    List<Map<String, Object>> apis = new ArrayList<>();
    for (ProjectAppApiRecord binding : apiMapper.findByProject(record.getId())) {
      OfficialApiRecord official = officialApiService.requireRecord(binding.getOfficialApiId());
      apis.add(toApi(binding, official));
    }
    map.put("apis", apis);
    return map;
  }

  private Map<String, Object> toApi(ProjectAppApiRecord binding, OfficialApiRecord official) {
    boolean stream = officialApiService.streaming(official);
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", binding.getId());
    map.put("officialApiId", official.getId());
    map.put("name", official.getName());
    map.put("method", official.getMethod());
    map.put("path", official.getPath());
    map.put("externalPath", officialApiService.externalPath(official));
    map.put("sourceType", official.getSourceType());
    map.put("enabled", official.getEnabled() != null && official.getEnabled() == 1);
    map.put("stream", stream);
    map.put("qps", binding.getQps());
    map.put("qpm", binding.getQpm());
    map.put("dailyLimit", binding.getDailyLimit());
    map.put("concurrentLimit", binding.getConcurrentLimit());
    return map;
  }

  private static boolean live(ProjectAppRecord app) {
    return app.getEnabled() != null && app.getEnabled() == 1;
  }

  private static String randomToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }

  private record Limits(Integer qps, Integer qpm, Integer dailyLimit, Integer concurrentLimit) {}
}
