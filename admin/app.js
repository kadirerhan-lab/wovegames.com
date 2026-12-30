// Wove Games admin panel. Sign-in: Google, company account only.
// Access to data is enforced by Firestore security rules on Google's servers (firestore.rules);
// the email check here only decides what to show.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

// The page is served from a static host that cannot send X-Frame-Options, so refuse to run inside a frame.
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('framed'); }

const YETKILI = 'info@wovegames.com';
const $ = (id) => document.getElementById(id);
const goster = (id) => { for (const k of ['giris', 'yukleniyor', 'panel']) $(k).hidden = k !== id; };

if (!firebaseConfig) {
  goster('giris');
  $('giris-btn').disabled = true;
  hata('Panel henüz yapılandırılmadı.');
  throw new Error('firebaseConfig missing');
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const saglayici = new GoogleAuthProvider();
saglayici.setCustomParameters({ prompt: 'select_account', login_hint: YETKILI });
const veriRef = doc(db, 'panel', 'veri');

function hata(metin) { const e = $('giris-hata'); e.textContent = metin; e.hidden = !metin; }

$('giris-btn').addEventListener('click', async () => {
  hata('');
  try { await signInWithPopup(auth, saglayici); }
  catch (e) { if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') hata('Giriş yapılamadı (' + e.code + ').'); }
});
$('cikis').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async (k) => {
  $('kullanici').hidden = !k;
  if (!k) { goster('giris'); return; }
  $('eposta').textContent = k.email || '';
  if (k.email !== YETKILI || !k.emailVerified) {
    await signOut(auth);
    goster('giris');
    hata('Bu hesabın panele erişimi yok. Şirket hesabıyla (' + YETKILI + ') girin.');
    return;
  }
  goster('yukleniyor');
  try { await yukle(); goster('panel'); }
  catch (e) { await signOut(auth); goster('giris'); hata(e.code === 'permission-denied' ? 'Erişim reddedildi.' : 'Veri yüklenemedi (' + (e.code || e.message) + ').'); }
});

async function yukle() {
  const s = await getDoc(veriRef);
  const var_ = s.exists() && Array.isArray(s.data().oyunlar) && s.data().oyunlar.length;
  $('bos').hidden = !!var_;
  $('icerik').hidden = !var_;
  $('ornek-uyari').hidden = !(var_ && s.data().ornek);
  if (!var_) return;
  const d = s.data();
  const t = d.guncellendi && d.guncellendi.toDate ? d.guncellendi.toDate() : null;
  $('guncelleme').textContent = t ? 'Veri güncelleme: ' + t.toLocaleString('tr-TR') : '';
  ciz(d.oyunlar, d.gunluk || []);
}

// ---- Calculations (same rules as the prototype) ----
function kararlar(oyunlar) {
  return oyunlar.map((o) => {
    const gelir = +o.oyuncu_basi_gelir, maliyet = +o.oyuncu_basi_maliyet, gun = +o.yayin_gunu;
    const oran = maliyet ? Math.round(gelir / maliyet * 100) / 100 : 0;
    const odeme = o.geri_odeme_gun === null || o.geri_odeme_gun === '' || o.geri_odeme_gun === undefined ? null : +o.geri_odeme_gun;
    const karar = gun < 14 ? 'Bekle' : oran >= 1.2 ? 'Artır' : oran < 0.8 ? 'Azalt' : 'İzle';
    const para = (v) => '$' + v.toFixed(2).replace('.', ',');
    const gerekce = karar === 'Bekle' ? 'Yayında ' + gun + ' gün; karar için en az 14 gün gerekli.'
      : 'Oyuncu başına ' + para(gelir) + ' gelir, ' + para(maliyet) + ' maliyet; '
        + (odeme === null ? 'harcama 90 günde geri dönmüyor.' : 'harcama ' + odeme + ' günde geri dönüyor.');
    const dikkat = [];
    if (+o.gun7 < 12) dikkat.push('7. gün dönen oyuncu düşük (%' + o.gun7 + '); önce oyun iyileştirilmeli.');
    if (+o.cokmesiz < 98.5) dikkat.push('Çökme oranı yüksek (çökmesiz %' + String(o.cokmesiz).replace('.', ',') + ').');
    return { oyun: o.oyun, karar, gerekce, dikkat: dikkat.join(' ') || 'Yok',
      reklamli_kurulum: +o.reklamli_kurulum, organik_kurulum: +o.organik_kurulum,
      oyuncu_basi_gelir: gelir, oyuncu_basi_maliyet: maliyet, geri_odeme_gun: odeme, geri_donus: oran,
      gun1: +o.gun1, gun7: +o.gun7, gun30: +o.gun30, oyuncu: +o.oyuncu,
      reklam_geliri: +o.reklam_geliri, reklam_harcamasi: +o.reklam_harcamasi,
      net: +o.reklam_geliri - +o.reklam_harcamasi, cokmesiz: +o.cokmesiz, yayin_gunu: gun };
  }).sort((a, b) => b.geri_donus - a.geri_donus);
}
function tahminEt(gunluk) {
  const n = gunluk.length; if (n < 2) return [];
  const dogru = (alan) => {
    const y = gunluk.map((g) => +g[alan]), ox = (n - 1) / 2, oy = y.reduce((s, v) => s + v, 0) / n;
    let ust = 0, alt = 0; y.forEach((v, i) => { ust += (i - ox) * (v - oy); alt += (i - ox) * (i - ox); });
    const egim = ust / alt; return (i) => Math.max(0, Math.round(oy + egim * (i - ox)));
  };
  const gelir = dogru('reklam_geliri'), harcama = dogru('reklam_harcamasi');
  const son = new Date(gunluk[n - 1].tarih + 'T00:00:00Z');
  return Array.from({ length: 14 }, (_, k) => ({
    tarih: new Date(son.getTime() + (k + 1) * 86400000).toISOString().slice(0, 10),
    reklam_geliri: gelir(n + k), reklam_harcamasi: harcama(n + k) }));
}

// ---- Drawing ----
const sayi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const ondalik = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (v) => (v < 0 ? '−$' : '$') + sayi.format(Math.abs(v));
const tr1 = (v) => String(v).replace('.', ',');
const renk = (ad) => getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
let sonVeri = null;

function ciz(oyunlar, gunluk) {
  sonVeri = [oyunlar, gunluk];
  const k = kararlar(oyunlar), t = tahminEt(gunluk);
  const top = (a) => k.reduce((s, r) => s + r[a], 0);
  const oz = { reklam_geliri: top('reklam_geliri'), reklam_harcamasi: top('reklam_harcamasi'), net: top('net'), oyuncu: top('oyuncu'),
    oyun_sayisi: k.length, artir: k.filter((r) => r.karar === 'Artır').length, azalt: k.filter((r) => r.karar === 'Azalt').length,
    bekle: k.filter((r) => r.karar === 'Bekle').length };
  const tnet = t.reduce((s, r) => s + r.reklam_geliri - r.reklam_harcamasi, 0);
  const yaz = { 't-gelir': usd(oz.reklam_geliri), 't-harcama': usd(oz.reklam_harcamasi), 't-oyun': sayi.format(oz.oyun_sayisi),
    't-artir': sayi.format(oz.artir), 't-azalt': sayi.format(oz.azalt), 't-bekle': sayi.format(oz.bekle),
    'k-gelir': usd(oz.reklam_geliri), 'k-harcama': usd(oz.reklam_harcamasi), 'k-net': usd(oz.net), 'k-oyuncu': sayi.format(oz.oyuncu), 'k-tahmin': usd(tnet) };
  document.querySelectorAll('[data-d]').forEach((el) => { el.textContent = yaz[el.dataset.d] ?? '—'; });

  const isaret = { 'Artır': '▲ ', 'Azalt': '▼ ', 'İzle': '● ', 'Bekle': '◌ ' };
  const satir = (tb, f) => tb.replaceChildren(...k.map((r) => { const tr = document.createElement('tr');
    f(r).forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); }); return tr; }));
  satir($('t-eylem'), (r) => [r.oyun, isaret[r.karar] + r.karar, r.gerekce, r.dikkat]);
  satir($('t-satirlar'), (r) => [r.oyun, sayi.format(r.reklamli_kurulum), sayi.format(r.organik_kurulum),
    ondalik.format(r.oyuncu_basi_gelir), ondalik.format(r.oyuncu_basi_maliyet), r.geri_odeme_gun === null ? '—' : sayi.format(r.geri_odeme_gun),
    tr1(r.gun1), tr1(r.gun7), tr1(r.gun30), sayi.format(r.reklam_geliri), sayi.format(r.reklam_harcamasi), tr1(r.cokmesiz), sayi.format(r.yayin_gunu)]);

  if (!window.d3) { $('c-trend').textContent = 'Grafik kütüphanesi yüklenemedi.'; $('c-roas').textContent = ''; return; }
  trend($('c-trend'), gunluk, t);
  roas($('c-roas'), k);
}
let zaman; addEventListener('resize', () => { clearTimeout(zaman); zaman = setTimeout(() => sonVeri && !$('icerik').hidden && ciz(...sonVeri), 150); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => sonVeri && ciz(...sonVeri));

function ipucu(el) {
  const t = document.createElement('div'); t.className = 'wg-tip'; t.hidden = true; el.appendChild(t);
  return { goster(m, x, y) { t.textContent = m; t.hidden = false; const w = t.offsetWidth, W = el.clientWidth;
    t.style.left = Math.max(0, Math.min(W - w, x + 12)) + 'px'; t.style.top = Math.max(0, y - 10) + 'px'; }, gizle() { t.hidden = true; } };
}

function trend(el, gunluk, tahmin) {
  const d3 = window.d3;
  if (!gunluk.length) { el.textContent = 'Günlük veri yok.'; return; }
  const P = d3.utcParse('%Y-%m-%d'), gun = d3.utcFormat('%d.%m.%Y');
  const gercek = gunluk.map((d) => ({ x: P(d.tarih), g: +d.reklam_geliri, h: +d.reklam_harcamasi }));
  const ileri = tahmin.map((d) => ({ x: P(d.tarih), g: d.reklam_geliri, h: d.reklam_harcamasi, tahmin: true }));
  const hepsi = gercek.concat(ileri), son = gercek[gercek.length - 1];
  const W = el.clientWidth || 600, H = 260, m = { t: 12, r: 78, b: 26, l: 48 };
  const x = d3.scaleUtc().domain(d3.extent(hepsi, (d) => d.x)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(hepsi, (d) => Math.max(d.g, d.h)) * 1.1]).nice().range([H - m.b, m.t]);
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('viewBox', '0 0 ' + W + ' ' + H).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Günlük reklam geliri ve harcaması: son 28 gün ve 14 günlük tahmin');
  const yt = y.ticks(4);
  svg.append('g').selectAll('line').data(yt).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', renk('--grid'));
  svg.append('g').selectAll('text').data(yt).join('text').attr('x', m.l - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text((d) => '$' + sayi.format(d));
  svg.append('g').selectAll('text').data(x.ticks(Math.max(2, Math.floor((W - m.l - m.r) / 90)))).join('text').attr('x', x).attr('y', H - 6).attr('text-anchor', 'middle').text(d3.utcFormat('%d.%m'));
  svg.append('line').attr('x1', x(son.x)).attr('x2', x(son.x)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', renk('--ref')).style('stroke-dasharray', '2 3');
  const uc = ileri.length ? ileri[ileri.length - 1] : son;
  let yg = y(uc.g), yh = y(uc.h);
  if (Math.abs(yg - yh) < 14) { if (yg < yh) { yg -= 7; yh += 7; } else { yg += 7; yh -= 7; } }
  [['g', '--s1', 'Gelir', yg], ['h', '--s2', 'Harcama', yh]].forEach(([k, r, ad, yy]) => {
    const cizgi = d3.line().x((d) => x(d.x)).y((d) => y(d[k]));
    svg.append('path').attr('d', cizgi(gercek)).attr('fill', 'none').style('stroke', renk(r)).style('stroke-width', 2);
    svg.append('path').attr('d', cizgi([son].concat(ileri))).attr('fill', 'none').style('stroke', renk(r)).style('stroke-width', 2).style('stroke-dasharray', '4 4');
    svg.append('text').attr('x', x(uc.x) + 6).attr('y', yy).attr('dy', '0.32em').text(ad);
  });
  const kilavuz = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).style('stroke', renk('--ref')).style('display', 'none');
  const tip = ipucu(el), ikile = d3.bisector((d) => d.x).center;
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', Math.max(0, W - m.l - m.r)).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => { const [px, py] = d3.pointer(ev, el), d = hepsi[ikile(hepsi, x.invert(px))];
      kilavuz.attr('x1', x(d.x)).attr('x2', x(d.x)).style('display', null);
      tip.goster(gun(d.x) + (d.tahmin ? ' (tahmin)' : '') + '\nGelir: ' + usd(d.g) + '\nHarcama: ' + usd(d.h), px, py); })
    .on('pointerleave', () => { kilavuz.style('display', 'none'); tip.gizle(); });
}

