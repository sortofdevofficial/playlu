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
  var bootEl = document.getElementById("boot");
  function bootUp() { return !!(bootEl && !bootEl.hidden && !bootEl.classList.contains("out")); }
  var wovEl = document.getElementById("wov");
  function wovUp() { return !!(wovEl && !wovEl.hidden && wovEl.classList.contains("open")); }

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
    var t = 0, lastT = 0;
    var glow = document.createElement("canvas"); glow.width = glow.height = 64;
    var gcx = glow.getContext("2d"), gg = gcx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gg.addColorStop(0, "rgba(220,240,255,1)"); gg.addColorStop(0.35, "rgba(90,174,255,.45)"); gg.addColorStop(1, "rgba(90,174,255,0)");
    gcx.fillStyle = gg; gcx.fillRect(0, 0, 64, 64);
    var draw = function (now) {
      requestAnimationFrame(draw);
      if (document.hidden || document.body.classList.contains("play") || bootUp() || wovUp()) return;
      if (now - lastT < 32) return;
      lastT = now;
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
        var o = proj[i], rr = pts[i].r * DPR * (0.55 + o.d) * 4.5;
        x.globalAlpha = o.d * 0.9;
        x.drawImage(glow, o.x - rr, o.y - rr, rr * 2, rr * 2);
      }
      x.globalAlpha = 1;
    };
    size(); make(); draw();
    addEventListener("resize", function () { size(); make(); });
  }

  /* ---------- fluid trail + bursts (ASMR layer) ---------- */
  var fl = document.getElementById("fl");
  var FDPR = 1, FW = 0, FH = 0, fctx = fl ? fl.getContext("2d") : null;
  var blobs = [], bursts = [], lastDrop = 0, hueI = 0, fCleared = true, lastF = 0;
  var HUES = [[120, 190, 255], [150, 120, 255], [90, 230, 230], [255, 150, 220], [255, 210, 130]];
  // Soft glow sprites made once per color, so no gradients are built in the loop.
  var SPR = HUES.map(function (c) {
    var s = document.createElement("canvas"); s.width = s.height = 64;
    var gx = s.getContext("2d"), g = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(" + c[0] + "," + c[1] + "," + c[2] + ",1)");
    g.addColorStop(0.45, "rgba(" + c[0] + "," + c[1] + "," + c[2] + ",.4)");
    g.addColorStop(1, "rgba(" + c[0] + "," + c[1] + "," + c[2] + ",0)");
    gx.fillStyle = g; gx.fillRect(0, 0, 64, 64);
    return s;
  });
  function sizeFluid() {
    if (!fl || !fctx) return;
    FDPR = 1;
    FW = Math.floor(innerWidth * FDPR);
    FH = Math.floor(innerHeight * FDPR);
    fl.width = FW; fl.height = FH;
    fl.style.width = innerWidth + "px";
    fl.style.height = innerHeight + "px";
  }
  function drop(px, py, strength) {
    if (!fctx || reduce) return;
    var ci = hueI++ % HUES.length;
    blobs.push({
      x: px, y: py, vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5,
      r: 14 + Math.random() * 26 + (strength || 0) * 22,
      life: 1, c: ci
    });
    if (blobs.length > 24) blobs.shift();
    fCleared = false;
  }
  function burst(px, py, n) {
    if (!fctx || reduce) return;
    var ci = hueI++ % HUES.length;
    for (var i = 0; i < Math.min(n || 10, 8); i++) {
      var a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.4;
      bursts.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3 + Math.random() * 7, life: 1, c: ci });
    }
    if (bursts.length > 48) bursts.splice(0, bursts.length - 48);
    fCleared = false;
  }
  function drawFluid(now) {
    requestAnimationFrame(drawFluid);
    if (!fl || !fctx || document.hidden || document.body.classList.contains("play") || bootUp() || wovUp()) return;
    if (!blobs.length && !bursts.length) { if (fCleared) return; fctx.clearRect(0, 0, FW, FH); fCleared = true; return; }
    if (now - lastF < 32) return;
    lastF = now;
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, FW, FH);
    fctx.globalCompositeOperation = "lighter";
    var i, b, px, py, rad;
    for (i = blobs.length - 1; i >= 0; i--) {
      b = blobs[i];
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.96; b.vy *= 0.96;
      b.life -= 0.016;
      if (b.life <= 0) { blobs.splice(i, 1); continue; }
      px = b.x * FDPR; py = b.y * FDPR; rad = b.r * FDPR * (0.6 + (1 - b.life) * 0.8) * 2.2;
      fctx.globalAlpha = 0.2 * b.life;
      fctx.drawImage(SPR[b.c], px - rad, py - rad, rad * 2, rad * 2);
    }
    for (i = bursts.length - 1; i >= 0; i--) {
      b = bursts[i];
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.93; b.vy *= 0.93; b.vy += 0.012;
      b.life -= 0.026;
      if (b.life <= 0) { bursts.splice(i, 1); continue; }
      px = b.x * FDPR; py = b.y * FDPR; rad = b.r * FDPR * b.life * 3;
      fctx.globalAlpha = 0.55 * b.life;
      fctx.drawImage(SPR[b.c], px - rad, py - rad, rad * 2, rad * 2);
    }
    fctx.globalAlpha = 1;
    fctx.globalCompositeOperation = "source-over";
  }
  if (fl) { sizeFluid(); drawFluid(0); addEventListener("resize", sizeFluid); }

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
    if (now - lastDrop > 130) { lastDrop = now; drop(e.clientX + (Math.random() - 0.5) * 10, e.clientY + (Math.random() - 0.5) * 10, 0); }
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
  var netUsers = [], netKey = "", netAt = 0, netBusy = false;
  function setUsers(us) {
    us = us || [];
    var key = us.map(function (x) { return x.i + ":" + (x.o ? 1 : 0) + ":" + (x.u || "") + ":" + (x.p ? x.p.length : 0); }).join(",");
    if (key === netKey) return;
    netKey = key;
    netUsers = us.slice();
    var on = netUsers.filter(function (x) { return x.o; }).length;
    var cnt = document.getElementById("userCount");
    if (cnt) cnt.innerHTML = "Users signed up: <b>" + netUsers.length + "</b><span class=\"netdot\"></span>Online now: <b>" + on + "</b>";
    [].forEach.call(document.querySelectorAll(".net"), function (el) { var s = netState(el); if (s) fillNet(s); });
    window.dispatchEvent(new CustomEvent("fxusers", { detail: netUsers }));
  }
  function refresh() {
    if (netBusy) return;
    netBusy = true; netAt = Date.now();
    fetch(API + "/api/users").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.users) setUsers(d.users); })
      .catch(function () {}).then(function () { netBusy = false; });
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
  var lastN = 0;
  function drawNets(now) {
    requestAnimationFrame(drawNets);
    if (document.hidden || bootUp() || document.body.classList.contains("play")) return;
    if (now - lastN < 32) return;
    lastN = now;
    [].forEach.call(document.querySelectorAll(".net"), function (el) {
      if (!netVisible(el)) return;
      var s = netState(el);
      if (s) drawNet(s);
    });
  }
  refresh();
  drawNets(0);
  // Realtime users: slow read-only fallback poll. The server push updates the network at once.
  setInterval(function () {
    if (document.hidden || netBusy || document.body.classList.contains("play") || Date.now() - netAt < 25000) return;
    var vis = [].some.call(document.querySelectorAll(".net"), function (el) { return el.offsetParent !== null && netVisible(el); });
    if (vis) refresh();
  }, 30000);

  // Pointer tilt on cards, tiles, and the home art.
  var TILT = ".pcard,.tile.sel,.ucard,.panel,.dc,.stx,.card";
  var reset = function (el) {
    if (!el) return;
    el.style.transform = "";
  };
  var tiltRaf = 0, tiltEv = null;
  addEventListener("pointermove", function (e) {
    lastX = e.clientX; lastY = e.clientY;
    tiltEv = e;
    if (tiltRaf) return;
    tiltRaf = requestAnimationFrame(function () {
      tiltRaf = 0;
      var ev = tiltEv; if (!ev) return;
      tx = ev.clientX / innerWidth - 0.5;
      ty = ev.clientY / innerHeight - 0.5;
      var art = document.querySelector("#pvHome .art");
      if (art && !reduce && art.offsetParent) art.style.transform = "scale(1.07) translate(" + (-tx * 16).toFixed(1) + "px," + (-ty * 10).toFixed(1) + "px)";
      var el = ev.target && ev.target.closest ? ev.target.closest(TILT) : null;
      if (cur && cur !== el) reset(cur);
      cur = el;
      if (!el || reduce) return;
      var r = el.getBoundingClientRect();
      var px = (ev.clientX - r.left) / r.width - 0.5, py = (ev.clientY - r.top) / r.height - 0.5;
      el.style.transform = "perspective(900px) rotateX(" + (-py * 9).toFixed(2) + "deg) rotateY(" + (px * 11).toFixed(2) + "deg) translateZ(8px)";
    });
  }, { passive: true });
  addEventListener("pointerleave", function () { reset(cur); cur = null; });
})();

