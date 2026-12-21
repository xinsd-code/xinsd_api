package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@SuppressWarnings("unchecked")
public final class OrchestrationEngine {
  private static final ExecutorService PARALLEL_POOL = Executors.newFixedThreadPool(
      Math.min(8, Math.max(2, Runtime.getRuntime().availableProcessors())),
      runnable -> {
        Thread thread = new Thread(runnable, "orch-parallel");
        thread.setDaemon(true);
        return thread;
      }
  );

  /** 标记当前线程是否为编排池线程：fetch 节点在池内触发嵌套编排时必须串行，否则池占满即循环等待死锁。 */
  private static final ThreadLocal<Boolean> IN_POOL = ThreadLocal.withInitial(() -> false);

  private OrchestrationEngine() {}

  @FunctionalInterface
  public interface SourceFetcher {
    Object fetch(Map<String, Object> fetchConfig, Object currentData, Map<String, Object> context);
  }

  public static Object applyOrchestration(Object data, Map<String, Object> config, Map<String, Object> context) {
    return applyOrchestration(data, config, context, null);
  }

  /** 一个工作流最多允许的数据源转发（fetch）节点数，与前端 orchestration-engine.ts 的 MAX_FETCH_NODES 保持一致。 */
  public static final int MAX_FETCH_NODES = 2;

  private static void ensureFetchLimit(List<Map<String, Object>> nodes) {
    long fetchCount = nodes.stream().filter(node -> "fetch".equals(node.get("type"))).count();
    if (fetchCount > MAX_FETCH_NODES) {
      throw ApiException.badRequest("数据源转发节点最多支持 " + MAX_FETCH_NODES + " 个");
    }
  }

  public static Object applyOrchestration(Object data, Map<String, Object> config, Map<String, Object> context, SourceFetcher fetcher) {
    List<Map<String, Object>> nodes = nodesOf(config);
    if (nodes.isEmpty()) {
      return data;
    }
    ensureFetchLimit(nodes);
    ExecutionPlan plan = ExecutionPlan.of(nodes, edgesOf(config));
    Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
    for (Map<String, Object> node : plan.order) {
      byId.put(String.valueOf(node.get("id")), node);
    }
    Map<String, Object> results = new LinkedHashMap<>();
    // $sources 由并行 fetch 写、其他节点无锁读：在串行阶段预置并发容器，消除首次写入的竞争。
    // 仅在调用方未提供 $sources 时预置；调用方 context 可能为不可变 Map，写入失败静默跳过
    if (context != null && !context.containsKey("$sources")) {
      try {
        context.put("$sources", new java.util.concurrent.ConcurrentHashMap<>());
      } catch (UnsupportedOperationException ignored) {
        // 不可变 context：维持原行为（无 fetch 节点时不受影响）
      }
    }
    for (List<String> layer : plan.layers) {
      runLayer(layer, data, results, plan.upstreams, byId, context, fetcher);
    }
    return finish(data, results, plan.finalNodeIds);
  }

  public static Map<String, Object> applyOrchestrationUpTo(Object data, Map<String, Object> config, String nodeId, Map<String, Object> context) {
    return applyOrchestrationUpTo(data, config, nodeId, context, null);
  }

  public static Map<String, Object> applyOrchestrationUpTo(Object data, Map<String, Object> config, String nodeId, Map<String, Object> context, SourceFetcher fetcher) {
    List<Map<String, Object>> nodes = nodesOf(config);
    ensureFetchLimit(nodes);
    ExecutionPlan plan = ExecutionPlan.of(nodes, edgesOf(config));
    Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
    for (Map<String, Object> node : plan.order) {
      byId.put(String.valueOf(node.get("id")), node);
    }
    Map<String, Object> nodeResults = new LinkedHashMap<>();
    Map<String, Object> results = new LinkedHashMap<>();
    Object result = data;
    for (List<String> layer : plan.layers) {
      runLayer(layer, data, results, plan.upstreams, byId, context, fetcher);
      for (String id : layer) {
        result = results.get(id);
        nodeResults.put(id, Jsons.deepClone(result));
      }
      if (layer.contains(nodeId)) {
        result = results.get(nodeId);
        break;
      }
    }
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("result", result);
    payload.put("nodeResults", nodeResults);
    payload.put("nodeId", nodeId);
    payload.put("sources", sourcesSnapshot(context));
    return payload;
  }

  public static final String INPUT_NODE_ID = "__input__";
  public static final String OUTPUT_NODE_ID = "__output__";

  /** Execution order derived from edges (or node order when no edges are configured). Mirrors frontend orchestration-graph.ts. */
  static final class ExecutionPlan {
    final List<Map<String, Object>> order = new ArrayList<>();
    final List<List<String>> layers = new ArrayList<>();
    final Map<String, List<String>> upstreams = new LinkedHashMap<>();
    final List<String> finalNodeIds = new ArrayList<>();

