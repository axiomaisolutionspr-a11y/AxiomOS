# AxiomAI Video Studio — render server (v1)

Turns **a presenter photo + a voice track + a short description** into a finished vertical video:
talking avatar (Wan2.2-S2V-14B), lips in sync, 1080×1920, loudness-normalized, with the "Powered by AxiomAI" badge.

## Quality presets (measured 4-dic-2026, A100 80 GB PCIe at $1.088/h)

| Preset | Wan size | Steps | GPU time per second of video | Cost per minute of video | Lip sync (SyncNet) |
|---|---|---|---|---|---|
| `premium` | 704×1280 | 20 | ≈ 340 s | ≈ $6.2 | 8.44 |
| `economico` | 448×832 | 20 | ≈ 117 s | ≈ $2.1 | 7.07 |

Plus a one-time ≈ 25 min per machine for install + 53 GB model download (≈ $0.45).

## Pieces

| File | Runs on | Does |
|---|---|---|
| `make_job.py` | anywhere | packages a job folder: worker scripts, logo, `job.json`, photo, voice (16 kHz WAV) |
| `worker/bootstrap.sh` | GPU box | installs Wan2.2, downloads the model with retries, waits for the job, renders, writes `STATUS`, self-destroys |
| `worker/run_job.py` | GPU box | validates `job.json`, runs Wan, calls `post.py`, writes `result.json` (timings, real cost) |
| `worker/post.py` | anywhere | −0.24 s voice offset fix, upscale/crop, badge, loudnorm, H.264 |
| `tests/test_render.py` | anywhere | `python3 -m pytest render/tests -q` |

## Runbook (operator = Claude through the Vast console + Google Drive)

1. `python3 render/make_job.py --id <id> --image cara.jpg --audio voz.wav --quality premium`
2. Upload the folder to Drive: `axiomai-render/jobs/<id>/`.
3. Rent an A100/H100 80 GB, disk ≥ 110 GB, template **PyTorch (Vast)**, with this **On-start script**:

   ```
   bash -c 'until [ -f /workspace/job/bootstrap.sh ]; do sleep 10; done; sleep 30; nohup bash /workspace/job/bootstrap.sh >/dev/null 2>&1 &'
   ```

4. When the instance is running: **Cloud sync → Restore from Cloud** → `axiomai-drive`, source
   `/axiomai-render/jobs/<id>/`, destination `/workspace/job/`.
5. Watch the instance card: disk grows to ≈ 53 GB (model), then GPU 100 % (rendering), then GPU 0 % (done).
6. **Cloud sync → Backup to Cloud** → source `/workspace/out/`, destination `/axiomai-render/out/<id>/`.
   Check the status line says *Cloud Copy Operation Complete*, then **Destroy**.
   Safety net: the box destroys itself 45 min after finishing, or after 3 h in total.

`job.json` fields are documented at the top of `worker/run_job.py`.

## Known limits (v1)

- Input voice must already exist (TTS happens upstream in the CRM). Max 90 s per job by default.
- One job per machine; each new machine pays the model download again. Next: keep the model on a Vast volume.
  First end-to-end run (4-dic-2026, A100 SXM4 Poland $1.227/h): HF download stalled and needed 5 automatic
  retries (92 min), render+finish 30 min, SyncNet 6.86 offset 0, total billed $3.62. Caching the model is the #1 fix.
- Wan2.2 is Apache-2.0; the presenter photo and voice must belong to AxiomAI or the client (consent on file).

### 5-dic-2026 — voz puertorriqueña real + LatentSync (axira-720p-voz-pr-001)
- A100 PCIe Bulgaria (máquina 158472), $1.088/h: Wan2.2 720p a 74.8 s/paso, 4 clips, 6863 s; LatentSync 384 s.
- SyncNet 7.29, desfase 0 (antes 6.07 con la voz F a 720p sin LatentSync).
- Primer intento perdido: la caja se autodestruyó 45 min después de terminar sin respaldo. Desde bba1b3a el
  worker se respalda solo a Drive (`vastai cloud copy`); en esta corrida funcionó (`respaldo automático: 1`).
