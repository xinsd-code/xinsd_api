package com.xinsd.apiforge.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;

/** 取 TCP 对端地址。Forwarded 头可以被调用方伪造，限流和登录锁定不用它。 */
public final class ClientAddresses {
  private ClientAddresses() {}

  public static String peer(HttpServletRequest request) {
    HttpServletRequest current = request;
    while (current instanceof HttpServletRequestWrapper wrapper && wrapper.getRequest() instanceof HttpServletRequest next) {
      current = next;
    }
    String addr = current == null ? null : current.getRemoteAddr();
    return addr == null || addr.isBlank() ? "unknown" : addr;
  }
}