    static ExecutionPlan of(List<Map<String, Object>> nodes, List<Map<String, Object>> edges) {
      List<Map<String, Object>> sorted = new ArrayList<>(nodes);
      sorted.sort((a, b) -> Integer.compare(order(a), order(b)));
      Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
      for (Map<String, Object> node : sorted) {
        byId.put(String.valueOf(node.get("id")), node);
      }
      List<String[]> links = new ArrayList<>();
      if (edges == null) {
        String previous = INPUT_NODE_ID;
        for (String id : byId.keySet()) {
          links.add(new String[] {previous, id});
          previous = id;
        }
        links.add(new String[] {previous, OUTPUT_NODE_ID});
      } else {
        for (Map<String, Object> edge : edges == null ? List.<Map<String, Object>>of() : edges) {
          String source = String.valueOf(edge.get("source"));
          String target = String.valueOf(edge.get("target"));
          boolean validSource = INPUT_NODE_ID.equals(source) || byId.containsKey(source);
          boolean validTarget = OUTPUT_NODE_ID.equals(target) || byId.containsKey(target);
          if (validSource && validTarget && !source.equals(target)) {
            links.add(new String[] {source, target});
          }
        }
      }
      Map<String, List<String>> outgoing = new LinkedHashMap<>();
      Map<String, List<String>> incoming = new LinkedHashMap<>();
      for (String[] link : links) {
        outgoing.computeIfAbsent(link[0], key -> new ArrayList<>()).add(link[1]);
        incoming.computeIfAbsent(link[1], key -> new ArrayList<>()).add(link[0]);
      }
      java.util.Set<String> reachable = new java.util.LinkedHashSet<>();
      java.util.Deque<String> queue = new java.util.ArrayDeque<>();
      queue.add(INPUT_NODE_ID);
      while (!queue.isEmpty()) {
        String current = queue.poll();
        for (String next : outgoing.getOrDefault(current, List.of())) {
          if (OUTPUT_NODE_ID.equals(next) || !reachable.add(next)) {
            continue;
          }
          queue.add(next);
        }
      }
      Map<String, Integer> indegree = new LinkedHashMap<>();
      for (String id : reachable) {
        int count = 0;
        for (String source : incoming.getOrDefault(id, List.of())) {
          if (reachable.contains(source)) {
            count++;
          }
        }
        indegree.put(id, count);
      }
      java.util.Deque<String> ready = new java.util.ArrayDeque<>();
      for (String id : byId.keySet()) {
        if (reachable.contains(id) && indegree.get(id) == 0) {
          ready.add(id);
        }
      }
      ExecutionPlan plan = new ExecutionPlan();
      List<String> orderedIds = new ArrayList<>();
      while (!ready.isEmpty()) {
        String current = ready.poll();
        orderedIds.add(current);
        plan.order.add(byId.get(current));
        for (String next : outgoing.getOrDefault(current, List.of())) {
          if (!reachable.contains(next)) {
            continue;
          }
          int remaining = indegree.get(next) - 1;
          indegree.put(next, remaining);
          if (remaining == 0) {
            ready.add(next);
          }
        }
      }
      if (orderedIds.size() < reachable.size()) {
        throw ApiException.badRequest("编排连线存在循环，无法执行");
      }
      Map<String, Integer> rank = new LinkedHashMap<>();
      for (String id : orderedIds) {
        List<String> sources = new ArrayList<>();
        int nodeRank = 0;
        for (String source : incoming.getOrDefault(id, List.of())) {
          if (orderedIds.contains(source)) {
            sources.add(source);
            nodeRank = Math.max(nodeRank, rank.get(source) + 1);
          }
        }
        plan.upstreams.put(id, sources);
        rank.put(id, nodeRank);
      }
      int maxRank = rank.values().stream().mapToInt(Integer::intValue).max().orElse(0);
      for (int layer = 0; layer <= maxRank; layer++) {
        List<String> ids = new ArrayList<>();
        for (String id : orderedIds) {
          if (rank.get(id) == layer) {
            ids.add(id);
          }
        }
        if (!ids.isEmpty()) {
          plan.layers.add(ids);
        }
      }
      boolean outputLinked = false;
      for (String source : incoming.getOrDefault(OUTPUT_NODE_ID, List.of())) {
        if (INPUT_NODE_ID.equals(source) || orderedIds.contains(source)) {
          outputLinked = true;
          if (orderedIds.contains(source)) {
            plan.finalNodeIds.add(source);
          }
        }
      }
      if (!outputLinked && !orderedIds.isEmpty()) {
        plan.finalNodeIds.add(orderedIds.get(orderedIds.size() - 1));
      }
      return plan;
    }
  }

  private static void runLayer(
      List<String> layer,
      Object data,
      Map<String, Object> results,
      Map<String, List<String>> upstreams,
      Map<String, Map<String, Object>> byId,
      Map<String, Object> context,
      SourceFetcher fetcher
  ) {
    if (layer.size() < 2 || IN_POOL.get()) {
      // 嵌套编排（池线程内）强制串行：同层并行会提交回已满的池并阻塞等待，形成循环等待
      for (String id : layer) {
        results.put(id, applyNode(branchInput(id, data, results, upstreams), byId.get(id), context, fetcher));
      }
      return;
    }
    List<Object> inputs = new ArrayList<>();
    for (String id : layer) {
      inputs.add(branchInput(id, data, results, upstreams));
    }
    List<Future<Object>> futures = new ArrayList<>();
    for (int i = 0; i < layer.size(); i++) {
      Object input = inputs.get(i);
      Map<String, Object> node = byId.get(layer.get(i));
      futures.add(PARALLEL_POOL.submit(() -> {
        IN_POOL.set(true);
        try {
          return applyNode(input, node, context, fetcher);
        } finally {
          IN_POOL.remove();
        }
      }));
    }
    for (int i = 0; i < layer.size(); i++) {
      try {
        results.put(layer.get(i), futures.get(i).get());
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        cancelAll(futures);
        throw new IllegalStateException("并行编排被中断", e);
      } catch (ExecutionException e) {
        cancelAll(futures);
        Throwable cause = e.getCause() == null ? e : e.getCause();
        if (cause instanceof RuntimeException runtime) {
          throw runtime;
        }
        throw new IllegalStateException(cause);
      }
    }
  }

