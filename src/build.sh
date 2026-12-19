#!/bin/sh
# Monta cbb5-painel/index.html a partir do painel original + arquivos de src/
set -e
cd "$(dirname "$0")/.."
SRC=../cbb5-mapa-mental.html
OUT=index.html
{
  sed -n '1p' $SRC | sed 's/CBB 5 — Mapa Mental/Painel CBB 5/'
  echo '<meta charset="utf-8">'
  echo '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
  echo '<meta name="robots" content="noindex,nofollow">'
  sed -n '2,226p' $SRC
  cat src/auth.css
  echo '</style>'
  cat src/shell-top.html
  sed -n '243,347p' $SRC \
    | sed 's#<img class="rt-base" src="data:image/jpeg;base64,[^"]*"#<img class="rt-base" src="assets/base.jpg"#' \
    | sed 's#📬 Próximo passo: ligar esta lista ao e-mail e à agenda de Victor, Narciso e Pedrinho, para cada um receber as suas tarefas.#📬 Próximo passo: ligar esta lista ao e-mail e à agenda de cada pessoa da equipe.#' \
    | sed 's#Responsáveis e tarefas concluídas ficam salvos neste navegador.#Carregando a lista compartilhada…#' \
    | sed 's#<p class="cr-note">Datas sugeridas são ponto de partida — me diga o que mudar e eu atualizo.</p>#<p class="cr-note">Datas tracejadas são sugestões para ajustarmos.</p>#'
  cat src/shell-bottom.html
  echo '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>'
  echo '<script src="config.js?v=2"></script>'
  echo '<script>'
  echo "const RT_PHOTOS={p1:'assets/p1.jpg',p2:'assets/p2.jpg',p3:'assets/p3.jpg',p4:'assets/p4.jpg',p6:'assets/p6.jpg'};"
  sed -n '351,470p' $SRC
  sed -n '488,497p' $SRC
  sed -n '503,505p' $SRC
  sed -n '526,533p' $SRC
  echo "  legal:{t:'Assuntos legais',c:'#94A3B8'},"
  echo "  comunidade:{t:'Comunidade VIP',c:'#25D366'},"
  sed -n '534p' $SRC
  sed -n '586,611p' $SRC | sed 's/Object\.keys(CR_LANES)\.forEach(k=>{const L=CR_LANES\[k\];/Object.keys(CR_LANES).filter(k=>CR_ITEMS.some(i=>i[0]===k)).forEach(k=>{const L=CR_LANES[k];/'
  cat src/app.js
  echo '</script>'
} > $OUT
grep -c base64 $OUT || true
