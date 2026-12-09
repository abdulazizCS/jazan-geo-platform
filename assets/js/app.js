/* المنصة الجيومكانية المتكاملة لمنطقة جازان — نموذج أولي تفاعلي (Leaflet، بدون خادم) */
(() => {
  'use strict';
  const D = window.JGP_DATA, I = window.ICONS;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const COL = { navy: '#013364', blue: '#0166AA', green: '#2BB673', gold: '#FFBD59', coral: '#F08A6B', lilac: '#B9A4F5', teal: '#4FD1C5', sky: '#5DA9F5', ice: '#8FD3F4', cyan: '#4CC3F0', slate: '#5B6B7F', grey: '#9FB3C8' };
  const STATUS = { 'على المسار': { c: COL.green, cls: 'st-ok' }, 'متأخر': { c: COL.gold, cls: 'st-late' }, 'متعثر': { c: COL.coral, cls: 'st-stuck' }, 'مكتمل': { c: COL.sky, cls: 'st-done' } };
  const RSTATUS = { 'مفتوح': COL.coral, 'قيد المعالجة': COL.gold, 'مغلق': COL.grey };
  const fmt = n => Number(n).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = s => (s || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '').trim();
  const monthOf = s => parseInt(String(s).slice(5, 7), 10);
  const icon = n => I[n] || '';

  // fill static icons
  $$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });

  const GOVS = D.governorates;
  const DEMO = D.demo;
  const state = { gov: '', sector: '', month: 12, base: 'dark', heat: false, coverage: false, buffer: { active: false, km: 3, center: null }, actions: [], openId: null };

  // ------------------------------------------------------------ map & panes
  const map = L.map('map', { zoomControl: false, minZoom: 7, maxZoom: 18, zoomSnap: 0.25, worldCopyJump: false });
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'تكبير', zoomOutTitle: 'تصغير' }).addTo(map);
  L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  [['mask', 350], ['bound', 390], ['zones', 410], ['points', 620], ['labels', 640], ['fx', 660]].forEach(([n, z]) => { map.createPane(n); map.getPane(n).style.zIndex = z; });
  map.getPane('mask').style.pointerEvents = 'none';
  map.getPane('labels').style.pointerEvents = 'none';

  const BASES = {
    dark: { lbl: 'داكنة', mask: ['#011B38', .5], layer: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 19, attribution: '&copy; OpenStreetMap contributors &copy; CARTO' }) },
    light: { lbl: 'فاتحة', mask: ['#0B2A4A', .22], layer: L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { subdomains: 'abcd', maxZoom: 19, attribution: '&copy; OpenStreetMap contributors &copy; CARTO' }) },
    sat: { lbl: 'أقمار صناعية', mask: ['#011B38', .45], layer: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, GIS User Community' }) },
    topo: { lbl: 'تضاريس', mask: ['#0B2A4A', .25], layer: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxZoom: 17, attribution: '&copy; OpenStreetMap contributors, SRTM | &copy; OpenTopoMap (CC-BY-SA)' }) },
  };

  // mask outside Jazan + boundary glow
  const regionRings = D.boundary.features[0].geometry.coordinates.map(poly => poly[0].map(([x, y]) => [y, x]));
  const mask = L.polygon([[[-85, -179.9], [-85, 179.9], [85, 179.9], [85, -179.9]], ...regionRings], { pane: 'mask', stroke: false, interactive: false }).addTo(map);
  const boundaryGlow = L.geoJSON(D.boundary, { pane: 'bound', interactive: false, style: { color: COL.cyan, weight: 6, opacity: .25, fill: false } });
  const boundaryLine = L.geoJSON(D.boundary, { pane: 'bound', interactive: false, style: { color: COL.ice, weight: 1.6, opacity: .95, fill: false } });
  const REGION_BOUNDS = boundaryLine.getBounds();

  // ---- خرائط Google (اختيارية، بمفتاح المستخدم نفسه؛ لا يُحفظ أي مفتاح في المستودع)
  const GKEY = 'jgp.googleMapsKey';
  const gGet = () => { try { return localStorage.getItem(GKEY) || (window.JGP_CONFIG && window.JGP_CONFIG.googleMapsKey) || ''; } catch (e) { return (window.JGP_CONFIG && window.JGP_CONFIG.googleMapsKey) || ''; } };
  const gSet = v => { try { v ? localStorage.setItem(GKEY, v) : localStorage.removeItem(GKEY); } catch (e) {} };
  let gLoading = null;
  function loadGoogle(key) {
    if (window.google && window.google.maps) return Promise.resolve();
    if (gLoading) return gLoading;
    gLoading = new Promise((res, rej) => {
      window.__jgpGmOk = () => res();
      window.gm_authFailure = () => { gLoading = null; rej(new Error('auth')); };
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&language=ar&region=SA&loading=async&callback=__jgpGmOk`;
      s.async = true; s.onerror = () => { gLoading = null; rej(new Error('load')); };
      document.head.appendChild(s);
    });
    return gLoading;
  }
  const GOOGLE = { g_road: ['قوقل: طرق', 'roadmap', ['#0B2A4A', .2]], g_sat: ['قوقل: أقمار', 'satellite', ['#011B38', .4]], g_hyb: ['قوقل: هجين', 'hybrid', ['#011B38', .4]], g_ter: ['قوقل: تضاريس', 'terrain', ['#0B2A4A', .2]] };
  Object.entries(GOOGLE).forEach(([k, [lbl, type, mask]]) => { BASES[k] = { lbl, google: type, mask, layer: null }; });

  function gStatus(msg, bad) { const el = $('#gStatus'); if (el) { el.textContent = msg; el.className = 'hint' + (bad ? ' bad' : ''); el.hidden = !msg; } }
  function setBase(key) {
    const b = BASES[key];
    if (b.google) {
      const k = gGet();
      if (!k) { gStatus('أدخل مفتاح Google Maps API لتفعيل خرائط قوقل.', true); $('#gKeyBox').hidden = false; return; }
      gStatus('جارٍ تحميل خرائط قوقل…');
      return loadGoogle(k).then(() => {
        if (!b.layer) b.layer = L.gridLayer.googleMutant({ type: b.google, maxZoom: 20 });
        gStatus(''); applyBase(key);
      }).catch(() => gStatus('تعذر تحميل خرائط قوقل. تحقق من المفتاح، ومن تفعيل Maps JavaScript API، ومن أن قيود النطاق (HTTP referrer) تسمح بهذا الموقع.', true));
    }
    applyBase(key);
  }
  function applyBase(key) {
    Object.values(BASES).forEach(b => b.layer && map.removeLayer(b.layer));
    BASES[key].layer.addTo(map);
    const [c, o] = BASES[key].mask; mask.setStyle({ fillColor: c, fillOpacity: o });
    state.base = key;
    $$('#basemapSeg button').forEach(b => b.classList.toggle('on', b.dataset.k === key));
  }
  $('#basemapSeg').innerHTML = Object.entries(BASES).map(([k, b]) => `<button data-k="${k}"${b.google ? ' class="gbtn"' : ''}>${b.lbl}</button>`).join('');
  $('#basemapSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setBase(b.dataset.k); });
  $('#gKeySave').addEventListener('click', () => { const v = $('#gKeyInput').value.trim(); if (!v) return; gSet(v); $('#gKeyBox').hidden = true; $('#gKeyInput').value = ''; setBase(state.pendingG || 'g_road'); });
  $('#gKeyClear').addEventListener('click', () => { gSet(''); gStatus('حُذف المفتاح من هذا المتصفح.'); });
  $('#basemapSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b && BASES[b.dataset.k].google) state.pendingG = b.dataset.k; }, true);

  // ------------------------------------------------------------ admin layers (real data)
  const districtIndex = [];
  const districts = L.geoJSON(D.districts, {
    pane: 'bound',
    style: { color: COL.ice, weight: .8, opacity: .75, fillColor: COL.cyan, fillOpacity: .04 },
    onEachFeature: (f, l) => {
      districtIndex.push({ name: f.properties.name, city: f.properties.city, layer: l });
      l.bindTooltip(`<b>${esc(f.properties.name)}</b><br><span class="muted">${esc(f.properties.city)}</span>`, { className: 'tt', sticky: true, direction: 'top' });
      l.on('mouseover', () => l.setStyle({ fillOpacity: .18, weight: 1.6 }));
      l.on('mouseout', () => districts.resetStyle(l));
    },
  });
  const seats = L.layerGroup();
  GOVS.forEach(g => {
    const cap = g.category === 'مقر الإمارة';
    const m = L.circleMarker([g.lat, g.lon], { pane: 'points', radius: cap ? 7 : 5, color: '#fff', weight: 2, fillColor: cap ? COL.gold : COL.navy, fillOpacity: 1 });
    m.bindTooltip(g.name, { permanent: true, direction: 'left', offset: [-8, 0], className: 'lbl-gov' + (cap ? ' capital' : ''), pane: 'labels' });
    m.on('click', () => setGov(g.name));
    seats.addLayer(m);
  });

  // ------------------------------------------------------------ thematic layers (illustrative data)
  const LAYERS = [
    { id: 'admin', name: 'الحدود الإدارية', icon: 'map', color: COL.ice, on: true, real: true },
    { id: 'projects', name: 'المشروعات التنموية', icon: 'crane', color: COL.gold, on: true },
    { id: 'assets', name: 'الأصول والمرافق', icon: 'factory', color: COL.sky, on: false },
    { id: 'services', name: 'الخدمات العامة', icon: 'hospital', color: COL.green, on: false, extra: { key: 'coverage', label: 'إظهار نطاق التغطية' } },
    { id: 'reports', name: 'البلاغات والرقابة الميدانية', icon: 'report', color: COL.coral, on: true, extra: { key: 'heat', label: 'عرض ككثافة (خريطة حرارية)' } },
    { id: 'risks', name: 'البيئة والمخاطر', icon: 'storm', color: COL.teal, on: false },
    { id: 'invest', name: 'الفرص الاستثمارية', icon: 'briefcase', color: COL.lilac, on: false },
    { id: 'indicators', name: 'المؤشرات التنموية', icon: 'bars', color: '#FFFFFF', on: false },
  ];
  const groups = {}; LAYERS.forEach(l => { groups[l.id] = L.layerGroup(); });
  let heat = null;
  const isOn = id => LAYERS.find(l => l.id === id).on;

  // filters
  const fProjects = () => DEMO.projects.filter(p => (!state.gov || p.gov === state.gov) && (!state.sector || p.sector === state.sector) && monthOf(p.start) <= state.month);
  const fReports = () => DEMO.reports.filter(r => (!state.gov || r.gov === state.gov) && monthOf(r.month) <= state.month);
  const byGov = arr => arr.filter(x => !state.gov || x.gov === state.gov);

  const divMk = (ic, bg, size = 22, extra = '') => L.divIcon({ className: '', html: `<div class="mk ${extra}" style="background:${bg};width:${size}px;height:${size}px">${icon(ic)}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

  function render() {
    Object.values(groups).forEach(g => g.clearLayers());
    if (heat) { map.removeLayer(heat); heat = null; }
    const P = fProjects(), Rp = fReports();
    // admin
    if (isOn('admin')) { groups.admin.addLayer(boundaryGlow).addLayer(boundaryLine).addLayer(seats); updateDistricts(); } else map.removeLayer(districts);
    // projects
    P.forEach(p => {
      const m = L.circleMarker([p.lat, p.lon], { pane: 'points', radius: 7.5, color: '#fff', weight: 1.6, fillColor: STATUS[p.status].c, fillOpacity: 1 });
      m.bindTooltip(`<b>${esc(p.name)}</b><br>${esc(p.gov)} — ${p.status} — ${p.actual}%`, { className: 'tt', direction: 'top' });
      m.on('click', () => openProject(p.id));
      groups.projects.addLayer(m);
    });
    // reports
    if (state.heat) {
      if (isOn('reports')) heat = L.heatLayer(Rp.filter(r => r.status !== 'مغلق').map(r => [r.lat, r.lon, .8]), { radius: 26, blur: 20, maxZoom: 12, minOpacity: .35, gradient: { .25: '#4CC3F0', .5: '#FFBD59', .75: '#F08A6B', 1: '#ff5a5a' } }).addTo(map);
    } else Rp.forEach(r => {
      const m = L.circleMarker([r.lat, r.lon], { pane: 'points', radius: 4.5, color: '#fff', weight: 1, fillColor: RSTATUS[r.status], fillOpacity: r.status === 'مغلق' ? .55 : 1 });
      m.bindTooltip(`<b>بلاغ: ${esc(r.type)}</b><br>${esc(r.gov)} — ${r.status} — ${MONTHS[monthOf(r.month) - 1]}`, { className: 'tt', direction: 'top' });
      groups.reports.addLayer(m);
    });
    // assets
    byGov(DEMO.assets).forEach(a => {
      const m = L.marker([a.lat, a.lon], { pane: 'points', icon: divMk('factory', a.condition === 'جيدة' ? COL.sky : COL.gold, 20) });
      m.bindTooltip(`<b>${esc(a.type)}</b> (افتراضي)<br>${esc(a.gov)} — الحالة: ${a.condition}`, { className: 'tt', direction: 'top' });
      groups.assets.addLayer(m);
    });
    // services (+ coverage = buffer analysis)
    byGov(DEMO.services).forEach(s => {
      if (state.coverage) groups.services.addLayer(L.circle([s.lat, s.lon], { pane: 'zones', radius: s.radius_km * 1000, color: COL.green, weight: 1, dashArray: '4 4', fillColor: COL.green, fillOpacity: .07, interactive: false }));
      const m = L.marker([s.lat, s.lon], { pane: 'points', icon: divMk(s.type === 'مدرسة' ? 'school' : 'hospital', COL.green, 20) });
      m.bindTooltip(`<b>${esc(s.type)}</b> (افتراضي)<br>${esc(s.gov)} — نطاق الخدمة ${s.radius_km} كم`, { className: 'tt', direction: 'top' });
      groups.services.addLayer(m);
    });
    // risks
    byGov(DEMO.risks).forEach(z => {
      const c = L.circle([z.lat, z.lon], { pane: 'zones', radius: z.radius_km * 1000, color: COL.teal, weight: 1.6, dashArray: '6 6', fillColor: COL.teal, fillOpacity: z.level === 'مرتفع' ? .24 : .14 });
      c.bindTooltip(`<b>${esc(z.name)}</b><br>${esc(z.gov)} — مستوى: ${z.level} — ${z.radius_km} كم`, { className: 'tt', sticky: true });
      groups.risks.addLayer(c);
    });
    // investments
    byGov(DEMO.investments).forEach(v => {
      const m = L.marker([v.lat, v.lon], { pane: 'points', icon: divMk('briefcase', COL.lilac, 20, 'diamond') });
      m.bindTooltip(`<b>فرصة استثمارية: ${esc(v.type)}</b> (افتراضي)<br>${esc(v.gov)} — المساحة ${fmt(v.area_m2)} م²`, { className: 'tt', direction: 'top' });
      groups.invest.addLayer(m);
    });
    // indicators (per governorate, derived from the illustrative data)
    const allP = DEMO.projects.filter(p => (!state.sector || p.sector === state.sector) && monthOf(p.start) <= state.month);
    const allR = DEMO.reports.filter(r => monthOf(r.month) <= state.month);
    GOVS.forEach(g => {
      const pp = allP.filter(p => p.gov === g.name), late = pp.filter(p => p.status === 'متأخر' || p.status === 'متعثر').length;
      const open = allR.filter(r => r.gov === g.name && r.status !== 'مغلق').length;
      if (!pp.length) return;
      const sel = state.gov === g.name;
      const c = L.circleMarker([g.lat, g.lon], { pane: 'zones', radius: 8 + Math.sqrt(pp.length) * 6, color: sel ? COL.gold : '#fff', weight: sel ? 2.5 : 1.2, fillColor: late / pp.length > .4 ? COL.coral : COL.cyan, fillOpacity: .28 });
      c.bindTooltip(`<b>${g.name}</b><br>المشروعات: ${pp.length} — المتأخرة والمتعثرة: ${late}<br>البلاغات المفتوحة: ${open}`, { className: 'tt', direction: 'top' });
      c.bindTooltip(String(pp.length), { permanent: true, direction: 'center', className: 'ind-lbl' });
      c.on('click', () => setGov(g.name));
      groups.indicators.addLayer(c);
    });
    LAYERS.forEach(l => { if (l.on) groups[l.id].addTo(map); else map.removeLayer(groups[l.id]); });
    renderLayerList(P, Rp); renderGovList(); renderKPIs(P, Rp); renderAlerts(P, Rp); renderLegend();
    if (state.buffer.center) runBuffer(state.buffer.center, state.buffer.km, true);
  }

  function updateDistricts() {
    if (isOn('admin') && map.getZoom() >= 10.5) districts.addTo(map); else map.removeLayer(districts);
    $$('.lbl-gov').forEach(el => { el.style.display = map.getZoom() >= 8.25 ? '' : 'none'; });
  }
  map.on('zoomend', updateDistricts);

  // ------------------------------------------------------------ side panel UI
  function renderLayerList(P, Rp) {
    const counts = { admin: `${GOVS.length - 1} محافظة + مدينة جازان، ${D.districts.features.length} حيًّا`, projects: `${P.length} مشروعًا`, assets: `${byGov(DEMO.assets).length} أصلًا`, services: `${byGov(DEMO.services).length} موقعًا`, reports: `${Rp.length} بلاغًا`, risks: `${byGov(DEMO.risks).length} نطاقات`, invest: `${byGov(DEMO.investments).length} فرصة`, indicators: 'حسب المحافظة' };
    $('#layerList').innerHTML = LAYERS.map(l => `
      <li>
        <span class="sw" style="background:${l.color}${l.id === 'indicators' ? ';border:1px solid #D5DEE8' : ''}">${icon(l.icon)}</span>
        <span class="nm">${l.name}<small>${counts[l.id]}${l.real ? ' — بيانات فعلية' : ''}</small></span>
        <label class="toggle"><input type="checkbox" data-layer="${l.id}" ${l.on ? 'checked' : ''} aria-label="${l.name}"><span></span></label>
      </li>${l.extra && l.on ? `<li class="sub"><label class="toggle sm"><input type="checkbox" data-extra="${l.extra.key}" ${state[l.extra.key] ? 'checked' : ''}><span></span></label>${l.extra.label}</li>` : ''}`).join('');
  }
  $('#layerList').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.layer) { LAYERS.find(l => l.id === t.dataset.layer).on = t.checked; render(); }
    if (t.dataset.extra) { state[t.dataset.extra] = t.checked; render(); }
  });
  function setLayer(id, on = true) { LAYERS.find(l => l.id === id).on = on; }

  function renderGovList() {
    const P = DEMO.projects.filter(p => (!state.sector || p.sector === state.sector) && monthOf(p.start) <= state.month);
    $('#govList').innerHTML = GOVS.map(g => `<li data-gov="${g.name}" class="${g.category === 'مقر الإمارة' ? 'capital ' : ''}${state.gov === g.name ? 'on' : ''}"><span><span class="dot"></span>${g.name}${g.pop2022?`<small class="gpop" title="السكان — تعداد 2022">${g.pop2022.toLocaleString('en-US')}</small>`:''}</span><span class="cnt" title="عدد المشروعات (افتراضية)">${P.filter(p => p.gov === g.name).length}</span></li>`).join('');
  }
  $('#govList').addEventListener('click', e => { const li = e.target.closest('li'); if (li) { setGov(state.gov === li.dataset.gov ? '' : li.dataset.gov); closeSheets(); } });
  $('#allGovBtn').addEventListener('click', () => setGov(''));

  function setGov(name, fly = true) {
    state.gov = name || '';
    $('#fGov').value = state.gov;
    render();
    if (!fly) return;
    if (state.gov) { const g = GOVS.find(x => x.name === state.gov); map.flyTo([g.lat, g.lon], g.name === 'فرسان' ? 10.5 : 11.5, { duration: 1 }); }
    else fitRegion();
  }

  // filters
  $('#fGov').innerHTML += GOVS.map(g => `<option>${g.name}</option>`).join('');
  $('#fSector').innerHTML += [...new Set(DEMO.projects.map(p => p.sector))].map(s => `<option>${s}</option>`).join('');
  $('#fGov').addEventListener('change', e => setGov(e.target.value));
  $('#fSector').addEventListener('change', e => { state.sector = e.target.value; render(); });
  $('#fMonth').addEventListener('input', e => { state.month = +e.target.value; $('#fMonthLbl').textContent = MONTHS[state.month - 1]; render(); });
  $('#resetBtn').addEventListener('click', () => {
    state.sector = ''; state.month = 12; $('#fSector').value = ''; $('#fMonth').value = 12; $('#fMonthLbl').textContent = MONTHS[11];
    clearBuffer(); closeDrawer(); setGov('');
  });

  // ------------------------------------------------------------ KPIs, alerts, legend
  function renderKPIs(P, Rp) {
    const late = P.filter(p => p.status === 'متأخر' || p.status === 'متعثر').length, done = P.filter(p => p.status === 'مكتمل').length;
    const avg = P.length ? Math.round(P.reduce((s, p) => s + p.actual, 0) / P.length) : 0;
    const open = Rp.filter(r => r.status !== 'مغلق'), closed = Rp.filter(r => r.status === 'مغلق');
    const days = closed.length ? Math.round(closed.reduce((s, r) => s + r.days, 0) / closed.length) : 0;
    const pct = P.length ? Math.round(late / P.length * 100) : 0;
    $('#kpis').innerHTML = `
      <div class="kpi"><div class="t">${icon('crane')} المشروعات</div><div class="v">${fmt(P.length)} <small>مكتمل: ${done}</small></div></div>
      <div class="kpi"><div class="t">${icon('alert')} متأخرة ومتعثرة</div><div class="v">${fmt(late)} <small>${pct}%</small></div><div class="bar"><i style="width:${pct}%;background:${COL.gold}"></i></div></div>
      <div class="kpi"><div class="t">${icon('gauge')} متوسط الإنجاز</div><div class="v">${avg}%</div><div class="bar"><i style="width:${avg}%;background:${COL.green}"></i></div></div>
      <div class="kpi"><div class="t">${icon('report')} بلاغات مفتوحة</div><div class="v">${fmt(open.length)} <small>معالجة: ${days} يوم</small></div></div>`;
  }
  const kmBetween = (a, b) => { const R = 6371, t = Math.PI / 180, dLa = (b[0] - a[0]) * t, dLo = (b[1] - a[1]) * t; const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const inRisk = p => DEMO.risks.find(z => kmBetween([p.lat, p.lon], [z.lat, z.lon]) <= z.radius_km);

  function renderAlerts(P, Rp) {
    const items = [];
    state.actions.forEach(a => items.push({ cls: 'action', c: COL.green, t: `إجراء موجّه: ${a.p.name}`, s: `إلى ${a.entity} — مهلة ${a.days} يومًا — قيد المتابعة`, go: () => openProject(a.p.id) }));
    P.filter(p => p.status === 'متأخر' || p.status === 'متعثر').sort((a, b) => (b.planned - b.actual) - (a.planned - a.actual)).slice(0, 4)
      .forEach(p => items.push({ c: STATUS[p.status].c, t: `${p.status === 'متعثر' ? 'تعثر' : 'تأخر'} مشروع — ${p.gov}`, s: `${p.name} — الفجوة ${p.planned - p.actual} نقطة`, go: () => openProject(p.id) }));
    const og = {}; Rp.filter(r => r.status !== 'مغلق').forEach(r => { og[r.gov] = (og[r.gov] || 0) + 1; });
    Object.entries(og).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([g, n]) => items.push({ c: COL.coral, t: `تركّز البلاغات المفتوحة في ${g}`, s: `${n} بلاغًا مفتوحًا أو قيد المعالجة`, go: () => { setGov(g); state.heat = true; setLayer('reports'); render(); } }));
    P.filter(p => p.status !== 'مكتمل' && inRisk(p)).slice(0, 2).forEach(p => items.push({ c: COL.teal, t: `مشروع داخل نطاق مخاطر سيول — ${p.gov}`, s: p.name, go: () => { setLayer('risks'); render(); openProject(p.id); } }));
    $('#alertCount').textContent = items.length;
    $('#alerts').innerHTML = items.map((x, i) => `<li data-i="${i}" class="${x.cls || ''}"><i style="background:${x.c}"></i><div>${esc(x.t)}<small>${esc(x.s)}</small></div></li>`).join('') || '<li><div class="muted">لا توجد تنبيهات ضمن التصفية الحالية</div></li>';
    $('#alerts').onclick = e => { const li = e.target.closest('li[data-i]'); if (li) { items[+li.dataset.i].go(); closeSheets(); } };
  }

  function renderLegend() {
    const rows = [];
    if (isOn('projects')) rows.push('<b>المشروعات</b>', ...Object.entries(STATUS).map(([k, v]) => `<div class="row"><i style="background:${v.c}"></i>${k}</div>`));
    if (isOn('reports')) rows.push(state.heat ? `<div class="row"><i style="background:linear-gradient(90deg,#4CC3F0,#FFBD59,#ff5a5a);width:34px;border-radius:4px"></i>كثافة البلاغات</div>` : `<div class="row"><i style="background:${COL.coral}"></i>بلاغ مفتوح</div>`);
    if (isOn('risks')) rows.push(`<div class="row"><i style="background:${COL.teal}"></i>نطاق مخاطر سيول</div>`);
    if (isOn('services')) rows.push(`<div class="row"><i style="background:${COL.green}"></i>خدمة عامة</div>`);
    if (isOn('invest')) rows.push(`<div class="row"><i style="background:${COL.lilac}"></i>فرصة استثمارية</div>`);
    rows.push('<div class="row" style="color:#A9C6DF;font-size:11px">بيانات افتراضية للعرض</div>');
    $('#legend').innerHTML = rows.join('');
  }

  // ------------------------------------------------------------ project drawer
  let pulseMk = null;
  function pulse(lat, lon) {
    if (pulseMk) map.removeLayer(pulseMk);
    pulseMk = L.marker([lat, lon], { pane: 'fx', interactive: false, icon: L.divIcon({ className: '', html: '<div class="pulse"></div>', iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(map);
  }
  function openProject(id, opt = {}) {
    const p = DEMO.projects.find(x => x.id === id); if (!p) return;
    state.openId = id; closeSheets();
    const gap = p.planned - p.actual, st = STATUS[p.status];
    const nearR = DEMO.reports.filter(r => r.status !== 'مغلق' && kmBetween([p.lat, p.lon], [r.lat, r.lon]) <= 2).length;
    const nearS = DEMO.services.filter(s => kmBetween([p.lat, p.lon], [s.lat, s.lon]) <= 3).length;
    const risk = inRisk(p);
    const act = state.actions.find(a => a.p.id === p.id);
    const end = monthOf(p.start) - 1 + p.months;
    const endTxt = `${MONTHS[end % 12]} ${2026 + Math.floor(end / 12)}`;
    $('#drawer').innerHTML = `
      <div class="card-head"><div><span class="status ${st.cls}">${p.status}</span> <span class="muted small">${p.id}</span><h3>${esc(p.name)}</h3></div><button class="icon-btn" data-x aria-label="إغلاق">${icon('x')}</button></div>
      <dl class="kv"><dt>المحافظة</dt><dd>${p.gov}</dd><dt>القطاع</dt><dd>${p.sector}</dd><dt>الجهة المنفذة</dt><dd>${p.entity}</dd><dt>المدة</dt><dd>${MONTHS[monthOf(p.start) - 1]} 2026 — ${endTxt} (${p.months} شهرًا)</dd></dl>
      <div class="prog" id="progSec">
        <div class="lab"><span>الإنجاز المخطط</span><b>${p.planned}%</b></div><div class="bar"><i style="width:${p.planned}%;background:${COL.blue}"></i></div>
        <div class="lab" style="margin-top:8px"><span>الإنجاز الفعلي</span><b>${p.actual}%</b></div><div class="bar"><i style="width:${p.actual}%;background:${st.c}"></i></div>
      </div>
      ${gap >= 10 ? `<div class="gap-alert">${icon('alert')} تنبيه آلي: الإنجاز الفعلي أقل من المخطط بـ ${gap} نقطة</div>` : `<div class="gap-alert ok">${icon('check')} الإنجاز ضمن المسار المخطط</div>`}
      <div class="near"><div><b>${nearR}</b>بلاغات مفتوحة ضمن 2 كم</div><div><b>${nearS}</b>خدمات ضمن 3 كم</div><div><b>${risk ? 'نعم' : 'لا'}</b>داخل نطاق مخاطر</div></div>
      <div class="actions"><button class="btn btn-outline" data-buf>${icon('buffer')} تحليل النطاق حوله</button><button class="btn btn-blue" data-act>${icon('share')} توجيه إجراء</button></div>
      <form class="action-form" ${opt.form && !act ? '' : 'hidden'} data-form>
        <label>الجهة المعنية <select name="entity">${['البلدية', 'قطاع الطرق', 'قطاع المياه', 'قطاع التعليم', 'قطاع الصحة', 'المحافظة'].map(x => `<option ${x === p.entity ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>المهلة <select name="days"><option value="7">7 أيام</option><option value="14" selected>14 يومًا</option><option value="30">30 يومًا</option></select></label>
        <label>ملاحظة <input name="note" value="معالجة أسباب التأخر ورفع خطة استدراك"></label>
        <button class="btn btn-gold">اعتماد الإجراء</button>
      </form>
      ${act ? `<div class="gap-alert ok">${icon('check')} تم توجيه الإجراء إلى ${act.entity} بمهلة ${act.days} يومًا — يُتابع في قائمة التنبيهات</div>` : ''}
      <div ${opt.impact ? '' : 'hidden'} data-impact>
        <h3>${icon('trend')} قياس الأثر (قيم توضيحية)</h3>
        <div class="impact"><div>فجوة الإنجاز قبل الإجراء<b>${gap} نقطة</b></div><div>المستهدف بعد 60 يومًا<b>≤ 5 نقاط</b></div><div>بلاغات مفتوحة حول المشروع<b>${nearR} ← 0</b></div><div>تحديث لوحة القيادات<b>تلقائي</b></div></div>
      </div>`;
    $('#drawer').hidden = false;
    const d = $('#drawer');
    d.querySelector('[data-x]').onclick = closeDrawer;
    d.querySelector('[data-buf]').onclick = () => runBuffer(L.latLng(p.lat, p.lon), state.buffer.km);
    d.querySelector('[data-act]').onclick = () => { const f = d.querySelector('[data-form]'); f.hidden = !f.hidden; };
    d.querySelector('[data-form]').onsubmit = e => { e.preventDefault(); const fd = new FormData(e.target); state.actions = state.actions.filter(a => a.p.id !== p.id); state.actions.unshift({ p, entity: fd.get('entity'), days: fd.get('days') }); render(); openProject(p.id, { impact: opt.impact }); };
    if (opt.focus === 'prog') d.querySelector('#progSec').scrollIntoView({ block: 'center' });
    if (opt.impact) d.querySelector('[data-impact]').scrollIntoView({ block: 'end' });
    if (!opt.keepView) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 13), { duration: .8 });
    pulse(p.lat, p.lon);
  }
  function closeDrawer() { $('#drawer').hidden = true; state.openId = null; if (pulseMk) { map.removeLayer(pulseMk); pulseMk = null; } }

  // ------------------------------------------------------------ buffer analysis
  let bufCircle = null;
  $('#bufferKm').addEventListener('input', e => { state.buffer.km = +e.target.value; $('#bufferKmLbl').textContent = state.buffer.km; if (state.buffer.center) runBuffer(state.buffer.center, state.buffer.km, true); });
  $('#bufferBtn').addEventListener('click', () => {
    state.buffer.active = !state.buffer.active;
    $('#bufferBtn').classList.toggle('on', state.buffer.active);
    map.getContainer().style.cursor = state.buffer.active ? 'crosshair' : '';
    $('#bufferHint').textContent = state.buffer.active ? 'الأداة مفعّلة: انقر على موقع في الخريطة.' : 'فعّل الأداة ثم انقر على أي موقع في الخريطة لحصر ما يقع ضمن النطاق.';
    if (state.buffer.active) closeSheets();
  });
  map.on('click', e => { if (state.buffer.active) runBuffer(e.latlng, state.buffer.km); });
  function runBuffer(ll, km, silent) {
    state.buffer.center = ll; state.buffer.km = km;
    if (bufCircle) map.removeLayer(bufCircle);
    bufCircle = L.circle(ll, { pane: 'zones', radius: km * 1000, color: COL.gold, weight: 2, dashArray: '8 6', fillColor: COL.gold, fillOpacity: .08, interactive: false }).addTo(map);
    const c = [ll.lat, ll.lng], within = arr => arr.filter(x => kmBetween(c, [x.lat, x.lon]) <= km);
    const P = within(fProjects()), Rp = within(fReports().filter(r => r.status !== 'مغلق')), S = within(DEMO.services), A = within(DEMO.assets), V = within(DEMO.investments);
    const Z = DEMO.risks.filter(z => kmBetween(c, [z.lat, z.lon]) <= km + z.radius_km);
    const dists = districtIndex.filter(d => d.layer.getBounds().getCenter().distanceTo(ll) <= km * 1000).length;
    $('#bufferCard').innerHTML = `
      <div class="card-head"><h3>${icon('buffer')} نتيجة تحليل النطاق</h3><button class="icon-btn" data-x aria-label="إغلاق">${icon('x')}</button></div>
      <div class="muted small">نصف قطر ${km} كم حول الموقع المحدد — بيانات افتراضية عدا الأحياء</div>
      <div class="near"><div><b>${P.length}</b>مشروعات</div><div><b>${Rp.length}</b>بلاغات مفتوحة</div><div><b>${S.length}</b>خدمات</div><div><b>${A.length}</b>أصول</div><div><b>${Z.length}</b>نطاقات مخاطر</div><div><b>${dists}</b>أحياء</div></div>
      ${P.length ? `<ul class="res-list">${P.map(p => `<li data-p="${p.id}"><span>${esc(p.name)}</span><span class="status ${STATUS[p.status].cls}">${p.status}</span></li>`).join('')}</ul>` : '<p class="hint">لا توجد مشروعات ضمن النطاق.</p>'}`;
    $('#bufferCard').hidden = false;
    $('#bufferCard [data-x]').onclick = clearBuffer;
    $('#bufferCard').onclick = e => { const li = e.target.closest('li[data-p]'); if (li) openProject(li.dataset.p, { keepView: true }); };
    if (!silent) map.flyToBounds(bufCircle.getBounds(), { padding: [60, 60], duration: .8 });
  }
  function clearBuffer() { if (bufCircle) map.removeLayer(bufCircle); bufCircle = null; state.buffer.center = null; $('#bufferCard').hidden = true; }

  // ------------------------------------------------------------ search
  const sInput = $('#searchInput'), sRes = $('#searchResults');
  let sItems = [];
  sInput.addEventListener('input', () => {
    const q = norm(sInput.value); if (!q) { sRes.hidden = true; return; }
    const seen = new Set();
    sItems = [
      ...GOVS.filter(g => norm(g.name).includes(q)).map(g => ({ t: g.name, k: 'محافظة', go: () => setGov(g.name) })),
      ...districtIndex.filter(d => norm(d.name).includes(q) && !seen.has(d.name + d.city) && seen.add(d.name + d.city)).slice(0, 6).map(d => ({ t: d.name, k: `حي — ${d.city}`, go: () => { setLayer('admin'); render(); map.flyToBounds(d.layer.getBounds(), { maxZoom: 15, duration: .9 }); setTimeout(() => { d.layer.setStyle({ fillOpacity: .35, weight: 2.5, color: COL.gold }); setTimeout(() => districts.resetStyle(d.layer), 2500); }, 1000); } })),
      ...DEMO.projects.filter(p => norm(p.name + ' ' + p.id + ' ' + p.gov).includes(q)).slice(0, 5).map(p => ({ t: p.name, k: `مشروع — ${p.gov}`, go: () => openProject(p.id) })),
    ].slice(0, 9);
    sRes.innerHTML = sItems.map((x, i) => `<li data-i="${i}">${esc(x.t)} <small>${esc(x.k)}</small></li>`).join('') || '<li><small>لا نتائج</small></li>';
    sRes.hidden = false;
  });
  sRes.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) pickSearch(+li.dataset.i); });
  sInput.addEventListener('keydown', e => { if (e.key === 'Enter' && sItems.length) pickSearch(0); if (e.key === 'Escape') sRes.hidden = true; });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) sRes.hidden = true; });
  function pickSearch(i) { sItems[i].go(); sRes.hidden = true; sInput.blur(); }

  // ------------------------------------------------------------ spatial assistant (rule-based simulation)
  const chat = $('#chat');
  function addMsg(html, who) { const d = document.createElement('div'); d.className = 'msg ' + who; d.innerHTML = html; chat.appendChild(d); chat.scrollTop = chat.scrollHeight; }
  const findGov = q => { const n = norm(q); if (n.includes(norm('منطقة جازان'))) return null; return GOVS.slice().sort((a, b) => b.name.length - a.name.length).find(g => n.includes(norm(g.name))) || null; };
  const plink = p => `<a data-p="${p.id}">${esc(p.name)}</a>`;
  function answer(q) {
    const n = norm(q), g = findGov(q), where = g ? ` في ${g.name}` : ' في المنطقة';
    const has = (...w) => w.some(x => n.includes(norm(x)));
    const base = DEMO.projects.filter(p => (!g || p.gov === g.name) && (!state.sector || p.sector === state.sector) && monthOf(p.start) <= state.month);
    if (has('متاخر', 'متعثر', 'تاخر', 'تعثر')) {
      const L2 = base.filter(p => p.status === 'متأخر' || p.status === 'متعثر').sort((a, b) => (b.planned - b.actual) - (a.planned - a.actual));
      return { html: L2.length ? `وجدتُ <b>${L2.length}</b> مشروعات متأخرة أو متعثرة${where}، أكبرها فجوةً:<ul>${L2.slice(0, 5).map(p => `<li>${plink(p)} — الفعلي ${p.actual}% مقابل المخطط ${p.planned}%</li>`).join('')}</ul>حدّدتُها على الخريطة.` : `لا توجد مشروعات متأخرة${where} ضمن التصفية الحالية.`,
        act: () => { setLayer('projects'); state.gov = g ? g.name : ''; $('#fGov').value = state.gov; render(); if (L2.length) map.flyToBounds(L.latLngBounds(L2.map(p => [p.lat, p.lon])).pad(.3), { maxZoom: 13, duration: .9 }); if (L2[0]) pulse(L2[0].lat, L2[0].lon); } };
    }
    if (has('بلاغ', 'كثافه', 'تتركز', 'تشوه')) {
      const og = {}; DEMO.reports.filter(r => r.status !== 'مغلق' && (!g || r.gov === g.name) && monthOf(r.month) <= state.month).forEach(r => { og[r.gov] = (og[r.gov] || 0) + 1; });
      const top = Object.entries(og).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const ty = {}; DEMO.reports.filter(r => r.status !== 'مغلق' && (!g || r.gov === g.name)).forEach(r => { ty[r.type] = (ty[r.type] || 0) + 1; });
      const tt = Object.entries(ty).sort((a, b) => b[1] - a[1])[0];
      return { html: top.length ? `تتركّز البلاغات المفتوحة${where} في: <ul>${top.map(([k, v]) => `<li>${k}: <b>${v}</b></li>`).join('')}</ul>${tt ? `والنوع الأكثر تكرارًا: «${tt[0]}». ` : ''}فعّلتُ عرض الكثافة (الخريطة الحرارية).` : 'لا توجد بلاغات مفتوحة ضمن التصفية الحالية.',
        act: () => { setLayer('reports'); state.heat = true; state.gov = g ? g.name : ''; $('#fGov').value = state.gov; render(); g ? map.flyTo([g.lat, g.lon], 11.5) : fitRegion(); } };
    }
    if (has('سيول', 'مخاطر', 'خطر', 'امطار')) {
      const Z = DEMO.risks.filter(z => !g || z.gov === g.name), inside = base.filter(p => p.status !== 'مكتمل' && inRisk(p));
      return { html: `يوجد <b>${Z.length}</b> نطاقات مراقبة سيول${where} (افتراضية)، ويقع ضمنها <b>${inside.length}</b> مشروعات قيد التنفيذ${inside.length ? ':<ul>' + inside.slice(0, 4).map(p => `<li>${plink(p)} — ${p.gov}</li>`).join('') + '</ul>' : '.'} هذا مثال على الربط المكاني بين طبقتين.`,
        act: () => { setLayer('risks'); setLayer('projects'); state.gov = g ? g.name : ''; $('#fGov').value = state.gov; render(); g ? map.flyTo([g.lat, g.lon], 11) : fitRegion(); } };
    }
    if (has('فرص', 'استثمار')) {
      const ref = g || GOVS[0]; const V = DEMO.investments.map(v => ({ v, d: kmBetween([ref.lat, ref.lon], [v.lat, v.lon]) })).sort((a, b) => a.d - b.d).slice(0, 4);
      return { html: `أقرب الفرص الاستثمارية إلى ${ref.name} (افتراضية):<ul>${V.map(({ v, d }) => `<li>${v.type} — ${v.gov} — ${fmt(v.area_m2)} م² — على بعد ${d.toFixed(1)} كم</li>`).join('')}</ul>`,
        act: () => { setLayer('invest'); render(); map.flyToBounds(L.latLngBounds(V.map(({ v }) => [v.lat, v.lon]).concat([[ref.lat, ref.lon]])).pad(.3), { maxZoom: 12 }); } };
    }
    if (has('خدم', 'تغطيه', 'مدارس', 'مراكز')) {
      const S = DEMO.services.filter(s => !g || s.gov === g.name);
      return { html: `عرضتُ <b>${S.length}</b> مواقع خدمات${where} مع نطاق تغطية كل خدمة، لتظهر الأحياء الواقعة خارج التغطية (تحليل النطاق).`, act: () => { setLayer('services'); state.coverage = true; state.gov = g ? g.name : ''; $('#fGov').value = state.gov; render(); g ? map.flyTo([g.lat, g.lon], 11) : fitRegion(); } };
    }
    if (g || has('ملخص', 'مؤشر', 'وضع')) {
      const R2 = DEMO.reports.filter(r => (!g || r.gov === g.name) && monthOf(r.month) <= state.month);
      const late = base.filter(p => p.status === 'متأخر' || p.status === 'متعثر').length, avg = base.length ? Math.round(base.reduce((s, p) => s + p.actual, 0) / base.length) : 0;
      return { html: `ملخص${where} (قيم افتراضية):<ul><li>المشروعات: <b>${base.length}</b>، منها متأخرة أو متعثرة: <b>${late}</b></li><li>متوسط الإنجاز الفعلي: <b>${avg}%</b></li><li>البلاغات المفتوحة: <b>${R2.filter(r => r.status !== 'مغلق').length}</b></li><li>نطاقات المخاطر: <b>${DEMO.risks.filter(z => !g || z.gov === g.name).length}</b></li></ul>`,
        act: () => { if (g) setGov(g.name); else { setGov(''); } } };
    }
    return { html: 'أستطيع في هذا النموذج الإجابة عن أسئلة مثل:<ul><li>المشروعات المتأخرة في أبو عريش</li><li>أين تتركز البلاغات المفتوحة؟</li><li>المشروعات الواقعة ضمن نطاقات السيول</li><li>ملخص محافظة صبيا</li><li>الفرص الاستثمارية القريبة من جازان</li></ul>' };
  }
  function ask(q) { if (!q.trim()) return; addMsg(esc(q), 'user'); const r = answer(q); setTimeout(() => { addMsg(r.html + (r.act && innerWidth <= 900 ? '<br><a data-map>عرض على الخريطة ›</a>' : ''), 'bot'); if (r.act) r.act(); }, 250); }
  $('#chatForm').addEventListener('submit', e => { e.preventDefault(); ask($('#chatInput').value); $('#chatInput').value = ''; });
  const SUG = ['المشروعات المتأخرة في أبو عريش', 'أين تتركز البلاغات المفتوحة؟', 'المشروعات ضمن نطاقات السيول', 'ملخص محافظة صبيا', 'الفرص الاستثمارية القريبة من جازان'];
  $('#chips').innerHTML = SUG.map(s => `<button type="button">${s}</button>`).join('');
  $('#chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); });
  chat.addEventListener('click', e => { const a = e.target.closest('a[data-p]'); if (a) openProject(a.dataset.p); if (e.target.closest('a[data-map]')) closeSheets(); });
  addMsg('مرحبًا، أنا المساعد المكاني التجريبي. اسألني عن المشروعات أو البلاغات أو المخاطر أو أي محافظة، وسأعرض الإجابة على الخريطة.', 'bot');

  // ------------------------------------------------------------ guided scenario (6 steps)
  const SP = DEMO.projects[0];
  const TOUR = [
    { t: 'تحديد الموقع', d: 'نبدأ من محافظة أبو عريش، ونحدد موقع مشروع تنموي على الخريطة عبر البحث أو قائمة المحافظات.', go: () => { closeDrawer(); clearBuffer(); setLayer('projects'); setGov('أبو عريش', false); map.flyTo([SP.lat, SP.lon], 14, { duration: 1.2 }); pulse(SP.lat, SP.lon); } },
    { t: 'استعراض بيانات المشروع', d: 'تظهر بطاقة موحدة للمشروع: الجهة المنفذة، والقطاع، والمدة، والمرحلة.', go: () => openProject(SP.id) },
    { t: 'متابعة الإنجاز', d: 'تقارن المنصة الإنجاز الفعلي بالمخطط، وتطلق تنبيهًا آليًا عند ظهور فجوة.', go: () => openProject(SP.id, { focus: 'prog', keepView: true }) },
    { t: 'تحليل التحديات', d: 'تحليل النطاق حول المشروع يكشف البلاغات المحيطة ونطاقات المخاطر والخدمات القريبة.', go: () => { setLayer('risks'); setLayer('reports'); state.heat = false; render(); runBuffer(L.latLng(SP.lat, SP.lon), 3); } },
    { t: 'توجيه الإجراء', d: 'يُسند الإجراء إلى الجهة المعنية بمهلة محددة، ثم يُتابع ضمن قائمة التنبيهات والإجراءات.', go: () => { clearBuffer(); openProject(SP.id, { form: true, keepView: true }); } },
    { t: 'قياس الأثر', d: 'تُقاس المؤشرات قبل الإجراء وبعده، وتُحدَّث لوحات القيادات تلقائيًا. القيم هنا توضيحية.', go: () => { if (!state.actions.find(a => a.p.id === SP.id)) { state.actions.unshift({ p: SP, entity: SP.entity, days: 14 }); render(); } openProject(SP.id, { impact: true, keepView: true }); } },
  ];
  let step = 0;
  function showStep(i) {
    step = i; const s = TOUR[i]; closeSheets();
    $('#tour').innerHTML = `<button class="icon-btn x" data-x aria-label="إنهاء">${icon('x')}</button>
      <div class="steps">${TOUR.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <h3><span class="n">${i + 1}</span>${s.t}</h3><p>${s.d}</p>
      <div class="nav"><button class="btn btn-ghost" data-prev ${i === 0 ? 'disabled style="opacity:.4"' : ''}>${icon('chevR')} السابق</button>
      <span class="muted small" style="color:#A9C6DF">سيناريو افتراضي ${i + 1} / ${TOUR.length}</span>
      <button class="btn btn-gold" data-next>${i === TOUR.length - 1 ? 'إنهاء' : 'التالي'} ${i === TOUR.length - 1 ? '' : icon('chevL')}</button></div>`;
    $('#tour').hidden = false; document.body.classList.add('touring'); s.go();
  }
  $('#tour').addEventListener('click', e => {
    const end = () => { $('#tour').hidden = true; document.body.classList.remove('touring'); };
    if (e.target.closest('[data-x]')) end();
    else if (e.target.closest('[data-prev]') && step > 0) showStep(step - 1);
    else if (e.target.closest('[data-next]')) { if (step < TOUR.length - 1) showStep(step + 1); else end(); }
  });
  $('#tourBtn').addEventListener('click', () => showStep(0));

  // ------------------------------------------------------------ about, mobile sheets
  // مؤشرات رسمية (داتا السعودية)
  (function renderOpenData(){
    const O = D.opendata; if (!O) return;
    $('#openData').innerHTML = O.groups.map((g,i) => `
      <details class="od-group"${i===0?' open':''}><summary>${g.title}</summary>
        <ul class="od-list">${g.items.map(it => `<li><span class="od-l">${it.l}</span><span class="od-v">${it.v}${it.u?` <small>${it.u}</small>`:''}<em>${it.y}</em></span></li>`).join('')}</ul>
      </details>`).join('');
    const gp = GOVS.filter(g => g.pop2022).sort((x,y) => y.pop2022 - x.pop2022), mx = gp[0].pop2022;
    $('#openData').insertAdjacentHTML('afterbegin', `<details class="od-group" open><summary>السكان حسب المحافظة (تعداد 2022)</summary><ul class="od-bars">${gp.map(g => `<li><span>${g.name}</span><i style="width:${Math.round(g.pop2022/mx*100)}%"></i><b>${g.pop2022.toLocaleString('en-US')}</b></li>`).join('')}</ul></details>`);
    $('#openDataSrc').innerHTML = 'المصادر: ' + O._meta.sources.map(s => `<a href="${s.u}" target="_blank" rel="noopener">${s.n}</a>`).join('، ') + `. اطُّلع عليها ${O._meta.retrieved}. للمزيد: <a href="${O._meta.portal}" target="_blank" rel="noopener">بوابة البيانات المفتوحة</a>.`;
  })();

  $('#aboutBtn').addEventListener('click', () => { $('#about').hidden = false; });
  $('#about').addEventListener('click', e => { if (e.target === $('#about') || e.target.closest('[data-close-modal]')) $('#about').hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#about').hidden = true; } });
  function closeSheets() { document.body.classList.remove('sheet-layers', 'sheet-kpi', 'sheet-ai'); $$('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.sheet === '')); }
  $('#tabbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    closeSheets(); if (b.dataset.sheet) { document.body.classList.add('sheet-' + b.dataset.sheet); closeDrawer(); $('#bufferCard').hidden = true; }
    $$('#tabbar button').forEach(x => x.classList.toggle('active', x === b));
  });
  $$('[data-close]').forEach(b => b.addEventListener('click', closeSheets));

  // ------------------------------------------------------------ init
  const fitRegion = () => map.flyToBounds(REGION_BOUNDS, { paddingTopLeft: [20, 80], paddingBottomRight: [20, 20], duration: .9 });
  map.fitBounds(REGION_BOUNDS, { paddingTopLeft: [20, 80], paddingBottomRight: [20, 20] });
  setBase('dark');
  render();
  updateDistricts();
  window.addEventListener('resize', () => map.invalidateSize());
  // deep link: #tour starts the scenario
  if (location.hash === '#tour') setTimeout(() => showStep(0), 600);
})();
