# JianpuFlow · Jianpu to MIDI and MusicXML

[中文说明](README.md) · [Windows download](https://github.com/RightLoop/JianpuFlow/releases/latest) · [Sample score](examples/paper-kite.json) · [Contribute](CONTRIBUTING.md)

JianpuFlow is a local editor for **Jianpu**, the numbered musical notation also known as 简谱. It uses optical music recognition (OMR) to turn printed score images into editable notes. Check the notes against the original, listen to either piano hand, and export separate MIDI tracks or a MusicXML score.

![Jianpu editor showing a two-hand piano score, lyrics and a crop of the source page](docs/score-editor.png)

## Play a score

For a quick preview, open `docs/index.html` from the extracted folder. Click any note to hear the melody from that lyric. The demo plays offline in your browser without Python.

1. On Windows x64, install Python 3.11–3.14 and check that `python` runs in a terminal. Extract the **Windows.zip** package from the [latest release](https://github.com/RightLoop/JianpuFlow/releases/latest) and double-click `Start.cmd`. The first launch downloads dependencies. Keep the terminal open while using the app.
2. The interface is in Chinese. Choose **打开工程** (Open project) and select [examples/paper-kite.json](examples/paper-kite.json) from the extracted folder. This four-bar example was written directly as notes. It contains no recording.
3. Press **Space** to play or pause. Click a note to edit it. Choose **导出乐谱** (Export score) for two-hand MIDI, either hand alone, the vocal melody, or MusicXML.
4. Choose **保存工程** (Save project) to download a `.jianpuflow` project. Older `.sim2midi` projects still open. Use **退出** (Exit) and **确认退出** (Confirm) to stop the local server.

For your own scores, drag in PNG or JPG images. Name the pages in reading order. Recognition works best on upright, printed two-hand piano Jianpu with aligned bar lines, a brace and lyrics between the rows. Single-line support is limited. Check repeats, ties, key changes and multiple verses by hand.

## Play sampled pianos and export stereo WAV

Start the local studio, open a score and click **音色与音效**. Choose **自然钢琴** to install Salamander Grand Piano once (296 MiB download, about 1.18 GiB unpacked). Until a bank is available the editor uses the basic synth. Other presets use Kawai Upright Piano KW or Yamaha Disklavier Pro. A standalone HTML file can load a local SF2 with **打开本地 SF2**. Choose the file again after reopening the project.

Adjust both hands, dynamics, sustain, stereo width, room, EQ and compression while listening. **保存为我的预设** saves a default for new scores. Choose **导出 WAV** to render the full score or one part to stereo PCM at 44.1 or 48 kHz, 16 or 24 bit. Dry export keeps dynamics, sustain and hand levels. Piano export excludes recorded vocals. See [bank credits and licenses](web/vendor/README.md) before sharing your render.

## Align lyrics from SRT

Click **待核对** to review recognition warnings. Select a location, compare the note against the source, and choose **确认无误** to accept it or **有误，去修改** to correct it. Save the project to retain review progress. Editing a confirmed note reopens its review.

Reimport the images to see the printed syllable highlighted in the original score. Choose **导入 SRT** or drop a subtitle file into the score editor. The preview uses the score tempo, printed positions and matching words to estimate timing. You can also set a time offset or align the first syllable to a selected melody note. Review each line before applying changes. Incomplete lines are unchecked by default. The importer works best with single-language Chinese subtitles. Recheck long melismas and repeated sections, then realign any existing recording.

## Try pitch correction with synthesized notes

Open **人声修音** (Vocal tuning) and click **试听合成示例** (Try synthesized audio). Switch between **原声** (Original) and **修后** (Corrected). The app generates the sound from the melody. The green bars show target pitches, orange tracks the input and blue tracks the corrected output.

![Pitch comparison using synthesized notes from Paper Kite](docs/pitch-editor.png)

For a solo vocal, use a dry WAV recording up to 72 MB and 10 minutes. Optional Mandarin lyric alignment requires a one-time download. From the project folder, run `powershell -ExecutionPolicy Bypass -File .\setup-lyrics.ps1`, then start the app. Without the model, alignment uses pitch and timing. Review uncertain notes before exporting a 16-bit PCM WAV.

Stereo input stays stereo in playback and export. The app analyzes one vocal melody and applies the same timing and pitch adjustments to both channels. Use separate tracks for different singers or accompaniment. Mono input stays mono. Inputs with more than two channels are mixed down to mono.

Processing runs on your computer. Saved projects can embed source pages and the original audio. Keep personal projects out of public issues and pull requests.

## Help improve recognition

[Report a mismatch](https://github.com/RightLoop/JianpuFlow/issues/new?template=recognition.md) with a measure number, hand, expected notes and actual result. You can use a short sequence you wrote yourself. For code or documentation, see [the contribution guide](CONTRIBUTING.md) and [good first issues](https://github.com/RightLoop/JianpuFlow/labels/good%20first%20issue).

The project uses the [MIT license](LICENSE). External dependencies, including [Dolce](https://github.com/lodebar2026/dolce) and the optional [sherpa-onnx Mandarin model](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models), have their own licenses.
