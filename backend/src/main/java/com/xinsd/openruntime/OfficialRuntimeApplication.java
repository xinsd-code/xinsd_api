package com.xinsd.openruntime;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.mongo.MongoAutoConfiguration;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;

/**
 * 正式接口对外调用服务。只暴露 /open 和 /health，默认端口 8081。
 * 管理平台 {@code ApiForgeApplication} 不扫描本包，两边互不影响。
 * 鉴权沿用项目应用的永久 api-forge-key，调用日志写入管理平台正在使用的 Elasticsearch。
 *
 * <p>启动：先 {@code mvn -q -DskipTests compile dependency:build-classpath -DincludeScope=runtime -Dmdep.outputFile=target/cp.txt}，
 * 再 {@code java -cp "target/classes:$(cat target/cp.txt)" com.xinsd.openruntime.OfficialRuntimeApplication}。
 */
@SpringBootApplication(exclude = {MongoAutoConfiguration.class, RedisAutoConfiguration.class})
@ComponentScan(
    basePackages = {"com.xinsd.apiforge", "com.xinsd.openruntime"},
    excludeFilters = @ComponentScan.Filter(type = FilterType.CUSTOM, classes = RuntimeExclusionFilter.class)
)
@MapperScan("com.xinsd.apiforge.module")
public class OfficialRuntimeApplication {
  public static void main(String[] args) {
    SpringApplication application = new SpringApplication(OfficialRuntimeApplication.class);
    application.setAdditionalProfiles("runtime");
    application.run(args);
  }
}
