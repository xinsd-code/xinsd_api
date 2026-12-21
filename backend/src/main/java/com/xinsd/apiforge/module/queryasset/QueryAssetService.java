package com.xinsd.apiforge.module.queryasset;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.integration.SqlSupport;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.testing.TestAssertions;
import com.xinsd.apiforge.security.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

@Service
public class QueryAssetService {
  private final JdbcTemplate db;
  private final DbApiService apis;
  private final DatabaseInstanceService databases;
  private final CryptoService crypto;
  private final TransactionTemplate tx;
  public QueryAssetService(JdbcTemplate db,DbApiService apis,DatabaseInstanceService databases,CryptoService crypto,PlatformTransactionManager manager){this.db=db;this.apis=apis;this.databases=databases;this.crypto=crypto;this.tx=new TransactionTemplate(manager);}
  private String workspace(){return SessionHolder.require().getWorkspaceId();}
  private String encrypt(Object value){return crypto.encrypt(Jsons.write(value));}
  private QueryAsset definition(Map<String,Object> row){return Jsons.read(crypto.decrypt(String.valueOf(row.get("config"))),QueryAsset.class);}
  private Map<String,Object> raw(String id){var rows=db.queryForList("SELECT * FROM query_assets WHERE id=? AND workspace_id=?",id,workspace());if(rows.isEmpty())throw ApiException.notFound("查询资产不存在");return rows.get(0);}
  private Map<String,Object> entity(Map<String,Object> row){
    Map<String,Object> result=new LinkedHashMap<>();result.put("id",row.get("id"));result.put("config",definition(row));result.put("verified",row.get("verified_config")!=null);
    result.put("verifiedAt",row.get("verified_at"));result.put("publishedApiId",row.get("published_api_id"));result.put("updatedAt",row.get("updated_at"));
    if(row.get("verification")!=null)result.put("verification",Jsons.parse(crypto.decrypt(String.valueOf(row.get("verification")))));return result;
  }
  public List<Map<String,Object>> list(){return db.queryForList("SELECT id,config,verified_config,verified_at,published_api_id,updated_at FROM query_assets WHERE workspace_id=? ORDER BY updated_at DESC",workspace()).stream().map(this::entity).toList();}
  public Map<String,Object> get(String id){return entity(raw(id));}

  public void validate(QueryAsset asset) {
    if(asset.name()==null||asset.name().isBlank()||asset.name().length()>255)throw ApiException.badRequest("名称须为 1～255 个字符");
    if(!Set.of("query","metric").contains(Objects.toString(asset.kind(),"")))throw ApiException.badRequest("请选择查询模板或指标服务");
    if(asset.databaseInstanceId()==null||asset.databaseInstanceId().isBlank())throw ApiException.badRequest("请选择数据源");
    var instance=databases.requireAccess(asset.databaseInstanceId());
    if(!List.of("mysql","pgsql").contains(instance.getType()))throw ApiException.badRequest("SQL 模板支持 MySQL 和 PostgreSQL");
    SqlSupport.ensureReadonlySql(asset.sqlTemplate());
    List<Map<String,Object>> params=asset.customParams()==null?List.of():asset.customParams();
    if(params.size()>100)throw ApiException.badRequest("参数不能超过 100 项");
    Set<String> keys=new HashSet<>();
    for(var param:params){String key=Values.trim(param.get("key"),"");if(!key.matches("[A-Za-z_][A-Za-z0-9_]*")||!keys.add(key))throw ApiException.badRequest("参数名不合法或重复");if(!Set.of("string","integer","number","boolean").contains(Values.str(param.get("type"),"string")))throw ApiException.badRequest("参数类型不支持");}
    if(!keys.equals(new HashSet<>(SqlSupport.extractVariables(asset.sqlTemplate()))))throw ApiException.badRequest("参数定义须与 SQL 中的 {{变量}} 一一对应");
    if("metric".equals(asset.kind())) {
      var metric=asset.metric();
      if(metric==null||metric.valueColumn()==null||!metric.valueColumn().matches("[A-Za-z_][A-Za-z0-9_]*")||metric.unit()==null||metric.unit().isBlank()||metric.definition()==null||metric.definition().isBlank())throw ApiException.badRequest("请填写指标值列、单位和业务口径");
      if(metric.dimensions()!=null)for(String dim:metric.dimensions())if(dim==null||!dim.matches("[A-Za-z_][A-Za-z0-9_]*"))throw ApiException.badRequest("维度须为结果列名");
    }
    if(asset.examples()!=null){if(asset.examples().size()>20)throw ApiException.badRequest("最多保存 20 个验证样例");for(var example:asset.examples()){if(example==null||example.name()==null||example.name().isBlank())throw ApiException.badRequest("请填写样例名称");TestAssertions.validate(example.assertions());}}
    if(Jsons.write(asset).length()>200_000)throw ApiException.badRequest("查询资产配置过大");
  }

