package com.xinsd.apiforge.module.dbapi;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class DbApiRoutePathTest {
  @Test
  void stripsFixedPrefixAndKeepsSuffix() {
    assertEquals("/orders", DbApiService.normalizeRoutePath("/db/orders"));
    assertEquals("/orders", DbApiService.normalizeRoutePath("/db-api/orders"));
    assertEquals("/orders", DbApiService.normalizeRoutePath("/orders"));
    assertEquals("/database/x", DbApiService.normalizeRoutePath("/database/x"));
    assertEquals("nodash", DbApiService.normalizeRoutePath("nodash"));
    assertEquals("", DbApiService.normalizeRoutePath("/db"));
  }
}
