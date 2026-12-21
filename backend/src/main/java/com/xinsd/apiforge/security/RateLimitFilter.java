package com.xinsd.apiforge.security;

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
import java.util.Set;

/** 公开运行时和模型调用按 TCP 对端限流，避免一把密钥或一个会话把数据库和模型打满。 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 12)
public class RateLimitFilter extends OncePerRequestFilter {
  private static final Set<String> AI_POSTS = Set.of(
      "/api/platform-help/chat",
      "/api/forwards/ai-chat",
      "/api/db-apis/ai-chat",
      "/api/nl2data",
      "/api/nl2data/execute",
      "/api/official-call-logs/ai-diagnose"
  );

  private final RequestRateLimiter limiter = new RequestRateLimiter();
  private final int runtimePerMinute;
  private final int aiPerMinute;

  public RateLimitFilter(
      @Value("${app.ratelimit.runtime-per-minute:600}") int runtimePerMinute,
      @Value("${app.ratelimit.ai-per-minute:30}") int aiPerMinute
  ) {
    this.runtimePerMinute = runtimePerMinute;
    this.aiPerMinute = aiPerMinute;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
      filterChain.doFilter(request, response);
      return;
    }
    String bucket = bucket(RequestPaths.canonical(request), request.getMethod());
    if (bucket == null) {
      filterChain.doFilter(request, response);
      return;
    }
    int limit = "ai".equals(bucket) ? aiPerMinute : runtimePerMinute;
    if (!limiter.allow(bucket, ClientAddresses.peer(request), limit, System.currentTimeMillis())) {
      response.setStatus(429);
      response.setContentType("application/json;charset=UTF-8");
      response.getOutputStream().write("{\"error\":\"请求过于频繁，请稍后再试\"}".getBytes(StandardCharsets.UTF_8));
      return;
    }
    filterChain.doFilter(request, response);
  }

  static String bucket(String uri, String method) {
    if (uri == null) {
      return null;
    }
    if ("POST".equalsIgnoreCase(method) && AI_POSTS.contains(uri)) {
      return "ai";
    }
    if (ApiForgeKeyFilter.targetOf(uri) != null) {
      return "runtime";
    }
    return null;
  }
}
