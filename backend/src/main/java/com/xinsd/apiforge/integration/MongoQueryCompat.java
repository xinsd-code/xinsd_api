package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class MongoQueryCompat {
  private static final Pattern COUNT = Pattern.compile("^db\\.([A-Za-z0-9_]+)\\.countDocuments\\s*\\(([\\s\\S]*)\\)\\s*;?\\s*$");

  private MongoQueryCompat() {}

  public static String normalizeMongoQueryText(String query) {
    String trimmed = query == null ? "" : query.trim().replaceAll(";+\\s*$", "");
    Matcher matcher = COUNT.matcher(trimmed);
    if (!matcher.matches()) {
      return trimmed;
    }
    String collection = matcher.group(1);
    String rawFilter = matcher.group(2).trim();
    Object parsed = rawFilter.isEmpty() ? Map.of() : Jsons.parse(rawFilter);
    Map<String, Object> command = new LinkedHashMap<>();
    command.put("collection", collection);
    command.put("operation", "count");
    if (parsed instanceof Map<?, ?> filter && !filter.isEmpty()) {
      command.put("filter", filter);
    }
    return Jsons.writePretty(command);
  }
}