  /** 同层某个节点失败后取消其余仍在执行的任务，避免无效请求继续写共享上下文。 */
  private static void cancelAll(List<Future<Object>> futures) {
    for (Future<Object> future : futures) {
      future.cancel(true);
    }
  }

  private static Object branchInput(String id, Object data, Map<String, Object> results, Map<String, List<String>> upstreams) {
    List<String> sources = upstreams.getOrDefault(id, List.of());
    if (sources.isEmpty()) {
      return data;
    }
    List<Object> values = new ArrayList<>();
    for (String source : sources) {
      values.add(results.get(source));
    }
    return mergeBranchResults(values);
  }

  private static Object finish(Object data, Map<String, Object> results, List<String> finalNodeIds) {
    if (finalNodeIds.isEmpty()) {
      return data;
    }
    List<Object> values = new ArrayList<>();
    for (String id : finalNodeIds) {
      values.add(results.get(id));
    }
    return mergeBranchResults(values);
  }

  private static Object mergeBranchResults(List<Object> values) {
    if (values.size() == 1) {
      return values.get(0);
    }
    if (values.stream().allMatch(OrchestrationEngine::isMap)) {
      Map<String, Object> merged = new LinkedHashMap<>();
      for (Object value : values) {
        for (Map.Entry<String, Object> entry : ((Map<String, Object>) value).entrySet()) {
          merged.putIfAbsent(entry.getKey(), entry.getValue());
        }
      }
      return merged;
    }
    Map<String, Object> wrapped = new LinkedHashMap<>();
    for (int i = 0; i < values.size(); i++) {
      wrapped.put("branch" + (i + 1), values.get(i));
    }
    return wrapped;
  }

