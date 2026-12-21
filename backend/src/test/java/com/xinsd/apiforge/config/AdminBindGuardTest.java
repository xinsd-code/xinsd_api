package com.xinsd.apiforge.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AdminBindGuardTest {
  @Test
  void emptyPasswordBindsLoopbackUnlessAnExplicitLoopbackAddressIsSet() {
    assertEquals(AdminBindGuard.Decision.LOOPBACK, AdminBindGuard.decide(false, ""));
    assertEquals(AdminBindGuard.Decision.LOOPBACK, AdminBindGuard.decide(false, null));
    assertEquals(AdminBindGuard.Decision.UNCHANGED, AdminBindGuard.decide(false, "127.0.0.1"));
    assertEquals(AdminBindGuard.Decision.UNCHANGED, AdminBindGuard.decide(false, "::1"));
    assertEquals(AdminBindGuard.Decision.UNCHANGED, AdminBindGuard.decide(true, "0.0.0.0"));
    assertEquals(AdminBindGuard.Decision.REJECT, AdminBindGuard.decide(false, "0.0.0.0"));
  }
}
