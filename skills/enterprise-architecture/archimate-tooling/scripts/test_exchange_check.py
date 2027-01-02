#!/usr/bin/env python3
"""Focused regression tests for the integrity checker's documented boundaries."""

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

from exchange_check import check_bytes, NS, Q, XSI_TYPE


SAMPLE = Path(__file__).resolve().parents[1] / "assets" / "order-service-3.2.xml"


class ExchangeCheckTests(unittest.TestCase):
    def setUp(self):
        self.data = SAMPLE.read_bytes()
        self.root = ET.fromstring(self.data)

    def inspect(self):
        return check_bytes(ET.tostring(self.root))

    def test_original_sample(self):
        report, status = check_bytes(self.data)
        self.assertEqual(status, 0)
        self.assertEqual(report["counts"]["elements"], 4)
        self.assertFalse(report["metamodel_validated"])
        self.assertFalse(report["xsd_validated"])
        self.assertEqual(report["warnings"], [])

    def test_duplicate_identity_is_rejected(self):
        elements = self.root.find(Q + "elements")
        elements[1].set("identifier", elements[0].get("identifier"))
        report, status = self.inspect()
        self.assertEqual(status, 1)
        self.assertIn("duplicate-id", [x["code"] for x in report["errors"]])

    def test_missing_relationship_target_is_rejected(self):
        self.root.find(Q + "relationships")[0].set("target", "id-missing")
        report, status = self.inspect()
        self.assertEqual(status, 1)
        self.assertTrue(any("id-missing" in x["message"] for x in report["errors"]))

    def test_relation_may_reference_relation_at_integrity_level(self):
        rels = self.root.find(Q + "relationships")
        ET.SubElement(rels, Q + "relationship", {"identifier": "id-rel-to-rel", XSI_TYPE: "Association", "source": "id-order-app", "target": "id-assignment"})
        report, status = self.inspect()
        self.assertEqual(status, 0, report)

    def test_multiple_occurrences_can_share_one_element(self):
        view = self.root.find(".//" + Q + "view")
        ET.SubElement(view, Q + "node", {"identifier": "id-extra-occurrence", XSI_TYPE: "Element", "elementRef": "id-order-app", "x": "20", "y": "80", "w": "100", "h": "50"})
        report, status = self.inspect()
        self.assertEqual(status, 0, report)

    def test_connection_cannot_target_a_semantic_element_id(self):
        conn = self.root.find(".//" + Q + "connection")
        conn.set("target", "id-order-app")
        report, status = self.inspect()
        self.assertEqual(status, 1)
        self.assertTrue(any("this view" in x["message"] for x in report["errors"]))

    def test_free_line_can_have_no_endpoints(self):
        view = self.root.find(".//" + Q + "view")
        ET.SubElement(view, Q + "connection", {"identifier": "id-free-line", XSI_TYPE: "Line"})
        report, status = self.inspect()
        self.assertEqual(status, 0, report)

    def test_doctype_is_rejected_in_utf8_and_utf16(self):
        for encoding in ("UTF-8", "UTF-16"):
            text = '<?xml version="1.0" encoding="' + encoding + '"?><!DOCTYPE model [<!ENTITY x "unexpected">]><model xmlns="' + NS + '" identifier="id-model"><name>&x;</name></model>'
            report, status = check_bytes(text.encode(encoding))
            self.assertEqual(status, 2)
            self.assertIn("DTD", report["errors"][0]["message"])

    def test_native_or_unknown_namespace_is_unsupported(self):
        for namespace in ("http://www.archimatetool.com/archimate", "urn:future-exchange"):
            report, status = check_bytes(('<model xmlns="' + namespace + '"/>').encode())
            self.assertEqual(status, 2)
            self.assertEqual(report["errors"][0]["code"], "unsupported-format")

    def test_view_semantic_disagreement_is_warning(self):
        conn = self.root.find(".//" + Q + "connection")
        conn.set("target", "id-node-service")
        report, status = self.inspect()
        self.assertEqual(status, 0)
        self.assertEqual(report["warnings"][0]["code"], "view-endpoint-review")

    def test_checker_never_rewrites_input(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "model.xml"
            path.write_bytes(self.data)
            result = subprocess.run([sys.executable, str(Path(__file__).with_name("exchange_check.py")), str(path)], capture_output=True, check=False)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(path.read_bytes(), self.data)


if __name__ == "__main__":
    unittest.main()
