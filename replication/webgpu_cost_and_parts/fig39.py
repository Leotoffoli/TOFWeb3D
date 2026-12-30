"""Figures after the fifteenth internal review: Figs. 4 and 8 changed. Usage: python3 out/painel39/fig39.py <out dir> [browser cost cost_s accuracy agreement volume convergence parts]"""
import csv, glob, json, os, sys; import numpy as np; import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from PIL import Image, ImageChops
out = sys.argv[1]; which = sys.argv[2:] or ['browser', 'cost', 'cost_s', 'accuracy', 'agreement', 'volume', 'convergence', 'parts']; os.makedirs(out, exist_ok=True); Q = 'out/painel33/'; J = lambda f: json.load(open(f)); med = np.median; md_ = lambda v: sorted(v)[len(v)//2]
plt.rcParams.update({'font.size': 8, 'font.family': 'Arial', 'mathtext.fontset': 'custom', 'mathtext.rm': 'Arial', 'mathtext.it': 'Arial:italic', 'mathtext.bf': 'Arial:bold', 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#7890a1', 'axes.linewidth': .55, 'xtick.major.size': 2, 'ytick.major.size': 2, 'axes.labelcolor': '#22384b', 'text.color': '#162b3a', 'pdf.fonttype': 42})
B, O, G, K, V = '#006899', '#b34717', '#5b6b77', '#1f7a4d', '#7a4fa3'; NAME = {'cantilever': 'Cantilever', 'mbb': 'MBB beam', 'lbeam': 'L-shaped beam', 'bridge': 'Bridge', 'bracket': 'Bracket', 'lug': 'Lug', 'crank': 'Bell crank'}; COL = dict(zip(NAME, [B, O, K, V, '#a8822a', '#c24f7c', '#45586b'])); MK = dict(zip(NAME, 'osD^vPX'))
def grid(ax): ax.set_axisbelow(True); ax.grid(True, color='#dce5eb', lw=.6)
def tag(ax, s, x=-.2, y=1.12): ax.text(x, y, s, transform=ax.transAxes, fontsize=9, fontweight='bold', va='top')
def save(f, n): f.savefig(f'{out}/{n}.pdf', dpi=400, bbox_inches='tight', pad_inches=.035); f.savefig(f'{out}/{n}.png', dpi=150, bbox_inches='tight', pad_inches=.035); plt.close(f)
def ticks(ax, x=None, y=None, xl=None, yl=None):
    if x is not None: ax.set_xticks(x); ax.set_xticklabels(xl or [f'{v:g}' for v in x])
    if y is not None: ax.set_yticks(y); ax.set_yticklabels(yl or [f'{v:g}' for v in y])
    ax.minorticks_off()
if 'browser' in which:
    b = J(Q+'navegador/resumo.json'); o = J(Q+'outros/dados/resumo.json'); ne = lambda g: g[0]*g[1]*g[2]; f = plt.figure(figsize=(7.25, 2.35)); T = {}
    T['Neravox'] = [(32*16*16, b['32']['neravox_s'], b['32']['tof_s']), (48*24*24, b['48']['neravox_s'], b['48']['tof_s'])]
    T['parts-sim'] = [(ne(q['grid']), q['parts']['s'], q['tof']['s']) for q in o['E4']]; F5 = sorted(o['E5'], key=lambda q: ne(q['grid'])); T['fea-t2'] = [(ne(q['grid']), q['fea']['s'], q['tof']['s']) for q in F5]; bad = [bool(q['fea']['detached'][0]) for q in F5]
    T['realtime-topopt'] = [(2*int(n)**3, b['rt'][n]['t1pc'], b['rt'][n]['two']) for n in ('64', '128')]
    for k, (n, r) in enumerate(T.items()):
        ax = f.add_axes([.058+.172*k, .2, .15, .66]); grid(ax); r = np.array(r, float); ax.loglog(r[:, 0]/1e6, r[:, 2], 'o-', color=B, ms=4, lw=1.2, mec='white', mew=.4); ax.loglog(r[:, 0]/1e6, r[:, 1], 's-', color=O, ms=4, lw=1.2, mec='white', mew=.4)
        if n == 'fea-t2': ax.loglog(r[bad, 0]/1e6, r[bad, 1], 's', color='white', ms=4.4, mec=O, mew=1)
        ax.set_xlim(.005, 9); ax.set_ylim(.8, 1500); ticks(ax, [.01, .1, 1], [1, 10, 100, 1000], yl=None if k == 0 else ['']*4); ax.set_title(n, fontsize=8, color=O, pad=3); (k == 0) and ax.set_ylabel('Time (s)', labelpad=1)
        ax.text(.97, .60 if n == 'realtime-topopt' else .04, 'TOFWeb3D', color=B, fontsize=7.2, ha='right', va='bottom', transform=ax.transAxes)
    f.text(.40, .025, 'Elements (millions)', ha='center', fontsize=8); f.text(.004, .99, '(a)', fontsize=9, fontweight='bold', va='top')
    for k, (n, l) in enumerate((('tof', 'TOFWeb3D'), ('parts', 'parts-sim'))):
        big = max(o['E4'], key=lambda q: ne(q['grid'])); c6 = J(Q+f'outros/dados/{dict(tof="tof4", parts="parts")[n]}_4_1.c64.json')['binary']; l = f'{l}: {big[n]["s"]:.0f} s, $C$ = {c6:.3f}'; ax = f.add_axes([.755, .5-.47*k, .245, .44]); ax.imshow(np.asarray(Image.open(Q+f'figs/r/e4/cantilever_{n}.ppm')), interpolation='lanczos'); ax.axis('off'); ax.text(.5, 1.0, l, transform=ax.transAxes, ha='center', va='bottom', fontsize=7.8, color=(B, O)[k])
    f.text(.752, .99, '(b)', fontsize=9, fontweight='bold', va='top'); save(f, 'browser')
if 'cost' in which:
    f, a = plt.subplots(2, 1, figsize=(3.45, 3.55), gridspec_kw={'hspace': .16, 'height_ratios': [1, 1.12]}, sharex=True); H = J(Q+'cuda_j/summary.json')['grids']; n = np.array([np.prod([int(v) for v in s.split('x')]) for s in H])/1e6; Y = J('out/painel35/runs_y/summary.json')['grids']; [(grid(x), x.axhline(1, color=G, lw=.8, ls='--')) for x in a]
    ax = a[0]; ax.loglog(n, [q['product_ratio'] for q in H.values()], 's-', color=O, ms=4.6, lw=1.3, label='Element product, original kernel', mec='white', mew=.4); ax.loglog(n, [Y[g]['product']['K1']['ratio'] for g in H], 's--', color=O, ms=4.4, lw=.9, mfc='white', mew=.9, label='Element product, rewritten kernel')
    t = [[md_(J(Q+f'triad/r{r}_{c}.json')['n'][z]['ms']) for r in (1, 2)] for z in ('3188646',) for c in ('webgpu', 'cuda')]; ax.loglog([n[-1]], [np.mean(t[0])/np.mean(t[1])], 'x', color='#22384b', ms=6, mew=1.6, label='Triad of vectors', zorder=5); ax.set_ylim(.5, 60); ticks(ax, None, [1, 3, 10, 30]); ax.legend(fontsize=7, frameon=False, loc='upper left', borderaxespad=.1, labelspacing=.25, handlelength=2.2)
    ax = a[1]
    for k, c, m in (('design', B, 'o'), ('solid', K, '^')): ax.loglog(n, [q[k]['ratio_complete'] for q in H.values()], m+'-', color=c, ms=4.6, lw=1.3, label=f'Solve, {k} field', mec='white', mew=.4)
    for k, c, m in (('design', B, 'o'), ('solid', K, '^')): ax.loglog(n, [q[k]['ratio_cg'] for q in H.values()], m+'--', color=c, ms=4, lw=.9, mfc='white', mew=.8, label=f'Iterations, {k} field')
    ax.set_ylim(.1, 14); ticks(ax, [.07, .2, .5, 1], [.1, .3, 1, 3], xl=['0.07', '0.2', '0.5', '1']); ax.set_xlabel('Elements (millions)'); ax.legend(fontsize=7, frameon=False, loc='upper left', ncol=2, borderaxespad=.1, labelspacing=.25, columnspacing=.8, handlelength=2.2); f.text(-.035, .5, 'Time in WebGPU / time in CUDA', rotation=90, va='center', ha='center', fontsize=8); tag(a[0], '(a)', x=-.13, y=1.05); tag(a[1], '(b)', x=-.13, y=1.05); save(f, 'cost')
if 'cost_s' in which:
    f, a = plt.subplots(1, 2, figsize=(5.2, 2.15), gridspec_kw={'wspace': .38}); [grid(x) for x in a]
    d = J('out/painel29/browser_time.json'); P = {r['id']: float(r['n']) for r in csv.DictReader(open('out/dell27/pairs.csv'))}; x = np.array([P[i]/1e3 for i in d]); y = np.array([d[i]['ratio'] for i in d]); a[0].axhline(1, color=G, lw=.8, ls='--'); a[0].semilogx(x, y, 'o', color=B, ms=3.8, mec='white', mew=.4); a[0].set_ylim(0, 1.25); ticks(a[0], [30, 100, 300, 600], [0, .25, .5, .75, 1, 1.25]); a[0].set_xlabel('Active voxels (thousands)'); a[0].set_ylabel('Time, Chrome / Node.js'); a[0].text(.97, .07, f'median {med(y):.2f}', transform=a[0].transAxes, ha='right'); tag(a[0], '(a)')
    rd = lambda d: {os.path.basename(p)[:-5]: J(p) for p in glob.glob(Q+d+'/*.json')}; La, Lb = rd('leitura_nv/leitura_a'), rd('leitura_nv/leitura_b'); ax = a[1]; ax.axhline(1, color=G, lw=.8, ls='--')
    for k, (c, m) in {'5': (B, 'o'), '10': (O, '^')}.items(): ax.semilogx([P[i]/1e3 for i in La if i in Lb], [(La[i][k]['seconds']+Lb[i][k]['seconds'])/(La[i]['2']['seconds']+Lb[i]['2']['seconds']) for i in La if i in Lb], m, color=c, ms=3.8, mec='white', mew=.4, label=f'every {k}')
    ax.set_ylim(0, 3); ticks(ax, [30, 100, 300, 600], [0, .5, 1, 1.5, 2, 2.5, 3]); ax.set_xlabel('Active voxels (thousands)'); ax.set_ylabel('Time / time with a test every 2'); ax.legend(fontsize=7, frameon=False, loc='upper left', title='Residual tested', title_fontsize=7, borderaxespad=.1); tag(ax, '(b)'); save(f, 'cost_s')
if 'accuracy' in which:
    f, a = plt.subplots(1, 3, figsize=(7.4, 2.2), gridspec_kw={'wspace': .62}); [grid(x) for x in a]; ax = a[0]; mk = {'138557': 'o', '100035': 's', '39245': 'D', '43149': '^', '100037': 'v', '60745': 'P', '64444': 'X'}
    side = {}; from pathlib import Path
    for i in mk: side[i] = max(int(v) for v in Path(f'parts/thingi_{i}.TopVoxel').read_text(errors='ignore').split('Resolution:')[1].split()[:3])
    for i, m in mk.items():
        S = {}; p = f'out/precisao/{i}_full/analise.json'
        if os.path.exists(p): S[1] = J(p)['steps']['1']
        for s in (2, 3):
            p = f'out/painel26/refino/{i}_x{s}.json'
            if os.path.exists(p): S[s] = J(p)['steps']['1']
        n = np.array([side[i]*s for s in S]); e = np.array([S[s]['colddirect']['C_rel'] for s in S]); h = np.array([abs(S[s]['colddiff']['C_rel']) for s in S]); ax.loglog(n, 100*e/(1+e), m+'-', color=O, ms=4, lw=1, mec='white', mew=.4); ax.loglog(n, 100*h, m+'-', color=B, ms=4, lw=1, mec='white', mew=.4)
    for c in (.35, 9): u = np.array([110, 430]); ax.plot(u, c*(u/110)**2, color=G, lw=.8, ls='--')
    ax.set_ylim(1e-7, 300); ticks(ax, [128, 256, 384], [1e-5, 1e-3, 1e-1, 10], yl=['0.00001', '0.001', '0.1', '10']); ax.set_xlabel('Voxels along the longest side'); ax.set_ylabel('Error or loss of stiffness (%)'); ax.text(.97, .50, 'Direct form', color=O, transform=ax.transAxes, ha='right', fontsize=7.5); ax.text(.97, .03, 'Difference form', color=B, transform=ax.transAxes, ha='right', fontsize=7.5); tag(ax, '(a)', x=-.3)
    ax = a[1]
    for i in ('138557', '100035', '39245', '43149', '100037'):
        P = [s for v in ('full', 'site') for s in J(f'out/precisao/{i}_{v}/analise.json')['steps'].values()]
        for k, c in (('colddiff', B), ('colddirect', O)): ax.loglog([s[k]['relres_true'] for s in P], [100*abs(s[k]['C_rel']) for s in P], mk[i], color=c, ms=4, mec='white', mew=.4)
    ax.set_ylim(1e-7, 300); ticks(ax, [1e-3, 1e-2, 1e-1], [1e-5, 1e-3, 1e-1, 10], yl=['0.00001', '0.001', '0.1', '10']); ax.set_xlabel('True relative residual'); ax.set_ylabel('Error of the compliance (%)'); ax.text(.97, .52, 'Direct form', color=O, transform=ax.transAxes, ha='right', fontsize=7.5); ax.text(.97, .05, 'Difference form', color=B, transform=ax.transAxes, ha='right', fontsize=7.5); tag(ax, '(b)', x=-.3)
    ax = a[2]; exec(open(Q+'dell_err.py').read()); E = dell_err()
    for m, c, s, l in (('full', B, 'o', 'Single grid'), ('site', O, '^', 'Coarse start')): ax.loglog([float(r['n'])/1e3 for r in E['rows']], [100*abs(E[m][r['id']]) for r in E['rows']], s, color=c, ms=3.8, mec='white', mew=.4, label=l)
    ax.axhline(max(E['all']), color=G, lw=.8, ls='--'); ax.set_ylim(1.5e-6, .1); ticks(ax, [30, 100, 300, 600], [1e-5, 1e-4, 1e-3, 1e-2, 1e-1], yl=['0.00001', '0.0001', '0.001', '0.01', '0.1']); ax.set_xlabel('Active voxels (thousands)'); ax.set_ylabel(r'Error of $C_{\mathrm{opt}}$ (%)'); ax.legend(fontsize=7, frameon=True, framealpha=1, edgecolor='#c7d2da', fancybox=False, loc='upper right', borderaxespad=.3); tag(ax, '(c)', x=-.36); save(f, 'accuracy')
if 'agreement' in which:
    R = [r for r in csv.DictReader(open('out/dell27/pairs.csv')) if r['XL']]; h = lambda k: np.array([float(r[k]) for r in R]); f = plt.figure(figsize=(7.15, 2.1)); a = [f.add_axes([.06, .19, .25, .72]), f.add_axes([.40, .19, .25, .72]), f.add_axes([.69, .53, .31, .42]), f.add_axes([.69, .04, .31, .42])]; ax = a[0]; grid(ax); ax.axhspan(-1, 1, color='#d6edec', zorder=-2); ax.axhline(0, lw=.65, color=G)
    for m, c, s, l in (('full', B, 'o', 'Single grid'), ('site', O, '^', 'Coarse start')): ax.plot(h(f'J_{m}_D'), 100*(h(f'r_{m}_D')-1), s, color=c, ms=3.8, mec='white', mew=.4, label=l)
    ax.set_xlabel('Overlap $J$ with the design of TOP3D_XL'); ax.set_ylabel('100 ($R$ − 1)', labelpad=1); ax.set_xlim(.6, 1.02); ax.set_ylim(-4.9, 3.6); ax.legend(fontsize=7, frameon=True, framealpha=1, edgecolor='#c7d2da', fancybox=False, loc='lower right', borderaxespad=.1); tag(ax, '(a)', x=-.22)
    D = 'out/painel26/classic/'; web = lambda n: np.array([q[0] for q in J(D+f'w/{n}.json')['hist']]); ax = a[1]; grid(ax); k = np.arange(1, 201); r = np.load(D+'refA_sum_tight.npz'); s = np.load(D+'refA_sum_tight_mirror.npz'); u = s['c'][-1]
    for y, c, z, w, l in ((web('A_1e-9'), O, '-', 1.3, 'TOFWeb3D'), (r['c'], '#e3a27f', '--', 1.3, 'PyTopo3D'), (web('A_1e-9_sym'), B, '-', 1.6, 'TOFWeb3D, symmetric'), (s['c'], '#9fd0e6', '--', 1.1, 'PyTopo3D, symmetric')): ax.plot(k[4:], y[4:200]/u, color=c, ls=z, lw=w, label=l)
    ax.set_ylim(.98, 1.16); ax.set_xlim(5, 200); ticks(ax, [5, 50, 100, 150, 200], [1, 1.05, 1.1, 1.15]); ax.set_xlabel('Design step'); ax.set_ylabel('Relative filtered compliance'); ax.legend(fontsize=6.8, frameon=False, loc='upper right', borderaxespad=.1, labelspacing=.2); tag(ax, '(b)', x=-.24)
    w = np.fromfile(D+'w/A_1e-9_60.f32', np.float32); fld = r['field'][59]
    for ax, x, t in ((a[2], w, '(c) TOFWeb3D'), (a[3], fld, '(d) PyTopo3D')):
        x = x.reshape(60, 20, 4) if x.ndim == 1 else x.transpose(1, 2, 0)
        q = np.zeros(x.size); q[np.argsort(-x.reshape(-1), kind='stable')[:round(.3*x.size)]] = 1; q = q.reshape(x.shape).sum(2); ax.imshow(q.T, origin='lower', cmap=matplotlib.colors.LinearSegmentedColormap.from_list('b', ['#f3f6f8', '#7fb3cd', '#0b4f75']), interpolation='nearest', vmin=0, vmax=4); ax.set_xticks([]); ax.set_yticks([]); [z.set_visible(True) for z in ax.spines.values()]; ax.text(0, 1.03, t, transform=ax.transAxes, fontsize=8, fontweight='bold', va='bottom')
    save(f, 'agreement')
if 'volume' in which:
    Vs = [.2, .3, .4, .5, .6]; vol = J(Q+'volume.json'); f = plt.figure(figsize=(7.15, 3.9)); a = [f.add_axes([.07, .56, .38, .41]), f.add_axes([.56, .56, .38, .41])]; ax = a[0]; grid(ax); Z = {}
    for n in NAME:
        r = {v: J(p) for v in Vs for p in glob.glob(Q+f'estruturas/vol/{n}_*_{v}_one.json')}; Z[n] = r; W = [v for v in Vs if (n, v) != ('crank', .2)]; ax.plot(W, [100*r[v]['solid']['C']/r[v]['binary']['C'] for v in W], MK[n]+'-', color=COL[n], ms=4, lw=1.2, mec='white', mew=.4, label=NAME[n])
    ax.set_ylim(0, 100); ticks(ax, Vs, [0, 25, 50, 75, 100]); ax.set_xlabel('Volume fraction $V$*'); ax.set_ylabel('Stiffness / full part (%)'); ax.legend(fontsize=7, frameon=False, loc='lower right', ncol=2, borderaxespad=.1, labelspacing=.25, columnspacing=.8); tag(ax, '(a)', x=-.17, y=1.08)
    ax = a[1]; grid(ax); q = [vol['by'][str(v)] for v in Vs]; ax.fill_between(Vs, [z['gap_min'][0] for z in q], [z['gap_max'][0] for z in q], color='#cfe0ea', lw=0, label='27 files, range'); ax.plot(Vs, [z['gap_median'] for z in q], color='#22384b', lw=1.8, label='27 files, median')
    for n in NAME: W = [v for v in Vs if (n, v) != ('crank', .2)]; ax.plot(W, [100*(1-Z[n][v]['binary']['C']/Z[n][v]['C']) for v in W], MK[n], color=COL[n], ms=4, mec='white', mew=.4)
    ax.set_ylim(0, 30); ticks(ax, Vs, [0, 5, 10, 15, 20, 25, 30]); ax.set_xlabel('Volume fraction $V$*'); ax.set_ylabel('Gap, field to binary design (%)'); ax.legend(fontsize=7, frameon=False, loc='upper right', borderaxespad=.1); tag(ax, '(b)', x=-.17, y=1.08)
    part = 'bracket'
    for k, v in enumerate((.2, .3, .5)): ax = f.add_axes([.03+.32*k, 0, .31, .43]); ax.imshow(np.asarray(Image.open(Q+f'figs/r/{part}_v{int(100*v)}.ppm'))); ax.axis('off'); r = Z[part][v]; ax.text(.5, -.02, f'$V$* = {v:.2f}: {100*r["solid"]["C"]/r["binary"]["C"]:.0f}% of the stiffness', transform=ax.transAxes, ha='center', fontsize=8); (k == 0) and ax.text(.02, 1, '(c)', transform=ax.transAxes, fontsize=9, fontweight='bold', va='top')
    save(f, 'volume')

def part_id(n): q = {'lug': 2, 'crank': 384}.get(n, 4); v = {'cantilever': .3, 'mbb': .35, 'lbeam': .35, 'bridge': .3, 'bracket': .3, 'lug': .5, 'crank': .5}[n]; return f'{n}_{q}_{v:g}'
if 'convergence' in which:
    f, a = plt.subplots(1, 2, figsize=(7.15, 2.4), gridspec_kw={'wspace': .28}); [grid(x) for x in a]; N_ = Q+'node33/'
    for n in ('cantilever', 'bridge', 'bracket', 'lug'):
        i = part_id(n); go = n in ('cantilever', 'bridge'); one = J(N_+f'{i}_{"conv1" if go else "one"}.json'); two = J(N_+f'{i}_{"conv2" if go else "two"}.json'); c0 = one['hist'][59][1]
        for r, ls, lw in ((one, '-', 1.4), (two, (0, (3, 1.5)), 1.2)):
            h = r['hist']; end = r['conv']['stepsBeforeLimit'] if go else (60 if r is one else len(h)); k = np.array([j+1 for j, q in enumerate(h) if q[0] == 0]); c = np.array([q[1] for q in h if q[0] == 0])/c0; m = np.array([q[5] if q[5] else np.nan for q in h if q[0] == 0]); u = k <= end
            for ax, y in ((a[0], c), (a[1], m)): ax.plot(k[u], y[u], color=COL[n], ls=ls, lw=lw, label=NAME[n] if r is one and ax is a[0] else None); go and ax.plot(k[k >= end], y[k >= end], color=COL[n], ls=ls, lw=.7)
    a[0].set_ylim(.94, 1.10); ticks(a[0], None, [.94, .98, 1.02, 1.06, 1.10]); a[0].set_ylabel('Relative filtered compliance'); a[0].legend(fontsize=7, frameon=False, loc='upper right', borderaxespad=.1); a[1].set_yscale('log'); a[1].set_ylim(1e-5, .2); ticks(a[1], None, [1e-4, 1e-3, 1e-2, 1e-1], yl=['0.0001', '0.001', '0.01', '0.1']); a[1].set_ylabel('Mean density change in one step'); [x.set_xlabel('Design step, all grids') for x in a]; [x.set_xlim(1, None) for x in a]; [x.axvline(v, color=G, lw=.9, ls=':', zorder=1) for x in a for v in (60, 110)]; tag(a[0], '(a)', x=-.15); tag(a[1], '(b)', x=-.17); save(f, 'convergence')
def support(ax, p, d, L=62):
    t = np.array([-d[1], d[0]]); q = np.array([p, p+d*L+t*L*.62, p+d*L-t*L*.62]); ax.add_patch(plt.Polygon(q, closed=True, fc='white', ec='#1c7a4a', lw=1, clip_on=False, zorder=5)); e = np.array([p+d*L*1.28+t*L*.8, p+d*L*1.28-t*L*.8]); ax.plot(e[:, 0], e[:, 1], color='#1c7a4a', lw=1.2, clip_on=False, zorder=5)
if 'parts' in which:
    TM = J('out/painel38/num38.json')['parts']
    f = plt.figure(figsize=(7.25, 4.6)); cw, ch = .25, .27; order = ['cantilever', 'mbb', 'lbeam', 'bridge', 'bracket', 'lug', 'crank']; cells = [(0, 0), (2, 0), (0, 1), (2, 1), (0, 2), (2, 2), (1, 3)]
    for k, n in enumerate(order):
        r = J(Q+f'familia_chrome/{part_id(n)}_two.json'); m = J(Q+f'figs/r/{n}.json'); c, l = cells[k];
        if n == 'cantilever':   # the fixed end face is hidden: its symbol goes to the middle of the visible edge of the face
            im = np.asarray(Image.open(Q+f'figs/r/{n}_domain.ppm')).astype(int); ink = (im.min(2) < 200); xl = int(np.flatnonzero(ink.any(0))[0])+4; ys = np.flatnonzero(ink[:, xl]); m['supports'] = [{'at': [xl-4, float(ys.mean())], 'dir': [-1, 0]}]
        x0, y0 = c*cw, 1-(l+1)*ch
        for j, s in enumerate(('domain', 'design')): ax = f.add_axes([x0+j*cw, y0+.03, cw, ch-.03]); ax.imshow(np.asarray(Image.open(Q+f'figs/r/{n}_{s}.ppm')), interpolation='lanczos'); ax.axis('off'); (j == 0) and [ax.annotate('', xy=np.array(q['at']), xytext=np.array(q['at'])-np.array(q['dir'])/np.hypot(*q['dir'])*190, arrowprops=dict(arrowstyle='-|>', color='#c62828', lw=1.6, shrinkA=0, shrinkB=0), annotation_clip=False) for q in m.get('arrows', [{'at': m['load'], 'dir': m['dir']}])]; (j == 0) and [support(ax, np.array(q['at']), np.array(q['dir'])) for q in m['supports']]
        f.text(x0+cw, y0+.012, f'({"abcdefg"[k]}) {NAME[n]}: {r["nAct"]/1e6:.1f} million, $V$* = {r["V"]:.2f}, {TM[part_id(n)+"_two"]["median"]:.1f} s', ha='center', fontsize=7.8)
    save(f, 'parts')
