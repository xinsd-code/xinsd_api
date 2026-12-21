package com.xinsd.apiforge.module.access;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class RuntimeKeyController {
  private final ApiForgeKeyService apiForgeKeyService;

  public RuntimeKeyController(ApiForgeKeyService apiForgeKeyService) {
    this.apiForgeKeyService = apiForgeKeyService;
  }

  @org.springframework.web.bind.annotation.DeleteMapping("/api/runtime-keys/{apiId}")
  public java.util.Map<String, Object> revoke(@org.springframework.web.bind.annotation.PathVariable String apiId) {
    int revoked = apiForgeKeyService.revokeByApiId(apiId);
    return java.util.Map.of("success", true, "revoked", revoked);
  }

  @PostMapping("/api/runtime-keys")
  public Map<String, Object> issue(@RequestBody Map<String, Object> body) {
    Object kind = body.get("kind");
    Object apiId = body.get("apiId");
    return apiForgeKeyService.issue(kind == null ? "" : String.valueOf(kind), apiId == null ? "" : String.valueOf(apiId));
  }
}
