// Classic DTU TopOpt 3D benchmark presets (minimum compliance, structured Hex8 grids).
// Grids use multiples of 16 for exact Galerkin multigrid coarsening and smooth mobile WebGPU execution.

export const cantileverGrid = [64, 32, 32];
export const cantileverLoads = [0, 16, 32];
export const cantileverSupports = ['left', 'bottom', 'top'];

export function dtuCantilever(yLoad = 0, sups = ['left']) {
  const [X, Y, Z] = cantileverGrid;
  const solid = [], fixed = [], loads = [], passive = [];
  const hasL = sups.includes('left'), hasB = sups.includes('bottom'), hasT = sups.includes('top');
  const node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1));
  for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) {
    const i = Y - y + Y * (x + X * z);
    solid.push(i);
    const ld = (yLoad === 0 && x === X - 1 && y === 0)
      || (yLoad === 16 && x === X - 1 && y >= 14 && y < 18 && z >= 14 && z < 18)
      || (yLoad === 32 && x === X - 1 && y === Y - 1);
    const sp = (hasB && x >= 28 && x < 36 && y === 0)
      || (hasT && x >= 28 && x < 36 && y === Y - 1);
    if (ld || sp) passive.push(i);
  }
  if (hasL) {
    for (let z = 0; z <= Z; z++) for (let y = 0; y <= Y; y++) {
      fixed.push(node(0, y, z) + ' 1 1 1');
    }
  }
  if (hasB) {
    for (let z = 0; z <= Z; z++) for (let x = 28; x <= 36; x++) {
      fixed.push(node(x, 0, z) + ' 1 1 1');
    }
  }
  if (hasT) {
    for (let z = 0; z <= Z; z++) for (let x = 28; x <= 36; x++) {
      fixed.push(node(x, Y, z) + ' 1 1 1');
    }
  }
  const loadNodes = [];
  if (yLoad === 0) {
    for (let z = 0; z <= Z; z++) loadNodes.push(node(X, 0, z));
  } else if (yLoad === 16) {
    for (let z = 14; z <= 18; z++) for (let y = 14; y <= 18; y++) loadNodes.push(node(X, y, z));
  } else {
    for (let z = 0; z <= Z; z++) loadNodes.push(node(X, Y, z));
  }
  const fy = -1 / loadNodes.length;
  for (const n of loadNodes) loads.push(n + ' 0 ' + fy + ' 0');
  return [
    '#Voxel Model TOFWeb3D DTU Cantilever', 'Version: 1.0', 'Resolution: ' + cantileverGrid.join(' '), 'Density values: 0',
    'Solid voxels: ' + solid.length, ...solid,
    'Passive elements: ' + passive.length, ...passive,
    'Fixations: ' + fixed.length, ...fixed,
    'Loads: ' + loads.length, ...loads, ''
  ].join('\n');
}

export const mbbGrid = [96, 32, 16];
export const mbbLoads = [32, 16, 0];
export const mbbSupports = ['left', 'center', 'right'];

