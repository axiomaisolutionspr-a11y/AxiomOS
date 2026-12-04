// tune_motion: lips frozen, only the kept blink survives on the eyes, other expression scaled.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("tune_motion freezes lips and keeps one blink", () => {
  const py = `
import pickle, numpy as np, subprocess, tempfile, os
n=60; rng=np.random.default_rng(0)
M=[]
for i in range(n):
    e=np.zeros((1,21,3),np.float32); e[0,:,:]=rng.normal(0,0.001,(21,3))
    e[0,[6,12,14,17,19,20],1]=0.05*np.sin(i/3)          # speech on the lips
    for c in (15,40):                                    # two blinks
        if abs(i-c)<=2: e[0,[11,13,15,16,18],1]=-0.05 if c==40 else -0.03
    e[0,[1,2],0]=0.02*i/n                                # slow brow drift
    M.append({"exp":e,"R":np.eye(3)[None].astype(np.float32),"t":np.zeros((1,3),np.float32),"scale":np.ones((1,1),np.float32)})
d=tempfile.mkdtemp(); a=os.path.join(d,"a.pkl"); b=os.path.join(d,"b.pkl")
pickle.dump({"n_frames":n,"output_fps":25,"motion":M},open(a,"wb"))
subprocess.run(["python3","tools/avatar-portrait/tune_motion.py",a,b,"--exp","0.5","--keep-blinks","1"],check=True,capture_output=True)
O=pickle.load(open(b,"rb"))["motion"]; E=np.stack([o["exp"][0] for o in O])
lips=np.abs(E[:,[6,12,14,17,19,20]]-E[0,[6,12,14,17,19,20]]).max()
eye=E[:,[11,13,15,16,18],1].mean(1)
print(round(float(lips),6), int(np.argmin(eye)), round(float(eye[15]-eye[0]),4), round(float(E[-1,1,0]/0.02*n/(n-1)),2))`;
  const r = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const [lips, minAt, weakBlink, browScale] = r.stdout.trim().split(" ").map(Number);
  assert.equal(lips, 0);
  assert.ok(Math.abs(minAt - 40) <= 1, `strongest blink kept at ${minAt}`);
  assert.ok(Math.abs(weakBlink) < 0.005, "weaker blink removed");
  assert.ok(browScale > 0.4 && browScale < 0.6, `brows scaled ${browScale}`);
});
