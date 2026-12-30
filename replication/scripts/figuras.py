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
    'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.labelsize': 8, 'ytick.labelsize': 8, 'mathtext.bf': 'Arial:bold'})
blue, red, gray = '#006899', '#b34717', '#45586b'
def save(f, n): f.savefig(dest/(n+'.pdf'), dpi=480, bbox_inches='tight', pad_inches=.035); f.savefig(H/(n+'.png'), dpi=134, bbox_inches='tight', pad_inches=.035)
def img(ax, n): ax.imshow(np.fromfile(H/(n+'.rgb'), dtype=np.uint8).reshape((894, 1140, 3)), interpolation='lanczos'); ax.axis('off')
def letter(ax, s, x=0., y=1.): ax.text(x, y, s, transform=ax.transAxes, fontsize=9, fontweight='bold', va='top', ha='left')
def plain(ax): ax.xaxis.set_major_formatter(ScalarFormatter()); ax.yaxis.set_major_formatter(ScalarFormatter()); ax.minorticks_off()
MK = json.load(open(H/'marcas.json')); R = list(csv.DictReader(open(H/'../pairs.csv'))); g = lambda k: np.array([float(r[k]) for r in R])

f, axs = plt.subplots(2, 3, figsize=(7.05, 3.75), gridspec_kw={'hspace': .08, 'wspace': .02})
for i, p in enumerate((237738, 39202)):
    for c in range(3): img(axs[i, c], f'{p}_{c}'); letter(axs[i, c], '(' + 'abcdef'[3*i+c] + ')')
    q = MK[str(p)]; ax = axs[i, 0]; ax.set_xlim(-45, 1185); ax.set_ylim(960, -30)   # same scale in the three panels
    for c in (1, 2): axs[i, c].set_xlim(-45, 1185); axs[i, c].set_ylim(960, -30)
    for v in q['supports']: ax.scatter(*v['at'], marker='^', s=44, edgecolors='white', facecolors='#753e80', linewidth=.7, zorder=4)
    v = max(q['loads'], key=lambda v: v['n']); d = np.array(q['dir']); b = np.array(v['at']); ax.annotate('', xy=b, xytext=b-d*230, arrowprops=dict(arrowstyle='-|>', color=red, lw=1.8, shrinkA=0, shrinkB=0, ls='-' if v['visible'] else (0, (2.2, 1.2))), zorder=5, annotation_clip=False)
save(f, 'domains')

f, axs = plt.subplots(1, 3, figsize=(7.15, 1.98), gridspec_kw={'width_ratios': [1, 1, .93], 'wspace': .1})
for i in range(2): img(axs[i], f'lug_{i}'); letter(axs[i], '(' + 'ab'[i] + ')', y=1.08)
p = json.load(open(H/'lug.json')); ax = axs[0]; x, y = p[0]
for k, (tx, ty, ha) in enumerate(((30, 40, 'left'), (-26, 32, 'right'))):   # the two load cases
    xx, yy = np.array(p[0])*.29 + np.array(p[1+k])*.71; ax.annotate('', xy=(xx, yy), xytext=(x, y), arrowprops=dict(arrowstyle='-|>', color=red, lw=1.8, shrinkA=0, shrinkB=0)); ax.text(xx+tx, yy+ty, r'$\mathbf{f}_%d$' % (k+1), color=red, size=11, ha=ha)
ax.scatter(*zip(*p[3:]), marker='^', s=29, edgecolors='white', facecolors='#753e80', linewidth=.6)
hist = json.load(open(H/'../series/m4/1_full_lug.json'))['hist']; c = [h[1] for h in hist]; ax = axs[2]; ax.plot(range(1, 61), c, color=blue, lw=1.6)
b = ax.twinx(); [q.set_position([.752, .235, .175, .62]) for q in (ax, b)]; b.plot(range(1, 61), [h[2] for h in hist], color=red, lw=1.2, ls='--'); b.set_ylim(0, .23); b.set_yticks([0, .1, .2]); b.spines['right'].set_visible(True); b.set_ylabel(r'Maximum change $\Delta x$', color=red); b.tick_params(axis='y', colors=red); ax.set_ylim(0, 1)
ax.set_xlim(1, 60); ax.set_xticks([1, 20, 40, 60]); ax.set_yticks([.2, .4, .6, .8, 1]); ax.set_xlabel('Design step'); ax.set_ylabel('Filtered compliance', color=blue); ax.tick_params(axis='y', colors=blue); ax.grid(axis='y', alpha=.24)
letter(ax, '(c)', x=-.42, y=1.18); ax.text(57, .275, f'{c[-1]:.3f}', ha='right', color=blue); save(f, 'lug')

f, axs = plt.subplots(1, 3, figsize=(7.1, 2.45), gridspec_kw={'wspace': .46})
for ax in axs: ax.set_axisbelow(True); ax.grid(True, which='major', color='#dce5eb', lw=.6)
V = [r for r in R if r['XL']]; h = lambda k: np.array([float(r[k]) for r in V]); ax = axs[0]; ax.axhspan(-1, 1, color='#d6edec', zorder=-2); ax.axhline(0, lw=.65, color=gray)
for m, col, mk in (('full', blue, 'o'), ('site', red, '^')): ax.scatter(h(f'J_{m}_D'), 100*(h(f'r_{m}_D')-1), color=col, marker=mk, s=11, linewidths=.35, edgecolors='white')
for r in V:
    x, y0, x1, y1 = float(r['J_full_D']), 100*(float(r['r_full_D'])-1), float(r['J_site_D']), 100*(float(r['r_site_D'])-1)
    if abs(y0) > 1 or r['id'] in ('498714', '39247'): ax.plot([x, x1], [y0, y1], color='#9db0bd', lw=.6, zorder=0); ax.annotate(r['id'], (x1, y1) if r['id'] == '498714' else (x, y0), xytext={'498714': (3, 3), '39247': (7, -26)}.get(r['id'], (4, -8)), textcoords='offset points', fontsize=8, arrowprops=dict(arrowstyle='-', color='#9db0bd', lw=.6, shrinkA=0, shrinkB=2) if r['id'] == '39247' else None)