export function dtuMbb(yLoad = 32, sups = ['left', 'right']) {
  const [X, Y, Z] = mbbGrid;
  const solid = [], fixed = [], loads = [], passive = [];
  const hasL = sups.includes('left'), hasC = sups.includes('center'), hasR = sups.includes('right');
  const node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1));
  for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) {
    const i = Y - y + Y * (x + X * z);
    solid.push(i);
    const sup = (hasL && x <= 1 && y === 0) || (hasC && x >= 46 && x < 50 && y === 0);
    const ld = (yLoad === 32 && x >= X - 2 && y === Y - 1)
      || (yLoad === 16 && x === X - 1 && y >= 15 && y < 17)
      || (yLoad === 0 && x >= X - 2 && y === 0);
    if (sup || ld) passive.push(i);
  }
  // Symmetry plane on right face (x = X): ux = 0 (roller); if selected alone, pin non-load bands vertically too.
  if (hasR) {
    const onlyR = !hasL && !hasC;
    for (let z = 0; z <= Z; z++) for (let y = 0; y <= Y; y++) {
      const pinV = onlyR && ((y >= 6 && y <= 10) || (y >= 22 && y <= 26));
      fixed.push(node(X, y, z) + (pinV ? ' 1 1 1' : ' 1 0 0'));
    }
  }
  const mask = hasR ? ' 0 1 1' : ' 1 1 1';
  if (hasL) {
    for (let z = 0; z <= Z; z++) for (let x = 0; x <= 2; x++) {
      fixed.push(node(x, 0, z) + mask);
    }
  }
  if (hasC) {
    for (let z = 0; z <= Z; z++) for (let x = 46; x <= 50; x++) {
      fixed.push(node(x, 0, z) + mask);
    }
  }
  const loadNodes = [];
  if (yLoad === 32) {
    for (let z = 0; z <= Z; z++) for (let x = X - 2; x <= X; x++) loadNodes.push(node(x, Y, z));
  } else if (yLoad === 16) {
    for (let z = 0; z <= Z; z++) for (let y = 15; y <= 17; y++) loadNodes.push(node(X, y, z));
  } else {
    for (let z = 0; z <= Z; z++) for (let x = X - 2; x <= X; x++) loadNodes.push(node(x, 0, z));
  }
  const fy = -1 / loadNodes.length;
  for (const n of loadNodes) loads.push(n + ' 0 ' + fy + ' 0');
  return [
    '#Voxel Model TOFWeb3D DTU MBB Beam', 'Version: 1.0', 'Resolution: ' + mbbGrid.join(' '), 'Density values: 0',
    'Solid voxels: ' + solid.length, ...solid,
    'Passive elements: ' + passive.length, ...passive,
    'Fixations: ' + fixed.length, ...fixed,
    'Loads: ' + loads.length, ...loads, ''
  ].join('\n');
}

export const lbeamGrid = [64, 64, 16];
export const lbeamLoads = [26, 13, 0];
export const lbeamSupports = ['top', 'left', 'bottom'];

export function dtuLbeam(yLoad = 13, sups = ['top']) {
  const [X, Y, Z] = lbeamGrid;
  const arm = 26;
  const solid = [], fixed = [], loads = [], passive = [];
  const hasT = sups.includes('top'), hasL = sups.includes('left'), hasB = sups.includes('bottom');
  const node = (x, y, z) => 1 + Y - y + (Y + 1) * (x + z * (X + 1));
  for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) {
    if (x >= arm && y >= arm) continue;
    const i = Y - y + Y * (x + X * z);
    solid.push(i);
    const ld = (yLoad === 26 && x >= X - 2 && y === arm - 1)
      || (yLoad === 13 && x === X - 1 && y >= 11 && y < 15)
      || (yLoad === 0 && x >= X - 2 && y === 0);
    const sp = (hasL && x === 0 && y >= 20 && y < 44)
      || (hasB && x < arm && y === 0);
    if (ld || sp) passive.push(i);
  }
  if (hasT) {
    for (let z = 0; z <= Z; z++) for (let x = 0; x <= arm; x++) {
      fixed.push(node(x, Y, z) + ' 1 1 1');
    }
  }
  if (hasL) {
    for (let z = 0; z <= Z; z++) for (let y = 20; y <= 44; y++) {
      fixed.push(node(0, y, z) + ' 1 1 1');
    }
  }
  if (hasB) {
    for (let z = 0; z <= Z; z++) for (let x = 0; x <= arm; x++) {
      fixed.push(node(x, 0, z) + ' 1 1 1');
    }
  }
  const loadNodes = [];
  if (yLoad === 26) {
    for (let z = 0; z <= Z; z++) for (let x = X - 2; x <= X; x++) loadNodes.push(node(x, arm, z));
  } else if (yLoad === 13) {
    for (let z = 0; z <= Z; z++) for (let y = 11; y <= 15; y++) loadNodes.push(node(X, y, z));
  } else {
    for (let z = 0; z <= Z; z++) for (let x = X - 2; x <= X; x++) loadNodes.push(node(x, 0, z));
  }
  const fy = -1 / loadNodes.length;
  for (const n of loadNodes) loads.push(n + ' 0 ' + fy + ' 0');
  return [
    '#Voxel Model TOFWeb3D DTU L-Beam', 'Version: 1.0', 'Resolution: ' + lbeamGrid.join(' '), 'Density values: 0',
    'Solid voxels: ' + solid.length, ...solid,
    'Passive elements: ' + passive.length, ...passive,
    'Fixations: ' + fixed.length, ...fixed,
    'Loads: ' + loads.length, ...loads, ''
  ].join('\n');
}
