package com.xinsd.apiforge.integration;

import org.springframework.http.server.PathContainer;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

import java.util.LinkedHashMap;
import java.util.Map;

public final class PathMatcher {
  private static final PathPatternParser PARSER = new PathPatternParser();

  private PathMatcher() {}

  public static String normalize(String path) {
    String normalized = path == null || path.isBlank() ? "/" : path;
    if (!normalized.startsWith("/")) {
      normalized = "/" + normalized;
    }
    if (normalized.length() > 1 && normalized.endsWith("/")) {
      normalized = normalized.substring(0, normalized.length() - 1);
    }
    return normalized;
  }

  public static MatchResult match(String pattern, String requestPath) {
    try {
      String springPattern = normalize(pattern).replaceAll(":([A-Za-z0-9_]+)", "{$1}");
      PathPattern parsed = PARSER.parse(springPattern);
      PathPattern.PathMatchInfo info = parsed.matchAndExtract(PathContainer.parsePath(normalize(requestPath)));
      if (info == null) {
        return MatchResult.miss();
      }
      Map<String, String> params = new LinkedHashMap<>(info.getUriVariables());
      return MatchResult.hit(params);
    } catch (Exception e) {
      return MatchResult.miss();
    }
  }

  public record MatchResult(boolean matched, Map<String, String> params) {
    public static MatchResult miss() {
      return new MatchResult(false, Map.of());
    }

    public static MatchResult hit(Map<String, String> params) {
      return new MatchResult(true, params);
    }
  }
}
