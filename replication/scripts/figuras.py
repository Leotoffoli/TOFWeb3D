# Figures of the article. Usage: python3 figuras.py <output dir>  (reads ../pairs.csv, ../../precisao and the .rgb views)
import csv, json, sys
from pathlib import Path
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.ticker import ScalarFormatter
H = Path(__file__).resolve().parent; dest = Path(sys.argv[1]); dest.mkdir(exist_ok=True)
plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'mathtext.fontset': 'custom', 'mathtext.rm': 'Arial', 'mathtext.it': 'Arial:italic',
    'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55, 'xtick.major.size': 2, 'ytick.major.size': 2,
    'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.labelsize': 7.5, 'ytick.labelsize': 7.5})
blue, red, gray = '#006899', '#b34717', '#45586b'
def save(f, n): f.savefig(dest/(n+'.pdf'), dpi=480, bbox_inches='tight', pad_inches=.035); f.savefig(H/(n+'.png'), dpi=134, bbox_inches='tight', pad_inches=.035)
def img(ax, n): ax.imshow(np.fromfile(H/(n+'.rgb'), dtype=np.uint8).reshape((894, 1140, 3)), interpolation='lanczos'); ax.axis('off')
def letter(ax, s, x=0., y=1.): ax.text(x, y, s, transform=ax.transAxes, fontsize=9, fontweight='bold', va='top', ha='left')
def plain(ax): ax.xaxis.set_major_formatter(ScalarFormatter()); ax.yaxis.set_major_formatter(ScalarFormatter()); ax.minorticks_off()
R = list(csv.DictReader(open(H/'../pairs.csv'))); g = lambda k: np.array([float(r[k]) for r in R])

f, axs = plt.subplots(2, 3, figsize=(7.05, 3.75), gridspec_kw={'hspace': .08, 'wspace': .02})
for i, p in enumerate((43149, 39202)):
    for c in range(3): img(axs[i, c], f'{p}_{c}'); letter(axs[i, c], '(' + 'abcdef'[3*i+c] + ')')
save(f, 'domains')

f, axs = plt.subplots(1, 3, figsize=(7.15, 1.98), gridspec_kw={'width_ratios': [1, 1, .93], 'wspace': .1})
for i in range(2): img(axs[i], f'lug_{i}'); letter(axs[i], '(' + 'ab'[i] + ')', y=1.08)
p = json.load(open(H/'lug.json')); ax = axs[0]; x, y = p[0]; xx, yy = np.array(p[0])*.29 + np.array(p[1])*.71
ax.annotate('', xy=(xx, yy), xytext=(x, y), arrowprops=dict(arrowstyle='-|>', color=red, lw=1.8, shrinkA=0, shrinkB=0)); ax.text(xx+32, yy+37, '$F$', color=red, weight='bold', size=10)
ax.scatter(*zip(*p[2:]), marker='^', s=29, edgecolors='white', facecolors='#753e80', linewidth=.6)
c = [h[1] for h in json.load(open(H/'../mac/1_full_lug.json'))['hist']]; ax = axs[2]; ax.set_position([.749, .23, .218, .60]); ax.plot(range(1, 61), c, color=blue, lw=1.6)
ax.set_xlim(1, 60); ax.set_xticks([1, 20, 40, 60]); ax.set_yticks([.2, .6, 1, 1.4]); ax.set_xlabel('Design step'); ax.set_ylabel('Filtered compliance'); ax.grid(axis='y', alpha=.24)
letter(ax, '(c)', x=-.32, y=1.15); ax.text(57, .35, f'{c[-1]:.3f}', ha='right', color=blue); save(f, 'lug')

f, axs = plt.subplots(1, 3, figsize=(7.1, 2.3), gridspec_kw={'wspace': .44})
for ax in axs: ax.set_axisbelow(True); ax.grid(True, which='major', color='#dce5eb', lw=.6)
n = g('n'); ax = axs[0]
for m, col, mk, lab in (('full', blue, 'o', 'Single grid'), ('site', red, '^', 'Two grids')): ax.loglog(n/1e3, g(f'med_{m}_D'), mk, color=col, ms=3.5, markeredgecolor='white', markeredgewidth=.28, label=lab)
ax.set_xlabel('Active voxel count $n_a$ (thousands)', fontsize=7.4); ax.set_ylabel('Time on the Dell (s)'); ax.set_xticks([30, 100, 300, 600]); ax.set_yticks([10, 30, 100]); ax.set_ylim(5.5, 230); plain(ax); ax.legend(fontsize=6.6, loc='upper left', frameon=False, handlelength=1, borderaxespad=.2); letter(ax, '(a)', x=-.25, y=1.12)
ax = axs[1]
for k, (d, col, mk, lab) in enumerate((('D', blue, 'o', 'Dell'), ('M', gray, 's', 'M4'))):
    x, y = n*g(f'CG_full_{d}')/1e6, g(f'med_full_{d}'); q = np.polyfit(np.log(x), np.log(y), 1); u = np.array([x.min(), x.max()])
    ax.loglog(x, y, mk, color=col, ms=3.5, markeredgecolor='white', markeredgewidth=.28); ax.plot(u, np.exp(np.polyval(q, np.log(u))), color=col, lw=.85, zorder=1)
    ax.text(.03, .97-.1*k, f'{lab}: slope {q[0]:.2f}, corr. {np.corrcoef(np.log(x), np.log(y))[0, 1]:.3f}', transform=ax.transAxes, va='top', fontsize=6.6, color=col)
