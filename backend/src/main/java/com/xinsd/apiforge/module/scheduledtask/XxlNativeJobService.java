package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.XxlJobAdminClient;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobGroupResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlNativeJobRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlNativeJobResponse;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class XxlNativeJobService {
  private static final Set<String> ROUTE_STRATEGIES = Set.of(
      "FIRST", "LAST", "ROUND", "RANDOM", "CONSISTENT_HASH", "LEAST_FREQUENTLY_USED",
      "LEAST_RECENTLY_USED", "FAILOVER", "BUSYOVER", "SHARDING_BROADCAST"
  );
  private static final Set<String> MISFIRE_STRATEGIES = Set.of("DO_NOTHING", "FIRE_ONCE_NOW");
  private static final Set<String> BLOCK_STRATEGIES = Set.of("SERIAL_EXECUTION", "DISCARD_LATER", "COVER_EARLY");

  private final XxlJobAdminClient adminClient;
  private final ScheduledTaskMapper scheduledTaskMapper;

  public XxlNativeJobService(XxlJobAdminClient adminClient, ScheduledTaskMapper scheduledTaskMapper) {
    this.adminClient = adminClient;
    this.scheduledTaskMapper = scheduledTaskMapper;
  }

  public List<XxlJobGroupResponse> groups() {
    List<XxlJobGroupResponse> result = new ArrayList<>();
    for (Map<String, Object> group : adminClient.listGroups()) {
      int id = Values.integer(group.get("id"), 0);
      if (id <= 0) {
        continue;
      }
      result.add(new XxlJobGroupResponse(
          id,
          Values.trim(group.get("appname"), ""),
          Values.trim(group.get("title"), "")
      ));
    }
    return result;
  }

  public List<XxlNativeJobResponse> list() {
    // 排除所有工作空间的受管任务，避免其他空间的接口策略任务出现在原生任务面板
    Set<Integer> owned = allOwnedJobIds();
    Map<Integer, String> titles = new LinkedHashMap<>();
    for (XxlJobGroupResponse group : groups()) {
      titles.put(group.id(), group.title().isBlank() ? group.appname() : group.title());
    }
    List<XxlNativeJobResponse> result = new ArrayList<>();
    for (Map<String, Object> job : adminClient.listJobs()) {
      int id = Values.integer(job.get("id"), 0);
      if (id <= 0 || owned.contains(id)) {
        continue;
      }
      if (!"BEAN".equals(Values.trim(job.get("glueType"), ""))) {
        continue;
      }
      result.add(toResponse(job, titles));
    }
    return result;
  }

  public XxlNativeJobResponse create(XxlNativeJobRequest request) {
    Map<String, String> fields = fields(null, request);
    int jobId = adminClient.addNativeJob(fields);
    adminClient.stopJob(jobId);
    return requireVisible(jobId);
  }

  public XxlNativeJobResponse update(int id, XxlNativeJobRequest request) {
    rejectOwned(id);
    adminClient.updateNativeJob(fields(id, request));
    return requireVisible(id);
  }

  public void delete(int id) {
    rejectOwned(id);
    adminClient.removeJob(id);
  }

  public void start(int id) {
    rejectOwned(id);
    adminClient.startJob(id);
  }

  public void stop(int id) {
    rejectOwned(id);
    adminClient.stopJob(id);
  }

  private XxlNativeJobResponse requireVisible(int id) {
    for (XxlNativeJobResponse job : list()) {
      if (job.id() == id) {
        return job;
      }
    }
    throw ApiException.badRequest("调度中心没有返回任务");
  }

  private void rejectOwned(int id) {
    if (allOwnedJobIds().contains(id)) {
      throw ApiException.badRequest("这是接口策略任务，请在接口策略中修改");
    }
  }

  /** 全局受管任务 ID：跨工作区也不允许通过原生任务面板修改/删除。 */
  private Set<Integer> allOwnedJobIds() {
    List<Integer> ids = scheduledTaskMapper.findAllXxlJobIds();
    if (ids == null || ids.isEmpty()) {
      return Set.of();
    }
    return Set.copyOf(ids);
  }

  private Map<String, String> fields(Integer id, XxlNativeJobRequest request) {
    int jobGroup = request == null || request.jobGroup() == null ? 0 : request.jobGroup();
    if (groups().stream().noneMatch((group) -> group.id() == jobGroup)) {
      throw ApiException.badRequest("请选择执行器");
    }
    String jobDesc = Values.trim(request == null ? null : request.jobDesc(), "");
    String author = Values.trim(request == null ? null : request.author(), "");
    String alarmEmail = Values.trim(request == null ? null : request.alarmEmail(), "");
    String scheduleType = Values.trim(request == null ? null : request.scheduleType(), "CRON");
    String scheduleConf = Values.trim(request == null ? null : request.scheduleConf(), "");
    String handler = Values.trim(request == null ? null : request.executorHandler(), "");
    String param = request == null || request.executorParam() == null ? "" : request.executorParam();
    String route = Values.trim(request == null ? null : request.executorRouteStrategy(), "FIRST");
    String childJobId = Values.trim(request == null ? null : request.childJobId(), "");
    String misfire = Values.trim(request == null ? null : request.misfireStrategy(), "DO_NOTHING");
    String block = Values.trim(request == null ? null : request.executorBlockStrategy(), "SERIAL_EXECUTION");
    int timeout = request == null || request.executorTimeout() == null ? 0 : request.executorTimeout();
    int retry = request == null || request.executorFailRetryCount() == null ? 0 : request.executorFailRetryCount();
    if (jobDesc.isBlank()) {
      throw ApiException.badRequest("请输入任务描述");
    }
    if (author.isBlank()) {
      throw ApiException.badRequest("请输入负责人");
    }
    if (!alarmEmail.isBlank() && !alarmEmail.matches("[^\\s@]+@[^\\s@]+(\\s*,\\s*[^\\s@]+@[^\\s@]+)*")) {
      throw ApiException.badRequest("报警邮件格式不正确");
    }
    if (!"CRON".equals(scheduleType) && !"FIX_RATE".equals(scheduleType)) {
      throw ApiException.badRequest("调度类型只支持 CRON 或固定速度");
    }
    if ("CRON".equals(scheduleType)) {
      validateCron(scheduleConf);
    } else if (!scheduleConf.matches("[1-9]\\d*")) {
      throw ApiException.badRequest("固定速度需要大于 0 的整数秒");
    }
    if (handler.isBlank()) {
      throw ApiException.badRequest("请输入 JobHandler");
    }
    if (param.isBlank()) {
      throw ApiException.badRequest("请输入任务参数");
    }
    if (!ROUTE_STRATEGIES.contains(route)) {
      throw ApiException.badRequest("路由策略不正确");
    }
    if (!childJobId.isBlank() && !childJobId.matches("\\d+(\\s*,\\s*\\d+)*")) {
      throw ApiException.badRequest("子任务 ID 需要是逗号分隔的数字");
    }
    if (!MISFIRE_STRATEGIES.contains(misfire)) {
      throw ApiException.badRequest("过期策略不正确");
    }
    if (!BLOCK_STRATEGIES.contains(block)) {
      throw ApiException.badRequest("阻塞策略不正确");
    }
    if (timeout < 0 || retry < 0) {
      throw ApiException.badRequest("超时时间和失败重试次数不能小于 0");
    }
    Map<String, String> fields = new LinkedHashMap<>();
    if (id != null) {
      fields.put("id", String.valueOf(id));
    }
    fields.put("jobGroup", String.valueOf(jobGroup));
    fields.put("jobDesc", jobDesc);
    fields.put("author", author);
    fields.put("alarmEmail", alarmEmail);
    fields.put("scheduleType", scheduleType);
    fields.put("scheduleConf", scheduleConf);
    if ("CRON".equals(scheduleType)) {
      fields.put("cronGen_display", scheduleConf);
      fields.put("schedule_conf_CRON", scheduleConf);
    } else {
      fields.put("schedule_conf_FIX_RATE", scheduleConf);
    }
    fields.put("glueType", "BEAN");
    fields.put("executorHandler", handler);
    fields.put("executorParam", param);
    fields.put("executorRouteStrategy", route);
    fields.put("childJobId", childJobId);
    fields.put("misfireStrategy", misfire);
    fields.put("executorBlockStrategy", block);
    fields.put("executorTimeout", String.valueOf(timeout));
    fields.put("executorFailRetryCount", String.valueOf(retry));
    fields.put("glueRemark", "API Forge native job");
    return fields;
  }

  private void validateCron(String cron) {
    try {
      com.xinsd.apiforge.common.CronSupport.validate(cron);
    } catch (IllegalArgumentException e) {
      throw ApiException.badRequest(e.getMessage());
    }
  }

  private XxlNativeJobResponse toResponse(Map<String, Object> job, Map<Integer, String> titles) {
    int groupId = Values.integer(job.get("jobGroup"), 0);
    return new XxlNativeJobResponse(
        Values.integer(job.get("id"), 0),
        groupId,
        titles.getOrDefault(groupId, ""),
        Values.trim(job.get("jobDesc"), ""),
        Values.trim(job.get("author"), ""),
        Values.trim(job.get("alarmEmail"), ""),
        Values.trim(job.get("scheduleType"), ""),
        Values.trim(job.get("scheduleConf"), ""),
        Values.trim(job.get("executorHandler"), ""),
        Values.trim(job.get("executorParam"), ""),
        Values.trim(job.get("executorRouteStrategy"), "FIRST"),
        Values.trim(job.get("childJobId"), ""),
        Values.trim(job.get("misfireStrategy"), "DO_NOTHING"),
        Values.trim(job.get("executorBlockStrategy"), "SERIAL_EXECUTION"),
        Values.integer(job.get("executorTimeout"), 0),
        Values.integer(job.get("executorFailRetryCount"), 0),
        Values.integer(job.get("triggerStatus"), 0)
    );
  }
}
