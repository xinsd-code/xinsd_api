package com.xinsd.apiforge.module.forward;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.integration.RuntimeRequest;
import com.xinsd.apiforge.module.forward.dto.ForwardExecuteRequest;
import com.xinsd.apiforge.module.forward.dto.ForwardExecution;
import com.xinsd.apiforge.module.forward.dto.ForwardRequest;
import com.xinsd.apiforge.module.forward.dto.ForwardResponse;
import com.xinsd.apiforge.module.forward.dto.ForwardSummary;
import com.xinsd.apiforge.module.forward.dto.OrchestrateRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class ForwardController {
  private final ForwardService forwardService;

  public ForwardController(ForwardService forwardService) {
    this.forwardService = forwardService;
  }

  @RequestMapping(path = "/api/forwards", method = RequestMethod.GET)
  public List<ForwardSummary> list() {
    return forwardService.list().stream().map(ForwardSummary::from).toList();
  }

  @RequestMapping(path = "/api/forwards", method = RequestMethod.POST)
  public ResponseEntity<ForwardResponse> create(@RequestBody ForwardRequest body) {
    return ResponseEntity.status(201).body(ForwardResponse.from(bodyOf(forwardService.create(present(body)))));
  }

  @RequestMapping(path = "/api/forwards/{id}", method = RequestMethod.GET)
  public ForwardResponse get(@PathVariable String id) {
    return ForwardResponse.from(forwardService.get(id));
  }

  /** update 直接吃原始 Map：字段缺省=保留旧值，显式传 null=清空（如 targetVersion 切回跟随最新），DTO 反序列化无法区分两者 */
  @RequestMapping(path = "/api/forwards/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public ForwardResponse update(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return ForwardResponse.from(forwardService.update(id, body));
  }

  @RequestMapping(path = "/api/forwards/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    forwardService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/forwards/{id}/versions", method = RequestMethod.GET)
  public List<Map<String, Object>> versions(@PathVariable String id,
      @RequestParam(name = "orchestrationOnly", required = false, defaultValue = "false") boolean orchestrationOnly) {
    return forwardService.versions(id, orchestrationOnly);
  }

  @RequestMapping(path = "/api/forwards/{id}/versions", method = RequestMethod.POST)
  public Map<String, Object> publishVersion(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return forwardService.publishVersion(id, body.get("comment") == null ? "" : String.valueOf(body.get("comment")));
  }

  @RequestMapping(path = "/api/forwards/{id}/versions/{versionId}", method = RequestMethod.GET)
  public Map<String, Object> version(@PathVariable String id, @PathVariable Long versionId) {
    return forwardService.version(id, versionId);
  }

  @RequestMapping(path = "/api/forwards/{id}/versions/{versionId}/activate", method = RequestMethod.POST)
  public Map<String, Object> activateVersion(@PathVariable String id, @PathVariable Long versionId) {
    return forwardService.activateVersion(id, versionId);
  }

  @RequestMapping(path = "/api/forwards/{id}/versions/{versionId}/restore", method = RequestMethod.POST)
  public ForwardResponse restoreVersion(@PathVariable String id, @PathVariable Long versionId) {
    return ForwardResponse.from(forwardService.restoreVersion(id, versionId));
  }

  @RequestMapping(path = "/api/forwards/{id}/versions/{versionId}", method = RequestMethod.DELETE)
  public Map<String, Object> deleteVersion(@PathVariable String id, @PathVariable Long versionId) {
    return forwardService.deleteVersion(id, versionId);
  }

  @SuppressWarnings("unchecked")
  @RequestMapping(path = "/api/forwards/execute", method = RequestMethod.POST)
  public ForwardExecution execute(@RequestBody ForwardExecuteRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    Map<String, Object> forwardConfig = body.forwardConfig();
    // 调试预览的缓存 key 与 runtime 隔离，避免预览数据写入/读取 runtime 缓存
    if (forwardConfig != null && forwardConfig.containsKey("id")) {
      Object id = forwardConfig.get("id");
      if (id != null && !String.valueOf(id).isBlank() && !"preview".equals(id)) {
        forwardConfig.put("id", "preview:" + id);
      }
    }
    payload.put("forwardConfig", forwardConfig);
    payload.put("runParams", body.runParams());
    return ForwardExecution.from(forwardService.execute(payload));
  }

  @RequestMapping(path = "/api/forwards/orchestrate", method = RequestMethod.POST)
  public Map<String, Object> orchestrate(@RequestBody OrchestrateRequest body) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("sampleData", body.sampleData());
    payload.put("orchestration", body.orchestration());
    payload.put("context", body.context());
    payload.put("mode", body.mode());
    payload.put("nodeId", body.nodeId());
    payload.put("force", body.force());
    return forwardService.orchestrate(payload);
  }

  @RequestMapping(path = "/api/forwards/ai-chat", method = RequestMethod.POST)
  public Map<String, Object> aiChat(@RequestBody Map<String, Object> body) {
    return forwardService.aiChat(body);
  }

  @RequestMapping(path = "/api-forward/**")
  public ResponseEntity<?> runtime(HttpServletRequest request) {
    return forwardService.runtime(RuntimeRequest.from(request, "/api-forward"));
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> bodyOf(ResponseEntity<Map<String, Object>> response) {
    return response.getBody();
  }

  private Map<String, Object> present(ForwardRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.name() != null) body.put("name", request.name());
    if (request.apiGroup() != null) body.put("apiGroup", request.apiGroup());
    if (request.description() != null) body.put("description", request.description());
    if (request.method() != null) body.put("method", request.method());
    if (request.path() != null) body.put("path", request.path());
    if (request.customParams() != null) body.put("customParams", request.customParams());
    if (request.targetType() != null) body.put("targetType", request.targetType());
    if (request.targetId() != null) body.put("targetId", request.targetId());
    if (request.targetVersion() != null) body.put("targetVersion", request.targetVersion());
    if (request.paramBindings() != null) body.put("paramBindings", request.paramBindings());
    if (request.orchestration() != null) body.put("orchestration", request.orchestration());
    if (request.redisConfig() != null) body.put("redisConfig", request.redisConfig());
    return body;
  }
}