ax.set_xlabel('$n_a$ × CG iterations (millions)', fontsize=7.4); ax.set_ylabel('Time, single grid (s)', labelpad=1); ax.set_xticks([10, 30, 100, 300]); ax.set_yticks([1, 3, 10, 30, 100]); ax.set_ylim(.9, 600); plain(ax); letter(ax, '(b)', x=-.25, y=1.12)
ax = axs[2]; ax.axhspan(-1, 1, color='#d6edec'); ax.axhline(0, lw=.65, color=gray)
for m, col, mk in (('full', blue, 'o'), ('site', red, '^')): ax.scatter(g(f'J_{m}_D'), 100*(g(f'r_{m}_D')-1), color=col, marker=mk, s=11, linewidths=.35, edgecolors='white')
for r in R:
    x, y0, x1, y1 = float(r['J_full_D']), 100*(float(r['r_full_D'])-1), float(r['J_site_D']), 100*(float(r['r_site_D'])-1)
    if abs(y0) > 1: ax.plot([x, x1], [y0, y1], color='#9db0bd', lw=.6, zorder=0); ax.annotate(r['id'], (x, y0), xytext=(4, -7) if r['id'] != '60222' else (-9, 6), textcoords='offset points', fontsize=6.4)
ax.set_xlabel('Jaccard overlap $J$', fontsize=7.4); ax.set_ylabel('100 ($r$ − 1)', labelpad=1); ax.set_ylim(-7.4, 3.6); ax.set_xlim(.60, 1.02); letter(ax, '(c)', x=-.3, y=1.12); save(f, 'work')

f, axs = plt.subplots(1, 2, figsize=(7.1, 2.3), gridspec_kw={'wspace': .33}); marks = {'138557': 'o', '100035': 's', '39245': 'D', '43149': '^', '100037': 'v'}
for ax in axs: ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6)
for q, m in marks.items():
    P = [s for v in ('full', 'site') for s in json.load(open(H/f'../../precisao/{q}_{v}/analise.json'))['steps'].values()]; t = [s['prod']['relres_true'] for s in P]
    axs[0].loglog([s['logged']['relres_logged'] for s in P], t, m, color=blue, ms=4, markeredgecolor='white', markeredgewidth=.3, label=q)
    for k, col in (('colddiff', blue), ('colddirect', red)): axs[1].loglog([s[k]['relres_true'] for s in P], [100*abs(s[k]['C_rel']) for s in P], m, color=col, ms=4, markeredgecolor='white', markeredgewidth=.3)
ax = axs[0]; u = np.array([5e-4, 1.1e-3]); ax.plot(u, u, color=gray, lw=.7, ls='--'); ax.text(1.02e-3, 7.4e-4, 'equal', fontsize=6.6, color=gray, ha='right')
ax.set_xlim(4.8e-4, 1.1e-3); ax.set_ylim(5e-4, .6); ax.set_xticks([5e-4, 7e-4, 1e-3]); ax.set_xticklabels(['0.0005', '0.0007', '0.001']); ax.set_yticks([1e-3, 1e-2, 1e-1]); ax.set_yticklabels(['0.001', '0.01', '0.1']); ax.minorticks_off()
ax.set_xlabel('Recorded relative residual'); ax.set_ylabel('True relative residual'); ax.legend(fontsize=6.4, frameon=False, ncol=3, loc='upper left', handletextpad=.2, columnspacing=.8); letter(ax, '(a)', x=-.2, y=1.12)
ax = axs[1]; ax.text(.97, .56, 'Direct form', color=red, transform=ax.transAxes, ha='right', fontsize=7); ax.text(.97, .06, 'Difference form', color=blue, transform=ax.transAxes, ha='right', fontsize=7)
ax.set_ylim(3e-6, 300); ax.set_yticks([1e-5, 1e-3, 1e-1, 10]); ax.set_yticklabels(['0.00001', '0.001', '0.1', '10']); ax.set_xticks([1e-3, 1e-2, 1e-1]); ax.set_xticklabels(['0.001', '0.01', '0.1']); ax.minorticks_off()
ax.set_xlabel('True relative residual'); ax.set_ylabel('Compliance error (%)'); letter(ax, '(b)', x=-.24, y=1.12); save(f, 'diagnostics')
