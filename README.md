# Site do NT

Site estático (HTML/CSS/JS puro, sem build). Para publicar no Vercel: arraste esta pasta em vercel.com/new
ou rode `npx vercel` dentro dela. Também abre direto pelo `index.html`.

## Editar
- `js/site.config.js` — textos, projetos (link do YouTube gera miniatura e player), serviços, redes, status das comissões.

## Estrutura
- `index.html` — marcação
- `css/site.css` — visual
- `js/app.js` — claquete de entrada, sons sintetizados, timeline/capítulos, menu, cursor, projetos, player, solicitação de orçamento, voltar ao topo
- `js/nt-hero.js` — ilustração animada (WebGL) dentro do monitor
- `assets/deaz.data.js` — atlas + esqueleto + imagens da animação

Atalhos: Enter/Esc na claquete · setas no reel e no player · Esc fecha player/menu.
