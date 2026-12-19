# JianpuFlow 简谱有声 · 简谱识别与简谱转 MIDI

把印刷的**数字简谱图片**转成可编辑、可播放的乐谱。你可以对照原图改音符和歌词，单独听钢琴左手或右手，再导出**双手分轨 MIDI** 或 **MusicXML**。如果手边有清唱录音，还可以按谱修音，导出 WAV。

[下载 Windows 版](https://github.com/RightLoop/JianpuFlow/releases/latest) · [打开示例文件](examples/paper-kite.json) · [参与开发](CONTRIBUTING.md) · [反馈问题](https://github.com/RightLoop/JianpuFlow/issues/new/choose) · [English](README.en.md)

JianpuFlow converts **Jianpu (numbered musical notation)** images to MIDI and MusicXML. Edit lyrics, practice each piano hand separately, or tune a solo vocal against the score. Runs locally on Windows.

![JianpuFlow 双手简谱编辑器，左侧显示旋律、歌词和左手伴奏，右侧对照原谱修改音符](docs/score-editor.png)

## 先试一首《纸风筝》

解压后，双击 `docs/index.html` 就能在浏览器里试听。点任意音符，从对应的歌词开始播放。这个介绍页可以离线打开，无需安装 Python。

1. 从[发布页](https://github.com/RightLoop/JianpuFlow/releases/latest)下载名称以 `-Windows.zip` 结尾的压缩包，解压后双击 `Start.cmd`。需要 **Windows x64 和 Python 3.11–3.14**，首次启动会联网安装依赖。
2. 在工作室点“打开工程”，选择压缩包解压目录下的 [examples/paper-kite.json](examples/paper-kite.json)。这是直接用音符编写的四小节示例，包含右手旋律、左手伴奏和逐字歌词。
3. 按空格播放，试试“左手独奏”。想把伴奏放进编曲软件，点“导出乐谱”并选择“钢琴左手 · MIDI”。
4. 想听修音效果，打开“人声修音”，点“试听合成示例”，切换“原声”和“修后”。示例音频由程序根据前 18 个音现场合成，工程里没有人声录音。

<details>
<summary>查看合成音的音高对照图</summary>

![目标音、合成原声与修后音高曲线](docs/pitch-editor.png)

</details>

## 哪些谱适合用它？

最适合清晰、正向的钢琴双手简谱，左右手有连谱线，小节线规整，歌词排在两行之间。单行简谱目前只支持部分主旋律识别。复杂反复、转调和多段歌词建议逐处核对。图片识别和录音处理都在本机完成。

## 一起改进 JianpuFlow

- **用谱子的人**可以[报告识别错误](https://github.com/RightLoop/JianpuFlow/issues/new?template=recognition.md)。写清第几小节、哪只手、应当是什么音，就能帮助复现。欢迎用自己编写的几颗音符举例。
- **写代码或文档的人**可以从[适合首次参与的任务](https://github.com/RightLoop/JianpuFlow/labels/good%20first%20issue)开始。[贡献指南](CONTRIBUTING.md)列出了各模块的入口和测试方法。欢迎用中文或英文交流。

项目采用 [MIT 许可证](LICENSE)。请勿在公开反馈里附上私人录音或含有原曲资料的工程。

## 用自己的简谱图片生成 MIDI

1. 使用 Windows x64 和 Python 3.11 至 3.14，确认终端中的 `python` 可用。
2. 双击 `Start.cmd`。首次运行会创建项目内虚拟环境并联网安装依赖，下载校验 [Dolce CLI v0.9.1](https://github.com/lodebar2026/dolce/releases/tag/v0.9.1)。若安装中断，可用 PowerShell 运行 `.\setup.ps1` 重试。
3. 浏览器打开本机工作室后，拖入 PNG 或 JPG，也可直接粘贴截图。多页按文件名中的数字排序。使用期间保持终端开启。
4. 选中音符可查看原图局部，点“查看整页”放大核对。按数字键改单音，输入框用逗号降八度、单引号升八度，空格分隔和弦音，例如 `1, 3, 5,`。灰色音符延续前音。调整时值后查看拍数检查。
5. 逐字输入后按回车跳到下一音。整段填词从当前右手位置开始，跳过休止、延音和设为“不唱”的音。用下划线占一个不重新发字的音符位置。右手和弦可选演唱参考音。空格播放或暂停。支持单手试听、整小节循环和变速。
6. “保存工程”下载包含原图的 `.jianpuflow` 文件。换曲或关闭前请手动保存。下次可以直接将工程拖到 `Start.cmd` 上打开。导出支持双手、单手及演唱参考 MIDI 和 MusicXML。演唱参考默认用右手和弦最上方的音，前奏、间奏和旋律需人工确认。

图片仅经本机回环地址送入识别进程，临时文件在请求结束后清理。不要公开包含原谱的工程文件或独立预览。默认忽略 `test/`、`output/`、`.local/` 和虚拟环境。

旧版 `.sim2midi` 工程可以直接打开，保存时会下载新的 `.jianpuflow` 文件，原文件保留。命令行也可用 `.\jianpuflow.cmd --project 路径\曲目.jianpuflow` 打开工程。

## 保存与退出

点右上角“退出”会暂停试听。需要保留修改时，点“保存工程”并确认浏览器已下载文件，再点“确认退出”。这会停止本次启动的本机服务，连接它的其他标签页也会断开。正在识别时请等任务结束再试。出现“工作室已退出”后即可关闭标签页。

单独关闭标签页不会停止服务。若已关掉页面，也可在启动窗口按 Ctrl+C 停止服务，终端退出不会保存工程。直接打开的离线 HTML 没有本机服务，保存后关页即可。

## 批量生成可离线查看的工程

把一首曲子的多页图片放入本地 `test/`，执行以下命令。

```powershell
.venv\Scripts\python studio.py test --output output
```

双击 `output/preview.html` 即可离线编辑、试听、导出，也可打开 `output/score.jianpuflow`。`output/vocal.html` 会直接打开修音示例。导入新图片需从 `Start.cmd` 启动。输出目录中同名预览和工程会被覆盖。

## 根据简谱给清唱修音

1. 在乐谱里确认右手的演唱参考音，将不唱的伴奏标为“不唱”。点“人声修音”。没有录音时可先点“试用合成示例”，用谱中最多 18 个参考音合成一段音高略有偏差的旋律。
2. 默认从有歌词的第一个音到最后一个音。录音只唱副歌时请先选择对应那一遍的首尾音。还可以手动设定移调和录音时间范围。
3. 拖入单人干声，推荐 WAV，限 72 MB、10 分钟。单声道和双声道录音都可以直接导入。本机工作室检测到谱面有汉字时默认自动识别普通话歌词、匹配演唱调性并以 70% 强度修音。没有安装模型、使用独立 HTML 或关闭自动识别时，按音高与节奏估计位置和八度。若识别文字与乐谱差异过大，先检查首尾音和录音范围再重新对齐。
4. 绿色表示目标音，橙线表示原声，蓝线表示对修后音频重新检测得到的音高。点歌词听选段，校对起止时间或保留原声。强度 0% 完全旁路。对齐不准时先缩短选区再试。
5. 导出 WAV 时，双声道输入保留左右声道，单声道输入仍为单声道。文件为 16 位 PCM，与解码结果等长。超过两个声道的录音会合为单声道。保存的工程包含原始录音和已应用的参数，重新打开时会重新计算修音。修改目标旋律、节拍或歌词后请重新对齐。请勿将私人音频工程提交到公开仓库。

双声道录音适合同一位歌手的立体声干声。分析音高与歌词时使用单声道参考信号，试听和导出时分别处理左右声道，两边共用相同的修音时间点和音高调整量。若左右声道分别录了不同歌手或独立伴奏，请先分轨处理。旧工程只要保留着原始双声道录音，重新打开即可导出立体声。

### 可选的普通话歌词对齐

在项目目录中运行一次 `powershell -ExecutionPolicy Bypass -File .\setup-lyrics.ps1`，联网安装 ONNX Runtime 和 [sherpa-onnx 的普通话 Zipformer CTC 小模型](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)。随后用 `Start.cmd` 启动。识别时，浏览器将单声道采样交给本机服务，识别过程无需联网。同一段录音调整选区时可复用内存中的识别结果。离线 HTML 可以试听已保存的结果。

按谱面歌词与识别字的先后顺序匹配，估计每个字的时间和整体移调，保留谱面原词。星号表示识别结果与谱面不同或缺失，同音字也会被标记。建议从有歌词的音开始，按一字一音录入，拖腔的续音留空。连续四个以上无词音暂按伴奏处理。重复段落、长转音、混有伴奏或临时改词时请核对位置。重新对齐会替换逐音校对结果，请先保存工程。

两种模式都用 YIN 估计基频，用音高同步叠加调整稳定音的中心音高，单次最多移动 3.5 个半音。对音高不稳或缺乏有声帧的音保留原声。重新检测后偏差增加超过 10 音分的音会自动回退。界面统计包括有可靠测量且未手动跳过的带词音和续音。

## 实现和限制

- [Dolce](https://github.com/lodebar2026/dolce) 作为外部程序读取调号、拍号、速度和歌词。针对印刷双手谱，用 OpenCV 根据连谱线和小节网格恢复左右手，在各拍识别纵向叠音、上下八度点、时值线、附点及三连音。按歌词行的位置推断音字对应。灰色续音依赖原图的颜色约定。普通单行谱仅支持部分 Dolce 123 语法，显示主旋律预览。
- 双手路径针对规整、清晰、正向数字谱。复杂转调、临时变音、反复、声部交叉、不同字体、黑白续音和多段歌词仍需人工校对。拍数相符无法证明音高和文字无误。MIDI 在超拍时截断，少拍时留空，避免后续小节漂移。MusicXML 按双声部输出，不保留原排版。
- 桌面入口使用 Python 本地服务和浏览器，乐谱试听采用 Web Audio 合成音。尚未打包原生桌面程序。
- 源码按仓库 LICENSE 许可。第三方 CLI、字库、模型和 Python 包适用各自许可，示例《纸风筝》的音符、文字及配图随本项目一起提供。第三方模型和个人测试资料不随仓库分发。

## 验证

```powershell
node --test tests/test_score.cjs tests/test_vocal.cjs tests/test_matching.cjs tests/test_player.cjs
.venv\Scripts\python -m unittest discover -s tests -v
```

Node 仅用于开发测试。Python 测试含一组本机五页回归检查，依赖特定样谱的工程及对应导出 `output/score.mid`、`output/score.musicxml`。公开环境缺少这些文件时自动跳过。
