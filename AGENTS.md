# Wayne Skills

## pstack

用户选中的上游技能只通过 `skills/pstack` 提供。保留原文和内部依赖，不把内容并入其他个人技能，也不注册独立的全局快捷命令。

增减选项时核对 `skills/pstack/scripts/selection.mjs`、入口和用例。用 `node --test test/pstack.test.mjs test/installer.test.mjs` 验证同步和全局发现范围。
