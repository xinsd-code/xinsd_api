package com.xinsd.apiforge.module.project;

import com.xinsd.apiforge.module.official.OfficialApiService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ProjectQuotaServiceTest {
  private final JdbcTemplate db = mock(JdbcTemplate.class);
  private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
  private final ProjectQuotaService service = new ProjectQuotaService(db, manager, mock(OfficialApiService.class));

  @AfterEach void close() { service.close(); }

  private void binding(Map<String,Object> limits) {
    Map<String,Object> binding = new HashMap<>(limits); binding.put("id", "binding");
    when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
    when(db.queryForList(anyString(), eq("project"), eq("api"))).thenReturn(List.of(binding));
    when(db.queryForObject(anyString(), eq(Long.class), eq("binding"))).thenReturn(0L);
  }

  private Map<String,Object> usage(long accepted, long second, long seconds, long minute, long minutes) {
    return Map.of("accepted", accepted, "second_window", second, "second_count", seconds, "minute_window", minute, "minute_count", minutes);
  }

  @Test void dailyQuotaChangesDateAtShanghaiMidnightAndRetryEndsAtMidnight() {
    binding(Map.of("daily_limit", 1));
    when(db.queryForMap(anyString(), eq("binding"), eq(LocalDate.of(2026,11,1))))
        .thenReturn(usage(1,0,0,0,0));
    when(db.queryForMap(anyString(), eq("binding"), eq(LocalDate.of(2026,11,2))))
        .thenReturn(usage(0,0,0,0,0));
    var before = service.acquireBinding("project", "api", Instant.parse("2026-11-01T15:59:59Z"));
    assertFalse(before.allowed()); assertEquals(1, before.retryAfter());
    assertTrue(service.acquireBinding("project", "api", Instant.parse("2026-11-01T16:00:00Z")).allowed());
  }

  @Test void minuteQuotaRecoversInNextWindowWithoutResettingDailyCount() {
    binding(Map.of("qpm", 2, "daily_limit", 100));
    Instant now = Instant.parse("2026-11-01T01:00:59Z");
    when(db.queryForMap(anyString(), eq("binding"), any(LocalDate.class)))
        .thenReturn(usage(10,now.getEpochSecond(),0,now.getEpochSecond()/60,2));
    var before = service.acquireBinding("project", "api", now);
    assertFalse(before.allowed()); assertEquals(1, before.retryAfter());
    assertTrue(service.acquireBinding("project", "api", now.plusSeconds(1)).allowed());
  }
}
