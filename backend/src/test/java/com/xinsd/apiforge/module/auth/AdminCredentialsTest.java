package com.xinsd.apiforge.module.auth;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AdminCredentialsTest {
  @Test void personalLoginIdentifiesTheOwnerAndRetiresSharedSessions() {
    var credentials = new AdminCredentials("shared", "{\"alice\":\"first\",\"bob\":\"second\"}", "admin");
    assertEquals("alice", credentials.authenticate("first"));
    assertEquals("bob", credentials.authenticate("second"));
    assertNull(credentials.authenticate("shared"));
    assertFalse(credentials.acceptsSession("admin"));
    assertTrue(credentials.acceptsSession("alice"));
  }

  @Test void rejectsAmbiguousUsersAndSecrets() {
    for (String invalid : new String[]{"{}", "{\"ALICE\":\"one\",\"alice\":\"two\"}",
        "{\"alice\":\"one\",\"bob\":\"one\"}", "{\"alice\":\"shared\"}", "{\"ADMIN\":\"one\"}"}) {
      assertThrows(IllegalArgumentException.class, () -> new AdminCredentials("shared", invalid, "admin"));
    }
  }
}
