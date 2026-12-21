package com.xinsd.apiforge.module.testing;

import com.xinsd.apiforge.common.*;
import com.xinsd.apiforge.integration.*;
import com.xinsd.apiforge.module.mock.MockService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.official.OfficialApiService;
import com.xinsd.apiforge.module.project.ProjectAppService;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.security.InternalCallToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Component
public class TestTargetExecutor {
  private final MockService mocks;
  private final DbApiService databases;
  private final ForwardService forwards;
  private final ApiClientService clients;
  private final OfficialApiService officials;
  private final ProjectAppService projects;
  private final GroupService groups;
  private final OutboundHttpClient outbound;
  private final InternalCallToken internal;
  private final String base;
  private final java.net.http.HttpClient client = java.net.http.HttpClient.newBuilder()
      .connectTimeout(java.time.Duration.ofSeconds(5))
      .followRedirects(java.net.http.HttpClient.Redirect.NEVER).build();
  public TestTargetExecutor(MockService mocks, DbApiService databases, ForwardService forwards,
      ApiClientService clients, OfficialApiService officials, ProjectAppService projects, GroupService groups,
      OutboundHttpClient outbound, InternalCallToken internal, @Value("${app.public-base-url}") String base) {
    this.mocks=mocks; this.databases=databases; this.forwards=forwards; this.clients=clients;
    this.officials=officials; this.projects=projects; this.groups=groups; this.outbound=outbound; this.internal=internal;
    this.base=base.replaceAll("/+$", "");
  }
  public record Target(String method, String path, Map<String,String> headers, String body, boolean external) {}
  public record Response(int status, long durationMs, Object body) {}

  public Target resolve(TestDefinition test) {
    String method, path; String body=test.body();
    Map<String,String> headers=new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    Map<String,Object> params=test.params()==null?Map.of():test.params();
    switch (test.targetType()) {
      case "mock" -> { var r=mocks.getRecord(test.targetId()); if(r==null)throw ApiException.notFound("Mock 接口不存在"); method=r.getMethod(); path="/mock"+r.getPath(); }
      case "db-api" -> { var r=databases.require(test.targetId()); method=r.getMethod(); path="/db-api"+DbApiService.normalizeRoutePath(r.getPath()); }
      case "forward" -> { var r=forwards.require(test.targetId()); method=r.getMethod(); path="/api-forward"+r.getPath(); }
      case "official" -> {
        var r=officials.requireRecord(test.targetId()); method=r.getMethod(); path=officials.externalPath(r);
        var project=projects.get(test.projectId());
        boolean bound=((List<?>)project.get("apis")).stream().anyMatch(a -> test.targetId().equals(((Map<?,?>)a).get("officialApiId")));
        if(!bound) throw ApiException.badRequest("请选择已绑定该正式接口的项目");
      }
      case "api-client" -> {
        var r=clients.resolveRecord(test.targetId(),null);
        List<Map<String,Object>> vars=new ArrayList<>();
        for(Object v:groups.getVariables(r.getApiGroup()==null||r.getApiGroup().isBlank()?"未分组":r.getApiGroup()))vars.add(Jsons.map(v));
        method=r.getMethod(); path=VariableResolver.resolve(r.getUrl(),vars);
        Map<String,Object> merged=new LinkedHashMap<>();
        for(Object p:JsonColumns.list(r.getRequestParams())){var pair=Jsons.map(p); if(!Values.blank(pair.get("key")))merged.put(String.valueOf(pair.get("key")),VariableResolver.resolve(Values.str(pair.get("value"),""),vars));}
        merged.putAll(params); params=merged;
        for(Object h:JsonColumns.list(r.getRequestHeaders())){var pair=Jsons.map(h); if(!Values.blank(pair.get("key")))headers.put(String.valueOf(pair.get("key")),VariableResolver.resolve(Values.str(pair.get("value"),""),vars));}
        if(body==null||body.isBlank())body=VariableResolver.resolve(r.getRequestBody(),vars);
      }
      default -> throw ApiException.badRequest("不支持的测试目标类型");
    }
    if(test.headers()!=null)headers.putAll(test.headers());
    // 调用凭据始终由目标配置决定，测试参数不能伪造内部调用身份。
    boolean external="api-client".equals(test.targetType());
    headers.keySet().removeIf(k->k.equalsIgnoreCase(InternalCallToken.HEADER)||(!external&&k.equalsIgnoreCase("api-forge-key")));
    if("official".equals(test.targetType()))headers.put("api-forge-key",projects.tokenOf(test.projectId()));
    else if(!external)headers.put(InternalCallToken.HEADER,internal.value());
    for(var entry:params.entrySet()) {
      String value=entry.getValue() instanceof String?String.valueOf(entry.getValue()):Jsons.write(entry.getValue());
      String marker=":"+entry.getKey();
      var pathParameter = java.util.regex.Pattern.compile("/" + java.util.regex.Pattern.quote(marker) + "(?=/|\\?|$)").matcher(path);
      if (!external && pathParameter.find()) {
        path = pathParameter.replaceAll(java.util.regex.Matcher.quoteReplacement("/" + encode(value)));
      } else if (external && path.contains("{{" + entry.getKey() + "}}")) {
        path = path.replace("{{" + entry.getKey() + "}}", encode(value));
      } else {
        path += (path.contains("?") ? "&" : "?") + encode(entry.getKey()) + "=" + encode(value);
      }
      if(body!=null) body=body.replace("{{"+entry.getKey()+"}}",value);
    }
    if(!external && (path.contains("..")||path.contains("\\")||path.contains("#")))throw ApiException.badRequest("接口路径包含非法片段");
    if(body!=null&&!body.isBlank()&&headers.keySet().stream().noneMatch(k->k.equalsIgnoreCase("content-type")))headers.put("Content-Type","application/json");
    return new Target(method, external?path:base+path,headers,body,external);
  }
  private static String encode(String value){return URLEncoder.encode(value,StandardCharsets.UTF_8).replace("+","%20");}

