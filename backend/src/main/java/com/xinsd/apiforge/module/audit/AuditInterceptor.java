package com.xinsd.apiforge.module.audit;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 管理面变更请求审计拦截器：登记到 /api/**，只记 POST/PUT/DELETE（GET 查询不审计）。
 * 剔除高流量调试通道（/api/proxy 试运行转发、/api/forwards/ai-chat），它们不是配置变更。
 */
@Component
public class AuditInterceptor implements HandlerInterceptor {
  private static final java.util.Set<String> EXCLUDED_PATHS = java.util.Set.of("/api/proxy", "/api/forwards/ai-chat");
  private static final java.util.Set<String> AUDITED_METHODS = java.util.Set.of("POST", "PUT", "PATCH", "DELETE");

  private final AuditService auditService;

  public AuditInterceptor(AuditService auditService) {
    this.auditService = auditService;
  }

  @Override
  public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
    String method = request.getMethod();
    if (!AUDITED_METHODS.contains(method)) {
      return;
    }
    String path = request.getRequestURI();
    if (EXCLUDED_PATHS.contains(path)) {
      return;
    }
    int status = response.getStatus();
    auditService.record(method, path, status);
  }
}
