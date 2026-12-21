package com.xinsd.apiforge.module.auth;

import java.util.concurrent.ConcurrentHashMap;

/** 按来源地址锁定登录。锁定期间不把失败次数清零，锁定过期后才重新计数。 */
public final class LoginThrottle {
  public static final int MAX_FAILURES = 5;
  public static final long LOCK_MILLIS = 15 * 60 * 1000L;
  private static final int MAX_ENTRIES = 10_000;

  private final ConcurrentHashMap<String, Attempt> attempts = new ConcurrentHashMap<>();

  public boolean locked(String client, long now) {
    Attempt attempt = attempts.get(key(client));
    return attempt != null && attempt.lockedUntil > now;
  }

  public void fail(String client, long now) {
    Attempt attempt = attempts.computeIfAbsent(key(client), ignored -> new Attempt());
    synchronized (attempt) {
      if (attempt.lockedUntil > now) {
        return;
      }
      if (attempt.lastFailure > 0 && now - attempt.lastFailure > LOCK_MILLIS) {
        attempt.count = 0;
        attempt.lockedUntil = 0;
      }
      attempt.lastFailure = now;
      attempt.count++;
      if (attempt.count >= MAX_FAILURES) {
        attempt.lockedUntil = now + LOCK_MILLIS;
      }
    }
    if (attempts.size() > MAX_ENTRIES) {
      attempts.entrySet().removeIf(entry -> entry.getValue().lockedUntil <= now);
    }
  }

  public void success(String client) {
    attempts.remove(key(client));
  }

  private static String key(String client) {
    return client == null || client.isBlank() ? "unknown" : client;
  }

  private static final class Attempt {
    private int count;
    private long lastFailure;
    private long lockedUntil;
  }
}
