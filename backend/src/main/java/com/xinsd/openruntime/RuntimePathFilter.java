package com.xinsd.openruntime;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/** 调用服务只放行 /open 和 /health，其余路径直接 404。 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RuntimePathFilter extends OncePerRequestFilter {
  private final Set<String> origins;

  public RuntimePathFilter(@Value("${app.cors.allowed-origins}") String origins) {
    this.origins = Arrays.stream(origins.split(",")).map(String::trim).filter(item -> !item.isEmpty()).collect(Collectors.toSet());
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    String uri = request.getRequestURI();
    if ("/health".equals(uri) || "/open".equals(uri) || (uri != null && uri.startsWith("/open/"))) {
      String origin = request.getHeader("Origin");
      if (origin != null && origins.contains(origin)) {
        response.setHeader("Access-Control-Allow-Origin", origin);
        response.setHeader("Access-Control-Allow-Headers", "*");
        response.setHeader("Access-Control-Allow-Methods", "*");
        response.setHeader("Vary", "Origin");
      }
      if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
        response.setStatus(HttpServletResponse.SC_NO_CONTENT);
        return;
      }
      filterChain.doFilter(request, response);
      return;
    }
    response.setStatus(HttpServletResponse.SC_NOT_FOUND);
    response.setContentType("application/json;charset=UTF-8");
    response.getOutputStream().write("{\"error\":\"Not Found\"}".getBytes(StandardCharsets.UTF_8));
  }
}
