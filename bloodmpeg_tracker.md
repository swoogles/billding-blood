# Bloodmpeg coverage tracker

Whether [`HarjjotSinghh/bloodmpeg`](https://github.com/HarjjotSinghh/bloodmpeg) (`bmpeg`) can replace
`ffmpeg`/`ffprobe` here. Every claim below was checked against the source, not the README or parity list,
at bloodmpeg commit `3921a51` (2026-12-28). Source paths below are inside that repository.

What we run is small and centralised: one helper file, `media/ffmpeg.blood`, and two workers,
`server/dance_making.blood` (Dance) and `server/discuss_making.blood` (Discuss). Six command shapes
come out of it. Each is mapped below.

## The two things asked up front

- **`-ar` (resample) — supported.** `-af FILTERS -ar HZ -ac CHANNELS` resamples and remixes
  (`app/options.blood` usage); `aresample=8000` is tested (`app/af_more_tests.blood`), and
  `app/audio.blood` treats `-ar` + `-ac 1` as the downmix path. So `-ar 8000 -ac 1` is fine.
- **`-c:v libx264` — accepted, mapped to the native encoder.** `-vcodec libx264` normalises to
  `-c:v h264` (`app/cli_args_tests.blood:32`). There is no x264 underneath: `libx264` is just a name
  for bmpeg's own H.264 encoder. Presets keep x264's names (`ultrafast`…`placebo`), and `-crf` is
  "like x264" but not x264's actual rate factor.

## Summary

| # | Command (`media/ffmpeg.blood`) | Worker | Verdict |
|---|---|---|---|
| 1 | `length_args` — probe duration | both | ✅ covered, needs one interface change |
| 2 | `samples_args` — mono f32 @ 8 kHz to stdout | Dance | ✅ covered (smoke test advised) |
| 3 | `mix_args` — shrink + song overlay, H.264 MP4 | Dance | ⚠️ one blocker + re-tune |
| 4 | `poster_args` — still frame, 480 wide | Dance | ✅ covered |
| 5 | `speech_args` — clean a voice turn to MP3 | Discuss | ❌ blocked |
| 6 | `concat_args` — join MP3s into an episode | Discuss | ❌ blocked (MP3) |

**Bottom line:** not a drop-in today. Dance's video is one small change away; Discuss is blocked on two
things (`afftdn`, and MP3 encoding which needs a C library). Details below.

---

## 1. `length_args` — probe duration ✅

```
ffprobe -v error -show_entries format=duration -of csv=p=0 <file>
```

bmpeg does ffprobe-style output (`app/ffprobe.blood`; usage: `-show_streams -show_format -show_packets
-of json|csv|default -select_streams -show_entries`), and `-v error` is accepted as a log level
(`app/cli_args.blood:162`, tested at `app/cli_args_tests.blood:25`).

- **Covered, with one change:** bmpeg is a *single* binary — there is no sibling `bmpeg-probe`. Both
  `media.ffprobe_of` and the hard-coded path at `server/dance_making.blood:122` derive `ffprobe` from the
  `ffmpeg` path. They would call `bmpeg` with the same flags instead of a second executable.

## 2. `samples_args` — mono f32 @ 8 kHz to stdout ✅

```
-hide_banner -nostdin -v error -filter_threads 1 -threads 1 -i <file> -vn -ac 1 -ar 8000 -f f32le -
```

- `-vn` ✓ (drop video); `-ac 1` ✓ (`-ac 1` mixes 3–8 channels down); `-ar 8000` ✓ (resample, see above);
  `-f f32le` output to `-` ✓ (raw PCM names are listed for output, and `-`/stdout is supported).
- `-hide_banner`, `-nostdin`, `-v error` all accepted. `-threads`/`-filter_threads` are **accepted but
  ignored** (bmpeg picks its own threads — see the note under #3).
- Verdict: covered. Advise a one-off byte-for-byte check against our current output before relying on it.

## 3. `mix_args` — shrink + song overlay, H.264 MP4 ⚠️

```
-vf scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',fps='min(30,source_fps)'
-c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p  -c:a aac -b:a 128k  -movflags +faststart
-filter_complex "[1:a]adelay…|atrim=start=…,asetpts=PTS-STARTPTS,apad=whole_dur=…,atrim=duration=…[song]"
```

- **scale expression — covered.** bmpeg's expression evaluator has `if`, `gt`, `min`/`max`, `lt`, `eq`
  (`app/expr.blood:100–157`), `scale` evaluates width/height expressions with `iw`/`ih` set and `-1`/`-2`
  aspect-preserving sides (`app/filter_parse.blood:11–12, 85–88`). Our `if(gt(iw,ih),…)`, `min(720,…)`,
  `-2` all hold.
- **`fps='min(30,source_fps)'` — NOT supported.** The `fps` filter parses its argument as a *plain rate*
  (`app/timing.blood:221–225`, via `timing_rate`), not an expression, and there is no `source_fps`
  variable. This expression **will be refused**, and it is applied to every Dance video (not just the
  song branch). Substitute `-r 30` (or `fps=30`); equivalent for phones (≥30 fps), but it would duplicate
  frames on a sub-30 fps source, which the current expression avoids.
- **Audio graph — covered.** `adelay`, `atrim`, `asetpts=PTS-STARTPTS`, `apad` are all in the `-af`
  filter set, and `apad` takes `whole_dur` (`app/af_more.blood:31`; `asetpts=PTS-STARTPTS` tested at
  `app/af_more_tests.blood:81`). Minor: our only-`adelay=…:all=1` form (the negative-offset branch) is
  seen in tests as plain `adelay=N`, so the `all=1` option is unverified — check it.
- **Video/audio codecs — covered with caveats.** `libx264`→native H.264 ✓, `-preset veryfast` ✓,
  `-crf 26` ✓, `-pix_fmt yuv420p` ✓ (the encoder's only mode is 8-bit 4:2:0). `-c:a aac -b:a 128k` ✓.
  `-movflags +faststart` ✓ (and MP4 output is made faststart anyway, `app/options.blood:340`,
  `app/mov_finish.blood:5`). `-map 0:v:0`, `-map 0:a:0?`, and a `-filter_complex` `[song]` output label ✓.
- **Caveats that are not blockers but need work:**
  - *Thread control is lost.* `-threads 1`/`-filter_threads 1` are accepted and ignored; bmpeg chooses
    its own threading. Our careful one-thread, low-priority, OOM-first-to-be-killed design (`media.run`'s
    `nice`/`oom_score_adj` wrapper) still applies at the process level, but single-thread isolation does
    not. A 720p recording is ~140 MB here, a phone 4K ~300 MB (`fly.toml`).
  - *CRF/preset are not x264's.* bmpeg's `veryfast` is ~4× slower than x264's, and the same CRF number
    does not give the same quality. Re-tune `-crf`/`-preset` and re-verify "every phone plays it, starts
    before it's all loaded".

## 4. `poster_args` — still frame, 480 wide ✅

```
-hide_banner -nostdin -v error -filter_threads 1 -y [-ss 1] -threads 1 -i <video> -frames:v 1 -vf scale=480:-2 <out>
```

All of it (`-ss` before `-i`, `-frames:v 1`, `scale=480:-2`, image output) is covered. ✅

## 5. `speech_args` — clean a voice turn to MP3 ❌

```
-af highpass=f=100:poles=2,lowpass=f=8000:poles=2,afftdn=nf=-25:nr=0.9:nt=w,
    agate=…,acompressor=…,silenceremove=…×3,loudnorm=I=-16:TP=-1.5:LRA=11
-c:a libmp3lame -q:a 2 <out>.mp3
```

- **`afftdn` (the FFT denoiser) is missing.** No audio denoiser exists; `app/filter_denoise.blood` is
  `hqdn3d`, a *video* denoiser. grep for `afftdn` across the tree returns nothing. This is the whole
  point of the "noise taken out" step — without it, a cleaned turn keeps its background noise.
- **The rest of the chain is present:** `highpass` ✓, `lowpass` ✓, `agate` ✓, `acompressor` ✓,
  `silenceremove` ✓, `loudnorm` ✓ (usage lists each). Not re-verified end-to-end: our exact
  `silenceremove` option surface (`start_periods`, `start_threshold`, `start_duration`, `stop_periods`,
  `stop_threshold`, `stop_duration`, `window`) may not all be honoured — `silenceremove` is "done" in
  parity but its scope is unstated.
- **MP3 encoding is the second blocker.** `-c:a libmp3lame` and `-q:a 2` are recognised names, but MP3
  *encode* resolves through `needs { mp3.Native }` (`app/opt_audio.blood:10`) — i.e. an external C
  library (lame) compiled in, opt-in. Decode is native pure Blood; encode is not in the default
  `make build`. Dropping ffmpeg would mean building with lame.

## 6. `concat_args` — join MP3s into an episode ❌ (shared MP3 blocker)

```
-f concat -safe 0 -threads 1 -i <list> -c:a libmp3lame -q:a 2 -y <out>.mp3
```

- The `-f concat [-safe 0] -i LIST` form, reading `file 'NAME'` lines, is in the usage and supported;
  `concat_list`'s output matches it. No issue there.
- It still re-encodes to MP3 (`libmp3lame -q:a 2`), so it inherits **the same lame opt-in blocker** as
  #5 — and so does the whole Discuss pipeline, which is MP3 end to end.

---

## Blockers, ranked

1. **`afftdn`** — Discuss loses its denoiser (`#5`). No workaround short of upstream adding an audio FFT
   denoiser.
2. **MP3 encode needs lame** (`#5`, `#6`) — the whole Discuss output is MP3. Requires a lame build
   dependency; confirm how `mp3.Native` is provided before betting on it.
3. **`fps=min(30,source_fps)` expression** (`#3`) — refused as written. Substitutable with `-r 30`, with a
   minor sub-30 fps regression.
4. **Thread/priority control** (`#2`, `#3`) — `-threads`/`-filter_threads` ignored; our memory-safety
   posture (one low-priority thread, OOM-first) needs re-thinking at the bmpeg level.
5. **CRF/preset fidelity** (`#3`) — re-tune and re-verify the dancers' output size and progressive-start
   behaviour.

## Code changes implied (if we ever switch)

- `media/ffmpeg.blood`: `ffprobe_of` and the Dance worker's sibling-path line point at `bmpeg` (single
  binary); replace `fps='min(30,source_fps)'` with `-r 30`; drop or map `-threads`/`-filter_threads`.
- Build/deploy: build bmpeg (Blood toolchain + clang) and lame into the Docker image; keep `FFMPEG=`
  semantics or rename the env/config key.
- Tests: `e2e/dance_making.cjs` and `e2e/discuss_making.cjs` also shell out to real `ffmpeg`/`ffprobe` to
  make fixtures and measure durations — they'd need a bmpeg path too (bmpeg supports `-f lavfi` `testsrc`
  and `sine`, so fixtures are still possible).

## Re-check on

bloodmpeg moves fast. Revisit this file when any of these lands: `afftdn` (or another audio denoiser),
first-class MP3 encode, expression support in `fps`, or usable thread control.
