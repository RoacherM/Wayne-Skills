"""Run a foreground command in this tab's visible Herd Terminal, preserving its scrollback."""
import argparse
import json
import os
import re
import select
import shlex
import subprocess
import sys
import time

from herd_layout import get, output, session


def read(terminal, lines):
    return json.loads(output("hc", "read", "--json", "--lines", str(lines), terminal))["text"]


def submit(view, command, marker):
    terminal = view.terminal
    # --output only sees new bytes. Arm it before typing, even for a command as fast as true.
    args = ["hc", "wait", "--json", terminal, "--output", marker, "--timeout", "600"]
    with subprocess.Popen(args, stdout=subprocess.PIPE, text=True) as waiter:
        try:
            # A reviewer above the Terminal may have finished since we read the prompt.
            view.verify_terminal()
            output("hc", "send", terminal, command, env={k: v for k, v in os.environ.items() if k != "HC_TERMINAL_ID"})
            message, _ = waiter.communicate(timeout=610)
        finally:
            if waiter.poll() is None:
                waiter.terminate()
    if waiter.returncode or json.loads(message)["reason"] != "output":
        raise ValueError("未等到下一条提示符")


def shell_ready(info):
    fg = info.get("foreground") or {}
    return not info["status"] and fg.get("name") == "zsh" and fg.get("pid") == info["pid"]


def await_shell(terminal):
    # The prompt can precede hc's foreground update, both on launch and between commands.
    args = ["hc", "events", "--json", "--terminal", terminal]
    with subprocess.Popen(args, stdout=subprocess.PIPE, bufsize=0) as events:
        try:
            deadline = time.monotonic() + 2
            while (left := deadline - time.monotonic()) > 0 and select.select([events.stdout], [], [], left)[0]:
                if not events.stdout.readline():
                    break
                info = get(terminal)
                if shell_ready(info):
                    return info
        finally:
            events.terminate()
    raise ValueError(f"{terminal} 未就绪或有前台程序，未发送命令")


def ready_prompt(terminal):
    info = get(terminal)
    if not shell_ready(info):
        info = await_shell(terminal)
    prompt = re.search(r"(?m)^#(\d+) ❯\s*\Z", read(terminal, 0))
    if not prompt:
        raise ValueError(f"{terminal} 没有空闲提示符，保留现有输入，未发送命令")
    return int(prompt[1]), info["foreground"]["cwd"]


def run(view, argv):
    view.ensure_terminal()
    terminal = view.terminal
    number, current = ready_prompt(terminal)
    view.restore_focus()
    marker = f"#{number + 1} ❯"
    cwd = os.getcwd()
    prefix = "" if current == cwd else f"cd -- {shlex.quote(cwd)} && "
    command = f"( {prefix}{shlex.join(argv)} )"
    print(f"Terminal {terminal}  #{number} ❯ {command}", file=sys.stderr, flush=True)
    try:
        submit(view, command, marker)
        history = read(terminal, 200)
        end = re.search(rf"(?m)^退出码 (\d+)\s*\n{marker}\s*\Z", history)
        if not end:
            raise ValueError("未找到本次退出码")
    except (ValueError, KeyError, subprocess.TimeoutExpired) as exc:
        raise ValueError(f"{exc}；结果未知，请先 hc read --lines 60 {terminal}，不要重发") from exc
    block = history[:end.start()]
    head = re.search(rf"(?m)^#{number} ❯ .*\n", block)
    if not head:
        print("仅返回末尾输出，完整历史见 Terminal", file=sys.stderr)
    sys.stdout.write(block[head.end():] if head else block)
    return int(end[1])


def main():
    parser = argparse.ArgumentParser(prog="herd-run", usage="herd-run -- COMMAND [ARGS ...]", description=__doc__)
    parser.add_argument("argv", nargs=argparse.REMAINDER)
    argv = parser.parse_args().argv
    if argv[:1] == ["--"]:
        argv = argv[1:]
    if not argv or not argv[0] or not all(arg.isprintable() for arg in [os.getcwd(), *argv]):
        parser.error("请传入单行命令；多行任务请保存成脚本再执行")
    with session() as view:
        return run(view, argv)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, KeyError, subprocess.TimeoutExpired) as exc:
        raise SystemExit(f"herd-run: {exc}") from exc
