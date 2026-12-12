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

  const state = { year: END, layer: "regime", country: null, base: "USD", focus: null, table: false };
  readHash();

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
  const anchorText = (a) => (a == null ? "none recorded" : a === "Freely_falling" ? "none (freely falling)" : (CURRENCY_NAME[a] || a));
  const keyOf = (iso) => (state.layer === "regime" ? coarseAt(iso, state.year) : blocOf(anchorAt(iso, state.year), iso));
  const colorOf = (iso) => (state.layer === "regime" ? COARSE[keyOf(iso)].color : BLOC[keyOf(iso)].color);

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
    const defs = state.layer === "regime" ? COARSE : BLOC;
    const order = state.layer === "regime" ? [1, 2, 3, 4, 5, 6] : ["usd", "eur", "gbp", "other", "none"];
    const counts = {};
    for (const iso of Object.keys(R)) { const k = keyOf(iso); counts[k] = (counts[k] || 0) + 1; }
    const items = d3.select("#legend").selectAll("button").data(order, (d) => state.layer + d).join("button")
      .attr("type", "button")
      .classed("on", (d) => String(state.focus) === String(d))
      .classed("off", (d) => state.focus != null && String(state.focus) !== String(d))
      .attr("aria-pressed", (d) => String(state.focus) === String(d))
      .html((d) => `<span class="sw" style="background:${defs[d].color}"></span>${defs[d].label} <span class="n">${counts[d] || 0}</span>`)
      .on("click", (ev, d) => { state.focus = String(state.focus) === String(d) ? null : d; render(); });
    items.order();
    d3.select("#layer-note").text(state.layer === "regime"
      ? "Blue runs from fixed (dark) to floating (light). Red marks a currency in free fall: inflation above 40% a year. Counts are countries in the classification."
      : "Each country takes the color of the currency it tracks most closely. For a floating currency this is a reference currency, and it implies no peg. Click an issuing country to draw a line to each country that pegs to it.");
  }

  /* ---------- table ---------- */
  function paintTable() {
    const box = d3.select("#table").attr("hidden", state.table ? null : true);
    d3.select("#table-toggle").classed("on", state.table);
    if (!state.table) return;
    const rows = Object.keys(R).map((iso) => ({ iso, name: nameOf(iso), fine: fineAt(iso, state.year), anchor: anchorAt(iso, state.year) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    box.html(`<table><thead><tr><th>Country</th><th>Regime in ${state.year}</th><th>Anchor</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td><a href="#" data-iso="${r.iso}">${r.name}</a></td><td>${r.fine ? FINE[r.fine] : "No data"}</td><td>${anchorText(r.anchor)}</td></tr>`).join("") +
      "</tbody></table>");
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
  d3.selectAll(".seg button").on("click", function () { state.layer = this.dataset.layer; state.focus = null; render(); });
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
    const y = +p.get("y"); if (y >= START && y <= END) state.year = y;
    if (p.get("l") === "anchor") state.layer = "anchor";
    if (p.get("c") && countries[p.get("c")]) state.country = p.get("c");
    if (BASES[p.get("b")]) state.base = p.get("b");
  }
  function writeHash() {
    const p = new URLSearchParams({ y: state.year, l: state.layer });
    if (state.country) p.set("c", state.country);
    if (state.base !== "USD") p.set("b", state.base);
    history.replaceState(null, "", "#" + p.toString());
  }

  function render() {
    slider.property("value", state.year);
    d3.select("#year-out").text(state.year);
    d3.selectAll(".seg button").classed("on", function () { return this.dataset.layer === state.layer; });
    paintMap(); paintLegend(); paintTable(); paintCard(); writeHash();
  }
  window.addEventListener("hashchange", () => { readHash(); render(); });
  render();
})();
