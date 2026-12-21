package com.xinsd.apiforge.module.databaseinstance;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceRequest;
import com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceResponse;
import com.xinsd.apiforge.module.databaseinstance.dto.DatabaseInstanceSummary;
import com.xinsd.apiforge.module.databaseinstance.dto.MetricMappingsRequest;
import com.xinsd.apiforge.module.databaseinstance.dto.MetricMappingsResponse;
import com.xinsd.apiforge.module.databaseinstance.dto.PreviewRequest;
import com.xinsd.apiforge.module.databaseinstance.dto.QueryRequest;
import com.xinsd.apiforge.module.databaseinstance.dto.SemanticGenerateRequest;
import com.xinsd.apiforge.module.databaseinstance.dto.SemanticPutRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class DatabaseInstanceController {
  private final DatabaseInstanceService databaseInstanceService;

  public DatabaseInstanceController(DatabaseInstanceService databaseInstanceService) {
    this.databaseInstanceService = databaseInstanceService;
  }

  @RequestMapping(path = "/api/database-instances", method = RequestMethod.GET)
  public List<DatabaseInstanceSummary> list() {
    return databaseInstanceService.list();
  }

  @RequestMapping(path = "/api/database-instances", method = RequestMethod.POST)
  public ResponseEntity<DatabaseInstanceResponse> create(@RequestBody DatabaseInstanceRequest body) {
    return databaseInstanceService.create(present(body));
  }

  @RequestMapping(path = "/api/database-instances/{id}", method = RequestMethod.GET)
  public DatabaseInstanceResponse get(@PathVariable String id) {
    return databaseInstanceService.get(id);
  }

  @RequestMapping(path = "/api/database-instances/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public DatabaseInstanceResponse update(@PathVariable String id, @RequestBody DatabaseInstanceRequest body) {
    return databaseInstanceService.update(id, present(body));
  }

  @RequestMapping(path = "/api/database-instances/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    return databaseInstanceService.delete(id);
  }

  @RequestMapping(path = "/api/database-instances/validate", method = RequestMethod.POST)
  public Map<String, Object> validate(@RequestBody DatabaseInstanceRequest body) {
    return databaseInstanceService.validateEndpoint(present(body));
  }

  /** 结构浏览面板的表开放配置：勾选激活的表，DB API 与自然语言取数仅可访问列表内集合 */
  @RequestMapping(path = "/api/database-instances/{id}/enabled-tables", method = RequestMethod.PUT)
  public DatabaseInstanceResponse setEnabledTables(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return databaseInstanceService.setEnabledTables(id, body.get("tables"));
  }

  @RequestMapping(path = "/api/database-instances/{id}/schema", method = RequestMethod.GET)
  public Map<String, Object> schema(@PathVariable String id) {
    return databaseInstanceService.schema(id);
  }

  @RequestMapping(path = "/api/database-instances/{id}/preview", method = {RequestMethod.GET, RequestMethod.POST})
  public Map<String, Object> preview(@PathVariable String id, @RequestParam(value = "name", required = false) String name, @RequestBody(required = false) PreviewRequest body) {
    Map<String, Object> payload = null;
    if (body != null) {
      payload = new LinkedHashMap<>();
      payload.put("name", body.name());
    }
    return databaseInstanceService.preview(id, name, payload);
  }

  @RequestMapping(path = "/api/database-instances/{id}/query", method = RequestMethod.POST)
  public Map<String, Object> query(@PathVariable String id, @RequestBody QueryRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("query", body.query());
    return databaseInstanceService.query(id, payload);
  }

  @RequestMapping(path = "/api/database-instances/{id}/semantic-model", method = RequestMethod.GET)
  public Map<String, Object> getSemantic(@PathVariable String id) {
    return databaseInstanceService.getSemantic(id);
  }

  @RequestMapping(path = "/api/database-instances/{id}/semantic-model", method = RequestMethod.POST)
  public Map<String, Object> generateSemantic(@PathVariable String id, @RequestBody(required = false) SemanticGenerateRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    if (body != null) {
      if (body.persist() != null) payload.put("persist", body.persist());
      if (body.collection() != null) payload.put("collection", body.collection());
      if (body.selectedModel() != null) payload.put("selectedModel", body.selectedModel());
    }
    return databaseInstanceService.generateSemantic(id, body == null ? null : payload);
  }

  @RequestMapping(path = "/api/database-instances/{id}/semantic-model", method = RequestMethod.PUT)
  public Map<String, Object> putSemantic(@PathVariable String id, @RequestBody SemanticPutRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("semanticModel", body.semanticModel());
    return databaseInstanceService.putSemantic(id, payload);
  }

  @RequestMapping(path = "/api/database-instances/{id}/metric-mappings", method = RequestMethod.GET)
  public MetricMappingsResponse getMappings(@PathVariable String id) {
    return databaseInstanceService.getMappings(id);
  }

  @RequestMapping(path = "/api/database-instances/{id}/metric-mappings", method = RequestMethod.PUT)
  public DatabaseInstanceResponse putMappings(@PathVariable String id, @RequestBody MetricMappingsRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("metricMappings", body.metricMappings());
    return databaseInstanceService.putMappings(id, payload);
  }

  private Map<String, Object> present(DatabaseInstanceRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.id() != null) body.put("id", request.id());
    if (request.name() != null) body.put("name", request.name());
    if (request.type() != null) body.put("type", request.type());
    if (request.connectionUri() != null) body.put("connectionUri", request.connectionUri());
    if (request.username() != null) body.put("username", request.username());
    if (request.password() != null) body.put("password", request.password());
    if (request.metricMappings() != null) body.put("metricMappings", request.metricMappings());
    if (request.semanticModel() != null) body.put("semanticModel", request.semanticModel());
    if (request.enabledTables() != null) body.put("enabledTables", request.enabledTables());
    return body;
  }
}
