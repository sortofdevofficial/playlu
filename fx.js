// Playlu 3D visuals:
// - a slow rotating point cloud behind the page (#fx)
// - a soft fluid trail + bursts that follow the pointer (#fl)
// - a draggable, wobbling logo with a fluid pop on click
// - pointer tilt on cards and the home art
// - the interactive user network in the Users tab: one glowing dot + profile icon per user (#net)
(function () {
  var API = "https://data.wisp.uno";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var tx = 0, ty = 0, mx = 0, my = 0, cur = null, lastX = 0, lastY = 0;
  var tip = null;

  function tipShow(x, y, text) {
    if (!tip) {
      tip = document.createElement("div");
      tip.id = "fxtip";
      document.body.appendChild(tip);
    }
    tip.textContent = text;
    tip.style.transform = "translate(" + (x + 14) + "px," + (y - 12) + "px)";
    tip.style.opacity = "1";
  }
  function tipHide() { if (tip) tip.style.opacity = "0"; }
  function avSrc(p) {
    if (!p) return "/favicon.png";
    return /^(data:|https?:)/.test(p) ? p : API + p;
  }

  /* ---------- background point cloud ---------- */
  var c = document.getElementById("fx");
  if (c) {
    var x = c.getContext("2d"), W = 0, H = 0, DPR = 1, pts = [];
    var size = function () {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      W = c.width = Math.floor(innerWidth * DPR);
      H = c.height = Math.floor(innerHeight * DPR);
      c.style.width = innerWidth + "px";
      c.style.height = innerHeight + "px";
    };
    var make = function () {
      pts = [];
      var n = innerWidth < 700 ? 22 : 38, i;
      for (i = 0; i < n; i++) {
        var y0 = 1 - (i + 0.5) / n * 2;
        var r0 = Math.sqrt(Math.max(0, 1 - y0 * y0));
        var a0 = i * 2.399963 + Math.random() * 0.5;
        var rr = 0.85 + Math.random() * 0.35;
        pts.push({ x: Math.cos(a0) * r0 * rr, y: y0 * rr, z: Math.sin(a0) * r0 * rr, r: 1.5 + Math.random() * 1.7 });
      }
    };
    var proj = [];
    var t = 0;
    var draw = function () {
      requestAnimationFrame(draw);
      if (document.hidden || document.body.classList.contains("play")) return;
      t += reduce ? 0 : 0.0016;
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      var cy = Math.cos(t + mx * 0.9), sy = Math.sin(t + mx * 0.9);
      var cp = Math.cos(my * 0.7), sp = Math.sin(my * 0.7);
      var f = Math.min(W, H) * 0.9, dist = 2.8, i;
      x.clearRect(0, 0, W, H);
      proj.length = 0;
      for (i = 0; i < pts.length; i++) {
        var p = pts[i];
        var x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy;
        var y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
        var k = f / (dist + z2);
        var px = W / 2 + x1 * k, py = H / 2 + y1 * k;
        var d = Math.max(0, Math.min(1, (1.6 - z2) / 3.2));
        proj.push({ x: px, y: py, d: d });
      }
      x.lineWidth = DPR * 0.5;
      for (i = 0; i < proj.length; i++) {
        var a = proj[i];
        for (var j = i + 1; j < Math.min(proj.length, i + 3); j++) {
          var b = proj[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy, lim = Math.min(W, H) * 0.24;
          if (d2 < lim * lim) {
            x.strokeStyle = "rgba(90,174,255," + (0.09 * (a.d + b.d)).toFixed(3) + ")";
            x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
          }
        }
      }
      for (i = 0; i < proj.length; i++) {
        var o = proj[i], rad = pts[i].r * DPR * (0.55 + o.d);
        var g = x.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad * 4.5);
        g.addColorStop(0, "rgba(200,230,255," + (0.9 * o.d).toFixed(3) + ")");
        g.addColorStop(0.35, "rgba(90,174,255," + (0.4 * o.d).toFixed(3) + ")");
        g.addColorStop(1, "rgba(90,174,255,0)");
        x.fillStyle = g;
        x.beginPath(); x.arc(o.x, o.y, rad * 4.5, 0, Math.PI * 2); x.fill();
      }
    };
    size(); make(); draw();
    addEventListener("resize", function () { size(); make(); });
  }

  /* ---------- fluid trail + bursts (ASMR layer) ---------- */
  var fl = document.getElementById("fl");
  var FDPR = 1, FW = 0, FH = 0, fctx = fl ? fl.getContext("2d") : null;
  var blobs = [], bursts = [], lastDrop = 0, hueI = 0;
  var HUES = [[120, 190, 255], [150, 120, 255], [90, 230, 230], [255, 150, 220], [255, 210, 130]];
  function sizeFluid() {
    if (!fl || !fctx) return;
    FDPR = Math.min(window.devicePixelRatio || 1, 1.5);
    FW = Math.floor(innerWidth * FDPR);
    FH = Math.floor(innerHeight * FDPR);
    fl.width = FW; fl.height = FH;
    fl.style.width = innerWidth + "px";
    fl.style.height = innerHeight + "px";
  }
  function drop(px, py, strength) {
    if (!fctx || reduce) return;
    var col = HUES[hueI++ % HUES.length];
    blobs.push({
      x: px, y: py, vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5,
      r: 14 + Math.random() * 26 + (strength || 0) * 22,
      life: 1, col: col, spin: (Math.random() - 0.5) * 0.04
    });
    if (blobs.length > 90) blobs.shift();
  }
  function burst(px, py, n) {
    if (!fctx || reduce) return;
    var col = HUES[hueI++ % HUES.length];
    for (var i = 0; i < (n || 10); i++) {
      var a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.4;
      bursts.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3 + Math.random() * 7, life: 1, col: col });
    }
  }
  function drawFluid() {
    requestAnimationFrame(drawFluid);
    if (!fl || !fctx || document.hidden || document.body.classList.contains("play")) return;
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, FW, FH);
    if (!blobs.length && !bursts.length) return;
    fctx.globalCompositeOperation = "lighter";
    var i, b, px, py, rad, g;
    for (i = blobs.length - 1; i >= 0; i--) {
      b = blobs[i];
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.96; b.vy *= 0.96;
      b.life -= 0.012;
      if (b.life <= 0) { blobs.splice(i, 1); continue; }
      px = b.x * FDPR; py = b.y * FDPR; rad = b.r * FDPR * (0.6 + (1 - b.life) * 0.8);
      g = fctx.createRadialGradient(px, py, 0, px, py, rad * 2.2);
      g.addColorStop(0, "rgba(" + b.col[0] + "," + b.col[1] + "," + b.col[2] + "," + (0.20 * b.life).toFixed(3) + ")");
      g.addColorStop(0.45, "rgba(" + b.col[0] + "," + b.col[1] + "," + b.col[2] + "," + (0.08 * b.life).toFixed(3) + ")");
      g.addColorStop(1, "rgba(" + b.col[0] + "," + b.col[1] + "," + b.col[2] + ",0)");
      fctx.fillStyle = g;
      fctx.beginPath(); fctx.arc(px, py, rad * 2.2, 0, Math.PI * 2); fctx.fill();
    }
    for (i = bursts.length - 1; i >= 0; i--) {
      b = bursts[i];
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.93; b.vy *= 0.93; b.vy += 0.012;
      b.life -= 0.018;
      if (b.life <= 0) { bursts.splice(i, 1); continue; }
      px = b.x * FDPR; py = b.y * FDPR; rad = b.r * FDPR * b.life;
      g = fctx.createRadialGradient(px, py, 0, px, py, rad * 3);
      g.addColorStop(0, "rgba(" + b.col[0] + "," + b.col[1] + "," + b.col[2] + "," + (0.55 * b.life).toFixed(3) + ")");
      g.addColorStop(1, "rgba(" + b.col[0] + "," + b.col[1] + "," + b.col[2] + ",0)");
      fctx.fillStyle = g;
      fctx.beginPath(); fctx.arc(px, py, rad * 3, 0, Math.PI * 2); fctx.fill();
    }
    fctx.globalCompositeOperation = "source-over";
  }
  if (fl) { sizeFluid(); drawFluid(); addEventListener("resize", sizeFluid); }

  /* ---------- interactive logo: tilt, drag, fluid pop ---------- */
  var brand = document.querySelector(".brand");
  if (brand) {
    var bIm = brand.querySelector("img");
    var bDrag = false, bX = 0, bY = 0, bRx = 0, bRy = 0, bPx = 0, bPy = 0, bRaf = 0;
    function bApply() {
      if (!bIm) return;
      bIm.style.transform = "perspective(600px) rotateX(" + (-bPy).toFixed(2) + "deg) rotateY(" + bPx.toFixed(2) + "deg) translateZ(" + (bDrag ? 10 : 0) + "px) scale(" + (bDrag ? 1.12 : 1) + ")";
    }
    brand.addEventListener("pointermove", function (e) {
      if (reduce) return;
      var r = brand.getBoundingClientRect();
      bPx = ((e.clientX - r.left) / r.width - 0.5) * 34 + (bDrag ? bRx : 0);
      bPy = ((e.clientY - r.top) / r.height - 0.5) * 34 + (bDrag ? bRy : 0);
      if (!bDrag && Math.random() < 0.16) drop(e.clientX, e.clientY, 0);
      bApply();
    });
    brand.addEventListener("pointerleave", function () {
      if (bDrag) return;
      bPx = bPy = 0; bApply();
    });
    brand.addEventListener("pointerdown", function (e) {
      bDrag = true; bX = e.clientX; bY = e.clientY; bRx = 0; bRy = 0;
      brand.setPointerCapture && brand.setPointerCapture(e.pointerId);
      drop(e.clientX, e.clientY, 0.4);
    });
    brand.addEventListener("pointerup", function (e) {
      if (!bDrag) return;
      bDrag = false;
      var moved = Math.abs(e.clientX - bX) + Math.abs(e.clientY - bY);
      if (moved < 8) { burst(e.clientX, e.clientY, 16); if (bIm) { bIm.style.transition = "transform .45s cubic-bezier(.2,1.6,.4,1)"; bPx = 0; bPy = 0; bApply(); setTimeout(function () { if (bIm) bIm.style.transition = ""; }, 460); } }
      else { bRx = bRy = 0; bPx = bPy = 0; bApply(); }
    });
    brand.addEventListener("pointercancel", function () { bDrag = false; bPx = bPy = 0; bApply(); });
  }

  /* ---------- pointer tracking, fluid trail, click bursts ---------- */
  addEventListener("pointermove", function (e) {
    lastX = e.clientX; lastY = e.clientY;
    tx = e.clientX / innerWidth - 0.5;
    ty = e.clientY / innerHeight - 0.5;
    var now = performance.now();
    if (now - lastDrop > 42) { lastDrop = now; drop(e.clientX + (Math.random() - 0.5) * 10, e.clientY + (Math.random() - 0.5) * 10, 0); }
  }, { passive: true });
  addEventListener("pointerdown", function (e) {
    if (e.target && e.target.closest && e.target.closest(".brand,.floor")) return;
    burst(e.clientX, e.clientY, 8);
  }, { passive: true });

  /* ---------- interactive user network (Users tab) ---------- */
  var net = document.getElementById("net"), nc = document.getElementById("netc"), host = document.getElementById("netav");
  var netUsers = [], netNodes = [], netPts = [], nw = 0, nh = 0, ndpr = 1, nt = 0;
  var netCtx = nc ? nc.getContext("2d") : null, netBuilt = false;
  var netHx = -1, netHy = -1, netHot = 0;

  function sizeNet() {
    if (!net || !nc) return;
    var r = net.getBoundingClientRect();
    nw = Math.max(1, r.width); nh = Math.max(1, r.height);
    ndpr = Math.min(window.devicePixelRatio || 1, 2);
    nc.width = Math.floor(nw * ndpr); nc.height = Math.floor(nh * ndpr);
  }
  function buildNet() {
    if (!net || !nc) return;
    sizeNet();
    // One dot for each user. 1 user = 1 dot, 2 users = 2 dots, and so on.
    netPts = netNodes.map(function (n, k) {
      var count = Math.max(1, netNodes.length);
      var y0 = 1 - (k + 0.5) / count * 2;
      var r0 = Math.sqrt(Math.max(0, 1 - y0 * y0));
      var a0 = k * 2.399963 + 0.7;
      return { u: n.u, x: Math.cos(a0) * r0, y: y0, z: Math.sin(a0) * r0, r: 2.1 + Math.random() * 0.8, idx: k };
    });
    if (netNodes.length === 1) netPts[0] = { u: netNodes[0].u, x: 0, y: 0, z: 0, r: 2.6, idx: 0 };
    netNodes.forEach(function (n, k) { n.idx = k; });
    netBuilt = true;
  }
  function setUsers(us) {
    netUsers = (us || []).slice();
    var cnt = document.getElementById("userCount");
    if (cnt) cnt.innerHTML = "Users signed up: <b>" + netUsers.length + "</b>";
    if (!net || !host) return;
    host.innerHTML = "";
    netNodes = netUsers.map(function (u) {
      var el = document.createElement("button");
      el.type = "button";
      el.className = "netu";
      el.setAttribute("aria-label", "Open profile of " + (u.u || "player " + u.i));
      var im = document.createElement("img");
      im.alt = "";
      im.draggable = false;
      im.src = avSrc(u.p);
      el.appendChild(im);
      el.onclick = function () {
        burst(Number(el.dataset.sx) || 0, Number(el.dataset.sy) || 0, 10);
        window.dispatchEvent(new CustomEvent("fxuser", { detail: u.i }));
      };
      el.onpointerenter = function (e) { tipShow(e.clientX, e.clientY, (u.u || "Player #" + u.i) + " - view profile"); };
      el.onpointermove = function (e) { tipShow(e.clientX, e.clientY, (u.u || "Player #" + u.i) + " - view profile"); };
      el.onpointerleave = tipHide;
      host.appendChild(el);
      return { u: u, el: el, idx: 0 };
    });
    var none = document.getElementById("netNone");
    if (none) {
      none.hidden = netUsers.length > 0;
      none.textContent = netUsers.length ? "" : "No users signed up yet.";
    }
    buildNet();
  }
  function refresh() {
    fetch(API + "/api/users").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.users) setUsers(d.users); })
      .catch(function () {});
  }
  window.playluNet = { refresh: refresh, setUsers: setUsers };

  function drawNet() {
    requestAnimationFrame(drawNet);
    if (!net || !nc || !netCtx) return;
    if (document.hidden || !document.body.classList.contains("users-mode")) return;
    var rect = net.getBoundingClientRect();
    if (rect.width < 2) return;
    if (!netBuilt || Math.abs(rect.width - nw) > 1 || Math.abs(rect.height - nh) > 1) buildNet();
    nt += reduce ? 0 : 0.0022;
    netHot += ((netHx >= 0 ? 1 : 0) - netHot) * 0.08;
    var cx = netCtx, i, j, q;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, nc.width, nc.height);
    cx.setTransform(ndpr, 0, 0, ndpr, 0, 0);
    var cy = Math.cos(nt + mx * 0.9), sy = Math.sin(nt + mx * 0.9);
    var cp = Math.cos(my * 0.7), sp = Math.sin(my * 0.7);
    var f = Math.min(nw, nh) * (netPts.length <= 1 ? 0.30 : 0.60), dist = 3.0, proj = [];
    for (i = 0; i < netPts.length; i++) {
      var p = netPts[i];
      var x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy;
      var y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
      var kk = f / (dist + z2);
      var d = Math.max(0, Math.min(1, (1.6 - z2) / 3.2));
      var px = nw / 2 + x1 * kk, py = nh / 2 + y1 * kk;
      // pointer push: icons near the pointer move away a little
      if (netHx >= 0) {
        var dxp = px - netHx, dyp = py - netHy, dp = Math.sqrt(dxp * dxp + dyp * dyp), R = Math.min(nw, nh) * 0.28;
        if (dp < R && dp > 0.01) { var push = (1 - dp / R) * 34 * netHot; px += dxp / dp * push; py += dyp / dp * push; }
      }
      proj.push({ x: px, y: py, d: d });
    }
    // glow links between the users
    var alim = Math.min(nw, nh) * 0.55;
    for (i = 0; i < netNodes.length; i++) {
      var qa = proj[i];
      if (!qa) continue;
      for (q = i + 1; q < netNodes.length; q++) {
        var qb = proj[q];
        if (!qb) continue;
        var ax = qa.x - qb.x, ay = qa.y - qb.y, ad = ax * ax + ay * ay;
        if (ad < alim * alim) {
          var al = (0.36 * (qa.d + qb.d)).toFixed(3);
          var lg = cx.createLinearGradient(qa.x, qa.y, qb.x, qb.y);
          lg.addColorStop(0, "rgba(150,205,255," + al + ")");
          lg.addColorStop(1, "rgba(120,140,255," + al + ")");
          cx.strokeStyle = lg;
          cx.lineWidth = 1.2;
          cx.beginPath(); cx.moveTo(qa.x, qa.y); cx.lineTo(qb.x, qb.y); cx.stroke();
        }
      }
    }
    // one glowing dot per user (under its icon)
    for (i = 0; i < proj.length; i++) {
      var o = proj[i], rad = netPts[i].r * (0.6 + o.d);
      var g = cx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad * 7);
      g.addColorStop(0, "rgba(220,240,255," + (0.95 * o.d).toFixed(3) + ")");
      g.addColorStop(0.3, "rgba(90,174,255," + (0.5 * o.d).toFixed(3) + ")");
      g.addColorStop(1, "rgba(90,174,255,0)");
      cx.fillStyle = g;
      cx.beginPath(); cx.arc(o.x, o.y, rad * 7, 0, Math.PI * 2); cx.fill();
    }
    // icon rings with a slow pulse
    for (i = 0; i < netNodes.length; i++) {
      var po = proj[i];
      if (!po) continue;
      var ring = (netNodes.length === 1 ? 48 : 27) * (0.55 + 0.55 * po.d);
      cx.strokeStyle = "rgba(150,205,255," + (0.2 + 0.55 * po.d).toFixed(3) + ")";
      cx.lineWidth = 1.7;
      cx.beginPath(); cx.arc(po.x, po.y, ring, 0, Math.PI * 2); cx.stroke();
      var pulse = ((nt * 3 + i * 0.37) % 1);
      cx.strokeStyle = "rgba(150,205,255," + (0.4 * (1 - pulse) * po.d).toFixed(3) + ")";
      cx.lineWidth = 1.3;
      cx.beginPath(); cx.arc(po.x, po.y, ring + pulse * 16, 0, Math.PI * 2); cx.stroke();
    }
    // profile icons sit on their dots
    for (i = 0; i < netNodes.length; i++) {
      var n2 = netNodes[i], at = proj[i];
      if (!at) { n2.el.style.display = "none"; continue; }
      n2.el.style.display = "";
      var sc = (0.55 + 0.55 * at.d) * (netNodes.length === 1 ? 1.55 : 1);
      n2.el.dataset.sx = rect.left + at.x; n2.el.dataset.sy = rect.top + at.y;
      n2.el.style.transform = "translate(-50%,-50%) translate(" + at.x.toFixed(1) + "px," + at.y.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      n2.el.style.opacity = (0.38 + 0.62 * at.d).toFixed(2);
      n2.el.style.zIndex = String(Math.round(at.d * 100));
    }
  }
  if (net) {
    net.addEventListener("pointermove", function (e) {
      var r = net.getBoundingClientRect();
      netHx = e.clientX - r.left; netHy = e.clientY - r.top;
    });
    net.addEventListener("pointerleave", function () { netHx = netHy = -1; });
    net.addEventListener("pointerdown", function (e) {
      var r = net.getBoundingClientRect();
      burst(e.clientX, e.clientY, 12);
      if (e.target === net || e.target === nc) drop(r.left + nw / 2, r.top + nh / 2, 0.6);
    });
    refresh();
    drawNet();
  }

  // Pointer tilt on cards, tiles, and the home art.
  var TILT = ".pcard,.tile.sel,.ucard,.panel,.dc,.stx,.card";
  var reset = function (el) {
    if (!el) return;
    el.style.transform = "";
  };
  addEventListener("pointermove", function (e) {
    lastX = e.clientX; lastY = e.clientY;
    tx = e.clientX / innerWidth - 0.5;
    ty = e.clientY / innerHeight - 0.5;
    var art = document.querySelector("#pvHome .art");
    if (art && !reduce) art.style.transform = "scale(1.07) translate(" + (-tx * 16).toFixed(1) + "px," + (-ty * 10).toFixed(1) + "px)";
    var el = e.target && e.target.closest ? e.target.closest(TILT) : null;
    if (cur && cur !== el) reset(cur);
    cur = el;
    if (!el || reduce) return;
    var r = el.getBoundingClientRect();
    var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = "perspective(900px) rotateX(" + (-py * 9).toFixed(2) + "deg) rotateY(" + (px * 11).toFixed(2) + "deg) translateZ(8px)";
  }, { passive: true });
  addEventListener("pointerleave", function () { reset(cur); cur = null; });
})();

