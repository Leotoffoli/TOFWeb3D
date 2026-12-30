def dell_err():
    import csv, json
    d = {**json.load(open('replication/verification/teste_dell.json')), **json.load(open('replication/verification/dell5.json'))}; assert len(d) == 54
    rows = list(csv.DictReader(open('replication/pairs.csv'))); r = {'rows': rows, 'full': {}, 'site': {}}
    for k, v in d.items(): i, m = k.split('_'); r[m][i] = v['err_rec']
    r['all'] = [100*abs(v['err_rec']) for v in d.values()]; return r
