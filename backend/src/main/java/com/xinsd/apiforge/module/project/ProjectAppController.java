package com.xinsd.apiforge.module.project;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.common.Values;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class ProjectAppController {
  private final ProjectAppService projectAppService;

  private final ProjectQuotaService quotas;

  public ProjectAppController(ProjectAppService projectAppService, ProjectQuotaService quotas) {
    this.quotas = quotas;
    this.projectAppService = projectAppService;
  }

  @RequestMapping(path = "/api/project-apps", method = RequestMethod.GET)
  public List<Map<String, Object>> list() {
    return projectAppService.list();
  }

  @RequestMapping(path = "/api/project-apps", method = RequestMethod.POST)
  public Map<String, Object> create(@RequestBody Map<String, Object> body) {
    return projectAppService.create(Values.trim(body.get("name"), ""), Values.str(body.get("description"), ""));
  }

  @RequestMapping(path = "/api/project-apps/{id}", method = RequestMethod.GET)
  public Map<String, Object> get(@PathVariable String id) {
    return projectAppService.get(id);
  }

  @RequestMapping(path = "/api/project-apps/{id}", method = RequestMethod.PUT)
  public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return projectAppService.update(id, Values.trim(body.get("name"), ""), Values.str(body.get("description"), ""));
  }

  @RequestMapping(path = "/api/project-apps/{id}/usage", method = RequestMethod.GET)
  public Map<String, Object> usage(@PathVariable String id) {
    projectAppService.get(id);
    return quotas.usage(id);
  }

  @RequestMapping(path = "/api/project-apps/{id}/toggle", method = RequestMethod.POST)
  public Map<String, Object> toggle(@PathVariable String id) {
    return projectAppService.toggle(id);
  }

  @RequestMapping(path = "/api/project-apps/{id}/rotate-key", method = RequestMethod.POST)
  public Map<String, Object> rotateKey(@PathVariable String id) {
    return projectAppService.rotateKey(id);
  }

  @RequestMapping(path = "/api/project-apps/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    projectAppService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/project-apps/{id}/apis", method = RequestMethod.POST)
  public Map<String, Object> addApi(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return projectAppService.addApi(id, Values.trim(body.get("officialApiId"), ""), body);
  }

  @RequestMapping(path = "/api/project-apps/{id}/apis/{officialApiId}", method = RequestMethod.PUT)
  public Map<String, Object> updateApi(
      @PathVariable String id,
      @PathVariable String officialApiId,
      @RequestBody Map<String, Object> body
  ) {
    return projectAppService.updateApi(id, officialApiId, body);
  }

  @RequestMapping(path = "/api/project-apps/{id}/apis/{officialApiId}", method = RequestMethod.DELETE)
  public SuccessResponse removeApi(@PathVariable String id, @PathVariable String officialApiId) {
    projectAppService.removeApi(id, officialApiId);
    return SuccessResponse.ok();
  }
}
