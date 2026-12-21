package com.xinsd.apiforge.common;

/**
 * Quartz 风格 Cron 表达式的字段级预校验（6 或 7 段）。
 * 支持 L（月末/最后周几）、W（最近工作日）、#（第 N 个周几）与 Quartz 相同的日月/周互斥规则、
 * 年份段（1970-2099）。最终解释仍以调度中心为准。
 */
public final class CronSupport {
  private static final String[] MONTHS = {"JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"};
  private static final String[] WEEKDAYS = {"SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"};

  private CronSupport() {}

  public static void validate(String cron) {
    if (cron == null || cron.isBlank()) {
      throw new IllegalArgumentException("请填写 Cron 表达式");
    }
    String[] parts = cron.trim().split("\\s+");
    if (parts.length != 6 && parts.length != 7) {
      throw new IllegalArgumentException("Cron 需要 6 或 7 段 Quartz 表达式");
    }
    int[][] bounds = {
        {0, 59}, // second
        {0, 59}, // minute
        {0, 23}, // hour
        {1, 31}, // day of month
        {1, 12}, // month
        {1, 7},  // day of week
    };
    for (int i = 0; i < 6; i++) {
      validateField(parts[i], bounds[i][0], bounds[i][1], i);
    }
    if (parts.length == 7 && !parts[6].isBlank()) {
      validateYear(parts[6]);
    }
    // Quartz 规则：日 与 周 必须有一个是 ?
    if (!"?".equals(parts[3]) && !"?".equals(parts[5])) {
      throw new IllegalArgumentException("Cron 的日与周字段必须有一个是 ?（Quartz 规则）");
    }
  }

  private static void validateField(String field, int min, int max, int position) {
    for (String element : field.split(",")) {
      if (element.isEmpty()) {
        throw fail(position);
      }
      String body = element;
      int stepIndex = element.indexOf('/');
      if (stepIndex >= 0) {
        String step = element.substring(stepIndex + 1);
        if (!step.matches("\\d{1,4}") || Integer.parseInt(step) <= 0) {
          throw fail(position);
        }
        body = element.substring(0, stepIndex);
        if (body.isEmpty()) {
          body = "*";
        }
      }
      if ("*".equals(body)) {
        continue;
      }
      // 日/周字段支持 Quartz 扩展：L、L-n、LW、nW、周字段 n#m
      if (position == 3 && supportsLw(body)) {
        continue;
      }
      if (position == 5 && (supportsLw(body) || body.matches("\\d{1,2}#[1-5]"))) {
        continue;
      }
      if ("?".equals(body)) {
        continue;
      }
      int rangeIndex = body.indexOf('-');
      String lowText = rangeIndex >= 0 ? body.substring(0, rangeIndex) : body;
      String highText = rangeIndex >= 0 ? body.substring(rangeIndex + 1) : body;
      int low = parseValue(lowText, position);
      int high = rangeIndex >= 0 ? parseValue(highText, position) : low;
      if (low < min || high > max || low > high) {
        throw fail(position);
      }
    }
  }

  /** 日/周字段中 Quartz 的 L / L-n / LW / nW 形式（nW 仅日字段合法，这里做宽度校验）。 */
  private static boolean supportsLw(String body) {
    if ("L".equals(body) || "LW".equals(body)) {
      return true;
    }
    return body.matches("L-\\d{1,2}") || body.matches("\\d{1,2}W");
  }

  private static void validateYear(String field) {
    for (String element : field.split(",")) {
      String body = element;
      int stepIndex = element.indexOf('/');
      if (stepIndex >= 0) {
        String step = element.substring(stepIndex + 1);
        if (!step.matches("\\d{1,4}") || Integer.parseInt(step) <= 0) {
          throw new IllegalArgumentException("Cron 年份段步长不合法");
        }
        body = element.substring(0, stepIndex);
        if (body.isEmpty()) {
          body = "*";
        }
      }
      if ("*".equals(body)) {
        continue;
      }
      int rangeIndex = body.indexOf('-');
      int low = parseYear(body.substring(0, rangeIndex >= 0 ? rangeIndex : body.length()));
      int high = rangeIndex >= 0 ? parseYear(body.substring(rangeIndex + 1)) : low;
      if (low < 1970 || high > 2099 || low > high) {
        throw new IllegalArgumentException("Cron 年份段需在 1970-2099 之间");
      }
    }
  }

  private static int parseYear(String text) {
    if (!text.matches("\\d{4}")) {
      throw new IllegalArgumentException("Cron 年份段需为 4 位年份");
    }
    return Integer.parseInt(text);
  }

  private static int parseValue(String text, int position) {
    String upper = text == null ? "" : text.trim().toUpperCase();
    if (position == 4) {
      for (int i = 0; i < MONTHS.length; i++) {
        if (MONTHS[i].equals(upper)) {
          return i + 1;
        }
      }
    }
    if (position == 5) {
      for (int i = 0; i < WEEKDAYS.length; i++) {
        if (WEEKDAYS[i].equals(upper)) {
          return i + 1;
        }
      }
    }
    // 限长防超大数字溢出
    if (!upper.matches("\\d{1,4}")) {
      throw fail(position);
    }
    return Integer.parseInt(upper);
  }

  private static IllegalArgumentException fail(int position) {
    String[] names = {"秒", "分", "时", "日", "月", "周"};
    return new IllegalArgumentException("Cron 第 " + (position + 1) + " 段（" + names[position] + "）取值不合法");
  }
}