function roas(el, rows) {
  const d3 = window.d3, BASABAS = 1;
  if (!rows.length) { el.textContent = 'Oyun verisi yok.'; return; }
  const W = el.clientWidth || 600, sat = 26, m = { t: 22, r: 48, b: 6, l: 8 }, H = m.t + rows.length * sat + m.b;
  el.replaceChildren();
  const svg = d3.select(el).append('svg').attr('viewBox', '0 0 ' + W + ' ' + H).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Oyun başına reklam harcamasının geri dönüş oranı; 1,0 başabaş');
  const adlar = svg.append('g').selectAll('text').data(rows).join('text').attr('y', (r, i) => m.t + i * sat + sat / 2).attr('dy', '0.32em').text((r) => r.oyun);
  let enGenis = 0; adlar.each(function () { enGenis = Math.max(enGenis, this.getComputedTextLength()); });
  const sol = m.l + Math.min(enGenis, W * 0.4) + 8;
  adlar.attr('x', sol - 8).attr('text-anchor', 'end');
  const x = d3.scaleLinear().domain([0, Math.max(BASABAS * 1.2, d3.max(rows, (r) => r.geri_donus))]).range([sol, W - m.r]);
  const tip = ipucu(el);
  svg.append('g').selectAll('path').data(rows).join('path')
    .attr('d', (r, i) => { const y0 = m.t + i * sat + 4, h = sat - 8, w = Math.max(4, x(r.geri_donus) - sol), k = Math.min(4, w);
      return 'M' + sol + ',' + y0 + 'h' + (w - k) + 'a' + k + ',' + k + ' 0 0 1 ' + k + ',' + k + 'v' + (h - 2 * k) + 'a' + k + ',' + k + ' 0 0 1 ' + (-k) + ',' + k + 'h' + (-(w - k)) + 'z'; })
    .style('fill', renk('--s1'));
  svg.append('g').selectAll('text').data(rows).join('text').attr('x', (r) => x(r.geri_donus) + 6).attr('y', (r, i) => m.t + i * sat + sat / 2).attr('dy', '0.32em').text((r) => ondalik.format(r.geri_donus));
  svg.append('line').attr('x1', x(BASABAS)).attr('x2', x(BASABAS)).attr('y1', m.t - 4).attr('y2', H - m.b).style('stroke', renk('--ref')).style('stroke-dasharray', '3 3');
  svg.append('text').attr('x', x(BASABAS)).attr('y', 10).attr('text-anchor', 'middle').text('Başabaş ' + ondalik.format(BASABAS));
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', 0).attr('width', W).attr('y', (r, i) => m.t + i * sat).attr('height', sat).attr('fill', 'transparent')
    .on('pointermove', (ev, r) => { const [px, py] = d3.pointer(ev, el);
      tip.goster(r.oyun + '\nOyuncu başı gelir: $' + ondalik.format(r.oyuncu_basi_gelir) + '\nOyuncu başı maliyet: $' + ondalik.format(r.oyuncu_basi_maliyet) + '\nGeri dönüş: ' + ondalik.format(r.geri_donus) + '\nÖneri: ' + r.karar, px, py); })
    .on('pointerleave', () => tip.gizle());
}
