package com.xinsd.apiforge.module.access;

import com.xinsd.apiforge.security.ApiForgeKeyFilter;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ApiForgeKeyAccessTest {
  @Test
  void keyOnlyMatchesTheGrantedApi() {
    assertTrue(ApiForgeKeyService.permits("mock", "GET", "/users/:id", "mock", "get", "/users/42"));
    assertFalse(ApiForgeKeyService.permits("mock", "POST", "/orders", "mock", "GET", "/orders"));
    assertFalse(ApiForgeKeyService.permits("mock", "GET", "/orders", "db-api", "GET", "/orders"));
    assertFalse(ApiForgeKeyService.permits("db-api", "GET", "/orders", "db-api", "GET", "/database/x"));
    assertFalse(ApiForgeKeyService.permits("forward", "GET", "/orders", "forward", "GET", "/forwarding"));
  }

  @Test
  void runtimePrefixesDoNotSwallowManagementPages() {
    assertEquals("db-api", ApiForgeKeyFilter.targetOf("/db-api/orders").kind());
    assertEquals("/orders", ApiForgeKeyFilter.targetOf("/db-api/orders").path());
    assertEquals("/users/42", ApiForgeKeyFilter.targetOf("/mock/users/42").path());
    assertEquals("forward", ApiForgeKeyFilter.targetOf("/api-forward").kind());
    assertEquals("/", ApiForgeKeyFilter.targetOf("/api-forward").path());
    assertNull(ApiForgeKeyFilter.targetOf("/db-api-editor/abc"));
    assertNull(ApiForgeKeyFilter.targetOf("/database/x"));
    assertNull(ApiForgeKeyFilter.targetOf("/api-forwarding"));
    assertNull(ApiForgeKeyFilter.targetOf("/api/mocks"));
    assertEquals("official", ApiForgeKeyFilter.targetOf("/open/orders").kind());
    assertEquals("/orders", ApiForgeKeyFilter.targetOf("/open/orders").path());
    assertNull(ApiForgeKeyFilter.targetOf("/opening"));
    assertNull(ApiForgeKeyFilter.targetOf("/official-api"));
  }
}