  public Map<String,Object> save(String id,QueryAsset asset) {
    validate(asset);String now=Ids.nowIso();
    if(id==null){id=Ids.nanoid();db.update("INSERT INTO query_assets(id,workspace_id,name,kind,config,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",id,workspace(),asset.name().trim(),asset.kind(),encrypt(asset),now,now);}
    else{var oldRow=raw(id);
      // GAP-37：加密为随机 IV，密文不可比；解密旧配置后按「业务字段」比较（排除 name/description/question 等措辞类字段——改名/改描述不清验证态）
      // GAP-37：record 的 equals 是全字段值语义（嵌套 record/List 递归相等），
      // 直接比较「DB 解密后的旧定义」与「本次请求的新定义」；QueryAsset 含 name/question/description，
      // 改名/改描述不清验证态的诉求由业务字段比较实现——这里用业务字段白名单逐项比较。
      QueryAsset oldDef = definition(oldRow);
      boolean configChanged = !java.util.Objects.equals(oldDef.kind(), asset.kind())
          || !java.util.Objects.equals(oldDef.databaseInstanceId(), asset.databaseInstanceId())
          || !java.util.Objects.equals(oldDef.sqlTemplate(), asset.sqlTemplate())
          || !java.util.Objects.equals(oldDef.customParams(), asset.customParams())
          || !java.util.Objects.equals(oldDef.metric(), asset.metric())
          || !java.util.Objects.equals(oldDef.examples(), asset.examples());
      if (configChanged) {
        org.slf4j.LoggerFactory.getLogger(QueryAssetService.class).info(
            "GAP-37 field-diff: kind {}/{} | db {}/{} | sql {}/{} | params {}/{} | metric {}/{} | examples {}/{}",
            oldDef.kind(), asset.kind(),
            oldDef.databaseInstanceId(), asset.databaseInstanceId(),
            oldDef.sqlTemplate(), asset.sqlTemplate(),
            oldDef.customParams(), asset.customParams(),
            oldDef.metric(), asset.metric(),
            Jsons.write(oldDef.examples()), Jsons.write(asset.examples()));
      }
      if(configChanged){db.update("UPDATE query_assets SET name=?,kind=?,config=?,verified_config=NULL,verification=NULL,verified_at=NULL,updated_at=? WHERE id=? AND workspace_id=?",asset.name().trim(),asset.kind(),encrypt(asset),now,id,workspace());}
      else{db.update("UPDATE query_assets SET name=?,kind=?,config=?,updated_at=? WHERE id=? AND workspace_id=?",asset.name().trim(),asset.kind(),encrypt(asset),now,id,workspace());}}
    return get(id);
  }
  public void delete(String id){
    var row=raw(id);
    Object published=row.get("published_api_id");
    if(published!=null&&!String.valueOf(published).isBlank()){
      throw ApiException.badRequest("该资产已发布为 DB API（"+published+"），请先下架后再删除。");
    }
    if(db.update("DELETE FROM query_assets WHERE id=? AND workspace_id=?",id,workspace())==0)throw ApiException.notFound("查询资产不存在");
  }

  private Map<String,Object> apiConfig(QueryAsset asset,String path,String method,String group) {
    Map<String,Object> config=new LinkedHashMap<>();config.put("name",asset.name());config.put("path",path);config.put("method",method);config.put("apiGroup",group);
    String description=Objects.toString(asset.description(),"");
    if("metric".equals(asset.kind()))description+="\n指标口径："+asset.metric().definition()+"\n单位："+asset.metric().unit()+"\n维度："+String.join("、",asset.metric().dimensions())+"\n时间口径："+asset.metric().timeField();
    if(!asset.question().isBlank())description+="\n业务问句："+asset.question();
    config.put("description",description.trim());config.put("databaseInstanceId",asset.databaseInstanceId());config.put("sqlTemplate",asset.sqlTemplate());
    config.put("customParams",asset.customParams()==null?List.of():asset.customParams());config.put("paramBindings",List.of());return config;
  }

