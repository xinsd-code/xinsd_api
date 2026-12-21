package com.xinsd.apiforge.module.agent;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.security.SessionContext;
import com.xinsd.apiforge.security.SessionHolder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AgentAccess {
  static final Set<String> RESOURCES =
      Set.of("datasources", "mocks", "clients", "db-apis", "forwards");
  static final Set<String> ACTIONS = Set.of("trial", "write", "publish");
  private final JdbcTemplate db;
  private final SecureRandom random = new SecureRandom();

  AgentAccess(JdbcTemplate db) {
    this.db = db;
  }

  record TokenRequest(String name, Set<String> resources, Set<String> actions) {}

  record Grant(String id, String workspace, Set<String> resources, Set<String> actions) {
    void require(String resource, String action) {
      if (!resources.contains(resource) || (action != null && !actions.contains(action)))
        throw ApiException.forbidden("令牌权限不足");
    }
  }

  List<Map<String, Object>> list() {
    var s = SessionHolder.require();
    return db.queryForList(
        "SELECT id,name,resources,actions,expires_at AS expiresAt FROM agent_tokens WHERE issuer=?"
            + " AND workspace_id=? ORDER BY expires_at DESC",
        s.getUserId(),
        s.getWorkspaceId());
  }

  Map<String, Object> issue(TokenRequest r) {
    var s = SessionHolder.require();
    if (r.name() == null
        || r.name().isBlank()
        || r.name().length() > 120
        || r.resources() == null
        || r.resources().isEmpty()
        || !RESOURCES.containsAll(r.resources())
        || r.actions() == null
        || !ACTIONS.containsAll(r.actions()))
      throw ApiException.badRequest("请检查令牌名称、资源和操作");
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String token = "xfa_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    String id = Ids.nanoid();
    db.update(
        "INSERT INTO"
            + " agent_tokens(id,token_hash,name,issuer,workspace_id,resources,actions,expires_at)"
            + " VALUES(?,?,?,?,?,?,?,?)",
        id,
        hash(token),
        r.name(),
        s.getUserId(),
        s.getWorkspaceId(),
        String.join(",", r.resources()),
        String.join(",", r.actions()),
        0L);
    return Map.of("id", id, "token", token, "expiresAt", 0L);
  }

  void revoke(String id) {
    var s = SessionHolder.require();
    db.update(
        "DELETE FROM agent_tokens WHERE id=? AND issuer=? AND workspace_id=?",
        id,
        s.getUserId(),
        s.getWorkspaceId());
  }

  Grant authenticate(String header) {
    if (header == null || !header.matches("Bearer xfa_[A-Za-z0-9_-]{43}"))
      throw ApiException.unauthorized();
    var matches =
        db.queryForList(
            "SELECT id,issuer,workspace_id,resources,actions FROM agent_tokens WHERE token_hash=?"
                + " AND (expires_at=0 OR expires_at>?)",
            hash(header.substring(7)),
            Instant.now().getEpochSecond());
    if (matches.isEmpty()) throw ApiException.unauthorized();
    var row = matches.get(0);
    String workspace = row.get("workspace_id").toString(), id = row.get("id").toString();
    SessionHolder.set(new SessionContext(id, row.get("issuer").toString(), workspace, id));
    return new Grant(
        id,
        workspace,
        Set.of(row.get("resources").toString().split(",")),
        Set.of(row.get("actions").toString().split(",")));
  }

  @Transactional
  public Map<String, Object> createOnce(
      Grant grant,
      String key,
      String kind,
      Map<String, Object> body,
      Supplier<Map<String, Object>> create) {
    if (key == null || !key.matches("[A-Za-z0-9._:-]{1,128}"))
      throw new FieldError("Idempotency-Key");
    String fingerprint;
    try {
      var writer =
          Jsons.MAPPER
              .writer()
              .with(com.fasterxml.jackson.databind.SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);
      fingerprint = hash(kind + "\n" + writer.writeValueAsString(body));
    } catch (com.fasterxml.jackson.core.JsonProcessingException ex) {
      throw new FieldError("body");
    }
    db.update(
        "INSERT INTO agent_creations(token_id,request_key,fingerprint) VALUES(?,?,?) ON DUPLICATE"
            + " KEY UPDATE request_key=request_key",
        grant.id(),
        key,
        fingerprint);
    var row =
        db.queryForMap(
            "SELECT fingerprint,response FROM agent_creations WHERE token_id=? AND request_key=?"
                + " FOR UPDATE",
            grant.id(),
            key);
    if (!fingerprint.equals(row.get("fingerprint"))) throw new ApiException(409, "幂等键已被其他请求使用");
    if (row.get("response") != null) return Jsons.map(Jsons.parse(row.get("response").toString()));
    var result = create.get();
    db.update(
        "UPDATE agent_creations SET response=? WHERE token_id=? AND request_key=?",
        Jsons.write(result),
        grant.id(),
        key);
    return result;
  }

  static class FieldError extends ApiException {
    final String field;

    FieldError(String field) {
      super(400, "字段值无效");
      this.field = field;
    }
  }

  private static String hash(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
