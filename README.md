# 拾光旅馆（暂名）· 乐信圣文 AI Native 休闲游戏创作大赛

一款 H5 休闲叙事解谜游戏：一家旧城区小旅馆，每关一个 30 秒的整理小任务，50 关串成 5 段住客故事。

- 比赛截止：**2027-01-31**
- 当前状态：**50 关全部可玩（5 章）+ 结局屏 · 等真机试玩反馈**
- 交付物：可玩 H5 游戏 + 设计思路文档 + 迭代优化过程文档

## 目录说明

| 路径 | 装什么 | 谁来填 |
|---|---|---|
| `docs/` | 官方说明、需求、排期、设计文档、迭代文档 | 我写，你审 |
| `game/` | 游戏本体（HTML/CSS/JS + 50 关数据） | 我写（骨架阶段） |
| `game/levels/` | 关卡数据（JSON，脚本生成 + 校验） | 生成器 |
| `tools/` | 关卡生成器、难度校验器 | 我写 |
| `tools/prototype/` | 第 1 章纸上原型（10 关可玩）+ `check.js` 可解校验 + `simplay.js` 模拟试玩 + 模拟报告 | 已写好（2026-12-25 迁入 git） |
| `tests/` | 自动测试（全关可解、无死局、难度曲线） | 我写（外派优先） |
| `提交材料/` | 最终上交的成品与文档（按 [材料清单](提交材料/材料清单.md)） | 我备料，你点提交 |
| `.tmp/` | 临时区，**用完即删**，不进 git | — |

## 怎么跑

```bash
# 1) 电脑上起本地静态服务器（默认 8080，绑定双栈）
node tools/serve.mjs 8080

# 2) 手机同 WiFi 访问（把 IP 换成电脑的局域网地址）
#    http://<电脑局域网IP>:8080/
```

要给不在同一 WiFi 的手机（或直接发链接给评委看）：

```bash
# 3) 起一条临时公网隧道（无需账号），命令行会打印一个 https 地址
ssh -T -o StrictHostKeyChecking=no -R 80:127.0.0.1:8080 nokey@localhost.run

# 注意 1：转发目标必须写 127.0.0.1，不能写 localhost —— localhost 解析到 IPv6 ::1，
#         Node 只听 IPv4，隧道端就会回 502（本机实测踩过）。
# 注意 2：serveo.net 的匿名隧道只有 10 分钟，过时就断；localhost.run 的匿名域名会轮换，
#         但连接可以一直开着，适合试玩期间用。
# 注意 3：cloudflared 免账号 quick tunnel 在本机回 429（已下载在 D:\下载收件箱，没成功）。
```

自检（三件套，提交前必跑）：

```bash
node game/tests/smoke.mjs          # 五章 50 关存档/埋点/结构
node tools/independent_check.mjs   # 独立复核：装箱可解性（不用引擎代码）
node tools/gen/score.mjs ch5       # 难度曲线（峰值/末关缓冲）
```

## 正式部署（GitHub Pages）

仓库根目录的 `index.html` 是一个 0 秒跳转页，指向 `game/`，所以 **Pages 用「Deploy from a branch → main → / (root)」就能直接玩**，不需要 Actions：

1. 在 GitHub 建一个 **public** 仓库（Pages 免费版只支持 public），建空仓库，不要勾 README。
2. 本仓库加远端并推送：`git remote add origin <仓库地址>` → `git push -u origin main`
3. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，Branch 选 `main`、目录选 `/ (root)` → Save。
4. 等 1~2 分钟，地址是 `https://<你的用户名>.github.io/<仓库名>/`（会跳到 `…/game/`）。

> 注意：`docs/` 里有设计文档与迭代记录，**比赛材料公开没问题**；但别把 vault 的私人内容、真实住址证件放进这个仓库。

## 规则
- 代码我写，git 我管；你出思路和验收。
- 完成标准 = 测试跑过 + AI 互审（外派 codebuddy）+ 你听报告 + 文档齐。
