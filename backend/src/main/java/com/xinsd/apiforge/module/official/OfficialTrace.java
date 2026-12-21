package com.xinsd.apiforge.module.official;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 正式接口 /open 调用的链路采集器（一次调用一棵 span 树）。
 * 不用 ThreadLocal：编排 fetch 节点在 PARALLEL_POOL 工作线程执行，
 * 请求线程上显式传参，fetch 通过编排 context 的 {@link #CONTEXT_KEY} 传递。
 *
 * parent 推断规则：
 * - {@link #open}（顺序路径，仅请求线程使用）：parent = 共享栈顶；
 * - {@link #openChild}（并行/跨线程路径）：parent 由调用方显式给出（如编排 span 的 seq，
 *   经 context 的 {@code $traceSpan} 传递），并压入共享栈供其后续嵌套 span 继承；
 * - close 时按 seq 从栈中任意位置移除，避免并行兄弟 span 残留污染后续 parent。
 */
public final class OfficialTrace {
  /** 编排 context 中传递本收集器的键（与 $scope 同约定） */
  public static final String CONTEXT_KEY = "$trace";
  /** 编排 context 中传递「当前应作为 fetch span parent 的 span seq」的键 */
  public static final String CONTEXT_PARENT_KEY = "$traceSpan";

  private final long rootStartMillis = System.currentTimeMillis();
  private final List<Map<String, Object>> spans = new ArrayList<>();
  private final Deque<Integer> openStack = new ArrayDeque<>();

  private OfficialTrace() {
  }

  public static OfficialTrace start() {
    return new OfficialTrace();
  }

  public static OfficialTrace fromContext(Map<String, Object> context) {
    return context != null && context.get(CONTEXT_KEY) instanceof OfficialTrace trace ? trace : null;
  }

  /** 读取 context 里显式指定的 parent span seq；无则返回 null */
  public static Integer parentFromContext(Map<String, Object> context) {
    return context != null && context.get(CONTEXT_PARENT_KEY) instanceof Integer seq ? seq : null;
  }

  /** detail 里的长文本截断 */
  public static String snippet(Object text, int max) {
    if (text == null) {
      return "";
    }
    String trimmed = String.valueOf(text).strip();
    return trimmed.length() > max ? trimmed.substring(0, max) + "…" : trimmed;
  }

  /** 打开一个 span；trace 为 null 时返回空实现（非 /open 调用路径零开销） */
  public static Span openOrNull(OfficialTrace trace, String type, String name, Map<String, Object> detail) {
    return trace == null ? NoopSpan.INSTANCE : trace.open(type, name, detail);
  }

  /** 同 openOrNull，但 parent 由调用方显式指定（跨线程/并行场景） */
  public static Span openChildOrNull(OfficialTrace trace, Integer parentSeq, String type, String name, Map<String, Object> detail) {
    if (trace == null) {
      return NoopSpan.INSTANCE;
    }
    return trace.open(parentSeq, type, name, detail);
  }

  /** 顺序路径：parent = 当前栈顶（仅请求线程使用） */
  public Span open(String type, String name, Map<String, Object> detail) {
    return open(null, type, name, detail);
  }

  /** parent 为 null 时取当前栈顶，否则使用显式 parent */
  private Span open(Integer parentSeq, String type, String name, Map<String, Object> detail) {
    Map<String, Object> span = new LinkedHashMap<>();
    int seq;
    int parent;
    long startOffset;
    synchronized (this) {
      seq = spans.size();
      Integer top = parentSeq != null ? parentSeq : openStack.peek();
      parent = top == null ? -1 : top;
      startOffset = System.currentTimeMillis() - rootStartMillis;
      span.put("seq", seq);
      span.put("parent", parent);
      span.put("type", type);
      span.put("name", name);
      // detail 后续可能被 addDetail 补充，必须拷贝成可变 Map（调用方常用 Map.of 不可变结构）
      if (detail != null && !detail.isEmpty()) {
        span.put("detail", new LinkedHashMap<>(detail));
      }
      span.put("startOffsetMs", startOffset);
      span.put("status", "ok");
      spans.add(seq, span);
      openStack.push(seq);
    }
    return new SpanImpl(seq, System.currentTimeMillis());
  }

  public synchronized List<Map<String, Object>> snapshot() {
    return new ArrayList<>(spans);
  }

  public synchronized boolean hasErrors() {
    return spans.stream().anyMatch(span -> "error".equals(span.get("status")));
  }

  /** 可关闭的 span 句柄；close 记录耗时并出栈，必须 try/finally 保证 */
  public interface Span extends AutoCloseable {
    void setError(String message);

    void addDetail(String key, Object value);

    int getSeq();

    @Override
    void close();
  }

  private static final class NoopSpan implements Span {
    static final NoopSpan INSTANCE = new NoopSpan();

    @Override
    public void setError(String message) {
    }

    @Override
    public void addDetail(String key, Object value) {
    }

    @Override
    public int getSeq() {
      return -1;
    }

    @Override
    public void close() {
    }
  }

  private final class SpanImpl implements Span {
    private final int seq;
    private final long startMillis;
    private volatile String error;
    private volatile Map<String, Object> extraDetail;

    private SpanImpl(int seq, long startMillis) {
      this.seq = seq;
      this.startMillis = startMillis;
    }

    @Override
    public int getSeq() {
      return seq;
    }

    @Override
    public void setError(String message) {
      this.error = message;
    }

    @Override
    public void addDetail(String key, Object value) {
      synchronized (OfficialTrace.this) {
        if (extraDetail == null) {
          extraDetail = new LinkedHashMap<>();
        }
        extraDetail.put(key, value);
      }
    }

    @Override
    public void close() {
      long duration = System.currentTimeMillis() - startMillis;
      synchronized (OfficialTrace.this) {
        Map<String, Object> span = spans.get(seq);
        span.put("durationMs", (int) Math.max(duration, 0));
        if (error != null) {
          span.put("status", "error");
          span.put("error", error);
        }
        if (extraDetail != null) {
          @SuppressWarnings("unchecked")
          Map<String, Object> detail = (Map<String, Object>) span.computeIfAbsent("detail", k -> new LinkedHashMap<String, Object>());
          detail.putAll(extraDetail);
        }
        // 并行兄弟 span 的 close 顺序不可预期，按 seq 任意位置移除；
        // 残留只可能来自未 close 的编程错误，不会静默污染后续 span 的 parent
        openStack.remove(Integer.valueOf(seq));
      }
    }
  }
}
