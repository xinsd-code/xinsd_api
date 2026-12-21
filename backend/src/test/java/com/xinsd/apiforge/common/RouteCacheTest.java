package com.xinsd.apiforge.common;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RouteCacheTest {
  @Test
  void reloadsAfterTtlAndImmediatelyAfterEvict() throws Exception {
    AtomicInteger loads = new AtomicInteger();
    RouteCache<String> cache = new RouteCache<>(() -> List.of("v" + loads.incrementAndGet()), 30);
    assertEquals(List.of("v1"), cache.get());
    assertEquals(List.of("v1"), cache.get());
    Thread.sleep(40);
    assertEquals(List.of("v2"), cache.get());
    cache.evict();
    assertEquals(List.of("v3"), cache.get());
  }
}
