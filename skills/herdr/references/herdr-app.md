# Herdr.app：在用户看得到的地方工作

**当前对话占满左列，右列从上到下排任务，底部是共用 Terminal。** 只用 `herdr-app` 管布局，`hc` 管终端。使用和 `herd` 相同的两个命令，避免不同 Agent 各自拼布局。下文 `H` 指向同仓 `herd` 的 `bin`，本机通过 `herdr` 软链定位：`H="$(realpath "$HOME/.agents/skills/herdr")/../herd/bin"`。

## 只跑命令，不启动 Agent

在要执行的目录调用 `"$H/herd-run" -- npm test`。第一次会在右侧开一个 zsh，以后都复用这一格。脚本、构建、测试、安装、验收都在这里前台跑。主会话和 Worker 能看到返回值，用户能看到命令、实时输出和退出码，能向上翻记录。不要在后台跑完再把日志尾部贴到窗口。

- 直接传程序和参数。多行任务保存为脚本后 `"$H/herd-run" -- bash path/to/test.sh`。管道示例：`"$H/herd-run" -- bash -o pipefail -c 'npm test 2>&1 | tee test.log'`。不要把密钥放进可见命令。
- 如果 Terminal 正忙、有人正在输入、结果未知或不是本页创建的，先查 `hc get --json <ID>`、`hc read --lines 60 <ID>`。不抢占、不重复提交、不在别处悄悄执行。若缺少脚本，说明需要同仓的 `herd` skill。

## 用户要求开 Agent 时

1. 原窗口是协调者。先列出预期、能推翻它的反例和可复验的通过条件，给 Worker 一手材料（路径、版本、会话 ID）。仅需一个 Worker 时右上做事、右下跑命令。用户指定 Reviewer 时排在实现者下面、Terminal 上面，独立审核一次冻结的改动。
2. 读同仓 [`herd/SKILL.md`](../../herd/SKILL.md) 的任务书和分屏流程。即使只有一个 Worker，也只在 `roster.json` 里填这一人。`"$H/herd-layout" "$P"` 预览，`"$H/herd-layout" "$P" --apply` 创建并绑定。核对后才发 `[start]`。不要再用启动参数、手工键入或群发重复派工。
3. 继续旧任务时，先看本页的绑定和原帖。复用原 Worker 和 Terminal。若用户指定的是已有非 Herd 分屏，先核实目标、前台程序和空闲状态，再按用户要求操作，不擅自纳入团队。
4. 结果走公告板和报告文件。子窗口不能向左屏 `hc send`，会把用户没打完的话一起提交。主会话读报告、核对原始证据，在右下角复跑验收。汇报实测结论、反例、未覆盖边界和需要用户决定的取舍。

## 定位、排错与收屏

`herdr-app ls` 里按自己的 `$HC_TERMINAL_ID` 匹配 `spaces[].tabs[].terminals[].terminal`，同一条的 `pane` 才是分屏 ID。`focused_pane` 会随用户点击改变，不能用来认领主会话。未经用户指定，不新建 Tab、切换别人的窗口或关闭已有分屏。

用户只要一个空白分屏时，用 `herdr-app do pane.split --direction right --pane <本页主分屏ID>`。不要把手工开的普通 shell 当作可自动输入的 Herd Terminal。收屏只关自己创建且确认过身份的 Worker，Terminal 留给用户翻看。
