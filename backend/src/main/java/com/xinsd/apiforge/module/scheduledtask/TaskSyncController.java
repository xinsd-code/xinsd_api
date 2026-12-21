package com.xinsd.apiforge.module.scheduledtask;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/scheduled-tasks/{taskId}")
public class TaskSyncController {
  private final ScheduledTaskService tasks;
  private final TaskSyncService sync;
  public TaskSyncController(ScheduledTaskService tasks,TaskSyncService sync){this.tasks=tasks;this.sync=sync;}
  @GetMapping("/sync-policy") public Map<String,Object> policy(@PathVariable String taskId){tasks.require(taskId);return sync.policy(taskId);}
  @PutMapping("/sync-policy") public Map<String,Object> save(@PathVariable String taskId,@RequestBody SyncPolicy policy){tasks.require(taskId);return sync.savePolicy(taskId,policy);}
  @PostMapping("/sync-policy/reset") public Map<String,Object> reset(@PathVariable String taskId){tasks.require(taskId);return sync.reset(taskId);}
  @PostMapping("/sync-runs") public ResponseEntity<Map<String,Object>> run(@PathVariable String taskId){return ResponseEntity.accepted().body(sync.submit(tasks.require(taskId),null));}
  @PostMapping("/backfill") public ResponseEntity<Map<String,Object>> backfill(@PathVariable String taskId,@RequestBody TaskSyncService.Backfill range){return ResponseEntity.accepted().body(sync.submit(tasks.require(taskId),range));}
  @GetMapping("/sync-runs") public List<Map<String,Object>> runs(@PathVariable String taskId){return sync.runs(tasks.require(taskId));}
  @GetMapping("/sync-runs/{id}") public Map<String,Object> report(@PathVariable String taskId,@PathVariable String id){return sync.report(tasks.require(taskId),id);}
  @PostMapping("/sync-runs/{id}/retry") public ResponseEntity<Map<String,Object>> retry(@PathVariable String taskId,@PathVariable String id){return ResponseEntity.accepted().body(sync.retry(tasks.require(taskId),id));}
}
