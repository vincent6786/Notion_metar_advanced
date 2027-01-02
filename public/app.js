        // ================================================================
        // 17. RUNWAY SETUP & WIND ROSE
        // ================================================================
        // Magnetic variation helper: known=false when station data lacks it (TRUE wind is then used as-is)
        function getMagVar() {
            const v = (typeof stationData !== 'undefined' && stationData) ? stationData.magnetic_variation : null;
            const known = v !== null && v !== undefined && v !== '' && isFinite(Number(v));
            return { value: known ? Number(v) : 0, known };
        }

        function setupRunwaySelect() {
            const sel = document.getElementById('rwySelect');
            sel.innerHTML = '';
            const mv      = getMagVar().value;
            const isVrb   = (typeof currentWind.dir !== 'number');     // VRB or not reported: no direction to pick a runway with
            const safeDir = isVrb ? 0 : currentWind.dir;
            const windMag = safeDir - mv;
            let bestRwy = null, maxHW = -999;
        
            (stationData.runways || []).forEach(r => {
                sel.add(new Option(`RWY ${r.ident1}`, r.ident1));
                sel.add(new Option(`RWY ${r.ident2}`, r.ident2));
                if (isVrb && currentWind.spd > 0) return; // VRB: no bogus "best" runway
                const h1  = runwayHeadingFor(r.ident1).magnetic;
                const hw1 = Math.cos((windMag - h1) * (Math.PI / 180)) * currentWind.spd;
                if (hw1 > maxHW) { maxHW = hw1; bestRwy = r.ident1; }
                const h2  = runwayHeadingFor(r.ident2).magnetic;
                const hw2 = Math.cos((windMag - h2) * (Math.PI / 180)) * currentWind.spd;
                if (hw2 > maxHW) { maxHW = hw2; bestRwy = r.ident2; }
            });
        
            // Check for saved preferred runway for this airport
            const icao    = document.getElementById('icao').value.toUpperCase();
            const rawPref = localStorage.getItem(`efb_pref_rwy_${icao}`);
            let savedPref = null;
            try { savedPref = rawPref ? JSON.parse(rawPref) : null; } catch(e) {}
        
            if (savedPref && sel.querySelector(`option[value="${savedPref}"]`)) {
                sel.value = savedPref;
            } else if (bestRwy) {
                sel.value = bestRwy;
            } else if (stationData.runways?.length > 0) {
                sel.value = stationData.runways[0].ident1;
            }
        
            _roseSel.h = 0;
            drawWindRose();
            renderRunwaysComplex();
            // Sync rwySelect2 (Weather tab) to match rwySelect
            const sel2 = document.getElementById('rwySelect2');
            if (sel2) {
                sel2.innerHTML = sel.innerHTML;
                sel2.value     = sel.value;
            }
        }

        function syncRwySelect(changedId) {
            const otherId = changedId === 'rwySelect' ? 'rwySelect2' : 'rwySelect';
            const changed = document.getElementById(changedId);
            const other   = document.getElementById(otherId);
            if (changed && other && other.querySelector(`option[value="${changed.value}"]`)) {
                other.value = changed.value;
            }
        }
    

        // Wind rose v2 — a sharp, detailed compass card with the runway and the wind split into its components.
        // WindRose2.draw(canvas, o) where o = {
        //   size (CSS px), dir (deg TRUE, or 'VRB' / null), spd, gust (kt), varFrom, varTo (deg TRUE, from a dddVddd group),
        //   magVar (deg, east +), rwyHdg (selected runway, deg MAGNETIC), rwyIdent, oppIdent, maxXW (kt, personal limit),
        //   arcs (boolean, default false: draw the red crosswind-limit warning arcs on the bezel),
        //   none (true = wind not reported), pal: {bg, card, text, sub, border, accent, danger, warn, success, north},
        //   skin (optional, a theme with a compass of its own): {pal (+ font), ring (inner edge of its bezel, part of the radius), rwyW, face(), gem(), needle(), seen(),
        //     off (deg, while its needle still swings; everything else is in place at once)}. The skin only draws: what is shown, and where, is decided here. }
        // The card is magnetic (like the runway numbers): wind and the variable sector are turned by magVar.
        (function () {
            const D2R = Math.PI / 180;
            const norm = a => ((a % 360) + 360) % 360;
            const pt = (cx, cy, r, b) => [cx + r * Math.sin(b * D2R), cy - r * Math.cos(b * D2R)];

            function hexA(c, a) {   // '#rrggbb' + alpha → rgba()
                const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
                if (!m) return c;
                const n = parseInt(m[1], 16);
                return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
            }
            function mix(c1, c2, t) {
                const p = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim()); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
                const a = p(c1), b = p(c2);
                return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
            }
            function arrowHead(ctx, x1, y1, x2, y2, len, wid, color) {
                const ang = Math.atan2(y2 - y1, x2 - x1);
                ctx.beginPath();
                ctx.moveTo(x2, y2);
                ctx.lineTo(x2 - len * Math.cos(ang) + wid * Math.sin(ang), y2 - len * Math.sin(ang) - wid * Math.cos(ang));
                ctx.lineTo(x2 - len * Math.cos(ang) - wid * Math.sin(ang), y2 - len * Math.sin(ang) + wid * Math.cos(ang));
                ctx.closePath(); ctx.fillStyle = color; ctx.fill();
            }
            function pill(ctx, x, y, text, color, pal, fs) {
                ctx.font = `700 ${fs}px ${pal.font || '-apple-system,"SF Pro Text",system-ui,sans-serif'}`;
                const w = ctx.measureText(text).width + fs * 0.9, h = fs * 1.45;
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); else ctx.rect(x - w / 2, y - h / 2, w, h);
                ctx.fillStyle = hexA(pal.bg, 0.82); ctx.fill();
                ctx.lineWidth = 1; ctx.strokeStyle = hexA(color, 0.55); ctx.stroke();
                ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(text, x, y + 0.5);
            }
            // arc along compass bearings b1 → b2 (clockwise) at radius r
            function bearingArc(ctx, cx, cy, r, b1, b2) {
                ctx.arc(cx, cy, r, (b1 - 90) * D2R, (b2 - 90) * D2R, false);
            }

            function draw(canvas, o) {
                const sk = o.skin || null, pal = (sk && sk.pal) || o.pal, S = o.size || 160;
                if (sk && sk.seen) sk.seen(canvas, o);
                const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
                if (canvas.width !== Math.round(S * dpr)) { canvas.width = Math.round(S * dpr); canvas.height = Math.round(S * dpr); }
                canvas.style.width = S + 'px'; canvas.style.height = S + 'px';
                const ctx = canvas.getContext('2d');
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, S, S);
                const k = S / 160;                       // everything below is tuned at 160 px and scales with it
                const cx = S / 2, cy = S / 2;
                const R = S / 2 - 1.5 * k;               // bezel outer edge
                const Ri = sk ? R * sk.ring : R - 15 * k;   // bezel inner edge (ticks live in the bezel)
                const Rl = R - 21.5 * k;                 // label radius
                const Rd = sk ? Ri - 2 * k : R - 29 * k;   // inner disc
                const mv = Number(o.magVar) || 0;
                const numericDir = typeof o.dir === 'number' && isFinite(o.dir);
                const wm = numericDir ? norm(o.dir - mv) : null;
                const spd = Math.max(0, Number(o.spd) || 0), gust = Math.max(0, Number(o.gust) || 0);
                const peak = Math.max(spd, gust);
                const hasRwy = typeof o.rwyHdg === 'number' && isFinite(o.rwyHdg);
                // 5.49.0: other winds to show as dashed arrows (TEMPO / PROB groups in the large view), at most two
                const alts = (Array.isArray(o.alt) ? o.alt : []).filter(a => a && typeof a.dir === 'number' && isFinite(a.dir) && Math.max(Number(a.spd) || 0, Number(a.gust) || 0) > 0).slice(0, 2);
                const scaleKt = Math.max(peak, ...alts.map(a => Math.max(Number(a.spd) || 0, Number(a.gust) || 0)));
                const sans = pal.font || '-apple-system,"SF Pro Text",system-ui,sans-serif';
                const T = (base, min) => Math.max(min, base * k);   // text grows with the dial but never gets too small to read

                // ── bezel ── (a skin draws its whole face here: bezel, ticks, labels, inner disc)
                if (sk) sk.face(ctx, cx, cy, R, dpr);
                else {
                    const bez = ctx.createRadialGradient(cx, cy - R * 0.4, R * 0.2, cx, cy, R);
                    bez.addColorStop(0, mix(pal.card, pal.text, 0.10));
                    bez.addColorStop(1, mix(pal.card, pal.bg, 0.25));
                    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fillStyle = bez; ctx.fill();
                    ctx.lineWidth = 1.2 * k; ctx.strokeStyle = hexA(pal.accent, 0.55); ctx.stroke();
                }

                // crosswind-limit warning arcs: wind from these bearings would exceed the limit at today's peak speed
                if (o.arcs === true && hasRwy && numericDir && peak > 0 && o.maxXW > 0 && o.maxXW < peak) {
                    ctx.save(); ctx.lineWidth = 3 * k; ctx.strokeStyle = hexA(pal.danger, 0.75); ctx.lineCap = 'butt';
                    let start = null;
                    for (let b = 0; b <= 360; b++) {
                        const over = b < 360 && Math.abs(Math.sin((b - o.rwyHdg) * D2R)) * peak > o.maxXW;
                        if (over && start === null) start = b;
                        if ((!over || b === 360) && start !== null) { ctx.beginPath(); bearingArc(ctx, cx, cy, R - 2.6 * k, start, b); ctx.stroke(); start = null; }
                    }
                    ctx.restore();
                }

                // ticks every 5°, longer every 10° and 30°
                ctx.lineCap = 'round';
                if (!sk) for (let b = 0; b < 360; b += (S < 150 ? 10 : 5)) {   // small dials: skip the 5° ticks
                    const big = b % 30 === 0, mid = b % 10 === 0;
                    const len = (big ? 7.5 : mid ? 5 : 2.8) * k;
                    const [x1, y1] = pt(cx, cy, Ri + 9.5 * k, b), [x2, y2] = pt(cx, cy, Ri + 9.5 * k - len, b);
                    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
                    ctx.lineWidth = (big ? 1.6 : mid ? 1.1 : 0.8) * k;
                    ctx.strokeStyle = big ? hexA(pal.text, 0.9) : hexA(pal.text, mid ? 0.55 : 0.32);
                    ctx.stroke();
                }
                if (!sk) { ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, 2 * Math.PI); ctx.lineWidth = 1 * k; ctx.strokeStyle = hexA(pal.border, 0.9); ctx.stroke(); }

                // variable sector (dddVddd) as a band just inside the bezel
                if (typeof o.varFrom === 'number' && typeof o.varTo === 'number') {
                    const f = norm(o.varFrom - mv), t = norm(o.varTo - mv);
                    ctx.save(); ctx.beginPath(); bearingArc(ctx, cx, cy, Ri - 2.5 * k, f, t <= f ? t + 360 : t);
                    ctx.lineWidth = 5 * k; ctx.strokeStyle = hexA(pal.accent, 0.38); ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
                }

                // labels: cardinals + 3, 6, 12 … (tens of degrees, like a compass card)
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                if (!sk) for (let b = 0; b < 360; b += 30) {
                    const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[b];
                    const [x, y] = pt(cx, cy, Rl, b);
                    const fmin = S >= 130 ? 12 : 10;   // 12 px where the ring has room (5.68.0)
                    ctx.font = card ? `800 ${T(12, fmin)}px ${sans}` : `600 ${T(9.5, fmin)}px ${sans}`;
                    ctx.fillStyle = card === 'N' ? pal.north : card ? pal.text : hexA(pal.text, 0.78);
                    ctx.fillText(card || String(b / 10), x, y + 0.5 * k);
                }

                // inner disc
                if (!sk) {
                    const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rd);
                    disc.addColorStop(0, mix(pal.bg, pal.card, 0.55));
                    disc.addColorStop(1, pal.bg);
                    ctx.beginPath(); ctx.arc(cx, cy, Rd, 0, 2 * Math.PI); ctx.fillStyle = disc; ctx.fill();
                    ctx.lineWidth = 0.8 * k; ctx.strokeStyle = hexA(pal.border, 0.7); ctx.stroke();
                }

                // ── runway (selected end's threshold at the bottom of the rotated frame: you fly "up" the page) ──
                if (hasRwy) {
                    const L = Rd * 1.6, W = (sk ? sk.rwyW : 15) * k, fN = sk ? 9.5 : 7.5;
                    ctx.save(); ctx.translate(cx, cy); ctx.rotate(o.rwyHdg * D2R);
                    const asphalt = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
                    asphalt.addColorStop(0, mix(pal.bg, pal.text, 0.10)); asphalt.addColorStop(0.5, mix(pal.bg, pal.text, 0.16)); asphalt.addColorStop(1, mix(pal.bg, pal.text, 0.10));
                    ctx.fillStyle = asphalt; ctx.fillRect(-W / 2, -L / 2, W, L);
                    ctx.lineWidth = 0.8 * k; ctx.strokeStyle = hexA(pal.text, 0.45); ctx.strokeRect(-W / 2, -L / 2, W, L);
                    // threshold bars (piano keys) at both ends
                    ctx.fillStyle = hexA(pal.text, 0.85);
                    for (const end of [1, -1]) for (let i = 0; i < 4; i++) {
                        const bx = -W / 2 + W * (0.12 + i * 0.22) + (i > 1 ? W * 0.04 : 0);
                        ctx.fillRect(bx, end * (L / 2 - 6 * k) - (end > 0 ? 0 : 4 * k), 1.6 * k, 4 * k);
                    }
                    // centreline
                    ctx.fillStyle = hexA(pal.text, 0.7);
                    const dz = L / 2 - 20 * k;
                    for (let y = -dz; y < dz; y += 8 * k) ctx.fillRect(-0.6 * k, y, 1.2 * k, 4.5 * k);
                    // runway numbers, each upright for a pilot landing on it
                    const num = (txt, y, rot, col, wt) => { if (!txt) return; ctx.save(); ctx.translate(0, y); ctx.rotate(rot); ctx.font = `${wt} ${T(fN, fN)}px ${sans}`; ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 0, 0); ctx.restore(); };
                    num(o.rwyIdent, L / 2 - 14 * k, 0, pal.text, 800);
                    num(o.oppIdent, -(L / 2 - 14 * k), Math.PI, hexA(pal.text, 0.55), 700);
                    // approach chevrons below the selected threshold
                    ctx.strokeStyle = pal.accent; ctx.lineWidth = 1.4 * k; ctx.lineJoin = 'round';
                    for (let i = 0; i < 2; i++) { const y0 = L / 2 + (3.5 + i * 4.2) * k; ctx.beginPath(); ctx.moveTo(-3.5 * k, y0 + 3 * k); ctx.lineTo(0, y0); ctx.lineTo(3.5 * k, y0 + 3 * k); ctx.stroke(); }
                    ctx.restore();
                }

                // ── other winds (TEMPO / PROB): dashed arrow + outlined bezel marker, under the main arrow; no text on the
                //    rose (it had no free spot on crossing runways): the note below starts with the same dashed line ──
                const Lfull = Rd * 0.86, altDrawn = [];
                if (!o.none) for (const a of alts) {
                    const am = norm(a.dir - mv), ap = Math.max(Number(a.spd) || 0, Number(a.gust) || 0);
                    const over = hasRwy && o.maxXW > 0 && Math.abs(Math.sin((am - o.rwyHdg) * D2R)) * ap > o.maxXW;
                    const col = over ? pal.danger : pal.warn;
                    const La = Math.max(Lfull * 0.35, Lfull * ap / scaleKt);
                    const vx = Math.sin((am + 180) * D2R), vy = -Math.cos((am + 180) * D2R);
                    const tx = cx - vx * La, ty = cy - vy * La;
                    ctx.save();
                    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx - vx * 8 * k, cy - vy * 8 * k);
                    ctx.setLineDash([4 * k, 3 * k]); ctx.lineWidth = 2 * k; ctx.lineCap = 'round'; ctx.strokeStyle = hexA(col, 0.9); ctx.stroke(); ctx.setLineDash([]);
                    arrowHead(ctx, tx, ty, cx - vx * 1 * k, cy - vy * 1 * k, 8 * k, 4 * k, hexA(col, 0.9));
                    if (sk) sk.gem(ctx, cx, cy, R, am, col);   // an empty setting in the colour of the arrow
                    else {
                        const [ix, iy] = pt(cx, cy, Ri - 1 * k, am), [ox1, oy1] = pt(cx, cy, R + 1 * k, am - 4.5), [ox2, oy2] = pt(cx, cy, R + 1 * k, am + 4.5);
                        ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ox1, oy1); ctx.lineTo(ox2, oy2); ctx.closePath();
                        ctx.fillStyle = hexA(pal.bg, 0.7); ctx.fill(); ctx.lineWidth = 1.4 * k; ctx.strokeStyle = col; ctx.stroke();
                    }
                    ctx.restore();
                    altDrawn.push({ tx, ty, col, label: String(a.label || 'TEMPO') });
                }
                canvas.dataset.alts = altDrawn.map(a => a.label + ':' + (a.col === pal.danger ? 'over' : 'ok')).join(',');   // what was drawn (tests)

                // ── wind ──
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                if (o.none) {
                    pill(ctx, cx, cy, 'NO WIND DATA', pal.warn, pal, T(8.5, 8.5));
                    return;
                }
                if (spd === 0 && !gust) {
                    ctx.beginPath(); ctx.arc(cx, cy, 15 * k, 0, 2 * Math.PI); ctx.fillStyle = hexA(pal.bg, 0.85); ctx.fill();
                    ctx.lineWidth = 1.4 * k; ctx.strokeStyle = pal.success; ctx.stroke();
                    ctx.font = `800 ${T(9, 9)}px ${sans}`; ctx.fillStyle = pal.success; ctx.fillText('CALM', cx, cy + 0.5 * k);
                    return;
                }
                if (!numericDir) {   // VRB: no direction, so no components
                    ctx.beginPath(); ctx.arc(cx, cy, Rd * 0.55, 0, 2 * Math.PI);
                    ctx.setLineDash([3 * k, 3 * k]); ctx.lineWidth = 1.3 * k; ctx.strokeStyle = pal.warn; ctx.stroke(); ctx.setLineDash([]);
                    ctx.beginPath(); ctx.arc(cx, cy, 17 * k, 0, 2 * Math.PI); ctx.fillStyle = hexA(pal.bg, 0.85); ctx.fill();
                    ctx.font = `800 ${T(10, 10)}px ${sans}`; ctx.fillStyle = pal.warn; ctx.fillText(o.dir === 'VRB' ? 'VRB' : 'N/A', cx, cy - 4 * k);
                    ctx.font = `700 ${T(8, 8)}px ${sans}`; ctx.fillText(`${spd}${gust ? 'G' + gust : ''} kt`, cx, cy + 6 * k);
                    return;
                }

                // source marker on the bezel, pointing in
                if (sk) sk.gem(ctx, cx, cy, R, wm);
                else {
                    const [ix, iy] = pt(cx, cy, Ri - 1 * k, wm);
                    const [ox1, oy1] = pt(cx, cy, R + 1 * k, wm - 4.5), [ox2, oy2] = pt(cx, cy, R + 1 * k, wm + 4.5);
                    ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ox1, oy1); ctx.lineTo(ox2, oy2); ctx.closePath();
                    ctx.fillStyle = pal.accent; ctx.fill();
                    ctx.lineWidth = 0.8 * k; ctx.strokeStyle = hexA(pal.bg, 0.6); ctx.stroke();
                }

                const Lmax = alts.length ? Lfull * Math.max(0.35, peak / scaleKt) : Lfull;   // shared scale when other winds are drawn
                const Ls = gust > spd ? Lmax * spd / peak : Lmax * 0.92;
                const ux = Math.sin((wm + 180) * D2R), uy = -Math.cos((wm + 180) * D2R);   // downwind unit vector
                const ax = cx - ux * Ls, ay = cy - uy * Ls;                                  // tail (upwind)
                // gust: a soft extension of the shaft upwind
                if (gust > spd) {
                    const gx = cx - ux * Lmax, gy = cy - uy * Lmax;
                    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(ax, ay);
                    ctx.lineWidth = 6 * k; ctx.lineCap = 'round'; ctx.strokeStyle = hexA(pal.accent, 0.22); ctx.stroke();
                    ctx.lineWidth = 1.2 * k; ctx.setLineDash([2 * k, 2.5 * k]); ctx.strokeStyle = hexA(pal.accent, 0.8); ctx.stroke(); ctx.setLineDash([]);
                }
                // components: tail → B is crosswind, B → centre is head/tail wind (a right triangle under the wind arrow)
                let hwKt = null, xwKt = null;
                if (hasRwy) {
                    const hx = Math.sin(o.rwyHdg * D2R), hy = -Math.cos(o.rwyHdg * D2R);
                    const a = ux * Ls * hx + uy * Ls * hy;           // along-runway part of the wind vector (px)
                    const bxp = cx - hx * a, byp = cy - hy * a;
                    const diff = (wm - o.rwyHdg) * D2R;
                    hwKt = Math.round(Math.cos(diff) * spd); xwKt = Math.round(Math.sin(diff) * spd);
                    const xwPeak = Math.abs(Math.sin(diff)) * peak;
                    const xwCol = o.maxXW > 0 && xwPeak > o.maxXW ? pal.danger : pal.warn;
                    const hwCol = hwKt < 0 ? pal.danger : pal.success;
                    ctx.lineCap = 'round';
                    if (Math.hypot(bxp - ax, byp - ay) > 3 * k) {
                        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bxp, byp); ctx.lineWidth = 2.2 * k; ctx.strokeStyle = xwCol; ctx.stroke();
                        arrowHead(ctx, ax, ay, bxp, byp, 6 * k, 3 * k, xwCol);
                    }
                    if (Math.hypot(cx - bxp, cy - byp) > 3 * k) {
                        ctx.beginPath(); ctx.moveTo(bxp, byp); ctx.lineTo(cx, cy); ctx.lineWidth = 2.2 * k; ctx.strokeStyle = hwCol; ctx.stroke();
                        arrowHead(ctx, bxp, byp, cx, cy, 6 * k, 3 * k, hwCol);
                    }
                    // right-angle mark at B
                    if (Math.abs(xwKt) && Math.abs(hwKt)) {
                        const s = 4 * k;
                        const ex = (ax - bxp) / (Math.hypot(ax - bxp, ay - byp) || 1), ey = (ay - byp) / (Math.hypot(ax - bxp, ay - byp) || 1);
                        const fx = (cx - bxp) / (Math.hypot(cx - bxp, cy - byp) || 1), fy = (cy - byp) / (Math.hypot(cx - bxp, cy - byp) || 1);
                        ctx.beginPath(); ctx.moveTo(bxp + ex * s, byp + ey * s); ctx.lineTo(bxp + ex * s + fx * s, byp + ey * s + fy * s); ctx.lineTo(bxp + fx * s, byp + fy * s);
                        ctx.lineWidth = 0.9 * k; ctx.strokeStyle = hexA(pal.text, 0.5); ctx.stroke();
                    }
                    o._labels = { xw: [ (ax + bxp) / 2, (ay + byp) / 2, xwCol ], hw: [ (bxp + cx) / 2, (byp + cy) / 2, hwCol ], bx: bxp, by: byp };
                }
                // the wind arrow itself, on top
                if (sk) sk.needle(ctx, cx, cy, wm + (sk.off || 0), Ls, k);
                else {
                    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx - ux * 7 * k, cy - uy * 7 * k);
                    ctx.lineWidth = 3 * k; ctx.lineCap = 'round'; ctx.strokeStyle = pal.accent; ctx.stroke();
                    arrowHead(ctx, ax, ay, cx, cy, 9 * k, 4.6 * k, pal.accent);
                    ctx.beginPath(); ctx.arc(ax, ay, 2.4 * k, 0, 2 * Math.PI); ctx.fillStyle = pal.accent; ctx.fill();
                }

                // number pills: crosswind / head-tail wind. Each label tries spots around its leg and takes the nearest
                // one that touches nothing drawn (runway, wind arrow, legs, gust tail, the other label) and stays on the
                // inner disc (5.45.3: in light wind the fixed offsets put labels on the runway or the arrow tail)
                if (o._labels) {
                    const L = o._labels, fsP = T(8, 8.5);
                    ctx.font = `700 ${fsP}px ${sans}`;
                    const box = text => [ctx.measureText(text).width + fsP * 0.9, fsP * 1.45];
                    const hx = Math.sin(o.rwyHdg * D2R), hy = -Math.cos(o.rwyHdg * D2R), RL = Rd * 0.8, RW = (sk ? sk.rwyW / 2 : 7.5) * k, far = sk ? -1 : 0;   // a skin's needle reaches as far beyond the centre
                    // obstacles as thick segments [x1, y1, x2, y2, half-width]
                    const segs = [ [cx - hx * RL, cy - hy * RL, cx + hx * RL, cy + hy * RL, RW + 1 * k],   // runway
                                   [ax, ay, cx + far * (ax - cx), cy + far * (ay - cy), (sk ? 4 : 2.5) * k], [ax, ay, L.bx, L.by, 2 * k], [L.bx, L.by, cx, cy, 2 * k],
                                   [ax, ay, ax, ay, 3.5 * k] ];                                            // tail dot
                    if (gust > spd) segs.push([cx - ux * Lmax, cy - uy * Lmax, ax, ay, 3.5 * k]);
                    altDrawn.forEach(a => segs.push([a.tx, a.ty, cx, cy, 2.5 * k]));
                    const placed = [];
                    // distance from point (px, py) to an axis-aligned box centred (x, y), half-size (hw2, hh2)
                    const dBox = (px, py, x, y, hw2, hh2) => Math.hypot(Math.max(0, Math.abs(px - x) - hw2), Math.max(0, Math.abs(py - y) - hh2));
                    const cost = (x, y, w, h) => {
                        const hw2 = w / 2, hh2 = h / 2; let c = 0;
                        for (const [x1, y1, x2, y2, r] of segs) {
                            const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (1.5 * k)));
                            for (let i = 0; i <= n; i++) { const t = i / n; if (dBox(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, x, y, hw2, hh2) < r + 1 * k) c++; }
                        }
                        for (const [bx2, by2, bw, bh] of placed) if (Math.abs(x - bx2) < (w + bw) / 2 + 2 * k && Math.abs(y - by2) < (h + bh) / 2 + 2 * k) c += 50;
                        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (Math.hypot(x + sx * hw2 - cx, y + sy * hh2 - cy) > Rd - 1 * k) c += 20;
                        return c;
                    };
                    const put = (text, col, axp, ayp) => {
                        const [w, h] = box(text);
                        let best = null;
                        for (const r of [0, 6, 10, 14, 18, 23, 28, 34]) for (let i = 0; i < (r ? 16 : 1); i++) {
                            const a = i * Math.PI / 8, x = axp + Math.cos(a) * r * k, y = ayp + Math.sin(a) * r * k;
                            const sc = cost(x, y, w, h) * 1000 + r;
                            if (!best || sc < best[0]) best = [sc, x, y];
                        }
                        placed.push([best[1], best[2], w, h]);
                        pill(ctx, best[1], best[2], text, col, pal, fsP);
                    };
                    if (Math.abs(xwKt)) put(`${Math.abs(xwKt)}${xwKt >= 0 ? 'R' : 'L'}`, L.xw[2], L.xw[0], L.xw[1]);
                    if (Math.abs(hwKt)) put(`${Math.abs(hwKt)}${hwKt >= 0 ? 'H' : 'T'}`, L.hw[2], L.hw[0], L.hw[1]);
                    delete o._labels;
                }
            }
            window.WindRose2 = { draw };
        })();

        // ── Wind rose v2 helpers (5.45.0) ──
        // ── Forecast time in the large wind rose view (5.48.0) ──
        // _roseSel.h: 0 = METAR "now"; n = n hours after the current hour, wind from the TAF (tafWindAt in core.js).
        // Only the large view (tap the rose) offers the hours; the roses on the page always show the METAR.
        let _roseSel = { h: 0 };
        const ROSE_CHIPS = [0, 1, 2, 3, 6];
        function _roseBaseMs() { return Math.round(Date.now() / 3600000) * 3600000; }
        function _roseSelMs() { return _roseBaseMs() + _roseSel.h * 3600000; }
        function _roseTafEnd() {
            try { const e = (tafDataCache || []).map(f => f && f.end_time && f.end_time.dt ? new Date(f.end_time.dt).getTime() : NaN).filter(isFinite); return e.length ? Math.max(...e) : 0; } catch (x) { return 0; }
        }
        function _roseHMax() { const e = _roseTafEnd(); return e ? Math.max(0, Math.min(24, Math.ceil((e - _roseBaseMs()) / 3600000) - 1)) : 0; }
        // Forecast info for the selected time, or null (= show the METAR)
        function _roseFc() {
            if (!(_roseSel.h > 0) || typeof tafWindAt !== 'function' || !tafDataCache) return null;
            const ms = _roseSelMs(), r = tafWindAt(tafDataCache, tafUnitsCache, ms);
            return r ? { ms, base: r.base, temps: r.temps } : null;
        }
        // The wind a rose shows: the METAR (currentWind), or with useFc (large view) the TAF prevailing wind at the selected hour
        function roseWind(useFc) {
            const fc = useFc ? _roseFc() : null;
            if (!fc) return currentWind;
            const b = fc.base;
            if (!b) return { dir: null, spd: 0, gust: 0, none: true, fc };
            const spd = b.spd || 0, gust = (b.gust || 0) > spd ? b.gust : 0;
            return { dir: typeof b.dir === 'number' ? b.dir : (spd > 0 ? 'VRB' : null), spd, gust, none: false, fc };
        }
        function _roseComp(ident, dir, spd) {
            const h = runwayHeadingFor(ident).magnetic, d = (dir - getMagVar().value - h) * Math.PI / 180;
            return { hw: Math.cos(d) * spd, xw: Math.sin(d) * spd };
        }
        function _roseTempLabel(t) { return t.prob ? 'PROB' + t.prob + (/^PROB/.test(t.type) ? '' : ' ' + t.type) : t.type; }
        function _roseRange(s, e) { return fmtHH(s) + '–' + fmtHH(e) + tzSuffix(); }
        function _rose3(d) { return String(Math.round(d) % 360 || 360).padStart(3, '0'); }
        // Note lines for the selected forecast hour: TEMPO/PROB worst gust, better runway. [{cls, text}]
        function _roseNotes(ident, W) {
            const out = [], fc = W.fc;
            if (!fc) return out;
            const lim = (typeof activeMinsProfile !== 'undefined' && activeMinsProfile && activeMinsProfile.maxXW > 0) ? activeMinsProfile.maxXW : 0;
            fc.temps.forEach(t => {
                const w = t.wind; if (!w) return;
                const peak = Math.max(w.spd || 0, w.gust || 0), lbl = _roseTempLabel(t);
                const ws = (typeof w.dir === 'number' ? _rose3(w.dir) : 'VRB') + '/' + w.spd + ((w.gust || 0) > w.spd ? 'G' + w.gust : '');
                let tail = '', bad = false;
                if (ident && typeof w.dir === 'number' && peak > 0) { const xw = Math.round(Math.abs(_roseComp(ident, w.dir, peak).xw)); tail = ' → crosswind in gusts ' + xw + ' kt'; bad = lim > 0 && xw > lim; }
                out.push({ cls: bad ? 'bad' : '', text: lbl + ' ' + _roseRange(t.s, t.e) + ': ' + ws + tail, dash: typeof w.dir === 'number' && peak > 0 ? (bad ? 'over' : 'ok') : '' });
            });
            if (ident && typeof W.dir === 'number' && W.spd >= 3) {
                const sel = _roseComp(ident, W.dir, W.spd).hw;
                let best = null;
                ((typeof stationData !== 'undefined' && stationData && stationData.runways) || []).forEach(r => [r.ident1, r.ident2].forEach(id => {
                    const hw = _roseComp(id, W.dir, W.spd).hw; if (!best || hw > best.hw + 0.01) best = { id, hw };
                }));
                if (best && best.id !== ident && best.hw - sel >= 2) out.push({ cls: 'hint', text: 'Better runway then: RWY ' + best.id + ' (' + Math.round(best.hw) + ' kt headwind; RWY ' + ident + ' has ' + Math.abs(Math.round(sel)) + ' kt ' + (sel < 0 ? 'tailwind' : 'headwind') + ')' });
            }
            return out;
        }
        function roseTimeSet(h) { _roseSel.h = Math.max(0, Math.min(h | 0, _roseHMax())); renderWindRoseModal(); }
        function _roseTimeLabel(W) {
            if (!W.fc) {
                let t = ''; try { const m = lastMetarObj && lastMetarObj.time && lastMetarObj.time.dt; if (m) t = ' ' + fmtHM(new Date(m).getTime()); } catch (e) {}
                return 'Now (METAR' + t + ')';
            }
            const ms = W.fc.ms, hh = String(new Date(ms).getUTCHours()).padStart(2, '0');
            return 'Forecast ' + fmtHM(ms) + (tzSuffix() === 'Z' ? '' : ' · ' + hh + 'Z') + ' (TAF)';
        }
        // Hour chips + slider in the large view (#wrmTime)
        function roseTimeRender() {
            const tb = document.getElementById('wrmTime');
            if (!tb) return;
            const hMax = _roseHMax(), have = !!tafDataCache && hMax > 0;
            if (!tb.firstChild) {
                tb.innerHTML = '<div class="rt-chips">' + ROSE_CHIPS.map(h => '<button type="button" class="rt-chip" data-h="' + h + '">' + (h ? '+' + h + 'h' : 'Now') + '</button>').join('') + '</div>'
                    + '<div class="rt-slider"><input type="range" min="0" max="24" step="1" value="0" aria-label="Forecast hours ahead"><span></span></div>';
                tb.addEventListener('click', e => { const b = e.target.closest('.rt-chip'); if (b && !b.disabled) roseTimeSet(+b.dataset.h); });
                tb.querySelector('input').addEventListener('input', e => roseTimeSet(+e.target.value));
            }
            tb.querySelectorAll('.rt-chip').forEach(b => { const h = +b.dataset.h; b.disabled = h > 0 && (!have || h > hMax); b.classList.toggle('on', h === _roseSel.h); });
            const sl = tb.querySelector('input'); sl.max = String(have ? hMax : 0); sl.disabled = !have; sl.value = String(Math.min(_roseSel.h, have ? hMax : 0));
            tb.querySelector('.rt-slider span').textContent = !have ? 'no TAF' : (_roseSel.h ? '+' + _roseSel.h + ' h' : 'Now');
        }
        function _roseIdentFor(canvasId) {
            if (canvasId === 'windRose2') return (document.getElementById('rwySelect2')?.value || document.getElementById('rwySelect')?.value || '');
            if (canvasId === 'windRoseBig') {
                const weatherTabActive = document.getElementById('tab-weather')?.classList.contains('active');
                return weatherTabActive ? (document.getElementById('rwySelect2')?.value || document.getElementById('rwySelect')?.value || '') : (document.getElementById('rwySelect')?.value || '');
            }
            return document.getElementById('rwySelect')?.value || '';
        }
        function _rosePalette() {
            const FB = { bg: '#000000', card: '#1c1c1e', text: '#ffffff', sub: '#8e8e93', border: '#38383a', accent: '#0a84ff', danger: '#ff453a', warn: '#ff9f0a', success: '#32d74b' };
            const cs = getComputedStyle(document.body);
            const g = (v, fb) => { const s = cs.getPropertyValue(v).trim(); return /^#[0-9a-f]{6}$/i.test(s) ? s : fb; };
            const pal = { bg: g('--bg', FB.bg), card: g('--card-bg', FB.card), text: g('--text', FB.text), sub: g('--sub-text', FB.sub), border: g('--border', FB.border), accent: g('--accent', FB.accent), danger: g('--danger', FB.danger), warn: g('--warn', FB.warn), success: g('--success', FB.success) };
            pal.north = pal.danger;
            return pal;
        }
        // Variable wind group (dddVddd, degrees TRUE) from the raw METAR text shown
        function _roseVarGroup(W) {
            W = W || currentWind;
            if (W.fc) return null;   // the variable-wind group belongs to the METAR only
            try {
                if (typeof W.dir !== 'number') return null;
                const raw = String((typeof lastMetarObj !== 'undefined' && lastMetarObj && lastMetarObj.raw) || '').split(' RMK')[0];
                const m = /\b(\d{3})V(\d{3})\b/.exec(raw);
                return m ? { from: +m[1], to: +m[2] } : null;
            } catch (e) { return null; }
        }
        function _roseOppIdent(ident) {
            const rws = (typeof stationData !== 'undefined' && stationData && stationData.runways) || [];
            for (const r of rws) { if (r.ident1 === ident) return r.ident2; if (r.ident2 === ident) return r.ident1; }
            return undefined;
        }
        function _roseCssSize(canvas) {
            let s = canvas.getBoundingClientRect().width;
            if (!(s > 0)) s = parseFloat(getComputedStyle(canvas).width);
            return (s > 0) ? s : 156;
        }
        // Draw the rose on a canvas (drawing only: no text fields, no checkMins). size: CSS px (omitted = follow the CSS size)
        function _drawRoseCanvas(canvas, ident, size) {
            const W = roseWind(!!canvas && canvas.id === 'windRoseBig');
            if (!canvas || !canvas.getContext || !window.WindRose2) return;
            const sized = size > 0;
            if (!sized) { canvas.style.width = ''; canvas.style.height = ''; }
            const S = sized ? size : _roseCssSize(canvas);
            const mv = getMagVar().value;
            const vg = _roseVarGroup(W);
            let rwyHdg;
            try { if (ident) { const h = runwayHeadingFor(ident).magnetic; if (typeof h === 'number' && isFinite(h)) rwyHdg = h; } } catch (e) {}
            const mx = (typeof activeMinsProfile !== 'undefined' && activeMinsProfile && activeMinsProfile.maxXW > 0) ? activeMinsProfile.maxXW : undefined;
            WindRose2.draw(canvas, {
                size: S,
                dir: (typeof W.dir === 'number') ? W.dir : (W.dir === 'VRB' ? 'VRB' : null),
                spd: W.spd, gust: W.gust, none: W.none,
                varFrom: vg ? vg.from : undefined, varTo: vg ? vg.to : undefined,
                magVar: mv, rwyHdg: rwyHdg, rwyIdent: ident || undefined, oppIdent: ident ? _roseOppIdent(ident) : undefined,
                maxXW: mx, arcs: _roseArcsOn(), pal: _rosePalette(),
                skin: window.SPELL && SPELL.compass ? SPELL.compass(canvas, S) || undefined : undefined,
                alt: W.fc ? W.fc.temps.filter(t => t.wind && typeof t.wind.dir === 'number').map(t => ({ dir: t.wind.dir, spd: t.wind.spd, gust: t.wind.gust, label: _roseTempLabel(t) })) : undefined
            });
            if (!sized) { canvas.style.width = ''; canvas.style.height = ''; }   // the stylesheet owns the on-screen size
        }
        function redrawWindRoses() {
            if (document.getElementById('rwySelect')?.value) {
                _drawRoseCanvas(document.getElementById('windRose'), _roseIdentFor('windRose'));
                _drawRoseCanvas(document.getElementById('windRose2'), _roseIdentFor('windRose2'));
            }
            if (document.getElementById('windRoseModal')?.classList.contains('active')) renderWindRoseModal();
        }

        function drawWindRose(forceCanvasId) {
            const W = currentWind;
            const weatherTabActive = document.getElementById('tab-weather')?.classList.contains('active');
            const canvasId = forceCanvasId || (weatherTabActive ? 'windRose2' : 'windRose');
            const canvas   = document.getElementById(canvasId);
            const rwyIdent = weatherTabActive
                ? (document.getElementById('rwySelect2').value || document.getElementById('rwySelect').value)
                : document.getElementById('rwySelect').value;
            const textCalm  = '#32d74b';
            const textVrb   = '#ff9f0a';
            const mv      = getMagVar().value;
            const safeDir = (typeof W.dir === 'number') ? W.dir : 0;
            const windMag = safeDir - mv;

            if (rwyIdent) {
                const rwyHdg = runwayHeadingFor(rwyIdent).magnetic;
                // Wind components
                const diff  = (windMag - rwyHdg) * (Math.PI / 180);
                const hw    = Math.round(Math.cos(diff) * W.spd);
                const xw    = Math.round(Math.sin(diff) * W.spd);
    
                // Update BOTH tab's wind component displays
                const hwEls = [
                    document.getElementById('valHW'),
                    document.getElementById('valHW2')
                ];
                const xwEls = [
                    document.getElementById('valXW'),
                    document.getElementById('valXW2')
                ];
    
                hwEls.forEach(el => {
                    if (!el) return;
                    if (W.none) {
                        el.innerText = "N/A";
                        el.style.color = textVrb;
                    } else if (W.spd === 0) {
                        el.innerText = "Calm";
                        el.style.color = textCalm;
                    } else if (typeof W.dir !== 'number') {
                        el.innerText = W.dir === 'VRB' ? "VRB" : "N/A";
                        el.style.color = textVrb;
                    } else {
                        el.innerText = hw >= 0 ? `${hw}kt Head` : `${Math.abs(hw)}kt Tail`;
                        el.style.color = hw < 0 ? 'var(--danger)' : 'var(--success)';
                    }
                });
    
                xwEls.forEach(el => {
                    if (!el) return;
                    if (W.none) {
                        el.innerText = "N/A";
                    } else if (W.spd === 0) {
                        el.innerText = "Calm";
                    } else if (typeof W.dir !== 'number') {
                        el.innerText = W.dir === 'VRB' ? "VRB" : "N/A";
                    } else {
                        el.innerText = `${Math.abs(xw)}kt ${xw >= 0 ? 'R' : 'L'}`;
                    }
                });
    
                checkMins();
            }

            _drawRoseCanvas(canvas, rwyIdent);
        }

        function drawWindRoseOnCanvas(canvasId) {
            const orig = document.getElementById('rwySelect');
            const copy = document.getElementById('rwySelect2');
            if (copy && orig) copy.value = orig.value;
            drawWindRose(canvasId);
        }

        // ── Large wind rose view (5.45.0) ──
        let _roseModalOpener = null;
        function renderWindRoseModal() {
            const W = roseWind(true);
            const modal = document.getElementById('windRoseModal');
            const big = document.getElementById('windRoseBig');
            if (!modal || !big) return;
            const ident = _roseIdentFor('windRoseBig');
            const card = modal.querySelector('.rose-modal-card');
            const inner = card ? card.clientWidth - 32 : 0;
            const S = Math.max(180, Math.min(340, Math.floor(inner > 0 ? inner : window.innerWidth - 72), Math.floor(window.innerHeight * 0.40)));   // short screens: smaller rose so the hour controls and the TEMPO note stay in view (5.49.1: was 45%)
            big.style.width = S + 'px'; big.style.height = S + 'px';
            _drawRoseCanvas(big, ident, S);

            const w = W, mv = getMagVar().value;
            const spd = w.spd || 0, gust = w.gust || 0, numeric = typeof w.dir === 'number';
            let windTxt;
            if (w.none) windTxt = 'No wind data';
            else if (spd === 0) windTxt = 'Calm';
            else if (!numeric) windTxt = 'VRB ' + spd + (gust > 0 ? 'G' + gust : '') + ' kt';
            else windTxt = String(Math.round(w.dir) % 360 || 360).padStart(3, '0') + '\u00b0 ' + spd + (gust > 0 ? 'G' + gust : '') + ' kt';
            let hdg = null;
            try { if (ident) { const h = runwayHeadingFor(ident).magnetic; if (typeof h === 'number' && isFinite(h)) hdg = h; } } catch (e) {}
            const set = (id, txt, color) => { const el = document.getElementById(id); if (!el) return; el.textContent = txt; el.style.color = color || ''; };
            const maxXW = (typeof activeMinsProfile !== 'undefined' && activeMinsProfile && activeMinsProfile.maxXW > 0) ? activeMinsProfile.maxXW : 0;
            set('wrmWind', windTxt);
            set('wrmRwy', ident ? ('RWY ' + ident + (hdg !== null ? ' \u00b7 ' + String(Math.round(hdg) % 360 || 360).padStart(3, '0') + '\u00b0 M' : '')) : '\u2014');
            let hwTxt = '\u2014', xwTxt = '\u2014', hwCol = '', xwCol = '', gxTxt = '', gxCol = '';
            if (hdg !== null && numeric && spd > 0 && !w.none) {
                const diff = (w.dir - mv - hdg) * Math.PI / 180;
                const hw = Math.round(Math.cos(diff) * spd), xw = Math.round(Math.sin(diff) * spd);
                hwTxt = hw >= 0 ? hw + ' kt headwind' : Math.abs(hw) + ' kt tailwind';
                hwCol = hw < 0 ? 'var(--danger)' : 'var(--success)';
                xwTxt = Math.abs(xw) + ' kt from ' + (xw >= 0 ? 'right' : 'left');
                if (gust > spd) {
                    const gx = Math.round(Math.abs(Math.sin(diff)) * gust);
                    gxTxt = gx + ' kt'; if (maxXW && gx > maxXW) gxCol = 'var(--danger)';
                }
            } else if (w.none) { hwTxt = xwTxt = 'N/A'; }
            else if (spd === 0) { hwTxt = xwTxt = 'Calm'; }
            else if (!numeric) { hwTxt = xwTxt = 'VRB'; }
            set('wrmHW', hwTxt, hwCol); set('wrmXW', xwTxt, xwCol);
            const gr = document.getElementById('wrmGustRow');
            if (gr) gr.style.display = gxTxt ? '' : 'none';
            set('wrmGust', gxTxt, gxCol);
            set('wrmLimit', maxXW ? maxXW + ' kt' : 'not set');
            set('wrmTitle', 'Wind rose \u00b7 ' + _roseTimeLabel(W));
            document.getElementById('wrmTitle')?.classList.toggle('fc', !!W.fc);
            const wn = document.getElementById('wrmNote');
            try { roseTimeRender(); } catch (e) { console.warn('[rose time]', e); }
            if (wn) { const ns = _roseNotes(ident, W); wn.style.display = ns.length ? '' : 'none'; wn.innerHTML = ns.map(n => '<div class="' + (n.cls === 'bad' ? 'bad' : '') + '">' + (n.dash ? '<span class="rn-dash ' + n.dash + '" aria-hidden="true"></span>' : '') + n.text.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>').join(''); }
        }
        function openWindRoseModal(opener) {
            const modal = document.getElementById('windRoseModal');
            if (!modal) return;
            _roseModalOpener = opener || null;
            _roseSel.h = 0;   // the large view always opens at Now
            modal.classList.add('active');
            renderWindRoseModal();
            requestAnimationFrame(() => { if (modal.classList.contains('active')) renderWindRoseModal(); });
            const b = document.getElementById('windRoseClose'); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } }
            const card = modal.querySelector('.rose-modal-card'); if (card) card.scrollTop = 0;
        }
        function closeWindRoseModal() {
            const modal = document.getElementById('windRoseModal');
            if (!modal || !modal.classList.contains('active')) return;
            modal.classList.remove('active');
            if (_roseModalOpener && _roseModalOpener.focus) { try { _roseModalOpener.focus(); } catch (e) {} }
            _roseModalOpener = null;
        }
        (function initWindRoseUI() {
            ['windRose', 'windRose2'].forEach(id => {
                const c = document.getElementById(id);
                if (!c) return;
                c.addEventListener('click', () => openWindRoseModal(c));
                c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openWindRoseModal(c); } });
            });
            document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWindRoseModal(); });
            let t = null;
            const later = () => { clearTimeout(t); t = setTimeout(() => { try { redrawWindRoses(); } catch (e) { console.warn('[rose]', e); } }, 150); };
            window.addEventListener('resize', later);
            window.addEventListener('orientationchange', later);
        })();
    
        function renderRunwaysComplex() {
            try { renderLikelyRunway(); } catch (e) {}   // Likely runway on the METAR wind card (5.32.0)
            const container = document.getElementById('runwayListComplex');
            container.innerHTML = '';
            const d = stationData; if (!d || !d.runways) return;
            const mvInfo         = getMagVar();
            const magVar         = mvInfo.value;
            const isVrbWind      = (typeof currentWind.dir !== 'number' && currentWind.spd > 0);   // VRB or direction not reported
            const safeWindDir = (typeof currentWind.dir === 'number') ? currentWind.dir : 0;
            const windMagDir = safeWindDir - magVar;
            const userLimitXW    = (typeof activeMinsProfile !== 'undefined' && activeMinsProfile && activeMinsProfile.maxXW > 0) ? activeMinsProfile.maxXW : 999;   // the personal-minimums crosswind limit (as evaluateAgainstMins)
            const peakForXW      = Math.max(currentWind.spd || 0, currentWind.gust || 0);

            if (!isVrbWind && !mvInfo.known && currentWind.spd > 0) {
                const note = document.createElement('div');
                note.style.cssText = 'font-size:12px;font-weight:700;color:#ff9f0a;margin-bottom:6px;';
                note.textContent = '⚠ MAG VAR unknown — true wind used';
                container.appendChild(note);
            }
            if (isVrbWind) {
                const note = document.createElement('div');
                note.style.cssText = 'font-size:12px;font-weight:700;color:#ff9f0a;margin-bottom:6px;';
                note.textContent = currentWind.dir === 'VRB' ? 'VRB — Variable wind, components N/A' : 'Wind direction not reported — components N/A';
                container.appendChild(note);
            }

            d.runways.forEach((r) => {
                const dimStr   = useMetric ? `${Math.round(r.length_ft * 0.3048)}m` : `${r.length_ft}'`;
                const rwy1Hdg  = runwayHeadingFor(r.ident1).magnetic;
                const diffRad  = (windMagDir - rwy1Hdg) * (Math.PI / 180);
                const hw       = Math.round(Math.cos(diffRad) * currentWind.spd);
                const xw       = Math.round(Math.sin(diffRad) * currentWind.spd);
                const absXW    = Math.abs(xw);
                const absXWpk  = Math.abs(Math.sin(diffRad) * peakForXW);   // gusts included, like the GO/NO-GO check
                const isExceeded = !isVrbWind && absXWpk > userLimitXW;
                const warnBadge  = isExceeded ? `<span style="background:var(--danger);color:#fff;font-size:12px;padding:2px 6px;border-radius:4px;margin-left:8px;font-weight:800;">⚠️ LIMIT (${userLimitXW}kt)</span>` : '';
                const color1 = isVrbWind ? 'inherit' : (hw >= 0 ? 'var(--success)' : 'var(--danger)');
                const color2 = isVrbWind ? 'inherit' : (hw < 0  ? 'var(--success)' : 'var(--danger)');
                const div = document.createElement('div'); div.className = 'rwy-complex';
                if (isExceeded) div.style.border = '1px solid var(--danger)';
                div.innerHTML = `
                    <div class="rc-header">
                        <div class="rc-idents"><span style="color:${color1}">${r.ident1}</span> / <span style="color:${color2}">${r.ident2}</span>${warnBadge}</div>
                        <div class="rc-dims">${dimStr}</div>
                    </div>
                    <div class="rc-strip">
                        <div class="rc-id-v">${r.ident1}</div>
                        <div class="rc-data">
                            ${isVrbWind
                                ? `<div class="wind-comp" style="color:#ff9f0a;"><span style="font-weight:700;">VRB</span><span style="font-size:12px;margin-left:6px;">components N/A</span></div>`
                                : `<div class="wind-comp" style="color:${color1}"><span style="font-weight:700;">${Math.abs(hw)}kt</span><span>${hw >= 0 ? '⬆' : '⬇'}</span></div>
                            <div class="wind-comp" style="margin-left:12px;color:#0a84ff;"><span style="font-weight:700;${isExceeded ? 'color:var(--danger);' : ''}">${absXW}kt</span><span>${xw >= 0 ? '➡' : '⬅'}</span></div>`}
                        </div>
                        <div class="rc-id-v" style="transform:rotate(0deg);">${r.ident2}</div>
                    </div>`;
                container.appendChild(div);
            });
        }

        // ================================================================
        // 18. TAF RENDERING
        // ================================================================

        // --- Weather Crosscheck helpers ---

        function getCeilingFt(clouds) {
            if (!clouds || clouds.length === 0) return null;
            const layer = clouds.find(c => ['BKN','OVC','VV'].includes(c.type) && c.altitude != null && isFinite(c.altitude));   // BKN/// (height not reported) is skipped, not NaN
            return layer ? layer.altitude * 100 : null;
        }

        function wxSeverity(wxCodes) {
            if (!wxCodes || wxCodes.length === 0) return 0;
            const r = wxCodes.map(x => x.repr.toUpperCase()).join(' ');
            if (r.includes('TS') || /(^|\s)[+-]?FC/.test(r)) return 4;      // thunderstorm, funnel cloud / tornado
            if (/FZ|GR|GS|SS|DS|SQ/.test(r)) return 3;                      // freezing, hail, sand/dust storm, squall
            if (/SN|SG|PL|IC/.test(r)) return 2;
            if (/RA|DZ|SH|FG|BR|HZ|FU|VA|SA|DU/.test(r)) return 1;
            return 0;
        }

        function renderCrosscheck() {
            const panel  = document.getElementById('tafCrosscheck');
            const panel2 = document.getElementById('tafCrosscheck2');
            if (!panel) return;

            const isOpen = localStorage.getItem('efb_crosscheck_open') === 'true';
            const display = isOpen ? 'block' : 'none';
            panel.style.display = display;
            if (panel2) panel2.style.display = display;

            // Sync button active state
            ['', '2'].forEach(s => {
                const btn = document.getElementById('crosscheckBtn' + s);
                if (!btn) return;
                btn.style.background   = isOpen ? 'rgba(10,132,255,0.2)' : 'rgba(10,132,255,0.08)';
                btn.style.borderColor  = isOpen ? 'var(--accent)' : '#333';
                btn.style.color        = isOpen ? 'var(--accent)' : 'var(--sub-text)';
            });

            if (!isOpen) return;

            // Guard: need both TAF periods and current METAR
            if (!tafDataCache || !lastMetarObj) {
                const msg = `<div style="color:var(--sub-text);font-size:12px;text-align:center;padding:12px;">${tafDataCache ? 'No METAR data loaded.' : _tafLoading ? 'Loading the forecast…' : _tafIcao || lastMetarObj ? 'No TAF for this station.' : 'Load an airport to see the TAF crosscheck.'}</div>`;
                panel.innerHTML = msg;
                if (panel2) panel2.innerHTML = msg;
                return;
            }

            // Find active TAF period
            const now = new Date();
            let activeIdx = tafDataCache.findIndex(f => {
                const s = new Date(f.start_time.dt), e = new Date(f.end_time.dt);
                return now >= s && now < e;
            });
            if (activeIdx === -1) {
                // A BECMG / FM period's conditions hold after its window until the next base period starts (as the GO/NO-GO timeline does)
                const ends = tafDataCache.map(f => new Date(f.end_time.dt).getTime()).filter(isFinite);
                if (ends.length && now.getTime() < Math.max(...ends)) {
                    tafDataCache.forEach((f, i) => {
                        if (/^(TEMPO|INTER|PROB)/.test(String(f.type || '').toUpperCase())) return;
                        const st = new Date(f.start_time.dt).getTime();
                        if (isFinite(st) && st <= now.getTime() && (activeIdx === -1 || st >= new Date(tafDataCache[activeIdx].start_time.dt).getTime())) activeIdx = i;
                    });
                }
            }
            if (activeIdx === -1) {
                const msg = `<div style="color:var(--sub-text);font-size:12px;text-align:center;padding:12px;">⚠️ No active TAF period — TAF may be expired.</div>`;
                panel.innerHTML = msg;
                if (panel2) panel2.innerHTML = msg;
                return;
            }

            const taf = tafDataCache[activeIdx];
            const m   = lastMetarObj;

            // Period label
            const ps = new Date(taf.start_time.dt), pe = new Date(taf.end_time.dt);
            const periodStr = `${fmtHH(ps.getTime())} – ${fmtHM(pe.getTime())}`;

            // Badge builder
            function xBadge(color, label) {
                const bg = color === 'green' ? 'rgba(50,215,75,0.15)'  : color === 'amber' ? 'rgba(255,159,10,0.15)' : 'rgba(255,69,58,0.15)';
                const fg = color === 'green' ? 'var(--success)' : color === 'amber' ? 'var(--warn)' : 'var(--danger)';
                return `<span class="xcheck-badge" style="background:${bg};color:${fg};">${label}</span>`;
            }

            let score = 0, total = 0;
            const rows = [];

            // Wind Direction
            const tafDir   = taf.wind_direction?.value;
            const metarDir = m.wind_direction?.value;
            if (tafDir != null && metarDir != null) {
                total++;
                const diff = Math.min(Math.abs(tafDir - metarDir), 360 - Math.abs(tafDir - metarDir));
                const col  = diff <= 20 ? 'green' : diff <= 45 ? 'amber' : 'red';
                if (col === 'green') score++;
                rows.push(['Wind Dir', `${tafDir}°`, `${metarDir}°`, xBadge(col, `±${diff}°`)]);
            } else {
                rows.push(['Wind Dir', tafDir == null ? 'VRB' : `${tafDir}°`, metarDir == null ? 'VRB' : `${metarDir}°`, xBadge('green', 'N/A')]);
            }

            // Wind Speed
            // Both in knots (a m/s TAF or METAR was compared and labelled as kt before)
            const tafWU = (typeof tafUnitsCache !== 'undefined' && tafUnitsCache && tafUnitsCache.wind_speed) || 'kt', metWU = m.units?.wind_speed || 'kt';
            const tafSpd   = windToKt(taf.wind_speed?.value ?? 0, tafWU);
            const metarSpd = windToKt(m.wind_speed?.value ?? 0, metWU);
            total++;
            const spdDiff = Math.abs(tafSpd - metarSpd);
            const spdCol  = spdDiff <= 5 ? 'green' : spdDiff <= 10 ? 'amber' : 'red';
            if (spdCol === 'green') score++;
            rows.push(['Wind Spd', `${tafSpd} kt`, `${metarSpd} kt`, xBadge(spdCol, `±${spdDiff} kt`)]);

            // Gust
            const tafGust   = windToKt(taf.wind_gust?.value ?? null, tafWU);
            const metarGust = windToKt(m.wind_gust?.value ?? null, metWU);
            if (tafGust != null || metarGust != null) {
                total++;
                let gustCol, gustLabel;
                if (tafGust == null && metarGust != null) {
                    gustCol   = metarGust > 15 ? 'red' : 'amber';
                    gustLabel = `!G${metarGust}`;
                } else if (tafGust != null && metarGust == null) {
                    gustCol   = 'green';
                    gustLabel = 'No gust';
                } else {
                    const gd  = Math.abs(tafGust - metarGust);
                    gustCol   = gd <= 5 ? 'green' : gd <= 10 ? 'amber' : 'red';
                    gustLabel = `±${gd} kt`;
                }
                if (gustCol === 'green') score++;
                rows.push(['Gust', tafGust ? `G${tafGust} kt` : 'None', metarGust ? `G${metarGust} kt` : 'None', xBadge(gustCol, gustLabel)]);
            }

            // Visibility
            // A TAF period that omits an element keeps the previous base period's value (not P6SM / SKC)
            let tafBase = null;
            try { tafBase = tafStateAt(tafDataCache, tafUnitsCache, now); } catch (e) { /* no base state */ }
            const tafIsFrom = /^(FROM|FM|)$/.test(String(taf.type || '').toUpperCase());
            const tafVisSM   = (taf.visibility && taf.visibility.value != null) ? visToSM(taf.visibility.value, tafUnitsCache?.visibility) : (tafBase && tafBase.vis != null ? tafBase.vis : null);
            const metarVisSM = m.visibility   ? visToSM(m.visibility.value, m.units?.visibility)         : null;
            if (metarVisSM != null && tafVisSM == null) {
                rows.push(['Visibility', 'No change', formatVisDisplay(metarVisSM), xBadge('green', 'N/A')]);
            } else if (metarVisSM != null) {
                total++;
                const tafV   = Math.min(tafVisSM, 10), metarV = Math.min(metarVisSM, 10);
                const visDiff = Math.abs(tafV - metarV);
                const visCol  = visDiff <= 1 ? 'green' : visDiff <= 3 ? 'amber' : 'red';
                if (visCol === 'green') score++;
                const tafVStr   = tafV   >= 10 ? 'P6SM' : formatVisDisplay(tafVisSM);
                const metarVStr = metarV >= 10 ? ((m.units?.visibility || 'sm') === 'sm' ? fmtVisSMRepr(m.visibility).replace(/SM$/, ' SM') : 'P6SM') : formatVisDisplay(metarVisSM);
                rows.push(['Visibility', tafVStr, metarVStr, xBadge(visCol, `±${visDiff.toFixed(1)} SM`)]);
            }

            // Ceiling
            const tafCloudsStated = Array.isArray(taf.clouds) && taf.clouds.length > 0;
            const tafCeilInherited = !tafCloudsStated && !tafIsFrom && tafBase;
            const tafCeil   = tafCeilInherited ? (tafBase.ceil != null && tafBase.ceil < 9999 ? tafBase.ceil : null) : getCeilingFt(taf.clouds);
            const metarCeil = getCeilingFt(m.clouds);
            if (metarCeil == null && metarSky(m).st === 'none') {   // nothing to compare with, and not "SKC"
                rows.push(['Ceiling', tafCeil ? `${tafCeil.toLocaleString()}'` : tafCloudsStated || tafIsFrom ? 'SKC' : 'No change', 'Not reported', xBadge('amber', 'Unknown')]);
            } else if (!tafCloudsStated && !tafIsFrom && (!tafBase || tafBase.ceil == null)) {
                rows.push(['Ceiling', 'No change', metarCeil ? `${metarCeil.toLocaleString()}'` : 'SKC', xBadge('green', 'N/A')]);
            } else {
            total++;
            if (tafCeil == null && metarCeil == null) {
                score++;
                rows.push(['Ceiling', 'SKC', 'SKC', xBadge('green', 'Clear')]);
            } else if (tafCeil == null || metarCeil == null) {
                const ceilVal = tafCeil == null ? metarCeil : tafCeil;
                const ceilCol = ceilVal > 3000 ? 'green' : ceilVal > 1000 ? 'amber' : 'red';
                if (ceilCol === 'green') score++;
                const sign = tafCeil == null ? '+' : '-';
                rows.push(['Ceiling', tafCeil ? `${tafCeil.toLocaleString()}'` : 'SKC', metarCeil ? `${metarCeil.toLocaleString()}'` : 'SKC', xBadge(ceilCol, `${sign}${ceilVal.toLocaleString()}'`)]);
            } else {
                const cDiff   = Math.abs(tafCeil - metarCeil);
                const ceilCol = cDiff <= 500 ? 'green' : cDiff <= 1000 ? 'amber' : 'red';
                if (ceilCol === 'green') score++;
                rows.push(['Ceiling', `${tafCeil.toLocaleString()}'`, `${metarCeil.toLocaleString()}'`, xBadge(ceilCol, `±${cDiff.toLocaleString()}'`)]);
            }
            }

            // Weather phenomena
            let tafWx = taf.wx_codes;
            if (!(tafWx && tafWx.length) && !tafIsFrom) {      // BECMG / TEMPO without weather: weather of the base period before it
                for (let bi = activeIdx - 1; bi >= 0; bi--) {
                    const bp = tafDataCache[bi], bt = String(bp.type || '').toUpperCase();
                    if (/^(TEMPO|INTER|PROB)/.test(bt)) continue;
                    if (bp.wx_codes && bp.wx_codes.length) { tafWx = bp.wx_codes; break; }
                    if (/^(FROM|FM|)$/.test(bt)) break;
                }
            }
            const tafSev    = wxSeverity(tafWx);
            const metarSev  = wxSeverity(m.wx_codes);
            const tafWxStr  = tafWx?.length  ? tafWx.map(x => x.repr).join(' ')  : 'NSW';
            const metarWxStr = m.wx_codes?.length   ? m.wx_codes.map(x => x.repr).join(' ')   : 'None';
            total++;
            const sevDiff = Math.abs(tafSev - metarSev);
            const wxCol   = sevDiff === 0 ? 'green' : sevDiff === 1 ? 'amber' : 'red';
            if (wxCol === 'green') score++;
            rows.push(['Weather', tafWxStr, metarWxStr, xBadge(wxCol, sevDiff === 0 ? 'Match' : sevDiff === 1 ? 'Close' : 'Miss')]);

            // Flight category badges
            const tafRules   = taf.flight_rules || '--';
            const metarRules = m.flight_rules   || '--';
            const catBadge = (rules) => {
                const cls = rules.toLowerCase();
                return `<span class="badge cat-${cls}" style="padding:2px 8px;border-radius:5px;font-size:12px;font-weight:800;">${rules}</span>`;
            };

            // Score + educational tip
            const pct = total > 0 ? score / total : 0;
            const scoreColor = pct >= 0.83 ? 'var(--success)' : pct >= 0.5 ? 'var(--warn)' : 'var(--danger)';
            const tip = pct >= 0.83 ? 'TAF highly accurate — weather evolving as forecast.'
                      : pct >= 0.5  ? 'Minor deviations — common in transitional weather. Check trends.'
                      :               'Significant deviations — always verify with latest METAR before flight.';

            // Table rows HTML
            const rowsHTML = rows.map(([param, tafVal, metarVal, badgeHtml]) => `
                <tr>
                    <td class="xcheck-param">${param}</td>
                    <td class="xcheck-val">${tafVal}</td>
                    <td class="xcheck-val">${metarVal}</td>
                    <td style="text-align:right;">${badgeHtml}</td>
                </tr>`).join('');

            const html = `
                <div class="xcheck-header">
                    <span>TAF vs METAR Crosscheck</span>
                    <span style="font-weight:400;color:var(--sub-text);text-transform:none;letter-spacing:0;">Period: ${periodStr}</span>
                </div>
                <div class="xcheck-cat-row">
                    <span style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;">Forecast</span>
                    ${catBadge(tafRules)}
                    <span style="color:var(--sub-text);margin:0 2px;">→</span>
                    <span style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;">Actual</span>
                    ${catBadge(metarRules)}
                </div>
                <table class="xcheck-table">
                    <thead>
                        <tr>
                            <td class="xcheck-param"></td>
                            <td style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;padding:4px 4px 6px;">TAF Forecast</td>
                            <td style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;padding:4px 4px 6px;">METAR Actual</td>
                            <td></td>
                        </tr>
                    </thead>
                    <tbody>${rowsHTML}</tbody>
                </table>
                <div class="xcheck-score">
                    <span style="color:${scoreColor};font-weight:800;">${score}/${total} within tolerance</span>
                    <span style="margin-left:6px;">— ${tip}</span>
                </div>`;

            panel.innerHTML = html;
            if (panel2) { panel2.innerHTML = html; }
        }

        function toggleCrosscheck() {
            const nowOpen = localStorage.getItem('efb_crosscheck_open') !== 'true';
            localStorage.setItem('efb_crosscheck_open', String(nowOpen));
            renderCrosscheck();
        }

        function renderTaf(d) {
            window._lastTafObj = d;   // re-render when the display time zone changes (5.36.0)
            // Raw TAF text — formatted with line-breaks before TEMPO/BECMG/FM######/PROB##
            // and each change-group keyword coloured by the corresponding period's flight rules.
            document.getElementById('rawTaf').innerHTML = formatRawTaf(d.raw, d.forecast);
            
            // Issued + Expiry times
            const issuedEl = document.getElementById('tafIssued');
            if (d.time && d.forecast && d.forecast.length > 0) {
                const issued = new Date(d.time.dt);
                const expiry = new Date(Math.max(...d.forecast.map(f => Date.parse(f && f.end_time && f.end_time.dt)).filter(isFinite)));   // the last group may be a TEMPO that ends hours before the forecast
                const now = new Date();
                
                const issuedStr = fmtDMHM(issued.getTime());
                
                const remainMs = expiry - now;
                const remainHrs = Math.floor(remainMs / 3600000);
                const remainMins = Math.floor((remainMs % 3600000) / 60000);
                
                let timeLeftStr = '';
                if (remainMs > 0) {
                    if (remainHrs > 0) {
                        timeLeftStr = `${remainHrs}h ${remainMins}m left`;
                    } else if (remainMins > 0) {
                        timeLeftStr = `${remainMins}m left`;
                    } else {
                        timeLeftStr = 'Expiring soon';
                    }
                } else {
                    timeLeftStr = '⚠️ EXPIRED';
                }
                
                const expiryColor = remainMs < 1800000 ? 'var(--warn)' : 'var(--sub-text)';  // warn if <30min
                
                issuedEl.innerHTML = `
                    <span style="white-space:nowrap;">Issued: ${issuedStr}</span>
                    <span style="color:${expiryColor};white-space:nowrap;margin-left:8px;">⏱ ${timeLeftStr}</span>
                `;
                issuedEl.style.cssText = 'display:flex;align-items:center;flex-wrap:nowrap;overflow:hidden;min-width:0;font-size:12px;';
            } else {
                issuedEl.innerText = '--';
            }
            const issuedLine = document.getElementById('tafIssuedLine');
            if (issuedLine) issuedLine.innerHTML = issuedEl.innerText === '--' ? '' : issuedEl.innerHTML;
            tafDataCache = d.forecast;
            tafUnitsCache = d.units || {};
            try { roseTimeRender(); } catch (e) {}
            try { renderTrendStrips(); } catch (e) {}
            try { renderLikelyRunway(); } catch (e) {}   // next-24 h runway strip (5.32.0)
            const bar  = document.getElementById('tafBar');
            const axis = document.getElementById('tafAxis');
            bar.innerHTML = ''; axis.innerHTML = '';
            document.getElementById('tafDetail').classList.add('hidden');
            if (!d.forecast || d.forecast.length === 0) { try { renderGoNoGo(); } catch (e) {} return; }
            // Whole validity: earliest start to latest end (the last group may be a TEMPO that ends early)
            const _fs = d.forecast.map(f => new Date(f.start_time.dt).getTime()).filter(isFinite);
            const _fe = d.forecast.map(f => new Date(f.end_time.dt).getTime()).filter(isFinite);
            const startT = new Date(Math.min(..._fs));
            const endT   = new Date(Math.max(..._fe));
            const totalDur = endT - startT;
            const now    = new Date();

            if (now >= startT && now < endT) {
                const p      = ((now - startT) / totalDur) * 100;
                const needle = document.getElementById('tafNeedle');
                needle.style.display = 'block';
                needle.style.left    = `${p}%`;
                needle.style.cursor  = 'pointer';
                needle.dataset.utc   = now.toISOString();
            }

            // Time-linear bar (same scale as the NOW needle and the axis): a block's position and width follow its start and duration.
            // BECMG / FM / initial periods are the base row; TEMPO / INTER / PROB sit in a thin band over the bottom of the base.
            const _pct = ms => Math.max(0, Math.min(100, (ms - startT.getTime()) / totalDur * 100));
            const _isTempType = t => /^(TEMPO|INTER|PROB)/.test(String(t || '').toUpperCase());
            const hasTempo = d.forecast.some(f => _isTempType(f.type));
            // A narrow block gets a short label (or none) so text is never cut at both ends ("ECM" for BECMG).
            const barPx = bar.clientWidth || (bar.parentElement && bar.parentElement.clientWidth) || Math.min(360, window.innerWidth - 26);
            const _short = t => ({ FROM: 'FM', BECMG: 'BC', TEMPO: 'TE', INTER: 'IN' }[t] || String(t).replace(/^PROB(\d+).*/, 'P$1'));
            const _mctx = document.createElement('canvas').getContext('2d'), _fam = getComputedStyle(bar).fontFamily;
            const _fitLbl = (t, pct, band) => {   // measured at the drawn size (12 px, 5.68.0); the TEMPO / PROB band is set a little tighter
                const px = barPx * pct / 100 - (band ? 1 : 3), full = String(t || ''), w = x => { if (!_mctx) return x.length * 9; _mctx.font = `${band ? 700 : 800} 12px ${_fam}`; return _mctx.measureText(x).width - (band ? 0.3 * x.length : 0); };
                if (px >= w(full)) return full;
                const sh = _short(full);
                return px >= w(sh) ? sh : '';
            };
            d.forecast.forEach((f, index) => {
                const temp = _isTempType(f.type);
                const block = document.createElement('div'); block.className = 'taf-block' + (temp ? ' taf-block-temp' : '');
                const fStart = new Date(f.start_time.dt);
                const fEnd   = new Date(f.end_time.dt);
                const l = _pct(fStart.getTime()), r = _pct(fEnd.getTime());
                block.style.position = 'absolute'; block.style.left = `${l}%`; block.style.width = `${Math.max(0, r - l)}%`;
                block.style.top = temp ? 'auto' : '0'; block.style.bottom = '0'; block.style.height = temp ? '15px' : '100%';
                block.style.boxSizing = 'border-box'; block.style.overflow = 'hidden';
                let col = '#555';
                if (f.flight_rules === 'VFR')  col = 'var(--success)';
                if (f.flight_rules === 'MVFR') col = 'var(--mvfr)';
                if (f.flight_rules === 'IFR')  col = 'var(--danger)';
                if (f.flight_rules === 'LIFR') col = 'var(--lifr)';
                block.style.backgroundColor = col;
                const typeLbl = tafTypeLabel(f);
                const wPct = Math.max(0, r - l);
                block.title = typeLbl;   // full name on hover / for screen readers

                // Check if this period is currently active
                const isActive = now >= fStart && now < fEnd;
                if (temp) {
                    block.style.backgroundImage = 'repeating-linear-gradient(45deg, rgba(0,0,0,0) 0 3px, rgba(0,0,0,0.28) 3px 6px)';
                    block.style.borderTop = '1px solid rgba(255,255,255,0.7)';
                    block.style.fontSize = '12px'; block.style.lineHeight = '1'; block.style.zIndex = '2';
                    if (isActive) { block.style.outline = '1px solid #fff'; block.style.outlineOffset = '-1px'; }
                    block.style.fontWeight = '700'; block.style.letterSpacing = '-0.3px'; block.style.whiteSpace = 'nowrap';
                    block.innerText = _fitLbl(typeLbl, wPct, true);
                } else if (isActive) {
                    block.style.outline = '2px solid #fff';
                    block.style.outlineOffset = '-2px';
                    block.style.zIndex = '1';
                    block.style.flexDirection = 'column';
                    block.style.lineHeight = '1.1';
                    if (hasTempo) { block.style.justifyContent = 'flex-start'; block.style.paddingTop = '2px'; }
                    const aLbl = _fitLbl(f.type, wPct);
                    block.innerHTML = aLbl ? `<span style="font-size:12px;font-weight:800;display:block;">${aLbl}</span><span style="font-size:12px;">NOW</span>` : '';
                } else {
                    if (hasTempo) { block.style.alignItems = 'flex-start'; block.style.paddingTop = '5px'; }
                    block.innerText = _fitLbl(f.type, wPct);
                }
                block.setAttribute('onclick', `showTafDetail(${index}, '${col}')`);
                bar.appendChild(block);
            });
            // Axis on the same time scale: a label every 2 / 3 / 6 h from the start of the TAF
            axis.style.position = 'relative'; axis.style.height = '14px';
            const stepH = totalDur <= 13 * 3600000 ? 2 : totalDur <= 31 * 3600000 ? 3 : 6;
            for (let tk = 0, i = 0; tk <= totalDur; tk += stepH * 3600000, i++) {
                const lbl = document.createElement('div'); lbl.className = 'taf-axis-lbl';
                const at = tk / totalDur * 100;
                lbl.style.position = 'absolute'; lbl.style.left = `${at}%`; lbl.style.whiteSpace = 'nowrap'; lbl.style.fontSize = '12px'; lbl.style.color = 'var(--sub-text)';
                lbl.style.transform = i === 0 ? 'none' : 'translateX(-50%)';
                if (at > 94 && i > 0) lbl.style.transform = 'translateX(-100%)';
                lbl.innerText = fmtHH(startT.getTime() + tk) + (i === 0 ? tzSuffix().trim().toLowerCase().replace(/^z$/, 'z') : '');
                axis.appendChild(lbl);
            }

            // Auto-expand the currently active forecast period
            const activeIdx = d.forecast.findIndex(f => {
                const s = new Date(f.start_time.dt), e = new Date(f.end_time.dt);
                return now >= s && now < e;
            });
            if (activeIdx !== -1) {
                const activeForecast = d.forecast[activeIdx];
                let activeCol = '#555';
                if (activeForecast.flight_rules === 'VFR')  activeCol = 'var(--success)';
                if (activeForecast.flight_rules === 'MVFR') activeCol = 'var(--mvfr)';
                if (activeForecast.flight_rules === 'IFR')  activeCol = 'var(--danger)';
                if (activeForecast.flight_rules === 'LIFR') activeCol = 'var(--lifr)';
                showTafDetail(activeIdx, activeCol);
            }
            if (stationSunTimes) updateTafSkyGradient(startT, endT);
            renderCrosscheck();
            try { renderGoNoGo(); } catch (e) { console.warn('[GNG]', e); }
        }

        // 'PROB30' / 'TEMPO' / 'PROB30 TEMPO' (the percentage a PROB group carries, from probability.value)
        function tafTypeLabel(f) {
            const ty = String(f.type || '');
            const pr = f.probability && typeof f.probability === 'object' ? f.probability.value : f.probability;
            if (pr == null || !isFinite(Number(pr))) return ty;
            if (/^PROB$/i.test(ty)) return `PROB${pr}`;
            return /PROB/i.test(ty) ? ty : `PROB${pr} ${ty}`;
        }

        function toggleTafNeedleTooltip() {
            const tooltip   = document.getElementById('tafNeedleTooltip');
            if (!tooltip) return;
            const isVisible = tooltip.classList.contains('visible');
            if (isVisible) { tooltip.classList.remove('visible'); return; }
            const now    = new Date();
            const utcStr = now.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
            let localStr = '--:--', localLabel = 'Local';
            if (stationOffsetSec !== 0) {
                const localDate = new Date(now.getTime() + (stationOffsetSec * 1000));
                localStr  = localDate.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
                const offsetHrs = stationOffsetSec / 3600;
                localLabel = `UTC${offsetHrs >= 0 ? '+' : ''}${offsetHrs}`;
            }
            tooltip.innerHTML = `
                <div style="color:#ff453a;font-weight:800;margin-bottom:3px;font-size:12px;">NOW</div>
                <div style="color:#fff;">${utcStr} <span style="color:var(--sub-text);">UTC</span></div>
                <div style="color:#0a84ff;">${localStr} <span style="color:var(--sub-text);">${localLabel}</span></div>`;
            tooltip.classList.add('visible');
            setTimeout(() => tooltip.classList.remove('visible'), 3000);
        }

        function showTafDetail(index, color) {
            const f = tafDataCache[index];
            if (!f) return;
            const s = new Date(f.start_time.dt), e = new Date(f.end_time.dt);
            const timeStr  = `${fmtHM(s.getTime())} ➔ ${fmtHM(e.getTime())}`;
            // Only what the group states: an omitted element is "no change" (it used to show P6SM / SKC / NSW / 0 kt).
            const raw = String(f.raw || f.sanitized || '').toUpperCase(), has = t => new RegExp(`(^|\\s)${t}(\\s|$)`).test(raw);
            const NC = 'No change';
            const wu = tafUnitsCache?.wind_speed, spd = windToKt(f.wind_speed?.value ?? null, wu), gst = windToKt(f.wind_gust?.value ?? null, wu);
            const wdir = f.wind_direction?.value;
            const windStr  = spd == null ? NC : spd === 0 && !gst ? 'CALM'
                           : `${(f.wind_direction?.repr === 'VRB' || wdir == null) ? 'VRB' : String(wdir).padStart(3, '0') + '°'} / ${spd}${gst ? 'G' + gst : ''} kt`;
            const visStr   = f.visibility && f.visibility.value != null ? formatVisDisplay(visToSM(f.visibility.value, tafUnitsCache?.visibility)) : has('CAVOK') ? 'CAVOK' : NC;
            const wxStr    = Array.isArray(f.wx_codes) && f.wx_codes.length ? f.wx_codes.map(x => x.repr).join(' ') : has('NSW') ? 'NSW' : '—';
            let cStr = has('CAVOK') ? 'CAVOK' : has('NSC') ? 'NSC' : has('SKC') ? 'SKC' : NC;
            if (f.clouds && f.clouds.length > 0) cStr = f.clouds.map(c => `${c.type}${c.altitude == null ? '///' : String(c.altitude).padStart(3, '0')}${c.modifier || ''}`).join(' ');
        
            // Update both the original and weather-tab duplicate
            ['', '2'].forEach(suffix => {
                const card = document.getElementById('tafDetail' + suffix);
                if (!card) return;
                card.style.borderLeftColor = color;
                card.classList.remove('hidden');
                const set = (id, val) => { const el = document.getElementById(id + suffix); if (el) el.innerText = val; };
                set('tdTime',  timeStr);
                set('tdType',  tafTypeLabel(f));
                set('tdWind',  windStr);
                set('tdVis',   visStr);
                set('tdWx',    wxStr);
                set('tdCloud', cStr);
            });
        }

        // Daylight at an instant: rise / set are the station's fractional UTC hours of one day; test every UTC day around t
        // so zones where the sun rises or sets on the neighbouring UTC date (Taipei, Sydney, San Francisco) are not all night.
        function _sunState(t, rise, set) {
            const DAY = 86400000, d0 = Math.floor(t / DAY) * DAY;
            let isDay = false, dawn = false;
            for (let k = -2; k <= 1; k++) {
                const r = d0 + k * DAY + rise * 3600000, s2 = d0 + k * DAY + set * 3600000;
                if (r <= t && t < s2) isDay = true;
                if (Math.abs(t - r) < 0.8 * 3600000 || Math.abs(t - s2) < 0.8 * 3600000) dawn = true;
            }
            return { isDay, dawn };
        }
        function updateTafSkyGradient(startT, endT) {
            if (!stationSunTimes || !startT || !endT) return;
            // Fractional UTC hours; derived from the exact instants when the raw hours are not stored
            const rise = stationSunTimes.rawRise != null ? stationSunTimes.rawRise : (stationSunTimes.sunrise - Date.UTC(stationSunTimes.sunrise.getUTCFullYear(), stationSunTimes.sunrise.getUTCMonth(), stationSunTimes.sunrise.getUTCDate())) / 3600000;
            const set  = stationSunTimes.rawSet  != null ? stationSunTimes.rawSet  : (stationSunTimes.sunset  - Date.UTC(stationSunTimes.sunset.getUTCFullYear(),  stationSunTimes.sunset.getUTCMonth(),  stationSunTimes.sunset.getUTCDate()))  / 3600000;
            const cNight = "#0f172a", cDay = "#0ea5e9", cDawn = "#f97316";
            const stops = [], totalDur = endT - startT;
            for (let ms = startT.getTime(); ms <= endT.getTime(); ms += 30 * 60000) {
                const st = _sunState(ms, rise, set), pct = ((ms - startT) / totalDur) * 100;
                const color = st.dawn ? cDawn : (st.isDay ? cDay : cNight);
                stops.push(`${color} ${pct.toFixed(1)}%`);
            }
            const strip = document.getElementById('tafSkyStrip');
            strip.style.background = `linear-gradient(to right, ${stops.join(', ')})`;
            strip.dataset.stops = stops.join(',');
        }

        // ================================================================
        // 19. WORLD CLOCK
        // ================================================================
        async function initWorldClock() {
            if (shouldBackupCities() && navigator.onLine) {
                const cloudCities = await Storage.get('efb_cities_v47');
                if (cloudCities && Array.isArray(cloudCities)) {
                    cityList = cloudCities;
                    localStorage.setItem('efb_cities_v47', JSON.stringify(cityList));
                    return;
                }
            }
            const stored = localStorage.getItem('efb_cities_v47');
            if (stored) {
                try { cityList = JSON.parse(stored); } catch(e) { cityList = null; }
                if (!Array.isArray(cityList)) cityList = [
                    { n: "Taipei",   icao: "RCTP", z: "Asia/Taipei" },
                    { n: "New York", icao: "KJFK", z: "America/New_York" },
                    { n: "London",   icao: "EGLL", z: "Europe/London" }
                ];
            } else {
                cityList = [
                    { n: "Taipei",   icao: "RCTP", z: "Asia/Taipei" },
                    { n: "New York", icao: "KJFK", z: "America/New_York" },
                    { n: "London",   icao: "EGLL", z: "Europe/London" }
                ];
                localStorage.setItem('efb_cities_v47', JSON.stringify(cityList));
            }
            // At end of initWorldClock():
            const wc = document.getElementById('worldContainer');
            if (wc) initSortable(wc, 'clock-card', 'btnReorderCities', async (from, to, isSave) => {
                if (isSave) {
                    // Done button pressed — persist final DOM order
                    const items = [...wc.querySelectorAll('.clock-card')];
                    const newOrder = items.map(el => {
                        const icao = el.querySelector('.clock-diff')?.innerText.match(/[A-Z]{4}/)?.[0];
                        return cityList.find(c => c.icao === icao) || null;
                    }).filter(Boolean);
                    if (newOrder.length === cityList.length) {
                        cityList = newOrder;
                        localStorage.setItem('efb_cities_v47', JSON.stringify(cityList));
                        if (shouldBackupCities()) await savecitiesToCloud();
                        showToast('✅ Order saved');
                    }
                    return;
                }
                // Live swap during drag
                const moved = cityList.splice(from, 1)[0];
                cityList.splice(to, 0, moved);
            });
            
        }

        function updateClock() {
            const now = new Date();
            const mainEl = document.getElementById('zuluTimeMain');
            const offsetEl = document.getElementById('zuluTimeOffset');
            
            if (!mainEl || !offsetEl) return;
            // Shows the zone chosen in Settings → Weather & units → Time zone (5.36.0); a tap flips to the other view for a quick look:
            // UTC setting → airport local, any local setting → UTC. Not saved.
            const base = tzEffective();
            const haveAirport = !!(stationData?.latitude && meteoDataCache);
            const utcOffLabel = () => {
                if (!haveAirport) return 'UTC';
                const h = Math.round((stationOffsetSec || 0) / 3600);
                return h === 0 ? 'UTC' : `UTC${h > 0 ? '+' : ''}${h}`;
            };
            let shown = base;
            if (showLocalTime) {
                if (base.mode === 'utc' && haveAirport) shown = { mode: 'airport', suffix: 'L', iana: stationTzName };
                else if (base.mode !== 'utc') shown = { mode: 'utc', suffix: 'Z' };
            }
            if (shown.mode === 'utc') {
                mainEl.innerText = fmtHM(now.getTime(), { eff: shown });
                offsetEl.innerText = utcOffLabel();
                offsetEl.style.color = 'var(--sub-text)';
            } else {
                mainEl.innerText = fmtHM(now.getTime(), { eff: shown, suffix: false });
                offsetEl.innerText = shown.mode === 'device' ? 'PHONE' : 'LOCAL';
                offsetEl.style.color = 'var(--accent)';
            }

            // World clock updates (existing code)
            if (document.getElementById('tab-world').classList.contains('active')) {
                const container = document.getElementById('worldContainer');
                if (window._sortMode?.active && window._sortMode?.container === container) return;
                container.innerHTML = '';
                cityList.forEach((c, index) => {
                    const timeStr = now.toLocaleTimeString('en-GB', { timeZone: c.z, hour: '2-digit', minute: '2-digit', hour12: false });
                    const cityDate = new Date(now.toLocaleString('en-US', { timeZone: c.z }));
                    const utcDate = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
                    const diffHrs = Math.round((cityDate - utcDate) / 3600000);
                    let offsetLabel = diffHrs === 0 ? "UTC" : (diffHrs > 0 ? `UTC +${diffHrs}` : `UTC ${diffHrs}`);
                    const card = document.createElement('div'); card.className = 'clock-card';
                    card.innerHTML = `
                        <div class="clock-left">
                            <div class="clock-diff">${offsetLabel} ${c.icao ? '• ' + c.icao : ''}</div>
                            <div class="clock-city">${c.n}</div>
                        </div>
                        <div style="display:flex;align-items:center;">
                            <div class="clock-time">${timeStr}</div>
                            <button class="clock-del-btn" onclick="removeCity(${index})">✕</button>
                        </div>`;
                    container.appendChild(card);
                });
            }
        }

        async function savecitiesToCloud() { await Storage.set('efb_cities_v47', cityList); }

        async function promptWorldClockBackup() {
            const mode = localStorage.getItem('efb_storage_mode');
            if (mode !== 'cloud') return;
            if (localStorage.getItem('efb_worldclock_backup_asked')) return;
            const toast = document.createElement('div');
            toast.style.cssText = `position:fixed;bottom:max(80px,env(safe-area-inset-bottom)+50px);left:50%;transform:translateX(-50%);background:#1c1c1e;border:1px solid #38383a;color:#fff;padding:14px 16px;border-radius:14px;font-size:13px;z-index:9999;width:90%;max-width:320px;box-shadow:0 8px 24px rgba(0,0,0,0.5);animation:slideUpFade 0.3s ease-out;`;
            toast.id = 'worldClockBackupToast';
            toast.innerHTML = `
                <div style="font-weight:700;margin-bottom:6px;">☁️ Back Up World Clock?</div>
                <div style="font-size:12px;color:var(--sub-text);margin-bottom:12px;line-height:1.5;">Save your cities to your Cloud Backup so they restore on any device.</div>
                <div style="display:flex;gap:8px;">
                    <button onclick="declineWorldClockBackup()" style="flex:1;background:#333;border:1px solid #555;color:var(--sub-text);padding:8px;border-radius:8px;font-size:12px;cursor:pointer;">No Thanks</button>
                    <button onclick="enableWorldClockBackup()" style="flex:1;background:var(--accent);border:none;color:var(--th-on-accent, #fff);padding:8px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Yes, Back Up</button>
                </div>`;
            document.body.appendChild(toast);
        }

        function declineWorldClockBackup() {
            localStorage.setItem('efb_worldclock_backup_asked', 'declined');
            document.getElementById('worldClockBackupToast')?.remove();
            showToast('👍 Cities saved locally only');
        }

        async function enableWorldClockBackup() {
            localStorage.setItem('efb_worldclock_backup_asked', 'enabled');
            localStorage.setItem('efb_worldclock_backup', 'true');
            document.getElementById('worldClockBackupToast')?.remove();
            await savecitiesToCloud();
            showToast('☁️ Cities backed up!');
        }

        function shouldBackupCities() { return localStorage.getItem('efb_worldclock_backup') === 'true'; }

        async function addCustomCity() {
            const input = document.getElementById('newCityInput');
            const val   = input.value.trim().toUpperCase();
            if (!val) return;
            
            const btn = document.getElementById('btnAddCity');
            btn.innerText = "⏳";
            btn.disabled = true;
            
            try {
                console.log(`[World Clock] Searching for: ${val}`);
                
                // Try AVWX search API
                const res = await secureFetch(`/api/weather?type=search&station=${encodeURIComponent(val)}`);
                console.log('[World Clock] Search result:', res);
                
                // Handle various response shapes
                let station;
                if (Array.isArray(res)) {
                    station = res.length > 0 ? res[0] : null;
                } else if (res && typeof res === 'object') {
                    // Check if it's {0: {...}, 1: {...}} format
                    const items = Object.values(res).filter(item => 
                        item && typeof item === 'object' && item.icao
                    );
                    station = items.length > 0 ? items[0] : res;
                } else {
                    station = res;
                }
                
                if (!station || !station.latitude || !station.longitude) {
                    throw new Error("Airport not found in database");
                }
                
                console.log('[World Clock] Station found:', station);
                
                // Get timezone from Open-Meteo
                const tzRes = await fetchWithTimeout(
                    `https://api.open-meteo.com/v1/forecast?latitude=${station.latitude}&longitude=${station.longitude}&current=temperature_2m&timezone=auto`,
                    {}, 10000
                );
                
                if (!tzRes.ok) throw new Error("Timezone API failed");
                
                const tzData = await tzRes.json();
                console.log('[World Clock] Timezone data:', tzData);
                
                if (!tzData.timezone) {
                    throw new Error("Could not determine timezone");
                }
                
                const cityName = station.city || station.name || station.icao;
                const newCity = { 
                    n: cityName, 
                    icao: station.icao, 
                    z: tzData.timezone 
                };
                
                // Check for duplicates
                const exists = cityList.some(c => c.icao === station.icao);
                if (exists) {
                    showToast(`⚠️ ${station.icao} already in list`);
                    input.value = '';
                    return;
                }
                
                cityList.push(newCity);
                localStorage.setItem('efb_cities_v47', JSON.stringify(cityList));
                
                if (shouldBackupCities()) { 
                    await savecitiesToCloud(); 
                    showToast(`✅ ${cityName} added & backed up`); 
                } else { 
                    promptWorldClockBackup(); 
                }
                
                input.value = '';
                updateClock();
                
            } catch(e) { 
                console.error('[World Clock] Error:', e);
                showToast(`❌ Could not add ${val}. Try a valid ICAO code.`);
            } finally {
                btn.innerText = "Add";
                btn.disabled = false;
            }
        }

        async function removeCity(index) {
            if (confirm("Delete this city?")) {
                cityList.splice(index, 1);
                localStorage.setItem('efb_cities_v47', JSON.stringify(cityList));
                if (shouldBackupCities()) await savecitiesToCloud();
                updateClock();
            }
        }

        // ================================================================
        // 19b. ZULU TIME TOGGLE
        // ================================================================
        let showLocalTime = false;

        function toggleTimeDisplay() {
            if (tzMode() === 'utc' && (!stationData?.latitude || !meteoDataCache)) {
                showToast('⚠️ Search an airport first');
                return;
            }
            showLocalTime = !showLocalTime;
            updateClock();
            
            // Visual feedback
            const badge = document.getElementById('zuluTime');
            badge.style.transform = 'scale(0.95)';
            setTimeout(() => { badge.style.transform = 'scale(1)'; }, 100);
        }
    
        // ================================================================
        // 20. TOOLS — PERSONAL MINIMUMS & E6B
        // ================================================================
        // ================================================================
        // PERSONAL MINIMUMS - PROFILE BASED
        // ================================================================
        const MINS_PROFILES = {
            solo: {
                name: 'SOLO',
                minCeil: 2000,
                minVis: 5,
                maxSteady: 15,
                maxPeak: 15,
                maxGust: 5,
                maxXW: 10,
                ceilXC: 5000  // Cross-country ceiling
            },
            dual: {
                name: 'DUAL',
                minCeil: 1500,
                minVis: 3,
                maxSteady: 25,
                maxPeak: 30,
                maxGust: 10,
                maxXW: 17,
                ceilXC: 3000
            },
            kmhr: {
                name: 'KMHR',
                minCeil: 1500,      // KMHR pattern altitude considerations
                minVis: 3,          // Local area familiarity
                maxSteady: 20,      // Moderate wind tolerance
                maxPeak: 25,        // Peak wind with gust consideration
                maxGust: 8,         // Gust factor for local operations
                maxXW: 15,          // Crosswind for KMHR runways
                ceilXC: 3000,
                useAwos: true       // Flag to indicate AWOS available
            }
        };

        let activeMinsProfile = null;

        function togglePersonalMins() {
            const content = document.getElementById('minsExpandedContent');
            const icon = document.getElementById('minsExpandIcon');
            if (content.style.display === 'none') {
                content.style.display = 'block';
                icon.style.transform = 'rotate(180deg)';
            } else {
                content.style.display = 'none';
                icon.style.transform = 'rotate(0deg)';
            }
        }

        function toggleEvaInfo() {
            const content = document.getElementById('evaInfoContent');
            const icon = document.getElementById('evaInfoIcon');
            if (content.style.display === 'none') {
                content.style.display = 'block';
                icon.style.transform = 'rotate(180deg)';
            } else {
                content.style.display = 'none';
                icon.style.transform = 'rotate(0deg)';
            }
        }

        async function switchMinsProfile(profile, showOnly) {   // showOnly: the start shows the saved profile (see the end of this function)
            // Safety check - prevent crashes if profile is undefined/null
            if (!profile || typeof profile !== 'string') {
                profile = 'solo';
            }
            
            // Update button states
            const buttons = ['btnProfileSolo', 'btnProfileDual', 'btnProfileKmhr', 'btnProfileCustom'];
            buttons.forEach(id => {
                const btn = document.getElementById(id);
                if (btn) {
                    btn.style.background = 'transparent';
                    btn.style.color = 'var(--sub-text)';
                }
            });
            
            const activeBtn = document.getElementById(`btnProfile${profile.charAt(0).toUpperCase() + profile.slice(1)}`);
            if (activeBtn) {
                activeBtn.style.background = 'var(--accent)';
                activeBtn.style.color = '#fff';
            }

            // Show/hide KMHR AWOS notice
            const kmhrNotice = document.getElementById('kmhrAwosNotice');
            const currentIcao = document.getElementById('icao')?.value?.toUpperCase();
            if (kmhrNotice) {
                kmhrNotice.style.display = (profile === 'kmhr' && currentIcao === 'KMHR') ? 'block' : 'none';
            }

            // Show/hide custom inputs
            const customInputs = document.getElementById('minsCustomInputs');
            if (customInputs) {
                customInputs.style.display = profile === 'custom' ? 'block' : 'none';
            }

            // Load profile or custom
            if (profile === 'custom') {
                const saved = await Storage.get('efb_mins_custom');
                if (saved) {
                    try { activeMinsProfile = typeof saved === 'string' ? JSON.parse(saved) : saved; } catch(e) { /* keep existing profile */ }
                    document.getElementById('customMinCeil').value = activeMinsProfile.minCeil || '';
                    document.getElementById('customMinVis').value = activeMinsProfile.minVis || '';
                    document.getElementById('customMaxSteady').value = activeMinsProfile.maxSteady || '';
                    document.getElementById('customMaxPeak').value = activeMinsProfile.maxPeak || '';
                    document.getElementById('customMaxGust').value = activeMinsProfile.maxGust || '';
                    document.getElementById('customMaxXW').value = activeMinsProfile.maxXW || '';
                } else {
                    activeMinsProfile = { name: 'CUSTOM', minCeil: 1000, minVis: 3, maxSteady: 20, maxPeak: 25, maxGust: 8, maxXW: 15 };
                }
            } else {
                activeMinsProfile = MINS_PROFILES[profile];
            }

            // Saving it again at every start sent it to the cloud and undid the choice made on another device (fixed for "fastload", 5.71.0)
            if (!(showOnly && fastOn())) await Storage.set('efb_mins_active_profile', profile);
            window.__minsShown = profile;
            updateMinsDisplay();
            checkMins();
        }

        function saveCustomMins() {
            const custom = {
                name: 'CUSTOM',
                minCeil: parseFloat(document.getElementById('customMinCeil').value) || 1000,
                minVis: parseFloat(document.getElementById('customMinVis').value) || 3,
                maxSteady: parseFloat(document.getElementById('customMaxSteady').value) || 20,
                maxPeak: parseFloat(document.getElementById('customMaxPeak').value) || 25,
                maxGust: parseFloat(document.getElementById('customMaxGust').value) || 8,
                maxXW: parseFloat(document.getElementById('customMaxXW').value) || 15
            };
            Storage.set('efb_mins_custom', JSON.stringify(custom));
            activeMinsProfile = custom;
            updateMinsDisplay();
            checkMins();
            
            // Show feedback
            const btn = event.target;
            const orig = btn.innerText;
            btn.innerText = 'SAVED ✓';
            btn.style.background = 'var(--success)';
            setTimeout(() => {
                btn.innerText = orig;
                btn.style.background = 'var(--accent)';
            }, 1500);
        }

        function updateMinsDisplay() {
            if (!activeMinsProfile) return;
            if (typeof _dashRefreshRwyLines === 'function') _dashRefreshRwyLines();   // 5.47.0: the Dashboard runway lines follow the crosswind limit
            
            document.getElementById('activeMinsProfile').innerText = activeMinsProfile.name;
            document.getElementById('displayMinCeil').innerText = activeMinsProfile.minCeil;
            document.getElementById('displayMinVis').innerText = activeMinsProfile.minVis;
            document.getElementById('displayMaxSteady').innerText = activeMinsProfile.maxSteady;
            document.getElementById('displayMaxPeak').innerText = activeMinsProfile.maxPeak;
            document.getElementById('displayMaxGust').innerText = activeMinsProfile.maxGust;
            document.getElementById('displayMaxXW').innerText = activeMinsProfile.maxXW;
        }

        function checkMins() {
            try { checkMinsImpl(); } finally { try { renderGoNoGo(); } catch (e) { console.warn('[GNG]', e); } try { renderMetarAnswer(); } catch (e) { console.warn('[answer]', e); } try { renderTrendStrips(); } catch (e) {} }
        }

        // 'MAG VAR unknown' line for the cards that use the wind against a runway (true wind is used as-is then)
        function _magVarNote(rwyIdent) {
            if (!rwyIdent || getMagVar().known || typeof currentWind.dir !== 'number' || !(currentWind.spd > 0)) return '';
            return '<div style="color:var(--warn);font-size:12px;font-weight:700;margin-top:4px;">⚠ MAG VAR unknown — true wind used</div>';
        }

        // Current METAR conditions in the shape evaluateAgainstMins expects.
        // Used by checkMinsImpl and by the Go/No-Go "NOW" row.
        function currentMetarCond() {
            const rwyIdent = document.getElementById('rwySelect')?.value || '';
            let ceilFt = 9999;
            if (lastMetarObj?.clouds) {
                const c = getCeilingFt(lastMetarObj.clouds);   // same rule as the ceiling card (layers without a height skipped)
                if (c != null) ceilFt = c;
            }
            // Missing visibility / a cloud layer without a height are unknown, not 10 SM / no ceiling (the NOW row says so)
            const visRaw = visToSM(lastMetarObj?.visibility?.value, lastMetarObj?.units?.visibility);
            const visKnown = visRaw != null;
            const visSM = visKnown ? visRaw : 10;
            const ceilUnknown = !!(lastMetarObj?.clouds || []).some(c => ['BKN', 'OVC', 'VV'].includes(c.type) && (c.altitude == null || !isFinite(c.altitude)))
                && getCeilingFt(lastMetarObj.clouds) == null;
            const steady = currentWind.spd || 0;
            const gust = currentWind.gust || 0;
            return {
                rwyIdent, ceilFt, visSM, visKnown, ceilUnknown, steady, gust,
                gustFactor: gust > 0 ? (gust - steady) : 0,
                peak: Math.max(steady, gust),
                cond: { ceilFt, visSM, steady, gust, dirTrue: currentWind.dir }
            };
        }

        // Raw METAR as HTML with the tokens behind each violation wrapped in a red span.
        // Every token is escaped first; only then wrapped.
        function buildHighlightedMetarHtml(raw, violations, cur) {
            const toks = String(raw == null ? '' : raw).split(/\s+/).filter(Boolean);
            const v = violations || [];
            const badCeil = v.some(x => /^Ceiling/.test(x));
            const badVis = v.some(x => /^Visibility/.test(x));
            const badWind = v.some(x => /^(Steady wind|Peak wind|Gust factor|Crosswind)/.test(x));
            const ceilN = cur && cur.ceilFt < 9999 ? Math.round(cur.ceilFt / 100) : null;
            const red = 'color:#fff;background:var(--danger);border-radius:3px;padding:0 3px;font-weight:800;';
            let ceilDone = false, windDone = false, visDone = false;
            const flag = new Array(toks.length).fill(false);
            for (let i = 0; i < toks.length; i++) {
                const t = toks[i].toUpperCase();
                if (/^RMK$/.test(t)) break;
                if (badWind && !windDone && /^(\d{3}|VRB)\d{2,3}(G\d{2,3})?(KT|MPS|KMH)$/.test(t)) { flag[i] = true; windDone = true; continue; }
                if (badCeil && !ceilDone) {
                    const m = /^(BKN|OVC|VV)(\d{3})/.exec(t);
                    if (m && (ceilN == null || parseInt(m[2], 10) === ceilN)) { flag[i] = true; ceilDone = true; continue; }
                }
                if (badVis && !visDone) {
                    if (/^M?(\d+\/\d+|\d+)SM$/.test(t)) {
                        flag[i] = true; visDone = true;
                        if (i > 0 && /^\d$/.test(toks[i - 1]) && /^\d+\/\d+SM$/.test(t)) flag[i - 1] = true;   // "1 1/2SM"
                        continue;
                    }
                    // metric visibility (4 digits) only after the wind group, never the DDHHMMZ time
                    if (windDone || i > 2) { if (/^\d{4}$/.test(t)) { flag[i] = true; visDone = true; continue; } }
                }
            }
            return toks.map((t, i) => flag[i] ? `<span class="gng-bad" style="${red}">${escHtml(t)}</span>` : escHtml(t)).join(' ');
        }

        function checkMinsImpl() {
            const card = document.getElementById('minsCard');
            const compactStatus = document.getElementById('minsStatusCompact');
            const detailsDiv = document.getElementById('minsStatusDetails');
            const banner = document.getElementById('minBanner');
            const kmhrNotice = document.getElementById('kmhrAwosNotice');

            // Update KMHR AWOS notice visibility
            const currentIcao = document.getElementById('icao')?.value?.toUpperCase();
            if (kmhrNotice && activeMinsProfile) {
                kmhrNotice.style.display = (activeMinsProfile.name === 'KMHR' && currentIcao === 'KMHR') ? 'block' : 'none';
            }

            // If no profile selected
            if (!activeMinsProfile) {
                compactStatus.innerText = 'TAP TO SET LIMITS';
                compactStatus.style.backgroundColor = '#333';
                compactStatus.style.color = 'var(--sub-text)';
                card.style.borderLeftColor = '#555';
                banner.className = 'hidden';
                detailsDiv.innerHTML = 'Load airport data to check limits';
                return;
            }

            // If no data loaded
            if (!currentMetar || !stationData) {
                compactStatus.innerText = 'LOAD AIRPORT DATA';
                compactStatus.style.backgroundColor = '#333';
                compactStatus.style.color = 'var(--sub-text)';
                card.style.borderLeftColor = '#555';
                banner.className = 'hidden';
                detailsDiv.innerHTML = 'Select an airport to check against your minimums';
                return;
            }

            // Calculate actual conditions (shared with the Go/No-Go NOW row)
            const cur = currentMetarCond();
            const rwyIdent = cur.rwyIdent;
            const actualCeil = cur.ceilFt, actualVis = cur.visSM, actualSteady = cur.steady;
            const actualGustFactor = cur.gustFactor, actualPeak = cur.peak;

            // Check each limit (shared with the Go/No-Go timeline)
            const ev = evaluateAgainstMins(cur.cond, activeMinsProfile, rwyIdent);
            const violations = ev.violations;
            const actualXW = ev.xw;

            // Notes that qualify the verdict: unknown elements and true-wind use
            const gaps = metarGaps(lastMetarObj, currentWind.none), gap = w => gaps.find(g => g.startsWith(w));
            const xwNotes = gaps.map(g => `<div style="color:var(--warn);margin-top:4px;">• ${g[0].toUpperCase() + g.slice(1)}${/ old$/.test(g) ? '' : ' — not evaluated'}</div>`).join('')
                + _magVarNote(rwyIdent);

            // KMHR-specific note about AWOS
            const kmhrAwosNote = (activeMinsProfile.name === 'KMHR' && currentIcao === 'KMHR') 
                ? '<div style="margin-top:10px; padding:8px; background:rgba(10,132,255,0.08); border-radius:6px; font-size:12px; color:var(--accent);">💡 Live AWOS available - check for most current conditions</div>'
                : '';

            // Update UI
            if (violations.length > 0) {
                compactStatus.innerText = 'NO-GO ⛔';
                compactStatus.style.backgroundColor = 'var(--danger)';
                compactStatus.style.color = '#fff';
                card.style.borderLeftColor = 'var(--danger)';
                
                // Check if NO-GO banner is enabled in settings (use localStorage for immediate sync access)
                const bannerEnabledStr = localStorage.getItem('efb_no_go_banner_enabled');
                const bannerEnabled = bannerEnabledStr === null ? false : bannerEnabledStr === 'true';
                
                if (bannerEnabled) {
                    banner.className = '';
                    banner.innerText = `⚠️ NO-GO: ${violations.length} LIMIT${violations.length > 1 ? 'S' : ''} EXCEEDED`;
                } else {
                    banner.className = 'hidden';
                }
                
                detailsDiv.innerHTML = '<div style="color:var(--danger); font-weight:700; margin-bottom:6px;">❌ VIOLATIONS:</div>' +
                    violations.map(v => `<div style="color:var(--danger);">• ${v}</div>`).join('') +
                    xwNotes + kmhrAwosNote;
            } else {
                const tone = gaps.length ? 'var(--warn)' : 'var(--success)';   // the same verdict as gngNow()
                compactStatus.innerText = `${gaps.length ? 'MARGINAL ⚠️' : 'GO ✅'} (${activeMinsProfile.name})`;
                compactStatus.style.backgroundColor = tone;
                compactStatus.style.color = '#000';
                card.style.borderLeftColor = tone;
                banner.className = 'hidden';
                
                detailsDiv.innerHTML = `
                    <div style="color:${tone}; font-weight:700; margin-bottom:6px;">${gaps.length ? '⚠️' : '✅'} ${gaps.length || (rwyIdent && !ev.xwEvaluated) ? 'ALL EVALUATED LIMITS MET' : 'ALL LIMITS MET'}</div>
                    ${gap('ceiling') ? '' : `<div>• Ceiling: ${actualCeil === 9999 ? 'none' : actualCeil + 'ft'} (min ${activeMinsProfile.minCeil}ft)</div>`}
                    ${gap('visibility') ? '' : `<div>• Visibility: ${+(+actualVis).toFixed(2)}SM (min ${activeMinsProfile.minVis}SM)</div>`}
                    ${gap('wind') ? '' : `<div>• Steady: ${Math.round(actualSteady)}kt (max ${activeMinsProfile.maxSteady}kt)</div>
                    <div>• Peak: ${Math.round(actualPeak)}kt (max ${activeMinsProfile.maxPeak}kt)</div>
                    <div>• Gust Factor: ${Math.round(actualGustFactor)}kt (max ${activeMinsProfile.maxGust}kt)</div>
                    ${rwyIdent ? (ev.xwEvaluated ? `<div>• Crosswind: ${Math.round(actualXW)}kt (max ${activeMinsProfile.maxXW}kt)</div>` : `<div style="color:var(--warn);">• Crosswind: n/a (${currentWind.dir === 'VRB' ? 'VRB' : 'wind direction not reported'}) — not evaluated</div>`) : ''}`}
                ` + xwNotes + kmhrAwosNote;
            }
        }

        // ================================================================
        // GO / NO-GO TIMELINE (TAF checked hour by hour against personal minimums)
        // ================================================================
        let gngDepTime = null;      // 'HH:MM' in the zone in effect (efb_time_zone); null = next full hour
        let gngDuration = 2;
        let gngSelected = null;     // selected slot start (ms)
        try {
            const sd = parseInt(localStorage.getItem('efb_gng_duration'), 10);
            if (sd >= 1 && sd <= 6) gngDuration = sd;
        } catch (e) { /* storage unavailable */ }

        function gngPad(n) { return String(n).padStart(2, '0'); }
        function gngHM(d) { return fmtHM(d instanceof Date ? d.getTime() : d); }
        function gngNextHour() {
            return `${gngPad((tzParts(Date.now()).h + 1) % 24)}:00`;   // next whole hour in the zone in effect
        }
        function gngSetDep(v) { if (/^\d{2}:\d{2}$/.test(v || '')) { gngDepTime = v; gngSelected = null; renderGoNoGo(); } }
        function gngSetDur(v) {
            const n = parseInt(v, 10);
            if (!(n >= 1 && n <= 6)) return;
            gngDuration = n;
            try { syncPref('efb_gng_duration', String(n)); } catch (e) { /* ignore */ }
            renderGoNoGo();
        }
        function gngSelect(ms) { gngSelected = (gngSelected === ms) ? null : ms; renderGoNoGo(); }   // ms | 'now'
        function gngOpenMins() {
            try { togglePersonalMins(); document.getElementById('minsCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
        }

        function openGoNoGoTool() {
            setTab('tools');
            setTimeout(() => { document.getElementById('gngTool')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
        }

        // The current report against the active minimums. The GO / NO-GO tool, its label on the TAF tab and the top of the
        // METAR tab all read the verdict here, so they cannot disagree. null: no minimums set, or no report.
        function gngNow() {
            if (!activeMinsProfile || !lastMetarObj || !lastMetarObj.raw) return null;
            const cur = currentMetarCond(), ev = evaluateAgainstMins(cur.cond, activeMinsProfile, cur.rwyIdent), unknowns = metarGaps(lastMetarObj, currentWind.none);
            return { cur, ev, unknowns, st: ev.violations.length ? 'NOGO' : unknowns.length ? 'MARGINAL' : 'GO' };
        }

        // Evaluates once, then renders the full timeline into #gngTool (Tools tab)
        // and a compact tappable label into #gngCard / #gngCard2 (TAF areas).
        function renderGoNoGo() {
            const full = document.getElementById('gngTool');
            const labels = ['gngCard', 'gngCard2'].map(id => document.getElementById(id)).filter(Boolean);
            if (!full && !labels.length) return;
            const RANK = { NODATA: 0, GO: 1, MARGINAL: 2, NOGO: 3 };
            const LAB = { GO: ['GO ✅', 'var(--success)'], MARGINAL: ['MARGINAL ⚠️', 'var(--warn, #ff9f0a)'], NOGO: ['NO-GO ⛔', 'var(--danger)'], NODATA: ['no data', 'var(--sub-text)'] };
            const colors = { GO: 'var(--success)', MARGINAL: 'var(--warn, #ff9f0a)', NOGO: 'var(--danger)', NODATA: '#333' };
            const fg = { GO: '#000', MARGINAL: '#000', NOGO: '#fff', NODATA: 'var(--sub-text)' };
            const head = '';   // the Tools tab section title already names it
            const foot = '<div style="font-size:12px;color:var(--sub-text);margin-top:8px;line-height:1.4;">Planning aid only — forecasts change. Get an official briefing before flight.</div>';
            let nowBlock = '';
            const wrap = inner => `<div class="info-card" style="margin:10px 0;padding:10px;border-left:4px solid #555;">${head}${nowBlock}${inner}${foot}</div>`;
            // lab: { now: status|null, plan: status|null, range, text } -> compact label
            const put = (html, lab) => {
                if (full) full.innerHTML = html;
                if (!labels.length) return;
                lab = lab || {};
                const parts = ['🚦 GO / NO-GO'];
                if (lab.text) parts.push(lab.text);
                if (lab.now) parts.push(`NOW: ${LAB[lab.now][0]}`);
                if (lab.plan) parts.push(lab.range ? `Plan ${lab.range}: ${LAB[lab.plan][0]}` : `Plan: ${LAB[lab.plan][0]}`);
                const worst = [lab.now, lab.plan].filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'NODATA');
                const col = (lab.now || lab.plan) ? LAB[worst === 'NODATA' ? 'NODATA' : worst][1] : 'var(--sub-text)';
                const h = `<div role="button" tabindex="0" onclick="openGoNoGoTool()" style="margin:8px 0;padding:8px 10px;border-radius:8px;border:1px solid ${col};border-left:4px solid ${col};background:rgba(255,255,255,0.04);color:${col};font-size:12px;font-weight:800;cursor:pointer;display:flex;justify-content:space-between;gap:8px;"><span>${parts.join(' · ')}</span><span>›</span></div>`;
                labels.forEach(t => { t.innerHTML = h; });
            };

            if (!activeMinsProfile) {
                return put(wrap('<div style="font-size:12px;color:var(--sub-text);"><a href="#" onclick="gngOpenMins();return false;" style="color:var(--accent);">Set personal minimums to use the timeline</a></div>'), { text: 'set personal minimums' });
            }

            // NOW (METAR) row
            let nowEv = null;
            const steadyOrGust = c => (c.steady || 0) > 0 || (c.gust || 0) > 0;
            const nowR = gngNow();
            if (nowR) {
                const { cur, unknowns } = nowR, bad = nowR.st === 'NOGO', marginal = nowR.st === 'MARGINAL';
                nowEv = nowR.ev;
                const chip = bad
                    ? `<span style="display:inline-block;background:var(--danger);color:#fff;font-weight:800;font-size:12px;padding:3px 8px;border-radius:6px;">NOW: NO-GO ⛔</span>`
                    : marginal
                    ? `<span style="display:inline-block;background:var(--warn, #ff9f0a);color:#000;font-weight:800;font-size:12px;padding:3px 8px;border-radius:6px;">NOW: MARGINAL ⚠️</span>`
                    : `<span style="display:inline-block;background:var(--success);color:#000;font-weight:800;font-size:12px;padding:3px 8px;border-radius:6px;">NOW: GO ✅</span>`;
                const why = (bad ? nowEv.violations.map(v => `<div style="color:var(--danger);font-size:12px;">• NOW: ${escHtml(v)}</div>`).join('') : '')
                    + unknowns.map(u => `<div style="color:var(--warn, #ff9f0a);font-size:12px;">• NOW: ${escHtml(u)}</div>`).join('')
                    + (cur.rwyIdent && !nowEv.xwEvaluated && steadyOrGust(cur) ? `<div style="color:var(--sub-text);font-size:12px;">Crosswind: n/a (${currentWind.dir === 'VRB' ? 'VRB' : 'direction not reported'}) — not evaluated</div>` : '')
                    + _magVarNote(cur.rwyIdent);
                const ageMin = Math.floor((Date.now() - new Date(lastMetarObj.time?.dt).getTime()) / 60000);
                const ageLbl = isFinite(ageMin) && ageMin > 60 ? ` · METAR ${Math.floor(ageMin / 60)} h ${ageMin % 60} min old` : ' (METAR)';
                nowBlock = `<div style="margin-bottom:10px;padding:8px;background:rgba(255,255,255,0.04);border-radius:6px;">
                    <div style="font-size:12px;font-weight:800;letter-spacing:0.5px;color:var(--sub-text);margin-bottom:4px;">NOW${ageLbl}</div>
                    <div style="font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.6;word-break:break-word;margin-bottom:6px;">${buildHighlightedMetarHtml(lastMetarObj.raw, nowEv.violations, cur)}</div>
                    ${chip}${why ? `<div style="margin-top:6px;">${why}</div>` : ''}</div>`;
            } else {
                nowBlock = `<div style="font-size:12px;color:var(--sub-text);margin-bottom:10px;">NOW (METAR): ${_tafLoading ? 'loading…' : 'load an airport to check current conditions.'}</div>`;
            }
            const nowSt = nowR ? nowR.st : null;
            const noTafLab = { now: nowSt, text: nowEv ? 'no TAF' : 'no METAR/TAF' };
            if (!Array.isArray(tafDataCache) || tafDataCache.length === 0) {
                return put(wrap(`<div style="font-size:12px;color:var(--sub-text);">${_tafLoading ? 'Loading the forecast…' : 'No TAF for this station'}</div>`), noTafLab);
            }

            const HOUR = 3600000;
            const starts = tafDataCache.map(f => new Date(f?.start_time?.dt).getTime()).filter(isFinite);
            const ends = tafDataCache.map(f => new Date(f?.end_time?.dt).getTime()).filter(isFinite);
            if (!starts.length || !ends.length) return put(wrap('<div style="font-size:12px;color:var(--sub-text);">No TAF for this station</div>'), noTafLab);
            const validStart = Math.min(...starts), validEnd = Math.max(...ends);
            const from = Math.max(Math.floor(Date.now() / HOUR) * HOUR, Math.floor(validStart / HOUR) * HOUR);
            const rwy = document.getElementById('rwySelect')?.value || '';
            const slots = buildGoNoGoTimeline(tafDataCache, activeMinsProfile, {
                from, hours: Math.ceil((validEnd - from) / HOUR), rwyIdent: rwy, visUnits: tafUnitsCache?.visibility, windUnits: tafUnitsCache?.wind_speed
            });
            if (!slots.length) {
                return put(wrap('<div style="font-size:12px;color:var(--sub-text);">TAF validity has already ended — reload for a current forecast.</div>'), { now: nowSt, text: 'TAF expired' });
            }

            // Planned window
            const dep = gngDepTime || gngNextHour();
            const [dh, dm] = dep.split(':').map(Number);
            // Typed in the zone in effect. A time before the current hour means tomorrow (it used to stay today when up to 12 h ago: "outside the TAF validity")
            const wS = tzMsFromMinutes(dh * 60 + dm, Math.floor(Date.now() / HOUR) * HOUR), wE = wS + gngDuration * HOUR;
            const inWin = slots.filter(s => s.end.getTime() > wS && s.start.getTime() < wE && s.status !== 'NODATA');
            const label = escHtml(activeMinsProfile.name || '');
            const dayKey = ms => { const q = tzParts(ms); return q.y * 10000 + q.mo * 100 + q.d; };
            const notToday = dayKey(wS) !== dayKey(Date.now());   // e.g. "Thu 03:00–05:00" for tomorrow
            const range = `${notToday ? fmtDay(wS) + ' ' : ''}${gngHM(new Date(wS))}–${gngHM(new Date(wE))}`;
            let summary, sumColor, planSt;
            const nogo = inWin.find(s => s.status === 'NOGO');
            const marg = inWin.filter(s => s.status === 'MARGINAL');
            // Departing within the next hour: the current METAR outranks the forecast.
            const departingSoon = wS - Date.now() < HOUR && wE > Date.now();
            if (departingSoon && nowEv && nowEv.violations.length) {
                summary = `NO-GO ⛔ now (METAR) — ${escHtml(nowEv.violations[0])}`; sumColor = 'var(--danger)'; planSt = 'NOGO';
            } else if (!inWin.length) {
                summary = `Planned window ${range} is outside the TAF validity.`; sumColor = 'var(--sub-text)'; planSt = 'NODATA';
            } else if (nogo) {
                const atD = new Date(Math.max(nogo.start.getTime(), wS));
                const at = (dayKey(atD.getTime()) !== dayKey(Date.now()) ? fmtDay(atD.getTime()) + ' ' : '') + gngHM(atD);
                summary = `NO-GO ⛔ at ${at} — ${escHtml(nogo.reasons[0])}`; sumColor = 'var(--danger)'; planSt = 'NOGO';
            } else if (marg.length) {
                const t0 = marg[0].temp[0] || '';
                const ix = t0.indexOf(': ');
                const grp = ix > 0 ? t0.slice(0, ix) : 'TEMPO';
                const why = ix > 0 ? t0.slice(ix + 2) : t0;
                const mS = new Date(Math.max(marg[0].start.getTime(), wS)), mE = new Date(Math.min(marg[marg.length - 1].end.getTime(), wE));
                summary = `MARGINAL ⚠️ ${escHtml(grp)} ${notToday ? fmtDay(mS.getTime()) + ' ' : ''}${gngHM(mS)}–${gngHM(mE)} — ${escHtml(why)}`; sumColor = 'var(--warn, #ff9f0a)'; planSt = 'MARGINAL';
            } else {
                summary = `GO ✅ ${range} (${label})`; sumColor = 'var(--success)'; planSt = 'GO';
            }
            if (inWin.length && wE > validEnd) {
                summary += `<div style="font-size:12px;color:var(--sub-text);font-weight:400;margin-top:2px;">Window extends beyond the TAF (ends ${gngHM(new Date(validEnd))}).</div>`;
            }

            const controls = `
                <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px;">
                    <label style="font-size:12px;color:var(--sub-text);display:flex;align-items:center;gap:6px;">Depart (${escHtml(tzSuffix().trim())})
                        <input type="time" value="${escHtml(dep)}" onchange="gngSetDep(this.value)" style="background:#1c1c1e;color:#fff;border:1px solid #333;border-radius:6px;padding:4px 6px;font-size:13px;">
                    </label>
                    <label style="font-size:12px;color:var(--sub-text);display:flex;align-items:center;gap:6px;">Duration
                        <select onchange="gngSetDur(this.value)" style="background:#1c1c1e;color:#fff;border:1px solid #333;border-radius:6px;padding:4px 6px;font-size:13px;">
                            ${[1,2,3,4,5,6].map(n => `<option value="${n}"${n === gngDuration ? ' selected' : ''}>${n} h</option>`).join('')}
                        </select>
                    </label>
                </div>`;

            // Fit-to-width strip: every TAF hour is visible without sideways scrolling.
            // Colour bars only; hour labels every 3 h (6 h for long TAFs), a day marker
            // at local midnight, and a bracket under the planned window.
            const N = slots.length;
            const step = N > 24 ? 6 : 3;
            const cols = `repeat(${N},minmax(0,1fr))`;
            const dayFmt = d => fmtDay(d.getTime());
            let hrLbls = '', bars = '', bracket = '';
            slots.forEach((s, i) => {
                const ms = s.start.getTime();
                const tp = tzParts(ms), h = tp.h;
                const inW = s.end.getTime() > wS && s.start.getTime() < wE;
                const sel = gngSelected === ms;
                // Day marker on the first slot of a new local day (slots start on UTC hours, so in a
                // half-hour zone such as +05:30 no slot starts at exactly 00:00 local)
                const pp = i > 0 ? tzParts(slots[i - 1].start.getTime()) : null;
                const midnight = !!pp && (pp.d !== tp.d || pp.mo !== tp.mo);
                const lbl = midnight ? dayFmt(s.start) : (i % step === 0 ? gngPad(h) : '');
                hrLbls += `<div style="font-size:12px;line-height:11px;color:${midnight ? 'var(--text, #fff)' : 'var(--sub-text)'};font-weight:${midnight ? 800 : 600};white-space:nowrap;overflow:visible;">${lbl}</div>`;
                bars += `<div onclick="gngSelect(${ms})" title="${fmtHM(ms)} ${escHtml(s.status === 'NOGO' ? 'NO-GO' : s.status)}" style="height:26px;background:${colors[s.status]};cursor:pointer;box-sizing:border-box;${midnight ? 'border-left:2px solid #fff;' : ''}${sel ? 'outline:2px solid #fff;outline-offset:-2px;' : ''}"></div>`;
                bracket += `<div style="height:4px;margin-top:3px;background:${inW ? 'var(--accent, #0a84ff)' : 'transparent'};"></div>`;
            });
            let nowCell = '';
            if (nowEv) {
                const st = nowEv.violations.length ? 'NOGO' : 'GO';
                const selN = gngSelected === 'now';
                nowCell = `<div onclick="gngSelect('now')" title="NOW (METAR): ${st === 'NOGO' ? 'NO-GO' : 'GO'}" style="flex:0 0 38px;height:26px;margin-top:11px;border-radius:5px;background:${colors[st]};color:${fg[st]};font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;${selN ? 'outline:2px solid #fff;outline-offset:1px;' : ''}">NOW</div>`;
            }
            const strip = `<div style="display:flex;gap:6px;align-items:flex-start;padding:2px 0 4px;">
                ${nowCell}
                <div style="flex:1;min-width:0;">
                    <div style="display:grid;grid-template-columns:${cols};">${hrLbls}</div>
                    <div style="display:grid;grid-template-columns:${cols};gap:1px;border-radius:5px;overflow:hidden;">${bars}</div>
                    <div style="display:grid;grid-template-columns:${cols};">${bracket}</div>
                </div>
            </div>
            <div style="font-size:12px;color:var(--sub-text);margin-top:2px;">Hours in ${escHtml(tzEffective().label)} (${escHtml(tzSuffix().trim())}) · <span style="color:var(--accent, #0a84ff);">▬</span> planned window · tap a bar for details</div>`;

            let detail = '';
            const selSlot = slots.find(s => s.start.getTime() === gngSelected);
            if (gngSelected === 'now' && nowEv) {
                const lines = nowEv.violations.length
                    ? nowEv.violations.map(r => `<div style="color:var(--danger);">• ${escHtml(r)}</div>`).join('')
                    : '<div style="color:var(--success);">All limits met</div>';
                detail = `<div style="font-size:12px;margin-top:6px;padding:8px;background:rgba(255,255,255,0.04);border-radius:6px;"><div style="font-weight:700;margin-bottom:4px;">NOW (METAR) · ${nowEv.violations.length ? 'NO-GO' : 'GO'}</div>${lines}</div>`;
            } else if (selSlot) {
                const lines = [
                    ...selSlot.reasons.map(r => `<div style="color:var(--danger);">• ${escHtml(r)}</div>`),
                    ...selSlot.temp.map(r => `<div style="color:var(--warn, #ff9f0a);">• ${escHtml(r)}</div>`)
                ];
                if (!lines.length) lines.push(selSlot.status === 'NODATA' ? '<div style="color:var(--sub-text);">Outside TAF validity</div>' : '<div style="color:var(--success);">All limits met</div>');
                detail = `<div style="font-size:12px;margin-top:6px;padding:8px;background:rgba(255,255,255,0.04);border-radius:6px;"><div style="font-weight:700;margin-bottom:4px;">${gngHM(selSlot.start)}–${gngHM(selSlot.end)} · ${escHtml(selSlot.status === 'NOGO' ? 'NO-GO' : selSlot.status)}</div>${lines.join('')}</div>`;
            }

            put(wrap(`${controls}<div style="font-size:14px;font-weight:800;color:${sumColor};margin-bottom:8px;">${summary}</div>${strip}${detail}`), { now: nowSt, plan: planSt, range });
        }

        // ================================================================
        // FIGURES FIRST (5.68.0): the top of the METAR tab
        // Wind, crosswind, visibility and ceiling as large figures, then altimeter, temperature and age. With the
        // GO / NO-GO banner switched on, the verdict for the active minimums and its reasons stand above them.
        // The raw report follows unchanged. Drawn into #mAns and #mAns2.
        // ================================================================
        // GO / NO-GO on top is opt-in (Settings → Weather & units → Safety Alerts, off by default): many people only look at the
        // weather. Off: no banner, and the figures are not coloured by the personal limits either.
        function goNoGoOnTop() { try { return localStorage.getItem('efb_no_go_banner_enabled') === 'true'; } catch (e) { return false; } }
        function metarAnswerFirst() { try { return localStorage.getItem('efb_metar_first') !== 'raw'; } catch (e) { return true; } }
        function applyMetarFirst() {
            const on = metarAnswerFirst();
            ['tab-metar', 'weather-metar-pane'].forEach(id => document.getElementById(id)?.classList.toggle('ans-first', on));
            document.getElementById('metarFirstAnswer')?.classList.toggle('active-unit', on);
            document.getElementById('metarFirstRaw')?.classList.toggle('active-unit', !on);
        }
        function setMetarFirst(v) { syncPref('efb_metar_first', v === 'raw' ? 'raw' : 'answer'); applyMetarFirst(); }
        applyMetarFirst();

        // Wind as people say it, in the chosen unit: 150° 16 kt · 140° 23 G36 kt · VRB 4 kt · Calm
        function windFigure(dir, spdKt, gustKt) {
            if (spdKt == null || !isFinite(spdKt)) return 'Not reported';
            if (!(spdKt > 0) && !(gustKt > 0)) return 'Calm';
            const d = typeof dir === 'number' ? String(dir).padStart(3, '0') + '° ' : dir === 'VRB' ? 'VRB ' : '';
            return `${d}${windSpeedNum(spdKt)}${gustKt > 0 ? ' G' + windSpeedNum(gustKt) : ''} ${windUnitLabel()}`;
        }
        // Visibility as the report gives it (9 SM, 1½ SM, 6+ SM, 3,500 m), or in the unit picked in Settings.
        function visFigure(m) {
            const v = m && m.visibility ? m.visibility.value : null;
            if (v == null) return null;
            const unit = String((m.units && m.units.visibility) || 'sm').toLowerCase();
            let pref = null; try { pref = localStorage.getItem('efb_vis_unit'); } catch (e) {}
            if (pref && (pref === 'km') === (unit === 'sm')) return formatVisDisplay(visToSM(v, unit), m.visibility);
            if (unit === 'm') return v >= 9999 ? '10 km+' : `${v.toLocaleString('en-US')} m`;
            if (unit === 'km') return v >= 10 ? '10 km+' : `${v} km`;
            const r = String(m.visibility.repr == null ? '' : m.visibility.repr).trim().toUpperCase();
            if (/^P\d/.test(r)) return `${r.replace(/^P|SM$/g, '')}+ SM`;
            const w = Math.floor(v), f = { 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' }[v - w];
            return `${/^M/.test(r) ? '< ' : ''}${f ? (w || '') + f : +v.toFixed(2)} SM`;
        }
        // What the report says about the sky. 'none' = no cloud group at all: unknown, which is not the same as clear.
        function metarSky(m) {
            const layers = ((m && m.clouds) || []).filter(c => c && ['FEW', 'SCT', 'BKN', 'OVC', 'VV'].includes(c.type));
            if (layers.length) return { st: 'layers', layers };
            const body = String((m && m.raw) || '').split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0], c = /\b(CAVOK|CLR|SKC|NSC|NCD)\b/.exec(body);
            return c ? { st: 'clear', code: c[1], layers } : { st: 'none', layers };
        }
        // What a report leaves out. A limit cannot be checked against something nobody measured, so a verdict with such a gap is MARGINAL, never GO (5.71.0).
        function metarGaps(m, noWind = !metarWind(m)) {
            const out = [], sky = metarSky(m), layers = (m && m.clouds) || [];
            if (visToSM(m?.visibility?.value, m?.units?.visibility) == null) out.push('visibility not reported');
            if (sky.st === 'none') out.push('ceiling not reported');
            else if (getCeilingFt(layers) == null && layers.some(c => c && ['BKN', 'OVC', 'VV'].includes(c.type))) out.push('ceiling height not reported');
            if (noWind) out.push('wind not reported');
            const age = Date.now() - Date.parse(m?.time?.dt); if (age > 72e5) out.push(`the report is ${_ansAge(Math.floor(age / 60000))} old`);   // over 2 h (the limit of the airport finder, too): no longer the weather of now
            return out;
        }
        // Present weather in words: -RA light rain · +TSRA thunderstorm, heavy rain · VCSH showers nearby · FZFG freezing fog
        function wxWords(repr) {
            const s = String(repr || '').toUpperCase(), P = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'precipitation',
                BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PY: 'spray', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'dust storm' };
            const m = /^([+-]|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:[A-Z]{2})*)$/.exec(s);
            const ph = m ? (m[3].match(/../g) || []) : [];
            if (!m || ph.some(x => !P[x]) || (!ph.length && m[2] !== 'TS' && m[2] !== 'SH')) return s;
            const near = m[1] === 'VC' ? ' nearby' : '', deg = m[1] === '+' ? 'heavy ' : m[1] === '-' ? 'light ' : '', what = ph.map(x => P[x]).join(' and ');
            if (m[2] === 'TS') return 'thunderstorm' + near + (what ? ', ' + deg + what : '');
            if (m[2] === 'SH') return (what ? deg + what + ' showers' : 'showers') + near;
            return deg + ({ MI: 'shallow ', PR: 'partial ', BC: 'patches of ', DR: 'drifting ', BL: 'blowing ', FZ: 'freezing ' }[m[2]] || '') + what + near;
        }
        // Red: thunderstorm, funnel cloud. Amber: fog, freezing, ice, squalls. (Same groups as PRESENT WEATHER in the decoded view.)
        function wxTone(repr) { return /TS|FC/.test(repr) ? 'bad' : /FG|FZ|IC|PL|SQ/.test(repr) ? 'warn' : ''; }

        // The reasons for a NO-GO in words, most limiting groups first. Limits are set in ft, SM and kt, so the reasons use them too.
        function _ansReasons(over) {
            const by = k => over.find(o => o.k === k), out = [];
            const n = (v, lim) => { const r = Math.round(v); return r === Math.round(lim) ? +v.toFixed(1) : r.toLocaleString('en-US'); };   // 10.4 kt over a limit of 10 must not read 10
            const c = by('ceil'), v = by('vis'), x = by('xw'), s = by('steady'), p = by('peak'), g = by('gust');
            if (c) out.push(`Ceiling ${n(c.v, c.lim)} ft, your limit ${c.lim.toLocaleString('en-US')}`);
            if (v) out.push(`Visibility ${+v.v.toFixed(2)} SM, your limit ${v.lim}`);
            if (x) out.push(`Crosswind ${n(x.v, x.lim)} kt, your limit ${x.lim}`);
            if (s) out.push(`Wind ${n(s.v, s.lim)} kt, your limit ${s.lim}`);
            if (p && !(s && p.v === s.v)) out.push(`${s || currentWind.gust > currentWind.spd ? 'Gusts' : 'Wind'} ${n(p.v, p.lim)} kt, your limit ${p.lim}`);
            if (g) out.push(`Gust factor ${n(g.v, g.lim)} kt, your limit ${g.lim}`);
            return out;
        }
        function _ansAgeMin() { const t = Date.parse(lastMetarObj?.time?.dt); return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 60000)) : null; }
        const _ansAge = min => min < 100 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
        function _ansBannerHTML(sky) {
            const btn = (cls, big, lines, act) => `<button type="button" class="ma-go ${cls}" onclick="${act || 'openGoNoGoTool()'}"><b>${big}</b><span>${lines.map(escHtml).join('<br>')}</span><i aria-hidden="true">›</i></button>`;
            const r = gngNow();
            if (!r) return btn('is-none', 'GO / NO-GO', ['Set your limits to see it here'], 'openGoNoGoTool();gngOpenMins()');
            const age = _ansAgeMin(), old = age != null && age > 60 ? [`The report is ${_ansAge(age)} old`] : [];
            if (r.st === 'NOGO') {
                const why = _ansReasons(r.ev.over);
                return btn('is-nogo', 'NO-GO', [...(why.length > 3 ? [...why.slice(0, 2), `and ${why.length - 2} more limits`] : why), ...old]);
            }
            const cap = t => t.charAt(0).toUpperCase() + t.slice(1), notes = r.unknowns.map(cap);
            if (r.cur.rwyIdent && !r.ev.xwEvaluated && r.cur.peak > 0) notes.push(currentWind.dir === 'VRB' ? 'Crosswind not checked: variable wind' : 'Crosswind not checked: no wind direction');
            return r.st === 'MARGINAL' ? btn('is-marg', 'MARGINAL', [...notes, ...(r.unknowns.some(u => / old$/.test(u)) ? [] : old)]) : btn('is-go', 'GO', [`Within your ${activeMinsProfile.name || ''} limits`.replace('  ', ' '), ...notes, ...old]);
        }
        function _ansTilesHTML(m, sky) {
            const r = gngNow(), limits = goNoGoOnTop(), bad = k => !!(limits && r && r.ev.over.some(o => k.includes(o.k))), W = currentWind, tr = typeof _metarKeyTrends === 'function' ? _metarKeyTrends(m) : {};
            const trend = t => {   // better / worse than the report about 1 h (or 3 h) before, as in the old key row
                if (!t || t.trend === 'steady') return '';
                const up = t.trend === 'improving', ago = t.mins ? (t.mins >= 120 ? Math.round(t.mins / 60) + ' h' : '1 h') : '1–3 h', txt = `${up ? 'Better' : 'Worse'} than ${ago} ago`;
                return ` <span class="mk-tr ${up ? 'mk-tr-better' : 'mk-tr-worse'}" title="${txt}" aria-label="${txt}">${up ? '↗ better' : '↘ worse'}</span>`;
            };
            const tile = (cls, label, big, sub) => `<div class="ma-tile${cls ? ' ' + cls : ''}"><div class="ma-l">${label}</div><div class="ma-v">${big}</div><div class="ma-s">${sub}</div></div>`;
            const red = t => `<span class="ma-bad">${t}</span>`, amber = t => `<span class="ma-warn">${t}</span>`, fig = t => escHtml(t).replace(/ G(\d+)/, '<span class="ma-g">G$1</span>');   // 23G36: a small gap, one word
            const u = windUnitLabel(), out = [];

            // Wind
            const gf = W.gust > W.spd ? W.gust - W.spd : 0, vr = (m.wind_variable_direction || []).map(x => x && x.value).filter(x => typeof x === 'number');
            const sub1 = W.none ? 'check ATIS or AWOS' : !(W.spd > 0) && !W.gust ? 'no wind' : [gf ? (bad(['gust']) ? red(`gust factor ${windSpeedNum(gf)} ${u}`) : `gust factor ${windSpeedNum(gf)} ${u}`) : 'no gusts',
                vr.length === 2 ? `varies ${String(vr[0]).padStart(3, '0')}° to ${String(vr[1]).padStart(3, '0')}°` : '', W.dir === null ? 'direction not reported' : ''].filter(Boolean).join(', ');
            out.push(tile(W.none ? 'warn' : bad(['steady', 'peak']) ? 'bad' : '', 'Wind' + trend(W.none ? null : tr.windSpd), W.none ? 'Not reported' : fig(windFigure(W.dir, W.spd, W.gust)), sub1));

            // Crosswind on the selected runway (the limit counts the gusts, as in the GO / NO-GO tool)
            const ident = document.getElementById('rwySelect')?.value || '', lim = limits && activeMinsProfile && activeMinsProfile.maxXW > 0 ? activeMinsProfile.maxXW : 0;
            if (!ident) out.push(tile('', 'Crosswind', '–', 'no runway data'));
            else if (W.none) out.push(tile('', 'Crosswind', '–', `runway ${escHtml(ident)}`));
            else if (!(W.spd > 0) && !W.gust) out.push(tile('', 'Crosswind', 'None', `runway ${escHtml(ident)}`));
            else if (typeof W.dir !== 'number') out.push(tile('', 'Crosswind', W.dir === 'VRB' ? 'Variable' : 'Unknown', W.dir === 'VRB' ? `up to ${windSpeedNum(Math.max(W.spd, W.gust))} ${u}, from any side` : 'wind direction not reported'));
            else {
                const a = (W.dir - getMagVar().value - runwayHeadingFor(ident).magnetic) * Math.PI / 180, s = Math.sin(a), hw = Math.cos(a) * W.spd;
                const xw = windSpeedNum(Math.abs(s) * W.spd), xg = W.gust > W.spd ? windSpeedNum(Math.abs(s) * W.gust) : xw, near = lim && Math.abs(s) * Math.max(W.spd, W.gust) > lim - 3;
                out.push(tile(bad(['xw']) ? 'bad' : near ? 'warn' : '', 'Crosswind', `${xw}${xg > xw ? `<span class="ma-g">G${xg}</span>` : ''} ${u}`,
                    `${xg > 0 ? `from ${s > 0 ? 'right' : 'left'}, ` : ''}runway ${escHtml(ident)}` + (hw <= -0.5 ? '<br>' + amber(`tailwind ${windSpeedNum(-hw)} ${u}`) : '') + (getMagVar().known ? '' : '<br>' + amber('mag. variation unknown'))));
            }

            // Visibility and present weather
            const vis = visFigure(m), wx = (m.wx_codes || []).map(w => String((w && w.repr) || '')).filter(Boolean), sm = visToSM(m.visibility?.value, m.units?.visibility);
            const inSM = vis && !/SM$/.test(vis) && sm != null && sm < 6.2 ? [`${+sm.toFixed(2)} SM`] : [];   // metres: say it in the unit of the limit too
            const wxT = wx.map(c => { const t = escHtml(wxWords(c)), k = wxTone(c); return k === 'bad' ? red(t) : k === 'warn' ? amber(t) : t; });
            out.push(tile(vis ? (bad(['vis']) ? 'bad' : '') : 'warn', 'Visibility' + trend(vis ? tr.vis : null), vis ? escHtml(vis) : 'Not reported', [...inSM, ...(wxT.length ? wxT : vis ? ['no weather reported'] : ['check ATIS or AWOS'])].join(', ')));

            // Ceiling: the lowest broken or overcast layer, or vertical visibility
            const cft = getCeilingFt(m.clouds), WORD = { FEW: 'few', SCT: 'scattered', BKN: 'broken', OVC: 'overcast', VV: 'sky obscured' }, cb = /\b(?:FEW|SCT|BKN|OVC)\d{3}(CB|TCU)\b/.exec(String(m.raw || '').split(' RMK')[0]);
            const cbT = cb ? [red(cb[1] === 'CB' ? 'thunderclouds (CB)' : 'towering cumulus')] : [], has = c => c.altitude != null && isFinite(c.altitude), at = c => `${WORD[c.type]} at ${formatAltDisplay(c.altitude * 100)}`;
            if (cft != null) {
                const c = sky.layers.find(l => ['BKN', 'OVC', 'VV'].includes(l.type) && has(l)), low = sky.layers.find(l => has(l) && l.altitude * 100 < cft);
                out.push(tile(bad(['ceil']) ? 'bad' : '', 'Ceiling' + trend(tr.ceil), formatAltDisplay(cft), [WORD[c.type], ...(low ? [at(low)] : []), ...cbT].join(', ')));
            } else if (r ? r.cur.ceilUnknown : sky.layers.some(l => ['BKN', 'OVC', 'VV'].includes(l.type))) out.push(tile('warn', 'Ceiling', 'Height unknown', [WORD[(sky.layers.find(l => ['BKN', 'OVC', 'VV'].includes(l.type)) || {}).type] || 'cloud', ...cbT].join(', ')));
            else if (sky.st === 'none') out.push(tile('warn', 'Ceiling', 'Not reported', 'check ATIS or AWOS'));
            else out.push(tile('', 'Ceiling' + trend(tr.ceil), 'None', [sky.st === 'layers' ? (has(sky.layers[0]) ? at(sky.layers[0]) : WORD[sky.layers[0].type]) : { CLR: isUSAirspace(m.station || document.getElementById('icao')?.value) ? 'clear below 12,000 ft' : 'clear', SKC: 'sky clear', NSC: 'no significant cloud', NCD: 'no cloud detected', CAVOK: 'CAVOK' }[sky.code], ...cbT].join(', ')));

            // Altimeter as the report gives it, temperature / dew point, age
            const al = m.altimeter?.value, inHg = String(m.units?.altimeter || '').toLowerCase() === 'inhg' || al < 100, t = m.temperature?.value, d = m.dewpoint?.value, age = _ansAgeMin(), type = String(m.type || '').toUpperCase();
            const cell = (label, big, sub, cls) => `<div class="ma-cell${cls ? ' ' + cls : ''}"><div class="ma-l">${label}</div><div class="ma-c">${big}</div>${sub ? `<div class="ma-s">${sub}</div>` : ''}</div>`;
            const tail = cell('Altimeter', al == null ? '–' : inHg ? 'A' + Math.round(al * 100) : 'Q' + Math.round(al))
                + cell('Temp / dew point', t == null ? '–' : `${tempNum(t)} / ${d == null ? '–' : tempNum(d)} °${getTempUnit() === 'f' ? 'F' : 'C'}`, t != null && d != null && t - d <= 3 ? amber('fog risk') : '')
                + cell('Report' + (type === 'SPECI' || type === 'COR' ? ` <span class="${type === 'SPECI' ? 'ma-warn' : 'ma-info'}" title="${type === 'SPECI' ? 'Special observation: a sudden, significant change' : 'Corrected report'}">${type}</span>` : ''), age == null ? '–' : _ansAge(age) + (age < 100 ? ' old' : ''), '', age > 60 ? 'bad' : age > 45 ? 'warn' : '');
            return `<div class="ma-tiles">${out.join('')}</div><div class="ma-row">${tail}</div>`;
        }
        // state: 'load' = placeholders while an airport loads, 'none' = nothing to show; default = from the current report
        let _ansLast = null;
        function renderMetarAnswer(state) {
            const boxes = ['mAns', 'mAns2'].map(id => document.getElementById(id)).filter(Boolean);
            let html = '';
            if (state === 'load') html = (goNoGoOnTop() ? '<div class="ma-go is-none skeleton"></div>' : '') + '<div class="ma-tiles">' + ['Wind', 'Crosswind', 'Visibility', 'Ceiling'].map(l => `<div class="ma-tile"><div class="ma-l">${l}</div><div class="skeleton" style="height:22px;width:70%;margin:5px 0;"></div><div class="skeleton-text" style="width:50%;"></div></div>`).join('') + '</div>';
            else if (state !== 'none' && lastMetarObj && lastMetarObj.raw) { const sky = metarSky(lastMetarObj); html = (goNoGoOnTop() ? _ansBannerHTML(sky) : '') + _ansTilesHTML(lastMetarObj, sky); }
            else if (!state && _ansLast && /skeleton/.test(_ansLast)) return;   // still loading: keep the placeholders
            if (html === _ansLast) return;
            _ansLast = html;
            boxes.forEach(b => { b.innerHTML = html; b.setAttribute('aria-busy', state === 'load' ? 'true' : 'false'); });
            spellTell('figures');
        }

        // Share (the row under the raw METAR): briefing, print and copy on one sheet
        function openShareSheet() {
            const modal = document.getElementById('guideModal');
            if (!modal) return;
            const icao = (document.getElementById('icao')?.value || '').trim().toUpperCase();
            modal.classList.remove('cmp-open');
            document.getElementById('guideTitle').textContent = icao ? `Share ${icao}` : 'Share';
            document.getElementById('guideBody').innerHTML = '<div class="awc-links">' + [
                ['📤', 'Send a briefing', 'Station, METAR and TAF as text', 'shareBriefing()'],
                ['🖨️', 'Print', 'One page, or save it as a PDF', 'showPrintPreview()'],
                ['📋', 'Copy the METAR', 'The raw report', 'copyMetar()']
            ].map(([ic, t, d, fn]) => `<button type="button" class="awc-link" onclick="closeGuide();${fn}"><span class="awc-ic">${ic}</span><span class="awc-tx"><b>${t}</b><span>${d}</span></span><span class="awc-go" aria-hidden="true">›</span></button>`).join('') + '</div>';
            document.getElementById('guideMore').style.display = 'none';
            modal.style.display = 'block';
        }

        // Initialize on load
        window.addEventListener('DOMContentLoaded', async () => {
            const savedProfile = (await Storage.get('efb_mins_active_profile')) || 'solo';
            switchMinsProfile(savedProfile, true);
        });

        function calcE6B() {
            const uQnh  = document.getElementById('unitQnh').value;
            const uTemp = document.getElementById('unitTemp').value;
            document.getElementById('e6bQnh').placeholder  = (uQnh === 'inhg') ? "29.92" : "1013";
            document.getElementById('e6bTemp').placeholder = (uTemp === 'f') ? "59" : "15";
            document.getElementById('e6bDew').placeholder  = (uTemp === 'f') ? "50" : "10";

            let alt     = parseFloat(document.getElementById('e6bAlt').value) || 0;
            let ias     = parseFloat(document.getElementById('e6bIas').value) || 0;
            let rawQnh  = parseFloat(document.getElementById('e6bQnh').value);
            let rawTemp = parseFloat(document.getElementById('e6bTemp').value);
            let rawDew  = parseFloat(document.getElementById('e6bDew').value);

            if (isNaN(rawQnh))  rawQnh  = (uQnh === 'inhg') ? 29.92 : 1013;
            if (isNaN(rawTemp)) rawTemp = (uTemp === 'f') ? 59 : 15;

            let qnhHpa = uQnh === 'inhg' ? rawQnh * 33.8639 : rawQnh;
            let tempC  = uTemp === 'f' ? (rawTemp - 32) * 5/9 : rawTemp;
            let dewC   = isNaN(rawDew) ? null : (uTemp === 'f' ? (rawDew - 32) * 5/9 : rawDew);

            const pa      = pressureAltitudeFt(alt, qnhHpa);
            const isaTemp = 15 - (2 * (pa / 1000));
            const da      = pa + 120 * (tempC - isaTemp);
            const tas     = ias * (1 + ((alt / 1000) * 0.02));
            let cloudBase = "--", freezingLvl = "--";
            if (dewC !== null) { cloudBase = `${Math.max(0, Math.round(((tempC - dewC) / 2.5) * 1000))} ft`; }
            if (tempC > 0) { freezingLvl = `${Math.round(alt + (tempC / 2) * 1000)} ft`; } else { freezingLvl = "Surface"; }

            document.getElementById('resDA').innerText    = `${Math.round(da)} ft`;
            document.getElementById('resTAS').innerText   = `${Math.round(tas)} kt`;
            document.getElementById('resCloud').innerText = cloudBase;
            document.getElementById('resFrz').innerText   = freezingLvl;
            const daEl = document.getElementById('resDA');
            daEl.style.color = da > alt + 2000 ? "var(--warn)" : "var(--accent)";

            // Pressure Altitude
            const paEl = document.getElementById('resPA');
            if (paEl) paEl.innerText = `${Math.round(pa)} ft`;

            // ISA Deviation
            const isaDev = tempC - isaTemp;
            const isaEl  = document.getElementById('resISA');
            if (isaEl) {
                const sign = isaDev >= 0 ? '+' : '';
                isaEl.innerText = `${sign}${isaDev.toFixed(1)}°C`;
                isaEl.style.color = Math.abs(isaDev) > 15 ? 'var(--warn)' : 'var(--text)';
            }
        }

        // ================================================================
        // 20b. FORMULA EXPLANATION MODAL
        // ================================================================

        const FORMULA_CONTENT = {
            pa: {
                title: 'Pressure Altitude',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">Pressure Altitude is the altitude indicated when the altimeter is set to the standard pressure of <strong>1013.25 hPa (29.92 inHg)</strong>. It is the reference used for density altitude, TAS, and flight levels.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2;">PA = Alt + 145366.45 × (1 − (QNH / 1013.25)<sup>0.190284</sup>)</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0;">QNH in hPa (standard atmosphere; about <strong>30 ft per hPa</strong> near sea level). QNH below 1013 → PA above indicated altitude. QNH above 1013 → PA below indicated altitude.</p>`
            },
            da: {
                title: 'Density Altitude',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">Density Altitude is Pressure Altitude corrected for non-standard temperature. It represents the altitude at which current air density exists in the ISA model. High DA = aircraft performs as if at a higher altitude.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:13px;color:var(--accent);margin-bottom:14px;line-height:2.2;">ISA Temp = 15 − (2 × PA / 1000)<br>DA = PA + 120 × (OAT − ISA Temp)</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0 0 10px;"><strong>120 ft/°C</strong> is the standard approximation. Each degree above ISA adds ~120 ft of density altitude.</p><p style="color:#ff9f0a;font-size:12px;line-height:1.5;margin:0;">⚠️ METAR GO highlights DA in orange when it exceeds field elevation by more than 2,000 ft.</p>`
            },
            isa: {
                title: 'ISA Deviation',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">ISA Deviation tells you how much warmer or colder the actual air is compared to the standard atmosphere at your pressure altitude.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2.2;">ISA Temp = 15 − (2 × PA / 1000)<br>ISA Dev = OAT − ISA Temp</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;"><div style="background:#111;border-radius:8px;padding:10px;font-size:12px;"><div style="color:var(--sub-text);margin-bottom:4px;">ISA Standard</div><div style="color:#fff;font-weight:700;">SL: 15°C</div><div style="color:#fff;font-weight:700;">2,000 ft: 11°C</div><div style="color:#fff;font-weight:700;">5,000 ft: 5°C</div><div style="color:#fff;font-weight:700;">10,000 ft: −5°C</div></div><div style="background:#111;border-radius:8px;padding:10px;font-size:12px;color:var(--sub-text);line-height:1.6;"><strong style="color:#fff;">ISA+10</strong> = 10°C warmer than standard<br><br><strong style="color:#fff;">ISA−10</strong> = 10°C colder than standard</div></div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0;">Positive ISA Dev → less dense air → higher DA → reduced performance. Lapse rate: <strong>−2°C per 1,000 ft</strong>.</p>`
            },
            tas: {
                title: 'True Airspeed (TAS)',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">TAS is your actual speed through the air mass. IAS decreases relative to TAS as altitude increases because the air is less dense.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2;">TAS ≈ IAS × (1 + 0.02 × Alt / 1,000)</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0;">The <strong>2% rule</strong>: TAS increases by ~2% per 1,000 ft. At 10,000 ft, TAS is roughly 20% higher than IAS.</p>`
            },
            cloudbase: {
                title: 'Cloud Base (AGL)',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">Estimated using the temperature/dewpoint spread — the <strong>Lifted Condensation Level (LCL)</strong> approximation.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2;">Cloud Base ≈ (Temp − Dewpoint) / 2.5 × 1,000 ft</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0;"><strong>2.5°C spread = 1,000 ft AGL.</strong> Valid for surface-based convective clouds. Less accurate for stratiform layers. Requires dewpoint input.</p>`
            },
            frz: {
                title: 'Freezing Level',
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">The altitude at which temperature drops to 0°C. Above this level, liquid water droplets can freeze on contact with the aircraft.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2;">Frz Lvl ≈ Alt + (OAT / 2) × 1,000 ft</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0 0 10px;">Standard lapse rate <strong>2°C per 1,000 ft</strong>. OAT = 20°C → freezing level ~10,000 ft AGL.</p><p style="color:#ff453a;font-size:12px;margin:0;">⚠️ If OAT ≤ 0°C, freezing level is at the surface.</p>`
            }
        };

        function showFormulaModal(key) {
            const data = FORMULA_CONTENT[key];
            if (!data) return;
            const modal = document.getElementById('formula-modal');
            const sheet = document.getElementById('formula-modal-sheet');
            const body  = document.getElementById('formula-modal-body');
            if (!modal || !sheet || !body) return;
            body.innerHTML = `<div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:14px;padding-right:32px;">${data.title}</div>${data.body}`;
            modal.style.display = 'flex';
            sheet.getBoundingClientRect();
            sheet.style.transform = 'translateY(0)';
        }

        function closeFormulaModal() {
            const modal = document.getElementById('formula-modal');
            const sheet = document.getElementById('formula-modal-sheet');
            if (!modal || !sheet) return;
            sheet.style.transform = 'translateY(100%)';
            setTimeout(() => { modal.style.display = 'none'; }, 320);
        }

        // ================================================================
        // 22. SUN TIMES (NOAA Algorithm)
        // ================================================================
        function getSunTimes(lat, lon) {
            const date = new Date();
            const lw   = -lon * Math.PI / 180;
            const phi  = lat * Math.PI / 180;
            const d    = Math.floor(date.getTime() / 86400000) - 10957.5;
            const M    = (357.5291 + 0.98560028 * d) * Math.PI / 180;
            const C    = (1.9148 * Math.sin(M) + 0.0200 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * Math.PI / 180;
            const L    = (M + C + 102.9372 * Math.PI / 180 + Math.PI) % (2 * Math.PI);
            const sinDec = 0.39779 * Math.sin(L);
            const dec    = Math.asin(sinDec);
            const cosDec = Math.sqrt(1 - sinDec * sinDec);
            const y  = Math.tan(23.4397 * Math.PI / 180 / 2);
            const yy = y * y;
            const J_time = (yy * Math.sin(2 * L) - 2 * 0.01671 * Math.sin(M) + 4 * 0.01671 * yy * Math.sin(M) * Math.cos(2 * L) - 0.5 * yy * yy * Math.sin(4 * L) - 1.25 * 0.01671 * 0.01671 * Math.sin(2 * M)) * 180 / Math.PI * 4;
            const cosH = (Math.sin(-0.833 * Math.PI / 180) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * cosDec);
            if (cosH > 1 || cosH < -1) return { sunrise: "--:--", sunset: "--:--", rawRise: 0, rawSet: 0 };
            const H            = Math.acos(cosH) * 180 / Math.PI;
            const noonUTC      = 720 - 4 * lon - J_time;
            const riseMinutes  = noonUTC - H * 4;
            const setMinutes   = noonUTC + H * 4;

            function fmt(minutesUTC) {
                if (isNaN(minutesUTC)) return "--:--";
                let ts = new Date();
                ts.setUTCHours(0); ts.setUTCMinutes(0); ts.setUTCSeconds(0);
                let timeStamp = ts.getTime() + (minutesUTC * 60 * 1000);
                // Default follows efb_time_zone; a tap flips to UTC (or, when the setting is already UTC, to airport local).
                if (!showLocalSun) return fmtHM(timeStamp);
                if (tzEffective().mode !== 'utc') return fmtHM(timeStamp, { eff: { mode: 'utc', suffix: 'Z' } });
                return fmtHM(timeStamp + stationOffsetSec * 1000, { eff: { mode: 'utc', suffix: 'L' } });
            }
            return { sunrise: fmt(riseMinutes), sunset: fmt(setMinutes), rawRise: riseMinutes / 60, rawSet: setMinutes / 60 };
        }

        function toggleSunFormat() { showLocalSun = !showLocalSun; updateSunDisplay(); }

        function updateSunDisplay() {
            if (!stationData) return;
            const s = getSunTimes(stationData.latitude, stationData.longitude);
            document.getElementById('infoSun').innerText = `🌅 ${s.sunrise}  🌇 ${s.sunset}`;
        }

        // ================================================================
        // 23. FORMATTING HELPERS
        // ================================================================
        /**
         * Format a raw TAF string for display:
         *   • Inserts a newline before each TEMPO / INTER / BECMG / FM###### / PROB## (PROB30 TEMPO is one group)
         *     change-group, so the forecast reads as one period per line.
         *   • Wraps the keyword in a .taf-grp span coloured by the matching
         *     period's flight rules (from AVWX d.forecast[i].flight_rules).
         * The header line (initial conditions) is coloured by forecast[0].
         */
        function formatRawTaf(rawText, forecast) {
            if (!rawText) return 'No TAF Data';
            const escape = s => s.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
            const re = /\b(PROB\d{2}\s+(?:TEMPO|INTER)|TEMPO|INTER|BECMG|FM\d{6}|PROB\d{2})\b/g;   // PROB30 TEMPO counted as two until 5.70.0: every group after it had the colour of the next one

            // Walk forecasts in order. forecast[0] is the initial/header period;
            // each subsequent keyword maps to forecast[1], forecast[2], ...
            const periods = Array.isArray(forecast) ? forecast : [];
            const rulesOf = i => (periods[i] && periods[i].flight_rules) || null;

            let html = '';
            let lastIdx = 0;
            let nextPeriod = 1;   // next forecast index to consume on a keyword hit
            let m;
            while ((m = re.exec(rawText)) !== null) {
                // Plain text from previous boundary up to (and including a space before) the keyword
                html += escape(rawText.slice(lastIdx, m.index));
                const rules = rulesOf(nextPeriod);
                const cls   = rules ? `taf-grp taf-grp-${rules}` : 'taf-grp';
                html += `\n<span class="${cls}">${m[1]}</span>`;
                lastIdx = m.index + m[1].length;
                nextPeriod++;
            }
            html += escape(rawText.slice(lastIdx));
            return html;
        }

        function formatRawMetar(rawText) {
            if (!rawText) return "";
            let html = escHtml(rawText);
            html = html.replace(/(G\d{2,3}KT)/g, '<span style="color:var(--danger);font-weight:800;">$1</span>');
            html = html.replace(/(\s)(M?(\d\/\d|[0-2]))(SM)/g, '$1<span style="color:var(--lifr);font-weight:800;">$2$4</span>');
            html = html.replace(/(VV\d{3}|OVC00[0-4])/g, '<span style="color:var(--danger);font-weight:800;">$1</span>');
            html = html.replace(/(\s)(\+?\w*TS\w*|\+RA|\+SN|SQ|FC)(\s|$)/g, '$1<span style="color:var(--warn);font-weight:800;">$2</span>$3');
            return html;
        }

        // ================================================================
        // 24. UI HELPERS
        // ================================================================
        // ── Theme engine ──
        const THEME_CLASSES = {
            default:    null,
            cockpit:    'cockpit-dark',
            sectional:  'theme-sectional',
            ifr:        'theme-ifr',
            phosphor:   'theme-phosphor',
            contrast:   'theme-contrast',
            aurora:     'theme-aurora',
            sunset:     'theme-sunset',
            graphite:   'theme-graphite',
            daylight:   'theme-daylight',   // used by the Light appearance; not in the theme menu
            christmas:  'theme-christmas',
            newyear:    'theme-newyear',
            spellbound: 'theme-spellbound', // in testing (5.71.0): its files are in /spellbound/, see "Spellbound" below
        };

        const THEME_SWATCH_COLORS = {
            default:   '#0a84ff',
            cockpit:   '#ff2a1f',
            sectional: '#c8407f',
            ifr:       '#3fb6ff',
            phosphor:  '#39ff7a',
            contrast:  '#ffd60a',
            aurora:    'linear-gradient(135deg, #20c4b0, #6f62ff 55%, #b44fe0)',
            sunset:    'linear-gradient(135deg, #ffb347, #ff7a59 55%, #e84a78)',
            graphite:  '#ededef',
            christmas: '#d9b45a',
            newyear:   '#d4af37',
            spellbound: 'linear-gradient(135deg, #f3d59a, #c8924a 45%, #35285e)',
        };

        // Admin-hidden themes (5.42.0): 'default' can never be hidden; admins still see every theme.
        // THEME_HIDDEN_FROM (device-local): the theme the user was on when the admin hid it (5.42.1).
        const THEME_HIDDEN_FROM = 'efb_theme_hidden_from';
        function themeHidden(name) {
            if (name === 'default' || window._isAdminSession) return false;
            if (name === 'spellbound' && !featureOn('spellbound')) return true;   // in testing: only for the access codes ticked in admin → Features in testing
            let list = window._hiddenThemes;
            if (!Array.isArray(list)) {
                try { list = JSON.parse(localStorage.getItem('efb_hidden_themes_last') || '[]'); } catch (e) { list = []; }
            }
            return Array.isArray(list) && list.includes(name);
        }

        function applyThemeVisibility() {
            const sel = document.getElementById('themeSelect');
            const admin = !!window._isAdminSession;
            let hiddenList = window._hiddenThemes;
            if (!Array.isArray(hiddenList)) {
                try { hiddenList = JSON.parse(localStorage.getItem('efb_hidden_themes_last') || '[]'); } catch (e) { hiddenList = []; }
            }
            if (!Array.isArray(hiddenList)) hiddenList = [];
            if (sel) {
                // Hidden themes are taken OUT of the menu (iOS Safari ignores <option hidden> and would still list them);
                // every option is kept in window._themeOptAll so it can go back in its place.
                if (!window._themeOptAll) window._themeOptAll = [...sel.options];
                const keep = [];
                window._themeOptAll.forEach(opt => {
                    if (opt.dataset.label === undefined) opt.dataset.label = opt.textContent;
                    const unreleased = opt.value === 'newyear' && !admin && !(window.NY && window.NY.released());   // stays out of sight until 31 Dec
                    const isHidden = opt.value !== 'default' && (hiddenList.includes(opt.value) || unreleased || (opt.value === 'spellbound' && !featureOn('spellbound')));
                    opt.hidden = false; opt.disabled = false;
                    if (isHidden && !admin) { opt.textContent = opt.dataset.label; return; }
                    opt.textContent = opt.dataset.label + (isHidden ? (opt.value === 'spellbound' ? ' (testers only)' : ' (hidden)') : '');
                    keep.push(opt);
                });
                const now = [...sel.options];
                if (now.length !== keep.length || now.some((o, i) => o !== keep[i])) {
                    const v = sel.value;
                    sel.replaceChildren(...keep);
                    sel.value = keep.some(o => o.value === v) ? v : 'default';
                }
            }
            try { window.NY && window.NY.reveal(); } catch (e) {}
            if (!admin && !featureOn('spellbound')) spellForget();
            let cur = null;
            try { cur = JSON.parse(localStorage.getItem('efb_theme')); } catch (e) {}
            if (typeof cur === 'string' && themeHidden(cur)) {
                // Remember the theme the admin took away, so it comes back if the admin turns it on again.
                try { localStorage.setItem(THEME_HIDDEN_FROM, cur); } catch (e) {}
                setTheme('default');
                if (typeof showToast === 'function') showToast('Your admin turned off that theme, so the app is back on Default.');
                return;
            }
            // Admin turned it back on: restore it, unless the user picked another theme since (that clears the key).
            let from = null;
            try { from = localStorage.getItem(THEME_HIDDEN_FROM); } catch (e) {}
            if (from && THEME_CLASSES.hasOwnProperty(from) && !themeHidden(from) && (cur === 'default' || cur === null)) {
                try { localStorage.removeItem(THEME_HIDDEN_FROM); } catch (e) {}
                setTheme(from);
                const opt = (window._themeOptAll || []).find(o => o.value === from) || (sel && sel.querySelector('option[value="' + from + '"]'));
                const label = ((opt && (opt.dataset.label || opt.textContent)) || from).replace(/^[^A-Za-z]+/, '').trim();
                if (typeof showToast === 'function') showToast('Your admin turned ' + label + ' back on, so the app is using it again.');
            }
        }
        window.themeHidden = themeHidden;
        window.applyThemeVisibility = applyThemeVisibility;

        // Appearance (5.51.0): Dark = the theme as picked; Light = the Daylight look on every screen (the picked theme is
        // kept and comes back in Dark); Auto = follows the phone's light/dark setting. Seasonal themes keep their own look.
        const APPEARANCE_KEY = 'efb_appearance';
        const SEASONAL_THEMES = ['christmas', 'newyear'];
        const SEASONAL_PICK_KEY = 'efb_seasonal_pick';   // a seasonal theme the user picked from the menu ('' = none)
        // End of season (5.52.0): from 15 Jan 2027 (the phone's local date) the seasonal switches are over.
        const SEASON_END_YMD = 20270115;
        const SEASON_END_KEY = 'efb_season_end_2027';
        function _todayYmd() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
        function seasonOver() { return _todayYmd() >= SEASON_END_YMD; }
        window.seasonOver = seasonOver;
        function getAppearance() {
            let a = null;
            try { a = localStorage.getItem(APPEARANCE_KEY); } catch (e) {}
            return (a === 'light' || a === 'auto') ? a : 'dark';
        }
        function _systemLight() { try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches); } catch (e) { return false; } }
        function appearanceIsLight() { const a = getAppearance(); return a === 'light' || (a === 'auto' && _systemLight()); }
        function _pickedTheme() { let t = null; try { t = JSON.parse(localStorage.getItem('efb_theme')); } catch (e) {} return typeof t === 'string' ? t : 'default'; }
        function setAppearance(a) {
            if (a !== 'light' && a !== 'auto') a = 'dark';
            try { localStorage.setItem(APPEARANCE_KEY, a); } catch (e) {}
            if (typeof syncPref === 'function') syncPref(APPEARANCE_KEY, a);
            setTheme(_pickedTheme());
        }
        function renderAppearance() {
            const a = getAppearance(), light = appearanceIsLight(), seasonal = SEASONAL_THEMES.includes(_pickedTheme()), spell = document.body.classList.contains('theme-spellbound');
            document.querySelectorAll('#appearanceSeg button').forEach(b => { const on = b.dataset.a === a; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            const note = document.getElementById('appearanceNote');
            if (note) note.textContent = spell ? 'Spellbound has its own light: choose its paper under Spellbound options.' : a === 'dark' ? 'Dark uses the theme you pick below.'
                : (a === 'auto' ? 'Auto follows your phone\'s light or dark setting (now ' + (light ? 'light' : 'dark') + '). ' : '')
                  + (light ? (seasonal ? 'Seasonal themes keep their own look.' : 'Light mode shows the Daylight look; the theme below is used in Dark.') : 'Dark uses the theme you pick below.');
        }
        window.setAppearance = setAppearance;
        window.appearanceIsLight = appearanceIsLight;
        try { window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (getAppearance() === 'auto' || document.body.classList.contains('theme-spellbound')) setTheme(_pickedTheme()); }); } catch (e) {}

        // Spellbound (5.71.0, Features in testing): a theme with its own folder, /spellbound/ (look.css, spell.js, hall.js, pictures, lettering), downloaded only
        // when somebody picks it. It has two papers of its own, so Appearance leaves it alone: Candlelight stands on the Daylight colours, Moonlight on Graphite.
        const SPELL_PAPER = 'efb_spell_paper';   // 'candle' (default) | 'moon' | 'auto' (follows the phone's light or dark setting)
        function spellMoon() { let p = null; try { p = localStorage.getItem(SPELL_PAPER); } catch (e) {} return p === 'moon' || (p === 'auto' && !_systemLight()); }
        const spellClasses = () => spellMoon() ? ['theme-graphite', 'theme-spellbound', 'spell-moon'] : ['theme-daylight', 'theme-spellbound', 'spell-candle'];
        let _spellPick = 0;   // counts theme changes: a download that comes back after another pick changes nothing
        function spellFetch(byUser) {
            const me = _spellPick, V = '?v=' + window.APP_VERSION, sel = document.getElementById('themeSelect'), was = _pickedTheme(), one = el => new Promise((ok, no) => { el.onload = ok; el.onerror = no; document.head.appendChild(el); });
            try { if (!localStorage.getItem('efb_spell_ready')) localStorage.setItem('efb_spell_ready', 'part'); } catch (e) {}   // files of the theme are on this device from now on (spellForget below)
            const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/spellbound/look.css' + V }), js = window.SPELL ? null : Object.assign(document.createElement('script'), { src: '/spellbound/spell.js' + V });
            if (typeof showToast === 'function' && byUser) showToast('Lighting the candles…');
            Promise.all([one(link), js && one(js)]).then(() => { link.id = 'spellLook'; if (me === _spellPick) setTheme('spellbound', byUser); }, () => {
                link.remove(); if (js) js.remove(); if (sel && me === _spellPick) sel.value = was;
                if (typeof showToast === 'function' && byUser) showToast('Spellbound could not be loaded. Check your connection and pick it again.');
            });
        }
        /* The app tells the theme what happens ('metar', 'taf', 'tab', 'pane', 'figures' ...); /spellbound/spell.js answers. Does nothing without the theme. */
        function spellTell(what, x) { if (window.SPELL) { try { window.SPELL.hear(what, x); } catch (e) { console.warn('[spellbound] ' + what, e); } } }
        /* The feature was taken away from this user: free the space its files take. */
        function spellForget() {
            try {
                if (!localStorage.getItem('efb_spell_ready')) return;
                localStorage.removeItem('efb_spell_ready');
                if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith('metar-go-spell-')).forEach(k => caches.delete(k))).catch(() => {});
            } catch (e) {}
        }

        function setTheme(name, byUser) {
            if (name === 'daylight') {   // Daylight is the Light appearance, not a theme (an older choice or a synced value)
                if (typeof syncPref === 'function') syncPref(APPEARANCE_KEY, 'light'); else { try { localStorage.setItem(APPEARANCE_KEY, 'light'); } catch (e) {} }
                name = 'default';
            }
            if (!THEME_CLASSES.hasOwnProperty(name) || themeHidden(name)) name = 'default';
            _spellPick++;
            if (name === 'spellbound' && !document.getElementById('spellLook')) { spellFetch(byUser); return; }   // its files first; the look changes when they are here
            if (byUser) { try { localStorage.removeItem(THEME_HIDDEN_FROM); } catch (e) {} }   // the user picked a theme: forget the hidden one
            // A seasonal theme picked from the menu is the user's own choice: the end-of-season switch leaves it alone
            if (byUser && typeof syncPref === 'function') syncPref(SEASONAL_PICK_KEY, SEASONAL_THEMES.includes(name) ? name : '');

            // Remove all theme classes
            Object.values(THEME_CLASSES).forEach(cls => {
                if (cls) document.body.classList.remove(cls);
            });
            document.body.classList.remove('spell-candle', 'spell-moon');

            // Apply the theme class (the Daylight look instead while the appearance is Light, except for seasonal themes)
            const cls = (appearanceIsLight() && !SEASONAL_THEMES.includes(name)) ? THEME_CLASSES.daylight : THEME_CLASSES[name];
            if (name === 'spellbound') document.body.classList.add(...spellClasses()); else if (cls) document.body.classList.add(cls);
            document.documentElement.classList.toggle('spell', name === 'spellbound');
            if (window.SPELL) { try { window.SPELL.wear(name === 'spellbound'); } catch (e) { console.warn('[spellbound]', e); } }   // still loading at a start: it dresses the app itself when it is there

            // Update dropdown & swatch
            const sel = document.getElementById('themeSelect');
            if (sel) sel.value = name;
            const swatch = document.getElementById('themeSwatch');
            if (swatch) swatch.style.background = THEME_SWATCH_COLORS[name] || '#0a84ff';

            // Status bar / browser chrome colour follows the theme background
            try {
                const tc = getComputedStyle(document.body).getPropertyValue('--bg').trim();
                const meta = document.querySelector('meta[name="theme-color"]');
                if (meta && tc) meta.setAttribute('content', tc);
            } catch (e) {}

            // Persist
            const was = localStorage.getItem('efb_theme');
            Storage.set('efb_theme', name);
            // Christmas extras (decorations, options panel; a short snowfall when newly picked after launch)
            if (window.XMAS) { try { window.XMAS.onThemePicked(name === 'christmas' && was !== JSON.stringify('christmas') && document.getElementById('launchScreen')?.style.display === 'none'); } catch (e) { console.warn('[xmas]', e); } }
            // New Year extras (2027 mark, confetti, options panel; a short fireworks burst when newly picked after launch)
            if (window.NY) { try { window.NY.onThemePicked(name === 'newyear' && was !== JSON.stringify('newyear') && document.getElementById('launchScreen')?.style.display === 'none'); } catch (e) { console.warn('[newyear]', e); } }

            try { renderAppearance(); } catch (e) {}
            // Redraw wind rose if active (the card colours follow the theme)
            try { redrawWindRoses(); } catch (e) { console.warn('[rose]', e); }
        }

        async function initTheme() {
            try { await initThemeInner(); } finally { applyThemeVisibility(); }
        }

        async function initThemeInner() {
            // Migrate from old night-mode key
            const legacy = localStorage.getItem('efb_night_mode');
            const saved  = await Storage.get('efb_theme');

            if (!saved && legacy === 'true') {
                setTheme('cockpit');
                localStorage.removeItem('efb_night_mode');
                return;
            }

            // Season's switch (v5.9.11): once per user, everyone moves to the Christmas theme and gets a note
            // with a one-tap way back. The flag syncs, so another device updating later won't switch them again.
            const XMAS_SWITCH = 'efb_xmas_switch_2026';
            // New Year switch (5.43.0): once per user, 31 Dec 2026 .. 14 Jan 2027 (the phone's local date), same note as Christmas.
            // If both switches are due on one launch, only New Year applies its theme; the Christmas flag is still written.
            const NY_SWITCH = 'efb_ny_switch_2027';
            const nyDue = !!(window.NY && window.NY.inWindow()) && !themeHidden('newyear') && !(await Storage.get(NY_SWITCH));
            const xmasDue = !seasonOver() && !themeHidden('christmas') && !(await Storage.get(XMAS_SWITCH));
            const from = (saved && THEME_CLASSES.hasOwnProperty(saved)) ? saved : 'default';
            const brandNew = !saved && !localStorage.getItem('efb_onboarded');
            // End-of-season switch: once per user, on the first launch from 15 Jan 2027. Anyone still on a seasonal theme
            // the app switched them to goes back to the theme they had before the Christmas switch (Default if unknown),
            // with a short message. A seasonal theme they picked from the menu themselves is left alone. The flag syncs.
            if (seasonOver() && !(await Storage.get(SEASON_END_KEY))) {
                let picked = null; try { picked = localStorage.getItem(SEASONAL_PICK_KEY); } catch (e) {}
                if (SEASONAL_THEMES.includes(saved) && picked !== saved) {
                    const xf = await Storage.get(XMAS_SWITCH), nf = await Storage.get(NY_SWITCH);
                    const ok = t => typeof t === 'string' && THEME_CLASSES.hasOwnProperty(t) && t !== 'daylight' && !SEASONAL_THEMES.includes(t) && !themeHidden(t);
                    const to = ok(xf && xf.from) ? xf.from : ok(nf && nf.from) ? nf.from : 'default';
                    Storage.set(SEASON_END_KEY, { from: saved, to, at: Date.now() });
                    setTheme(to);
                    _seasonEndNote(to);
                    return;
                }
                Storage.set(SEASON_END_KEY, { from: saved || null, to: null, at: Date.now() });   // nothing to switch; never check again
            }
            if (nyDue) {
                if (xmasDue) Storage.set(XMAS_SWITCH, { from, at: Date.now() });
                Storage.set(NY_SWITCH, { from, at: Date.now() });
                setTheme('newyear');
                if (from !== 'newyear' && !brandNew && window.NY) { try { window.NY.noteSwitch(from); } catch (e) { console.warn('[newyear]', e); } }
                return;
            }
            if (xmasDue) {
                Storage.set(XMAS_SWITCH, { from, at: Date.now() });
                setTheme('christmas');
                if (from !== 'christmas' && !brandNew && window.XMAS) { try { window.XMAS.noteSwitch(from); } catch (e) { console.warn('[xmas]', e); } }
                return;
            }

            setTheme(saved || 'default');
        }

        // Message after the end-of-season switch, once the launch screen has gone
        function _seasonEndNote(to) {
            const opt = document.querySelector('#themeSelect option[value="' + to + '"]');
            const name = opt ? opt.textContent.replace(/^[^A-Za-z]+/, '').trim() : 'Default';
            let tries = 0;
            const show = () => {
                const ls = document.getElementById('launchScreen');
                if (ls && ls.style.display !== 'none' && tries++ < 60) return setTimeout(show, 300);
                if (typeof showToast === 'function') showToast('The holiday season is over: your theme is back to ' + name + '. Pick any theme in ⚙ Settings & Help → Look & feel.', 6000);
            };
            setTimeout(show, 300);
        }

        // ================================================================
        // WEATHER MAP — Windy iframe embed + ADS-B traffic toggle
        // ================================================================
        let _windyMode        = 'weather';
        let _windyActiveLayer = 'wind';
        let _windyLevel       = 'surface';

        function _setWindyHeight() {
            const iframe   = document.getElementById('windyMap');
            const ctrlsEl  = document.getElementById('mapWeatherCtrls');
            const modeBar  = document.querySelector('.map-mode-bar');
            if (!iframe) return;
            const ctrlsH  = ctrlsEl ? ctrlsEl.offsetHeight : 100;
            const modeH   = modeBar ? modeBar.offsetHeight : 36;
            const top     = iframe.getBoundingClientRect().top;
            const avail   = window.innerHeight - top - ctrlsH;
            iframe.style.height = Math.max(200, avail) + 'px';
        }

        function _buildWindyUrl(layer, level, lat, lon) {
            return `https://embed.windy.com/embed2.html?lat=${lat}&lon=${lon}&zoom=7&level=${level}&overlay=${layer}&product=ecmwf&menu=&message=true&marker=true&calendar=now&pressure=true&type=map&location=coordinates&detail=&metricWind=kt&metricTemp=%C2%B0C&radarRange=-1`;
        }

        function _buildTrafficUrl(lat, lon) {
            return `https://globe.adsbexchange.com/?lat=${lat}&lon=${lon}&zoom=9`;
        }

        function initWindyMap() {
            const iframe = document.getElementById('windyMap');
            if (!iframe) return;
            _setWindyHeight();
            const lat = stationData?.latitude  ?? 20;
            const lon = stationData?.longitude ?? 0;
            iframe.src = _windyMode === 'traffic'
                ? _buildTrafficUrl(lat, lon)
                : _buildWindyUrl(_windyActiveLayer, _windyLevel, lat, lon);
        }

        function recenterWindyMap() { initWindyMap(); }

        function setMapMode(mode) {
            if (mode !== 'traffic') mode = 'weather';   // WEBCAMS mode moved to the Dashboard map bar (v5.9.1)
            _windyMode = mode;
            document.querySelectorAll('.map-mode-btn').forEach(b =>
                b.classList.toggle('active', b.id === 'modeBtn-' + mode));
            const ctrls  = document.getElementById('mapWeatherCtrls');
            const iframe = document.getElementById('windyMap');
            if (ctrls)  ctrls.style.display  = (mode === 'weather') ? '' : 'none';
            if (iframe) iframe.style.display = 'block';
            initWindyMap();
        }

        function setWindyLayer(layer) {
            _windyActiveLayer = layer;
            document.querySelectorAll('.map-layer-btn').forEach(b =>
                b.classList.toggle('active', b.id === 'layerBtn-' + layer));
            const iframe = document.getElementById('windyMap');
            if (!iframe) return;
            try {
                const url = new URL(iframe.src);
                url.searchParams.set('overlay', layer);
                iframe.src = url.toString();
            } catch (_) {}
        }

        function setWindyLevel(level) {
            _windyLevel = level;
            document.querySelectorAll('.map-level-btn').forEach(b =>
                b.classList.toggle('active', b.id === 'levelBtn-' + level));
            const iframe = document.getElementById('windyMap');
            if (!iframe) return;
            try {
                const url = new URL(iframe.src);
                url.searchParams.set('level', level);
                iframe.src = url.toString();
            } catch (_) {}
        }

        function _updateLayerBtns(active) {
            document.querySelectorAll('.map-layer-btn').forEach(btn =>
                btn.classList.toggle('active', btn.id === 'layerBtn-' + active));
        }

        window.addEventListener('resize', _setWindyHeight);

        // METAR and TAF on one page (5.68.0; wxPair() in core.js decides): #wxPair holds the two tabs, #tab-weather the two panes, and the
        // class wx-pair lays them out side by side. "TAF" then opens the shared page; the one asked for last is shown again on a narrower screen.
        let _wxAsked = 'metar', _wxPane = 'metar';
        const _tabPage = name => document.getElementById(name === 'metar' && wxPair() ? 'wxPair' : 'tab-' + name);   // the element that moves when swiping
        function wxPairSync() {
            const cur = document.querySelector('.view-section.active')?.id;
            if (cur === 'tab-metar' || cur === 'tab-taf') setTab(_wxAsked);
            switchWeatherPane(_wxPane);
        }

        function setTab(name) {
                    // 5.61.0: SETTINGS and HELP are no longer tabs; the old calls open the Settings & Help hub (help = the User guide page)
                    if (name === 'settings') { if (typeof openSettingsHub === 'function') openSettingsHub(); return; }
                    if (name === 'help') { if (typeof openSettingsPage === 'function') openSettingsPage('guide'); return; }
                    if (name !== 'dashboard') { if (typeof mapFullscreen === 'function') mapFullscreen(false); if (_dashArrange) toggleDashArrange(false); if (_dashAdding) dashAdd(false); }
                    // Scroll content area back to top on every tab switch
                    const scroller = document.getElementById('content-scroll');
                    if (scroller) scroller.scrollTop = 0;
                    // Map tab needs scroll locked so touch events reach Windy
                    if (scroller) scroller.style.overflow = (name === 'map') ? 'hidden' : '';

                    if (name === 'metar' || name === 'taf') { _wxAsked = name; if (wxPair()) name = 'metar'; }
                    const pair = name === 'metar' && wxPair(), wx = document.getElementById('wxPair');
                    if (wx) { wx.classList.remove('swipe-in', 'swipe-committed'); wx.classList.toggle('wx-pair', pair); }
                    document.querySelectorAll('.view-section').forEach(el => {
                        el.classList.remove('active', 'swipe-in', 'swipe-committed');   // swipe markers (5.54.0) only last while the page is shown
                        el.style.display = '';
                    });
                    document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
                    const targetSection = document.getElementById('tab-' + name);
                    if (targetSection) {
                        targetSection.classList.remove('hidden');
                        targetSection.classList.add('active');
                    }
                    document.querySelectorAll('.tab').forEach(t => {
                        if (t.getAttribute('onclick')?.includes("'" + name + "'")) {
                            t.classList.add('active');
                            // ← ADD THIS: scroll tab pill into view on mobile
                            t.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                        }

                    });
                    if (name === 'learn' && typeof _learnBestBadges === 'function') _learnBestBadges();
                    if (name === 'world') updateClock();
                    if (name === 'map')   setTimeout(() => initWindyMap(), 50);
                    if ((name === 'taf' || pair) && meteoDataCache) setTimeout(() => drawMeteogram(meteoDataCache), 50);
                    // Redraw wind rose after tab is visible — iOS Safari discards canvas draws on hidden elements
                    if (name === 'metar') setTimeout(() => { if (document.getElementById('rwySelect').value) drawWindRose(); }, 50);
                    if (name === 'weather') setTimeout(() => {
                        if (document.getElementById('rwySelect').value) drawWindRose();
                        drawWindRoseOnCanvas('windRose2');
                    }, 50);
                    // Poll the per-user API-usage chip only while the dashboard
                    // is visible — no point refreshing it on a hidden pane.
                    if (typeof startUsageChipPolling === 'function' && typeof stopUsageChipPolling === 'function') {
                        if (name === 'dashboard') startUsageChipPolling();
                        else                      stopUsageChipPolling();
                    }
                    spellTell('tab', name);
                }

        async function checkMultiDashboardEnabled() {
                    const enabled = await Storage.get('efb_multi_dashboard_enabled', false);
                    const toggle = document.getElementById('toggleMultiDashboard');
                    if (toggle) toggle.checked = !!enabled;
                    applyDashboardMode(!!enabled);
                    if (enabled) {
                        await loadMultiAirports();
                        if (multiRefreshInterval) clearInterval(multiRefreshInterval);
                        if (multiAirports.length > 0) {
                            /* no periodic refresh: open / reopen / manual only */
                        }
                    }
                }

        async function checkNoGoBannerEnabled() {
                    const enabled = await Storage.get('efb_no_go_banner_enabled', false); // Default to false
                    const toggle = document.getElementById('toggleNoGoBanner');
                    if (toggle) toggle.checked = !!enabled;
                }
        
        async function toggleMultiDashboard() {
            const toggle  = document.getElementById('toggleMultiDashboard');
            const enabled = toggle?.checked || false;
            await Storage.set('efb_multi_dashboard_enabled', enabled);
            applyDashboardMode(enabled);
            if (enabled) {
                setTab('dashboard');
                await loadMultiAirports();
                showToast('📊 Dashboard enabled');
                if (!multiRefreshInterval && multiAirports.length > 0) {
                    /* no periodic refresh: open / reopen / manual only */
                }
            } else {
                setTab('metar');
                if (multiRefreshInterval) {
                    clearInterval(multiRefreshInterval);
                    multiRefreshInterval = null;
                }
                showToast('Dashboard disabled');
            }
        
            // Redraw wind rose onto the correct canvas after tab switch settles
            if (stationData) {
                setTimeout(() => {
                    drawWindRose();
                    renderRunwaysComplex();
                }, 100);
            }
        }

        // Crosswind limit arcs on the wind rose (5.46.0): Settings → Weather, off by default, synced like the NO-GO banner
        function _roseArcsOn() {
            try { return JSON.parse(localStorage.getItem('efb_rose_arcs') || 'false') === true; } catch (e) { return false; }
        }
        async function checkRoseArcsEnabled() {
            const t = document.getElementById('toggleRoseArcs');
            if (t) t.checked = _roseArcsOn();
        }
        async function toggleRoseArcs() {
            const on = !!document.getElementById('toggleRoseArcs')?.checked;
            await Storage.set('efb_rose_arcs', on);
            if (typeof redrawWindRoses === 'function') redrawWindRoses();
        }

        async function toggleNoGoBanner() {
            const toggle  = document.getElementById('toggleNoGoBanner');
            const enabled = toggle?.checked || false;
            const banner  = document.getElementById('minBanner');
            
            // Write to both Storage (cloud/IndexedDB) AND localStorage so
            // the synchronous checkMins() read is always in sync
            await Storage.set('efb_no_go_banner_enabled', enabled);
            
            // Immediately update banner visibility
            if (banner) {
                if (enabled) {
                    // Re-check minimums to show banner if needed
                    if (typeof checkMins === 'function') {
                        checkMins();
                    }
                } else {
                    // Immediately hide banner
                    banner.className = 'hidden';
                    renderMetarAnswer();
                }
            }
            
            showToast(enabled ? 'GO / NO-GO banner on' : 'GO / NO-GO banner off');
        }
    
        function applyDashboardMode(enabled) {
            const tabMetar     = document.getElementById('tabMetar');
            const tabTaf       = document.getElementById('tabTaf');
            const tabDashboard = document.getElementById('tabDashboard');
            const tabWeather   = document.getElementById('tabWeather');
        
            if (enabled) {
                tabMetar?.classList.add('hidden');
                tabTaf?.classList.add('hidden');
                tabDashboard?.classList.remove('hidden');
                tabWeather?.classList.remove('hidden');
            } else {
                tabMetar?.classList.remove('hidden');
                tabTaf?.classList.remove('hidden');
                tabDashboard?.classList.add('hidden');
                tabWeather?.classList.add('hidden');
            }
            if (typeof applyTabPrefs === 'function') applyTabPrefs();   // tab list labels follow the mode
            // ── NEW: show/hide Dashboard Card Style section in Settings ──
            const cardSection = document.getElementById('dashCardStyleSection');
            if (cardSection) {
                enabled
                    ? cardSection.classList.remove('hidden')
                    : cardSection.classList.add('hidden');
            }
            // Show/hide Custom Groups section in Settings (and refresh its list)
            const cgSection = document.getElementById('dashCustomGroupsSection');
            if (cgSection) {
                enabled
                    ? cgSection.classList.remove('hidden')
                    : cgSection.classList.add('hidden');
                if (enabled && typeof renderCustomGroupsSettings === 'function') {
                    renderCustomGroupsSettings();
                }
            }
            
        }
        
        function switchWeatherPane(pane) {
            const panes = {
                metar: [document.getElementById('weather-metar-pane'), document.getElementById('pillMetar')],
                taf:   [document.getElementById('weather-taf-pane'),   document.getElementById('pillTaf')],
                mos:   [document.getElementById('weather-mos-pane'),   document.getElementById('pillMos')],
                trend: [document.getElementById('weather-trend-pane'), document.getElementById('pillTrend')],
                winds: [document.getElementById('weather-winds-pane'), document.getElementById('pillWinds')],
            };
            if (!panes.metar[0] || !panes.taf[0]) return;
            if (!panes[pane]) pane = 'metar';
            _wxPane = pane;
            const pair = wxPair() && (pane === 'metar' || pane === 'taf');   // side by side (5.68.0): one pill, both panes
            document.getElementById('tab-weather').classList.toggle('wx-pair', pair);
            for (const [name, [el, pill]] of Object.entries(panes)) {
                if (el) el.style.display = name === pane || (pair && (name === 'metar' || name === 'taf')) ? '' : 'none';
                if (pill) pill.classList.toggle('active', name === (pair ? 'metar' : pane));
            }
            if (pair && document.getElementById('rwySelect')?.value) setTimeout(() => drawWindRoseOnCanvas('windRose2'), 50);
            // The canvas has no size while hidden; redraw once it's visible.
            try { renderTrendStrips(); } catch (e) {}
            if (pane === 'trend' && meteoDataCache) setTimeout(() => drawMeteogram(meteoDataCache, 'meteoCanvas2'), 120);
            if (pane === 'trend' && !meteoDataCache && typeof ensureMeteogram === 'function') ensureMeteogram();
            if (pane === 'winds' && typeof ensureWindsGrid === 'function') ensureWindsGrid();
            spellTell('pane', pane);
        }

        // D-ATIS pane removed (v5.7.13); the Weather tab now shows 24H TREND in its place.

        // Mirror all METAR/TAF render calls to the weather tab duplicates
        function mirrorToWeatherTab() {
            const enabled = document.getElementById('toggleMultiDashboard')?.checked;
            if (!enabled) return;
        
            // Mirror simple text fields
            const mirrors = [
                ['mWind','mWind2'], ['mVis','mVis2'], ['mCeil','mCeil2'],
                ['mAlt','mAlt2'], ['mTempC','mTempC2'], ['mTempF','mTempF2'],
                ['mAge','mAge2'], ['mSpread','mSpread2'], ['mHumidity','mHumidity2'],
                ['mWx','mWx2'], ['mSpeciBadge','mSpeciBadge2'],
                ['rawMetar','rawMetar2'], ['rawTaf','rawTaf2'],
                ['frMessage','frMessage2'], ['labelCeilVal','labelCeilVal2'],
                ['labelVisVal','labelVisVal2'], ['tafIssued','tafIssued2'], ['tafIssuedLine','tafIssuedLine2']
            ];
            mirrors.forEach(([orig, copy]) => {
                const o = document.getElementById(orig);
                const c = document.getElementById(copy);
                if (o && c) { c.innerHTML = o.innerHTML; c.style.cssText = o.style.cssText; }
            });
        
            // Mirror gauge widths and colors
            const gauges = [['gaugeCeil','gaugeCeil2'],['gaugeVis','gaugeVis2']];
            gauges.forEach(([orig, copy]) => {
                const o = document.getElementById(orig);
                const c = document.getElementById(copy);
                if (o && c) { c.style.width = o.style.width; c.style.backgroundColor = o.style.backgroundColor; }
            });
        
            // Mirror sky layers
            const sky1 = document.getElementById('skyLayersContainer');
            const sky2 = document.getElementById('skyLayersContainer2');
            if (sky1 && sky2) sky2.innerHTML = sky1.innerHTML;
        
            // Mirror runway select
            const r1 = document.getElementById('rwySelect');
            const r2 = document.getElementById('rwySelect2');
            if (r1 && r2) { r2.innerHTML = r1.innerHTML; r2.value = r1.value; }
        
            // Mirror AWOS button
            const b1 = document.getElementById('btnFetchLive');
            const b2 = document.getElementById('btnFetchLive2');
            if (b1 && b2) { b2.className = b1.className; }
        
            // Mirror TAF detail card
            const tafFields = [['tdTime','tdTime2'],['tdType','tdType2'],
                               ['tdWind','tdWind2'],['tdVis','tdVis2'],
                               ['tdWx','tdWx2'],['tdCloud','tdCloud2'],
                               ['tafBar','tafBar2'],['tafAxis','tafAxis2'],
                               ['tafSkyStrip','tafSkyStrip2']];
            tafFields.forEach(([orig, copy]) => {
                const o = document.getElementById(orig);
                const c = document.getElementById(copy);
                if (o && c) { c.innerHTML = o.innerHTML; c.style.cssText = o.style.cssText; }
            });

            // Mirror TAF needle (NOW indicator)
            const needle1 = document.getElementById('tafNeedle');
            const needle2 = document.getElementById('tafNeedle2');
            if (needle1 && needle2) {
                needle2.style.display = needle1.style.display;
                needle2.style.left    = needle1.style.left;
            }
            
            // Mirror wind rose values
            ['valHW','valXW'].forEach(id => {
                const o = document.getElementById(id);
                const c = document.getElementById(id + '2');
                if (o && c) { c.innerHTML = o.innerHTML; c.style.color = o.style.color; }
            });
        
            // Redraw wind rose on weather tab canvas
            const r2sel = document.getElementById('rwySelect2');
            if (r2sel) drawWindRoseOnCanvas('windRose2');
        }
    
        function updateHeaderCat(status, colorClass) {
            const badge = document.getElementById('headerCat');
            badge.innerText = status; badge.className = 'badge badge-cat ' + colorClass;
        }

        function toggleClearBtn() {
            const val = document.getElementById('icao').value;
            document.getElementById('clearBtn').style.display = val ? 'block' : 'none';
        }

        function clearSearch() {
            const el = document.getElementById('icao');
            el.value = '';
            el.focus();
            if (_find.el === el) findInput(); else toggleClearBtn();
        }

        // ================================================================
        // FIND AN AIRPORT (5.68.0): the search field takes a code or part of a name
        // A tap selects the old code and opens a list: recent and favourite airports, then the dashboard, with the category
        // and wind already on this device. Typing filters those and the built-in airport list at once. The server is asked
        // only for words of 3 letters or more, after a short pause; secureFetch and the server both keep the answer a day.
        // The dashboard's Add field uses the same list (_find.add).
        // ================================================================
        const _find = { el: null, add: false, prev: '', typed: false, rows: [], at: -1, moved: false, timer: 0, asked: {}, far: {}, info: new Map() };
        const airportShortName = n => String(n || '').replace(/\bInternational\b/g, 'Intl').replace(/\s+Airport(?=\s*\(|\s*$)/i, '').trim();
        // Wind of any METAR in kt: {dir: 150 | 'VRB' | null, spd, gust}; null when the report has none
        function metarWind(m) {
            if (!m || !m.wind_speed || m.wind_speed.value == null) return null;
            const u = m.units?.wind_speed, d = m.wind_direction?.value;
            return { dir: m.wind_direction?.repr === 'VRB' ? 'VRB' : d != null && isFinite(Number(d)) ? Number(d) : null, spd: windToKt(m.wind_speed.value, u) ?? 0, gust: windToKt(m.wind_gust?.value ?? null, u) || 0 };
        }
        function _windShort(w) {   // 150/16 · 200/17G29 · VRB/4 · calm
            if (!w) return '';
            if (!(w.spd > 0) && !(w.gust > 0)) return 'calm';
            return `${w.dir == null ? '---' : w.dir === 'VRB' ? 'VRB' : String(w.dir).padStart(3, '0')}/${windSpeedNum(w.spd)}${w.gust > w.spd ? 'G' + windSpeedNum(w.gust) : ''}${windUnitLabel() === 'kt' ? '' : ' ' + windUnitLabel()}`;
        }
        // Upper case without accents and punctuation, with the place of every letter in the original text (for the highlight)
        function _findNorm(t) {
            let s = ''; const at = []; t = String(t || '');
            for (let i = 0; i < t.length; i++) for (const ch of t[i].normalize('NFD').toUpperCase()) {
                const c = /[\p{L}\p{N}]/u.test(ch) ? ch : /['’.\u0300-\u036f]/.test(ch) ? '' : ' ';
                if (c) { s += c; at.push(i); }
            }
            return { s, at };
        }
        function _findMark(text, q) {
            const n = _findNorm(text); let i = (' ' + n.s).indexOf(' ' + q); if (i < 0) i = n.s.indexOf(q);
            if (!q || i < 0) return escHtml(text);
            const a = n.at[i], b = n.at[i + q.length - 1] + 1;
            return escHtml(text.slice(0, a)) + '<mark>' + escHtml(text.slice(a, b)) + '</mark>' + escHtml(text.slice(b));
        }
        function _findInfo(id) {   // what this device already knows about an airport
            if (_find.info.has(id)) return _find.info.get(id);
            const saved = t => { try { return JSON.parse(localStorage.getItem(`cache_/api/weather?type=${t}&station=${id}`) || 'null')?.data || null; } catch (e) { return null; } };
            const c = (typeof multiDataCache === 'object' && multiDataCache && multiDataCache[id]) || null, s = saved('station'), f = _find.far[id], db = (typeof AIRPORT_DB !== 'undefined' ? AIRPORT_DB : []).find(a => a.ic === id);
            const m = (c && c.metar) || saved('metar'), now = !!(m && m.time && Date.now() - Date.parse(m.time.dt) < 2 * 3600000);   // older weather is not shown as if it were current
            const i = { id, iata: (c && c.stationIata) || (s && s.iata) || (f && f.iata) || (db && db.ia) || '', name: airportShortName((c && c.stationName !== id && c.stationName) || (s && s.name) || (f && f.name) || (db && db.name) || ''),
                city: (s && s.city) || (f && f.city) || '', cat: (now && m.flight_rules) || '', wind: now ? metarWind(m) : null };
            _find.info.set(id, i);
            return i;
        }
        function _findScore(q, c) {   // how well an airport fits the typed text; 0 = not at all
            const id = c.id, ia = c.iata || '', n = _findNorm(c.name).s, ci = _findNorm(c.city).s, word = (t, w) => (' ' + t).includes(' ' + w), parts = q.split(' ').filter(Boolean);
            if (q === id) return 100;
            if (q.length === 3 && (q === ia || (id[0] === 'K' && q === id.slice(1)))) return 95;
            if (/^[A-Z0-9]{2,4}$/.test(q) && id.startsWith(q)) return 80;
            if (n.startsWith(q)) return 70;
            if (word(n, q)) return 60;
            if (ci && word(ci, q)) return 50;
            if (parts.length > 1 && parts.every(w => word(`${n} ${ci} ${id} ${ia}`, w))) return 40;
            if (q.length > 2 && n.includes(q)) return 30;
            return /^[A-Z0-9]{2,3}$/.test(q) && (id.includes(q) || ia.startsWith(q)) ? 20 : 0;
        }
        const _findText = () => _find.typed ? _findNorm(_find.el.value).s.replace(/\s+/g, ' ').trim() : '';
        function _findLists() {
            const cur = _find.add ? '' : _find.prev.trim().toUpperCase(), dash = document.getElementById('toggleMultiDashboard')?.checked && Array.isArray(multiAirports) ? multiAirports.map(x => String(x).toUpperCase()) : [];
            let hist = []; try { hist = JSON.parse(localStorage.getItem('efb_history')) || []; } catch (e) {}
            const favs = getFavorites().map(x => String(x).toUpperCase()), skip = x => x !== cur && !(_find.add && dash.includes(x));
            return { dash, favs: favs.filter(skip), recent: (Array.isArray(hist) ? hist : []).map(x => String(x).toUpperCase()).filter(x => skip(x) && !favs.includes(x)) };
        }
        function _findMatches(q) {
            const L = _findLists(), cand = new Map(), add = i => { if (i.id && !cand.has(i.id)) cand.set(i.id, i); }, mine = new Set([...L.dash, ...L.favs, ...L.recent]);
            mine.forEach(id => add(_findInfo(id)));
            Object.values(_find.far).forEach(add);
            (typeof AIRPORT_DB !== 'undefined' ? AIRPORT_DB : []).forEach(a => add({ id: a.ic, iata: a.ia, name: airportShortName(a.name), city: '' }));
            const told = Array.isArray(_find.asked[q]) ? _find.asked[q] : [];   // the server's answer for this word, in its order
            const all = [...cand.values()].filter(c => !(_find.add && L.dash.includes(c.id))).map(c => ({ id: c.id, score: _findScore(q, c) }));
            let out = all.filter(c => c.score); if (!out.length) out = all.filter(c => told.includes(c.id)).map(c => ({ ...c, score: 10 }));   // only the server saw a likeness (a typing slip): better than nothing
            out.sort((a, b) => b.score - a.score || mine.has(b.id) - mine.has(a.id) || told.indexOf(a.id) - told.indexOf(b.id));
            if (_find.shown && _find.shown.q === q) {   // the server's names arrived: lines already on screen keep their place (only an exact code goes on top)
                const at = c => { const i = _find.shown.ids.indexOf(c.id); return i < 0 ? 999 : i; };
                out.sort((a, b) => (b.score >= 95) - (a.score >= 95) || at(a) - at(b));
            }
            const rows = out.slice(0, 14), nameHit = rows[0] && rows[0].score >= 40 && rows[0].score < 80;
            if (/^[A-Z0-9]{4}$/.test(q) && !rows.some(r => r.id === q) && !(_find.add && L.dash.includes(q))) rows[nameHit ? 'push' : 'unshift']({ id: q, score: nameHit ? 1 : 90, code: true });   // a code this device does not know
            return rows;
        }
        const _findCode = () => { const v = (_find.el?.value || '').trim().toUpperCase(); return /^[A-Z0-9]{3,4}$/.test(v) ? v : ''; };
        const _findKnown = v => !!v && typeof FREQ_DB !== 'undefined' && !!FREQ_DB[v];
        const _findName = r => !!r && r.score >= 40 && r.score < 80;   // fits by name or city, not only by letters of its code
        function _findTarget() {   // the line Enter takes, -1 = none
            const r = _find.rows, v = _findCode();
            if (_find.moved || !_find.typed) return _find.moved ? _find.at : -1;
            if (r[0] && r[0].score >= 90) return 0;
            if (_findKnown(v)) return r.findIndex(x => x.id === v);
            return _findName(r[0]) || (r[0] && !v) ? 0 : -1;
        }
        // Enter, the go key, ↻ and the dashboard's Add button. A code is loaded as typed. A word nothing on this device fits waits for the
        // server's names: one airport is opened, several stay on the list with the first line marked.
        async function findEnter(stay) {
            const el = _find.el, q = _findText(), v = _findCode(), r = _find.rows, t = _findTarget();
            _find.stay = !!stay;
            if (_find.moved && r[t]) return findPick(r[t].id);
            if (!_find.typed) { if (v) return findPick(v); if (_find.add) findClose(true); return; }
            if (!q) return;
            if (r[0] && r[0].score >= 95) return findPick(r[0].id);
            if (_findKnown(v)) return findPick(v);
            if (_findName(r[0])) return findPick(r[0].id);
            if (q.length > 2 && !Array.isArray(_find.asked[q])) {
                await _findAsk(q); if (_find.el !== el || _findText() !== q) return;   // typed on in the meantime
                const real = _find.rows.filter(x => !x.code), hit = real.find(x => x.score >= 95) || (real.filter(_findName).length === 1 ? real.find(_findName) : null);
                if (hit) return findPick(hit.id);
                if (real.some(_findName)) return;
            }
            if (v) findPick(v);
        }
        function _findRowHTML(r, i, q) {
            const a = _findInfo(r.id), dot = { VFR: 'var(--success)', MVFR: 'var(--mvfr)', IFR: 'var(--danger)', LIFR: 'var(--lifr)' }[a.cat], w = _windShort(a.wind), cityHit = q && a.city && !_findNorm(a.name).s.includes(q) && _findNorm(a.city).s.includes(q);
            const name = r.code ? (_find.add ? 'Add this code' : 'Open this code') : (cityHit ? _findMark(a.city, q) + ' · ' : '') + _findMark(a.name || 'Name not known', q);
            return `<button type="button" class="fd-row" role="option" id="fd${i}" data-id="${escHtml(r.id)}" aria-selected="false" aria-label="${escHtml([r.id, r.code ? '' : a.name, a.cat, w && 'wind ' + w].filter(Boolean).join(', '))}"><i class="fd-dot"${dot ? ` style="background:${dot};border-color:${dot}"` : ''}></i><b>${_findMark(r.id, q)}</b><span>${name}</span><em data-cat="${escHtml(a.cat)}">${escHtml(w)}</em></button>`;
        }
        function findRender() {
            const box = document.getElementById('findPanel');
            if (!_find.el || !box) return;
            const q = _findText(), L = _findLists(), close = '<button type="button" class="fd-x" data-x="1">Close</button>', head = (t, x) => `<div class="fd-h"><span>${t}</span>${x ? close : ''}</div>`;
            let html = '';
            if (!q) {
                const chips = [...L.favs.map(id => [id, '★ ']), ...L.recent.map(id => [id, ''])].slice(0, 8);
                _find.rows = _find.add ? [] : L.dash.map(id => ({ id, score: 0 }));
                if (chips.length) html += head(L.recent.length ? 'Recent' : 'Favourites', true) + '<div class="fd-chips">' + chips.map(([id, st]) => { const a = _findInfo(id), dot = { VFR: 'var(--success)', MVFR: 'var(--mvfr)', IFR: 'var(--danger)', LIFR: 'var(--lifr)' }[a.cat];
                    return `<button type="button" class="fd-chip" data-id="${escHtml(id)}" aria-label="${escHtml([id, a.name, a.cat].filter(Boolean).join(', '))}"><i class="fd-dot"${dot ? ` style="background:${dot};border-color:${dot}"` : ''}></i>${st}${escHtml(id)}</button>`; }).join('') + '</div>';
                if (_find.rows.length) html += head('On your dashboard', !chips.length) + `<div role="listbox" aria-label="On your dashboard">${_find.rows.map((r, i) => _findRowHTML(r, i, '')).join('')}</div>`;
                if (!html || _find.add) html += (html ? '' : head('Find an airport', true)) + '<div class="fd-note">Type a code (KJFK, JFK) or part of a name (sacramento).</div>';
            } else {
                _find.rows = _findMatches(q); _find.shown = { q, ids: _find.rows.map(r => r.id) };
                const st = _find.asked[q], note = st === 'wait' ? 'Looking up more airports…' : st === 'offline' ? 'No connection: only airports saved on this device are searched.' : st === 'fail' ? 'The name search did not answer. A 4-letter code still works.'
                    : _find.rows.length ? '' : q.length < 3 ? 'Type a little more.' : Array.isArray(st) ? 'No airport found with that name.' : 'Looking up more airports…';
                html = head(`Airports for “${escHtml(_find.el.value.trim().toLowerCase())}”`, true) + `<div role="listbox" aria-label="Matching airports">${_find.rows.map((r, i) => _findRowHTML(r, i, q)).join('')}</div>${note ? `<div class="fd-note" role="status">${note}</div>` : ''}`;
            }
            const top = box.scrollTop; box.innerHTML = html; box.scrollTop = _find.typed ? 0 : top;
            _find.at = _findTarget(); _findPaint();
        }
        function _findPaint() {   // the highlighted line is the one Enter takes
            const box = document.getElementById('findPanel');
            box.querySelectorAll('.fd-row').forEach((r, i) => { r.classList.toggle('on', i === _find.at); r.setAttribute('aria-selected', String(i === _find.at)); });
            if (_find.at >= 0) { _find.el.setAttribute('aria-activedescendant', 'fd' + _find.at); if (_find.moved) box.querySelector('.fd-row.on')?.scrollIntoView({ block: 'nearest' }); } else _find.el.removeAttribute('aria-activedescendant');
        }
        function _findPlace() {   // below its field, down to the keyboard (phones) or as a drop-down (wide screens)
            const box = document.getElementById('findPanel'); if (!_find.el || !box) return;
            const r = _find.el.closest('.search-box, .multi-add-form')?.getBoundingClientRect() || _find.el.getBoundingClientRect(), vv = window.visualViewport, end = vv ? vv.offsetTop + vv.height : innerHeight, wide = innerWidth >= 820, top = Math.round(r.bottom + 6);
            box.style.top = top + 'px'; box.style.left = wide ? Math.round(r.left) + 'px' : '0'; box.style.width = wide ? Math.round(Math.min(Math.max(r.width, 380), innerWidth - r.left - 16)) + 'px' : '100%';
            box.style.height = wide ? 'auto' : Math.max(120, Math.round(end - top)) + 'px'; box.style.maxHeight = wide ? Math.max(200, Math.min(600, Math.round(end - top - 14))) + 'px' : 'none';
        }
        function _findOutside(e) {
            if (!_find.el || e.target.closest('#findPanel, #clearBtn, #dashAddBtn') || e.target === _find.el) return;
            if (e.type === 'focusin') { if (e.target !== document.body) findClose(true); return; }
            if (e.target.closest('[onclick^="loadData"], .multi-add-btn')) return;   // ↻ and Add take what was typed
            findClose(true);
        }
        function findOpen(el) {
            if (_find.el === el) return;
            if (_find.el) findClose(true);
            Object.assign(_find, { el, add: el.id !== 'icao', prev: el.value, typed: false, rows: [], at: -1, moved: false, stay: false, shown: null }); _find.info.clear();
            const box = document.getElementById('findPanel'), pick = () => { if (_find.el === el && !_find.typed && el.value) try { el.setSelectionRange(0, el.value.length); } catch (e) {} };
            pick(); setTimeout(pick, 0); setTimeout(pick, 80);   // iOS puts the cursor back after the tap
            box.hidden = false; box.scrollTop = 0; el.setAttribute('aria-expanded', 'true');
            box.onmousedown = e => e.preventDefault();   // keeps the keyboard and the selection
            box.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) findClose(true); else if (b.dataset.id) findPick(b.dataset.id); };
            ['click', 'focusin'].forEach(t => document.addEventListener(t, _findOutside, true)); window.addEventListener('resize', _findPlace); window.addEventListener('scroll', _findPlace, true); window.visualViewport?.addEventListener('resize', _findPlace);
            _findPlace(); findRender(); clearInterval(_find.follow); _find.follow = setInterval(_findPlace, 250);   // stays under its field when something above it appears (a banner, the recent airports)
        }
        function findClose(restore) {   // restore: nothing was picked, the field shows the loaded airport again
            const el = _find.el; if (!el) return;
            clearTimeout(_find.timer); clearInterval(_find.follow); if (restore) el.value = _find.add ? '' : _find.prev;
            _find.el = null; const box = document.getElementById('findPanel'); box.hidden = true; box.innerHTML = '';
            el.setAttribute('aria-expanded', 'false'); el.removeAttribute('aria-activedescendant'); if (document.activeElement === el) el.blur();
            ['click', 'focusin'].forEach(t => document.removeEventListener(t, _findOutside, true)); window.removeEventListener('resize', _findPlace); window.removeEventListener('scroll', _findPlace, true); window.visualViewport?.removeEventListener('resize', _findPlace);
            document.getElementById('clearBtn').style.display = 'none';
            if (restore && _find.add && _dashAdding) dashAdd(false);   // cancelled: put the Add field away; after a pick it stays for the next airport
        }
        const _findJobs = {};
        function _findAsk(q) {   // more names from the server
            clearTimeout(_find.timer);
            return _findJobs[q] || (_findJobs[q] = (async () => {
                const say = _find.el.value.trim().toLowerCase();
                _find.asked[q] = 'wait'; findRender();
                try {
                    const d = await secureFetch('/api/weather?type=search&station=' + encodeURIComponent(say)), list = (Array.isArray(d) ? d : Object.values(d || {})).filter(s => s && /^[A-Z0-9]{4}$/.test(s.icao || ''));
                    list.forEach(s => { _find.far[s.icao] = { id: s.icao, iata: s.iata || '', name: airportShortName(s.name), city: s.city || '' }; _find.info.delete(s.icao); });
                    _find.asked[q] = list.map(s => s.icao);
                } catch (e) { _find.asked[q] = navigator.onLine === false || /Failed to fetch|Load failed|NetworkError|unavailable|abort/i.test(e.message || '') ? 'offline' : 'fail'; setTimeout(() => { delete _find.asked[q]; }, 4000); }   // may be tried again
                delete _findJobs[q];
                if (_find.el && _findText() === q) findRender();
            })());
        }
        function findInput() {
            if (!_find.el) return toggleClearBtn();
            _find.typed = true; _find.moved = false; if (!_find.add) toggleClearBtn();
            clearTimeout(_find.timer);
            const q = _findText();
            if (q.length > 2 && q.length < 41 && !_find.asked[q] && !_findMatches(q).some(r => r.id === q && !r.code)) _find.timer = setTimeout(() => _findAsk(q), 450);
            findRender();
        }
        function findKey(e) {
            if (!_find.el) { if (e.key !== 'Enter') return; findOpen(e.target); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return findClose(true); }
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && _find.rows.length) {
                e.preventDefault(); const n = _find.rows.length;
                _find.at = _find.at < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (_find.at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; _find.moved = true; return _findPaint();
            }
            if (e.key !== 'Enter') return;
            e.preventDefault(); findEnter();
        }
        function findCommit() {   // ↻ (or any other load) while the list is open: false = findEnter() loads what was typed
            if (_find.el && !_find.add && _find.typed && _find.el.value.trim()) { findEnter(true); return false; }
            findClose(false);
            return true;
        }
        function findPick(id) {
            const add = _find.add, stay = _find.stay; findClose(false);
            if (add) { document.getElementById('multiAddInput').value = ''; addMultiAirport(id); }
            else if (stay) { document.getElementById('icao').value = id; loadData(true); }   // ↻ keeps the tab
            else quickLoad(id);
        }

        // ================================================================
        // 25. AWOS MODAL
        // ================================================================
        // Live KMHR AWOS. The old awosnet.com sensor page is down; we now point at
        // kmhr.awos.live. It's https (no mixed-content), so load it straight into the
        // iframe — no scrape proxy needed. If the site refuses to be framed, the
        // "OPEN SITE ↗" button in the modal header opens it in a new tab.
        // Any airport with an AWOS Live page (see updateAwosLiveButton in core.js).
        function _awosModalIcao() {
            return (typeof _awosLiveIcao !== 'undefined' && _awosLiveIcao) || 'KMHR';
        }
        function openAwosModal() {
            const modal  = document.getElementById('awosModal');
            const iframe = document.getElementById('awosFrame');
            if (!modal || !iframe) { console.error('AWOS modal elements not found'); return; }
            const icao  = _awosModalIcao();
            const title = document.getElementById('awosModalTitle');
            if (title) title.textContent = `📡 LIVE SENSOR (${icao})`;
            modal.classList.add('active');
            iframe.removeAttribute('srcdoc');
            iframe.src = awosLiveUrl(icao);
        }
        function openAwosSite() {
            window.open(awosLiveUrl(_awosModalIcao()), '_blank', 'noopener');
        }

        function closeAwosModal() {
            const modal = document.getElementById('awosModal');
            modal.classList.remove('active');
            setTimeout(() => { const f = document.getElementById('awosFrame'); if (f) f.src = 'about:blank'; }, 300);
        }

        /* ── Detect US airport & derive local code ── */
        function isUSAirport(icao) {
            // US airports typically begin with K, P (Pacific), or have country US
            if (!icao) return false;
            if (stationData?.country === 'US') return true;
            return /^K[A-Z0-9]{3}$/i.test(icao) ||
                   /^P[A,F,G,H,J,K,L,M,O][A-Z0-9]{2}$/i.test(icao); // Alaska/Pacific prefixes
        }
        
        function getLocalCode(icao, iata) {
            // For standard K airports: KMHR → MHR
            if (icao && icao.length === 4 && icao[0].toUpperCase() === 'K') {
                return icao.slice(1).toUpperCase();
            }
            // Fallback to IATA, then ICAO
            return (iata || icao || '').toUpperCase();
        }
        
        /* ── Build URLs for current airport ── */
        function getUSLinks() {
            const icao  = (document.getElementById('icao').value || '').trim().toUpperCase();
            const iata  = stationData?.iata || '';
            const local = getLocalCode(icao, iata);
        
            return {
                airnav:        `https://www.airnav.com/airport/${local}`,
                ifpAirport:    `https://www.iflightplanner.com/Airports/${icao}`,
                ifpVFR:        `https://www.iflightplanner.com/AviationCharts/?Map=Sectional&L=${local}&MPA=AeroWeather`,
                ifpIFR:        `https://www.iflightplanner.com/AviationCharts/?Map=IFRLOW&L=${local}&MPA=AeroWeather`,
                flightservice: `https://www.1800wxbrief.com/Website/AirportInfo?idFromMenu=${local}`
            };
        }
        
        /* ── Track current modal type for Open ↗ button ── */
        let _usLinkType = null;
        let _ifpActiveTab = 'airport';

        async function openInAppBrowser(url, title) {
            const modal   = document.getElementById('usLinkModal');
            const frame   = document.getElementById('usLinkFrame');
            const loader  = document.getElementById('usLinkLoader');
            const tabs    = document.getElementById('iflightplannerTabs');
            const titleEl = document.getElementById('usLinkModalTitle');
            const openBtn = document.getElementById('usLinkOpenExternal');

            _usLinkType = 'generic';
            tabs.style.display   = 'none';
            titleEl.innerText    = title;
            loader.style.display = 'flex';
            frame.src            = 'about:blank';

            openBtn.onclick = () => window.open(url, '_blank');
            modal.classList.add('active');

            // Probe embeddability with a hard client-side timeout so a slow or hung
            // /api/check-frame can never freeze the viewer. On timeout/error we
            // optimistically load anyway (the iframe shows its own error if blocked).
            let embeddable = true;
            try {
                const ctrl = new AbortController();
                const to   = setTimeout(() => ctrl.abort(), 4000);
                const resp = await fetch(`/api/check-frame?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
                clearTimeout(to);
                const data = await resp.json();
                embeddable = data.embeddable !== false;
            } catch (e) {
                embeddable = true;   // timeout / network error — try to load it anyway
            }

            if (!embeddable) {
                loader.style.display = 'none';
                const safeUrl  = url.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
                const safeText = url.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                frame.srcdoc = `<html><body style="margin:0;background:#000;display:flex;flex-direction:column;
                    align-items:center;justify-content:center;height:100vh;
                    font-family:-apple-system,sans-serif;text-align:center;padding:30px;
                    box-sizing:border-box;">
                    <div style="font-size:48px;margin-bottom:16px;">🔒</div>
                    <div style="font-size:17px;font-weight:800;color:#fff;margin-bottom:10px;">
                        Cannot display in-app
                    </div>
                    <div style="font-size:13px;color:var(--sub-text);line-height:1.7;max-width:280px;margin-bottom:28px;">
                        This site blocks embedded viewing for security reasons.
                        Tap the button below to open it in your browser.
                    </div>
                    <a href="${safeUrl}" target="_blank"
                       style="background:#0a84ff;color:#fff;padding:13px 28px;
                              border-radius:12px;text-decoration:none;
                              font-size:15px;font-weight:800;display:inline-block;">
                        Open in Browser ↗
                    </a>
                    <div style="margin-top:16px;font-size:12px;color:var(--sub-text);">${safeText}</div>
                </body></html>`;
                return;
            }

            // The iframe's onload/onerror hides the spinner; some sites fire
            // neither, so hide it after a few seconds regardless.
            setTimeout(() => { if (loader) loader.style.display = 'none'; }, 6000);
            frame.src = url;
        }
    
        function openUsLink(type) {
            _usLinkType  = type;
            _ifpActiveTab = 'airport';
        
            const modal   = document.getElementById('usLinkModal');
            const frame   = document.getElementById('usLinkFrame');
            const loader  = document.getElementById('usLinkLoader');
            const tabs    = document.getElementById('iflightplannerTabs');
            const title   = document.getElementById('usLinkModalTitle');
            const openBtn = document.getElementById('usLinkOpenExternal');
        
            const links = getUSLinks();
        
            // Reset loader
            loader.style.display = 'flex';
            frame.src = 'about:blank';
        
            if (type === 'iflightplanner') {
                tabs.style.display = 'block';
                title.innerText    = 'iFlightPlanner';
                frame.src          = links.ifpAirport;
                openBtn.onclick    = () => window.open(links.ifpAirport, '_blank');
                // Reset tab pill styles
                switchIFPTab('airport', false); // false = don't reload (we just set src above)
            } else if (type === 'airnav') {
                openInAppBrowser(links.airnav, 'AirNav');
                return; // openInAppBrowser handles modal.classList.add itself
            } else if (type === 'flightservice') {
                // 1800wxbrief blocks iframes — show a friendly fallback instead
                tabs.style.display = 'none';
                title.innerText    = 'FlightService (1800wxbrief)';
                openBtn.onclick    = () => window.open(links.flightservice, '_blank');
                loader.style.display = 'none';
                frame.srcdoc = `
                    <html>
                    <body style="margin:0;background:#000;display:flex;flex-direction:column;
                                 align-items:center;justify-content:center;height:100vh;
                                 font-family:-apple-system,sans-serif;text-align:center;padding:30px;
                                 box-sizing:border-box;">
                        <div style="font-size:48px;margin-bottom:16px;">🛡️</div>
                        <div style="font-size:17px;font-weight:800;color:#fff;margin-bottom:10px;">
                            Cannot display in-app
                        </div>
                        <div style="font-size:13px;color:var(--sub-text);line-height:1.7;max-width:280px;
                                    margin-bottom:28px;">
                            1800wxbrief.com blocks embedded viewing for security reasons.
                            Tap the button below to open it in your browser.
                        </div>
                        <a href="${links.flightservice}" target="_blank"
                           style="background:#0a84ff;color:#fff;padding:13px 28px;
                                  border-radius:12px;text-decoration:none;
                                  font-size:15px;font-weight:800;display:inline-block;">
                            Open FlightService ↗
                        </a>
                        <div style="margin-top:16px;font-size:12px;color:var(--sub-text);">
                            ${links.flightservice}
                        </div>
                    </body>
                    </html>`;
                modal.classList.add('active');
                return;
            }
        
            modal.classList.add('active');
        }
        
        function switchIFPTab(tab, loadFrame = true) {
            _ifpActiveTab = tab;
            const links   = getUSLinks();
            const openBtn = document.getElementById('usLinkOpenExternal');
        
            // Tab pill styles
            const tabIds = { airport: 'iFPTabAirport', vfr: 'iFPTabVFR', ifr: 'iFPTabIFR' };
            Object.entries(tabIds).forEach(([key, id]) => {
                const el = document.getElementById(id);
                if (!el) return;
                const active = key === tab;
                el.style.background = active ? 'var(--accent)' : 'transparent';
                el.style.color      = active ? '#fff' : 'var(--sub-text)';
            });
        
            const urlMap = {
                airport: links.ifpAirport,
                vfr:     links.ifpVFR,
                ifr:     links.ifpIFR
            };
            const url = urlMap[tab] || links.ifpAirport;
            openBtn.onclick = () => window.open(url, '_blank');
        
            if (loadFrame) {
                document.getElementById('usLinkLoader').style.display = 'flex';
                document.getElementById('usLinkFrame').src = url;
            }
        }
        
        function closeUsLinkModal() {
            document.getElementById('usLinkModal').classList.remove('active');
            // Blank the frame so audio/video stops
            setTimeout(() => {
                document.getElementById('usLinkFrame').src = 'about:blank';
            }, 250);
        }
        
        
        /* ── Show/hide US airport section in ATC tab ── */
        function updateUSAirportLinks(icao) {
            const section = document.getElementById('usAirportLinks');
            if (!section) return;
            if (isUSAirport(icao)) {
                section.classList.remove('hidden');
            } else {
                section.classList.add('hidden');
            }
        }
        
        
        /* ── Show source footers and stamp fetch time ── */
        function showSourceFooters() {
            const icao = (document.getElementById('icao').value || '').trim().toUpperCase();
            if (!icao) return;
        
            const now    = new Date();
            const timeZ  = `${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;
        
            ['metarSourceFooter','tafSourceFooter',
             'weatherMetarSourceFooter','weatherTafSourceFooter'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.classList.remove('hidden');
            });
        
            const timeEls = ['metarSourceTime','tafSourceTime'];
            timeEls.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = timeZ;
            });
        }

        // ================================================================
        // WELCOME OVERLAY
        // ================================================================
        // Below the tabs on a phone; beside them where they stand in a column (from 820 px): there it began half-way down the screen (5.71.0)
        function _placeWelcome(overlay) {
            const tabs = document.querySelector('.tabs'), r = tabs && tabs.getBoundingClientRect(), beside = !!r && r.height > r.width;
            // The tabs may still be sliding into their place: without that shift it is where they end up. Waiting for animationend left the page 8 px too high on slow devices (5.72.0)
            const shift = tabs ? new DOMMatrixReadOnly(getComputedStyle(tabs).transform).m42 : 0;
            overlay.style.top = (!r ? 108 : (beside ? r.top : r.bottom) - shift) + 'px';
            overlay.style.left = beside ? (r.right + 10) + 'px' : '0';
        }
        function showWelcomeOverlay() {
            const overlay = document.getElementById('welcomeOverlay');
            if (!overlay) return;
            _placeWelcome(overlay);
            overlay.classList.remove('hidden');
            overlay.style.opacity = '0';
            requestAnimationFrame(() => { overlay.style.opacity = '1'; });
        }
        
        function dismissWelcomeOverlay() {
            const overlay = document.getElementById('welcomeOverlay');
            if (!overlay) return;
            overlay.style.opacity = '0';
            setTimeout(() => overlay.classList.add('hidden'), 400);
            // Remember so it doesn't reappear on tab switches
            sessionStorage.setItem('welcome_dismissed', '1');
        }
        
        // Reposition on resize (e.g. device rotation)
        window.addEventListener('resize', () => {
            const overlay = document.getElementById('welcomeOverlay');
            if (!overlay || overlay.classList.contains('hidden')) return;
            _placeWelcome(overlay);
        });
    
        // ================================================================
        // 26. TOAST & OFFLINE BANNER
        // ================================================================
        // action (5.57.2): optional { label, run } — a button in the toast that takes the user straight there
        function showToast(message, duration = 3000, action) {
            document.querySelector('.toast-msg')?.remove();
            const toast = document.createElement('div');
            toast.className = 'toast-msg';
            if (action && action.label && typeof action.run === 'function') {
                toast.classList.add('toast-act');
                const t = document.createElement('span'); t.className = 'toast-tx'; t.innerText = message;
                const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-btn'; b.textContent = action.label;
                b.onclick = () => { toast.remove(); try { action.run(); } catch (e) { console.warn('[toast]', e); } };
                toast.append(t, b);
            } else toast.innerText = message;
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), duration);
        }

        function retryOnline() {
            if (navigator.onLine) { loadData(true); hideOfflineBanner(); }
        }

        function showOfflineBanner(ts) {
            const ageMin = Math.round((Date.now() - ts) / 60000);
            const ageStr = ageMin < 1  ? 'just now'
                         : ageMin < 60 ? `${ageMin}m ago`
                         : `${Math.round(ageMin / 60)}h ago`;

            const banner = document.getElementById('offlineBanner');
            if (!banner) return;

            banner.innerHTML = `
                <span>⚡ OFFLINE MODE</span>
                <span style="margin:0 8px;opacity:0.3;">|</span>
                <span>Showing cached data · ${ageStr}</span>
                <span style="margin-left:8px;background:rgba(0,0,0,0.25);padding:2px 10px;border-radius:10px;font-size:12px;">
                    ${navigator.onLine ? 'Tap to refresh ↻' : 'No connection'}
                </span>`;

            banner.classList.remove('hidden');

            const zuluEl = document.getElementById('zuluTime');
            if (zuluEl) zuluEl.style.borderLeft = '3px solid #ff9f0a';
        }

        function hideOfflineBanner() {
            const banner = document.getElementById('offlineBanner');
            if (banner) banner.classList.add('hidden');
            const zuluEl = document.getElementById('zuluTime');
            if (zuluEl) zuluEl.style.borderLeft = '';
        }

        window.addEventListener('online', () => {
            hideOfflineBanner(); showToast('✅ Back online');
            if (localStorage.getItem('efb_storage_mode') === 'cloud') syncPull();
        });
        window.addEventListener('offline', () => { showOfflineBanner(Date.now()); });

        // ── REFRESH ON APP REOPEN (the only automatic refresh) ──────────────────
        // Coming back after >= 15 min away refreshes the current airport and the
        // dashboard, reusing anything still fresh in the on-device cache. If the
        // data is over an hour old, only the current airport's METAR/TAF is forced.
        let _appHiddenAt = 0;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') { _appHiddenAt = Date.now(); return; }
            const awayMs = _appHiddenAt ? Date.now() - _appHiddenAt : 0;
            _appHiddenAt = 0;
            if (awayMs < 15 * 60000) return;
            const icao = document.getElementById('icao').value.trim();
            if (icao) {
                const lastLoad = parseInt(localStorage.getItem('efb_last_load_ts') || '0');
                const stale = Date.now() - lastLoad > 60 * 60000;
                console.log(`[Reopen] ${Math.round(awayMs/60000)}m away — refreshing ${icao}${stale ? ' (forced)' : ''}`);
                showToast(`↻ Refreshing ${icao}…`);
                loadData(stale);
            }
            if (typeof multiAirports !== 'undefined' && multiAirports.length > 0
                && document.getElementById('toggleMultiDashboard')?.checked) {
                refreshMultiData();
            }
        });
    
        // ================================================================
        // 26b. CLIPBOARD FUNCTIONS
        // ================================================================
        // ── DECODED METAR VIEWER ──────────────────────────────────────────────────
        function openDecodedMetar() {
            const icao = document.getElementById('icao').value.trim().toUpperCase();
            if (!icao) { showToast('⚠️ Load an airport first'); return; }
        
            // e6bx.com includes decoded METAR + TAF with plain-English explanations
            const url = `https://e6bx.com/weather/${icao}/?hoursBeforeNow=0&includeTaf=1&showDecoded=1`;
            openInAppBrowser(url, `Decoded Weather · ${icao}`);
        }
    
        async function copyMetar() {
            const element = document.getElementById('rawMetar');
            const text = element.innerText?.trim();
            if (!text || text.includes('Select an airport') || text.length < 10) {
                showToast('⚠️ No METAR to copy'); return;
            }
            
            try {
                await navigator.clipboard.writeText(text);
                showToast('✅ METAR copied');
            } catch(e) {
                // Fallback for older browsers or iOS
                const textarea = document.createElement('textarea');
                textarea.value = text;
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                document.body.removeChild(textarea);
                showToast('✅ METAR copied');
            }
        }

        async function copyTaf() {
            const element = document.getElementById('rawTaf');
            if (!element) return;
            
            const text = element.innerText || element.textContent;
            
            if (!text || text === '--' || text === 'Loading forecast...') {
                showToast('⚠️ No TAF to copy');
                return;
            }
            
            try {
                await navigator.clipboard.writeText(text);
                showToast('✅ TAF copied');
            } catch(e) {
                // Fallback
                const textarea = document.createElement('textarea');
                textarea.value = text;
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                document.body.removeChild(textarea);
                showToast('✅ TAF copied');
            }
        }

        // ================================================================
        // SHARE BRIEFING — Web Share API with clipboard fallback
        // ================================================================
        // TAF periods are flat (wind_direction / wind_speed / wind_gust / wx_codes): text helpers for the briefing and print sheet.
        function _tafPeriodWind(f, sep) {
            const wu = typeof tafUnitsCache !== 'undefined' && tafUnitsCache ? tafUnitsCache.wind_speed : undefined;
            const spdV = f.wind_speed?.value;
            if (spdV == null) return '—';
            const spd = windToKt(spdV, wu), gst = windToKt(f.wind_gust?.value ?? null, wu);
            const dv = f.wind_direction?.value;
            const wd = (f.wind_direction?.repr === 'VRB') ? 'VRB' : (dv != null ? String(dv).padStart(3, '0') + '°' : 'VRB');
            return `${wd}${sep}${spd}${gst ? 'G' + gst : ''} kt`;
        }
        function _tafPeriodVis(f) {
            const v = f.visibility?.value;
            if (v == null) return '—';
            return formatVisDisplay(visToSM(v, typeof tafUnitsCache !== 'undefined' && tafUnitsCache ? tafUnitsCache.visibility : undefined));
        }
        function _tafPeriodWx(f) { return (f.wx_codes || []).map(w => w.repr || '').filter(Boolean).join(' '); }
        // 'CAVOK' is only said when the METAR text has the token; a bare 10 km+ is not CAVOK.
        function _metarHasCavok(m) { return /\bCAVOK\b/.test(String((m && (m.raw || m.sanitized)) || '')); }

        async function shareBriefing() {
            if (!lastMetarObj) { showToast('⚠️ Load an airport first'); return; }

            const icao = document.getElementById('icao').value.trim().toUpperCase();
            const now  = new Date();
            const utcStr = `${now.getUTCDate().toString().padStart(2,'0')} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][now.getUTCMonth()]} · ${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;

            // ── Station header ──
            const stName = stationData?.name || icao;
            const stElev = stationData?.elevation_ft != null ? ` · ${stationData.elevation_ft} ft MSL` : '';
            const header = `✈️  ${icao} — Flight Briefing\n${stName}${stElev}\nGenerated: ${utcStr}`;

            // ── Flight category ──
            const catEmoji = { VFR: '🟢', MVFR: '🟡', IFR: '🔴', LIFR: '🟣' };
            const rules = lastMetarObj.flight_rules || '—';
            const catLine = `\n${catEmoji[rules] || '⬛'} ${rules}`;

            // ── METAR section ──
            const raw = lastMetarObj.raw || '—';
            const m = lastMetarObj;

            // Wind
            const wDir = m.wind_direction?.repr === 'VRB' ? 'VRB' : (m.wind_direction?.value != null ? String(m.wind_direction.value).padStart(3,'0') + '°' : '—');
            const wSpd  = m.wind_speed?.value != null ? `${windToKt(m.wind_speed.value, m.units?.wind_speed)} kt` : '—';
            const wGust = m.wind_gust?.value  ? ` G${windToKt(m.wind_gust.value, m.units?.wind_speed)} kt` : '';
            const windLine = `${wDir} / ${wSpd}${wGust}`;

            // Visibility
            const visRaw  = m.visibility?.value;
            const visUnit = (m.units?.visibility || 'sm').toLowerCase();
            let visLine = '—';
            if (visRaw != null) {
                if (visUnit === 'm')        visLine = visRaw >= 9999 ? (_metarHasCavok(m) ? '10 km+ (CAVOK)' : '10 km+') : `${visRaw}m`;
                else if (visUnit === 'km')  visLine = visRaw >= 10   ? (_metarHasCavok(m) ? '10 km+ (CAVOK)' : '10 km+') : `${visRaw}km`;
                else                        visLine = fmtVisSMRepr(m.visibility).replace(/SM$/, ' SM');
            }

            // Ceiling / sky
            const ceilLayer = m.clouds?.find(c => ['BKN','OVC','VV'].includes(c.type));
            const skyLayer  = m.clouds?.[0];
            const base = c => c.altitude == null ? 'height not reported' : `${c.altitude * 100} ft`;   // BKN///: was "0 ft"
            let ceilLine = metarSky(m).st === 'none' ? 'Not reported (check ATIS or AWOS)' : 'CLR (no ceiling)';
            if (ceilLayer)      ceilLine = `${ceilLayer.type} ${base(ceilLayer)} (ceiling)`;
            else if (skyLayer)  ceilLine = `${skyLayer.type} ${base(skyLayer)} (not a ceiling)`;

            // Temp / dew
            const t = m.temperature?.value, d = m.dewpoint?.value;
            const tempLine = (t != null && d != null) ? `${t}°C / ${d}°C · Spread ${(t - d).toFixed(1)}°C` : '—';

            // QNH
            const alt = m.altimeter?.value;
            let qnhLine = '—';
            if (alt != null) {
                if (alt < 200) { qnhLine = `A${alt.toFixed(2)} / Q${Math.round(alt * 33.8639)}`; }
                else           { qnhLine = `Q${alt} / A${(alt * 0.02953).toFixed(2)}`; }
            }

            // Present wx
            const wxCodes = (m.wx_codes || []).map(w => w.repr).join(' ');

            const metarSection = [
                `\n📡 METAR`,
                raw,
                `• Wind:       ${windLine}`,
                `• Visibility: ${visLine}`,
                wxCodes ? `• Weather:    ${wxCodes}` : null,
                `• Ceiling:    ${ceilLine}`,
                `• Temp/Dew:   ${tempLine}`,
                `• QNH:        ${qnhLine}`,
            ].filter(Boolean).join('\n');

            // ── TAF section ──
            let tafSection = '\n📅 TAF\nNo TAF available.';
            if (tafDataCache && tafDataCache.length > 0) {
                const rawTaf = document.getElementById('rawTaf')?.innerText?.trim() || '';

                // Find current active period
                const nowTs = Date.now();
                const current = tafDataCache.find(f => {
                    const s = new Date(f.start_time.dt).getTime();
                    const e = new Date(f.end_time.dt).getTime();
                    return nowTs >= s && nowTs < e;
                });

                // Find worst period in next 12h
                const next12h = nowTs + 12 * 3600000;
                const catRank = { LIFR: 0, IFR: 1, MVFR: 2, VFR: 3 };
                let worstPeriod = null, worstRank = 99;
                tafDataCache.forEach(f => {
                    const s = new Date(f.start_time.dt).getTime();
                    if (s < nowTs || s > next12h) return;
                    const rank = catRank[f.flight_rules] ?? 3;
                    if (rank < worstRank) { worstRank = rank; worstPeriod = f; }
                });

                const fmtTafTime = dt => {
                    const d = new Date(dt);
                    return `${d.getUTCDate().toString().padStart(2,'0')}/${d.getUTCHours().toString().padStart(2,'0')}Z`;
                };

                const fmtTafWind = f => _tafPeriodWind(f, '/');
                const fmtTafVis = f => _tafPeriodVis(f);
                const fmtTafWx = f => { const w = _tafPeriodWx(f); return w ? ` · ${w}` : ''; };

                const lines = ['\n📅 TAF'];
                if (current) {
                    const cWind = fmtTafWind(current);
                    const cVis  = fmtTafVis(current);
                    lines.push(`• Now (${fmtTafTime(current.start_time.dt)}): ${current.flight_rules} · ${cWind} · ${cVis}${fmtTafWx(current)}`);
                }
                if (worstPeriod && worstPeriod !== current) {
                    const wWind = fmtTafWind(worstPeriod);
                    const wVis  = fmtTafVis(worstPeriod);
                    lines.push(`• Worst next 12h (${fmtTafTime(worstPeriod.start_time.dt)}): ${worstPeriod.flight_rules} · ${wWind} · ${wVis}${fmtTafWx(worstPeriod)}`);
                } else if (!worstPeriod) {
                    lines.push('• No significant changes forecast in next 12h');
                }
                if (rawTaf && rawTaf.length > 5 && !rawTaf.includes('No TAF')) {
                    lines.push(rawTaf);
                }
                tafSection = lines.join('\n');
            }

            // ── Footer ──
            const footer = `\n${'─'.repeat(25)}\nShared via METAR GO · Advisory only — not for operational use`;

            // ── Assemble ──
            const briefing = [header, catLine, metarSection, tafSection, footer]
                .filter(s => s && s.trim())
                .join('\n');

            // ── Share or copy ──
            const title = `${icao} Flight Briefing · ${rules}`;
            if (navigator.share) {
                try {
                    await navigator.share({ title, text: briefing });
                    spellTell('sent');
                    return; // share sheet handled it
                } catch(e) {
                    if (e.name === 'AbortError') return; // user cancelled — don't fall through to copy
                }
            }

            // Fallback: copy to clipboard
            try {
                await navigator.clipboard.writeText(briefing);
                showToast('📋 Briefing copied to clipboard');
                spellTell('sent');
            } catch(e) {
                const ta = document.createElement('textarea');
                ta.value = briefing;
                ta.style.cssText = 'position:fixed;opacity:0;';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                showToast('📋 Briefing copied to clipboard');
                spellTell('sent');
            }
        }
    
        // ================================================================
        // PRINT PREVIEW
        // ================================================================
        function showPrintPreview() {
            if (!lastMetarObj) { showToast('⚠️ Load an airport first'); return; }

            const icao   = document.getElementById('icao').value.trim().toUpperCase();
            const now    = new Date();
            const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const utcStr = `${now.getUTCDate().toString().padStart(2,'0')} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()} · ${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;

            const stName   = stationData?.name || icao;
            const stElev   = stationData?.elevation_ft != null ? `${stationData.elevation_ft} ft MSL` : '';
            const lat      = stationData?.latitude;
            const lon      = stationData?.longitude;
            const stCoords = (lat != null && lon != null)
                ? `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'} / ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'E' : 'W'}`
                : '';

            // Flight category
            const catColor = { VFR: '#1a7a1a', MVFR: '#7a6000', IFR: '#9a1a1a', LIFR: '#5a1a7a' };
            const catBg    = { VFR: '#e8f5e8', MVFR: '#fffce6', IFR: '#fdeaea', LIFR: '#f5e8fd' };
            const rules    = lastMetarObj.flight_rules || '—';
            const m        = lastMetarObj;

            // Wind
            const wDir  = m.wind_direction?.repr === 'VRB' ? 'VRB' : (m.wind_direction?.value != null ? String(m.wind_direction.value).padStart(3,'0') + '°' : '—');
            const wSpd  = m.wind_speed?.value  != null ? `${windToKt(m.wind_speed.value,  m.units?.wind_speed)} kt` : '—';
            const wGust = m.wind_gust?.value   != null ? ` G${windToKt(m.wind_gust.value, m.units?.wind_speed)} kt` : '';
            const windStr = `${wDir} / ${wSpd}${wGust}`;

            // Visibility
            const visRaw  = m.visibility?.value;
            const visUnit = (m.units?.visibility || 'sm').toLowerCase();
            let visStr = '—';
            if (visRaw != null) {
                if      (visUnit === 'm')  visStr = visRaw >= 9999 ? (_metarHasCavok(m) ? '10 km+ (CAVOK)' : '10 km+') : `${visRaw} m`;
                else if (visUnit === 'km') visStr = visRaw >= 10   ? (_metarHasCavok(m) ? '10 km+ (CAVOK)' : '10 km+') : `${visRaw} km`;
                else                       visStr = fmtVisSMRepr(m.visibility).replace(/SM$/, ' SM');
            }

            // Sky / Ceiling
            const clouds   = m.clouds || [];
            const ceilLayer = clouds.find(c => ['BKN','OVC','VV'].includes(c.type));
            const base = c => c.altitude == null ? 'height not reported' : `${c.altitude * 100} ft`, allSkyStr = clouds.map(c => `${c.type} ${base(c)}`).join('  ·  ');
            let ceilStr = clouds.length ? allSkyStr : metarSky(m).st === 'none' ? 'Not reported (check ATIS or AWOS)' : 'CLR / SKC';
            if (ceilLayer) ceilStr = `${ceilLayer.type} ${base(ceilLayer)} (ceiling)${clouds.length > 1 ? '  ·  ' + allSkyStr : ''}`;

            // Temp / Dew / QNH
            const t = m.temperature?.value, d = m.dewpoint?.value;
            const tempStr = (t != null && d != null) ? `${t}°C / ${d}°C  (Spread ${(t - d).toFixed(1)}°C)` : '—';

            const alt = m.altimeter?.value;
            let qnhStr = '—';
            if (alt != null) {
                if (alt < 200) qnhStr = `${alt.toFixed(2)} inHg  /  Q${Math.round(alt * 33.8639)} hPa`;
                else           qnhStr = `Q${alt} hPa  /  A${(alt * 0.02953).toFixed(2)} inHg`;
            }

            const wxCodes = [...(m.wx_codes || []), ...(m.weather || [])].map(w => w.repr || '').filter(Boolean).join(' ');

            // ── TAF section ──
            let tafHTML = '<p style="color:#888;font-style:italic;font-size:12px;">No TAF available.</p>';
            if (tafDataCache && tafDataCache.length > 0) {
                const rawTaf  = document.getElementById('rawTaf')?.innerText?.trim() || '';
                const nowTs   = Date.now();
                const fmtT    = dt => { const d = new Date(dt); return `${d.getUTCDate().toString().padStart(2,'0')}/${d.getUTCHours().toString().padStart(2,'0')}Z`; };
                const fmtW    = f  => _tafPeriodWind(f, ' / ');
                const fmtV    = f  => _tafPeriodVis(f);
                const fmtCeil = f  => {
                    const cl = (f.clouds || []).find(c => ['BKN','OVC','VV'].includes(c.type));
                    return cl ? `${cl.type} ${cl.altitude * 100}ft` : '';
                };
                const cc  = { VFR: '#1a7a1a', MVFR: '#7a6000', IFR: '#9a1a1a', LIFR: '#5a1a7a' };
                const rows = tafDataCache.map(f => {
                    const isNow  = nowTs >= new Date(f.start_time.dt).getTime() && nowTs < new Date(f.end_time.dt).getTime();
                    const wxP    = _tafPeriodWx(f);
                    const ceil   = fmtCeil(f);
                    const type   = f.type || '';
                    const color  = cc[f.flight_rules] || '#333';
                    return `<div class="pp-taf-period" style="${isNow ? 'background:#e8f5e8;border-left:3px solid #1a7a1a;padding-left:9px;' : ''}">` +
                        `<span style="font-weight:700;color:#222;">${fmtT(f.start_time.dt)}–${fmtT(f.end_time.dt)}</span>` +
                        (type ? `<span style="background:#ddd;color:#555;padding:1px 5px;border-radius:3px;font-size:12px;margin-left:6px;">${type}</span>` : '') +
                        `<span style="float:right;font-weight:900;color:${color};">${f.flight_rules || '—'}</span>` +
                        `<div style="margin-top:3px;color:#444;font-size:12px;">Wind ${fmtW(f)} · Vis ${fmtV(f)}${ceil ? ' · ' + ceil : ''}${wxP ? ' · ' + wxP : ''}</div>` +
                        `</div>`;
                }).join('');
                tafHTML = '';
                if (rawTaf && rawTaf.length > 5 && !rawTaf.includes('No TAF')) {
                    tafHTML += `<div class="pp-raw">${rawTaf}</div>`;
                }
                tafHTML += rows;
            }

            // ── Winds Aloft ──
            const windsAloftHTML = _buildWindsAloftPrint();

            // ── Assemble HTML ──
            const html = `
                <div style="margin-bottom:18px;padding-bottom:16px;border-bottom:2px solid #eee;">
                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
                        <div>
                            <div style="font-size:26px;font-weight:900;letter-spacing:2px;font-family:'SF Mono','Courier New',monospace;color:#111;">${escHtml(icao)}</div>
                            <div style="font-size:14px;color:#333;margin-top:2px;font-weight:600;">${escHtml(stName)}</div>
                            <div style="font-size:12px;color:#5c5c62;margin-top:2px;">${escHtml([stElev, stCoords].filter(Boolean).join("  ·  "))}</div>
                        </div>
                        <span class="pp-cat" style="background:${catBg[rules]||'#f4f4f6'};color:${catColor[rules]||'#333'};flex-shrink:0;">${rules}</span>
                    </div>
                    <div style="font-size:12px;color:#5c5c62;margin-top:8px;">Generated ${utcStr}</div>
                </div>

                <h2>METAR</h2>
                <div class="pp-raw">${m.raw || '—'}</div>
                <div class="pp-grid">
                    <span class="pp-label">Wind</span><span>${windStr}</span>
                    <span class="pp-label">Visibility</span><span>${visStr}</span>
                    ${wxCodes ? `<span class="pp-label">Weather</span><span>${wxCodes}</span>` : ''}
                    <span class="pp-label">Sky / Ceiling</span><span>${ceilStr}</span>
                    <span class="pp-label">Temp / Dew</span><span>${tempStr}</span>
                    <span class="pp-label">QNH</span><span>${qnhStr}</span>
                </div>

                <h2>TAF</h2>
                ${tafHTML}

                <h2>Winds Aloft</h2>
                ${windsAloftHTML}

                <div class="pp-footer">
                    METAR GO · ${utcStr} · Advisory only — not for operational use · Always verify with official sources before flight
                </div>`;

            document.getElementById('printPreviewContent').innerHTML = html;
            document.getElementById('printPreviewModal').classList.add('active');
            document.body.style.overflow = 'hidden';
        }

        function _doPrint() {
            const content = document.getElementById('printPreviewContent').innerHTML;
            const printStyles = `
                body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111; background: #fff; margin: 0; padding: 20px 28px; font-size: 13px; line-height: 1.5; max-width: 720px; }
                h2 { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #444; border-bottom: 1.5px solid #e0e0e0; padding-bottom: 4px; margin: 18px 0 8px; }
                h2:first-of-type { margin-top: 4px; }
                .pp-raw { font-family: 'SF Mono','Courier New',monospace; font-size: 12px; background: #f4f4f6; border-radius: 6px; padding: 8px 12px; word-break: break-all; margin-bottom: 8px; color: #111; border-left: 3px solid #ccc; }
                .pp-grid { display: grid; grid-template-columns: 120px 1fr; gap: 3px 10px; font-size: 12px; margin-bottom: 6px; }
                .pp-label { font-weight: 700; color: #555; font-size: 12px; }
                .pp-cat { display: inline-block; padding: 4px 14px; border-radius: 6px; font-weight: 900; font-size: 14px; letter-spacing: 1.5px; }
                .pp-taf-period { font-size: 12px; margin: 3px 0; padding: 5px 10px; background: #f4f4f6; border-radius: 5px; font-family: 'SF Mono','Courier New',monospace; }
                .pp-footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #ddd; font-size: 12px; color: #5c5c62; text-align: center; }
                @media print { body { padding: 8px; } }
            `;
            const fullHTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
                <meta name="viewport" content="width=device-width,initial-scale=1">
                <title>METAR GO — Flight Briefing</title>
                <style>${printStyles}</style></head><body>${content}</body></html>`;

            const win = window.open('', '_blank');
            if (win) {
                win.document.open();
                win.document.write(fullHTML);
                win.document.close();
                win.addEventListener('load', () => { win.focus(); win.print(); });
                setTimeout(() => { try { win.focus(); win.print(); } catch(e) {} }, 800);
            } else {
                window.print(); // popup blocked — fall back to in-page print
            }
        }

        function closePrintPreview() {
            document.getElementById('printPreviewModal').classList.remove('active');
            document.body.style.overflow = '';
        }

        function _buildWindsAloftPrint() {
            const levels = [
                { label: '3,000 ft',  wId: 'wind3k2',  tId: 'temp3k2',  iId: 'isa3k2'  },
                { label: '6,000 ft',  wId: 'wind6k2',  tId: 'temp6k2',  iId: 'isa6k2'  },
                { label: '12,000 ft', wId: 'wind12k2', tId: 'temp12k2', iId: 'isa12k2' },
            ];
            const rows = levels.map(l => {
                const wind = document.getElementById(l.wId)?.textContent?.trim() || '--';
                const temp = document.getElementById(l.tId)?.textContent?.trim() || '--';
                const isa  = document.getElementById(l.iId)?.textContent?.trim() || '--';
                return `<tr>
                    <td style="font-weight:700;color:#0a6abf;font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${escHtml(l.label)}</td>
                    <td style="font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${escHtml(wind)}</td>
                    <td style="font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${escHtml(temp)}</td>
                    <td style="font-size:12px;font-weight:700;padding:4px 10px;border-bottom:1px solid #eee;">${escHtml(isa)}</td>
                </tr>`;
            }).join('');
            return `<table style="border-collapse:collapse;font-size:12px;width:100%;margin-bottom:4px;border:1px solid #e0e0e0;border-radius:6px;overflow:hidden;">
                <thead><tr style="background:#f4f4f6;">
                    <th style="text-align:left;padding:5px 10px;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Level</th>
                    <th style="text-align:left;padding:5px 10px;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Wind</th>
                    <th style="text-align:left;padding:5px 10px;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Temp</th>
                    <th style="text-align:left;padding:5px 10px;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">ISA Δ</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>
            <div style="font-size:12px;color:#5c5c62;margin-top:2px;">NWP model data · advisory only</div>`;
        }

        // ================================================================
        // 27. LAUNCH ANIMATION & STARTUP
        // ================================================================
        // ── Returns status only — does NOT touch the splash screen ──────────
        async function runLaunchAnimation() {
            const screen = document.getElementById('launchScreen');
            if (!screen) return { maintenance: false };

            if (sessionStorage.getItem('admin_bypass') === 'true') {
                console.log('[Admin] Bypass active — skipping maintenance check');
            }

            // Fetch status immediately in parallel with everything else
            try {
                const early = window.__fast && window.__fast.take('/api/status');   // "fastload": asked for when the page opened
                const res = (early && await early) || await fetchWithTimeout('/api/status', {}, 6000);   // a captive portal must not hang startup; timeout → offline-tolerant catch
                const data = await res.json();
                if (data.env === 'preview' || data.env === 'development') {
                    window.__EFB_STAGING = true;
                }
                return data;
            } catch {
                return { maintenance: false };
            }
        }

        // ── Dismiss the splash with a smooth fade ────────────────────────
        // The splash fades out while the app fades in underneath (one cross-fade). It is removed only
        // when its fade has finished (it used to be cut off half-way, which looked like a jump).
        // 5.66.0: when a startup film is playing (index.html, /startfilm.js) it opens onto the app itself, then the same clean-up runs.
        function dismissSplash() {
            const screen = document.getElementById('launchScreen');
            if (!screen || screen.dataset.dismissed) return;
            screen.dataset.dismissed = '1';
            let done = false;
            const finish = () => { if (done) return; done = true; screen.style.display = 'none'; screen.querySelector('.snow-layer')?.remove(); try { window.XMAS && window.XMAS.afterSplash(); } catch (e) {} try { window.NY && window.NY.afterSplash(); } catch (e) {} setTimeout(() => document.body.classList.remove('app-reveal'), 200); };
            const fade = () => {
                screen.classList.add('fade-out');
                document.body.classList.add('app-reveal');
                screen.addEventListener('animationend', e => { if (e.target === screen) finish(); });
                setTimeout(finish, 900);   // fallback if animationend never fires (reduced motion, background tab)
            };
            const film = window.__startFilm;
            if (film && film.on) film.open(finish, fade); else fade();
        }

        // Startup films (5.66.0, Features in Testing "startfilms"): /startfilm.js is only downloaded for users who have the feature, or in
        // an admin session. It saves the film files for the next launch and fills Settings → Look & feel → Startup film.
        // 5.69.0: it also holds the window in which users choose a film once (admin → Startup films); the admin page can open that window here as a preview.
        function startFilmSync() {
            const on = featureOn('startfilms'), see = on || !!window._isAdminSession, row = document.getElementById('startFilmRow');
            let trial = false; try { trial = !!localStorage.getItem('efb_film_window_draft'); } catch (e) {}
            if (row) row.hidden = !see;
            if (!see && !trial) {   // the feature was switched off for this user: free the space
                try {
                    if (localStorage.getItem('efb_film_ready')) {
                        localStorage.removeItem('efb_film_ready');
                        if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith('metar-go-film-')).forEach(k => caches.delete(k))).catch(() => {});
                    }
                } catch (e) {}
                return;
            }
            if (window.FILM) { window.FILM.sync(on); return; }
            if (startFilmSync.asked) return;
            startFilmSync.asked = true;
            const s = document.createElement('script');
            s.src = '/startfilm.js?v=' + window.APP_VERSION;
            s.onload = () => { if (window.FILM) startFilmSync(); };
            s.onerror = () => { startFilmSync.asked = false; };
            document.head.appendChild(s);
        }
        window.startFilmSync = startFilmSync;

        document.addEventListener('DOMContentLoaded', async () => {
            const screen = document.getElementById('launchScreen');

            // Splash watchdog: if startup is still stuck 15 s in, fade the splash out (dismissSplash is idempotent)
            setTimeout(() => { const sp = document.getElementById('launchScreen'); if (sp && !sp.dataset.dismissed && sp.style.display !== 'none') dismissSplash(); }, 15000);

            // Minimum splash visibility (800 ms) + status check — run in parallel. A startup film, or "Off" in its setting, needs no minimum (5.66.0)
            const film = window.__startFilm;
            const [status] = await Promise.all([
                runLaunchAnimation(),
                new Promise(r => setTimeout(r, film && (film.on || film.off) ? 0 : 800))
            ]);

            // Maintenance redirect — before anything else
            const adminBypassed = sessionStorage.getItem('admin_bypass') === 'true';
            if (status.maintenance && !adminBypassed) {
                document.body.style.transition = 'opacity 0.4s ease';
                document.body.style.opacity = '0';
                setTimeout(() => window.location.replace('/maintenance.html'), 400);
                return;
            }

            // ── Staging environment setup ──────────────────────────────────
            if (window.__EFB_STAGING) {
                const stagingBanner = document.getElementById('staging-banner');
                if (stagingBanner) {
                    stagingBanner.classList.add('visible');
                    document.body.classList.add('has-staging-banner');
                }
                localStorage.removeItem('efb_seen_version');
                console.log('[Staging] Preview build — SW bypassed, What\'s New comes at every start while the admin has it on');
            }

            // ── Access gate check ──────────────────────────────────────────
            const gateEl = document.getElementById('accessGate');
            if (gateEl) {
                const hasAccess = await checkAccessGate();
                if (!hasAccess) {
                    // Splash dismissed, access gate shown instead
                    dismissSplash();
                    return;
                }
            }

            // ── Run initApp — splash stays visible the whole time ──────────
            // initApp sets up Storage, settings, tabs, restores last ICAO,
            // kicks off loadData(). Once it returns the UI is fully ready.
            await initApp();

            // ── App is ready — now dismiss splash ──────────────────────────
            dismissSplash();
            startFilmSync();

            window.addEventListener('resize', () => {
                if (meteoDataCache) drawMeteogram(meteoDataCache);
            });
        });

        // ================================================================
        // 27b. SWIPE NAVIGATION
        // ================================================================
        let touchStartX = 0;
        let touchEndX = 0;
        let touchStartY = 0;
        let touchEndY = 0;

        // ================================================================
        // TAB PREFERENCES (5.60.0): hide / reorder tabs, Learn as its own tab
        // ================================================================
        // localStorage efb_tab_prefs = {order:[...], hidden:[...], learnAsTab:bool, learnSet:bool}. learnSet is true only once the user
        // picks where Learn lives; until then LEARN_TAB_DEFAULT decides (5.65.1: its own tab). The order is kept in "slots":
        // 'metar' is the METAR slot and also DASHBOARD's, 'taf' is TAF's and WEATHER's, so one order survives
        // switching Dashboard mode on and off. Protected tabs (the weather pair + INFO; Settings & Help is the gear, not a tab) can never be hidden,
        // whatever the user prefs or the admin list ('tab:x' ids in window._hiddenTools) say.
        const TAB_DEFAULT   = ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'learn'];
        const TAB_PROTECTED = ['metar', 'taf', 'info'];   // slots: 'metar' is also DASHBOARD and 'taf' is also WEATHER (_tabSlot), so those stay in dashboard mode
        const LEARN_TAB_DEFAULT = true;   // 5.65.1: Learn is its own tab unless the user chose the Tools page
        const TAB_LABELS    = { metar: 'METAR', taf: 'TAF', info: 'INFO', atc: 'ATC', world: 'CLOCK', map: 'MAP', tools: 'TOOLS', learn: 'LEARN' };
        function _tabSlot(n) { return n === 'dashboard' ? 'metar' : n === 'weather' ? 'taf' : n; }
        function _tabDash() { return !!document.getElementById('toggleMultiDashboard')?.checked; }
        function readTabPrefs() {
            let raw = null;
            try { raw = JSON.parse(localStorage.getItem('efb_tab_prefs')); } catch (e) { raw = null; }
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
            const order = [];
            (Array.isArray(raw.order) ? raw.order : []).forEach(n => { n = typeof n === 'string' ? _tabSlot(n) : null; if (n && TAB_DEFAULT.includes(n) && !order.includes(n)) order.push(n); });
            TAB_DEFAULT.forEach((n, i) => {   // tabs missing from a saved order go back next to their default neighbour
                if (order.includes(n)) return;
                let at = -1;
                for (let j = i - 1; j >= 0; j--) { const k = order.indexOf(TAB_DEFAULT[j]); if (k !== -1) { at = k; break; } }
                order.splice(at + 1, 0, n);
            });
            const hidden = [];
            (Array.isArray(raw.hidden) ? raw.hidden : []).forEach(n => { n = typeof n === 'string' ? _tabSlot(n) : null; if (n && TAB_DEFAULT.includes(n) && !TAB_PROTECTED.includes(n) && !hidden.includes(n)) hidden.push(n); });
            const learnSet = raw.learnSet === true || (raw.learnSet === undefined && raw.learnAsTab === true);   // before 5.65.1 only setLearnPlace(true) saved true
            return { order, hidden, learnAsTab: learnSet ? raw.learnAsTab === true : LEARN_TAB_DEFAULT, learnSet };
        }
        function writeTabPrefs(p) {
            const v = { order: p.order, hidden: p.hidden, learnAsTab: !!p.learnAsTab, learnSet: !!p.learnSet };
            try { if (typeof syncPref === 'function') syncPref('efb_tab_prefs', v); } catch (e) {}
            try { localStorage.setItem('efb_tab_prefs', JSON.stringify(v)); } catch (e) {}
        }
        function _tabAdminHidden(n) { return Array.isArray(window._hiddenTools) && window._hiddenTools.includes('tab:' + n); }
        // true when the tab is not in the bar (swipe order, bar, Learn placement). Learn is only a tab when chosen and not hidden.
        function tabHiddenFor(n, p) {
            n = _tabSlot(n); p = p || readTabPrefs();
            if (TAB_PROTECTED.includes(n) || !TAB_DEFAULT.includes(n)) return false;
            if (n === 'learn' && !p.learnAsTab) return true;
            return p.hidden.includes(n) || (_tabAdminHidden(n) && !window._isAdminSession);
        }
        function getTabOrder() {
            const p = readTabPrefs(), dash = _tabDash();
            return p.order.filter(n => !tabHiddenFor(n, p) && !(n === 'taf' && !dash && wxPair())).map(n => dash && n === 'metar' ? 'dashboard' : dash && n === 'taf' ? 'weather' : n);
        }
        let _tabHiddenPrev = null;
        function applyTabPrefs() {
            const bar = document.getElementById('mainTabs');
            if (!bar) return;
            const p = readTabPrefs(), admin = !!window._isAdminSession;
            const by = {};
            bar.querySelectorAll('.tab[data-tab]').forEach(t => { by[t.dataset.tab] = t; });
            const want = [];
            p.order.forEach(slot => (slot === 'metar' ? ['metar', 'dashboard'] : slot === 'taf' ? ['taf', 'weather'] : [slot]).forEach(n => { if (by[n]) want.push(by[n]); }));
            const have = [...bar.querySelectorAll('.tab[data-tab]')];
            if (want.length !== have.length || want.some((el, i) => el !== have[i])) want.forEach(el => bar.appendChild(el));
            const gear = document.getElementById('hubBtn'); if (gear && bar.lastElementChild !== gear) bar.appendChild(gear);   // 5.61.0: the gear always ends the bar
            const nowHidden = [];
            p.order.forEach(slot => {
                const hid = tabHiddenFor(slot, p);
                if (hid) nowHidden.push(slot);
                const mark = admin && !hid && _tabAdminHidden(slot) && !TAB_PROTECTED.includes(slot);
                (slot === 'metar' ? ['metar', 'dashboard'] : slot === 'taf' ? ['taf', 'weather'] : [slot]).forEach(n => {
                    const el = by[n]; if (!el) return;
                    el.classList.toggle('tab-user-hidden', hid);
                    const m = el.querySelector('.tab-hmark');
                    if (mark && !m) { const s = document.createElement('span'); s.className = 'tab-hmark'; s.textContent = 'hidden'; el.appendChild(s); }
                    else if (!mark && m) m.remove();
                });
            });
            // Learn: tab mode moves #learn-menu into the Learn tab and hides the Tools-page box; otherwise the reverse
            const learnTab = !tabHiddenFor('learn', p);
            const box = document.getElementById('learnBox'); if (box) box.style.display = learnTab ? 'none' : '';
            const lm = document.getElementById('learn-menu'), mount = document.getElementById('learnTabMount'), ref = document.getElementById('my-resources-panel');
            if (lm && mount && ref) {
                if (learnTab && lm.parentNode !== mount) mount.appendChild(lm);
                else if (!learnTab && lm.parentNode === mount) ref.parentNode.insertBefore(lm, ref);
                if (learnTab) lm.style.display = 'block';
                else if (lm.parentNode !== mount) { const open = typeof toolsExtensionState !== 'undefined' && toolsExtensionState.isOpen && toolsExtensionState.view === 'learn' && !toolsExtensionState.currentTool; lm.style.display = open ? 'block' : 'none'; }
            }
            // The page the user is on just left the bar: go to the first core weather tab (a tab opened by code stays as it is)
            const cur = document.querySelector('.view-section.active')?.id.replace('tab-', '');
            if (cur) {
                const slot = _tabSlot(cur);
                if (nowHidden.includes(slot) && (_tabHiddenPrev === null || !_tabHiddenPrev.includes(slot)) && typeof setTab === 'function') setTab(_tabDash() ? 'dashboard' : 'metar');
            }
            _tabHiddenPrev = nowHidden;
            if (typeof renderTabPrefs === 'function') renderTabPrefs(p);
        }
        function renderTabPrefs(p) {
            const list = document.getElementById('tabPrefsList');
            if (!list) return;
            p = p || readTabPrefs();
            const dash = _tabDash(), admin = !!window._isAdminSession;
            document.querySelectorAll('#learnPlaceSeg button').forEach(b => { const on = (b.dataset.l === 'tab') === p.learnAsTab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            const rows = p.order.filter(n => n !== 'learn' || p.learnAsTab);
            const btn = 'width:38px;height:38px;border-radius:8px;border:1px solid #333;background:#111;color:#e8a020;font-size:14px;font-weight:700;cursor:pointer;flex-shrink:0;';
            list.innerHTML = rows.map((n, i) => {
                const label = dash && n === 'metar' ? 'DASHBOARD' : dash && n === 'taf' ? 'WEATHER' : TAB_LABELS[n];
                const prot = TAB_PROTECTED.includes(n), byAdmin = !prot && _tabAdminHidden(n) && !admin;
                let ctl;
                if (prot) ctl = '<span class="tp-core" style="font-size:12px;font-weight:700;color:var(--sub-text);letter-spacing:0.5px;text-transform:uppercase;min-width:84px;text-align:center;">🔒 Core</span>';
                else if (byAdmin) ctl = '<span class="tp-admin" style="font-size:12px;font-weight:700;color:#ff9f0a;letter-spacing:0.3px;min-width:84px;text-align:center;">Hidden by admin</span>';
                else ctl = '<label class="toggle-switch" style="flex-shrink:0;"><input type="checkbox" class="tp-sw" ' + (p.hidden.includes(n) ? '' : 'checked ') + 'aria-label="Show ' + label + '" onchange="toggleTabShown(\'' + n + '\', this.checked)"><span class="toggle-slider"></span></label>';
                return '<div class="tabpref-row" data-tab="' + n + '" style="display:flex;align-items:center;gap:8px;padding:6px 0;' + (i ? 'border-top:1px solid #222;' : '') + '">' +
                    '<div style="flex:1;font-size:13px;font-weight:700;' + (p.hidden.includes(n) || byAdmin ? 'opacity:0.5;' : '') + '">' + label + '</div>' + ctl +
                    '<button type="button" class="tp-up" style="' + btn + '" aria-label="Move ' + label + ' up" onclick="moveTab(\'' + n + '\',-1)"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
                    '<button type="button" class="tp-down" style="' + btn + '" aria-label="Move ' + label + ' down" onclick="moveTab(\'' + n + '\',1)"' + (i === rows.length - 1 ? ' disabled' : '') + '>▼</button></div>';
            }).join('');
        }
        function toggleTabShown(n, shown) {
            n = _tabSlot(n);
            if (TAB_PROTECTED.includes(n)) return;
            const p = readTabPrefs();
            p.hidden = p.hidden.filter(x => x !== n);
            if (!shown) p.hidden.push(n);
            writeTabPrefs(p); applyTabPrefs();
        }
        function moveTab(n, dir) {
            const p = readTabPrefs();
            const rows = p.order.filter(x => x !== 'learn' || p.learnAsTab);
            const i = rows.indexOf(_tabSlot(n)), j = i + dir;
            if (i === -1 || j < 0 || j >= rows.length) return;
            const a = p.order.indexOf(rows[i]), b = p.order.indexOf(rows[j]);
            [p.order[a], p.order[b]] = [p.order[b], p.order[a]];
            writeTabPrefs(p); applyTabPrefs();
        }
        function setLearnPlace(asTab) {
            const p = readTabPrefs();
            p.learnAsTab = !!asTab; p.learnSet = true;
            if (asTab) p.hidden = p.hidden.filter(x => x !== 'learn');
            writeTabPrefs(p); applyTabPrefs();
        }
        function resetTabPrefs() {   // back to the default order, nothing hidden, Learn where LEARN_TAB_DEFAULT puts it
            writeTabPrefs({ order: TAB_DEFAULT.slice(), hidden: [], learnAsTab: LEARN_TAB_DEFAULT, learnSet: false }); applyTabPrefs();
        }
        try { applyTabPrefs(); } catch (e) { console.warn('[Tabs] apply failed', e); }   // before first paint: this script runs after the tab bar is parsed
        try { document.getElementById('wxPair').classList.toggle('wx-pair', wxPair()); switchWeatherPane('metar'); } catch (e) { console.warn('[Tabs] pair failed', e); }   // the METAR tab is the one the page starts with
        function handleSwipe() {
            const swipeThreshold = 80;  // Minimum swipe distance
            const verticalThreshold = 50; // Maximum vertical movement
            
            const horizontalDiff = touchStartX - touchEndX;
            const verticalDiff = Math.abs(touchStartY - touchEndY);
            
            // Ignore if vertical scroll (not a horizontal swipe)
            if (verticalDiff > verticalThreshold) return;
            
            // Ignore if swipe too short
            if (Math.abs(horizontalDiff) < swipeThreshold) return;
            
            // Get current active tab
            const currentTab = document.querySelector('.view-section.active')?.id.replace('tab-', '');
            if (!currentTab) return;
            
            const tabOrder = getTabOrder();
            const currentIndex = tabOrder.indexOf(currentTab);
            if (currentIndex === -1) return;
            
            let newIndex;
            
            if (horizontalDiff > 0) {
                newIndex = (currentIndex + 1) % tabOrder.length;
            } else {
                newIndex = (currentIndex - 1 + tabOrder.length) % tabOrder.length;
            }
            
            setTab(tabOrder[newIndex]);
            
            // Visual feedback
            const newTab = document.getElementById(`tab-${tabOrder[newIndex]}`);
            if (newTab) {
                newTab.style.animation = 'none';
                setTimeout(() => {
                    newTab.style.animation = '';
                }, 10);
            }
        }

        // ================================================================
        // SWIPE FEEL (5.54.0) — presets and a tuner in Settings → Look & feel → Swipe feel (this device only)
        // ================================================================
        const SWIPE_FEEL_KEY = 'efb_swipe_feel';
        const SWIPE_EASES = {
            natural: 'cubic-bezier(0.25, 0.8, 0.25, 1)',
            iphone:  'cubic-bezier(0.25, 1, 0.5, 1)',   // 5.55.0: fast start, long gentle stop, like the iPhone home screen
            snappy:  'cubic-bezier(0.2, 0.9, 0.3, 1)',
            soft:    'cubic-bezier(0.22, 1, 0.36, 1)',
            easeOut: 'ease-out',
            linear:  'linear'
        };
        const SWIPE_PRESETS = {
            natural: { label: 'Natural', style: 'pager', follow: 1,    fade: 0,    threshold: 0.40, flick: 0.30, dur: 340, ease: 'iphone',  inFrom: 0.20, gap: 20 },   // 5.55.0: like paging the iPhone home screen
            snappy:  { label: 'Snappy',  style: 'pager', follow: 1,    fade: 0,    threshold: 0.22, flick: 0.30, dur: 190, ease: 'snappy',  inFrom: 0.22, gap: 16 },
            minimal: { label: 'Minimal', style: 'slide', follow: 1,    fade: 0.15, threshold: 0.25, flick: 0.35, dur: 180, ease: 'easeOut', inFrom: 0.12 },
            gentle:  { label: 'Gentle',  style: 'slide', follow: 0.92, fade: 0.45, threshold: 0.25, flick: 0.35, dur: 300, ease: 'soft',    inFrom: 0.22 },
            instant: { label: 'Instant', style: 'instant', follow: 1,  fade: 0,    threshold: 0.12, flick: 0.35, dur: 0,   ease: 'linear',  inFrom: 0 }
        };
        const SWIPE_DEFAULT = 'natural';
        function _swipeSaved() { try { const v = JSON.parse(localStorage.getItem(SWIPE_FEEL_KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
        function swipeFeel() {   // the values the swipe uses now (preset, or the preset with the tuner's changes)
            const sv = _swipeSaved() || {}, base = SWIPE_PRESETS[sv.preset] || SWIPE_PRESETS[SWIPE_DEFAULT];
            const f = Object.assign({}, base, sv.custom || {});
            const num = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
            return { style: ['pager', 'slide', 'instant'].includes(f.style) ? f.style : 'pager',
                follow: num(f.follow, 0.5, 1, 1), fade: num(f.fade, 0, 0.8, 0), threshold: num(f.threshold, 0.1, 0.5, 0.3), flick: num(f.flick, 0.15, 1.2, 0.4),
                dur: num(f.dur, 0, 600, 280), ease: SWIPE_EASES[f.ease] || SWIPE_EASES.natural, easeKey: SWIPE_EASES[f.ease] ? f.ease : 'natural', inFrom: num(f.inFrom, 0, 0.5, 0.22), gap: num(f.gap, 0, 40, 0),
                preset: SWIPE_PRESETS[sv.preset] ? sv.preset : SWIPE_DEFAULT, custom: !!(sv.custom && Object.keys(sv.custom).length) };
        }
        window.swipeFeel = swipeFeel;
        function setSwipePreset(name) {
            if (!SWIPE_PRESETS[name]) return;
            try { localStorage.setItem(SWIPE_FEEL_KEY, JSON.stringify({ preset: name })); } catch (e) {}
            renderSwipeFeel();
        }
        function setSwipeValue(key, value) {
            const sv = _swipeSaved() || { preset: SWIPE_DEFAULT };
            sv.custom = Object.assign({}, sv.custom || {}, { [key]: (key === 'style' || key === 'ease') ? value : +value });
            try { localStorage.setItem(SWIPE_FEEL_KEY, JSON.stringify(sv)); } catch (e) {}
            renderSwipeFeel(true);
        }
        function swipeFeelCode() {
            const f = swipeFeel();
            return 'swipe ' + f.style + ' · follow ' + f.follow + ' · fade ' + f.fade + ' · threshold ' + Math.round(f.threshold * 100) + '% · flick ' + f.flick
                + ' · ' + f.dur + ' ms · ' + f.easeKey + (f.style === 'slide' ? ' · in ' + Math.round(f.inFrom * 100) + '%' : '') + (f.style === 'pager' ? ' · gap ' + f.gap + ' px' : '');
        }
        function copySwipeFeel() {
            const t = swipeFeelCode();
            const done = () => { if (typeof showToast === 'function') showToast('Swipe settings copied'); };
            try { navigator.clipboard.writeText(t).then(done, () => { prompt('Copy these settings:', t); }); } catch (e) { prompt('Copy these settings:', t); }
        }
        const SWIPE_SLIDERS = [
            { k: 'follow', label: 'Follows finger', min: 0.5, max: 1, step: 0.02, fmt: v => Math.round(v * 100) + '%' },
            { k: 'dur', label: 'Settle time', min: 80, max: 600, step: 10, fmt: v => v + ' ms' },
            { k: 'threshold', label: 'Drag to switch', min: 0.1, max: 0.5, step: 0.01, fmt: v => Math.round(v * 100) + '% of width' },
            { k: 'flick', label: 'Flick speed', min: 0.15, max: 1.2, step: 0.05, fmt: v => v.toFixed(2) + ' px/ms' },
            { k: 'fade', label: 'Fade (slide)', min: 0, max: 0.8, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
            { k: 'inFrom', label: 'Slide-in distance', min: 0, max: 0.5, step: 0.02, fmt: v => Math.round(v * 100) + '% of width' },
            { k: 'gap', label: 'Page gap (pager)', min: 0, max: 40, step: 2, fmt: v => v + ' px' }   // 5.55.1: space between the pages, like the iPhone home screen
        ];
        function renderSwipeFeel(keepSliders) {
            const body = document.getElementById('swipeFeelBody'), cur = document.getElementById('swipeFeelCur');
            const f = swipeFeel();
            if (cur) cur.textContent = SWIPE_PRESETS[f.preset].label + (f.custom ? ' (tuned)' : '');
            if (!body) return;
            const chips = Object.keys(SWIPE_PRESETS).map(k => '<button type="button" class="sw-chip' + (k === f.preset && !f.custom ? ' on' : '') + '" onclick="setSwipePreset(\'' + k + '\')">' + SWIPE_PRESETS[k].label + '</button>').join('');
            const sel = (k, opts, v) => '<select class="sw-sel" onchange="setSwipeValue(\'' + k + '\', this.value)">' + opts.map(o => '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
            if (keepSliders && body.querySelector('.sw-sliders')) {   // only refresh the labels while dragging a slider
                SWIPE_SLIDERS.forEach(s => { const o = body.querySelector('[data-swv="' + s.k + '"]'); if (o) o.textContent = s.fmt(f[s.k]); });
                body.querySelectorAll('.sw-chip').forEach((c, i) => c.classList.toggle('on', Object.keys(SWIPE_PRESETS)[i] === f.preset && !f.custom));
                const code = body.querySelector('.sw-code'); if (code) code.textContent = swipeFeelCode();
                return;
            }
            body.innerHTML = '<div class="sw-chips">' + chips + '</div>'
                + '<div class="sw-row"><span>Style</span>' + sel('style', [['pager', 'Pager: next page attached'], ['slide', 'Slide in'], ['instant', 'Instant (no movement)']], f.style) + '</div>'
                + '<div class="sw-row"><span>Curve</span>' + sel('ease', [['iphone', 'iPhone'], ['natural', 'Natural'], ['snappy', 'Snappy'], ['soft', 'Soft (long tail)'], ['easeOut', 'Ease out'], ['linear', 'Linear']], f.easeKey) + '</div>'
                + '<div class="sw-sliders">' + SWIPE_SLIDERS.map(s => '<label class="sw-sl"><span>' + s.label + ' <b data-swv="' + s.k + '">' + s.fmt(f[s.k]) + '</b></span>'
                    + '<input type="range" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + f[s.k] + '" oninput="setSwipeValue(\'' + s.k + '\', this.value)"></label>').join('') + '</div>'
                + '<div class="sw-code">' + swipeFeelCode() + '</div>'
                + '<div class="sw-perf">' + (window._swipePerf ? 'Last swipe on this device: <b>' + window._swipePerf.fps + ' fps</b>, slowest frame ' + window._swipePerf.worst + ' ms'
                    + (window._swipePerf.worst > 50 ? ' (a visible hitch)' : window._swipePerf.worst > 34 ? ' (a small skip)' : ' (smooth)') : 'Swipe on any tab, then come back here to see how smoothly it ran.') + '</div>'
                + '<div class="sw-btns"><button type="button" class="sw-btn" onclick="copySwipeFeel()">Copy settings</button><button type="button" class="sw-btn" onclick="setSwipePreset(\'' + SWIPE_DEFAULT + '\')">Reset</button></div>';
        }
        window.setSwipePreset = setSwipePreset; window.setSwipeValue = setSwipeValue; window.copySwipeFeel = copySwipeFeel; window.renderSwipeFeel = renderSwipeFeel;

        // ================================================================
        // SWIPE NAVIGATION — minimal gesture detector, delegates to setTab()
        // ================================================================
        (function () {
            if (!('ontouchstart' in window)) return;

            let sx = 0, sy = 0, settled = false, isHoriz = false, locked = false;
            const MIN_DIST = 40;   // px before we commit
            const ANGLE    = 0.75; // tan(~37°) — must be more horizontal than this

            function blocked(t) {
                return t.closest('.quick-select-row') ||
                       t.closest('.tabs') ||
                       t.closest('#settingsHub') ||            // 5.61.0: the Settings & Help hub: the tab behind must not change
                       t.closest('#tools-extension-panel') ||
                       t.closest('#windsAloftModal') ||        // modal content — don't swipe
                       t.closest('.modal-overlay') ||          // 5.48.1: any open dialog (large wind rose and its slider, nearby, AWOS …) — the tab behind must not change
                       t.closest('.map-layer-bar') ||          // horizontally scrollable map controls
                       t.closest('.map-level-bar') ||
                       t.closest('.wa-scroll') ||              // WINDS table scrolls sideways
                       t.closest('#multiMap') ||               // dashboard map — Leaflet handles pan
                       document.body.classList.contains('map-fs-on') || // full-screen map: no tab swipes
                       t.closest('.dash-taf-block') ||        // per-card forecast text — don't swipe
                       t.closest('.leaflet-container') ||      // any other Leaflet map
                       t.closest('.find-panel') ||            // airport list under the search field
                       (t.tagName === 'INPUT' && t.type === 'range') || // sliders are horizontal too
                       document.getElementById('windsAloftModal')?.style.display === 'flex' || // backdrop tap
                       document.getElementById('formula-modal')?.style.display === 'flex' ||   // other modals
                       (typeof toolsExtensionState !== 'undefined' && toolsExtensionState.isOpen) ||
                       window._sortMode?.active;
            }

            // 5.54.0: the page follows the finger. The feel comes from swipeFeel() (Settings → Look & feel → Swipe feel):
            //   style 'pager'  the next tab is attached at the edge and both move together (phones; wider screens use 'slide')
            //         'slide'  the page slides (and fades) out, the next one slides in from the side the finger came from
            //         'instant' nothing moves; the tab switches on release (before 5.54.0)
            //   follow (finger ratio), fade, threshold (share of the width), flick (px/ms), dur (ms), ease, inFrom (slide start, share of width)
            // Release past the threshold or with a flick commits; otherwise it springs back. Reduce Motion: no movement.
            let dragEl = null, nbEl = null, nbDir = 0, lastX = 0, lastT = 0, vel = 0, raf = 0, curDx = 0, baseY = 0, nbBaseY = 0, F = null, pagerOn = false, dragW = 0;
            const restY = el => { try { const m = getComputedStyle(el).transform.match(/matrix\(([^)]+)\)/); return m ? parseFloat(m[1].split(',')[5]) || 0 : 0; } catch (e) { return 0; } };
            const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            const scroller = () => document.getElementById('content-scroll');
            const W = () => dragW || (dragEl && dragEl.offsetWidth) || window.innerWidth || 390;   // 5.54.2: width read once per drag, not every frame
            function neighbour(dir) {   // dir -1: finger moving left → next tab; +1 → previous tab
                const order = getTabOrder(), cur = dragEl && dragEl.id.replace('tab-', ''), i = order.indexOf(cur);
                if (i === -1) return null;
                return document.getElementById('tab-' + order[(i + (dir < 0 ? 1 : -1) + order.length) % order.length]);
            }
            function dropNeighbour() {
                if (!nbEl) return;
                ['position', 'top', 'left', 'width', 'display', 'transform', 'opacity', 'transition', 'willChange', 'pointerEvents', 'zIndex'].forEach(k => nbEl.style[k] = '');
                nbEl = null; nbDir = 0;
            }
            // 5.54.2: frame meter: how smoothly the last swipe ran on this device (shown in the Swipe feel tuner)
            let meter = null;
            function meterStart() {
                if (meter) return;
                const m = meter = { gaps: [], last: performance.now(), on: true };
                requestAnimationFrame(function loop(t) { if (!m.on) return; m.gaps.push(t - m.last); m.last = t; requestAnimationFrame(loop); });
            }
            function meterStop() {
                if (!meter) return;
                const m = meter; meter = null; m.on = false;
                const g = m.gaps.slice(1).filter(x => x > 0);
                if (g.length < 3) return;
                const avg = g.reduce((a, x) => a + x, 0) / g.length;
                window._swipePerf = { fps: Math.round(1000 / avg), worst: Math.round(Math.max.apply(null, g)), frames: g.length, at: Date.now() };
            }
            function placeNeighbour(dir) {
                if (nbEl && nbDir === dir) return;
                dropNeighbour();
                const el = neighbour(dir), sc = scroller();
                if (!el || !sc || el === dragEl) return;
                const cs = getComputedStyle(sc);
                if (cs.position === 'static') sc.style.position = 'relative';
                nbEl = el; nbDir = dir;
                el.style.display = 'block'; el.style.position = 'absolute'; el.style.pointerEvents = 'none'; el.style.zIndex = '1';
                el.classList.remove('hidden');   // 5.71.0: the Weather page keeps this mark until it is opened for the first time: an empty page came in under the finger
                const lead = window.SPELL && SPELL.lead ? SPELL.lead(el.id.slice(4)) : 0;   // Spellbound: room for the airport's name above the sheet
                el.style.top = (sc.scrollTop + parseFloat(cs.paddingTop || 0) + lead) + 'px';
                el.style.left = dragEl.offsetLeft + 'px'; el.style.width = dragEl.offsetWidth + 'px';
                el.style.transition = 'none'; el.style.opacity = '1'; el.style.willChange = 'transform';   // own layer: moving it each frame does not repaint
                nbBaseY = restY(dragEl);
            }
            function paint() {
                raf = 0;
                if (!dragEl) return;
                const w = W(), x = curDx * F.follow;
                dragEl.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + baseY + 'px,0)';
                if (pagerOn) {
                    if (Math.abs(curDx) > 1) placeNeighbour(curDx < 0 ? -1 : 1);
                    const step = w + F.gap;   // 5.55.1: a gap between the pages
                    if (nbEl) nbEl.style.transform = 'translate3d(' + (x + (nbDir < 0 ? step : -step)).toFixed(1) + 'px,' + nbBaseY + 'px,0)';
                } else {
                    dragEl.style.opacity = String(1 - Math.min(Math.abs(curDx) / w, 1) * F.fade);
                }
            }
            function clearDrag(el) {
                if (!el) return;
                el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; el.style.willChange = '';
            }
            function springBack() {
                const el = dragEl, nb = nbEl, w = W(), d = Math.max(140, Math.round(F.dur * 0.8));
                dragEl = null;
                if (!el) return;
                const tr = 'transform ' + d + 'ms ' + F.ease + ', opacity ' + d + 'ms ' + F.ease;
                el.style.transition = tr; el.style.transform = 'translate3d(0,' + baseY + 'px,0)'; el.style.opacity = '1';
                if (nb) { nb.style.transition = tr; nb.style.transform = 'translate3d(' + (nbDir < 0 ? w + F.gap : -(w + F.gap)) + 'px,' + nbBaseY + 'px,0)'; }
                setTimeout(() => { clearDrag(el); if (nbEl === nb) dropNeighbour(); meterStop(); }, d + 20);
            }
            function finishTo(next, inc) {   // switch tabs without replaying the page's reveal animation
                setTab(next);
                if (inc) inc.classList.add('swipe-committed');
            }
            function slideTo(next, dir) {   // dir -1: finger moved left (next tab comes from the right); +1: from the left
                const out = dragEl, nb = nbEl, w = W();
                dragEl = null;
                if (!out || reduced() || F.style === 'instant') { clearDrag(out); dropNeighbour(); meterStop(); return setTab(next); }
                if (pagerOn && nb && nb.id === 'tab-' + next) {
                    // 5.55.0: the pages carry on at the finger's speed: this curve starts at about 4× its average speed,
                    // so time = 4 × distance left / finger speed (a hard flick settles fast, a slow drag takes the full time)
                    const left = Math.max(0, w + F.gap - Math.abs(curDx * F.follow)), v = Math.abs(vel);
                    const dur = v > 0.2 ? Math.round(Math.min(F.dur, Math.max(160, 4 * left / v))) : F.dur;
                    const tr = 'transform ' + dur + 'ms ' + F.ease;
                    out.style.transition = tr; nb.style.transition = tr;
                    out.style.transform = 'translate3d(' + Math.round(dir * (w + F.gap)) + 'px,' + baseY + 'px,0)';
                    nb.style.transform = 'translate3d(0,' + nbBaseY + 'px,0)';
                    setTimeout(() => { clearDrag(out); dropNeighbour(); finishTo(next, document.getElementById('tab-' + next)); requestAnimationFrame(meterStop); }, dur + 10);
                    return;
                }
                dropNeighbour();
                const outMs = Math.max(80, Math.round(F.dur * 0.4));
                out.style.transition = 'transform ' + outMs + 'ms ease-in, opacity ' + outMs + 'ms ease-in';
                out.style.transform = 'translate3d(' + Math.round(dir * w * 0.32) + 'px,' + baseY + 'px,0)';
                out.style.opacity = F.fade > 0 ? '0' : '1';
                setTimeout(() => {
                    clearDrag(out);
                    setTab(next);
                    const inc = _tabPage(next);
                    if (!inc) return;
                    inc.style.setProperty('--swipe-from', (-dir * Math.round(w * F.inFrom)) + 'px');
                    inc.style.setProperty('--swipe-y', restY(inc) + 'px');
                    inc.style.setProperty('--swipe-dur', F.dur + 'ms');
                    inc.style.setProperty('--swipe-ease', F.ease);
                    inc.style.setProperty('--swipe-op', F.fade > 0 ? '0' : '1');
                    inc.classList.remove('swipe-in', 'swipe-committed'); void inc.offsetWidth; inc.classList.add('swipe-in');
                    // hand over to 'swipe-committed' (animation: none) so the page's own reveal does not replay afterwards
                    setTimeout(() => { inc.classList.add('swipe-committed'); inc.classList.remove('swipe-in'); meterStop(); }, F.dur + 40);
                }, outMs);
            }

            document.addEventListener('touchstart', e => {
                // Always reset state on new touch
                settled = false;
                isHoriz = false;
                locked  = false;
                if (dragEl) { clearDrag(dragEl); dragEl = null; }
                dropNeighbour(); meterStop();
                if (blocked(e.target)) {
                    locked = true;   // prevent any gesture from this touch
                    return;
                }
                sx = e.touches[0].clientX;
                sy = e.touches[0].clientY;
                lastX = sx; lastT = Date.now(); vel = 0; curDx = 0;
                F = swipeFeel();
            }, { passive: true });

            document.addEventListener('touchmove', e => {
                if (locked) return;
                const x = e.touches[0].clientX, now = Date.now();
                if (settled) {
                    if (!isHoriz) return;
                    e.preventDefault();
                    const dt = Math.max(now - lastT, 1); vel = 0.8 * ((x - lastX) / dt) + 0.2 * vel; lastX = x; lastT = now;
                    if (dragEl) { curDx = x - sx; if (!raf) raf = requestAnimationFrame(paint); }
                    return;
                }
                const dx = x - sx;
                const dy = e.touches[0].clientY - sy;
                if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                settled = true;
                isHoriz = Math.abs(dx) > Math.abs(dy) * ANGLE;
                if (!isHoriz) { locked = true; return; }
                e.preventDefault();
                lastX = x; lastT = now;
                // Follow the finger
                const cur = document.querySelector('#wxPair.wx-pair') || document.querySelector('.view-section.active');
                if (cur && F && F.style !== 'instant' && !reduced()) {
                    const sc = scroller();
                    pagerOn = F.style === 'pager' && !!sc && getComputedStyle(sc).display !== 'contents';
                    baseY = restY(cur); dragEl = cur; dragW = cur.offsetWidth || 0; dragEl.style.transition = 'none'; dragEl.style.willChange = 'transform, opacity';
                    curDx = dx; raf = raf || requestAnimationFrame(paint); meterStart();
                }
            }, { passive: false });

            document.addEventListener('touchend', e => {
                if (!isHoriz || locked) { if (dragEl) springBack(); return; }
                const dx = e.changedTouches[0].clientX - sx;
                const w = W();
                const flick = Math.abs(vel) > F.flick && Math.sign(vel) === Math.sign(dx) && Math.abs(dx) >= MIN_DIST;
                const commit = Math.abs(dx) >= Math.max(MIN_DIST, w * F.threshold) || flick || (!dragEl && Math.abs(dx) >= MIN_DIST);
                if (!commit) { springBack(); return; }

                const order = getTabOrder();
                const cur   = document.querySelector('.view-section.active')?.id.replace('tab-', '');
                const idx   = order.indexOf(cur);
                if (idx === -1) { springBack(); return; }

                // swipe right (dx > 0) → go to previous tab; left → next tab
                const next = dx > 0
                    ? order[(idx - 1 + order.length) % order.length]
                    : order[(idx + 1) % order.length];

                slideTo(next, dx > 0 ? 1 : -1);
            }, { passive: true });
            document.addEventListener('touchcancel', () => { if (dragEl) springBack(); else dropNeighbour(); }, { passive: true });

        })();


        function openExternal(url) {
            const a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    
        // ================================================================
        // EDIT-MODE DRAG TO REORDER UTILITY
        // ================================================================
        window._sortMode = {
            active: false,
            dragEl: null,
            fromIndex: -1,
            toIndex: -1,
            startY: 0,
            container: null,
            itemClass: null
        };
        
        function initSortable(containerEl, itemClass, toggleBtnId, onReorder) {
            const toggleBtn = document.getElementById(toggleBtnId);
            if (!toggleBtn) return;
        
            // Toggle edit mode on/off
            toggleBtn.addEventListener('click', () => {
                const sm = window._sortMode;
                const entering = !sm.active;
                sm.active     = entering;
                sm.container  = entering ? containerEl : null;
                sm.itemClass  = itemClass;
        
                toggleBtn.innerText      = entering ? '✓ Done' : '⇅ Reorder';
                toggleBtn.style.background  = entering ? 'var(--success)' : 'rgba(10,132,255,0.12)';
                toggleBtn.style.color       = entering ? '#000' : 'var(--accent)';
                toggleBtn.style.borderColor = entering ? 'var(--success)' : 'var(--accent)';
        
                // Show/hide drag handles
                containerEl.querySelectorAll('.' + itemClass).forEach(el => {
                    let handle = el.querySelector('.sort-handle');
                    if (entering) {
                        if (!handle) {
                            handle = document.createElement('div');
                            handle.className = 'sort-handle';
                            handle.innerHTML = '&#8942;&#8942;'; // ⋮⋮
                            el.prepend(handle);
                        }
                        handle.style.display = 'flex';
                        el.style.transition = 'box-shadow 0.2s, transform 0.2s';
                    } else {
                        if (handle) handle.style.display = 'none';
                        el.style.transform = '';
                        el.style.boxShadow = '';
                        el.style.outline   = '';
                    }
                });
        
                if (entering) {
                    navigator.vibrate?.(30);
                } else {
                    onReorder(-1, -1, true); // signal "save final order"
                }
            });
        
            // Drag only active in edit mode
            containerEl.addEventListener('touchstart', e => {
                const sm = window._sortMode;
                if (!sm.active || sm.container !== containerEl) return;
                const item = e.target.closest('.' + itemClass);
                if (!item) return;
        
                sm.dragEl    = item;
                sm.startY    = e.touches[0].clientY;
                sm.fromIndex = [...containerEl.querySelectorAll('.' + itemClass)].indexOf(item);
                sm.toIndex   = sm.fromIndex;
        
                item.style.outline   = '2px solid var(--accent)';
                item.style.boxShadow = '0 8px 24px rgba(0,0,0,0.5)';
                item.style.transform = 'scale(0.98)';
                navigator.vibrate?.(25);
            }, { passive: true });
        
            containerEl.addEventListener('touchmove', e => {
                const sm = window._sortMode;
                if (!sm.active || !sm.dragEl || sm.container !== containerEl) return;
                e.preventDefault();
        
                const touchY = e.touches[0].clientY;
                const items  = [...containerEl.querySelectorAll('.' + sm.itemClass)];
                let overIndex = sm.toIndex;
        
                items.forEach((el, i) => {
                    const rect = el.getBoundingClientRect();
                    if (touchY >= rect.top && touchY <= rect.bottom) overIndex = i;
                });
        
                if (overIndex !== sm.toIndex && overIndex >= 0) {
                    const ref = overIndex < sm.toIndex
                        ? items[overIndex]
                        : items[overIndex].nextSibling;
                    containerEl.insertBefore(sm.dragEl, ref || null);
                    sm.toIndex = overIndex;
                }
            }, { passive: false });
        
            const endDrag = () => {
                const sm = window._sortMode;
                if (!sm.dragEl) return;
                sm.dragEl.style.outline   = '';
                sm.dragEl.style.boxShadow = '';
                sm.dragEl.style.transform = '';
        
                const from = sm.fromIndex;
                const to   = sm.toIndex;
                sm.dragEl  = null;
        
                if (from !== to) onReorder(from, to, false);
            };
        
            containerEl.addEventListener('touchend',    endDrag, { passive: true });
            containerEl.addEventListener('touchcancel', endDrag, { passive: true });
        }
    
        // ================================================================
        // 28. MULTI-AIRPORT DASHBOARD
        // ================================================================
        // Auto-refresh cadence for the dashboard. METAR validity is ~60 min, so
        // 20-minute refresh keeps cards reasonably fresh while staying well
        // under the backend's per-IP hourly rate limit even on busy dashboards.
        const MULTI_REFRESH_MS = 20 * 60 * 1000;
        let multiAirports = [];
        let multiDataCache = {};
        let multiRefreshInterval = null;
        const _fetchingIcaos = new Set(); // guard against concurrent fetches for same airport

        // Warm the in-memory card cache from whatever secureFetch already stashed
        // in localStorage on a previous visit. multiDataCache lives only in memory,
        // so without this every dashboard open starts blank and each card sits on
        // "Loading…" until the concurrency-2 fetch pool reaches it — even when the
        // data is already cached locally. Hydrating first lets cards paint instantly
        // (stale-while-revalidate); refreshMultiData still fetches fresh data behind
        // the scenes and re-renders. Reads mirror the shape fetchMultiAirportData writes.
        function hydrateMultiCacheFromLocal() {
            for (const icao of multiAirports) {
                if (multiDataCache[icao]) continue;
                try {
                    const mRaw = localStorage.getItem(`cache_/api/weather?type=metar&station=${icao}`);
                    if (!mRaw) continue;
                    const mObj  = JSON.parse(mRaw);
                    const metar = mObj && mObj.data;
                    if (!metar || metar.error || !metar.raw) continue;

                    const sRaw    = localStorage.getItem(`cache_/api/weather?type=station&station=${icao}`);
                    const station = sRaw ? (JSON.parse(sRaw).data || null) : null;

                    let hasTaf = false;
                    try {
                        const tRaw = localStorage.getItem(`cache_/api/weather?type=taf&station=${icao}`);
                        hasTaf = !!(tRaw && JSON.parse(tRaw).data && JSON.parse(tRaw).data.raw);
                    } catch(e) {}

                    multiDataCache[icao] = {
                        metar,
                        hasTaf,
                        stationName:      (station && station.name) || icao,
                        stationIata:      (station && station.iata) || '',
                        stationCountry:   (station && station.country) || '',
                        stationElevation: (station && station.elevation_ft != null) ? station.elevation_ft : null,
                        stationLat:       (station && station.latitude  != null) ? station.latitude  : null,
                        stationLon:       (station && station.longitude != null) ? station.longitude : null,
                        stationRunways:   (station && Array.isArray(station.runways)) ? station.runways : [],
                        stationMagVar:    (station && station.magnetic_variation != null && isFinite(Number(station.magnetic_variation))) ? Number(station.magnetic_variation) : null,
                        fetchTime:        (mObj && mObj.ts) || Date.now(),
                    };
                } catch(e) { /* skip this airport, it'll fill in on refresh */ }
            }
        }

        async function loadMultiAirports() {
            // Hydrate cloud-synced custom groups first
            if (typeof loadCustomGroupsFromCloud === 'function') {
                await loadCustomGroupsFromCloud();
            }
            // Try cloud first, then local
            const cloudData = await Storage.get('efb_multi_airports');
            const localData = localStorage.getItem('efb_multi_airports');
            
            if (cloudData && Array.isArray(cloudData)) {
                multiAirports = cloudData;
            } else if (localData) {
                try { multiAirports = JSON.parse(localData); } catch(e) { multiAirports = []; }
                if (!Array.isArray(multiAirports)) multiAirports = [];
            } else {
                multiAirports = [];
            }
            // Paint cards immediately from last-known local cache, then refresh below.
            hydrateMultiCacheFromLocal();
            renderMultiDashboard();
            // Show the saved view (List / Cards) — must run after multiGrid + multiMap exist
            if (typeof getDashView === 'function' && typeof setDashView === 'function') {
                setDashView(getDashView());
            }

            // Refresh once on open (no periodic polling)
            if (multiRefreshInterval) clearInterval(multiRefreshInterval);
            if (multiAirports.length > 0) {
                refreshMultiData();
                /* no periodic refresh: open / reopen / manual only */
            }
        }

        async function saveMultiAirports() {
            localStorage.setItem('efb_multi_airports', JSON.stringify(multiAirports));
            await Storage.set('efb_multi_airports', multiAirports);
        }

        async function addMultiAirport(code) {   // code: picked from the airport list; without it, what was typed
            const input = document.getElementById('multiAddInput');
            if (typeof code !== 'string' && _find.el === input && input.value.trim()) return findEnter();
            const raw   = (typeof code === 'string' ? code : input.value).trim().toUpperCase();

            if (!raw || raw.length < 3 || raw.length > 4) {
                showToast('⚠️ Type a code (KJFK, JFK) or part of a name, then pick from the list');
                return;
            }

            if (multiAirports.length >= 999) {
                showToast('⚠️ Maximum 999 airports');
                return;
            }

            const addBtn = document.querySelector('.multi-add-btn');
            if (addBtn) { addBtn.innerText = '⏳'; addBtn.disabled = true; }

            let icao = raw;

            try {
                // If 3 letters, treat as IATA and resolve to ICAO via search
                if (raw.length === 3) {
                    const res = await secureFetch(`/api/weather?type=search&station=${encodeURIComponent(raw)}`);

                    // Handle both array and object-with-numeric-keys responses
                    let station = null;
                    if (Array.isArray(res)) {
                        station = res[0] || null;
                    } else if (res && typeof res === 'object') {
                        const items = Object.values(res).filter(
                            item => item && typeof item === 'object' && item.icao
                        );
                        station = items[0] || null;
                    }

                    if (!station?.icao) {
                        showToast(`❌ Could not find airport for "${raw}"`);
                        return;
                    }

                    icao = station.icao.toUpperCase();
                    showToast(`🔍 ${raw} → ${icao}`);
                }

                if (multiAirports.includes(icao)) {
                    showToast(`⚠️ Already tracking ${icao}`);
                    return;
                }

                multiAirports.push(icao);
                saveMultiAirports();
                input.value = '';

                renderMultiDashboard();
                fetchMultiAirportData(icao);

                if (!multiRefreshInterval) {
                    /* no periodic refresh: open / reopen / manual only */
                }

            } catch(e) {
                console.error('[addMultiAirport] Error:', e);
                showToast(`❌ Failed to resolve "${raw}" — check connection`);
            } finally {
                if (addBtn) { addBtn.innerText = '+ Add'; addBtn.disabled = false; }
            }
        }

        // Remove asks nothing; the note at the bottom brings the airport back, in its old place. Several in a row come back together.
        let _dashGone = [], _dashGoneT = null;
        function removeMultiAirport(icao) {
            const at = multiAirports.indexOf(icao); if (at < 0) return;
            _dashGone.push({ icao, at, data: multiDataCache[icao] });
            multiAirports = multiAirports.filter(i => i !== icao);
            delete multiDataCache[icao];
            saveMultiAirports();
            renderMultiDashboard();
            clearTimeout(_dashGoneT); _dashGoneT = setTimeout(() => { _dashGone = []; }, 8000);
            showToast(_dashGone.length > 1 ? `${_dashGone.length} airports removed` : `${icao} removed`, 8000, { label: 'Undo', run: _dashUndoRemove });

            if (multiAirports.length === 0 && multiRefreshInterval) {
                clearInterval(multiRefreshInterval);
                multiRefreshInterval = null;
            }
        }
        function _dashUndoRemove() {
            clearTimeout(_dashGoneT);
            const back = _dashGone.splice(0).reverse().filter(g => !multiAirports.includes(g.icao));
            back.forEach(g => { multiAirports.splice(Math.min(g.at, multiAirports.length), 0, g.icao); if (g.data && !multiDataCache[g.icao]) multiDataCache[g.icao] = g.data; });
            saveMultiAirports(); renderMultiDashboard();
            back.filter(g => !multiDataCache[g.icao]).forEach(g => fetchMultiAirportData(g.icao));
        }

        async function fetchMultiAirportData(icao) {
            if (_fetchingIcaos.has(icao)) return;   // already in-flight for this airport
            _fetchingIcaos.add(icao);
            try {
                // TAF always goes through secureFetch: it serves the cached copy only
                // while fresh (< 30 min) and refetches otherwise — never trust a raw
                // localStorage entry of unknown age for a forecast.
                const fast = fastOn();
                const tafPromise = fast && Date.now() - _dashNoTaf[icao] < 72e5 ? Promise.resolve(null) : secureFetch(`/api/weather?type=taf&station=${icao}`).catch(() => null);

                // Fetch METAR + Station in parallel
                const [metarRes, stationRes] = await Promise.allSettled([
                    secureFetch(`/api/weather?type=metar&station=${icao}`),
                    secureFetch(`/api/weather?type=station&station=${icao}`)
                ]);

                // Resolve TAF ("fastload": the card does not wait for a slow one; its Forecast button comes when it is there)
                const has = t => !!(t?.raw && !t?.error);
                const taf = await (fast ? Promise.race([tafPromise, new Promise(ok => setTimeout(ok, 30))]) : tafPromise);   // undefined: not there yet
                const hasTaf = taf === undefined ? !!(multiDataCache[icao] && multiDataCache[icao].hasTaf) : has(taf);
                if (taf === undefined) tafPromise.then(t => { const c = multiDataCache[icao]; if (c && c.hasTaf !== has(t)) { c.hasTaf = has(t); renderMultiCard(icao); } });

                if (metarRes.status === 'fulfilled' && metarRes.value && !metarRes.value.error) {
                    const station = stationRes.status === 'fulfilled' ? stationRes.value : null;
                    multiDataCache[icao] = {
                        metar:            metarRes.value,
                        hasTaf,
                        stationName:      station?.name || icao,
                        stationIata:      station?.iata || '',
                        stationCountry:   station?.country || '',
                        stationElevation: station?.elevation_ft ?? null,
                        stationLat:       station?.latitude  ?? null,
                        stationLon:       station?.longitude ?? null,
                        stationRunways:   Array.isArray(station?.runways) ? station.runways : [],
                        stationMagVar:    (station?.magnetic_variation != null && isFinite(Number(station.magnetic_variation))) ? Number(station.magnetic_variation) : null,
                        fetchTime:        Date.now()
                    };
                    renderMultiCard(icao);
                } else {
                    // Surface the failure in the card so it doesn't sit on "Loading…" forever
                    const errMsg = (metarRes.status === 'rejected' && metarRes.reason?.message)
                        || metarRes.value?.error
                        || 'No data returned';
                    console.warn(`[Multi] METAR fetch failed for ${icao}:`, errMsg);
                    _renderMultiCardError(icao, errMsg);
                }
            } catch(e) {
                console.error(`[Multi] Error fetching ${icao}:`, e);
                _renderMultiCardError(icao, e.message || 'Fetch error');
            } finally {
                _fetchingIcaos.delete(icao);            // always release the lock
            }
        }

        const _metarSavedAt = icao => { try { return JSON.parse(localStorage.getItem(`cache_/api/weather?type=metar&station=${icao}`)).ts || 0; } catch (e) { return 0; } };   // when it was saved here
        async function forceRefreshDashboard() {
            const btn = document.getElementById('multiRefreshBtn');
            if (btn) { btn.classList.add('is-busy'); btn.disabled = true; }
            
            spellTell('post', 'ask');
            // New METARs are wanted for all tracked airports; the saved ones stay until they are there
            const since = Date.now();
            multiAirports.forEach(icao => askAnew(`cache_/api/weather?type=metar&station=${icao}`));
            
            await refreshMultiData();
            const got = !multiAirports.length || multiAirports.some(i => _metarSavedAt(i) >= since);
            
            if (btn) { btn.classList.remove('is-busy'); btn.disabled = false; }
            showToast(got ? '✅ Dashboard refreshed' : navigator.onLine === false ? '📡 No connection. The saved reports stay.' : '⚠️ No new reports came. The saved ones stay.');
            spellTell('post', got ? 'here' : 'none');
        }
    
        // Pool runner: process `items` with at most `limit` in flight. Returns when
        // every worker has settled. Used to throttle dashboard fetches so AVWX
        // doesn't 429 us when the user is tracking many airports.
        async function _runPooled(items, limit, fn) {
            const queue = items.slice();
            const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
                while (queue.length > 0) {
                    const item = queue.shift();
                    try { await fn(item); } catch(e) { /* fn handles its own errors */ }
                }
            });
            await Promise.all(workers);
        }

        // AWC users: fetch every tracked airport's METAR in one request (chunks of 40)
        // and drop each result into the normal per-airport cache entry, so the
        // per-airport flow below is served from cache. Any failure is ignored.
        async function _prefetchMetarBatch() {
            try {
                if (window._efbDataSource === undefined && window._efbDataSourcePromise) {
                    await Promise.race([window._efbDataSourcePromise, new Promise(r => setTimeout(r, 3000))]);
                }
                if (window._efbDataSource !== 'awc') return;
                const list = [...new Set(multiAirports.map(c => String(c || '').toUpperCase()))].filter(c => /^[A-Z0-9]{4}$/.test(c));
                for (let i = 0; i < list.length; i += 40) {
                    const chunk = list.slice(i, i + 40);
                    let res = null;
                    const ep = '/api/weather?type=metar_batch&station=' + chunk.join(',');
                    // Never serve (or keep) a saved copy of the batch itself: the per-airport entries are the cache.
                    try { localStorage.removeItem('cache_' + ep); } catch (e) {}
                    try { res = await secureFetch(ep); } catch (e) { continue; }
                    try { localStorage.removeItem('cache_' + ep); } catch (e) {}
                    if (!res || typeof res !== 'object' || res.error) continue;
                    chunk.forEach(icao => {
                        const m = res[icao];
                        if (!m || typeof m !== 'object' || !m.raw) return;
                        try { localStorage.setItem(`cache_/api/weather?type=metar&station=${icao}`, JSON.stringify({ ts: Date.now(), data: m })); } catch (e) {}
                    });
                }
            } catch (e) { console.warn('[Multi] batch METAR skipped:', e && e.message); }
        }

        // "fastload": one request for everything the dashboard needs (type=dash). The answers go into the normal per-airport saved copies, so the
        // per-airport code below finds them there; an airport that is missing in the answer is asked for alone, as before.
        // Airports that have no TAF at the moment: not asked for alone for two hours (kept on the device, efb_no_taf)
        const _dashNoTaf = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('efb_no_taf') || '{}') || {}; } catch (e) {} for (const i in o) if (!(Date.now() - o[i] < 72e5)) delete o[i]; return o; })();
        async function _prefetchDash() {
            const F = window.__fast, list = [...new Set(multiAirports.map(c => String(c || '').toUpperCase()))].filter(c => /^[A-Z0-9]{4}$/.test(c));
            const keep = async answer => {
                try {
                    const res = await answer; if (!res || !res.ok) return false;
                    const d = await res.json(), ts = Date.now();
                    if (d._stale || d._offline) return false;   // an old bundle a service worker had kept: its reports must not count as new
                    for (const t of ['metar', 'taf', 'station']) for (const i in d[t] || {}) {
                        if (!d[t][i] || d[t][i].error) continue;
                        try { localStorage.setItem(`cache_/api/weather?type=${t}&station=${i}`, JSON.stringify({ ts, data: d[t][i] })); } catch (e) {}
                        if (t === 'taf') delete _dashNoTaf[i];
                    }
                    (d.noTaf || []).forEach(i => { if (!(ts - _dashNoTaf[i] < 72e5)) _dashNoTaf[i] = ts; });
                    try { localStorage.setItem('efb_no_taf', JSON.stringify(_dashNoTaf)); } catch (e) {}
                    if (typeof hideOfflineBanner === 'function') hideOfflineBanner();
                    return true;
                } catch (e) { console.warn('[Multi] dashboard request skipped:', e && e.message); return false; }
            };
            const run = (async () => {
                const asked = F.list, early = F.take('dash');   // asked for when the page opened
                const rest = early && await keep(early) ? list.filter(i => !asked.includes(i)) : list, jobs = [];
                for (let i = 0; i < rest.length; i += 40) { const u = F.url(rest.slice(i, i + 40)); if (u) jobs.push(keep(fetchWithTimeout(u, { headers: F.headers(), cache: 'no-store' }, 12000))); }
                await Promise.all(jobs);
            })();
            const mine = F.run = Promise.race([run, new Promise(ok => setTimeout(ok, 6000))]); F.list = list;   // secureFetch waits for it, but never long
            await mine; if (F.run === mine) F.run = null;
        }

        async function refreshMultiData() {
            console.log(`[Multi] Refreshing ${multiAirports.length} airports (concurrency 2)...`);
            await (fastOn() ? _prefetchDash() : _prefetchMetarBatch());
            await _runPooled(multiAirports, 2, fetchMultiAirportData);
            // Update last-refreshed stamp (without a connection the old one stays)
            const now = new Date();
            const timeStr = `${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;
            const el = document.getElementById('multiLastUpdated');
            if (el && multiAirports.some(i => Date.now() - _metarSavedAt(i) < 600000)) el.innerText = `Updated ${timeStr}`;

            // If we're grouping by country/continent and a just-fetched airport's
            // country is now known (it wasn't at render time — e.g. an airport outside
            // the bundled DB, freshly added), re-render once so it lands in the right
            // group instead of "Other". The signature guard keeps steady-state refreshes
            // from needlessly re-rendering (and collapsing open forecast panes).
            const gm = (typeof getDashGroupMode === 'function') ? getDashGroupMode() : 'none';
            if ((gm === 'country' || gm === 'continent') && _dashGroupSig() !== _lastDashGroupSig) {
                renderMultiDashboard();
            }

            // Refresh map pins if map view is active — no recenter, so a background
            // refresh doesn't snap the map away from wherever the user panned to.
            if (typeof getDashView === 'function' && getDashView() === 'map'
                && typeof renderMultiMap === 'function') {
                renderMultiMap();
            }

            // Sync: if the currently loaded METAR airport is in the dashboard, refresh it too
            const currentIcao = document.getElementById('icao')?.value?.trim()?.toUpperCase();
            if (currentIcao && multiAirports.includes(currentIcao)) {
                console.log(`[Multi→METAR] Dashboard refreshed ${currentIcao} — syncing to METAR tab`);
                loadData();
            }
        }

        // Sentinel group code for the Favourites pseudo-group
        const DASH_FAV_CODE = '★';

        // Resolve an airport's ISO-2 country for Group By Country / Continent.
        // The bundled airport DB only covers ~340 airports, so anything outside it
        // used to fall into "Other". The dashboard already fetches full station data
        // (which carries an ISO country code) for every tracked airport, so prefer
        // that and only fall back to the local DB. Returns null if still unknown.
        function _dashAirportCountry(icao) {
            const cached = multiDataCache[icao];
            if (cached && cached.stationCountry) return cached.stationCountry;
            const info = (typeof lookupAirport === 'function') ? lookupAirport(icao) : null;
            return (info && info.country) ? info.country : null;
        }

        // Signature of the current country/continent bucketing, so a background
        // refresh can re-group the dashboard once when a newly-fetched airport's
        // country first becomes known — and stay quiet (no re-render) otherwise.
        let _lastDashGroupSig = '';
        function _dashGroupSig() {
            return multiAirports.map(i => i + ':' + (_dashAirportCountry(i) || '')).join('|');
        }

        function updateMultiAirportCount() {
            const el = document.getElementById('multiAirportCount');
            if (el) el.innerText = `${multiAirports.length} airport${multiAirports.length === 1 ? '' : 's'}`;
        }

        // ── Arrange the dashboard (5.22.0) ───────────────────────────────
        // Works with any grouping. Cards move inside their group: in Custom groups that
        // reorders the group's own list; otherwise it reorders efb_multi_airports, which every
        // other grouping follows. Groups move up/down: Custom reorders the groups themselves,
        // Country / Continent keep an order in efb_dash_group_order {country:[…], continent:[…]}
        // (unknown groups follow in the usual alphabetical order). Favourites stay on top.
        let _dashArrange = false;
        const _DASH_ITEM = ':is(.multi-card, .dl-row)[data-icao]';   // a card, or a line of the list
        function _dashGroupOrder() {
            try { const o = JSON.parse(localStorage.getItem('efb_dash_group_order') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
        }
        function _dashApplyGroupOrder(mode, entries, codeOf) {
            const ord = Array.isArray(_dashGroupOrder()[mode]) ? _dashGroupOrder()[mode] : [];
            if (!ord.length) return entries;
            const rank = c => { const i = ord.indexOf(c); return i < 0 ? 1e6 : i; };
            return entries.map((e, i) => [e, i]).sort((a, b) => (rank(codeOf(a[0])) - rank(codeOf(b[0]))) || (a[1] - b[1])).map(x => x[0]);
        }
        // Put `order` (a re-ordered subset of `list`) back into the slots those items held.
        function _dashPermute(list, order) {
            const inList = new Set(list), ord = order.filter(x => inList.has(x)), set = new Set(ord);
            let k = 0;
            return list.map(x => set.has(x) ? ord[k++] : x);
        }
        function toggleDashArrange(on) {
            _dashArrange = on === undefined ? !_dashArrange : !!on;
            if (window._sortMode) { window._sortMode.active = _dashArrange; window._sortMode.container = _dashArrange ? document.getElementById('multiGrid') : null; }
            renderMultiDashboard();
            if (_dashArrange) navigator.vibrate?.(30);
        }
        function _dashArrangeDecorate(grid, groupMode) {
            if (!grid) return;
            grid.classList.toggle('is-arranging', _dashArrange);
            let note = document.getElementById('dashArrangeNote');
            if (!_dashArrange) { note?.remove(); grid.querySelectorAll('.dash-arr, .dash-gmv').forEach(el => el.remove()); return; }
            if (!note) { note = document.createElement('div'); note.id = 'dashArrangeNote'; note.className = 'dash-arrange-note'; grid.parentNode.insertBefore(note, grid); }
            const movableGroups = groupMode === 'country' || groupMode === 'continent' || groupMode === 'custom';
            const list = dashLayout() === 'list', keys = list ? '▲ ▼' : '◀ ▶';
            note.textContent = `Drag ⠿ or tap ${keys} to move an airport${movableGroups ? ` inside its group. ▲ ▼ ${list ? 'on a heading ' : ''}moves a whole group. Favourites stay on top` : ''}.${list ? ' ☆ pins it on top, the folder puts it in a group, × removes it.' : ''} Tap Done when finished.`;
            grid.querySelectorAll(_DASH_ITEM).forEach(card => {
                if (card.querySelector('.dash-mv')) return;   // the lines of the list bring their own buttons
                const ic = card.dataset.icao || '';
                const bar = document.createElement('div');
                bar.className = 'dash-arr';
                bar.innerHTML = `<button type="button" class="dash-drag" aria-label="Drag to move ${ic}" title="Drag to move">⠿</button><button type="button" class="dash-mv" data-d="-1" aria-label="Move ${ic} earlier">◀</button><button type="button" class="dash-mv" data-d="1" aria-label="Move ${ic} later">▶</button>`;
                card.prepend(bar);
            });
            [grid, ...grid.querySelectorAll('.multi-grid-inner')].forEach(box => {
                const cards = [...box.querySelectorAll(':scope > [data-icao]')];
                cards.forEach((c, i) => { const b = c.querySelectorAll('.dash-mv'); if (b.length === 2) { b[0].disabled = i === 0; b[1].disabled = i === cards.length - 1; } });
            });
            if (movableGroups) {
                const secs = _dashMovableSections(grid, groupMode);
                secs.forEach((sec, i) => {
                    const h = sec.querySelector(':scope > .multi-group-header');
                    if (!h || h.querySelector('.dash-gmv')) return;
                    const name = sec.querySelector('.multi-group-name')?.textContent || 'group';
                    const g = document.createElement('span');
                    g.className = 'dash-gmv';
                    g.innerHTML = `<button type="button" data-gd="-1" aria-label="Move ${name} up"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" data-gd="1" aria-label="Move ${name} down"${i === secs.length - 1 ? ' disabled' : ''}>▼</button>`;
                    h.appendChild(g);
                });
            }
            _dashArrangeWire(grid);
        }
        function _dashMovableSections(grid, groupMode) {
            return [...grid.querySelectorAll(':scope > .multi-group')].filter(s => {
                const c = s.dataset.groupCode || '';
                if (c === DASH_FAV_CODE || c === '_REST') return false;
                if (groupMode === 'custom') return c.startsWith('CUSTOM_') && c !== 'CUSTOM_UNASSIGNED';
                return true;
            });
        }
        function _dashApplyOrder(code, order, focusSel) {
            if (code.startsWith('CUSTOM_') && code !== 'CUSTOM_UNASSIGNED') {
                const gs = getCustomGroups(), g = gs.find(x => 'CUSTOM_' + x.id === code);
                if (!g) return;
                g.icaos = _dashPermute(g.icaos || [], order);
                _saveCustomGroups(gs);   // writes localStorage synchronously, then the cloud
                renderMultiDashboard();
            } else {
                multiAirports = _dashPermute(multiAirports, order);
                renderMultiDashboard(); saveMultiAirports();
            }
            if (focusSel) document.querySelector(focusSel)?.focus();
        }
        function _dashMoveCard(card, d) {
            const box = card.parentElement, cards = [...box.querySelectorAll(':scope > [data-icao]')];
            const i = cards.indexOf(card), j = i + d;
            if (i < 0 || j < 0 || j >= cards.length) return;
            const order = cards.map(c => c.dataset.icao);
            order.splice(j, 0, order.splice(i, 1)[0]);
            const sec = card.closest('.multi-group');
            _dashApplyOrder(sec ? sec.dataset.groupCode : '', order, `${sec ? `.multi-group[data-group-code="${CSS.escape(sec.dataset.groupCode)}"] ` : ''}[data-icao="${CSS.escape(card.dataset.icao)}"] .dash-mv[data-d="${d}"]:not(:disabled)`);
        }
        function _dashMoveGroup(sec, d) {
            const mode = getDashGroupMode(), grid = document.getElementById('multiGrid');
            const codes = _dashMovableSections(grid, mode).map(s => s.dataset.groupCode);
            const i = codes.indexOf(sec.dataset.groupCode), j = i + d;
            if (i < 0 || j < 0 || j >= codes.length) return;
            codes.splice(j, 0, codes.splice(i, 1)[0]);
            if (mode === 'custom') {
                const gs = getCustomGroups(), ids = _dashPermute(gs.map(g => 'CUSTOM_' + g.id), codes);
                const byCode = new Map(gs.map(g => ['CUSTOM_' + g.id, g]));
                const next = ids.map(c => byCode.get(c));
                _saveCustomGroups(next);
                renderMultiDashboard();
            } else {
                const o = _dashGroupOrder(), prev = Array.isArray(o[mode]) ? o[mode] : [];
                o[mode] = codes.concat(prev.filter(c => !codes.includes(c)));   // remember groups that aren't showing right now
                syncPref('efb_dash_group_order', o);
                renderMultiDashboard();
            }
            document.querySelector(`.multi-group[data-group-code="${CSS.escape(sec.dataset.groupCode)}"] .dash-gmv [data-gd="${d}"]:not(:disabled)`)?.focus();
        }
        // The element that actually scrolls the dashboard (the app scrolls a container, not the window)
        function _dashScroller(el) {
            for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; }
            return window;
        }
        let _dashArrangeWired = false;
        function _dashArrangeWire(grid) {
            if (_dashArrangeWired) return;
            _dashArrangeWired = true;
            // Capture phase: while arranging, taps on cards and on our buttons never reach the
            // card's own onclick (open airport) or the group header (collapse).
            grid.addEventListener('click', e => {
                if (!_dashArrange) return;
                const mv = e.target.closest('.dash-mv'), gmv = e.target.closest('.dash-gmv [data-gd]');
                if (e.target.closest('.multi-remove, .multi-fav-btn, .multi-folder-btn')) return;
                if (mv || gmv || e.target.closest('.dash-drag, .dash-gmv') || e.target.closest(_DASH_ITEM)) { e.stopPropagation(); e.preventDefault(); }
                if (mv && !mv.disabled) _dashMoveCard(mv.closest(_DASH_ITEM), Number(mv.dataset.d));
                else if (gmv && !gmv.disabled) _dashMoveGroup(gmv.closest('.multi-group'), Number(gmv.dataset.gd));
            }, true);
            // Drag by the ⠿ handle (mouse, pen or touch); only inside the card's own group
            grid.addEventListener('pointerdown', e => {
                const h = _dashArrange && e.target.closest('.dash-drag');
                if (!h) return;
                e.preventDefault();
                const card = h.closest(_DASH_ITEM), box = card.parentElement;
                const sec = card.closest('.multi-group'), code = sec ? sec.dataset.groupCode : '';
                const list = () => [...box.querySelectorAll(':scope > [data-icao]')];
                const before = list().map(c => c.dataset.icao).join();
                try { h.setPointerCapture(e.pointerId); } catch (err) {}
                card.classList.add('is-dragging');
                let scrollTimer = null, lastY = e.clientY;
                const place = (x, y) => {
                    for (const o of list()) {
                        if (o === card) continue;
                        const r = o.getBoundingClientRect();
                        if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
                        const oneCol = r.width > box.clientWidth * 0.7;
                        const after = oneCol ? y > r.top + r.height / 2 : x > r.left + r.width / 2;
                        box.insertBefore(card, after ? o.nextSibling : o);
                        break;
                    }
                };
                const move = ev => {
                    lastY = ev.clientY; place(ev.clientX, ev.clientY);
                    const edge = 70, dir = ev.clientY < edge ? -1 : ev.clientY > innerHeight - edge ? 1 : 0;
                    const sc = _dashScroller(grid);
                    clearInterval(scrollTimer); scrollTimer = dir ? setInterval(() => { sc.scrollBy(0, dir * 14); place(ev.clientX, lastY); }, 30) : null;
                };
                const up = () => {
                    clearInterval(scrollTimer);
                    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
                    card.classList.remove('is-dragging');
                    const order = list().map(c => c.dataset.icao);
                    if (order.join() !== before) { _dashApplyOrder(code, order); navigator.vibrate?.(15); }
                };
                window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);   // window, not the handle: works with or without pointer capture
            });
        }

        function renderMultiDashboard() {
            updateMultiAirportCount();
            const grid = document.getElementById('multiGrid');
            const groupMode = (typeof getDashGroupMode === 'function') ? getDashGroupMode() : 'none';
            // is-grouped flips #multiGrid from CSS-grid to block stack. We apply it
            // not just for country/continent/custom modes but ALSO whenever a
            // Favourites pseudo-group is rendered, otherwise each <section> lands
            // in a grid cell and crushes the cards inside.

            const asList = dashLayout() === 'list';
            if (multiAirports.length === 0) _dashArrange = false;
            _dashBarSync();
            grid.classList.toggle('is-list', asList && multiAirports.length > 0);
            if (multiAirports.length === 0) {
                grid.classList.remove('is-grouped');
                grid.innerHTML = '<div class="multi-loading">Add airports above to start tracking</div>';
                _ensureDashboardDelegates(grid);
                _dashArrangeDecorate(grid, groupMode);
                return;
            }

            const cardHtml = (icao) => {
                const cached = multiDataCache[icao];
                if (asList) return _dashRowHTML(icao, cached);
                if (!cached) {
                    return `
                        <div class="multi-card" data-icao="${icao}">
                            <div class="multi-header">
                                <div class="multi-icao">${icao}</div>
                                <div class="multi-remove" onclick="event.stopPropagation(); removeMultiAirport('${icao}')">×</div>
                            </div>
                            <div class="multi-loading">Loading...</div>
                        </div>`;
                }
                return renderMultiCardHTML(icao, cached);
            };

            const reorderBtn = document.getElementById('btnReorderDashboard');
            const collapsed  = (typeof getDashCollapsedGroups === 'function') ? getDashCollapsedGroups() : new Set();
            const favSet     = new Set(((typeof getFavorites === 'function') ? getFavorites() : []).map(s => s.toUpperCase()));

            // Split out favourites pinned at top (preserve multiAirports order)
            const favIcaos  = multiAirports.filter(i => favSet.has(i));
            const restIcaos = multiAirports.filter(i => !favSet.has(i));

            // Render a single <section> with collapsible header
            const sectionHtml = (code, label, codeChip, icaos, extraClass = '') => {
                const isCol = collapsed.has(code);
                return `
                    <section class="multi-group ${extraClass} ${isCol ? 'is-collapsed' : ''}" data-group-code="${code}">
                        <div class="multi-group-header" data-group-code="${code}" role="button" tabindex="0">
                            <span class="multi-group-chevron" aria-hidden="true">▾</span>
                            <span class="multi-group-name">${label}</span>
                            ${codeChip ? `<span class="multi-group-code">${codeChip}</span>` : ''}
                            <span class="multi-group-count">${icaos.length}</span>
                        </div>
                        <div class="multi-grid multi-grid-inner">
                            ${icaos.map(cardHtml).join('')}
                        </div>
                    </section>`;
            };

            // Build the list of sections (favourites first, then either flat or country groups)
            const sections = [];

            if (favIcaos.length > 0) {
                sections.push(sectionHtml(DASH_FAV_CODE, 'Favourites', DASH_FAV_CODE, favIcaos, 'is-favgroup'));
            }

            if (groupMode === 'country') {
                // Bucket airports by ISO country code, preserving insertion order
                const buckets = new Map();
                for (const icao of restIcaos) {
                    const co = _dashAirportCountry(icao) || 'XX';
                    if (!buckets.has(co)) buckets.set(co, []);
                    buckets.get(co).push(icao);
                }
                // Sort: known countries by name, "XX" (Other) last
                const entries = _dashApplyGroupOrder('country', [...buckets.entries()].sort((a, b) => {
                    if (a[0] === 'XX') return 1;
                    if (b[0] === 'XX') return -1;
                    const an = (typeof ISO_COUNTRY_NAMES !== 'undefined' && ISO_COUNTRY_NAMES[a[0]]) || a[0];
                    const bn = (typeof ISO_COUNTRY_NAMES !== 'undefined' && ISO_COUNTRY_NAMES[b[0]]) || b[0];
                    return an.localeCompare(bn);
                }), e => e[0]);
                for (const [co, icaos] of entries) {
                    const name = co === 'XX'
                        ? 'Other'
                        : ((typeof ISO_COUNTRY_NAMES !== 'undefined' && ISO_COUNTRY_NAMES[co]) || co);
                    sections.push(sectionHtml(co, name, co === 'XX' ? '' : co, icaos));
                }
            } else if (groupMode === 'custom') {
                // Bucket airports by user-defined custom groups (an airport can belong to multiple)
                const cgs = (typeof getCustomGroups === 'function') ? getCustomGroups() : [];
                const assigned = new Set();
                for (const g of cgs) {
                    const icaos = (g.icaos || []).filter(c => restIcaos.includes(c));
                    if (icaos.length === 0) continue;
                    icaos.forEach(c => assigned.add(c));
                    const code = 'CUSTOM_' + g.id;
                    sections.push(sectionHtml(code, g.name, '', icaos));
                }
                const unassigned = restIcaos.filter(c => !assigned.has(c));
                if (unassigned.length > 0) {
                    sections.push(sectionHtml('CUSTOM_UNASSIGNED', 'Ungrouped', '', unassigned, 'is-restgroup'));
                }
            } else if (groupMode === 'continent') {
                // Bucket airports by continent, preserving insertion order
                const buckets = new Map();
                for (const icao of restIcaos) {
                    const co   = _dashAirportCountry(icao);
                    const cont = (co && typeof ISO_TO_CONTINENT !== 'undefined' && ISO_TO_CONTINENT[co]) || 'Other';
                    if (!buckets.has(cont)) buckets.set(cont, []);
                    buckets.get(cont).push(icao);
                }
                // Sort alphabetically by continent name, "Other" last
                const entries = _dashApplyGroupOrder('continent', [...buckets.entries()].sort((a, b) => {
                    if (a[0] === 'Other') return 1;
                    if (b[0] === 'Other') return -1;
                    return a[0].localeCompare(b[0]);
                }), e => 'CONT_' + e[0].replace(/\s+/g, ''));
                for (const [cont, icaos] of entries) {
                    // Group code = continent name with spaces removed, so it's unique vs country codes
                    const code = 'CONT_' + cont.replace(/\s+/g, '');
                    sections.push(sectionHtml(code, cont, '', icaos));
                }
            } else if (restIcaos.length > 0) {
                // Flat mode: when favourites are pinned, wrap the rest in a plain "All airports" section.
                // When no favourites, fall back to a plain grid (no header) so the layout matches pre-feature look.
                if (favIcaos.length > 0) {
                    sections.push(sectionHtml('_REST', 'All airports', '', restIcaos, 'is-restgroup'));
                }
            }

            if (sections.length > 0) {
                grid.innerHTML = sections.join('');
                grid.classList.add('is-grouped');
            } else {
                // Flat mode, no favourites — original simple grid
                grid.innerHTML = restIcaos.map(cardHtml).join('');
                grid.classList.remove('is-grouped');
            }

            _ensureDashboardDelegates(grid);

            // Arrange works in every grouping: cards move inside their group, groups move up/down
            if (reorderBtn) {
                reorderBtn.onclick = () => toggleDashArrange();
                reorderBtn.textContent = _dashArrange ? 'Done' : 'Edit';
                reorderBtn.setAttribute('aria-pressed', String(_dashArrange));
                reorderBtn.classList.toggle('is-on', _dashArrange);
            }
            _dashArrangeDecorate(grid, groupMode);

            // Remember how airports were bucketed, so refreshMultiData knows whether
            // freshly-fetched country data actually changes the grouping.
            _lastDashGroupSig = _dashGroupSig();
        }

        // Attach group-header delegates once. Click → toggle the group. Shift-click
        // or long-press (≥600ms) → toggle ALL currently rendered groups.
        let _dashDelegatesWired = false;
        function _ensureDashboardDelegates(grid) {
            if (_dashDelegatesWired) return;
            _dashDelegatesWired = true;

            let pressTimer = null;
            let pressedHeader = null;
            let didLongPress = false;
            const LONG_PRESS_MS = 600;

            const allRenderedCodes = () => {
                return [...grid.querySelectorAll('.multi-group')]
                    .map(s => s.dataset.groupCode)
                    .filter(Boolean);
            };
            const toggleAll = () => {
                if (typeof toggleAllDashGroupsCollapsed === 'function') {
                    toggleAllDashGroupsCollapsed(allRenderedCodes());
                }
            };
            const toggleOne = (code) => {
                if (typeof toggleDashGroupCollapsed === 'function') {
                    toggleDashGroupCollapsed(code);
                }
            };

            grid.addEventListener('pointerdown', (e) => {
                const header = e.target.closest('.multi-group-header');
                if (!header) return;
                if (e.target.closest(_DASH_ITEM)) return;  // safety
                pressedHeader = header;
                didLongPress  = false;
                pressTimer    = setTimeout(() => {
                    didLongPress = true;
                    toggleAll();
                }, LONG_PRESS_MS);
            });

            const cancelPress = () => {
                if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
                pressedHeader = null;
            };
            grid.addEventListener('pointerup',     cancelPress);
            grid.addEventListener('pointercancel', cancelPress);
            grid.addEventListener('pointerleave',  cancelPress);

            grid.addEventListener('click', (e) => {
                const header = e.target.closest('.multi-group-header');
                if (!header) return;
                // Suppress click after a long-press fired
                if (didLongPress) { didLongPress = false; return; }
                const code = header.dataset.groupCode;
                if (!code) return;
                if (e.shiftKey) {
                    toggleAll();
                } else {
                    toggleOne(code);
                }
            });

            // Keyboard accessibility — Enter/Space on focused header
            grid.addEventListener('keydown', (e) => {
                const header = e.target.closest('.multi-group-header');
                if (!header) return;
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                if (e.shiftKey) toggleAll(); else toggleOne(header.dataset.groupCode);
            });
        }

        // ── Per-card TAF forecast toggle (collapsed by default) ───────────
        // Replaces the old radar mini-map: expands the terminal forecast inline,
        // which is the most useful glance after the current METAR. Loads lazily
        // from the local TAF cache, falling back to a fetch on first open.
        async function toggleCardTaf(icao, btn) {
            const card = btn && btn.closest('.multi-card');
            if (!card) return;
            const block = card.querySelector('.dash-taf-block');
            if (!block) return;
            const open = block.classList.toggle('is-open');
            const short = !!btn.closest('.rl-row');   // 5.47.0: beside the runway line the button is short
            btn.innerText = open ? (short ? '📋 Hide' : '📋 Hide forecast') : (short ? '📋 Forecast' : '📋 Show forecast');
            if (!open) return;

            const content = block.querySelector('.dash-taf-content');
            if (!content || content.dataset.loaded === '1') return;
            content.innerHTML = '<div class="dash-taf-loading">Loading forecast…</div>';

            try {
                // secureFetch returns the cached TAF only while it is still fresh (< 30 min)
                const taf = await secureFetch(`/api/weather?type=taf&station=${icao}`).catch(() => null);
                if (taf && taf.raw) {
                    const forecast = taf.forecast || (taf.data && taf.data.forecast) || [];
                    let issuedHtml = '';
                    const it = taf.time && taf.time.dt ? new Date(taf.time.dt) : null;
                    if (it && isFinite(it.getTime())) {
                        const p2 = n => String(n).padStart(2, '0');
                        const ageMin = Math.max(0, Math.round((Date.now() - it.getTime()) / 60000));
                        const ageStr = ageMin < 90 ? `${ageMin} min ago` : `${Math.round(ageMin / 60)} h ago`;
                        issuedHtml = `<div class="dash-taf-issued" style="font-size:12px;color:var(--sub-text);margin-bottom:4px;">Issued ${fmtDMHM(it.getTime())} (${ageStr})</div>`;
                    }
                    content.innerHTML = `${issuedHtml}<div class="dash-taf-raw">${formatRawTaf(taf.raw, forecast)}</div>`;
                    content.dataset.loaded = '1';
                } else {
                    content.innerHTML = '<div class="dash-taf-empty">No forecast (TAF) issued for this station.</div>';
                }
            } catch(e) {
                content.innerHTML = '<div class="dash-taf-empty">Forecast unavailable — tap again to retry.</div>';
            }
        }

        // ── Dashboard map view ────────────────────────────────────────────
        let _multiMapInstance  = null;
        let _multiMapMarkers   = [];
        let _multiMapCentered  = false;   // only auto-center on first open / explicit recenter
        let _multiMapMeMarker  = null;    // "you are here" dot from the locate button
        let _multiMapPending   = null;    // default airport whose coordinates were unknown when the map opened
        let _multiMapUserMoved = false;   // user panned/zoomed since the map was last (re)centred
        let _multiMapProg      = 0;       // >0 while WE move the map (ignore those moves)

        // The user's saved home airport, read synchronously from the settings input
        // (it's hydrated there at startup). Used to open the dashboard map centered
        // on somewhere meaningful instead of a zoomed-out whole-world view.
        function _dashDefaultAirport() {
            const el = document.getElementById('defaultIcaoInput');
            let v = (el && el.value ? el.value : '').trim().toUpperCase();
            if (!v) {
                // The input is filled asynchronously at startup; the saved value is JSON-encoded
                try {
                    const raw = localStorage.getItem('efb_default_station');
                    if (raw) {
                        let o = raw;
                        try { o = JSON.parse(raw); } catch (e) { /* plain string */ }
                        v = (typeof o === 'string' ? o : '').trim().toUpperCase();
                    }
                } catch (e) { v = ''; }
            }
            return /^[A-Z0-9]{3,5}$/.test(v) ? v : null;
        }

        function _flightRulesColor(rules) {
            switch (rules) {
                case 'VFR':  return '#32d74b';
                case 'MVFR': return '#0a84ff';
                case 'IFR':  return '#ff453a';
                case 'LIFR': return '#bf5af2';
                default:     return '#8e8e93';
            }
        }

        // ── Coordinate fallback for airports missing from the built-in DB ──
        const COORDS_CACHE_KEY = 'efb_coords_v1';
        const COORDS_FAIL_TTL  = 24 * 3600 * 1000;
        let _coordsResolving = false;

        function _readCoordsCache() {
            try {
                const o = JSON.parse(localStorage.getItem(COORDS_CACHE_KEY) || '{}');
                return (o && typeof o === 'object') ? o : {};
            } catch (e) { return {}; }
        }
        function _writeCoordsCache(o) {
            try { localStorage.setItem(COORDS_CACHE_KEY, JSON.stringify(o)); } catch (e) {}
        }
        function _storeCoords(icao, lat, lon) {
            const c = _readCoordsCache();
            c[icao] = { lat, lon, t: Date.now() };
            _writeCoordsCache(c);
        }
        function _validCoord(lat, lon) {
            return typeof lat === 'number' && typeof lon === 'number' && isFinite(lat) && isFinite(lon)
                && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
        }

        // Sync. Returns {lat, lon} or null.
        function getAirportCoords(icao) {
            if (!icao) return null;
            icao = String(icao).toUpperCase();
            try {
                const info = (typeof lookupAirport === 'function') ? lookupAirport(icao) : null;
                if (info && info.lat != null && info.lon != null) return { lat: info.lat, lon: info.lon };
            } catch (e) {}
            const c = _readCoordsCache()[icao];
            if (c && !c.fail && _validCoord(c.lat, c.lon)) return { lat: c.lat, lon: c.lon };
            // Currently loaded main-app station
            try {
                if (typeof stationData !== 'undefined' && stationData
                    && String(stationData.icao || '').toUpperCase() === icao) {
                    const lat = Number(stationData.latitude), lon = Number(stationData.longitude);
                    if (stationData.latitude != null && stationData.longitude != null && _validCoord(lat, lon)) {
                        _storeCoords(icao, lat, lon);
                        return { lat, lon };
                    }
                }
            } catch (e) {}
            // Dashboard data cache (filled from the station endpoint)
            const d = multiDataCache[icao];
            if (d && d.stationLat != null && d.stationLon != null) {
                const lat = Number(d.stationLat), lon = Number(d.stationLon);
                if (_validCoord(lat, lon)) { _storeCoords(icao, lat, lon); return { lat, lon }; }
            }
            return null;
        }

        function _mapPinName(icao) {
            try {
                const i = (typeof lookupAirport === 'function') ? lookupAirport(icao) : null;
                if (i && i.name) return i.name;
            } catch (e) {}
            const d = multiDataCache[icao];
            return (d && d.stationName && d.stationName !== icao) ? d.stationName : '';
        }

        // Async. Looks up missing coords (sequential, max 10 per call) and re-renders the map once.
        async function resolveMissingCoords(icaoList) {
            if (_coordsResolving) return;
            _coordsResolving = true;
            let gotAny = false;
            try {
                const cache = _readCoordsCache();
                const todo = [];
                for (const raw of (icaoList || [])) {
                    const icao = String(raw).toUpperCase();
                    const e = cache[icao];
                    if (e && !e.fail) continue;
                    if (e && e.fail && Date.now() - e.t < COORDS_FAIL_TTL) continue;
                    if (!todo.includes(icao)) todo.push(icao);
                    if (todo.length >= 10) break;
                }
                for (const icao of todo) {
                    let lat = null, lon = null;
                    try {
                        const st = await secureFetch('/api/weather?type=station&station=' + encodeURIComponent(icao));
                        if (st && !st.error && st.latitude != null && st.longitude != null) {
                            lat = Number(st.latitude); lon = Number(st.longitude);
                        }
                    } catch (e) { /* fall through to negative entry */ }
                    const c = _readCoordsCache();
                    if (_validCoord(lat, lon)) { c[icao] = { lat, lon, t: Date.now() }; gotAny = true; }
                    else c[icao] = { fail: true, t: Date.now() };
                    _writeCoordsCache(c);
                }
            } finally {
                _coordsResolving = false;
            }
            if (gotAny) renderMultiMap();
            else _multiMapApplyPending();
        }

        // opts.recenter — snap the view back to the home airport / all pins.
        // We only recenter on the first open or when explicitly asked (entering the
        // map view), so a background data refresh never yanks the map out from under
        // the user while they're panning around.
        function renderMultiMap(opts) {
            opts = opts || {};
            const el = document.getElementById('multiMap');
            if (!el || typeof L === 'undefined') return;

            // Init once. Wraps east–west like an ordinary map (5.41.0): worldCopyJump keeps the centre in
            // −180…180 and _mapWrapAll moves pins / areas / dots / route into the world copy in view.
            // maxBounds limits latitude only, so pinching out can't reveal grey void above the poles.
            if (!_multiMapInstance) {
                _multiMapInstance = L.map(el, {
                    center: [20, 0],
                    zoom: 2,
                    minZoom: 2,
                    zoomControl: false,   // re-added bottom-right so the forecast overlay never covers it
                    attributionControl: true,
                    maxBounds: [[-85, -1080], [85, 1080]],
                    maxBoundsViscosity: 1.0,
                    worldCopyJump: true,
                });
                _multiMapInstance.on('moveend', () => _mapLayersSafe(_mapWrapAll));
                const _bt = addBaseTiles(_multiMapInstance);
                if (_bt && _bt.then) _bt.then(() => _mapLayersSafe(_mapBaseApply));
                _mapLayersSafe(_mapBaseApply);
                try { _mapLayersInit(); } catch (e) { console.warn('[map layers]', e); _mapHazLayer = _mapStnLayer = null; }
                if (L.control && L.control.zoom) L.control.zoom({ position: 'bottomright' }).addTo(_multiMapInstance);
                _addMultiMapLocateControl();
                _multiMapInstance.on('dragstart zoomstart', () => { if (!_multiMapProg) _multiMapUserMoved = true; });
                // The forecast overlay sits on top of the map: taps/drags on it must not move the map
                const bar = document.getElementById('mapTimeBar');
                if (bar && L.DomEvent) { L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar); }
                // A popup opening under the forecast overlay is scrolled into view below it.
                _multiMapInstance.on('popupopen', e => setTimeout(() => {
                    const ov = document.getElementById('mapTimeBar');
                    const pc = e.popup && e.popup.getElement && e.popup.getElement();
                    if (!ov || !pc || getComputedStyle(ov).display === 'none') return;
                    const overlap = ov.getBoundingClientRect().bottom + 8 - pc.getBoundingClientRect().top;
                    if (overlap > 0) _multiMapMove(() => _multiMapInstance.panBy([0, -overlap], { animate: false }));
                }, 60));
            }
            if (opts.recenter) _multiMapUserMoved = false;

            const shouldCenter = opts.recenter || !_multiMapCentered;

            // Clear previous markers
            _multiMapMarkers.forEach(m => _multiMapInstance.removeLayer(m));
            _multiMapMarkers = [];

            if (multiAirports.length === 0) {
                if (shouldCenter) {
                    _centerMultiMap([]);
                    _multiMapCentered = true;
                }
                _multiMapApplyPending();
                setTimeout(() => _multiMapInstance.invalidateSize(), 50);
                setTimeout(_mapLayersUpdate, 120);
                return;
            }

            const bounds = [];
            const missingCoords = [];
            for (const icao of multiAirports) {
                const info = getAirportCoords(icao);
                if (!info) { missingCoords.push(icao); continue; }

                const parts  = _mapMarkerParts(icao);
                const marker = L.marker([info.lat, info.lon], { icon: L.divIcon(parts.icon) });
                marker._mapIcao = icao;
                marker._ll0 = [info.lat, info.lon];
                marker.bindPopup(parts.popup, { closeButton: true, maxWidth: 280 });
                // Route mode: tapping a pin appends it to the route instead of opening the popup
                marker.on('click', () => { if (_routeMode) { routeAddStop(icao); marker.closePopup(); } });
                marker.addTo(_multiMapInstance);
                _multiMapMarkers.push(marker);
                bounds.push([info.lat, info.lon]);
            }

            if (shouldCenter) {
                _centerMultiMap(bounds);
                _multiMapCentered = true;
            }
            _multiMapApplyPending();
            _mapWrapPins();
            _mapWindSoon(opts.recenter ? MAP_WIND_OPEN : MAP_WIND_AGAIN);
            // Airports with no known coordinates: look them up in the background (once at a time)
            if (missingCoords.length && !_coordsResolving) resolveMissingCoords(missingCoords);
            // Leaflet needs a size recalc after the parent becomes visible
            setTimeout(() => _multiMapInstance.invalidateSize(), 50);
            if (_mapStep > 0 || _routeMode) {
                if (_routeMode) _routeDraw(false);
                _mapEnsureData().then(_applyMapTime);
            }
            setTimeout(_mapLayersUpdate, 120);
        }

        // Decide where the map opens: prefer the user's home airport (a familiar,
        // useful starting point at a readable zoom), otherwise a single tracked
        // airport, otherwise fit all pins — never the zoomed-all-the-way-out globe.
        // ── East–west wrap ──
        /** Longitude moved by whole turns to the world copy nearest the map centre. */
        function _mapWrapLon(lon) {
            if (!_multiMapInstance || !isFinite(lon)) return lon;
            let c = NaN; try { c = Number(_multiMapInstance.getCenter().lng); } catch (e) { /* not ready */ }
            return isFinite(c) ? lon + 360 * Math.round((c - lon) / 360) : lon;
        }
        /** Whole-turn shift (0, ±360…) that brings a shape centred at lon into the copy in view. */
        function _mapWrapOff(lon) { return isFinite(lon) ? _mapWrapLon(lon) - lon : 0; }
        /** Points [[lat, lon]…] with longitudes made continuous across 180° (cut at the widest empty gap),
         *  so a set of airports either side of the Pacific is fitted across it, not around the world. */
        function _mapUnwrapPts(pts) {
            if (pts.length < 2) return pts;
            const norm = l => ((l + 180) % 360 + 360) % 360 - 180;
            const lons = pts.map(p => norm(p[1])).sort((a, b) => a - b);
            let gap = lons[0] + 360 - lons[lons.length - 1], cut = 180;   // gap across 180°
            for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; cut = lons[i]; }
            // longitudes at or east of the cut stay; the rest move east by 360 (no change when the cut is at 180°)
            return pts.map(p => { const l = norm(p[1]); return [p[0], cut === 180 || l >= cut ? l : l + 360]; });
        }
        function _mapWrapPins() {
            for (const mk of _multiMapMarkers) {
                if (!mk._ll0 || !mk.setLatLng) continue;
                const lon = _mapWrapLon(mk._ll0[1]);
                if (!mk.getLatLng || mk.getLatLng().lng !== lon) mk.setLatLng([mk._ll0[0], lon]);
            }
            const me = _multiMapMeMarker;
            if (me && me._ll0 && me.setLatLng) me.setLatLng([me._ll0[0], _mapWrapLon(me._ll0[1])]);
        }
        function _mapWrapAll() {
            _mapWrapPins();
            if (_routeLayer && _routeLayer._wrapMid != null && _mapWrapOff(_routeLayer._wrapMid) !== 0) _routeDraw(false);
        }
        function _centerMultiMap(bounds) {
            if (!_multiMapInstance) return;
            bounds = bounds || [];
            _multiMapPending = null;
            const def = _dashDefaultAirport();
            if (def) {
                const c = _defaultCoords(def);
                if (c) { _multiMapMove(() => _multiMapInstance.setView([c.lat, c.lon], 7)); return; }
                // Coordinates not known yet: centre on it once they arrive (if the user hasn't moved the map)
                _multiMapPending = def;
                if (!_coordsResolving && typeof resolveMissingCoords === 'function') resolveMissingCoords([def]);
            }
            if (bounds.length === 1) {
                _multiMapMove(() => _multiMapInstance.setView(bounds[0], 7));
            } else if (bounds.length > 1) {
                _multiMapMove(() => _multiMapInstance.fitBounds(_mapUnwrapPts(bounds), { padding: [40, 40], maxZoom: 7 }));
                _mapWrapPins();
            } else {
                _multiMapMove(() => _multiMapInstance.setView([20, 0], 2));
            }
        }

        function _defaultCoords(def) {
            let c = null;
            try { c = getAirportCoords(def); } catch (e) {}
            if (!c) {
                try {
                    const info = (typeof lookupAirport === 'function') ? lookupAirport(def) : null;
                    if (info && info.lat != null && info.lon != null) c = { lat: info.lat, lon: info.lon };
                } catch (e) {}
            }
            return c;
        }
        // Programmatic moves must not count as the user moving the map.
        function _multiMapMove(fn) {
            _multiMapProg++;
            try { fn(); } finally { _multiMapProg--; }
        }
        // Called when coordinates may have become known (render, coordinate lookup, loadData).
        // Centres on the pending default airport once, unless the user already moved the map.
        function _multiMapApplyPending() {
            if (!_multiMapPending || !_multiMapInstance || _multiMapUserMoved || _routeMode) return;
            const c = _defaultCoords(_multiMapPending);
            if (!c) return;
            _multiMapPending = null;
            _multiMapMove(() => _multiMapInstance.setView([c.lat, c.lon], 7));
        }

        // Small "📍" control that centers the map on the phone's GPS position on
        // demand — the on-tap alternative to opening at the home airport, without
        // forcing a location prompt every time the map is opened.
        function _addMultiMapLocateControl() {
            if (!_multiMapInstance || typeof L === 'undefined') return;
            const Locate = L.Control.extend({
                options: { position: 'bottomright' },
                onAdd() {
                    const btn = L.DomUtil.create('button', 'multi-map-locate');
                    btn.type = 'button';
                    btn.title = 'Center on my location';
                    btn.innerHTML = '📍';
                    L.DomEvent.on(btn, 'click', L.DomEvent.stop)
                              .on(btn, 'click', _locateOnMultiMap);
                    return btn;
                },
            });
            _multiMapInstance.addControl(new Locate());
        }

        function _locateOnMultiMap() {
            if (!_multiMapInstance) return;
            if (!navigator.geolocation) {
                if (typeof showToast === 'function') showToast('⚠️ Geolocation not supported on this device');
                return;
            }
            if (typeof showToast === 'function') showToast('📍 Locating…');
            navigator.geolocation.getCurrentPosition((pos) => {
                const { latitude, longitude } = pos.coords;
                _multiMapUserMoved = true; _multiMapPending = null;
                _multiMapInstance.setView([latitude, longitude], 8);
                if (_multiMapMeMarker) _multiMapInstance.removeLayer(_multiMapMeMarker);
                _multiMapMeMarker = L.circleMarker([latitude, longitude], {
                    radius: 7, color: '#fff', weight: 2,
                    fillColor: '#0a84ff', fillOpacity: 0.9,
                }).addTo(_multiMapInstance);
                _multiMapMeMarker._ll0 = [latitude, longitude];
            }, (err) => {
                const msg = err.code === 1
                    ? '🔒 Location permission denied — enable in browser settings'
                    : '❌ GPS unavailable or timed out';
                if (typeof showToast === 'function') showToast(msg);
            }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
        }

        // ══════════════════════════════════════════════════════════════════
        // Dashboard map: forecast time slider (NOW → +12 h) and route briefing
        // ══════════════════════════════════════════════════════════════════
        const MAP_STEPS   = 24;               // 25 stops, 30 min apart
        const MAP_STEP_MS = 30 * 60000;
        const MAP_MODEL_PREFIX = 'cache_mapmodel_';
        let _mapStep      = 0;
        let _mapBaseMs    = null;             // time that step 1 is counted from (frozen while the slider is off NOW)
        let _mapPlayTimer = null;
        let _mapBarReady  = false;
        let _mapEnsureP   = null;
        const _mapModel     = {};             // ICAO -> Open-Meteo hourly object (UTC)
        const _mapModelTried = {};            // cache key -> ts of last failed request
        const _mapTafTried  = {};             // ICAO -> ts of last TAF request
        const _mapTafMem    = {};             // ICAO -> {raw, val} parse memo

        function _mapZ(ms) {
            return fmtHM(ms);
        }
        function _mapFmtHM(min) {
            min = Math.max(0, Math.round(min));
            return Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0');
        }
        function mapStepMs(step) {
            return step <= 0 ? Date.now() : (_mapBaseMs != null ? _mapBaseMs : Math.floor(Date.now() / MAP_STEP_MS) * MAP_STEP_MS) + step * MAP_STEP_MS;
        }
        // "NOW (METAR) · 15:12Z"  /  "18:42Z · +3.5 h"
        function mapStepLabel(step) {
            if (step <= 0) return `NOW (METAR) · ${_mapZ(Date.now())}`;
            return `${_mapZ(mapStepMs(step))} · +${step / 2} h`;
        }
        function _mapTimeText(t) {
            const r = Math.round((t - Date.now()) / MAP_STEP_MS) / 2;
            return `${_mapZ(t)} (${r > 0 ? '+' + r + ' h' : r < 0 ? r + ' h' : 'now'})`;
        }

        // TAF for an airport from the on-device cache (any age: validity is decided by its own periods).
        function _mapTafFor(icao) {
            let raw = null;
            try { raw = localStorage.getItem(`cache_/api/weather?type=taf&station=${icao}`); } catch (e) {}
            if (!raw) return null;
            const memo = _mapTafMem[icao];
            if (memo && memo.raw === raw) return memo.val;
            let val = null;
            try {
                const o = JSON.parse(raw), d = o && o.data;
                if (d && !d.error && Array.isArray(d.forecast) && d.forecast.length) val = { forecast: d.forecast, units: d.units || {}, ts: o.ts };
            } catch (e) {}
            _mapTafMem[icao] = { raw, val };
            return val;
        }

        // Nearest Open-Meteo hourly index to tMs (UTC "YYYY-MM-DDTHH:00"); -1 when more than 90 min away.
        function _mapModelIndex(h, tMs) {
            if (!h || !Array.isArray(h.time)) return -1;
            let best = -1, bd = Infinity;
            for (let i = 0; i < h.time.length; i++) {
                const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(h.time[i] || '');
                if (!m) continue;
                const d = Math.abs(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - tMs);
                if (d < bd) { bd = d; best = i; }
            }
            return bd <= 90 * 60000 ? best : -1;
        }

        // Flight category of one airport at time tMs.
        // → {cat, source: 'METAR'|'TAF'|'MODEL'|'NONE', tempo: {cat, type}|null, detail}
        // opts.metarWithinMin: use the METAR when tMs is within this many minutes of now (default 5 = the NOW step).
        function mapCategoryAt(icao, tMs, opts) {
            icao = String(icao || '').toUpperCase();
            const now = Date.now();
            const winMs = ((opts && opts.metarWithinMin != null) ? opts.metarWithinMin : 5) * 60000;
            const cd = multiDataCache[icao], m = cd && cd.metar;
            if (tMs <= now + winMs && m && _CAT_RANK[m.flight_rules] != null) {
                return { cat: m.flight_rules, source: 'METAR', tempo: null, detail: { metar: m } };
            }
            const taf = _mapTafFor(icao);
            if (taf) {
                const cat = tafCategoryAt(taf.forecast, taf.units, new Date(tMs));
                if (cat) {
                    const st = tafStateAt(taf.forecast, taf.units, new Date(tMs));
                    return { cat, source: 'TAF', tempo: st && st.temp ? { cat: st.temp.cat, type: st.temp.type } : null,
                             detail: { vis: st && st.vis, ceil: st && st.ceil, temp: st && st.temp } };
                }
            }
            const h = _mapModel[icao];
            const idx = _mapModelIndex(h, tMs);
            const mc = idx >= 0 ? modelFlightCategory(h, idx) : null;
            if (mc) {
                return { cat: mc, source: 'MODEL', tempo: null,
                         detail: { vis: h.visibility[idx] / 1609.34, ceil: modelCeilingFt(h, idx), idx, hasTaf: !!taf } };
            }
            return { cat: null, source: 'NONE', tempo: null, detail: { hasTaf: !!taf } };
        }

        // Airports (with coordinates) whose TAF does not cover the whole slider range.
        function _mapModelNeeded() {
            const now = Date.now(), out = [];
            for (const icao of multiAirports) {
                const c = getAirportCoords(icao);
                if (!c) continue;
                const taf = _mapTafFor(icao);
                const ok = taf && tafCategoryAt(taf.forecast, taf.units, new Date(now + MAP_STEP_MS))
                              && tafCategoryAt(taf.forecast, taf.units, new Date(now + MAP_STEPS * MAP_STEP_MS));
                if (!ok) out.push({ icao, lat: c.lat, lon: c.lon });
            }
            return out.sort((a, b) => a.icao < b.icao ? -1 : 1);
        }

        // One Open-Meteo multi-location request for the airports in `need`; cached 30 min per location set.
        async function _mapLoadModel(need) {
            const key = MAP_MODEL_PREFIX + need.map(n => n.icao).join(',');
            let cached = null;
            try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
            const adopt = d => { Object.keys(d || {}).forEach(k => { if (d[k] && d[k].time) _mapModel[k] = d[k]; }); };
            if (cached && cached.data && Date.now() - cached.ts < 30 * 60000) { adopt(cached.data); return; }
            if (Date.now() - (_mapModelTried[key] || 0) < 2 * 60000) { if (cached) adopt(cached.data); return; }
            try {
                const lat = need.map(n => n.lat.toFixed(3)).join(','), lon = need.map(n => n.lon.toFixed(3)).join(',');
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=visibility,cloud_cover_low,cloud_cover_mid,temperature_2m,dewpoint_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kn&forecast_hours=13&timezone=UTC`;
                const res = await fetchWithTimeout(url, {}, 10000);
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const j = await res.json();
                const arr = Array.isArray(j) ? j : [j];
                const data = {};
                need.forEach((n, i) => { if (arr[i] && arr[i].hourly) data[n.icao] = arr[i].hourly; });
                adopt(data);
                try {
                    for (let i = localStorage.length - 1; i >= 0; i--) {
                        const k = localStorage.key(i);
                        if (k && k.indexOf(MAP_MODEL_PREFIX) === 0 && k !== key) localStorage.removeItem(k);
                    }
                    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
                } catch (e) {}
            } catch (e) {
                _mapModelTried[key] = Date.now();
                if (cached) adopt(cached.data);     // stale beats nothing: hours are matched by timestamp
            }
        }

        // Lazily gathers what the slider/route need: missing TAFs (dashboard TAFs are normally already
        // on the device), then at most one model request. Resolves when done; never throws.
        function _mapEnsureData() {
            if (_mapEnsureP) return _mapEnsureP;
            _mapEnsureP = (async () => {
                try {
                    const missing = multiAirports.filter(i => !_mapTafFor(i) && Date.now() - (_mapTafTried[i] || 0) > 5 * 60000);
                    for (let k = 0; k < missing.length; k += 3) {
                        await Promise.all(missing.slice(k, k + 3).map(i => {
                            _mapTafTried[i] = Date.now();
                            return secureFetch(`/api/weather?type=taf&station=${i}`).catch(() => null);
                        }));
                    }
                    const need = _mapModelNeeded();
                    if (need.length) await _mapLoadModel(need);
                } catch (e) { console.warn('[Map] forecast data', e); }
                finally { _mapEnsureP = null; }
            })();
            return _mapEnsureP;
        }

        // ── Pins and popups at a given time ───────────────────────────────
        function _mapPinHtml(icao, o) {
            const cls = ['map-pin', o.fav ? 'is-fav' : '', o.cls || ''].filter(Boolean).join(' ');
            const style = (o.color ? `background:${o.color};` : '') + (o.ring ? `box-shadow:0 0 0 3px ${o.ring},0 2px 8px rgba(0,0,0,0.55);` : '');
            return `<div class="${cls}" style="${style}" data-icao="${escHtml(icao)}">`
                + (o.num ? `<span class="map-pin-num">${o.num}</span>` : '')
                + `<span class="map-pin-label">${escHtml(icao)}</span>`
                + (o.tag ? `<span class="map-pin-tag">${o.tag}</span>` : '') + `</div>`;
        }
        function _mapRingColor(cat) { return (cat === 'IFR' || cat === 'LIFR') ? '#ff453a' : '#ff9f0a'; }

        function _mapDetailLine(t, res) {
            const vis = v => v == null ? '' : formatVisDisplay(v);
            const ceil = c => (c == null || c >= 9999) ? 'no ceiling' : `ceiling ${Math.round(c).toLocaleString()} ft`;
            const tl = _mapTimeText(t);
            if (res.source === 'METAR') return `${tl} — METAR ${res.cat}`;
            if (res.source === 'TAF') {
                const d = res.detail || {};
                let s = `${tl} — TAF ${res.cat} (${ceil(d.ceil)}, ${vis(d.vis) || 'vis n/a'})`;
                if (d.temp) s += ` · ${d.temp.type} ${[vis(d.temp.vis), ceil(d.temp.ceil)].filter(Boolean).join(', ')} → ${d.temp.cat}`;
                return s;
            }
            if (res.source === 'MODEL') {
                const d = res.detail || {};
                const c = d.ceil == null ? 'no ceiling' : `est. ceiling ~${Math.round(d.ceil).toLocaleString()} ft`;
                return `${tl} — Model estimate: ${res.cat} (vis ${vis(d.vis)}, ${c}) — ${d.hasTaf ? 'TAF does not cover this time' : 'no TAF'}`;
            }
            return `${tl} — No forecast data`;
        }

        // Icon options + popup HTML for one airport under the current slider/route state.
        function _mapMarkerParts(icao) {
            const fav = (typeof isFavorite === 'function') && isFavorite(icao);
            const iconOf = html => ({ className: 'map-pin-wrap', html, iconSize: [60, 22], iconAnchor: [30, 11], popupAnchor: [0, -10] });
            const stopIdx = _routeMode ? _route.stops.indexOf(icao) : -1;
            if ((_mapStep === 0 && !_routeMode) || (_routeMode && stopIdx < 0)) {
                const cached = multiDataCache[icao], m = cached && cached.metar;
                const rules = (m && m.flight_rules) || 'UNKN', color = _flightRulesColor(rules);
                const html = _mapPinHtml(icao, { fav, color, cls: _routeMode ? 'is-dim' : '' });
                const rawLine = (m && m.raw) ? `<div class="map-popup-raw">${m.raw}</div>` : '';
                const ageMin  = (m && m.time && m.time.dt) ? Math.floor((Date.now() - new Date(m.time.dt)) / 60000) : null;
                const ageStr  = ageMin == null ? '' : `<div class="map-popup-age">${ageMin}m ago</div>`;
                const popup = `
                    <div class="map-popup">
                        <div class="map-popup-head">
                            <span class="map-popup-icao">${icao}</span>
                            <span class="map-popup-rules" style="background:${color};
                                color:${rules === 'VFR' ? '#000' : '#fff'};">${rules}</span>
                        </div>
                        <div class="map-popup-name">${_mapPinName(icao)}</div>
                        ${rawLine}
                        ${ageStr}
                        <button class="map-popup-open" onclick="loadMultiAirport('${icao}')">Open ${icao} ▶</button>
                    </div>`;
                return { icon: iconOf(html), popup };
            }
            const t = _routeMode ? routeEtaList()[stopIdx] : mapStepMs(_mapStep);
            const res = mapCategoryAt(icao, t, _routeMode ? { metarWithinMin: 60 } : undefined);
            const o = { fav, num: stopIdx >= 0 ? stopIdx + 1 : 0 };
            let badge, badgeStyle;
            if (res.source === 'NONE') {
                o.cls = 'is-none'; badge = 'NO DATA'; badgeStyle = 'background:#3a3a3c;color:#d0d0d0;';
            } else {
                o.color = _flightRulesColor(res.cat);
                badgeStyle = `background:${o.color};color:${res.cat === 'VFR' ? '#000' : '#fff'};`;
                badge = res.cat;
                if (res.source === 'MODEL') { o.cls = 'is-model'; o.tag = 'M'; badge = 'M · ' + res.cat; }
            }
            if (res.tempo) { o.ring = _mapRingColor(res.tempo.cat); o.tag = (o.tag ? o.tag + ' ' : '') + 'T'; }
            const stopLine = stopIdx >= 0 ? `<div class="map-popup-age">Route stop ${stopIdx + 1} · ETA ${_mapZ(t)}</div>` : '';
            const popup = `
                <div class="map-popup">
                    <div class="map-popup-head">
                        <span class="map-popup-icao">${escHtml(icao)}</span>
                        <span class="map-popup-rules" style="${badgeStyle}">${escHtml(badge)}</span>
                    </div>
                    <div class="map-popup-name">${escHtml(_mapPinName(icao))}</div>
                    <div class="map-popup-fc">${escHtml(_mapDetailLine(t, res))}</div>
                    ${stopLine}
                    <button class="map-popup-open" onclick="loadMultiAirport('${escHtml(icao)}')">Open ${escHtml(icao)} ▶</button>
                </div>`;
            return { icon: iconOf(_mapPinHtml(icao, o)), popup };
        }

        // Re-skin existing pins in place (no METAR refetch, no map recentre, open popups stay open).
        function _applyMapTime() {
            if (!_multiMapInstance || typeof L === 'undefined') return;
            _multiMapMarkers.forEach(mk => {
                if (!mk._mapIcao) return;
                const p = _mapMarkerParts(mk._mapIcao);
                mk.setIcon(L.divIcon(p.icon));
                mk.setPopupContent(p.popup);
            });
            _mapLayersSafe(_mapLayersTime);
            if (_mapStep === 0 && !_routeMode) _mapWindSoon(MAP_WIND_AGAIN);   // back at NOW, or the route was closed
        }

        // ── Map layers (5.25.0): AWC SIGMET / G-AIRMET areas + every METAR station in view ──
        // Both come from /api/weather (type=hazards, type=metar_area) = aviationweather.gov through our server,
        // shared 5-minute cache, no AVWX cost. Stations: 4°×4° tiles, from zoom 7, at most 16 tiles, NOW only.
        // Hazards follow the forecast slider (SIGMETs by valid time, G-AIRMETs within 2 h of their snapshot).
        // Prefs: efb_map_stations / efb_map_hazards ('off' = hidden; on by default).
        // 5.65.0: TFRs (FAA) and PIREPs (AWC) layers, US only; same switches (efb_map_tfrs / efb_map_pireps, on by default).
        const MAP_AREA_MIN_ZOOM = 7, MAP_AREA_TILE = 4, MAP_AREA_MAX_TILES = 16, MAP_LAYER_TTL = 5 * 60e3;
        const MAP_HAZ_NAME = { TS: 'Thunderstorms', CONV: 'Convective', CONVECTIVE: 'Convective', TURB: 'Turbulence', ICE: 'Icing', VA: 'Volcanic ash',
            MTW: 'Mountain waves', TC: 'Tropical cyclone', IFR: 'IFR conditions', MT_OBSC: 'Mountains obscured', 'TURB-LO': 'Turbulence (below FL180)',
            'TURB-HI': 'Turbulence (above FL180)', LLWS: 'Low-level wind shear', SFC_WND: 'Strong surface wind', DS: 'Duststorm', SS: 'Sandstorm', RDOACT: 'Radioactive cloud' };
        const MAP_HAZ_COLOR = { TS: '#ff453a', CONV: '#ff453a', CONVECTIVE: '#ff453a', TURB: '#ff9f0a', 'TURB-LO': '#ff9f0a', 'TURB-HI': '#ff9f0a', ICE: '#64d2ff',
            VA: '#ac8e68', MTW: '#bf5af2', TC: '#ff2d55', IFR: '#bf5af2', MT_OBSC: '#ff6ad5', LLWS: '#ffd60a', SFC_WND: '#a2845e' };
        let _mapHazLayer = null, _mapStnLayer = null, _mapStnRenderer = null, _mapLayerTimer = null, _mapStnRetry = null;
        const _mapHaz = { at: 0, items: null, loading: false, err: false };
        const _mapTiles = {};                 // 'LAT_LON' -> {at, list}
        let _mapTileLoading = false, _mapStnStatus = '';
        // Webcams (5.54.0) are off by default; the other layers are on by default
        const MAP_LAYER_KEYS = { stations: 'efb_map_stations', hazards: 'efb_map_hazards', webcams: 'efb_map_webcams', tfrs: 'efb_map_tfrs', pireps: 'efb_map_pireps', wind: 'efb_map_wind' };
        // 5.54.3: features the admin switched on for this user (api/access get_config → window._features; last answer kept for offline starts)
        function featureOn(id) {
            let f = window._features;
            if (!f) { try { f = JSON.parse(localStorage.getItem('efb_features_last') || 'null'); } catch (e) { f = null; } }
            return !!(f && f[id] === true);
        }
        window.featureOn = featureOn;
        // "fastload" (5.71.0): on from the start after the admin has switched it on for this user (index.html asks for the data before anything else)
        function fastOn() { return !!window.__fast && featureOn('fastload'); }
        window.fastOn = fastOn;
        const camsAllowed = () => featureOn('webcams') || featureOn('aviationwx');   // 5.55.0: Windy and/or AviationWX
        function mapLayerOn(k) { try { const v = localStorage.getItem(MAP_LAYER_KEYS[k] || MAP_LAYER_KEYS.hazards); return k === 'webcams' ? v === 'on' : v !== 'off'; } catch (e) { return k !== 'webcams'; } }
        function mapLayerSet(k, on) {
            syncPref(MAP_LAYER_KEYS[k] || MAP_LAYER_KEYS.hazards, on ? 'on' : 'off');
            _mapLayersUpdate();
            if (k === 'wind') { if (on) _mapWindSoon(MAP_WIND_OPEN, 0); else { _mapWindStop(); spellTell('wind'); } }
            _mapLayersSafe(_mapLayersPanelFill);
        }
        // ── Map style (5.63.0): Default / Satellite / FAA VFR sectional / FAA IFR low, picked in ◫ Layers ──
        // Satellite = Esri World Imagery (replaces the default tiles); keyed (5.63.4: World Imagery on ibasemaps-api.arcgis.com; the Static Basemap
        // Tiles service has no satellite style) (mapEsriUrl in core.js; key in the Vercel env var ESRI_API_KEY), hidden to "not set up" without a key.
        // The FAA charts are the FAA's own tile services
        // (Aeronautical Information Services on ArcGIS Online): zoom 8–12 only (Leaflet scales z12 up past that), US coverage;
        // below zoom 8 and outside the charts the default map shows underneath. Not cached by the service worker,
        // so an old chart edition is never kept offline.
        const MAP_BASE_KEY = 'efb_map_base';
        const FAA_TILES = 'https://tiles.arcgis.com/tiles/ssFJjBXIUyZDrSYZ/arcgis/rest/services/';
        // 5.63.2: sharp on Retina screens (iPad, iPhone, most laptops). The FAA images stop at level 12 (about 38 m a pixel;
        // level 13 does not exist). On a 2x screen each 256 px image would cover 512 device pixels and look soft, so there
        // the layer asks for the next level up and draws it at 128 px: same detail per device pixel as the source,
        // about 4x the images per screen. Level 12 remains the most detailed; past it Leaflet scales level 12 up.
        function _faaTileOpts(dpr) {
            const o = { minZoom: 8, maxNativeZoom: 12, maxZoom: 20, attribution: 'Charts: FAA Aeronautical Information Services | ' + ESRI_POWERED };
            return dpr >= 1.5 ? Object.assign(o, { tileSize: 128, zoomOffset: 1, maxNativeZoom: 11 }) : o;
        }
        const FAA_OPTS = _faaTileOpts(window.devicePixelRatio || 1);
        const MAP_BASES = {
            default: { label: 'Default' },
            sat: { label: 'Satellite', esri: 'imagery', hideBase: true,   // 256 px World Imagery tiles (one tile per 256 px: Retina doubling would use 4x the free allowance)
                   opts: { maxNativeZoom: 18, maxZoom: 20, attribution: ESRI_POWERED + ' | Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community' } },
            vfr: { label: 'VFR sectional', url: FAA_TILES + 'VFR_Sectional/MapServer/tile/{z}/{y}/{x}', opts: FAA_OPTS, faa: '6ab79dc5de5743adb3e3b6e3c803aa59' },
            ifr: { label: 'IFR low', url: FAA_TILES + 'IFR_AreaLow/MapServer/tile/{z}/{y}/{x}', opts: FAA_OPTS, faa: '97ab03c55bb442b897daeba53a5cc85d' },
        };
        let _mapBaseLayer = null, _mapBaseUrl = null;
        function _mapBaseUrlFor(b) { return b.esri ? mapEsriUrl(b.esri) : (b.url || null); }
        let _mapSatFail = false;   // Esri tiles refused this time: default map shown under the (empty) satellite layer
        function _mapSatFailed() {
            if (_mapSatFail) return;
            _mapSatFail = true;
            console.warn('[Map] satellite tiles refused: showing the default map');
            _mapLayersSafe(_mapBaseApply);
            _mapLayersSafe(_mapLayersPanelFill);
        }
        function mapBaseGet() { try { const v = localStorage.getItem(MAP_BASE_KEY); return MAP_BASES[v] ? v : 'default'; } catch (e) { return 'default'; } }
        function mapBaseSet(k) {
            if (!MAP_BASES[k]) k = 'default';
            syncPref(MAP_BASE_KEY, k);
            _mapLayersSafe(_mapBaseApply);
            _mapLayersSafe(_mapLayersPanelFill);
            _mapWindStop(); _mapWindSoon(MAP_WIND_AGAIN);
        }
        function _mapBaseApply() {
            const m = _multiMapInstance;
            if (!m) return;
            const k = mapBaseGet(), b = MAP_BASES[k], url = _mapBaseUrlFor(b);
            if (url !== _mapBaseUrl) {   // by URL: Satellite's keyed URL may arrive after the style was picked
                if (_mapBaseLayer) { m.removeLayer(_mapBaseLayer); _mapBaseLayer = null; }
                _mapSatFail = false;
                if (url) {
                    _mapBaseLayer = L.tileLayer(url, Object.assign({ zIndex: 2 }, b.opts)).addTo(m);
                    // 5.63.4: if Esri refuses the tiles (key expired, wrong referrer, allowance used up), bring the default map back
                    if (b.esri && _mapBaseLayer.on) { let ok = 0, bad = 0; const lay = _mapBaseLayer;
                        lay.on('tileload', () => { ok++; });
                        lay.on('tileerror', () => { if (++bad >= 4 && !ok && lay === _mapBaseLayer) _mapSatFailed(); }); }
                }
                _mapBaseUrl = url;
            }
            const def = m._efbBase;
            if (def) { if (b.hideBase && _mapBaseLayer && !_mapSatFail) { if (m.hasLayer(def)) m.removeLayer(def); } else if (!m.hasLayer(def)) def.addTo(m); }
            const el = m.getContainer && m.getContainer();
            if (el) el.dataset.mapBase = k;
            if (b.faa) _mapChartAgeCheck(k);
        }
        // Chart date (5.63.0): FAA charts change every 56 days, on the same dates as the Chart Supplement (chartSupplementAt).
        // One CONUS tile's Last-Modified (a CORS-readable header) tells when the FAA last rebuilt its chart images.
        // 5.63.1: the FAA's ArcGIS item summary also names the edition ("Updated with the latest charts on 10/29/2026");
        // with it the panel can also tell when a NEXT edition was posted before its start date. Both are checked
        // once per style per session; either one alone is enough.
        const _mapChartAge = {};   // style key -> { loading } | { lm, fe } | { err }
        function _mapChartEdition(snippet) {
            const m = /(\d{1,2})[\/-](\d{1,2})[\/-](20\d\d)/.exec(snippet || '');
            if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return 0;
            return Date.UTC(+m[3], +m[1] - 1, +m[2]);
        }
        function _mapChartAgeCheck(k) {
            const b = MAP_BASES[k];
            if (!b || !b.faa || _mapChartAge[k] || typeof fetch !== 'function') return;
            const a = _mapChartAge[k] = { loading: true };
            const head = fetch(b.url.replace('{z}/{y}/{x}', '8/97/58'), { method: 'HEAD', mode: 'cors', cache: 'no-store' })
                .then(r => { const lm = Date.parse(r.headers.get('last-modified') || ''); if (r.ok && lm) a.lm = lm; }).catch(() => {});
            const item = fetch('https://www.arcgis.com/sharing/rest/content/items/' + b.faa + '?f=json', { mode: 'cors', credentials: 'omit', cache: 'no-store' })
                .then(r => r.ok ? r.json() : null).then(j => { const fe = j && _mapChartEdition(j.snippet); if (fe) a.fe = fe; }).catch(() => {});
            Promise.all([head, item]).then(() => {
                delete a.loading;
                if (!a.lm && !a.fe) a.err = true;
                _mapLayersSafe(_mapLayersPanelFill);
            });
        }
        function _mapChartAgeNote(k, now) {
            const a = _mapChartAge[k];
            if (!a || a.loading) return { t: 'Checking the chart date…' };
            if (a.err || (!a.lm && !a.fe) || typeof chartSupplementAt !== 'function') return { t: 'Chart date not available: check the current FAA edition before relying on it.', warn: true };
            const ed = chartSupplementAt(now || Date.now()).eff, next = ed + 56 * 86400000;
            const edDay = Math.floor(ed / 86400000) * 86400000;
            const d = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
            if (a.fe > edDay) return { t: `⚠️ These are the next FAA charts (from ${d(a.fe)}), not in force yet. The current edition started ${d(ed)}.`, warn: true };
            if (a.fe === edDay) return { t: `FAA chart edition ${d(a.fe)}: current (next ${d(next)}).` };
            if (a.lm >= ed - 86400000) return { t: `Chart images updated ${d(a.lm)}: current edition (from ${d(ed)}, next ${d(next)}).` };
            return { t: `⚠️ These chart images (${d(a.fe || a.lm)}) are older than the current FAA edition (${d(ed)}). Use the current chart.`, warn: true };
        }
        function _mapBaseRow() {
            const k = mapBaseGet(), b = MAP_BASES[k];
            let z = 0; try { z = +_multiMapInstance.getZoom() || 0; } catch (e) {}
            const btns = Object.keys(MAP_BASES).map(id => `<button type="button" class="ml-seg-b${id === k ? ' on' : ''}" aria-pressed="${id === k}" onclick="mapBaseSet('${id}')">${MAP_BASES[id].label}</button>`).join('');
            const age = b.faa ? _mapChartAgeNote(k) : null;
            const note = b.faa ? (z < 8 ? 'Zoom in to see the chart (from about 100 NM across). ' : '') + 'US only. FAA chart for study and planning, not for navigation.'
                : k === 'sat' ? (!mapEsriUrl('imagery') ? 'Satellite imagery is not set up right now: showing the default map.'
                    : _mapSatFail ? '⚠️ Satellite imagery is not loading (Esri refused it or no connection): showing the default map.' : 'Satellite imagery from Esri.') : '';
            return `<div class="ml-head">Map style</div><div class="ml-seg">${btns}</div>`
                + (age ? `<div class="ml-note ml-note0${age.warn ? ' ml-warn' : ''}">${escHtml(age.t)}</div>` : '')
                + (note ? `<div class="ml-note ml-note0">${note}</div>` : '');
        }
        function _mapCatColor(cat) {
            const v = { VFR: '--success', MVFR: '--mvfr', IFR: '--danger', LIFR: '--lifr' }[cat];
            const c = v && getComputedStyle(document.documentElement).getPropertyValue(v).trim();
            return c || '#8e8e93';
        }
        function _mapLayersInit() {
            const m = _multiMapInstance;
            m.createPane('mapHaz'); m.getPane('mapHaz').style.zIndex = 380;
            m.createPane('mapStn'); m.getPane('mapStn').style.zIndex = 450;
            _mapStnRenderer = L.canvas({ pane: 'mapStn', padding: 0.3, tolerance: 8 });
            _mapHazLayer = L.layerGroup().addTo(m);
            _mapStnLayer = L.layerGroup().addTo(m);
            m.createPane('mapTfr'); m.getPane('mapTfr').style.zIndex = 390;       // 5.65.0: TFRs above SIGMET areas
            m.createPane('mapPirep'); m.getPane('mapPirep').style.zIndex = 590;   // PIREPs above the station dots, under airport pins
            _mapTfrLayer = L.layerGroup().addTo(m);
            _mapPirepLayer = L.layerGroup().addTo(m);
            m.createPane('mapCam'); m.getPane('mapCam').style.zIndex = 620;   // above the station dots, under pop-ups (700)
            _mapCamLayer = L.layerGroup().addTo(m);
            m.on('moveend', () => { clearTimeout(_mapLayerTimer); _mapLayerTimer = setTimeout(_mapLayersUpdate, 400); });
            m.on('movestart zoomstart', _mapWindStop);
            m.on('moveend', () => _mapWindSoon(MAP_WIND_AGAIN));
            // The panel (in #multiMap, opened by ◫ Layers in the map toolbar): taps on it must not move the map
            const pn = document.getElementById('mapLayersPanel');
            if (pn && L.DomEvent) { L.DomEvent.disableClickPropagation(pn); L.DomEvent.disableScrollPropagation(pn); }
            m.on('click', e => {
                mapLayersPanel(false);
                // The station-dot canvas (pane above the hazard areas) covers the whole map once a dot has been drawn,
                // so a tap on a SIGMET / G-AIRMET area lands here instead of on the area. A tap that hit a layer
                // (airport pin, station dot, area) arrives with propagatedFrom set and is left to that layer.
                const tg = e.originalEvent && e.originalEvent.target;
                if (tg && tg.closest && tg.closest('.leaflet-marker-icon, .leaflet-popup, path.leaflet-interactive')) return;   // the pin / area / pop-up handles its own tap
                if (e.propagatedFrom || !e.latlng) return;
                _mapLayersSafe(() => {
                    if (mapLayerOn('tfrs') && _mapTfrHits(e.latlng.lat, e.latlng.lng).length) _mapTfrOpen(e.latlng);
                    else if (mapLayerOn('hazards') && _mapHazHits(e.latlng.lat, e.latlng.lng).length) _mapHazOpen(e.latlng);
                });
            });
        }
        // ── Wind on the map (5.73.0) ──
        // For a few seconds after the map opens, was moved, got new reports or is back at NOW, streaks drift past the airports the way their reported wind blows: longer and faster in a stronger wind.
        // Five at each dashboard airport, two small ones at every other station that is shown as a dot. Only from reports, only at the place itself (nothing is made up for the land
        // between), none for calm, variable or missing wind and for reports older than 3 hours. Not over the FAA charts, not while the forecast slider or a route is in use, not with
        // Reduce Motion. Switch: Wind in ◫ Layers (efb_map_wind, on by default). Colour: --map-wind of the theme in styles.css.
        // Spellbound draws its own in ink on its chart (spell.js), from the same mapWinds() and at the same moments; over satellite pictures it has these streaks too.
        const MAP_WIND_OPEN = 7000, MAP_WIND_AGAIN = 4500, MAP_WIND_OLD = 3 * 36e5;   // ms
        let _mapWindCv = null, _mapWindRun = null, _mapWindTimer = null, _mapWindWant = 0;   // _mapWindRun: while streaks are drawn { end, all, raf }
        /** The wind at every place on the map: id, ll() its position, v knots, a where it blows to (radians from north, clockwise), few = a station dot (not a dashboard airport).
         *  The reports are on the device already (the dashboard's, and the ones that come with the dots): no request of its own. */
        function mapWinds() {
            if (!mapLayerOn('wind') || !_multiMapInstance) return [];
            const out = [], add = (id, ll, from, v, at, few) => { if (v > 0 && !(Date.now() - at > MAP_WIND_OLD)) out.push({ id, ll, v, a: (from + 180) * Math.PI / 180, few }); };
            for (const k of _multiMapMarkers) {
                const m = (multiDataCache[k._mapIcao] || {}).metar, d = m && m.wind_direction && m.wind_direction.value;
                if (typeof d === 'number' && m.wind_speed) add(k._mapIcao, () => k.getLatLng(), d, windToKt(m.wind_speed.value, m.units && m.units.wind_speed), Date.parse(m.time && m.time.dt), false);
            }
            _mapLayersSafe(() => {
                if (!mapLayerOn('stations') || _multiMapInstance.getZoom() < MAP_AREA_MIN_ZOOM) return;
                const mine = new Set(multiAirports), tiles = _mapTilesInView();
                if (tiles.length <= MAP_AREA_MAX_TILES) for (const id of tiles) for (const x of (_mapTiles[id] || {}).list || []) {
                    const g = mine.has(x[0]) ? null : /\b(\d{3})(\d{2,3})(?:G\d{2,3})?(KT|MPS)\b/.exec(x[5] || '');
                    if (g) add(x[0], () => [x[1], _mapWrapLon(x[2])], +g[1], windToKt(+g[2], g[3]), x[4] * 1000, true);
                }
            });
            return out;
        }
        window.mapWinds = mapWinds;
        const _mapWindCalm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
        const _mapWindInk = () => document.body.classList.contains('theme-spellbound') && mapBaseGet() === 'default';   // spell.js draws it there
        function _mapWindOk() {
            const base = mapBaseGet();
            return !!_multiMapInstance && getDashView() === 'map' && mapLayerOn('wind') && _mapStep === 0 && !_routeMode && (base === 'default' || base === 'sat') && !_mapWindInk() && !_mapWindCalm();
        }
        function _mapWindNote() {
            const base = mapBaseGet();
            return _mapStep > 0 || _routeMode ? 'Shown at NOW only (it is the reported wind).' : base !== 'default' && base !== 'sat' ? 'Not shown over the FAA charts.'
                : _mapWindCalm() ? 'Not shown: Reduce Motion is on.' : 'For a few seconds after the map opens or is moved. Longer and faster = stronger.';
        }
        function _mapWindStop() { if (_mapWindRun) cancelAnimationFrame(_mapWindRun.raf); _mapWindRun = null; if (_mapWindCv) _mapWindCv.width = 0; }
        function _mapWindSoon(ms, wait) {
            _mapWindWant = Math.max(_mapWindWant, ms); clearTimeout(_mapWindTimer);
            _mapWindTimer = setTimeout(() => { const n = _mapWindWant; _mapWindWant = 0; _mapLayersSafe(() => _mapWindPlay(n)); }, wait == null ? 420 : wait);
        }
        /** One streak pointing up, 12 × 128: a bright head, a tail that fades out; on satellite pictures with a dark edge */
        function _mapWindStreak(rgb, edge) {
            const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 12; c.height = 128;
            const draw = (col, top, w) => {
                const g = x.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(.5, `rgba(${col},${top * .42})`); g.addColorStop(.88, `rgba(${col},${top})`);
                x.fillStyle = g; x.beginPath(); x.moveTo(6, 127); x.lineTo(6 - w, 12); x.quadraticCurveTo(6 - w, 2, 6, 1); x.quadraticCurveTo(6 + w, 2, 6 + w, 12); x.closePath(); x.fill();
            };
            if (edge) draw('0,0,0', .6, 5.4);
            draw(rgb, 1, 3.1);
            return c;
        }
        function _mapWindPlay(ms) {
            if (_mapWindInk()) { _mapWindStop(); spellTell('wind'); return; }
            const m = _multiMapInstance, el = m && m.getContainer && m.getContainer(), ok = _mapWindOk() && el && el.offsetWidth;
            const list = ok ? mapWinds() : [], sat = mapBaseGet() === 'sat';
            if (!list.length) { _mapWindStop(); return; }
            const from = m.containerPointToLayerPoint([0, 0]);
            const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), t0 = performance.now(), was = _mapWindRun, had = new Map(was ? was.all.map(o => [o.id, o]) : []);
            // beside each other, each with a start, a place and a pace of its own, so that they do not march in step
            const all = list.map((o, i) => {
                const old = had.get(o.id), few = o.few, z = few ? .62 : 1, p = m.latLngToContainerPoint(o.ll());
                return { ...o, x: p.x + from.x, y: p.y + from.y, far: clamp(86 + o.v * 2, 86, 160) * z, len: clamp(20 + o.v * 1.4, 20, 60) * z, wide: (few ? 4 : 5) * (sat ? 1.15 : 1), glow: few ? .75 : 1, t0: old ? old.t0 : t0,
                    s: old && old.s.length === (few ? 2 : 5) ? old.s : (few ? [-.5, .5] : [-2, -1, 0, 1, 2]).map(n => ({ x: n * 14 * z + (Math.random() - .5) * 6, p: (i * .37 + (n + 2) * .382) % 1, z: 1800 + Math.random() * 500 })) };
            });
            if (was) { was.all = all; was.end = Math.max(was.end, t0 + ms); return; }   // new reports while they drift: no jump, the new ones fade in
            const run = _mapWindRun = { end: t0 + ms, all, raf: 0 };
            const P = m.getPane('mapWind') || m.createPane('mapWind'), c = _mapWindCv || (_mapWindCv = document.createElement('canvas')), x = c.getContext('2d');
            P.style.zIndex = 350; P.style.pointerEvents = 'none';   // above the map, below the SIGMET areas, the dots and the pins
            if (c.parentElement !== P) { c.className = 'map-wind'; c.setAttribute('aria-hidden', 'true'); P.appendChild(c); }
            const rgb = sat ? '255,255,255' : getComputedStyle(document.body).getPropertyValue('--map-wind').trim() || '190,218,255', streak = _mapWindStreak(rgb, sat);
            const draw = now => {
                const left = run.end - now;
                if (left <= 0 || !el.offsetWidth || !_mapWindOk()) { _mapWindStop(); return; }
                const w = el.clientWidth, h = el.clientHeight, o0 = m.containerPointToLayerPoint([0, 0]), last = Math.min(1, left / 1100), d = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(6e6 / (w * h)));   // at most 6 million points
                c.style.cssText = `position:absolute;left:${o0.x}px;top:${o0.y}px;width:${w}px;height:${h}px`;
                if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
                x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height);
                for (const o of run.all) {
                    const T = Math.max(0, now - o.t0), X = o.x - o0.x, Y = o.y - o0.y;
                    if (X < -90 || Y < -90 || X > w + 90 || Y > h + 90) continue;
                    x.setTransform(d, 0, 0, d, X * d, Y * d); x.rotate(o.a);   // now "up" is where the wind blows to
                    for (const s of o.s) { const u = (T / s.z + s.p) % 1; x.globalAlpha = Math.sin(u * Math.PI) * Math.min(1, T / 500) * last * o.glow; x.drawImage(streak, s.x - o.wide / 2, (.5 - u) * o.far - o.len / 2, o.wide, o.len); }
                }
                run.raf = requestAnimationFrame(step);
            }, step = now => { try { draw(now); } catch (e) { _mapWindStop(); console.warn('[map wind]', e); } };   // an extra: never disturbs the map
            run.raf = requestAnimationFrame(step);
        }
        function mapLayersPanel(open) {
            const b = document.getElementById('mapLayersBtn'), p = document.getElementById('mapLayersPanel');
            if (!b || !p) return;
            open = open == null ? p.hidden : !!open;
            p.hidden = !open; b.setAttribute('aria-expanded', String(open));
            b.classList.toggle('active-unit', open);
            if (open) _mapLayersSafe(_mapLayersPanelFill);
        }
        function _mapLayersPanelFill() {
            const p = document.getElementById('mapLayersPanel');
            if (!p || p.hidden) return;
            const st = mapLayerOn('stations'), hz = mapLayerOn('hazards');
            const n = _mapHazVisible().length;
            const hzNote = !hz ? '' : _mapHaz.err && !_mapHaz.items ? 'Not available right now' : !_mapHaz.items ? 'Loading…'
                : `${n} active here${_mapStep > 0 ? ' at ' + _mapZ(mapStepMs(_mapStep)) : ''} · updated ${_mapZ(_mapHaz.at)}`;
            const sw = (c, dash) => `<i class="ml-sw${dash ? ' dash' : ''}" style="border-color:${c};background:${c}22"></i>`;
            p.innerHTML = _mapBaseRow()
                + `<label class="ml-row"><input type="checkbox" ${hz ? 'checked' : ''} onchange="mapLayerSet('hazards', this.checked)"> <b>SIGMET / AIRMET</b></label>`
                + (hz ? `<div class="ml-note">${hzNote}</div><div class="ml-legend">${sw('#ff453a')}Storms ${sw('#ff9f0a')}Turbulence ${sw('#64d2ff')}Icing ${sw('#bf5af2')}Mountain waves / IFR ${sw('#ac8e68')}Ash ${sw('#ffd60a')}Wind shear</div><div class="ml-note">Solid = SIGMET (worldwide). Dashed = G-AIRMET (US only). Tap an area for details.</div>` : '')
                + `<label class="ml-row"><input type="checkbox" ${st ? 'checked' : ''} onchange="mapLayerSet('stations', this.checked)"> <b>All weather stations</b></label>`
                + (st ? `<div class="ml-note">${escHtml(_mapStnStatus || '')}</div>` : '')
                + _mapFeedRows()
                + `<label class="ml-row"><input type="checkbox" ${mapLayerOn('wind') ? 'checked' : ''} onchange="mapLayerSet('wind', this.checked)"> <b>Wind</b></label>`
                + (mapLayerOn('wind') ? `<div class="ml-note">${_mapWindNote()}</div>` : '')
                + (!camsAllowed() ? '' : `<label class="ml-row"><input type="checkbox" ${mapLayerOn('webcams') ? 'checked' : ''} onchange="mapLayerSet('webcams', this.checked)"> <b>📷 Webcams</b></label>`)
                + (camsAllowed() && mapLayerOn('webcams') ? `<div class="ml-note">${escHtml(_mapCam.status || '')}</div><div class="ml-note">${_mapCamCredits()}</div>` : '')
                + `<div class="ml-src">From aviationweather.gov (TFRs: FAA) · advisory only <button type="button" class="ml-close" onclick="mapLayersPanel(false)">Done</button></div>`;
        }
        // Layers are extras: an error in them must never break the pins, the forecast slider or Route.
        function _mapLayersSafe(fn) { try { fn(); } catch (e) { console.warn('[map layers]', e); } }
        function _mapLayersUpdate() { _mapLayersSafe(_mapLayersUpdateNow); }
        function _mapLayersUpdateNow() {
            if (!_multiMapInstance || !_mapHazLayer) return;
            if (typeof getDashView === 'function' && getDashView() !== 'map') return;
            if (mapLayerOn('hazards')) { if (!_mapHaz.loading && Date.now() - _mapHaz.at > MAP_LAYER_TTL) _mapHazLoad(); else _mapHazDraw(); }
            else _mapHazLayer.clearLayers();
            _mapFeedUpdate();
            _mapStnUpdate();
            _mapCamUpdate();
            _mapLayersPanelFill();
        }
        function _mapLayersTime() { if (!_mapHazLayer) return; _mapHazDraw(); _mapTfrDraw(); _mapPirepDraw(); _mapStnUpdate(); _mapLayersPanelFill(); }
        // ── Webcams (5.54.0): Windy webcams near the map centre through /api/map-config?type=webcams (key on the server) ──
        // From zoom 6; radius = centre to the map corner, at most 250 km; up to 50 cameras; kept 5 min per area
        // (the image links stop working after about 10 min). Tap a camera for its latest picture.
        const MAP_CAM_MIN_ZOOM = 6, MAP_CAM_TTL = 5 * 60e3;
        let _mapCamLayer = null;
        const _mapCam = { key: '', at: 0, cams: null, loading: false, status: '' };
        // Credits for the sources switched on for this user (AviationWX's terms require "Weather data from AviationWX.org")
        function _mapCamCredits() {
            const c = [];
            if (featureOn('webcams')) c.push('<a href="https://www.windy.com/webcams" target="_blank" rel="noopener">Webcams provided by windy.com</a>');
            if (featureOn('aviationwx')) c.push('<a href="https://aviationwx.org/" target="_blank" rel="noopener">Weather data from AviationWX.org</a>');
            return c.join(' · ');
        }
        function _mapCamUpdate() {
            if (!_mapCamLayer) return;
            if (!mapLayerOn('webcams') || !camsAllowed()) { _mapCamLayer.clearLayers(); _mapCam.key = ''; return; }
            const m = _multiMapInstance;
            if (m.getZoom() < MAP_CAM_MIN_ZOOM) { _mapCamLayer.clearLayers(); _mapCam.key = ''; _mapCam.status = 'Zoom in to see webcams'; return; }
            const c = m.getCenter(), ne = m.getBounds().getNorthEast();
            const r = Math.min(250, Math.max(10, Math.round(c.distanceTo(ne) / 1000)));
            const key = (Math.round(c.lat * 4) / 4) + ',' + (Math.round(c.lng * 4) / 4) + ',' + Math.min(250, Math.ceil(r / 25) * 25);
            if (key === _mapCam.key && Date.now() - _mapCam.at < MAP_CAM_TTL) return;
            if (_mapCam.loading) return;
            _mapCamLoad(key, c.lat, c.lng, r);
        }
        async function _mapCamLoad(key, lat, lon, r) {
            _mapCam.loading = true; _mapCam.status = 'Loading webcams…'; _mapLayersPanelFill();
            try {
                const code = typeof _getAccessCode === 'function' ? _getAccessCode() : localStorage.getItem('efb_access_code');
                const q = 'lat=' + lat.toFixed(3) + '&lon=' + lon.toFixed(3) + '&r=' + r;
                const res = await fetch('/api/map-config?type=webcams&' + q, { headers: code ? { 'x-access-code': code } : {}, cache: 'no-store' });
                const d = await res.json().catch(() => null);
                if (res.ok && d && Array.isArray(d.cams)) {
                    _mapCam.cams = d.cams; _mapCam.key = key; _mapCam.at = Date.now();
                    const nA = d.cams.filter(c => c.src === 'awx').length, nW = d.cams.length - nA, src = d.sources || {};
                    const parts = [];
                    if (nA) parts.push(nA + ' airport' + (nA === 1 ? '' : 's') + ' with aviation cameras');
                    if (nW) parts.push(nW + ' webcam' + (nW === 1 ? '' : 's'));
                    _mapCam.status = (parts.length ? parts.join(' and ') + ' around here. Tap one for its latest pictures.' : 'No webcams around here')
                        + (src.windy === 'no_key' ? ' Windy webcams are not set up yet.' : src.windy === 'refused' ? ' Windy refused the webcams key.' : (src.windy === 'error' || src.windy === 'busy') ? ' Windy is not answering right now.' : '')
                        + ((src.aviationwx === 'error' || src.aviationwx === 'busy') ? ' AviationWX is not answering right now.' : '');
                    _mapCamDraw();
                } else {
                    _mapCam.status = res.status === 503 && d && d.error === 'Webcams key refused' ? 'Windy refused the webcams key (check WINDY_WEBCAMS_KEY)' : res.status === 503 ? 'Webcams are not set up yet' : (res.status === 403 && d && d.feature === 'off') ? 'Webcams are not switched on for you' : 'Webcams not available right now';
                    _mapCam.key = key; _mapCam.at = Date.now() - MAP_CAM_TTL + 60e3;   // try again in a minute
                }
            } catch (e) { _mapCam.status = 'Webcams not available right now'; _mapCam.key = key; _mapCam.at = Date.now() - MAP_CAM_TTL + 60e3; }
            _mapCam.loading = false;
            _mapLayersPanelFill();
        }
        function _mapCamDraw() {
            _mapCamLayer.clearLayers();
            if (!mapLayerOn('webcams') || !camsAllowed() || !_mapCam.cams) return;
            const icon = L.divIcon({ className: 'cam-pin', html: '<span>📷</span>', iconSize: [28, 28], iconAnchor: [14, 14] });
            const iconAwx = L.divIcon({ className: 'cam-pin cam-awx', html: '<span>📷</span>', iconSize: [28, 28], iconAnchor: [14, 14] });   // aviation camera: blue ring
            _mapCam.cams.forEach(c => {
                const mk = L.marker([c.lat, c.lon], { icon: c.src === 'awx' ? iconAwx : icon, pane: 'mapCam', title: c.title || 'Webcam', keyboard: true });
                mk.on('click', () => c.src === 'awx' ? _mapCamOpenAwx(c, mk) : _mapCamOpen(c, mk));
                _mapCamLayer.addLayer(mk);
            });
        }
        function _camAgo(iso) {
            const t = iso ? Date.parse(iso) : NaN;
            if (!isFinite(t)) return '';
            const m = Math.max(0, Math.round((Date.now() - t) / 60000));
            return m < 1 ? 'just now' : m < 120 ? m + ' min ago' : m < 48 * 60 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
        }
        // AviationWX airport (5.55.0): every camera direction, each with its age; old pictures (over 2 h) are marked
        function _mapCamOpenAwx(c, mk) {
            const dir = h => (h == null || !isFinite(h)) ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((h % 360) + 360) % 360) / 45) % 8] + ' ' + Math.round(h) + '°';
            const views = (c.views || []).map(v => {
                const old = v.updated && Date.now() - Date.parse(v.updated) > 2 * 3600e3;
                return '<a class="cam-v" href="' + escHtml(v.big || v.img) + '" target="_blank" rel="noopener"><div class="cam-img"><img src="' + escHtml(v.img) + '" alt="' + escHtml(v.name || 'Camera') + '" loading="lazy" referrerpolicy="no-referrer" '
                    + 'onerror="this.parentNode.innerHTML=\'<div class=&quot;cam-err&quot;>Picture not available</div>\'"></div>'
                    + '<div class="cam-vl' + (old ? ' cam-old' : '') + '">' + escHtml([dir(v.heading) || v.name, _camAgo(v.updated)].filter(Boolean).join(' · ')) + '</div></a>';
            }).join('');
            const html = '<div class="cam-pop cam-pop-awx"><div class="cam-t">' + escHtml(c.title || 'Airport') + '</div>'
                + '<div class="cam-s">' + escHtml(c.place || '') + '</div>'
                + '<div class="cam-grid">' + views + '</div>'
                + '<a class="cam-l" href="' + escHtml(c.link) + '" target="_blank" rel="noopener">Open on AviationWX ↗</a>'
                + '<div class="cam-c">Weather data from AviationWX.org · advisory only</div></div>';
            mk.bindPopup(html, { maxWidth: 320, minWidth: 260, className: 'cam-popup', autoPanPadding: [16, 60] }).openPopup();
        }
        function _mapCamOpen(c, mk) {
            const ago = c.updated && isFinite(Date.parse(c.updated)) ? Math.max(0, Math.round((Date.now() - Date.parse(c.updated)) / 60000)) : null;
            const when = ago == null ? '' : ago < 1 ? 'just now' : ago < 120 ? ago + ' min ago' : Math.round(ago / 60) + ' h ago';
            const html = '<div class="cam-pop"><div class="cam-img"><img src="' + escHtml(c.img) + '" alt="' + escHtml(c.title || 'Webcam') + '" referrerpolicy="no-referrer" '
                + 'onerror="this.parentNode.innerHTML=\'<div class=&quot;cam-err&quot;>Picture not available. Close and tap the camera again.</div>\'"></div>'
                + '<div class="cam-t">' + escHtml(c.title || 'Webcam') + '</div>'
                + '<div class="cam-s">' + escHtml([c.place, when && 'updated ' + when].filter(Boolean).join(' · ')) + '</div>'
                + '<a class="cam-l" href="' + escHtml(c.link) + '" target="_blank" rel="noopener">Open on windy.com ↗</a>'
                + '<div class="cam-c">Webcams provided by windy.com</div></div>';
            mk.bindPopup(html, { maxWidth: 300, minWidth: 240, className: 'cam-popup', autoPanPadding: [16, 60] }).openPopup();
        }
        // ── Hazards ──
        async function _mapHazLoad() {
            _mapHaz.loading = true;
            try {
                const code = typeof _getAccessCode === 'function' ? _getAccessCode() : localStorage.getItem('efb_access_code');
                const r = await fetch('/api/weather?type=hazards&station=ALL', { headers: code ? { 'x-access-code': code } : {}, cache: 'no-store' });
                const d = r.ok ? await r.json() : null;
                if (d && Array.isArray(d.items)) { _mapHaz.items = d.items; _mapHaz.at = Date.now(); _mapHaz.err = false; }
                else { _mapHaz.err = true; _mapHaz.at = Date.now() - MAP_LAYER_TTL + 60e3; }   // retry in a minute
            } catch (e) { _mapHaz.err = true; _mapHaz.at = Date.now() - MAP_LAYER_TTL + 60e3; }
            _mapHaz.loading = false;
            _mapLayersSafe(() => { _mapHazDraw(); _mapLayersPanelFill(); });
        }
        function _mapHazAt(it, t) {
            if (it.k === 'gairmet') { const v = Date.parse(it.valid); return !isFinite(v) || Math.abs(t - v) <= 2 * 3600e3; }
            const f = Date.parse(it.from), to = Date.parse(it.to);
            return (!isFinite(f) || f <= t) && (!isFinite(to) || t <= to);
        }
        function _mapHazVisible() {
            if (!_mapHaz.items || !_multiMapInstance) return [];
            const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now(), vb = _multiMapInstance.getBounds();
            return _mapHaz.items.filter(it => _mapHazAt(it, t) && it._b && vb.intersects(_mapHazBounds(it)));
        }
        // A ring that crosses the 180° line: move its west longitudes east so it doesn't stretch across the world.
        function _mapRing(ring) {
            const lons = ring.map(c => c[0]);
            const wrap = Math.max(...lons) - Math.min(...lons) > 180;
            return ring.map(c => [c[1], wrap && c[0] < 0 ? c[0] + 360 : c[0]]);
        }
        function _mapPts(a) { return typeof a[0] === 'number' ? [a] : a.flatMap(_mapPts); }   // nested rings -> [[lat, lon], …]
        function _mapHazLatLngs(g) { return g.type === 'Polygon' ? g.coordinates.map(_mapRing) : g.coordinates.map(poly => poly.map(_mapRing)); }
        function _mapFl(v) { if (v == null || v === '') return ''; const n = Number(v); if (!isFinite(n)) return String(v); return n >= 1000 ? 'FL' + String(Math.round(n / 100)).padStart(3, '0') : 'FL' + String(n).padStart(3, '0'); }
        // ── Hazard details (5.40.0): a tap lists every area at that point (overlaps too) with time, levels, area, airports ──
        const MAP_HAZ_QUAL = { SEV: 'Severe', MOD: 'Moderate', EMBD: 'Embedded', FRQ: 'Frequent', OCNL: 'Occasional', ISOL: 'Isolated', SQL: 'Squall line', OBSC: 'Obscured', HVY: 'Heavy', 'OCNL SEV': 'Occasional severe' };
        const MAP_HAZ_CHNG = { INTSF: 'Intensifying', WKN: 'Weakening', NC: 'No change' };
        const MAP_GAIRMET_PROD = { SIERRA: 'IFR and mountain obscuration', TANGO: 'Turbulence, strong surface wind, low-level wind shear', ZULU: 'Icing and freezing level' };
        const MAP_DUE_WORDS = [[/\bCIG BLW (\d{3})\b/g, (m, h) => `ceiling below ${(+h * 100).toLocaleString('en-US')} ft`], [/\bVIS BLW (\d+)SM\b/g, 'visibility below $1 SM'],
            [/\bMTNS OBSC BY CLDS\b/g, 'mountains obscured by cloud'], [/\bMTN WAVE\b/g, 'mountain wave'], [/\bPCPN\b/g, 'precipitation'], [/\bBR\b/g, 'mist'], [/\bFG\b/g, 'fog'],
            [/\bHZ\b/g, 'haze'], [/\bFU\b/g, 'smoke'], [/\bBLSN\b/g, 'blowing snow'], [/\bWND\b/g, 'wind'], [/\bICE\b/g, 'icing']];
        function _mapDueText(due) {
            let t = String(due || '');
            for (const [re, to] of MAP_DUE_WORDS) t = t.replace(re, to);
            return t === due ? '' : t.replace(/\s+/g, ' ').trim();
        }
        // SIGMET levels are in feet (0 = surface); G-AIRMET levels in hundreds of feet ('SFC', 'FZL' words).
        function _mapLv(v, hundreds) {
            if (v == null || v === '') return '';
            if (v === 'SFC' || v === 0 || v === '0') return 'SFC';
            if (v === 'FZL') return 'freezing level';
            const n = Number(v); if (!isFinite(n)) return String(v);
            return _mapFl(hundreds ? n * 100 : n);
        }
        function _mapDur(ms) {
            const m = Math.round(Math.abs(ms) / 60000), h = Math.floor(m / 60);
            return h ? `${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
        }
        // Point in one ring of [lat, lon]; lon tried as is and ±360 (rings moved across 180°)
        function _mapInRing(lat, lon, ring) {
            let inside = false;
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                const [yi, xi] = ring[i], [yj, xj] = ring[j];
                if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
            }
            return inside;
        }
        function _mapHazContains(it, lat, lon) {
            if (!it._ll || !it.g) return false;
            const polys = it.g.type === 'Polygon' ? [it._ll] : it._ll;
            return [lon, lon + 360, lon - 360].some(x => polys.some(rings => rings.length && _mapInRing(lat, x, rings[0]) && !rings.slice(1).some(h => _mapInRing(lat, x, h))));
        }
        function _mapHazHits(lat, lon) {
            const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now();
            const rank = it => (it.k === 'sigmet' ? 0 : 10) + (/SEV/.test(it.q || it.sev || '') ? 0 : 1);
            return (_mapHaz.items || []).filter(it => it.g && _mapHazAt(it, t) && _mapHazContains(it, lat, lon)).sort((a, b) => rank(a) - rank(b));
        }
        function _mapHazArea(it) {
            if (!it._b) return '';
            const sw = it._b.getSouthWest(), ne = it._b.getNorthEast(), midLat = (sw.lat + ne.lat) / 2;
            const ew = Math.round((ne.lng - sw.lng) * 60 * Math.cos(midLat * Math.PI / 180) / 10) * 10, ns = Math.round((ne.lat - sw.lat) * 60 / 10) * 10;
            const c = it._b.getCenter(), lon = ((c.lng + 540) % 360) - 180;
            const pos = `${Math.abs(c.lat).toFixed(1)}°${c.lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
            return `about ${Math.max(10, ew)} × ${Math.max(10, ns)} NM, centred ${pos}`;
        }
        function _mapHazAirports(it) {
            const list = typeof multiAirports !== 'undefined' && Array.isArray(multiAirports) ? multiAirports : [];
            return list.filter(icao => { const c = getAirportCoords(icao); return c && _mapHazContains(it, c.lat, c.lon); });
        }
        // Status against now: in force (ends in …) / starts in … / ended
        function _mapHazStatus(from, to) {
            const now = Date.now();
            if (isFinite(from) && now < from) return `starts in ${_mapDur(from - now)}`;
            if (isFinite(to) && now > to) return 'ended';
            return isFinite(to) ? `in force · ends in ${_mapDur(to - now)}` : 'in force';
        }
        function _mapHazTitle(it) {
            const name = MAP_HAZ_NAME[it.h] || it.h || 'Hazard', c = MAP_HAZ_COLOR[it.h] || '#ffd60a', k = t => ` <span class="mh-k">${escHtml(t)}</span>`;
            if (it.k === 'gairmet') return `<i class="mh-sw dash" style="border-color:${c};background:${c}33"></i>G-AIRMET ${escHtml(it.p)} · ${escHtml(name)}${it.sev ? k(MAP_HAZ_QUAL[it.sev] || it.sev) : ''}`;
            return `<i class="mh-sw" style="border-color:${c};background:${c}33"></i>SIGMET · ${escHtml(name)}${it.q ? k(MAP_HAZ_QUAL[it.q] || it.q) : ''}${it.obs ? k(it.obs === 'OBS' ? 'Observed' : it.obs === 'FCST' ? 'Forecast' : it.obs) : ''}`;
        }
        /** One line for a folded row: "until 10:33Z · up to FL180 · PAPA 7". */
        function _mapHazBrief(it) {
            if (it.k === 'gairmet') {
                const v = Date.parse(it.valid), lv = [_mapLv(it.base, true), _mapLv(it.top, true)].filter(Boolean).join(' – ');
                return [isFinite(v) ? 'at ' + _mapZ(v) : '', lv, it.due ? _mapDueText(it.due) || it.due : ''].filter(Boolean).join(' · ');
            }
            const to = Date.parse(it.to), base = _mapLv(it.base), top = _mapLv(it.top);
            return [isFinite(to) ? 'until ' + _mapZ(to) : '', base && top ? `${base} – ${top}` : top ? 'up to ' + top : '', it.id || ''].filter(Boolean).join(' · ');
        }
        function _mapHazCard(it) {
            const row = (k, v) => v ? `<div class="mh-r"><span class="mh-rk">${k}</span><span class="mh-rv">${v}</span></div>` : '';
            const area = _mapHazArea(it), aps = _mapHazAirports(it);
            const apRow = row('Your airports', aps.length ? aps.map(a => `<b>${escHtml(a)}</b>`).join(' ') : '<span class="mh-dim">none inside</span>');
            if (it.k === 'gairmet') {
                const v = Date.parse(it.valid), iss = Date.parse(it.iss);
                const lv = [_mapLv(it.base, true), _mapLv(it.top, true)].filter(Boolean);
                const fzl = Array.isArray(it.fzl) && it.fzl[0] != null ? [_mapLv(it.fzl[0], true), _mapLv(it.fzl[1], true)].filter(Boolean).join(' – ') : '';
                const due = it.due ? escHtml(it.due) + (_mapDueText(it.due) ? `<div class="mh-dim">${escHtml(_mapDueText(it.due))}</div>` : '') : '';
                return `<div class="mh-card"><div class="mh-t">${_mapHazTitle(it)}</div>`
                    + row('Valid at', isFinite(v) ? `${_mapZ(v)}${it.fc != null && it.fc !== '' ? ` <span class="mh-dim">(+${escHtml(String(it.fc))} h forecast)</span>` : ''}<div class="mh-dim">${escHtml(_mapHazStatus(v - 90 * 60e3, v + 90 * 60e3).replace('in force', 'current'))} · a 3-hourly snapshot</div>` : '—')
                    + row('Issued', isFinite(iss) ? _mapZ(iss) : '')
                    + row('Levels', lv.length === 2 ? escHtml(lv.join(' – ')) : lv.length ? escHtml(lv[0]) : '')
                    + row('Freezing lvl', escHtml(fzl))
                    + row('Due to', due)
                    + row('Area', escHtml(area)) + apRow
                    + `<div class="mh-src">${escHtml(it.p || 'G-AIRMET')}: ${escHtml(MAP_GAIRMET_PROD[it.p] || 'US graphical AIRMET')} · US only · advisory</div></div>`;
            }
            const f = Date.parse(it.from), to = Date.parse(it.to);
            const base = _mapLv(it.base), top = _mapLv(it.top);
            const lv = base && top ? `${base} – ${top}` : top ? `${/TS|CONV|TC/.test(it.h) ? 'tops' : 'up to'} ${top}` : base ? `from ${base}` : '';
            const still = it.dir === '-' || (it.spd !== '' && it.spd != null && Number(it.spd) === 0);
            const mv = still ? 'Stationary' : it.dir ? `Moving ${escHtml(it.dir)}${it.spd ? ' at ' + escHtml(String(it.spd)) + ' kt' : ''}` : '';
            const firM = /^([A-Z0-9]{4})\s+(.+)$/.exec(it.fir || '');
            const fir = firM ? `${escHtml(firM[2].replace(/\b\w+/g, w => w[0] + w.slice(1).toLowerCase()))} <span class="mh-dim">${escHtml(firM[1])}</span>` : escHtml(it.fir || '');
            return `<div class="mh-card"><div class="mh-t">${_mapHazTitle(it)}</div>`
                + row('Valid', `${isFinite(f) ? _mapZ(f) : '—'} – ${isFinite(to) ? _mapZ(to) : '—'}${isFinite(f) && isFinite(to) ? ` <span class="mh-dim">(${_mapDur(to - f)})</span>` : ''}<div class="mh-dim">${escHtml(_mapHazStatus(f, to))}</div>`)
                + row('Levels', escHtml(lv))
                + row('Movement', mv)
                + row('Trend', escHtml(MAP_HAZ_CHNG[it.chng] || it.chng || ''))
                + row('FIR', fir + (it.id ? ` · <span class="mh-dim">series</span> ${escHtml(it.id)}` : '') + (it.icao && firM && it.icao !== firM[1] ? ` · <span class="mh-dim">by</span> ${escHtml(it.icao)}` : ''))
                + row('Area', escHtml(area)) + apRow
                + (it.raw ? `<details class="mh-rawd"><summary>Original text</summary><pre class="mh-raw">${escHtml(it.raw)}</pre></details>` : '')
                + '</div>';
        }
        /** One area (tests, single hit) or every area at the tapped point. */
        function _mapHazPopup(it) { return `<div class="map-haz-pop">${_mapHazCard(it)}</div>`; }
        function _mapHazPopupAt(lat, lon, tapped) {
            let hits = _mapHazHits(lat, lon);
            if (tapped && !hits.includes(tapped)) hits.unshift(tapped);
            if (!hits.length) return '';
            const total = hits.length, more = total > 12 ? total - 12 : 0;
            hits = hits.slice(0, 12);
            const at = _mapStep > 0 ? ` at ${_mapZ(mapStepMs(_mapStep))}` : '';
            if (hits.length === 1) return `<div class="map-haz-pop">${_mapHazCard(hits[0])}<div class="mh-src">aviationweather.gov · advisory only</div></div>`;
            return `<div class="map-haz-pop"><div class="mh-head">${total} areas here${at} · tap one for details</div>`
                + hits.map((h, i) => `<details class="mh-item"${i === 0 ? ' open' : ''}><summary>${_mapHazTitle(h)}<div class="mh-sub">${escHtml(_mapHazBrief(h))}</div></summary>${_mapHazCard(h)}</details>`).join('')
                + (more ? `<div class="mh-dim">${more} more — zoom in to separate them</div>` : '')
                + `<div class="mh-src">aviationweather.gov · advisory only</div></div>`;
        }
        function _mapHazOpen(latlng, tapped) {
            if (!_multiMapInstance || typeof _routeMode !== 'undefined' && _routeMode) return;
            const html = _mapHazPopupAt(latlng.lat, latlng.lng, tapped);
            if (!html) return;
            L.popup({ maxWidth: 320, minWidth: 240, maxHeight: Math.max(220, Math.round(innerHeight * 0.55)), className: 'map-haz-popup', autoPanPadding: [12, 60] })
                .setLatLng(latlng).setContent(html).openOn(_multiMapInstance);
        }
        // Shift (0 / ±360) that puts an area in the world copy in view, and its bounds there
        function _mapHazOff(it) { return it._b ? _mapWrapOff(it._b.getCenter().lng) : 0; }
        function _mapHazBounds(it) {
            const off = _mapHazOff(it);
            if (!off) return it._b;
            const sw = it._b.getSouthWest(), ne = it._b.getNorthEast();
            return L.latLngBounds([sw.lat, sw.lng + off], [ne.lat, ne.lng + off]);
        }
        const _mapShiftLL = (a, off) => typeof a[0] === 'number' ? [a[0], a[1] + off] : a.map(x => _mapShiftLL(x, off));
        function _mapHazDraw() {
            if (!_mapHazLayer) return;
            _mapHazLayer.clearLayers();
            if (!mapLayerOn('hazards') || !_mapHaz.items) return;
            const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now();
            for (const it of _mapHaz.items) {
                if (!it.g) continue;
                if (!it._ll) { try { it._ll = _mapHazLatLngs(it.g); it._b = L.latLngBounds(_mapPts(it._ll)); } catch (e) { it.g = null; continue; } }
                if (!_mapHazAt(it, t)) continue;
                const c = MAP_HAZ_COLOR[it.h] || '#ffd60a', g = it.k === 'gairmet';
                const off = _mapHazOff(it);
                const poly = L.polygon(off ? _mapShiftLL(it._ll, off) : it._ll, { pane: 'mapHaz', color: c, weight: g ? 1.5 : 2, dashArray: g ? '6 5' : null, fillColor: c, fillOpacity: g ? 0.06 : 0.13 });
                poly.on('click', e => { _mapLayersSafe(() => _mapHazOpen(e.latlng, it)); });
                poly._mapHaz = it;
                _mapHazLayer.addLayer(poly);
            }
        }
        // ── TFRs and PIREPs (5.65.0) ──
        // /api/weather type=tfrs (FAA TFR site, shared 10 min) and type=pireps (aviationweather.gov, shared 5 min).
        // Fetched like the hazards: when the map opens or moves and the data is over 5 min old, never on every pan.
        // TFRs follow the forecast slider (solid = active then, dashed = starts later, ended = hidden).
        // PIREPs are observations: drawn at NOW only, like the station dots.
        const MAP_TFR_COLOR = '#ff453a';
        const MAP_TFR_NOTE = 'FAA TFR data · advisory only · not a sole source for preflight; new TFRs may be missing';
        const MAP_PIREP_NOTE = 'PIREPs from aviationweather.gov · advisory only';
        let _mapTfrLayer = null, _mapPirepLayer = null;
        const _mapTfr = { at: 0, items: null, loading: false, err: false, partial: 0 };
        const _mapPirep = { at: 0, items: null, loading: false, err: false };
        async function _mapFeedLoad(type, feed) {
            if (feed.loading || Date.now() - feed.at <= MAP_LAYER_TTL) return;
            feed.loading = true;
            const soon = () => Date.now() - MAP_LAYER_TTL + 60e3;   // ask again in a minute
            try {
                const code = typeof _getAccessCode === 'function' ? _getAccessCode() : localStorage.getItem('efb_access_code');
                const r = await fetch('/api/weather?type=' + type + '&station=ALL', { headers: code ? { 'x-access-code': code } : {}, cache: 'no-store' });
                const d = r.ok ? await r.json() : null;
                if (d && Array.isArray(d.items)) { feed.items = d.items; feed.updated = d.at || Date.now(); feed.partial = d.partial || 0; feed.at = d.partial ? soon() : Date.now(); feed.err = false; }
                else { feed.err = true; feed.at = soon(); }
            } catch (e) { feed.err = true; feed.at = soon(); }
            feed.loading = false;
            _mapLayersSafe(() => { _mapTfrDraw(); _mapPirepDraw(); _mapLayersPanelFill(); });
            _mapLayersSafe(() => { if (_routeMode) _routeRenderSummary(); });
        }
        function _mapFeedUpdate() {
            if (mapLayerOn('tfrs')) _mapFeedLoad('tfrs', _mapTfr);
            if (mapLayerOn('pireps')) _mapFeedLoad('pireps', _mapPirep);
            _mapTfrDraw(); _mapPirepDraw();
        }
        /** TFRs with no map area (nationwide or border notices), not counting ones not loaded yet (5.65.0). */
        function _tfrNoArea() { return Math.max(0, (_mapTfr.items || []).filter(it => !(it.areas && it.areas.length)).length - (_mapTfr.partial || 0)); }
        function _mapFeedRows() {
            const sw = (k, label) => `<label class="ml-row"><input type="checkbox" data-layer="${k}" ${mapLayerOn(k) ? 'checked' : ''} onchange="mapLayerSet('${k}', this.checked)"> <b>${label}</b></label>`;
            const state = f => f.err && !f.items ? 'Not available right now' : !f.items ? 'Loading…' : '';
            const updated = f => `updated ${_mapZ(f.updated)}${f.err ? ' (not available right now)' : ''}`;
            let html = sw('tfrs', 'TFRs (US)');
            if (mapLayerOn('tfrs')) {
                const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now();
                const n = new Set(_mapTfrAreasAt(t).map(x => x.it.id)).size;
                html += `<div class="ml-note">${state(_mapTfr) || `${n} shown${_mapStep > 0 ? ' at ' + _mapZ(t) : ''} · ${updated(_mapTfr)}`}`
                    + (_mapTfr.partial ? `<div class="ml-warn">${escHtml(String(_mapTfr.partial))} not fully loaded yet</div>` : '')
                    + (_tfrNoArea() ? `<div class="ml-warn">${_tfrNoArea()} more have no map area (nationwide or border notices) and are not drawn: see tfr.faa.gov</div>` : '')
                    + `</div><div class="ml-note">Solid = active, dashed = starts later. Tap an area for details.</div><div class="ml-note">${MAP_TFR_NOTE}</div>`;
            }
            html += sw('pireps', 'PIREPs (US)');
            if (mapLayerOn('pireps')) {
                const i = (c, l) => `<i class="ml-sw" style="border-color:${c};background:${c}"></i>${l}`;
                html += `<div class="ml-note">${state(_mapPirep) || (_mapStep > 0 ? 'Shown at NOW only (they are observations).' : `${_mapPirep.items.length} recent reports · ${updated(_mapPirep)}`)}</div>`
                    + `<div class="ml-legend">${i('#8e8e93', 'None / other')} ${i('#ffd60a', 'Light')} ${i('#ff9f0a', 'Moderate')} ${i('#ff453a', 'Severe / urgent')}</div>`
                    + `<div class="ml-note">∧ turbulence · ✳ icing · ● sky or weather. Number = altitude in hundreds of feet.</div>`;
            }
            return html;
        }
        // ── TFRs ──
        const _tfrWin = (it, a) => ({ from: a.from != null ? a.from : it.from, to: a.to != null ? a.to : it.to });
        /** Areas not over at time t: { it, a, later }. */
        function _mapTfrAreasAt(t) {
            const out = [];
            for (const it of _mapTfr.items || []) for (const a of it.areas || []) {
                const w = _tfrWin(it, a);
                if (w.to != null && w.to < t) continue;
                out.push({ it, a, later: w.from != null && w.from > t });
            }
            return out;
        }
        function _mapTfrContains(a, lat, lon) {
            if (a.c) return _gcDistNm({ lat: a.c[0], lon: a.c[1] }, { lat, lon }) <= a.r_nm;
            return !!a.poly && [lon, lon + 360, lon - 360].some(x => _mapInRing(lat, x, a.poly));
        }
        function _mapTfrHits(lat, lon) {
            const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now();
            return _mapTfrAreasAt(t).filter(x => _mapTfrContains(x.a, lat, lon)).sort((x, y) => x.later - y.later);
        }
        function _mapTfrDraw() {
            if (!_mapTfrLayer) return;
            _mapTfrLayer.clearLayers();
            if (!mapLayerOn('tfrs') || !_mapTfr.items) return;
            const t = _mapStep > 0 ? mapStepMs(_mapStep) : Date.now();
            for (const { it, a, later } of _mapTfrAreasAt(t)) {
                if (!a.c && !(a.poly && a.poly.length >= 3)) continue;
                const off = _mapWrapOff(a.c ? a.c[1] : a.poly[0][1]) || 0;
                const style = { pane: 'mapTfr', color: MAP_TFR_COLOR, weight: 2, dashArray: later ? '6 5' : null, fillColor: MAP_TFR_COLOR, fillOpacity: later ? 0.04 : 0.14 };
                const shape = a.c ? L.circle([a.c[0], a.c[1] + off], Object.assign({ radius: a.r_nm * 1852 }, style))
                    : L.polygon(off ? _mapShiftLL(a.poly, off) : a.poly, style);
                shape.on('click', e => { _mapLayersSafe(() => _mapTfrOpen(e.latlng, { it, a, later })); });
                shape._mapTfr = it.id;
                _mapTfrLayer.addLayer(shape);
            }
        }
        function _tfrAlt(l) {
            if (!l) return '';
            if (l.u === 'FL') return l.v >= 999 ? 'unlimited' : 'FL' + String(Math.round(l.v)).padStart(3, '0');
            return l.v === 0 ? 'SFC' : `${Number(l.v).toLocaleString('en-US')} ft ${l.ref === 'HEI' ? 'AGL' : 'MSL'}`;
        }
        function _tfrAlts(lo, hi) { return lo || hi ? `${_tfrAlt(lo) || '?'} – ${_tfrAlt(hi) || '?'}` : 'altitudes: see the FAA page'; }
        // Date and time in the display zone (efb_time_zone)
        function _tfrTimes(from, to) {
            return `${from != null ? fmtDMHM(from) : 'in effect'} – ${to != null ? fmtDMHM(to) : 'until further notice'}`;
        }
        // Like _mapHazStatus, but TFRs can run for months: days from 2 days up
        function _tfrStatus(from, to) {
            const now = Date.now(), dur = ms => ms >= 48 * 3600e3 ? `${Math.round(ms / 86400e3)} days` : _mapDur(ms);
            if (from != null && now < from) return `starts in ${dur(from - now)}`;
            if (to != null && now > to) return 'ended';
            return to != null ? `in force · ends in ${dur(to - now)}` : 'in force';
        }
        // Detail page on the FAA site: /tfr3/?page=detail_6_2547
        function _tfrUrl(id) { return /^\d\/\d{3,5}$/.test(id) ? 'https://tfr.faa.gov/tfr3/?page=detail_' + id.replace('/', '_') : 'https://tfr.faa.gov/tfr3/'; }
        const _tfrType = t => t === 'VIP' ? 'VIP' : String(t || '').charAt(0) + String(t || '').slice(1).toLowerCase();
        function _mapTfrTitle(it, a) {
            return `<i class="mh-sw" style="border-color:${MAP_TFR_COLOR};background:${MAP_TFR_COLOR}33"></i>TFR · ${escHtml([it.name, it.state].filter(Boolean).join(', '))}`
                + (a && a.name && (it.areas || []).length > 1 ? ` <span class="mh-k">${escHtml(a.name)}</span>` : '');
        }
        function _mapTfrCard(it, a) {
            const row = (k, v) => v ? `<div class="mh-r"><span class="mh-rk">${k}</span><span class="mh-rv">${v}</span></div>` : '';
            const w = _tfrWin(it, a || {});
            return `<div class="mh-card"><div class="mh-t">${_mapTfrTitle(it, a)}</div>`
                + row('Type', escHtml(_tfrType(it.type)))
                + row('NOTAM', `FDC ${escHtml(it.id)}${it.fac ? ` <span class="mh-dim">${escHtml(it.fac)}</span>` : ''}`)
                + row('Time', `${escHtml(_tfrTimes(w.from, w.to))}<div class="mh-dim">${escHtml(_tfrStatus(w.from, w.to))}</div>`
                    + ((a && a.sched) || (!a && it.sched) ? '<div class="mh-warn">Times vary — see the FAA page</div>' : ''))
                + row('Altitude', escHtml(_tfrAlts(a ? a.lo : it.lo, a ? a.hi : it.hi)))
                + row('Listed as', escHtml(it.desc))
                + `<a class="mh-link" href="${_tfrUrl(it.id)}" target="_blank" rel="noopener">FAA page for ${escHtml(it.id)} ↗</a></div>`;
        }
        /** Every TFR at the tapped point, then any SIGMET / AIRMET areas there. */
        function _mapTfrPopupAt(lat, lon, tapped) {
            let hits = _mapTfrHits(lat, lon);
            if (tapped && !hits.some(h => h.a === tapped.a)) hits.unshift(tapped);
            if (!hits.length) return '';
            const more = Math.max(0, hits.length - 8);
            hits = hits.slice(0, 8);
            const body = hits.length === 1 ? _mapTfrCard(hits[0].it, hits[0].a)
                : `<div class="mh-head">${hits.length + more} TFR areas here · tap one for details</div>`
                    + hits.map((h, i) => `<details class="mh-item"${i === 0 ? ' open' : ''}><summary>${_mapTfrTitle(h.it, h.a)}<div class="mh-sub">${escHtml(_tfrAlts(h.a.lo, h.a.hi))}</div></summary>${_mapTfrCard(h.it, h.a)}</details>`).join('')
                    + (more ? `<div class="mh-dim">${more} more — zoom in to separate them</div>` : '');
            return `<div class="map-haz-pop map-tfr-pop">${body}<div class="mh-src">${MAP_TFR_NOTE}</div></div>`
                + (mapLayerOn('hazards') ? _mapHazPopupAt(lat, lon) : '');
        }
        function _mapTfrOpen(latlng, tapped) {
            if (!_multiMapInstance || typeof _routeMode !== 'undefined' && _routeMode) return;
            const html = _mapTfrPopupAt(latlng.lat, latlng.lng, tapped);
            if (!html) return;
            L.popup({ maxWidth: 320, minWidth: 240, maxHeight: Math.max(220, Math.round(innerHeight * 0.55)), className: 'map-haz-popup', autoPanPadding: [12, 60] })
                .setLatLng(latlng).setContent(html).openOn(_multiMapInstance);
        }
        // ── PIREPs ──
        const MAP_PIREP_COLOR = ['#8e8e93', '#ffd60a', '#ff9f0a', '#ff453a'];
        const MAP_PIREP_INT = { NEG: 'None', SMTH: 'Smooth', TRC: 'Trace', 'TRC-LGT': 'Trace to light', LGT: 'Light', 'LGT-MOD': 'Light to moderate', MOD: 'Moderate', 'MOD-SEV': 'Moderate to severe', SEV: 'Severe', HVY: 'Heavy', EXTRM: 'Extreme' };
        const MAP_PIREP_TYPE = { CHOP: 'chop', CAT: 'clear-air turbulence', LLWS: 'low-level wind shear', MWAVE: 'mountain wave', RIME: 'rime', CLEAR: 'clear', MIXED: 'mixed' };
        // 0 none / smooth, 1 trace or light, 2 moderate, 3 severe or extreme
        function _pirepRank(i) {
            const s = String(i || '').toUpperCase();
            return /SEV|EXTRM|XTRM|HVY/.test(s) ? 3 : /MOD/.test(s) ? 2 : /LGT|TRC/.test(s) ? 1 : 0;
        }
        const _pirepWorst = list => list && list.length ? Math.max(...list.map(x => _pirepRank(x.i))) : -1;
        function _pirepLook(p) {
            const tb = _pirepWorst(p.tb), ic = _pirepWorst(p.ic), rank = Math.max(0, tb, ic);
            return { kind: tb < 0 && ic < 0 ? 'wx' : tb >= ic ? 'tb' : 'ic', rank, color: p.u ? MAP_PIREP_COLOR[3] : MAP_PIREP_COLOR[rank] };
        }
        function _pirepIconHtml(p) {
            const l = _pirepLook(p);
            const d = { tb: 'M3 13 L9 5 L15 13', ic: 'M9 3 V15 M3.8 6 L14.2 12 M3.8 12 L14.2 6', wx: 'M9 6 a3 3 0 1 0 0.01 0 Z' }[l.kind];
            const path = (c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
            return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">${p.u ? `<circle cx="9" cy="9" r="8" fill="none" stroke="${l.color}" stroke-width="1.5"/>` : ''}${path('rgba(0,0,0,0.8)', 4.5)}${path(l.color, 2.2)}</svg>`
                + (p.alt != null ? `<span>${String(Math.round(p.alt / 100)).padStart(3, '0')}</span>` : '');
        }
        function _mapPirepDraw() {
            if (!_mapPirepLayer) return;
            _mapPirepLayer.clearLayers();
            if (!mapLayerOn('pireps') || !_mapPirep.items || _mapStep > 0) return;
            // Oldest first, urgent last, so the newest and the urgent ones are on top
            const list = [..._mapPirep.items].sort((a, b) => (!!a.u - !!b.u) || a.t - b.t);
            for (const p of list) {
                const icon = L.divIcon({ className: 'pirep-pin' + (p.u ? ' pirep-urgent' : ''), html: _pirepIconHtml(p), iconSize: [26, 26], iconAnchor: [13, 13] });
                const mk = L.marker([p.la, _mapWrapLon(p.lo)], { icon, pane: 'mapPirep', title: (p.u ? 'Urgent ' : '') + 'PIREP', keyboard: true });
                mk.on('click', () => _mapLayersSafe(() => _mapPirepOpen(p)));
                mk._mapPirep = p;
                _mapPirepLayer.addLayer(mk);
            }
        }
        const _pirepFt = v => Number(v).toLocaleString('en-US');
        function _pirepAlt(v) { return v == null ? '' : v >= 18000 ? 'FL' + String(Math.round(v / 100)).padStart(3, '0') : _pirepFt(v) + ' ft MSL'; }
        /** "Moderate clear-air turbulence · occasional · 8,000–12,000 ft" (not escaped). */
        function _pirepLayerText(x) {
            const word = [MAP_PIREP_INT[x.i] || x.i, MAP_PIREP_TYPE[x.ty] || x.ty].filter(Boolean).join(' ');
            const lv = x.b != null && x.tp != null ? `${_pirepFt(x.b)}–${_pirepFt(x.tp)} ft` : x.b != null ? `from ${_pirepFt(x.b)} ft` : x.tp != null ? `up to ${_pirepFt(x.tp)} ft` : '';
            const f = { OCNL: 'occasional', CONT: 'continuous', INT: 'intermittent', ISOL: 'isolated' }[x.f] || x.f;
            return [word, f, lv].filter(Boolean).join(' · ');
        }
        function _pirepAge(t) {
            const m = Math.max(0, Math.round((Date.now() - t) / 60000));
            return m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
        }
        function _mapPirepCard(p) {
            const row = (k, v) => v ? `<div class="mh-r"><span class="mh-rk">${k}</span><span class="mh-rv">${v}</span></div>` : '';
            const layers = l => (l || []).map(x => escHtml(_pirepLayerText(x))).join('<br>');
            const sky = (p.sky || []).map(x => escHtml([x.c, x.b != null ? `base ${_pirepFt(x.b)} ft` : '', x.tp != null ? `top ${_pirepFt(x.tp)} ft` : ''].filter(Boolean).join(' '))).join('<br>');
            const wind = p.wd != null && p.ws != null ? `${String(p.wd).padStart(3, '0')}° at ${p.ws} kt` : '';
            return `<div class="map-haz-pop map-pirep-pop"><div class="mh-card"><div class="mh-t">${p.u ? '<span class="mh-urgent">URGENT</span> ' : ''}PIREP${p.ac ? ' · ' + escHtml(p.ac) : ''}</div>`
                + row('Reported', `${escHtml(_pirepAge(p.t))} <span class="mh-dim">${escHtml(_mapZ(p.t))}</span>`)
                + row('Altitude', escHtml(_pirepAlt(p.alt) || 'not given'))
                + row('Aircraft', escHtml(p.ac || ''))
                + row('Turbulence', layers(p.tb))
                + row('Icing', layers(p.ic))
                + row('Sky', sky)
                + row('Visibility', p.vis != null ? escHtml(p.vis + ' SM') : '')
                + row('Weather', escHtml(p.wx || ''))
                + row('Temp', p.tc != null ? escHtml(p.tc + ' °C') : '')
                + row('Wind', escHtml(wind))
                + (p.mpa ? '<div class="mh-warn">Position approximate</div>' : '')
                + (p.raw ? `<pre class="mh-raw">${escHtml(p.raw)}</pre>` : '')
                + `</div><div class="mh-src">${MAP_PIREP_NOTE}</div></div>`;
        }
        function _mapPirepOpen(p) {
            if (!_multiMapInstance) return;
            L.popup({ maxWidth: 300, minWidth: 230, maxHeight: Math.max(220, Math.round(innerHeight * 0.55)), className: 'map-haz-popup', autoPanPadding: [12, 60] })
                .setLatLng([p.la, _mapWrapLon(p.lo)]).setContent(_mapPirepCard(p)).openOn(_multiMapInstance);
        }
        // ── Stations ──
        function _mapTilesInView() {
            const m = _multiMapInstance, b = m.getBounds().pad(0.05), T = MAP_AREA_TILE;
            const s = Math.max(-88, Math.floor(b.getSouth() / T) * T), n = Math.min(84, Math.floor(b.getNorth() / T) * T);
            // Longitudes may run past ±180 (the map wraps): tile ids use −180…176, one per tile
            const w = Math.floor(b.getWest() / T) * T, e = Math.min(Math.floor(b.getEast() / T) * T, w + 360 - T);
            const c = m.getCenter(), seen = new Map(), norm = l => ((l + 180) % 360 + 360) % 360 - 180;
            for (let la = s; la <= n; la += T) for (let lo = w; lo <= e; lo += T) {
                const id = `${la}_${norm(lo)}`, d = Math.hypot(la + T / 2 - c.lat, lo + T / 2 - c.lng);
                if (!seen.has(id) || seen.get(id) > d) seen.set(id, d);
            }
            return [...seen.entries()].sort((x, y) => x[1] - y[1]).map(x => x[0]);
        }
        function _mapStnUpdate() {
            if (!_mapStnLayer) return;
            const m = _multiMapInstance;
            const done = msg => { _mapStnStatus = msg; _mapStnLayer.clearLayers(); };
            if (!mapLayerOn('stations')) return done('');
            if (_mapStep > 0) return done('Shown at NOW only (they are current METARs).');
            if (m.getZoom() < MAP_AREA_MIN_ZOOM) return done('Zoom in to see every station nearby.');
            const tiles = _mapTilesInView();
            if (tiles.length > MAP_AREA_MAX_TILES) return done('Zoom in a little to see every station.');
            const need = tiles.filter(t => !_mapTiles[t] || Date.now() - _mapTiles[t].at > MAP_LAYER_TTL);
            if (need.length && !_mapTileLoading) _mapStnLoad(need);
            _mapStnDraw(tiles);
        }
        async function _mapStnLoad(tiles) {
            _mapTileLoading = true;
            try {
                const code = typeof _getAccessCode === 'function' ? _getAccessCode() : localStorage.getItem('efb_access_code');
                const r = await fetch('/api/weather?type=metar_area&station=' + tiles.join(','), { headers: code ? { 'x-access-code': code } : {}, cache: 'no-store' });
                const d = r.ok ? await r.json() : null;
                if (d && d.tiles) {
                    for (const t in d.tiles) if (Array.isArray(d.tiles[t])) _mapTiles[t] = { at: Date.now(), list: d.tiles[t] };
                    if (Array.isArray(d.pending) && d.pending.length) { clearTimeout(_mapStnRetry); _mapStnRetry = setTimeout(() => _mapLayersSafe(_mapStnUpdate), 60e3); }
                } else { clearTimeout(_mapStnRetry); _mapStnRetry = setTimeout(() => _mapLayersSafe(_mapStnUpdate), 60e3); }
            } catch (e) { clearTimeout(_mapStnRetry); _mapStnRetry = setTimeout(() => _mapLayersSafe(_mapStnUpdate), 60e3); }
            _mapTileLoading = false;
            if (getDashView() === 'map') _mapLayersSafe(() => { _mapStnDraw(_mapTilesInView()); _mapLayersPanelFill(); _mapWindSoon(MAP_WIND_AGAIN, 0); });
        }
        function _mapStnPopup(x) {
            const [id, , , cat, ts, raw, name] = x;
            const age = ts ? Math.max(0, Math.round((Date.now() / 1000 - ts) / 60)) : null;
            const ageTxt = age == null ? '' : age < 60 ? `${age} min ago` : `${Math.floor(age / 60)} h ${age % 60} min ago`;
            const known = typeof getAirportCoords === 'function' && /^[A-Z0-9]{4}$/.test(id);
            return `<div class="map-stn-pop"><div class="ms-t"><b>${escHtml(id)}</b> <span class="ms-cat" style="background:${_mapCatColor(cat)}">${escHtml(cat || 'N/A')}</span> <span class="ms-age">${ageTxt}</span></div>`
                + (name ? `<div class="ms-n">${escHtml(name)}</div>` : '') + (raw ? `<pre class="ms-raw">${escHtml(raw)}</pre>` : '')
                + (known ? `<div class="ms-act"><button type="button" onclick="mapStnAdd('${escHtml(id)}')">+ Dashboard</button><button type="button" onclick="mapStnOpen('${escHtml(id)}')">Open</button></div>` : '') + '</div>';
        }
        function _mapStnDraw(tiles) {
            if (!_mapStnLayer) return;
            _mapStnLayer.clearLayers();
            if (!mapLayerOn('stations') || _mapStep > 0 || _multiMapInstance.getZoom() < MAP_AREA_MIN_ZOOM) return;
            const mine = new Set(multiAirports), z = _multiMapInstance.getZoom();
            let n = 0, waiting = 0;
            for (const t of tiles) {
                const e = _mapTiles[t]; if (!e) { waiting++; continue; }
                for (const x of e.list) {
                    if (mine.has(x[0])) continue;   // dashboard airports already have a pin
                    const mk = L.circleMarker([x[1], _mapWrapLon(x[2])], { renderer: _mapStnRenderer, radius: z >= 9 ? 6 : 5, weight: 1, color: 'rgba(0,0,0,0.75)', fillColor: _mapCatColor(x[3]), fillOpacity: 0.92 });
                    mk.bindPopup(() => _mapStnPopup(x), { maxWidth: 280, className: 'map-stn-popup' });
                    mk._mapStn = x[0];
                    _mapStnLayer.addLayer(mk); n++;
                }
            }
            _mapStnStatus = waiting ? `Loading… ${n} stations so far` : `${n} stations in view · METAR flight category`;
        }
        function mapStnOpen(icao) {
            document.getElementById('icao').value = icao;
            loadData();
            setTab('weather');
        }
        function mapStnAdd(icao) {
            const inp = document.getElementById('multiAddInput');
            if (!inp) return;
            inp.value = icao;
            addMultiAirport();
            if (_multiMapInstance) _multiMapInstance.closePopup();
        }

        // ── Slider controls ───────────────────────────────────────────────
        // ── Forecast overlay (top of the map, opened by the ⏱ Forecast button) ──
        function _mapForecastStored() {
            try { return localStorage.getItem('efb_map_forecast_open') === '1'; } catch (e) { return false; }
        }
        let _mapForecastOpen = false;
        function mapForecastSetOpen(open, opts) {
            open = !!open;
            if (open && _routeMode) routeExit();
            _mapForecastOpen = open;
            if (!(opts && opts.noStore)) { try { localStorage.setItem('efb_map_forecast_open', open ? '1' : '0'); } catch (e) {} }
            if (!open) { mapStopPlay(); if (_mapStep > 0) mapSetStep(0); }
            _mapShowBar();
            _mapUpdateBar();
        }
        function _mapShowBar() {
            const bar = document.getElementById('mapTimeBar');
            const mapOn = getDashView() === 'map';
            if (bar) bar.style.display = (mapOn && _mapForecastOpen) ? '' : 'none';
        }
        function _mapUpdateBar() {
            const fb = document.getElementById('mapForecastBtn');
            if (fb) {
                fb.classList.toggle('active-unit', _mapForecastOpen);
                fb.setAttribute('aria-expanded', _mapForecastOpen ? 'true' : 'false');
                fb.textContent = (!_mapForecastOpen && _mapStep > 0) ? '⏱ ' + _mapZ(mapStepMs(_mapStep)) : '⏱ Forecast';
            }
            const rng = document.getElementById('mapTimeRange');
            const lbl = document.getElementById('mapTimeLabel');
            const play = document.getElementById('mapPlayBtn');
            if (rng) { rng.value = String(_mapStep); rng.disabled = _routeMode; }
            if (lbl) lbl.textContent = _routeMode ? 'Route mode: each stop at its ETA' : mapStepLabel(_mapStep);
            if (play) {
                const want = _mapPlayTimer ? 'pause' : 'play';
                if (play.dataset.ico !== want) {   // same SVG set as ◀ ▶ so the three buttons match
                    play.innerHTML = want === 'pause' ? '<svg class="tb-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="0.6"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="0.6"/></svg>' : '<svg class="tb-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.5v11L13 8z"/></svg>';
                    play.dataset.ico = want;
                    play.setAttribute('aria-label', want === 'pause' ? 'Pause forecast' : 'Play forecast');
                }
                play.disabled = _routeMode;
            }
            ['mapStepPrev', 'mapStepNext'].forEach(id => { const b = document.getElementById(id); if (b) b.disabled = _routeMode; });
            const rb = document.getElementById('mapRouteBtn');
            if (rb) rb.classList.toggle('active-unit', _routeMode);
        }
        function mapSetStep(n) {
            n = Math.max(0, Math.min(MAP_STEPS, Math.round(Number(n)) || 0));
            if (n === 0) _mapBaseMs = null;
            // Count from the current half-hour so stops land on :00 / :30 (TAF changes are on the hour)
            else if (_mapBaseMs == null || Date.now() - _mapBaseMs > MAP_STEP_MS) _mapBaseMs = Math.floor(Date.now() / MAP_STEP_MS) * MAP_STEP_MS;
            _mapStep = n;
            _mapUpdateBar();
            _applyMapTime();
            if (n > 0) _mapEnsureData().then(() => { if (_mapStep > 0 || _routeMode) _applyMapTime(); });
        }
        function mapStopPlay() {
            if (_mapPlayTimer) { clearInterval(_mapPlayTimer); _mapPlayTimer = null; }
            _mapUpdateBar();
        }
        function mapTogglePlay() {
            if (_routeMode) return;
            if (_mapPlayTimer) { mapStopPlay(); return; }
            if (_mapStep >= MAP_STEPS) mapSetStep(0);
            _mapPlayTimer = setInterval(() => {
                if (_mapStep >= MAP_STEPS) { mapStopPlay(); return; }
                mapSetStep(_mapStep + 1);
                if (_mapStep >= MAP_STEPS) mapStopPlay();
            }, 700);
            _mapUpdateBar();
            mapSetStep(_mapStep + 1);      // first step immediately
        }
        function _mapBarInit() {
            if (_mapBarReady) return;
            const on = (id, ev, fn) => { const e = document.getElementById(id); if (e) e.addEventListener(ev, fn); };
            on('mapTimeRange', 'input', e => { const v = e.target.value; mapStopPlay(); mapSetStep(v); });
            on('mapStepPrev', 'click', () => { mapStopPlay(); mapSetStep(_mapStep - 1); });
            on('mapStepNext', 'click', () => { mapStopPlay(); mapSetStep(_mapStep + 1); });
            on('mapPlayBtn', 'click', mapTogglePlay);
            on('mapRouteBtn', 'click', () => { _routeMode ? routeExit() : routeEnter(); });
            on('mapForecastBtn', 'click', () => mapForecastSetOpen(!_mapForecastOpen));
            on('mapLegendBtn', 'click', () => {
                const lg = document.getElementById('mapLegend'), b = document.getElementById('mapLegendBtn');
                if (!lg || !b) return;
                const show = lg.style.display === 'none';
                lg.style.display = show ? '' : 'none';
                b.textContent = show ? 'Legend ▴' : 'Legend ▾';
                b.setAttribute('aria-expanded', show ? 'true' : 'false');
            });
            const panel = document.getElementById('routePanel');
            if (panel) {
                panel.addEventListener('click', _routePanelClick);
                panel.addEventListener('change', _routePanelChange);
            }
            _mapBarReady = true;
            _mapUpdateBar();
        }
        // ── Full-screen dashboard map (phones especially: no scrolling to see the whole map) ──
        // The toolbar row becomes a fixed bar at the top and the map fills the rest of the
        // screen. The dashboard tab's `contain`/`transform` would trap position:fixed, so
        // the host gets .map-fs-host while full screen is on.
        // 📷 Webcams ↗ (dashboard map bar): FAA Weather Cams centred on what the dashboard map shows,
        // or on the loaded airport; falls back to the whole US map.
        function dashCamsHref(a) {
            const base = 'https://weathercams.faa.gov/map/';
            let box = null;
            try {
                const m = (typeof _multiMapInstance !== 'undefined') ? _multiMapInstance : null;
                const el = document.getElementById('multiMap');
                if (m && el && el.style.display === 'block') {
                    const b = m.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
                    if (ne.lat - sw.lat < 30 && ne.lng - sw.lng < 60) box = [sw.lng, sw.lat, ne.lng, ne.lat];   // a whole-world view is useless here
                }
                if (!box && typeof stationData !== 'undefined' && stationData && stationData.latitude != null) {
                    const la = +stationData.latitude, lo = +stationData.longitude;
                    box = [lo - 0.6, la - 0.3, lo + 0.6, la + 0.3];
                }
            } catch (e) { box = null; }
            const url = box && box.every(isFinite) ? base + box.map(v => v.toFixed(5)).join(',') : base;
            if (a) a.href = url;
            return url;
        }

        let _mapFs = false;
        function mapFsOpen() { return _mapFs; }
        // While the map window is open its bar, map and route panel live directly under <body>,
        // so no ancestor (the scrolling #content-scroll, the tab's contain/transform, the glass
        // header's blur layers on the iOS home-screen app) can clip or cover them.
        let _mapFsSlots = null;
        function _mapFsMove(on) {
            if (on && !_mapFsSlots) {
                _mapFsSlots = ['mapCtlRow', 'multiMap', 'routePanel'].map(id => {
                    const el = document.getElementById(id); if (!el) return null;
                    const ph = document.createComment('map-fs ' + id); el.before(ph); document.body.appendChild(el);
                    return [ph, el];
                });
            } else if (!on && _mapFsSlots) {
                _mapFsSlots.forEach(s => { if (s && s[0].parentNode) s[0].replaceWith(s[1]); });
                _mapFsSlots = null;
            }
        }
        function _mapFsLayout() {
            const bar = document.getElementById('mapCtlRow'), map = document.getElementById('multiMap');
            if (!_mapFs || !bar || !map) return;
            // Layout position, not getBoundingClientRect: the bar slides in with a transform, and measuring
            // mid-slide left a gap under it on slow phones. A fixed element's offsetTop ignores transforms.
            const bottom = getComputedStyle(bar).position === 'fixed' ? bar.offsetTop + bar.offsetHeight : bar.getBoundingClientRect().bottom;
            map.style.top = Math.floor(bottom) + 'px';
            if (_multiMapInstance) _multiMapInstance.invalidateSize();
        }
        function mapFullscreen(on) {
            on = (on === undefined) ? !_mapFs : !!on;
            _mapFsClosing = null;
            if (on === _mapFs) return;
            const bar = document.getElementById('mapCtlRow'), map = document.getElementById('multiMap');
            const host = document.getElementById('tab-dashboard');
            if (!bar || !map) return;
            _mapFs = on;
            _mapFsMove(on);
            host?.classList.toggle('map-fs-host', on);
            document.body.classList.toggle('map-fs-on', on);
            bar.classList.toggle('map-fs-bar', on);
            map.classList.toggle('map-fs', on);
            if (!on) map.style.top = '';
            // The map window closes back to the list or the cards
            if (!on && map.style.display === 'block' && typeof setDashView === 'function') setDashView(dashLayout());
            requestAnimationFrame(() => { _mapFsLayout(); if (on) _mapFsAnim(true).then(_mapFsLayout); setTimeout(_mapFsLayout, 120); });
        }
        // Open/close motion: the window rises and fades in (bar drops in from the top); closing reverses it.
        // Transform/opacity only (GPU), skipped when the user asks for reduced motion.
        const MAP_FS_IN_MS = 300, MAP_FS_OUT_MS = 190;
        let _mapFsClosing = null;
        function _mapFsMotionOK() { return typeof Element !== 'undefined' && Element.prototype.animate && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
        function _mapFsAnim(open) {
            if (!_mapFsMotionOK()) return Promise.resolve();
            const bar = document.getElementById('mapCtlRow'), map = document.getElementById('multiMap');
            const ease = open ? 'cubic-bezier(.16,1,.3,1)' : 'cubic-bezier(.4,0,1,1)';
            const mapK = [{ opacity: 0, transform: 'translateY(36px) scale(0.985)' }, { opacity: 1, transform: 'none' }];
            const barK = [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }];
            const opt = { duration: open ? MAP_FS_IN_MS : MAP_FS_OUT_MS, easing: ease, fill: open ? 'none' : 'forwards', direction: open ? 'normal' : 'reverse' };
            const a = [map && map.animate(mapK, opt), bar && bar.animate(barK, { ...opt, duration: Math.round(opt.duration * 0.8) })].filter(Boolean);
            return Promise.all(a.map(x => x.finished.catch(() => {}))).then(() => a);
        }
        // ✕ Close / Escape: play the close motion, then close.
        function mapFsClose() {
            if (!_mapFs || _mapFsClosing) return;
            if (!_mapFsMotionOK()) { mapFullscreen(false); return; }
            const p = _mapFsClosing = _mapFsAnim(false).then(anims => {
                if (_mapFsClosing === p) { _mapFsClosing = null; mapFullscreen(false); }
                (anims || []).forEach(x => { try { x.cancel(); } catch (e) {} });   // drop the held end frame (also if the close was cancelled)
            });
        }
        window.addEventListener('resize', () => { if (_mapFs) _mapFsLayout(); });   // the window stays open on any width (5.63.0)
        document.addEventListener('keydown', e => { if (_mapFs && e.key === 'Escape') mapFsClose(); });

        // Called by setDashView: show the bar with the map, tidy up when leaving it.
        function mapBarToggle(show) {
            if (show) {
                _mapBarInit();
                _mapForecastOpen = _mapForecastStored() && !_routeMode;
            } else {
                mapFullscreen(false);
                mapStopPlay(); if (_routeMode) routeExit();
                _mapForecastOpen = false;
            }
            _mapShowBar();
            _mapUpdateBar();
        }

        // ══ Route briefing ════════════════════════════════════════════════
        let _routeMode  = false;
        let _routeLayer = null;
        let _route = { stops: [], depart: '', total: 0, legs: [], userTotal: false };
        let _routeCollapsed = false;   // route sheet folded to a slim bar so the map can be browsed
        const ROUTE_MAX_STOPS = 5, ROUTE_CRUISE_KT = 100, ROUTE_KEY = 'efb_route_last';

        function _gcDistNm(a, b) {
            const r = Math.PI / 180, R = 3440.065;
            const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
            const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
        }
        // n+1 points along the great circle a → b (longitudes unwrapped so the line never jumps).
        function _gcPoints(a, b, n) {
            const r = Math.PI / 180;
            const p1 = a.lat * r, l1 = a.lon * r, p2 = b.lat * r, l2 = b.lon * r;
            const d = Math.acos(Math.max(-1, Math.min(1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(l2 - l1))));
            if (d < 1e-9) return [[a.lat, a.lon], [b.lat, b.lon]];
            const pts = [];
            let prev = a.lon;
            for (let i = 0; i <= n; i++) {
                const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
                const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
                const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
                const z = A * Math.sin(p1) + B * Math.sin(p2);
                let lon = Math.atan2(y, x) / r;
                while (lon - prev > 180) lon -= 360;
                while (lon - prev < -180) lon += 360;
                prev = lon;
                pts.push([Math.atan2(z, Math.hypot(x, y)) / r, lon]);
            }
            return pts;
        }

        function routeLegDistances(icaos) {
            const out = [];
            for (let i = 0; i + 1 < icaos.length; i++) {
                const a = getAirportCoords(icaos[i]), b = getAirportCoords(icaos[i + 1]);
                out.push(a && b ? _gcDistNm(a, b) : 0);
            }
            return out;
        }
        // Total minutes split over the legs by distance; cumulative rounding keeps every ETA within 30 s of exact.
        function routeSplitLegs(icaos, totalMin) {
            const d = routeLegDistances(icaos);
            if (!d.length) return [];
            const sum = d.reduce((x, y) => x + y, 0);
            const legs = [];
            let cum = 0, prevR = 0;
            d.forEach((x, i) => {
                cum += sum > 0 ? x / sum : 1 / d.length;
                const r = i === d.length - 1 ? Math.round(totalMin) : Math.round(cum * totalMin);
                legs.push(r - prevR); prevR = r;
            });
            return legs;
        }
        function routeDefaultTotal(icaos) {
            const nm = routeLegDistances(icaos).reduce((x, y) => x + y, 0);
            return Math.max(5, Math.round(nm / ROUTE_CRUISE_KT * 60 / 5) * 5);
        }
        function _parseHM(s) {
            const m = /^\s*([01]?\d|2[0-3]):?([0-5]\d)\s*[ZL]?\s*$/i.exec(String(s || ''));
            return m ? +m[1] * 60 + +m[2] : null;
        }
        function _parseDur(s) {
            const m = /^\s*(\d{1,2}):([0-5]\d)\s*$/.exec(String(s || ''));
            return m ? +m[1] * 60 + +m[2] : null;
        }
        function _routeNextHalfHour() {
            const p = tzParts(Math.ceil((Date.now() + 1) / MAP_STEP_MS) * MAP_STEP_MS);   // in the zone in effect
            return String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0');
        }
        function routeDepartMs() {
            const mins = _parseHM(_route.depart);
            if (mins == null) return Date.now();
            // Typed in the zone in effect: its next occurrence at or after 3 h ago
            return tzMsFromMinutes(mins, Date.now() - 3 * 3600000);
        }
        // ETA (ms) of every stop: departure + cumulative leg times.
        function routeEtaList() {
            const out = [], dep = routeDepartMs();
            let acc = 0;
            _route.stops.forEach((s, i) => { if (i > 0) acc += (_route.legs[i - 1] || 0); out.push(dep + acc * 60000); });
            return out;
        }

        function _routeRecompute(keepLegs) {
            const n = _route.stops.length;
            if (n < 2) { _route.legs = []; _route.total = 0; return; }
            if (!_route.userTotal || !_route.total) { _route.total = routeDefaultTotal(_route.stops); _route.userTotal = false; }
            if (!keepLegs || _route.legs.length !== n - 1) _route.legs = routeSplitLegs(_route.stops, _route.total);
        }
        function _routeSave() {
            try { localStorage.setItem(ROUTE_KEY, JSON.stringify(_route)); } catch (e) {}
        }
        function _routeChanged(opts) {
            opts = opts || {};
            _routeSave();
            if (_routeMode) {
                _routeDraw(!!opts.fit);
                _routeRenderPanel();
                _applyMapTime();
                _mapEnsureData().then(() => { if (_routeMode) { _applyMapTime(); _routeRenderSummary(); } });
            }
        }

        // Programmatic setters (also used by the panel)
        function routeSetStops(icaos) {
            _route.stops = (icaos || []).map(s => String(s).toUpperCase()).slice(0, ROUTE_MAX_STOPS);
            _routeRecompute(false);
            _routeChanged({ fit: true });
        }
        function routeAddStop(icao) {
            icao = String(icao || '').toUpperCase();
            if (!icao || _route.stops.length >= ROUTE_MAX_STOPS) {
                if (icao && typeof showToast === 'function') showToast(`Route is limited to ${ROUTE_MAX_STOPS} stops`);
                return;
            }
            if (_route.stops[_route.stops.length - 1] === icao) return;
            if (!getAirportCoords(icao)) return;
            _route.stops.push(icao);
            _routeRecompute(false);
            _routeChanged({ fit: true });
        }
        function routeRemoveStop(i) {
            _route.stops.splice(i, 1);
            _routeRecompute(false);
            _routeChanged({ fit: true });
        }
        function routeMoveStop(i, dir) {
            const j = i + dir;
            if (j < 0 || j >= _route.stops.length) return;
            const s = _route.stops;
            [s[i], s[j]] = [s[j], s[i]];
            _routeRecompute(false);
            _routeChanged({ fit: true });
        }
        function routeSetDeparture(hm) {
            let m = _parseHM(hm);
            if (m == null) { _routeRenderPanel(); return; }
            // An explicit trailing Z means UTC even when the setting is not: convert it to the zone in effect
            if (/z\s*$/i.test(String(hm)) && tzEffective().mode !== 'utc') {
                const q = tzParts(Math.floor(Date.now() / 86400000) * 86400000 + m * 60000);
                m = q.h * 60 + q.mi;
            }
            _route.depart = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
            _routeChanged();
        }
        function routeSetTotal(min) {
            if (!(min > 0)) { _routeRenderPanel(); return; }
            _route.total = Math.round(min); _route.userTotal = true;
            _route.legs = routeSplitLegs(_route.stops, _route.total);
            _routeChanged();
        }
        // Editing one leg rebalances nothing: the total becomes the sum of the legs.
        function routeSetLeg(i, min) {
            if (!(min >= 0) || i < 0 || i >= _route.legs.length) { _routeRenderPanel(); return; }
            _route.legs[i] = Math.round(min);
            _route.total = _route.legs.reduce((x, y) => x + y, 0);
            _route.userTotal = true;
            _routeChanged();
        }

        // ── Verdicts ──────────────────────────────────────────────────────
        function _metarCond(m) {
            const cl = Array.isArray(m && m.clouds) ? m.clouds.find(c => ['BKN', 'OVC', 'VV'].includes(c.type) && c.altitude != null) : null;
            const wu = (m && m.units && m.units.wind_speed) || 'kt';
            const steady = windToKt((m && m.wind_speed && m.wind_speed.value) || 0, wu) || 0;
            const gust = windToKt((m && m.wind_gust && m.wind_gust.value) || 0, wu) || 0;
            const d = m && m.wind_direction ? m.wind_direction.value : null;
            const vis = m && m.visibility ? visToSM(m.visibility.value, m.units && m.units.visibility) : null;
            return { ceilFt: cl ? cl.altitude * 100 : 9999, visSM: vis != null ? vis : 10, steady, gust,
                     dirTrue: typeof d === 'number' ? d : (steady > 0 ? 'VRB' : null) };
        }
        // → {verdict: GO|MARGINAL|NOGO|NODATA|MINS, reason, basis}
        function _routeVerdict(icao, t, res, mins) {
            const base = { verdict: 'NODATA', reason: 'no forecast data', basis: res.source };
            if (!mins) return { verdict: 'MINS', reason: '', basis: res.source };
            const fromViol = v => v.length ? { verdict: 'NOGO', reason: v[0], basis: res.source } : { verdict: 'GO', reason: '', basis: res.source };
            if (res.source === 'METAR') {
                const v = fromViol(evaluateAgainstMins(_metarCond(res.detail.metar), mins, null, { vrbConservative: true }).violations), gaps = metarGaps(res.detail.metar);
                return v.verdict === 'GO' && gaps.length ? { ...v, verdict: 'MARGINAL', reason: gaps.join(', ') } : v;
            }
            if (res.source === 'TAF') {
                const taf = _mapTafFor(icao);
                const slot = taf ? buildGoNoGoTimeline(taf.forecast, mins, { from: new Date(t), hours: 1, visUnits: taf.units && taf.units.visibility, windUnits: taf.units && taf.units.wind_speed })[0] : null;
                if (!slot || slot.status === 'NODATA') return base;
                if (slot.status === 'NOGO') return { verdict: 'NOGO', reason: slot.reasons[0], basis: 'TAF' };
                if (slot.status === 'MARGINAL') return { verdict: 'MARGINAL', reason: slot.temp[0], basis: 'TAF' };
                return { verdict: 'GO', reason: '', basis: 'TAF' };
            }
            if (res.source === 'MODEL') {
                const h = _mapModel[icao], i = res.detail.idx;
                const w = trendWindAt(h, i, null);
                const ev = evaluateAgainstMins({ ceilFt: res.detail.ceil != null ? res.detail.ceil : 9999, visSM: res.detail.vis,
                    steady: w.steady, gust: w.gust, dirTrue: w.dirTrue }, mins, null, { vrbConservative: true });
                const r = fromViol(ev.violations);
                if (r.reason) r.reason = 'model: ' + r.reason;
                return r;
            }
            return base;
        }

        // One row per stop + overall verdict. etasMs: ETA per stop.
        function buildRouteBrief(icaos, etasMs, mins) {
            const rows = icaos.map((icao, i) => {
                const t = etasMs[i];
                const res = mapCategoryAt(icao, t, { metarWithinMin: 60 });
                const v = _routeVerdict(icao, t, res, mins);
                return { icao, etaMs: t, eta: _mapZ(t), cat: res.cat, source: res.source, tempo: res.tempo,
                         verdict: v.verdict, reason: v.reason };
            });
            let overall, reason;
            if (!mins) { overall = 'MINS'; reason = 'set personal minimums for a verdict'; }
            else {
                const rank = { GO: 0, NODATA: 1, MARGINAL: 1, NOGO: 2 };
                let worst = null;
                rows.forEach(r => { if (!worst || rank[r.verdict] > rank[worst.verdict]) worst = r; });
                overall = !worst ? 'GO' : worst.verdict === 'NODATA' ? 'MARGINAL' : worst.verdict;
                reason = !worst ? '' : worst.verdict === 'GO' ? 'all stops within your minimums at their ETA'
                    : `${worst.icao}: ${worst.reason}`;
            }
            return { rows, overall, reason };
        }
        const _ROUTE_OVERALL = { GO: 'ROUTE GO ✅', MARGINAL: 'ROUTE MARGINAL ⚠️', NOGO: 'ROUTE NO-GO ⛔', MINS: 'ROUTE' };
        const _ROUTE_DISCLAIMER = 'Planning aid only — checks airports, not en-route weather. Get an official briefing.';
        function _routeBasisLabel(r) { return r.source === 'NONE' ? 'no data' : r.source; }

        // ── TFRs on route, PIREPs near route (5.65.0) ─────────────────────
        const ROUTE_TFR_NM = 3, ROUTE_PIREP_NM = 25, ROUTE_PIREP_MS = 2 * 3600e3;
        // Points about every nautical mile along the route (great circle), for the distance checks
        function _routeSamples() {
            const out = [];
            for (let i = 0; i + 1 < _route.stops.length; i++) {
                const a = getAirportCoords(_route.stops[i]), b = getAirportCoords(_route.stops[i + 1]);
                if (a && b) out.push(..._gcPoints(a, b, Math.min(4000, Math.max(1, Math.ceil(_gcDistNm(a, b))))));
            }
            return out;
        }
        // Where FAA TFRs and US PIREPs exist (5.65.0): CONUS, Alaska (with the Aleutians), Hawaii, Puerto Rico and the Virgin Islands, Guam and the Marianas.
        const ROUTE_US_BOXES = [[24, 50, -125, -66], [51, 72, -180, -129], [51, 56, 172, 180], [18, 23, -161, -154], [17, 19, -68, -64], [13, 21, 144, 146.5]];
        function _routeInUs(p) {
            const lon = ((p[1] + 540) % 360) - 180;
            return ROUTE_US_BOXES.some(([s, n, w, e]) => p[0] >= s && p[0] <= n && lon >= w && lon <= e);
        }
        // Flat-earth offset in NM from point p to [lat, lon] (short distances only)
        function _routeXY(p, q) {
            const dLon = ((q[1] - p[1]) % 360 + 540) % 360 - 180;
            return [dLon * 60 * Math.cos(p[0] * Math.PI / 180), (q[0] - p[0]) * 60];
        }
        function _routeSegNm(p, a, b) {
            const [ax, ay] = _routeXY(p, a), [bx, by] = _routeXY(p, b), dx = bx - ax, dy = by - ay;
            const f = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
            return Math.hypot(ax + f * dx, ay + f * dy);
        }
        // Is the area within ROUTE_TFR_NM of the route, or does it contain a route point?
        function _routeNearArea(a, pts) {
            const ring = a.c ? [a.c] : a.poly;
            if (!ring || !ring.length) return false;
            const reach = (a.c ? a.r_nm : 0) + ROUTE_TFR_NM;
            const lats = ring.map(q => q[0]), s = Math.min(...lats) - reach / 60, n = Math.max(...lats) + reach / 60;
            return pts.some(p => {
                if (p[0] < s || p[0] > n) return false;
                if (a.c) return Math.hypot(..._routeXY(p, a.c)) <= reach;
                const lon = ((p[1] + 540) % 360) - 180;
                return _mapTfrContains(a, p[0], lon) || ring.some((q, i) => _routeSegNm(p, q, ring[(i + 1) % ring.length]) <= ROUTE_TFR_NM);
            });
        }
        /** TFRs active at some time of the flight whose area is on the route: [{ it, areas }]. */
        function routeTfrHits(pts) {
            const etas = routeEtaList(), start = etas[0], end = etas[etas.length - 1];
            const out = [];
            for (const it of _mapTfr.items || []) {
                const areas = (it.areas || []).filter(a => {
                    const w = _tfrWin(it, a);
                    return (w.from == null || w.from <= end) && (w.to == null || w.to >= Math.max(start, Date.now())) && _routeNearArea(a, pts);
                });
                if (areas.length) out.push({ it, areas });
            }
            return out;
        }
        /** PIREPs of the last 2 h within ROUTE_PIREP_NM of the route, urgent and worst first: [{ p, nm }]. */
        function routePirepHits(pts) {
            const since = Date.now() - ROUTE_PIREP_MS, out = [];
            for (const p of _mapPirep.items || []) {
                if (p.t < since) continue;
                let nm = Infinity;
                for (const q of pts) {
                    if (Math.abs(q[0] - p.la) * 60 > ROUTE_PIREP_NM) continue;
                    nm = Math.min(nm, Math.hypot(..._routeXY(q, [p.la, p.lo])));
                }
                if (nm <= ROUTE_PIREP_NM) out.push({ p, nm: Math.round(nm) });
            }
            const score = x => (x.p.u ? 10 : 0) + _pirepLook(x.p).rank;
            return out.sort((a, b) => score(b) - score(a) || b.p.t - a.p.t);
        }
        // Both sections as data, shared by the panel and the copied text
        function _routeFeedSections() {
            const pts = _routeSamples();
            const status = (f, where) => !f.items ? (f.err ? `Not available right now — check ${where}` : 'Loading…')
                : f.err ? `Update failed: data from ${_mapZ(f.updated)}` : '';
            const PIREP_MAX = 8;
            const unknown = !pts.length;   // no positions for the stops: never report "none found"
            const tfr = { title: 'TFRs on route', scope: 'US only', status: status(_mapTfr, 'tfr.faa.gov'), ready: !!_mapTfr.items, rows: [], more: 0 };
            if (_mapTfr.partial) tfr.status = [tfr.status, `⚠️ ${_mapTfr.partial} TFR(s) not loaded yet, so not checked: see tfr.faa.gov`].filter(Boolean).join(' · ');
            if (_mapTfr.items && _tfrNoArea()) tfr.status = [tfr.status, `⚠️ ${_tfrNoArea()} TFR(s) have no map area (nationwide or border notices), so not checked: see tfr.faa.gov`].filter(Boolean).join(' · ');
            tfr.rows = routeTfrHits(pts).map(({ it, areas }) => ({
                head: `${it.id} · ${[it.name, it.state].filter(Boolean).join(', ')} · ${_tfrType(it.type)}`,
                lines: areas.map(a => { const w = _tfrWin(it, a); return `${areas.length > 1 && a.name ? a.name + ': ' : ''}${_tfrAlts(a.lo, a.hi)} · ${_tfrTimes(w.from, w.to)}${a.sched ? ' · times vary' : ''}`; }),
                url: _tfrUrl(it.id),
            }));
            const pirep = { title: 'PIREPs near route', scope: `within ${ROUTE_PIREP_NM} NM, last 2 h, US only`, status: status(_mapPirep, 'aviationweather.gov'), ready: !!_mapPirep.items, rows: [], more: 0 };
            const hits = routePirepHits(pts);
            pirep.more = Math.max(0, hits.length - PIREP_MAX);
            pirep.rows = hits.slice(0, PIREP_MAX).map(({ p, nm }) => {
                const worst = list => [...list].sort((a, b) => _pirepRank(b.i) - _pirepRank(a.i))[0];
                const what = [p.tb ? 'Turbulence: ' + _pirepLayerText(worst(p.tb)) : '', p.ic ? 'Icing: ' + _pirepLayerText(worst(p.ic)) : ''].filter(Boolean);
                return {
                    head: `${p.u ? 'URGENT · ' : ''}${_pirepAlt(p.alt) || 'altitude not given'} · ${what.join(' · ') || 'no turbulence or icing reported'}`,
                    lines: [`${_pirepAge(p.t)} · ${p.ac || 'aircraft not given'} · ${nm} NM from the route`],
                };
            });
            if (unknown) for (const x of [tfr, pirep]) Object.assign(x, { status: 'Not checked: the position of the stops is not known', ready: false });
            else {
                // Outside the US there is no TFR or PIREP data: never report "none found" there
                const inUs = pts.filter(_routeInUs).length;
                if (!inUs) for (const x of [tfr, pirep]) Object.assign(x, { status: 'Not covered: this data exists only for the US. Check the local NOTAMs and an official briefing.', ready: false, rows: [], more: 0 });
                else if (inUs < pts.length) for (const x of [tfr, pirep]) x.status = [x.status, 'Only the US part of the route is checked'].filter(Boolean).join(' · ');
            }
            return [tfr, pirep];
        }
        function _routeFeedHtml() {
            return _routeFeedSections().map(s => `<div class="route-sec"><div class="route-sec-t">${escHtml(s.title)} <small>${escHtml(s.scope)}</small></div>`
                + (s.status ? `<div class="route-hint">${escHtml(s.status)}</div>` : '')
                + (s.rows.length ? s.rows.map(r => `<div class="route-feed"><b>${escHtml(r.head)}</b>${r.lines.map(l => `<small>${escHtml(l)}</small>`).join('')}`
                    + (r.url ? `<a href="${escHtml(r.url)}" target="_blank" rel="noopener">FAA page ↗</a>` : '') + '</div>').join('')
                    : s.ready ? '<div class="route-feed">None found</div>' : '')
                + (s.more ? `<div class="route-hint">+ ${s.more} more: see the map</div>` : '')
                + '</div>').join('')
                + `<div class="route-hint">${escHtml(MAP_TFR_NOTE)}. ${escHtml(MAP_PIREP_NOTE)}.</div>`;
        }
        function _routeFeedText() {
            const out = [];
            for (const s of _routeFeedSections()) {
                out.push(`${s.title} (${s.scope}):`);
                if (s.status) out.push('  ' + s.status);
                s.rows.forEach(r => out.push('- ' + r.head, ...r.lines.map(l => '  ' + l)));
                if (!s.rows.length && s.ready) out.push('  none found');
                if (s.more) out.push(`  + ${s.more} more`);
            }
            out.push(MAP_TFR_NOTE + '. ' + MAP_PIREP_NOTE + '.');
            return out;
        }

        function routeSummaryText() {
            const mins = (typeof activeMinsProfile !== 'undefined') ? activeMinsProfile : null;
            const b = buildRouteBrief(_route.stops, routeEtaList(), mins);
            const lines = [`METAR GO route briefing · dep ${fmtHM(routeDepartMs())} · total ${_mapFmtHM(_route.total)}`];
            b.rows.forEach((r, i) => {
                const v = r.verdict === 'MINS' ? 'set minimums' : r.verdict === 'NODATA' ? 'NO DATA' : r.verdict === 'NOGO' ? 'NO-GO' : r.verdict;
                lines.push(`${i + 1}. ${r.icao}  ETA ${r.eta}  ${r.cat || '--'} (${_routeBasisLabel(r)}${r.tempo ? ', ' + r.tempo.type + ' ' + r.tempo.cat : ''})  ${v}${r.reason ? ' — ' + r.reason : ''}`);
            });
            lines.push(`${_ROUTE_OVERALL[b.overall]}${b.reason ? ' — ' + b.reason : ''}`);
            if (_route.stops.length >= 2) lines.push(..._routeFeedText());
            lines.push(_ROUTE_DISCLAIMER);
            return lines.join('\n');
        }
        async function routeCopySummary() {
            const text = routeSummaryText();
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
                else throw new Error('no clipboard');
            } catch (e) {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
                    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
                } catch (e2) { if (typeof showToast === 'function') showToast('⚠️ Could not copy'); return; }
            }
            if (typeof showToast === 'function') showToast('📋 Route summary copied');
        }

        // ── Panel rendering ───────────────────────────────────────────────
        function _routeRenderSummary() {
            const el = document.getElementById('routeSummary');
            if (!el) return;
            if (_route.stops.length < 2) { el.innerHTML = '<div class="route-hint">Add at least 2 stops to see the briefing.</div>'; return; }
            const mins = (typeof activeMinsProfile !== 'undefined') ? activeMinsProfile : null;
            const b = buildRouteBrief(_route.stops, routeEtaList(), mins);
            const vLabel = { GO: 'GO', MARGINAL: 'MARGINAL', NOGO: 'NO-GO', NODATA: 'NO DATA', MINS: 'set minimums' };
            const rows = b.rows.map((r, i) => {
                const col = r.cat ? _flightRulesColor(r.cat) : '#3a3a3c';
                return `<div class="route-row">
                    <span class="route-row-stop"><b>${i + 1}</b> ${escHtml(r.icao)}<small>${escHtml(r.eta)}</small></span>
                    <span class="route-row-cat"><i style="background:${col};color:${r.cat === 'VFR' ? '#000' : '#fff'}">${escHtml(r.cat || '--')}</i><small>${escHtml(_routeBasisLabel(r))}${r.tempo ? ' · ' + escHtml(r.tempo.type) + ' ' + escHtml(r.tempo.cat) : ''}</small></span>
                    <span class="route-row-v v-${r.verdict.toLowerCase()}">${escHtml(vLabel[r.verdict])}${r.reason ? `<small>${escHtml(r.reason)}</small>` : ''}</span>
                </div>`;
            }).join('');
            el.innerHTML = `${rows}
                <div class="route-overall v-${b.overall.toLowerCase()}">${escHtml(_ROUTE_OVERALL[b.overall])}${b.reason ? ' — ' + escHtml(b.reason) : ''}</div>
                <div id="routeFeeds">${_routeFeedHtml()}</div>
                <button class="route-copy" data-r="copy">📋 Copy summary</button>
                <button class="route-awc" type="button" onclick="openAwcSheet(_route.stops[0] || awcCurrentIcao())">🌐 AWC SIGMET / AIRMET &amp; more ↗</button>
                <div class="route-hint">${escHtml(_ROUTE_DISCLAIMER)}</div>`;
            // 5.65.0: the briefing needs both feeds even with their map layers off
            _mapFeedLoad('tfrs', _mapTfr);
            _mapFeedLoad('pireps', _mapPirep);
        }
        function _routeRenderPanel() {
            const el = document.getElementById('routePanel');
            if (!el) return;
            el.classList.toggle('route-collapsed', _routeCollapsed);
            if (_routeCollapsed) {
                const st = _route.stops;
                let verdict = '';
                if (st.length >= 2) {
                    const mins = (typeof activeMinsProfile !== 'undefined') ? activeMinsProfile : null;
                    const b = buildRouteBrief(st, routeEtaList(), mins);
                    verdict = { GO: 'ROUTE GO ✅', MARGINAL: 'MARGINAL ⚠️', NOGO: 'NO-GO ⛔', MINS: 'set minimums' }[b.overall] || '';
                }
                const vColor = /NO-GO/.test(verdict) ? 'var(--danger)' : /MARGINAL/.test(verdict) ? 'var(--warn, #ff9f0a)' : /GO/.test(verdict) ? 'var(--success)' : 'var(--sub-text)';
                el.innerHTML = `<div class="route-mini" data-r="expand" role="button" aria-label="Expand route briefing">
                    <span class="route-mini-route">🧭 ${st.length ? st.map(escHtml).join(' → ') : 'Route: tap pins to add stops'}</span>
                    ${verdict ? `<span class="route-mini-verdict" style="color:${vColor};">${escHtml(verdict)}</span>` : ''}
                    <span class="route-mini-actions"><button data-r="expand" aria-label="Expand">▴</button><button data-r="close" aria-label="Close route">✕</button></span>
                </div>`;
                return;
            }
            const stops = _route.stops, etas = routeEtaList();
            const dist = routeLegDistances(stops);
            const chips = multiAirports.filter(i => getAirportCoords(i) && !stops.includes(i))
                .map(i => `<button class="route-chip" data-r="add" data-icao="${escHtml(i)}">${escHtml(i)}</button>`).join('');
            let list = '';
            stops.forEach((s, i) => {
                list += `<li class="route-stop"><span class="route-num">${i + 1}</span><b>${escHtml(s)}</b>
                    <span class="route-eta">${escHtml(_mapZ(etas[i]))}</span>
                    <span class="route-btns"><button data-r="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">▲</button><button data-r="down" data-i="${i}" ${i === stops.length - 1 ? 'disabled' : ''} aria-label="Move down">▼</button><button data-r="rm" data-i="${i}" aria-label="Remove">✕</button></span></li>`;
                if (i < stops.length - 1) {
                    list += `<li class="route-legrow">↓ ${Math.round(dist[i])} nm <input type="text" inputmode="numeric" data-r="leg" data-i="${i}" value="${_mapFmtHM(_route.legs[i] || 0)}" aria-label="Leg ${i + 1} time (h:mm)"></li>`;
                }
            });
            el.innerHTML = `
                <div class="route-head"><b>🧭 Route briefing</b><span><button data-r="collapse" aria-label="Collapse to browse the map" title="Collapse to browse the map">▾</button> <button data-r="close" aria-label="Close route panel">✕</button></span></div>
                <div class="route-hint">Tap pins on the map or pick below (2–5 stops).</div>
                ${chips ? `<div class="route-chips">${chips}</div>` : ''}
                <ol class="route-stops">${list || '<li class="route-hint">No stops yet.</li>'}</ol>
                <div class="route-times">
                    <label>Depart (${escHtml(tzSuffix().trim())})<input type="text" inputmode="numeric" id="routeDep" data-r="dep" value="${escHtml(_route.depart)}" maxlength="5" placeholder="HH:MM"></label>
                    <label>Total (h:mm)<input type="text" inputmode="numeric" id="routeTot" data-r="tot" value="${_route.total ? _mapFmtHM(_route.total) : ''}" maxlength="5" placeholder="0:00"></label>
                </div>
                <div id="routeSummary"></div>`;
            _routeRenderSummary();
        }
        function _routePanelClick(e) {
            const b = e.target.closest('[data-r]');
            if (!b || b.tagName === 'INPUT') return;
            const a = b.getAttribute('data-r'), i = parseInt(b.getAttribute('data-i'), 10);
            if (a === 'add') routeAddStop(b.getAttribute('data-icao'));
            else if (a === 'rm') routeRemoveStop(i);
            else if (a === 'up') routeMoveStop(i, -1);
            else if (a === 'down') routeMoveStop(i, 1);
            else if (a === 'close') routeExit();
            else if (a === 'collapse') { _routeCollapsed = true; _routeRenderPanel(); }
            else if (a === 'expand') { _routeCollapsed = false; _routeRenderPanel(); }
            else if (a === 'copy') routeCopySummary();
        }
        function _routePanelChange(e) {
            const t = e.target, a = t.getAttribute && t.getAttribute('data-r');
            if (a === 'dep') routeSetDeparture(t.value);
            else if (a === 'tot') { const m = _parseDur(t.value); m == null ? _routeRenderPanel() : routeSetTotal(m); }
            else if (a === 'leg') { const m = _parseDur(t.value); m == null ? _routeRenderPanel() : routeSetLeg(parseInt(t.getAttribute('data-i'), 10), m); }
        }

        // ── Drawing ───────────────────────────────────────────────────────
        function _routeDraw(fit) {
            if (!_multiMapInstance || typeof L === 'undefined') return;
            if (_routeLayer) { _multiMapInstance.removeLayer(_routeLayer); _routeLayer = null; }
            const stops = _route.stops;
            if (stops.length < 2) return;
            _routeLayer = L.layerGroup().addTo(_multiMapInstance);
            const all = [];
            // Legs drawn continuous across 180° from the first stop, then moved to the world copy in view
            let lonPrev = null;
            const legs = [];
            for (let i = 0; i + 1 < stops.length; i++) {
                const a = getAirportCoords(stops[i]), b = getAirportCoords(stops[i + 1]);
                if (!a || !b) { lonPrev = null; continue; }
                let pts = _gcPoints(a, b, 32);
                if (lonPrev != null) { const k = 360 * Math.round((lonPrev - pts[0][1]) / 360); if (k) pts = pts.map(p => [p[0], p[1] + k]); }
                lonPrev = pts[pts.length - 1][1];
                legs.push({ a, b, i, pts });
            }
            const lonsAll = legs.flatMap(l => l.pts.map(p => p[1]));
            const mid = lonsAll.length ? (Math.min(...lonsAll) + Math.max(...lonsAll)) / 2 : 0;
            const off = fit ? 0 : _mapWrapOff(mid);
            _routeLayer._wrapMid = mid + off;
            for (const { a, b, i, pts: p0 } of legs) {
                const pts = off ? p0.map(p => [p[0], p[1] + off]) : p0;
                all.push(...pts);
                L.polyline(pts, { color: '#ffd60a', weight: 3, opacity: 0.9, interactive: false }).addTo(_routeLayer);
                const midPt = pts[Math.floor(pts.length / 2)];
                L.marker(midPt, {
                    interactive: false, keyboard: false,
                    icon: L.divIcon({ className: 'route-leg-wrap', iconSize: [0, 0],
                        html: `<span class="route-leg-label">${Math.round(_gcDistNm(a, b))} nm · ${_mapFmtHM(_route.legs[i] || 0)}</span>` }),
                }).addTo(_routeLayer);
            }
            if (fit && all.length) _multiMapInstance.fitBounds(all, { padding: [40, 40] });
        }

        function routeEnter() {
            if (_routeMode) return;
            _routeCollapsed = false;          // always open the full sheet
            mapStopPlay();
            // The route panel is a bottom sheet: collapse the forecast overlay (and return to NOW)
            _mapForecastOpen = false;
            try { localStorage.setItem('efb_map_forecast_open', '0'); } catch (e) {}
            if (_mapStep > 0) mapSetStep(0);
            _mapShowBar();
            _routeMode = true;
            let saved = null;
            try { saved = JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null'); } catch (e) {}
            if (!_route.stops.length && saved && Array.isArray(saved.stops)) {
                _route.stops = saved.stops.map(s => String(s).toUpperCase()).filter(s => getAirportCoords(s)).slice(0, ROUTE_MAX_STOPS);
                _route.total = +saved.total || 0; _route.userTotal = !!saved.userTotal;
                _route.legs = Array.isArray(saved.legs) ? saved.legs.map(Number) : [];
                const hm = _parseHM(saved.depart);
                if (hm != null && tzMsFromMinutes(hm, null, true) >= Date.now() - 30 * 60000) _route.depart = saved.depart;
                const sumOk = _route.legs.length === _route.stops.length - 1 && _route.legs.reduce((x, y) => x + y, 0) === _route.total;
                _routeRecompute(sumOk);
            }
            if (_parseHM(_route.depart) == null) _route.depart = _routeNextHalfHour();
            const panel = document.getElementById('routePanel');
            if (panel) panel.style.display = 'block';
            _mapUpdateBar();
            _routeRenderPanel();
            _routeDraw(true);
            _applyMapTime();
            _mapEnsureData().then(() => { if (_routeMode) { _applyMapTime(); _routeRenderSummary(); } });
        }
        function routeExit() {
            if (!_routeMode) return;
            _routeMode = false;
            const panel = document.getElementById('routePanel');
            if (panel) panel.style.display = 'none';
            if (_routeLayer && _multiMapInstance) _multiMapInstance.removeLayer(_routeLayer);
            _routeLayer = null;
            _mapUpdateBar();
            _applyMapTime();
        }

        // Replace a stuck Loading placeholder with a visible error state.
        // Keeps the user from staring at a spinner forever when AVWX is down/
        // rate-limited or the network drops.
        function _renderMultiCardError(icao, errMsg) {
            if (dashLayout() === 'list') {
                document.querySelectorAll(`#multiGrid .dl-row[data-icao="${icao}"]`).forEach(el => { el.outerHTML = _dashRowHTML(icao, null, errMsg || 'Fetch failed'); });
                if (_dashArrange) _dashArrangeDecorate(document.getElementById('multiGrid'), getDashGroupMode());
                return;
            }
            const cardEl = document.querySelector(`.multi-card[data-icao="${icao}"]`);
            if (!cardEl) return;
            const safe = String(errMsg || 'Fetch failed').slice(0, 80).replace(/[<>&]/g, '');
            cardEl.outerHTML = `
                <div class="multi-card multi-card-error" data-icao="${icao}"
                     onclick="forceRefreshDashboard()" title="Tap to retry">
                    <div class="multi-header">
                        <div style="display:flex;align-items:center;gap:8px;">
                            <div class="multi-icao">${icao}</div>
                            <div style="background:var(--danger);color:#fff;font-size:12px;font-weight:900;
                                        padding:2px 7px;border-radius:4px;letter-spacing:0.5px;">ERROR</div>
                        </div>
                        <div class="multi-remove"
                             onclick="event.stopPropagation();removeMultiAirport('${icao}')">×</div>
                    </div>
                    <div style="color:var(--danger);font-size:12px;margin-top:8px;line-height:1.4;">
                        ⚠️ ${safe}
                    </div>
                    <div style="color:var(--sub-text);font-size:12px;margin-top:6px;">
                        Tap card to retry · or remove with ×
                    </div>
                </div>`;
        }

        function renderMultiCard(icao) {
            const cached = multiDataCache[icao];
            if (!cached) return;
            
            const els = document.querySelectorAll(`#multiGrid > [data-icao="${icao}"], #multiGrid .multi-grid-inner > [data-icao="${icao}"]`);
            if (els.length) {
                els.forEach(el => { el.outerHTML = dashLayout() === 'list' ? _dashRowHTML(icao, cached) : renderMultiCardHTML(icao, cached); });
                if (_dashArrange) _dashArrangeDecorate(document.getElementById('multiGrid'), getDashGroupMode());
            } else {
                renderMultiDashboard();
            }
        }

        // ── Runway line on dashboard cards (5.47.0), in the Forecast row ──
        // Which runway: your own preferred runway for the airport (Settings, as on the METAR tab: always used), else the
        // Likely-runway rule (rwyPick in core.js: the admin's AIP preferred runway while its tailwind is ≤ 5 kt and its
        // crosswind ≤ 15 kt, else the most headwind). Headings come from this airport's own station data (runwayHeadingFor
        // reads the loaded airport). The coloured bar: green = crosswind in the gusts within your limit, amber = within
        // 3 kt, red = over, grey = no limit set. The numbers carry the state too (Cockpit Night is all red).
        function _dashRwyInfo(icao, cached) {
            const m = (cached && cached.metar) || {}, unit = m.units?.wind_speed;
            const spd  = windToKt(m.wind_speed?.value ?? 0, unit) ?? 0;
            const gust = windToKt(m.wind_gust?.value ?? null, unit) || 0;
            const vrb  = m.wind_direction?.repr === 'VRB';
            const dir  = (!vrb && m.wind_direction?.value != null && isFinite(Number(m.wind_direction.value))) ? Number(m.wind_direction.value) : null;
            const mv   = cached && cached.stationMagVar != null ? cached.stationMagVar : 0;
            const rws  = (cached && cached.stationRunways) || [];
            const hdgOf = (r, n) => {   // magnetic heading: true heading − variation when it agrees with the ident (±15°), else ident × 10
                const id = String(r['ident' + n] || ''), est = parseInt(id.replace(/\D/g, ''), 10) * 10, t = r['true_heading' + n];
                if (t != null && t !== '' && isFinite(Number(t))) {
                    const th = ((Number(t) % 360) + 360) % 360; let d = Math.abs((th - mv) - est) % 360; if (d > 180) d = 360 - d;
                    if (d <= 15) return th - mv;
                }
                return est;
            };
            const g = new Map();
            rws.forEach(r => [1, 2].forEach(n => {
                const mm = /^(\d{1,2})([LRC]?)$/.exec(String((r && r['ident' + n]) || '').trim().toUpperCase());
                if (!mm || +mm[1] < 1 || +mm[1] > 36) return;
                const key = mm[1].padStart(2, '0');
                if (!g.has(key)) g.set(key, { key, idents: [], hdg: hdgOf(r, n) });
                if (!g.get(key).idents.includes(key + mm[2])) g.get(key).idents.push(key + mm[2]);
            }));
            const groups = [...g.values()].filter(x => isFinite(x.hdg));
            if (!groups.length || !m.wind_speed) return null;
            const lbl = grp => { const ids = grp.idents.slice().sort(); return ids.length > 1 ? grp.key + ids.map(x => x.slice(2)).join('/') : ids[0]; };
            let mine = null; try { mine = JSON.parse(localStorage.getItem('efb_pref_rwy_' + icao) || 'null'); } catch (e) { /* not JSON */ }
            const mineKey = mine ? String(mine).toUpperCase().replace(/[LRC]$/, '').padStart(2, '0') : null;
            const mineG = mineKey ? groups.find(x => x.key === mineKey) : null;
            const lim = (typeof activeMinsProfile !== 'undefined' && activeMinsProfile && activeMinsProfile.maxXW > 0) ? activeMinsProfile.maxXW : 0;
            let grp = null, src = '', calm = false;
            if (mineG) { grp = mineG; src = 'mine'; calm = spd < 3 && !gust; }
            else {
                const pick = typeof rwyPick === 'function' ? rwyPick({ dir: vrb ? 'VRB' : dir, spd, gust }, groups, typeof _rwyPref === 'function' ? _rwyPref(icao) : null, mv) : null;
                if (!pick || pick.vrb) return { vrb: true, spd, gust };
                if (pick.calm) { calm = true; grp = pick.group || null; src = pick.group ? 'pref' : ''; }
                else { grp = pick.group; src = pick.source === 'pref' ? 'pref' : ''; }
            }
            if (calm) return { calm: true, ident: grp ? lbl(grp) : '', src };
            if (dir == null) return { vrb: true, spd, gust };
            const a = ((dir - mv) - grp.hdg) * Math.PI / 180;
            const out = { ident: lbl(grp), src, lim, hw: Math.round(Math.cos(a) * spd), xw: Math.round(Math.abs(Math.sin(a)) * spd),
                xwG: gust > spd ? Math.round(Math.abs(Math.sin(a)) * gust) : null, state: 'neutral' };
            if (lim > 0) { const pk = Math.abs(Math.sin(a)) * Math.max(spd, gust); out.state = pk > lim ? 'over' : pk > lim - 3 ? 'near' : 'ok'; }
            return out;
        }
        function _dashRwySay(i) {   // the runway line in words (tooltip, screen reader)
            if (i.vrb) return 'Variable wind: no runway estimate';
            if (i.calm) return i.ident ? `Calm wind, runway ${i.ident}` : 'Calm wind';
            return `Runway ${i.ident}${i.src === 'mine' ? ' (your preferred runway)' : i.src === 'pref' ? ' (preferred runway)' : ' (most headwind)'}: crosswind ${i.xw} kt${i.xwG != null && i.xwG > i.xw ? ' (' + i.xwG + ' in gusts)' : ''}, ${i.hw < 0 ? 'tailwind ' + (-i.hw) : 'headwind ' + i.hw} kt`
                + (i.state === 'over' ? `, over your ${i.lim} kt crosswind limit` : i.state === 'near' ? `, close to your ${i.lim} kt crosswind limit` : i.state === 'ok' ? ', within your crosswind limit' : '');
        }
        function _dashRwyLineHTML(icao, cached) {
            const i = _dashRwyInfo(icao, cached);
            if (!i) return '';
            const tag = i.src === 'mine' ? '<span class="rl-tag">MY PREF</span>' : i.src === 'pref' ? '<span class="rl-tag">PREF</span>' : '';
            let body, state = i.state || 'neutral'; const title = _dashRwySay(i);
            if (i.vrb) { body = `<span class="rl-rwy">VRB</span> ${i.spd}${i.gust > i.spd ? 'G' + i.gust : ''} kt`; }
            else if (i.calm) { body = `${i.ident ? `<span class="rl-rwy"><span class="rl-pre">RWY </span>${escHtml(i.ident)}</span> · ` : ''}CALM${i.ident ? ' ' + tag : ''}`; }
            else {
                const xwT = `XW ${i.xw}${i.xwG != null && i.xwG > i.xw ? 'G' + i.xwG : ''}${state === 'over' ? ' ▲' : ''}`;
                const hwT = i.hw < 0 ? `<span class="rl-tw">TW ${-i.hw}</span>` : `HW ${i.hw}`;
                body = `<span class="rl-rwy"><span class="rl-pre">RWY </span>${escHtml(i.ident)}</span> · <span class="rl-xw">${xwT}</span> · ${hwT} ${tag}`;
            }
            return `<div class="rl-line is-${state}" data-rwy-line="${escHtml(icao)}" role="note" title="${escHtml(title)}" aria-label="${escHtml(title)}">${body}</div>`;
        }
        // The forecast row: runway line + a short Forecast button; the forecast itself opens below at full width.
        function _dashTafRowHTML(icao, cached) {
            const line = _dashRwyLineHTML(icao, cached);
            return `<div class="dash-taf-row${line ? ' rl-row' : ''}" style="margin-top:8px;">
                        ${line}
                        <button class="dash-taf-toggle" type="button"
                                onclick="event.stopPropagation();toggleCardTaf('${icao}', this)">${line ? '📋 Forecast' : '📋 Show forecast'}</button>
                        <div class="dash-taf-block" onclick="event.stopPropagation();">
                            <div class="dash-taf-content"></div>
                        </div>
                    </div>`;
        }
        // The limit (Personal Minimums) or the admin's preferred runways can arrive after the cards: refresh the lines in place.
        function _dashRefreshRwyLines() {
            document.querySelectorAll('#multiGrid [data-rwy-line]').forEach(el => {
                const icao = el.dataset.rwyLine, c = (typeof multiDataCache !== 'undefined') ? multiDataCache[icao] : null;
                if (!c) return;
                const html = _dashRwyLineHTML(icao, c);
                if (html) el.outerHTML = html;
            });
            if (dashLayout() === 'list') multiAirports.forEach(renderMultiCard);
        }

        // ── The list (5.68.0): one line per airport ──────────────────────
        // Category, wind, ceiling, visibility, weather and the crosswind on the same runway and in the same limit colour as on the card.
        // A tap opens the airport (its raw report is there; with a mouse it also shows on hover). Order, star, folder and remove: Edit.
        const _reportAge = m => { const t = Date.parse(m && m.time && m.time.dt); return isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 60000)) : null; };
        function _dashWx(m) {   // [text, tone] of the second line
            const s = metarSky(m), ft = getCeilingFt(m.clouds), top = l => ['BKN', 'OVC', 'VV'].includes(l.type), age = _reportAge(m), vis = visFigure(m), out = [];
            const cb = /\b(?:FEW|SCT|BKN|OVC)\d{3}(CB|TCU)\b/.exec(String(m.raw || '').split(' RMK')[0]);
            if (age != null && age > 60) out.push([_ansAge(age) + ' old', 'bad']);
            if (ft != null) out.push([`${s.layers.find(l => top(l) && l.altitude * 100 === ft).type} ${formatAltDisplay(ft)}`]);
            else if (s.layers.some(top)) out.push([`${s.layers.find(top).type}, height unknown`, 'warn']);
            else out.push(s.st === 'none' ? ['No cloud data', 'warn'] : [s.st === 'clear' ? 'Clear' : 'No ceiling']);
            if (cb) out.push([cb[1], 'bad']);
            out.push(vis ? [vis] : ['No visibility data', 'warn']);
            (m.wx_codes || []).forEach(x => { const c = String((x && x.repr) || ''); if (c) out.push([c, wxTone(c), true]); });   // true: a weather code, said in words by a screen reader
            return out;
        }
        const _dashWxHTML = m => _dashWx(m).map(([t, k], i, all) => `<span${k ? ` class="is-${k}"` : ''}>${escHtml(t)}</span>${i < all.length - 1 ? ' · ' : ''}`).join('');
        function _dashRowHTML(icao, cached, error) {
            const id = escHtml(icao), name = airportShortName(_dashName(icao, cached));
            if (_dashArrange) return `<div class="dl-row is-edit" data-icao="${id}"><button type="button" class="dash-drag" aria-label="Drag to move ${id}" title="Drag to move">⠿</button>
                <span class="dl-id">${id}<small>${escHtml(name)}</small></span><button type="button" class="dash-mv" data-d="-1" aria-label="Move ${id} up">▲</button><button type="button" class="dash-mv" data-d="1" aria-label="Move ${id} down">▼</button>
                ${_dashStarBtnHtml(id)}${_dashFolderBtnHtml(id).replace('📁', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.500a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>')}<button type="button" class="multi-remove" aria-label="Remove ${id}" title="Remove" onclick="removeMultiAirport('${id}')">×</button></div>`;
            if (error) return `<button type="button" class="dl-row is-err" data-icao="${id}" onclick="forceRefreshDashboard()"><span class="dl-id">${id}</span><span class="dl-wd">No report</span><span class="dl-wx"><span class="is-bad">${escHtml(String(error).slice(0, 80))}</span> · tap to try again</span></button>`;
            if (!cached) return `<button type="button" class="dl-row is-wait" data-icao="${id}" onclick="loadMultiAirport('${id}')"><span class="dl-id">${id}</span><span class="dl-wd">Loading…</span></button>`;
            const m = cached.metar, cat = m.flight_rules || '', w = metarWind(m), i = _dashRwyInfo(icao, cached), wind = w ? windFigure(w.dir, w.spd, w.gust) : 'Wind not reported';
            const air = !!(w && (w.spd > 0 || w.gust > 0));   // the card calls a light wind calm; a number is only given when it is one
            const xw = !i ? '' : i.calm && !air ? 'XW 0' : i.calm || i.vrb ? '–' : `XW ${windSpeedNum(i.xw)}${i.xwG != null && i.xwG > i.xw ? 'G' + windSpeedNum(i.xwG) : ''}`;
            const rw = !i ? '' : i.vrb || (i.calm && air && w.dir === 'VRB') ? (w && w.dir === 'VRB' ? 'Variable' : 'No direction') : i.calm && air && !i.ident ? 'Light wind' : i.ident ? `${i.src === 'mine' ? 'My ' : i.src === 'pref' ? 'Pref. ' : ''}RWY ${i.ident}` : '';
            const say = [icao + (name ? ', ' + name : ''), cat, 'wind ' + wind, ..._dashWx(m).map(x => x[2] ? wxWords(x[0]) : x[0]), i ? (i.calm && air ? 'light wind, no crosswind worked out' : _dashRwySay(i)) : ''].filter(Boolean).join(', ');
            return `<button type="button" class="dl-row" data-icao="${id}" onclick="loadMultiAirport('${id}')" title="${escHtml(m.raw || '')}" aria-label="${escHtml(say)}"><span class="dl-id">${id}</span><span class="dl-cat is-${escHtml(cat.toLowerCase() || 'none')}">${escHtml(cat || '–')}</span><span class="dl-nm">${escHtml(name)}</span>
                <span class="dl-wd${w ? '' : ' is-warn'}">${escHtml(wind)}</span><span class="dl-wx">${_dashWxHTML(m)}</span><span class="dl-xw is-${(i && i.state) || 'neutral'}">${escHtml(xw)}</span><span class="dl-rw">${escHtml(rw)}</span></button>`;
        }
        function _dashName(icao, cached) {   // the airport's name: from its data, or from the list on board
            return (cached && cached.stationName !== icao && cached.stationName) || ((typeof AIRPORT_DB !== 'undefined' ? AIRPORT_DB : []).find(a => a.ic === icao) || {}).name || '';
        }
        function _dashListTick() {   // once a minute: "1 h 05 min old" appears and counts on without a refresh
            if (dashLayout() !== 'list' || !document.getElementById('tab-dashboard')?.classList.contains('active')) return;
            document.querySelectorAll('#multiGrid .dl-row .dl-wx').forEach(el => { const c = multiDataCache[el.parentElement.dataset.icao]; if (c && !el.parentElement.classList.contains('is-err') && _reportAge(c.metar) > 60) el.innerHTML = _dashWxHTML(c.metar); });
        }
        // The + button: the Add field shows only while it is needed. An empty dashboard shows nothing else.
        let _dashAdding = false;
        function _dashBarSync() {
            const none = !multiAirports.length, E = id => document.getElementById(id);
            ['multiRefreshBtn', 'dashAddBtn', 'btnReorderDashboard'].forEach(id => { if (E(id)) E(id).hidden = none; });
            if (E('dashAddForm')) E('dashAddForm').hidden = !none && !_dashAdding;
            if (E('dashAddBtn')) { E('dashAddBtn').setAttribute('aria-expanded', String(_dashAdding)); E('dashAddBtn').classList.toggle('is-on', _dashAdding); }
        }
        function dashAdd(on) {
            _dashAdding = on === undefined ? !_dashAdding : !!on; _dashBarSync();
            const f = document.getElementById('multiAddInput');
            if (_dashAdding) f?.focus(); else if (_find.el === f) findClose(true);
        }

        // Router — picks raw or detailed based on user preference
        function renderMultiCardHTML(icao, cached) {
            return getDashCardStyle() === 'detailed'
                ? renderDetailedCardHTML(icao, cached)
                : renderRawCardHTML(icao, cached);
        }

        function renderEmptyState(tabId) {
            const el = document.getElementById(tabId);
            if (!el) return;
            el.innerHTML = `
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;
                            min-height:55vh;text-align:center;padding:32px 24px;gap:20px;">
                    <div style="font-size:52px;opacity:0.25;">✈️</div>
                    <div style="font-size:18px;font-weight:800;color:#fff;opacity:0.6;">No airport selected</div>
                    <div style="font-size:14px;color:var(--sub-text);line-height:1.7;max-width:260px;">
                        Search for an airport above, or add one to your<br>favourites to get started.
                    </div>
                    <button onclick="document.getElementById('searchInput')?.focus()"
                            style="margin-top:8px;background:var(--accent);color:var(--th-on-accent, #fff);
                                   border:none;border-radius:10px;padding:11px 28px;
                                   font-size:15px;font-weight:700;cursor:pointer;
                                   box-shadow:0 2px 12px rgba(10,132,255,0.35);">
                        Search Airport
                    </button>
                </div>`;
        }
    
        // Star button HTML used in both raw + detailed cards
        function _dashStarBtnHtml(icao) {
            const fav = (typeof isFavorite === 'function') ? isFavorite(icao) : false;
            const cls = 'multi-fav-btn' + (fav ? ' is-fav' : '');
            const ttl = fav ? 'Unpin from Favourites' : 'Pin to Favourites';
            return `<button class="${cls}" type="button" title="${ttl}"
                onclick="event.stopPropagation();toggleFavorite('${icao}')">${fav ? '★' : '☆'}</button>`;
        }
        // Folder button — opens the per-card group picker
        function _dashFolderBtnHtml(icao) {
            const has = (typeof getGroupsForAirport === 'function') && getGroupsForAirport(icao).length > 0;
            const cls = 'multi-folder-btn' + (has ? ' is-set' : '');
            return `<button class="${cls}" type="button" title="Assign to groups"
                onclick="event.stopPropagation();openCardGroupPicker('${icao}')">📁</button>`;
        }

        // ── Per-card group picker modal ──────────────────────────────────
        function openCardGroupPicker(icao) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            const modal = document.getElementById('cardGroupPickerModal');
            if (!modal) return;
            modal.dataset.icao = code;
            _renderCardGroupPicker(code);
            modal.classList.add('active');
        }
        function closeCardGroupPicker() {
            document.getElementById('cardGroupPickerModal')?.classList.remove('active');
        }
        function _renderCardGroupPicker(icao) {
            const titleEl = document.getElementById('cardGroupPickerTitle');
            const listEl  = document.getElementById('cardGroupPickerList');
            if (!titleEl || !listEl) return;
            titleEl.innerText = `Assign ${icao} to groups`;
            const groups = (typeof getCustomGroups === 'function') ? getCustomGroups() : [];
            if (groups.length === 0) {
                listEl.innerHTML = `<div style="color:var(--sub-text);font-size:13px;line-height:1.6;text-align:center;padding:18px 8px;">
                    No custom groups yet.<br>Create one in ⚙ Settings & Help → Dashboard → Dashboard Groups.</div>`;
                return;
            }
            const myGroupIds = new Set(((typeof getGroupsForAirport === 'function') ? getGroupsForAirport(icao) : []).map(g => g.id));
            listEl.innerHTML = groups.map(g => {
                const on = myGroupIds.has(g.id);
                return `<label class="cg-row">
                    <input type="checkbox" data-group-id="${g.id}" ${on ? 'checked' : ''}>
                    <span class="cg-row-name">${g.name}</span>
                    <span class="cg-row-count">${(g.icaos || []).length}</span>
                </label>`;
            }).join('');
        }
        async function saveCardGroupPicker() {
            const modal = document.getElementById('cardGroupPickerModal');
            if (!modal) return;
            const icao = modal.dataset.icao;
            const checked = [...modal.querySelectorAll('input[type=checkbox][data-group-id]:checked')]
                .map(el => el.dataset.groupId);
            await setAirportGroups(icao, checked);
            closeCardGroupPicker();
            showToast(`📁 Updated groups for ${icao}`);
        }

        // ── RAW view (original compact METAR string card) ──
        function renderRawCardHTML(icao, cached) {
            const m        = cached.metar;
            const rules    = m.flight_rules || 'UNKN';
            const rulesBg  = { VFR:'var(--success)', MVFR:'var(--mvfr)', IFR:'var(--danger)', LIFR:'var(--lifr)' }[rules] || '#555';
            const rulesColor = rules === 'VFR' ? '#000' : '#fff';
            const ageMin   = Math.floor((Date.now() - new Date(m.time.dt)) / 60000);
            const ageColor = ageMin > 60 ? 'var(--danger)' : 'var(--sub-text)';
            const rawMetar = m.raw || 'No raw data';
        
            return `
                <div class="multi-card" data-icao="${icao}" onclick="loadMultiAirport('${icao}')">
                    <div class="multi-header">
                        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:0 10px;min-width:0;">
                            <div style="display:flex;align-items:baseline;gap:5px;">
                                <div class="multi-icao">${icao}</div>
                                ${cached.stationIata
                                    ? `<div style="font-size:12px;font-weight:600;color:var(--sub-text);
                                                   font-family:'SF Mono',monospace;">${cached.stationIata}</div>`
                                    : ''}
                            </div>
                            <div style="background:${rulesBg};color:${rulesColor};font-size:12px;font-weight:900;padding:3px 9px;border-radius:5px;letter-spacing:0.5px;">${rules}</div>
                            <div class="dash-age" style="color:${ageColor};">${ageMin > 60 ? '⚠️ ' : ''}${ageMin}m ago</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;flex:none;">
                            ${_dashStarBtnHtml(icao)}
                            ${_dashFolderBtnHtml(icao)}
                            <div class="multi-remove" onclick="event.stopPropagation();removeMultiAirport('${icao}')">×</div>
                        </div>
                    </div>
                    <div style="background:rgba(255,255,255,0.04);border-radius:6px;padding:10px;font-family:'SF Mono',monospace;font-size:12px;color:#e0e0e0;line-height:1.6;word-break:normal;overflow-wrap:anywhere;white-space:pre-wrap;margin-top:6px;">${formatRawMetar(rawMetar)}</div>

                    <!-- Forecast (TAF) — collapsed by default; loads on first expand -->
                    ${_dashTafRowHTML(icao, cached)}
                </div>`;
        }

        /**
         * Returns the worst flight category found in a cached TAF string.
         * Priority: LIFR > IFR > MVFR > VFR
         * Falls back to 'VFR' (green) if TAF not available or unparseable.
         */
        function tafRulesSummary(icao) {
            const cacheKey = `cache_/api/weather?type=taf&station=${icao}`;
            const priority = { LIFR: 4, IFR: 3, MVFR: 2, VFR: 1 };
            try {
                const raw = localStorage.getItem(cacheKey);
                if (!raw) return { initial: null, worst: null };
                const taf = JSON.parse(raw);
                const forecasts = (taf?.data?.forecast || []).filter(f => f.flight_rules);
        
                if (forecasts.length === 0) return { initial: null, worst: null };
        
                const initial = forecasts[0].flight_rules;
                let worst = initial;
        
                for (const f of forecasts) {
                    const rules = f.flight_rules || 'VFR';
                    if ((priority[rules] || 0) > (priority[worst] || 0)) {
                        worst = rules;
                    }
                }
        
                return { initial, worst };
            } catch(e) {
                return { initial: null, worst: null };
            }
        }
    
        function renderDetailedCardHTML(icao, cached) {
            const m          = cached.metar;
            const rules      = m.flight_rules || 'UNKN';
            const rulesBg    = { VFR:'var(--success)', MVFR:'var(--mvfr)', IFR:'var(--danger)', LIFR:'var(--lifr)' }[rules] || '#555';
            const rulesColor = rules === 'VFR' ? '#000' : '#fff';
            const ageMin     = Math.floor((Date.now() - new Date(m.time.dt)) / 60000);
            const ageColor   = ageMin > 60 ? 'var(--danger)' : 'var(--success)';
            const ageLabel   = ageMin > 60 ? 'expired' : `${ageMin} min`;
        
            // ── Wind ──
            const isVrb      = m.wind_direction?.repr === 'VRB';
            const dirUnknown = !isVrb && m.wind_direction?.value == null;   // not reported: not 000°
            const windDirRaw = (isVrb || dirUnknown) ? 0 : m.wind_direction.value;
            const windSpd    = windToKt(m.wind_speed?.value ?? 0, m.units?.wind_speed) ?? 0;   // knots (a m/s METAR was labelled kt before)
            const windGust   = windToKt(m.wind_gust?.value ?? null, m.units?.wind_speed);
            const isCalm     = windSpd === 0;
            const windDirStr = isCalm ? 'CALM' : isVrb ? 'VRB' : dirUnknown ? 'N/A' : String(windDirRaw).padStart(3,'0') + '°';
            const arrowRot   = (windDirRaw + 180) % 360;   // points toward source
        
            const arrowSvg = (!isCalm && !isVrb && !dirUnknown) ? `
                <svg width="16" height="16" viewBox="0 0 20 20"
                     style="flex-shrink:0;transform:rotate(${arrowRot}deg);margin-right:4px;margin-top:2px;">
                    <polygon points="10,1 5,17 10,13 15,17" fill="#ff453a"/>
                </svg>` : '';
        
            // ── Visibility ──
            const vis = formatVisDisplay(visToSM(m.visibility?.value, m.units?.visibility), m.units?.visibility === 'sm' || !m.units?.visibility ? m.visibility : null);
        
            // ── Clouds ──
            const cloudStr = metarSky(m).st === 'none' ? 'no cloud data' : decodeCloudLayer(m.clouds);

            // ── Present weather (wx_codes) ──
            const wxCodes = m.wx_codes || [];
            const wxColor = repr => {
                if (/TS/.test(repr))                              return 'var(--danger)';
                if (/FG|FZFG|FZRA|FZDZ|IC|PL|SQ|FC/.test(repr)) return 'var(--warn)';
                if (/SN|SG|GS|GR|BLSN|DRSN/.test(repr))         return '#85B7EB';
                return '#ccc';
            };
            const wxHtml = wxCodes.length > 0
                ? wxCodes.map(wx => `<span style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:${wxColor(wx.repr)};font-size:12px;font-weight:700;padding:1px 6px;border-radius:3px;">${wx.repr}</span>`).join(' ')
                : '';

            // ── Temp / Dew / RH ──
            const temp    = m.temperature?.value;
            const dew     = m.dewpoint?.value;
            const tempStr = formatTempDisplay(temp);
            const dewStr  = formatTempDisplay(dew);
            let rh = '--';
            if (temp != null && dew != null) {
                rh = Math.round(
                    100 * Math.exp((17.625 * dew) / (243.04 + dew))
                        / Math.exp((17.625 * temp) / (243.04 + temp))
                );
            }

            // ── Fog risk (T–Td spread ≤ 3 °C) ──
            const spread  = (temp != null && dew != null) ? temp - dew : null;
            const fogRisk = spread != null && spread <= 3;

            // ── Pressure ──
            const pressStr = formatPressDisplay(m.altimeter?.value);

            // ── Density Altitude ──
            let daStr = '';
            let daWarn = false;
            const elev = cached.stationElevation;
            if (elev != null && temp != null && m.altimeter?.value != null) {
                let qnhHpa = m.altimeter.value;
                if (m.units?.altimeter === 'inHg' || (!m.units?.altimeter && qnhHpa < 200)) qnhHpa *= 33.8639;   // no unit given: values under 200 are inHg
                const pa     = pressureAltitudeFt(elev, qnhHpa);    // keep exact for ISA calc
                const isaT   = 15 - (2 * pa / 1000);
                const da     = Math.round(pa + 120 * (temp - isaT)); // round only final result
                daStr  = `DA ${da.toLocaleString()} ft`;
                daWarn = da > elev + 2000;
            }

            // ── Badges & metadata ──
            const isAuto = !!(m.raw?.includes(' AUTO ') || m.raw?.startsWith('AUTO'));
            const hasTaf = cached.hasTaf;
            const name   = cached.stationName || icao;
            const iata   = cached.stationIata || '';
        
            const badge = (label, bg, color) =>
                `<div style="background:${bg};color:${color};
                             font-size:12px;font-weight:900;
                             padding:3px 0;border-radius:5px;
                             letter-spacing:0.4px;text-align:center;
                             width:44px;">${label}</div>`;
        
            return `
                <div class="multi-card" data-icao="${icao}"
                     onclick="loadMultiAirport('${icao}')"
                     style="padding:12px 14px;">
        
                    <!-- ═══════════════════════════════════════════════════
                         TOP ROW: Airport name (left) · ICAO + delete (right)
                         ═══════════════════════════════════════════════════ -->
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;
                                margin-bottom:10px;gap:8px;">
        
                        <!-- Airport name — scales font to fit, IATA dimmed after -->
                        <div style="flex:1;min-width:0;">
                            <div style="font-size:14px;font-weight:800;color:#fff;
                                        white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                ${name}${iata ? `<span style="font-size:12px;font-weight:600;
                                                               color:var(--sub-text);margin-left:6px;">${iata}</span>` : ''}
                            </div>
                        </div>
        
                        <!-- ICAO + star + folder + delete -->
                        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                            <div style="font-size:14px;font-weight:900;font-family:'SF Mono',monospace;
                                        color:#fff;letter-spacing:1px;">${icao}</div>
                            ${_dashStarBtnHtml(icao)}
                            ${_dashFolderBtnHtml(icao)}
                            <div class="multi-remove"
                                 onclick="event.stopPropagation();removeMultiAirport('${icao}')">×</div>
                        </div>
                    </div>
        
                    <!-- ═══════════════════════════════════════════════════
                         MAIN ROW: Left column (weather) · Right column (split)
                         ═══════════════════════════════════════════════════ -->
                    <div style="display:flex;gap:8px;">
        
                        <!-- LEFT: wind · vis · clouds -->
                        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;">
        
                            <div style="display:flex;align-items:flex-start;">
                                ${arrowSvg}
                                <div>
                                    <span style="font-size:17px;font-weight:800;color:#fff;">${windDirStr}</span>
                                    ${!isCalm ? `
                                    <span style="font-size:15px;font-weight:700;color:#fff;margin-left:4px;">${windSpd}</span>
                                    <span style="font-size:12px;color:var(--sub-text);"> kt</span>
                                    ${windGust
                                        ? `<span style="font-size:12px;font-weight:800;
                                                      color:var(--danger);margin-left:3px;">G${windGust}</span>`
                                        : ''}
                                    ` : ''}
                                </div>
                            </div>
        
                            <div style="font-size:12px;color:#bbb;margin-top:2px;">${vis}</div>
                            <div style="font-size:12px;color:#bbb;">${cloudStr}</div>
                            ${wxHtml ? `<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:3px;">${wxHtml}</div>` : ''}
                            ${fogRisk ? `<div style="font-size:12px;font-weight:700;color:var(--warn);margin-top:2px;">🌫 Fog risk</div>` : ''}

                        </div>
        
                        <!-- RIGHT: two sub-columns -->
                        <div style="display:flex;gap:10px;align-items:flex-start;flex-shrink:0;">
        
                            <!-- RIGHT-LEFT sub-column: numbers stacked -->
                            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;">
                                <div style="font-size:19px;font-weight:700;color:#fff;line-height:1;">${tempStr}</div>
                                <div style="font-size:12px;color:var(--sub-text);">${dewStr} ${rh !== '--' ? rh+'%' : ''}</div>
                                <div style="font-size:12px;color:var(--sub-text);font-family:'SF Mono',monospace;">${pressStr}</div>
                                ${daStr ? `<div style="font-size:12px;font-weight:700;color:${daWarn ? 'var(--warn)' : 'var(--sub-text)'};font-family:'SF Mono',monospace;">${daStr}</div>` : ''}
                                <div style="font-size:13px;font-weight:800;color:${ageColor};margin-top:2px;">${ageLabel}</div>
                            </div>
        
                            <!-- RIGHT-RIGHT sub-column: badges only -->
                            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                                ${badge(rules, rulesBg, rulesColor)}
                                ${hasTaf ? (() => {
                                    const { initial, worst } = tafRulesSummary(icao);
                                    if (!initial) return '';
                                
                                    const bgMap    = { VFR: 'var(--success)', MVFR: 'var(--mvfr)', IFR: 'var(--danger)', LIFR: 'var(--lifr)' };
                                    const colorMap = { VFR: '#000', MVFR: '#fff', IFR: '#fff', LIFR: '#fff' };
                                
                                    const initBg    = bgMap[initial]  || '#555';
                                    const initColor = colorMap[initial] || '#fff';
                                
                                    // Single pill — same initial and worst condition
                                    if (initial === worst) {
                                        return `
                                            <div style="display:flex;border-radius:5px;overflow:hidden;width:44px;
                                                        font-size:12px;font-weight:900;letter-spacing:0.4px;">
                                                <div style="flex:1;background:${initBg};color:${initColor};
                                                            text-align:center;padding:3px 0;">TAF</div>
                                            </div>`;
                                    }
                                
                                    // Split pill — initial on top, worst below (side by side they no longer fit at 12 px)
                                    const worstBg    = bgMap[worst]  || '#555';
                                    const worstColor = colorMap[worst] || '#fff';
                                
                                    return `
                                        <div title="TAF: ${initial} initially → ${worst} worst"
                                             style="display:flex;flex-direction:column;border-radius:5px;overflow:hidden;
                                                    font-size:12px;font-weight:900;letter-spacing:0.2px;width:44px;">
                                            <div style="background:${initBg};color:${initColor};
                                                        text-align:center;padding:2px 0 1px;line-height:1.2;">
                                                ${initial}
                                            </div>
                                            <div style="height:1px;background:rgba(0,0,0,0.3);"></div>
                                            <div style="background:${worstBg};color:${worstColor};
                                                        text-align:center;padding:1px 0 2px;line-height:1.2;">
                                                ${worst}
                                            </div>
                                        </div>`;
                                })() : ''}
                                ${isAuto ? badge('AUTO', '#555', '#f2f2f7')   : ''}
                            </div>

                        </div>
                    </div>

                    <!-- Forecast (TAF) — collapsed by default; loads on first expand -->
                    ${_dashTafRowHTML(icao, cached)}

                </div>`;
        }
        function loadMultiAirport(icao) {
            if (_dashArrange) return;   // arranging: a tap doesn't open the airport
            document.getElementById('icao').value = icao;
            loadData();
            const enabled = document.getElementById('toggleMultiDashboard')?.checked;
            setTab(enabled ? 'weather' : 'metar');
            showToast(`Loading ${icao}...`);
        }

// ================================================================
        // FIRST-USE ONBOARDING
        // ================================================================
        function showOnboarding() {
            if (localStorage.getItem('efb_onboarded')) return;
            setTimeout(() => {
                document.getElementById('onboardingModal')?.classList.add('active');
            }, 700);
        }

        function dismissOnboarding() {
            localStorage.setItem('efb_onboarded', 'true');
            document.getElementById('onboardingModal')?.classList.remove('active');
        }

        // 5.24.0: after a user saves their default airport, suggest the Dashboard once (if it's off).
        // "Turn on" switches it on and, if the list is empty, adds the default airport as the first card.
        let _dashTipIcao = '';
        function suggestDashboard(icao) {
            if (document.getElementById('toggleMultiDashboard')?.checked) return;
            try { if (localStorage.getItem('efb_dash_tip')) return; localStorage.setItem('efb_dash_tip', String(Date.now())); } catch (e) { return; }
            _dashTipIcao = String(icao || '').toUpperCase();
            const ap = document.getElementById('dashTipIcao'); if (ap) ap.textContent = _dashTipIcao || 'your airport';
            setTimeout(() => document.getElementById('dashTipModal')?.classList.add('active'), 1200);
        }
        function closeDashTip() { document.getElementById('dashTipModal')?.classList.remove('active'); }
        async function acceptDashTip() {
            closeDashTip();
            const t = document.getElementById('toggleMultiDashboard'); if (!t) return;
            t.checked = true;
            await toggleMultiDashboard();
            if (_dashTipIcao && multiAirports.length === 0) {
                multiAirports = [_dashTipIcao];
                await saveMultiAirports();
                renderMultiDashboard();
                refreshMultiData();
            }
        }

        function closeOnboardingAndGo(tab, targetId) {
            dismissOnboarding();
            // 5.44.0: on first run this card sits on top of the Welcome overlay; close that too, or the page
            // we open stays hidden under it.
            const wo = document.getElementById('welcomeOverlay');
            if (wo && !wo.classList.contains('hidden')) dismissWelcomeOverlay();
            if (tab === 'settings') openSettingsPage(null, document.getElementById(targetId));   // 5.44.0: Settings controls live on pages (5.61.0: in the hub)
            else { try { closeSettingsHub(); } catch (e) {} setTab(tab); }
            setTimeout(() => {
                const el = document.getElementById(targetId);
                if (!el) return;
                // A toggle's checkbox is invisible (0x0): ring the visible switch instead.
                const hl = (el.offsetWidth ? null : el.closest('.toggle-switch')?.querySelector('.toggle-slider')) || el;
                hl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.focus?.({ preventScroll: true });
                // Brief blue glow to highlight the target element
                const prev = hl.style.boxShadow;
                hl.style.transition = 'box-shadow 0.3s';
                hl.style.boxShadow = '0 0 0 3px var(--accent)';
                setTimeout(() => { hl.style.boxShadow = prev; }, 2200);
            }, 350);
        }
    

    

        // ================================================================
        // SETTINGS & HELP HUB (5.61.0): replaces the SETTINGS and HELP tabs. The gear at the end of the tab bar opens it
        // (a full-screen sheet on a phone, a centred panel from 700px). The list groups the old Settings pages (markup and ids
        // unchanged, they just live in #settingsHub now) plus the User guide, What's new, Report a problem and About.
        //   openSettingsHub() / closeSettingsHub()   open on the list / close (Done, Esc, backdrop)
        //   openSettingsPage(id, focusEl?)           open the hub on a page, optionally scroll/focus an element in it
        //   closeSettingsPage()                      back to the list (also the browser/Android Back: one history entry per level)
        //   renderSettingsHome()                     refresh the dynamic subtitles/badge (runs every time the list is shown)
        // setTab('settings') and setTab('help') still work: they open the hub (help = the User guide page).
        // ================================================================
        let _setPage = null;        // id of the open page, null = the list
        let _hubOpen = false;
        let _hubHist = 0;           // history entries this hub pushed (1 = hub, 2 = hub + page)
        let _hubFrom = null;        // element that had focus when the hub opened
        let _setFinish = null;      // completes a running slide at once
        let _setSilent = 0;         // popstate events caused by our own history.go()/back() that must be ignored
        const SET_SLIDE_MS = 240;
        const SET_ALIAS = { help: 'about', settings: null };   // 5.44.0 name of the Help & app page -> its 5.61.0 home (the rest of it is 'tools')

        function _setEl(id) { return document.getElementById(id); }
        function _setReduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
        function _setScrollTop() {
            const sc = _setEl('hubBody'); if (sc) sc.scrollTop = 0;
        }

        function renderSettingsHome() {
            const ver = window.APP_VERSION || '';
            const txt = {
                weather: 'Units, time zone, safety alerts, live weather',
                airports: 'Default airport, favourites, preferred runway',
                dashboard: 'Multi-airport cards, card style, groups',
                look: 'Theme, aircraft, runway, swipe feel, tabs',
                tools: 'Abbreviation search, update, reset',
                account: 'Cloud backup, API usage, reinstalling the app',
                guide: 'Search help topics for every feature',
                whatsnew: 'Version history of every release',
                report: 'Wrong data, something broken, or an idea',
                about: 'METAR GO' + (ver ? ' v' + ver : '') + ' · Training Edition'
            };
            Object.keys(txt).forEach(k => { const el = _setEl('setSum-' + k); if (el) el.textContent = txt[k]; });
            renderSettingsBadge();
        }

        /** Mirror the "My reports" / wishes unread badge onto the About row (that is where My reports lives). */
        function renderSettingsBadge() {
            const dst = _setEl('setRowBadge-about');
            if (!dst) return;
            const txt = ['myReportsBadge', 'wishInboxBadge'].map(_setEl).filter(b => b && !b.hidden && b.textContent.trim()).map(b => b.textContent.trim());   // report replies, new wishes (5.57.0)
            dst.textContent = txt.join(' · ');
            dst.hidden = !txt.length;
        }

        function _settingsOnPageOpen(id) {
            if (id === 'about') {
                const link = _setEl('adminConsoleLink');
                if (link) link.hidden = !window._isAdminSession;   // read the flag only
                const v = _setEl('setVersion');
                if (v) v.textContent = 'METAR GO v' + (window.APP_VERSION || '');
            }
        }

        // ── Search: rows filter live on title + subtitle + a keyword list built from the page's own labels ──
        const _HUB_STATIC_KW = {
            whatsnew: 'release notes changelog updates new features version history what is new',
            report: 'report problem bug feedback wrong data broken idea wish suggestion contact my reports'
        };
        function _hubNorm(t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
        /** Keywords for one page row: the label text of everything on that page (headings, labels, folds, buttons, options). */
        function _hubKeywords(id) {
            const pg = _setEl('setPage-' + id);
            if (!pg) return _HUB_STATIC_KW[id] || '';
            const seen = new Set();
            pg.querySelectorAll('.set-page-title, .section-title, .conv-lbl, .sf-title, label, summary, button, option, h3, .help-section-title, .help-q, .tabpref-row > div:first-child, [aria-label]').forEach(el => {
                const t = _hubNorm(el.tagName === 'OPTION' || !el.getAttribute('aria-label') ? el.textContent : el.getAttribute('aria-label'));
                if (t && t.length < 90) seen.add(t);
            });
            return [...seen].join(' | ');
        }
        function _hubBuildKeywords() {
            document.querySelectorAll('#hubGroups .set-row').forEach(r => { r.dataset.kw = _hubKeywords(r.dataset.page) || _HUB_STATIC_KW[r.dataset.page] || ''; });
        }
        function hubFilter(q) {
            q = _hubNorm(q);
            const words = q.split(' ').filter(Boolean);
            const inp = _setEl('hubSearch'), clr = _setEl('hubSearchClear');
            if (clr) clr.hidden = !(inp && inp.value);
            let shown = 0;
            document.querySelectorAll('#hubGroups .set-row').forEach(r => {
                const hay = _hubNorm((r.querySelector('.set-rn') || {}).textContent + ' ' + (r.querySelector('.set-rs') || {}).textContent + ' ' + (r.dataset.kw || ''));
                const hit = words.every(w => hay.includes(w));
                r.hidden = !hit;
                if (hit) shown++;
            });
            document.querySelectorAll('#hubGroups .set-list').forEach(l => {
                const any = !!l.querySelector('.set-row:not([hidden])');
                l.hidden = !any;
                const h = l.previousElementSibling; if (h && h.classList.contains('hub-gh')) h.hidden = !any;
            });
            const none = _setEl('hubEmpty'); if (none) none.hidden = shown > 0;
            return shown;
        }

        function _hubView() { const p = _setEl('hubPanel'); if (p) p.dataset.view = _setPage ? 'page' : 'list'; const b = _setEl('hubBackLink'); if (b) b.hidden = !_setPage; }

        function _setHideNow(id) {
            const pg = id && _setEl('setPage-' + id);
            if (pg) { pg.hidden = true; pg.className = 'set-page'; pg.style.cssText = ''; }
        }

        function _setShow(id, animate) {
            if (_setFinish) _setFinish();
            const home = _setEl('setHome'), page = _setEl('setPage-' + id);
            if (!home || !page) return;
            const prev = _setPage;
            if (prev && prev !== id) _setHideNow(prev);
            _setPage = id;
            _hubView();
            _settingsOnPageOpen(id);
            _setScrollTop();
            const done = () => {
                _setFinish = null;
                page.className = 'set-page'; home.className = 'set-home';
                home.hidden = true;
                try { _setEl('setTitle-' + id).focus({ preventScroll: true }); } catch (e) {}
            };
            page.hidden = false;
            if (!animate || _setReduced() || prev) { done(); return; }
            page.className = 'set-page set-abs set-off-r';
            void page.offsetWidth;
            page.className = 'set-page set-abs set-tr';
            home.className = 'set-home set-tr set-off-l';
            _setFinish = done;
            setTimeout(() => { if (_setFinish === done) done(); }, SET_SLIDE_MS + 30);
        }

        function _setClose(animate) {
            if (_setFinish) _setFinish();
            const id = _setPage; if (!id) return;
            const anim = animate === true;
            const home = _setEl('setHome'), page = _setEl('setPage-' + id);
            _setPage = null;
            _hubView();
            renderSettingsHome();
            home.hidden = false;
            _setScrollTop();
            const row = _setEl('setRow-' + id);
            const done = () => {
                _setFinish = null;
                home.className = 'set-home';
                _setHideNow(id);
                if (animate !== 'quiet') { try { row && row.focus({ preventScroll: true }); } catch (e) {} }
            };
            if (!anim || _setReduced() || !page) { done(); return; }
            page.className = 'set-page set-abs';
            home.className = 'set-home set-off-l';
            void home.offsetWidth;
            page.className = 'set-page set-abs set-tr set-off-r';
            home.className = 'set-home set-tr';
            _setFinish = done;
            setTimeout(() => { if (_setFinish === done) done(); }, SET_SLIDE_MS + 30);
        }

        /** Show the hub on its list (no history, no focus rules: the callers add those). */
        function _hubShow() {
            const hub = _setEl('settingsHub'); if (!hub) return false;
            if (_hubOpen) return true;
            _hubOpen = true;
            _hubFrom = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
            hub.hidden = false;
            document.documentElement.classList.add('hub-open');
            const g = _setEl('hubBtn'); if (g) { g.classList.add('active'); g.setAttribute('aria-expanded', 'true'); }
            const home = _setEl('setHome'); if (home) { home.hidden = false; home.className = 'set-home'; }
            const inp = _setEl('hubSearch'); if (inp) inp.value = '';
            renderSettingsHome();
            _hubBuildKeywords();
            hubFilter('');
            _setScrollTop();
            return true;
        }

        function openSettingsHub() {
            if (_hubOpen) { if (_setPage) { _setClose('quiet'); if (history.state && history.state.setPage) { _setSilent++; _hubHist = 1; history.back(); } } return; }
            if (!_hubShow()) return;
            try { history.pushState({ hub: 1 }, ''); _hubHist = 1; } catch (e) { _hubHist = 0; }
            try { _setEl('hubTitle').focus({ preventScroll: true }); } catch (e) {}
        }

        /** Close the hub (Done, Esc, backdrop). The tab behind is whatever was showing: nothing changes there. */
        function closeSettingsHub() {
            if (!_hubOpen) return;
            if (_setFinish) _setFinish();
            if (_setPage) _setClose('quiet');
            _hubOpen = false;
            const hub = _setEl('settingsHub'); if (hub) hub.hidden = true;
            document.documentElement.classList.remove('hub-open');
            const g = _setEl('hubBtn'); if (g) { g.classList.remove('active'); g.setAttribute('aria-expanded', 'false'); }
            const n = _hubHist; _hubHist = 0;
            if (n > 0 && history.state && history.state.hub) { _setSilent++; try { history.go(-n); } catch (e) { _setSilent--; } }
            const back = g || _hubFrom;
            try { if (back && back.focus) back.focus({ preventScroll: true }); } catch (e) {}
            _hubFrom = null;
        }

        /** Open a page of the hub. id: weather | airports | dashboard | look | tools | account | guide | about ('help' = about). Empty/null: found from focusEl, else the list. */
        function openSettingsPage(id, focusEl) {
            const fe = typeof focusEl === 'string' ? document.querySelector(focusEl) : focusEl;
            if (id && Object.prototype.hasOwnProperty.call(SET_ALIAS, id)) id = SET_ALIAS[id];
            if (!id && fe && fe.closest) { const pg = fe.closest('.set-page'); if (pg) id = pg.dataset.page; }
            if (!id || !_setEl('setPage-' + id)) id = null;
            const wasHub = _hubOpen, wasOpen = _setPage;
            if (!_hubShow()) return;
            if (!wasHub) { try { history.pushState({ hub: 1 }, ''); _hubHist = 1; } catch (e) { _hubHist = 0; } }
            if (!id) { if (_setPage) _setClose(false); if (!wasHub) { try { _setEl('hubTitle').focus({ preventScroll: true }); } catch (e) {} } return; }
            try {
                if (wasOpen || (history.state && history.state.setPage)) history.replaceState({ hub: 1, setPage: id }, '');
                else { history.pushState({ hub: 1, setPage: id }, ''); _hubHist = Math.max(_hubHist, 1) + 1; }
            } catch (e) {}
            _setShow(id, !wasOpen && wasHub);
            if (id === 'look') { try { renderSwipeFeel(); } catch (e) {} }
            if (fe) {
                const reveal = () => {
                    try {
                        if (fe.tagName === 'DETAILS') fe.open = true;
                        const inner = fe.closest && fe.closest('details'); if (inner && !inner.open) inner.open = true;
                        fe.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    } catch (e) {}
                };
                setTimeout(reveal, (wasOpen || !wasHub || _setReduced()) ? 30 : SET_SLIDE_MS + 60);
            }
        }

        /** "‹ Settings & Help": back to the list. */
        function closeSettingsPage() {
            if (!_setPage) return;
            if (history.state && history.state.setPage) { history.back(); return; }   // popstate handler closes it
            _setClose(true);
        }

        /** HELP → What's new: the User guide with the version history open. */
        function openHubWhatsNew() {
            openSettingsPage('guide');
            const inp = _setEl('helpSearch');
            if (inp && inp.value) { inp.value = ''; try { filterHelp(''); } catch (e) {} }
            const sec = _setEl('helpWhatsNewSection');
            if (sec) {
                document.querySelectorAll('.help-section.open').forEach(x => { if (x !== sec) x.classList.remove('open'); });
                sec.classList.add('open');
                setTimeout(() => { try { sec.scrollIntoView({ block: 'start' }); } catch (e) {} }, 60);
            }
        }
        /** HELP → Report a problem: the existing report sheet, on top of the hub. */
        function openHubReport() { if (typeof openReport === 'function') openReport(); }

        window.addEventListener('popstate', e => {
            if (_setSilent > 0) { _setSilent--; return; }
            const st = e.state;
            if (st && st.hub) {   // one of our entries (Back from a page, or Forward)
                if (!_hubOpen) _hubShow();
                if (st.setPage && _setEl('setPage-' + st.setPage)) {
                    _hubHist = 2;
                    if (st.setPage !== _setPage) { if (_setPage) _setHideNow(_setPage); _setShow(st.setPage, false); }
                    return;
                }
                _hubHist = 1;
                if (_setPage) _setClose(true);
                return;
            }
            if (_hubOpen) { _hubHist = 0; closeSettingsHub(); }   // an entry that is not ours: the hub is over
        });
        try { if (history.state && (history.state.hub || history.state.setPage)) history.replaceState(null, ''); } catch (e) {}   // a reload keeps the old entry: drop its marker

        document.addEventListener('keydown', e => {
            if (!_hubOpen) return;
            if (e.key === 'Escape') {
                if (e.defaultPrevented) return;   // the guide's own search field clears itself on Esc
                // a dialog opened from the hub (report sheet, What's New, in-app browser ...) takes Esc first
                if (document.querySelector('.rp-ov, .wp-ov, .modal-overlay.active')) return;
                const inp = _setEl('hubSearch');
                if (inp && document.activeElement === inp && inp.value) { inp.value = ''; hubFilter(''); e.preventDefault(); return; }
                e.preventDefault(); closeSettingsHub(); return;
            }
            if (e.key === 'Tab') {   // keep keyboard focus inside the panel
                if (document.querySelector('.rp-ov, .wp-ov, .modal-overlay.active')) return;
                const f = [...document.querySelectorAll('#hubPanel button, #hubPanel input, #hubPanel select, #hubPanel textarea, #hubPanel summary, #hubPanel a[href], #hubPanel [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
                if (!f.length) return;
                const first = f[0], last = f[f.length - 1];
                if (e.shiftKey && (document.activeElement === first || !document.getElementById('hubPanel').contains(document.activeElement))) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        });
        (function wireHub() {
            const setup = () => {
                const hub = _setEl('settingsHub'), inp = _setEl('hubSearch'), clr = _setEl('hubSearchClear');
                if (!hub || hub._wired) return;
                hub._wired = true;
                hub.addEventListener('click', e => { if (e.target === hub) closeSettingsHub(); });   // backdrop (desktop panel)
                if (inp) inp.addEventListener('input', () => hubFilter(inp.value));
                if (clr) clr.addEventListener('click', () => { inp.value = ''; hubFilter(''); inp.focus(); });
                // swipe right inside a page goes back to the list (the tabs behind never move: blocked() ignores the hub)
                let sx = 0, sy = 0, on = false;
                hub.addEventListener('touchstart', e => { on = !!_setPage && e.touches.length === 1 && !e.target.closest('input[type="range"], .wa-scroll, [data-noswipe]'); sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
                hub.addEventListener('touchend', e => {
                    if (!on) return; on = false;
                    const dx = e.changedTouches[0].clientX - sx, dy = Math.abs(e.changedTouches[0].clientY - sy);
                    if (dx > 80 && dy < 50) closeSettingsPage();
                }, { passive: true });
            };
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
        })();
        window.openSettingsHub = openSettingsHub;
        window.closeSettingsHub = closeSettingsHub;
        window.openSettingsPage = openSettingsPage;
        window.closeSettingsPage = closeSettingsPage;
        window.renderSettingsHome = renderSettingsHome;
        window.openHubWhatsNew = openHubWhatsNew;
        window.openHubReport = openHubReport;
        window.hubFilter = hubFilter;

        // ================================================================
        // TAF TRACK RECORD (5.26.0): each past hour's worst METAR vs the TAF in force then.
        // Data: /api/weather?type=taf_history (AWC, shared cache). Loads only while the card is open.
        // ================================================================
        const TT_COLOR = { hit: '#32d74b', tempo: '#ff9f0a', worse: '#ff453a', better: '#64d2ff' };
        const TT_LABEL = { hit: 'As forecast', tempo: 'Within TEMPO/PROB', worse: 'Worse than forecast', better: 'Better than forecast' };
        const _tt = { icao: null, data: null, loading: false, timer: null, sel: null, err: null, at: 0, req: 0 };

        function tafTrackOpen() { try { return localStorage.getItem('efb_taftrack_open') === 'true'; } catch (e) { return false; } }
        function tafTrackToggle() {
            const on = !tafTrackOpen();
            try { localStorage.setItem('efb_taftrack_open', String(on)); } catch (e) {}
            if (on && Date.now() - _tt.at > 10 * 60e3) _ttLoad();
            renderTafTrack();
        }
        // Called after each TAF load (null = no TAF for this airport: card hidden).
        function tafTrackStation(icao) {
            icao = icao ? String(icao).toUpperCase() : null;
            if (icao !== _tt.icao) {
                clearTimeout(_tt.timer);
                Object.assign(_tt, { icao, data: null, loading: false, sel: null, err: null, at: 0, req: _tt.req + 1 });
            }
            if (icao && tafTrackOpen() && Date.now() - _tt.at > 10 * 60e3) _ttLoad();
            renderTafTrack();
        }
        function tafTrackSel(k) { _tt.sel = _tt.sel === k ? null : k; renderTafTrack(); }

        async function _ttLoad() {
            if (!_tt.icao || _tt.loading) return;
            const icao = _tt.icao, req = _tt.req;
            _tt.loading = true; clearTimeout(_tt.timer);
            renderTafTrack();
            let retry = 0;
            try {
                const code = typeof _getAccessCode === 'function' ? _getAccessCode() : localStorage.getItem('efb_access_code');
                const r = await fetch(`/api/weather?type=taf_history&station=${encodeURIComponent(icao)}`, { headers: code ? { 'x-access-code': code } : {}, cache: 'no-store' });
                const d = r.ok ? await r.json() : null;
                if (req !== _tt.req) return;
                if (d && Array.isArray(d.tafs) && Array.isArray(d.metars)) {
                    _tt.data = d; _tt.err = null; _tt.at = Date.now();
                    if (!d.complete) retry = (d.retry || 2) * 1000;
                } else { _tt.err = r.status === 429 ? 'limit' : 'down'; if (!_tt.data) retry = 60e3; }
            } catch (e) {
                if (req !== _tt.req) return;
                _tt.err = 'down'; if (!_tt.data) retry = 60e3;
            }
            _tt.loading = false;
            if (retry) _tt.timer = setTimeout(() => { if (tafTrackOpen() && req === _tt.req) _ttLoad(); }, retry);
            renderTafTrack();
        }

        // The TAF in force at t: the latest one issued by t whose validity covers t (an AMD replaces the TAF before it).
        function _ttTafAt(tafs, t) {
            let best = null;
            for (const x of tafs) {
                const i = Date.parse(x.issue), f = Date.parse(x.from), e = Date.parse(x.to);
                if (i <= t && f <= t && t < e && (!best || i > Date.parse(best.issue))) best = x;
            }
            return best;
        }
        function _ttAngle(a, b) { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

        // Score every hour of the last 7 days. Returns [{start, res, taf, st, m, obs}] oldest first;
        // res: hit | tempo | worse | better | nometar | notaf. k = 0 is the current (partial) hour.
        function _ttScore(d) {
            const h0 = Math.floor(d.at / 3600e3) * 3600e3;
            const from = Math.max(d.from || 0, h0 - 167 * 3600e3);
            const out = [];
            let mi = 0;
            const ms = d.metars;
            for (let H = from; H <= h0; H += 3600e3) {
                while (mi < ms.length && ms[mi][0] < H) mi++;
                let m = null, mc = null;
                for (let j = mi; j < ms.length && ms[j][0] < H + 3600e3; j++) {
                    const c = _catFrom(ms[j][1], ms[j][2]);
                    if (!m || _CAT_RANK[c] >= _CAT_RANK[mc]) { m = ms[j]; mc = c; }
                }
                const row = { start: H, res: 'nometar', m, obs: mc, taf: null, st: null, wind: null };
                if (m) {
                    const taf = _ttTafAt(d.tafs, m[0]);
                    const st = taf ? tafStateAt(taf.forecast, d.units, new Date(m[0])) : null;
                    row.taf = taf; row.st = st;
                    if (!st) row.res = 'notaf';
                    else {
                        const o = _CAT_RANK[mc], b = _CAT_RANK[st.cat];
                        row.res = o === b ? 'hit' : o < b ? 'better' : (st.temp && _CAT_RANK[st.temp.cat] >= o ? 'tempo' : 'worse');
                        const w = st.wind;
                        if (w && w.spd != null && m[4] != null) {
                            let ok = Math.abs(w.spd - m[4]) <= 10;
                            if (ok && w.dir != null && m[3] != null && w.spd >= 6 && m[4] >= 6) ok = _ttAngle(w.dir, m[3]) <= 30;
                            row.wind = ok;
                        }
                    }
                }
                out.push(row);
            }
            return out;
        }
        function _ttCount(rows) {
            const c = { hit: 0, tempo: 0, worse: 0, better: 0, n: 0, wOk: 0, wN: 0 };
            rows.forEach(r => {
                if (c[r.res] == null) return;
                c[r.res]++; c.n++;
                if (r.wind != null) { c.wN++; if (r.wind) c.wOk++; }
            });
            return c;
        }
        function _ttPct(a, n) { return n ? Math.round(a * 100 / n) : 0; }
        function _ttZ(t) { return fmtHH(t) + tzSuffix(); }
        function _ttDdhh(t) { const p = tzParts(t); return _p2(p.d) + '/' + fmtHM(t, { sep: '' }); }
        function _ttCond(ceil, vis) {
            const c = ceil == null || ceil >= 9999 ? 'no ceiling' : 'ceiling ' + ceil + ' ft';
            const v = vis == null ? '' : ' · vis ' + (vis >= 6 ? '6+' : +(+vis).toFixed(2)) + ' SM';
            return c + v;
        }
        function _ttBar(c) {
            if (!c.n) return '<div class="tt-bar tt-bar-empty"></div>';
            return '<div class="tt-bar">' + ['hit', 'tempo', 'worse', 'better'].filter(k => c[k])
                .map(k => `<span style="width:${c[k] * 100 / c.n}%;background:${TT_COLOR[k]};"></span>`).join('') + '</div>';
        }

        function _ttBody() {
            const d = _tt.data;
            if (!d) {
                if (_tt.err) return `<div class="tt-msg">${_tt.err === 'limit' ? 'Hourly lookup limit reached — try again after it resets.' : 'Couldn’t load past TAFs right now. Trying again in a minute.'}</div>`;
                return '<div class="tt-msg">Loading past TAFs and METARs…</div>';
            }
            if (!d.tafs.length && d.complete) return `<div class="tt-msg">No past TAFs found for ${escHtml(d.icao)}.</div>`;
            const rows = _ttScore(d);
            const day = rows.slice(-24);
            const c24 = _ttCount(day), c7 = _ttCount(rows);
            const n0 = rows.length - 24;
            let h = '';
            // 24-hour strip: TAF row, METAR row, result row
            const cell = (r, k) => {
                const sel = _tt.sel === k ? ' tt-sel' : '';
                const tc = r.st ? _CAT_COLOR[r.st.cat] : 'transparent';
                const tmp = r.st && r.st.temp ? `box-shadow:inset 0 -4px 0 ${_CAT_COLOR[r.st.temp.cat]};` : '';
                const oc = r.obs ? _CAT_COLOR[r.obs] : 'transparent';
                const rc = TT_COLOR[r.res] || '#3a3a3c';
                return `<div class="tt-col${sel}" onclick="tafTrackSel(${k})" title="${_ttZ(r.start)}">
                    <div class="tt-c" style="background:${tc};${tmp}"></div>
                    <div class="tt-c" style="background:${oc};"></div>
                    <div class="tt-r" style="background:${rc};"></div></div>`;
            };
            h += '<div class="tt-strip"><div class="tt-lbls"><div>TAF</div><div>METAR</div><div></div></div><div class="tt-grid">' + day.map((r, i) => cell(r, n0 + i)).join('') + '</div></div>';
            h += '<div class="tt-axis">' + day.map((r, i) => `<span>${i % 6 === 0 ? _ttZ(r.start) : ''}</span>`).join('') + '</div>';
            // Selected hour
            const s = _tt.sel != null ? rows[_tt.sel] : null;
            if (s) {
                let t = `<div class="tt-det-h">${_ttZ(s.start)}–${_ttZ(s.start + 3600e3)} · <span style="color:${TT_COLOR[s.res] || 'var(--sub-text)'};">${TT_LABEL[s.res] || (s.res === 'notaf' ? 'No TAF in force' : 'No METAR')}</span></div>`;
                if (s.st) t += `<div><b style="color:${_CAT_COLOR[s.st.cat]};">TAF ${s.st.cat}</b> ${_ttCond(s.st.ceil, s.st.vis)}${s.st.temp ? ` · <b style="color:${_CAT_COLOR[s.st.temp.cat]};">${escHtml(s.st.temp.type)} ${s.st.temp.cat}</b>` : ''} <span class="tt-dim">(issued ${_ttDdhh(Date.parse(s.taf.issue))})</span></div>`;
                if (s.m) t += `<div><b style="color:${_CAT_COLOR[s.obs]};">METAR ${s.obs}</b> ${_ttCond(s.m[1], s.m[2])}</div><div class="tt-raw">${escHtml(s.m[6])}</div>`;
                h += `<div class="tt-det">${t}</div>`;
            }
            h += `<div class="tt-line"><b>Last 24 h:</b> ${c24.n ? `as forecast ${c24.hit} h · within TEMPO ${c24.tempo} h · <span style="color:${TT_COLOR.worse};">worse ${c24.worse} h</span> · better ${c24.better} h` : 'no hours to score yet'}</div>`;
            h += '<div class="tt-legend">' + ['hit', 'tempo', 'worse', 'better'].map(k => `<span><i style="background:${TT_COLOR[k]};"></i>${TT_LABEL[k]}</span>`).join('') + '</div>';
            // 7-day summary
            h += `<div class="tt-sub">7-DAY SUMMARY</div>`;
            if (c7.n) {
                h += `<div class="tt-line"><b style="color:${TT_COLOR.hit};">${_ttPct(c7.hit + c7.tempo, c7.n)}%</b> of ${c7.n} h as forecast or within TEMPO · <span style="color:${TT_COLOR.worse};">worse ${_ttPct(c7.worse, c7.n)}%</span> · better ${_ttPct(c7.better, c7.n)}%${c7.wN ? ` · wind within 30°/10 kt ${_ttPct(c7.wOk, c7.wN)}%` : ''}</div>`;
                const days = {};
                rows.forEach(r => { const q = tzParts(r.start), k = q.y + '-' + _p2(q.mo) + '-' + _p2(q.d); (days[k] = days[k] || []).push(r); });
                h += '<div class="tt-days">' + Object.keys(days).sort().reverse().map(k => {
                    const c = _ttCount(days[k]);
                    const lbl = fmtDay(days[k][0].start) + ' ' + k.slice(8);
                    return `<div class="tt-day"><span class="tt-dl">${lbl}</span>${_ttBar(c)}<span class="tt-dp">${c.n ? _ttPct(c.hit + c.tempo, c.n) + '%' : '–'}</span></div>`;
                }).join('') + '</div>';
            } else h += '<div class="tt-msg">No hours with both a TAF and a METAR yet.</div>';
            if (!d.complete) h += `<div class="tt-msg">Loading older TAFs… (${d.missing} left)</div>`;
            h += '<div class="tt-foot">Each hour’s worst METAR vs the TAF in force then (flight category; wind check uses the base forecast). An amendment replaced within 3 h may be missed. Not official verification. Source: aviationweather.gov.</div>';
            return h;
        }

        function renderTafTrack() {
            const els = ['tafTrack', 'tafTrack2'].map(id => document.getElementById(id)).filter(Boolean);
            if (!els.length) return;
            if (!_tt.icao) { els.forEach(e => { e.style.display = 'none'; e.innerHTML = ''; }); return; }
            const open = tafTrackOpen();
            let sum = '';
            if (_tt.data) { try { const c = _ttCount(_ttScore(_tt.data).slice(-24)); if (c.n) sum = `24 h: ${c.hit + c.tempo}/${c.n} as forecast`; } catch (e) {} }
            const head = `<div class="tt-head" onclick="tafTrackToggle()"><span>📊 TAF TRACK RECORD</span><span class="tt-hs">${sum}${_tt.loading ? ' …' : ''} ${open ? '▾' : '▸'}</span></div>`;
            let html = head;
            if (open) { try { html += _ttBody(); } catch (e) { console.warn('[TAF track]', e); html += '<div class="tt-msg">Couldn’t score this airport’s TAFs.</div>'; } }
            els.forEach(e => { e.style.display = ''; e.innerHTML = html; });
        }

// ── Help search (5.44.0) ─────────────────────────────────────────────────────────────────────
// filterHelp(q): hides help items / sections that do not contain every word of q, marks the hits (text nodes only),
// and writes the count (or a "Report a problem" prompt) to #helpSearchStatus. An empty q restores the guide.
let _helpHadQuery = false;
function _helpWordPattern(w) {
    return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/favou?rite/g, 'favou?rite').replace(/colou?r/g, 'colou?r');
}
function _helpUnmark(root) {
    root.querySelectorAll('mark.help-hit').forEach(m => { const p = m.parentNode; m.replaceWith(document.createTextNode(m.textContent)); p.normalize(); });
}
function _helpMark(el, re) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    nodes.forEach(n => {
        const txt = n.nodeValue; re.lastIndex = 0;
        let m, last = 0, frag = null;
        while ((m = re.exec(txt)) !== null) {
            if (!m[0]) { re.lastIndex++; continue; }
            frag = frag || document.createDocumentFragment();
            if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
            const mk = document.createElement('mark'); mk.className = 'help-hit'; mk.textContent = m[0]; frag.appendChild(mk);
            last = m.index + m[0].length;
        }
        if (frag) { if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last))); n.parentNode.replaceChild(frag, n); }
    });
}
function filterHelp(q) {
    const tab = document.getElementById('helpGuide');
    if (!tab) return;
    const status = document.getElementById('helpSearchStatus');
    const clearBtn = document.getElementById('helpSearchClear');
    const whatsNew = document.getElementById('helpWhatsNewSection');
    const sections = [...tab.querySelectorAll('.help-section')];
    const items = [...tab.querySelectorAll('.help-item')];
    _helpUnmark(tab);
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (clearBtn) clearBtn.hidden = !String(q || '').length;
    if (!words.length) {
        items.forEach(i => { i.hidden = false; });
        sections.forEach(s => { s.hidden = false; });
        tab.classList.remove('help-searching');
        if (status) status.textContent = '';
        _helpHadQuery = false;
        return;
    }
    const res = words.map(w => new RegExp(_helpWordPattern(w), 'i'));
    const all = t => res.every(r => r.test(t));
    tab.classList.add('help-searching');
    if (whatsNew) whatsNew.hidden = true;
    let count = 0, first = null;
    sections.forEach(sec => {
        if (sec === whatsNew) return;
        const title = sec.querySelector('.help-section-title');
        const titleHit = !!title && all(title.textContent);
        let any = false;
        sec.querySelectorAll('.help-item').forEach(it => {
            const show = titleHit || all(it.textContent);
            it.hidden = !show;
            if (show) { any = true; count++; if (!first) first = it; }
        });
        sec.hidden = !any;
    });
    // items outside any non-What's-New section (none today) and What's-New items stay out of the count
    whatsNew && whatsNew.querySelectorAll('.help-item').forEach(it => { it.hidden = false; });
    const hl = new RegExp(words.map(_helpWordPattern).join('|'), 'gi');
    tab.querySelectorAll('.help-item:not([hidden])').forEach(it => {
        if (whatsNew && whatsNew.contains(it)) return;
        it.querySelectorAll('.help-q, .help-a').forEach(el => _helpMark(el, hl));
    });
    if (status) {
        status.textContent = '';
        if (count) status.textContent = count + (count === 1 ? ' answer' : ' answers');
        else {
            status.appendChild(document.createTextNode('No answers for \u201C' + String(q).trim() + '\u201D.'));
            const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Report a problem';
            b.addEventListener('click', () => { if (typeof openReport === 'function') openReport(); });
            status.appendChild(b);
        }
    }
    if (first && !_helpHadQuery) first.scrollIntoView({ block: 'start' });
    _helpHadQuery = true;
}
(function initHelpSearch() {
    const setup = () => {
        const inp = document.getElementById('helpSearch'), clr = document.getElementById('helpSearchClear');
        if (!inp || inp._wired) return;
        inp._wired = true;
        let t = null;
        inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => filterHelp(inp.value), 120); });
        inp.addEventListener('keydown', e => { if (e.key === 'Escape' && inp.value) { e.preventDefault(); clearTimeout(t); inp.value = ''; filterHelp(''); } });
        clr.addEventListener('click', () => { clearTimeout(t); inp.value = ''; filterHelp(''); inp.focus(); });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
