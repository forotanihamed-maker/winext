"""Validate Task 06's labelled motion corpus. Uses only the Python standard library."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(case, ffmpeg):
    name = case["id"]
    path = ROOT / "clips" / (name + ".mp4")
    require(path.is_file(), f"{name}: missing clip")
    require(hashlib.sha256(path.read_bytes()).hexdigest() == case["sha256"],
            f"{name}: clip differs from the annotated version")
    duration = case["durationMs"]
    times = case["expected"]
    if case["exercise"] == "plank":
        intervals = times["validIntervalsMs"]
        lengths = []
        previous_end = -1
        for start, end in intervals:
            require(previous_end < start < end <= duration and start >= 0,
                    f"{name}: invalid or overlapping interval")
            lengths.append(end - start)
            previous_end = end
        require(times["longestMs"] == max(lengths, default=0)
                and times["totalMs"] == sum(lengths), f"{name}: inconsistent times")
    else:
        events = times["repTimesMs"]
        require(times["count"] == len(events) and events == sorted(set(events))
                and all(0 <= t < duration for t in events), f"{name}: invalid repetitions")
    if ffmpeg:
        # Frame hashes count decoded frames even if packet metadata is incorrect.
        result = subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-xerror", "-i", str(path),
                                 "-map", "0:v:0", "-vsync", "0", "-f", "framemd5", "-"],
                                check=True, stdout=subprocess.PIPE, text=True)
        frames = sum(1 for line in result.stdout.splitlines() if line and not line.startswith("#"))
        require(frames * 1000 == duration * case["fps"], f"{name}: frame count mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", help="decode every video with this FFmpeg executable")
    args = parser.parse_args()
    manifest = json.loads((ROOT / "cases.json").read_text(encoding="utf-8"))
    cases = manifest["cases"]
    ids = {case["id"] for case in cases}
    require(len(ids) == len(cases), "duplicate case id")
    require(ids == {path.stem for path in (ROOT / "clips").glob("*.mp4")}, "clip inventory mismatch")
    for exercise in ["pushup", "squat", "plank"]:
        categories = {case["label"] for case in cases if case["exercise"] == exercise}
        require({"valid", "incomplete", "invalid"} <= categories, f"{exercise}: missing class")
    for case in cases:
        require(case["source"] in manifest["sources"], f"{case['id']}: missing source")
        verify(case, args.ffmpeg)
    print(f"{len(cases)} labelled clips verified" + (" and decoded" if args.ffmpeg else ""))


if __name__ == "__main__":
    main()