// Playlu sound: holy menu ambience, a fluid boot sound, and layered UI effects.
(function () {
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  var ctx = null, master = null, amb = null, fx = null, wet = null, on = true, unlocked = false;
  var pendingBoot = false, bootDone = false, holyDone = false;

  function impulse(sec, decay) {
    var len = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function build() {
    ctx = new AC();
    // output bus with a limiter, plus a long church hall reverb
    fx = ctx.createGain(); fx.gain.value = 0.85;
    var lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -16; lim.knee.value = 20; lim.ratio.value = 6; lim.attack.value = 0.005; lim.release.value = 0.25;
    fx.connect(lim); lim.connect(ctx.destination);
    var conv = ctx.createConvolver(); conv.buffer = impulse(2.2, 2.8);
    var cg = ctx.createGain(); cg.gain.value = 0.7; conv.connect(cg); cg.connect(fx);
    wet = conv;
    // menu ambience bus, faded out inside games
    master = ctx.createGain(); master.gain.value = 0; master.connect(fx);
    amb = ctx.createGain(); amb.gain.value = 1; amb.connect(master);
    // warm low drone
    var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 440; lp.Q.value = 0.7; lp.connect(amb);
    var dg = ctx.createGain(); dg.gain.value = 0.5; dg.connect(lp);
    [55, 82.41, 110.3, 164.8].forEach(function (f, i) {
      var o = ctx.createOscillator(); o.type = i < 2 ? "sine" : "triangle"; o.frequency.value = f;
      var g = ctx.createGain(); g.gain.value = i < 2 ? 0.3 : 0.085;
      var l = ctx.createOscillator(); l.frequency.value = 0.05 + i * 0.037;
      var lg = ctx.createGain(); lg.gain.value = 0.12; l.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(dg); o.start(); l.start();
    });
    // big airy choir chord with slow swell (holy hall sound)
    var pn = ctx.createBiquadFilter(); pn.type = "bandpass"; pn.frequency.value = 950; pn.Q.value = 0.5; pn.connect(amb);
    var pg = ctx.createGain(); pg.gain.value = 0.2; pg.connect(pn);
    [146.83, 220, 293.66, 440, 659.25, 880].forEach(function (f, i) {
      var o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f; o.detune.value = i % 2 ? 7 : -7;
      var g = ctx.createGain(); g.gain.value = i < 3 ? 0.075 : 0.05;
      var l = ctx.createOscillator(); l.frequency.value = 0.06 + i * 0.027;
      var lg = ctx.createGain(); lg.gain.value = 0.035; l.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(pg); o.start(); l.start();
    });
    // soft wind
    var len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    var nf = ctx.createBiquadFilter(); nf.type = "lowpass"; nf.frequency.value = 520;
    var ng = ctx.createGain(); ng.gain.value = 0.05;
    ns.connect(nf); nf.connect(ng); ng.connect(amb); ns.start();
    // far shimmer bells
    setInterval(function () {
      if (!ctx || ctx.state !== "running" || document.hidden || !on || document.body.classList.contains("play")) return;
      var fs = [1174.66, 1396.91, 1760, 880, 987.77], f = fs[Math.floor(Math.random() * fs.length)];
      var o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
      var g = ctx.createGain(), t = ctx.currentTime;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.04, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
      var dl = ctx.createDelay(1); dl.delayTime.value = 0.38; var fb = ctx.createGain(); fb.gain.value = 0.42;
      o.connect(g); g.connect(amb); g.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(amb);
      o.start(t); o.stop(t + 3.5);
    }, 2600);
  }

  function live() {
    return !!(ctx && on && ctx.state === "running" && !document.body.classList.contains("play"));
  }
  function fade(v) {
    if (!ctx || !master) return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(v, ctx.currentTime, 0.6);
  }
  function apply() { if (ctx) fade(on && !document.body.classList.contains("play") ? 0.55 : 0); }
  function bootVisible() {
    var b = document.getElementById("boot");
    return !!(b && !b.hidden && !b.classList.contains("out"));
  }

  // One note into the FX bus with optional hall reverb.
  function voice(f, dur, o) {
    o = o || {};
    if (!live()) return;
    var t = ctx.currentTime + (o.at || 0);
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    if (o.detune) osc.detune.value = o.detune;
    var vol = o.vol == null ? 0.05 : o.vol, a = o.a == null ? 0.01 : o.a;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(fx);
    if (o.wet !== false) { var w = ctx.createGain(); w.gain.value = o.wet || 0.5; g.connect(w); w.connect(wet); }
    osc.start(t); osc.stop(t + dur + 0.06);
  }
  // Filtered noise sweep: water, wind and breath.
  function wash(dur, f0, f1, vol, q, at) {
    if (!live()) return;
    var t = ctx.currentTime + (at || 0);
    var len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource(); src.buffer = buf;
    var bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = q || 1.2;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(fx);
    var w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(wet);
    src.start(t); src.stop(t + dur + 0.05);
  }
  function bell(f, at, vol, dur) {
    voice(f, dur || 2.6, { at: at || 0, vol: vol || 0.04, a: 0.012 });
    voice(f * 2.01, (dur || 2.6) * 0.6, { at: at || 0, vol: (vol || 0.04) * 0.35, a: 0.008, wet: 0.35 });
  }

  // Fluid boot sound: deep riser, water sweep, bubbles, then a rising holy chord.
  function bootSound() {
    if (!live()) return;
    voice(43, 3.4, { type: "sine", vol: 0.2, a: 0.5, to: 86.4, wet: 0.3 });
    voice(86.4, 3.2, { type: "triangle", vol: 0.055, a: 1.2, detune: 4, wet: 0.3 });
    wash(2.4, 180, 2600, 0.085, 1.4);
    wash(2.6, 3800, 900, 0.032, 2.2);
    for (var i = 0; i < 8; i++) {
      var at = 0.15 + i * 0.22 + Math.random() * 0.05;
      voice(220 + Math.random() * 700, 0.16, { at: at, type: "sine", vol: 0.03 + Math.random() * 0.025, to: 520 + Math.random() * 900, wet: 0.25 });
    }
    // rising D major chord as the logo lands
    [[73.42, 0.09], [146.83, 0.07], [220, 0.055], [293.66, 0.05], [440, 0.045], [587.33, 0.038]].forEach(function (p, i) {
      voice(p[0], 4.2, { at: 1.25 + i * 0.09, type: i < 2 ? "triangle" : "sine", vol: p[1], a: 0.9, detune: i % 2 ? 5 : -5, wet: 0.6 });
    });
    bell(1174.66, 1.75, 0.05, 3.4);
    bell(1760, 1.95, 0.034, 3.2);
    bell(2349.32, 2.15, 0.02, 2.6);
  }

  // Main menu holy sound: full church chord, organ low end, choir breath and long bells.
  function holySound() {
    if (!live()) return;
    [[36.71, 0.12], [73.42, 0.15], [110, 0.11], [146.83, 0.1], [220, 0.075], [293.66, 0.065], [440, 0.055]].forEach(function (p, i) {
      voice(p[0], 7.5, { at: i * 0.07, type: i < 3 ? "triangle" : "sine", vol: p[1], a: 1.2, detune: i % 2 ? 6 : -6, wet: 0.65 });
    });
    voice(73.42, 3.4, { type: "sawtooth", vol: 0.02, a: 0.12, wet: 0.4 });
    wash(2.8, 500, 2400, 0.045, 0.9);
    wash(3.2, 2000, 700, 0.028, 1.1);
    bell(880, 0.35, 0.055, 4.5);
    bell(1174.66, 0.85, 0.045, 4.2);
    bell(1760, 1.35, 0.03, 3.8);
  }

  function tone(f, dur, type, vol, to, wetAmt) {
    if (!live()) return;
    var t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.05, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(fx);
    if (wetAmt) { var w = ctx.createGain(); w.gain.value = wetAmt; g.connect(w); w.connect(wet); }
    o.start(t); o.stop(t + dur + 0.03);
  }

  function begin() {
    if (!ctx || !on) return;
    apply();
    if (unlocked) return;
    unlocked = true;
    if (pendingBoot && bootVisible()) {
      pendingBoot = false; bootDone = true; holyDone = true;
      bootSound();
    } else if (!bootDone && !holyDone) {
      holyDone = true;
      holySound();
    }
  }
  function unlock() {
    if (!ctx) { try { build(); } catch (e) { return; } }
    if (ctx.state === "running") { begin(); return; }
    if (ctx.resume) ctx.resume().then(begin).catch(function () {});
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { addEventListener(ev, unlock, { passive: true }); });

  // Leaving a game lands back on the menu: play the holy chord again.
  var wasPlay = document.body.classList.contains("play"), suspT = 0;
  new MutationObserver(function () {
    apply();
    var p = document.body.classList.contains("play");
    if (p) {
      // Freeze menu audio while a game runs, so the game gets more CPU.
      clearTimeout(suspT);
      suspT = setTimeout(function () { if (ctx && ctx.state === "running" && document.body.classList.contains("play")) ctx.suspend().catch(function () {}); }, 900);
    } else {
      clearTimeout(suspT);
      if (ctx && ctx.state === "suspended" && on) {
        ctx.resume().then(function () { apply(); if (wasPlay && on) holySound(); }).catch(function () {});
      } else if (wasPlay && ctx && ctx.state === "running" && on) holySound();
    }
    wasPlay = p;
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  // Welcome screen opening again (for example after sign out) also gets the chord.
  var wov0 = document.getElementById("wov");
  if (wov0) {
    var wasWov = wov0.classList.contains("open");
    new MutationObserver(function () {
      var o = wov0.classList.contains("open");
      if (o && !wasWov && ctx && ctx.state === "running" && on && !bootVisible()) holySound();
      wasWov = o;
    }).observe(wov0, { attributes: true, attributeFilter: ["class", "hidden"] });
  }
  document.addEventListener("visibilitychange", function () { if (ctx) document.hidden ? fade(0) : apply(); });

  // Soft effect on any normal button or link press (the 3D pad has its own sounds).
  document.addEventListener("pointerdown", function (e) {
    if (!live()) return;
    var t = e.target && e.target.closest ? e.target.closest("button,a[href],.tab") : null;
    if (!t || t.id === "sndb" || t.closest("#pad3d") || t.closest("#cropOv")) return;
    if (t.classList.contains("pri")) tone(660, 0.08, "sine", 0.03, 990, 0.22);
    else tone(760, 0.05, "sine", 0.022, 1040, 0.12);
  }, true);

  window.playluSfx = {
    tick: function () { tone(880, 0.07, "sine", 0.03, 1320); },
    sel: function () { tone(660, 0.09, "sine", 0.04, 990, 0.25); setTimeout(function () { tone(990, 0.2, "sine", 0.035, 1480, 0.3); }, 70); },
    ok: function () { tone(659.25, 0.12, "sine", 0.045, 987.77, 0.3); setTimeout(function () { tone(987.77, 0.3, "sine", 0.04, 1318.51, 0.35); }, 90); },
    back: function () { tone(520, 0.1, "sine", 0.035, 330, 0.2); },
    err: function () { tone(210, 0.16, "triangle", 0.05, 150); },
    open: function () { tone(420, 0.14, "sine", 0.035, 840, 0.3); },
    boot: function () {
      if (bootDone) return;
      pendingBoot = true;
      if (!ctx) { try { build(); } catch (e) { return; } }
      if (ctx.state === "running") {
        apply();
        if (!unlocked) unlocked = true;
        pendingBoot = false; bootDone = true; holyDone = true;
        bootSound();
      } else if (ctx.resume) {
        ctx.resume().then(begin).catch(function () {});
      }
    },
    holy: function () {
      if (ctx && ctx.state === "running" && on) {
        bootDone = true; holyDone = true;
        holySound();
      }
    },
    toggle: function () {
      on = !on; unlock(); apply();
      var b = document.getElementById("sndb");
      if (b) b.textContent = on ? "Sound on" : "Sound off";
      return on;
    },
    isOn: function () { return on; }
  };
  var sb = document.getElementById("sndb");
  if (sb) sb.addEventListener("click", function () { window.playluSfx.toggle(); });
  // Try to start the boot sound without a click. Some browsers wait for a gesture.
  setTimeout(function () { window.playluSfx && window.playluSfx.boot(); }, 320);
})();

// Boot splash: shows the Playlu logo with a fluid reveal when the homepage opens.
(function () {
  var boot = document.getElementById("boot");
  if (!boot) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var t0 = Date.now(), hold = reduce ? 400 : 950, outT = 0;
  function finish() {
    if (boot.classList.contains("out")) return;
    boot.classList.add("out");
    outT = setTimeout(function () { boot.hidden = true; }, 340);
  }
  setTimeout(finish, hold);
  function skip() { if (Date.now() - t0 > 500) finish(); }
  addEventListener("pointerdown", skip, { passive: true });
  addEventListener("keydown", skip, { passive: true });
})();
