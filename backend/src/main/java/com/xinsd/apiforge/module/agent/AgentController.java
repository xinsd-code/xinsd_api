package com.xinsd.apiforge.module.agent;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.integration.SqlSupport;
import com.xinsd.apiforge.module.agent.AgentAccess.FieldError;
import com.xinsd.apiforge.module.agent.AgentAccess.Grant;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientRequest;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.mock.*;
import com.xinsd.apiforge.module.mock.dto.MockRequest;
import java.net.URI;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/agent/v1")
public class AgentController {
  private static final Map<String, String> TABLES =
      Map.of(
          "datasources",
          "database_instances",
          "mocks",
          "mock_apis",
          "clients",
          "api_clients",
          "db-apis",
          "db_apis",
          "forwards",
          "api_forwards");
  private final JdbcTemplate db;
  private final AgentAccess access;
  private final DatabaseInstanceService sources;
  private final DbApiService queries;
  private final MockService mocks;
  private final MockRuntime renderer;
  private final ApiClientService clients;
  private final ForwardService forwards;
  private final URI base;

  AgentController(
      JdbcTemplate db,
      AgentAccess access,
      DatabaseInstanceService sources,
      DbApiService queries,
      MockService mocks,
      MockRuntime renderer,
      ApiClientService clients,
      ForwardService forwards,
      @Value("${app.public-base-url}") URI base) {
    this.db = db;
    this.access = access;
    this.sources = sources;
    this.queries = queries;
    this.mocks = mocks;
    this.renderer = renderer;
    this.clients = clients;
    this.forwards = forwards;
    this.base = base;
  }

  @GetMapping("/{kind}")
  public List<Map<String, Object>> list(
      @RequestHeader(value = "Authorization", required = false) String auth,
      @PathVariable String kind) {
    Grant g = access.authenticate(auth);
    g.require(kind, null);
    return db.queryForList(
        "SELECT id,name FROM "
            + TABLES.get(kind)
            + " WHERE COALESCE(workspace_id,'default-workspace')=? ORDER BY name,id",
        g.workspace());
  }

  @GetMapping("/datasources/{id}/schema")
  public Map<String, Object> schema(
      @RequestHeader(value = "Authorization", required = false) String auth,
      @PathVariable String id) {
    Grant g = access.authenticate(auth);
    g.require("datasources", "trial");
    var source = sources.requireAccess(id);
    return select(
        sources.filterSchemaToEnabled(source, sources.schema(id)), "collections", "engine");
  }

  @PostMapping("/{kind}")
  @ResponseStatus(HttpStatus.CREATED)
  public Map<String, Object> create(
      @RequestHeader(value = "Authorization", required = false) String auth,
      @RequestHeader(value = "Idempotency-Key", required = false) String key,
      @PathVariable String kind,
      @RequestBody Map<String, Object> body) {
    Grant g = access.authenticate(auth);
    g.require(kind, "write");
    if ("datasources".equals(kind)) g.require(kind, "trial"); // create 自带验连
    if (Set.of("db-apis", "forwards").contains(kind)
        || ("mocks".equals(kind) && !Boolean.FALSE.equals(body.get("enabled"))))
      g.require(kind, "publish");
    return access.createOnce(g, key, kind, body, () -> save(g, kind, new LinkedHashMap<>(body)));
  }

  private Map<String, Object> save(Grant g, String kind, Map<String, Object> b) {
    required(b, "name");
    b.put("apiGroup", "agent-" + g.workspace());
    switch (kind) {
      case "datasources" -> {
        required(b, "connectionUri");
        com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceResponse source;
        try {
          source = Objects.requireNonNull(sources.create(b).getBody());
        } catch (ApiException error) {
          if (error.getStatus() != 400) throw error;
          throw new FieldError("connectionUri/username/password");
        }
        return Map.of(
            "id", source.id(), "type", source.type(), "state", "saved", "connected", true);
      }
      case "db-apis" -> {
        checkQuery(g, b);
        var result = Objects.requireNonNull(queries.create(b).getBody());
        return savedRoute(result, "/db-api");
      }
      case "mocks" -> {
        if (b.containsKey("action") || b.containsKey("id")) throw new FieldError("action/id");
        if (Boolean.TRUE.equals(b.get("isStream"))) throw new FieldError("isStream");
        var mock = mocks.create(Jsons.MAPPER.convertValue(b, MockRequest.class));
        return Map.of(
            "id",
            mock.id(),
            "method",
            mock.method(),
            "path",
            "/mock" + mock.path(),
            "state",
            mock.enabled() ? "live" : "disabled",
            "published",
            false);
      }
      case "clients" -> {
        String mockId = b.containsKey("mockId") ? required(b, "mockId") : null;
        b.remove("mockId");
        if (mockId != null) {
          own(g, "mocks", mockId);
          var mock = mocks.get(mockId);
          if (!mock.enabled() || !mock.path().matches("/[A-Za-z0-9_/-]+"))
            throw new FieldError("mockId");
          b.put("url", base.resolve("/mock" + mock.path()).toString());
          b.put("method", mock.method());
        } else externalUrl(b.get("url"));
        var client = clients.create(Jsons.MAPPER.convertValue(b, ApiClientRequest.class));
        if (mockId != null)
          db.update("UPDATE api_clients SET agent_mock_id=? WHERE id=?", mockId, client.id());
        return Map.of("id", client.id(), "state", "saved", "upstreamCalled", false);
      }
      case "forwards" -> {
        checkForward(g, b);
        var result = Objects.requireNonNull(forwards.create(b).getBody());
        return savedRoute(result, "/api-forward");
      }
      default -> throw new FieldError("resource");
    }
  }

