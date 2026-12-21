package com.xinsd.openruntime;

import org.springframework.core.type.ClassMetadata;
import org.springframework.core.type.classreading.MetadataReader;
import org.springframework.core.type.classreading.MetadataReaderFactory;
import org.springframework.core.type.filter.TypeFilter;

import java.util.Set;

/** 调用服务复用正式接口的执行与鉴权代码，但不加载管理平台的接口和启动任务。 */
public class RuntimeExclusionFilter implements TypeFilter {
  private static final Set<String> EXCLUDED = Set.of(
      "com.xinsd.apiforge.ApiForgeApplication",
      "com.xinsd.apiforge.security.SessionFilter",
      "com.xinsd.apiforge.module.auth.SessionService",
      "com.xinsd.apiforge.module.databaseinstance.PlatformInstanceSeeder"
  );

  @Override
  public boolean match(MetadataReader metadataReader, MetadataReaderFactory metadataReaderFactory) {
    ClassMetadata metadata = metadataReader.getClassMetadata();
    String name = metadata.getClassName();
    if (EXCLUDED.contains(name)) {
      return true;
    }
    if (name.startsWith("com.xinsd.openruntime.")) {
      return false;
    }
    return metadataReader.getAnnotationMetadata().hasAnnotation("org.springframework.web.bind.annotation.RestController");
  }
}
