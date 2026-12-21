package com.xinsd.apiforge.module.contract;

import com.fasterxml.jackson.databind.JsonNode;
import com.xinsd.apiforge.common.*;
import java.util.*;
import java.util.regex.*;

/** 本地、单操作的 OpenAPI 3.0 文档；只做结构检查，不改写接口运行行为。 */
public final class OpenApiContract {
  private OpenApiContract() {}
  public static final Set<String> METHODS=Set.of("get","post","put","patch","delete","head","options","trace");
  public static String path(String runtimePath) {
    String path=runtimePath.replaceAll(":([A-Za-z_][A-Za-z0-9_]*)", "{$1}");
    if(!path.startsWith("/open/")||path.contains("*")||path.contains("?")||path.contains("#")||path.contains("..")||path.contains("\\"))throw ApiException.badRequest("契约需要明确的 /open 路径；暂不支持通配符路由");
    return path;
  }
  public static JsonNode tree(Map<String,Object> spec){return Jsons.MAPPER.valueToTree(spec);}
  private static void require(boolean condition,String message){if(!condition)throw ApiException.badRequest(message);}
  public static void validate(Map<String,Object> spec,String expectedPath,String method) {
    require(spec!=null,"请填写 OpenAPI JSON 文档");
    require(Jsons.write(spec).length()<=200_000,"契约文档不能超过 200000 字符");
    JsonNode root=tree(spec);
    require(root.path("openapi").asText().matches("3\\.0\\.\\d+"),"当前支持 OpenAPI 3.0 JSON 文档");
    require(root.path("info").isObject()&&root.at("/info/title").isTextual()&&root.at("/info/version").isTextual()&&!root.at("/info/title").asText().isBlank()&&root.at("/info/title").asText().length()<=255&&!root.at("/info/version").asText().isBlank(),"请填写 info.title（最多255字符）和 info.version");
    JsonNode paths=root.path("paths");String key=method.toLowerCase(Locale.ROOT);
    require(METHODS.contains(key),"契约需要明确的 HTTP 方法，不能使用通配方法");
    require(paths.isObject()&&paths.size()==1&&paths.has(expectedPath),"文档必须且只能描述绑定接口路径："+expectedPath);
    JsonNode item=paths.path(expectedPath);int operations=0;
    for(String name:METHODS)if(item.has(name))operations++;
    require(operations==1&&item.path(key).isObject(),"文档操作方法须与正式接口一致："+method);
    require(!item.has("$ref")&&!item.has("servers")&&!item.has("parameters"),"请将参数直接放在操作的 parameters 中，不使用路径级引用、服务器或参数");
    JsonNode operation=item.path(key);
    for(String field:List.of("summary","description"))require(!operation.has(field)||operation.get(field).isTextual(),"操作的 "+field+" 须为文本");
    require(!operation.has("servers")&&!operation.has("callbacks"),"当前契约不支持操作级 servers 或 callbacks");
    require(root.path("servers").isArray()&&root.path("servers").size()==1&&"/".equals(root.at("/servers/0/url").asText()),"servers 须为 [{\"url\":\"/\"}]，门户只调试本站接口");
    require("apiKey".equals(root.at("/components/securitySchemes/ApiForgeKey/type").asText())&&"header".equals(root.at("/components/securitySchemes/ApiForgeKey/in").asText())&&"api-forge-key".equals(root.at("/components/securitySchemes/ApiForgeKey/name").asText()),"请保留 ApiForgeKey 项目密钥安全定义");
    JsonNode security=operation.has("security")?operation.path("security"):root.path("security");
    require(security.isArray()&&security.size()==1&&security.get(0).isObject()&&security.get(0).size()==1&&security.get(0).path("ApiForgeKey").isArray()&&security.get(0).path("ApiForgeKey").isEmpty(),"正式接口须声明 ApiForgeKey 鉴权");
    Set<String> names=new HashSet<>(), pathNames=new HashSet<>();
    JsonNode parameters=operation.path("parameters");
    require(parameters.isMissingNode()||parameters.isArray(),"parameters 须为数组");
    for(JsonNode p:parameters) {
      require(p.isObject()&&!p.has("$ref"),"参数须直接定义，不使用参数引用");
      String name=p.path("name").asText(), in=p.path("in").asText();
      require(!name.isBlank()&&Set.of("path","query","header").contains(in),"参数须填写名称，位置支持 path/query/header");
      require(!name.contains("\r")&&!name.contains("\n")&&names.add(in+":"+("header".equals(in)?name.toLowerCase(Locale.ROOT):name)),"参数名不能重复或包含换行");
      require(!"header".equals(in)||!Set.of("api-forge-key","cookie","host","x-api-forge-internal").contains(name.toLowerCase(Locale.ROOT)),"鉴权密钥不能作为普通参数，且不允许内部请求头");
      require(p.path("schema").isObject(),"每个参数须填写 schema");
      require(p.path("name").isTextual()&&(!p.has("description")||p.get("description").isTextual()),"参数名称和说明须为文本");
      require(!p.has("required")||p.get("required").isBoolean(),"required 须为布尔值");
      require(!"header".equals(in)||name.matches("[!#$%&'*+.^_`|~A-Za-z0-9-]+"),"请求头名称不合法");
      if("path".equals(in)){require(p.path("required").asBoolean(),"路径参数必须 required=true");pathNames.add(name);}
    }
    Set<String> slots=new HashSet<>();Matcher matcher=Pattern.compile("\\{([^{}]+)}").matcher(expectedPath);while(matcher.find())slots.add(matcher.group(1));
    require(slots.equals(pathNames),"路径占位符与 path 参数必须一一对应");
    JsonNode responses=operation.path("responses");require(responses.isObject()&&!responses.isEmpty(),"至少定义一个 responses 状态码");
    responses.fields().forEachRemaining(e->{require(e.getKey().matches("[1-5][0-9X]{2}|default"),"响应状态码不合法");require(e.getValue().path("description").isTextual(),"每个响应须填写 description");});
    if(operation.has("requestBody")){require(!operation.at("/requestBody").has("required")||operation.at("/requestBody/required").isBoolean(),"请求体 required 须为布尔值");require(!Set.of("get","head","trace").contains(key),"GET/HEAD/TRACE 不定义请求体");require(operation.at("/requestBody/content").isObject()&&!operation.at("/requestBody/content").isEmpty(),"requestBody 需要 content");}
    checkReferences(root,root,0);
  }
  private static void checkReferences(JsonNode node,JsonNode root,int depth) {
    require(depth<=64,"文档嵌套过深");
    if(node.isObject()&&node.has("$ref")){
      String ref=node.path("$ref").asText();require(ref.startsWith("#/components/"),"只支持本地 #/components/ 引用，不读取外部地址");
      try {require(!root.at(ref.substring(1)).isMissingNode(),"引用不存在："+ref);}catch(IllegalArgumentException e){throw ApiException.badRequest("引用路径不合法");}
    }
    for(JsonNode child:node)checkReferences(child,root,depth+1);
  }
  /** 契约草稿只取路径/方法/参数元数据与结构，不复制来源取值：请求头的值、参数默认值、请求体/响应体示例都可能含上游凭据或私有数据。 */
  public static Map<String,Object> generate(Map<String,Object> detail) {
    String route=path(String.valueOf(detail.get("externalPath"))),method=String.valueOf(detail.get("method")).toLowerCase(Locale.ROOT);
    require(METHODS.contains(method),"请先将正式接口设置为明确的 HTTP 方法");
    Map<String,Object> config=Jsons.map(detail.get("sourceConfig"));List<Map<String,Object>> params=new ArrayList<>();Set<String> added=new HashSet<>();
    Matcher slots=Pattern.compile("\\{([^{}]+)}").matcher(route);while(slots.find()){String name=slots.group(1);added.add("path:"+name);params.add(parameter(name,"path","string",true,""));}
    String type=String.valueOf(detail.get("sourceType"));
    String field=Set.of("db-api","forward").contains(type)?"customParams":"requestParams";
    for(Object raw:Values.list(config.get(field))) {
      Map<String,Object> p=Jsons.map(raw);String name=Values.trim(p.get("key"),"");if(name.isBlank()||added.contains("path:"+name)||!added.add("query:"+name))continue;
      String t=Values.str(p.get("type"),"string");require(Set.of("string","integer","number","boolean").contains(t),"来源参数类型暂不支持自动生成，请导入 OpenAPI 文档："+t);
      Map<String,Object> param=new LinkedHashMap<>(parameter(name,"query",t,Values.bool(p.get("required"),"db-api".equals(type)&&p.get("defaultValue")==null),Values.str(p.get("description"),"")));
      params.add(param);
    }
    Set<String> reserved=Set.of("api-forge-key","cookie","host","x-api-forge-internal");
    for(Object raw:Values.list(config.get("requestHeaders"))) {
      Map<String,Object> h=Jsons.map(raw);String name=Values.trim(h.get("key"),"");
      if(name.isBlank()||reserved.contains(name.toLowerCase(Locale.ROOT))||!name.matches("[!#$%&'*+.^_`|~A-Za-z0-9-]+")||!added.add("header:"+name.toLowerCase(Locale.ROOT)))continue;
      Map<String,Object> param=new LinkedHashMap<>(parameter(name,"header","string",false,""));
      params.add(param);
    }
    Map<String,Object> operation=new LinkedHashMap<>();operation.put("summary",detail.get("name"));operation.put("description",Values.str(detail.get("description"),""));operation.put("tags",List.of(Values.str(detail.get("apiGroup"),"未分组")));operation.put("parameters",params);
    boolean stream=Values.bool(config.get("isStream"),false);String media=stream?"text/event-stream":"application/json";
    int status="mock".equals(type)&&config.containsKey("responseStatus")?Integer.parseInt(String.valueOf(config.get("responseStatus"))):200;
    require(status>=100&&status<=599,"来源响应状态码不合法");
    Map<String,Object> responses=new LinkedHashMap<>();
    if(Set.of(204,304).contains(status))responses.put(String.valueOf(status),Map.of("description","无响应体"));
    else {
      Map<String,Object> responseMedia=new LinkedHashMap<>();Object bodySchema=Map.of();Object responseBody=parseJson(config.get("responseBody"));
      if(!stream&&responseBody instanceof Map)bodySchema=schemaFromValue(responseBody,0);
      responseMedia.put("schema",bodySchema);
      responses.put(String.valueOf(status),Map.of("description","接口响应；按来源接口的响应体自动生成","content",Map.of(media,responseMedia)));
    }
    responses.putIfAbsent("401",Map.of("description","项目密钥无效或无权访问"));responses.putIfAbsent("429",Map.of("description","超过项目或接口配额"));operation.put("responses",responses);
    if(!Set.of("get","head","trace").contains(method)) {
      Map<String,Object> bodyMedia=new LinkedHashMap<>();Object requestBody=parseJson(config.get("requestBody"));
      if(requestBody instanceof Map)bodyMedia.put("schema",schemaFromValue(requestBody,0));
      operation.put("requestBody",Map.of("required",true,"description","JSON 请求体；按来源接口的请求体自动生成","content",Map.of("application/json",bodyMedia)));
    }
    Map<String,Object> result=new LinkedHashMap<>();result.put("openapi","3.0.3");result.put("info",Map.of("title",detail.get("name"),"version","1.0.0"));result.put("servers",List.of(Map.of("url","/")));result.put("security",List.of(Map.of("ApiForgeKey",List.of())));result.put("components",Map.of("securitySchemes",Map.of("ApiForgeKey",Map.of("type","apiKey","in","header","name","api-forge-key"))));result.put("paths",Map.of(route,Map.of(method,operation)));validate(result,route,method);return result;
  }
  private static Object parseJson(Object value){if(!(value instanceof String text)||text.isBlank())return null;try{return Jsons.read(text,new com.fasterxml.jackson.core.type.TypeReference<Object>(){});}catch(Exception e){return null;}}
  /** 把来源接口的示例值推导为 OpenAPI schema：只留结构（标量按值定类型，对象递归 properties 且 required 全收，数组按首元素推 items），不带 example；超过 8 层按空对象截断 */
  private static Map<String,Object> schemaFromValue(Object value,int depth){
    if(depth>8)return new LinkedHashMap<>(Map.of("type","object"));
    if(value instanceof Map<?,?> map){
      List<String> names=new ArrayList<>();Map<String,Object> properties=new LinkedHashMap<>();
      for(Map.Entry<?,?> entry:map.entrySet()){String name=String.valueOf(entry.getKey());names.add(name);properties.put(name,schemaFromValue(entry.getValue(),depth+1));}
      Map<String,Object> out=new LinkedHashMap<>();out.put("type","object");if(!properties.isEmpty())out.put("properties",properties);if(!names.isEmpty())out.put("required",names);return out;
    }
    if(value instanceof List<?> list){
      Map<String,Object> out=new LinkedHashMap<>();out.put("type","array");
      if(!list.isEmpty())out.put("items",schemaFromValue(list.get(0),depth+1));
      return out;
    }
    if(value instanceof Boolean)return new LinkedHashMap<>(Map.of("type","boolean"));
    if(value instanceof Number n)return new LinkedHashMap<>(Map.of("type",n instanceof Long||n instanceof Integer?"integer":"number"));
    return new LinkedHashMap<>(Map.of("type","string"));
  }
  private static Map<String,Object> parameter(String name,String in,String type,boolean required,String description){return Map.of("name",name,"in",in,"required",required,"description",description,"schema",Map.of("type",type));}
  public static List<Map<String,Object>> diff(Map<String,Object> before,Map<String,Object> after) {
    List<Map<String,Object>> changes=new ArrayList<>();compare(before==null?Jsons.MAPPER.createObjectNode():tree(before),tree(after),"",changes);return changes;
  }
  private static void compare(JsonNode a,JsonNode b,String path,List<Map<String,Object>> out) {
    if(a.equals(b))return;
    if(a.isObject()&&b.isObject()){
      Set<String> keys=new TreeSet<>();a.fieldNames().forEachRemaining(keys::add);b.fieldNames().forEachRemaining(keys::add);
      for(String key:keys)compare(a.path(key),b.path(key),path+"/"+key.replace("~","~0").replace("/","~1"),out);return;
    }
    Map<String,Object> row=new LinkedHashMap<>();row.put("path",path);row.put("kind",a.isMissingNode()?"added":b.isMissingNode()?"removed":"changed");
    row.put("before",a.isMissingNode()?null:a);row.put("after",b.isMissingNode()?null:b);
    boolean schemaPath=path.contains("/schema")||path.contains("/properties/")||path.contains("/items");
    row.put("review",!path.startsWith("/info")&&(schemaPath||!path.matches(".*/(description|summary|example|examples|tags)(/.*)?")));out.add(row);
  }
}
