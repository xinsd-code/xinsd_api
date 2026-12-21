package com.xinsd.apiforge.common;

import java.util.List;
import java.util.function.Supplier;

/**
 * 运行时路由表的进程内缓存：热路径（/mock /api-forward /db-api 每请求匹配）避免全表扫描，
 * 管理端增删改后调用 evict() 失效；另一进程最迟在 TTL 后重新加载。
 * 约定：loader 必须返回非 null 列表且元素非 null（List.copyOf 不容忍 null 元素）；
 * 元素对象按不可变对待（写路径应基于 findById 的新实例修改，不原地改缓存元素）。
 */
public final class RouteCache<T> {
  /** 管理端和官方运行时是两个进程，写路径的 evict 到不了另一边。TTL 到期后 get 重新加载。 */
  public static final long DEFAULT_TTL_MILLIS = 2_000L;

  private final Supplier<List<T>> loader;
  private final long ttlMillis;
  private volatile List<T> cache;
  private volatile long loadedAt;
  /** 失效代数：evict 递增。加载期间发生 evict 时，旧快照不再发布（避免丢失失效信号）。 */
  private volatile long generation;

  public RouteCache(Supplier<List<T>> loader) {
    this(loader, DEFAULT_TTL_MILLIS);
  }

  public RouteCache(Supplier<List<T>> loader, long ttlMillis) {
    this.loader = loader;
    this.ttlMillis = ttlMillis;
  }

  public List<T> get() {
    List<T> snapshot = cache;
    if (snapshot != null && !expired()) {
      return snapshot;
    }
    synchronized (this) {
      if (cache != null && !expired()) {
        return cache;
      }
      long target = generation;
      List<T> loaded = List.copyOf(loader.get());
      if (generation == target) {
        cache = loaded;
        loadedAt = System.currentTimeMillis();
      }
      return loaded;
    }
  }

  public void evict() {
    generation++;
    cache = null;
  }

  private boolean expired() {
    return System.currentTimeMillis() - loadedAt >= ttlMillis;
  }
}
