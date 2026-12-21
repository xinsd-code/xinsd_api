package com.xinsd.apiforge.module.scheduledtask;

import com.xxl.job.core.handler.annotation.XxlJob;
import org.springframework.context.ApplicationContext;
import org.springframework.stereotype.Component;

import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

@Component
public class XxlJobHandlerCatalog {
  private final ApplicationContext applicationContext;

  public XxlJobHandlerCatalog(ApplicationContext applicationContext) {
    this.applicationContext = applicationContext;
  }

  public List<String> names() {
    Set<String> names = new TreeSet<>();
    for (String beanName : applicationContext.getBeanDefinitionNames()) {
      Class<?> type;
      try {
        type = applicationContext.getType(beanName);
      } catch (RuntimeException exception) {
        continue;
      }
      while (type != null && type != Object.class) {
        for (Method method : type.getDeclaredMethods()) {
          XxlJob annotation = method.getAnnotation(XxlJob.class);
          if (annotation != null && !annotation.value().isBlank()) {
            names.add(annotation.value().trim());
          }
        }
        type = type.getSuperclass();
      }
    }
    if (names.isEmpty()) {
      names.add("scheduledApiTask");
    }
    return new ArrayList<>(names);
  }

  public boolean contains(String name) {
    return name != null && names().contains(name.trim());
  }
}
