package com.xinsd.apiforge.module.apiclient;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientRequest;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientResponse;
import com.xinsd.apiforge.module.apiclient.dto.ApiClientSummary;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class ApiClientController {
  private final ApiClientService apiClientService;

  public ApiClientController(ApiClientService apiClientService) {
    this.apiClientService = apiClientService;
  }

  @RequestMapping(path = "/api/api-client", method = RequestMethod.GET)
  public List<ApiClientSummary> list() {
    return apiClientService.list();
  }

  @RequestMapping(path = "/api/api-client", method = RequestMethod.POST)
  public ResponseEntity<ApiClientResponse> create(@RequestBody ApiClientRequest body) {
    return ResponseEntity.status(201).body(apiClientService.create(body));
  }

  @RequestMapping(path = "/api/api-client/{id}", method = RequestMethod.GET)
  public ApiClientResponse get(@PathVariable String id) {
    return apiClientService.get(id);
  }

  @RequestMapping(path = "/api/api-client/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public ApiClientResponse update(@PathVariable String id, @RequestBody java.util.Map<String, Object> body) {
    // 直接吃原始 Map：显式传 null=清空（如 sample 置空），DTO 反序列化无法区分缺省与 null（同 ForwardController）
    return apiClientService.update(id, body);
  }

  @RequestMapping(path = "/api/api-client/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    apiClientService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/api-client/{id}/versions", method = RequestMethod.GET)
  public java.util.List<java.util.Map<String, Object>> versions(@PathVariable String id) {
    return apiClientService.versions(id);
  }

  @RequestMapping(path = "/api/api-client/{id}/versions", method = RequestMethod.POST)
  public java.util.Map<String, Object> publishVersion(@PathVariable String id, @RequestBody java.util.Map<String, Object> body) {
    return apiClientService.publishVersion(id, body.get("comment") == null ? "" : String.valueOf(body.get("comment")));
  }

  @RequestMapping(path = "/api/api-client/{id}/versions/{versionId}", method = RequestMethod.GET)
  public java.util.Map<String, Object> version(@PathVariable String id, @PathVariable Long versionId) {
    return apiClientService.version(id, versionId);
  }

  @RequestMapping(path = "/api/api-client/{id}/versions/{versionId}/restore", method = RequestMethod.POST)
  public ApiClientResponse restoreVersion(@PathVariable String id, @PathVariable Long versionId) {
    return apiClientService.restoreVersion(id, versionId);
  }

  @RequestMapping(path = "/api/api-client/{id}/versions/{versionId}", method = RequestMethod.DELETE)
  public java.util.Map<String, Object> deleteVersion(@PathVariable String id, @PathVariable Long versionId) {
    return apiClientService.deleteVersion(id, versionId);
  }
}
