# Pré-banco JSON do portal antigo — plano e fase 1 (2026-12-10)

Objetivo (Eduardo): páginas consistentes e rápidas consultando JSONs prontos,
sem depender parte de JSON e parte de OpenSheet, até o Radar 2/BD assumir.

## Inventário (HEAD 0be6f5c)
- 39 páginas citam OpenSheet. Abas mais usadas: carteiraclientes (15 páginas),
  faturados (14), postagens (12), meta_faturamento (9), campanhas_especiais (9),
  informacoes/cadastro (8), metas/banners (7), cotacoes (6).
- dados/: 62 JSONs, ~95 MB. Maiores: faturados_juliana 33 MB,
  carteiraclientes 16 MB, faturados_fabio 15 MB, faturados_lorena 10 MB.
- Causa das divergências: página carregava JSON local e depois sobrescrevia
  com OpenSheet defasado (corrigido p/ faturados em 0be6f5c).

## Desenho
1. Robô extrai relatórios Dzyon e só após sucesso gera os JSONs gerais
   (OpenSheet->JSON já existe: opensheet.py, fora dos 4 relatórios Dzyon).
2. `python3 ferramentas/gerar_manifest_portal.py` gera, deterministicamente:
   - `dados/faturados_resumo.json` (agregados mês x vendedor);
   - `dados/_manifest_portal.json` (versão + sha256/registros/bytes).
3. Páginas leem JSON local como fonte oficial; OpenSheet só fallback se o
   JSON faltar/falhar. Loader compartilhado: `assets/radar-data.js`
   (manifest sem cache + arquivo `?v=sha256`, cacheável).
4. Chunks: não duplicar os ~95 MB agora. Próxima fase: faturados por
   ano/vendedor e carteira por vendedor gerados na origem, substituindo os
   arquivos monolíticos (não somando a eles), e páginas de vendedor/mapas/
   farol/leads/custos migradas uma a uma com paridade.

## Fase 1 entregue
- Gerador + manifest + resumo (dez/2026 confere: 197 / R$ 330.238,02).
- Admin Eduardo/Alvarenga: todas as fontes locais (incl. aprovados, dólar,
  apresentação); nuvem só para o que faltar localmente.
- Metas comercial: JSONs locais em paralelo (antes: OpenSheet sequencial,
  incluindo faturados gigante); OpenSheet só fallback.

## Divisão anti-duplicidade (Lume x principal)
- Lume: fase 1 acima (gerador/manifest/admin/metas).
- Principal (sugerido): páginas de vendedor + mapas/farol na mesma regra,
  e hook do robô no PC chamando o gerador após extração+push com sucesso.
- Um dono por arquivo; reserva no recado/repo de comunicação antes de começar.