ax.set_xlabel('Jaccard overlap $J$', fontsize=8); ax.set_ylabel('100 ($R$ − 1)', labelpad=1); ax.set_ylim(-4.9, 3.6); ax.set_xlim(.60, 1.02); letter(ax, '(a)', x=-.3, y=1.12)

n = g('n'); ax = axs[1]
for m, col, mk, lab in (('full', blue, 'o', 'Single grid'), ('site', red, '^', 'Two grids')): ax.loglog(n/1e3, g(f'med_{m}_D'), mk, color=col, ms=3.5, markeredgecolor='white', markeredgewidth=.28, label=lab)
ax.set_xlabel('Active voxel count $n_a$ (thousands)', fontsize=8); ax.set_ylabel('Time on the Dell (s)'); ax.set_xticks([30, 100, 300, 600]); ax.set_yticks([10, 30, 100]); ax.set_ylim(5.5, 230); plain(ax); ax.legend(fontsize=8, loc='upper left', frameon=False, handlelength=1, handletextpad=.3, borderaxespad=.2); letter(ax, '(b)', x=-.25, y=1.12)
ax = axs[2]
for k, (d, col, mk, lab) in enumerate((('D', blue, 'o', 'Dell'), ('M', gray, 's', 'M4'))):
    x, y = n*g(f'CG_full_{d}')/1e6, g(f'med_full_{d}'); q = np.polyfit(np.log(x), np.log(y), 1); u = np.array([x.min(), x.max()])
    ax.loglog(x, y, mk, color=col, ms=3.5, markeredgecolor='white', markeredgewidth=.28); ax.plot(u, np.exp(np.polyval(q, np.log(u))), color=col, lw=.85, zorder=1)
    ax.text(.03, .99-.115*k, f'{lab}: slope {q[0]:.2f}, corr. {np.corrcoef(np.log(x), np.log(y))[0, 1]:.2f}', transform=ax.transAxes, va='top', fontsize=8, color=col)
ax.set_xlabel('$n_a$ × CG iterations (millions)', fontsize=8); ax.set_ylabel('Time, single grid (s)', labelpad=1); ax.set_xticks([10, 30, 100, 300]); ax.set_yticks([1, 3, 10, 30, 100]); ax.set_ylim(.9, 900); plain(ax); letter(ax, '(c)', x=-.25, y=1.12); save(f, 'work')

f, axs = plt.subplots(1, 2, figsize=(7.1, 2.45), gridspec_kw={'wspace': .33}); marks = {'138557': 'o', '100035': 's', '39245': 'D', '43149': '^', '100037': 'v'}
for ax in axs: ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6)
for q, m in marks.items():
    P = [s for v in ('full', 'site') for s in json.load(open(H/f'../precision/fields/{q}_{v}/analise.json'))['steps'].values()]; t = [s['prod']['relres_true'] for s in P]
    axs[0].loglog([s['logged']['relres_logged'] for s in P], t, m, color=blue, ms=4, markeredgecolor='white', markeredgewidth=.3, label=q)
    for k, col in (('colddiff', blue), ('colddirect', red)): axs[1].loglog([s[k]['relres_true'] for s in P], [100*abs(s[k]['C_rel']) for s in P], m, color=col, ms=4, markeredgecolor='white', markeredgewidth=.3)
ax = axs[0]; u = np.array([5e-4, 1.1e-3]); ax.plot(u, u, color=gray, lw=.7, ls='--'); ax.text(1.02e-3, 7.4e-4, 'equal', fontsize=8, color=gray, ha='right')
ax.set_xlim(4.8e-4, 1.1e-3); ax.set_ylim(5e-4, 1.6); ax.set_xticks([5e-4, 7e-4, 1e-3]); ax.set_xticklabels(['0.0005', '0.0007', '0.001']); ax.set_yticks([1e-3, 1e-2, 1e-1]); ax.set_yticklabels(['0.001', '0.01', '0.1']); ax.minorticks_off()
ax.set_xlabel('Recorded relative residual'); ax.set_ylabel('True relative residual'); ax.legend(fontsize=8, frameon=False, ncol=3, loc='upper left', handletextpad=.1, columnspacing=.7, borderaxespad=.1); letter(ax, '(a)', x=-.2, y=1.12)
ax = axs[1]; ax.text(.97, .56, 'Direct form', color=red, transform=ax.transAxes, ha='right', fontsize=8); ax.text(.97, .06, 'Difference form', color=blue, transform=ax.transAxes, ha='right', fontsize=8)
ax.set_ylim(3e-6, 300); ax.set_yticks([1e-5, 1e-3, 1e-1, 10]); ax.set_yticklabels(['0.00001', '0.001', '0.1', '10']); ax.set_xticks([1e-3, 1e-2, 1e-1]); ax.set_xticklabels(['0.001', '0.01', '0.1']); ax.minorticks_off()
ax.set_xlabel('True relative residual'); ax.set_ylabel('Compliance error (%)'); letter(ax, '(b)', x=-.24, y=1.12); save(f, 'diagnostics')
