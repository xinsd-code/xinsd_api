package com.xinsd.apiforge.module.mock;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.module.dependency.DependencyService;
import com.xinsd.apiforge.module.mock.dto.MockRequest;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** 场景校验的空值路径（N1）：match 缺失/为空要落到「至少一个匹配条件」的 400，只配请求头或只配请求体要能保存；此前都是空指针 500 */
class MockServiceScenarioValidationTest {
  private final MockMapper mapper = mock(MockMapper.class);
  private final MockService service = new MockService(mapper, mock(DependencyService.class));

  private static MockRequest request(List<Object> scenarios) {
    return new MockRequest(null, null, "场景校验", "/scenario-validation", "POST", null, null,
        null, null, null, null, null, "{}", null, null, null, scenarios, "未分组");
  }

  private static final String NO_CONDITION = "至少要配置一个匹配条件（请求头/参数/请求体包含）";

  @Test
  void scenarioWithoutMatchIsRejectedAsBadRequest() {
    ApiException missing = assertThrows(ApiException.class,
        () -> service.create(request(List.of(Map.of("name", "缺匹配", "priority", 1)))));
    assertEquals(400, missing.getStatus());
    assertEquals("场景「缺匹配」" + NO_CONDITION, missing.getMessage());

    ApiException empty = assertThrows(ApiException.class,
        () -> service.create(request(List.of(Map.of("name", "空匹配", "priority", 1, "match", Map.of())))));
    assertEquals("场景「空匹配」" + NO_CONDITION, empty.getMessage());
  }

  @Test
  void headersOnlyScenarioIsSaved() {
    when(mapper.findById(anyString())).thenReturn(new MockRecord());
    service.create(request(List.of(Map.of("name", "只配请求头", "priority", 1,
        "match", Map.of("headers", Map.of("X-User", "vip")), "status", 200, "body", "{\"tier\":\"gold\"}"))));
    ArgumentCaptor<MockRecord> saved = ArgumentCaptor.forClass(MockRecord.class);
    verify(mapper).insert(saved.capture());
    Map<String, Object> scenario = Jsons.map(((List<?>) Jsons.parse(saved.getValue().getScenarios())).get(0));
    assertEquals("vip", String.valueOf(Jsons.map(Jsons.map(scenario.get("match")).get("headers")).get("X-User")));
    assertTrue(Jsons.map(Jsons.map(scenario.get("match")).get("params")).isEmpty());
  }

  @Test
  void bodyOnlyScenarioIsSaved() {
    when(mapper.findById(anyString())).thenReturn(new MockRecord());
    service.create(request(List.of(Map.of("name", "只配请求体", "priority", 2,
        "match", Map.of("bodyContains", "\"vip\""), "status", 200, "body", "{\"tier\":\"gold\"}"))));
    ArgumentCaptor<MockRecord> saved = ArgumentCaptor.forClass(MockRecord.class);
    verify(mapper).insert(saved.capture());
    Map<String, Object> match = Jsons.map(Jsons.map(((List<?>) Jsons.parse(saved.getValue().getScenarios())).get(0)).get("match"));
    assertEquals("\"vip\"", String.valueOf(match.get("bodyContains")));
    assertTrue(Jsons.map(match.get("headers")).isEmpty() && Jsons.map(match.get("params")).isEmpty());
  }
}
