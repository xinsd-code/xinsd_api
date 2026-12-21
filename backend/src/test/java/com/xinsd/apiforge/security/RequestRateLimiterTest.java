package com.xinsd.apiforge.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RequestRateLimiterTest {
  @Test
  void countsInsideTheCurrentMinuteOnly() {
    RequestRateLimiter limiter = new RequestRateLimiter();
    long now = 120_000L;
    assertTrue(limiter.allow("runtime", "1.2.3.4", 2, now));
    assertTrue(limiter.allow("runtime", "1.2.3.4", 2, now + 1));
    assertFalse(limiter.allow("runtime", "1.2.3.4", 2, now + 2));
    assertTrue(limiter.allow("runtime", "5.6.7.8", 2, now));
    assertTrue(limiter.allow("runtime", "1.2.3.4", 2, now + 60_000L));
  }
}
