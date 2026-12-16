"""Place local Herd workers above one persistent Terminal in the caller's Herdr.app tab."""
import argparse
import fcntl
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

BIN = Path(__file__).resolve().parent
# GUI launches may otherwise resolve the Xcode Python instead of the caller's Python 3.11+.
SEARCH_PATH = f"PATH={os.environ['PATH']}"
PROMPT = '${${HISTCMD:#1}:+%(?.%2F.%1F)退出码 %?%f\n}%6F#%h ❯%f '
SHELL = ["HISTFILE=/dev/null", f"PROMPT={PROMPT}", SEARCH_PATH, "/bin/zsh", "-f", "-o", "promptsubst"]


def output(*args, stdin="", env=None):
    result = subprocess.run(args, check=False, input=stdin, text=True, capture_output=True, timeout=90, env=env)
    if result.returncode:
        raise ValueError(f"{args[0]} {args[1]}: {(result.stderr or result.stdout).strip()}")
    return result.stdout


def app(action, **args):
    return json.loads(output("herdr-app", "do", action, json.dumps(args, ensure_ascii=False)))


def get(terminal):
    info = json.loads(output("hc", "get", "--json", terminal))
    if info["address"] != terminal or info["state"] != "live":
        raise ValueError(f"{terminal} 已退出或地址不匹配，请检查当前页")
    return info


def locate(caller):
    spaces = json.loads(output("herdr-app", "ls"))["spaces"]
    matches = [tab for space in spaces if not space.get("machine") for tab in space["tabs"]
               if any(item["terminal"] == caller for item in tab["terminals"])]
    if len(matches) != 1:
        raise ValueError(f"在本机 Herdr.app 中无法唯一定位 {caller}，请检查 herdr-app ls")
    return matches[0]


def tab_root(tab_id):
    # ls gives terminal → pane IDs, but not split axes or sizes. Only read the core document.
    stream = output("hc", "connect", stdin=(
        '{"jsonrpc":"2.0","id":0,"method":"hello","params":{"generation":1}}\n'
        '{"jsonrpc":"2.0","id":1,"method":"doc.get","params":{"name":"herdr-app"}}\n'
    ))
    for event in map(json.loads, stream.splitlines()):
        if event.get("id") == 1 and "result" in event:
            for space in event["result"]["value"]["spaces"]:
                for tab in space["tabs"]:
                    if tab["id"] == tab_id:
                        return tab["root"]
    raise ValueError("hc 无法读取本页布局，请检查 herdr-app status")


def column(tab_id, main):
    root = tab_root(tab_id)
    left, *right = root["children"]
    if root["type"] != "row" or left.get("content", {}).get("terminal") != main or len(right) > 1:
        raise ValueError("当前页不是左侧主会话加右侧单列，请先检查分屏")
    if right and right[0]["type"] == "column":
        right = right[0]["children"]
    if any("terminal" not in item.get("content", {}) for item in right):
        raise ValueError("右侧含其他面板，请先检查分屏")
    return right


def is_terminal(argv, main):
    if argv[:2] != ["/usr/bin/env", "-C"] or argv[3:5] != [f"HERD_MAIN={main}", "HISTFILE=/dev/null"]:
        return False
    program = next((i for i, arg in enumerate(argv[5:], 5) if "=" not in arg), len(argv))
    return argv[program:program + 2] == ["/bin/zsh", "-f"]


