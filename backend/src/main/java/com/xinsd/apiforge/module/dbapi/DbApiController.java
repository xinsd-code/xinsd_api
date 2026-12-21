package com.xinsd.apiforge.module.dbapi;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.integration.RuntimeRequest;
import com.xinsd.apiforge.module.dbapi.dto.DbApiExecuteRequest;
import com.xinsd.apiforge.module.dbapi.dto.DbApiRequest;
import com.xinsd.apiforge.module.dbapi.dto.DbApiResponse;
import com.xinsd.apiforge.module.dbapi.dto.DbApiSummary;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class DbApiController {
  private final DbApiService dbApiService;

  public DbApiController(DbApiService dbApiService) {
    this.dbApiService = dbApiService;
  }

  @RequestMapping(path = "/api/db-apis", method = RequestMethod.GET)
  public List<DbApiSummary> list() {
    return dbApiService.list().stream().map(DbApiSummary::from).toList();
  }

  @RequestMapping(path = "/api/db-apis", method = RequestMethod.POST)
  public ResponseEntity<DbApiResponse> create(@RequestBody DbApiRequest body) {
    return ResponseEntity.status(201).body(DbApiResponse.from(dbApiService.create(present(body)).getBody()));
  }

  @RequestMapping(path = "/api/db-apis/{id}", method = RequestMethod.GET)
  public DbApiResponse get(@PathVariable String id) {
    return DbApiResponse.from(dbApiService.get(id));
  }

  @RequestMapping(path = "/api/db-apis/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public DbApiResponse update(@PathVariable String id, @RequestBody DbApiRequest body) {
    return DbApiResponse.from(dbApiService.update(id, present(body)));
  }

  @RequestMapping(path = "/api/db-apis/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    dbApiService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/db-apis/{id}/versions", method = RequestMethod.GET)
  public List<Map<String, Object>> versions(@PathVariable String id) {
    return dbApiService.versions(id);
  }

  @RequestMapping(path = "/api/db-apis/{id}/versions", method = RequestMethod.POST)
  public Map<String, Object> publishVersion(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return dbApiService.publishVersion(id, body.get("comment") == null ? "" : String.valueOf(body.get("comment")));
  }

  @RequestMapping(path = "/api/db-apis/{id}/versions/{versionId}", method = RequestMethod.GET)
  public Map<String, Object> version(@PathVariable String id, @PathVariable Long versionId) {
    return dbApiService.version(id, versionId);
  }

  @RequestMapping(path = "/api/db-apis/{id}/versions/{versionId}/restore", method = RequestMethod.POST)
  public DbApiResponse restoreVersion(@PathVariable String id, @PathVariable Long versionId) {
    return DbApiResponse.from(dbApiService.restoreVersion(id, versionId));
  }

  @RequestMapping(path = "/api/db-apis/{id}/versions/{versionId}", method = RequestMethod.DELETE)
  public Map<String, Object> deleteVersion(@PathVariable String id, @PathVariable Long versionId) {
    return dbApiService.deleteVersion(id, versionId);
  }

  @RequestMapping(path = "/api/db-apis/execute", method = RequestMethod.POST)
  public Map<String, Object> execute(@RequestBody DbApiExecuteRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("config", body.config());
    payload.put("runParams", body.runParams());
    if (body.previewLimit() != null) payload.put("previewLimit", body.previewLimit());
    return dbApiService.execute(payload);
  }

  @RequestMapping(path = "/api/db-apis/ai-chat", method = RequestMethod.POST)
  public Map<String, Object> aiChat(@RequestBody Map<String, Object> body) {
    return dbApiService.aiChat(body);
  }

  @RequestMapping(path = "/db-api/**")
  public ResponseEntity<?> runtime(HttpServletRequest request) {
    return dbApiService.runtime(RuntimeRequest.from(request, "/db-api"));
  }

  private Map<String, Object> present(DbApiRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.name() != null) body.put("name", request.name());
    if (request.apiGroup() != null) body.put("apiGroup", request.apiGroup());
    if (request.description() != null) body.put("description", request.description());
    if (request.method() != null) body.put("method", request.method());
    if (request.path() != null) body.put("path", request.path());
    if (request.customParams() != null) body.put("customParams", request.customParams());
    if (request.databaseInstanceId() != null) body.put("databaseInstanceId", request.databaseInstanceId());
    if (request.sqlTemplate() != null) body.put("sqlTemplate", request.sqlTemplate());
    if (request.paramBindings() != null) body.put("paramBindings", request.paramBindings());
    return body;
  }
}
