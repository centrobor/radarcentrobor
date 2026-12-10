#!/usr/bin/env python3
"""Gera o pre-banco JSON do portal antigo apos extracao validada.

Uso (robo, somente apos relatorios extraidos/enviados com sucesso):
  python3 ferramentas/gerarmanifest_portal.py [--dados dados]

Saidas deterministicas (sem timestamp, para nao gerar commit vazio):
  dados/faturados_resumo.json   agregados mes x vendedor (contagem/total)
  dados/manifest_portal.json   versao + sha256/registros/bytes por dataset

Nao busca rede, nao toca OpenSheet/Dzyon/e-mail. Falha sem gravar parcial:
escreve em temporario e promove com os.replace.
"""
import argparse, hashlib, json, os, re, sys
from pathlib import Path

def num(v):
    if isinstance(v,(int,float)): return float(v)
    s=str(v or '').replace('R$','').replace(' ','').strip()
    if ',' in s: s=s.replace('.','').replace(',','.')
    try: return float(s)
    except ValueError: return 0.0

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--dados',default='dados'); a=ap.parse_args()
    dados=Path(a.dados)
    if not dados.is_dir(): sys.exit(f'pasta nao encontrada: {dados}')
    resumo={}
    for f in sorted(dados.glob('faturados_*.json')):
        if f.name=='faturados_resumo.json': continue
        rows=json.loads(f.read_text(encoding='utf-8'))
        if not isinstance(rows,list): sys.exit(f'{f}: nao e lista')
        for r in rows:
            m=re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})',str(r.get('Data','')))
            if not m: continue
            chave=f"{m.group(3)}-{int(m.group(2)):02d}"
            cod=str(r.get('Cod. Vendedor','')).strip() or '?'
            e=resumo.setdefault(chave,{}).setdefault(cod,{'registros':0,'total':0.0})
            e['registros']+=1; e['total']=round(e['total']+num(r.get('Valor Mercadoria')),2)
    saidas={'faturados_resumo.json':json.dumps(resumo,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n'}
    datasets={}
    for f in sorted(dados.glob('*.json')):
        if f.name.startswith('_manifest'): continue
        raw=saidas[f.name].encode() if f.name in saidas else f.read_bytes()
        try: parsed=json.loads(raw)
        except Exception as e: sys.exit(f'{f}: JSON invalido: {e}')
        datasets[f.name]={'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),
                          'registros':len(parsed) if isinstance(parsed,(list,dict)) else None}
    for nome,texto in saidas.items():
        if nome not in datasets:
            raw=texto.encode(); datasets[nome]={'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'registros':len(resumo)}
    versao=hashlib.sha256(json.dumps(datasets,sort_keys=True).encode()).hexdigest()[:16]
    manifest={'versao':versao,'datasets':datasets,
              'regra':'JSON local e a fonte oficial; OpenSheet so como fallback se o JSON faltar/falhar.'}
    saidas['manifest_portal.json']=json.dumps(manifest,ensure_ascii=False,sort_keys=True,indent=1)+'\n'
    for nome,texto in saidas.items():
        tmp=dados/(nome+'.tmp'); tmp.write_text(texto,encoding='utf-8'); os.replace(tmp,dados/nome)
    print(f"versao={versao} datasets={len(datasets)} meses_resumo={len(resumo)}")
if __name__=='__main__': main()
