package com.xinsd.apiforge.security;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.module.project.ProjectQuotaService;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.util.Map;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 21)
public class ProjectQuotaFilter extends OncePerRequestFilter {
  private final ProjectQuotaService quotas;
  public ProjectQuotaFilter(ProjectQuotaService quotas) { this.quotas = quotas; }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
    Object project = request.getAttribute(ApiForgeKeyFilter.PROJECT_APP_ID);
    if (project == null) { chain.doFilter(request, response); return; }
    ProjectQuotaService.Admission admission;
    try {
      var target = ApiForgeKeyFilter.targetOf(RequestPaths.canonical(request));
      admission = quotas.acquire(String.valueOf(project), request.getMethod(), target.path());
    } catch (ApiException e) {
      reject(response, e.getStatus(), e.getMessage()); return;
    } catch (Exception e) {
      org.slf4j.LoggerFactory.getLogger(getClass()).error("应用配额校验失败", e);
      reject(response, 503, "配额服务不可用"); return;
    }
    if (!admission.allowed()) {
      response.setHeader("Retry-After", String.valueOf(admission.retryAfter()));
      reject(response, 429, admission.error()); return;
    }
    try {
      chain.doFilter(request, response);
    } finally {
      // 现有流式接口同步写回 servlet；同时覆盖以后采用 Servlet 异步响应的情况。
      if (request.isAsyncStarted()) {
        request.getAsyncContext().addListener(new AsyncListener() {
          public void onComplete(AsyncEvent event) { quotas.release(admission.leaseId()); }
          public void onTimeout(AsyncEvent event) { quotas.release(admission.leaseId()); }
          public void onError(AsyncEvent event) { quotas.release(admission.leaseId()); }
          public void onStartAsync(AsyncEvent event) { event.getAsyncContext().addListener(this); }
        });
      } else quotas.release(admission.leaseId());
    }
  }
  private void reject(HttpServletResponse response, int status, String message) throws IOException {
    response.setStatus(status); response.setContentType("application/json;charset=UTF-8");
    response.getWriter().write(Jsons.write(Map.of("error", message)));
  }
}
