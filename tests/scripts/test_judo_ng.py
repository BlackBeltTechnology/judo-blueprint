"""judo-ng evidence tool, branch-claims and path-lint tests. Run: python3 -m unittest discover tests/scripts"""
import importlib.machinery, importlib.util, json, pathlib, subprocess, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / "skills/judo-catalog-maintain/scripts"


def load(name):
    loader = importlib.machinery.SourceFileLoader(name.replace("-", "_"), str(S / name))
    spec = importlib.util.spec_from_loader(loader.name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


def run(*a, **kw):
    return subprocess.run([str(x) for x in a], capture_output=True, text=True, **kw)


GITMODULES = """
[submodule "models/judo-meta-rdbms"]
\tpath = models/judo-meta-rdbms
\turl = git@github.com:BlackBeltTechnology/judo-meta-rdbms.git
\tbranch = develop
[submodule "runtime/judo-tatami"]
\tpath = runtime/judo-tatami
\turl = git@github.com:BlackBeltTechnology/judo-tatami.git
[submodule "eclipse/judo-tatami-p2"]
\tpath = eclipse/judo-tatami-p2
\turl = git@github.com:BlackBeltTechnology/judo-tatami-p2.git
\tbranch = master
"""


class JudoNgTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = load("judo-ng")

    def test_gitmodules_parsed_with_branch_default(self):
        repos = self.m.parse_gitmodules(GITMODULES)
        self.assertEqual([r["key"] for r in repos],
                         ["models__judo-meta-rdbms", "runtime__judo-tatami", "eclipse__judo-tatami-p2"])
        self.assertEqual([r["branch"] for r in repos], ["develop", "develop", "master"])
        self.assertEqual(repos[0]["name"], "judo-meta-rdbms")
        self.assertTrue(repos[0]["url"].endswith("judo-meta-rdbms.git"))

    def test_https_url(self):
        self.assertEqual(self.m.https_url("git@github.com:BlackBeltTechnology/judo-tatami.git"),
                         "https://github.com/BlackBeltTechnology/judo-tatami.git")

    def test_sha_suffix_of_build_version(self):
        self.assertEqual(self.m.sha_suffix("1.1.0.20261128_044353_603b8be0_develop"), "603b8be0")
        self.assertEqual(self.m.sha_suffix("v1.0.2.20261107_063125_ce2acfe8_develop"), "ce2acfe8")
        self.assertIsNone(self.m.sha_suffix("1.0.2"))

    def test_plan_detection(self):
        self.assertTrue(self.m.is_plan("# Use pipeline\n## Current Architecture (As-Is)\ntext\n## Gap 2: Richer config\n"))
        self.assertTrue(self.m.is_plan("# X\n## Implementation Plan\n"))
        self.assertFalse(self.m.is_plan("# CheckRdbmsModelCompatibility.java\n## Purpose\nCompares models.\n"))
        self.assertFalse(self.m.is_plan("# Notes\nThe gap between columns is 8px.\n"))

    def test_agents_record_maps_to_source(self):
        self.assertEqual(self.m.source_of_record("a/b/CheckRdbmsModelCompatibility.java.AGENTS.md"),
                         "a/b/CheckRdbmsModelCompatibility.java")
        self.assertIsNone(self.m.source_of_record("a/b/AGENTS.md"))
        self.assertIsNone(self.m.source_of_record("README.md"))

    def test_sparse_patterns_are_docs_only(self):
        self.assertEqual(sorted(self.m.SPARSE_PATTERNS), ["*.adoc", "*.md"])

    def test_resolve_order_prefers_name_tokens(self):
        repos = self.m.parse_gitmodules(GITMODULES)
        order = [r["name"] for r in self.m.candidate_order(repos, "judo-tatami-pipeline")]
        self.assertEqual(order[0], "judo-tatami")
        self.assertEqual(order[-1], "judo-meta-rdbms")

    def test_symbol_matches_file_names_only(self):
        files = ["model/src/main/java/x/CheckRdbmsModelCompatibility.java",
                 "model/src/test/java/x/CheckRdbmsModelCompatibilityTest.java",
                 "README.md"]
        self.assertEqual(self.m.match_paths(files, "CheckRdbmsModelCompatibility"),
                         ["model/src/main/java/x/CheckRdbmsModelCompatibility.java"])
        self.assertEqual(self.m.match_paths(files, "README.md"), ["README.md"])


def git(cwd, *a):
    subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True)


