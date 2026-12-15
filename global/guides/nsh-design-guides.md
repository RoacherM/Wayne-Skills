---
name: nsh-design-guides
description: '设计或评审 Native Shell (NSH) 应用的 TSX / Rust 界面。涉及桌面窗口、移动端、TUI、原生控件、布局、主题、动效、焦点和无障碍时使用。配合 nsh 处理界面代码。纯数据逻辑、构建排错或普通网页设计无需使用。'
---

# Native Shell 界面设计与评审

先说清用户在什么设备上要完成什么操作。沿着入口、操作、反馈、退出走一遍。改现有界面时先找相邻页面、主题和现有控件，保留用户已经熟悉的行为。只做评审时，给出复现条件、影响和建议。

## 先找对应的设计规范

以本技能目录里的 [Design Guides](references/design-guides.md) 为准。新页面和整体改版通读全文，局部调整先读 `Design thesis`、`Establish the app's design system first`、`Start from the task`，再按问题找章节。可以用 `rg -n '^#{2,3} ' references/design-guides.md` 查标题。

| 情况 | 重点章节 | 实际要检查的事 |
| --- | --- | --- |
| 新应用或新控件 | Components and composition、Visual language | 语义颜色、字号、间距、密度、各状态能否沿用同一套控件 |
| 窄窗、分栏、长内容 | Responsive windows、Designing data-heavy interfaces | 主操作是否可达，哪一栏收起，哪一块滚动，长名称如何查看完整内容 |
| 表单、菜单、弹层 | Forms and settings、Interaction states、Feedback and overlays | 提交和取消路径、焦点去向、错误恢复以及重复点击 |
| 文案、中文、本地化 | Interface language、Internationalization and platform fit | 文案能否说明操作结果和下一步，换成长译文后是否挤掉按钮 |
| 过渡、手势、动画 | Motion inventory、Reduced motion | 记录触发、属性、时长或弹簧、中断及减少动态效果时的表现 |

## 落到 NSH 控件

- 在应用主题定义色值，页面用 `bg-background`、`text-foreground`、`bg-primary` 等语义样式。先复用应用的 `ui` 层。新控件以 `nsh/base` 的 `Button`、`Input` 等为底，覆盖可见部件和状态。用可按的 `View` 仿按钮容易漏掉键盘操作和无障碍语义。
- 给输入框可见标签，图标按钮给可读名称。点击与回车走同一提交函数，函数内也要挡住空值和重复提交。失败时保留输入，指出具体字段或可重试的动作。空列表、首次加载、刷新、请求失败分别展示相应反馈。
- 桌面独立窗口明确 `minSize` 和 `maxSize`，按最小可读布局定数值。主窗口可在 `nsh.json` 的 `window` 中写入下面这组示例值。先用 `nsh` 技能核实版本与入口，避免重复声明主窗口。

```json
{
  "window": {
    "defaultSize": { "width": 720, "height": 480 },
    "minSize": { "width": 360, "height": 280 },
    "maxSize": { "width": 1440, "height": 1000 }
  }
}
```

- 用 `windowSize()` 或项目已有断点响应实际宽度。先收起检查器、缩短次要标签、把低频操作放入菜单。给列表和文档正文独立滚动空间。长文本下检查收缩、截断和焦点环，`flex-1` 本身不能保证这些都正常。
- 移动端检查安全区、软键盘遮挡、系统返回和触控目标。终端按字符格测试窄宽、中文宽字符、键盘导航和颜色降级。鼠标悬停出现的关键操作也要有键盘或触摸入口。
- 新增或改动屏幕时，按上游要求先在项目设计记录或 PR 中列出状态变化和动效，说明哪些变化即时完成。减少动态效果后仍应能看清结果。

## 验收

1. 用 `nsh/test` 验证提交、取消、恢复和返回。桌面显式传 `platform: "macos"` 等目标，覆盖最小窗口、典型尺寸、深浅主题和 `reducedMotion: true`。列表滚动后再操作一次，确认选中的仍是同一条数据。
2. 在 0.9.0 可用 `app.windowIds()` 确认桌面窗口，`app.layout("id:add")` 检查位置、尺寸、`hidden` 和 `clipped`，`app.accessibility("id:add")` 核对角色、名称及禁用状态。0.6.1 缺少这三项，用 `app.enabled`、`app.shows` 和实际交互验证行为，布局和读屏效果另验。
3. 在目标端检查文字裁切、对齐和真实输入。用 Tab、Shift+Tab、Enter、Escape 走完主流程，弹层关闭后焦点回到触发处。触屏用实际软键盘，TUI 在终端尺寸下检查。会占用用户键鼠的测试先沟通。
4. 对照 `Accessibility checklist`、`Finishing checklist` 和 `Design review checklist` 汇报实测环境、发现的问题与未验证项。无头断言只能证明测试覆盖到的行为。

控件 API、版本与调试参见 `nsh`。另可查[上游入口](upstream.md)、[官网设计规范](https://nsh.dev/docs/design-guides/)、[平台差异](https://nsh.dev/docs/platform-specific/)和[终端宿主](https://nsh.dev/docs/tui/)。
