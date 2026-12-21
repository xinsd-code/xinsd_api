package com.xinsd.apiforge.security;

import org.junit.jupiter.api.Test;

import java.net.Inet4Address;
import java.net.InetAddress;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SsrfGuardTest {
  private final SsrfGuard guard = new SsrfGuard(false, "");

  @Test
  void unwrapsMappedLoopbackBeforeThePrivateCheck() throws Exception {
    InetAddress unwrapped = SsrfGuard.unwrapMapped(InetAddress.getByName("::ffff:127.0.0.1"));
    assertTrue(unwrapped.isLoopbackAddress());
    assertThrows(RuntimeException.class, () -> guard.open("http://[::ffff:127.0.0.1]/"));
    assertThrows(RuntimeException.class, () -> guard.open("http://[::ffff:10.1.2.3]/"));
    assertThrows(RuntimeException.class, () -> guard.open("http://[::ffff:169.254.169.254]/"));
    assertThrows(RuntimeException.class, () -> guard.open("http://100.64.0.1/"));
  }

  @Test
  void pinsPublicMappedAddressToIpv4() {
    SsrfGuard.Target target = guard.open("http://[::ffff:8.8.8.8]/health");
    assertInstanceOf(Inet4Address.class, target.address());
    assertEquals("8.8.8.8", target.address().getHostAddress());
    assertEquals("8.8.8.8", guard.open("http://8.8.8.8/").address().getHostAddress());
  }
}
