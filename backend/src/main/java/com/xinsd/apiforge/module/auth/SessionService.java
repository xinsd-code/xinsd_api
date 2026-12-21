package com.xinsd.apiforge.module.auth;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.module.auth.dto.AuthInitResponse;
import com.xinsd.apiforge.security.ClientAddresses;
import com.xinsd.apiforge.security.SessionContext;
import com.xinsd.apiforge.security.SessionFilter;
import com.xinsd.apiforge.security.SessionHolder;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Service;

@Service
public class SessionService {
  private final SessionFilter sessionFilter;
  private final AdminCredentials credentials;
  private final LoginThrottle throttle = new LoginThrottle();

  public SessionService(SessionFilter sessionFilter, AdminCredentials credentials) {
    this.sessionFilter = sessionFilter;
    this.credentials = credentials;
  }

  public AuthInitResponse init(HttpServletRequest request, HttpServletResponse response) {
    SessionContext existing = SessionHolder.get();
    if (existing != null) {
      return new AuthInitResponse(true, existing.getUserId(), existing.getWorkspaceId(), null);
    }
    if (credentials.enabled()) {
      // 启用口令登录后，未登录的 init 不再自动发会话，由前端展示登录页
      throw new ApiException(401, "未登录");
    }
    sessionFilter.ensureSession(request, response);
    return new AuthInitResponse(true, null, null, "Session created successfully");
  }

  public AuthInitResponse login(String password, HttpServletRequest request, HttpServletResponse response) {
    if (!credentials.enabled()) {
      sessionFilter.ensureSession(request, response);
      return new AuthInitResponse(true, null, null, "登录未启用");
    }
    String client = ClientAddresses.peer(request);
    long now = System.currentTimeMillis();
    if (throttle.locked(client, now)) {
      throw new ApiException(429, "尝试次数过多，请稍后再试");
    }
    String user = credentials.authenticate(password);
    if (user == null) {
      throttle.fail(client, now);
      throw new ApiException(401, "访问口令不正确");
    }
    throttle.success(client);
    SessionContext context = sessionFilter.createSession(request, response, user);
    return new AuthInitResponse(true, context.getUserId(), context.getWorkspaceId(), null);
  }

}
