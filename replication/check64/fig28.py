# Figures of the check and of the optimizations under the formulation of TOP3D_XL. Usage: python3 fig28.py <output dir>
import json, re, sys, csv; from pathlib import Path
import numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/f)) if (H/f).exists() else {}; O = Path(sys.argv[1])
plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'mathtext.fontset': 'custom', 'mathtext.rm': 'Arial', 'mathtext.it': 'Arial:italic', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55,
    'xtick.major.size': 2, 'ytick.major.size': 2, 'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.labelsize': 8, 'ytick.labelsize': 8})
blue, red, gold, gray = '#006899', '#b34717', '#c99a2e', '#45586b'
def new(h): f, ax = plt.subplots(figsize=(3.45, h)); ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6); return f, ax
def save(f, n): f.savefig(O/f'{n}.pdf', dpi=480, bbox_inches='tight', pad_inches=.03); f.savefig(H/f'{n}.png', dpi=170, bbox_inches='tight', pad_inches=.03)
# error of the solve and error after the check
f, ax = new(2.05); lo = 1e-10; S = lambda d, form=None: [(100*abs(s['check']['reported']/r['ref']['C']-1), 100*abs(s['check']['compliance']/r['ref']['C']-1)) for r in J(d+'.json').values() for n, s in r['sol'].items() if form in (None, n)]
for P, c, m, l in ((S('dell', 'difference')+S('refined', 'difference'), blue, 'o', 'Difference form'), (S('dell', 'direct')+S('refined', 'direct'), red, '^', 'Direct form'), (S('stopped'), gold, 's', 'Stopped solves'), (S('beams')+S('loose')+S('alldirect'), gray, 'D', 'Other tests')):
    ax.loglog([max(lo, x) for x, _ in P], [max(lo, y) for _, y in P], m, color=c, ms=3.6, markeredgecolor='white', markeredgewidth=.3, label=l)
u = np.array([lo, 1e5]); ax.plot(u, u, color=gray, lw=.7, ls='--'); ax.set_xlim(1e-6, 2e4); ax.set_ylim(5e-11, 1e3); ax.set_xticks([1e-6, 1e-4, 1e-2, 1, 1e2, 1e4]); ax.set_yticks([1e-10, 1e-8, 1e-6, 1e-4, 1e-2, 1, 1e2]); ax.set_yticklabels(['$\\leq10^{-10}$']+['$10^{%d}$' % k for k in (-8, -6, -4, -2, 0, 2)]); ax.minorticks_off()
ax.set_xlabel('Compliance error of the solve (%)'); ax.set_ylabel('Error after the check (%)'); ax.legend(fontsize=7.5, frameon=False, loc='upper left', handletextpad=.1, borderaxespad=.1, labelspacing=.25); save(f, 'check')
# histories
f, ax = new(1.75); h = {}
for r in csv.DictReader(open(H/'../reference_history.csv')): h.setdefault(r['file'], {})[int(r['step'])] = float(r['compliance'])
odd = ('39202', '60745', '100037', '150242', '60222'); k = 0
for p in sorted((H/'../verification/xl').glob('*.json')):
    d = json.load(open(p)); i = d['id']; own = [q[0] for q in d['hist']]
    if i in odd: b = {j+1: float(v) for j, v in enumerate(re.findall(r'It\.:\s*\d+ Obj\.:\s*(\S+)', open(H/f'xl/guard_{i}/run.log', errors='replace').read()))}; print(i, 'guarded', len(b))
    else: b = h[i]; k += 1
    y = [100*(own[s-1]/b[s]-1) for s in range(1, len(own)+1) if s in b]; assert max(map(abs, y)) < .01, i; ax.plot(range(1, len(y)+1), y, color=red if i in odd else blue, lw=.7, alpha=.75 if i in odd else .5, zorder=3 if i in odd else 2)
ax.plot([], [], color=blue, lw=1, label=f'TOP3D_XL unchanged ({k} files)'); ax.plot([], [], color=red, lw=1, label=f'Square root protected ({len(odd)} files)'); ax.legend(fontsize=7.5, frameon=False, loc='upper right', handlelength=1.4, borderaxespad=.1)
ax.axhline(0, color=gray, lw=.6); ax.set_xlim(1, 200); ax.set_ylim(-.01, .013); ax.set_yticks([-.01, -.005, 0, .005, .01]); ax.set_xticks([1, 50, 100, 150, 200]); ax.set_xlabel('Design step'); ax.set_ylabel('Difference in compliance (%)'); save(f, 'history')