// Playlu holy ambient sound (PS5 style) on the welcome screen, home and all lobby tabs. It stops inside games.
(function () {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  var ctx = null, master = null, on = true, started = false;
  function build() {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    var comp = ctx.createDynamicsCompressor();
    comp.connect(master);
    // warm low drone
    var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 440; lp.Q.value = 0.7; lp.connect(comp);
    var dg = ctx.createGain(); dg.gain.value = 0.5; dg.connect(lp);
    [55, 82.41, 110.3, 164.8].forEach(function (f, i) {
      var o = ctx.createOscillator(); o.type = i < 2 ? "sine" : "triangle"; o.frequency.value = f;
      var g = ctx.createGain(); g.gain.value = i < 2 ? 0.3 : 0.085;
      var l = ctx.createOscillator(); l.frequency.value = 0.05 + i * 0.037;
      var lg = ctx.createGain(); lg.gain.value = 0.12; l.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(dg); o.start(); l.start();
    });
    // airy choir chord with slow swell
    var pn = ctx.createBiquadFilter(); pn.type = "bandpass"; pn.frequency.value = 950; pn.Q.value = 0.5; pn.connect(comp);
    var pg = ctx.createGain(); pg.gain.value = 0.13; pg.connect(pn);
    [220, 329.63, 440, 554.37, 659.25, 880].forEach(function (f, i) {
      var o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f; o.detune.value = i % 2 ? 6 : -6;
      var g = ctx.createGain(); g.gain.value = 0.06;
      var l = ctx.createOscillator(); l.frequency.value = 0.07 + i * 0.03;
      var lg = ctx.createGain(); lg.gain.value = 0.035; l.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(pg); o.start(); l.start();
    });
    // soft wind
    var len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    var nf = ctx.createBiquadFilter(); nf.type = "lowpass"; nf.frequency.value = 520;
    var ng = ctx.createGain(); ng.gain.value = 0.05;
    ns.connect(nf); nf.connect(ng); ng.connect(comp); ns.start();
    // far shimmer bells
    setInterval(function () {
      if (!ctx || ctx.state !== "running" || document.hidden || document.body.classList.contains("play") || !on) return;
      var fs = [1174.66, 1396.91, 1760, 880, 987.77], f = fs[Math.floor(Math.random() * fs.length)];
      var o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
      var g = ctx.createGain(), t = ctx.currentTime;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.04, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
      var dl = ctx.createDelay(1); dl.delayTime.value = 0.38; var fb = ctx.createGain(); fb.gain.value = 0.42;
      o.connect(g); g.connect(comp); g.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(comp);
      o.start(t); o.stop(t + 3.5);
    }, 2600);
  }
  function fade(v) {
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(v, ctx.currentTime, 0.5);
  }
  function apply() { if (!ctx) return; fade(on && !document.body.classList.contains("play") ? 0.5 : 0); }
  function start() {
    if (started) return;
    started = true;
    try { build(); ctx.resume && ctx.resume(); apply(); } catch (e) {}
  }
  function tone(f, dur, type, vol, to) {
    if (!ctx || !on || ctx.state !== "running" || document.body.classList.contains("play")) return;
    var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || 0.05, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { addEventListener(ev, start, { once: true, passive: true }); });
  new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", function () { if (!ctx) return; document.hidden ? fade(0) : apply(); });
  window.playluSfx = {
    tick: function () { tone(880, 0.07, "sine", 0.03, 1320); },
    sel: function () { tone(660, 0.09, "sine", 0.04, 990); setTimeout(function () { tone(990, 0.18, "sine", 0.035, 1480); }, 70); },
    back: function () { tone(520, 0.1, "sine", 0.035, 330); },
    toggle: function () {
      on = !on; start(); apply();
      var b = document.getElementById("sndb");
      if (b) b.textContent = on ? "Sound on" : "Sound off";
      return on;
    },
    isOn: function () { return on; }
  };
  var sb = document.getElementById("sndb");
  if (sb) sb.addEventListener("click", function () { window.playluSfx.toggle(); });
})();

