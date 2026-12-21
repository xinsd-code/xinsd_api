package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.integration.ScheduledTaskMapping;
import com.xinsd.apiforge.module.scheduledtask.dto.ScheduledTaskRunResponse;
import com.xinsd.apiforge.security.*;
import jakarta.annotation.PreDestroy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

@Service
public class TaskSyncService {
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final ScheduledTaskMapper tasks;
  private final ScheduledTaskApiCaller caller;
  private final ScheduledTaskSink sink;
  private final CryptoService crypto;
  private final Set<String> active = ConcurrentHashMap.newKeySet();
  private final ExecutorService workers = new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,new SynchronousQueue<>(),r->{Thread t=new Thread(r,"task-sync");t.setDaemon(true);return t;});
  private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"sync-leases");t.setDaemon(true);return t;});

  public TaskSyncService(JdbcTemplate db, PlatformTransactionManager manager, ScheduledTaskMapper tasks,
      ScheduledTaskApiCaller caller, ScheduledTaskSink sink, CryptoService crypto) {
    this.db=db; this.tx=new TransactionTemplate(manager); this.tasks=tasks; this.caller=caller; this.sink=sink; this.crypto=crypto;
    heartbeat.scheduleWithFixedDelay(()->{
      for(String id:active) try { renew(id); }
      catch(Exception e){org.slf4j.LoggerFactory.getLogger(getClass()).error("同步租约续期失败: {}",id,e);}
    },15,15,TimeUnit.SECONDS);
  }

  private String encrypted(Object value){return crypto.encrypt(Jsons.write(value));}
  private <T> T decoded(Object value,Class<T> type){return Jsons.read(crypto.decrypt(String.valueOf(value)),type);}
  private void ensure(String taskId){db.update("INSERT IGNORE INTO scheduled_task_sync(task_id,policy) VALUES(?,?)",taskId,encrypted(SyncPolicy.defaults()));}
  private boolean same(Object a,Object b){return Jsons.MAPPER.valueToTree(a).equals(Jsons.MAPPER.valueToTree(b));}

  public Map<String,Object> policy(String taskId) {
    ensure(taskId); var row=db.queryForMap("SELECT * FROM scheduled_task_sync WHERE task_id=?",taskId);
    Map<String,Object> result=new LinkedHashMap<>();result.put("policy",decoded(row.get("policy"),SyncPolicy.class));
    result.put("cursor",row.get("cursor_value")==null?null:Jsons.parse(crypto.decrypt(String.valueOf(row.get("cursor_value")))));
    result.put("running",!db.queryForList("SELECT task_id FROM scheduled_task_sync WHERE task_id=? AND lease_until>NOW(3)",taskId).isEmpty());return result;
  }

  public void assertIdle(String taskId) {
    if(!db.queryForList("SELECT task_id FROM scheduled_task_sync WHERE task_id=? AND lease_until>NOW(3)",taskId).isEmpty()) throw new ApiException(409,"任务正在同步，请等待当前批次结束");
  }

  public Map<String,Object> savePolicy(String taskId,SyncPolicy policy) {
    policy.validate();ensure(taskId);
    tx.executeWithoutResult(status->{
      db.queryForMap("SELECT * FROM scheduled_task_sync WHERE task_id=? FOR UPDATE",taskId);assertIdle(taskId);
      db.update("UPDATE scheduled_task_sync SET policy=? WHERE task_id=?",encrypted(policy),taskId);
    });return policy(taskId);
  }
  public Map<String,Object> reset(String taskId) {
    ensure(taskId);
    int n=db.update("UPDATE scheduled_task_sync SET cursor_value=NULL,cursor_policy=NULL WHERE task_id=? AND (lease_until IS NULL OR lease_until<=NOW(3))",taskId);
    if(n!=1)throw new ApiException(409,"任务正在同步，不能重置游标");return policy(taskId);
  }

  public record Backfill(String from,String to,int stepHours) {}
  private record Snapshot(ScheduledTaskRecord task,SyncPolicy policy,Object cursor,String mode,Backfill range) {}
  private record Batch(String id,Snapshot snapshot) {}

  private static List<Map<String,Object>> mappings(Object value) {
    List<Map<String,Object>> result=new ArrayList<>();for(Object item:Values.list(value))result.add(Jsons.map(item));return result;
  }
  private static List<Map<String,Object>> sinkMappings(Map<String,Object> config,List<Map<String,Object>> legacy) {
    return config.get("mappings") instanceof List<?> list&&!list.isEmpty()?mappings(list):legacy;
  }

  private Batch begin(ScheduledTaskRecord task,String mode,Backfill range,Snapshot replay) {
    ensure(task.getId());String id=Ids.nanoid();
    return tx.execute(status->{
      var state=db.queryForMap("SELECT * FROM scheduled_task_sync WHERE task_id=? FOR UPDATE",task.getId());assertIdle(task.getId());
      SyncPolicy policy=decoded(state.get("policy"),SyncPolicy.class);policy.validate();
      Object cursor=state.get("cursor_value")==null?null:Jsons.parse(crypto.decrypt(String.valueOf(state.get("cursor_value"))));
      if(policy.incremental()&&cursor!=null&&!same(cursorPolicy(task,policy),decoded(state.get("cursor_policy"),Map.class))) throw new ApiException(409,"增量来源或游标定义已改变，请先重置检查点");
      if(replay!=null){
        if(!Objects.equals(task.getUpdatedAt(),replay.task().getUpdatedAt())||!same(policy,replay.policy()))throw new ApiException(409,"任务或同步策略已修改，请重新执行");
        cursor=replay.cursor();modeCheck(replay.mode(),replay.range());
      }
      if(policy.incremental()&&(cursor==null||"backfill".equals(mode)))cursor=policy.initialCursor();
      modeCheck(mode,range);
      Snapshot snapshot=new Snapshot(task,policy,cursor,mode,range);
      db.update("UPDATE scheduled_task_sync SET lease_owner=?,lease_until=DATE_ADD(NOW(3),INTERVAL 120 SECOND) WHERE task_id=?",id,task.getId());
      db.update("INSERT INTO scheduled_task_batches(id,task_id,workspace_id,mode,status,snapshot,pages,created_at) VALUES(?,?,?,?,'running',?,?,?)",id,task.getId(),task.getWorkspaceId(),mode,encrypted(snapshot),encrypted(List.of()),Ids.nowIso());
      return new Batch(id,snapshot);
    });
  }

  private static void modeCheck(String mode,Backfill range) {
    if(!Set.of("manual","scheduled","backfill").contains(mode))throw ApiException.badRequest("运行方式不合法");
    if(!"backfill".equals(mode))return;
    try {
      if(range==null||range.from()==null||range.to()==null)throw ApiException.badRequest("请填写补跑开始和结束时间");
      if(range.stepHours()<1||range.stepHours()>744)throw ApiException.badRequest("补跑窗口须为 1～744 小时");
      Instant from=Instant.parse(range.from()),to=Instant.parse(range.to());
      if(!from.isBefore(to)||to.isAfter(from.plus(Duration.ofHours(range.stepHours()*31L))))throw ApiException.badRequest("开始须早于结束，每批最多补跑 31 个窗口");
    }catch(java.time.DateTimeException e){throw ApiException.badRequest("补跑时间须为带时区的 ISO8601 格式");}
  }

  private Map<String,Object> cursorPolicy(ScheduledTaskRecord task,SyncPolicy policy) {
    Map<String,Object> map=new LinkedHashMap<>();map.put("apiType",task.getApiType());map.put("apiId",task.getApiId());map.put("apiVersion",task.getApiVersion());
    map.put("param",policy.cursorParam());map.put("field",policy.cursorField());map.put("type",policy.cursorType());return map;
  }

  public ScheduledTaskRunResponse execute(ScheduledTaskRecord task,String mode) {return perform(begin(task,mode,null,null));}
  public Map<String,Object> submit(ScheduledTaskRecord task,Backfill range) {return enqueue(begin(task,range==null?"manual":"backfill",range,null));}
  public Map<String,Object> retry(ScheduledTaskRecord task,String batchId) {
    var row=raw(task,batchId);if(!"failed".equals(row.get("status"))&&!"interrupted".equals(row.get("status")))throw ApiException.badRequest("仅失败或中断批次可以重跑");
    Snapshot snapshot=decoded(row.get("snapshot"),Snapshot.class);return enqueue(begin(task,snapshot.mode(),snapshot.range(),snapshot));
  }
  private Map<String,Object> enqueue(Batch batch) {
    try {workers.execute(()->{try{perform(batch);}catch(RuntimeException e){org.slf4j.LoggerFactory.getLogger(getClass()).warn("同步批次失败: {} {}",batch.id(),crypto.redact(e.getMessage()));}});}
    catch(RejectedExecutionException e){db.update("UPDATE scheduled_task_batches SET status='failed',error=?,finished_at=? WHERE id=?","同步执行器繁忙",Ids.nowIso(),batch.id());release(batch.id());throw new ApiException(429,"已有两批同步在执行，请稍后再试");}
    return Map.of("id",batch.id(),"status","running");
  }

  private void renew(String id) {
    if(db.update("UPDATE scheduled_task_sync SET lease_until=DATE_ADD(NOW(3),INTERVAL 120 SECOND) WHERE lease_owner=? AND lease_until>NOW(3)",id)!=1)throw new ApiException(409,"同步执行租约已失效");
  }
  private void release(String id){active.remove(id);db.update("UPDATE scheduled_task_sync SET lease_owner=NULL,lease_until=NULL WHERE lease_owner=?",id);}

  private ScheduledTaskRunResponse perform(Batch batch) {
    Snapshot snapshot=batch.snapshot();ScheduledTaskRecord task=snapshot.task();SyncPolicy policy=snapshot.policy();
    SessionContext previous=SessionHolder.get();SessionHolder.set(new SessionContext("sync:"+batch.id(),task.getOwnerId(),task.getWorkspaceId()));
    active.add(batch.id());List<Map<String,Object>> pages=new ArrayList<>();int totalRows=0,databaseRows=0,redisKeys=0;Object cursor=snapshot.cursor();
    Map<String,Object> pageLog=null;
    try {
      Instant start=snapshot.range()==null?null:Instant.parse(snapshot.range().from());
      Instant end=snapshot.range()==null?null:Instant.parse(snapshot.range().to());
      boolean moreWindows=true;
      while(moreWindows) {
        Instant windowEnd=start==null?null:start.plus(Duration.ofHours(snapshot.range().stepHours()));if(windowEnd!=null&&windowEnd.isAfter(end))windowEnd=end;
        boolean complete=false;
        int limit=policy.paging()?policy.maxPages():1;
        for(int index=0;index<limit;index++) {
          if(Thread.currentThread().isInterrupted())throw new IllegalStateException("同步执行已中断");
          if(pages.size()>=1000)throw ApiException.badRequest("每批最多处理 1000 页，请缩小补跑范围");
          renew(batch.id());
          Map<String,Object> params=new LinkedHashMap<>(JsonColumns.object(task.getRunParams()));
          Map<String,Object> controls=new LinkedHashMap<>();
          if(policy.paging()){controls.put(policy.pageParam(),policy.firstPage()+index);controls.put(policy.sizeParam(),policy.pageSize());}
          if(policy.incremental())controls.put(policy.cursorParam(),snapshot.cursor()); // 同批所有分页固定同一个起点。
          if(start!=null){controls.put(policy.startParam(),start.toString());controls.put(policy.endParam(),windowEnd.toString());}
          params.putAll(controls);pageLog=new LinkedHashMap<>();pageLog.put("page",policy.firstPage()+index);pageLog.put("params",controls);pageLog.put("status","running");pages.add(pageLog);
          Object response=caller.invoke(task.getApiType(),task.getApiId(),task.getApiVersion(),params);
          boolean controlledRecords=policy.paging()||policy.incremental()||!policy.recordsPath().isBlank();
          List<?> rows;
          if(controlledRecords)rows=policy.rows(response,"db-api".equals(task.getApiType()));
          else rows=ScheduledTaskMapping.records(response,"db-api".equals(task.getApiType()),task.getRecordPath());
          Object nextCursor=cursor;
          if(policy.incremental())for(Object row:rows){Object value=SyncPolicy.readPath(row,policy.cursorField());if(value==null)throw ApiException.badRequest("响应游标不能为空");if(policy.compare(value,nextCursor)>0)nextCursor=value;}
          Map<String,Object> database=new LinkedHashMap<>(JsonColumns.object(task.getDatabaseSink())),redis=new LinkedHashMap<>(JsonColumns.object(task.getRedisSink()));
          if(controlledRecords){
            String recordPath=policy.recordsPath().isBlank()?("db-api".equals(task.getApiType())?"rows":"."):policy.recordsPath();
            database.put("recordPath",recordPath);redis.put("recordPath",recordPath);
          }
          List<Map<String,Object>> legacy=mappings(JsonColumns.list(task.getMappings()));
          renew(batch.id());
          var written=sink.write(task.getApiType(),params,response,database,redis,sinkMappings(database,legacy),sinkMappings(redis,legacy),task.getRecordPath());
          totalRows+=rows.size();databaseRows+=written.databaseRows();redisKeys+=written.redisKeys();cursor=nextCursor;
          pageLog.put("status","success");pageLog.put("rows",rows.size());pageLog.put("databaseRows",written.databaseRows());pageLog.put("redisKeys",written.redisKeys());
          persist(batch.id(),pages,totalRows,databaseRows,redisKeys);
          if(!policy.paging()||rows.size()<policy.pageSize()){complete=true;break;}
        }
        if(!complete)throw ApiException.badRequest("已达到分页上限且末页仍满，请提高上限或缩小范围后重跑；检查点未推进");
        if(start==null||!windowEnd.isBefore(end))moreWindows=false;else start=windowEnd;
      }
      final Object completedCursor=cursor;
      tx.executeWithoutResult(status->{
        renew(batch.id());
        if(!Objects.equals(tasks.findById(task.getId()).getUpdatedAt(),task.getUpdatedAt()))throw new ApiException(409,"任务执行期间配置已变化，检查点未推进");
        if(policy.incremental()&&!"backfill".equals(snapshot.mode())) {
          var state=db.queryForMap("SELECT * FROM scheduled_task_sync WHERE task_id=? FOR UPDATE",task.getId());
          Object stored=state.get("cursor_value")==null?null:Jsons.parse(crypto.decrypt(String.valueOf(state.get("cursor_value"))));
          Object candidate=stored==null||policy.compare(completedCursor,stored)>0?completedCursor:stored;
          db.update("UPDATE scheduled_task_sync SET cursor_value=?,cursor_policy=? WHERE task_id=? AND lease_owner=?",encrypted(candidate),encrypted(cursorPolicy(task,policy)),task.getId(),batch.id());
        }
        db.update("UPDATE scheduled_task_batches SET status='success',finished_at=? WHERE id=?",Ids.nowIso(),batch.id());
      });
      String message="同步完成："+totalRows+" 行，数据库 "+databaseRows+" 行，Redis "+redisKeys+" 个键";
      mark(task.getId(),"success",message);return new ScheduledTaskRunResponse(true,databaseRows,redisKeys,message);
    } catch(RuntimeException e) {
      String message=crypto.redact(Objects.toString(e.getMessage(),"同步失败"));if(message.length()>1000)message=message.substring(0,1000);
      if(pageLog!=null&&"running".equals(pageLog.get("status"))){pageLog.put("status","failed");pageLog.put("error",message);}
      persist(batch.id(),pages,totalRows,databaseRows,redisKeys);
      db.update("UPDATE scheduled_task_batches SET status='failed',error=?,finished_at=? WHERE id=?",message,Ids.nowIso(),batch.id());mark(task.getId(),"failed",message);throw e;
    } finally {release(batch.id());if(previous==null)SessionHolder.clear();else SessionHolder.set(previous);}
  }

  private void persist(String id,List<Map<String,Object>> pages,int rows,int databaseRows,int redisKeys){db.update("UPDATE scheduled_task_batches SET pages=?,row_count=?,database_rows=?,redis_keys=? WHERE id=?",encrypted(pages),rows,databaseRows,redisKeys,id);}
  private void mark(String id,String status,String message){ScheduledTaskRecord patch=new ScheduledTaskRecord();patch.setId(id);patch.setLastRunAt(Ids.nowIso());patch.setLastRunStatus(status);patch.setLastRunMessage(message);tasks.updateRun(patch);}
  private void expire(String taskId) {
    ensure(taskId);
    tx.executeWithoutResult(status->{
      // 与开始/完成批次保持相同锁顺序：先租约，再批次，避免页面轮询与完成提交死锁。
      db.queryForMap("SELECT task_id FROM scheduled_task_sync WHERE task_id=? FOR UPDATE",taskId);
      var live=db.queryForList("SELECT lease_owner FROM scheduled_task_sync WHERE task_id=? AND lease_until>NOW(3)",taskId);
      if(live.isEmpty())db.update("UPDATE scheduled_task_batches SET status='interrupted',finished_at=? WHERE task_id=? AND status='running'",Ids.nowIso(),taskId);
      else db.update("UPDATE scheduled_task_batches SET status='interrupted',finished_at=? WHERE task_id=? AND status='running' AND id<>?",Ids.nowIso(),taskId,live.get(0).get("lease_owner"));
    });
  }
  public List<Map<String,Object>> runs(ScheduledTaskRecord task){expire(task.getId());return db.queryForList("SELECT id,mode,status,row_count AS rowCount,database_rows AS databaseRows,redis_keys AS redisKeys,error,created_at AS createdAt,finished_at AS finishedAt FROM scheduled_task_batches WHERE task_id=? AND workspace_id=? ORDER BY created_at DESC LIMIT 100",task.getId(),task.getWorkspaceId());}
  private Map<String,Object> raw(ScheduledTaskRecord task,String id){expire(task.getId());var list=db.queryForList("SELECT * FROM scheduled_task_batches WHERE id=? AND task_id=? AND workspace_id=?",id,task.getId(),task.getWorkspaceId());if(list.isEmpty())throw ApiException.notFound("同步批次不存在");return list.get(0);}
  public Map<String,Object> report(ScheduledTaskRecord task,String id){var row=raw(task,id);Map<String,Object> out=new LinkedHashMap<>();for(String key:List.of("id","mode","status","error"))out.put(key,row.get(key));out.put("rowCount",row.get("row_count"));out.put("pages",Jsons.parse(crypto.decrypt(String.valueOf(row.get("pages")))));return out;}
  @PreDestroy public void close(){workers.shutdownNow();heartbeat.shutdownNow();for(String id:List.copyOf(active))release(id);}
}