  private Map<String, Object> savedRoute(Map<String, Object> r, String prefix) {
    return Map.of(
        "id",
        r.get("id"),
        "method",
        r.get("method"),
        "path",
        prefix + r.get("path"),
        "state",
        "live",
        "published",
        false,
        "version",
        0);
  }

  @PostMapping("/{kind}/trial")
  public Map<String, Object> trial(
      @RequestHeader(value = "Authorization", required = false) String auth,
      @PathVariable String kind,
      @RequestBody Map<String, Object> b)
      throws InterruptedException {
    Grant g = access.authenticate(auth);
    g.require(kind, "trial");
    var config = obj(b, "config");
    var params = obj(b, "runParams");
    if (params.keySet().stream().anyMatch(key -> key.startsWith("$")))
      throw new FieldError("runParams");
    Map<String, Object> result;
    switch (kind) {
      case "datasources" ->
          result =
              select(
                  sources.validateEndpoint(
                      select(config, "name", "type", "connectionUri", "username", "password")),
                  "ok");
      case "db-apis" -> {
        checkQuery(g, config);
        result =
            select(
                queries.execute(Map.of("config", config, "runParams", params, "previewLimit", 50)),
                "rows",
                "columns",
                "summary");
      }
      case "forwards" -> {
        checkForward(g, config);
        result =
            select(
                forwards.executeRuntime(
                    select(
                        config,
                        "targetId",
                        "targetType",
                        "customParams",
                        "paramBindings",
                        "orchestration"),
                    params),
                "status",
                "data");
      }
      case "clients" -> {
        String id = required(b, "id");
        target(g, "api-client", id, "trial");
        result =
            select(
                forwards.executeRuntime(Map.of("targetType", "api-client", "targetId", id), params),
                "status",
                "data");
      }
      case "mocks" -> {
        String id = required(b, "id");
        own(g, kind, id);
        var record = mocks.getRecord(id);
        var match =
            MockRuntime.find(
                List.of(record),
                required(b, "method"),
                required(b, "path"),
                strings(obj(b, "headers")),
                strings(params),
                b.get("body"));
        if (match == null) throw new ApiException(422, "样例请求未匹配");
        if (record.getIsStream() != null && record.getIsStream() == 1)
          throw new FieldError("isStream");
        var response = renderer.respond(record, match.pathParams(), List.of(), match.scenario());
        result = new LinkedHashMap<>();
        result.put("status", response.getStatusCode().value());
        result.put("data", response.getBody());
      }
      default -> throw new FieldError("resource");
    }
    return Map.of("state", "tested", "result", result);
  }

  @Transactional
  @PostMapping("/{kind}/{id}/publish")
  public Map<String, Object> publish(
      @RequestHeader(value = "Authorization", required = false) String auth,
      @PathVariable String kind,
      @PathVariable String id) {
    Grant g = access.authenticate(auth);
    g.require(kind, "publish");
    own(g, kind, id);
    Map<String, Object> version;
    switch (kind) {
      case "db-apis" -> {
        checkQuery(g, queries.get(id));
        version = queries.publishVersion(id, "Agent");
      }
      case "forwards" -> {
        checkForward(g, forwards.get(id));
        version = forwards.publishVersion(id, "Agent");
      }
      case "clients" -> {
        checkClient(g, id, null);
        version = clients.publishVersion(id, "Agent");
      }
      default -> throw new FieldError("resource");
    }
    return Map.of(
        "id", id, "version", version.get("version"), "state", "published", "published", true);
  }

  private void own(Grant g, String kind, String id) {
    g.require(kind, null);
    Integer count =
        db.queryForObject(
            "SELECT COUNT(*) FROM "
                + TABLES.get(kind)
                + " WHERE id=? AND COALESCE(workspace_id,'default-workspace')=?",
            Integer.class,
            id,
            g.workspace());
    if (!Integer.valueOf(1).equals(count)) throw ApiException.forbidden("资源不可访问");
  }

  private void checkQuery(Grant g, Map<String, Object> config) {
    own(g, "datasources", required(config, "databaseInstanceId"));
    String sql = required(config, "sqlTemplate");
    try {
      SqlSupport.ensureReadonlySql(sql);
    } catch (IllegalArgumentException ex) {
      throw new FieldError("sqlTemplate");
    }
  }

