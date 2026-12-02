        // ================================================================
        // 17. RUNWAY SETUP & WIND ROSE
        // ================================================================
        // AVWX bearings use true north, as does METAR wind.
        function windNumber(value) {
            if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
            const n = Number(value);
            return Number.isFinite(n) ? n : null;
        }
        function runwayTrueBearing(station, ident) {
            const id = String(ident || '').trim().toUpperCase();
            if (!id) return null;
            for (const r of station?.runways || []) {
                const end = [1, 2].find(i => String(r['ident' + i] || '').toUpperCase() === id);
                if (!end) continue;
                const bearing = windNumber(r['bearing' + end]);
                if (bearing !== null && bearing >= 0 && bearing <= 360) return { degrees: bearing % 360, source: 'AVWX true bearing', estimated: false };
                const variation = windNumber(station?.magnetic_variation);
                const number = /^(\d{2})[LRCW]?$/.exec(id);
                if (number && +number[1] >= 1 && +number[1] <= 36 && variation !== null && Math.abs(variation) <= 180) {
                    return { degrees: ((+number[1] * 10 + variation) % 360 + 360) % 360, source: 'Runway designation + magnetic variation (estimate)', estimated: true };
                }
            }
            return null;
        }
        function observedWind(m) {
            const unit = m?.units?.wind_speed;
            const raw = String(m?.raw || '');
            const speedValue = windNumber(m?.wind_speed?.value);
            const gustValue = windNumber(m?.wind_gust?.value);
            const speed = speedValue === null ? null : windToKt(speedValue, unit);
            const gust = gustValue === null ? (/\b(?:\d{3}|VRB)\d{2,3}G/.test(raw) ? null : 0) : windToKt(gustValue, unit);
            const directionValue = windNumber(m?.wind_direction?.value);
            const rawDir = /\b(\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KMH)\b/.exec(raw);
            const dir = directionValue !== null ? directionValue : rawDir && rawDir[1] !== 'VRB' ? Number(rawDir[1]) : null;
            const variable = m?.wind_direction?.repr === 'VRB' || rawDir?.[1] === 'VRB' || /\b\d{3}V\d{3}\b/.test(raw) || (Array.isArray(m?.wind_variable_direction) && m.wind_variable_direction.length > 0);
            return { speed: Number.isFinite(speed) && speed >= 0 ? speed : null,
                gust: Number.isFinite(gust) && gust >= 0 ? gust : null,
                direction: dir !== null && dir >= 0 && dir <= 360 ? dir % 360 : null, variable };
        }
        function runwayWind(station, ident, metar) {
            const w = observedWind(metar);
            const bearing = runwayTrueBearing(station, ident);
            const peak = w.speed !== null && w.gust !== null ? Math.max(w.speed, w.gust) : null;
            if (peak === 0) return { bearing, wind: w, head: 0, cross: 0, peakCross: 0, bound: false };
            if (peak !== null && w.variable) return { bearing, wind: w, head: null, cross: null, peakCross: peak, bound: true };
            if (!bearing || w.direction === null || w.speed === null) return { bearing, wind: w, head: null, cross: null, peakCross: null, bound: false };
            const rad = (w.direction - bearing.degrees) * Math.PI / 180;
            return { bearing, wind: w, head: Math.cos(rad) * w.speed, cross: Math.sin(rad) * w.speed,
                peakCross: peak === null ? null : Math.abs(Math.sin(rad) * peak), bound: false };
        }
        function bestWindRunway(station, metar) {
            let best = null, head = -Infinity;
            for (const r of station?.runways || []) for (const ident of [r.ident1, r.ident2]) {
                const w = runwayWind(station, ident, metar);
                if (w.head !== null && w.bearing && !w.bearing.estimated && w.head > head) { best = ident; head = w.head; }
            }
            return best;
        }

        function setupRunwaySelect() {
            const sel = document.getElementById('rwySelect');
            sel.innerHTML = '';
            const bestRwy = bestWindRunway(stationData, lastMetarObj);
            (stationData.runways || []).forEach(r => {
                for (const ident of [r.ident1, r.ident2]) if (ident) sel.add(new Option('RWY ' + ident, ident));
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
    

        function drawWindRose(forceCanvasId) {
            const weatherTabActive = document.getElementById('tab-weather')?.classList.contains('active');
            const canvasId = forceCanvasId || (weatherTabActive ? 'windRose2' : 'windRose');
            const canvas   = document.getElementById(canvasId);
            const ctx      = canvas.getContext('2d');
            const w = 140, h = 140, cx = 70, cy = 70, r = 54;
            const rwyIdent = weatherTabActive
                ? (document.getElementById('rwySelect2').value || document.getElementById('rwySelect').value)
                : document.getElementById('rwySelect').value;
            // Color palette
            const cyanBlue  = '#00d2ff';
            const northRed  = '#ff3333';
            const rwyBg     = '#000000';
            const rwyDash   = '#ffffff';
            const textCalm  = '#32d74b';
            const textVrb   = '#ff9f0a';

            ctx.clearRect(0, 0, w, h);

            // Compass ring
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            ctx.strokeStyle = cyanBlue; ctx.lineWidth = 2; ctx.stroke();

            // Compass labels
            ctx.font = '800 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = northRed; ctx.fillText('Nᴛ', cx, cy - r + 14);
            ctx.fillStyle = cyanBlue;
            ctx.fillText('E', cx + r - 14, cy);
            ctx.fillText('S', cx, cy + r - 14);
            ctx.fillText('W', cx - r + 14, cy);

            const components = runwayWind(stationData, rwyIdent, lastMetarObj);
            const wind = components.wind;
            const validBearing = components.bearing;
            canvas.title = validBearing ? 'True north · ' + validBearing.source : 'True north · runway bearing unavailable';

            // Runway strip
            if (rwyIdent && validBearing) {
                const rwyHdg = validBearing.degrees;
                const rwyRad = (rwyHdg - 90) * (Math.PI / 180);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(rwyRad);
                const rwyLen = r * 1.7, rwyW = 22;
                ctx.fillStyle = rwyBg; ctx.strokeStyle = 'rgba(0,210,255,0.3)'; ctx.lineWidth = 1;
                ctx.fillRect(-rwyLen / 2, -rwyW / 2, rwyLen, rwyW);
                ctx.strokeRect(-rwyLen / 2, -rwyW / 2, rwyLen, rwyW);
                // Centerline dashes
                ctx.fillStyle = rwyDash;
                const dashCount = 5, dashW = 12, dashH = 2;
                const totalDashSpan = rwyLen * 0.85;
                const gap = (totalDashSpan - (dashCount * dashW)) / (dashCount - 1);
                let currentX = -totalDashSpan / 2;
                for (let i = 0; i < dashCount; i++) { ctx.fillRect(currentX, -dashH / 2, dashW, dashH); currentX += dashW + gap; }
                ctx.restore();

            }
            {
                const hw = components.head === null ? null : Math.round(components.head);
                const xw = components.cross === null ? null : Math.round(components.cross);
                const prefix = validBearing?.estimated ? '≈' : '';
    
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
                    if (wind.speed === 0 && wind.gust === 0) {
                        el.innerText = "Calm";
                        el.style.color = textCalm;
                    } else if (wind.variable || hw === null) {
                        el.innerText = wind.variable ? 'VRB' : 'Unknown';
                        el.style.color = textVrb;
                    } else {
                        el.innerText = hw >= 0 ? `${prefix}${hw}kt Head` : `${prefix}${Math.abs(hw)}kt Tail`;
                        el.style.color = hw < 0 ? 'var(--danger)' : 'var(--success)';
                    }
                });
    
                xwEls.forEach(el => {
                    if (!el) return;
                    if (wind.speed === 0 && wind.gust === 0) {
                        el.innerText = 'Calm';
                    } else if (components.bound) {
                        el.innerText = '≤' + Math.ceil(components.peakCross) + 'kt (VRB)';
                    } else if (xw === null) {
                        el.innerText = 'Unknown';
                    } else {
                        el.innerText = `${prefix}${Math.abs(xw)}kt ${xw >= 0 ? 'R' : 'L'}`;
                    }
                });
    
                checkMins();
            }

            // Wind status / arrow
            ctx.font = '800 16px "SF Mono",monospace'; ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 4;
            if (wind.speed === 0 && wind.gust === 0) {
                ctx.fillStyle = textCalm; ctx.fillText("CALM", cx, cy);
            } else if (wind.variable) {
                ctx.fillStyle = textVrb; ctx.fillText("VRB", cx, cy);
                ctx.beginPath(); ctx.arc(cx, cy, 25, 0, 2 * Math.PI);
                ctx.strokeStyle = textVrb; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
            } else if (wind.direction !== null && wind.speed !== null) {
                const windRad = (wind.direction + 90) * (Math.PI / 180);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(windRad);
                const halfLen = 30;
                // Source triangle on ring
                ctx.beginPath(); ctx.moveTo(-r - 4, 0); ctx.lineTo(-r - 14, -5); ctx.lineTo(-r - 14, 5); ctx.closePath();
                ctx.fillStyle = cyanBlue; ctx.fill();
                // Arrow shaft
                ctx.beginPath(); ctx.moveTo(-halfLen, 0); ctx.lineTo(halfLen, 0);
                ctx.strokeStyle = cyanBlue; ctx.lineWidth = 3; ctx.stroke();
                // Arrow head
                ctx.beginPath(); ctx.moveTo(halfLen, 0); ctx.lineTo(halfLen - 10, -6); ctx.lineTo(halfLen - 10, 6); ctx.closePath();
                ctx.fillStyle = cyanBlue; ctx.fill();
                ctx.restore();
            }
        }

        function drawWindRoseOnCanvas(canvasId) {
            const orig = document.getElementById('rwySelect');
            const copy = document.getElementById('rwySelect2');
            if (copy && orig) copy.value = orig.value;
            drawWindRose(canvasId);
        }
    
        function renderRunwaysComplex() {
            const container = document.getElementById('runwayListComplex');
            container.innerHTML = '';
            const d = stationData; if (!d || !d.runways) return;
            const userLimitXW    = parseFloat(localStorage.getItem('efb_min_xw')) || 999;

            d.runways.forEach((r) => {
                const dimStr   = useMetric ? `${Math.round(r.length_ft * 0.3048)}m` : `${r.length_ft}'`;
                const c = runwayWind(d, r.ident1, lastMetarObj);
                const hw = c.head === null ? null : Math.round(c.head);
                const xw = c.cross === null ? null : Math.round(c.cross);
                const absXW = xw === null ? null : Math.abs(xw);
                const approximate = c.bearing?.estimated ? '≈' : '';
                const isExceeded = c.peakCross !== null && !c.bearing?.estimated && c.peakCross > userLimitXW;
                const rowOpacity = isExceeded ? '0.7' : '1';
                const warnBadge  = isExceeded ? `<span style="background:var(--danger);color:#fff;font-size:10px;padding:2px 6px;border-radius:4px;margin-left:8px;font-weight:800;">⚠️ LIMIT (${userLimitXW}kt)</span>` : '';
                const color1 = hw === null ? 'var(--sub-text)' : hw >= 0 ? 'var(--success)' : 'var(--danger)';
                const color2 = hw === null ? 'var(--sub-text)' : hw < 0 ? 'var(--success)' : 'var(--danger)';
                const div = document.createElement('div'); div.className = 'rwy-complex';
                if (isExceeded) div.style.border = '1px solid var(--danger)';
                div.innerHTML = `
                    <div class="rc-header" style="opacity:${rowOpacity}">
                        <div class="rc-idents"><span style="color:${color1}">${r.ident1}</span> / <span style="color:${color2}">${r.ident2}</span>${warnBadge}</div>
                        <div class="rc-dims">${dimStr}</div>
                    </div>
                    <div class="rc-strip" style="opacity:${rowOpacity}">
                        <div class="rc-id-v">${r.ident1}</div>
                        <div class="rc-data">
                            <div class="wind-comp" style="color:${color1}"><span style="font-weight:700;">${hw === null ? '—' : approximate + Math.abs(hw) + 'kt'}</span><span>${hw === null ? '' : hw >= 0 ? '⬆' : '⬇'}</span></div>
                            <div class="wind-comp" style="margin-left:12px;color:#0a84ff;"><span style="font-weight:700;${isExceeded ? 'color:var(--danger);' : ''}">${c.bound ? '≤' + Math.ceil(c.peakCross) + 'kt' : absXW === null ? '—' : approximate + absXW + 'kt'}</span><span>${xw === null ? '' : xw >= 0 ? '➡' : '⬅'}</span></div>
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
            const layer = clouds.find(c => ['BKN','OVC','VV'].includes(c.type));
            return layer ? layer.altitude * 100 : null;
        }

        function wxSeverity(wxCodes) {
            if (!wxCodes || wxCodes.length === 0) return 0;
            const r = wxCodes.map(x => x.repr.toUpperCase()).join(' ');
            if (r.includes('TS')) return 4;
            if (/FZ|GR|GS/.test(r)) return 3;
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
                const msg = `<div style="color:var(--sub-text);font-size:11px;text-align:center;padding:12px;">${!tafDataCache ? 'Load an airport to see the TAF crosscheck.' : 'No METAR data loaded.'}</div>`;
                panel.innerHTML = msg;
                if (panel2) panel2.innerHTML = msg;
                return;
            }

            // Find active TAF period
            const now = new Date();
            const activeIdx = tafDataCache.findIndex(f => {
                const s = new Date(f.start_time.dt), e = new Date(f.end_time.dt);
                return now >= s && now < e;
            });
            if (activeIdx === -1) {
                const msg = `<div style="color:var(--sub-text);font-size:11px;text-align:center;padding:12px;">⚠️ No active TAF period — TAF may be expired.</div>`;
                panel.innerHTML = msg;
                if (panel2) panel2.innerHTML = msg;
                return;
            }

            const taf = tafDataCache[activeIdx];
            const m   = lastMetarObj;

            // Period label
            const ps = new Date(taf.start_time.dt), pe = new Date(taf.end_time.dt);
            const periodStr = `${ps.getUTCHours().toString().padStart(2,'0')}z – ${pe.getUTCHours().toString().padStart(2,'0')}z`;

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
            const tafSpd   = taf.wind_speed?.value ?? 0;
            const metarSpd = m.wind_speed?.value ?? 0;
            total++;
            const spdDiff = Math.abs(tafSpd - metarSpd);
            const spdCol  = spdDiff <= 5 ? 'green' : spdDiff <= 10 ? 'amber' : 'red';
            if (spdCol === 'green') score++;
            rows.push(['Wind Spd', `${tafSpd} kt`, `${metarSpd} kt`, xBadge(spdCol, `±${spdDiff} kt`)]);

            // Gust
            const tafGust   = taf.wind_gust?.value ?? null;
            const metarGust = m.wind_gust?.value ?? null;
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
            const tafVisSM   = taf.visibility ? visToSM(taf.visibility.value, tafUnitsCache?.visibility) : 10;
            const metarVisSM = m.visibility   ? visToSM(m.visibility.value, m.units?.visibility)         : null;
            if (metarVisSM != null) {
                total++;
                const tafV   = Math.min(tafVisSM, 10), metarV = Math.min(metarVisSM, 10);
                const visDiff = Math.abs(tafV - metarV);
                const visCol  = visDiff <= 1 ? 'green' : visDiff <= 3 ? 'amber' : 'red';
                if (visCol === 'green') score++;
                const tafVStr   = tafV   >= 10 ? 'P6SM' : formatVisDisplay(tafVisSM);
                const metarVStr = metarV >= 10 ? 'P6SM' : formatVisDisplay(metarVisSM);
                rows.push(['Visibility', tafVStr, metarVStr, xBadge(visCol, `±${visDiff.toFixed(1)} SM`)]);
            }

            // Ceiling
            const tafCeil   = getCeilingFt(taf.clouds);
            const metarCeil = getCeilingFt(m.clouds);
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

            // Weather phenomena
            const tafSev    = wxSeverity(taf.wx_codes);
            const metarSev  = wxSeverity(m.wx_codes);
            const tafWxStr  = taf.wx_codes?.length  ? taf.wx_codes.map(x => x.repr).join(' ')  : 'NSW';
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
                return `<span class="badge cat-${cls}" style="padding:2px 8px;border-radius:5px;font-size:11px;font-weight:800;">${rules}</span>`;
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
                    <span style="font-weight:400;color:#555;text-transform:none;letter-spacing:0;">Period: ${periodStr}</span>
                </div>
                <div class="xcheck-cat-row">
                    <span style="font-size:10px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;">Forecast</span>
                    ${catBadge(tafRules)}
                    <span style="color:#444;margin:0 2px;">→</span>
                    <span style="font-size:10px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;">Actual</span>
                    ${catBadge(metarRules)}
                </div>
                <table class="xcheck-table">
                    <thead>
                        <tr>
                            <td class="xcheck-param"></td>
                            <td style="font-size:10px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;padding:4px 4px 6px;">TAF Forecast</td>
                            <td style="font-size:10px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.4px;padding:4px 4px 6px;">METAR Actual</td>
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
            // Raw TAF text — formatted with line-breaks before TEMPO/BECMG/FM######/PROB##
            // and each change-group keyword coloured by the corresponding period's flight rules.
            document.getElementById('rawTaf').innerHTML = formatRawTaf(d.raw, d.forecast);
            if (d._efbRateLimited) document.getElementById('rawTaf').insertAdjacentHTML('afterbegin', '<div style="color:var(--warn);font-weight:700;padding:6px 0">RATE LIMITED — last-known TAF. Verify current official forecast.</div>');
            
            // Issued + Expiry times
            const issuedEl = document.getElementById('tafIssued');
            if (d.time && d.forecast && d.forecast.length > 0) {
                const issued = new Date(d.time.dt);
                const expiry = new Date(d.forecast[d.forecast.length - 1].end_time.dt);
                const now = new Date();
                
                const issuedStr = `${issued.getUTCDate().toString().padStart(2,'0')}/${(issued.getUTCMonth()+1).toString().padStart(2,'0')} ${issued.getUTCHours().toString().padStart(2,'0')}:${issued.getUTCMinutes().toString().padStart(2,'0')}Z`;
                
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
                issuedEl.style.cssText = 'display:flex;align-items:center;flex-wrap:nowrap;overflow:hidden;min-width:0;font-size:11px;';
            } else {
                issuedEl.innerText = '--';
            }
            tafDataCache = d.forecast;
            tafUnitsCache = d.units || {};
            const bar  = document.getElementById('tafBar');
            const axis = document.getElementById('tafAxis');
            bar.innerHTML = ''; axis.innerHTML = '';
            document.getElementById('tafDetail').classList.add('hidden');
            if (!d.forecast || d.forecast.length === 0) return;
            const startT = new Date(d.forecast[0].start_time.dt);
            const endT   = new Date(d.forecast[d.forecast.length - 1].end_time.dt);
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

            d.forecast.forEach((f, index) => {
                const block = document.createElement('div'); block.className = 'taf-block'; block.style.flex = "1";
                let col = '#555';
                if (f.flight_rules === 'VFR')  col = 'var(--success)';
                if (f.flight_rules === 'MVFR') col = 'var(--mvfr)';
                if (f.flight_rules === 'IFR')  col = 'var(--danger)';
                if (f.flight_rules === 'LIFR') col = 'var(--lifr)';
                block.style.backgroundColor = col;

                // Check if this period is currently active
                const fStart = new Date(f.start_time.dt);
                const fEnd   = new Date(f.end_time.dt);
                const isActive = now >= fStart && now < fEnd;
                if (isActive) {
                    block.style.outline = '2px solid #fff';
                    block.style.outlineOffset = '-2px';
                    block.style.zIndex = '1';
                    block.style.position = 'relative';
                    block.innerHTML = `<span style="font-size:9px;font-weight:900;letter-spacing:0.3px;display:block;">${f.type}</span><span style="font-size:8px;opacity:0.85;">NOW</span>`;
                } else {
                    block.innerText = f.type;
                }
                block.setAttribute('onclick', `showTafDetail(${index}, '${col}')`);
                bar.appendChild(block);
                if (index % 2 === 0) {
                    const s   = new Date(f.start_time.dt);
                    const lbl = document.createElement('div'); lbl.className = 'taf-axis-lbl'; lbl.style.flex = "2";
                    lbl.innerText = `${s.getUTCHours()}z`; axis.appendChild(lbl);
                }
            });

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
                <div style="color:#ff453a;font-weight:800;margin-bottom:3px;font-size:10px;">NOW</div>
                <div style="color:#fff;">${utcStr} <span style="color:#8e8e93;">UTC</span></div>
                <div style="color:#0a84ff;">${localStr} <span style="color:#8e8e93;">${localLabel}</span></div>`;
            tooltip.classList.add('visible');
            setTimeout(() => tooltip.classList.remove('visible'), 3000);
        }

        function showTafDetail(index, color) {
            const f = tafDataCache[index];
            if (!f) return;
            const s = new Date(f.start_time.dt), e = new Date(f.end_time.dt);
            const timeStr  = `${s.getUTCHours()}z ➔ ${e.getUTCHours()}z`;
            const windStr  = `${f.wind_direction?.value || 'VRB'}° / ${f.wind_speed?.value || 0}kt`;
            const visStr   = f.visibility ? formatVisDisplay(visToSM(f.visibility.value, tafUnitsCache?.visibility)) : 'P6SM';
            const wxStr    = f.wx_codes ? f.wx_codes.map(x => x.repr).join(' ') : 'NSW';
            let cStr = 'SKC';
            if (f.clouds && f.clouds.length > 0) cStr = f.clouds.map(c => `${c.type}${c.altitude.toString().padStart(3, '0')}`).join(' ');
        
            // Update both the original and weather-tab duplicate
            ['', '2'].forEach(suffix => {
                const card = document.getElementById('tafDetail' + suffix);
                if (!card) return;
                card.style.borderLeftColor = color;
                card.classList.remove('hidden');
                const set = (id, val) => { const el = document.getElementById(id + suffix); if (el) el.innerText = val; };
                set('tdTime',  timeStr);
                set('tdType',  f.type);
                set('tdWind',  windStr);
                set('tdVis',   visStr);
                set('tdWx',    wxStr);
                set('tdCloud', cStr);
            });
        }

        function updateTafSkyGradient(startT, endT) {
            if (!stationSunTimes || !startT || !endT) return;
            const getH = (d) => d.getUTCHours() + (d.getUTCMinutes() / 60);
            const sr = getH(stationSunTimes.sunrise), ss = getH(stationSunTimes.sunset);
            const cNight = "#0f172a", cDay = "#0ea5e9", cDawn = "#f97316";
            const stops = [], totalDur = endT - startT;
            let curr = new Date(startT);
            while (curr <= endT) {
                const hh = getH(curr), pct = ((curr - startT) / totalDur) * 100;
                const isDay = (hh >= sr && hh < ss);
                let color = isDay ? cDay : cNight;
                if (Math.abs(hh - sr) < 0.8 || Math.abs(hh - ss) < 0.8) color = cDawn;
                stops.push(`${color} ${pct.toFixed(1)}%`); curr.setMinutes(curr.getMinutes() + 30);
            }
            document.getElementById('tafSkyStrip').style.background = `linear-gradient(to right, ${stops.join(', ')})`;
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
                cityList = JSON.parse(stored);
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
            
            if (showLocalTime && stationData?.latitude && meteoDataCache) {
                // LOCAL time at the searched airport
                const offsetSec = stationOffsetSec || 0;
                const localTime = new Date(now.getTime() + (offsetSec * 1000));
                const timeStr = `${localTime.getUTCHours().toString().padStart(2,'0')}:${localTime.getUTCMinutes().toString().padStart(2,'0')}`;
                mainEl.innerText = timeStr;
                
                const offsetHrs = Math.round(offsetSec / 3600);
                const sign = offsetHrs >= 0 ? '+' : '';
                offsetEl.innerText = `LOCAL`;
                offsetEl.style.color = 'var(--accent)';
            } else {
                // ZULU time (UTC)
                const zuluStr = `${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;
                mainEl.innerText = zuluStr;
                
                // Show UTC offset for current airport if available
                if (stationData?.latitude && meteoDataCache) {
                    const offsetSec = stationOffsetSec || 0;
                    const offsetHrs = Math.round(offsetSec / 3600);
                    if (offsetHrs === 0) {
                        offsetEl.innerText = 'UTC';
                    } else {
                        const sign = offsetHrs > 0 ? '+' : '';
                        offsetEl.innerText = `UTC${sign}${offsetHrs}`;
                    }
                } else {
                    offsetEl.innerText = 'UTC';
                }
                offsetEl.style.color = 'var(--sub-text)';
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
                <div style="font-size:12px;color:#8e8e93;margin-bottom:12px;line-height:1.5;">Save your cities to your Cloud Backup so they restore on any device.</div>
                <div style="display:flex;gap:8px;">
                    <button onclick="declineWorldClockBackup()" style="flex:1;background:#333;border:1px solid #555;color:#8e8e93;padding:8px;border-radius:8px;font-size:12px;cursor:pointer;">No Thanks</button>
                    <button onclick="enableWorldClockBackup()" style="flex:1;background:var(--accent);border:none;color:#fff;padding:8px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Yes, Back Up</button>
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
                const res = await secureFetch(`/api/weather?type=search&station=${val}`);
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
                const tzRes = await fetch(
                    `https://api.open-meteo.com/v1/forecast?latitude=${station.latitude}&longitude=${station.longitude}&current=temperature_2m&timezone=auto`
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
            if (!stationData?.latitude || !meteoDataCache) {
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

        async function switchMinsProfile(profile) {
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
                    activeMinsProfile = typeof saved === 'string' ? JSON.parse(saved) : saved;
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

            await Storage.set('efb_mins_active_profile', profile);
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
            
            document.getElementById('activeMinsProfile').innerText = activeMinsProfile.name;
            document.getElementById('displayMinCeil').innerText = activeMinsProfile.minCeil;
            document.getElementById('displayMinVis').innerText = activeMinsProfile.minVis;
            document.getElementById('displayMaxSteady').innerText = activeMinsProfile.maxSteady;
            document.getElementById('displayMaxPeak').innerText = activeMinsProfile.maxPeak;
            document.getElementById('displayMaxGust').innerText = activeMinsProfile.maxGust;
            document.getElementById('displayMaxXW').innerText = activeMinsProfile.maxXW;
        }

        // Highlight only observation groups tied to the evaluated profile.
        // Remarks, RVR and unrelated weather groups retain their original text.
        function minsMetarGroups(raw, failed, minCeil) {
            const pieces = String(raw || '').split(/(\s+)/);
            let remarks = false, windSeen = false, visibilitySeen = false;
            return pieces.map((token, i) => {
                const word = token.toUpperCase().replace(/=$/, '');
                if (word === 'RMK') remarks = true;
                if (remarks || !word || /^\s+$/.test(token)) return { text: token, failed: false };
                let highlight = false;
                if (/^(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KMH|KPH)$/.test(word)) {
                    windSeen = true;
                    highlight = failed.has('wind') || failed.has('crosswind');
                } else if (/^\d{3}V\d{3}$/.test(word)) {
                    highlight = failed.has('crosswind');
                } else if (windSeen && !visibilitySeen && (/^(?:[MP]?(?:\d+(?:\.\d+)?|\d+\/\d+)SM|\d{4}(?:NDV)?|CAVOK)$/.test(word))) {
                    visibilitySeen = true;
                    highlight = failed.has('visibility');
                } else if (windSeen && !visibilitySeen && /^\d+$/.test(word) && /^\d+\/\d+SM$/.test((pieces[i+2] || '').toUpperCase())) {
                    highlight = failed.has('visibility');
                } else {
                    const ceiling = /^(?:BKN|OVC|VV)(\d{3})(?:CB|TCU)?$/.exec(word);
                    highlight = failed.has('ceiling') && ceiling !== null && Number(ceiling[1]) * 100 < minCeil;
                }
                return { text: token, failed: highlight };
            });
        }

        function renderMinsMetar(metar, failed = new Set(), reasons = [], missing = [], notice = '') {
            const rawEl = document.getElementById('minsRawMetar');
            const reasonEl = document.getElementById('minsCompactReasons');
            const metaEl = document.getElementById('minsMetarMeta');
            if (!rawEl || !reasonEl || !metaEl) return;
            rawEl.textContent = '';
            reasonEl.textContent = '';
            metaEl.textContent = 'METAR · selected airport';
            if (!metar?.raw) {
                rawEl.textContent = 'No METAR loaded';
                if (notice) reasonEl.textContent = notice;
                return;
            }
            const rwy = document.getElementById('rwySelect')?.value;
            const stamp = Date.parse(metar.time?.dt);
            const age = Number.isFinite(stamp) ? Math.max(0, Math.floor((Date.now() - stamp) / 60000)) : null;
            metaEl.textContent = 'METAR' + (rwy ? ' · RWY ' + rwy : '') + (age === null ? '' : ' · ' + age + ' min old');
            for (const part of minsMetarGroups(metar.raw, failed, activeMinsProfile?.minCeil)) {
                if (part.failed) {
                    const mark = document.createElement('mark');
                    mark.className = 'mins-metar-violation';
                    mark.textContent = part.text;
                    rawEl.appendChild(mark);
                } else {
                    rawEl.appendChild(document.createTextNode(part.text));
                }
            }
            const add = (text, kind) => {
                const row = document.createElement('div');
                row.className = 'mins-compact-reason ' + kind;
                row.textContent = text;
                reasonEl.appendChild(row);
            };
            reasons.forEach(reason => add('Exceeded: ' + reason, 'is-exceeded'));
            if (missing.length) add('Unable to evaluate: ' + missing.join(', '), 'is-unknown');
            if (notice) add(notice, 'is-unknown');
        }

        function checkMins() {
            const card = document.getElementById('minsCard');
            const compactStatus = document.getElementById('minsStatusCompact');
            const detailsDiv = document.getElementById('minsStatusDetails');
            const banner = document.getElementById('minBanner');
            const kmhrNotice = document.getElementById('kmhrAwosNotice');

            // Update KMHR AWOS notice visibility
            const currentIcao = document.getElementById('icao')?.value?.trim().toUpperCase();
            const matchingMetar = activeMetarStation === currentIcao ? lastMetarObj : null;
            renderMinsMetar(matchingMetar);
            if (kmhrNotice && activeMinsProfile) {
                kmhrNotice.style.display = (activeMinsProfile.name === 'KMHR' && currentIcao === 'KMHR') ? 'block' : 'none';
            }

            // If no profile selected
            if (!activeMinsProfile) {
                compactStatus.innerText = 'TAP TO SET LIMITS';
                compactStatus.style.backgroundColor = '#333';
                compactStatus.style.color = '#aaa';
                card.style.borderLeftColor = '#555';
                banner.className = 'hidden';
                detailsDiv.innerHTML = 'Load airport data to check limits';
                return;
            }

            // Do not infer favorable weather from absent values or a previous airport.
            const unknown = (status, reason) => {
                compactStatus.innerText = status;
                compactStatus.style.backgroundColor = 'var(--warn)';
                compactStatus.style.color = '#000';
                card.style.borderLeftColor = 'var(--warn)';
                banner.className = 'hidden';
                detailsDiv.textContent = reason;
            };
            if (!lastMetarObj || !stationData || activeMetarStation !== currentIcao) {
                unknown('WEATHER UNKNOWN', 'Load a valid METAR for the selected airport.');
                return;
            }
            const observation = Date.parse(lastMetarObj.time?.dt);
            if (lastMetarObj._efbOffline || lastMetarObj._offline || lastMetarObj._stale ||
                !Number.isFinite(observation) || Date.now() - observation > 3600000 || observation - Date.now() > 300000) {
                unknown('STALE / UNKNOWN', 'METAR freshness cannot be confirmed. Obtain current official weather.');
                renderMinsMetar(matchingMetar, new Set(), [], [], lastMetarObj._efbRateLimited ? 'Rate limited · cached METAR only. ' + rateLimitError(lastMetarObj._efbRetryAt).message : 'Stale or offline METAR · verify current official weather.');
                return;
            }
            const m = lastMetarObj;
            const rwyIdent = document.getElementById('rwySelect').value;
            const c = runwayWind(stationData, rwyIdent, m);
            const { speed: actualSteady, gust: actualGust } = c.wind;
            const visValue = windNumber(m.visibility?.value);
            const actualVis = visValue === null ? null : visToSM(visValue, m.units?.visibility);
            const clouds = m.clouds;
            const ceilings = Array.isArray(clouds) ? clouds.filter(c => ['BKN','OVC','VV'].includes(c.type)) : [];
            const explicitSky = Array.isArray(clouds) && clouds.length > 0 || /\b(?:CLR|SKC|NSC|NCD|CAVOK)\b/.test(m.raw || '');
            const missingCeiling = !explicitSky || ceilings.some(c => windNumber(c.altitude) === null || windNumber(c.altitude) < 0);
            const actualCeil = missingCeiling ? null : ceilings.length ? Math.min(...ceilings.map(c => Number(c.altitude) * 100)) : Infinity;
            const actualPeak = actualSteady === null || actualGust === null ? null : Math.max(actualSteady, actualGust);
            const actualGustFactor = actualPeak === null ? null : Math.max(0, actualPeak - actualSteady);
            // An estimated heading does not establish a precise crosswind.
            const actualXW = !rwyIdent || (c.bearing?.estimated && !c.bound && actualPeak !== 0) ? null : c.peakCross;
            const violations = [], missing = [], failedGroups = new Set();
            const evaluate = (label, value, limit, minimum = false) => {
                if (value === null || Number.isNaN(value) || !Number.isFinite(limit)) { missing.push(label); return; }
                if (minimum ? value < limit : value > limit) {
                    violations.push(label + ' ' + (Math.round(value * 10) / 10) + (label === 'Ceiling' ? 'ft' : label === 'Visibility' ? 'SM' : 'kt') + (minimum ? ' < ' : ' > ') + limit);
                    failedGroups.add(label === 'Ceiling' ? 'ceiling' : label === 'Visibility' ? 'visibility' : label.startsWith('Crosswind') ? 'crosswind' : 'wind');
                }
            };
            evaluate('Ceiling', actualCeil, activeMinsProfile.minCeil, true);
            evaluate('Visibility', Number.isFinite(actualVis) && actualVis >= 0 ? actualVis : null, activeMinsProfile.minVis, true);
            evaluate('Steady wind', actualSteady, activeMinsProfile.maxSteady);
            evaluate('Peak wind', actualPeak, activeMinsProfile.maxPeak);
            evaluate('Gust factor', actualGustFactor, activeMinsProfile.maxGust);
            evaluate(c.bound ? 'Crosswind upper bound (variable wind)' : 'Crosswind', actualXW, activeMinsProfile.maxXW);
            renderMinsMetar(m, failedGroups, violations, missing);
            const fmtWind = v => v === null ? 'Unknown' : (Math.round(v * 10) / 10) + 'kt';
            const crossText = actualXW === null ? (c.bearing?.estimated && c.peakCross !== null ? '≈' + fmtWind(c.peakCross) + ' (estimate only)' : 'Unknown') : (c.bound ? '≤' + Math.ceil(actualXW) + 'kt (variable)' : fmtWind(actualXW));
            const row = (name, value, limit) => '<div>• ' + name + ': ' + value + ' (' + limit + ')</div>';
            const detailRows = row('Ceiling', actualCeil === null ? 'Unknown' : Number.isFinite(actualCeil) ? actualCeil + 'ft' : 'No reported ceiling', 'min ' + activeMinsProfile.minCeil + 'ft')
                + row('Visibility', actualVis === null ? 'Unknown' : actualVis + 'SM', 'min ' + activeMinsProfile.minVis + 'SM')
                + row('Steady', fmtWind(actualSteady), 'max ' + activeMinsProfile.maxSteady + 'kt')
                + row('Peak', fmtWind(actualPeak), 'max ' + activeMinsProfile.maxPeak + 'kt')
                + row('Gust Factor', fmtWind(actualGustFactor), 'max ' + activeMinsProfile.maxGust + 'kt')
                + row('Crosswind', crossText, 'max ' + activeMinsProfile.maxXW + 'kt')
                + '<div style="color:var(--sub-text);font-size:10px;margin-top:4px;">' + (c.bearing ? 'Runway bearing: ' + c.bearing.degrees.toFixed(1) + '°T · ' + c.bearing.source : 'Runway true bearing unavailable') + '</div>'
                + '<div style="color:var(--sub-text);font-size:10px;margin-top:4px;">Configured weather limits only; not flight authorization.</div>';

            // KMHR-specific note about AWOS
            const kmhrAwosNote = (activeMinsProfile.name === 'KMHR' && currentIcao === 'KMHR') 
                ? '<div style="margin-top:10px; padding:8px; background:rgba(10,132,255,0.08); border-radius:6px; font-size:11px; color:var(--accent);">💡 Live AWOS available - check for most current conditions</div>'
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
                    violations.map(v => `<div style="color:var(--danger);">• ${v}</div>`).join('') + (missing.length ? '<div style="color:var(--warn)">Unknown: ' + missing.join(', ') + '</div>' : '') + detailRows + kmhrAwosNote;
            } else if (missing.length) {
                unknown('LIMITS INCOMPLETE', 'Unable to evaluate: ' + missing.join(', '));
                detailsDiv.innerHTML = '<div style="color:var(--warn);font-weight:700;">Unable to evaluate: ' + missing.join(', ') + '</div>' + detailRows + kmhrAwosNote;
            } else {
                compactStatus.innerText = `GO ✅ (${activeMinsProfile.name})`;
                compactStatus.style.backgroundColor = 'var(--success)';
                compactStatus.style.color = '#000';
                card.style.borderLeftColor = 'var(--success)';
                banner.className = 'hidden';
                
                detailsDiv.innerHTML = '<div style="color:var(--success);font-weight:700;margin-bottom:6px;">✅ CONFIGURED WEATHER LIMITS MET</div>' + detailRows + kmhrAwosNote;
            }
        }

        // Initialize on load
        window.addEventListener('DOMContentLoaded', async () => {
            const savedProfile = (await Storage.get('efb_mins_active_profile')) || 'solo';
            switchMinsProfile(savedProfile);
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

            const pa      = alt + (1013.25 - qnhHpa) * 30;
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
                body: `<p style="color:var(--sub-text);font-size:13px;line-height:1.6;margin:0 0 14px;">Pressure Altitude is the altitude indicated when the altimeter is set to the standard pressure of <strong>1013.25 hPa (29.92 inHg)</strong>. It is the reference used for density altitude, TAS, and flight levels.</p><div style="background:#111;border-radius:10px;padding:14px 16px;font-family:'SF Mono',monospace;font-size:14px;color:var(--accent);margin-bottom:14px;line-height:2;">PA = Indicated Alt + (1013.25 − QNH) × 30</div><p style="color:var(--sub-text);font-size:12px;line-height:1.5;margin:0;">QNH in hPa. The <strong>30 ft/hPa</strong> factor is the standard pressure lapse rate near sea level. QNH below 1013 → PA above indicated altitude. QNH above 1013 → PA below indicated altitude.</p>`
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
        // 21. COCKPIT TIMER
        // ================================================================
        let fuelInterval  = null;
        let fuelSeconds   = 1800;
        let fuelStartValue = 1800;
        let isFuelRunning = false;

        function setFuelTime(minutes) {
            if (isFuelRunning) toggleFuelTimer();
            fuelStartValue = minutes * 60; fuelSeconds = fuelStartValue;
            updateFuelDisplay();
            document.querySelectorAll('#btnFuel15,#btnFuel30,#btnFuel45,#btnFuel60').forEach(b => b.classList.remove('active-fuel'));
            document.getElementById(`btnFuel${minutes}`)?.classList.add('active-fuel');
            resetFuelVisuals();
        }

        function toggleFuelTimer() {
            const btn = document.getElementById('btnFuelStart');
            if (isFuelRunning) {
                clearInterval(fuelInterval); isFuelRunning = false;
                btn.innerText = "RESUME"; btn.style.background = "var(--warn)";
            } else {
                isFuelRunning = true; btn.innerText = "PAUSE"; btn.style.background = "var(--mvfr)";
                fuelInterval = setInterval(() => {
                    if (fuelSeconds > 0) { fuelSeconds--; updateFuelDisplay(); }
                    else { clearInterval(fuelInterval); isFuelRunning = false; fuelAlert(); }
                }, 1000);
            }
        }

        function resetFuelTimer() {
            clearInterval(fuelInterval); isFuelRunning = false;
            fuelSeconds = fuelStartValue; resetFuelVisuals(); updateFuelDisplay();
        }

        function resetFuelVisuals() {
            document.getElementById('btnFuelStart').innerText = "START";
            document.getElementById('btnFuelStart').style.background = "var(--success)";
            document.getElementById('fuelCard').style.background = "var(--card-bg)";
            document.getElementById('fuelDisplay').style.color = "var(--text)";
        }

        function updateFuelDisplay() {
            const m = Math.floor(fuelSeconds / 60).toString().padStart(2, '0');
            const s = (fuelSeconds % 60).toString().padStart(2, '0');
            document.getElementById('fuelDisplay').innerText = `${m}:${s}`;
        }

        function fuelAlert() {
            document.getElementById('fuelCard').style.background = "var(--danger)";
            document.getElementById('fuelDisplay').innerText = "CHECK";
            document.getElementById('fuelDisplay').style.color = "#fff";
            if (navigator.vibrate) navigator.vibrate([500, 200, 500]);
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
                if (showLocalSun) timeStamp += (stationOffsetSec * 1000);
                const finalDate = new Date(timeStamp);
                const str = finalDate.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
                return str + (showLocalSun ? 'L' : 'Z');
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
         *   • Inserts a newline before each TEMPO / BECMG / FM###### / PROB##
         *     change-group, so the forecast reads as one period per line.
         *   • Wraps the keyword in a .taf-grp span coloured by the matching
         *     period's flight rules (from AVWX d.forecast[i].flight_rules).
         * The header line (initial conditions) is coloured by forecast[0].
         */
        function formatRawTaf(rawText, forecast) {
            if (!rawText) return 'No TAF Data';
            const escape = s => s.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
            const re = /\b(TEMPO|BECMG|FM\d{6}|PROB\d{2})\b/g;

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
            let html = rawText;
            html = html.replace(/(G\d{2,3}KT)/g, '<span style="color:var(--danger);font-weight:800;">$1</span>');
            html = html.replace(/(\s)(M?(\d\/\d|[0-2]))(SM)/g, '$1<span style="color:var(--lifr);font-weight:800;">$2$4</span>');
            html = html.replace(/(VV\d{3}|OVC00[0-4])/g, '<span style="color:var(--danger);font-weight:800;">$1</span>');
            html = html.replace(/(\s)(\+?\w*TS\w*|\+RA|\+SN|SQ|FC)(\s|$)/g, '$1<span style="color:var(--warn);font-weight:800;">$2</span>$3');
            return html;
        }

        function formatNotamText(raw) {
            if (!raw) return "";
            let h = raw;
            h = h.replace(/\b(CLSD|CLOSED|U\/S|UNSERVICEABLE)\b/g, '<span class="n-crit">$1</span>');
            h = h.replace(/\b(OBST|OBSTACLE|WORK|WIP|DANGER|CAUTION|FUGRO)\b/g, '<span class="n-warn">$1</span>');
            h = h.replace(/\b(RWY|TWY|RUNWAY|TAXIWAY|APRON|TWR)\b/g, '<span class="n-bold">$1</span>');
            return h;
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
        };

        const THEME_SWATCH_COLORS = {
            default:   '#0a84ff',
            cockpit:   '#ff0000',
            sectional: '#c49a3c',
            ifr:       '#4a9eff',
            phosphor:  '#00ff41',
            contrast:  '#ffffff',
        };

        function setTheme(name) {
            if (!THEME_CLASSES.hasOwnProperty(name)) name = 'default';

            // Remove all theme classes
            Object.values(THEME_CLASSES).forEach(cls => {
                if (cls) document.body.classList.remove(cls);
            });

            // Apply selected theme class
            const cls = THEME_CLASSES[name];
            if (cls) document.body.classList.add(cls);

            // Update dropdown & swatch
            const sel = document.getElementById('themeSelect');
            if (sel) sel.value = name;
            const swatch = document.getElementById('themeSwatch');
            if (swatch) swatch.style.background = THEME_SWATCH_COLORS[name] || '#0a84ff';

            // Persist
            Storage.set('efb_theme', name);

            // Redraw wind rose if active
            if (document.getElementById('rwySelect')?.value) drawWindRose();
        }

        async function initTheme() {
            // Migrate from old night-mode key
            const legacy = localStorage.getItem('efb_night_mode');
            const saved  = await Storage.get('efb_theme');

            if (!saved && legacy === 'true') {
                setTheme('cockpit');
                localStorage.removeItem('efb_night_mode');
                return;
            }

            setTheme(saved || 'default');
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
            if (_windyMode === 'cams') return;   // cams shows a static panel, no iframe to load
            _setWindyHeight();
            const lat = stationData?.latitude  ?? 20;
            const lon = stationData?.longitude ?? 0;
            iframe.src = _windyMode === 'traffic'
                ? _buildTrafficUrl(lat, lon)
                : _buildWindyUrl(_windyActiveLayer, _windyLevel, lat, lon);
        }

        function recenterWindyMap() { initWindyMap(); }

        function setMapMode(mode) {
            _windyMode = mode;
            document.querySelectorAll('.map-mode-btn').forEach(b =>
                b.classList.toggle('active', b.id === 'modeBtn-' + mode));
            const ctrls  = document.getElementById('mapWeatherCtrls');
            const iframe = document.getElementById('windyMap');
            const cams   = document.getElementById('mapCamsPanel');
            const isCams = mode === 'cams';
            if (ctrls)  ctrls.style.display  = (mode === 'weather') ? '' : 'none';
            if (iframe) iframe.style.display = isCams ? 'none' : 'block';
            if (cams)   cams.style.display   = isCams ? 'flex' : 'none';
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

        function setTab(name) {
                    // Scroll content area back to top on every tab switch
                    const scroller = document.getElementById('content-scroll');
                    if (scroller) scroller.scrollTop = 0;
                    // Map tab needs scroll locked so touch events reach Windy
                    if (scroller) scroller.style.overflow = (name === 'map') ? 'hidden' : '';

                    document.querySelectorAll('.view-section').forEach(el => {
                        el.classList.remove('active');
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
                    if (name === 'world') updateClock();
                    if (name === 'map')   setTimeout(() => initWindyMap(), 50);
                    if (name === 'taf' && meteoDataCache) setTimeout(() => drawMeteogram(meteoDataCache), 50);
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
                            multiRefreshInterval = setInterval(refreshMultiData, MULTI_REFRESH_MS);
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
                    multiRefreshInterval = setInterval(refreshMultiData, MULTI_REFRESH_MS);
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

        async function toggleNoGoBanner() {
            const toggle  = document.getElementById('toggleNoGoBanner');
            const enabled = toggle?.checked || false;
            const banner  = document.getElementById('minBanner');
            
            // Write to both Storage (cloud/IndexedDB) AND localStorage so
            // the synchronous checkMins() read is always in sync
            localStorage.setItem('efb_no_go_banner_enabled', String(enabled));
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
                }
            }
            
            showToast(enabled ? '⚠️ NO-GO banner enabled' : 'NO-GO banner disabled');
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
            const metarPane = document.getElementById('weather-metar-pane');
            const tafPane   = document.getElementById('weather-taf-pane');
            const atisPane  = document.getElementById('weather-atis-pane');
            const pillMetar = document.getElementById('pillMetar');
            const pillTaf   = document.getElementById('pillTaf');
            const pillAtis  = document.getElementById('pillAtis');
            if (!metarPane || !tafPane) return;

            const show = (el, on) => { if (el) el.style.display = on ? '' : 'none'; };
            const setActive = (el, on) => { if (el) el.classList.toggle('active', on); };

            if (pane === 'taf') {
                show(metarPane, false); show(tafPane, true); show(atisPane, false);
                setActive(pillMetar, false); setActive(pillTaf, true); setActive(pillAtis, false);
                if (meteoDataCache) setTimeout(() => drawMeteogram(meteoDataCache, 'meteoCanvas2'), 120);
            } else if (pane === 'atis') {
                show(metarPane, false); show(tafPane, false); show(atisPane, true);
                setActive(pillMetar, false); setActive(pillTaf, false); setActive(pillAtis, true);
                // Lazy-load D-ATIS the first time the user opens this pane for the current airport
                const icao = document.getElementById('icao')?.value?.trim()?.toUpperCase();
                if (icao && typeof loadAtisFor === 'function') loadAtisFor(icao);
            } else {
                show(metarPane, true); show(tafPane, false); show(atisPane, false);
                setActive(pillMetar, true); setActive(pillTaf, false); setActive(pillAtis, false);
            }
        }

        // ── D-ATIS (preview, unofficial source: atis.guru) ──────────────────
        // Lazy fetch. We don't fire this in loadData() because the dashboard
        // already burns enough rate-limit budget; only fetch when the user
        // actually opens the D-ATIS pane.
        let _atisLoadedFor = null;
        let _atisRequestGeneration = 0;
        async function loadAtisFor(icao, force) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            if (!force && _atisLoadedFor === code) return;
            _atisLoadedFor = code;
            const requestGeneration = ++_atisRequestGeneration;
            const issuedEl = document.getElementById('atisIssued');
            const letterEl = document.getElementById('atisLetter');
            const rawEl    = document.getElementById('rawAtis');
            if (rawEl)    rawEl.innerText    = 'Loading D-ATIS…';
            if (letterEl) letterEl.innerText = '…';
            if (issuedEl) issuedEl.innerText = '';
            try {
                const data = await secureFetch(`/api/atis?station=${code}`, !!force);
                if (requestGeneration !== _atisRequestGeneration || document.getElementById('icao')?.value.trim().toUpperCase() !== code) return;
                if (data._efbOffline || data._offline || data._stale) throw new Error('ATIS data unavailable offline');
                renderAtis(code, data);
            } catch(e) {
                if (requestGeneration !== _atisRequestGeneration || document.getElementById('icao')?.value.trim().toUpperCase() !== code) return;
                _atisLoadedFor = null;
                renderAtis(code, { error: e.message || 'Fetch failed' });
            }
        }

        // Render a D-ATIS payload. The backend returns structured fields:
        //   { letter, issued, arrival: {letter,issued,text}, departure: {...},
        //     single: {letter,text}, raw, source, fetched }
        // We render Arrival and Departure as separate blocks each with its own
        // letter badge, since they're usually different letters at busy fields
        // (RCTP currently shows Q arrival / L departure).
        function _escapeHtml(s) {
            return String(s || '').replace(/[&<>"']/g, c =>
                ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        }
        function _fmtIssued(issued, fetched) {
            if (issued) {
                const t = new Date(issued);
                if (!Number.isNaN(t.getTime())) {
                    return `${String(t.getUTCDate()).padStart(2,'0')}/${String(t.getUTCMonth()+1).padStart(2,'0')} ${String(t.getUTCHours()).padStart(2,'0')}:${String(t.getUTCMinutes()).padStart(2,'0')}Z`;
                }
                // Upstream string isn't a recognised date — show it verbatim.
                if (/^\d{4}-\d{2}-\d{2}/.test(issued)) return issued;
            }
            if (fetched) {
                const ageMin = Math.max(0, Math.floor((Date.now() - fetched) / 60000));
                return `Fetched ${ageMin}m ago`;
            }
            return '—';
        }
        function _atisBlockHtml(label, block, fetched) {
            if (!block) return '';
            const letter = (block.letter || '').toString().slice(0,1).toUpperCase() || '—';
            const issued = _fmtIssued(block.issued, fetched);
            const text   = _escapeHtml((block.text || '').trim() || '(empty broadcast)');
            return `
                <div class="atis-block">
                    <div class="atis-block-head">
                        <div>
                            <div class="atis-block-label">${label}</div>
                            <div class="atis-block-issued">${issued}</div>
                        </div>
                        <div class="atis-letter-badge">${letter}</div>
                    </div>
                    <pre class="atis-body">${text}</pre>
                </div>`;
        }

        function renderAtis(icao, d) {
            const cardEl   = document.getElementById('atisCard');
            const issuedEl = document.getElementById('atisIssued');
            const letterEl = document.getElementById('atisLetter');
            const rawEl    = document.getElementById('rawAtis');
            if (!cardEl || !rawEl || !letterEl || !issuedEl) return;

            // No clowd.io data — fall back to embedding atis.guru directly
            // in an iframe loaded by the user's browser (their residential
            // IP works fine; only our Vercel egress is blocked). Always show
            // the voice ATIS frequency from the local DB as the surest
            // tune-and-listen fallback, and an "Open ↗" button that pops the
            // source up in a new tab in case the iframe is X-Frame-Options'd.
            if (!d || d.error) {
                cardEl.classList.add('is-empty');
                letterEl.innerText = '—';
                issuedEl.innerText = '';
                const srcEl = document.getElementById('atisSource');
                if (srcEl) {
                    srcEl.textContent = 'atis.guru';
                    srcEl.href = `https://atis.guru/atis/${(icao || '').toUpperCase()}`;
                }
                const headBtn = document.getElementById('atisHeadOpenBtn');
                if (headBtn) headBtn.style.display = 'none';

                // Voice ATIS / AWOS reminder — compact inline pill, not a
                // hero element. Just label · freq · optional detail.
                let voiceAtis = '';
                if (typeof lookupFrequencies === 'function') {
                    const freqs = lookupFrequencies(icao) || [];
                    const a = freqs.find(f => f.t === 'ATIS') || freqs.find(f => f.t === 'AWOS');
                    if (a) {
                        const label = a.t === 'AWOS' ? 'AWOS' : 'Voice ATIS';
                        voiceAtis = `
                            <span class="atis-voice-card">
                                <span class="atis-voice-label">${label}</span>
                                <span class="atis-voice-freq">${a.f.toFixed(3)} MHz</span>
                                ${a.d ? `<span class="atis-voice-detail">· ${_escapeHtml(a.d)}</span>` : ''}
                            </span>`;
                    }
                }

                const upstreamStatus = (d && typeof d.status === 'number') ? d.status : null;
                const safeIcao = _escapeHtml(icao);
                // Iframe-embedding atis.guru doesn't work — they ship
                // X-Frame-Options. Show a compact, action-oriented card:
                // the explanation, the voice frequency from the local DB,
                // and a prominent button that pops atis.guru in a new tab.
                rawEl.innerHTML = `
                    <div class="atis-fallback">
                        <button class="atis-open-source"
                                onclick="openAtisPopup('${safeIcao}','guru')">
                            <span class="atis-open-source-icon">🛰</span>
                            <span class="atis-open-source-text">
                                <span class="atis-open-source-title">Open D-ATIS on atis.guru</span>
                                <span class="atis-open-source-sub">atis.guru / ${safeIcao} ↗</span>
                            </span>
                        </button>
                        ${voiceAtis}
                        <div class="atis-fallback-note">
                            ${voiceAtis
                              ? `If ${safeIcao} doesn't have D-ATIS, tune the voice ATIS frequency above.`
                              : `This airport may not broadcast D-ATIS.`}
                        </div>
                        <button onclick="loadAtisFor('${safeIcao}',true)"
                                class="atis-retry-btn">↺ Retry D-ATIS lookup</button>
                        ${upstreamStatus ? `<div class="atis-diag">clowd.io: HTTP ${upstreamStatus}${d?.detail ? ' · ' + _escapeHtml(d.detail) : ''}</div>` : ''}
                    </div>`;
                return;
            }

            cardEl.classList.remove('is-empty');

            // Reflect the data source and wire the link to the correct API URL.
            const srcEl = document.getElementById('atisSource');
            if (srcEl && d.source) {
                srcEl.textContent = d.source;
                srcEl.href = d.source === 'atis.info'      ? `https://atis.info/api/${icao}`
                           : d.source === 'datis.clowd.io' ? `https://datis.clowd.io/api/${icao}`
                           : 'https://atis.info';
            }

            // Build structured blocks. Use the structured fields when present;
            // fall back to a single block from `raw` otherwise.
            const blocks = [];
            if (d.arrival)   blocks.push(_atisBlockHtml('ARRIVAL ATIS',   d.arrival,   d.fetched));
            if (d.departure) blocks.push(_atisBlockHtml('DEPARTURE ATIS', d.departure, d.fetched));
            if (d.single)    blocks.push(_atisBlockHtml('ATIS',           d.single,    d.fetched));
            if (blocks.length === 0 && d.raw) {
                blocks.push(`<pre class="atis-body">${_escapeHtml(d.raw)}</pre>`);
            }

            // The top-of-card letter/header is redundant when we have
            // separate Arrival + Departure blocks (each with their own
            // badge). Collapse it to a station summary in that case.
            const hasBlocks = (d.arrival || d.departure || d.single) ? true : false;
            cardEl.classList.toggle('has-blocks', hasBlocks);
            if (hasBlocks) {
                letterEl.innerText = (icao || '').toString().toUpperCase();
                issuedEl.innerText = '';
            } else {
                letterEl.innerText = (d.letter || '—').toString().slice(0,1).toUpperCase();
                issuedEl.innerText = _fmtIssued(d.issued, d.fetched);
            }

            // "Open ↗" popup toolbar above the blocks — lets the pilot pull
            // up the full clowd.io page in a new tab if they want the
            // unprocessed source view. Only shown when the data actually
            // came from clowd.io (atis.guru iframe case has its own button).
            // Show the in-header "Open ↗" button when a known JSON source
            // supplied the data. Wire it to the correct source's web view.
            const headBtn = document.getElementById('atisHeadOpenBtn');
            if (headBtn) {
                const srcKey = d.source === 'atis.info' ? 'info'
                             : d.source === 'datis.clowd.io' ? 'clowd'
                             : null;
                if (srcKey) {
                    headBtn.style.display = '';
                    headBtn.onclick = () => openAtisPopup(icao, srcKey);
                } else {
                    headBtn.style.display = 'none';
                }
            }
            rawEl.innerHTML = blocks.join('');
        }

        // Open the source's web view in a popup window. We use window.open
        // with a size so it pops as a small floating window on desktop and
        // a normal tab on mobile (browsers ignore the size args on phones).
        function openAtisPopup(icao, source) {
            const code = (icao || '').toString().toUpperCase();
            let url;
            switch (source) {
                case 'info':  url = `https://atis.info/api/${code}`;         break;
                case 'clowd': url = `https://datis.clowd.io/api/${code}`;   break;
                default:      url = `https://atis.guru/atis/${code}`;       break;
            }
            const w = 720, h = 720;
            const x = Math.max(0, (window.screen?.width  || 1024) / 2 - w / 2);
            const y = Math.max(0, (window.screen?.height || 768)  / 2 - h / 2);
            window.open(url, `atis_${code}_${source}`,
                `width=${w},height=${h},left=${x},top=${y},noopener,noreferrer`);
        }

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
                ['labelVisVal','labelVisVal2'], ['tafIssued','tafIssued2'],
                ['notamList','notamList2'], ['sigairmetList','sigairmetList2']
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
            document.getElementById('icao').value = '';
            document.getElementById('icao').focus();
            toggleClearBtn();
        }

        // ================================================================
        // 25. AWOS MODAL
        // ================================================================
        // Live KMHR AWOS. The old awosnet.com sensor page is down; we now point at
        // kmhr.awos.live. It's https (no mixed-content), so load it straight into the
        // iframe — no scrape proxy needed. If the site refuses to be framed, the
        // "OPEN SITE ↗" button in the modal header opens it in a new tab.
        const KMHR_AWOS_URL = 'https://kmhr.awos.live/home';
        function openAwosModal() {
            const modal  = document.getElementById('awosModal');
            const iframe = document.getElementById('awosFrame');
            if (!modal || !iframe) { console.error('AWOS modal elements not found'); return; }
            modal.classList.add('active');
            iframe.removeAttribute('srcdoc');
            iframe.src = KMHR_AWOS_URL;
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
                    <div style="font-size:13px;color:#8e8e93;line-height:1.7;max-width:280px;margin-bottom:28px;">
                        This site blocks embedded viewing for security reasons.
                        Tap the button below to open it in your browser.
                    </div>
                    <a href="${safeUrl}" target="_blank"
                       style="background:#0a84ff;color:#fff;padding:13px 28px;
                              border-radius:12px;text-decoration:none;
                              font-size:15px;font-weight:800;display:inline-block;">
                        Open in Browser ↗
                    </a>
                    <div style="margin-top:16px;font-size:11px;color:#444;">${safeText}</div>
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
                        <div style="font-size:13px;color:#8e8e93;line-height:1.7;max-width:280px;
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
                        <div style="margin-top:16px;font-size:11px;color:#444;">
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
        function showWelcomeOverlay() {
            const overlay = document.getElementById('welcomeOverlay');
            if (!overlay) return;
        
            // Position top flush with the bottom of the tabs bar
            const tabs = document.querySelector('.tabs');
            if (tabs) {
                overlay.style.top = tabs.getBoundingClientRect().bottom + 'px';
            } else {
                overlay.style.top = '108px';
            }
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
            const tabs = document.querySelector('.tabs');
            if (tabs) overlay.style.top = tabs.getBoundingClientRect().bottom + 'px';
        });
    
        // ================================================================
        // 26. TOAST & OFFLINE BANNER
        // ================================================================
        function showToast(message, duration = 3000) {
            document.querySelector('.toast-msg')?.remove();
            const toast = document.createElement('div');
            toast.className = 'toast-msg'; toast.innerText = message;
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
                <span style="margin-left:8px;background:rgba(0,0,0,0.25);padding:2px 10px;border-radius:10px;font-size:10px;">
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
            if (localStorage.getItem('efb_storage_mode') === 'cloud') cloudRestoreAll();
        });
        window.addEventListener('offline', () => { showOfflineBanner(Date.now()); });

        // ── AUTO-REFRESH ON APP REOPEN ──────────────────────────────────────────
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible') return;
            const icao = document.getElementById('icao').value.trim();
            if (!icao) return;
            const lastLoad = parseInt(localStorage.getItem('efb_last_load_ts') || '0');
            const elapsed  = localStorage.getItem('efb_last_success_icao') === icao.toUpperCase() ? Date.now() - lastLoad : Infinity;
            if (typeof checkMins === 'function') checkMins();
            const ONE_HOUR = 60 * 60 * 1000;
            const FIVE_MIN = 5 * 60 * 1000;
            if (elapsed > ONE_HOUR) {
                // Data is stale — force refresh (clear all caches)
                console.log(`[Reopen] ${Math.round(elapsed/60000)}m elapsed — FORCE refreshing ${icao} (data > 1hr)`);
                showToast(`⚠️ Data expired — refreshing ${icao}…`);
                loadData(true);
                // Also force-refresh dashboard airports if enabled
                if (typeof multiAirports !== 'undefined' && multiAirports.length > 0) {
                    forceRefreshDashboard();
                }
            } else if (elapsed > FIVE_MIN) {
                console.log(`[Reopen] ${Math.round(elapsed/60000)}m elapsed — auto-refreshing ${icao}`);
                showToast(`↻ Refreshing ${icao}…`);
                loadData();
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
                if (visUnit === 'm')        visLine = visRaw >= 9999 ? '10km+ (CAVOK)' : `${visRaw}m`;
                else if (visUnit === 'km')  visLine = visRaw >= 10   ? '10km+ (CAVOK)' : `${visRaw}km`;
                else                        visLine = visRaw >= 10    ? 'P6SM'           : `${visRaw} SM`;
            }

            // Ceiling / sky
            const ceilLayer = m.clouds?.find(c => ['BKN','OVC','VV'].includes(c.type));
            const skyLayer  = m.clouds?.[0];
            let ceilLine = 'CLR (no ceiling)';
            if (ceilLayer)      ceilLine = `${ceilLayer.type} ${String(ceilLayer.altitude * 100).padStart(0,'')} ft (ceiling)`;
            else if (skyLayer)  ceilLine = `${skyLayer.type} ${skyLayer.altitude * 100} ft (not a ceiling)`;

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

                const fmtTafWind = f => {
                    const wd = f.wind?.direction?.repr === 'VRB' ? 'VRB' : (f.wind?.direction?.value != null ? String(f.wind.direction.value).padStart(3,'0') + '°' : '—');
                    const ws = f.wind?.speed?.value != null ? `/${f.wind.speed.value}kt` : '';
                    return `${wd}${ws}`;
                };

                const fmtTafVis = f => {
                    const v = f.visibility?.value;
                    if (v == null) return '—';
                    const u = (f.visibility?.units || 'sm').toLowerCase();
                    if (u === 'm') return v >= 9999 ? '10km+' : `${v}m`;
                    return v >= 10 ? 'P6SM' : `${v}SM`;
                };

                const lines = ['\n📅 TAF'];
                if (current) {
                    const cWind = fmtTafWind(current);
                    const cVis  = fmtTafVis(current);
                    lines.push(`• Now (${fmtTafTime(current.start_time.dt)}): ${current.flight_rules} · ${cWind} · ${cVis}`);
                }
                if (worstPeriod && worstPeriod !== current) {
                    const wWind = fmtTafWind(worstPeriod);
                    const wVis  = fmtTafVis(worstPeriod);
                    lines.push(`• Worst next 12h (${fmtTafTime(worstPeriod.start_time.dt)}): ${worstPeriod.flight_rules} · ${wWind} · ${wVis}`);
                } else if (!worstPeriod) {
                    lines.push('• No significant changes forecast in next 12h');
                }
                if (rawTaf && rawTaf.length > 5 && !rawTaf.includes('No TAF')) {
                    lines.push(rawTaf);
                }
                tafSection = lines.join('\n');
            }

            // ── NOTAMs section ──
            let notamSection = '';
            try {
                const cacheKey = `cache_notam_${icao}`;
                const cached = localStorage.getItem(cacheKey);
                if (cached) {
                    const c = JSON.parse(cached);
                    const notams = Array.isArray(c.data) ? c.data : [];
                    if (notams.length > 0) {
                        const critical = notams.filter(n => /(CLSD|CLOSED|U\/S|UNSERVICEABLE|FAIL|OTS|OUT OF SERVICE)/i.test(n.traditional || n.text || ''));
                        const warn     = notams.filter(n => /(OBST|OBSTACLE|WORK|WIP|SNOW|ICE|DANGER|HAZARD|CRANE)/i.test(n.traditional || n.text || '') && !critical.includes(n));
                        const summary  = `⚠️ NOTAMs: ${notams.length} active${critical.length ? ` (${critical.length} critical)` : ''}`;
                        const topLines = [...critical, ...warn].slice(0, 3).map(n => {
                            const txt = (n.traditional || n.text || '').slice(0, 120);
                            return `  • ${txt}`;
                        });
                        notamSection = '\n' + [summary, ...topLines].join('\n');
                    }
                }
            } catch(e) { /* NOTAM cache read failure is non-fatal */ }

            // ── Footer ──
            const footer = `\n${'─'.repeat(25)}\nShared via METAR GO · Advisory only — not for operational use`;

            // ── Assemble ──
            const briefing = [header, catLine, metarSection, tafSection, notamSection, footer]
                .filter(s => s && s.trim())
                .join('\n');

            // ── Share or copy ──
            const title = `${icao} Flight Briefing · ${rules}`;
            if (navigator.share) {
                try {
                    await navigator.share({ title, text: briefing });
                    return; // share sheet handled it
                } catch(e) {
                    if (e.name === 'AbortError') return; // user cancelled — don't fall through to copy
                }
            }

            // Fallback: copy to clipboard
            try {
                await navigator.clipboard.writeText(briefing);
                showToast('📋 Briefing copied to clipboard');
            } catch(e) {
                const ta = document.createElement('textarea');
                ta.value = briefing;
                ta.style.cssText = 'position:fixed;opacity:0;';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                showToast('📋 Briefing copied to clipboard');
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
                if      (visUnit === 'm')  visStr = visRaw >= 9999 ? '10 km+ (CAVOK)' : `${visRaw} m`;
                else if (visUnit === 'km') visStr = visRaw >= 10   ? '10 km+ (CAVOK)' : `${visRaw} km`;
                else                       visStr = visRaw >= 10   ? 'P6SM'            : `${visRaw} SM`;
            }

            // Sky / Ceiling
            const clouds   = m.clouds || [];
            const ceilLayer = clouds.find(c => ['BKN','OVC','VV'].includes(c.type));
            const allSkyStr = clouds.map(c => `${c.type} ${c.altitude * 100} ft`).join('  ·  ');
            let ceilStr = clouds.length ? allSkyStr : 'CLR / SKC';
            if (ceilLayer) ceilStr = `${ceilLayer.type} ${ceilLayer.altitude * 100} ft (ceiling)${clouds.length > 1 ? '  ·  ' + allSkyStr : ''}`;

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
                const fmtW    = f  => {
                    const wd = f.wind?.direction?.repr === 'VRB' ? 'VRB' : (f.wind?.direction?.value != null ? String(f.wind.direction.value).padStart(3,'0') + '°' : '—');
                    const ws = f.wind?.speed?.value != null ? `/${f.wind.speed.value} kt` : '';
                    return `${wd}${ws}`;
                };
                const fmtV    = f  => {
                    const v = f.visibility?.value;
                    if (v == null) return '—';
                    const u = (f.visibility?.units || 'sm').toLowerCase();
                    if (u === 'm') return v >= 9999 ? '10km+' : `${v}m`;
                    return v >= 10 ? 'P6SM' : `${v}SM`;
                };
                const fmtCeil = f  => {
                    const cl = (f.clouds || []).find(c => ['BKN','OVC','VV'].includes(c.type));
                    return cl ? `${cl.type} ${cl.altitude * 100}ft` : '';
                };
                const cc  = { VFR: '#1a7a1a', MVFR: '#7a6000', IFR: '#9a1a1a', LIFR: '#5a1a7a' };
                const rows = tafDataCache.map(f => {
                    const isNow  = nowTs >= new Date(f.start_time.dt).getTime() && nowTs < new Date(f.end_time.dt).getTime();
                    const wxP    = (f.weather || []).map(w => w.repr || '').filter(Boolean).join(' ');
                    const ceil   = fmtCeil(f);
                    const type   = f.type || '';
                    const color  = cc[f.flight_rules] || '#333';
                    return `<div class="pp-taf-period" style="${isNow ? 'background:#e8f5e8;border-left:3px solid #1a7a1a;padding-left:9px;' : ''}">` +
                        `<span style="font-weight:700;color:#222;">${fmtT(f.start_time.dt)}–${fmtT(f.end_time.dt)}</span>` +
                        (type ? `<span style="background:#ddd;color:#555;padding:1px 5px;border-radius:3px;font-size:10px;margin-left:6px;">${type}</span>` : '') +
                        `<span style="float:right;font-weight:900;color:${color};">${f.flight_rules || '—'}</span>` +
                        `<div style="margin-top:3px;color:#444;font-size:10.5px;">Wind ${fmtW(f)} · Vis ${fmtV(f)}${ceil ? ' · ' + ceil : ''}${wxP ? ' · ' + wxP : ''}</div>` +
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

            // ── SIGMET / AIRMET ──
            let sigHTML = '';
            const sigEl = document.getElementById('sigairmetList') || document.getElementById('sigairmetList2');
            if (sigEl) {
                const txt = sigEl.textContent.trim();
                if (txt && !txt.toLowerCase().includes('none') && txt.length > 4) {
                    sigHTML = `<h2>SIGMET / AIRMET</h2><div style="font-size:11px;color:#333;line-height:1.5;">${sigEl.innerHTML}</div>`;
                }
            }

            // ── NOTAMs ──
            let notamHTML = '<p style="color:#888;font-style:italic;font-size:12px;">No NOTAMs cached.</p>';
            try {
                const cached = localStorage.getItem(`cache_notam_${icao}`);
                if (cached) {
                    const c      = JSON.parse(cached);
                    const notams = Array.isArray(c.data) ? c.data : [];
                    if (notams.length > 0) {
                        const isCrit = n => /(CLSD|CLOSED|U\/S|UNSERVICEABLE|FAIL|OTS|OUT OF SERVICE)/i.test(n.traditional || n.text || '');
                        const isWarn = n => /(OBST|OBSTACLE|WORK|WIP|SNOW|ICE|DANGER|HAZARD|CRANE|LASER|RESTRICTED|TRIGGER)/i.test(n.traditional || n.text || '') && !isCrit(n);
                        const crit   = notams.filter(isCrit);
                        const warn   = notams.filter(isWarn);
                        const info   = notams.filter(n => !isCrit(n) && !isWarn(n));
                        const grp = (arr, cls, label) => {
                            if (!arr.length) return '';
                            const col = cls === 'pp-notam-critical' ? '#b00000' : cls === 'pp-notam-warn' ? '#8a4500' : '#555';
                            return `<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;margin:10px 0 4px;color:${col};">${label} (${arr.length})</div>` +
                                arr.map(n => `<div class="${cls}">• ${(n.traditional || n.text || '').replace(/\n/g,' ').trim()}</div>`).join('');
                        };
                        notamHTML = `<div style="font-size:11px;color:#666;margin-bottom:8px;">${notams.length} active NOTAM${notams.length !== 1 ? 's' : ''}</div>` +
                            grp(crit, 'pp-notam-critical', '🔴 Critical') +
                            grp(warn, 'pp-notam-warn',     '⚠️ Caution') +
                            grp(info, 'pp-notam-info',     'ℹ️ Info');
                    }
                }
            } catch(e) {}

            // ── Assemble HTML ──
            const html = `
                <div style="margin-bottom:18px;padding-bottom:16px;border-bottom:2px solid #eee;">
                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
                        <div>
                            <div style="font-size:26px;font-weight:900;letter-spacing:2px;font-family:'SF Mono','Courier New',monospace;color:#111;">${icao}</div>
                            <div style="font-size:14px;color:#333;margin-top:2px;font-weight:600;">${stName}</div>
                            <div style="font-size:11px;color:#777;margin-top:2px;">${[stElev, stCoords].filter(Boolean).join('  ·  ')}</div>
                        </div>
                        <span class="pp-cat" style="background:${catBg[rules]||'#f4f4f6'};color:${catColor[rules]||'#333'};flex-shrink:0;">${rules}</span>
                    </div>
                    <div style="font-size:10px;color:#999;margin-top:8px;">Generated ${utcStr}</div>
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

                ${sigHTML}

                <h2>NOTAMs</h2>
                ${notamHTML}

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
                h2 { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #444; border-bottom: 1.5px solid #e0e0e0; padding-bottom: 4px; margin: 18px 0 8px; }
                h2:first-of-type { margin-top: 4px; }
                .pp-raw { font-family: 'SF Mono','Courier New',monospace; font-size: 11px; background: #f4f4f6; border-radius: 6px; padding: 8px 12px; word-break: break-all; margin-bottom: 8px; color: #111; border-left: 3px solid #ccc; }
                .pp-grid { display: grid; grid-template-columns: 120px 1fr; gap: 3px 10px; font-size: 12px; margin-bottom: 6px; }
                .pp-label { font-weight: 700; color: #555; font-size: 11px; }
                .pp-cat { display: inline-block; padding: 4px 14px; border-radius: 6px; font-weight: 900; font-size: 14px; letter-spacing: 1.5px; }
                .pp-taf-period { font-size: 11px; margin: 3px 0; padding: 5px 10px; background: #f4f4f6; border-radius: 5px; font-family: 'SF Mono','Courier New',monospace; }
                .pp-notam-critical { color: #b00000; font-size: 11px; margin: 3px 0; line-height: 1.4; }
                .pp-notam-warn     { color: #8a4500; font-size: 11px; margin: 3px 0; line-height: 1.4; }
                .pp-notam-info     { color: #333;    font-size: 11px; margin: 3px 0; line-height: 1.4; }
                .pp-footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #ddd; font-size: 9px; color: #999; text-align: center; }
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
                { label: '~3k ft',  wId: 'wind3k2',  tId: 'temp3k2',  iId: 'isa3k2'  },
                { label: '~5k ft',  wId: 'wind5k2',  tId: 'temp5k2',  iId: 'isa5k2'  },
                { label: '~10k ft', wId: 'wind10k2', tId: 'temp10k2', iId: 'isa10k2' },
                { label: '~18k ft', wId: 'wind18k2', tId: 'temp18k2', iId: 'isa18k2' },
            ];
            const rows = levels.map(l => {
                const wind = document.getElementById(l.wId)?.textContent?.trim() || '--';
                const temp = document.getElementById(l.tId)?.textContent?.trim() || '--';
                const isa  = document.getElementById(l.iId)?.textContent?.trim() || '--';
                return `<tr>
                    <td style="font-weight:700;color:#0a6abf;font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${l.label}</td>
                    <td style="font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${wind}</td>
                    <td style="font-family:'SF Mono','Courier New',monospace;padding:4px 10px;border-bottom:1px solid #eee;">${temp}</td>
                    <td style="font-size:10px;font-weight:700;padding:4px 10px;border-bottom:1px solid #eee;">${isa}</td>
                </tr>`;
            }).join('');
            return `<table style="border-collapse:collapse;font-size:12px;width:100%;margin-bottom:4px;border:1px solid #e0e0e0;border-radius:6px;overflow:hidden;">
                <thead><tr style="background:#f4f4f6;">
                    <th style="text-align:left;padding:5px 10px;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Level</th>
                    <th style="text-align:left;padding:5px 10px;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Wind</th>
                    <th style="text-align:left;padding:5px 10px;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">Temp</th>
                    <th style="text-align:left;padding:5px 10px;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#666;font-weight:700;">ISA Δ</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>
            <div style="font-size:9px;color:#aaa;margin-top:2px;">NWP model data · advisory only</div>`;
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
                const res = await fetch('/api/status');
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
        function dismissSplash() {
            const screen = document.getElementById('launchScreen');
            if (!screen) return;
            screen.classList.add('fade-out');
            setTimeout(() => { screen.style.display = 'none'; }, 420);
        }

        document.addEventListener('DOMContentLoaded', async () => {
            const screen = document.getElementById('launchScreen');

            // Minimum splash visibility (800ms) + status check — run in parallel
            const [status] = await Promise.all([
                runLaunchAnimation(),
                new Promise(r => setTimeout(r, 800))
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
                console.log('[Staging] Preview build — SW bypassed, What\'s New always shown');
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

        function getTabOrder() {
            const enabled = document.getElementById('toggleMultiDashboard')?.checked;
            if (enabled) return ['dashboard', 'weather', 'info', 'atc', 'world', 'map', 'tools', 'settings', 'help'];
            return ['metar', 'taf', 'info', 'atc', 'world', 'map', 'tools', 'settings', 'help'];
        }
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
                       t.closest('#tools-extension-panel') ||
                       t.closest('#windsAloftModal') ||        // modal content — don't swipe
                       t.closest('.map-layer-bar') ||          // horizontally scrollable map controls
                       t.closest('.map-level-bar') ||
                       t.closest('#multiMap') ||               // dashboard map — Leaflet handles pan
                       t.closest('.dash-taf-block') ||        // per-card forecast text — don't swipe
                       t.closest('.leaflet-container') ||      // any other Leaflet map
                       (t.tagName === 'INPUT' && t.type === 'range') || // sliders are horizontal too
                       document.getElementById('windsAloftModal')?.style.display === 'flex' || // backdrop tap
                       document.getElementById('formula-modal')?.style.display === 'flex' ||   // other modals
                       (typeof toolsExtensionState !== 'undefined' && toolsExtensionState.isOpen) ||
                       window._sortMode?.active;
            }

            document.addEventListener('touchstart', e => {
                // Always reset state on new touch
                settled = false;
                isHoriz = false;
                locked  = false;
                if (blocked(e.target)) {
                    locked = true;   // prevent any gesture from this touch
                    return;
                }
                sx = e.touches[0].clientX;
                sy = e.touches[0].clientY;
            }, { passive: true });

            document.addEventListener('touchmove', e => {
                if (locked) return;
                if (settled) { if (isHoriz) e.preventDefault(); return; }
                const dx = e.touches[0].clientX - sx;
                const dy = e.touches[0].clientY - sy;
                if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                settled = true;
                isHoriz = Math.abs(dx) > Math.abs(dy) * ANGLE;
                if (!isHoriz) locked = true;
                else e.preventDefault();
            }, { passive: false });

            document.addEventListener('touchend', e => {
                if (!isHoriz || locked) return;
                const dx = e.changedTouches[0].clientX - sx;
                if (Math.abs(dx) < MIN_DIST) return;

                const order = getTabOrder();
                const cur   = document.querySelector('.view-section.active')?.id.replace('tab-', '');
                const idx   = order.indexOf(cur);
                if (idx === -1) return;

                // swipe right (dx > 0) → go to previous tab; left → next tab
                const next = dx > 0
                    ? order[(idx - 1 + order.length) % order.length]
                    : order[(idx + 1) % order.length];

                setTab(next);
            }, { passive: true });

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
                multiAirports = JSON.parse(localData);
            } else {
                multiAirports = [];
            }
            // Paint cards immediately from last-known local cache, then refresh below.
            hydrateMultiCacheFromLocal();
            renderMultiDashboard();
            // Restore saved view (Grid / Map) — must run after multiGrid + multiMap exist
            if (typeof getDashView === 'function' && typeof setDashView === 'function') {
                setDashView(getDashView());
            }

            // Auto-refresh every 5 minutes
            if (multiRefreshInterval) clearInterval(multiRefreshInterval);
            if (multiAirports.length > 0) {
                refreshMultiData();
                multiRefreshInterval = setInterval(refreshMultiData, MULTI_REFRESH_MS);
            }
        }

        async function saveMultiAirports() {
            localStorage.setItem('efb_multi_airports', JSON.stringify(multiAirports));
            await Storage.set('efb_multi_airports', multiAirports);
        }

        async function addMultiAirport() {
            const input = document.getElementById('multiAddInput');
            const raw   = input.value.trim().toUpperCase();

            if (!raw || raw.length < 3 || raw.length > 4) {
                showToast('⚠️ Enter a 3-letter IATA or 4-letter ICAO code');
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
                    const res = await secureFetch(`/api/weather?type=search&station=${raw}`);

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
                    multiRefreshInterval = setInterval(refreshMultiData, MULTI_REFRESH_MS);
                }

            } catch(e) {
                console.error('[addMultiAirport] Error:', e);
                showToast(`❌ Failed to resolve "${raw}" — check connection`);
            } finally {
                if (addBtn) { addBtn.innerText = '+ Add'; addBtn.disabled = false; }
            }
        }

        function removeMultiAirport(icao) {
            multiAirports = multiAirports.filter(i => i !== icao);
            delete multiDataCache[icao];
            saveMultiAirports();
            renderMultiDashboard();
            
            if (multiAirports.length === 0 && multiRefreshInterval) {
                clearInterval(multiRefreshInterval);
                multiRefreshInterval = null;
            }
        }

        async function fetchMultiAirportData(icao, force = false) {
            if (_fetchingIcaos.has(icao)) return;   // already in-flight for this airport
            _fetchingIcaos.add(icao);
            try {
                // Check TAF cache first to avoid unnecessary fetch
                const tafCacheKey = `cache_/api/weather?type=taf&station=${icao}`;
                const tafCached   = localStorage.getItem(tafCacheKey);
                let tafPromise    = null;
                if (!tafCached) {
                    // Fire TAF fetch in parallel with METAR+Station
                    tafPromise = secureFetch(`/api/weather?type=taf&station=${icao}`).catch(() => null);
                }

                // Fetch METAR + Station in parallel
                const [metarRes, stationRes] = await Promise.allSettled([
                    secureFetch(`/api/weather?type=metar&station=${icao}`, force),
                    secureFetch(`/api/weather?type=station&station=${icao}`)
                ]);

                // Resolve TAF
                let hasTaf = false;
                if (tafCached) {
                    try { hasTaf = !!(JSON.parse(tafCached).data?.raw); } catch(e) {}
                } else if (tafPromise) {
                    const taf = await tafPromise;
                    hasTaf = !!(taf?.raw && !taf?.error);
                }

                if (metarRes.status === 'fulfilled' && metarRes.value && !metarRes.value.error) {
                    const station = stationRes.status === 'fulfilled' ? stationRes.value : null;
                    multiDataCache[icao] = {
                        metar:            metarRes.value,
                        hasTaf,
                        stationName:      station?.name || icao,
                        stationIata:      station?.iata || '',
                        stationCountry:   station?.country || '',
                        stationElevation: station?.elevation_ft ?? null,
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

        async function forceRefreshDashboard() {
            if (rateLimitUntil() > Date.now()) { showToast(rateLimitError(rateLimitUntil()).message); return; }
            const btn = document.getElementById('multiRefreshBtn');
            if (btn) { btn.innerText = '⏳ Refreshing...'; btn.disabled = true; }
            
            // Force the network request without deleting the last-known observation.
            await refreshMultiData(true);
            
            const now = new Date();
            const timeStr = `${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;
            const el = document.getElementById('multiLastUpdated');
            if (el) el.innerText = `Last refreshed: ${timeStr}`;
            
            if (btn) { btn.innerHTML = '↻ Refresh'; btn.disabled = false; }
            showToast(rateLimitUntil() > Date.now() ? rateLimitError(rateLimitUntil()).message : 'Dashboard refresh complete');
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

        let multiRefreshInFlight = null;
        async function refreshMultiData(force = false) {
            if (multiRefreshInFlight) return multiRefreshInFlight;
            if (!force && (document.visibilityState !== 'visible' || rateLimitUntil() > Date.now())) return;
            const task = refreshMultiDataOnce(force);
            multiRefreshInFlight = task;
            try { return await task; }
            finally { if (multiRefreshInFlight === task) multiRefreshInFlight = null; }
        }

        async function refreshMultiDataOnce(force = false) {
            console.log(`[Multi] Refreshing ${multiAirports.length} airports (concurrency 2)...`);
            await _runPooled(multiAirports, 2, icao => fetchMultiAirportData(icao, force));
            // Update last-refreshed stamp
            const now = new Date();
            const timeStr = `${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}Z`;
            const el = document.getElementById('multiLastUpdated');
            if (el) el.innerText = `Auto-refreshed: ${timeStr}`;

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

        function renderMultiDashboard() {
            const grid = document.getElementById('multiGrid');
            const groupMode = (typeof getDashGroupMode === 'function') ? getDashGroupMode() : 'none';
            // is-grouped flips #multiGrid from CSS-grid to block stack. We apply it
            // not just for country/continent/custom modes but ALSO whenever a
            // Favourites pseudo-group is rendered, otherwise each <section> lands
            // in a grid cell and crushes the cards inside.

            if (multiAirports.length === 0) {
                grid.classList.remove('is-grouped');
                grid.innerHTML = '<div class="multi-loading">Add airports above to start tracking</div>';
                _ensureDashboardDelegates(grid);
                return;
            }

            const cardHtml = (icao) => {
                const cached = multiDataCache[icao];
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
                const entries = [...buckets.entries()].sort((a, b) => {
                    if (a[0] === 'XX') return 1;
                    if (b[0] === 'XX') return -1;
                    const an = (typeof ISO_COUNTRY_NAMES !== 'undefined' && ISO_COUNTRY_NAMES[a[0]]) || a[0];
                    const bn = (typeof ISO_COUNTRY_NAMES !== 'undefined' && ISO_COUNTRY_NAMES[b[0]]) || b[0];
                    return an.localeCompare(bn);
                });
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
                const entries = [...buckets.entries()].sort((a, b) => {
                    if (a[0] === 'Other') return 1;
                    if (b[0] === 'Other') return -1;
                    return a[0].localeCompare(b[0]);
                });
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

            // Reorder is only meaningful in pure flat mode (no favourites pinned, no country grouping)
            const canReorder = groupMode === 'none' && favIcaos.length === 0;
            if (reorderBtn) reorderBtn.style.display = canReorder ? '' : 'none';
            if (canReorder) {
                initSortable(grid, 'multi-card', 'btnReorderDashboard', async (from, to, isSave) => {
                    if (isSave) {
                        const items = [...grid.querySelectorAll('.multi-card')];
                        const newOrder = items.map(el => el.dataset.icao).filter(Boolean);
                        if (newOrder.length === multiAirports.length) {
                            multiAirports = newOrder;
                            await saveMultiAirports();
                            showToast('✅ Order saved');
                        }
                        renderMultiDashboard();
                        return;
                    }
                    const moved = multiAirports.splice(from, 1)[0];
                    multiAirports.splice(to, 0, moved);
                });
            }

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
                if (e.target.closest('.multi-card')) return;  // safety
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
            btn.innerText = open ? '📋 Hide forecast' : '📋 Show forecast';
            if (!open) return;

            const content = block.querySelector('.dash-taf-content');
            if (!content || content.dataset.loaded === '1') return;
            content.innerHTML = '<div class="dash-taf-loading">Loading forecast…</div>';

            try {
                let taf = null;
                const cached = localStorage.getItem(`cache_/api/weather?type=taf&station=${icao}`);
                if (cached) { try { taf = JSON.parse(cached).data; } catch(e) {} }
                if (!taf || !taf.raw) {
                    taf = await secureFetch(`/api/weather?type=taf&station=${icao}`).catch(() => null);
                }
                if (taf && taf.raw) {
                    const forecast = taf.forecast || (taf.data && taf.data.forecast) || [];
                    content.innerHTML = `${taf._efbRateLimited || rateLimitUntil() > Date.now() ? '<div style="color:var(--warn);font-weight:700">RATE LIMITED · cached forecast</div>' : ''}<div class="dash-taf-raw">${formatRawTaf(taf.raw, forecast)}</div>`;
                    content.dataset.loaded = '1';
                } else {
                    content.innerHTML = '<div class="dash-taf-empty">Forecast unavailable; verify official TAF.</div>';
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

        // The user's saved home airport, read synchronously from the settings input
        // (it's hydrated there at startup). Used to open the dashboard map centered
        // on somewhere meaningful instead of a zoomed-out whole-world view.
        function _dashDefaultAirport() {
            const el = document.getElementById('defaultIcaoInput');
            const v  = (el && el.value ? el.value : '').trim().toUpperCase();
            return v || null;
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

        // opts.recenter — snap the view back to the home airport / all pins.
        // We only recenter on the first open or when explicitly asked (entering the
        // map view), so a background data refresh never yanks the map out from under
        // the user while they're panning around.
        function renderMultiMap(opts) {
            opts = opts || {};
            const el = document.getElementById('multiMap');
            if (!el || typeof L === 'undefined') return;

            // Init once. maxBounds + minZoom keep the view locked to a single world
            // copy so zooming/pinching out can't reveal empty gray void beyond the
            // map (the container background is dark, so any polar strip blends in).
            if (!_multiMapInstance) {
                _multiMapInstance = L.map(el, {
                    center: [20, 0],
                    zoom: 2,
                    minZoom: 2,
                    zoomControl: true,
                    attributionControl: true,
                    maxBounds: [[-85, -180], [85, 180]],
                    maxBoundsViscosity: 1.0,
                });
                L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                    maxZoom: 18,
                    subdomains: 'abcd',
                    attribution: '© OpenStreetMap, © CARTO',
                }).addTo(_multiMapInstance);
                _addMultiMapLocateControl();
            }

            const shouldCenter = opts.recenter || !_multiMapCentered;

            // Clear previous markers
            _multiMapMarkers.forEach(m => _multiMapInstance.removeLayer(m));
            _multiMapMarkers = [];

            if (multiAirports.length === 0) {
                if (shouldCenter) {
                    _multiMapInstance.setView([20, 0], 2);
                    _multiMapCentered = true;
                }
                setTimeout(() => _multiMapInstance.invalidateSize(), 50);
                return;
            }

            const bounds = [];
            for (const icao of multiAirports) {
                const info = (typeof lookupAirport === 'function') ? lookupAirport(icao) : null;
                if (!info || info.lat == null || info.lon == null) continue;

                const cached = multiDataCache[icao];
                const m      = cached && cached.metar;
                const rules  = (m && m.flight_rules) || 'UNKN';
                const color  = _flightRulesColor(rules);
                const fav    = (typeof isFavorite === 'function') && isFavorite(icao);

                const html = `
                    <div class="map-pin ${fav ? 'is-fav' : ''}" style="background:${color};"
                         data-icao="${icao}">
                        <span class="map-pin-label">${icao}</span>
                    </div>`;
                const ic = L.divIcon({
                    className: 'map-pin-wrap',
                    html,
                    iconSize:    [60, 22],
                    iconAnchor:  [30, 11],
                    popupAnchor: [0, -10],
                });

                const marker = L.marker([info.lat, info.lon], { icon: ic });

                const rawLine = (m && m.raw) ? `<div class="map-popup-raw">${m.raw}</div>` : '';
                const ageMin  = (m && m.time && m.time.dt)
                    ? Math.floor((Date.now() - new Date(m.time.dt)) / 60000) : null;
                const ageStr  = ageMin == null ? '' : `<div class="map-popup-age">${ageMin}m ago</div>`;

                const popup = `
                    <div class="map-popup">
                        <div class="map-popup-head">
                            <span class="map-popup-icao">${icao}</span>
                            <span class="map-popup-rules" style="background:${color};
                                color:${rules === 'VFR' ? '#000' : '#fff'};">${rules}</span>
                        </div>
                        <div class="map-popup-name">${info.name || ''}</div>
                        ${rawLine}
                        ${ageStr}
                        <button class="map-popup-open" onclick="loadMultiAirport('${icao}')">Open ${icao} ▶</button>
                    </div>`;
                marker.bindPopup(popup, { closeButton: true, maxWidth: 280 });
                marker.addTo(_multiMapInstance);
                _multiMapMarkers.push(marker);
                bounds.push([info.lat, info.lon]);
            }

            if (shouldCenter) {
                _centerMultiMap(bounds);
                _multiMapCentered = true;
            }
            // Leaflet needs a size recalc after the parent becomes visible
            setTimeout(() => _multiMapInstance.invalidateSize(), 50);
        }

        // Decide where the map opens: prefer the user's home airport (a familiar,
        // useful starting point at a readable zoom), otherwise a single tracked
        // airport, otherwise fit all pins — never the zoomed-all-the-way-out globe.
        function _centerMultiMap(bounds) {
            if (!_multiMapInstance) return;
            const def = _dashDefaultAirport();
            if (def) {
                const info = (typeof lookupAirport === 'function') ? lookupAirport(def) : null;
                if (info && info.lat != null && info.lon != null) {
                    _multiMapInstance.setView([info.lat, info.lon], 7);
                    return;
                }
            }
            if (bounds.length === 1) {
                _multiMapInstance.setView(bounds[0], 7);
            } else if (bounds.length > 1) {
                _multiMapInstance.fitBounds(bounds, { padding: [40, 40], maxZoom: 7 });
            } else {
                _multiMapInstance.setView([20, 0], 2);
            }
        }

        // Small "📍" control that centers the map on the phone's GPS position on
        // demand — the on-tap alternative to opening at the home airport, without
        // forcing a location prompt every time the map is opened.
        function _addMultiMapLocateControl() {
            if (!_multiMapInstance || typeof L === 'undefined') return;
            const Locate = L.Control.extend({
                options: { position: 'topright' },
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
                _multiMapInstance.setView([latitude, longitude], 8);
                if (_multiMapMeMarker) _multiMapInstance.removeLayer(_multiMapMeMarker);
                _multiMapMeMarker = L.circleMarker([latitude, longitude], {
                    radius: 7, color: '#fff', weight: 2,
                    fillColor: '#0a84ff', fillOpacity: 0.9,
                }).addTo(_multiMapInstance);
            }, (err) => {
                const msg = err.code === 1
                    ? '🔒 Location permission denied — enable in browser settings'
                    : '❌ GPS unavailable or timed out';
                if (typeof showToast === 'function') showToast(msg);
            }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
        }

        // Replace a stuck Loading placeholder with a visible error state.
        // Keeps the user from staring at a spinner forever when AVWX is down/
        // rate-limited or the network drops.
        function _renderMultiCardError(icao, errMsg) {
            const cardEl = document.querySelector(`.multi-card[data-icao="${icao}"]`);
            if (!cardEl) return;
            const safe = String(errMsg || 'Fetch failed').slice(0, 80).replace(/[<>&]/g, '');
            cardEl.outerHTML = `
                <div class="multi-card multi-card-error" data-icao="${icao}"
                     onclick="forceRefreshDashboard()" title="Tap to retry">
                    <div class="multi-header">
                        <div style="display:flex;align-items:center;gap:8px;">
                            <div class="multi-icao">${icao}</div>
                            <div style="background:var(--danger);color:#fff;font-size:10px;font-weight:900;
                                        padding:2px 7px;border-radius:4px;letter-spacing:0.5px;">ERROR</div>
                        </div>
                        <div class="multi-remove"
                             onclick="event.stopPropagation();removeMultiAirport('${icao}')">×</div>
                    </div>
                    <div style="color:var(--danger);font-size:12px;margin-top:8px;line-height:1.4;">
                        ⚠️ ${safe}
                    </div>
                    <div style="color:var(--sub-text);font-size:11px;margin-top:6px;">
                        Tap card to retry · or remove with ×
                    </div>
                </div>`;
        }

        function renderMultiCard(icao) {
            const cached = multiDataCache[icao];
            if (!cached) return;
            
            const cardEl = document.querySelector(`[data-icao="${icao}"]`);
            if (cardEl) {
                cardEl.outerHTML = renderMultiCardHTML(icao, cached);
            } else {
                renderMultiDashboard();
            }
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
                            style="margin-top:8px;background:var(--accent);color:#fff;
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
                    No custom groups yet.<br>Create one in Settings → Dashboard Groups.</div>`;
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
            const ageColor = m._efbRateLimited || m._efbOffline ? 'var(--warn)' : ageMin > 60 ? 'var(--danger)' : 'var(--sub-text)';
            const rawMetar = m.raw || 'No raw data';
        
            return `
                <div class="multi-card" data-icao="${icao}" onclick="loadMultiAirport('${icao}')">
                    <div class="multi-header">
                        <div style="display:flex;align-items:center;gap:10px;">
                            <div style="display:flex;align-items:baseline;gap:5px;">
                                <div class="multi-icao">${icao}</div>
                                ${cached.stationIata
                                    ? `<div style="font-size:11px;font-weight:600;color:var(--sub-text);
                                                   font-family:'SF Mono',monospace;">${cached.stationIata}</div>`
                                    : ''}
                            </div>
                            <div style="background:${rulesBg};color:${rulesColor};font-size:11px;font-weight:900;padding:3px 9px;border-radius:5px;letter-spacing:0.5px;">${rules}</div>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;">
                            ${_dashStarBtnHtml(icao)}
                            ${_dashFolderBtnHtml(icao)}
                            <div class="multi-remove" onclick="event.stopPropagation();removeMultiAirport('${icao}')">×</div>
                        </div>
                    </div>
                    <div style="background:rgba(255,255,255,0.04);border-radius:6px;padding:10px;font-family:'SF Mono',monospace;font-size:12px;color:#e0e0e0;line-height:1.6;word-break:break-all;white-space:pre-wrap;margin-top:6px;">${formatRawMetar(rawMetar)}</div>
                    <div class="multi-age" style="color:${ageColor};margin-top:6px;">${m._efbRateLimited ? 'RATE LIMITED · cached · ' : m._efbOffline ? 'OFFLINE · cached · ' : ageMin > 60 ? '⚠️ ' : ''}${ageMin}m ago · Tap to load full data</div>

                    <!-- Forecast (TAF) — collapsed by default; loads on first expand -->
                    <div class="dash-taf-row" style="margin-top:8px;">
                        <button class="dash-taf-toggle" type="button"
                                onclick="event.stopPropagation();toggleCardTaf('${icao}', this)">📋 Show forecast</button>
                        <div class="dash-taf-block" onclick="event.stopPropagation();">
                            <div class="dash-taf-content"></div>
                        </div>
                    </div>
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
            const ageColor   = m._efbRateLimited || m._efbOffline ? 'var(--warn)' : ageMin > 60 ? 'var(--danger)' : 'var(--success)';
            const ageLabel   = m._efbRateLimited ? '429 · cached' : m._efbOffline ? 'offline · cached' : ageMin > 60 ? 'expired' : `${ageMin} min`;
        
            // ── Wind ──
            const isVrb      = m.wind_direction?.repr === 'VRB';
            const windDirRaw = isVrb ? 0 : (m.wind_direction?.value ?? 0);
            const windSpd    = m.wind_speed?.value ?? 0;
            const windGust   = m.wind_gust?.value;
            const isCalm     = windSpd === 0;
            const windDirStr = isCalm ? 'CALM' : isVrb ? 'VRB' : String(windDirRaw).padStart(3,'0') + '°';
            const arrowRot   = (windDirRaw + 180) % 360;   // points toward source
        
            const arrowSvg = (!isCalm && !isVrb) ? `
                <svg width="16" height="16" viewBox="0 0 20 20"
                     style="flex-shrink:0;transform:rotate(${arrowRot}deg);margin-right:4px;margin-top:2px;">
                    <polygon points="10,1 5,17 10,13 15,17" fill="#ff453a"/>
                </svg>` : '';
        
            // ── Visibility ──
            const vis = formatVisDisplay(visToSM(m.visibility?.value, m.units?.visibility));
        
            // ── Clouds ──
            const cloudStr = decodeCloudLayer(m.clouds);

            // ── Present weather (wx_codes) ──
            const wxCodes = m.wx_codes || [];
            const wxColor = repr => {
                if (/TS/.test(repr))                              return 'var(--danger)';
                if (/FG|FZFG|FZRA|FZDZ|IC|PL|SQ|FC/.test(repr)) return 'var(--warn)';
                if (/SN|SG|GS|GR|BLSN|DRSN/.test(repr))         return '#85B7EB';
                return '#ccc';
            };
            const wxHtml = wxCodes.length > 0
                ? wxCodes.map(wx => `<span style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:${wxColor(wx.repr)};font-size:10px;font-weight:700;padding:1px 6px;border-radius:3px;">${wx.repr}</span>`).join(' ')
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
                if (m.units?.altimeter === 'inHg') qnhHpa *= 33.8639;
                const pa     = elev + (1013.25 - qnhHpa) * 30;    // keep exact for ISA calc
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
                             font-size:11px;font-weight:900;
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
                                ${name}${iata ? `<span style="font-size:11px;font-weight:600;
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
                                    <span style="font-size:11px;color:var(--sub-text);"> kt</span>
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
                            ${fogRisk ? `<div style="font-size:10px;font-weight:700;color:var(--warn);margin-top:2px;">🌫 Fog risk</div>` : ''}

                        </div>
        
                        <!-- RIGHT: two sub-columns -->
                        <div style="display:flex;gap:10px;align-items:flex-start;flex-shrink:0;">
        
                            <!-- RIGHT-LEFT sub-column: numbers stacked -->
                            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;">
                                <div style="font-size:19px;font-weight:700;color:#fff;line-height:1;">${tempStr}</div>
                                <div style="font-size:11px;color:var(--sub-text);">${dewStr} ${rh !== '--' ? rh+'%' : ''}</div>
                                <div style="font-size:11px;color:var(--sub-text);font-family:'SF Mono',monospace;">${pressStr}</div>
                                ${daStr ? `<div style="font-size:10px;font-weight:700;color:${daWarn ? 'var(--warn)' : 'var(--sub-text)'};font-family:'SF Mono',monospace;">${daStr}</div>` : ''}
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
                                                        font-size:11px;font-weight:900;letter-spacing:0.4px;">
                                                <div style="flex:1;background:${initBg};color:${initColor};
                                                            text-align:center;padding:3px 0;">TAF</div>
                                            </div>`;
                                    }
                                
                                    // Split pill — show initial | worst
                                    const worstBg    = bgMap[worst]  || '#555';
                                    const worstColor = colorMap[worst] || '#fff';
                                
                                    return `
                                        <div title="TAF: ${initial} initially → ${worst} worst"
                                             style="display:flex;border-radius:5px;overflow:hidden;
                                                    font-size:9px;font-weight:900;letter-spacing:0.2px;width:58px;">
                                            <div style="flex:1;background:${initBg};color:${initColor};
                                                        text-align:center;padding:3px 2px;line-height:1.2;">
                                                ${initial}
                                            </div>
                                            <div style="width:1px;background:rgba(0,0,0,0.3);"></div>
                                            <div style="flex:1;background:${worstBg};color:${worstColor};
                                                        text-align:center;padding:3px 2px;line-height:1.2;">
                                                ${worst}
                                            </div>
                                        </div>`;
                                })() : ''}
                                ${isAuto ? badge('AUTO', '#555', '#ccc')   : ''}
                            </div>

                        </div>
                    </div>

                    <!-- Forecast (TAF) — collapsed by default; loads on first expand -->
                    <div class="dash-taf-row" style="margin-top:8px;">
                        <button class="dash-taf-toggle" type="button"
                                onclick="event.stopPropagation();toggleCardTaf('${icao}', this)">📋 Show forecast</button>
                        <div class="dash-taf-block" onclick="event.stopPropagation();">
                            <div class="dash-taf-content"></div>
                        </div>
                    </div>

                </div>`;
        }
        function loadMultiAirport(icao) {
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

        function closeOnboardingAndGo(tab, targetId) {
            dismissOnboarding();
            setTab(tab);
            setTimeout(() => {
                const el = document.getElementById(targetId);
                if (!el) return;
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.focus?.();
                // Brief blue glow to highlight the target element
                const prev = el.style.boxShadow;
                el.style.transition = 'box-shadow 0.3s';
                el.style.boxShadow = '0 0 0 3px var(--accent)';
                setTimeout(() => { el.style.boxShadow = prev; }, 2200);
            }, 350);
        }
    

    
