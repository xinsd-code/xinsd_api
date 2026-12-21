package com.xinsd.apiforge.integration;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Map;

public record RuntimeRequest(String method, String path, Map<String, String> query, Map<String, String> headers, Object body, String clientIp) {
  public static RuntimeRequest from(HttpServletRequest request, String prefix) {
    return new RuntimeRequest(
        request.getMethod(),
        ServletSupport.remainingPath(request, prefix),
        ServletSupport.queryParams(request),
        ServletSupport.headers(request),
        ServletSupport.readBody(request),
        request.getRemoteAddr()
    );
  }
}
