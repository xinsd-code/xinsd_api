package com.xinsd.apiforge.module.access;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.integration.PathMatcher;
import com.xinsd.apiforge.module.dbapi.DbApiRecord;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardRecord;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.mock.MockService;
import com.xinsd.apiforge.module.official.OfficialApiRecord;
import com.xinsd.apiforge.module.official.OfficialApiService;
import com.xinsd.apiforge.module.project.ProjectAppService;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class ApiForgeKeyService {
  public static final String HEADER = "api-forge-key";
  public static final int TTL_HOURS = 12;

  private static final SecureRandom RANDOM = new SecureRandom();

  private final ApiForgeKeyMapper mapper;
  private final MockService mockService;
  private final DbApiService dbApiService;
  private final ForwardService forwardService;
  private final OfficialApiService officialApiService;
  private final ProjectAppService projectAppService;

  public ApiForgeKeyService(
      ApiForgeKeyMapper mapper,
      MockService mockService,
      DbApiService dbApiService,
      ForwardService forwardService,
      OfficialApiService officialApiService,
      ProjectAppService projectAppService
  ) {
    this.mapper = mapper;
    this.mockService = mockService;
    this.dbApiService = dbApiService;
    this.forwardService = forwardService;
    this.officialApiService = officialApiService;
    this.projectAppService = projectAppService;
  }

  public Map<String, Object> issue(String kind, String apiId) {
    if (kind == null || kind.isBlank() || apiId == null || apiId.isBlank()) {
      throw ApiException.badRequest("kind 与 apiId 不能为空");
    }
    Granted granted = lookup(kind.trim(), apiId.trim());
    String now = Instant.now().truncatedTo(ChronoUnit.SECONDS).toString();
    mapper.deleteExpired(now);
    ApiForgeKeyRecord record = new ApiForgeKeyRecord();
    record.setId(Ids.nanoid());
    record.setToken(randomToken());
    record.setApiKind(kind.trim());
    record.setApiId(apiId.trim());
    record.setMethod(granted.method());
    record.setPath(granted.path());
    record.setCreatedAt(now);
    record.setExpiresAt(Instant.now().truncatedTo(ChronoUnit.SECONDS).plus(TTL_HOURS, ChronoUnit.HOURS).toString());
    mapper.insert(record);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("key", record.getToken());
    body.put("header", HEADER);
    body.put("expiresAt", record.getExpiresAt());
    body.put("ttlHours", TTL_HOURS);
    return body;
  }

  /** GAP-32：按来源接口撤销全部临时密钥（12h TTL 内泄露可即时止损）。 */
  public int revokeByApiId(String apiId) {
    if (apiId == null || apiId.isBlank()) {
      throw ApiException.badRequest("缺少来源接口 ID");
    }
    return mapper.deleteByApiId(apiId);
  }

    public Gate gate(String token, String kind, String method, String path) {
    if (token == null || token.isBlank()) {
      return Gate.missing();
    }
    String presented = token.trim();
    if ("official".equals(kind)) {
      // 平台内复制的 cURL 携带 12 小时临时 key：先按签发记录放行，再回落项目应用永久密钥校验
      ApiForgeKeyRecord temporary = mapper.findByToken(presented);
      if (temporary != null) {
        if (!Instant.parse(temporary.getExpiresAt()).isAfter(Instant.now())) {
          mapper.deleteById(temporary.getId());
          return Gate.invalid();
        }
        return permits(temporary.getApiKind(), temporary.getMethod(), temporary.getPath(), kind, method, path)
            ? Gate.allow()
            : Gate.forbidden();
      }
      return projectAppService.gateOfficial(presented, method, path);
    }
    Gate projectKey = projectAppService.rejectElsewhere(presented);
    if (projectKey != null) {
      return projectKey;
    }
    ApiForgeKeyRecord record = mapper.findByToken(presented);
    if (record == null) {
      return Gate.invalid();
    }
    if (!Instant.parse(record.getExpiresAt()).isAfter(Instant.now())) {
      mapper.deleteById(record.getId());
      return Gate.invalid();
    }
    if (!permits(record.getApiKind(), record.getMethod(), record.getPath(), kind, method, path)) {
      return Gate.forbidden();
    }
    return Gate.allow();
  }

  /** 密钥只放行签发时记下的种类、方法和路径。路径按运行时后缀匹配，支持 :id。 */
  public static boolean permits(
      String grantedKind,
      String grantedMethod,
      String grantedPath,
      String requestKind,
      String requestMethod,
      String requestPath
  ) {
    if (grantedKind == null || !grantedKind.equals(requestKind)) {
      return false;
    }
    if (grantedMethod == null || requestMethod == null) {
      return false;
    }
    // "*" 表示来源接口本身不限方法（如历史通配 Mock）；密钥仍绑定 kind+path，通配不扩大可访问范围（DEF-01）
    if (!"*".equals(grantedMethod) && !grantedMethod.equalsIgnoreCase(requestMethod)) {
      return false;
    }
    return PathMatcher.match(grantedPath, requestPath).matched();
  }

  private Granted lookup(String kind, String apiId) {
    return switch (kind) {
      case "mock" -> {
        MockRecord record = mockService.getRecord(apiId);
        if (record == null) {
          throw ApiException.notFound("Mock 不存在");
        }
        yield new Granted(methodOf(record.getMethod()), pathOf(record.getPath()));
      }
      case "db-api" -> {
        DbApiRecord record = dbApiService.require(apiId);
        yield new Granted(methodOf(record.getMethod()), pathOf(DbApiService.normalizeRoutePath(record.getPath())));
      }
      case "forward" -> {
        ForwardRecord record = forwardService.require(apiId);
        yield new Granted(methodOf(record.getMethod()), pathOf(ForwardService.normalizeRoutePath(record.getPath())));
      }
      // 网关对 /open 传来的路径已剥掉前缀，签发记录按同一口径存 runtimePath
      case "official" -> {
        OfficialApiRecord record = officialApiService.requireRecord(apiId);
        yield new Granted(methodOf(record.getMethod()), pathOf(officialApiService.runtimePath(record)));
      }
      default -> throw ApiException.badRequest("kind 必须是 mock、db-api、forward 或 official");
    };
  }

  private static String methodOf(String method) {
    if (method == null || method.isBlank()) {
      throw ApiException.badRequest("接口方法为空");
    }
    return method.trim().toUpperCase();
  }

  private static String pathOf(String path) {
    String value = path == null ? "" : path.trim();
    if (value.isEmpty()) {
      return "/";
    }
    return value.startsWith("/") ? value : "/" + value;
  }

  private static String randomToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return HexFormat.of().formatHex(bytes);
  }

  private record Granted(String method, String path) {}

  public record Gate(boolean allowed, int status, String error, String projectAppId) {
    public Gate(boolean allowed, int status, String error) {
      this(allowed, status, error, null);
    }

    public static Gate allow() {
      return new Gate(true, 200, null, null);
    }

    public static Gate allowProject(String projectAppId) {
      return new Gate(true, 200, null, projectAppId);
    }

    public static Gate missing() {
      return new Gate(false, 401, "缺少 api-forge-key");
    }

    public static Gate invalid() {
      return new Gate(false, 401, "api-forge-key 无效或已过期");
    }

    public static Gate disabled() {
      return new Gate(false, 401, "api-forge-key 已停用");
    }

    public static Gate forbidden() {
      return new Gate(false, 403, "api-forge-key 无权访问该接口");
    }
  }
}
