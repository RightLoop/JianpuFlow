# 参与 JianpuFlow / Contributing

[中文首页](README.md) · [English overview](README.en.md) · [适合新人的任务 / Good first issues](https://github.com/RightLoop/JianpuFlow/labels/good%20first%20issue)

## 第一次参与，可以从一个小节开始

- **会看谱**　[报告识别偏差](https://github.com/RightLoop/JianpuFlow/issues/new?template=recognition.md)。例如“第 2 小节左手，第 3 拍应是低八度 5，识别成了中音 5”。补上调号和拍号，通常比整页截图更好定位。
- **会使用 MIDI**　打开[四小节示例](examples/paper-kite.json)，导出双手 MIDI，在常用编曲软件中检查左右手和歌词。如果发现错位，写明软件版本和第一个发生偏差的位置。
- **想改文档或界面**　按首页步骤试用，指出卡在哪一步、当时看到了什么，以及希望看到的说明。也可以直接提交措辞修改。
- **想写代码**　查看[现有问题](https://github.com/RightLoop/JianpuFlow/issues)，或用一小段原创音符为边界情况写测试。

公开内容请使用原创的短谱例、合成音或文字描述。工程和离线预览可能内嵌完整的曲谱与录音。提交前检查差异和附件，避免公开个人文件、路径和未经授权的作品。

## 从哪里开始改 / Code map

| 任务 / Task | 入口 / Files |
| --- | --- |
| 双手谱识别、时值和歌词 / Recognition | [recognize.py](recognize.py) · [score_lyrics.py](score_lyrics.py) |
| SRT 字幕对齐 / Subtitle alignment | [web/subtitles.js](web/subtitles.js) · [web/subtitle-ui.js](web/subtitle-ui.js) |
| 时间轴、MIDI、MusicXML / Timeline and export | [web/score.js](web/score.js) |
| 乐谱编辑和播放 / Editing and playback | [web/app.js](web/app.js), [web/player.js](web/player.js) |
| 普通话识别与歌词对齐 / Mandarin alignment | [lyrics.py](lyrics.py), [web/matching.js](web/matching.js) |
| 基频与修音 / Pitch tracking and correction | [web/dsp.js](web/dsp.js), [web/vocal.js](web/vocal.js) |
| 启动、导入和退出 / Local server | [studio.py](studio.py) |

## 本地验证 / Local checks

在 Windows 上运行 `Start.cmd` 安装依赖。只改 JavaScript 算法时，可以用 Node.js 直接运行相应测试。

```powershell
node --test tests/test_score.cjs tests/test_vocal.cjs tests/test_matching.cjs tests/test_player.cjs tests/test_subtitles.cjs tests/test_review.cjs tests/test_piano.cjs
.venv\Scripts\python -m unittest discover -s tests -v
```

部分回读测试使用本机私有样谱，公开环境没有对应文件时会跳过。新增测试请尽量使用合成数据，方便其他人复现。

从最新的 `main` 创建分支，每次提交聚焦一个问题。提交 Pull Request 时说明改了什么、如何验证，以及相关 issue 编号。纯文档修改检查链接和操作步骤即可。

## English

Issues and pull requests in English or Chinese are welcome. A precise example helps even if you do not write code. For recognition errors, give the measure, piano hand, time signature and expected versus observed notes. For playback or export errors, include the first point where timing diverges.

Use the code map above to find the relevant module. Branch from the latest `main`, make one focused change and describe how you verified it. Run the relevant checks above. JavaScript tests only need Node.js. Run `Start.cmd` on Windows to install Python dependencies. Tests that require private local fixtures skip automatically.

Use original miniature scores or synthesized data for public examples. Saved projects and standalone previews can contain entire source images and recordings. Review the diff and attachments for personal data before posting.
