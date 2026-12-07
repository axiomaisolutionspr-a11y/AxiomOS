#!/usr/bin/env python3
"""Regression tests of the delivery gate (audit.gate) and of the CLI exit codes. Run:
    python3 -m unittest -v tools/avatar-qa/test_gate.py
"""
import copy, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audit

GOOD = {  # a clip that passes everything (values in the range of Rolando's real recordings)
    "long_pause_artic": 0.05, "long_pause_open_std": 0.01, "blur_ratio": 2.0, "seam_score": 0.05,
    "av_duration_diff_ms": 10, "mouth_lag_ms": 20, "blinks_per_min": 12, "head_std_deg": [2, 2, 1],
    "head_mean_deg": [3, 2, 0], "torso": {"torso_flow_sw_s": 0.01, "torso_flow_still_pct": 30},
}


def st(checks, key):
    return [c["status"] for c in checks if c["check"] == key]


class Gate(unittest.TestCase):
    def test_valid_export_passes_both_modes(self):
        for mode in ("preview", "comercial"):
            g, v = audit.gate(GOOD, mode=mode)
            self.assertTrue(v["gate_pass"], (mode, v)); self.assertEqual(v["status"], "APROBADO")
            self.assertTrue(all(c["status"] == "PASS" for c in g))

    def test_missing_pause_is_not_evaluated_not_pass(self):
        r = copy.deepcopy(GOOD); r["long_pause_artic"] = None; r["long_pause_open_std"] = None
        g, v = audit.gate(r, mode="preview")
        self.assertEqual(st(g, "long_pause_artic"), ["NO_EVALUADO"])
        self.assertTrue(v["gate_pass"])                      # preview: allowed, but reported
        self.assertIn("long_pause_artic", v["no_evaluado"])
        g, v = audit.gate(r, mode="comercial")
        self.assertFalse(v["gate_pass"]); self.assertEqual(v["status"], "NO_EVALUADO")

    def test_person_can_approve_an_unevaluated_check_by_name(self):
        r = copy.deepcopy(GOOD); r["long_pause_artic"] = None; r["long_pause_open_std"] = None
        _, v = audit.gate(r, mode="comercial", allow={"long_pause_artic", "long_pause_open_std"})
        self.assertTrue(v["gate_pass"]); self.assertEqual(sorted(v["approved_by_person"]), ["long_pause_artic", "long_pause_open_std"])

    def test_frozen_torso_fails(self):  # measured on V5 with the torso frozen: 0.0022 sw/s, 83.6 % still
        r = copy.deepcopy(GOOD); r["torso"] = {"torso_flow_sw_s": 0.0022, "torso_flow_still_pct": 83.6}
        for mode in ("preview", "comercial"):
            g, v = audit.gate(r, mode=mode)
            self.assertFalse(v["gate_pass"]); self.assertEqual(st(g, "torso_flow_still_pct"), ["FAIL"])

    def test_torso_error_is_not_evaluated(self):
        r = copy.deepcopy(GOOD); r["torso"] = {"error": "hombros visibles solo en 3/400 cuadros"}
        g, v = audit.gate(r, mode="comercial")
        self.assertEqual(st(g, "torso_flow_sw_s"), ["NO_EVALUADO"]); self.assertFalse(v["gate_pass"])

    def test_duration_is_not_lip_sync(self):
        r = copy.deepcopy(GOOD); r["av_duration_diff_ms"] = 0; r["mouth_lag_ms"] = 200
        g, v = audit.gate(r)
        self.assertEqual(st(g, "av_abs_ms"), ["PASS"]); self.assertEqual(st(g, "mouth_lag_abs_ms"), ["FAIL"])
        r = copy.deepcopy(GOOD); del r["mouth_lag_ms"]
        g, v = audit.gate(r, mode="comercial")
        self.assertEqual(st(g, "mouth_lag_abs_ms"), ["NO_EVALUADO"]); self.assertFalse(v["gate_pass"])

    def test_v5_numbers(self):  # Axira v5 as measured (auditoria_axira_v5.json + torso.py): blur fails, no long pauses
        r = {"long_pause_artic": None, "long_pause_open_std": None, "blur_ratio": 1.076, "seam_score": 0.105,
             "av_duration_diff_ms": -3, "blinks_per_min": 14.5, "head_std_deg": [1.19, 3.98, 1.9], "head_mean_deg": [0.5, 0, 0],
             "torso": {"torso_flow_sw_s": 0.0035, "torso_flow_still_pct": 74.9}}
        g, v = audit.gate(r, ref={"blur_ratio": 1.482, "seam_score": 0.145}, mode="comercial")
        self.assertFalse(v["gate_pass"])
        self.assertEqual(sorted(v["fails"]), ["blur_ratio", "torso_flow_still_pct", "torso_flow_sw_s"])
        self.assertIn("long_pause_artic", v["no_evaluado"])


if __name__ == "__main__":
    unittest.main()