  public Response execute(TestDefinition test) throws Exception {
    Target target=resolve(test); long started=System.nanoTime(); int status; String text;
    if(target.external()) {
      var response=outbound.send(target.method(),target.path(),target.headers(),target.body());
      status=response.statusCode(); text=new String(response.body(),StandardCharsets.UTF_8);
    } else {
      var builder=java.net.http.HttpRequest.newBuilder(URI.create(target.path())).timeout(java.time.Duration.ofSeconds(30));
      target.headers().forEach(builder::header);
      var publisher=target.body()!=null&&!Set.of("GET","HEAD").contains(target.method())
          ?java.net.http.HttpRequest.BodyPublishers.ofString(target.body()):java.net.http.HttpRequest.BodyPublishers.noBody();
      var future=client.sendAsync(builder.method(target.method(),publisher).build(),info->new LimitedBody());
      try {
        var response=future.get(30,java.util.concurrent.TimeUnit.SECONDS);
        status=response.statusCode();text=new String(response.body(),StandardCharsets.UTF_8);
      } catch(Exception e) {future.cancel(true);throw e;}

    }
    for(var header:target.headers().entrySet()) {
      if(Set.of("authorization","cookie","api-forge-key",InternalCallToken.HEADER.toLowerCase(Locale.ROOT)).contains(header.getKey().toLowerCase(Locale.ROOT)) && !header.getValue().isBlank()) text=text.replace(header.getValue(),"[已隐藏凭据]");
    }
    return new Response(status,(System.nanoTime()-started)/1_000_000,Jsons.parse(text));
  }
  private static final class LimitedBody implements java.net.http.HttpResponse.BodySubscriber<byte[]> {
    private final java.net.http.HttpResponse.BodySubscriber<byte[]> delegate=java.net.http.HttpResponse.BodySubscribers.ofByteArray();
    private java.util.concurrent.Flow.Subscription subscription;
    private long size;
    public java.util.concurrent.CompletionStage<byte[]> getBody(){return delegate.getBody();}
    public void onSubscribe(java.util.concurrent.Flow.Subscription value){subscription=value;delegate.onSubscribe(value);}
    public void onNext(List<java.nio.ByteBuffer> buffers){
      for(var buffer:buffers)size+=buffer.remaining();
      if(size>2_097_152){subscription.cancel();delegate.onError(ApiException.badRequest("测试响应超过 2MB"));}
      else delegate.onNext(buffers);
    }
    public void onError(Throwable error){delegate.onError(error);}
    public void onComplete(){delegate.onComplete();}
  }

}
