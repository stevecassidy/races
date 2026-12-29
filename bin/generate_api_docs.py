#!/usr/bin/env python
"""Generate the Postman collection for the v1 API from the OpenAPI schema.

Run from the repo root:

    .venv/bin/python bin/generate_api_docs.py

Writes ``docs/cabici-api-v1.postman_collection.json`` from the drf-spectacular
schema, so the collection always matches the served contract. Import it into
Postman or Insomnia; set the ``baseUrl`` and ``accessToken`` variables.
"""

import json
import os
import sys

if __name__ == "__main__":
    sys.path.append(os.path.dirname(os.path.dirname(__file__)))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "races.settings.development")

    import django

    django.setup()

    from drf_spectacular.generators import SchemaGenerator

    schema = SchemaGenerator(urlconf="races.apps.cabici.api.urls").get_schema(request=None, public=True)

    METHOD_ORDER = ["get", "post", "put", "patch", "delete"]

    def example_for(op):
        """A raw JSON example body from the operation's requestBody, if any."""

        body = op.get("requestBody", {})
        for content in body.get("content", {}).values():
            example = content.get("example") or content.get("examples", {})
            if isinstance(example, dict) and example:
                example = next(iter(example.values()))
            if example:
                return json.dumps(example, indent=2)
        return None

    def url_for(path, method):
        # OpenAPI {param} -> Postman :param
        return "{{baseUrl}}" + path.replace("{", ":").replace("}", "")

    items = []
    for path in sorted(schema["paths"]):
        operations = schema["paths"][path]
        folder = {"name": path, "item": []}
        for method in METHOD_ORDER:
            op = operations.get(method)
            if not op:
                continue
            request = {
                "method": method.upper(),
                "header": [{"key": "Accept", "value": "application/json"}],
                "url": url_for(path, method),
            }
            if method in ("post", "put", "patch"):
                request["header"].append({"key": "Content-Type", "value": "application/json"})
                example = example_for(op)
                if example:
                    request["body"] = {"mode": "raw", "raw": example}
            params = [
                {"key": p["name"], "value": p.get("example", ""), "description": p.get("description", "")}
                for p in op.get("parameters", [])
                if p.get("in") == "query"
            ]
            if params:
                request["url"] = {
                    "raw": request["url"] + "?...",
                    "host": ["{{baseUrl}}"],
                    "path": [path],
                    "query": params,
                }
            folder["item"].append(
                {
                    "name": op.get("summary") or f"{method.upper()} {path}",
                    "request": request,
                }
            )
        if folder["item"]:
            items.append(folder)

    collection = {
        "info": {
            "name": "Cabici API v1",
            "description": schema["info"].get("description", "")
            + "\n\nGenerated from /api/v1/schema/ by bin/generate_api_docs.py — do not edit by hand.",
            "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        "item": items,
        "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{accessToken}}", "type": "string"}]},
        "variable": [
            {"key": "baseUrl", "value": "http://localhost:8000"},
            {"key": "accessToken", "value": ""},
        ],
    }

    out = os.path.join(os.path.dirname(os.path.dirname(__file__)), "docs", "cabici-api-v1.postman_collection.json")
    with open(out, "w") as fd:
        json.dump(collection, fd, indent=2)
        fd.write("\n")
    print(f"wrote {out} ({len(items)} path groups, {sum(len(i['item']) for i in items)} requests)")
