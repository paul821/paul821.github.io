/* Currency map. Static page: reads data/*.json, draws with D3. */
(async function () {
  const START = 1946, END = 2025;

  const COARSE_OF_FINE = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 3, 13: 4, 14: 5, 15: 6 };
  const COARSE = {
    1: { label: "Peg", color: "var(--c1)" },
    2: { label: "Crawling peg or narrow band", color: "var(--c2)" },
    3: { label: "Managed float or wide band", color: "var(--c3)" },
    4: { label: "Free float", color: "var(--c4)" },
    5: { label: "Freely falling", color: "var(--c5)" },
    6: { label: "Dual market, data missing", color: "var(--c6)" },
    0: { label: "No data", color: "var(--nodata)" },
  };
  const FINE = {
    1: "No separate legal tender or currency union",
    2: "Pre-announced peg or currency board",
    3: "Pre-announced horizontal band of at most 2% either side",
    4: "De facto peg",
    5: "Pre-announced crawling peg, or de facto moving band of at most 1% either side",
    6: "Pre-announced crawling band or de facto horizontal band of at most 2% either side",
    7: "De facto crawling peg",
    8: "De facto crawling band of at most 2% either side",
    9: "Pre-announced crawling band of at least 2% either side",
    10: "De facto crawling band of at most 5% either side",
    11: "Moving band of at most 2% either side",
    12: "De facto moving band of 5% either side, or managed float",
    13: "Free float",
    14: "Freely falling",
    15: "Dual market with parallel-market data missing",
  };
  const BLOC = {
    usd: { label: "US dollar", color: "var(--a-usd)" },
    eur: { label: "Euro, German mark, or French franc", color: "var(--a-eur)" },
    gbp: { label: "Pound sterling", color: "var(--a-gbp)" },
    other: { label: "Another currency or a basket", color: "var(--a-other)" },
    none: { label: "No anchor recorded", color: "var(--a-none)" },
    nodata: { label: "No data", color: "var(--nodata)" },
  };
  const CURRENCY_NAME = {
    USD: "US dollar", EUR: "euro", GBP: "pound sterling", FRF: "French franc", DEM: "German mark",
    RUB: "Russian rouble", ZAR: "South African rand", AUD: "Australian dollar", INR: "Indian rupee",
    PTE: "Portuguese escudo", SDR: "IMF special drawing right", CHF: "Swiss franc", BEF: "Belgian franc",
    SGD: "Singapore dollar", ITL: "Italian lira", JPY: "Japanese yen", ESP: "Spanish peseta",
    NZD: "New Zealand dollar", CAD: "Canadian dollar", CNY: "Chinese renminbi", EGP: "Egyptian pound",
    BRL: "Brazilian real", TRL: "Turkish lira", NLG: "Dutch guilder", NOK: "Norwegian krone",
    "USD-AUD": "US dollar and Australian dollar", "USD-EUR": "US dollar and euro",
  };
  // Country that issues each anchor. The euro has no single issuer; lines for it start at Germany, where the central bank sits.
  const ISSUER = {
    USD: "USA", GBP: "GBR", FRF: "FRA", DEM: "DEU", EUR: "DEU", RUB: "RUS", ZAR: "ZAF", AUD: "AUS", INR: "IND",
    PTE: "PRT", CHF: "CHE", BEF: "BEL", SGD: "SGP", ITL: "ITA", JPY: "JPN", ESP: "ESP", NZD: "NZL", CAD: "CAN",
    CNY: "CHN", EGP: "EGY", BRL: "BRA", TRL: "TUR", NLG: "NLD", NOK: "NOR",
  };
  const BASES = { USD: "USA", EUR: "EMU", GBP: "GBR", JPY: "JPN", CNY: "CHN", CHF: "CHE" };

  const [regimes, rates, countries, world] = await Promise.all(
    ["regimes", "rates", "countries", "world"].map((n) => d3.json(`data/${n}.json`))
  );

  const expand = (runs) => { const out = []; for (const [v, n] of runs) for (let i = 0; i < n; i++) out.push(v); return out; };
  const R = {};
  for (const [iso, d] of Object.entries(regimes.countries)) R[iso] = { fine: expand(d.fine), anchor: expand(d.anchor) };

  const isoByNum = {};
  for (const [iso, c] of Object.entries(countries)) if (c.num) isoByNum[c.num] = iso;
  const features = topojson.feature(world, world.objects.countries).features;
  const featureByIso = {};
  for (const f of features) {
    f.iso = isoByNum[f.id] || null;
    if (f.iso) { featureByIso[f.iso] = f; countries[f.iso].display = f.properties.name; }
  }
  // The map file carries a few older or abbreviated names.
  const RENAME = { MKD: "North Macedonia", SWZ: "Eswatini", CZE: "Czechia", COD: "Democratic Republic of the Congo",
    COG: "Republic of the Congo", CAF: "Central African Republic", DOM: "Dominican Republic", GNQ: "Equatorial Guinea",
    BIH: "Bosnia and Herzegovina", SLB: "Solomon Islands", CPV: "Cabo Verde", ANT: "Netherlands Antilles" };
  for (const [iso, n] of Object.entries(RENAME)) if (countries[iso]) countries[iso].display = n;
  const nameOf = (iso) => (countries[iso] && (countries[iso].display || countries[iso].sourceName || countries[iso].name)) || iso;

  const state = { year: END, layer: "regime", country: null, base: "USD", focus: null, table: false,
    view: "map", anchor: "USD", move: -10, freg: "all", flink: "all", sort: "name" };

  const idx = (year, month = 11) => (year - START) * 12 + month;
  const fineAt = (iso, y) => (R[iso] ? R[iso].fine[idx(y)] : null);
  const coarseAt = (iso, y) => COARSE_OF_FINE[fineAt(iso, y)] || 0;
  const anchorAt = (iso, y) => (R[iso] ? R[iso].anchor[idx(y)] : null);
  function blocOf(a, iso) {
    if (!R[iso]) return "nodata";
    if (a == null || a === "Freely_falling") return "none";
    if (a === "USD") return "usd";
    if (a === "EUR" || a === "DEM" || a === "FRF") return "eur";
    if (a === "GBP") return "gbp";
    return "other";
  }
  // The anchor file writes Mexico's own peso as "MEX". The rates file supplies the currency's name.
  if (countries.MEX && countries.MEX.curName) CURRENCY_NAME.MEX = countries.MEX.curName.charAt(0).toLowerCase() + countries.MEX.curName.slice(1);
  // "0.2EUR+0.5RUB+0.3USD" is a basket with stated weights.
  const basketText = (a) => "basket of " + a.split("+").map((p) => { const m = p.match(/^([0-9.]+)([A-Z]+)$/); return m ? `${Math.round(+m[1] * 100)}% ${CURRENCY_NAME[m[2]] || m[2]}` : p; }).join(", ");
  const anchorText = (a) => (a == null ? "none recorded" : a === "Freely_falling" ? "none (freely falling)" : a.includes("+") ? basketText(a) : (CURRENCY_NAME[a] || a));
  // The network colors every country by regime, whichever layer the map shows.
  const layerNow = () => (state.view === "net" ? "regime" : state.layer);
  const keyOf = (iso) => (layerNow() === "regime" ? coarseAt(iso, state.year) : blocOf(anchorAt(iso, state.year), iso));
  const colorOf = (iso) => (layerNow() === "regime" ? COARSE[keyOf(iso)].color : BLOC[keyOf(iso)].color);

  /* ---------- map ---------- */
  const W = 980, H = 500;
  const svg = d3.select("#map").attr("viewBox", `0 0 ${W} ${H}`);
  const projection = d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" });
  const path = d3.geoPath(projection);
  svg.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }));
  const gCountries = svg.append("g");
  const gLinks = svg.append("g");
  const tip = d3.select("#tip");

  const shapes = gCountries.selectAll("path").data(features).join("path")
    .attr("class", "country").attr("d", path)
    .on("mousemove", (ev, f) => {
      const [x, y] = d3.pointer(ev, document.querySelector(".mapwrap"));
      let html = `<b>${f.iso ? nameOf(f.iso) : f.properties.name}</b>`;
      if (f.iso && R[f.iso]) {
        const fc = fineAt(f.iso, state.year);
        html += `<br>${fc ? COARSE[COARSE_OF_FINE[fc]].label : "No data"}<br>Anchor: ${anchorText(anchorAt(f.iso, state.year))}`;
      } else html += "<br>No data";
      tip.html(html).attr("hidden", null).style("left", Math.min(x + 14, W) + "px").style("top", y + 14 + "px");
    })
    .on("mouseleave", () => tip.attr("hidden", true))
    .on("click", (ev, f) => { if (f.iso) select(f.iso); });

  function paintMap() {
    shapes.style("fill", (f) => (f.iso ? colorOf(f.iso) : "var(--nodata)"))
      .classed("dim", (f) => state.focus != null && (!f.iso || String(keyOf(f.iso)) !== String(state.focus)))
      .classed("sel", (f) => f.iso && f.iso === state.country);
    shapes.filter((f) => f.iso && f.iso === state.country).raise();
    paintLinks();
  }

  // In the anchor layer, a selected issuer gets a line to each country that pegs to its currency (coarse class 1 or 2).
  function peggedTo(iso) {
    const out = [];
    for (const other of Object.keys(R)) {
      if (other === iso) continue;
      const a = anchorAt(other, state.year);
      if (ISSUER[a] === iso && coarseAt(other, state.year) >= 1 && coarseAt(other, state.year) <= 2) out.push(other);
    }
    return out;
  }
  function paintLinks() {
    let data = [];
    if (state.layer === "anchor" && state.country && featureByIso[state.country]) {
      const from = d3.geoCentroid(featureByIso[state.country]);
      data = peggedTo(state.country).filter((o) => featureByIso[o])
        .map((o) => ({ type: "LineString", coordinates: [from, d3.geoCentroid(featureByIso[o])] }));
    }
    gLinks.selectAll("path").data(data).join("path").attr("class", "link").attr("d", path);
  }

  /* ---------- legend ---------- */
  function paintLegend() {
    const layer = layerNow();
    const defs = layer === "regime" ? COARSE : BLOC;
    const order = layer === "regime" ? [1, 2, 3, 4, 5, 6] : ["usd", "eur", "gbp", "other", "none"];
    const counts = {};
    for (const iso of Object.keys(R)) { const k = keyOf(iso); counts[k] = (counts[k] || 0) + 1; }
    const items = d3.select("#legend").selectAll("button").data(order, (d) => layer + d).join("button")
      .attr("type", "button")
      .classed("on", (d) => String(state.focus) === String(d))
      .classed("off", (d) => state.focus != null && String(state.focus) !== String(d))
      .attr("aria-pressed", (d) => String(state.focus) === String(d))
      .html((d) => `<span class="sw" style="background:${defs[d].color}"></span>${defs[d].label} <span class="n">${counts[d] || 0}</span>`)
      .on("click", (ev, d) => { state.focus = String(state.focus) === String(d) ? null : d; render(); });
    items.order();
    if (state.view === "map") d3.select("#layer-note").text(state.layer === "regime"
      ? "Blue runs from fixed (dark) to floating (light). Red marks a currency in free fall: inflation above 40% a year. Counts are countries in the classification."
      : "Each country takes the color of the currency it tracks most closely. For a floating currency this is a reference currency, and it implies no peg. Click an issuing country to draw a line to each country that pegs to it.");
  }

  /* ---------- table ---------- */
  function paintTable() {
    const show = state.table && state.view === "map";
    const box = d3.select("#table").attr("hidden", show ? null : true);
    d3.select("#table-toggle").classed("on", state.table);
    if (!show) return;
    const rows = Object.keys(R).map((iso) => ({ iso, name: nameOf(iso), fine: fineAt(iso, state.year), anchor: anchorAt(iso, state.year) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    box.html(`<table><thead><tr><th>Country</th><th>Regime in ${state.year}</th><th>Anchor</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td><a href="#" data-iso="${r.iso}">${r.name}</a></td><td>${r.fine ? FINE[r.fine] : "No data"}</td><td>${anchorText(r.anchor)}</td></tr>`).join("") +
      "</tbody></table>");
    box.selectAll("a").on("click", function (ev) { ev.preventDefault(); select(this.dataset.iso); });
  }

  /* ---------- shared by the network and the scenario table ---------- */
  const L = window.CMLogic;
  const ISOS = Object.keys(R);
  // The euro has no single issuing country, so it has no entry here. Mexico's own peso appears in the anchor file as "MEX".
  const NET_ISSUER = Object.assign({}, ISSUER, { MEX: "MEX" });
  delete NET_ISSUER.EUR;
  const getAt = (iso, y) => (R[iso] ? { fine: R[iso].fine[idx(y)] ?? null, anchor: R[iso].anchor[idx(y)] ?? null } : null);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const curName = (code) => CURRENCY_NAME[code] || code;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function tipHtml(iso) {
    let html = `<b>${nameOf(iso)}</b>`;
    if (R[iso]) {
      const fc = fineAt(iso, state.year);
      const floating = fc && COARSE_OF_FINE[fc] >= 4;
      html += `<br>${fc ? COARSE[COARSE_OF_FINE[fc]].label : "No data"}<br>${floating ? "Reference currency" : "Anchor"}: ${anchorText(anchorAt(iso, state.year))}`;
    } else html += "<br>No data";
    return html;
  }

  /* ---------- network ---------- */
  const design = L.netDesign(ISOS, getAt, NET_ISSUER);
  const home = L.netHomes(design, ISOS, getAt, NET_ISSUER);
  const rank = {};
  ISOS.slice().sort((a, b) => L.hash(a) - L.hash(b)).forEach((k, i) => { rank[k] = (i / ISOS.length) * 2 * Math.PI; });
  const netCtx = { isos: ISOS, get: getAt, issuer: NET_ISSUER, design, home, angleOf: (k) => rank[k], apartBox: L.APART_BOX };
  const TIER = ["Peg", "Crawling peg or narrow band", "Managed float or wide band", "Reference only"];
  const APART_LABEL = { FALL: "In free fall", NONE: "No anchor recorded", OWN: "Own currency" };
  const hubName = (id) => (id === "BASKET" ? "Baskets" : cap(curName(id)));

  const nsvg = d3.select("#net").attr("viewBox", `0 0 ${L.NET.W} ${L.NET.H}`);
  const nApart = nsvg.append("g"), nLinks = nsvg.append("g"), nHubs = nsvg.append("g"), nNodes = nsvg.append("g"), nLabels = nsvg.append("g");
  const ntip = d3.select("#net-tip");
  const showNetTip = (ev, html) => {
    const [x, y] = d3.pointer(ev, document.querySelector(".netwrap"));
    ntip.html(html).attr("hidden", null).style("left", Math.min(x + 14, L.NET.W) + "px").style("top", y + 14 + "px");
  };
  const hideNetTip = () => ntip.attr("hidden", true);
  let netDrawn = false;

  d3.select("#net-key").html(
    `<div><svg viewBox="0 0 34 14"><circle cx="17" cy="7" r="6.5" fill="var(--ink)"/></svg><span><b>Hub.</b> One anchor currency. Where a single country issues the currency, the hub is that country, and a click opens its card. Six hubs are drawn larger because their blocs need the room; the size has no other meaning.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><circle cx="17" cy="7" r="4.6" fill="var(--c2)"/></svg><span><b>Dot.</b> One country, tied to the currency that it tracks. The color is its regime, as on the map.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><line class="nlink t0" x1="1" y1="7" x2="33" y2="7"/></svg><span><b>Heavy line, inner rings.</b> Peg: the country holds its currency fixed to the anchor.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><line class="nlink t1" x1="1" y1="7" x2="33" y2="7"/></svg><span><b>Thin line, second rings.</b> Crawling peg or narrow band: the currency moves against the anchor slowly or within 2% either side.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><line class="nlink t2" x1="1" y1="7" x2="33" y2="7"/></svg><span><b>Dashed line, third rings.</b> Managed float or wide band: the anchor guides the currency loosely.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><line class="nlink t3" x1="1" y1="7" x2="33" y2="7"/></svg><span><b>Dotted line, outer rings.</b> Reference only: the currency floats freely or its class gives no tightness, and the source still names the hub as the currency it tracks most closely.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><circle cx="5" cy="7" r="4" fill="var(--ink)"/><circle cx="29" cy="7" r="4" fill="var(--ink)"/><line class="nlink t0" x1="5" y1="7" x2="29" y2="7"/></svg><span><b>Line between two hubs.</b> The country that issues one anchor tracks the other anchor.</span></div>` +
    `<div><svg viewBox="0 0 34 14"><circle cx="8" cy="7" r="4.6" fill="var(--c5)"/><circle cx="22" cy="7" r="4.6" fill="var(--c6)"/></svg><span><b>Top left, apart from every hub.</b> Countries with a currency in free fall, countries with no anchor on record, and countries whose only reference is their own currency.</span></div>`);

  function paintNet() {
    const lay = L.netLayout(state.year, netCtx);
    const t = nsvg.transition().duration(!netDrawn ? 0 : timer ? 380 : 650).ease(d3.easeCubicInOut);
    const dimmed = (fine) => state.focus != null && String(COARSE_OF_FINE[fine] || 0) !== String(state.focus);
    const tiers = {}, outer = {};
    for (const n of lay.nodes) {
      if (!home[n.hub]) continue;
      (tiers[n.hub] = tiers[n.hub] || [0, 0, 0, 0])[n.tier]++;
      outer[n.hub] = Math.max(outer[n.hub] || 0, Math.hypot(n.x - home[n.hub].x, n.y - home[n.hub].y));
    }

    nLinks.selectAll("line").data(lay.links, (d) => d.id).join(
      (enter) => enter.append("line").attr("x1", (d) => d.x1).attr("y1", (d) => d.y1).attr("x2", (d) => d.x2).attr("y2", (d) => d.y2).attr("opacity", 0),
      (update) => update,
      (exit) => exit.transition(t).attr("opacity", 0).remove())
      .attr("class", (d) => `nlink t${d.tier}${d.hubLink ? " hubl" : ""}`)
      .classed("sel", (d) => !d.hubLink && d.from === state.country)
      .classed("dim", (d) => !d.hubLink && dimmed(fineAt(d.from, state.year)))
      .transition(t).attr("x1", (d) => d.x1).attr("y1", (d) => d.y1).attr("x2", (d) => d.x2).attr("y2", (d) => d.y2).attr("opacity", 1);

    const hubTip = (h) => {
      const n = tiers[h.id] || [0, 0, 0, 0];
      let html = `<b>${hubName(h.id)}</b>`;
      if (h.id === "BASKET") html += "<br>Countries that track a basket of currencies or the special drawing right of the International Monetary Fund";
      else if (h.issuer) html += `<br>Issued by ${nameOf(h.issuer)}`;
      html += `<br>${plural(h.n, "country tracks", "countries track")} it in ${state.year}`;
      const parts = n.map((c, i) => (c ? `${c} ${TIER[i].toLowerCase()}` : null)).filter(Boolean);
      if (parts.length) html += `: ${parts.join(", ")}`;
      if (h.parent) html += `<br>${nameOf(h.issuer)} tracks ${h.parent === "BASKET" ? "a basket" : "the " + curName(h.parent)}: ${TIER[h.tier].toLowerCase()}`;
      return html;
    };
    const hubs = nHubs.selectAll("g.hub").data(lay.hubs, (d) => d.id).join(
      (enter) => {
        const g = enter.append("g").attr("class", "hub").attr("opacity", 0).attr("transform", (d) => `translate(${d.x},${d.y})`);
        g.append("circle").attr("r", (d) => d.r);
        g.filter((d) => d.r > 12 && d.id !== "BASKET").append("text").attr("class", "code").attr("dy", "0.35em").text((d) => d.id);
        g.append("text").attr("class", "hlabel");
        return g;
      },
      (update) => update,
      (exit) => exit.transition(t).attr("opacity", 0).remove())
      .classed("sel", (d) => d.issuer && d.issuer === state.country)
      .classed("can", (d) => !!d.issuer)
      .on("mousemove", (ev, d) => showNetTip(ev, hubTip(d)))
      .on("mouseleave", hideNetTip)
      .on("click", (ev, d) => { if (d.issuer) select(d.issuer); });
    hubs.select(".hlabel").attr("text-anchor", (d) => (d.x < 70 ? "start" : d.x > L.NET.W - 70 ? "end" : "middle")).attr("y", (d) => -((outer[d.id] ? outer[d.id] + L.NET.nodeR : d.r) + 6))
      .html((d) => `${hubName(d.id)} <tspan class="n">${d.n}</tspan>`);
    hubs.transition(t).attr("opacity", 1);

    nNodes.selectAll("circle").data(lay.nodes, (d) => d.iso).join(
      (enter) => enter.append("circle").attr("class", "nnode").attr("r", L.NET.nodeR).attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("opacity", 0)
        .on("mousemove", (ev, d) => showNetTip(ev, tipHtml(d.iso)))
        .on("mouseleave", hideNetTip)
        .on("click", (ev, d) => select(d.iso)),
      (update) => update,
      (exit) => exit.transition(t).attr("opacity", 0).remove())
      .style("fill", (d) => COARSE[COARSE_OF_FINE[d.fine] || 0].color)
      .classed("sel", (d) => d.iso === state.country)
      .classed("dim", (d) => dimmed(d.fine))
      .transition(t).attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("opacity", 1);
    nNodes.selectAll("circle.sel").raise();

    const picked = lay.nodes.filter((n) => n.iso === state.country);
    nLabels.selectAll("text").data(picked, (d) => d.iso).join(
      (enter) => enter.append("text").attr("class", "nname").attr("x", (d) => d.x).attr("y", (d) => d.y - 9),
      (update) => update,
      (exit) => exit.remove())
      .text((d) => nameOf(d.iso))
      .attr("text-anchor", (d) => (d.x < 70 ? "start" : d.x > L.NET.W - 70 ? "end" : "middle"))
      .transition(t).attr("x", (d) => d.x).attr("y", (d) => d.y - 9);

    nApart.selectAll("text").data(L.APART).join("text").attr("class", "alabel")
      .attr("x", (k) => L.APART_BOX[k].x - L.NET.nodeR).attr("y", L.APART_BOX.FALL.y - 13)
      .html((k) => `${APART_LABEL[k]} <tspan class="n">${lay.counts[k]}</tspan>`);

    d3.select("#layer-note").text(
      "Each black hub is an anchor currency, and each dot is a country tied to the currency that it tracks. A tighter regime puts the country closer to the hub and gives it a heavier line. " +
      "Move the year to watch the blocs form and dissolve; a country keeps its place for as long as it keeps its anchor and its regime. " +
      (lay.nodata.length ? `${plural(lay.nodata.length, "country has", "countries have")} no entry in ${state.year} and ${lay.nodata.length === 1 ? "is" : "are"} not drawn.` : ""));
    netDrawn = true;
  }

  /* ---------- scenario table ---------- */
  const ANCHOR_CODES = (() => {
    const n = {};
    for (const d of Object.values(regimes.countries)) for (const [a, k] of d.anchor) if (a && /^[A-Z]{3}$/.test(a) && a !== "SDR") n[a] = (n[a] || 0) + k;
    return Object.keys(n).sort((a, b) => n[b] - n[a]);
  })();
  const fmtPct = (v) => {
    if (v == null || !isFinite(v)) return null;
    const a = Math.abs(v) * 100, s = a >= 1000 ? d3.format(",.0f")(a) : a.toFixed(1);
    return (+s === 0 ? "" : v > 0 ? "+" : "−") + s + "%";
  };
  const pctWidth = (w) => `${+(w * 100).toFixed(1)}%`;
  const RULE_TEXT = {
    one: () => "Moves with the anchor one for one.",
    band: (r) => `Moves with the anchor, within ${pctWidth(r.w)} either side of its central rate.`,
    crawl: () => "Moves with the anchor along its crawl. The class states no band width.",
    open: () => "The class states only a minimum width, so the rule sets no outer limit. No mechanical implication.",
    none: () => "No mechanical implication.",
  };
  const NO_LINK = { 9: "a band with no outer limit", 12: "a managed float", 13: "a free float", 14: "a currency in free fall", 15: "a dual market" };
  const CAT_ORDER = { self: 0, one: 1, band: 2, crawl: 3, basket: 4, ref: 5, other: 6, nodata: 7 };
  const SCEN_COLS = [
    { k: "name", label: "Country" },
    { k: "regime", label: (y) => `Regime in ${y}` },
    { k: "anchor", label: "Anchor" },
    { k: "link", label: "What the regime implies" },
    { k: "move", label: "Implied move", sub: "against the rest of the world", num: true },
    { k: "va", label: (y) => `Record in ${y}`, sub: (y, a) => `against the ${a}`, num: true },
    { k: "vo", label: (y) => `Record in ${y}`, sub: "against the outside median", num: true },
  ];
  const REGIME_FILTER = [["all", "All regimes"], ["1", COARSE[1].label], ["2", COARSE[2].label], ["3", COARSE[3].label], ["4", COARSE[4].label], ["5", COARSE[5].label], ["6", COARSE[6].label], ["0", "No data"]];
  const LINK_FILTER = [["all", "All countries"], ["carried", "Carried along"], ["untouched", "Left untouched"], ["basket", "Tied to a basket"]];

  d3.select("#scen-anchor").on("change", function () { state.anchor = this.value; render(); });
  d3.select("#scen-dir").on("change", function () { state.move = +this.value * Math.abs(state.move); render(); });
  d3.select("#scen-size").on("change", function () {
    const v = Math.max(1, Math.min(90, Math.round(Math.abs(+this.value)) || 1));
    state.move = Math.sign(state.move) * v; render();
  });
  d3.select("#scen-regime").on("change", function () { state.freg = this.value; render(); })
    .selectAll("option").data(REGIME_FILTER).join("option").attr("value", (d) => d[0]).text((d) => d[1]);
  d3.select("#scen-link").on("change", function () { state.flink = this.value; render(); })
    .selectAll("option").data(LINK_FILTER).join("option").attr("value", (d) => d[0]).text((d) => d[1]);

  d3.select("#scen-rules").html(
    "<table><thead><tr><th>Class</th><th>Definition in the source</th><th>Group on the map</th><th>Rule when the anchor moves</th></tr></thead><tbody>" +
    d3.range(1, 16).map((f) => `<tr><td>${f}</td><td>${FINE[f]}</td><td>${COARSE[COARSE_OF_FINE[f]].label}</td><td>${
      f === 12 ? "The class joins a moving band of 5% with managed floating and does not separate the two. No mechanical implication." : RULE_TEXT[L.FINE_RULE[f].kind](L.FINE_RULE[f])}</td></tr>`).join("") +
    "</tbody></table>" +
    "<p>Each rule restates the band that the class definition gives. In a crawling or moving class the central rate itself shifts over time, so the rule describes the moment of the move. " +
    "A country that pegs to a currency whose issuer itself pegs to the chosen anchor is carried along through that currency, and the band widths compound along the chain. " +
    "A country tied to a basket that contains the anchor moves by a share that depends on the basket's weights, so the table gives no figure for it. " +
    "The rule applies only where the source names the chosen currency as the anchor of a peg, a crawling peg, or a band.</p>");

  function scenLink(r, an) {
    const i = r.imp;
    const via = i.via && i.via.length ? `, through the ${i.via.map(curName).join(" and the ")}` : "";
    switch (i.cat) {
      case "self": return `Issues the ${an}`;
      case "one": return `Moves with the ${an} one for one${via}`;
      case "band": return `Moves with the ${an} inside a band of ${pctWidth(i.w)} either side${i.crawl ? " along a crawl" : ""}${via}`;
      case "crawl": return `Moves with the ${an} along a crawling peg; the class states no band width${via}`;
      case "basket": return `Tied to a basket that contains the ${an}; the share depends on the basket's weights`;
      case "ref": return `No mechanical implication: the regime is ${NO_LINK[r.fine] || "a float"}, and the ${an} is its reference currency only`;
      case "other": return "No link to the " + an + ": " + (r.anchor == null ? "no anchor recorded" : r.anchor === "Freely_falling" ? "the currency is in free fall" : `the country tracks ${L.isBasket(r.anchor) ? "" : "the "}${anchorText(r.anchor)}`);
      default: return "No entry in the classification for this year";
    }
  }

  function paintScenario() {
    const y = state.year, ch = state.anchor, m = state.move / 100, an = curName(ch);
    const s = L.scenarioRows({ isos: ISOS, get: getAt, issuer: NET_ISSUER, rates, year: y, chosen: ch });
    const c = L.scenarioCounts(s.rows);

    const followers = {};
    for (const iso of ISOS) { const a = anchorAt(iso, y); if (a && NET_ISSUER[a] !== iso) followers[a] = (followers[a] || 0) + 1; }
    d3.select("#scen-anchor").selectAll("option").data(ANCHOR_CODES).join("option").attr("value", (d) => d)
      .property("selected", (d) => d === ch)
      .text((d) => `${cap(curName(d))}${followers[d] ? "" : ` (no followers in ${y})`}`);
    d3.select("#scen-dir").property("value", state.move < 0 ? "-1" : "1");
    d3.select("#scen-size").property("value", Math.abs(state.move));
    d3.select("#scen-regime").property("value", state.freg);
    d3.select("#scen-link").property("value", state.flink);

    const rows = s.rows.map((r) => {
      const range = L.impliedRange(r.imp, m);
      const move = r.imp.cat === "self" ? m : range ? range.mid : null;
      const moveText = r.imp.cat === "self" ? fmtPct(m) : !range ? null : r.imp.cat === "band" ? `${fmtPct(Math.min(range.lo, range.hi))} to ${fmtPct(Math.max(range.lo, range.hi))}` : fmtPct(m);
      return { iso: r.iso, name: nameOf(r.iso), fine: r.fine, coarse: COARSE_OF_FINE[r.fine] || 0, anchor: r.anchor, cat: r.imp.cat,
        linkText: scenLink(r, an), move, moveText, va: r.vsAnchor, vo: r.vsOutside };
    });

    // Summary lines.
    const moved = m < 0 ? `falls by ${Math.abs(state.move)}%` : `rises by ${Math.abs(state.move)}%`;
    const pegs = s.rows.filter((r) => r.imp.cat === "one" && r.vsAnchor != null).map((r) => Math.abs(r.vsAnchor));
    const medPeg = L.median(pegs);
    let sum = `<p><b>The ${an} ${moved} against the rest of the world in ${y}.</b> The rule carries ${plural(c.carried, "country", "countries")} along: ` +
      `${c.one} one for one, ${c.band} inside a band, and ${c.crawl} along a crawling peg.` +
      (c.via ? ` ${plural(c.via, "country follows", "countries follow")} through another currency that itself tracks the ${an}.` : "") + "</p>";
    sum += `<p>The rule leaves ${plural(c.untouched, "country", "countries")} untouched: ${c.ref} float or keep a wide band with the ${an} as a reference only, and ${c.other} track another currency or none.` +
      (c.basket ? ` ${c.basket === 1 ? "1 country ties its currency" : c.basket + " countries tie their currencies"} to a basket that contains the ${an}.` : "") +
      (c.nodata ? ` ${plural(c.nodata, "country has", "countries have")} no entry for ${y}.` : "") + "</p>";
    sum += "<p>" + (s.anchorVsOutside == null ? `The rates file has no figure for the ${an} in ${y}.`
      : `The record for ${y}: the ${an} ${s.anchorVsOutside < 0 ? "fell" : "rose"} ${fmtPct(Math.abs(s.anchorVsOutside)).replace("+", "")} against the median currency outside its bloc (${plural(s.voters, "currency", "currencies")} in the median).`) +
      (medPeg != null ? ` The median one-for-one country ended the year ${fmtPct(medPeg).replace("+", "")} away from where it began against the ${an} (${plural(pegs.length, "country", "countries")} with a rate on record).` : "") + "</p>";
    sum += `<p class="fine">Both record columns measure the change in a currency's value from the end of the previous December to the end of December ${y}, from the monthly rates of the Bank for International Settlements. A plus sign means that the currency gained value. ` +
      "The outside median is the neutral base, and it is a convention of this page: every currency that the rule does not tie to the anchor has one vote, the euro votes once, and countries without a currency of their own, currencies in free fall, and dual markets do not vote.</p>";
    d3.select("#scen-sum").html(sum);

    // Filter and sort.
    const carried = { one: 1, band: 1, crawl: 1 }, untouched = { ref: 1, other: 1 };
    let list = rows.filter((r) => (state.freg === "all" || String(r.coarse) === state.freg) &&
      (state.flink === "all" || (state.flink === "carried" && carried[r.cat]) || (state.flink === "untouched" && untouched[r.cat]) || (state.flink === "basket" && r.cat === "basket")));
    const desc = state.sort.startsWith("-"), key = state.sort.replace(/^-/, "");
    const val = { name: (r) => r.name, regime: (r) => r.fine, anchor: (r) => (r.anchor == null ? null : anchorText(r.anchor)),
      link: (r) => CAT_ORDER[r.cat], move: (r) => r.move, va: (r) => r.va, vo: (r) => r.vo }[key] || ((r) => r.name);
    list.sort((p, q) => {
      const a = val(p), b = val(q);
      if (a == null || b == null) return (a == null) - (b == null) || p.name.localeCompare(q.name);  // empty cells stay last
      const cmp = typeof a === "string" ? a.localeCompare(b) : a - b;
      return (desc ? -cmp : cmp) || p.name.localeCompare(q.name);
    });

    const lab = (v) => (typeof v === "function" ? v(y, an) : v);
    const head = SCEN_COLS.map((col) => `<th class="${col.num ? "num" : ""}" aria-sort="${key === col.k ? (desc ? "descending" : "ascending") : "none"}">` +
      `<button type="button" data-k="${col.k}">${lab(col.label)}${col.sub ? `<span class="sub">${lab(col.sub)}</span>` : ""}<span class="arrow">${key === col.k ? (desc ? "▼" : "▲") : ""}</span></button></th>`).join("");
    const none = '<span class="na">none</span>', norate = '<span class="na">no rate</span>';
    const body = list.map((r) => `<tr class="${r.iso === state.country ? "sel" : ""}">` +
      `<td><a href="#" data-iso="${r.iso}">${r.name}</a></td>` +
      `<td><span class="sw" style="background:${COARSE[r.coarse].color}"></span>${COARSE[r.coarse].label}${r.fine ? `<span class="sub">Class ${r.fine}: ${FINE[r.fine]}</span>` : ""}</td>` +
      `<td>${cap(anchorText(r.anchor))}</td>` +
      `<td class="c-${r.cat}">${r.linkText}</td>` +
      `<td class="num">${r.moveText || none}</td>` +
      `<td class="num">${r.cat === "self" ? '<span class="na">the anchor</span>' : fmtPct(r.va) || norate}</td>` +
      `<td class="num">${fmtPct(r.vo) || norate}</td></tr>`).join("");
    const box = d3.select("#scen-table");
    const keep = box.node().scrollTop;
    box.html(`<table class="scen-t"><caption>${plural(list.length, "country", "countries")} shown of ${rows.length}</caption><thead><tr>${head}</tr></thead><tbody>${body ||
      '<tr><td colspan="7">No country matches both filters.</td></tr>'}</tbody></table>`);
    box.node().scrollTop = keep;
    box.selectAll("th button").on("click", function () {
      const k = this.dataset.k;
      state.sort = state.sort === k ? "-" + k : k; render();
    });
    box.selectAll("a").on("click", function (ev) { ev.preventDefault(); select(this.dataset.iso); });
  }

  /* ---------- card ---------- */
  const card = d3.select("#card");
  const fmtRate = (v) => (v >= 1000 ? d3.format(",.0f")(v) : v >= 10 ? d3.format(".1f")(v) : v >= 0.1 ? d3.format(".3f")(v) : d3.format(".3g")(v));
  const monthName = d3.timeFormat("%b %Y");

  function rateSeries(iso, base) {
    const s = rates[iso];
    if (!s) return null;
    const [sy, sm] = s.start.split("-").map(Number);
    const b = base === "USD" ? null : rates[BASES[base]];
    let off = 0;
    if (b) { const [by, bm] = b.start.split("-").map(Number); off = (sy - by) * 12 + (sm - bm); }
    const pts = [];
    s.v.forEach((v, i) => {
      if (v == null) return;
      let val = v;
      if (b) { const bv = b.v[i + off]; if (bv == null) return; val = v / bv; }
      pts.push({ t: new Date(sy, sm - 1 + i, 1), v: val });
    });
    return pts;
  }

  function strip(sel, values, colorFor, labelFor) {
    const w = 352, h = 22, x = d3.scaleLinear([0, values.length], [0, w]);
    const runs = [];
    values.forEach((v, i) => { const last = runs[runs.length - 1]; if (last && last.v === v) last.n++; else runs.push({ v, i, n: 1 }); });
    const s = sel.append("svg").attr("viewBox", `0 0 ${w} ${h + 16}`);
    s.selectAll("rect").data(runs).join("rect")
      .attr("x", (d) => x(d.i)).attr("y", 0).attr("width", (d) => Math.max(0.5, x(d.n))).attr("height", h)
      .style("fill", (d) => colorFor(d.v))
      .append("title").text((d) => `${START + Math.floor(d.i / 12)} to ${START + Math.floor((d.i + d.n - 1) / 12)}: ${labelFor(d.v)}`);
    const g = s.append("g").attr("class", "axis").attr("transform", `translate(0,${h})`);
    for (let y = 1950; y <= 2020; y += 10) {
      g.append("line").attr("x1", x(idx(y, 0))).attr("x2", x(idx(y, 0))).attr("y1", 0).attr("y2", 3);
      g.append("text").attr("x", x(idx(y, 0))).attr("y", 13).attr("text-anchor", "middle").text(y);
    }
    s.append("line").attr("class", "now").attr("x1", x(idx(state.year) + 0.5)).attr("x2", x(idx(state.year) + 0.5)).attr("y1", -2).attr("y2", h + 2);
  }

  function paintCard() {
    const iso = state.country;
    if (!iso || !countries[iso]) {
      card.html('<div class="empty"><p>Click a country to see its regime history, its anchor, and its exchange rate.</p></div>');
      return;
    }
    const c = countries[iso], y = state.year;
    const fc = fineAt(iso, y), an = anchorAt(iso, y);
    card.html("");
    card.append("button").attr("class", "close").attr("type", "button").text("Close").on("click", () => select(null));
    card.append("h2").text(nameOf(iso));
    card.append("p").attr("class", "meta").text([c.curName ? `${c.curName} (${c.cur})` : null, `country code ${iso}`].filter(Boolean).join(", "));

    card.append("h3").text(`Regime in ${y}`);
    if (fc) {
      card.append("p").attr("class", "big").text(COARSE[COARSE_OF_FINE[fc]].label);
      card.append("p").attr("class", "small").text(`De facto class ${fc} of 15: ${FINE[fc]}.`);
      const floating = COARSE_OF_FINE[fc] >= 4;
      card.append("p").attr("class", "small").text(
        an == null ? "No anchor is recorded for this year." :
        an === "Freely_falling" ? "No anchor: the currency is classed as freely falling." :
        `${floating ? "Reference currency" : "Anchor"}: ${anchorText(an)}.`);
    } else card.append("p").attr("class", "small").text(R[iso] ? "The classification has no entry for this year." : "This country is not in the classification.");

    if (R[iso]) {
      card.append("h3").text("Regime history");
      strip(card, R[iso].fine.map((f) => COARSE_OF_FINE[f] || 0), (v) => COARSE[v].color, (v) => COARSE[v].label);
      card.append("h3").text("Anchor history");
      strip(card, R[iso].anchor, (v) => BLOC[blocOf(v, iso)].color, anchorText);
      card.append("p").attr("class", "small").text("Hover over a bar for its years. The blue line marks the selected year.");
    }

    const head = card.append("div").attr("class", "row");
    head.append("h3").text("Exchange rate");
    const selBase = head.append("select").attr("aria-label", "Base currency").on("change", function () { state.base = this.value; render(); });
    selBase.selectAll("option").data(Object.keys(BASES)).join("option").attr("value", (d) => d).property("selected", (d) => d === state.base).text((d) => `per ${d}`);
    const pts = rateSeries(iso, state.base);
    if (!pts || pts.length < 2 || (rates[iso] && rates[iso].cur === state.base)) {
      card.append("p").attr("class", "small").text(pts && rates[iso].cur === state.base ? "This is the base currency. Choose another base." : "No exchange-rate series for this country.");
    } else {
      rateChart(card, pts, rates[iso].cur);
      if (rates[iso].cur === "EUR" && iso !== "EMU") card.append("p").attr("class", "small")
        .text("For years before the country adopted the euro, the source states the old national currency in euro at the fixed conversion rate.");
    }

    if (R[iso]) {
      const issuer = ISSUER[an];
      const same = an && an !== "Freely_falling" ? Object.keys(R).filter((o) => o !== iso && anchorAt(o, y) === an && coarseAt(o, y) <= 2 && coarseAt(o, y) >= 1) : [];
      const mine = peggedTo(iso);
      if ((issuer && issuer !== iso) || same.length || mine.length) card.append("h3").text("Related");
      const linkList = (label, list) => {
        if (!list.length) return;
        card.append("p").attr("class", "small").text(label);
        card.append("div").attr("class", "links").selectAll("a").data(list.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))).join("a")
          .attr("href", "#").text((d) => nameOf(d)).on("click", (ev, d) => { ev.preventDefault(); select(d); });
      };
      if (issuer && issuer !== iso) linkList(an === "EUR" ? "The euro has no single issuer. Germany hosts the central bank:" : "Issuer of the anchor:", [issuer]);
      linkList(`Pegged to this country's currency in ${y}:`, mine);
      if (issuer !== iso) linkList(`Also pegged to the ${anchorText(an)} in ${y}:`, same);
    }
  }

  function rateChart(sel, pts, cur) {
    const w = 352, h = 170, m = { t: 8, r: 6, b: 20, l: 44 };
    const x = d3.scaleTime(d3.extent(pts, (d) => d.t), [m.l, w - m.r]);
    const yS = d3.scaleLog(d3.extent(pts, (d) => d.v), [h - m.b, m.t]).nice();
    const s = sel.append("svg").attr("viewBox", `0 0 ${w} ${h}`);
    const ticks = yS.ticks(4).filter((t) => Number.isInteger(Math.log10(t) + 1e-9) || yS.domain()[1] / yS.domain()[0] < 100).slice(0, 7);
    const gy = s.append("g").attr("class", "axis grid");
    ticks.forEach((t) => {
      gy.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", yS(t)).attr("y2", yS(t));
      gy.append("text").attr("x", m.l - 6).attr("y", yS(t) + 3.5).attr("text-anchor", "end").text(fmtRate(t));
    });
    const gx = s.append("g").attr("class", "axis");
    x.ticks(5).forEach((t) => gx.append("text").attr("x", x(t)).attr("y", h - 5).attr("text-anchor", "middle").text(t.getFullYear()));
    s.append("path").attr("class", "rate").attr("d", d3.line().x((d) => x(d.t)).y((d) => yS(d.v))(pts));
    const now = new Date(state.year, 11, 1);
    if (now >= x.domain()[0] && now <= x.domain()[1]) s.append("line").attr("class", "now").attr("x1", x(now)).attr("x2", x(now)).attr("y1", m.t).attr("y2", h - m.b);
    const cross = s.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", h - m.b).attr("visibility", "hidden");
    const dot = s.append("circle").attr("r", 3.5).attr("fill", "var(--ink)").attr("stroke", "var(--panel)").attr("stroke-width", 2).attr("visibility", "hidden");
    const last = pts[pts.length - 1];
    const idle = `${cur} per ${state.base}, month end, log scale. Latest: ${fmtRate(last.v)} (${monthName(last.t)}).`;
    const read = sel.append("p").attr("class", "readout").text(idle);
    const bis = d3.bisector((d) => d.t).center;
    s.append("rect").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.t - m.b).attr("fill", "transparent")
      .on("mousemove", (ev) => {
        const p = pts[bis(pts, x.invert(d3.pointer(ev)[0]))];
        cross.attr("x1", x(p.t)).attr("x2", x(p.t)).attr("visibility", null);
        dot.attr("cx", x(p.t)).attr("cy", yS(p.v)).attr("visibility", null);
        read.text(`${monthName(p.t)}: ${fmtRate(p.v)} ${cur} per ${state.base}`);
      })
      .on("mouseleave", () => { cross.attr("visibility", "hidden"); dot.attr("visibility", "hidden"); read.text(idle); });
  }

  /* ---------- controls ---------- */
  function select(iso) { state.country = iso; render(); }
  d3.selectAll("#layer-seg button").on("click", function () { state.layer = this.dataset.layer; state.focus = null; render(); });
  d3.selectAll("#view-seg button").on("click", function () { state.view = this.dataset.view; state.focus = null; render(); });
  const slider = d3.select("#year").on("input", function () { state.year = +this.value; render(); });
  d3.select("#table-toggle").on("click", () => { state.table = !state.table; render(); });
  const byName = {};
  for (const iso of Object.keys(R)) byName[nameOf(iso).toLowerCase()] = iso;
  d3.select("#country-list").selectAll("option").data(Object.keys(R).map(nameOf).sort()).join("option").attr("value", (d) => d);
  d3.select("#search").on("change", function () { const iso = byName[this.value.trim().toLowerCase()]; if (iso) { select(iso); this.value = ""; } });

  let timer = null;
  const playBtn = d3.select("#play").on("click", () => {
    if (timer) { timer.stop(); timer = null; playBtn.text("Play"); return; }
    if (state.year >= END) state.year = START;
    playBtn.text("Pause");
    timer = d3.interval(() => {
      if (state.year >= END) { timer.stop(); timer = null; playBtn.text("Play"); return; }
      state.year++; render();
    }, 450);
  });

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    // A hash states the whole view, so anything it leaves out returns to its default.
    Object.assign(state, { year: END, layer: "regime", country: null, base: "USD", view: "map", anchor: "USD", move: -10, freg: "all", flink: "all", sort: "name" });
    const y = +p.get("y"); if (y >= START && y <= END) state.year = y;
    if (p.get("l") === "anchor") state.layer = "anchor";
    if (p.get("c") && countries[p.get("c")]) state.country = p.get("c");
    if (BASES[p.get("b")]) state.base = p.get("b");
    if (["map", "net", "table"].includes(p.get("v"))) state.view = p.get("v");
    if (ANCHOR_CODES.includes(p.get("a"))) state.anchor = p.get("a");
    const mv = Math.round(+p.get("m")); if (mv && Math.abs(mv) <= 90) state.move = mv;
    if (REGIME_FILTER.some((d) => d[0] === p.get("fr"))) state.freg = p.get("fr");
    if (LINK_FILTER.some((d) => d[0] === p.get("fl"))) state.flink = p.get("fl");
    if (p.get("s") && SCEN_COLS.some((d) => d.k === p.get("s").replace(/^-/, ""))) state.sort = p.get("s");
  }
  function writeHash() {
    const p = new URLSearchParams({ y: state.year, l: state.layer });
    if (state.country) p.set("c", state.country);
    if (state.base !== "USD") p.set("b", state.base);
    if (state.view !== "map") p.set("v", state.view);
    if (state.anchor !== "USD") p.set("a", state.anchor);
    if (state.move !== -10) p.set("m", state.move);
    if (state.freg !== "all") p.set("fr", state.freg);
    if (state.flink !== "all") p.set("fl", state.flink);
    if (state.sort !== "name") p.set("s", state.sort);
    history.replaceState(null, "", "#" + p.toString());
  }

  function render() {
    slider.property("value", state.year);
    d3.select("#year-out").text(state.year);
    d3.selectAll("#layer-seg button").classed("on", function () { return this.dataset.layer === state.layer; });
    d3.selectAll("#view-seg button").classed("on", function () { return this.dataset.view === state.view; })
      .attr("aria-pressed", function () { return this.dataset.view === state.view; });
    const v = state.view, hide = (sel, off) => d3.select(sel).attr("hidden", off ? true : null);
    hide("#view-map", v !== "map"); hide("#view-net", v !== "net"); hide("#view-table", v !== "table");
    hide("#layer-seg", v !== "map"); hide("#table-toggle", v !== "map");
    hide("#legend", v === "table"); hide("#net-key", v !== "net"); hide("#layer-note", v === "table");
    if (v === "map") paintMap();
    if (v !== "table") paintLegend();
    if (v === "net") paintNet();
    if (v === "table") paintScenario();
    paintTable(); paintCard(); writeHash();
  }
  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
  render();
})();
