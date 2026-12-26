// Проверка связи без 3D: открыть net.html на двух устройствах
import { lobby } from '../site/js/p2p.js';
const $ = i => document.getElementById(i), T0 = performance.now(), Q = new URLSearchParams(location.search); let n = 0, got = {}, L;
(async () => {
  L = await lobby(Q.get('site') ? { urls: Q.get('site').split(','), ice: [] } : { nortc: Q.has('nortc') }); const room = await L.join('gtest'), hub = L.hub, P = {}; $('me').textContent = hub.me.slice(0, 5);
  room.onPeers(c => { for (const p of c.peers) { if (p.sameTab) continue; const g = p.presence.G; if (!g) continue; const o = P[p.peer] ||= { n: 0, r: [] }; if (g.t !== o.t) { o.t = g.t; o.at = performance.now(); o.n++; const e = g.e?.[hub.me]; if (e && e[0] !== o.le) { o.le = e[0]; o.r.push(performance.now() - e[0] - e[1]); if (o.r.length > 30) o.r.shift(); } } } for (const p of c.left) delete P[p.peer]; });
  setInterval(() => { const t = Math.round(performance.now()), e = {}; for (const k in P) if (P[k].t !== undefined) e[k] = [P[k].t, Math.round(t - P[k].at)]; room.presence({ G: { t, e, pad: 'x'.repeat(300) } }); }, 50);
  setInterval(() => { const m = hub.mask(); $('br').textContent = hub.mq.map(q => new URL(q.url).hostname + ': ' + (q.up ? 'есть' : 'нет')).join('; '); $('out').textContent = [...room.C.values()].map(c => { const o = P[c.id] || { n: 0, r: [] }, r = [...o.r].sort((a, b) => a - b), k = o.n; o.n = 0; return `${c.id.slice(0, 5)}: ${c.open ? 'НАПРЯМУЮ' : 'через сервер'} (${c.pc?.connectionState || 'нет'}/${c.pc?.iceConnectionState || ''}), снимков в секунду ${(k / 2).toFixed(0)}, задержка туда-обратно ${r.length ? Math.round(r[r.length >> 1]) : '?'} мс`; }).join('\n') || 'Пока никого. Откройте эту страницу на втором устройстве.'; }, 2000);
})();
