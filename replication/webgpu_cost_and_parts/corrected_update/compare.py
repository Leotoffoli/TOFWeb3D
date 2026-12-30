# Runs of the 27 files with the corrected update against those of the first version, step by step. Usage: python3 replication/webgpu_cost_and_parts/corrected_update/compare.py
import json; from pathlib import Path
R = Path('replication'); n = 0
for p in sorted((R/'webgpu_cost_and_parts/corrected_update/files27').glob('*.json')):
    a, b = (json.loads(q.read_text())['hist'] for q in (R/'series/m4'/p.name, p)); assert [h[:5] for h in a] == [h[:5] for h in b], p.name; n += len(a)
print('equal in all', n, 'steps')