@contextmanager
def session():
    caller = os.environ.get("HC_TERMINAL_ID", "")
    main = os.environ.get("HERD_MAIN", caller)
    if not caller or not re.fullmatch(r"t[\w-]+", main):
        raise ValueError("请从本机 Herdr.app 主会话运行，需要 HC_TERMINAL_ID")
    if caller != main and not os.environ.get("HERD_MEMBER"):
        raise ValueError("请从主会话或 Worker 调用，不能在 Terminal 内嵌套运行")
    state = Path(os.getenv("XDG_STATE_HOME", "~/.local/state")).expanduser() / "herd"
    run_dir = Path(os.getenv("HERD_RUN_DIR", state))
    run_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (run_dir / f"{main}.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        view = View(caller, main)
        try:
            yield view
        finally:
            view.restore_focus()


class View:
    def __init__(self, caller, main):
        tab = locate(caller)
        self.tab = tab["id"]
        self.main = main
        right = column(self.tab, main)
        self.left = {t["terminal"]: t["pane"] for t in tab["terminals"]}[main]
        self.created = set()
        self.workers = [node["content"]["terminal"] for node in right[:-1]]
        self.terminal = right[-1]["content"]["terminal"] if right else None
        self.bottom = right[-1]["id"] if right else None
        if caller != main:
            tag = [f"HERD_MAIN={main}", f"HERD_PROJECT={os.getenv('HERD_PROJECT')}", f"HERD_MEMBER={os.getenv('HERD_MEMBER')}"]
            if caller not in self.workers or get(caller)["argv"][3:6] != tag:
                raise ValueError("调用者不是本页 Worker")
        if self.terminal and not is_terminal(get(self.terminal)["argv"], main):
            raise ValueError("右下角不是本页的 Herd Terminal，不接管已有分屏")

    def restore_focus(self):
        if self.created:
            status = json.loads(output("herdr-app", "status"))
            created, self.created = self.created, set()
            if status["tab"] == self.tab and status["focused_pane"] in created:
                app("pane.focus", pane=self.left)

    def active(self):
        if json.loads(output("herdr-app", "status"))["tab"] != self.tab:
            raise ValueError("当前页已切换，请回到主会话所在页再继续")

    def split(self, title, cwd, program):
        self.active()
        argv = ["/usr/bin/env", "-C", cwd, f"HERD_MAIN={self.main}", *program]
        new = app("pane.split", pane=self.bottom or self.left, direction="down" if self.bottom else "right", argv=argv)
        pane, terminal = new["pane"], new["terminal"]
        self.created.add(pane)
        print(f"{title}  {terminal}  {pane}", file=sys.stderr, flush=True)
        app("pane.rename", pane=pane, name=title)
        get(terminal)
        self.active()
        if self.bottom:
            app("pane.swap", pane=pane, target=self.bottom)
            self.workers.append(terminal)
        else:
            self.terminal, self.bottom = terminal, pane

    def ensure_terminal(self):
        if not self.terminal:
            self.split("Terminal · 脚本与测试", os.getcwd(), SHELL)
            self.verify()

    def verify_terminal(self):
        right = column(self.tab, self.main)
        if not right or right[-1]["content"]["terminal"] != self.terminal:
            raise ValueError("右下角 Terminal 已变更，请核对当前页")
        return right

    def verify(self):
        right = self.verify_terminal()
        if [node["content"]["terminal"] for node in right[:-1]] != self.workers:
            raise ValueError("分屏顺序与预期不符，请检查当前页，勿重复创建")
        return right

    def verify_bindings(self, project, roster):
        members = roster["members"]
        if (roster["coordinator"].get("pane") != self.main or not self.terminal
                or roster.get("terminal") != self.terminal or self.workers != [m.get("agent") for m in members.values()]):
            raise ValueError("已有分屏与 roster.json 绑定不符，不覆盖、不重开")
        for name, m in members.items():
            expected = ["/usr/bin/env", "-C", m["cwd"], f"HERD_MAIN={self.main}", *launch(project, name, m)]
            if get(m["agent"])["argv"] != expected:
                raise ValueError(f"{name} 的启动配置不符，请检查分屏")

    def populate(self, project, members):
        for name, m in members.items():
            self.split(f"{name} · {m['task']}", m["cwd"], launch(project, name, m))
            m["agent"] = self.workers[-1]
        self.equalize()

    def equalize(self):
        # pane.split halves the previous pane. Set equal weights instead of dragging pixel dividers.
        for node in self.verify():
            self.active()
            app("layout.resize", id=node["id"], weight=1)
        if any(node["size"].get("weight") != 1 for node in self.verify()):
            raise ValueError("右侧分屏未等高，请检查当前页，勿重复创建")


def launch(project, name, member):
    return [f"HERD_PROJECT={project}", f"HERD_MEMBER={name}", f"HERD_BIN={BIN}", SEARCH_PATH, *member["argv"]]


def validate_member(name, member):
    match member:
        case {"machine": machine} if machine != "local":
            raise ValueError("herd-layout 仅创建本机 Worker，远端终端单独绑定到公告板")
        case {"task": str(task), "cwd": str(cwd), "argv": argv}:
            if not task.strip() or not task.isprintable():
                raise ValueError(f"{name} 需要单行 task")
            if not os.path.isabs(cwd):
                raise ValueError(f"{name} 需要绝对路径 cwd")
            validate_argv(name, argv)
        case _:
            raise ValueError(f"{name} 需要 task、cwd 和 argv，请检查 roster.json")


def validate_argv(name, argv):
    if not isinstance(argv, list) or not argv or not all(isinstance(arg, str) and arg.isprintable() for arg in argv):
        raise ValueError(f"{name} 需要交互式 CLI 的 argv 数组")
    if not re.fullmatch(r"[^=\s-][^=]*", argv[0]) or "--bg" in argv:
        raise ValueError(f"{name} 需要前台程序，不能隐藏到后台")


def apply(project, roster, source):
    members, coord = roster["members"], roster["coordinator"]
    for name, m in members.items():
        if not Path(m["cwd"]).is_dir() or not shutil.which(m["argv"][0]):
            raise ValueError(f"请检查 {name} 的目录和程序：{m['cwd']} / {m['argv'][0]}")
    with session() as view:
        view.active()
        if view.workers or "pane" in coord or "terminal" in roster or any("agent" in m for m in members.values()):
            view.verify_bindings(project, roster)
            print("已核对现有分屏，未重新启动")
            return
        view.ensure_terminal()
        view.populate(project, members)
        coord["pane"], roster["terminal"] = view.main, view.terminal
        view.verify_bindings(project, roster)
        path = project / "roster.json"
        if path.read_text() != source:
            raise ValueError("分屏期间 roster.json 已更改，请核对上面的终端 ID 再派活")
        with tempfile.NamedTemporaryFile(mode="w", dir=project, delete=False) as temp:
            json.dump(roster, temp, ensure_ascii=False, indent=2)
            temp.write("\n")
        os.replace(temp.name, path)


def preview(source):
    roster = json.loads(source)
    if not isinstance(roster, dict) or not isinstance(roster.get("members"), dict) or not roster["members"]:
        raise ValueError("请在 members 按从上到下的顺序填写 Worker，需要纯终端时用 herd-run")
    coord = roster.setdefault("coordinator", {})
    if not isinstance(coord, dict) or coord.setdefault("mode", "notify") != "notify":
        raise ValueError("交互主会话只能使用 coordinator.mode=notify")
    print("左侧 · 当前主会话")
    for i, (name, m) in enumerate(roster["members"].items(), 1):
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", name) or name in {"all", "coordinator", "terminal"}:
            raise ValueError(f"无效的成员名：{name}")
        validate_member(name, m)
        print(f"右 {i} · {name} · {m['task']}  {m['cwd']}  {shlex.join(m['argv'])}")
    print("右下 · Terminal")
    return roster


def main():
    parser = argparse.ArgumentParser(prog="herd-layout", description=__doc__)
    parser.add_argument("project", help="local board directory or name below HERD_ROOT")
    parser.add_argument("--apply", action="store_true", help="create and bind panes (default: preview only)")
    args = parser.parse_args()
    if os.getenv("HERD_BOARD_HOST", "local") not in ("", "local"):
        parser.error("请使用本机 roster.json")
    if args.apply and os.getenv("HERD_MAIN"):
        parser.error("请从此项目绑定的主会话设置布局")
    project = Path(args.project).expanduser()
    if not args.project.startswith(("./", "../", "~/", "/")) and args.project not in (".", "~"):
        project = Path(os.getenv("HERD_ROOT", "~/herd")).expanduser() / project
    project = project.resolve()
    source = (project / "roster.json").read_text()
    roster = preview(source)
    if args.apply:
        apply(project, roster, source)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as exc:
        raise SystemExit(f"herd-layout: {exc}") from exc
