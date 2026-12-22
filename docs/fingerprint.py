"""Fingerprints of clips for `reelreader taste` (docs/taste.md), from two published models.

    python fingerprint.py fingerprints.json clip.mp4 [clip.mp4 ...]

"video" is V-JEPA 2 ViT-L (MIT): four windows of 4 s spread over the clip, 32 frames each, every
token averaged. "look" is DINOv2 base (Apache 2.0): eight frames, the class token averaged, so it
holds what the clip looks like and nothing of how it moves. The whole frame is squeezed square
rather than cropped, so nothing at the edges is lost. A clip already in the file is skipped, and
the file is written after every clip, so a long run can be stopped and started again.
"""
import json, os, re, subprocess, sys

import numpy as np
import torch
from transformers import AutoModel

MEAN = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)


def seconds(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, check=True).stdout
    return float(out)


def frames(path, start, count, fps, size):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", path, "-vf", f"fps={fps},scale={size}:{size}:flags=area",
                          "-frames:v", str(count), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, size, size, 3)
    if not len(a):
        raise ValueError(f"no frames at {start:.1f} s")
    return np.concatenate([a, np.repeat(a[-1:], count - len(a), 0)]) if len(a) < count else a


def tensor(a):
    return (torch.from_numpy(a.copy()).permute(0, 3, 1, 2).float() / 255 - MEAN) / STD


def main(out, paths):
    device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
    kind = torch.float32 if device == "cpu" else torch.float16
    done = json.load(open(out)) if os.path.exists(out) else {"clips": {}}
    video = AutoModel.from_pretrained("facebook/vjepa2-vitl-fpc64-256", dtype=kind).to(device).eval()
    look = AutoModel.from_pretrained("facebook/dinov2-base", dtype=kind).to(device).eval()
    for path in paths:
        key = os.path.splitext(os.path.basename(path))[0]
        if key in done["clips"]:
            continue
        try:
            length, seen = seconds(path), []
            with torch.no_grad():
                for i in range(4):
                    x = tensor(frames(path, max(0, (length - 4) * (i + 0.5) / 4), 32, 8, 256)).unsqueeze(0).to(device, kind)
                    seen.append(video(pixel_values_videos=x, skip_predictor=True).last_hidden_state[0].float().mean(0).cpu().numpy())
                stills = np.concatenate([frames(path, length * (i + 0.5) / 8, 1, 8, 224) for i in range(8)])
                still = look(pixel_values=tensor(stills).to(device, kind)).last_hidden_state[:, 0].float().mean(0).cpu().numpy()
        except (ValueError, subprocess.CalledProcessError) as e:
            print(f"{key}: left out, {e}", file=sys.stderr)
            continue
        done["clips"][key] = {"entry": re.sub(r"--\d+$", "", key), "video": np.mean(seen, 0).round(5).tolist(), "look": still.round(5).tolist()}
        with open(out + ".part", "w") as f:
            json.dump(done, f)
        os.replace(out + ".part", out)
        print(key, flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