// Full 3D background for the home page (#h3d): floor grid, stars, rotating rings and cubes.
(function () {
  var cH = document.getElementById("h3d"), cW = document.getElementById("w3d"), wov = document.getElementById("wov"), home = document.getElementById("pvHome");
  if (!cH || !cW) return;
  var c = cH, x = c.getContext("2d");
  var W = 0, H = 0, D = 1, w = 0, h = 0, t = 0, last = performance.now(), px = 0, py = 0, tx = 0, ty = 0;
  function size() {
    D = Math.min(window.devicePixelRatio || 1, 2);
    w = c.clientWidth || innerWidth; h = c.clientHeight || innerHeight;
    W = c.width = Math.max(1, Math.floor(w * D));
    H = c.height = Math.max(1, Math.floor(h * D));
  }
  addEventListener("resize", size);
  addEventListener("pointermove", function (e) { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  var stars = [], i;
  for (i = 0; i < 300; i++) stars.push({ x: (Math.random() - 0.5) * 16, y: (Math.random() - 0.5) * 9, z: Math.random() * 14 + 0.5, r: Math.random() * 1.8 + 0.5, c: Math.random() });
  var cubes = [];
  for (i = 0; i < 8; i++) cubes.push({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 3.5, z: Math.random() * 7 + 3, rx: Math.random() * 6, ry: Math.random() * 6, sx: (Math.random() - 0.5) * 0.9, sy: (Math.random() - 0.5) * 0.9, s: 0.28 + Math.random() * 0.34, c: Math.random() });
  var V = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  var E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  var F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]];
  // Little 3D characters that float around and wave hello.
  var chars = [
    { col: "#7ab8ff", dark: "#1b4fb0", ph: 0.2, R: 2.7, sp: 0.26, y: 0.5, msg: "Hello!" },
    { col: "#b99bff", dark: "#4a2aa8", ph: 2.3, R: 3.0, sp: -0.22, y: -0.5, msg: "Hi there!" },
    { col: "#6fe3c8", dark: "#14786a", ph: 4.4, R: 2.4, sp: 0.31, y: -0.05, msg: "Let's play!" }
  ];
  function rr(cx, cy, w2, h2, r) {
    r = Math.min(r, w2, h2);
    x.beginPath(); x.moveTo(cx - w2 + r, cy - h2); x.arcTo(cx + w2, cy - h2, cx + w2, cy + h2, r); x.arcTo(cx + w2, cy + h2, cx - w2, cy + h2, r); x.arcTo(cx - w2, cy + h2, cx - w2, cy - h2, r); x.arcTo(cx - w2, cy - h2, cx + w2, cy - h2, r); x.closePath();
  }
  function drawChar(ch, tt) {
    var cx = ch.sx, cy = ch.sy, u = ch.u, col = ch.col, dark = ch.dark;
    if (u < 4) return;
    var cyc = (((tt + ch.ph * 2) % 7) + 7) % 7, greet = cyc < 3.4, gt = cyc / 3.4;
    var bob = Math.sin(tt * 2.2 + ch.ph) * 0.1 * u;
    cy += bob;
    x.lineCap = "round";
    // soft glow behind
    var gl = x.createRadialGradient(cx, cy, 0.1 * u, cx, cy, 1.7 * u);
    gl.addColorStop(0, "rgba(110,170,255,.22)"); gl.addColorStop(1, "rgba(110,170,255,0)");
    x.fillStyle = gl; x.beginPath(); x.arc(cx, cy, 1.7 * u, 0, 6.2832); x.fill();
    // shadow under
    x.fillStyle = "rgba(0,0,0,.32)";
    x.beginPath(); x.ellipse(cx, ch.sy + 1.42 * u, 0.46 * u, 0.11 * u, 0, 0, 6.2832); x.fill();
    // antenna
    var sw = Math.sin(tt * 3 + ch.ph) * 0.09 * u;
    x.strokeStyle = dark; x.lineWidth = Math.max(1, 0.07 * u);
    x.beginPath(); x.moveTo(cx + sw * 0.4, cy - 0.66 * u); x.quadraticCurveTo(cx + sw, cy - 1.0 * u, cx + sw * 1.6, cy - 1.16 * u); x.stroke();
    var tipX = cx + sw * 1.6, tipY = cy - 1.16 * u;
    var tg = x.createRadialGradient(tipX, tipY, 0, tipX, tipY, 0.24 * u);
    tg.addColorStop(0, "#ffffff"); tg.addColorStop(0.4, col); tg.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = tg; x.beginPath(); x.arc(tipX, tipY, 0.24 * u, 0, 6.2832); x.fill();
    // feet
    x.fillStyle = dark;
    x.beginPath(); x.ellipse(cx - 0.25 * u, cy + 1.08 * u, 0.19 * u, 0.12 * u, 0, 0, 6.2832); x.fill();
    x.beginPath(); x.ellipse(cx + 0.25 * u, cy + 1.08 * u, 0.19 * u, 0.12 * u, 0, 0, 6.2832); x.fill();
    // arms (right arm waves when greeting)
    x.strokeStyle = dark; x.lineWidth = Math.max(2, 0.16 * u);
    x.beginPath(); x.moveTo(cx - 0.45 * u, cy + 0.06 * u); x.quadraticCurveTo(cx - 0.78 * u, cy + 0.22 * u, cx - 0.72 * u, cy + 0.54 * u); x.stroke();
    var ax = cx + 0.45 * u, ay = cy + 0.04 * u;
    var ang = greet ? (-1.2 + Math.sin(tt * 11 + ch.ph) * 0.5) : (0.8 + Math.sin(tt * 2 + ch.ph) * 0.12);
    var ex = ax + Math.cos(ang) * 0.62 * u, ey = ay + Math.sin(ang) * 0.62 * u;
    x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo(ax + Math.cos(ang) * 0.38 * u + 0.12 * u, ay + Math.sin(ang) * 0.34 * u, ex, ey); x.stroke();
    x.fillStyle = col; x.beginPath(); x.arc(ex, ey, 0.11 * u, 0, 6.2832); x.fill();
    // body
    var bg = x.createRadialGradient(cx - 0.22 * u, cy - 0.3 * u, 0.04 * u, cx, cy + 0.06 * u, 0.86 * u);
    bg.addColorStop(0, "#ffffff"); bg.addColorStop(0.16, col); bg.addColorStop(0.7, col); bg.addColorStop(1, dark);
    x.fillStyle = bg; x.beginPath(); x.ellipse(cx, cy, 0.56 * u, 0.68 * u, 0, 0, 6.2832); x.fill();
    x.fillStyle = "rgba(255,255,255,.34)"; x.beginPath(); x.ellipse(cx - 0.22 * u, cy - 0.32 * u, 0.13 * u, 0.21 * u, -0.4, 0, 6.2832); x.fill();
    // face plate
    var fg = x.createLinearGradient(cx, cy - 0.3 * u, cx, cy + 0.34 * u);
    fg.addColorStop(0, "#0b1220"); fg.addColorStop(1, "#13213c");
    x.fillStyle = fg; rr(cx, cy + 0.02 * u, 0.4 * u, 0.27 * u, 0.16 * u); x.fill();
    // eyes look at the mouse, blink now and then
    var lookX = Math.max(-1, Math.min(1, px * 2.6)) * 0.06 * u, lookY = Math.max(-1, Math.min(1, py * 2.6)) * 0.05 * u;
    var blink = Math.sin(tt * 1.7 + ch.ph * 3) > 0.965 ? 0.14 : 1, e;
    for (e = -1; e <= 1; e += 2) {
      x.fillStyle = "#eaf6ff";
      x.beginPath(); x.ellipse(cx + e * 0.145 * u + lookX, cy - 0.02 * u + lookY, 0.07 * u, 0.085 * u * blink, 0, 0, 6.2832); x.fill();
      if (blink > 0.5) { x.fillStyle = "#08101f"; x.beginPath(); x.arc(cx + e * 0.145 * u + lookX * 1.6, cy + lookY * 1.6, 0.036 * u, 0, 6.2832); x.fill(); }
    }
    // mouth
    if (greet) { x.fillStyle = "#7fe3ff"; x.beginPath(); x.ellipse(cx + lookX, cy + 0.15 * u + lookY, 0.075 * u, 0.05 * u, 0, 0, 6.2832); x.fill(); }
    else { x.strokeStyle = "#7fe3ff"; x.lineWidth = Math.max(1, 0.035 * u); x.beginPath(); x.arc(cx + lookX, cy + 0.1 * u + lookY, 0.085 * u, 0.25, 2.9); x.stroke(); }
    // speech bubble
    if (greet) {
      var pop = Math.sin(Math.min(1, gt * 4) * 1.5708), fade = Math.min(1, (1 - gt) * 6), bs = Math.min(pop, fade);
      if (bs > 0.03) {
        var fs = Math.max(9, 0.29 * u * bs);
        x.save();
        x.globalAlpha = Math.min(1, bs * 1.5);
        x.font = "800 " + fs.toFixed(1) + "px 'Space Grotesk',system-ui,sans-serif";
        x.textAlign = "center"; x.textBaseline = "middle";
        var tw = x.measureText(ch.msg).width, bw = tw / 2 + 0.24 * u * bs, bh = 0.3 * u * bs;
        var bx = cx + 0.42 * u, by = cy - 1.62 * u;
        x.fillStyle = "#f4f9ff";
        rr(bx, by, bw, bh, bh * 0.8); x.fill();
        x.beginPath(); x.moveTo(bx - 0.2 * u, by + bh - 0.02 * u); x.lineTo(bx - 0.26 * u, by + bh + 0.22 * u); x.lineTo(bx + 0.06 * u, by + bh - 0.02 * u); x.closePath(); x.fill();
        x.fillStyle = "#08101f";
        x.fillText(ch.msg, bx, by + 0.01 * u);
        x.restore();
      }
    }
  }
  function P(p) {
    if (p[2] < 0.25) return null;
    var f = Math.min(w, h) * 1.05, k = f / p[2];
    return [w / 2 + p[0] * k + px * 26, h * 0.46 + p[1] * k + py * 18];
  }
  function rot(p, rx, ry, rz) {
    var cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    var x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
    var y1 = p[1] * cx - z1 * sx, z2 = p[1] * sx + z1 * cx;
    return [x1 * cz - y1 * sz, x1 * sz + y1 * cz, z2];
  }
  function line(a, b, col, lw) {
    if (!a || !b) return;
    x.strokeStyle = col; x.lineWidth = lw || 1;
    x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
  }
  function glow(a, r, col) {
    if (!a) return;
    var g = x.createRadialGradient(a[0], a[1], 0, a[0], a[1], r);
    g.addColorStop(0, col); g.addColorStop(1, "rgba(90,174,255,0)");
    x.fillStyle = g; x.beginPath(); x.arc(a[0], a[1], r, 0, 6.2832); x.fill();
  }
  function ring(R, ox, oy, oz, rx, ry, rz, col) {
    var pts = [], n = 72, a, p;
    for (a = 0; a < n; a++) {
      p = [Math.cos(a / n * 6.2832) * R, Math.sin(a / n * 6.2832) * R, 0];
      p = rot(p, rx, ry, rz);
      pts.push(P([p[0] + ox, p[1] + oy, p[2] + oz]));
    }
    for (a = 0; a < n; a++) {
      var q = pts[a], q2 = pts[(a + 1) % n];
      if (!q || !q2) continue;
      line(q, q2, col, 1.4);
      if (a % 8 === 0) glow(q, 14, "rgba(160,220,255,.55)");
    }
  }
  function draw() {
    requestAnimationFrame(draw);
    var now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (document.hidden) return;
    var onWov = !!(wov && !wov.hidden && wov.classList.contains("open"));
    var onHome = !!(home && home.classList.contains("active")) && !document.body.classList.contains("play");
    if (!onWov && !onHome) return;
    var nc = onWov ? cW : cH;
    if (nc !== c) { c = nc; x = c.getContext("2d"); w = 0; size(); }
    if (!w || Math.abs(c.clientWidth - w) > 1 || Math.abs(c.clientHeight - h) > 1) size();
    if (!W) return;
    t += dt; px += (tx - px) * 0.05; py += (ty - py) * 0.05;
    x.setTransform(D, 0, 0, D, 0, 0);
    x.clearRect(0, 0, w, h);
    // base glow
    var bg = x.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.max(w, h) * 0.7);
    bg.addColorStop(0, "rgba(40,95,210,.42)"); bg.addColorStop(0.45, "rgba(20,40,110,.24)"); bg.addColorStop(1, "rgba(3,4,10,0)");
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter";
    // stars
    for (i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.z -= dt * 0.5;
      if (s.z < 0.3) { s.z = 14; s.x = (Math.random() - 0.5) * 16; s.y = (Math.random() - 0.5) * 9; }
      var sp = P([s.x, s.y, s.z]);
      if (!sp) continue;
      var al = Math.max(0.1, 1 - s.z / 14);
      x.fillStyle = s.c > 0.7 ? "rgba(180,150,255," + (al * 0.85).toFixed(2) + ")" : "rgba(170,220,255," + (al * 0.85).toFixed(2) + ")";
      x.beginPath(); x.arc(sp[0], sp[1], s.r * (1.2 - s.z / 18), 0, 6.2832); x.fill();
    }
    // floor grid
    var fy = 1.5, z, xx, step = 0.7, off = (t * 1.1) % step;
    for (z = 0.9 + off; z < 15; z += step) {
      var fa = Math.max(0, 1 - z / 15) * 0.5;
      line(P([-9, fy, z]), P([9, fy, z]), "rgba(90,174,255," + fa.toFixed(3) + ")", 1);
    }
    for (xx = -9; xx <= 9; xx += 1) {
      line(P([xx, fy, 0.9]), P([xx, fy, 4]), "rgba(120,190,255,.28)", 1);
      line(P([xx, fy, 4]), P([xx, fy, 9]), "rgba(120,190,255,.13)", 1);
      line(P([xx, fy, 9]), P([xx, fy, 15]), "rgba(120,190,255,.06)", 1);
    }
    // rotating rings around the center
    var cx0 = Math.sin(t * 0.25) * 0.5, cz0 = 6.4;
    ring(2.15, cx0, -0.15, cz0, t * 0.42, t * 0.27, t * 0.11, "rgba(120,190,255,.6)");
    ring(1.55, cx0, -0.15, cz0, t * 0.63 + 1.1, -t * 0.35, t * 0.21, "rgba(165,140,255,.55)");
    ring(1.0, cx0, -0.15, cz0, -t * 0.5, t * 0.41, 0.6, "rgba(120,225,245,.5)");
    glow(P([cx0, -0.15, cz0]), Math.min(w, h) * 0.22, "rgba(110,170,255,.22)");
    // floating cubes
    for (i = 0; i < cubes.length; i++) {
      var cb = cubes[i];
      cb.rx += cb.sx * dt; cb.ry += cb.sy * dt; cb.y += Math.sin(t * 0.6 + i) * dt * 0.12;
      var vp = [], v;
      for (v = 0; v < 8; v++) {
        var q = rot([V[v][0] * cb.s, V[v][1] * cb.s, V[v][2] * cb.s], cb.rx, cb.ry, 0);
        vp.push(P([q[0] + cb.x, q[1] + cb.y, q[2] + cb.z]));
      }
      var col = cb.c > 0.6 ? "rgba(160,130,255,.6)" : "rgba(120,200,255,.6)";
      for (v = 0; v < F.length; v++) {
        var f2 = F[v], a0 = vp[f2[0]], a1 = vp[f2[1]], a2 = vp[f2[2]], a3 = vp[f2[3]];
        if (!a0 || !a1 || !a2 || !a3) continue;
        x.strokeStyle = col; x.lineWidth = 1;
        x.beginPath(); x.moveTo(a0[0], a0[1]); x.lineTo(a1[0], a1[1]); x.lineTo(a2[0], a2[1]); x.lineTo(a3[0], a3[1]); x.closePath(); x.stroke();
        x.fillStyle = "rgba(90,150,255,.055)"; x.fill();
      }
    }
    // characters (drawn on top, normal blend so the faces stay clear)
    x.globalCompositeOperation = "source-over";
    x.shadowBlur = 0;
    for (i = 0; !onWov && i < chars.length; i++) {
      var ch = chars[i], ang = t * ch.sp * 1.5 + ch.ph * 1.7;
      var wx = Math.cos(ang) * ch.R * 0.95, wz = 6.8 + Math.sin(ang) * ch.R * 0.55, wy = ch.y + Math.sin(t * 1.3 + ch.ph) * 0.14;
      var cp = P([wx, wy, wz]);
      if (!cp) continue;
      var ck = Math.min(w, h) * 1.05 / wz;
      ch.sx = cp[0]; ch.sy = cp[1]; ch.u = ck * 0.52;
      drawChar(ch, t);
    }
  }
  size(); draw();
})();
