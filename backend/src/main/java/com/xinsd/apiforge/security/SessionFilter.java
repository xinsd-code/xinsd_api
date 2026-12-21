package com.xinsd.apiforge.security;

import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.module.auth.SessionMapper;
import com.xinsd.apiforge.module.auth.AdminCredentials;
import com.xinsd.apiforge.module.auth.SessionRecord;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class SessionFilter extends OncePerRequestFilter {
  /** 这些前缀不需要会话；其余 /api/** 一律要求已初始化的会话。 */
  private static final List<String> PUBLIC = List.of("/api/auth", "/api/health");

  private final SessionMapper sessionMapper;
  private final String cookieName;
  private final long ttlHours;
  private final String defaultUser;
  private final String defaultWorkspace;
  /** 配置了 APP_ADMIN_PASSWORD 后启用口令登录：未登录的 /api/auth/init 返回 401，由前端展示登录页 */
  private final AdminCredentials credentials;

  public SessionFilter(
      SessionMapper sessionMapper,
      @Value("${app.session.cookie-name}") String cookieName,
      @Value("${app.session.ttl-hours}") long ttlHours,
      @Value("${app.session.default-user}") String defaultUser,
      @Value("${app.session.default-workspace}") String defaultWorkspace,
      AdminCredentials credentials
  ) {
    this.sessionMapper = sessionMapper;
    this.cookieName = cookieName;
    this.ttlHours = ttlHours;
    this.defaultUser = defaultUser;
    this.defaultWorkspace = defaultWorkspace;
    this.credentials = credentials;
  }

  public boolean isAuthEnabled() {
    return credentials.enabled();
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    try {
      String path = RequestPaths.canonical(request);
      if (path.startsWith("/api/agent/v1/") && path.matches("/api/agent/v1/[a-z-]+(?:/[a-zA-Z0-9_-]+){0,2}")) {
        filterChain.doFilter(request, response); // AgentController 单独校验 Bearer 凭证
        return;
      }
      boolean isPublic = PUBLIC.stream().anyMatch(path::startsWith);
      boolean options = "OPTIONS".equalsIgnoreCase(request.getMethod());
      String sessionId = readCookie(request);
      SessionRecord record = sessionId == null ? null : sessionMapper.findById(sessionId);
      if (record != null && (isExpired(record.getCreatedAt()) || !credentials.acceptsSession(record.getUserId()))) {
        sessionMapper.deleteById(record.getId());
        record = null;
        sessionId = null;
      }
      if (!isPublic && !options && path.startsWith("/api/") && record == null) {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType("application/json;charset=UTF-8");
        response.getOutputStream().write(
            ("{\"error\":\"未登录或会话已过期，请先访问 /api/auth/init 初始化会话\"}")
                .getBytes(StandardCharsets.UTF_8));
        return;
      }
      if (record != null) {
        SessionHolder.set(new SessionContext(record.getId(), record.getUserId(), record.getWorkspaceId()));
      }
      filterChain.doFilter(request, response);
    } finally {
      SessionHolder.clear();
    }
  }

  public SessionContext ensureSession(HttpServletRequest request, HttpServletResponse response) {
    SessionContext existing = SessionHolder.get();
    if (existing != null) {
      return existing;
    }
    return createSession(request, response, defaultUser);
  }

  public SessionContext createSession(HttpServletRequest request, HttpServletResponse response, String user) {
    String sessionId = Ids.nanoid();
    SessionRecord record = new SessionRecord();
    record.setId(sessionId);
    record.setUserId(user);
    record.setWorkspaceId(defaultWorkspace);
    record.setCreatedAt(Ids.nowIso());
    sessionMapper.insert(record);
    // 顺带清掉过期会话：过期行过去只在同一个过期 Cookie 再次被带上时才删，没人再来的会话会一直留在表里。
    // created_at 是 ISO 字符串、按字符串比较，分不清同一秒内的小数：截止时间取整到秒并再往前留 1 秒，保证只删 isExpired 必然判定过期的行
    sessionMapper.deleteExpired(Instant.now().minus(ttlHours, ChronoUnit.HOURS).minusSeconds(1).truncatedTo(ChronoUnit.SECONDS).toString());
    SessionContext previous = SessionHolder.get();
    if (previous != null) sessionMapper.deleteById(previous.getSessionId());
    addCookie(response, sessionId, request.isSecure());
    SessionContext context = new SessionContext(sessionId, user, defaultWorkspace);
    SessionHolder.set(context);
    return context;
  }

  private boolean isExpired(String createdAt) {
    try {
      return Instant.parse(createdAt).plus(ttlHours, ChronoUnit.HOURS).isBefore(Instant.now());
    } catch (Exception e) {
      return true;
    }
  }

  private String readCookie(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (cookieName.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
        return cookie.getValue();
      }
    }
    return null;
  }

  private void addCookie(HttpServletResponse response, String sessionId, boolean secure) {
    Cookie cookie = new Cookie(cookieName, sessionId);
    cookie.setHttpOnly(true);
    cookie.setPath("/");
    cookie.setMaxAge((int) (ttlHours * 3600));
    cookie.setSecure(secure);
    cookie.setAttribute("SameSite", "Lax");
    response.addCookie(cookie);
  }
}
