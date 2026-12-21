package com.xinsd.apiforge.security;

public final class SessionHolder {
  private static final ThreadLocal<SessionContext> HOLDER = new ThreadLocal<>();

  private SessionHolder() {}

  public static void set(SessionContext context) {
    HOLDER.set(context);
  }

  public static SessionContext get() {
    return HOLDER.get();
  }

  public static SessionContext require() {
    SessionContext context = HOLDER.get();
    if (context == null) {
      throw com.xinsd.apiforge.common.ApiException.unauthorized();
    }
    return context;
  }

  /** 旧数据及没有请求会话的导入沿用平台默认工作区。 */
  public static String workspaceForInsert() {
    SessionContext session = get();
    return session == null ? "default-workspace" : session.getWorkspaceId();
  }

  public static void clear() {
    HOLDER.remove();
  }
}
