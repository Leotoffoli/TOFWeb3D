"""32 x 64 bits on the same density field.
For each dumped step: assembles K in float64 from the f32 modulus field (only active elements),
solves K u = f with smoothed-aggregation AMG + CG to rtol 1e-10, and compares with the f32 solutions:
true relative residual, compliance f.u, energy-norm error, and the element sensitivity on free elements.
Usage: python3 analisa_prec.py <dumpdir> [...]"""
import json, sys, time
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spla
import pyamg

LOCAL = np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]])

def ke_hex8(nu=0.3):
    lam = nu/((1+nu)*(1-2*nu)); mu = 1/(2*(1+nu))
    D = np.zeros((6,6)); D[:3,:3] = lam; D[range(3),range(3)] += 2*mu; D[3:,3:] = np.eye(3)*mu
    g = (0.5-0.5/np.sqrt(3), 0.5+0.5/np.sqrt(3)); K = np.zeros((24,24))
    for gx in g:
        for gy in g:
            for gz in g:
                B = np.zeros((6,24))
                for a,(x,y,z) in enumerate(LOCAL):
                    fx=gx if x else 1-gx; fy=gy if y else 1-gy; fz=gz if z else 1-gz
                    dn=((1 if x else -1)*fy*fz, fx*(1 if y else -1)*fz, fx*fy*(1 if z else -1))
                    B[0,3*a],B[1,3*a+1],B[2,3*a+2]=dn; B[3,3*a],B[3,3*a+1]=dn[1],dn[0]
                    B[4,3*a+1],B[4,3*a+2]=dn[2],dn[1]; B[5,3*a],B[5,3*a+2]=dn[2],dn[0]
                K += B.T@D@B/8
    return K

def edof_active(nx, ny, nz, act):
    e = np.nonzero(act)[0]
    ez = e % nz; t = e // nz; ey = t % ny; ex = t // ny
    nodes = np.stack([((ex+a)*(ny+1)+(ey+b))*(nz+1)+(ez+c) for a,b,c in LOCAL], 1)
    return e, (3*nodes[:,:,None]+np.arange(3)).reshape(-1,24)

def rd(d, n, t="<f4"):
    return np.fromfile(f"{d}/{n}", t)

def main(d):
    m = json.load(open(f"{d}/meta.json")); nx, ny, nz = m["shape"]
    ke = ke_hex8()
    f = rd(d, "f.bin").astype(np.float64); fixed = rd(d, "fixed.bin", "u1").astype(bool)
    typ = rd(d, "type.bin", "u1"); act = typ > 0
    eact, ed = edof_active(nx, ny, nz, act)
    free_el = typ[eact] == 1
    out = {"file": m["file"], "n_active": int(act.sum()), "steps": {}}
    for k, s in m["steps"].items():
        t0 = time.time()
        E = rd(d, f"E_{k}.bin").astype(np.float64)[eact]
        I = np.repeat(ed, 24, axis=1).ravel(); J = np.tile(ed, (1, 24)).ravel()
        V = (E[:, None]*ke.ravel()[None, :]).ravel()
        K = sp.csr_matrix((V, (I.astype(np.int64), J.astype(np.int64))), shape=(f.size, f.size)); del I, J, V
        used = np.zeros(f.size, bool); used[ed.ravel()] = True
        fr = used & ~fixed
        Kf = K[fr][:, fr].tocsr(); b = f[fr]; nb = np.linalg.norm(b)
        # rigid-body near-null space for the AMG hierarchy
        nid = np.nonzero(fr)[0]; node = nid // 3; comp = nid % 3
        c = node % (nz+1); t = node // (nz+1); y = t % (ny+1); x = t // (ny+1)
        B = np.zeros((nid.size, 6))
        for q in range(3): B[comp == q, q] = 1.0
        B[comp == 0, 3] = -y[comp == 0]; B[comp == 1, 3] = x[comp == 1]
        B[comp == 1, 4] = -c[comp == 1]; B[comp == 2, 4] = y[comp == 2]
        B[comp == 0, 5] = c[comp == 0]; B[comp == 2, 5] = -x[comp == 2]
        ml = pyamg.smoothed_aggregation_solver(Kf, B=B, max_coarse=2000)
        M = ml.aspreconditioner(cycle="V")
        u_prod = rd(d, f"u_prod_{k}.bin").astype(np.float64)
        res = []
        u64, info = spla.cg(Kf, b, x0=u_prod[fr], rtol=1e-10, maxiter=4000, M=M, callback=lambda xk: res.append(1))
        r64 = np.linalg.norm(b - Kf@u64)/nb
        C64 = float(b@u64)
        def en(u):  # element energy with unit modulus, on active elements
            ue = np.zeros(f.size); ue[fr] = u
            U = ue[ed]
            return np.einsum("ij,jk,ik->i", U, ke, U)
        q64 = en(u64)
        xph = rd(d, f"xphys_{k}.bin").astype(np.float64)[eact]
        g64 = -3*(1-1e-4)*xph**2*q64
        rec = {"C64": C64, "relres64": float(r64), "cg64": len(res), "cg64_info": int(info),
               "c_logged": s["c_logged"], "c_logged_rel": s["c_logged"]/C64 - 1}
        nK64 = np.sqrt(u64@(Kf@u64))
        for tag in ("prod", "colddiff", "colddirect"):
            u = rd(d, f"u_{tag}_{k}.bin").astype(np.float64)[fr]
            du = u - u64
            rec[tag] = {"relres_true": float(np.linalg.norm(b - Kf@u)/nb),
                        "C_rel": float(b@u)/C64 - 1,
                        "err_energy": float(np.sqrt(du@(Kf@du))/nK64)}
        dc = rd(d, f"dc_{k}.bin").astype(np.float64)[eact]
        gf, df = g64[free_el], dc[free_el]
        rec["sens_relL2"] = float(np.linalg.norm(df-gf)/np.linalg.norm(gf))
        big = np.abs(gf) > 1e-3*np.abs(gf).max()
        rec["sens_maxrel_big"] = float(np.max(np.abs(df[big]/gf[big]-1)))
        rec["logged"] = {kk: s[kk] for kk in ("cg", "relres_logged")} | {"cold_diff": s["cold_diff"], "cold_direct": s["cold_direct"]}
        rec["s"] = round(time.time()-t0, 1)
        out["steps"][k] = rec
        print(m["file"].split("/")[-1], k, json.dumps(rec), flush=True)
    json.dump(out, open(f"{d}/analise.json", "w"), indent=1)

if __name__ == "__main__":
    for d in sys.argv[1:]:
        main(d)
