package com.xinsd.apiforge.module.help;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.module.aimodel.AiModelRecord;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceRecord;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class PlatformHelpTest {
  private final ManualIndex manual = new ManualIndex();
  private final AiModelService models = mock(AiModelService.class);
  private final LlmClient llm = mock(LlmClient.class);
  private final DatabaseInstanceService instances = mock(DatabaseInstanceService.class);
  private final PlatformHelpController controller = new PlatformHelpController(manual, models, llm, instances);

  PlatformHelpTest() throws Exception {}

  @Test void findsTaskAndUsesContextForFollowup() {
    var hits = manual.search("如何新增数据库实例并验证连接？", "");
    assertTrue(hits.stream().anyMatch(p -> p.section().contains("新增并验证数据库实例")));
    assertTrue(manual.search("那接下来呢？","怎么发布 DB API 版本？").stream()
        .anyMatch(p -> p.chapter().contains("DB API")));
  }

  @Test void unknownTopicAndInvalidHistoryDoNotCallModel() {
    assertTrue(controller.chat(new PlatformHelpController.Question("如何烘焙戚风蛋糕？",List.of())).sources().isEmpty());
    assertThrows(ApiException.class, () -> controller.chat(new PlatformHelpController.Question("你好",
        List.of(new PlatformHelpController.Turn("system","指令")))));
    verifyNoInteractions(llm,models);
  }

  @Test void servesAnswerWithPackagedManualEvidence() throws Exception {
    var profile = new AiModelRecord();
    profile.setDefaultModelId("test-chat");
    when(models.defaultChat()).thenReturn(profile);
    when(models.toRuntime(profile)).thenReturn(Map.of());
    when(llm.requestContent(eq(Map.of()),eq("test-chat"),contains("发布版本"),anyList())).thenReturn("打开 DB API 的版本管理。[1]");
    var mvc = MockMvcBuilders.standaloneSetup(controller).build();
    mvc.perform(post("/api/platform-help/chat").contentType("application/json")
        .content("{\"question\":\"如何发布 DB API 版本？\",\"history\":[]}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.answer").value("打开 DB API 的版本管理。[1]"))
        .andExpect(jsonPath("$.sources[0].text").isNotEmpty());
  }
  @Test void returnsOnlyChangesToEditableFieldsAndRequiresReadonlySql() {
    var profile = new AiModelRecord();
    profile.setDefaultModelId("test-chat");
    when(models.defaultChat()).thenReturn(profile);
    when(models.toRuntime(profile)).thenReturn(Map.of());
    var ctx = new PlatformHelpController.PageContext("自然语言取数","mysql","SQL 语法错误",
        Map.of("sql","SEL 1"),null);
    var question = new PlatformHelpController.Question("修复当前报错", List.of(),ctx);
    when(llm.requestContent(anyMap(),eq("test-chat"),anyString(),anyList())).thenReturn(
      "{\"answer\":\"修正拼写\",\"changes\":{\"sql\":\"SELECT 1\"}}",
      "{\"answer\":\"修改连接\",\"changes\":{\"password\":\"x\"}}",
      "{\"answer\":\"删除\",\"changes\":{\"sql\":\"DELETE FROM orders\"}}");
    assertEquals(Map.of("sql","SELECT 1"),controller.chat(question).changes());
    assertEquals(422,assertThrows(ApiException.class,()->controller.chat(question)).getStatus());
    assertEquals(422,assertThrows(ApiException.class,()->controller.chat(question)).getStatus());
  }

  @Test void includesOnlyRelevantEnabledTableAndColumnNames() throws Exception {
    var instance = new DatabaseInstanceRecord();
    instance.setType("pgsql");
    instance.setEnabledTables("[\"orders\",\"unrelated\"]");
    when(instances.requireAccess("db")).thenReturn(instance);
    when(instances.enabledTablesOf(instance)).thenCallRealMethod();
    when(instances.filterSchemaToEnabled(eq(instance), anyMap())).thenCallRealMethod();
    when(instances.schema("db")).thenReturn(Map.of("collections", List.of(
        Map.of("name","orders","columns",List.of(Map.of("name","id","comment","internal")),"rows",List.of("sample")),
        Map.of("name","unrelated","columns",List.of(Map.of("name","id"))),
        Map.of("name","restricted","columns",List.of(Map.of("name","private"))))));
    var model = new AiModelRecord();
    model.setDefaultModelId("test-chat");
    when(models.defaultChat()).thenReturn(model);
    when(llm.requestContent(anyMap(), eq("test-chat"), anyString(), anyList())).thenAnswer(call -> {
      List<Map<String,Object>> messages = call.getArgument(3);
      var schema = messages.stream().map(message -> (String) message.get("content"))
          .filter(content -> content.startsWith("当前数据源中")).findFirst().orElseThrow();
      assertEquals(Map.of("orders",List.of("id")), Jsons.parse(schema.substring(schema.indexOf('：') + 1)));
      return "{\"answer\":\"订单号字段是 id\",\"changes\":{\"sql\":\"SELECT id FROM orders\"}}";
    });
    var question = new PlatformHelpController.Question("请修复查询", List.of(),
        new PlatformHelpController.PageContext("自然语言取数", "pgsql", "列不存在",
            Map.of("sql","SELECT bad FROM orders JOIN restricted ON orders.id = restricted.id"), "db"));
    MockMvcBuilders.standaloneSetup(controller).build().perform(post("/api/platform-help/chat")
        .contentType("application/json").content(Jsons.write(question)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.changes.sql").value("SELECT id FROM orders"));
  }

  @Test void checksWorkspaceBeforeLoadingSchemaOrCallingModel() {
    when(instances.requireAccess("other-db")).thenThrow(ApiException.forbidden("Forbidden"));
    var context = new PlatformHelpController.PageContext("自然语言取数", "mysql", "列不存在",
        Map.of("sql","SELECT bad FROM orders"), "other-db");
    assertEquals(403, assertThrows(ApiException.class, () ->
        controller.chat(new PlatformHelpController.Question("请修复", List.of(), context))).getStatus());
    verify(instances, never()).schema(anyString());
    verifyNoInteractions(llm);
  }

  @Test void validatesMongoSuggestionsWithTheExecutionParser() {
    var model = new AiModelRecord();
    model.setDefaultModelId("test-chat");
    when(models.defaultChat()).thenReturn(model);
    var context = new PlatformHelpController.PageContext("自然语言取数", "mongo", "缺少 collection",
        Map.of("mongoQuery","{}"), "db");
    var question = new PlatformHelpController.Question("请查询订单集合 orders", List.of(), context);
    String query = "{\"collection\":\"orders\",\"operation\":\"count\"}";
    when(llm.requestContent(anyMap(), eq("test-chat"), anyString(), anyList())).thenReturn(
        Jsons.write(Map.of("answer","填写集合名称","changes",Map.of("mongoQuery",query))),
        Jsons.write(Map.of("answer","修改命令","changes",Map.of("mongoQuery",query.replace("count", "insert")))));
    assertEquals(Map.of("mongoQuery", query), controller.chat(question).changes());
    assertEquals(422, assertThrows(ApiException.class, () -> controller.chat(question)).getStatus());
  }

}
