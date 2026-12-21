package com.xinsd.apiforge.module.project;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.module.official.OfficialApiService;
import jakarta.annotation.PreDestroy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.*;
import java.util.*;
import java.util.concurrent.*;

/** 与绑定记录共用行锁：检查、计数和占用并发名额在同一事务中完成。 */
@Service
public class ProjectQuotaService {
  private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final OfficialApiService official;
  private final String processId = Ids.nanoid();
  private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
    Thread t = new Thread(r, "project-quota-leases"); t.setDaemon(true); return t;
  });

  public ProjectQuotaService(JdbcTemplate db, PlatformTransactionManager manager, OfficialApiService official) {
    this.db = db; this.tx = new TransactionTemplate(manager); this.official = official;
    heartbeat.scheduleWithFixedDelay(() -> {
      try {
        db.update("UPDATE project_api_leases SET expires_at=DATE_ADD(NOW(3), INTERVAL 60 SECOND) WHERE process_id=? AND expires_at>NOW(3)", processId);
        db.update("DELETE FROM project_api_leases WHERE expires_at<=NOW(3)");
      } catch (Exception e) {
        org.slf4j.LoggerFactory.getLogger(getClass()).error("配额并发租约续期失败", e);
      }
    }, 15, 15, TimeUnit.SECONDS);
  }

  public record Admission(String leaseId, String error, int retryAfter) {
    public boolean allowed() { return error == null; }
  }

  public Admission acquire(String projectId, String method, String path) {
    var match = official.find(method, path);
    if (match == null) throw ApiException.notFound("正式接口不存在");
    return acquireBinding(projectId, match.record().getId(), Instant.now());
  }

  Admission acquireBinding(String projectId, String apiId, Instant now) {
    return tx.execute(status -> {
      List<Map<String, Object>> bindings = db.queryForList("SELECT * FROM project_app_apis WHERE project_app_id=? AND official_api_id=? FOR UPDATE", projectId, apiId);
      if (bindings.isEmpty()) throw ApiException.forbidden("项目未绑定该接口");
      Map<String, Object> binding = bindings.get(0);
      String id = String.valueOf(binding.get("id"));
      LocalDate day = now.atZone(ZONE).toLocalDate();
      long second = now.getEpochSecond(), minute = second / 60;
      db.update("INSERT IGNORE INTO project_api_usage(binding_id,usage_day) VALUES (?,?)", id, day);
      Map<String, Object> usage = db.queryForMap("SELECT * FROM project_api_usage WHERE binding_id=? AND usage_day=?", id, day);
      long secondCount = number(usage, "second_window") == second ? number(usage, "second_count") : 0;
      long minuteCount = number(usage, "minute_window") == minute ? number(usage, "minute_count") : 0;
      long active = db.queryForObject("SELECT COUNT(*) FROM project_api_leases WHERE binding_id=? AND expires_at>NOW(3)", Long.class, id);
      String error = null;
      int retry = 1;
      if (exceeded(binding.get("daily_limit"), number(usage, "accepted"))) {
        error = "今日调用额度已用完";
        retry = (int) Math.max(1, Duration.between(now, day.plusDays(1).atStartOfDay(ZONE).toInstant()).getSeconds());
      } else if (exceeded(binding.get("qps"), secondCount)) error = "超过项目接口 QPS 限额";
      else if (exceeded(binding.get("qpm"), minuteCount)) { error = "超过项目接口 QPM 限额"; retry = (int) (60 - second % 60); }
      else if (exceeded(binding.get("concurrent_limit"), active)) error = "超过流式并发上限";
      if (error != null) {
        db.update("UPDATE project_api_usage SET rejected=rejected+1 WHERE binding_id=? AND usage_day=?", id, day);
        return new Admission(null, error, retry);
      }
      db.update("UPDATE project_api_usage SET accepted=accepted+1,second_window=?,second_count=?,minute_window=?,minute_count=? WHERE binding_id=? AND usage_day=?", second, secondCount+1, minute, minuteCount+1, id, day);
      String lease = Ids.nanoid();
      db.update("INSERT INTO project_api_leases(id,binding_id,process_id,expires_at) VALUES (?,?,?,DATE_ADD(NOW(3), INTERVAL 60 SECOND))", lease, id, processId);
      return new Admission(lease, null, 0);
    });
  }

  static boolean exceeded(Object limit, long count) { return limit instanceof Number n && count >= n.longValue(); }
  private static long number(Map<String, Object> map, String key) { return ((Number) map.get(key)).longValue(); }

  public void release(String leaseId) {
    if (leaseId != null) db.update("DELETE FROM project_api_leases WHERE id=? AND process_id=?", leaseId, processId);
  }

  public Map<String, Object> usage(String projectId) {
    LocalDate day = LocalDate.now(ZONE);
    var items = db.queryForList("""
        SELECT b.official_api_id AS officialApiId, COALESCE(u.accepted,0) AS accepted,
               COALESCE(u.rejected,0) AS rejected,
               (SELECT COUNT(*) FROM project_api_leases l WHERE l.binding_id=b.id AND l.expires_at>NOW(3)) AS active
        FROM project_app_apis b LEFT JOIN project_api_usage u ON u.binding_id=b.id AND u.usage_day=?
        WHERE b.project_app_id=?
        """, day, projectId);
    return Map.of("date", day.toString(), "timeZone", ZONE.getId(), "items", items);
  }

  @PreDestroy
  public void close() {
    heartbeat.shutdownNow();
    db.update("DELETE FROM project_api_leases WHERE process_id=?", processId);
  }
}
