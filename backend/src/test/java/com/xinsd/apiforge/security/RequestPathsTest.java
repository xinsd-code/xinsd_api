package com.xinsd.apiforge.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class RequestPathsTest {
  @Test
  void decodesAndStripsPathParameters() {
    MockHttpServletRequest encoded = new MockHttpServletRequest("GET", "/api/project-apps");
    encoded.setRequestURI("/%61pi/project-apps");
    assertEquals("/api/project-apps", RequestPaths.canonical(encoded));

    MockHttpServletRequest semicolon = new MockHttpServletRequest("GET", "/api/project-apps");
    semicolon.setRequestURI("/api;probe/project-apps");
    assertEquals("/api/project-apps", RequestPaths.canonical(semicolon));

    MockHttpServletRequest open = new MockHttpServletRequest("GET", "/open/users");
    open.setRequestURI("/%6fpen/users");
    assertEquals("official", ApiForgeKeyFilter.targetOf(RequestPaths.canonical(open)).kind());
  }
}
