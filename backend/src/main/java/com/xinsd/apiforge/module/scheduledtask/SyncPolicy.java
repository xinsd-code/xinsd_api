package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public record SyncPolicy(boolean paging, String pageParam, String sizeParam, int pageSize, int firstPage,
    int maxPages, String recordsPath, boolean incremental, String cursorParam, String cursorField,
    String cursorType, Object initialCursor, String startParam, String endParam) {
  public static SyncPolicy defaults() {
    return new SyncPolicy(false,"page","pageSize",100,1,100,"",false,"since","id","number",0,"startTime","endTime");
  }

  public void validate() {
    Set<String> keys = new HashSet<>();
    if (paging) {
      key(pageParam); key(sizeParam); keys.add(pageParam); keys.add(sizeParam);
      if (keys.size()!=2 || pageSize<1 || pageSize>500 || firstPage<0 || maxPages<1 || maxPages>100) throw ApiException.badRequest("分页参数须不同，页大小 1～500，最多 1～100 页");
    }
    if (recordsPath==null || (!recordsPath.isBlank() && !recordsPath.equals(".") && !recordsPath.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*"))) throw ApiException.badRequest("结果数组路径不合法");
    if (incremental) {
      key(cursorParam); if (!keys.add(cursorParam)) throw ApiException.badRequest("游标参数不能与分页参数重名");
      if (cursorField==null || !cursorField.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)*")) throw ApiException.badRequest("请填写游标字段路径");
      if (!Set.of("number","string","time").contains(Objects.toString(cursorType,"")) || initialCursor==null) throw ApiException.badRequest("请选择游标类型并填写初值");
      compare(initialCursor,initialCursor);
    }
    key(startParam); key(endParam);
    if (!keys.add(startParam) || !keys.add(endParam)) throw ApiException.badRequest("时间参数须不同，且不能与分页或游标参数重名");
  }

  private static void key(String key) {
    if (key==null || !key.matches("[A-Za-z_][A-Za-z0-9_]{0,63}")) throw ApiException.badRequest("参数名须由字母、数字和下划线组成");
  }

  public int compare(Object left,Object right) {
    try {
      return switch (cursorType) {
        case "number" -> new BigDecimal(String.valueOf(left)).compareTo(new BigDecimal(String.valueOf(right)));
        case "time" -> Instant.parse(String.valueOf(left)).compareTo(Instant.parse(String.valueOf(right)));
        case "string" -> String.valueOf(left).compareTo(String.valueOf(right));
        default -> throw ApiException.badRequest("不支持的游标类型");
      };
    } catch (IllegalArgumentException | java.time.DateTimeException e) { throw ApiException.badRequest("游标值不符合所选类型；时间须使用带时区的 ISO8601 格式"); }
  }

  public static Object readPath(Object root,String path) {
    Object value=root;
    for (String key:path.split("\\.")) {
      if (!(value instanceof Map<?,?> map) || !map.containsKey(key)) throw ApiException.badRequest("响应中缺少字段："+path);
      value=map.get(key);
    }
    return value;
  }

  public List<?> rows(Object response, boolean dbApi) {
    Object value = recordsPath.isBlank() ? (dbApi ? readPath(response,"rows") : response)
        : recordsPath.equals(".") ? response : readPath(response,recordsPath);
    if (!(value instanceof List<?> list)) throw ApiException.badRequest("同步结果路径必须指向数组，请检查结果数组路径");
    return list;
  }
}
