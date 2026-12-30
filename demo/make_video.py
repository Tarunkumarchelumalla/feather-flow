"""Turns a filmed strip of the screen into a square video and a GIF. Only the app's bar and the chat box are kept.
python demo/make_video.py strip.mp4 voice.wav voice_starts_at_seconds output_name [--link github.com/you/repo]"""
import argparse, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
a = argparse.ArgumentParser(); a.add_argument("strip"); a.add_argument("voice"); a.add_argument("at", type=float); a.add_argument("out"); a.add_argument("--link", default="")
a = a.parse_args()
W, S, FPS = 792, 1080, 30
H = int(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=height", "-of", "csv=p=0", a.strip], capture_output=True, text=True, check=True).stdout)
INK, GOLD, PAPER, DIM = (18, 16, 26), (242, 167, 27), (244, 241, 234), (170, 163, 184)
font = lambda n, size: ImageFont.truetype(f"C:/Windows/Fonts/{n}.ttf", size)
def text(d, y, t, f, c): d.text(((S - d.textlength(t, font=f)) / 2, y), t, font=f, fill=c)
def rounded(size, r):
    m = Image.new("L", (size[0] * 3, size[1] * 3)); ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] * 3 - 1, size[1] * 3 - 1), r * 3, fill=255); return m.resize(size, Image.LANCZOS)
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.strip, "-vf", f"fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
frames = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
base = Image.new("RGB", (S, S), INK); d = ImageDraw.Draw(base)
text(d, 120, "Feather Flow", font("segoeuib", 84), PAPER); text(d, 236, "Hold a button. Speak. It types anywhere.", font("segoeui", 40), DIM)
text(d, 900, "Runs on your PC, no cloud. 71 MB.", font("seguisb", 36), PAPER); text(d, 955, "Speech model: TinyASR by Telegram", font("segoeui", 28), DIM)
K, P = 1.29, 2.1
def place(img, crop, box, r, y, bottom=False):
    part = crop.crop(box); size = (round(part.width * K), round(part.height * K)); part = part.resize(size, Image.LANCZOS)
    img.paste(part, ((S - size[0]) // 2, y - size[1] if bottom else y), rounded(size, round(r * K)))
def compose(f):
    img, src, c = base.copy(), Image.fromarray(f), W // 2
    # The pill changes size, so find it: its ink is slightly violet, while what is around it is neutral grey.
    z = f.astype(int); ink = (z[..., 2] - z[..., 0] > 4) & (z.max(axis=2) < 70)
    xs = np.flatnonzero(ink[50:58, c - 130:c + 130].sum(axis=0) >= 5); ys = np.flatnonzero(ink[10:68, c - 6:c + 6].sum(axis=1) >= 5)
    if len(xs) and len(ys):
        w, h = max(24, 2 * max(abs(xs[0] - 130), abs(xs[-1] - 129))), 66 - (ys[0] + 10)
        h = 24 if h < 28 else 44 if h > 38 else h; w = 236 if h == 44 and w > 200 else max(w, h)
        part = src.crop((c - w // 2, 66 - h, c + w // 2, 66)); size = (round(part.width * P), round(part.height * P)); part = part.resize(size, Image.LANCZOS)
        img.paste(part, ((S - size[0]) // 2, 450 - size[1]), rounded(size, size[1] // 2))
        # The plume rises above the pill: lift it off the darker background by its brightness.
        if h == 44:
            above = f[0:22, c - w // 2:c + w // 2]; a_ = np.clip((above.min(axis=2).astype(float) - 70) * 2, 0, 255).astype(np.uint8); big = (size[0], round(22 * P))
            img.paste(Image.fromarray(above).resize(big, Image.LANCZOS), ((S - big[0]) // 2, 450 - size[1] - big[1]), Image.fromarray(a_).resize(big, Image.LANCZOS))
    col = f[:, 22].mean(axis=1); y = H - 25
    while y > 72 and col[y - 1] > 36: y -= 1                                                      # the chat box grows upwards
    place(img, src, (12, y, 780, H - 8), 16, 760, True)
    return img
end = Image.new("RGB", (S, S), INK); d = ImageDraw.Draw(end)
icon = Image.open(__import__("os").path.abspath(__file__).replace("\\", "/").rsplit("/", 2)[0] + "/assets/icon.png").convert("RGBA"); end.paste(icon, (S // 2 - 128, 190), icon)
text(d, 480, "Feather Flow", font("segoeuib", 96), PAPER); text(d, 610, "Free and open source, for Windows", font("segoeui", 42), DIM)
if a.link: text(d, 720, a.link, font("seguisb", 36), GOLD)
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{S}x{S}", "-r", str(FPS), "-i", "-", "-itsoffset", str(a.at), "-i", a.voice,
    "-filter_complex", "[1:a]aresample=48000,loudnorm=I=-16:TP=-1.5,apad[a]", "-map", "0:v", "-map", "[a]", "-shortest", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", a.out + ".mp4"], stdin=subprocess.PIPE)
last = None
for f in frames: last = compose(f); enc.stdin.write(last.tobytes())
for i in range(int(3 * FPS)): enc.stdin.write(Image.blend(last, end, min(1, i / 12)).tobytes())
enc.stdin.close(); enc.wait()
if enc.returncode: sys.exit(1)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.out + ".mp4", "-vf", "crop=1080:860:0:90,fps=12,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none", a.out + ".gif"], check=True)
