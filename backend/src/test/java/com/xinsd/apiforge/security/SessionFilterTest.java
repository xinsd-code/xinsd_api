package com.xinsd.apiforge.security;

import com.xinsd.apiforge.module.auth.AdminCredentials;
import com.xinsd.apiforge.module.auth.SessionMapper;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SessionFilterTest {
  @Test
  void creatingSessionPurgesExpiredSessions() {
    SessionMapper mapper = mock(SessionMapper.class);
    SessionFilter filter = new SessionFilter(mapper, "xinsd-api-session", 24, "default-user", "default-workspace",
        new AdminCredentials("", "", "default-user"));
    Instant before = Instant.now();

    filter.createSession(new MockHttpServletRequest(), new MockHttpServletResponse(), "default-user");

    // 过期行过去只在同一个过期 Cookie 再次被带上时才删，表只增不减：建新会话时要顺带清一次
    ArgumentCaptor<String> cutoff = ArgumentCaptor.forClass(String.class);
    verify(mapper).deleteExpired(cutoff.capture());
    // created_at 是 ISO 字符串，按字符串比较时分不清同一秒内的小数：截止时间要比 TTL 边界至少早 1 秒，才不会误删还有效的会话；
    // 也不该早太多（至多 2 秒），否则刚过期的行要拖着不清
    Instant purgedBefore = Instant.parse(cutoff.getValue());
    Instant after = Instant.now();
    assertFalse(purgedBefore.isAfter(after.minus(24, ChronoUnit.HOURS).minusSeconds(1)));
    assertFalse(purgedBefore.isBefore(before.minus(24, ChronoUnit.HOURS).minusSeconds(2)));
    // 小数位数不固定（0 / 3 / 6 / 9 位），截止时间必须是整秒
    assertFalse(cutoff.getValue().contains("."));
  }
}
