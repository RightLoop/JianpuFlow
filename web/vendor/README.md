# 钢琴音源与依赖 / Piano credits

## FreePats

The optional SoundFonts come from [FreePats acoustic pianos](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html). The app checks each downloaded archive against its SHA-256 before extraction. The original archives with their notices stay under `.local/piano/`. Extracted banks stay under `.local/soundfonts/`. Neither directory is shipped with JianpuFlow.

- [Salamander Grand Piano](https://freepats.zenvoid.org/Piano/SalamanderGrandPiano/) V3+20200602, Yamaha C5 recorded by Alexander Holm, FreePats SF2 conversion by Roberto. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). This SF2 has 16 stereo velocity layers. The conversion omits pedal and hammer noise and key-release string resonance. For playback the local server streams the needed layers, retaining the original tuning and stereo pairs. Sustain is approximated by extending note durations.
- [YDP Grand Piano](https://freepats.zenvoid.org/Piano/YDP-GrandPiano/) 20160804, Yamaha Disklavier Pro recorded by Zenph Studios for the OLPC project, Dr. Mikhail Krishtal, SF2 by Roberto. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- [Upright Piano KW](https://freepats.zenvoid.org/Piano/UprightPianoKW/) 20220221, Kawai upright sampled by Gonzalo and Roberto. [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

分享使用 Salamander 的导出时，可在作品说明中注明音色来源和所做处理。例如

> 钢琴音色使用 [Salamander Grand Piano](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html)（Alexander Holm 录制，Roberto 转制为 FreePats SF2，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 提供）。使用 JianpuFlow 渲染，调整了演奏力度、延音和混响。

Use the credits for your chosen piano and describe your actual edits. Other SF2 files have their own terms.

## Browser synthesizer

`piano-core.js` is a bundled, minified build of [spessasynth_core](https://github.com/spessasus/spessasynth_core) 4.4.16 and [stb-vorbis](https://www.npmjs.com/package/stb-vorbis) 0.0.8 by spessasus ([Apache 2.0](Apache-2.0.txt)), with Sean Barrett's stb_vorbis and [fflate](https://github.com/101arrowz/fflate) 0.8.3 ([MIT](fflate-LICENSE.txt)). No CDN or Node.js is needed at runtime.

To rebuild from the project root in PowerShell with Node.js and npm installed, run

```powershell
npm install --prefix .local/piano --ignore-scripts --no-audit --no-fund --save-exact spessasynth_core@4.4.16 stb-vorbis@0.0.8 fflate@0.8.3 esbuild@0.28.1
"export {SpessaSynthProcessor,SoundBankLoader,SpessaLog} from 'spessasynth_core';" | Set-Content -Encoding ascii .local/piano/entry.mjs
.local/piano/node_modules/.bin/esbuild.cmd .local/piano/entry.mjs --bundle --minify --global-name=PianoCore --target=es2022 --outfile=web/vendor/piano-core.js
```
