"""pin-source pins a tag, a SHA or develop; no other branch. Run: python3 -m unittest discover tests/scripts"""
import json, pathlib, subprocess, sys, tempfile, unittest
ROOT = pathlib.Path(__file__).resolve().parents[2]
PIN = ROOT / "skills/judo-blueprint/scripts/pin-source"


def pin(*args):
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run([sys.executable, str(PIN), *args, "--project", d], capture_output=True, text=True)
        cfg = pathlib.Path(d) / ".pi/dashboard/knowledge_base.json"
        return r.returncode, (json.loads(cfg.read_text()) if cfg.exists() else None), r.stderr


class PinSourceTest(unittest.TestCase):
    def source(self, cfg):
        return [s for s in cfg["sources"] if s.get("kind") == "git"][0]

    def test_develop(self):
        rc, cfg, _ = pin("develop")
        self.assertEqual(rc, 0)
        s = self.source(cfg)
        self.assertEqual((s["pin"], s["subdir"]), ("develop", "catalog"))
        self.assertEqual(cfg["sources"][0], {"kind": "filesystem", "ref": ".", "priority": 0})

    def test_tag(self):
        rc, cfg, _ = pin("v2.0.0")
        self.assertEqual(rc, 0)
        self.assertEqual(self.source(cfg)["pin"], "v2.0.0")

    def test_other_branches_rejected(self):
        for b in ("contrib/alpha/topic", "project/alpha", "master", "main", "HEAD"):
            rc, cfg, err = pin(b)
            self.assertEqual(rc, 2, b)
            self.assertIsNone(cfg, b)

    def test_branch_flag_removed(self):
        rc, cfg, _ = pin("--branch", "project/alpha")
        self.assertEqual(rc, 2)
        self.assertIsNone(cfg)


if __name__ == "__main__":
    unittest.main()