  /** {@code null} means the legacy config has no edges field and should run as a linear chain. */
  private static List<Map<String, Object>> edgesOf(Map<String, Object> config) {
    if (config == null || !config.containsKey("edges")) {
      return null;
    }
    if (!(config.get("edges") instanceof List<?> list)) {
      return List.of();
    }
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : list) {
      if (item instanceof Map<?, ?>) {
        result.add(Jsons.map(item));
      }
    }
    return result;
  }

  public static Object applyNode(Object data, Map<String, Object> node, Map<String, Object> context) {
    return applyNode(data, node, context, null);
  }

  public static Object applyNode(Object data, Map<String, Object> node, Map<String, Object> context, SourceFetcher fetcher) {
    String type = String.valueOf(node.getOrDefault("type", ""));
    Map<String, Object> config = Jsons.map(node.getOrDefault("config", Map.of()));
    return switch (type) {
      case "filter" -> applyFilter(data, config);
      case "map" -> applyMap(data, config, context);
      case "compute" -> applyCompute(data, config, context);
      case "sort" -> applySort(data, config);
      case "join" -> leftJoin(data, config, context);
      case "output" -> projectOutput(data, config, context);
      case "fetch" -> {
        // nodeId 仅作为服务层构造 fetch 缓存 key 的输入，不影响引擎输出语义
        Map<String, Object> fetchConfig = new LinkedHashMap<>(config);
        fetchConfig.putIfAbsent("nodeId", node.get("id"));
        yield applyFetch(data, fetchConfig, context, fetcher);
      }
      default -> data;
    };
  }

  private static Object leftJoin(Object data, Map<String,Object> config, Map<String,Object> context) {
    Object left = resolveRef(String.valueOf(config.get("left")), data, context);
    Object right = resolveRef(String.valueOf(config.get("right")), data, context);
    if (!(left instanceof List<?> rows) || !(right instanceof List<?> lookup))
      throw ApiException.badRequest("关联节点的左右输入必须是数组");
    String leftKey = String.valueOf(config.get("leftKey")), rightKey = String.valueOf(config.get("rightKey"));
    String alias = String.valueOf(config.get("as"));
    Map<Object,Object> index = new LinkedHashMap<>();
    for (Object item : lookup) {
      Object key = getByPath(item,rightKey);
      if (key != null) index.putIfAbsent(key.toString(),item);
    }
    List<Object> result = new ArrayList<>();
    for (Object item : rows) {
      Object key = getByPath(item,leftKey);
      if (!(item instanceof Map<?, ?>)) throw ApiException.badRequest("左侧数组元素必须是对象");
      Map<String,Object> row = Jsons.map(item);
      row.put(alias,key == null ? null : index.get(key.toString()));
      result.add(row);
    }
    return result;
  }

  private static Object projectOutput(Object data, Map<String,Object> config, Map<String,Object> context) {
    Map<String,Object> fields = Jsons.map(config.get("fields"));
    if (fields == null || fields.isEmpty()) throw ApiException.badRequest("结果组装需要至少一个输出字段");
    boolean merge = "merge".equals(config.get("mode"));
    java.util.function.Function<Object,Object> project = row -> {
      Map<String,Object> out = merge && row instanceof Map<?,?> ? Jsons.map(row) : new LinkedHashMap<>();
      fields.forEach((key,ref) -> out.put(key,resolveRef(String.valueOf(ref),row,context)));
      return out;
    };
    return data instanceof List<?> rows ? rows.stream().map(project).toList() : project.apply(data);
  }

  public static void validateGraph(Map<String,Object> graph) {
    var nodes = nodesOf(graph);
    ensureFetchLimit(nodes);
    var plan = ExecutionPlan.of(nodes,edgesOf(graph));
    if (plan.order.size() != nodes.size()) throw ApiException.badRequest("编排存在重复或不可达节点");
  }

  public static Object sourcesSnapshot(Map<String, Object> context) {
    if (context == null || !(context.get("$sources") instanceof Map<?, ?>)) {
      return Map.of();
    }
    return Jsons.deepClone(context.get("$sources"));
  }

  private static List<Map<String, Object>> nodesOf(Map<String, Object> config) {
    if (config == null) {
      return List.of();
    }
    Object nodes = config.get("nodes");
    if (!(nodes instanceof List<?> list) || list.isEmpty()) {
      return List.of();
    }
    List<Map<String, Object>> result = new ArrayList<>();
    for (Object item : list) {
      result.add(Jsons.map(item));
    }
    return result;
  }

  private static int order(Map<String, Object> node) {
    Object value = node.get("order");
    if (value instanceof Number number) {
      return number.intValue();
    }
    return 0;
  }

  private record PathSegment(String key, Integer index, boolean wildcard) {}

  private static List<PathSegment> parsePath(String path) {
    List<PathSegment> segments = new ArrayList<>();
    if (path == null) {
      return segments;
    }
    for (String raw : path.split("\\.")) {
      if (raw.isEmpty()) {
        continue;
      }
      Matcher matcher = Pattern.compile("^([^\\[\\]]+)(?:\\[(\\d*)])?$").matcher(raw);
      if (!matcher.matches()) {
        segments.add(new PathSegment(raw, null, false));
        continue;
      }
      String key = matcher.group(1);
      String bracket = matcher.group(2);
      if (bracket == null) {
        segments.add(new PathSegment(key, null, false));
      } else if (bracket.isEmpty()) {
        segments.add(new PathSegment(key, null, true));
      } else {
        segments.add(new PathSegment(key, Integer.parseInt(bracket), false));
      }
    }
    return segments;
  }

  private static boolean isMap(Object value) {
    return value instanceof Map<?, ?>;
  }

  private static Object getByPath(Object obj, String path) {
    if (path == null || path.isEmpty()) {
      return obj;
    }
    List<Object> values = new ArrayList<>();
    values.add(obj);
    boolean hasWildcard = false;
    for (PathSegment segment : parsePath(path)) {
      List<Object> nextValues = new ArrayList<>();
      for (Object value : values) {
        if (!isMap(value)) {
          continue;
        }
        Object next = ((Map<String, Object>) value).get(segment.key);
        if (segment.wildcard) {
          hasWildcard = true;
          if (next instanceof List<?> list) {
            nextValues.addAll(list);
          }
        } else if (segment.index != null) {
          if (next instanceof List<?> list && segment.index < list.size()) {
            nextValues.add(list.get(segment.index));
          }
        } else {
          nextValues.add(next);
        }
      }
      values = nextValues;
      if (values.isEmpty()) {
        break;
      }
    }
    return hasWildcard ? values : (values.isEmpty() ? null : values.get(0));
  }

  private static Object cloneContainer(Object value) {
    if (value instanceof List<?> list) {
      return new ArrayList<>(list);
    }
    if (isMap(value)) {
      return new LinkedHashMap<>((Map<String, Object>) value);
    }
    return new LinkedHashMap<>();
  }

  private static Object setByPath(Object obj, String path, Object value) {
    if (path == null || path.isEmpty()) {
      return value;
    }
    List<PathSegment> segments = parsePath(path);
    if (segments.stream().anyMatch(segment -> segment.wildcard)) {
      return obj;
    }
    Object result = cloneContainer(obj);
    Map<String, Object> current = (Map<String, Object>) result;
    for (int i = 0; i < segments.size(); i++) {
      PathSegment segment = segments.get(i);
      boolean last = i == segments.size() - 1;
      if (segment.index != null) {
        Object existing = current.get(segment.key);
        List<Object> array = existing instanceof List<?> list ? new ArrayList<>(list) : new ArrayList<>();
        while (array.size() <= segment.index) {
          array.add(null);
        }
        if (last) {
          array.set(segment.index, value);
          current.put(segment.key, array);
        } else {
          array.set(segment.index, cloneContainer(array.get(segment.index)));
          current.put(segment.key, array);
          current = (Map<String, Object>) array.get(segment.index);
        }
        continue;
      }
      if (last) {
        current.put(segment.key, value);
      } else {
        current.put(segment.key, cloneContainer(current.get(segment.key)));
        current = (Map<String, Object>) current.get(segment.key);
      }
    }
    return result;
  }

  private static Object removeByPath(Object data, String path) {
    List<PathSegment> segments = parsePath(path);
    if (segments.isEmpty()) {
      return data;
    }
    return removeBySegments(data, segments, 0);
  }

  private static Object removeBySegments(Object current, List<PathSegment> segments, int index) {
    if (current == null || index >= segments.size()) {
      return current;
    }
    PathSegment segment = segments.get(index);
    boolean last = index == segments.size() - 1;
    if (current instanceof List<?> list) {
      if (segment.wildcard) {
        if (last) {
          return List.of();
        }
        List<Object> mapped = new ArrayList<>();
        for (Object item : list) {
          mapped.add(removeBySegments(item, segments, index + 1));
        }
        return mapped;
      }
      if (segment.index != null) {
        List<Object> next = new ArrayList<>(list);
        if (segment.index < 0 || segment.index >= next.size()) {
          return next;
        }
        if (last) {
          next.remove((int) segment.index);
        } else {
          next.set(segment.index, removeBySegments(next.get(segment.index), segments, index + 1));
        }
        return next;
      }
      List<Object> mapped = new ArrayList<>();
      for (Object item : list) {
        mapped.add(removeBySegments(item, segments, index));
      }
      return mapped;
    }
    if (!isMap(current)) {
      return current;
    }
    Map<String, Object> result = new LinkedHashMap<>((Map<String, Object>) current);
    if (!result.containsKey(segment.key)) {
      return result;
    }
    if (segment.wildcard) {
      Object currentValue = result.get(segment.key);
      if (!(currentValue instanceof List<?>)) {
        return result;
      }
      if (last) {
        result.remove(segment.key);
        return result;
      }
      List<Object> mapped = new ArrayList<>();
      for (Object item : (List<?>) currentValue) {
        mapped.add(removeBySegments(item, segments, index + 1));
      }
      result.put(segment.key, mapped);
      return result;
    }
    if (segment.index != null) {
      if (!(result.get(segment.key) instanceof List<?> list)) {
        return result;
      }
      List<Object> next = new ArrayList<>(list);
      if (segment.index < 0 || segment.index >= next.size()) {
        result.put(segment.key, next);
        return result;
      }
      if (last) {
        next.remove((int) segment.index);
      } else {
        next.set(segment.index, removeBySegments(next.get(segment.index), segments, index + 1));
      }
      result.put(segment.key, next);
      return result;
    }
    if (last) {
      result.remove(segment.key);
      return result;
    }
    result.put(segment.key, removeBySegments(result.get(segment.key), segments, index + 1));
    return result;
  }

  private static Object applyFilter(Object data, Map<String, Object> config) {
    if (!isMap(data) && !(data instanceof List<?>)) {
      return data;
    }
    List<String> fields = stringList(config.get("fields"));
    String mode = String.valueOf(config.getOrDefault("mode", "include"));
    if (fields.isEmpty()) {
      return "include".equals(mode) ? (data instanceof List<?> ? List.of() : Map.of()) : data;
    }
    if ("include".equals(mode)) {
      Object included = includeBySelection(data, buildSelectionTree(fields));
      if (included == null) {
        return data instanceof List<?> ? List.of() : Map.of();
      }
      return included;
    }
    Object result = Jsons.deepClone(data);
    for (String field : fields) {
      result = removeByPath(result, field);
    }
    return result;
  }

  private static class SelectionNode {
    boolean terminal;
    Map<String, SelectionNode> children = new LinkedHashMap<>();
  }

  private static SelectionNode buildSelectionTree(List<String> paths) {
    SelectionNode root = new SelectionNode();
    for (String path : paths) {
      List<PathSegment> segments = parsePath(path);
      SelectionNode current = root;
      for (PathSegment segment : segments) {
        if (current.terminal) {
          current.terminal = false;
        }
        current = current.children.computeIfAbsent(segment.key, key -> new SelectionNode());
        if (segment.wildcard) {
          if (current.terminal) {
            current.terminal = false;
          }
          current = current.children.computeIfAbsent("__ALL__", key -> new SelectionNode());
        } else if (segment.index != null) {
          if (current.terminal) {
            current.terminal = false;
          }
          current = current.children.computeIfAbsent("[" + segment.index + "]", key -> new SelectionNode());
        }
      }
      current.terminal = current.children.isEmpty();
    }
    return root;
  }

  private static Object includeBySelection(Object value, SelectionNode node) {
    if (value == null) {
      return null;
    }
    if (node.terminal) {
      return Jsons.deepClone(value);
    }
    if (value instanceof List<?> list) {
      SelectionNode wildcard = node.children.get("__ALL__");
      if (wildcard != null) {
        List<Object> included = new ArrayList<>();
        for (Object item : list) {
          Object next = includeBySelection(item, wildcard);
          if (next != null) {
            included.add(next);
          }
        }
        return included;
      }
      return list;
    }
    if (!isMap(value)) {
      return null;
    }
    Map<String, Object> result = new LinkedHashMap<>();
    Map<String, Object> source = (Map<String, Object>) value;
    for (Map.Entry<String, SelectionNode> entry : node.children.entrySet()) {
      if ("__ALL__".equals(entry.getKey()) || entry.getKey().startsWith("[")) {
        continue;
      }
      Object included = includeBySelection(source.get(entry.getKey()), entry.getValue());
      if (included != null) {
        result.put(entry.getKey(), included);
      }
    }
    return result.isEmpty() ? null : result;
  }

  /** map.from 的 $source./$param. 引用前缀（与前端 isRefPath 一致）：命中时走 resolveRef，不做当前数据回退。 */
  private static boolean isRefPath(String path) {
    return path.startsWith("$source.") || path.startsWith("$param.");
  }

  /** map 节点：from 支持 $source.<key>.<path> / $param.<key> 引用（数据源转发结果/入参），来源为空时该条跳过。 */
  private static Object applyMap(Object data, Map<String, Object> config, Map<String, Object> context) {
    if (data instanceof List<?> list) {
      List<Object> mapped = new ArrayList<>();
      for (Object item : list) {
        mapped.add(applyMap(item, config, context));
      }
      return mapped;
    }
    if (!isMap(data)) {
      return data;
    }
    Object sourceSnapshot = Jsons.deepClone(data);
    Map<String, Object> result = new LinkedHashMap<>((Map<String, Object>) data);
    Object mappings = config.get("mappings");
    if (!(mappings instanceof List<?> list)) {
      return result;
    }
    for (Object mappingObj : list) {
      Map<String, Object> mapping = Jsons.map(mappingObj);
      String from = String.valueOf(mapping.getOrDefault("from", ""));
      String to = String.valueOf(mapping.getOrDefault("to", ""));
      if (from.contains("[].")) {
        result = (Map<String, Object>) applyArrayItemMapping(result, sourceSnapshot, from, to, context);
        continue;
      }
      Object val;
      if (isRefPath(from)) {
        val = resolveRef(from, result, context);
      } else {
        val = getByPath(result, from);
        if (val == null) {
          val = getByPath(sourceSnapshot, from);
        }
      }
      if (val != null) {
        result = (Map<String, Object>) setByPath(result, to, val);
        if (!from.equals(to) && !from.contains(".") && !from.contains("[")) {
          result.remove(from);
        }
      }
    }
    return result;
  }

  private static Object applyArrayItemMapping(Object data, Object sourceData, String fromPath, String toPath, Map<String, Object> context) {
    int marker = fromPath.indexOf("[].");
    if (marker < 0) {
      return data;
    }
    String sourceArrayPath = fromPath.substring(0, marker);
    String itemSourcePath = fromPath.substring(marker + 3);
    int targetMarker = toPath.indexOf("[].");
    String targetArrayPath = targetMarker >= 0 ? toPath.substring(0, targetMarker) : sourceArrayPath;
    String itemTargetPath = targetMarker >= 0 ? toPath.substring(targetMarker + 3) : toPath;
    Object sourceArray;
    if (sourceArrayPath.isEmpty()) {
      sourceArray = data;
      if (!(sourceArray instanceof List<?>)) {
        sourceArray = sourceData;
      }
    } else if (isRefPath(sourceArrayPath)) {
      sourceArray = resolveRef(sourceArrayPath, data, context);
    } else {
      sourceArray = getByPath(data, sourceArrayPath);
      if (!(sourceArray instanceof List<?>)) {
        sourceArray = getByPath(sourceData, sourceArrayPath);
      }
    }
    if (!(sourceArray instanceof List<?> sourceList)) {
      return data;
    }
    Object targetArrayObj = targetArrayPath.isEmpty() ? data : getByPath(data, targetArrayPath);
    List<?> targetArray = targetArrayObj instanceof List<?> list ? list : null;
    List<Object> mapped = new ArrayList<>();
    for (int i = 0; i < sourceList.size(); i++) {
      Object sourceItem = sourceList.get(i);
      if (!isMap(sourceItem)) {
        mapped.add(sourceItem);
        continue;
      }
      Object sourceValue = getByPath(sourceItem, itemSourcePath);
      Object baseItem = targetArray != null && i < targetArray.size() && isMap(targetArray.get(i))
          ? targetArray.get(i)
          : sourceItem;
      if (sourceValue == null) {
        mapped.add(baseItem);
        continue;
      }
      Object updated = setByPath(baseItem, itemTargetPath, sourceValue);
      if (!itemTargetPath.equals(itemSourcePath)) {
        updated = removeByPath(updated, itemSourcePath);
      }
      mapped.add(updated);
    }
    if (!targetArrayPath.isEmpty()) {
      return setByPath(data, targetArrayPath, mapped);
    }
    return mapped;
  }

  private static Object applyCompute(Object data, Map<String, Object> config, Map<String, Object> context) {
    if (data instanceof List<?> list) {
      List<Object> mapped = new ArrayList<>();
      for (Object item : list) {
        mapped.add(applyCompute(item, config, context));
      }
      return mapped;
    }
    if (!isMap(data)) {
      return data;
    }
    Map<String, Object> result = new LinkedHashMap<>((Map<String, Object>) data);
    Object computations = config.get("computations");
    if (!(computations instanceof List<?> list)) {
      return result;
    }
    for (Object item : list) {
      Map<String, Object> comp = Jsons.map(item);
      String field = String.valueOf(comp.getOrDefault("field", ""));
      if (field.isEmpty()) {
        continue;
      }
      if (field.contains("[].")) {
        result = (Map<String, Object>) applyArrayItemCompute(result, field, (String) comp.get("expression"), (String) comp.get("sourceField"), context);
        continue;
      }
      Object computed = null;
      String sourceField = comp.get("sourceField") == null ? null : String.valueOf(comp.get("sourceField"));
      if (sourceField != null && !sourceField.isBlank()) {
        computed = resolveRef(sourceField, result, context);
      } else if (comp.get("expression") != null) {
        try {
          computed = safeEvaluate(String.valueOf(comp.get("expression")), result, context);
        } catch (Exception e) {
          computed = comp.get("expression");
        }
      }
      result = (Map<String, Object>) setByPath(result, field, computed);
    }
    return result;
  }

  private static Object applyArrayItemCompute(Object data, String fieldPath, String expression, String sourceField, Map<String, Object> context) {
    int marker = fieldPath.indexOf("[].");
    String arrayPath = fieldPath.substring(0, marker);
    String itemTargetPath = fieldPath.substring(marker + 3);
    Object sourceArray = arrayPath.isEmpty() ? data : getByPath(data, arrayPath);
    if (!(sourceArray instanceof List<?> list)) {
      return data;
    }
    List<Object> computedArray = new ArrayList<>();
    for (Object item : list) {
      if (!isMap(item)) {
        computedArray.add(item);
        continue;
      }
      Object computedValue = null;
      Map<String, Object> record = (Map<String, Object>) item;
      if (sourceField != null && !sourceField.isBlank()) {
        computedValue = resolveRef(sourceField, record, context);
      } else if (expression != null) {
        try {
          computedValue = safeEvaluate(expression, record, context);
        } catch (Exception e) {
          computedValue = expression;
        }
      }
      computedArray.add(setByPath(item, itemTargetPath, computedValue));
    }
    if (!arrayPath.isEmpty()) {
      return setByPath(data, arrayPath, computedArray);
    }
    return computedArray;
  }

  public static Object resolveRef(String ref, Object data, Map<String, Object> context) {
    if (ref == null || ref.isBlank()) {
      return null;
    }
    if (ref.startsWith("$param.") && context != null) {
      return context.get(ref.substring(7));
    }
    if (ref.startsWith("$source.")) {
      return resolveSourceRef(ref.substring("$source.".length()), context);
    }
    // JSONPath 写法归一：$.a[0].b / $ 指向当前数据（与 $param./$source. 显式前缀互不影响）
    if (ref.equals("$")) {
      return data;
    }
    String path = ref.startsWith("$.") ? ref.substring(2) : ref;
    Object dataValue = getByPath(data, path);
    if (dataValue != null) {
      return dataValue;
    }
    if (context != null && context.containsKey(ref)) {
      return context.get(ref);
    }
    return null;
  }

  public static String renderTemplate(String template, Object data, Map<String, Object> context) {
    if (template == null || template.isEmpty()) {
      return template == null ? "" : template;
    }
    Matcher matcher = Pattern.compile("\\{\\{([^}]+)}}").matcher(template);
    StringBuilder rendered = new StringBuilder();
    while (matcher.find()) {
      Object value = resolveRef(matcher.group(1).trim(), data, context);
      String replacement;
      if (value == null) {
        replacement = "";
      } else if (value instanceof String || value instanceof Number || value instanceof Boolean) {
        replacement = String.valueOf(value);
      } else {
        replacement = Jsons.write(value);
      }
      matcher.appendReplacement(rendered, Matcher.quoteReplacement(replacement));
    }
    matcher.appendTail(rendered);
    return rendered.toString();
  }

  private static Object resolveSourceRef(String rest, Map<String, Object> context) {
    if (context == null || rest == null || rest.isBlank() || !(context.get("$sources") instanceof Map<?, ?> sources)) {
      return null;
    }
    int dot = rest.indexOf('.');
    String key = dot < 0 ? rest : rest.substring(0, dot);
    String path = dot < 0 ? "" : rest.substring(dot + 1);
    Object source = sources.get(key);
    if (path.isEmpty()) {
      return source;
    }
    return getByPath(source, path);
  }

  private static Object safeEvaluate(String expression, Map<String, Object> data, Map<String, Object> context) {
    Pattern template = Pattern.compile("\\{\\{([^}]+)}}");
    Matcher matcher = template.matcher(expression);
    if (matcher.find()) {
      matcher.reset();
      String processed = expression;
      List<String> placeholders = new ArrayList<>();
      List<Object> values = new ArrayList<>();
      while (matcher.find()) {
        placeholders.add(matcher.group(0));
        values.add(resolveRef(matcher.group(1).trim(), data, context));
      }
      if (placeholders.size() == 1 && expression.trim().equals(placeholders.get(0))) {
        return values.get(0) == null ? "" : values.get(0);
      }
      for (int i = 0; i < placeholders.size(); i++) {
        Object value = values.get(i);
        String replacement;
        if (value instanceof Number number) {
          replacement = String.valueOf(number);
        } else if (value instanceof String text) {
          replacement = Jsons.write(text);
        } else if (value == null) {
          replacement = "undefined";
        } else {
          replacement = Jsons.write(value);
        }
        processed = processed.replace(placeholders.get(i), replacement);
      }
      if (processed.matches("^[\\d\\s+\\-*/().,\"]+$")) {
        try {
          return Arith.eval(processed);
        } catch (Exception e) {
          return processed;
        }
      }
      return processed;
    }
    return expression;
  }

  private static Object applySort(Object data, Map<String, Object> config) {
    String sortField = String.valueOf(config.getOrDefault("sortField", ""));
    if (sortField.isEmpty() || "null".equals(sortField)) {
      return data;
    }
    String arrayPath = String.valueOf(config.getOrDefault("arrayPath", "")).replace("[]", "").replaceAll("\\.$", "");
    Object target = arrayPath.isEmpty() || "null".equals(arrayPath) ? data : getByPath(data, arrayPath);
    if (!(target instanceof List<?> list)) {
      return data;
    }
    List<Object> sorted = new ArrayList<>(list);
    String order = String.valueOf(config.getOrDefault("order", "asc"));
    sorted.sort((left, right) -> {
      Object a = getByPath(left, sortField);
      Object b = getByPath(right, sortField);
      if (a instanceof Number an && b instanceof Number bn) {
        return "asc".equals(order) ? Double.compare(an.doubleValue(), bn.doubleValue()) : Double.compare(bn.doubleValue(), an.doubleValue());
      }
      String as = String.valueOf(a == null ? "" : a);
      String bs = String.valueOf(b == null ? "" : b);
      return "asc".equals(order) ? as.compareTo(bs) : bs.compareTo(as);
    });
    Object limitValue = config.get("limit");
    if (limitValue instanceof Number number && number.intValue() > 0 && sorted.size() > number.intValue()) {
      sorted = new ArrayList<>(sorted.subList(0, number.intValue()));
    }
    if (!arrayPath.isEmpty() && !"null".equals(arrayPath)) {
      return setByPath(data, arrayPath, sorted);
    }
    return sorted;
  }

  private static Object applyFetch(Object data, Map<String, Object> config, Map<String, Object> context, SourceFetcher fetcher) {
    String outputKey = config.get("outputKey") == null ? "" : String.valueOf(config.get("outputKey")).trim();
    if (outputKey.isEmpty()) {
      // 输出变量配置 UI 已下线：未显式配置时按节点 id 自动生成（与前端 fetchOutputKeyOf 同规则），保持 $source 兼容
      String nodeId = config.get("nodeId") == null ? "" : String.valueOf(config.get("nodeId")).trim();
      String sanitized = nodeId.replaceAll("[^A-Za-z0-9_]", "_");
      outputKey = sanitized.matches("[A-Za-z_].*") ? sanitized : "s_" + sanitized;
    }
    if (!outputKey.matches("[A-Za-z_][A-Za-z0-9_]*")) {
      throw ApiException.badRequest("转发节点输出变量名不合法");
    }
    if (fetcher == null) {
      throw ApiException.badRequest("当前环境无法执行转发节点");
    }
    if (context == null) {
      throw ApiException.badRequest("编排上下文不可用");
    }
    Object fetched = fetcher.fetch(config, data, context);
    synchronized (context) {
      // applyOrchestration 入口已预置 CHM；此兜底仅在 context 由外部构造（如调试路径）时触发
      Map<String, Object> sources;
      if (context.get("$sources") instanceof Map<?, ?> existing) {
        sources = (Map<String, Object>) existing;
      } else {
        sources = new java.util.concurrent.ConcurrentHashMap<>();
        context.put("$sources", sources);
      }
      sources.put(outputKey, fetched);
    }
    // mergeToData：取数结果并入上游主数据。配置 mergeMappings 时仅按映射逐条写入
    // （from=返回数据取值路径，to=主数据写入路径，同名覆盖/新路径新增，来源取不到时跳过该条）；
    // 未配置映射时返回 JSON 对象按顶层字段全量并入；主数据非对象（数组/标量）时保持原样传递
    if (Boolean.TRUE.equals(config.get("mergeToData")) && data instanceof Map<?, ?>) {
      Map<String, Object> merged = new LinkedHashMap<>(Jsons.map(data));
      List<Map<String, Object>> mergeMappings = new ArrayList<>();
      if (config.get("mergeMappings") instanceof List<?> mappingList) {
        for (Object item : mappingList) {
          if (item instanceof Map<?, ?>) {
            mergeMappings.add(Jsons.map(item));
          }
        }
      }
      if (!mergeMappings.isEmpty()) {
        for (Map<String, Object> mapping : mergeMappings) {
          String from = mapping.get("from") == null ? "" : String.valueOf(mapping.get("from")).trim();
          String to = mapping.get("to") == null ? "" : String.valueOf(mapping.get("to")).trim();
          if (from.isEmpty() || to.isEmpty()) {
            continue;
          }
          Object value = getByPath(fetched, from);
          if (value == null) {
            continue;
          }
          Object next = setByPath(merged, to, value);
          if (next instanceof Map<?, ?>) {
            merged = new LinkedHashMap<>(Jsons.map(next));
          }
        }
        return merged;
      }
      if (fetched instanceof Map<?, ?> fetchedMap) {
        Map<String, Object> target = merged;
        fetchedMap.forEach((key, value) -> {
          if (key != null) {
            target.put(String.valueOf(key), value);
          }
        });
      }
      return merged;
    }
    return data;
  }

  private static List<String> stringList(Object value) {
    if (!(value instanceof List<?> list)) {
      return List.of();
    }
    List<String> result = new ArrayList<>();
    for (Object item : list) {
      result.add(String.valueOf(item));
    }
    return result;
  }

  private static final class Arith {
    private final String expr;
    private int i;

    private Arith(String expr) {
      this.expr = expr.replace(" ", "");
    }

    static Object eval(String expr) {
      return new Arith(expr).parse();
    }

    private double parse() {
      double value = term();
      while (i < expr.length()) {
        char c = expr.charAt(i);
        if (c == '+') {
          i++;
          value += term();
        } else if (c == '-') {
          i++;
          value -= term();
        } else {
          break;
        }
      }
      return value;
    }

    private double term() {
      double value = factor();
      while (i < expr.length()) {
        char c = expr.charAt(i);
        if (c == '*') {
          i++;
          value *= factor();
        } else if (c == '/') {
          i++;
          value /= factor();
        } else {
          break;
        }
      }
      return value;
    }

    private double factor() {
      if (i < expr.length() && expr.charAt(i) == '(') {
        i++;
        double value = parse();
        if (i < expr.length() && expr.charAt(i) == ')') {
          i++;
        }
        return value;
      }
      int start = i;
      if (i < expr.length() && (expr.charAt(i) == '+' || expr.charAt(i) == '-')) {
        i++;
      }
      while (i < expr.length() && (Character.isDigit(expr.charAt(i)) || expr.charAt(i) == '.')) {
        i++;
      }
      return Double.parseDouble(expr.substring(start, i));
    }
  }
}
