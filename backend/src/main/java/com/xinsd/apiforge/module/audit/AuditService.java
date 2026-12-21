package com.xinsd.apiforge.module.audit;

import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.security.SessionContext;
import com.xinsd.apiforge.security.SessionHolder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理面操作审计（H5）：以拦截器为主体记录管理台变更类请求（谁、何时、对什么、做了什么、结果如何）。
 * 只记请求路径与方法，不记请求体——避免密钥/凭据/请求载荷落库（roadmap H5 的脱敏要求）。
 * 审计写入失败不阻断业务请求，只记日志。
 */
@Service
public class AuditService {
  private static final Logger LOG = LoggerFactory.getLogger(AuditService.class);

  private final AuditLogMapper mapper;

  public AuditService(AuditLogMapper mapper) {
    this.mapper = mapper;
  }

  public void record(String method, String requestPath, int status) {
    try {
      AuditLogRecord record = new AuditLogRecord();
      record.setId(Ids.nanoid());
      SessionContext session = SessionHolder.get();
      if (session != null) {
        record.setActor(session.getUserId());
        record.setAgentTokenId(session.getAgentTokenId());
        record.setWorkspaceId(session.getWorkspaceId());
      }
      record.setModule(moduleOf(requestPath));
      record.setAction(actionOf(method, requestPath));
      record.setTarget(requestPath);
      record.setStatus(status);
      record.setCreatedAt(Ids.nowIso());
      mapper.insert(record);
    } catch (RuntimeException e) {
      LOG.warn("[audit] 写入审计日志失败：{}", e.getMessage());
    }
  }

  public Map<String, Object> search(String module, int page, int size) {
    String workspace = SessionHolder.require().getWorkspaceId();
    String safeModule = Values.trim(module, "");
    int safeSize = Math.min(Math.max(size, 1), 100);
    int safePage = Math.max(page, 1);
    List<Map<String, Object>> items = new ArrayList<>();
    for (AuditLogRecord record : mapper.search(workspace, safeModule.isEmpty() ? null : safeModule, safeSize, (safePage - 1) * safeSize)) {
      items.add(toMap(record));
    }
    long total = mapper.count(workspace, safeModule.isEmpty() ? null : safeModule);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("total", total);
    result.put("page", safePage);
    result.put("size", safeSize);
    result.put("items", items);
    return result;
  }

  private static Map<String, Object> toMap(AuditLogRecord record) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", record.getId());
    map.put("actor", record.getActor());
    map.put("agentTokenId", record.getAgentTokenId());
    map.put("workspaceId", record.getWorkspaceId());
    map.put("module", record.getModule());
    map.put("action", record.getAction());
    map.put("target", record.getTarget());
    map.put("status", record.getStatus());
    map.put("createdAt", record.getCreatedAt());
    return map;
  }

  /** /api/mocks/xxx → mock；/api/runtime-keys → runtime-key；非 /api 开头归 other */
  static String moduleOf(String path) {
    String trimmed = path == null ? "" : path;
    if (!trimmed.startsWith("/api/") || trimmed.length() <= 5) {
      return "other";
    }
    String rest = trimmed.substring(5);
    int slash = rest.indexOf('/');
    String segment = slash < 0 ? rest : rest.substring(0, slash);
    return segment.isEmpty() ? "other" : segment;
  }

  /** 末段是动作动词时用它（toggle/rotate/publish/revoke/import/test/run），否则按 HTTP 方法语义 */
  static String actionOf(String method, String path) {
    String trimmed = path == null ? "" : path;
    int slash = trimmed.lastIndexOf('/');
    if (slash >= 0 && slash < trimmed.length() - 1) {
      String last = trimmed.substring(slash + 1);
      if (last.matches("[a-z-]{3,20}") && !last.matches("\\{[^}]+\\}")) {
        return last;
      }
    }
    return switch (method == null ? "" : method.toUpperCase()) {
      case "POST" -> "create";
      case "PUT", "PATCH" -> "update";
      case "DELETE" -> "delete";
      default -> method == null ? "unknown" : method.toLowerCase();
    };
  }
}
