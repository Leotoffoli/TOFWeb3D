// Element matrix of fea-t2 against the unit hexahedron of this work. Usage: node elemento.mjs <folder of the clones>
import { ke64 } from '../../verification/lib.mjs'; const { KE_24x24: A } = await import(process.argv[2] + '/fea-t2/src/fea/hex8Ke.js'), B = ke64(); let r = 0, m = 0;
for (let i = 0; i < 576; i++) { m = Math.max(m, Math.abs(B[i])); r = Math.max(r, Math.abs(A[i] - 2 * B[i])); } console.log('K00 ratio', A[0] / B[0], 'largest |A - 2B| / max|B|', r / m);
