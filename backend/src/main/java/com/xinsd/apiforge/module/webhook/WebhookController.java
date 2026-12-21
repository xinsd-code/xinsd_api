package com.xinsd.apiforge.module.webhook;

import com.xinsd.apiforge.common.SuccessResponse;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class WebhookController {
  private final WebhookService webhookService;

  public WebhookController(WebhookService webhookService) {
    this.webhookService = webhookService;
  }

  @RequestMapping(path = "/api/webhook-events", method = RequestMethod.GET)
  public List<String> events() {
    return WebhookService.EVENTS;
  }

  @RequestMapping(path = "/api/webhooks", method = RequestMethod.GET)
  public List<Map<String, Object>> list() {
    return webhookService.list();
  }

  @RequestMapping(path = "/api/webhooks", method = RequestMethod.POST)
  public Map<String, Object> create(@RequestBody Map<String, Object> body) {
    return webhookService.create(
        str(body.get("name")),
        str(body.get("url")),
        str(body.get("secret")),
        eventsOf(body.get("events")),
        boolOrNull(body.get("enabled"))
    );
  }

  @RequestMapping(path = "/api/webhooks/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public Map<String, Object> update(@PathVariable String id, @RequestBody Map<String, Object> body) {
    return webhookService.update(
        id,
        str(body.get("name")),
        str(body.get("url")),
        str(body.get("secret")),
        eventsOf(body.get("events")),
        boolOrNull(body.get("enabled"))
    );
  }

  @RequestMapping(path = "/api/webhooks/{id}/test", method = RequestMethod.POST)
  public Map<String, Object> test(@PathVariable String id) {
    return webhookService.test(id);
  }

  @RequestMapping(path = "/api/webhooks/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    webhookService.delete(id);
    return SuccessResponse.ok();
  }

  private static String str(Object value) {
    return value == null ? null : String.valueOf(value);
  }

  /** 事件入参归一：前端传数组（["task.completed"]）或 CSV 字符串都接受 */
  private static Object eventsOf(Object value) {
    if (value instanceof List<?> list) {
      return list.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(","));
    }
    return value;
  }

  private static Boolean boolOrNull(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Boolean bool) {
      return bool;
    }
    return Boolean.parseBoolean(String.valueOf(value));
  }
}