  private void target(Grant g, String type, String id, String action) {
    switch (type) {
      case "mock" -> {
        g.require("mocks", action);
        own(g, "mocks", id);
        String path = mocks.get(id).path();
        if (!path.matches("/[a-zA-Z0-9_/:{}-]*")) throw new FieldError("targetId");
      }
      case "db-api" -> {
        g.require("db-apis", action);
        own(g, "db-apis", id);
        checkQuery(g, queries.resolveConfig(id, null));
      }
      case "api-client" -> {
        g.require("clients", action);
        own(g, "clients", id);
        checkClient(g, id, action);
      }
      default -> throw new FieldError("targetType/sourceType");
    }
  }

  private void checkClient(Grant g, String id, String action) {
    String mockId =
        db.queryForObject("SELECT agent_mock_id FROM api_clients WHERE id=?", String.class, id);
    for (String url : List.of(clients.get(id).url(), clients.resolveRecord(id, null).getUrl())) {
      if (mockId == null) externalUrl(url);
      else {
        own(g, "mocks", mockId);
        g.require("mocks", action);
        if (!base.resolve("/mock" + mocks.get(mockId).path()).toString().equals(url))
          throw new FieldError("mockId");
      }
    }
  }

  private void externalUrl(Object raw) {
    URI uri = URI.create(String.valueOf(raw));
    String host = uri.getHost();
    if (host == null
        || !Set.of("https", "http").contains(uri.getScheme())
        || host.equalsIgnoreCase(base.getHost())
        || Set.of("localhost", "127.0.0.1", "::1", "[::1]").contains(host.toLowerCase(Locale.ROOT)))
      throw new FieldError("url");
  }

  private static boolean hasCache(Map<String, Object> config) {
    Object enabled = config.get("enabled");
    return enabled != null && !Boolean.FALSE.equals(enabled);
  }

  private void checkForward(Grant g, Map<String, Object> config) {
    target(g, required(config, "targetType"), required(config, "targetId"), "trial");
    if (config.get("targetVersion") != null
        || config.get("targetSnapshot") != null
        || hasCache(obj(config, "redisConfig")))
      throw new FieldError("targetVersion/targetSnapshot/redisConfig");
    var graph = obj(config, "orchestration");
    com.xinsd.apiforge.integration.OrchestrationEngine.validateGraph(graph);
    for (Object raw : Values.list(graph.get("nodes"))) {
      var node = Jsons.map(raw);
      String type = required(node, "type");
      required(node, "id");
      if ("join".equals(type)) {
        for (String key : List.of("left", "right", "leftKey", "rightKey", "as"))
          required(obj(node, "config"), key);
      }
      if ("output".equals(type) && obj(obj(node, "config"), "fields").isEmpty())
        throw new FieldError("output.fields");
      if (!Set.of("fetch", "filter", "map", "sort", "compute", "join", "output").contains(type))
        throw new FieldError("nodes.type");
      if ("fetch".equals(type)) {
        var c = obj(node, "config");
        if (c.get("targetSnapshot") != null
            || c.get("targetVersion") != null
            || hasCache(obj(c, "cache"))) throw new FieldError("fetch.config");
        target(g, required(c, "sourceType"), required(c, "targetId"), "trial");
      }
    }
  }

  private static Map<String, Object> select(Map<String, Object> m, String... keys) {
    var result = new LinkedHashMap<String, Object>();
    for (String k : keys) if (m.containsKey(k)) result.put(k, m.get(k));
    return result;
  }

  private static Map<String, Object> obj(Map<String, Object> m, String key) {
    if (m.get(key) == null) return Map.of();
    if (!(m.get(key) instanceof Map<?, ?>)) throw new FieldError(key);
    return Jsons.map(m.get(key));
  }

  private static Map<String, String> strings(Map<String, Object> m) {
    Map<String, String> result = new LinkedHashMap<>();
    m.forEach((k, v) -> result.put(k, String.valueOf(v)));
    return result;
  }

  private static String required(Map<String, Object> m, String key) {
    if (!(m.get(key) instanceof String s) || s.isBlank()) throw new FieldError(key);
    return s;
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> error(Exception e) {
    int status =
        e instanceof ApiException a
            ? a.getStatus()
            : (e instanceof IllegalArgumentException
                    || e
                        instanceof
                        org.springframework.http.converter.HttpMessageNotReadableException
                ? 400
                : 500);
    String code =
        switch (status) {
          case 401 -> "INVALID_TOKEN";
          case 403 -> "ACCESS_DENIED";
          case 404 -> "NOT_FOUND";
          case 409 -> "CONFLICT";
          case 422 -> "SAMPLE_MISMATCH";
          case 400 -> "INVALID_CONFIG";
          default -> "OPERATION_FAILED";
        };
    return ResponseEntity.status(status)
        .body(
            Map.of(
                "code",
                code,
                "field",
                e instanceof FieldError f ? f.field : "",
                "error",
                switch (status) {
                  case 401 -> "令牌无效或已过期";
                  case 403 -> "缺少权限或引用不属于当前工作区";
                  case 409 -> "请求冲突";
                  case 400 -> "请检查配置、连接和引用";
                  case 422 -> "样例请求未匹配";
                  default -> "操作未成功";
                }));
  }
}
