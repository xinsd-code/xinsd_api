package com.xinsd.apiforge.module.scheduledtask;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class SyncPolicyTest {
  private SyncPolicy policy(String path,String type){return new SyncPolicy(true,"page","size",2,1,10,path,true,"since","id",type,0,"from","to");}
  @Test void defaultsAreValid(){assertDoesNotThrow(()->SyncPolicy.defaults().validate());}
  @Test void missingArrayPathFailsRatherThanLookingLikeAnEmptyPage(){assertThrows(RuntimeException.class,()->policy("data.items","number").rows(Map.of("data",Map.of()),false));}
  @Test void listPathsAndDbRowsResolvePrecisely(){assertEquals(2,policy("data.items","number").rows(Map.of("data",Map.of("items",List.of(1,2))),false).size());assertEquals(1,policy("","number").rows(Map.of("rows",List.of(1)),true).size());}
  @Test void objectIsNotAcceptedAsOnePaginationRecord(){assertThrows(RuntimeException.class,()->policy("data","number").rows(Map.of("data",Map.of("id",1)),false));}
  @Test void numericCursorsCompareNumerically(){assertTrue(policy("","number").compare("10",2)>0);assertThrows(RuntimeException.class,()->policy("","number").compare("bad",0));}
  @Test void timeCursorsRequireTimeZones(){assertTrue(policy("","time").compare("2026-11-01T01:00:00Z","2026-11-01T08:00:00+08:00")>0);assertThrows(RuntimeException.class,()->policy("","time").compare("2026-11-01",0));}
  @Test void controlsCannotCollide(){assertThrows(RuntimeException.class,()->new SyncPolicy(true,"page","page",2,1,10,"data",false,"since","id","number",0,"from","to").validate());}
  @Test void pagesAndInitialCursorAreBounded(){assertThrows(RuntimeException.class,()->new SyncPolicy(true,"p","s",501,1,10,"data",false,"since","id","number",0,"from","to").validate());assertThrows(RuntimeException.class,()->new SyncPolicy(false,"p","s",2,1,10,"data",true,"since","id","number",null,"from","to").validate());}
}
