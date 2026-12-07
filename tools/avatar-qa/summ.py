import json
R=json.load(open('/tmp/axq/out/results.json'))
for k,rows in R.items():
    if not isinstance(rows,list) or not rows or not isinstance(rows[0],dict) or 'drifts' not in rows[0]: continue
    allr=sorted(abs(d) for r in rows for d in r['drifts'] if d is not None)
    later=sorted(abs(d) for r in rows[2:] for d in r['drifts'] if d is not None)
    u80=sum(1 for d in allr if d<80)/len(allr)*100
    print(f"{k:24s} words {len(allr):3d} mean {sum(allr)/len(allr):5.0f} median {allr[len(allr)//2]:4d} p90 {allr[int(len(allr)*.9)]:4d} <80ms {u80:3.0f}% | later median {later[len(later)//2]:4d} p90 {later[int(len(later)*.9)]:4d} | nose {max(r['noseMaxPixelDiff'] for r in rows)} | fps {min(r['fps'] for r in rows)} | rest {min(r['restWeightAfterEnd'] for r in rows)} | speed {rows[-1]['learnedSpeed']}")
print(R['canvas'], R['interrupt'], R['consecutive'], R['mobile_4xCPU'], R['desktop'])
