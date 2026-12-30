"""Cantilever: compliance difference between the two codes and loss of the mirror symmetry. Usage: python3 fig.py <out.pdf>"""
import json, os, sys; import numpy as np; import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
C = os.path.dirname(os.path.abspath(__file__))+'/'; C = C if os.path.isdir(C+'w') else C+'../cantilever/'; plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55, 'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42, 'xtick.major.size': 2, 'ytick.major.size': 2})
O, B, G, V = '#b34717', '#006899', '#5b6b77', '#7a4fa3'; web = lambda n: json.load(open(C+f'w/{n}.json')); ref = lambda n: np.load(C+n+'.npz')
def diff(n, r, m): c = np.array([h[0] for h in web(n)['hist']])[:m]; return np.arange(1, m+1), np.maximum(100*np.abs(c/ref(r)['c'][:m]-1), 1e-5)
f = plt.figure(figsize=(7.1, 2.1)); axs = [f.add_axes([x, .17, w, .73]) for x, w in ((.075, .255), (.36, .255), (.70, .295))]
def frame(ax, t, x, yl, lo, hi, tk, lb):
    ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6); ax.set_yscale('log'); ax.set_xlim(1, x[-1]); ax.set_xticks(x); ax.set_ylim(lo, hi); ax.set_yticks(tk); ax.set_yticklabels(lb); ax.minorticks_off(); ax.set_xlabel('Design step'); ax.set_ylabel(yl, labelpad=2) if yl else ax.tick_params(labelleft=False); ax.set_title(t, loc='left', fontsize=8, fontweight='bold', pad=5)
T, Lb = [1e-5, 1e-4, 1e-3, 1e-2, 1e-1, 1, 10], ['0.00001', '', '0.001', '', '0.1', '', '10']; leg = dict(fontsize=7, frameon=False, handlelength=2.1, labelspacing=.25, borderaxespad=.1)
ax = axs[0]; ax.plot(*diff('A_1e-9', 'refA_sum_tight', 200), color=O, lw=1.3, label='As computed'); ax.plot(*diff('A_1e-9_sym', 'refA_sum_tight_mirror', 200), color=B, lw=1.1, ls='--', label='Averaged in both codes'); frame(ax, '(a) 60 × 20 × 4', [1, 50, 100, 150, 200], 'Compliance difference (%)', 1e-5, 200, T, Lb); ax.legend(loc='upper left', **leg)
ax = axs[1]; ax.plot(*diff('B_1e-9', 'refB_sum', 60), color=O, lw=1.3, label='120 × 40 × 8'); ax.plot(*diff('C_1e-9', 'refC_sum', 200), color=V, lw=1.1, ls=(0, (4, 1.2)), label='20 × 20 × 20'); frame(ax, '(b) Other grids, as computed', [1, 50, 100, 150, 200], None, 1e-5, 200, T, Lb); ax.legend(loc='upper left', **leg)
# scheme of the problem, 60 x 20 x 4 voxels (length, height, width) in oblique projection
q = f.add_axes([.415, .495, .185, .27]); q.axis('off'); q.set_aspect('equal'); L, H, W = 60, 20, 4; P = lambda x, y, z: (x+1.6*z*.8, y+1.6*z*.6)
for face, c in (([(0, 0, 0), (L, 0, 0), (L, H, 0), (0, H, 0)], '#e8eef2'), ([(0, H, 0), (L, H, 0), (L, H, W), (0, H, W)], '#d3dee6'), ([(L, 0, 0), (L, 0, W), (L, H, W), (L, H, 0)], '#bccbd6')): q.add_patch(plt.Polygon([P(*v) for v in face], fc=c, ec=G, lw=.6))
q.add_patch(plt.Rectangle((-4, -2), 4, H+4, fc='none', ec=G, hatch='//////', lw=0)); q.plot([0, 0], [-2, H+2], color=G, lw=1)
for z in (0, 2, 4): x, y = P(L, 0, z); q.annotate('', xy=(x, y-9), xytext=(x, y), arrowprops=dict(arrowstyle='-|>', color=O, lw=.9, mutation_scale=6, shrinkA=0, shrinkB=0))
q.set_xlim(-6, 68); q.set_ylim(-11, 28)
ax = axs[2]
N = 80; K9 = '#1f7a4d'
for n, c, s, l in (('A_1e-9', O, '-', 'Single, 4 levels'), ('A_cpu80_levels4', O, '--', 'Double, 4 levels'), ('A_1e-9_levels3', B, '-', 'Single, 3 levels'), ('A_cpu80_levels3', B, '--', 'Double, 3 levels'), ('A_cpu80_levels4_direct', K9, (0, (5, 1.2, 1, 1.2)), 'Double, 4, exact')): a = np.array([q for q in web(n)['asym'] if q[0] <= N]); ax.plot(a[:, 0], np.maximum(a[:, 1], 1e-12), color=c, ls=s, lw=1.3 if s == '-' else 1.1, label=l)
q = ref('refA_sum_tight')['field'][:N]; ax.plot(range(1, N+1), np.maximum(np.abs(q-np.flip(q, 1)).max(axis=(1, 2, 3)), 1e-12), color=G, lw=1, ls=':', label='PyTopo3D'); frame(ax, '(c) 60 × 20 × 4, asymmetry', [1, 20, 40, 60, 80], 'Largest mirror difference', 1e-12, 3e6, [1e-12, 1e-9, 1e-6, 1e-3, 1], ['10$^{-12}$', '10$^{-9}$', '10$^{-6}$', '10$^{-3}$', '1']); ax.legend(loc='upper left', ncol=2, columnspacing=.8, **leg)
f.savefig(sys.argv[1], dpi=300, bbox_inches='tight', pad_inches=.035); f.savefig(os.path.dirname(os.path.abspath(__file__))+'/fig_cant.png', dpi=170, bbox_inches='tight', pad_inches=.035)
