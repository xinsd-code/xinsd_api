package com.xinsd.apiforge.module.aimodel;

import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.integration.RedisCacheService;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.dbapi.DbApiMapper;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.dbapi.DbApiVersionMapper;
import com.xinsd.apiforge.module.dependency.DependencyService;
import com.xinsd.apiforge.module.forward.ForwardMapper;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.forward.ForwardVersionMapper;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.mock.MockService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** DB API / API 编排的 AI 助手入口没带 selectedModel：此前 Jsons.map(null) 取值空指针 500，应和 NL2Data 一样提示先选模型 */
class AiChatModelSelectionTest {
  private final AiModelService models = mock(AiModelService.class);
  private final DbApiService dbApis = new DbApiService(mock(DependencyService.class), mock(DbApiMapper.class),
      mock(DbApiVersionMapper.class), mock(DatabaseInstanceService.class), mock(ExternalDatabaseClient.class),
      models, mock(LlmClient.class), mock(PromptLoader.class), mock(JdbcTemplate.class));
  private final ForwardService forwards = new ForwardService(mock(DependencyService.class), mock(ForwardMapper.class),
      mock(ForwardVersionMapper.class), mock(MockService.class), mock(ApiClientService.class), mock(DbApiService.class),
      mock(DatabaseInstanceService.class), mock(GroupService.class), mock(OutboundHttpClient.class),
      mock(RedisCacheService.class), models, mock(LlmClient.class), mock(PromptLoader.class), "http://127.0.0.1:8080");

  @Test
  void dbApiAiChatWithoutSelectedModelAsksToPickOne() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
        () -> dbApis.aiChat(Map.of("message", "查一下", "config", Map.of())));
    assertEquals("请先在模型管理中配置并选择可用模型。", error.getMessage());
    verifyNoInteractions(models);
  }

  @Test
  void forwardAiChatWithoutSelectedModelAsksToPickOne() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
        () -> forwards.aiChat(Map.of("message", "查一下", "config", Map.of("targetType", "mock"))));
    assertEquals("请先在模型管理中配置并选择可用模型。", error.getMessage());
    verifyNoInteractions(models);
  }
}
