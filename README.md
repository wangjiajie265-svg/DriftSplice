# DriftSplice · 定长循环

**An exact duration, a sound you need to keep, and a join that also works in mono.** Search start positions and crossfade gains for a fixed-length environmental loop. Audition any cell, compare it to the same join without gain compensation and export float WAV. Chinese interface. One offline file, no upload or account.

[Download DriftSplice.html](https://github.com/wangjiajie265-svg/DriftSplice/releases/download/v0.1.0/DriftSplice.html) · [Mobile](docs/mobile.png) · [320 px](docs/narrow.png) · [Synthetic cases](docs/benchmark.csv)

![Waveform editor with a protected bell, two crossfade regions and a start-by-gain seam map](docs/preview.png)

## 先试一段海浪

1. 下载后用现代浏览器打开。示例是程序生成的 14 秒立体声，约第 6 秒有一声铃。默认保护 6.0–7.9 秒，循环正好 8 秒，首尾交叠 800 毫秒。
2. 在波形上拖出需要原样保留的片段，或直接输入起止时间。保留段要能完整放进未经淡化的部分。调整参数后点击「重新扫描」。
3. 热图横轴是源文件起点，纵轴是淡化中点的增益。灰黑格可能超过满幅。点格子试听任一可用组合，或回到推荐点。比较「普通」与「所选」，再勾选单声道检查折叠后的效果。
4. 默认只听接缝附近。关闭「只听接缝」可连续播放。导出始终使用所选曲线和源声道，试听音量、单声道监听和普通模式均不影响文件。JSON 报告记录每个网格点的参数和分段偏差，不含录音或文件名。

导入限制为 1–120 秒、64 MiB 以内、浏览器支持解码的单声道或双声道文件。解码时可能重采样，界面显示工作采样率。原样保留指解码后的浮点采样。成品为 32 位浮点 WAV。只在本地处理。热图衡量局部功率变化，节拍、语义、频谱连续性与听感仍需试听。

## Method

Let **L** be the requested number of output frames rounded at the working sample rate and **F** the crossfade length. For a source of N frames and protected interval [a,b), a legal integer start s satisfies

```
max(0, b-L) ≤ s ≤ min(N-L-F, a-F)
```

Without protection, only the buffer boundaries apply. DriftSplice samples up to 180 positions including the endpoints and tests seven gain curves. The Web Worker evaluates a finite grid. It makes no global optimum claim over every possible sample or curve.

For i in [0,F), blend x[s+L+i] into x[s+i]. Use t = i/(F−1), w = t²(3−2t), h = 4w(1−w). The output is

```
base[i] = (1-w) x[s+L+i] + w x[s+i]
y[i]    = base[i] (1 + gain h)
y[F:L]  = x[s+F:s+L]
```

The last output frame and the first are consecutive source frames x[s+L−1] and x[s+L]. The inner join at F has the same property. There is no time stretching. The protected samples are copied directly. Gains that would push a sample past full scale are excluded.

Each fade is divided into twelve blocks. For left, right and the arithmetic mono average, compare actual block power with a weighted reference averaging the two inputs' squared samples using w. Use a 10⁻⁷ power floor added to both means. The signed error is 10 log₁₀ of this ratio. The score combines maximum absolute error, 0.25 times mean absolute error and 0.15 times maximum head-to-tail power mismatch in dB. Lower scores are preferred. For mono files there is only one channel.

Only three power sums per channel and block are needed to evaluate all gains. Summing base², 2h base² and h² base² gives the coefficients of a quadratic in gain. Tests compare the score with a separate direct render. The unboosted reference is a smooth crossfade on the same ramp with gain zero.

## Reproducible experiment

The bundled 48 kHz example gives **0.45 dB** maximum absolute block error at the selected position compared with **3.41 dB** without compensation at the same position. Separately, [32 synthetic recordings](tools/bench.js) use 12 kHz for fast reproduction. The table averages each recording's worst absolute block error. The last column gives the unboosted baseline its own start search under the same scoring rule.

| Synthetic signal | Selected | Same start, plain | Independent start, plain |
|---|---:|---:|---:|
| Shore and bell | 0.62 dB | 3.29 dB | 2.92 dB |
| Noise | 0.36 dB | 3.10 dB | 2.82 dB |
| Modulated drone | 0.42 dB | 2.68 dB | 2.24 dB |
| Tone | 2.42 dB | 4.84 dB | 4.84 dB |

A strongly cancelling tone can still sound uneven. A power metric cannot guarantee perceptual continuity. The benchmarks cover synthetic fixtures and an internal baseline.

## Build and test

Use Node.js 22+ and Python 3.12. The release and core tests have no dependencies. Playwright is optional for the browser round trip.

```sh
python build.py
node --test tests/core.test.js
node tools/bench.js
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The browser test imports an exported WAV again while offline, checks stereo and length, compares protected samples, exercises playback and verifies five viewport widths. The core suite checks the entire protected range, every gain curve, invalid intervals, anti-phase inputs, silence and WAV interleaving.

## Related projects

[PyMusicLooper](https://github.com/arkrow/PyMusicLooper) explores music loop extraction. [Audio Loop Finder](https://github.com/juandejunin/audio-loop-finder) also searches for loop points. DriftSplice focuses on a fixed delivery length, a hard protected region and a visible stereo-plus-mono comparison at each candidate seam.

[MIT License](LICENSE)
