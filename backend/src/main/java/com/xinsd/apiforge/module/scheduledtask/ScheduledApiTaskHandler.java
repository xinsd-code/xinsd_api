package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.module.webhook.WebhookService;
import com.xxl.job.core.context.XxlJobHelper;
import com.xxl.job.core.handler.annotation.XxlJob;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class ScheduledApiTaskHandler {
  private final ScheduledTaskService scheduledTaskService;
  private final WebhookService webhookService;

  public ScheduledApiTaskHandler(ScheduledTaskService scheduledTaskService, WebhookService webhookService) {
    this.scheduledTaskService = scheduledTaskService;
    this.webhookService = webhookService;
  }

  @XxlJob("scheduledApiTask")
  public void execute() {
    run("scheduledApiTask");
  }

  @XxlJob("scheduledApiTask2")
  public void execute2() {
    run("scheduledApiTask2");
  }

  /** 两个注册名共用同一管线；无论成败都推 task.completed 事件（订阅方按 payload.ok 过滤） */
  private void run(String handler) {
    String taskId = XxlJobHelper.getJobParam();
    if (taskId == null || taskId.isBlank()) {
      XxlJobHelper.handleFail("缺少任务 ID");
      return;
    }
    try {
      var result = scheduledTaskService.runScheduled(taskId.trim());
      XxlJobHelper.log(result.message());
      dispatch(taskId.trim(), handler, result.success(), result.message());
    } catch (RuntimeException exception) {
      String message = exception.getMessage() == null ? "执行失败" : exception.getMessage();
      XxlJobHelper.handleFail(message);
      dispatch(taskId.trim(), handler, false, message);
    }
  }

  private void dispatch(String taskId, String handler, boolean ok, String message) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("taskId", taskId);
    payload.put("handler", handler);
    payload.put("ok", ok);
    payload.put("message", message);
    payload.put("finishedAt", Ids.nowIso());
    webhookService.dispatch(WebhookService.EVENT_TASK_COMPLETED, payload);
  }
}
