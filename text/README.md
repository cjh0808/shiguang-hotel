# text/ —— 剧情文案区

| 文件 | 说明 |
|---|---|
| `story.json` | 全部 63 个故事文本槽位（50 关过关句 + 5 张章卡 + 结局屏 3 段）。**写作模型只改这一个文件。** |

## 怎么用

```bash
node tools/gen/text.mjs list                    # 看全部槽位与现值
node tools/gen/text.mjs apply text/story.json   # 回填（先校验再落盘，不合法直接报错）
```

交接给外部写作模型时，发 `docs/13_剧情写作交接文档.md`（自包含）+ 这份 `story.json`。

## 规矩（会硬校验）

- 每个值单行、**不能含英文单引号 `'`**、不能为空、不超字数（过关句 60 / 章卡标题 24 / 卡正文 48 / 结局 24·90·48）。
- 只能改 `wins` / `cards` / `finale` 里已存在的键；写成子集也可以，没写的保持原样。
- 回填后跑 `node game/tests/smoke.mjs` 与 `node tools/independent_check.mjs`，都 OK 才算完。
