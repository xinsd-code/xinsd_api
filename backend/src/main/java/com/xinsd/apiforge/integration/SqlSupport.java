package com.xinsd.apiforge.integration;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class SqlSupport {
  public static final Pattern VARIABLE = Pattern.compile("\\{\\{\\s*([^{}]+?)\\s*\\}\\}");
  private static final Pattern CJK = Pattern.compile("^[\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}\\p{IsHangul}]+$");
  private static final Pattern ASCII_ID = Pattern.compile("^[A-Za-z0-9_]+$");
  private static final Pattern SIMPLE_ID = Pattern.compile("^[A-Za-z_][A-Za-z0-9_$]*$");
  private static final Pattern ALIAS_BOUNDARY = Pattern.compile(
      "(\\bAS\\s+)(.+?)(?=(?:,|\\r?\\n|$|\\s+(?:FROM|WHERE|GROUP\\s+BY|ORDER\\s+BY|LIMIT|HAVING|UNION|JOIN|LEFT|RIGHT|INNER|FULL|CROSS|ON|OFFSET|FETCH)\\b))",
      Pattern.CASE_INSENSITIVE | Pattern.DOTALL
  );

  private SqlSupport() {}

  public static List<String> extractVariables(String sqlTemplate) {
    Set<String> variables = new LinkedHashSet<>();
    Matcher matcher = VARIABLE.matcher(sqlTemplate == null ? "" : sqlTemplate);
    while (matcher.find()) {
      String key = matcher.group(1).trim();
      if (!key.isEmpty()) {
        variables.add(key);
      }
    }
    return new ArrayList<>(variables);
  }

  public static String normalizeSqlForExecution(String type, String sql) {
    if (!"mysql".equals(type) && !"pgsql".equals(type)) {
      return sql;
    }
    // 单引号字面量内的 " AS " 不是别名（如 WHERE note = 'hello AS x'），落在字面量区间内的匹配原样跳过
    List<int[]> literals = singleQuoteLiteralRegions(sql);
    int[] depth = parenDepth(sql, literals);
    Matcher matcher = ALIAS_BOUNDARY.matcher(sql);
    StringBuffer buffer = new StringBuffer();
    while (matcher.find()) {
      String alias = matcher.group(2);
      // CAST(... AS type) 和 WITH t AS (...) 不是输出列别名，原样保留
      boolean structural = matcher.start() < depth.length && depth[matcher.start()] > 0
          || alias.trim().startsWith("(");
      if (insideRegion(literals, matcher.start()) || structural) {
        matcher.appendReplacement(buffer, Matcher.quoteReplacement(matcher.group(0)));
        continue;
      }
      matcher.appendReplacement(buffer, Matcher.quoteReplacement(matcher.group(1) + normalizeAlias(type, alias)));
    }
    matcher.appendTail(buffer);
    return buffer.toString();
  }

  /** 括号深度。CAST 和子查询里的 AS 深度大于 0，不当作输出列别名。 */
  private static int[] parenDepth(String sql, List<int[]> literals) {
    int[] depth = new int[sql.length()];
    int current = 0;
    for (int i = 0; i < sql.length(); i++) {
      depth[i] = current;
      if (insideRegion(literals, i)) {
        continue;
      }
      char c = sql.charAt(i);
      if (c == '(') {
        current++;
      } else if (c == ')' && current > 0) {
        current--;
      }
    }
    return depth;
  }

  /** 扫描 SQL 中所有单引号字符串字面量的 [start, end) 区间（支持 '' 翻倍与 \ 转义）。 */
  public static List<int[]> singleQuoteLiteralRegions(String sql) {
    List<int[]> regions = new ArrayList<>();
    int i = 0;
    int n = sql.length();
    while (i < n) {
      if (sql.charAt(i) != '\'') {
        i++;
        continue;
      }
      int start = i;
      i++;
      while (i < n) {
        char c = sql.charAt(i);
        if (c == '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (c == '\'') {
          if (i + 1 < n && sql.charAt(i + 1) == '\'') {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      int end = Math.min(i + 1, n);
      regions.add(new int[]{start, end});
      i = end;
    }
    return regions;
  }

  public static boolean insideRegion(List<int[]> regions, int position) {
    for (int[] region : regions) {
      if (position >= region[0] && position < region[1]) {
        return true;
      }
    }
    return false;
  }

  private static boolean quoted(String value) {
    return (value.startsWith("`") && value.endsWith("`"))
        || (value.startsWith("\"") && value.endsWith("\""))
        || (value.startsWith("[") && value.endsWith("]"))
        || (value.startsWith("'") && value.endsWith("'") && value.length() >= 2);
  }

  private static String compactAlias(String value) {
    String[] tokens = value.trim().split("\\s+");
    if (tokens.length <= 1) {
      return value.trim();
    }
    StringBuilder next = new StringBuilder();
    boolean previousCjk = false;
    for (String token : tokens) {
      if (CJK.matcher(token).matches()) {
        next.append(token);
        previousCjk = true;
        continue;
      }
      if (ASCII_ID.matcher(token).matches()) {
        if (!next.isEmpty()) {
          next.append(' ');
        }
        next.append(token);
        previousCjk = false;
        continue;
      }
      if (!next.isEmpty()) {
        next.append(' ');
      }
      next.append(token);
      previousCjk = false;
    }
    return next.toString();
  }

  private static String quoteAlias(String type, String value) {
    if ("mysql".equals(type)) {
      return "`" + value.replace("`", "``") + "`";
    }
    return "\"" + value.replace("\"", "\"\"") + "\"";
  }

  private static String normalizeAlias(String type, String rawAlias) {
    String trimmed = rawAlias.trim();
    if (trimmed.isEmpty() || quoted(trimmed)) {
      return trimmed;
    }
    String compacted = compactAlias(trimmed);
    if (SIMPLE_ID.matcher(compacted).matches()) {
      return compacted;
    }
    return quoteAlias(type, compacted);
  }

  /** 只读语句中不允许出现的动词/函数：防堆叠写、写 CTE、锁行、拖时和读服务端文件（宁可误拒不可漏放）。 */
  private static final Pattern READONLY_BLOCKED = Pattern.compile(
      "\\b("
          + "insert|update|delete|merge|into|outfile|dumpfile|load_file|load\\s+data|grant|revoke|rename|kill|shutdown"
          + "|drop|alter|truncate|copy|call|do|vacuum|refresh|reindex|cluster"
          + "|for\\s+update|for\\s+share|for\\s+key\\s+share|lock\\s+in\\s+share\\s+mode"
          + "|pg_sleep\\w*|sleep|benchmark|get_lock|release_lock"
          + "|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|lo_get"
          + ")\\b",
      Pattern.CASE_INSENSITIVE
  );

  public static void ensureReadonlySql(String query) {
    String normalized = query == null ? "" : query.trim();
    if (normalized.isEmpty()) {
      throw new IllegalArgumentException("请输入 SQL 语句");
    }
    // 数据库会先去掉注释再切词：`IN/**/TO` 拼回 INTO，`/* */` 也可能只是空白。
    // 两种还原都要过同一套黑名单，否则注释拆词能绕过只读校验。
    ensureReadonlyBody(stripComments(normalized, false));
    ensureReadonlyBody(stripComments(normalized, true));
  }

  /** SHOW CREATE TABLE 是只读的；其余 CREATE（含 EXPLAIN ANALYZE CREATE）不是。 */
  private static boolean createsObject(String body) {
    String lower = body.toLowerCase();
    return Pattern.compile("\\bcreate\\b").matcher(lower).find() && !lower.startsWith("show");
  }

  private static void ensureReadonlyBody(String raw) {
    String body = raw == null ? "" : raw.trim().replaceAll(";+\\s*$", "");
    if (body.isEmpty()) {
      throw new IllegalArgumentException("请输入 SQL 语句");
    }
    // 字面量感知校验（与 NL2Data Guardrail 同原则，DEF-08）：'...'/"..." 里是数据不是语句成分，
    // 单条语句与关键字黑名单都应在剥离字面量后的文本上判断；引号未闭合无法安全判断，fail-closed。
    String stripped = stripSqlLiterals(body);
    if (stripped == null) {
      throw new IllegalArgumentException("SQL 引号未闭合，请检查字符串常量");
    }
    if (stripped.contains(";")) {
      throw new IllegalArgumentException("当前仅允许执行单条只读 SQL 语句");
    }
    String lower = body.toLowerCase();
    if (!(lower.startsWith("select")
        || lower.startsWith("show")
        || lower.startsWith("describe")
        || lower.startsWith("desc")
        || lower.startsWith("explain")
        || lower.startsWith("with"))) {
      throw new IllegalArgumentException("当前仅允许执行只读 SQL 查询");
    }
    if (READONLY_BLOCKED.matcher(stripped).find() || createsObject(stripped)) {
      throw new IllegalArgumentException("当前仅允许执行只读 SQL 查询");
    }
  }

  /**
   * 去掉注释后再做只读校验。引号内原样保留。
   * MySQL 条件注释（感叹号开头，可带 5 位版本号）会真正执行，内容留在校验文本里。
   * commentAsSpace 为 true 时普通注释换成空白，为 false 时直接删掉，以便拼回被拆开的关键字。
   */

  private static final Pattern TABLE_REF = Pattern.compile(
      "\\b(from|join|into|update)\\s+", Pattern.CASE_INSENSITIVE);
  private static final Pattern TABLE_CLAUSE_END = Pattern.compile(
      "\\b(where|group\\s+by|order\\s+by|having|limit|offset|union|on|set|values|select|returning|window|for|lock|into|join|left|right|inner|outer|cross|full|natural|using|;)\\b",
      Pattern.CASE_INSENSITIVE);
  /**
   * 提取 SQL 引用的表名（FROM/JOIN/INTO/UPDATE 之后的标识符，含逗号多表与库前缀取末段）。
   * 字符串字面量与注释中的关键字不计；提取不到时返回空列表（调用方按"未识别即放行/拒绝"自行决定）。
   */
  public static List<String> extractSqlTables(String sql) {
    String normalized = sql == null ? "" : stripComments(sql, false);
    List<int[]> literals = singleQuoteLiteralRegions(normalized);
    Set<String> tables = new LinkedHashSet<>();
    Matcher matcher = TABLE_REF.matcher(normalized);
    while (matcher.find()) {
      if (insideRegion(literals, matcher.start())) {
        continue;
      }
      int bodyStart = matcher.end();
      Matcher end = TABLE_CLAUSE_END.matcher(normalized);
      int bodyEnd = end.find(bodyStart) ? end.start() : normalized.length();
      String body = normalized.substring(bodyStart, bodyEnd).trim();
      if (body.isEmpty() || body.charAt(0) == '(') {
        continue;
      }
      // FROM a, b 允许多表；INTO t (cols) / UPDATE t SET 只取首个标识符
      String[] parts = "from".equalsIgnoreCase(matcher.group(1)) ? body.split(",") : new String[]{body};
      int limit = "from".equalsIgnoreCase(matcher.group(1)) ? parts.length : 1;
      for (int i = 0; i < Math.min(limit, parts.length); i++) {
        String table = leadingIdentifier(parts[i]);
        if (!table.isEmpty()) {
          int dot = table.lastIndexOf('.');
          tables.add(dot >= 0 ? table.substring(dot + 1) : table);
        }
      }
    }
    return new ArrayList<>(tables);
  }

  private static String leadingIdentifier(String text) {
    String trimmed = text.trim();
    // `t`、"t"、[t] 带引号形式：直接取引号内内容
    if (!trimmed.isEmpty() && (trimmed.charAt(0) == '`' || trimmed.charAt(0) == '"' || trimmed.charAt(0) == '[')) {
      char open = trimmed.charAt(0);
      char close = open == '[' ? ']' : open;
      int closeAt = trimmed.indexOf(close, 1);
      if (closeAt > 0) {
        return trimmed.substring(1, closeAt);
      }
      return "";
    }
    Matcher matcher = Pattern.compile("^([A-Za-z_][\\w$]*(?:\\.[A-Za-z_][\\w$]*)*)").matcher(trimmed);
    return matcher.find() ? matcher.group(1) : "";
  }

  private static String stripComments(String sql, boolean commentAsSpace) {
    StringBuilder out = new StringBuilder(sql.length());
    int n = sql.length();
    int i = 0;
    while (i < n) {
      char c = sql.charAt(i);
      if (c == '\'' || c == '"' || c == '`') {
        i = copyQuoted(sql, i, out, c);
        continue;
      }
      if (c == '#') {
        i = skipLine(sql, i + 1);
        if (commentAsSpace) {
          out.append(' ');
        }
        continue;
      }
      if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-'
          && (i + 2 >= n || Character.isWhitespace(sql.charAt(i + 2)))) {
        i = skipLine(sql, i + 2);
        if (commentAsSpace) {
          out.append(' ');
        }
        continue;
      }
      if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
        boolean executable = i + 2 < n && sql.charAt(i + 2) == '!';
        int contentStart = i + 2;
        if (executable) {
          contentStart = i + 3;
          if (contentStart + 5 <= n && digits(sql, contentStart, 5)) {
            contentStart += 5;
          }
        }
        int close = indexOf(sql, "*/", contentStart);
        if (executable) {
          out.append(close < 0 ? sql.substring(contentStart) : sql.substring(contentStart, close));
        } else if (commentAsSpace) {
          out.append(' ');
        }
        if (close < 0) {
          break;
        }
        i = close + 2;
        continue;
      }
      out.append(c);
      i++;
    }
    return out.toString();
  }

  private static boolean digits(String sql, int start, int count) {
    for (int i = 0; i < count; i++) {
      if (!Character.isDigit(sql.charAt(start + i))) {
        return false;
      }
    }
    return true;
  }

  private static int indexOf(String sql, String token, int from) {
    int found = sql.indexOf(token, from);
    return found;
  }

  private static int skipLine(String sql, int from) {
    int newline = sql.indexOf('\n', from);
    return newline < 0 ? sql.length() : newline + 1;
  }

  /** 复制引号片段，识别成对引号转义。反斜杠不当作转义，避免和 PostgreSQL 的标准字符串语义错位后漏掉关键字。 */
  private static int copyQuoted(String sql, int start, StringBuilder out, char quote) {
    int n = sql.length();
    out.append(sql.charAt(start));
    int i = start + 1;
    while (i < n) {
      char c = sql.charAt(i);
      out.append(c);
      if (c == quote) {
        if (i + 1 < n && sql.charAt(i + 1) == quote) {
          out.append(sql.charAt(i + 1));
          i += 2;
          continue;
        }
        return i + 1;
      }
      i++;
    }
    return n;
  }

  private static final Pattern NL2D_WRITE_KEYWORDS = Pattern.compile(
      "\\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\\b", Pattern.CASE_INSENSITIVE);

  public static void ensureNl2DataGuardrails(String sql) {
    String normalized = sql == null ? "" : sql.trim();
    // 字面量（'...'/"..."）里的 `--`、`delete` 等是数据不是语句成分，先剥离再校验，避免误伤（DEF-08/GAP-52）；
    // 剥离算法与数据库解析一致地处理 '' 与 \' 转义；引号未闭合时无法安全判断，宁可误拒不可漏放（fail-closed）。
    String stripped = stripSqlLiterals(normalized);
    if (stripped == null) {
      throw new IllegalArgumentException("当前回合未通过 Guardrail Agent 校验：SQL 引号未闭合。");
    }
    if (stripped.contains("--") || stripped.contains("/*")) {
      throw new IllegalArgumentException("当前回合未通过 Guardrail Agent 校验：SQL 不能包含注释。");
    }
    if (NL2D_WRITE_KEYWORDS.matcher(stripped).find()) {
      throw new IllegalArgumentException("当前回合未通过 Guardrail Agent 校验：SQL 包含危险关键字。");
    }
  }

  /** 把 '...' 与 "..." 字面量替换为单字符占位符；处理 '' 转义与 MySQL \' 转义；未闭合返回 null。 */
  static String stripSqlLiterals(String sql) {
    StringBuilder out = new StringBuilder(sql.length());
    boolean inSingle = false, inDouble = false;
    for (int i = 0; i < sql.length(); i++) {
      char c = sql.charAt(i);
      if (inSingle) {
        if (c == '\'' && i + 1 < sql.length() && sql.charAt(i + 1) == '\'') { i++; continue; }
        if (c == '\\' && i + 1 < sql.length()) { i++; continue; }
        if (c == '\'') inSingle = false;
        continue;
      }
      if (inDouble) {
        if (c == '"' && i + 1 < sql.length() && sql.charAt(i + 1) == '"') { i++; continue; }
        if (c == '"') inDouble = false;
        continue;
      }
      if (c == '\'') { inSingle = true; out.append('0'); continue; }
      if (c == '"') { inDouble = true; out.append('0'); continue; }
      out.append(c);
    }
    return (inSingle || inDouble) ? null : out.toString();
  }
}
