package com.xinsd.apiforge.module.queryasset;

import com.xinsd.apiforge.module.databaseinstance.*;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.security.CryptoService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class QueryAssetValidationTest {
  private final DatabaseInstanceService databases=mock(DatabaseInstanceService.class);
  private final QueryAssetService service=new QueryAssetService(mock(JdbcTemplate.class),mock(DbApiService.class),databases,mock(CryptoService.class),mock(PlatformTransactionManager.class));
  private QueryAsset asset(String sql,List<Map<String,Object>> params){DatabaseInstanceRecord d=new DatabaseInstanceRecord();d.setType("mysql");when(databases.requireAccess("db")).thenReturn(d);return new QueryAsset("query","name",null,null,"db",sql,params,null,null);}
  @Test void writesAreRejectedBeforeAnyExecution(){assertThrows(RuntimeException.class,()->service.validate(asset("DELETE FROM users",List.of())));}
  @Test void parameterDefinitionsMustMatchSql(){assertThrows(RuntimeException.class,()->service.validate(asset("SELECT {{id}}",List.of())));assertDoesNotThrow(()->service.validate(asset("SELECT {{id}}",List.of(Map.of("key","id","type","integer")))));}
  @Test void duplicateParametersAreRejected(){var p=Map.<String,Object>of("key","id","type","integer");assertThrows(RuntimeException.class,()->service.validate(asset("SELECT {{id}}",List.of(p,p))));}
  @Test void draftOptionalCollectionsAreNormalized(){var a=asset("SELECT 1",null);assertNotNull(a.examples());assertNotNull(a.customParams());assertDoesNotThrow(()->service.validate(a));}
  @Test void metricsRequireAnExplicitBusinessDefinition(){var a=asset("SELECT 1 AS total",List.of());var invalid=new QueryAsset("metric",a.name(),"","","db",a.sqlTemplate(),List.of(),new QueryAsset.Metric("total","个","",List.of(),""),List.of());assertThrows(RuntimeException.class,()->service.validate(invalid));}
}
