package com.xinsd.apiforge.module.testing;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.security.*;
import jakarta.annotation.PreDestroy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.*;

@Service
public class TestCenterService {
  private final JdbcTemplate db;
  private final TestTargetExecutor executor;
  private final CryptoService crypto;
  private final ThreadPoolExecutor workers = new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,new SynchronousQueue<>(),r->{Thread t=new Thread(r,"api-test-run");t.setDaemon(true);return t;});
  public TestCenterService(JdbcTemplate db, TestTargetExecutor executor, CryptoService crypto){this.db=db;this.executor=executor;this.crypto=crypto;}
  private String workspace(){return SessionHolder.require().getWorkspaceId();}

  public List<Map<String,Object>> cases(){return db.query("SELECT * FROM api_test_cases WHERE workspace_id=? ORDER BY updated_at DESC",(rs,n)->caseRow(rs),workspace());}
  private Map<String,Object> caseRow(ResultSet rs)throws SQLException {
    Map<String,Object> row=new LinkedHashMap<>();row.put("id",rs.getString("id"));row.put("name",rs.getString("name"));
    row.put("config",Jsons.read(crypto.decrypt(rs.getString("config")),TestDefinition.class));row.put("updatedAt",rs.getString("updated_at"));return row;
  }
  public Map<String,Object> getCase(String id) {
    var list=db.query("SELECT * FROM api_test_cases WHERE id=? AND workspace_id=?",(rs,n)->caseRow(rs),id,workspace());
    if(list.isEmpty())throw ApiException.notFound("测试用例不存在");return list.get(0);
  }
  public Map<String,Object> save(String id, TestDefinition input) {
    if(input.name()==null||input.name().isBlank()||input.name().length()>255)throw ApiException.badRequest("用例名称须为 1～255 个字符");
    if(input.targetType()==null||input.targetId()==null||input.targetId().isBlank())throw ApiException.badRequest("请选择测试目标");
    if(input.params()!=null&&input.params().size()>100)throw ApiException.badRequest("测试参数不能超过 100 项");
    if(input.headers()!=null&&input.headers().size()>50)throw ApiException.badRequest("请求头不能超过 50 项");
    if ("official".equals(input.targetType()) && (input.projectId() == null || input.projectId().isBlank())) {
      throw ApiException.badRequest("请选择调用项目");
    }
    TestAssertions.validate(input.assertions());
    executor.resolve(input); // 保存时检查引用和项目授权；执行时再次检查，避免悬空引用。
    String serialized=Jsons.write(input);
    if(serialized.length()>100_000)throw ApiException.badRequest("测试配置过大");
    String now=Ids.nowIso(), space=workspace();
    if(id==null){id=Ids.nanoid();db.update("INSERT INTO api_test_cases(id,workspace_id,name,config,created_at,updated_at) VALUES(?,?,?,?,?,?)",id,space,input.name().trim(),crypto.encrypt(serialized),now,now);}
    else {getCase(id);db.update("UPDATE api_test_cases SET name=?,config=?,updated_at=? WHERE id=? AND workspace_id=?",input.name().trim(),crypto.encrypt(serialized),now,id,space);}
    return getCase(id);
  }
  public void delete(String id){if(db.update("DELETE FROM api_test_cases WHERE id=? AND workspace_id=?",id,workspace())==0)throw ApiException.notFound("测试用例不存在");}

  public Map<String,Object> run(List<String> ids) {
    if(ids==null||ids.isEmpty()||ids.size()>20||new HashSet<>(ids).size()!=ids.size())throw ApiException.badRequest("每批请选择 1～20 个不同的用例");
    List<Map<String,Object>> snapshots=ids.stream().map(this::getCase).toList();
    SessionContext context=SessionHolder.require();String runId=Ids.nanoid();
    db.update("INSERT INTO api_test_runs(id,workspace_id,status,total,results,created_at,lease_until) VALUES(?,?,'running',?, ?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))",runId,workspace(),ids.size(),crypto.encrypt("[]"),Ids.nowIso());
    try {workers.execute(()->executeRun(runId,context,snapshots));}
    catch(RejectedExecutionException e){db.update("DELETE FROM api_test_runs WHERE id=?",runId);throw new ApiException(429,"已有两批测试运行中，请稍后再试");}
    return Map.of("id",runId,"status","running");
  }
  private void executeRun(String id,SessionContext context,List<Map<String,Object>> cases) {
    SessionHolder.set(context);List<Map<String,Object>> results=new ArrayList<>();int passed=0;
    try {
      for(var item:cases) {
        TestDefinition test=(TestDefinition)item.get("config");Map<String,Object> result=new LinkedHashMap<>();
        result.put("caseId",item.get("id"));result.put("name",item.get("name"));result.put("targetType",test.targetType());result.put("targetId",test.targetId());result.put("passed",false);
        try {
          if(Thread.currentThread().isInterrupted())throw new InterruptedException("测试运行已中断");
          var response=executor.execute(test);
          var assertions=TestAssertions.evaluate(test.assertions(),response.status(),response.durationMs(),response.body());
          boolean success=assertions.stream().allMatch(a->Boolean.TRUE.equals(a.get("passed")));
          result.put("passed",success);if(success)passed++;
          result.put("status",response.status());result.put("durationMs",response.durationMs());result.put("assertions",assertions);
          String body=Jsons.writePretty(response.body());result.put("response",body.length()>16000?body.substring(0,16000)+"\n（响应预览已截断）":body);
        } catch(Exception e) {result.put("error",crypto.redact(Objects.toString(e.getMessage(),e.getClass().getSimpleName())));}
        results.add(result);
        db.update("UPDATE api_test_runs SET results=?,passed=?,failed=?,lease_until=DATE_ADD(NOW(),INTERVAL 10 MINUTE) WHERE id=?",crypto.encrypt(Jsons.write(results)),passed,results.size()-passed,id);
      }
      db.update("UPDATE api_test_runs SET status=?,finished_at=? WHERE id=?",passed==cases.size()?"passed":"failed",Ids.nowIso(),id);
    } catch(Exception e) {
      org.slf4j.LoggerFactory.getLogger(getClass()).error("测试报告写入失败: {}",id,e);
      db.update("UPDATE api_test_runs SET status='interrupted',finished_at=? WHERE id=?",Ids.nowIso(),id);
    } finally {SessionHolder.clear();}
  }
  private void expireRuns(){db.update("UPDATE api_test_runs SET status='interrupted',finished_at=? WHERE workspace_id=? AND status='running' AND lease_until<NOW()",Ids.nowIso(),workspace());}
  public List<Map<String,Object>> runs(){expireRuns();return db.query("SELECT * FROM api_test_runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 100",(rs,n)->runRow(rs,false),workspace());}
  public Map<String,Object> report(String id){expireRuns();var rows=db.query("SELECT * FROM api_test_runs WHERE id=? AND workspace_id=?",(rs,n)->runRow(rs,true),id,workspace());if(rows.isEmpty())throw ApiException.notFound("测试报告不存在");return rows.get(0);}
  private Map<String,Object> runRow(ResultSet rs,boolean detail)throws SQLException {
    Map<String,Object> row=new LinkedHashMap<>();for(String key:List.of("id","status"))row.put(key,rs.getString(key));
    for(String key:List.of("total","passed","failed"))row.put(key,rs.getInt(key));
    row.put("createdAt",rs.getString("created_at"));row.put("finishedAt",rs.getString("finished_at"));
    if(detail)row.put("results",Jsons.parse(crypto.decrypt(rs.getString("results"))));return row;
  }
  @PreDestroy public void close(){workers.shutdownNow();}
}
