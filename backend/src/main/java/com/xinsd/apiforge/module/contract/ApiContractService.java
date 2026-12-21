package com.xinsd.apiforge.module.contract;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.module.official.*;
import com.xinsd.apiforge.security.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

@Service
public class ApiContractService {
  private final JdbcTemplate db;
  private final OfficialApiService officials;
  private final OfficialApiMapper officialRows;
  private final CryptoService crypto;
  private final TransactionTemplate tx;
  public ApiContractService(JdbcTemplate db,OfficialApiService officials,OfficialApiMapper officialRows,CryptoService crypto,PlatformTransactionManager manager){this.db=db;this.officials=officials;this.officialRows=officialRows;this.crypto=crypto;this.tx=new TransactionTemplate(manager);}
  public record Draft(String officialApiId,int sourceVersion,Map<String,Object> specification,int revision) {}
  public record Publication(int revision,String comment) {}
  private String workspace(){return SessionHolder.require().getWorkspaceId();}
  private int number(Object value){return ((Number)value).intValue();}
  private Map<String,Object> spec(Object value){return Jsons.read(crypto.decrypt(String.valueOf(value)),new com.fasterxml.jackson.core.type.TypeReference<>(){});}
  private Map<String,Object> raw(String id){var rows=db.queryForList("SELECT * FROM api_contracts WHERE id=? AND workspace_id=?",id,workspace());if(rows.isEmpty())throw ApiException.notFound("接口契约不存在");return rows.get(0);}
  private Map<String,Object> versionRow(String id,int version){var rows=db.queryForList("SELECT * FROM api_contract_versions WHERE contract_id=? AND version=?",id,version);if(rows.isEmpty())throw ApiException.notFound("契约版本不存在");return rows.get(0);}
  private Map<String,Object> summary(Map<String,Object> row,int sourceVersion){
    Map<String,Object> out=new LinkedHashMap<>();for(String key:List.of("id","title","revision"))out.put(key,row.get(key));
    out.put("group",row.get("api_group"));out.put("officialApiId",row.get("official_api_id"));out.put("sourceVersion",sourceVersion);out.put("publishedVersion",row.get("published_version"));out.put("visible",number(row.get("visible"))==1);out.put("updatedAt",row.get("updated_at"));
    OfficialApiRecord official=officialRows.findById(String.valueOf(row.get("official_api_id")));
    out.put("available",official!=null);out.put("enabled",official!=null&&Objects.equals(official.getEnabled(),1));out.put("currentSourceVersion",official==null?null:official.getCurrentVersion());out.put("stale",official==null||!Objects.equals(official.getCurrentVersion(),sourceVersion));return out;
  }
  public List<Map<String,Object>> targets(){return officials.list();}
  public Map<String,Object> generate(String officialId){var detail=officials.detail(officialId);return Map.of("officialApiId",officialId,"sourceVersion",detail.get("currentVersion"),"specification",OpenApiContract.generate(detail));}
  public void validate(Draft input){
    if(input.officialApiId()==null||input.officialApiId().isBlank())throw ApiException.badRequest("请选择正式接口");
    var official=officials.requireRecord(input.officialApiId());
    if(!Objects.equals(official.getCurrentVersion(),input.sourceVersion()))throw new ApiException(409,"正式接口版本已变化，请刷新来源并校对契约");
    OpenApiContract.validate(input.specification(),OpenApiContract.path(officials.externalPath(official)),official.getMethod());
  }
  public List<Map<String,Object>> list(){
    String sql="SELECT c.id,c.official_api_id,c.title,c.api_group,c.source_version,c.revision,c.published_version,c.visible,c.updated_at FROM api_contracts c WHERE c.workspace_id=? ORDER BY c.updated_at DESC";
    return db.queryForList(sql,workspace()).stream().map(row->{int version=number(row.get("source_version"));return summary(row,version);}).toList();
  }
  public Map<String,Object> get(String id){var row=raw(id);var out=summary(row,number(row.get("source_version")));out.put("specification",spec(row.get("specification")));out.put("versions",db.queryForList("SELECT version,source_version AS sourceVersion,comment,created_at AS createdAt FROM api_contract_versions WHERE contract_id=? ORDER BY version DESC",id));return out;}
  public Map<String,Object> save(String id,Draft input){return tx.execute(status->persist(id,input));}
  private Map<String,Object> persist(String id,Draft input){
    validate(input);String now=Ids.nowIso(),serialized=Jsons.write(input.specification());String title=String.valueOf(Jsons.map(input.specification().get("info")).get("title"));
    var official=officials.requireRecord(input.officialApiId());String group=official.getApiGroup()==null?"未分组":official.getApiGroup();
    if(id==null){
      id=Ids.nanoid();try{db.update("INSERT INTO api_contracts(id,workspace_id,official_api_id,title,api_group,source_version,specification,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",id,workspace(),input.officialApiId(),title,group,input.sourceVersion(),crypto.encrypt(serialized),now,now);}catch(DuplicateKeyException e){throw new ApiException(409,"该正式接口已有契约，请打开已有契约编辑");}
    }else{
      var row=raw(id);if(!Objects.equals(row.get("official_api_id"),input.officialApiId()))throw ApiException.badRequest("已有契约不能更换绑定接口，请新建契约");
      if(number(row.get("revision"))!=input.revision())throw new ApiException(409,"契约已被其他页面修改，请重新打开后编辑");
      if(number(row.get("source_version"))==input.sourceVersion()&&OpenApiContract.tree(spec(row.get("specification"))).equals(OpenApiContract.tree(input.specification())))return get(id);
      if(db.update("UPDATE api_contracts SET title=?,api_group=?,source_version=?,specification=?,revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND revision=?",title,group,input.sourceVersion(),crypto.encrypt(serialized),now,id,workspace(),input.revision())!=1)throw new ApiException(409,"契约已被其他页面修改，请重新打开后编辑");
    }return get(id);
  }
  public Map<String,Object> publish(String id,Publication input){
    return tx.execute(status->{
      var rows=db.queryForList("SELECT * FROM api_contracts WHERE id=? AND workspace_id=? FOR UPDATE",id,workspace());if(rows.isEmpty())throw ApiException.notFound("接口契约不存在");var row=rows.get(0);
      if(number(row.get("revision"))!=input.revision())throw new ApiException(409,"契约草稿已变化，请重新打开后发布");
      validate(new Draft(String.valueOf(row.get("official_api_id")),number(row.get("source_version")),spec(row.get("specification")),input.revision()));
      int current=number(row.get("published_version"));boolean same=false;
      if(current>0){var previous=versionRow(id,current);same=Objects.equals(previous.get("specification"),row.get("specification"))&&Objects.equals(previous.get("source_version"),row.get("source_version"));}
      if(!same){current++;String comment=Objects.toString(input.comment(),"").trim();if(comment.length()>1000)throw ApiException.badRequest("发布说明最多 1000 字符");db.update("INSERT INTO api_contract_versions(contract_id,version,source_version,title,api_group,specification,comment,created_at) VALUES(?,?,?,?,?,?,?,?)",id,current,row.get("source_version"),row.get("title"),row.get("api_group"),row.get("specification"),comment,Ids.nowIso());}
      db.update("UPDATE api_contracts SET published_version=?,visible=1,updated_at=? WHERE id=? AND workspace_id=?",current,Ids.nowIso(),id,workspace());
      return get(id);
    });
  }
  public Map<String,Object> unpublish(String id){raw(id);db.update("UPDATE api_contracts SET visible=0,updated_at=? WHERE id=? AND workspace_id=?",Ids.nowIso(),id,workspace());return get(id);}
  public void delete(String id){if(db.update("DELETE FROM api_contracts WHERE id=? AND workspace_id=?",id,workspace())==0)throw ApiException.notFound("接口契约不存在");}
  public Map<String,Object> version(String id,int version){raw(id);var row=versionRow(id,version);return Map.of("version",version,"sourceVersion",row.get("source_version"),"specification",spec(row.get("specification")),"comment",row.get("comment"),"createdAt",row.get("created_at"));}
  public Map<String,Object> compare(String id,int from,int to){var row=raw(id);int base=from==0?number(row.get("published_version")):from;Map<String,Object> a=base==0?Map.of():spec(versionRow(id,base).get("specification"));Map<String,Object> b=to==0?spec(row.get("specification")):spec(versionRow(id,to).get("specification"));var changes=OpenApiContract.diff(a,b);return Map.of("changes",changes.stream().limit(200).toList(),"total",changes.size(),"reviewCount",changes.stream().filter(c->Boolean.TRUE.equals(c.get("review"))).count(),"truncated",changes.size()>200);}
  public Map<String,Object> document(String id){var row=raw(id);if(number(row.get("visible"))!=1||number(row.get("published_version"))==0)throw ApiException.notFound("文档尚未发布或已下架");var published=versionRow(id,number(row.get("published_version")));var out=summary(row,number(published.get("source_version")));Map<String,Object> document=spec(published.get("specification"));out.put("title",Jsons.map(document.get("info")).get("title"));out.put("specification",document);out.put("group",published.get("api_group"));out.put("publishedAt",published.get("created_at"));return out;}
}
