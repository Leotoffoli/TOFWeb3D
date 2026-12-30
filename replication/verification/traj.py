# Compliance of the runs under the formulation of TOP3D_XL against its log, per file: largest relative difference (%) and step; modes xl (negative values set to zero) and xlc (rule of Octave for complex arrays)
import json, csv; from pathlib import Path
H = Path(__file__).resolve().parent; h = {}
for r in csv.DictReader(open(H/'../reference_history.csv')): h.setdefault(r['file'], {})[int(r['step'])] = float(r['compliance'])
for d, m in (('e2', 'xl'), ('e2c', 'xlc'), ('e2c_one', 'xlc, first event only')):
    for p in sorted((H/d).glob('*.json')):
        z = json.load(open(p)); i = z['id']; e = [(100*abs(z['hist'][k-1][0]/h[i][k]-1), k) for k in h[i] if k <= len(z['hist'])]; print(m, i, 'steps', len(z['hist']), 'of', max(h[i]), 'worst %.5f%% at step %d, last %.5f%%' % (*max(e), e[-1][0]), 'negative at steps', [k+1 for k, v in enumerate(z.get('negative', [])) if v][:4])
