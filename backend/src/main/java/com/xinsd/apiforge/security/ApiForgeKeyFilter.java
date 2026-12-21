package com.xinsd.apiforge.security;

import com.xinsd.apiforge.module.access.ApiForgeKeyService;
import com.xinsd.apiforge.module.access.ApiForgeKeyService.Gate;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** 拦运行时前缀。/open 认项目应用永久密钥或 12 小时临时密钥，其余运行时只认 12 小时密钥。管理接口 /api/** 不拦。 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class ApiForgeKeyFilter extends OncePerRequestFilter {
  public static final String PROJECT_APP_ID = "apiForge.projectAppId";

  private final ApiForgeKeyService apiForgeKeyService;
  private final InternalCallToken internalCallToken;

  public ApiForgeKeyFilter(ApiForgeKeyService apiForgeKeyService, InternalCallToken internalCallToken) {
    this.apiForgeKeyService = apiForgeKeyService;
    this.internalCallToken = internalCallToken;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
      filterChain.doFilter(request, response);
      return;
    }
    Target target = targetOf(RequestPaths.canonical(request));
    if (target == null) {
      filterChain.doFilter(request, response);
      return;
    }
    if (internalCallToken.matches(request.getHeader(InternalCallToken.HEADER))) {
      filterChain.doFilter(request, response);
      return;
    }
    Gate gate;
    try {
      gate = apiForgeKeyService.gate(
          request.getHeader(ApiForgeKeyService.HEADER),
          target.kind(),
          request.getMethod(),
          target.path()
      );
    } catch (Exception e) {
      // 密钥校验依赖 DB（runtime-keys），库故障此前裸 500 且长挂起（DEF-10）；快速失败给 503
      response.setStatus(503);
      response.setContentType("application/json;charset=UTF-8");
      response.getOutputStream().write("{\"error\":\"鉴权服务不可用，请稍后重试\"}".getBytes(StandardCharsets.UTF_8));
      return;
    }
    if (gate.allowed()) {
      if (gate.projectAppId() != null) {
        request.setAttribute(PROJECT_APP_ID, gate.projectAppId());
      }
      filterChain.doFilter(request, response);
      return;
    }
    response.setStatus(gate.status());
    response.setContentType("application/json;charset=UTF-8");
    byte[] body = ("{\"error\":\"" + gate.error() + "\"}").getBytes(StandardCharsets.UTF_8);
    response.getOutputStream().write(body);
  }

  public static Target targetOf(String uri) {
    if (uri == null) {
      return null;
    }
    if (covers(uri, "/mock")) {
      return new Target("mock", suffix(uri, "/mock"));
    }
    if (covers(uri, "/db-api")) {
      return new Target("db-api", suffix(uri, "/db-api"));
    }
    if (covers(uri, "/api-forward")) {
      return new Target("forward", suffix(uri, "/api-forward"));
    }
    if (covers(uri, "/open")) {
      return new Target("official", suffix(uri, "/open"));
    }
    return null;
  }

  private static boolean covers(String uri, String prefix) {
    return uri.equals(prefix) || uri.startsWith(prefix + "/");
  }

  private static String suffix(String uri, String prefix) {
    String rest = uri.substring(prefix.length());
    if (rest.isEmpty()) {
      return "/";
    }
    return rest.startsWith("/") ? rest : "/" + rest;
  }

  public record Target(String kind, String path) {}
}
