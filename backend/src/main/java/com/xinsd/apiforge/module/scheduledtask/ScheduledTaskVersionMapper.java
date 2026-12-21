package com.xinsd.apiforge.module.scheduledtask;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ScheduledTaskVersionMapper {

  @Select("SELECT id, task_id AS taskId, version, config, comment, created_at AS createdAt FROM scheduled_task_versions WHERE task_id = #{taskId} ORDER BY version DESC")
  List<ScheduledTaskVersionRecord> listByTask(String taskId);

  @Select("SELECT id, task_id AS taskId, version, config, comment, created_at AS createdAt FROM scheduled_task_versions WHERE task_id = #{taskId} ORDER BY version DESC LIMIT 1")
  ScheduledTaskVersionRecord findLatest(String taskId);

  @Select("SELECT id, task_id AS taskId, version, config, comment, created_at AS createdAt FROM scheduled_task_versions WHERE task_id = #{taskId} AND id = #{versionId}")
  ScheduledTaskVersionRecord findById(String taskId, Long versionId);

  @Insert("""
      INSERT INTO scheduled_task_versions (task_id, version, config, comment, created_at)
      VALUES (#{taskId}, #{version}, #{config}, #{comment}, #{createdAt})
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  void insert(ScheduledTaskVersionRecord record);

  @Delete("DELETE FROM scheduled_task_versions WHERE task_id = #{taskId}")
  void deleteByTask(String taskId);
}
