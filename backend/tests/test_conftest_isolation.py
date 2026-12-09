"""Audit v6 P1-11: test-database isolation between pytest processes.

Two concurrent pytest runs used to share ONE SQLite file when the
parent shell exported FM_TEST_TMP: conftest's sentinel only checked
whether the var existed, so the second process reused the first one's
tmp dir — each run's `db` fixture dropped/created the other's tables
mid-test ("database is locked" fixture errors, 51 in one audit run).
The sentinel is now per-process (FM_TEST_PID): an inherited FM_TEST_TMP
from another PID must be ignored and a fresh tmp dir created.
"""
import os
import subprocess
import sys


def test_conftest_ignores_inherited_tmp_from_another_process(tmp_path):
    shared = tmp_path / "shared"
    shared.mkdir()
    env = dict(os.environ)
    env["FM_TEST_TMP"] = str(shared)
    env["FM_TEST_PID"] = "999999999"  # not this process's PID
    env["DATABASE_URL"] = f"sqlite:///{shared}/test.db"
    code = (
        "import os; import tests.conftest; "
        "print(os.environ['FM_TEST_TMP']); print(os.environ['DATABASE_URL'])"
    )
    out = subprocess.run([sys.executable, "-c", code], capture_output=True,
                         text=True, env=env)
    assert out.returncode == 0, out.stderr
    tmp_dir, db_url = out.stdout.strip().splitlines()
    assert tmp_dir != str(shared)
    assert shared.as_posix() not in db_url
    assert tmp_dir != "" and db_url.startswith("sqlite:///")
