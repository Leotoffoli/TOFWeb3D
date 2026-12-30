# Figure of the check and of the optimizations under the formulation of TOP3D_XL. Usage: python3 fig_check.py <output pdf>
import csv, json, sys
from pathlib import Path
import numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
H = Path(__file__).resolve().parent; J = lambda f: json.load(open(H/f)); D = H/'..'
plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'mathtext.fontset': 'custom', 'mathtext.rm': 'Arial', 'mathtext.it': 'Arial:italic', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55,
    'xtick.major.size': 2, 'ytick.major.size': 2, 'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.labelsize': 8, 'ytick.labelsize': 8, 'mathtext.bf': 'Arial:bold'})
blue, red, gray = '#006899', '#b34717', '#45586b'; f, axs = plt.subplots(1, 2, figsize=(7.1, 2.1), gridspec_kw={'wspace': .4})
for ax in axs: ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6)
ax = axs[0]; T = [r for d in ('teste_dell.json', 'refinado.json') if (H/d).exists() for r in J(d).values()]; lo = 1e-6
for n, col, mk, lab in (('colddirect', red, '^', 'Direct form'), ('colddiff', blue, 'o', 'Difference form')):
    x = [max(lo, 100*abs(r['sol'][n]['s']['fu']/r['C64']-1)) for r in T]; y = [max(lo, 100*abs(r['sol'][n]['s']['L2']/r['C64']-1)) for r in T]; ax.loglog(x, y, mk, color=col, ms=4, markeredgecolor='white', markeredgewidth=.3, label=lab)
u = np.array([lo, 100]); ax.plot(u, u, color=gray, lw=.7, ls='--'); ax.text(.02, .045, 'no gain', color=gray, rotation=0, ha='right', fontsize=8)
ax.set_xlim(6e-7, 120); ax.set_ylim(6e-7, 120); t = [1e-6, 1e-4, 1e-2, 1]; ax.set_xticks(t); ax.set_yticks(t); lb = ['≤$10^{-6}$', '0.0001', '0.01', '1']; ax.set_xticklabels(lb); ax.set_yticklabels(lb); ax.minorticks_off()
ax.set_xlabel('Compliance error of the solve (%)'); ax.set_ylabel('After the check (%)'); ax.legend(fontsize=8, frameon=False, loc='upper left', handletextpad=.1, borderaxespad=.1); ax.text(-.2, 1.12, '(a)', transform=ax.transAxes, fontsize=9, fontweight='bold', va='top')
ax = axs[1]; h = {}
for r in csv.DictReader(open(D/'reference_history.csv')): h.setdefault(r['file'], {})[int(r['step'])] = float(r['compliance'])
for p in sorted((H/'e2').glob('*.json')):
    d = json.load(open(p)); i = d['id']
    if i in ('60222', '39202'): continue
    e = lambda z: [100*(z['hist'][s-1][0]/h[i][s]-1) for s in range(1, len(z['hist'])+1) if s in h[i]]; y = e(d); odd = max(map(abs, y)) > .01
    if odd and not (H/f'e2c/{i}_xlc.json').exists(): print('missing', i); continue
    if odd: y = e(J(f'e2c_one/{i}_xlc.json' if (H/f'e2c_one/{i}_xlc.json').exists() else f'e2c/{i}_xlc.json'))
    ax.plot(range(1, len(y)+1), y, color=red if odd else blue, lw=.7, alpha=.7 if odd else .55, zorder=3 if odd else 2)
ax.plot([], [], color=blue, lw=1, label='Negative values set to zero'); ax.plot([], [], color=red, lw=1, label='Rule of Octave'); ax.legend(fontsize=8, frameon=False, loc='upper right', handlelength=1.4, borderaxespad=.1)
ax.axhline(0, color=gray, lw=.6); ax.set_xlim(1, 200); ax.set_ylim(-.01, .01); ax.set_yticks([-.01, -.005, 0, .005, .01]); ax.set_xticks([1, 50, 100, 150, 200]); ax.set_xlabel('Design step'); ax.set_ylabel('Difference in compliance (%)'); ax.text(-.22, 1.12, '(b)', transform=ax.transAxes, fontsize=9, fontweight='bold', va='top')
f.savefig(sys.argv[1], dpi=480, bbox_inches='tight', pad_inches=.035); f.savefig(H/'fig_check.png', dpi=134, bbox_inches='tight', pad_inches=.035)