class BranchClaimsTest(unittest.TestCase):
    def test_added_lines_grouped_by_heading(self):
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            git(r, "init", "-q", "-b", "develop")
            git(r, "config", "user.email", "t@example.org"); git(r, "config", "user.name", "t")
            doc = r / "catalog/agent-docs/deployment/x.md"
            doc.parent.mkdir(parents=True)
            doc.write_text("---\ntitle: X\n---\n# X\n\n## Old\nold text\n")
            (r / "catalog/agent-docs/deployment/x.agent.md").write_text("# X\n")
            git(r, "add", "."); git(r, "commit", "-qm", "base")
            git(r, "checkout", "-qb", "project/alpha")
            doc.write_text("---\ntitle: X\n---\n# X\n\n## Old\nold text\nadded fact one.\n\n## New Plugin\n\nThe plugin has goal `execute`.\n\n### Keys\n\n- key a\n")
            (r / "catalog/agent-docs/deployment/x.agent.md").write_text("# X\n- companion\n")
            entry = r / "catalog/best-practices/project/new-entry.md"
            entry.parent.mkdir(parents=True)
            entry.write_text("---\nid: new-entry\n---\n## Intent\nDo it.\n")
            git(r, "add", "."); git(r, "commit", "-qm", "branch")
            out = r / "out"
            p = run(S / "branch-claims", "project/alpha", "--base", "develop", "--repo", r, "--out", out)
            self.assertEqual(p.returncode, 0, p.stderr)
            claims = [json.loads(l) for l in (out / "claims.jsonl").read_text().splitlines()]
            heads = [(c["file"], c["heading"]) for c in claims]
            self.assertIn(("catalog/agent-docs/deployment/x.md", "Old"), heads)
            self.assertIn(("catalog/agent-docs/deployment/x.md", "New Plugin"), heads)
            self.assertIn(("catalog/agent-docs/deployment/x.md", "New Plugin > Keys"), heads)
            self.assertNotIn("catalog/agent-docs/deployment/x.agent.md", [c["file"] for c in claims])
            entries = [c for c in claims if c["kind"] == "entry"]
            self.assertEqual([c["file"] for c in entries], ["catalog/best-practices/project/new-entry.md"])
            old = next(c for c in claims if c["heading"] == "Old")
            self.assertEqual(old["text"], "added fact one.")
            self.assertTrue(all(c["id"] for c in claims))
            self.assertTrue((out / "batch-a.jsonl").exists() and (out / "batch-b.jsonl").exists())


class PathLintTest(unittest.TestCase):
    def test_home_paths_fail(self):
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            (r / "skills/a").mkdir(parents=True)
            (r / "skills/a/ok.md").write_text("Use $JUDO_NG_CACHE or target/judo-ng.\n")
            (r / "skills/a/bad.md").write_text("line\nWorking directory: /Users/someone/Projects/x\n")
            (r / "skills/a/bad2.md").write_text("Clones live in ~/Projects/judo-blueprint\n")
            p = run(S / "path-lint", "--root", r, "skills")
            self.assertEqual(p.returncode, 1)
            self.assertIn("skills/a/bad.md:2", p.stdout)
            self.assertIn("skills/a/bad2.md:1", p.stdout)
            self.assertNotIn("ok.md", p.stdout)

    def test_ignored_runtime_output_is_not_linted(self):
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d).resolve()
            git(r, "init", "-q")
            (r / ".gitignore").write_text(".pi/flows/results/\n")
            (r / ".pi/flows/results").mkdir(parents=True)
            (r / ".pi/flows/results/run.json").write_text('{"cwd": "/Users/someone/x"}\n')
            (r / ".pi/flows/agents").mkdir(parents=True)
            (r / ".pi/flows/agents/a.md").write_text("Work in /home/someone/repo\n")
            p = run(S / "path-lint", "--root", r)
            self.assertEqual(p.returncode, 1)
            self.assertIn(".pi/flows/agents/a.md:1", p.stdout)
            self.assertNotIn("results", p.stdout)

    def test_clean_tree_passes(self):
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            (r / "skills").mkdir()
            (r / "skills/ok.md").write_text("no paths here\n")
            p = run(S / "path-lint", "--root", r, "skills")
            self.assertEqual(p.returncode, 0, p.stdout)


if __name__ == "__main__":
    unittest.main()
