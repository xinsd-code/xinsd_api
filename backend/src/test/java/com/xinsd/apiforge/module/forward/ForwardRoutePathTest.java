package com.xinsd.apiforge.module.forward;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ForwardRoutePathTest {
  @Test
  void stripsFixedPrefixAndKeepsSuffix() {
    assertEquals("/orders", ForwardService.normalizeRoutePath("/api-forward/orders"));
    assertEquals("/orders", ForwardService.normalizeRoutePath("/forward/orders"));
    assertEquals("/orders", ForwardService.normalizeRoutePath("/orders"));
    assertEquals("/forwarding", ForwardService.normalizeRoutePath("/forwarding"));
    assertEquals("", ForwardService.normalizeRoutePath("/api-forward"));
    assertEquals("", ForwardService.normalizeRoutePath("/forward"));
  }
}
