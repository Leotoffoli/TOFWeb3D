# Figures of the check and of the optimizations under the formulation of TOP3D_XL. Usage: python3 fig30.py <output dir>
import json, re, sys, csv; from pathlib import Path
import numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/f)) if (H/f).exists() else {}; O = Path(sys.argv[1])
plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'mathtext.fontset': 'custom', 'mathtext.rm': 'Arial', 'mathtext.it': 'Arial:italic', 'mathtext.bf': 'Arial:bold', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55,
    'xtick.major.size': 2, 'ytick.major.size': 2, 'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.labelsize': 8, 'ytick.labelsize': 8})
blue, red, gold, gray, green = '#006899', '#b34717', '#c99a2e', '#45586b', '#1f7a4d'
def new(h): f, ax = plt.subplots(figsize=(3.45, h)); ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6); return f, ax
def save(f, n): f.savefig(O/f'{n}.pdf', dpi=480, bbox_inches='tight', pad_inches=.03); f.savefig(H/f'{n}.png', dpi=170, bbox_inches='tight', pad_inches=.03)
# error of the solve and error after the check; crosses: the check gave a warning
f, ax = new(2.0); lo = 1e-9
S = lambda d, form=None: [(100*abs(s['check']['reported']/r['ref']['C']-1), 100*abs(s['check']['compliance']/r['ref']['C']-1), s['check']['holds']) for r in J(d+'.json').values() for n, s in r['sol'].items() if form in (None, n)]
soft = S('beams', 'difference')+S('loose')
for P, c, m, l in ((S('dell', 'difference')+S('refined', 'difference')+S('binary')+S('nv', 'difference')+S('chrome')+S('dell_chrome'), blue, 'o', 'Parts, difference form'), (S('dell', 'direct')+S('refined', 'direct')+S('nv', 'direct'), red, '^', 'Parts, direct form in the first solve'), (S('stopped'), gold, 's', 'First solve stopped'), (soft, green, 'v', 'Beams and weak layer, difference form'), (S('beams', 'direct')+S('alldirect')+S('directbeams'), gray, 'D', 'Beams or every solve in direct form')):
    ax.loglog([max(lo, x) for x, _, h in P if h], [max(lo, y) for _, y, h in P if h], m, color=c, ms=3.6, markeredgecolor='white', markeredgewidth=.3, label=l); W = [(x, y) for x, y, h in P if not h]
    if W: ax.loglog([x for x, _ in W], [y for _, y in W], 'x', color=c, ms=4.6, markeredgewidth=1.3)
u = np.array([lo, 1e5]); ax.plot(u, u, color=gray, lw=.7, ls='--'); ax.set_xlim(1e-6, 2e4); ax.set_ylim(5e-10, 3e3); ax.set_xticks([1e-6, 1e-4, 1e-2, 1, 1e2, 1e4]); ax.set_yticks([1e-9, 1e-7, 1e-5, 1e-3, 1e-1, 1e1]); ax.set_yticklabels(['$<10^{-9}$']+['$10^{%d}$' % k for k in (-7, -5, -3, -1, 1)]); ax.minorticks_off()
ax.set_xlabel(r'Error of $\mathbf{f}^{\mathrm{T}}\mathbf{u}$ from the first solve (%)'); ax.set_ylabel('Error of $L_3$ (%)'); h, l = ax.get_legend_handles_labels(); h.append(plt.Line2D([], [], color=gray, marker='x', ls='', ms=4.6, markeredgewidth=1.3)); l.append('Warning given'); ax.legend(h, l, fontsize=7.4, frameon=False, loc='lower center', bbox_to_anchor=(.42, 1.0), ncol=2, handletextpad=.1, columnspacing=1.2, borderaxespad=.2, labelspacing=.25); save(f, 'check')
# histories
f, ax = new(1.75); h = {}
for r in csv.DictReader(open(H/'../reference_history.csv')): h.setdefault(r['file'], {})[int(r['step'])] = float(r['compliance'])
odd = ('39202', '60745', '100037', '150242', '60222'); k = 0
for p in sorted((H/'../verification/xl').glob('*.json')):
    d = json.load(open(p)); i = d['id']; own = [q[0] for q in d['hist']]
    if i in odd: b = {j+1: float(v) for j, v in enumerate(re.findall(r'It\.:\s*\d+ Obj\.:\s*(\S+)', open(H/f'../top3dxl/guarded/{i}.log', errors='replace').read()))}; print(i, 'guarded', len(b))
    else: b = h[i]; k += 1
    y = [100*(own[s-1]/b[s]-1) for s in range(1, len(own)+1) if s in b]; assert max(map(abs, y)) < .01, i; ax.plot(range(1, len(y)+1), y, color=red if i in odd else blue, ls=(0, (4, 1.6)) if i in odd else '-', lw=.8 if i in odd else .7, alpha=.75 if i in odd else .5, zorder=3 if i in odd else 2)
ax.plot([], [], color=blue, lw=1, label=f'TOP3D_XL unchanged ({k} files)'); ax.plot([], [], color=red, lw=1, ls=(0, (4, 1.6)), label=f'Square root protected ({len(odd)} files)'); ax.legend(fontsize=7.5, frameon=False, loc='upper right', handlelength=1.4, borderaxespad=.1)
ax.axhline(0, color=gray, lw=.6); ax.set_xlim(1, 200); ax.set_ylim(-.01, .013); ax.set_yticks([-.01, -.005, 0, .005, .01]); ax.set_xticks([1, 50, 100, 150, 200]); ax.set_xlabel('Design step'); ax.set_ylabel('Difference in compliance (%)'); save(f, 'history')
