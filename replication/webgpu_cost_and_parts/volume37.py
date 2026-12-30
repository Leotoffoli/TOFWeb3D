"""Mean filtered density of the parts with preserved material, from the final fields of the runs (one 32-bit density per voxel of the padded grid, too large to keep here). Usage: python3 volume37.py <folder of parts_node> <folder of parts_volume> <out.json>"""
import glob, json, os, sys; import numpy as np
res = {}
for table, d in zip(('S11', 'S16'), sys.argv[1:3]):
    for f in sorted(glob.glob(d+'/*.f32')):
        k = os.path.basename(f)[:-4]
        if '_conv' in k: continue
        r = json.load(open(f[:-4]+'.json')); res[table+' '+k] = {'V': r['V'], 'mean': float(np.fromfile(f, '<f4').astype('f8').sum()/r['nAct'])}
for v in res.values(): v['excess_percent'] = 100*(v['mean']/v['V']-1)
json.dump(res, open(sys.argv[3], 'w'), indent=1)
for t in ('S11', 'S16'): q = [v['excess_percent'] for k, v in res.items() if k.startswith(t)]; print(t, len(q), min(q), max(q))
q = [v['excess_percent'] for k, v in res.items() if k.startswith('S16') and v['V'] == .4]; print('V 0.40', min(q), max(q))
