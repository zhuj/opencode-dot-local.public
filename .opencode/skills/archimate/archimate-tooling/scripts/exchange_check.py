#!/usr/bin/env python3
"""Read-only, offline structural preflight for ArchiMate Open Exchange 3.x XML.

This is NOT an XSD or ArchiMate metamodel validator. See references/validation.md.
Standard library only; no input file is modified, no URI is dereferenced.
"""

import argparse
from collections import Counter
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET


NS = "http://www.opengroup.org/xsd/archimate/3.0/"
Q = "{" + NS + "}"
XSI_TYPE = "{http://www.w3.org/2001/XMLSchema-instance}type"


class NoDoctypeBuilder(ET.TreeBuilder):
    def doctype(self, name, pubid, system):
        raise ValueError("DTD declarations are not accepted")


def type_name(obj):
    return obj.get(XSI_TYPE, "").split(":")[-1]


def check_bytes(data):
    """Return (JSON-serializable report, exit code); do not access files or network."""
    report = {
        "scope": "Open Exchange 3.x structural preflight",
        "namespace": None,
        "language_version": "not inferred",
        "xsd_validated": False,
        "metamodel_validated": False,
        "passed_covered_checks": False,
        "errors": [],
        "warnings": [],
    }

    def issue(code, message, obj=None, warning=False):
        entry = {"code": code, "message": message}
        if obj is not None:
            entry["object_id"] = obj.get("identifier")
            entry["tag"] = obj.tag.rsplit("}", 1)[-1]
        report["warnings" if warning else "errors"].append(entry)

    try:
        parser = ET.XMLParser(target=NoDoctypeBuilder())
        root = ET.fromstring(data, parser=parser)
    except (ET.ParseError, ValueError) as exc:
        issue("xml-input", str(exc))
        return report, 2

    if root.tag.startswith("{"):
        report["namespace"] = root.tag[1:].split("}", 1)[0]
    if root.tag != Q + "model":
        issue("unsupported-format", "Expected an Open Exchange model in the 3.x namespace; native Archi and v4 formats are not parsed")
        return report, 2

    official = [obj for obj in root.iter() if obj.tag.startswith(Q)]
    elements = root.findall(Q + "elements/" + Q + "element")
    relationships = root.findall(Q + "relationships/" + Q + "relationship")
    views = root.findall(Q + "views/" + Q + "diagrams/" + Q + "view")
    view_container = root.find(Q + "views")
    all_views = [] if view_container is None else list(view_container.iter(Q + "view"))
    property_defs = root.findall(Q + "propertyDefinitions/" + Q + "propertyDefinition")
    ids = {}
    for obj in official:
        identifier = obj.get("identifier")
        if identifier:
            if identifier in ids:
                issue("duplicate-id", "Identifier is repeated: " + identifier, obj)
            else:
                ids[identifier] = obj

    def index(objects):
        return {obj.get("identifier"): obj for obj in objects if obj.get("identifier")}

    element_ids = index(elements)
    relationship_ids = index(relationships)
    concept_ids = {**element_ids, **relationship_ids}
    view_ids = index(all_views)
    property_ids = index(property_defs)

    def require(obj, attr):
        if not obj.get(attr):
            shown = "xsi:type" if attr == XSI_TYPE else attr
            issue("missing-attribute", "Missing nonempty " + shown, obj)

    for obj in [root, *elements, *relationships, *all_views, *property_defs]:
        require(obj, "identifier")
    for obj in [*elements, *relationships]:
        require(obj, XSI_TYPE)

    def resolve(obj, attr, targets, label, required=False):
        value = obj.get(attr)
        if value is None and not required:
            return
        if not value:
            issue("missing-reference", "Missing nonempty " + attr, obj)
        elif value not in targets:
            issue("unresolved-reference", attr + "=" + value + " does not resolve to " + label, obj)

    for rel in relationships:
        resolve(rel, "source", concept_ids, "a model concept", required=True)
        resolve(rel, "target", concept_ids, "a model concept", required=True)

    global_refs = {
        "elementRef": (element_ids, "an element"),
        "relationshipRef": (relationship_ids, "a relationship"),
        "conceptRef": (concept_ids, "a model concept"),
        "ConceptRef": (concept_ids, "a model concept"),
        "viewRef": (view_ids, "a view"),
        "propertyDefinitionRef": (property_ids, "a property definition"),
        "identifierRef": (ids, "an identified object"),
    }
    for obj in official:
        local = obj.tag[len(Q):]
        for attr, (targets, label) in global_refs.items():
            resolve(obj, attr, targets, label)
        if local in global_refs:
            targets, label = global_refs[local]
            resolve(obj, "ref", targets, label, required=True)

    node_count = 0
    connection_count = 0
    for view in views:
        nodes = list(view.iter(Q + "node"))
        connections = list(view.iter(Q + "connection"))
        node_count += len(nodes)
        connection_count += len(connections)
        nodes_by_id = index(nodes)
        connections_by_id = index(connections)
        view_objects = {**nodes_by_id, **connections_by_id}
        for obj in [*nodes, *connections]:
            require(obj, "identifier")
            require(obj, XSI_TYPE)
        for node in nodes:
            if type_name(node) == "Element":
                require(node, "elementRef")
        for conn in connections:
            is_relationship = type_name(conn) in ("Relationship", "NestingRelationship")
            if is_relationship:
                require(conn, "relationshipRef")
            for attr in ("source", "target"):
                resolve(conn, attr, view_objects, "a node or connection in this view", required=is_relationship)
            relation = relationship_ids.get(conn.get("relationshipRef"))
            if relation is None:
                continue
            represented = []
            for attr in ("source", "target"):
                endpoint = view_objects.get(conn.get(attr))
                represented.append(None if endpoint is None else endpoint.get("elementRef") or endpoint.get("relationshipRef"))
            expected = [relation.get("source"), relation.get("target")]
            undirected = type_name(relation) == "Association" and relation.get("isDirected", "false") in ("false", "0")
            if all(represented) and represented != expected and not (undirected and represented[::-1] == expected):
                issue("view-endpoint-review", "View endpoints differ from semantic relationship endpoints; inspect notation and importer behavior", conn, warning=True)

        scoped_refs = {
            "nodeRef": (nodes_by_id, "a node in this view"),
            "connectionRef": (connections_by_id, "a connection in this view"),
            "viewConceptRef": (view_objects, "a node or connection in this view"),
        }
        for obj in view.iter():
            if not obj.tag.startswith(Q):
                continue
            for attr, (targets, label) in scoped_refs.items():
                resolve(obj, attr, targets, label)
            local = obj.tag[len(Q):]
            if local in scoped_refs:
                targets, label = scoped_refs[local]
                resolve(obj, "ref", targets, label, required=True)

    report["counts"] = {
        "elements": len(elements),
        "relationships": len(relationships),
        "views": len(all_views),
        "diagram_views": len(views),
        "diagram_nodes": node_count,
        "diagram_connections": connection_count,
        "element_types": dict(sorted(Counter(type_name(x) for x in elements).items())),
        "relationship_types": dict(sorted(Counter(type_name(x) for x in relationships).items())),
    }
    report["passed_covered_checks"] = not report["errors"]
    return report, 1 if report["errors"] else 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("file", type=Path)
    ap.add_argument("--max-mib", type=int, default=64)
    ap.add_argument("--warnings-as-errors", action="store_true")
    args = ap.parse_args(argv)
    if args.max_mib < 1:
        ap.error("--max-mib must be a positive integer")
    try:
        limit = args.max_mib * 1024 * 1024
        with args.file.open("rb") as stream:
            data = stream.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Input exceeds the configured size limit")
        report, status = check_bytes(data)
    except (OSError, ValueError) as exc:
        report = {
            "scope": "Open Exchange 3.x structural preflight",
            "passed_covered_checks": False,
            "xsd_validated": False,
            "metamodel_validated": False,
            "errors": [{"code": "file-input", "message": str(exc)}],
            "warnings": [],
        }
        status = 2
    report["file"] = str(args.file)
    if status == 0 and args.warnings_as_errors and report["warnings"]:
        status = 1
    report["exit_code"] = status
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return status


if __name__ == "__main__":
    sys.exit(main())
