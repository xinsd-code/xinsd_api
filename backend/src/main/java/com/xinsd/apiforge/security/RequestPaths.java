package com.xinsd.apiforge.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.util.UrlPathHelper;

/**
 * 鉴权用的路径必须和 Spring 最终分发的路径一致。
 * 原始 requestURI 会漏过 {@code /%61pi/...} 和 {@code /api;probe/...}，容器解码、去掉分号后再匹配控制器。
 */
public final class RequestPaths {
  private static final UrlPathHelper HELPER = new UrlPathHelper();

  static {
    HELPER.setUrlDecode(true);
    HELPER.setRemoveSemicolonContent(true);
    HELPER.setAlwaysUseFullPath(true);
  }

  private RequestPaths() {}

  public static String canonical(HttpServletRequest request) {
    if (request == null) {
      return "/";
    }
    String path = HELPER.getPathWithinApplication(request);
    if (path == null || path.isBlank()) {
      return "/";
    }
    return path.startsWith("/") ? path : "/" + path;
  }
}