  private Map<String,Object> execute(QueryAsset asset,Map<String,Object> params) {
    databases.requireAccess(asset.databaseInstanceId());
    Map<String,Object> execution=apis.executeConfig(apiConfig(asset,"/verify","GET","未分组"),params==null?Map.of():params,null);
    return Jsons.map(execution.get("result"));
  }
  public Map<String,Object> execute(String id,Map<String,Object> params){return execute(definition(raw(id)),params);}

  public Map<String,Object> verify(String id) {
    var row=raw(id);QueryAsset asset=definition(row);validate(asset);
    if(asset.examples()==null||asset.examples().isEmpty())throw ApiException.badRequest("发布前请至少配置一个验证样例");
    List<Map<String,Object>> results=new ArrayList<>();boolean passed=true;
    for(var example:asset.examples()) {
      Map<String,Object> item=new LinkedHashMap<>();item.put("name",example.name());item.put("passed",false);long started=System.nanoTime();
      try {
        var output=execute(asset,example.params());
        if("metric".equals(asset.kind())) {
          List<?> columns=(List<?>)output.get("columns");Set<String> names=new HashSet<>();for(Object c:columns)names.add(c instanceof Map<?,?> m?String.valueOf(m.get("name")):String.valueOf(c));
          if(!names.contains(asset.metric().valueColumn())||(asset.metric().dimensions()!=null&&!names.containsAll(asset.metric().dimensions())))throw ApiException.badRequest("指标值列或维度不在 SQL 结果列中");
        }
        var assertions=TestAssertions.evaluate(example.assertions(),200,(System.nanoTime()-started)/1_000_000,output);
        boolean success=assertions.stream().allMatch(a->Boolean.TRUE.equals(a.get("passed")));item.put("passed",success);item.put("assertions",assertions);
        String preview=Jsons.writePretty(output);item.put("preview",preview.length()>8000?preview.substring(0,8000)+"…（预览截断）":preview);
      }catch(RuntimeException e){item.put("error",crypto.redact(Objects.toString(e.getMessage(),"验证失败")));}
      if(!Boolean.TRUE.equals(item.get("passed")))passed=false;results.add(item);
    }
    Map<String,Object> verification=Map.of("passed",passed,"results",results);
    int updated=db.update("UPDATE query_assets SET verified_config=?,verification=?,verified_at=? WHERE id=? AND workspace_id=? AND config=?",passed?row.get("config"):null,encrypt(verification),Ids.nowIso(),id,workspace(),row.get("config"));
    if(updated!=1)throw new ApiException(409,"验证期间模板已修改，请重新验证");return get(id);
  }

  public record Publication(String path,String method,String apiGroup,boolean newCopy) {}
  public Map<String,Object> publish(String id,Publication publication) {
    if(publication.path()==null||!publication.path().startsWith("/"))throw ApiException.badRequest("接口路径须以 / 开头");
    return tx.execute(status->{
      var locked=db.queryForList("SELECT * FROM query_assets WHERE id=? AND workspace_id=? FOR UPDATE",id,workspace());if(locked.isEmpty())throw ApiException.notFound("查询资产不存在");var row=locked.get(0);
      if(row.get("verified_config")==null||!Objects.equals(row.get("config"),row.get("verified_config")))throw new ApiException(409,"模板尚未验证，或修改后需要重新验证");
      QueryAsset asset=definition(row);validate(asset);
      Map<String,Object> config=apiConfig(asset,publication.path(),Values.upper(publication.method(),"GET"),Values.trim(publication.apiGroup(),"查询服务"));
      String apiId=(String)row.get("published_api_id");
      if(apiId==null||publication.newCopy())apiId=String.valueOf(Objects.requireNonNull(apis.create(config).getBody()).get("id"));else apis.update(apiId,config);
      Map<String,Object> actual=new LinkedHashMap<>(apis.get(apiId));actual.remove("id");actual.remove("createdAt");actual.remove("updatedAt");
      Integer matched=apis.findVersionByConfig(apiId,Jsons.write(actual));int latest=apis.latestPublishedVersion(apiId);
      boolean versionSaved=matched==null||matched!=latest;
      if(versionSaved)latest=((Number)apis.publishVersion(apiId,"由查询资产发布："+asset.name()).get("version")).intValue();
      db.update("UPDATE query_assets SET published_api_id=? WHERE id=? AND workspace_id=?",apiId,id,workspace());
      return Map.of("apiId",apiId,"version",latest,"versionSaved",versionSaved,"url","/db-api?edit="+apiId);
    });
  }
}
