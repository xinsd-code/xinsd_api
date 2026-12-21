package com.xinsd.apiforge.module.dependency;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dependency")
public class DependencyController {
  private final DependencyService dependencyService;

  public DependencyController(DependencyService dependencyService) {
    this.dependencyService = dependencyService;
  }

  /** 接口的引用关系：被谁引用（编排/定时任务/正式接口）+ 引用了谁（接口/实例） */
  @GetMapping("/{type}/{id}")
  public DependencyService.DependencyReport report(@PathVariable String type, @PathVariable String id) {
    return dependencyService.report(type, id);
  }
}
