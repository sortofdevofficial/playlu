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

  /* ---------- interactive user network (Users tab and welcome page) ---------- */
  function netState(el) {
    var s = el.__net;
    if (s) return s;
    var nc = el.querySelector("canvas"), host = el.querySelector(".netav");
    if (!nc || !host) return null;
    s = { el: el, nc: nc, cx: nc.getContext("2d"), host: host, none: el.querySelector(".netnone"), nodes: [], pts: [], w: 0, h: 0, dpr: 1, t: 0, laid: false, hx: -1, hy: -1, hot: 0 };
    el.__net = s;
    el.addEventListener("pointermove", function (e) { var r = el.getBoundingClientRect(); s.hx = e.clientX - r.left; s.hy = e.clientY - r.top; });
    el.addEventListener("pointerleave", function () { s.hx = s.hy = -1; });
    el.addEventListener("pointerdown", function (e) {
      var r = el.getBoundingClientRect();
      burst(e.clientX, e.clientY, 12);
      if (e.target === el || e.target === nc) drop(r.left + s.w / 2, r.top + s.h / 2, 0.6);
    });
    return s;
  }
  function sizeNet(s) {
    var r = s.el.getBoundingClientRect();
    s.w = Math.max(1, r.width); s.h = Math.max(1, r.height);
    s.dpr = Math.min(window.devicePixelRatio || 1, 2);
    s.nc.width = Math.floor(s.w * s.dpr); s.nc.height = Math.floor(s.h * s.dpr);
  }
  function buildNet(s) {
    sizeNet(s);
    // One dot for each user. 1 user = 1 dot, 2 users = 2 dots, and so on.
    var count = Math.max(1, s.nodes.length);
    s.pts = s.nodes.map(function (n, k) {
      var y0 = 1 - (k + 0.5) / count * 2;
      var r0 = Math.sqrt(Math.max(0, 1 - y0 * y0));
      var a0 = k * 2.399963 + 0.7;
      return { u: n.u, x: Math.cos(a0) * r0, y: y0, z: Math.sin(a0) * r0, r: 2.1 + Math.random() * 0.8, idx: k };
    });
    if (s.nodes.length === 1) s.pts[0] = { u: s.nodes[0].u, x: 0, y: 0, z: 0, r: 2.6, idx: 0 };
    s.nodes.forEach(function (n, k) { n.idx = k; });
    s.laid = true;
  }
  function fillNet(s) {
    s.host.innerHTML = "";
    s.nodes = netUsers.map(function (u) {
      var el = document.createElement("button");
      el.type = "button";
      el.className = "netu" + (u.o ? " on" : "");
      el.setAttribute("aria-label", "Open profile of " + (u.u || "player " + u.i) + (u.o ? " (online)" : " (offline)"));
      var im = document.createElement("img");
      im.alt = "";
      im.draggable = false;
      im.src = avSrc(u.p);
      el.appendChild(im);
      var tipTxt = (u.u || "Player #" + u.i) + " - " + (u.o ? "online" : "offline") + " - view profile";
      el.onclick = function () {
        burst(Number(el.dataset.sx) || 0, Number(el.dataset.sy) || 0, 10);
        window.dispatchEvent(new CustomEvent("fxuser", { detail: u.i }));
      };
      el.onpointerenter = function (e) { tipShow(e.clientX, e.clientY, tipTxt); };
      el.onpointermove = function (e) { tipShow(e.clientX, e.clientY, tipTxt); };
      el.onpointerleave = tipHide;
      s.host.appendChild(el);
      return { u: u, el: el, idx: 0 };
    });
    if (s.none) {
      s.none.hidden = netUsers.length > 0;
      s.none.textContent = netUsers.length ? "" : "No users signed up yet.";
    }
    s.laid = false;
    if (s.el.getBoundingClientRect().width > 2) buildNet(s);
  }
  var netUsers = [];
  function setUsers(us) {
    netUsers = (us || []).slice();
    var on = netUsers.filter(function (x) { return x.o; }).length;
    var cnt = document.getElementById("userCount");
    if (cnt) cnt.innerHTML = "Users signed up: <b>" + netUsers.length + "</b><span class=\"netdot\"></span>Online now: <b>" + on + "</b>";
    [].forEach.call(document.querySelectorAll(".net"), function (el) { var s = netState(el); if (s) fillNet(s); });
    window.dispatchEvent(new CustomEvent("fxusers", { detail: netUsers }));
  }
  function refresh() {
    fetch(API + "/api/users").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.users) setUsers(d.users); })
      .catch(function () {});
  }
  window.playluNet = { refresh: refresh, setUsers: setUsers };
  function netVisible(el) {
    if (el.closest("#wov")) {
      var w = document.getElementById("wov");
      return !!(w && !w.hidden && w.classList.contains("open"));
    }
    return document.body.classList.contains("users-mode");
  }
  function drawNet(s) {
    var el = s.el, rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    if (!s.laid || Math.abs(rect.width - s.w) > 1 || Math.abs(rect.height - s.h) > 1) buildNet(s);
    s.t += reduce ? 0 : 0.0022;
    s.hot += ((s.hx >= 0 ? 1 : 0) - s.hot) * 0.08;
    var cx = s.cx, nw = s.w, nh = s.h, ndpr = s.dpr, i, q;
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, s.nc.width, s.nc.height);
    cx.setTransform(ndpr, 0, 0, ndpr, 0, 0);
    var cy = Math.cos(s.t + mx * 0.9), sy = Math.sin(s.t + mx * 0.9);
    var cp = Math.cos(my * 0.7), sp = Math.sin(my * 0.7);
    var f = Math.min(nw, nh) * (s.pts.length <= 1 ? 0.30 : 0.60), dist = 3.0, proj = [];
    for (i = 0; i < s.pts.length; i++) {
      var p = s.pts[i];
      var x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy;
      var y1 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
      var kk = f / (dist + z2);
      var d = Math.max(0, Math.min(1, (1.6 - z2) / 3.2));
      var px = nw / 2 + x1 * kk, py = nh / 2 + y1 * kk;
      // pointer push: icons near the pointer move away a little
      if (s.hx >= 0) {
        var dxp = px - s.hx, dyp = py - s.hy, dp = Math.sqrt(dxp * dxp + dyp * dyp), R = Math.min(nw, nh) * 0.28;
        if (dp < R && dp > 0.01) { var push = (1 - dp / R) * 34 * s.hot; px += dxp / dp * push; py += dyp / dp * push; }
      }
      proj.push({ x: px, y: py, d: d });
    }
    // glow links between the users
    var alim = Math.min(nw, nh) * 0.55;
    for (i = 0; i < s.nodes.length; i++) {
      var qa = proj[i];
      if (!qa) continue;
      for (q = i + 1; q < s.nodes.length; q++) {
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
      var o = proj[i], rad = s.pts[i].r * (0.6 + o.d);
      var g = cx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad * 7);
      g.addColorStop(0, "rgba(220,240,255," + (0.95 * o.d).toFixed(3) + ")");
      g.addColorStop(0.3, "rgba(90,174,255," + (0.5 * o.d).toFixed(3) + ")");
      g.addColorStop(1, "rgba(90,174,255,0)");
      cx.fillStyle = g;
      cx.beginPath(); cx.arc(o.x, o.y, rad * 7, 0, Math.PI * 2); cx.fill();
    }
    // icon rings with a slow pulse
    for (i = 0; i < s.nodes.length; i++) {
      var po = proj[i];
      if (!po) continue;
      var ring = (s.nodes.length === 1 ? 48 : 27) * (0.55 + 0.55 * po.d);
      cx.strokeStyle = "rgba(150,205,255," + (0.2 + 0.55 * po.d).toFixed(3) + ")";
      cx.lineWidth = 1.7;
      cx.beginPath(); cx.arc(po.x, po.y, ring, 0, Math.PI * 2); cx.stroke();
      var pulse = ((s.t * 3 + i * 0.37) % 1);
      cx.strokeStyle = "rgba(150,205,255," + (0.4 * (1 - pulse) * po.d).toFixed(3) + ")";
      cx.lineWidth = 1.3;
      cx.beginPath(); cx.arc(po.x, po.y, ring + pulse * 16, 0, Math.PI * 2); cx.stroke();
    }
    // profile icons sit on their dots
    for (i = 0; i < s.nodes.length; i++) {
      var n2 = s.nodes[i], at = proj[i];
      if (!at) { n2.el.style.display = "none"; continue; }
      n2.el.style.display = "";
      var sc = (0.55 + 0.55 * at.d) * (s.nodes.length === 1 ? 1.55 : 1);
      n2.el.dataset.sx = rect.left + at.x; n2.el.dataset.sy = rect.top + at.y;
      n2.el.style.transform = "translate(-50%,-50%) translate(" + at.x.toFixed(1) + "px," + at.y.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")";
      n2.el.style.opacity = (0.38 + 0.62 * at.d).toFixed(2);
      n2.el.style.zIndex = String(Math.round(at.d * 100));
    }
  }
  function drawNets() {
    requestAnimationFrame(drawNets);
    if (document.hidden) return;
    [].forEach.call(document.querySelectorAll(".net"), function (el) {
      if (!netVisible(el)) return;
      var s = netState(el);
      if (s) drawNet(s);
    });
  }
  refresh();
  drawNets();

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

