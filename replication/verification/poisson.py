# Sign of the energy that the element matrix, rounded to 32 bits, gives to a unit translation, for several values of Poisson's ratio
import numpy as np; np.seterr(all='ignore')
def ke(nu, E=1.):
    D = np.zeros((6, 6)); D[:3, :3] = nu; D[[0, 1, 2], [0, 1, 2]] = 1-nu; D[[3, 4, 5], [3, 4, 5]] = (1-2*nu)/2; D *= E/((1+nu)*(1-2*nu)); g = 1/np.sqrt(3); K = np.zeros((24, 24))
    L = np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]])*2-1
    for a in (-g, g):
        for b in (-g, g):
            for c in (-g, g):
                d = np.array([[s*(1+t*b)*(1+p*c)/4, t*(1+s*a)*(1+p*c)/4, p*(1+s*a)*(1+t*b)/4] for s, t, p in L]); B = np.zeros((6, 24))
                for i, (x, y, z) in enumerate(d): B[0, 3*i] = x; B[1, 3*i+1] = y; B[2, 3*i+2] = z; B[3, 3*i:3*i+2] = y, x; B[4, 3*i+1:3*i+3] = z, y; B[5, 3*i] = z; B[5, 3*i+2] = x
                K += B.T@D@B/8
    return K
T = np.zeros((24, 3)); T[np.arange(24), np.arange(24)%3] = 1
def en(nu): K = ke(nu); return (T.T@(K.astype(np.float32).astype(float)-K)@T)[0, 0]
for nu in (.2, .25, .29, .3, .31, .33, .35, .4, .45): print('nu = %.2f: energy of a unit translation %+.1e' % (nu, en(nu)))
v = np.array([en(nu) for nu in np.arange(.2, .4501, .001)]); print('0.200 to 0.450 in steps of 0.001: negative in %d of %d' % ((v < 0).sum(), v.size))
