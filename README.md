# Sim2MIDI

在 Windows 上把印刷数字简谱识别成可编辑的左右手乐谱，校对原有歌词，试听并导出分轨 MIDI、MusicXML。当前为本机运行的第一版原型，优先适配带竖向连谱线、规整小节线和中间歌词的钢琴双行数字谱。

## 快速开始

1. 使用 Windows x64 和 Python 3.11 至 3.14，确认终端中的 `python` 可用。
2. 双击 `Start.cmd`。首次运行会创建项目内虚拟环境并联网安装依赖，下载校验 [Dolce CLI v0.9.1](https://github.com/lodebar2026/dolce/releases/tag/v0.9.1)。若安装中断，可用 PowerShell 运行 `.\setup.ps1` 重试。
3. 浏览器打开本机工作室后，拖入 PNG 或 JPG，也可直接粘贴截图。多页按文件名中的数字排序。保持终端开启，退出时关闭终端或按 Ctrl+C。
4. 选中音符可查看原图局部，点“查看整页”放大核对。按数字键改单音，输入框用逗号降八度、单引号升八度，空格分隔和弦音，例如 `1, 3, 5,`。灰色音符延续前音。调整时值后查看拍数检查。
5. 逐字输入后按回车跳到下一音。整段填词从当前右手位置开始，跳过休止、延音和设为“不唱”的音。用下划线占一个不重新发字的音符位置。右手和弦可选演唱参考音。空格播放或暂停。支持单手试听、整小节循环和变速。
6. “保存工程”下载包含原图的 `.sim2midi` 文件。换曲或关闭前请手动保存。导出支持双手、单手及演唱参考 MIDI 和 MusicXML。演唱参考默认用右手和弦最上方的音，前奏、间奏和旋律需人工确认。

图片仅经本机回环地址送入识别进程，临时文件在请求结束后清理。不要公开包含原谱的工程文件或独立预览。默认忽略 `test/`、`output/`、`.local/` 和虚拟环境。

## 批量生成可离线查看的工程

把一首曲子的多页图片放入本地 `test/`，执行以下命令。

```powershell
.venv\Scripts\python studio.py test --output output
```

双击 `output/preview.html` 即可离线编辑、试听、导出，也可打开 `output/score.sim2midi`。导入新图片需从 `Start.cmd` 启动。输出目录中同名预览和工程会被覆盖。

## 实现和限制

- [Dolce](https://github.com/lodebar2026/dolce) 作为外部程序读取调号、拍号、速度和歌词。针对印刷双手谱，用 OpenCV 根据连谱线和小节网格恢复左右手，在各拍识别纵向叠音、上下八度点、时值线、附点及三连音。按歌词行的位置推断音字对应。灰色续音依赖原图的颜色约定。普通单行谱仅支持部分 Dolce 123 语法，显示主旋律预览。
- 双手路径针对规整、清晰、正向数字谱。复杂转调、临时变音、反复、声部交叉、不同字体、黑白续音和多段歌词仍需人工校对。拍数相符无法证明音高和文字无误。MIDI 在超拍时截断，少拍时留空，避免后续小节漂移。MusicXML 按双声部输出，不保留原排版。
- 桌面入口使用 Python 本地服务和浏览器，试听采用 Web Audio 合成音。尚未打包原生桌面程序。后续录音对齐、修音见 [#3](https://github.com/RightLoop/Sim2MIDI/issues/3)。
- 源码按仓库 LICENSE 许可。第三方 CLI、字库、模型和 Python 包适用各自许可，仓库不附带二进制文件和测试曲谱。

## 验证

```powershell
node --test tests/test_score.cjs
.venv\Scripts\python -m unittest discover -s tests -v
```

Node 仅用于开发测试。Python 测试含一组本机五页回归检查，依赖特定样谱的工程及对应导出 `output/score.mid`、`output/score.musicxml`。公开环境缺少这些文件时自动跳过。
