#!/usr/bin/env python3
"""Run Wan2.2's own generate.py with an extra negative prompt for speech-to-video.

Wan2.2's generate.py has no flag for the negative prompt: WanS2V reads config.sample_neg_prompt. We append ours
to that config before generate.py imports it, then hand control to generate.py unchanged (same CLI arguments).

    WAN_EXTRA_NEG="grinning while silent, ..." python wan_generate.py <generate.py arguments>   (cwd = Wan2.2 repo)
"""
import os, runpy, sys

sys.path.insert(0, os.getcwd())
extra = os.environ.get("WAN_EXTRA_NEG", "").strip()
if extra:
    from wan.configs import WAN_CONFIGS
    for task, cfg in WAN_CONFIGS.items():
        if task.startswith("s2v"):
            cfg.sample_neg_prompt = f"{cfg.sample_neg_prompt}, {extra}"
            print(f"[axiomai] {task} negative prompt += {extra!r}", flush=True)
sys.argv = ["generate.py"] + sys.argv[1:]
runpy.run_path(os.path.join(os.getcwd(), "generate.py"), run_name="__main__")
