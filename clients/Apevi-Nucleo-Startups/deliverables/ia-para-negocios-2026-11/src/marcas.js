// Dados do evento: fonte única para todas as peças. Ao mudar algo, editar aqui e rodar render.mjs.
const EVENTO = {
  data: '05.11',
  dataCompleta: '05.11.2026',
  dia: 'Quinta-feira',
  hora: '19h',
  local: 'CEJAS',
  endereco1: 'R. Octaviano Lombardi, 100',
  endereco2: 'Czerniewicz · Jaraguá do Sul',
  vagas: 'Gratuito · 40 vagas',
  palestrante: 'Marcelo Kelbert',
};

const NS = 'http://www.w3.org/2000/svg';
const LARANJA = '#EF5226';

document.querySelectorAll('[data-bind]').forEach(el => { el.textContent = EVENTO[el.dataset.bind]; });
document.querySelectorAll('section[data-out]').forEach(p => p.insertAdjacentHTML('beforeend',
  `<div class="apevi" style="${p.dataset.apevi || ''}"><img src="../assets/logo-apevi.png" alt="Apevi"><i></i><img class="fampesc" src="../assets/logo-fampesc.png" alt="Fampesc"></div>`));
document.querySelectorAll('.progress').forEach(p => {
  const n = +p.dataset.n, i = +p.dataset.i;
  p.innerHTML = Array.from({ length: n }, (_, k) => `<i class="${k < i ? 'on' : ''}"></i>`).join('');
});

// Gesto humano (DR-011): traços de marcador desenhados sobre a malha, nunca sobre a logo.
function box(el) {
  const post = el.closest('.post'), a = el.getBoundingClientRect(), b = post.getBoundingClientRect();
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, post };
}
function ink(post) {
  let s = post.querySelector('svg.ink');
  if (!s) {
    s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', 'ink');
    s.setAttribute('viewBox', `0 0 ${post.offsetWidth} ${post.offsetHeight}`);
    post.appendChild(s);
  }
  return s;
}
function stroke(post, d, w = 7, color = LARANJA) {
  const p = document.createElementNS(NS, 'path');
  Object.entries({ d, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    .forEach(([k, v]) => p.setAttribute(k, v));
  ink(post).appendChild(p);
}
// Laço de marcador: pouco mais de uma volta, raio levemente irregular e inclinado.
// n > 2 aproxima a forma de um retângulo arredondado (abraça palavras largas sem cortar glifos);
// dx compensa o tracking negativo, que encurta a caixa do texto à direita.
function circle(el, { padX = 34, padY = 22, tilt = -3, turns = 1.12, seed = 0.6, w = 7, n = 2, dx = 0 } = {}) {
  const b = box(el), cx = b.x + (b.w + dx) / 2, cy = b.y + b.h / 2, rx = (b.w + dx) / 2 + padX, ry = b.h / 2 + padY;
  const tr = tilt * Math.PI / 180, a0 = Math.PI * (1.05 + seed * 0.1), N = 220, e = 2 / n;
  const pw = v => Math.sign(v) * Math.abs(v) ** e;
  let d = '';
  for (let i = 0; i <= N; i++) {
    const f = i / N, t = a0 + f * turns * 2 * Math.PI;
    const k = 1 + 0.025 * Math.sin(3 * t + seed * 5) + 0.04 * f;
    const x = rx * k * pw(Math.cos(t)), y = ry * k * pw(Math.sin(t));
    d += (i ? 'L' : 'M') + (cx + x * Math.cos(tr) - y * Math.sin(tr)).toFixed(1) + ' ' + (cy + x * Math.sin(tr) + y * Math.cos(tr)).toFixed(1);
  }
  stroke(b.post, d, w);
}
// Sublinhado duplo de marcador.
function underline(el, { off = 8, w = 7, double = true } = {}) {
  const b = box(el), y = b.y + b.h + off, x0 = b.x - 6, x1 = b.x + b.w + 14;
  let d = `M${x0} ${y + 4} C ${x0 + b.w * .3} ${y - 5}, ${x0 + b.w * .7} ${y + 9}, ${x1} ${y - 3}`;
  if (double) d += ` M${x0 + b.w * .1} ${y + 20} C ${x0 + b.w * .4} ${y + 12}, ${x0 + b.w * .75} ${y + 22}, ${x1 - b.w * .12} ${y + 13}`;
  stroke(b.post, d, w);
}
// Seta curva à mão entre dois pontos.
function arrow(post, from, to, { bend = .28, w = 6 } = {}) {
  const mx = (from.x + to.x) / 2 + (to.y - from.y) * bend, my = (from.y + to.y) / 2 - (to.x - from.x) * bend;
  const ang = Math.atan2(to.y - my, to.x - mx), L = 24, s = .5;
  const d = `M${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`
    + ` M${to.x} ${to.y} L ${(to.x - L * Math.cos(ang - s)).toFixed(1)} ${(to.y - L * Math.sin(ang - s)).toFixed(1)}`
    + ` M${to.x} ${to.y} L ${(to.x - L * Math.cos(ang + s)).toFixed(1)} ${(to.y - L * Math.sin(ang + s)).toFixed(1)}`;
  stroke(post, d, w);
}
const $ = s => document.querySelector(s);

Promise.all([
  document.fonts.load('900 100px Montserrat'), document.fonts.load('800 100px Montserrat'),
  document.fonts.load('600 100px Montserrat'), document.fonts.load('500 100px Montserrat'),
  document.fonts.load('700 30px "JetBrains Mono"'), document.fonts.load('700 50px Caveat'),
]).then(() => document.fonts.ready).then(() => {
  if (typeof desenhar === 'function') desenhar();
  window.__ready = true;
});
