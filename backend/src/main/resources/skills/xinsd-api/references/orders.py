"""Create and test five resources in an authorized orders test workspace."""
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from agent import call


def main():
    prefix = os.environ["ORDER_RUN_ID"]
    customer = int(os.environ.get("ORDER_CUSTOMER_ID", "7"))
    params = {"customer_id": customer}

    def save(kind, config):
        return call("POST", kind, config, prefix + "-" + kind)

    def trial(kind, **request):
        return call("POST", kind + "/trial", request)["result"]

    source = save("datasources", {"name": prefix, "type": "mysql", "connectionUri": {"$env": "ORDER_DB_URI"},
                                  "username": {"$env": "ORDER_DB_USER"}, "password": {"$env": "ORDER_DB_PASSWORD"}})
    schema = call("GET", "datasources/" + source["id"] + "/schema")
    assert any(table["name"] == "orders" for table in schema["collections"]), "需要 orders 表"
    query = {"name": prefix + "-orders", "path": "/" + prefix + "-orders", "method": "GET",
             "databaseInstanceId": source["id"], "sqlTemplate": "SELECT order_id, customer_id FROM orders WHERE customer_id={{customer_id}}",
             "customParams": [{"key": "customer_id", "type": "integer", "required": True}],
             "paramBindings": [{"variableKey": "customer_id", "customParamKey": "customer_id"}]}
    rows = trial("db-apis", config=query, runParams=params)["rows"]
    assert rows, "样例客户需要至少一张订单"
    db_api = save("db-apis", query)
    route = "/" + prefix + "-tiers"
    levels = [{"customer_id": customer, "tier": "gold"}]
    mock = save("mocks", {"name": prefix + "-tiers", "path": route, "method": "GET",
                          "responseStatus": 200, "responseBody": json.dumps(levels)})
    sample = trial("mocks", id=mock["id"], method="GET", path=route)
    assert sample["status"] == 200
    client = save("clients", {"name": prefix + "-client", "mockId": mock["id"]})
    nodes = [
        {"id": "tiers", "type": "fetch", "config": {"sourceType": "api-client", "targetId": client["id"],
                                                      "outputKey": "tiers", "mergeToData": False}},
        {"id": "match", "type": "join", "config": {"left": "data", "right": "$source.tiers", "leftKey": "customer_id",
                                                     "rightKey": "customer_id", "as": "customer"}},
        {"id": "result", "type": "output", "config": {"mode": "replace", "fields": {"order_id": "order_id", "tier": "customer.tier"}}},
    ]
    chain = ["__input__", "tiers", "match", "result", "__output__"]
    edges = [{"id": a+"-"+b, "source": a, "target": b} for a, b in zip(chain, chain[1:])]
    forward = {"name": prefix + "-result", "method": "GET", "path": "/" + prefix + "-result",
               "targetType": "db-api", "targetId": db_api["id"], "customParams": query["customParams"],
               "orchestration": {"nodes": nodes, "edges": edges}}
    preview = trial("forwards", config=forward, runParams=params)
    assert preview["status"] == 200 and preview["data"] == [{"order_id": r["order_id"], "tier": "gold"} for r in rows], preview
    result = save("forwards", forward)
    print(json.dumps({"datasource": source, "dbApi": db_api, "mock": mock, "client": client,
                      "forward": result, "preview": preview}, ensure_ascii=False))


if __name__ == "__main__":
    main()
