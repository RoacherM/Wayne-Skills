"""Launch review.sh jobs together in the right column, above the shared Terminal."""
import fcntl
import os
import select
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path

from herd_layout import SEARCH_PATH, View, get, output, session


@contextmanager
def review_view():
    main = os.getenv("HERD_MAIN")
    if not main:
        with session() as view:
            view.ensure_terminal()
            yield view
        return

    # herd-run holds the tab lock until this command returns. Never acquire it recursively.
    view = View(main, main)
    if view.terminal != os.environ["HC_TERMINAL_ID"]:
        raise ValueError("请通过 herd-run 在本页 Terminal 发起评审")
    try:
        yield view
    finally:
        view.restore_focus()


def launch(folder, width, args):
    # A fast reviewer could close its pane before the last split. Release the whole batch
    # only after verifying the layout. A failed launch leaves no PID authorizing work.
    with (folder / "model.txt").open("r+") as gate:
        fcntl.flock(gate, fcntl.LOCK_EX)
        with review_view() as view:
            for worker in view.workers:
                if get(worker)["argv"][3:4] != [f"HERD_MAIN={view.main}"]:
                    raise ValueError("右列含无关分屏，未启动评审")
            panes = {}
            for i in range(0, len(args), width):
                key, *command = args[i:i + width]
                program = [SEARCH_PATH, sys.executable, "-B", __file__, "run", str(folder), key, *command]
                view.split(f"评审 · {key}", os.getcwd(), program)
                panes[key] = view.workers[-1]
                # Herdr otherwise recovers a timed-out reviewer as a new login shell.
                output("hc", "keep", panes[key], "--off")
            view.equalize()
            pids = {key: get(pane)["pid"] for key, pane in panes.items()}
            view.active()
        for key, pid in pids.items():
            (folder / f"pid-{key}").write_text(f"{pid}\n")


def run(folder, key, command):
    with (folder / "model.txt").open() as gate:
        fcntl.flock(gate, fcntl.LOCK_SH)
        if (folder / f"pid-{key}").read_text().strip() != str(os.getpid()):
            raise ValueError(f"{key} 分屏进程不匹配，未启动评审")

    print(f"评审 · {key}  {folder.name}", flush=True)
    # Keep stderr out of stdout: review.sh can use stdout as the report.
    with (folder / f"run-{key}.out").open("wb") as out, (folder / f"run-{key}.err").open("wb") as err, \
            subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             bufsize=0) as reviewer:
        logs = {reviewer.stdout: out, reviewer.stderr: err}
        while logs:
            for stream in select.select(list(logs), [], [])[0]:
                chunk = stream.read(65536)
                if not chunk:
                    del logs[stream]
                    continue
                logs[stream].write(chunk)
                logs[stream].flush()
                sys.stdout.buffer.write(chunk)
                sys.stdout.buffer.flush()
    print(f"退出码 {reviewer.returncode}")
    return reviewer.returncode


if __name__ == "__main__":
    try:
        action, path, key_or_width, *argv = sys.argv[1:]
        if action == "run":
            raise SystemExit(run(Path(path), key_or_width, argv))
        launch(Path(path), int(key_or_width), argv)
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as exc:
        raise SystemExit(f"herd-review: {exc}") from exc
