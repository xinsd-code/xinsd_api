package com.xinsd.apiforge;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration;
import org.springframework.boot.autoconfigure.mongo.MongoAutoConfiguration;

@SpringBootApplication(exclude = {MongoAutoConfiguration.class, RedisAutoConfiguration.class})
@MapperScan("com.xinsd.apiforge.module")
public class ApiForgeApplication {
  public static void main(String[] args) {
    SpringApplication.run(ApiForgeApplication.class, args);
  }
}
