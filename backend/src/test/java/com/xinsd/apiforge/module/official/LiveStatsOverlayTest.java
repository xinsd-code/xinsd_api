package com.xinsd.apiforge.module.official;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

class LiveStatsOverlayTest {
  @Test
  void countAndPeakMergeIndependently() {
    Map<String, Object> counts = new LinkedHashMap<>();
    Map<String, Object> peaks = new LinkedHashMap<>();
    Map<String, Object> sources = new LinkedHashMap<>();
    counts.put("minute", 100);
    peaks.put("minute", 10);
    sources.put("minute", "es");

    OfficialApiController.overlayLive(counts, peaks, sources, "minute", new OfficialCallMetrics.WindowStat(101, 0, 3, 0));
    assertEquals(101L, ((Number) counts.get("minute")).longValue());
    assertEquals(10L, ((Number) peaks.get("minute")).longValue());

    OfficialApiController.overlayLive(counts, peaks, sources, "minute", new OfficialCallMetrics.WindowStat(50, 0, 15, 0));
    assertEquals(101L, ((Number) counts.get("minute")).longValue());
    assertEquals(15L, ((Number) peaks.get("minute")).longValue());
  }

  @Test
  void emptyLocalWindowDoesNotClearStoredStats() {
    Map<String, Object> counts = new LinkedHashMap<>();
    Map<String, Object> peaks = new LinkedHashMap<>();
    Map<String, Object> sources = new LinkedHashMap<>();
    counts.put("hour", 42);
    peaks.put("hour", 8);
    sources.put("hour", "es");
    OfficialApiController.overlayLive(counts, peaks, sources, "hour", new OfficialCallMetrics.WindowStat(0, 0, 0, 0));
    assertEquals(42, ((Number) counts.get("hour")).intValue());
    assertEquals(8, ((Number) peaks.get("hour")).intValue());
    assertEquals("es", sources.get("hour"));
  }
}
