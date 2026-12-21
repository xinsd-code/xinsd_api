package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;
import jakarta.servlet.http.HttpServletRequest;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.Map;

public final class ServletSupport {
  private ServletSupport() {}

  public static Map<String, String> headers(HttpServletRequest request) {
    Map<String, String> headers = new LinkedHashMap<>();
    Enumeration<String> names = request.getHeaderNames();
    while (names != null && names.hasMoreElements()) {
      String name = names.nextElement();
      headers.put(name, request.getHeader(name));
    }
    return headers;
  }

  public static Map<String, String> queryParams(HttpServletRequest request) {
    Map<String, String> params = new LinkedHashMap<>();
    request.getParameterMap().forEach((key, values) -> {
      if (values != null && values.length > 0) {
        params.put(key, values[0]);
      }
    });
    return params;
  }

  public static String remainingPath(HttpServletRequest request, String prefix) {
    String uri = request.getRequestURI();
    String path = uri.startsWith(prefix) ? uri.substring(prefix.length()) : uri;
    if (path.isBlank()) {
      return "/";
    }
    return path.startsWith("/") ? path : "/" + path;
  }

  public static Object readBody(HttpServletRequest request) {
    String contentType = request.getContentType() == null ? "" : request.getContentType();
    String method = request.getMethod();
    if (!"POST".equals(method) && !"PUT".equals(method) && !"PATCH".equals(method) && !"DELETE".equals(method)) {
      return null;
    }
    try {
      String text = new String(request.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
      if (text.isBlank()) {
        return null;
      }
      if (contentType.contains("application/json")) {
        return Jsons.parse(text);
      }
      if (contentType.contains("application/x-www-form-urlencoded")) {
        Map<String, Object> form = new LinkedHashMap<>();
        for (String pair : text.split("&")) {
          String[] parts = pair.split("=", 2);
          String key = URLDecoder.decode(parts[0], StandardCharsets.UTF_8);
          String value = parts.length > 1 ? URLDecoder.decode(parts[1], StandardCharsets.UTF_8) : "";
          form.put(key, value);
        }
        return form;
      }
      return text;
    } catch (Exception e) {
      return null;
    }
  }

  public static Map<String, Object> inputMap(Map<String, String> pathParams, Map<String, String> query, Object body) {
    Map<String, Object> input = new LinkedHashMap<>();
    if (pathParams != null) {
      input.putAll(pathParams);
    }
    if (query != null) {
      input.putAll(query);
    }
    if (body instanceof Map<?, ?> map) {
      map.forEach((key, value) -> input.put(String.valueOf(key), value));
      input.putAll(JsonBodies.flattenToMap(body));
    }
    return input;
  }
}
