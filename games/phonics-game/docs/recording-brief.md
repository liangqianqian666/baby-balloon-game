# 原始录音说明（滑滑梯拼读 · 音素 + 整词）

> 把下面英文部分整段转给录音者即可（约 4 分钟录完，不需要剪辑）。录音顺序与 `tools/prepare-audio.py` 的切段顺序一一对应，**不要改顺序、不要改名、不要剪辑**。

## For the teacher (copy-paste)

```text
PHONICS SOUND RECORDING — quick brief (about 4 minutes)

Goal: short, clean clips of single English sounds (phonemes) for a children's phonics game.

Please record alone in a quiet room with your phone's built-in recorder
(iPhone: Voice Memos; Android: Recorder). One single recording is perfect.
- No background noise: no music, TV, fan, wind, or other people talking. Stay indoors and close the door if you can.
- Send the original file (AirDrop / email / WeChat file) — please not a compressed WeChat voice message.
- Hold the phone about 20 cm from your mouth (don't cover the mic), normal speaking volume, no headphones. Keep the phone still while recording.
- Use your natural English accent; keep the same voice and distance for every clip.
- Start the recording, wait 2 seconds in silence, then read the list below in the exact order.
- VERY IMPORTANT: say only the SOUND, not the letter name, and do not add "uh" after a consonant.
  Good: /k/ = a short, clean "k" burst.   Bad: "kay", "kuh".
  Good: /æ/ = the vowel inside "cat".     Bad: "ay", "ah".
- Say each sound TWICE, with about 1 second of silence between the two takes, then pause
  about 1.5 seconds and go to the next line.
- If a take goes wrong, just record that line again after a pause — no need to edit or delete.

PART 1 — 15 sounds (in this order)
 1. /æ/  short a, as in "cat" — the vowel sound inside cat / hat (hold it about half a second)
 2. /ɪ/  short i, as in "pig" — the vowel inside pig / sit (not "eye", not "ee")
 3. /k/  as in "cat" — short clean k, no vowel after it (not "kay", not "kuh")
 4. /h/  as in "hat" — a gentle breathy h (not "aitch", not "hay")
 5. /b/  as in "bat" — short clean b, no vowel after it (not "bee", not "buh")
 6. /r/  as in "rat" — the r sound only, no vowel (not "are")
 7. /t/  as in "tap" — short clean t, no vowel after it (not "tee", not "tuh")
 8. /n/  as in "nap" — "nnn", no vowel after it
 9. /f/  as in "fan" — "fff" (blow air), no vowel after it
10. /m/  as in "man" — "mmm", lips closed, no vowel after it
11. /p/  as in "pan" — short clean p, no vowel after it (not "pee", not "puh")
12. /v/  as in "van" — "vvv", no vowel after it
13. /g/  as in "pig" / "big" — hard g as in "go", no vowel after it (not "jee", not "guh")
14. /d/  as in "dig" — short clean d, no vowel after it (not "dee", not "duh")
15. /w/  as in "wig" — "w" with rounded lips, no vowel (not "double-u")

PART 2 — 18 whole words (same recording, same voice)
Say each word once, naturally and clearly, about 1.5 seconds apart:
cat, hat, bat, rat, can, fan, man, pan, van, pig, big, dig, wig, fig, map, cap, nap, tap

That's everything — please don't rename, cut or process the files; we will do the trimming
and editing. Thank you!
```

## 收到录音后（我们做）

1. 把原始文件（如 `原始录音.m4a`）放到本机任意位置；先在游戏目录跑 dry-run 看切段：
   ```bash
   python3 tools/prepare-audio.py <原始录音> --dry-run
   ```
   期望切出 **48 段**（15 音素 × 2 遍 + 18 整词）。段数不对先调 `--silence-db` / `--min-silence` 再看 dry-run。
2. 音素默认取第 1 遍；某音素要取第 2 遍就加 `--picks 1,2,1,...`（15 个数，对应上面 15 个音素的顺序）。正式落库：
   ```bash
   python3 tools/prepare-audio.py <原始录音> [--picks ...]
   ```
   产物：`assets/voices/phonemes/<音素 id>.mp3`（15 个）与 `assets/voices/words/<词条 id>.mp3`（18 个）。
3. 生成试听页逐条试听：
   ```bash
   node tools/preview-audio.js
   ```
   打开游戏目录下的 `_preview.html`（已 gitignore，不要提交）。
4. 试听要点：音素无字母名、无 schwa 尾音（尤其 /k/ /t/ /p/ /b/ /d/ /g/），/æ/ 与 /ɪ/ 不走样，整词清晰。之后跑全部单测。
