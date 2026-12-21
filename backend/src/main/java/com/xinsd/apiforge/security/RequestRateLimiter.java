package com.xinsd.apiforge.security;

import java.util.concurrent.ConcurrentHashMap;

/** 固定一分钟窗口的来源地址计数。超限后本窗口内的后续请求继续拒绝。 */
public final class RequestRateLimiter {
  private static final int MAX_ENTRIES = 10_000;
  private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

  public boolean allow(String bucket, String client, int limit, long nowMillis) {
    if (limit <= 0) {
      return true;
    }
    long minute = nowMillis / 60_000L;
    String key = bucket + "\n" + (client == null || client.isBlank() ? "unknown" : client);
    Window window = windows.compute(key, (ignored, existing) -> {
      if (existing == null || existing.minute != minute) {
        return new Window(minute, 1);
      }
      existing.count++;
      return existing;
    });
    if (windows.size() > MAX_ENTRIES) {
      windows.entrySet().removeIf(entry -> entry.getValue().minute != minute);
    }
    return window.count <= limit;
  }

  private static final class Window {
    private final long minute;
    private int count;

    private Window(long minute, int count) {
      this.minute = minute;
      this.count = count;
    }
  }
}
