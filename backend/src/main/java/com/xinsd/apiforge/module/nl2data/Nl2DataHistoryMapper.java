package com.xinsd.apiforge.module.nl2data;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface Nl2DataHistoryMapper {
  @Select("""
      SELECT id, timestamp, question, title, `trigger`, `sql`, summary, datasource, engine,
        columns_json AS columnsJson, rows_json AS rowsJson, prompt, is_reference AS isReference,
        created_at AS createdAt, updated_at AS updatedAt
      FROM nl2data_session_history WHERE workspace_id = #{workspace} ORDER BY timestamp DESC, created_at DESC LIMIT #{limit}
      """)
  List<Nl2DataHistoryRecord> findRecent(@Param("workspace") String workspace, @Param("limit") int limit);

  @Insert("""
      INSERT INTO nl2data_session_history (workspace_id, id, timestamp, question, title, `trigger`, `sql`, summary, datasource, engine, columns_json, rows_json, prompt, created_at, updated_at)
      VALUES (#{workspace}, #{record.id}, #{record.timestamp}, #{record.question}, #{record.title}, #{record.trigger}, #{record.sql}, #{record.summary}, #{record.datasource}, #{record.engine}, #{record.columnsJson}, #{record.rowsJson}, #{record.prompt}, #{record.createdAt}, #{record.updatedAt})
      """)
  void insert(@Param("workspace") String workspace, @Param("record") Nl2DataHistoryRecord record);

  @Delete("DELETE FROM nl2data_session_history WHERE workspace_id=#{workspace} AND id=#{id}")
  int delete(@Param("workspace") String workspace, @Param("id") String id);

  /** 参考 SQL 检索源：仅同数据源且被用户标记为参考的历史记录 */
  @Select("""
      SELECT id, timestamp, question, title, `trigger`, `sql`, summary, datasource, engine,
        columns_json AS columnsJson, rows_json AS rowsJson, prompt, is_reference AS isReference,
        created_at AS createdAt, updated_at AS updatedAt
      FROM nl2data_session_history
      WHERE workspace_id=#{workspace} AND is_reference = 1 AND datasource = #{datasource}
      ORDER BY updated_at DESC LIMIT #{limit}
      """)
  List<Nl2DataHistoryRecord> findReferences(@Param("workspace") String workspace, @Param("datasource") String datasource, @Param("limit") int limit);

  @Update("UPDATE nl2data_session_history SET is_reference=#{isReference}, updated_at=#{updatedAt} WHERE workspace_id=#{workspace} AND id=#{id}")
  int updateReference(@Param("workspace") String workspace, @Param("id") String id, @Param("isReference") boolean isReference, @Param("updatedAt") String updatedAt);
}
