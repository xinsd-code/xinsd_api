package com.xinsd.apiforge.module.testing;

import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.module.apiclient.ApiClientRecord;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.mock.MockService;
import com.xinsd.apiforge.module.official.OfficialApiRecord;
import com.xinsd.apiforge.module.official.OfficialApiService;
import com.xinsd.apiforge.module.project.ProjectAppService;
import com.xinsd.apiforge.security.InternalCallToken;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class TestTargetExecutorTest {
  private final MockService mocks = mock(MockService.class);
  private final ApiClientService clients = mock(ApiClientService.class);
  private final OfficialApiService officials = mock(OfficialApiService.class);
  private final ProjectAppService projects = mock(ProjectAppService.class);
  private final GroupService groups = mock(GroupService.class);
  private final InternalCallToken token = new InternalCallToken();
  private final TestTargetExecutor executor = new TestTargetExecutor(mocks, mock(DbApiService.class), mock(ForwardService.class), clients, officials, projects, groups, mock(OutboundHttpClient.class), token, "http://127.0.0.1:8080");

  private TestDefinition definition(String type, String id, Map<String,Object> params, Map<String,String> headers) {
    return new TestDefinition("case", type, id, "project", params, headers, "", List.of());
  }

  @Test void pathParametersStillResolveAfterQueryAndDoNotReplaceLongerNames() {
    MockRecord record = new MockRecord(); record.setPath("/users/:id/orders/:id2"); record.setMethod("GET");
    when(mocks.getRecord("mock")).thenReturn(record);
    Map<String,Object> params = new LinkedHashMap<>(); params.put("query", "a b"); params.put("id", 7); params.put("id2", "x/y");
    var target = executor.resolve(definition("mock", "mock", params, Map.of()));
    assertEquals("http://127.0.0.1:8080/mock/users/7/orders/x%2Fy?query=a%20b", target.path());
  }

  @Test void callerCannotSupplyInternalIdentity() {
    MockRecord record = new MockRecord(); record.setPath("/ok"); record.setMethod("GET");
    when(mocks.getRecord("mock")).thenReturn(record);
    var target = executor.resolve(definition("mock", "mock", Map.of(), Map.of("x-api-forge-internal", "forged")));
    assertEquals(token.value(), target.headers().get(InternalCallToken.HEADER));
  }

  @Test void externalHeadersOverrideCaseInsensitivelyAndKeepConfiguredApiKey() {
    ApiClientRecord record = new ApiClientRecord(); record.setUrl("https://example.com/{{id}}"); record.setMethod("GET");
    record.setRequestHeaders("[{\"key\":\"Authorization\",\"value\":\"old\"},{\"key\":\"api-forge-key\",\"value\":\"configured\"}]"); record.setRequestParams("[]");
    when(clients.resolveRecord("client", null)).thenReturn(record); when(groups.getVariables("未分组")).thenReturn(List.of());
    var target = executor.resolve(definition("api-client", "client", Map.of("id", "a/b"), Map.of("authorization", "new", "X-Api-Forge-Internal", "forged")));
    assertEquals("https://example.com/a%2Fb", target.path());
    assertEquals("new", target.headers().get("Authorization"));
    assertEquals("configured", target.headers().get("api-forge-key"));
    assertFalse(target.headers().containsKey(InternalCallToken.HEADER));
  }

  @Test void officialTestsRequireProjectBindingAndUseRealProjectKey() {
    OfficialApiRecord record = new OfficialApiRecord(); record.setMethod("GET");
    when(officials.requireRecord("api")).thenReturn(record); when(officials.externalPath(record)).thenReturn("/open/a");
    // get() 给界面看的是掩码密钥；真实密钥只能走 tokenOf，否则运行时鉴权会把用例判成 401
    when(projects.get("project")).thenReturn(Map.of("key", "••••••", "apis", List.of()));
    when(projects.tokenOf("project")).thenReturn("real-key");
    assertThrows(RuntimeException.class, () -> executor.resolve(definition("official", "api", Map.of(), Map.of())));
    when(projects.get("project")).thenReturn(Map.of("key", "••••••", "apis", List.of(Map.of("officialApiId", "api"))));
    var target = executor.resolve(definition("official", "api", Map.of(), Map.of("api-forge-key", "forged")));
    assertEquals("real-key", target.headers().get("api-forge-key"));
    assertFalse(target.headers().containsKey(InternalCallToken.HEADER));
  }
}
