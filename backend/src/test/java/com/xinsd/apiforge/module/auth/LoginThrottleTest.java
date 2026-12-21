package com.xinsd.apiforge.module.auth;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoginThrottleTest {
  @Test
  void locksPerClientAndKeepsTheCountUntilTheLockExpires() {
    LoginThrottle throttle = new LoginThrottle();
    long start = 1_000_000L;
    for (int i = 0; i < LoginThrottle.MAX_FAILURES - 1; i++) {
      throttle.fail("10.0.0.8", start + i);
    }
    assertFalse(throttle.locked("10.0.0.8", start));
    throttle.fail("10.0.0.8", start);
    assertTrue(throttle.locked("10.0.0.8", start + 1));
    assertFalse(throttle.locked("10.0.0.9", start + 1));

    throttle.fail("10.0.0.8", start + 1_000);
    long after = start + LoginThrottle.LOCK_MILLIS + 1;
    assertFalse(throttle.locked("10.0.0.8", after));
    for (int i = 0; i < LoginThrottle.MAX_FAILURES - 1; i++) {
      throttle.fail("10.0.0.8", after + i);
    }
    assertFalse(throttle.locked("10.0.0.8", after));
    throttle.fail("10.0.0.8", after);
    assertTrue(throttle.locked("10.0.0.8", after + 1));
  }

  @Test
  void successClearsTheClient() {
    LoginThrottle throttle = new LoginThrottle();
    throttle.fail("10.0.0.1", 10);
    throttle.success("10.0.0.1");
    for (int i = 0; i < LoginThrottle.MAX_FAILURES - 1; i++) {
      throttle.fail("10.0.0.1", 20 + i);
    }
    assertFalse(throttle.locked("10.0.0.1", 30));
  }
}
