package com.xinsd.apiforge.module.agent;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.module.forward.ForwardService;
import java.net.URI;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class AgentPermissionsTest {
  private final JdbcTemplate db = mock(JdbcTemplate.class);
  private final AgentAccess access = mock(AgentAccess.class);
  private final ForwardService forwards = mock(ForwardService.class);
  private final AgentController controller =
      new AgentController(
          db, access, null, null, null, null, null, forwards, URI.create("https://forge.example"));

  @Test
  void writeOnlyCannotMakeLiveRoutesOrPublishVersions() {
    var grant =
        new AgentAccess.Grant("a", "one", Set.of("forwards", "db-apis", "mocks"), Set.of("write"));
    when(access.authenticate("token")).thenReturn(grant);
    for (String kind : grant.resources()) {
      assertEquals(
          403,
          assertThrows(ApiException.class, () -> controller.create("token", "k", kind, Map.of()))
              .getStatus());
    }
    assertEquals(
        403,
        assertThrows(ApiException.class, () -> controller.publish("token", "forwards", "id"))
            .getStatus());
    verifyNoInteractions(db, forwards);
  }

  @Test
  void foreignTargetRejectedBeforeExecution() {
    when(access.authenticate("token"))
        .thenReturn(
            new AgentAccess.Grant("a", "one", Set.of("forwards", "mocks"), Set.of("trial")));
    assertEquals(
        403,
        assertThrows(
                ApiException.class,
                () ->
                    controller.trial(
                        "token",
                        "forwards",
                        Map.of("config", Map.of("targetType", "mock", "targetId", "foreign"))))
            .getStatus());
    verify(db)
        .queryForObject(contains("workspace_id"), eq(Integer.class), eq("foreign"), eq("one"));
    verifyNoInteractions(forwards);
  }

  @Test
  void runtimeKeyAndCookieOnlyCannotAuthenticateAsAnAgent() {
    var realAccess = new AgentAccess(db);
    assertEquals(
        401, assertThrows(ApiException.class, () -> realAccess.authenticate(null)).getStatus());
    assertEquals(
        401,
        assertThrows(ApiException.class, () -> realAccess.authenticate("api-forge-key"))
            .getStatus());
    verifyNoInteractions(db);
  }
}
