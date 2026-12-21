package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.config.XxlJobProperties;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskDebugRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskDebugResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskRunResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskSummary;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskVersionResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlConsoleResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobAnalysisResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobRunDetailResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobRunReportResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlJobGroupResponse;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlNativeJobRequest;
import com.xinsd.apiforge.module.scheduledtask.dto.XxlNativeJobResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class ScheduledTaskController {
  private final ScheduledTaskService scheduledTaskService;
  private final XxlNativeJobService nativeJobService;
  private final XxlJobProperties xxlJobProperties;
  private final XxlJobRunService runService;

  public ScheduledTaskController(ScheduledTaskService scheduledTaskService, XxlNativeJobService nativeJobService, XxlJobProperties xxlJobProperties, XxlJobRunService runService) {
    this.scheduledTaskService = scheduledTaskService;
    this.nativeJobService = nativeJobService;
    this.xxlJobProperties = xxlJobProperties;
    this.runService = runService;
  }

  @RequestMapping(path = "/api/scheduled-tasks", method = RequestMethod.GET)
  public List<ScheduledTaskSummary> list() {
    return scheduledTaskService.list();
  }

  @RequestMapping(path = "/api/scheduled-tasks/handlers", method = RequestMethod.GET)
  public List<String> handlers() {
    return scheduledTaskService.handlers();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-console", method = RequestMethod.GET)
  public XxlConsoleResponse console() {
    return new XxlConsoleResponse(xxlJobProperties.consoleUrl());
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/groups", method = RequestMethod.GET)
  public List<XxlJobGroupResponse> groups() {
    return nativeJobService.groups();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs", method = RequestMethod.GET)
  public List<XxlNativeJobResponse> nativeJobs() {
    return nativeJobService.list();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs", method = RequestMethod.POST)
  public ResponseEntity<XxlNativeJobResponse> createNativeJob(@RequestBody XxlNativeJobRequest body) {
    return ResponseEntity.status(201).body(nativeJobService.create(body));
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public XxlNativeJobResponse updateNativeJob(@PathVariable int id, @RequestBody XxlNativeJobRequest body) {
    return nativeJobService.update(id, body);
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}", method = RequestMethod.DELETE)
  public SuccessResponse deleteNativeJob(@PathVariable int id) {
    nativeJobService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/start", method = RequestMethod.POST)
  public SuccessResponse startNativeJob(@PathVariable int id) {
    nativeJobService.start(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/stop", method = RequestMethod.POST)
  public SuccessResponse stopNativeJob(@PathVariable int id) {
    nativeJobService.stop(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/trigger", method = RequestMethod.POST)
  public SuccessResponse triggerJob(@PathVariable int id) {
    runService.trigger(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/runs", method = RequestMethod.GET)
  public XxlJobRunReportResponse runs(@PathVariable int id) {
    return runService.report(id);
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/runs/{logId}", method = RequestMethod.GET)
  public XxlJobRunDetailResponse runDetail(@PathVariable int id, @PathVariable long logId) {
    return runService.detail(id, logId);
  }

  @RequestMapping(path = "/api/scheduled-tasks/xxl-jobs/{id}/runs/{logId}/analyze", method = RequestMethod.POST)
  public XxlJobAnalysisResponse analyzeRun(@PathVariable int id, @PathVariable long logId) {
    return runService.analyze(id, logId);
  }

  @RequestMapping(path = "/api/scheduled-tasks", method = RequestMethod.POST)
  public ResponseEntity<ScheduledTaskResponse> create(@RequestBody ScheduledTaskRequest body) {
    return ResponseEntity.status(201).body(scheduledTaskService.create(body));
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}", method = RequestMethod.GET)
  public ScheduledTaskResponse get(@PathVariable String id) {
    return scheduledTaskService.get(id);
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public ScheduledTaskResponse update(@PathVariable String id, @RequestBody ScheduledTaskRequest body) {
    return scheduledTaskService.update(id, body);
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    scheduledTaskService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}/run", method = RequestMethod.POST)
  public ScheduledTaskRunResponse run(@PathVariable String id) {
    return scheduledTaskService.run(id);
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}/versions", method = RequestMethod.GET)
  public List<ScheduledTaskVersionResponse> versions(@PathVariable String id) {
    return scheduledTaskService.versions(id);
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}/versions/{versionId}", method = RequestMethod.GET)
  public ScheduledTaskVersionResponse version(@PathVariable String id, @PathVariable Long versionId) {
    return scheduledTaskService.version(id, versionId);
  }

  @RequestMapping(path = "/api/scheduled-tasks/{id}/versions/{versionId}/restore", method = RequestMethod.POST)
  public ScheduledTaskResponse restoreVersion(@PathVariable String id, @PathVariable Long versionId) {
    return scheduledTaskService.restore(id, versionId);
  }

  @RequestMapping(path = "/api/scheduled-tasks/debug", method = RequestMethod.POST)
  public ScheduledTaskDebugResponse debug(@RequestBody ScheduledTaskDebugRequest body) {
    return scheduledTaskService.debug(body);
  }
}
