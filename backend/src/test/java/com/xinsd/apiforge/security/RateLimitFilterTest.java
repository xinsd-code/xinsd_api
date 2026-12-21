package com.xinsd.apiforge.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class RateLimitFilterTest {
  @Test
  void classifiesRuntimeAndAiPaths() {
    assertEquals("runtime", RateLimitFilter.bucket("/db-api/orders", "GET"));
    assertEquals("runtime", RateLimitFilter.bucket("/open/v1/users", "POST"));
    assertEquals("ai", RateLimitFilter.bucket("/api/nl2data", "POST"));
    assertEquals("ai", RateLimitFilter.bucket("/api/forwards/ai-chat", "POST"));
    assertNull(RateLimitFilter.bucket("/api/db-apis/execute", "POST"));
    assertNull(RateLimitFilter.bucket("/api/nl2data/history", "GET"));
  }
}
