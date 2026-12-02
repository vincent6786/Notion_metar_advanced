
        // ================================================================
        // WHAT'S NEW SYSTEM
        // ================================================================
        const WHATS_NEW = {
            version: window.APP_VERSION || '5.7.2',  // ← set once in index.html
            title: `METAR GO — v${window.APP_VERSION || '5.7.2'}`,
            changes: [
                { icon: '📊', title: 'Shared weather cache and API diagnostics', desc: 'Repeated requests reuse recent provider data across sessions. Admin statistics distinguish attempted requests, cache hits, successful upstream retrievals, rate limits and failures by environment. Existing quotas are retained.' },
                { icon: '🔄', title: 'Rate-limit handling', desc: 'Weather requests now share a cooldown after HTTP 429 and respect the server reset time. Duplicate requests share the same fetch; last-known data is labeled and cannot trigger GO.' },
                { icon: '🚦', title: 'METAR beside Personal Minimums', desc: 'See the raw METAR directly below the GO/NO-GO status. Only weather groups linked to exceeded configured limits are highlighted, and the compact card explains the reason without expanding it.' },
                { icon: '🧭', title: 'True Runway Bearings', desc: 'Wind rose, runway selection and minimums use AVWX true runway bearings. Missing crosswind data no longer hides known weather limits. Estimated runway headings are identified separately.' },
                { icon: '🛡️', title: 'Aviation Data Integrity Preview', desc: 'Weather minimums now require current and complete METAR data. Missing observations and stale data are explicitly marked. Variable wind uses a conservative crosswind bound; zero-degree temperatures are preserved.' },
                { icon: '🌦️', title: 'AWC Advisory API Preview', desc: 'Updated SIGMET and G-AIRMET integration, improved NOTAM error handling, and guarded airport switching. Live API compatibility and iPhone behavior still require review. Preview build only; not for operational use.' },
                {
                    icon: '🩹',
                    title: 'Stability Fixes',
                    desc: 'Fixed the in-app viewer (and update button) freezing after the app had been open a while. A new version deploying in the background no longer wipes the running app’s cache; the in-app viewer now times out its embed check instead of hanging; and reloads can no longer stall on a slow network.'
                },
                {
                    icon: '📋',
                    title: 'Pre-Flight Briefing',
                    desc: 'A new Pre-Flight Briefing box on the Tools page collects your instructor’s recommended weather sites — official briefing (1800wxbrief, GFA, METAR/TAF), winds & temps aloft, satellite (GOES, Zoom Earth), Windy, and FAA cameras. They open in the in-app viewer, and where the site supports it, follow the airport you’re viewing.'
                },
                {
                    icon: '🔄',
                    title: 'Tap-to-Update',
                    desc: 'When a newer version is available, a blue “Update available — tap to refresh” bar now appears at the top. Tap it to reload straight into the latest version — no more closing and reopening to force an update.'
                },
                {
                    icon: '📌',
                    title: 'My Resources Box',
                    desc: 'Your saved links, PDFs, and notes now have their own box on the Tools page, right beside the Aviation Tools Collection — tap it to open your resources directly.'
                },
                {
                    icon: '📷',
                    title: 'FAA Weather Cams',
                    desc: 'The Map tab has a 📷 WEBCAMS mode that opens the FAA Weather Camera network (live imagery across the US & Alaska) in the in-app viewer.'
                },
                {
                    icon: '📡',
                    title: 'KMHR Live AWOS Fixed',
                    desc: 'The old KMHR sensor site went offline. The Live Sensor button now opens kmhr.awos.live instead.'
                },
                {
                    icon: '🇺🇸',
                    title: 'Region Labels',
                    desc: 'Features whose data source only covers a specific region — like SIGMET/AIRMET and the FAA Weather Cams — now carry a clear “US only” badge so it’s obvious at a glance.'
                },
                {
                    icon: '🌩️',
                    title: 'Sturdier SIGMET / AIRMET',
                    desc: 'US SIGMET/AIRMET now loads through our own server instead of calling aviationweather.gov straight from the browser — more reliable, no cross-origin surprises. And a failed load now shows a clear “couldn’t load” message instead of silently implying clear skies.'
                },
                {
                    icon: '🌍',
                    title: 'Accurate Country Grouping',
                    desc: 'Group By: Country / Continent now uses each airport’s real country from its live station data, so airports outside the bundled database no longer fall into “Other”. Newly added airports drop into the right group as soon as their data loads.'
                },
                {
                    icon: '⚡',
                    title: 'Instant Dashboard Load',
                    desc: 'Tracked airports now paint instantly from your last-known local cache when the dashboard opens, instead of every card sitting on Loading… while it fetches. Fresh data still refreshes quietly in the background.'
                },
                {
                    icon: '📋',
                    title: 'Forecast on Every Card',
                    desc: 'The 📋 Show forecast toggle (which replaced the old radar toggle) now appears on every card in both Raw and Detailed views. Tap it to expand that airport’s TAF inline — colour-coded by flight rules — without leaving the dashboard.'
                },
                {
                    icon: '🕐',
                    title: 'CLOCK Tab',
                    desc: 'The WORLD tab is now labelled CLOCK — the same world-clock feature, with a clearer name.'
                },
                {
                    icon: '🗺️',
                    title: 'Smarter Map Open',
                    desc: 'The dashboard Map view now opens centered on your Default Airport at a readable zoom instead of the whole zoomed-out globe. A new 📍 button recenters on your current GPS location on demand.'
                },
                {
                    icon: '🌊',
                    title: 'Cleaner Map Edges',
                    desc: 'Pinching or zooming the dashboard map out no longer reveals a gray void around the world — the map now stays locked to a single world copy on a dark backdrop.'
                }
            ]
        };
        
        function checkWhatsNew() {
            const seenVersion = localStorage.getItem('efb_seen_version');
            if (seenVersion === WHATS_NEW.version) return;   // already seen this version
        
            // Populate content
            document.getElementById('whatsNewVersion').innerText = WHATS_NEW.version;
            const list = document.getElementById('whatsNewList');
            list.innerHTML = WHATS_NEW.changes.map(c => `
                <div class="whatsnew-item">
                    <div class="whatsnew-icon">${c.icon}</div>
                    <div class="whatsnew-item-text">
                        <div class="whatsnew-item-title">${c.title}</div>
                        <div class="whatsnew-item-desc">${c.desc}</div>
                    </div>
                </div>`).join('');
        
            document.getElementById('whatsNewModal').classList.add('active');
        }
        
        function closeWhatsNew() {
            localStorage.setItem('efb_seen_version', WHATS_NEW.version);
            document.getElementById('whatsNewModal').classList.remove('active');
        }

        function renderHelpWhatsNew() {
            const versionEl = document.getElementById('helpWhatsNewVersion');
            const listEl    = document.getElementById('helpWhatsNewList');
            if (!versionEl || !listEl) return;
        
            versionEl.innerText = 'v' + WHATS_NEW.version;
            listEl.innerHTML = WHATS_NEW.changes.map(c => `
                <div class="help-item" style="display:flex; align-items:flex-start; gap:12px; background:rgba(255,255,255,0.03); border-radius:8px; padding:10px 12px; margin-bottom:6px;">
                    <div style="font-size:20px; line-height:1; flex-shrink:0; margin-top:1px;">${c.icon}</div>
                    <div>
                        <div class="help-q" style="margin-bottom:3px;">${c.title}</div>
                        <div class="help-a">${c.desc}</div>
                    </div>
                </div>`).join('');
        }

        function initHelpAccordion() {
            document.querySelectorAll('.help-section').forEach(section => {
                const titleEl = section.querySelector('.help-section-title');
                if (!titleEl) return;
        
                // Add chevron to title
                const chevron = document.createElement('span');
                chevron.className = 'help-chevron';
                chevron.innerText = '▼';
                titleEl.appendChild(chevron);
        
                // Wrap all siblings after the title in a .help-body div
                const body = document.createElement('div');
                body.className = 'help-body';
                const children = [...section.children].slice(1); // everything after the title
                children.forEach(el => body.appendChild(el));
                section.appendChild(body);
        
                // Toggle on tap
                titleEl.addEventListener('click', () => {
                    const isOpen = section.classList.contains('open');
                    // Close all
                    document.querySelectorAll('.help-section.open').forEach(s => s.classList.remove('open'));
                    // Open this one if it was closed
                    if (!isOpen) section.classList.add('open');
                });
            });
        
            // Auto-open the What's New section on first load
            const first = document.querySelector('#helpWhatsNewSection');
            if (first) first.classList.add('open');
        }

        function initVersionLabels() {
            const v = window.APP_VERSION || '—';
            const launch = document.getElementById('launchVersion');
            const help   = document.getElementById('helpVersionLabel');
            if (launch) launch.textContent = `TRAINING EDITION · v${v}`;
            if (help)   help.textContent   = `v${v} · Training Edition · Quick reference for all features`;
        }
    
        // ================================================================
        // 1. INDEXEDDB LAYER
        // ================================================================
        const EFB_DB = {
            db: null,

            async init() {
                return new Promise((resolve, reject) => {
                    const req = indexedDB.open('efb_storage_v1', 1);
                    req.onupgradeneeded = (e) => {
                        e.target.result.createObjectStore('settings', { keyPath: 'key' });
                    };
                    req.onsuccess = (e) => { this.db = e.target.result; resolve(); };
                    req.onerror = () => { console.warn('IndexedDB failed, using localStorage'); resolve(); };
                });
            },

            async set(key, value) {
                try { localStorage.setItem(key, JSON.stringify(value)); } catch(e) {}
                if (!this.db) return;
                return new Promise((resolve, reject) => {
                    const tx = this.db.transaction('settings', 'readwrite');
                    tx.objectStore('settings').put({ key, value: JSON.stringify(value) });
                    tx.oncomplete = resolve;
                    tx.onerror = () => reject(tx.error);
                });
            },

            async get(key, fallback = null) {
                if (this.db) {
                    try {
                        const result = await new Promise((resolve, reject) => {
                            const tx = this.db.transaction('settings', 'readonly');
                            const req = tx.objectStore('settings').get(key);
                            req.onsuccess = () => resolve(req.result);
                            req.onerror = () => reject(req.error);
                        });
                        if (result) return JSON.parse(result.value);
                    } catch(e) {}
                }
                const local = localStorage.getItem(key);
                if (local !== null) { try { return JSON.parse(local); } catch(e) {} }
                return fallback;
            },

            async delete(key) {
                try { localStorage.removeItem(key); } catch(e) {}
                if (!this.db) return;
                return new Promise((resolve, reject) => {
                    const tx = this.db.transaction('settings', 'readwrite');
                    tx.objectStore('settings').delete(key);
                    tx.oncomplete = resolve;
                    tx.onerror = () => reject(tx.error);
                });
            }
        };

        // ================================================================
        // 2. CLOUD FUNCTIONS
        // ================================================================
        function getPin() { return localStorage.getItem('efb_cloud_pin') || null; }

        function updateSyncStatus(text, color) {
            const el = document.getElementById('syncStatus');
            if (el) { el.innerText = text; el.style.color = color; }
        }

        async function cloudSave(key, value) {
            const pin = getPin();
            if (!pin || !navigator.onLine) return;
            try {
                const res = await fetch('/api/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pin, key, value })
                });
                if (!res.ok) throw new Error('Save failed');
                updateSyncStatus('✅ Synced', 'var(--success)');
            } catch(e) {
                console.warn('Cloud save failed:', e);
                updateSyncStatus('⚠️ Sync failed', 'var(--warn)');
            }
        }

        async function cloudLoad(key, fallback = null) {
            const pin = getPin();
            if (!pin || !navigator.onLine) return fallback;
            try {
                const res = await fetch(`/api/settings?pin=${pin}&key=${key}`);
                const data = await res.json();
                return data.value ?? fallback;
            } catch(e) { return fallback; }
        }

        async function cloudRestoreAll() {
            const pin = getPin();
            if (!pin || !navigator.onLine) return false;
            try {
                const res = await fetch(`/api/settings?pin=${pin}`);
                const data = await res.json();
                if (!data.found) return false;

                const entries = Object.entries(data.settings || {});
                if (entries.length === 0 && data.migrated) {
                    // Old backup confirmed to exist in Redis but no recoverable data —
                    // this means the account exists but settings were stored in a legacy
                    // format we can't read. Treat as a fresh cloud-linked account.
                    console.warn('[Cloud] Backup found but no recoverable data (legacy format).');
                    return 'empty';
                }

                for (const [key, value] of entries) {
                    await EFB_DB.set(key, value);
                }
                return entries.length > 0;
            } catch(e) {
                console.warn('Cloud restore failed:', e);
                return false;
            }
        }
        
        async function deleteCloudProfile() {
            const pin = localStorage.getItem('efb_cloud_pin');
            if (!pin) return;
            if (!confirm('⚠️ Delete Cloud Backup?\n\nThis removes all your saved airports and\nsettings from the cloud permanently.\n\nYour data on this device is kept.\nYou cannot undo this.')) return;
            try {
                const res = await fetch(`/api/settings?pin=${pin}`, { method: 'DELETE' });
                if (res.ok) {
                    // Strip cloud credentials only — keep all local data
                    localStorage.removeItem('efb_cloud_pin');
                    localStorage.removeItem('efb_worldclock_backup');
                    localStorage.removeItem('efb_worldclock_backup_asked');
                    await EFB_DB.delete('_efb_cloud_pin');
        
                    // Switch storage mode to local (no setup screen, stays in app)
                    await Storage.setMode('local');
                    Storage.mode = 'local';
        
                    // Refresh Settings UI to show new mode
                    renderStorageModeUI();
        
                    showToast('🗑️ Cloud backup deleted — now running locally');
                } else {
                    showToast('⚠️ Delete failed. Try again.');
                }
            } catch(e) {
                showToast('⚠️ No connection. Try again.');
            }
        }

        // ================================================================
        // 3. UNIFIED STORAGE ROUTER
        // ================================================================
        const Storage = {
            mode: null,

            async init() {
                await EFB_DB.init();

                // 1. Try localStorage first (fast path)
                this.mode = localStorage.getItem('efb_storage_mode');

                // 2. If localStorage was purged by iOS, recover from IndexedDB
                if (!this.mode) {
                    const recovered = await EFB_DB.get('_efb_storage_mode');
                    if (recovered) {
                        this.mode = recovered;
                        // Restore critical keys to localStorage
                        localStorage.setItem('efb_storage_mode', recovered);
                        const pin = await EFB_DB.get('_efb_cloud_pin');
                        if (pin) localStorage.setItem('efb_cloud_pin', pin);
                        console.log('✅ Session recovered from IndexedDB');
                        return true;
                    }
                }

                // 3. Truly first launch — show setup
                if (!this.mode) { showStorageSetup(); return false; }

                // 4. Start keep-alive to prevent future purges
                this._startKeepAlive();
                return true;
            },

            _startKeepAlive() {
                // Re-write critical keys every 23h so iOS never marks them stale
                setInterval(async () => {
                    if (this.mode) {
                        localStorage.setItem('efb_storage_mode', this.mode);
                        await EFB_DB.set('_efb_storage_mode', this.mode);
                        const pin = localStorage.getItem('efb_cloud_pin');
                        if (pin) await EFB_DB.set('_efb_cloud_pin', pin);
                    }
                }, 23 * 60 * 60 * 1000); // 23 hours
            },

            async set(key, value) {
                await EFB_DB.set(key, value);
                if (this.mode === 'cloud' && navigator.onLine) cloudSave(key, value);
            },

            async get(key, fallback = null) { return await EFB_DB.get(key, fallback); },

            async setMode(mode) {
                this.mode = mode;
                localStorage.setItem('efb_storage_mode', mode);
                // Also persist in IndexedDB for iOS resilience
                await EFB_DB.set('_efb_storage_mode', mode);
                this._startKeepAlive();
            }
        };

        function renderStorageModeUI() {
            const mode    = localStorage.getItem('efb_storage_mode');
            const pin     = localStorage.getItem('efb_cloud_pin');
            const label   = document.getElementById('storageModeLabel');
            const pinRow  = document.getElementById('cloudPinRow');
            const pinDisp = document.getElementById('cloudPinDisplay');
            if (!label) return;
            if (mode === 'cloud') {
                label.innerText = '☁️ Cloud Backup — Active';
                label.style.color = 'var(--accent)';
                if (pinRow) pinRow.style.display = 'block';
                if (pinDisp && pin) pinDisp.innerText = '•'.repeat(pin.length);
                updateLastSyncTime();
            } else {
                label.innerText = '📱 This Device Only';
                label.style.color = 'var(--success)';
                if (pinRow) pinRow.style.display = 'none';
            }
        }

        async function updateLastSyncTime() {
            const pin = localStorage.getItem('efb_cloud_pin');
            if (!pin) return;
            try {
                const res  = await fetch(`/api/settings?pin=${pin}&key=_lastUpdated`);
                const data = await res.json();
                const el   = document.getElementById('lastSyncTime');
                if (!el) return;
                if (data.value) {
                    const d = new Date(data.value);
                    el.innerText = d.toLocaleString('en-GB', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
                } else { el.innerText = 'Not yet synced'; }
            } catch(e) {
                const el = document.getElementById('lastSyncTime');
                if (el) el.innerText = 'Unknown';
            }
        }

        // ================================================================
        // 4. BACKUP CODE LOGIC
        // ================================================================
        window._pinEntry = '';
        window._pinStep  = 'create'; // 'create' | 'confirm' | 'restore'
        window._pinFirst = '';

        function showStorageSetup() {
            document.getElementById('storageSetup').style.display = 'flex';
            document.getElementById('pinSetup').style.display    = 'none';
        }
        function backToStorageSetup() {
            document.getElementById('pinSetup').style.display    = 'none';
            document.getElementById('storageSetup').style.display = 'flex';
        }

        async function chooseStorageMode(mode) {
            if (mode === 'local') {
                await Storage.setMode('local');
                document.getElementById('storageSetup').style.display = 'none';
                renderStorageModeUI();
                showToast('📱 Saved to this device only');
                initApp();
                showOnboarding();
                return;
            }
            document.getElementById('storageSetup').style.display = 'none';
            document.getElementById('pinSetup').style.display     = 'flex';
            resetPinUI('create');
        }

        function resetPinUI(step) {
            window._pinEntry = ''; window._pinStep = step; window._pinFirst = '';
            const isRestore = step === 'restore';
            document.getElementById('pinIcon').innerText    = isRestore ? '🔄' : '☁️';
            document.getElementById('pinTitle').innerText   = isRestore ? 'Restore Cloud Backup' : 'Set Up Cloud Backup';
            document.getElementById('pinSubtitle').innerHTML = isRestore
                ? 'Enter the Backup Code you created on your other device.'
                : 'Create a 4-6 digit Backup Code to save your airports and settings to the cloud.';
            document.getElementById('privacyNote').style.display   = isRestore ? 'none' : 'block';
            document.getElementById('restoreSection').style.display = isRestore ? 'none' : 'block';
            document.getElementById('pinMsg').innerText      = isRestore ? 'Enter your Backup Code' : 'Enter 4-6 digits';
            document.getElementById('pinMsg').style.color    = '#8e8e93';
            document.getElementById('pinConfirmBtn').style.display = 'none';
            updatePinDots(0);
        }

        function switchToRestoreMode() { resetPinUI('restore'); }

        function updatePinDots(count) {
            [0,1,2,3,4,5].forEach(i => {
                const dot = document.getElementById(`dot_${i}`);
                if (!dot) return;
                if (i < count)      { dot.classList.add('filled'); dot.style.opacity = '1'; }
                else if (i < 4)     { dot.classList.remove('filled'); dot.style.opacity = '1'; }
                else                { dot.classList.remove('filled'); dot.style.opacity = count >= i ? '1' : '0.3'; }
            });
            const confirmBtn = document.getElementById('pinConfirmBtn');
            if (count >= 4) {
                confirmBtn.style.display = 'block';
                confirmBtn.innerText = window._pinStep === 'confirm' ? 'Confirm Code →' :
                                       window._pinStep === 'restore' ? 'Restore →' : 'Continue →';
            } else { confirmBtn.style.display = 'none'; }
        }

        function pinPadPress(val) {
            if (val === '⌫') { window._pinEntry = window._pinEntry.slice(0, -1); updatePinDots(window._pinEntry.length); return; }
            if (window._pinEntry.length >= 6) return;
            window._pinEntry += val;
            updatePinDots(window._pinEntry.length);
        }

        // Returns true if this PIN already has cloud backup data (so user is warned before overwriting)
        async function checkCodeAvailability(pin) {
            try {
                const res  = await fetch(`/api/settings?pin=${pin}`);
                const data = await res.json();
                return data.found === true;
            } catch(e) {
                return false; // fail open — don't block new backup creation on network errors
            }
        }

        async function submitPinEntry() {
            const entered = window._pinEntry;
            const msg = document.getElementById('pinMsg');
            if (entered.length < 4) { msg.innerText = '⚠️ Enter at least 4 digits'; msg.style.color = 'var(--warn)'; return; }

            if (window._pinStep === 'create') {
                window._pinFirst = entered; window._pinEntry = ''; window._pinStep = 'confirm';
                document.getElementById('pinTitle').innerText    = 'Confirm Backup Code';
                document.getElementById('pinSubtitle').innerHTML = 'Enter your Backup Code again to confirm.';
                setTimeout(() => { updatePinDots(0); msg.innerText = 'Re-enter your Backup Code'; msg.style.color = '#8e8e93'; }, 200);

            } else if (window._pinStep === 'confirm') {
                if (entered === window._pinFirst) {
                    msg.innerText = '🔍 Checking availability...'; msg.style.color = '#8e8e93';
                    const inUse = await checkCodeAvailability(entered);
                    if (inUse) {
                        msg.innerText = '';
                        const warningDiv = document.createElement('div');
                        warningDiv.style.cssText = `background:rgba(255,159,10,0.12);border:1px solid rgba(255,159,10,0.4);border-radius:10px;padding:14px;margin:0 0 16px 0;text-align:center;max-width:260px;`;
                        warningDiv.id = 'codeWarning';
                        warningDiv.innerHTML = `
                            <div style="color:#ff9f0a;font-weight:800;margin-bottom:6px;font-size:13px;">⚠️ Code Already In Use</div>
                            <div style="color:#8e8e93;font-size:11px;line-height:1.6;margin-bottom:12px;">
                                This Backup Code already has saved data.<br>Choose a different code or restore the existing backup instead.
                            </div>
                            <div style="display:flex;gap:8px;justify-content:center;">
                                <button onclick="dismissCodeWarning()" style="background:#333;border:1px solid #555;color:#fff;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Choose Different</button>
                                <button onclick="restoreExistingInstead('${entered}')" style="background:var(--accent);border:none;color:#fff;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Restore Instead</button>
                            </div>`;
                        const numpad = document.querySelector('#pinSetup > div[style*="grid-template-columns"]');
                        if (numpad) numpad.before(warningDiv);
                    } else {
                        msg.innerText = '✅ Backup Code confirmed!'; msg.style.color = 'var(--success)';
                        setTimeout(() => finalizePinSetup(entered), 600);
                    }
                } else {
                    msg.innerText = '❌ Codes did not match. Try again.'; msg.style.color = 'var(--danger)';
                    window._pinEntry = ''; window._pinFirst = ''; window._pinStep = 'create';
                    document.getElementById('pinTitle').innerText    = 'Set Up Cloud Backup';
                    document.getElementById('pinSubtitle').innerHTML = 'Create a 4-6 digit Backup Code to save your airports and settings to the cloud.';
                    setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter 4-6 digits'; msg.style.color = '#8e8e93'; }, 1500);
                }

            } else if (window._pinStep === 'restore') {
                msg.innerText = '🔍 Looking up your backup...'; msg.style.color = '#8e8e93';
                const confirmBtn = document.getElementById('pinConfirmBtn');
                confirmBtn.disabled = true; confirmBtn.innerText = 'Checking...';
                try {
                    const res  = await fetch(`/api/settings?pin=${entered}`);
                    const data = await res.json();
                    if (data.found) {
                        msg.innerText = '✅ Backup found!'; msg.style.color = 'var(--success)';
                        setTimeout(() => finalizePinSetup(entered), 600);
                    } else {
                        msg.innerText = '❌ No backup found for this code.'; msg.style.color = 'var(--danger)';
                        window._pinEntry = ''; confirmBtn.disabled = false;
                        setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter your Backup Code'; msg.style.color = '#8e8e93'; confirmBtn.innerText = 'Restore →'; }, 2000);
                    }
                } catch(e) {
                    msg.innerText = '⚠️ No connection. Check internet.'; msg.style.color = 'var(--warn)';
                    window._pinEntry = ''; confirmBtn.disabled = false; confirmBtn.innerText = 'Restore →';
                    setTimeout(() => { updatePinDots(0); msg.innerText = 'Enter your Backup Code'; msg.style.color = '#8e8e93'; }, 2000);
                }
            }
        }

        function dismissCodeWarning() {
            document.getElementById('codeWarning')?.remove();
            resetPinUI('create');
            const msg = document.getElementById('pinMsg');
            msg.innerText = '⚠️ Choose a different code'; msg.style.color = 'var(--warn)';
            setTimeout(() => { msg.innerText = 'Enter 4-6 digits'; msg.style.color = '#8e8e93'; }, 2500);
        }

        async function restoreExistingInstead(code) {
            document.getElementById('codeWarning')?.remove();
            const msg = document.getElementById('pinMsg');
            msg.innerText = '☁️ Restoring your backup...'; msg.style.color = 'var(--accent)';
            setTimeout(() => finalizePinSetup(code), 600);
        }

        async function finalizePinSetup(pin) {
            localStorage.setItem('efb_cloud_pin', pin);
            await EFB_DB.set('_efb_cloud_pin', pin);
            await Storage.setMode('cloud');
            const restored = await cloudRestoreAll();
            document.getElementById('pinSetup').style.display    = 'none';
            document.getElementById('storageSetup').style.display = 'none';
            if (restored === true) {
                showToast('☁️ Backup restored successfully!');
                sessionStorage.setItem('_efb_just_restored', '1');
            } else if (restored === 'empty') {
                showToast('☁️ Cloud linked — no prior data found');
            } else {
                showToast('✅ Cloud Backup activated!');
            }
            initApp();
            if (!restored) showOnboarding();
        }

        // ================================================================
        // 5. API USAGE MONITORING
        // ================================================================
        let apiStatsCache = null;

        // Shared admin password cache within session
        let _adminPasswordCache = null;

        // HTML escape helper to prevent XSS in dynamic content
        function escHtml(s) {
            return String(s == null ? '' : s)
                .replace(/&/g,'&amp;').replace(/</g,'&lt;')
                .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
        }

        async function openApiStatsModal() {
            const modal = document.getElementById('apiStatsModal');
            modal.classList.add('active');
            if (_adminPasswordCache) {
                // Already authed — go straight to stats
                showAdminPanel(_adminPasswordCache);
            } else {
                renderAdminLoginPrompt();
            }
        }

        function closeApiStatsModal() {
            document.getElementById('apiStatsModal').classList.remove('active');
        }

        function showAdminConsoleLink() {
            const el = document.getElementById('adminConsoleLink');
            if (el) el.style.display = 'block';
        }

        function renderAdminLoginPrompt() {
            const content = document.getElementById('apiStatsContent');
            content.innerHTML = `
                <div style="text-align:center;padding:40px;color:#8e8e93;">
                    <div style="font-size:32px;margin-bottom:12px;">🔐</div>
                    <div style="font-weight:700;margin-bottom:8px;color:#fff;">Admin Access Required</div>
                    <div style="font-size:12px;margin-bottom:20px;">Enter admin password to view statistics and manage users</div>
                    <input type="password" id="apiAdminPassword" placeholder="Password"
                           onkeypress="if(event.key==='Enter') fetchApiStats()"
                           style="background:#1c1c1e;border:1px solid #555;color:#fff;padding:12px;border-radius:8px;width:200px;font-size:14px;text-align:center;margin-bottom:12px;">
                    <br>
                    <button onclick="fetchApiStats()" style="background:var(--accent);border:none;color:#fff;padding:10px 24px;border-radius:8px;font-weight:700;cursor:pointer;font-size:14px;">Unlock →</button>
                </div>`;
        }

        async function fetchApiStats() {
            const content       = document.getElementById('apiStatsContent');
            const passwordInput = document.getElementById('apiAdminPassword');
            const password      = passwordInput?.value;
            if (!password) { alert('Please enter password'); return; }
            content.innerHTML = `<div style="text-align:center;padding:40px;color:#8e8e93;"><div style="font-size:32px;margin-bottom:12px;">⏳</div><div>Unlocking...</div></div>`;
            try {
                const res = await fetch('/api/api-stats', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ password })
                });
                if (res.status === 401) {
                    content.innerHTML = `<div style="text-align:center;padding:40px;"><div style="font-size:32px;margin-bottom:12px;">❌</div><div style="color:var(--danger);font-weight:700;margin-bottom:16px;">Incorrect Password</div><button onclick="renderAdminLoginPrompt()" style="background:#333;border:1px solid #555;color:#fff;padding:10px 20px;border-radius:8px;cursor:pointer;font-size:13px;">Try Again</button></div>`;
                    return;
                }
                const data = await res.json();
                apiStatsCache = data;
                _adminPasswordCache = password;
                showAdminConsoleLink(); // reveal shortcut in Settings
                showAdminPanel(password, 'stats');
            } catch (err) {
                content.innerHTML = `<div style="text-align:center;padding:40px;color:var(--danger);"><div style="font-size:32px;margin-bottom:12px;">⚠️</div><div>Error: ${escHtml(err.message)}</div></div>`;
            }
        }

        function showAdminPanel(password, tab) {
            const activeTab = tab || 'stats';
            const content = document.getElementById('apiStatsContent');
            window._isAdminSession = true;
            if (typeof applyToolVisibility === 'function') applyToolVisibility();
            content.innerHTML = `
                <!-- Tab switcher -->
                <div style="display:flex;gap:0;margin-bottom:20px;background:#1c1c1e;border-radius:10px;padding:3px;border:1px solid #333;">
                    <button id="adminTab-stats" onclick="switchAdminTab('stats','${password}')"
                            style="flex:1;padding:9px;border-radius:8px;border:none;font-size:12px;font-weight:700;cursor:pointer;
                            background:${activeTab==='stats'?'var(--accent)':'transparent'};
                            color:${activeTab==='stats'?'#fff':'#8e8e93'};">📊 Stats</button>
                    <button id="adminTab-users" onclick="switchAdminTab('users','${password}')"
                            style="flex:1;padding:9px;border-radius:8px;border:none;font-size:12px;font-weight:700;cursor:pointer;
                            background:${activeTab==='users'?'var(--accent)':'transparent'};
                            color:${activeTab==='users'?'#fff':'#8e8e93'};">👥 Users</button>
                    <button id="adminTab-tools" onclick="switchAdminTab('tools','${password}')"
                            style="flex:1;padding:9px;border-radius:8px;border:none;font-size:12px;font-weight:700;cursor:pointer;
                            background:${activeTab==='tools'?'var(--accent)':'transparent'};
                            color:${activeTab==='tools'?'#fff':'#8e8e93'};">🔧 Tools</button>
                    <button id="adminTab-events" onclick="switchAdminTab('events','${password}')"
                            style="flex:1;padding:9px;border-radius:8px;border:none;font-size:12px;font-weight:700;cursor:pointer;
                            background:${activeTab==='events'?'#ff453a':'transparent'};
                            color:${activeTab==='events'?'#fff':'#8e8e93'};">⚡ Events</button>
                </div>
                <div id="adminTabContent"></div>`;

            // Always fetch fresh on open — accurate across devices
            if      (activeTab === 'users')  loadUsersTab(password);
            else if (activeTab === 'tools')  loadToolsTab();
            else if (activeTab === 'events') loadEventsTab(password);
            else                             loadStatsAndRender(password);
        }

        async function switchAdminTab(tab, password) {
            ['stats','users','tools','events'].forEach(t => {
                const btn = document.getElementById(`adminTab-${t}`);
                if (!btn) return;
                const isActive = t === tab;
                btn.style.background = isActive ? (t === 'events' ? '#ff453a' : 'var(--accent)') : 'transparent';
                btn.style.color      = isActive ? '#fff' : '#8e8e93';
            });
            // Always fetch fresh — ensures stats are current across all devices
            if      (tab === 'stats')  await loadStatsAndRender(password);
            else if (tab === 'tools')  loadToolsTab();
            else if (tab === 'events') await loadEventsTab(password);
            else                       await loadUsersTab(password);
        }

        async function loadToolsTab() {
            const tabContent = document.getElementById('adminTabContent');
            if (!tabContent) return;
            // Fetch latest config
            await fetchToolVisibility();
            tabContent.innerHTML = `
                <div style="font-size:10px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px;">Tool Visibility — toggle to show/hide for all users</div>
                <div style="font-size:11px;color:#888;margin-bottom:14px;">Hidden tools are invisible to normal users. Admin always sees all tools with a <span style="color:#ff9f0a;">👁 HIDDEN</span> badge.</div>
                ${typeof renderAdminToolsPanel === 'function' ? renderAdminToolsPanel() : '<div style="color:#ff453a;">renderAdminToolsPanel not loaded</div>'}`;
        }

        async function loadEventsTab(password) {
            const tabContent = document.getElementById('adminTabContent');
            if (!tabContent) return;
            tabContent.innerHTML = `<div style="text-align:center;padding:30px;color:#8e8e93;">⏳ Loading events...</div>`;
            try {
                const res    = await fetch('/api/api-stats', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ password, action: 'events' })
                });
                const data = await res.json();
                tabContent.innerHTML = renderApiEvents(data.events || []);
            } catch(e) {
                tabContent.innerHTML = `<div style="color:var(--danger);padding:20px;">Failed to load events: ${escHtml(e.message)}</div>`;
            }
        }

        function renderApiEvents(events) {
            const colorMap = { timeout:'#ff453a', error:'#ff453a', exhausted:'#ff453a', slow:'#ff9f0a', rotation:'#64b5f6' };
            const iconMap  = { timeout:'⏱', error:'❌', exhausted:'🔴', slow:'🐢', rotation:'🔄' };

            const header = `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                    <div style="font-size:10px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;">API Anomaly Log · last 100 events · 48h window</div>
                    <div style="font-size:10px;color:#444;">${events.length} event${events.length !== 1 ? 's' : ''}</div>
                </div>`;

            if (!events.length) {
                return header + `<div style="text-align:center;padding:30px;color:#444;font-size:13px;">✅ No anomalies recorded</div>`;
            }

            const rows = events.map(e => {
                const col     = colorMap[e.type] || '#ccc';
                const icon    = iconMap[e.type]  || '•';
                const ageMin  = Math.round((Date.now() - e.ts) / 60000);
                const ageStr  = ageMin < 60 ? `${ageMin}m ago` : `${Math.round(ageMin/60)}h ago`;
                const msStr   = e.ms != null ? ` · ${e.ms}ms` : '';
                const keyStr  = e.key ? ` · Key ${e.key}` : '';
                return `<div style="border-left:3px solid ${col};padding:7px 10px;margin-bottom:5px;background:#141414;border-radius:0 6px 6px 0;">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <span style="color:${col};font-weight:700;font-size:11px;">${icon} ${e.type.toUpperCase()}${keyStr}</span>
                        <span style="color:#444;font-size:10px;">${ageStr}</span>
                    </div>
                    ${e.station ? `<div style="font-size:10px;color:#777;margin-top:2px;">${e.station}${msStr}</div>` : (msStr ? `<div style="font-size:10px;color:#777;margin-top:2px;">${msStr.replace(' · ','')}</div>` : '')}
                    ${e.detail  ? `<div style="font-size:10px;color:#555;margin-top:1px;">${e.detail}</div>` : ''}
                </div>`;
            }).join('');

            return header + rows;
        }

        async function loadStatsAndRender(password) {
            const tabContent = document.getElementById('adminTabContent');
            if (tabContent) tabContent.innerHTML = `<div style="text-align:center;padding:30px;color:#8e8e93;">⏳ Loading...</div>`;
            try {
                const res  = await fetch('/api/api-stats', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ password }) });
                const data = await res.json();
                apiStatsCache = data;
                renderApiStats(data);
            } catch(e) {
                if (tabContent) tabContent.innerHTML = `<div style="color:var(--danger);padding:20px;">Failed to load stats: ${escHtml(e.message)}</div>`;
            }
        }

        async function loadUsersTab(password) {
            const tabContent = document.getElementById('adminTabContent');
            if (!tabContent) return;
            tabContent.innerHTML = `<div style="text-align:center;padding:30px;color:#8e8e93;">⏳ Loading users...</div>`;
            try {
                const res  = await fetch('/api/access', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'list', password }) });
                let data = {};
                try { data = await res.json(); } catch { /* non-JSON */ }
                if (!res.ok) {
                    const detail = data.error ? `: ${escHtml(data.error)}` : ` (HTTP ${res.status})`;
                    tabContent.innerHTML = `<div style="color:var(--danger);padding:20px;">Failed to load users${detail}</div>`;
                    return;
                }
                renderUsersTab(data.users || [], password);
            } catch(e) {
                tabContent.innerHTML = `<div style="color:var(--danger);padding:20px;">Failed to load users: ${escHtml(e.message || 'network error')}</div>`;
            }
        }

        function renderUsersTab(users, password) {
            const tabContent = document.getElementById('adminTabContent');
            if (!tabContent) return;

            window._adminUsers   = users;

            const activeCount  = users.filter(u => u.active).length;
            const revokedCount = users.filter(u => !u.active).length;
            const todayCalls   = users.reduce((sum, u) => sum + (u.calls_today || 0), 0);

            let html = `
                <!-- Summary -->
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:20px;">
                    <div style="background:rgba(50,215,75,0.1);border:1px solid rgba(50,215,75,0.25);border-radius:10px;padding:12px;text-align:center;">
                        <div style="font-size:22px;font-weight:800;color:var(--success);">${activeCount}</div>
                        <div style="font-size:10px;color:#8e8e93;margin-top:2px;">ACTIVE</div>
                    </div>
                    <div style="background:rgba(255,69,58,0.1);border:1px solid rgba(255,69,58,0.25);border-radius:10px;padding:12px;text-align:center;">
                        <div style="font-size:22px;font-weight:800;color:var(--danger);">${revokedCount}</div>
                        <div style="font-size:10px;color:#8e8e93;margin-top:2px;">REVOKED</div>
                    </div>
                    <div style="background:rgba(10,132,255,0.1);border:1px solid rgba(10,132,255,0.25);border-radius:10px;padding:12px;text-align:center;">
                        <div style="font-size:22px;font-weight:800;color:var(--accent);">${todayCalls}</div>
                        <div style="font-size:10px;color:#8e8e93;margin-top:2px;">CALLS TODAY</div>
                    </div>
                </div>

                <!-- Create new user -->
                <div style="background:#1c1c1e;border:1px solid #333;border-radius:10px;padding:14px;margin-bottom:16px;">
                    <div style="font-size:11px;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">➕ New Access Code</div>
                    <div style="display:flex;gap:8px;margin-bottom:8px;">
                        <input id="newUserName" placeholder="Name (e.g. John)" type="text"
                               style="flex:1;background:#111;border:1px solid #444;color:#fff;padding:9px 10px;border-radius:8px;font-size:13px;outline:none;">
                        <input id="newUserCode" placeholder="Code" type="text"
                               style="flex:1;background:#111;border:1px solid #444;color:#fff;padding:9px 10px;border-radius:8px;font-size:13px;outline:none;text-transform:uppercase;"
                               oninput="this.value=this.value.toUpperCase()">
                    </div>
                    <div style="display:flex;gap:8px;align-items:center;">
                        <button onclick="generateRandomCode()" style="background:#2c2c2e;border:1px solid #444;color:#8e8e93;padding:8px 12px;border-radius:8px;font-size:11px;cursor:pointer;white-space:nowrap;">🎲 Random</button>
                        <button onclick="createUser('${password}')" id="createUserBtn"
                                style="flex:1;background:var(--accent);border:none;color:#fff;padding:9px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;">Create →</button>
                    </div>
                    <div id="createUserMsg" style="font-size:11px;margin-top:8px;height:14px;"></div>
                </div>

                <!-- User list -->
                <div style="font-size:11px;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px;">Access Codes (${users.length})</div>`;

            if (users.length === 0) {
                html += `<div style="text-align:center;padding:20px;color:#555;font-size:13px;">No users yet. Create one above.</div>`;
            } else {
                users.forEach(u => {
                    const statusColor = u.active ? 'var(--success)' : 'var(--danger)';
                    const statusBg    = u.active ? 'rgba(50,215,75,0.1)' : 'rgba(255,69,58,0.1)';
                    const statusText  = u.active ? 'ACTIVE' : 'REVOKED';
                    const created     = u.created ? new Date(u.created).toLocaleDateString() : '—';
                    const safeCode    = escHtml(u.code);
                    const safeName    = escHtml(u.name);
                    html += `
                        <div onclick="openInAppUserDrawer('${safeCode}')"
                             style="background:#1c1c1e;border:1px solid #2a2a2a;border-radius:10px;padding:12px;margin-bottom:8px;cursor:pointer;transition:border-color 0.15s;"
                             onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='#2a2a2a'">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                                <div>
                                    <span style="font-weight:700;color:#fff;font-family:'SF Mono',monospace;font-size:13px;">${safeCode}</span>
                                    <span style="color:#8e8e93;font-size:12px;margin-left:8px;">${safeName}</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:6px;">
                                    <span style="font-size:10px;font-weight:800;color:${statusColor};background:${statusBg};padding:2px 8px;border-radius:6px;">${statusText}</span>
                                    <span style="color:#444;font-size:13px;">›</span>
                                </div>
                            </div>
                            <div style="font-size:11px;color:#555;">Created ${created} · ${u.calls_today} calls today</div>
                        </div>`;
                });
            }

            // In-app drawer (injected once)
            html += `
                <div id="inAppDrawerOverlay" onclick="closeInAppDrawer(event)"
                     style="display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.75);
                            backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
                            align-items:flex-end;justify-content:center;">
                    <div id="inAppDrawer"
                         style="background:#1a1a1c;border:1px solid #38383a;border-radius:20px 20px 0 0;
                                width:100%;max-width:460px;
                                padding:0 0 max(env(safe-area-inset-bottom),24px);
                                transform:translateY(100%);transition:transform 0.3s cubic-bezier(0.32,0.72,0,1);">
                        <div style="width:36px;height:4px;background:#444;border-radius:2px;margin:12px auto 0;"></div>
                        <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px 12px;border-bottom:1px solid #2a2a2a;">
                            <div style="font-size:15px;font-weight:800;">Edit User</div>
                            <div id="inAppDrawerCode" style="font-family:'SF Mono',monospace;font-size:12px;font-weight:700;color:var(--accent);background:rgba(10,132,255,0.1);border:1px solid rgba(10,132,255,0.25);padding:3px 10px;border-radius:6px;letter-spacing:1.5px;"></div>
                        </div>
                        <div style="padding:16px 18px;">
                            <div style="font-size:11px;font-weight:700;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;">Name</div>
                            <div style="display:flex;gap:8px;margin-bottom:4px;">
                                <input id="inAppDrawerName" type="text" placeholder="User name"
                                       style="flex:1;background:#2c2c2e;border:1px solid #444;color:#fff;padding:10px 12px;border-radius:8px;font-size:14px;outline:none;">
                                <button onclick="saveInAppName()" id="inAppSaveBtn"
                                        style="background:var(--accent);border:none;color:#fff;padding:10px 16px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap;">Save</button>
                            </div>
                            <div id="inAppDrawerMsg" style="font-size:12px;min-height:16px;margin-bottom:12px;"></div>

                            <div style="font-size:11px;font-weight:700;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:6px;">Share</div>
                            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
                                <button onclick="inAppCopyCode()" id="inAppCopyCodeBtn"
                                        style="background:#2c2c2e;border:1px solid #444;color:#fff;padding:10px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">📋 Copy Code</button>
                                <button onclick="inAppCopyMsg()" id="inAppCopyMsgBtn"
                                        style="background:#2c2c2e;border:1px solid #444;color:#fff;padding:10px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">💬 Copy Message</button>
                            </div>

                            <button id="inAppStatusBtn" onclick="inAppToggleStatus()"
                                    style="width:100%;padding:11px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;margin-bottom:8px;border:1px solid #555;">—</button>
                            <button onclick="inAppDelete()"
                                    style="width:100%;padding:11px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;background:rgba(255,69,58,0.1);border:1px solid rgba(255,69,58,0.25);color:var(--danger);">🗑 Delete Permanently</button>
                        </div>
                    </div>
                </div>`;

            tabContent.innerHTML = html;
        }

        function openInAppUserDrawer(code) {
            const users = window._adminUsers || [];
            const u = users.find(x => x.code === code);
            if (!u) return;
            window._inAppDrawerCode = code;

            const overlay = document.getElementById('inAppDrawerOverlay');
            const drawer  = document.getElementById('inAppDrawer');
            document.getElementById('inAppDrawerCode').textContent  = code;
            document.getElementById('inAppDrawerName').value        = u.name || '';
            document.getElementById('inAppDrawerMsg').textContent   = '';
            document.getElementById('inAppCopyCodeBtn').textContent = '📋 Copy Code';
            document.getElementById('inAppCopyMsgBtn').textContent  = '💬 Copy Message';

            const statusBtn = document.getElementById('inAppStatusBtn');
            if (u.active) {
                statusBtn.textContent = '🔒 Revoke Access';
                statusBtn.style.cssText = 'width:100%;padding:11px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;margin-bottom:8px;background:rgba(255,69,58,0.12);border:1px solid rgba(255,69,58,0.3);color:var(--danger);';
            } else {
                statusBtn.textContent = '✅ Restore Access';
                statusBtn.style.cssText = 'width:100%;padding:11px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;margin-bottom:8px;background:rgba(50,215,75,0.12);border:1px solid rgba(50,215,75,0.3);color:var(--success);';
            }

            overlay.style.display = 'flex';
            setTimeout(() => { drawer.style.transform = 'translateY(0)'; }, 10);
        }

        function closeInAppDrawer(e) {
            if (e && e.target !== document.getElementById('inAppDrawerOverlay')) return;
            _closeInAppDrawer();
        }
        function _closeInAppDrawer() {
            const overlay = document.getElementById('inAppDrawerOverlay');
            const drawer  = document.getElementById('inAppDrawer');
            if (!drawer) return;
            drawer.style.transform = 'translateY(100%)';
            setTimeout(() => { if (overlay) overlay.style.display = 'none'; }, 320);
        }

        async function saveInAppName() {
            const name = document.getElementById('inAppDrawerName')?.value.trim();
            const msg  = document.getElementById('inAppDrawerMsg');
            const btn  = document.getElementById('inAppSaveBtn');
            if (!name) { msg.style.color = 'var(--warn)'; msg.textContent = '⚠️ Name cannot be empty'; return; }
            btn.disabled = true; btn.textContent = 'Saving…'; msg.textContent = '';
            try {
                const res  = await fetch('/api/access', { method:'POST', headers:{'Content-Type':'application/json'},
                    body: JSON.stringify({ action:'update', code: window._inAppDrawerCode, name, password: _adminPasswordCache }) });
                const data = await res.json();
                if (data.success) {
                    msg.style.color = 'var(--success)'; msg.textContent = '✅ Saved';
                    loadUsersTab(_adminPasswordCache);
                } else {
                    msg.style.color = 'var(--danger)'; msg.textContent = `❌ ${data.error || 'Failed'}`;
                }
            } catch(e) { msg.style.color = 'var(--warn)'; msg.textContent = '⚠️ Network error'; }
            btn.disabled = false; btn.textContent = 'Save';
        }

        function inAppCopyCode() {
            navigator.clipboard.writeText(window._inAppDrawerCode || '');
            const btn = document.getElementById('inAppCopyCodeBtn');
            btn.textContent = '✓ Copied!';
            setTimeout(() => btn.textContent = '📋 Copy Code', 1500);
        }

        function inAppCopyMsg() {
            const users = window._adminUsers || [];
            const u = users.find(x => x.code === window._inAppDrawerCode);
            const name = document.getElementById('inAppDrawerName')?.value.trim() || u?.name || '';
            const appUrl = window.location.origin;
            const msg = `Hi ${name}! 👋\n\nYou've been given access to METAR GO, a weather app for pilots.\n\n🔑 Your access code: ${window._inAppDrawerCode}\n✈️ Open the app: ${appUrl}\n\nEnter your code on the first screen. Let me know if you need help!`;
            navigator.clipboard.writeText(msg);
            const btn = document.getElementById('inAppCopyMsgBtn');
            btn.textContent = '✓ Copied!';
            setTimeout(() => btn.textContent = '💬 Copy Message', 1500);
        }

        async function inAppToggleStatus() {
            const users  = window._adminUsers || [];
            const u      = users.find(x => x.code === window._inAppDrawerCode);
            const action = u?.active ? 'revoke' : 'restore';
            try {
                await fetch('/api/access', { method:'POST', headers:{'Content-Type':'application/json'},
                    body: JSON.stringify({ action, code: window._inAppDrawerCode, password: _adminPasswordCache }) });
                _closeInAppDrawer();
                setTimeout(() => loadUsersTab(_adminPasswordCache), 340);
            } catch(e) { alert('Failed. Check connection.'); }
        }

        async function inAppDelete() {
            if (!confirm(`Permanently delete ${window._inAppDrawerCode}?\n\nThis cannot be undone.`)) return;
            try {
                await fetch('/api/access', { method:'POST', headers:{'Content-Type':'application/json'},
                    body: JSON.stringify({ action:'delete', code: window._inAppDrawerCode, password: _adminPasswordCache }) });
                _closeInAppDrawer();
                setTimeout(() => loadUsersTab(_adminPasswordCache), 340);
            } catch(e) { alert('Failed to delete. Check connection.'); }
        }


        function generateRandomCode() {
            const adjectives = ['ALPHA','BRAVO','CHARLIE','DELTA','ECHO','FOXTROT','GOLF','HOTEL','INDIA','JULIET','KILO','LIMA','MIKE','NOVEMBER','OSCAR','PAPA','QUEBEC','ROMEO','SIERRA','TANGO','UNIFORM','VICTOR','WHISKEY'];
            const adj  = adjectives[Math.floor(Math.random() * adjectives.length)];
            const num  = String(Math.floor(Math.random() * 99) + 1).padStart(2, '0');
            const code = `${adj}-${num}`;
            const input = document.getElementById('newUserCode');
            if (input) input.value = code;
        }

        async function createUser(password) {
            const name    = document.getElementById('newUserName')?.value.trim();
            const code    = document.getElementById('newUserCode')?.value.trim().toUpperCase();
            const msg     = document.getElementById('createUserMsg');
            const btn     = document.getElementById('createUserBtn');

            if (!name) { msg.innerText = '⚠️ Enter a name'; msg.style.color = 'var(--warn)'; return; }
            if (!code || code.length < 4) { msg.innerText = '⚠️ Code must be 4+ characters'; msg.style.color = 'var(--warn)'; return; }

            btn.disabled = true; btn.innerText = 'Creating...';
            msg.innerText = ''; 

            try {
                const res  = await fetch('/api/access', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'create', code, name, password }) });
                const data = await res.json();
                if (res.status === 409) {
                    msg.innerText = '❌ Code already exists. Try another.'; msg.style.color = 'var(--danger)';
                } else if (data.success) {
                    msg.innerText = `✅ Created: ${data.code}`; msg.style.color = 'var(--success)';
                    document.getElementById('newUserName').value = '';
                    document.getElementById('newUserCode').value = '';
                    await loadUsersTab(password);
                    openInAppUserDrawer(data.code);
                } else {
                    msg.innerText = `❌ ${data.error || 'Failed'}`; msg.style.color = 'var(--danger)';
                }
            } catch(e) {
                msg.innerText = '⚠️ Network error'; msg.style.color = 'var(--warn)';
            }
            btn.disabled = false; btn.innerText = 'Create →';
        }


        function renderApiStats(data) {
            const content = document.getElementById('adminTabContent') || document.getElementById('apiStatsContent');
            const { date, keys, aggregate } = data;
            let html = `
                <div style="margin-bottom:24px;">
                    <div style="font-size:11px;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Date: ${date} UTC</div>
                    <div style="background:rgba(10,132,255,0.1);border:1px solid rgba(10,132,255,0.3);border-radius:12px;padding:16px;">
                        <div style="font-size:13px;color:#8e8e93;margin-bottom:6px;">Total Usage Across All Keys</div>
                        <div style="font-size:28px;font-weight:800;color:#fff;margin-bottom:8px;">${aggregate.total_usage.toLocaleString()} <span style="font-size:16px;color:#8e8e93;">/ ${aggregate.total_limit.toLocaleString()}</span></div>
                        <div style="font-size:12px;color:#0a84ff;">${aggregate.total_remaining.toLocaleString()} requests remaining (${aggregate.percentage}% used)</div>
                    </div>
                </div>
                <div style="font-size:11px;color:#8e8e93;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;">Individual Key Breakdown</div>`;
            keys.forEach(key => {
                const barColor = key.percentage >= 95 ? 'var(--danger)' : key.percentage >= 80 ? 'var(--warn)' : 'var(--success)';
                html += `
                    <div style="background:#1c1c1e;border:1px solid #333;border-radius:10px;padding:14px;margin-bottom:10px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                            <div style="font-weight:700;color:#fff;">Key #${key.id}</div>
                            <div style="font-size:13px;color:${barColor};font-weight:700;">${key.percentage}%</div>
                        </div>
                        <div style="display:flex;justify-content:space-between;font-size:12px;color:#8e8e93;margin-bottom:6px;">
                            <span>${key.usage.toLocaleString()} used</span>
                            <span>${key.remaining.toLocaleString()} remaining</span>
                        </div>
                        <div style="height:6px;background:#222;border-radius:3px;overflow:hidden;">
                            <div style="height:100%;background:${barColor};width:${key.percentage}%;transition:width 0.3s ease;"></div>
                        </div>
                    </div>`;
            });
            html += `<div style="margin-top:24px;padding:12px;background:rgba(255,255,255,0.03);border-radius:8px;font-size:11px;color:#555;line-height:1.6;">ℹ️ Stats reset daily at midnight UTC. Keys rotate automatically based on usage.</div>`;
            content.innerHTML = html;
        }

        // Fetch the user's personal API usage (per-access-code hourly + daily
        // counters that get incremented by /api/weather and /api/atis) and
        // render it as a chip on the dashboard. Lets the user see how close
        // they are to the per-user hourly rate-limit ceiling so they can
        // pace themselves.
        let _usageRefreshInterval = null;
        async function updateMyUsageChip() {
            const chip = document.getElementById('usageChip');
            const fill = document.getElementById('usageChipFill');
            const text = document.getElementById('usageChipText');
            if (!chip || !fill || !text) return;
            try {
                const accessCode = localStorage.getItem('efb_access_code');
                const headers = {};
                if (accessCode) headers['x-access-code'] = accessCode;
                const res  = await fetch('/api/my-usage', { headers, cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (!data.authenticated) { chip.style.display = 'none'; return; }
                const used  = data.hourly?.used  ?? 0;
                const limit = data.hourly?.limit ?? 1000;
                const pct   = data.hourly?.pct   ?? 0;
                fill.style.width = `${pct}%`;
                // Tint the fill based on consumption: green < 60 %, amber < 85 %, red beyond.
                fill.style.background = pct >= 85 ? 'var(--danger)'
                                       : pct >= 60 ? 'var(--warn)'
                                       : 'var(--success)';
                text.innerText = `${used} / ${limit} this hr`;
                chip.title = `User hourly admissions: ${used}/${limit}. Shared-network hourly usage: ${data.network_hourly?.used ?? '—'}/${data.network_hourly?.limit ?? '—'}. Daily attempts: ${data.daily?.used ?? 0}. Hourly counters reset at the top of the next UTC hour.`;
                chip.style.display = '';
            } catch(e) {
                console.warn('[my-usage] fetch failed:', e.message);
                chip.style.display = 'none';
            }
        }
        function startUsageChipPolling() {
            // Refresh the chip every 30s while the dashboard tab is visible.
            if (_usageRefreshInterval) return;
            updateMyUsageChip();
            _usageRefreshInterval = setInterval(updateMyUsageChip, 30000);
        }
        function stopUsageChipPolling() {
            if (_usageRefreshInterval) { clearInterval(_usageRefreshInterval); _usageRefreshInterval = null; }
        }

        async function updateApiQuickStats() {
            const label = document.getElementById('apiStatusLabel');
            if (!label) return;
            try {
                const res = await fetch('/api/status');
                if (!res.ok) throw new Error(`${res.status}`);
                const data = await res.json();
                // Show key usage if available
                if (data.keys) {
                    const total = data.keys.reduce((s, k) => s + (k.usage || 0), 0);
                    const limit = data.keys.reduce((s, k) => s + (k.limit || 0), 0);
                    const pct   = limit > 0 ? Math.round(total / limit * 100) : 0;
                    const exhausted = data.keys.every(k => (k.usage || 0) >= (k.limit || 1));
                    if (exhausted) {
                        label.innerText = '⚠️ Keys exhausted';
                        label.style.color = 'var(--danger)';
                    } else {
                        label.innerText = `✅ Active (${total}/${limit} calls today)`;
                        label.style.color = pct > 80 ? 'var(--warn)' : 'var(--success)';
                    }
                } else if (data.maintenance) {
                    label.innerText = '🔧 Maintenance';
                    label.style.color = 'var(--warn)';
                } else {
                    label.innerText = '✅ Active';
                    label.style.color = 'var(--success)';
                }
            } catch(e) {
                label.innerText = '⚠️ API unreachable';
                label.style.color = 'var(--warn)';
            }
        }

        function toggleShowCode() {
            const display = document.getElementById('cloudPinDisplay');
            const btn     = document.getElementById('showCodeBtn');
            const pin     = localStorage.getItem('efb_cloud_pin') || '';
            if (btn.innerText === 'Show') {
                display.innerText = pin; btn.innerText = 'Hide';
                setTimeout(() => { display.innerText = '•'.repeat(pin.length); btn.innerText = 'Show'; }, 5000);
            } else { display.innerText = '•'.repeat(pin.length); btn.innerText = 'Show'; }
        }

        // ================================================================
        // 6. GLOBAL STATE
        // ================================================================
        let currentWind     = { dir: 0, spd: 0 };
        let currentMetar    = { temp: null, alt: null, altUnit: null };
        let weatherLoadGeneration = 0;
        let activeMetarStation = null;
        let stationData     = null;
        let stationSunTimes = null;
        let useMetric       = true;
        let tafDataCache    = null;
        let tafUnitsCache   = {};
        let lastMetarObj    = null;
        let meteoDataCache  = null;
        let omDetailsIdx    = 0;
        let cityList        = [];
        let stationOffsetSec = 0;
        let showLocalSun     = false;

        const CLOUD_ICON_PATH = "M25 15C25 10.58 21.42 7 17 7C16.5 7 16 7.05 15.54 7.15C14.73 4.19 12.06 2 9 2C5.13 2 2 5.13 2 9C2 9.17 2 9.35 2.03 9.5C0.84 10.19 0 11.5 0 13C0 15.21 1.79 17 4 17H25C27.76 17 30 14.76 30 12C30 9.24 27.76 7 25 7V15Z";

        // ================================================================
        // UNIT PREFERENCES & DASHBOARD CARD STYLE
        // ================================================================
        
        function getVisUnit()      { return localStorage.getItem('efb_vis_unit')        || 'sm'; }
        function getTempUnit()     { return localStorage.getItem('efb_temp_unit')       || 'c';  }
        function getDashCardStyle(){ return localStorage.getItem('efb_dash_card_style') || 'raw'; }
        function getDashGroupMode(){ return localStorage.getItem('efb_dash_group_mode') || 'none'; }
        
        /**
         * Normalise an AVWX wind speed/gust value to knots.
         * AVWX returns wind in 'kt', 'm_s', or 'km_h' depending on airport.
         * @param {number} value - raw value from d.wind_speed.value / d.wind_gust.value
         * @param {string} [unit] - from d.units?.wind_speed ('kt'|'m_s'|'km_h'), default 'kt'
         */
        function windToKt(value, unit) {
            if (value == null) return null;
            switch ((unit || 'kt').toLowerCase()) {
                case 'm_s':  return Math.round(value * 1.94384);
                case 'km_h': return Math.round(value / 1.852);
                default:     return value;
            }
        }

        /**
         * Normalise an AVWX visibility value to statute miles.
         * AVWX returns visibility in 'sm', 'm', or 'km' depending on the airport.
         * @param {number} value  - raw value from d.visibility.value
         * @param {string} [unit] - from d.units?.visibility ('sm'|'m'|'km'), default 'sm'
         */
        function visToSM(value, unit) {
            if (value == null) return null;
            switch ((unit || 'sm').toLowerCase()) {
                case 'm':  return value / 1609.34;
                case 'km': return value / 1.60934;
                default:   return value;             // already sm
            }
        }

        /** Format visibility value (in SM) according to user's unit preference */
        function formatVisDisplay(smValue) {
            if (smValue == null) return '--';
            const unit = getVisUnit();
            if (unit === 'km') {
                const km = smValue * 1.60934;
                if (km >= 16) return '10 km or more';
                return `${km.toFixed(1)} km`;
            }
            // Statute miles
            if (smValue >= 10) return 'P6SM';
            // Round to nearest quarter-mile for clean display (e.g. 1.75 → 1¾ SM)
            const rounded = Math.round(smValue * 4) / 4;
            return `${rounded} SM`;
        }
        
        /** Format Celsius temperature according to user's unit preference */
        function formatTempDisplay(celsius) {
            if (celsius == null) return '--';
            if (getTempUnit() === 'f') return `${Math.round(celsius * 1.8 + 32)}°F`;
            return `${celsius}°C`;
        }
        
        /** Decode cloud array to human-readable string (most significant layer) */
        function decodeCloudLayer(clouds) {
            if (!clouds || clouds.length === 0) return 'clear';
            const typeMap = {
                SKC: 'sky clear',    CLR: 'clear',            FEW: 'few clouds',
                SCT: 'scattered clouds', BKN: 'broken clouds', OVC: 'overcast',
                VV:  'vertical visibility'
            };
            // Prefer ceiling layer (BKN/OVC/VV), fallback to topmost
            const ceiling = clouds.find(c => ['BKN','OVC','VV'].includes(c.type));
            const layer   = ceiling || clouds[clouds.length - 1];
            const altFt   = (layer.altitude * 100).toLocaleString();
            return `${typeMap[layer.type] || layer.type} at ${altFt} ft`;
        }
        
        /** Set visibility unit and refresh dashboard */
        function setVisUnit(unit) {
            localStorage.setItem('efb_vis_unit', unit);
            document.getElementById('unitVisSm')?.classList.toggle('active-unit', unit === 'sm');
            document.getElementById('unitVisKm')?.classList.toggle('active-unit', unit === 'km');
            if (multiAirports.length > 0) renderMultiDashboard();
        }
        
        /** Set temperature unit and refresh dashboard */
        function setTempUnit(unit) {
            localStorage.setItem('efb_temp_unit', unit);
            document.getElementById('unitTempC')?.classList.toggle('active-unit', unit === 'c');
            document.getElementById('unitTempF')?.classList.toggle('active-unit', unit === 'f');
            if (multiAirports.length > 0) renderMultiDashboard();
        }

        function getPressUnit() { return localStorage.getItem('efb_press_unit') || 'hpa'; }
        
        function formatPressDisplay(altimeterValue) {
            if (!altimeterValue) return '--';
            let hpa, inhg;
            if (altimeterValue < 200) {          // value is inHg
                inhg = altimeterValue;
                hpa  = Math.round(altimeterValue * 33.8639);
            } else {                             // value is hPa
                hpa  = altimeterValue;
                inhg = (altimeterValue * 0.02953).toFixed(2);
            }
            return getPressUnit() === 'inhg'
                ? `${parseFloat(inhg).toFixed(2)} inHg`
                : `${hpa} hPa`;
        }
        
        function setPressUnit(unit) {
            localStorage.setItem('efb_press_unit', unit);
            document.getElementById('unitPressHpa')?.classList.toggle('active-unit',  unit === 'hpa');
            document.getElementById('unitPressInhg')?.classList.toggle('active-unit', unit === 'inhg');
            if (multiAirports.length > 0) renderMultiDashboard();
        }
    
        /** Set dashboard card style and refresh */
        function setDashCardStyle(style) {
            localStorage.setItem('efb_dash_card_style', style);
            document.getElementById('cardStyleRaw')?.classList.toggle('active-unit',      style === 'raw');
            document.getElementById('cardStyleDetailed')?.classList.toggle('active-unit', style === 'detailed');
            renderMultiDashboard();
        }

        /** Set dashboard grouping mode and refresh */
        // Dashboard view: 'grid' (default) or 'map' (Leaflet overview)
        function getDashView() { return localStorage.getItem('efb_dash_view') || 'grid'; }
        function setDashView(view) {
            localStorage.setItem('efb_dash_view', view);
            document.getElementById('dashViewGrid')?.classList.toggle('active-unit', view === 'grid');
            document.getElementById('dashViewMap')?.classList.toggle('active-unit',  view === 'map');
            const gridEl = document.getElementById('multiGrid');
            const mapEl  = document.getElementById('multiMap');
            if (gridEl) gridEl.style.display = view === 'map' ? 'none' : '';
            if (mapEl)  mapEl.style.display  = view === 'map' ? 'block' : 'none';
            // Hide group/reorder controls in map view
            const reorderBtn = document.getElementById('btnReorderDashboard');
            if (reorderBtn) reorderBtn.style.visibility = view === 'map' ? 'hidden' : '';
            if (view === 'map' && typeof renderMultiMap === 'function') {
                renderMultiMap({ recenter: true });
            }
        }

        function setDashGroupMode(mode) {
            localStorage.setItem('efb_dash_group_mode', mode);
            document.getElementById('dashGroupNone')?.classList.toggle('active-unit',      mode === 'none');
            document.getElementById('dashGroupCustom')?.classList.toggle('active-unit',    mode === 'custom');
            document.getElementById('dashGroupCountry')?.classList.toggle('active-unit',   mode === 'country');
            document.getElementById('dashGroupContinent')?.classList.toggle('active-unit', mode === 'continent');
            renderMultiDashboard();
        }

        // ── Custom dashboard groups (cloud-synced) ───────────────────────
        // Stored as { groups: [{id,name,icaos[]}] } under efb_dash_custom_groups.
        // Cloud-synced (Storage.set) so the same groups appear across devices.
        function getCustomGroups() {
            try {
                const raw = localStorage.getItem('efb_dash_custom_groups');
                const obj = raw ? JSON.parse(raw) : null;
                if (obj && Array.isArray(obj.groups)) return obj.groups;
                if (Array.isArray(obj)) return obj;
            } catch(e) {}
            return [];
        }
        async function _saveCustomGroups(groups) {
            const payload = { groups };
            localStorage.setItem('efb_dash_custom_groups', JSON.stringify(payload));
            try { await Storage.set('efb_dash_custom_groups', payload); } catch(e) {}
        }
        async function loadCustomGroupsFromCloud() {
            try {
                const cloud = await Storage.get('efb_dash_custom_groups');
                if (cloud && Array.isArray(cloud.groups)) {
                    localStorage.setItem('efb_dash_custom_groups', JSON.stringify(cloud));
                }
            } catch(e) {}
        }
        async function createCustomGroup(name) {
            const trimmed = (name || '').trim();
            if (!trimmed) return null;
            const groups = getCustomGroups();
            const id = 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            groups.push({ id, name: trimmed, icaos: [] });
            await _saveCustomGroups(groups);
            return id;
        }
        async function renameCustomGroup(id, name) {
            const trimmed = (name || '').trim();
            if (!trimmed) return;
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            g.name = trimmed;
            await _saveCustomGroups(groups);
        }
        async function deleteCustomGroup(id) {
            const groups = getCustomGroups().filter(g => g.id !== id);
            await _saveCustomGroups(groups);
        }
        async function setAirportGroups(icao, groupIds) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            const wanted = new Set(groupIds || []);
            const groups = getCustomGroups();
            for (const g of groups) {
                const has = g.icaos.includes(code);
                if (wanted.has(g.id) && !has) g.icaos.push(code);
                else if (!wanted.has(g.id) && has) g.icaos = g.icaos.filter(c => c !== code);
            }
            await _saveCustomGroups(groups);
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        function getGroupsForAirport(icao) {
            const code = (icao || '').toUpperCase();
            return getCustomGroups().filter(g => g.icaos.includes(code));
        }

        // ── Settings panel handlers for custom groups ────────────────────
        async function onCreateCustomGroup() {
            const input = document.getElementById('cgNewNameInput');
            if (!input) return;
            const name = input.value;
            if (!name || !name.trim()) return;
            await createCustomGroup(name);
            input.value = '';
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        async function onRenameCustomGroup(id) {
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            const name = prompt('Rename group:', g.name);
            if (name == null) return;
            const t = name.trim();
            if (!t) return;
            await renameCustomGroup(id, t);
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        async function onDeleteCustomGroup(id) {
            const groups = getCustomGroups();
            const g = groups.find(g => g.id === id);
            if (!g) return;
            if (!confirm(`Delete group "${g.name}"?\n\nAirports in this group will be unassigned. They stay on your dashboard.`)) return;
            await deleteCustomGroup(id);
            renderCustomGroupsSettings();
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
        }
        function renderCustomGroupsSettings() {
            const list = document.getElementById('cgList');
            if (!list) return;
            const groups = getCustomGroups();
            if (groups.length === 0) {
                list.innerHTML = `<div style="color:var(--sub-text);font-size:12px;font-style:italic;text-align:center;padding:8px;">
                    No custom groups yet. Create one above.</div>`;
                return;
            }
            list.innerHTML = groups.map(g => `
                <div class="cg-item">
                    <div class="cg-item-main">
                        <div class="cg-item-name">${g.name}</div>
                        <div class="cg-item-count">${(g.icaos || []).length} airport${(g.icaos || []).length === 1 ? '' : 's'}</div>
                    </div>
                    <div class="cg-item-actions">
                        <button class="cg-edit" type="button" onclick="onRenameCustomGroup('${g.id}')" title="Rename">✎</button>
                        <button class="cg-del"  type="button" onclick="onDeleteCustomGroup('${g.id}')" title="Delete">🗑</button>
                    </div>
                </div>`).join('');
        }

        // ── Collapsed dashboard groups (per-device) ──────────────────────
        // Stored as JSON array of group codes, e.g. ["JP","XX","★"].
        // Sentinel "★" = Favourites pseudo-group.
        function getDashCollapsedGroups() {
            try {
                const raw = localStorage.getItem('efb_dash_group_collapsed');
                const arr = raw ? JSON.parse(raw) : [];
                return new Set(Array.isArray(arr) ? arr : []);
            } catch(e) { return new Set(); }
        }
        function _saveDashCollapsedGroups(set) {
            localStorage.setItem('efb_dash_group_collapsed', JSON.stringify([...set]));
        }
        function isDashGroupCollapsed(code) {
            return getDashCollapsedGroups().has(code);
        }
        function toggleDashGroupCollapsed(code) {
            const set = getDashCollapsedGroups();
            if (set.has(code)) set.delete(code); else set.add(code);
            _saveDashCollapsedGroups(set);
            renderMultiDashboard();
        }
        /** Collapse-all if any expanded, else expand-all. `allCodes` is the
         *  set of group codes currently rendered (so we don't collapse codes
         *  that aren't on screen). */
        function toggleAllDashGroupsCollapsed(allCodes) {
            const set    = getDashCollapsedGroups();
            const codes  = [...new Set(allCodes)];
            const allCol = codes.every(c => set.has(c));
            if (allCol) {
                // Expand all currently rendered
                codes.forEach(c => set.delete(c));
            } else {
                codes.forEach(c => set.add(c));
            }
            _saveDashCollapsedGroups(set);
            renderMultiDashboard();
        }

        // ── Favourites toggle for dashboard cards ────────────────────────
        function isFavorite(icao) {
            return getFavorites().includes(icao);
        }
        async function toggleFavorite(icao) {
            const code = (icao || '').toUpperCase();
            if (!code) return;
            let favs = getFavorites();
            const i  = favs.indexOf(code);
            if (i === -1) favs.push(code); else favs.splice(i, 1);
            // Write through localStorage first for instant UI, then sync to cloud
            localStorage.setItem('efb_favorites', JSON.stringify(favs));
            if (typeof renderMultiDashboard === 'function') renderMultiDashboard();
            try { await Storage.set('efb_favorites', favs); } catch(e) {}
            if (typeof renderFavoritesSettings === 'function') renderFavoritesSettings();
            if (typeof renderHistory === 'function') renderHistory();
            showToast(i === -1 ? `★ ${code} pinned` : `☆ ${code} unpinned`);
        }
        
        /** Apply saved unit preferences to the Settings UI toggles */
        function loadUnitPreferences() {
            const vis   = getVisUnit();
            const temp  = getTempUnit();
            const press = getPressUnit();
            const card  = getDashCardStyle();
            document.getElementById('unitVisSm')?.classList.toggle('active-unit',    vis   === 'sm');
            document.getElementById('unitVisKm')?.classList.toggle('active-unit',    vis   === 'km');
            document.getElementById('unitTempC')?.classList.toggle('active-unit',    temp  === 'c');
            document.getElementById('unitTempF')?.classList.toggle('active-unit',    temp  === 'f');
            document.getElementById('unitPressHpa')?.classList.toggle('active-unit', press === 'hpa');
            document.getElementById('unitPressInhg')?.classList.toggle('active-unit',press === 'inhg');
            document.getElementById('cardStyleRaw')?.classList.toggle('active-unit',      card === 'raw');
            document.getElementById('cardStyleDetailed')?.classList.toggle('active-unit', card === 'detailed');
            const group = getDashGroupMode();
            document.getElementById('dashGroupNone')?.classList.toggle('active-unit',      group === 'none');
            document.getElementById('dashGroupCustom')?.classList.toggle('active-unit',    group === 'custom');
            document.getElementById('dashGroupCountry')?.classList.toggle('active-unit',   group === 'country');
            document.getElementById('dashGroupContinent')?.classList.toggle('active-unit', group === 'continent');
            const view = getDashView();
            document.getElementById('dashViewGrid')?.classList.toggle('active-unit', view === 'grid');
            document.getElementById('dashViewMap')?.classList.toggle('active-unit',  view === 'map');
        }
    
        // ================================================================
        // 7. INITIALIZATION
        // ================================================================
        function toggleLegend(show) {
            const el = document.getElementById('legendModal');
            if (show) el.classList.add('active'); else el.classList.remove('active');
        }

        async function initApp() {
            const ready = await Storage.init();
            if (!ready) return;

            const mode = localStorage.getItem('efb_storage_mode');
            if (mode === 'cloud' && navigator.onLine && !sessionStorage.getItem('_efb_just_restored')) {
                await cloudRestoreAll();
            }
            sessionStorage.removeItem('_efb_just_restored');

            renderStorageModeUI();
            updateApiQuickStats();
            initWorldClock();
            await initTheme();
            renderFavoritesSettings();
            renderHistory();
            await checkMultiDashboardEnabled();
            await checkNoGoBannerEnabled();
            loadUnitPreferences();
            if (typeof loadAeroSearchModeSetting === 'function') loadAeroSearchModeSetting();
            if (typeof fetchToolVisibility === 'function') fetchToolVisibility();


            const savedDefault = await Storage.get('efb_default_station');
            const inputField   = document.getElementById('defaultIcaoInput');
            const dashEnabled  = await Storage.get('efb_multi_dashboard_enabled', false);
    
            // ── Apply correct starting tab BEFORE loading data ──
            // This prevents any flash of the METAR tab when dashboard mode is on.
            // Land on 'dashboard' (multi-airport grid) so restored airports are visible immediately.
            if (dashEnabled) {
                setTab('dashboard');
            }
    
            if (savedDefault) {
                inputField.value = savedDefault;
                document.getElementById('icao').value = savedDefault;
                loadPreferredRunwaySettings(savedDefault);
                // Force refresh if data is older than 1 hour
                const lastLoad = parseInt(localStorage.getItem('efb_last_load_ts') || '0');
                const isStale = (Date.now() - lastLoad) > 3600000; // 1 hour
                if (isStale) {
                    console.log('[Init] Last data > 1 hour old — force refreshing');
                    loadData(true);
                } else {
                    loadData();
                }
                } else {
                    document.getElementById('icao').value = '';
                    // Show the full-tab overlay instead of inline welcome
                    if (!sessionStorage.getItem('welcome_dismissed')) {
                        setTimeout(showWelcomeOverlay, 350); // slight delay so tabs render first
                    }
                    showOnboarding();
                }
                

            const savedXW   = await Storage.get('efb_min_xw');
            const savedCeil = await Storage.get('efb_min_ceil');
            if (savedXW)   document.getElementById('minXW').value   = savedXW;
            if (savedCeil) document.getElementById('minCeil').value = savedCeil;

            setInterval(updateClock, 1000);
            setTimeout(() => { checkWhatsNew(); renderHelpWhatsNew(); }, 500);

            // Auto-refresh METAR every 10 minutes if an airport is loaded
            // Force refresh if data has gone stale (> 1 hour, e.g. device was sleeping)
            setInterval(() => {
                if (document.visibilityState !== 'visible' || rateLimitUntil() > Date.now()) return;
                const icao = document.getElementById('icao').value.trim();
                if (!icao) return;
                const lastLoad = parseInt(localStorage.getItem('efb_last_load_ts') || '0');
                const elapsed = Date.now() - lastLoad;
                if (elapsed > 3600000) {
                    console.log('[Auto-refresh] Data > 1hr stale — force refreshing', icao);
                    loadData(true);
                } else {
                    console.log('[Auto-refresh] Refreshing', icao);
                    loadData();
                }
            }, 600000);
            initHelpAccordion();
            initVersionLabels();
        }

        // ================================================================
        // 8. BACKEND FETCH LAYER
        // ================================================================
        // One in-flight request per URL; weather requests share a cooldown.
        // Never retry an hourly 429 in a tight loop or bypass a server limit.
        const weatherRequestsInFlight = new Map();
        const rateLimitMemory = new Map();
        function rateLimitGroup(endpoint) {
            return endpoint.split('?')[0];
        }
        function rateLimitUntil(endpoint = '/api/weather') {
            const group = rateLimitGroup(endpoint);
            let stored = 0;
            try { stored = Number(localStorage.getItem('efb_rate_limit_until:' + group)) || 0; } catch(e) {}
            return Math.max(stored, rateLimitMemory.get(group) || 0);
        }
        function rememberRateLimit(endpoint, res, body) {
            const header = res.headers.get('Retry-After');
            const seconds = header && /^\d+(?:\.\d+)?$/.test(header) ? Number(header) : null;
            const date = header && seconds === null ? Date.parse(header) : NaN;
            const bodyDate = Date.parse(body?.retryAt);
            const now = Date.now();
            const until = Math.max(now + 1000, Number.isFinite(bodyDate) ? bodyDate : 0,
                seconds !== null ? now + seconds * 1000 : Number.isFinite(date) ? date : 0,
                !header && !Number.isFinite(bodyDate) ? (body?.code === 'WEATHER_RATE_LIMIT' || /rate limit exceeded \((?:user|ip)\)/i.test(body?.error || '') ? (Math.floor(now / 3600000) + 1) * 3600000 : now + 60000) : 0,
                rateLimitUntil(endpoint));
            const group = rateLimitGroup(endpoint);
            rateLimitMemory.set(group, until);
            try { localStorage.setItem('efb_rate_limit_until:' + group, String(until)); } catch(e) {}
            return until;
        }
        function rateLimitError(until) {
            const utc = new Date(until).toISOString().slice(11,16) + 'Z';
            const err = new Error('API Error: 429 — rate limited. Retry after ' + utc);
            err.status = 429;
            err.retryAt = until;
            return err;
        }
        function rateLimitCachedWeather(endpoint, cached, until) {
            if (!/^\/api\/weather\?type=(?:station|metar|taf)&station=/.test(endpoint) ||
                !cached?.data || typeof cached.data !== 'object' || Array.isArray(cached.data) || cached.data.error) throw rateLimitError(until);
            return { ...cached.data, _efbOffline: true, _efbRateLimited: true, _efbRetryAt: until };
        }
        async function secureFetch(endpoint, force = false) {
            if (weatherRequestsInFlight.has(endpoint)) return weatherRequestsInFlight.get(endpoint);
            const task = secureFetchOnce(endpoint, force);
            weatherRequestsInFlight.set(endpoint, task);
            try { return await task; }
            finally { if (weatherRequestsInFlight.get(endpoint) === task) weatherRequestsInFlight.delete(endpoint); }
        }
        async function secureFetchOnce(endpoint, force = false) {
            const cacheKey = 'cache_' + endpoint;
            let cachedObj = null;
            try { cachedObj = JSON.parse(localStorage.getItem(cacheKey) || 'null'); } catch(e) {}
            const until = rateLimitUntil(endpoint);
            if (until > Date.now()) return rateLimitCachedWeather(endpoint, cachedObj, until);
            // Station metadata is relatively static; weather observations keep the existing 5-minute TTL.
            const ttl = endpoint.startsWith('/api/weather?type=station&') ? 3600000 : 300000;
            if (!force && cachedObj && Date.now() - cachedObj.ts < ttl) return cachedObj.data;
            const headers = {};
            const accessCode = localStorage.getItem('efb_access_code');
            if (accessCode) headers['x-access-code'] = accessCode;
            try {
                const res = await fetch(endpoint, { headers, cache: 'no-store' });
                if (res.status === 403) {
                    localStorage.removeItem('efb_access_code');
                    showAccessGate('🔒 Access revoked. Enter a new access code.');
                    const err = new Error('Access revoked'); err.status = 403; throw err;
                }
                if (res.status === 429) {
                    let body = null;
                    try { body = await res.json(); } catch(e) {}
                    const retryAt = rememberRateLimit(endpoint, res, body);
                    return rateLimitCachedWeather(endpoint, cachedObj, retryAt);
                }
                if (!res.ok) {
                    const err = new Error('API Error: ' + res.status); err.status = res.status; throw err;
                }
                const data = await res.json();
                if (data?._stale || data?._offline) {
                    if (cachedObj) {
                        showOfflineBanner(cachedObj.ts);
                        return Array.isArray(cachedObj.data) ? cachedObj.data : { ...cachedObj.data, _efbOffline: true };
                    }
                    throw new Error('Network unavailable');
                }
                if (data && !data.error) {
                    try { localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data })); } catch (e) { console.warn('[Cache] Storage unavailable', e); }
                }
                hideOfflineBanner();
                return data;
            } catch (err) {
                if (err.status || err.message === 'Access revoked') throw err;
                if (cachedObj) {
                    showOfflineBanner(cachedObj.ts);
                    return Array.isArray(cachedObj.data) ? cachedObj.data : { ...cachedObj.data, _efbOffline: true };
                }
                throw err;
            }
        }

        // ================================================================
        // 8b. ACCESS GATE
        // ================================================================
        function getStoredAccessCode() {
            return localStorage.getItem('efb_access_code') || null;
        }

        async function checkAccessGate() {
            const code = getStoredAccessCode();

            // No code stored — show gate immediately
            if (!code) {
                showAccessGate();
                return false;
            }

            // Validate stored code silently
            try {
                const res  = await fetch('/api/access', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ action: 'validate', code })
                });
                const data = await res.json();
                if (data.valid) {
                    console.log(`[Access] Welcome, ${data.name}!`);
                    return true;
                }
            } catch(e) {
                // Network error — allow app to load (offline tolerance)
                console.warn('[Access] Validation failed (network), allowing offline load');
                return true;
            }

            // Code was invalid / revoked
            localStorage.removeItem('efb_access_code');
            showAccessGate('🔒 Your access code was revoked. Contact the admin for a new one.');
            return false;
        }

        function showAccessGate(errorMsg) {
            const gate  = document.getElementById('accessGate');
            const input = document.getElementById('accessCodeInput');
            const msg   = document.getElementById('accessGateMsg');
            if (!gate) return;
            gate.style.display = 'flex';
            if (errorMsg && msg) { msg.innerText = errorMsg; msg.style.color = 'var(--danger)'; }
            if (input) { input.value = ''; setTimeout(() => input.focus(), 300); }
        }

        function hideAccessGate() {
            const gate = document.getElementById('accessGate');
            if (gate) gate.style.display = 'none';
        }

        async function submitAccessCode() {
            const input  = document.getElementById('accessCodeInput');
            const msg    = document.getElementById('accessGateMsg');
            const btn    = document.getElementById('accessGateBtn');
            const code   = (input?.value || '').trim().toUpperCase();

            if (code.length < 4) {
                msg.innerText   = '⚠️ Access code must be at least 4 characters';
                msg.style.color = 'var(--warn)';
                return;
            }

            msg.innerText   = '🔍 Verifying...';
            msg.style.color = '#8e8e93';
            if (btn) { btn.disabled = true; btn.innerText = 'Checking...'; }

            try {
                const res  = await fetch('/api/access', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ action: 'validate', code })
                });
                const data = await res.json();

                if (data.valid) {
                    msg.innerText   = `✅ Welcome, ${data.name}!`;
                    msg.style.color = 'var(--success)';
                    localStorage.setItem('efb_access_code', code);
                    setTimeout(() => {
                        hideAccessGate();
                        initApp();
                    }, 700);
                } else {
                    msg.innerText   = '❌ Invalid access code. Contact admin for access.';
                    msg.style.color = 'var(--danger)';
                    if (btn) { btn.disabled = false; btn.innerText = 'Enter →'; }
                    input.value = '';
                    input.focus();
                }
            } catch(e) {
                msg.innerText   = '⚠️ Could not connect. Check your internet.';
                msg.style.color = 'var(--warn)';
                if (btn) { btn.disabled = false; btn.innerText = 'Enter →'; }
            }
        }

        // ================================================================
        // 9. CORE DATA LOGIC
        // ================================================================
        function quickLoad(code) {
            document.getElementById('icao').value = code;
            loadData();
            const _en = document.getElementById('toggleMultiDashboard')?.checked;
            setTab(_en ? 'weather' : 'metar');
        }

        async function saveDefaultStation() {
            const input = document.getElementById('defaultIcaoInput');
            const val   = input.value.trim().toUpperCase();
            const msg   = document.getElementById('saveMsg');
            if (val.length >= 3) {
                await Storage.set('efb_default_station', val);
                msg.innerText = "✅ Saved!"; msg.style.color = "var(--success)";
                showToast(`✅ Default airport set to ${val}`);
                dismissWelcomeOverlay();
                if (document.getElementById('icao').value === "") { document.getElementById('icao').value = val; loadData(); }
                // Load runway options for the new default airport
                loadPreferredRunwaySettings(val);
            } else { msg.innerText = "⚠️ Invalid ICAO"; msg.style.color = "var(--warn)"; }
            setTimeout(() => { msg.innerText = ""; }, 3000);
        }

        async function loadPreferredRunwaySettings(icao) {
            if (!icao) return;
            const section  = document.getElementById('prefRunwaySection');
            const sel      = document.getElementById('prefRunwaySelect');
            const label    = document.getElementById('prefRunwayIcaoLabel');
            if (!section || !sel) return;
        
            if (label) label.innerText = icao;
        
            try {
                const data    = await secureFetch(`/api/weather?type=station&station=${icao}`);
                const runways = data?.runways || [];
        
                if (runways.length === 0) { section.classList.add('hidden'); return; }
        
                const savedPref = await Storage.get(`efb_pref_rwy_${icao}`) || '';
        
                sel.innerHTML = '<option value="">🔀 Auto — Best for wind</option>';
                runways.forEach(r => {
                    [r.ident1, r.ident2].forEach(ident => {
                        const opt = document.createElement('option');
                        opt.value   = ident;
                        opt.text    = `RWY ${ident}`;
                        opt.selected = (ident === savedPref);
                        sel.appendChild(opt);
                    });
                });
        
                section.classList.remove('hidden');
            } catch(e) {
                section.classList.add('hidden');
            }
        }
        
        async function savePreferredRunway() {
            const icao = document.getElementById('defaultIcaoInput').value.trim().toUpperCase();
            const sel  = document.getElementById('prefRunwaySelect');
            if (!icao || !sel) return;
            const val = sel.value;
            await Storage.set(`efb_pref_rwy_${icao}`, val);
            showToast(val ? `✅ RWY ${val} set as preferred for ${icao}` : `✅ ${icao} will auto-select best runway`);
        
            // If this airport is currently loaded, instantly apply to METAR tab
            const currentIcao = document.getElementById('icao').value.trim().toUpperCase();
            if (currentIcao === icao && stationData) {
                // Apply to both rwySelect (main) and rwySelect2 (weather tab)
                ['rwySelect', 'rwySelect2'].forEach(id => {
                    const rwyEl = document.getElementById(id);
                    if (!rwyEl) return;
                    if (val && rwyEl.querySelector(`option[value="${val}"]`)) {
                        rwyEl.value = val;
                    } else if (!val) {
                        // Auto — recalculate best runway for wind
                        const bestRwy = bestWindRunway(stationData, lastMetarObj);
                        if (bestRwy && rwyEl.querySelector(`option[value="${bestRwy}"]`)) {
                            rwyEl.value = bestRwy;
                        }
                    }
                });
                // Redraw wind rose and runway components with new selection
                drawWindRose();
                renderRunwaysComplex();
                checkMins();
            }
        }
    
        async function resetApp() {
            const mode = localStorage.getItem('efb_storage_mode');
            let message = "⚠️ Factory Reset App?\n\nThis will:\n• Clear all local settings\n• Remove saved airports & preferences\n• Return to the initial setup screen\n";
            if (mode === 'cloud') {
                message += "\n☁️ Your Cloud Backup is NOT deleted.\nYou can restore it with your Backup Code on the next setup screen.";
            } else {
                message += "\nThis cannot be undone.";
            }
            if (!confirm(message)) return;
        
            // 1. Clear localStorage first
            localStorage.clear();
        
            // 2. Close open IndexedDB connection BEFORE deleting — otherwise delete is blocked
            if (EFB_DB.db) {
                EFB_DB.db.close();
                EFB_DB.db = null;
            }
        
            // 3. Delete IndexedDB — handle blocked event so it doesn't silently fail
            await new Promise((resolve) => {
                const req = indexedDB.deleteDatabase('efb_storage_v1');
                req.onsuccess  = () => { console.log('[Reset] IndexedDB deleted ✅'); resolve(); };
                req.onerror    = () => { console.warn('[Reset] IndexedDB delete error');   resolve(); };
                req.onblocked  = () => { console.warn('[Reset] IndexedDB delete blocked'); resolve(); };
            });
        
            showToast('🗑️ App reset — returning to setup...');
            setTimeout(() => location.reload(), 800);
        }

        function renderHistory() {
            const container = document.getElementById('recentHistoryRow');
            container.innerHTML = '';
            const favs    = getFavorites();
            const history = JSON.parse(localStorage.getItem('efb_history')) || [];
            favs.forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip fav';
                chip.innerText = '★ ' + code;
                chip.onclick = () => quickLoad(code);
                container.appendChild(chip);
            });
            history.filter(h => !favs.includes(h)).slice(0, 6).forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip';
                chip.innerText = code;
                chip.onclick = () => quickLoad(code);
                container.appendChild(chip);
            });
        }

        function addToHistory(icao) {
            let history = JSON.parse(localStorage.getItem('efb_history')) || [];
            history = history.filter(item => item !== icao);
            history.unshift(icao);
            if (history.length > 5) history.pop();
            localStorage.setItem('efb_history', JSON.stringify(history));
            renderHistory();
        }

        // ================================================================
        // 10. FAVORITES
        // ================================================================
        function getFavorites() {
            const local = localStorage.getItem('efb_favorites');
            try { return local ? JSON.parse(local) : []; } catch(e) { return []; }
        }

        async function addFavorite() {
            const input = document.getElementById('favInput');
            const code  = input.value.trim().toUpperCase();
            if (code.length < 3) return;
            let favs = getFavorites();
            if (!favs.includes(code)) {
                favs.push(code);
                await Storage.set('efb_favorites', favs);
                renderFavoritesSettings(); renderHistory();
                showToast(`✅ ${code} added to favorites`);
            }
            input.value = '';
        }

        async function removeFavorite(code) {
            let favs = getFavorites().filter(f => f !== code);
            await Storage.set('efb_favorites', favs);
            renderFavoritesSettings(); renderHistory();
            showToast(`🗑️ ${code} removed`);
        }

        function renderFavoritesSettings() {
            const list = document.getElementById('favSettingsList');
            const favs = getFavorites();
            list.innerHTML = '';
            if (favs.length === 0) {
                list.innerHTML = '<span style="color:var(--sub-text);font-size:12px;font-style:italic;">No favorites added.</span>';
                return;
            }
            favs.forEach(code => {
                const chip = document.createElement('div');
                chip.className = 'quick-chip fav';
                chip.innerHTML = `${code} <span class="chip-del" onclick="removeFavorite('${code}')">✕</span>`;
                list.appendChild(chip);
            });
        }

        // ================================================================
        // 11. GPS LOCATE
        // ================================================================
        function locateUser() {
            const btn = document.querySelector('.search-box button[onclick="locateUser()"]')
                     || document.querySelector('.search-box button');
            btn.innerHTML = '⏳';

            if (!navigator.geolocation) {
                showToast('⚠️ Geolocation not supported on this device');
                btn.innerHTML = '📍';
                return;
            }

            navigator.geolocation.getCurrentPosition(async (pos) => {
                const { latitude: lat, longitude: lon } = pos.coords;
                try {
                    // Search up to 150nm radius
                    const data = await secureFetch(
                        `/api/weather?type=near&station=${lat},${lon}&distance=150`
                    );

                    if (!data || data.length === 0) {
                        showToast('⚠️ No aviation weather stations found within 150nm');
                        return;
                    }

                    const nearest = data[0];
                    const icao    = nearest.station.icao;
                    const nm      = Math.round(nearest.nautical_miles);
                    const name    = nearest.station.name || nearest.station.city || icao;

                    document.getElementById('icao').value = icao;
                    loadData();

                    // Friendly toast with airport info and distance
                    showToast(`📍 Nearest: ${icao} — ${name} · ${nm}nm away`);

                    // If there are more results, log them quietly for debugging
                    if (data.length > 1) {
                        console.log(
                            `[GPS Locate] Found ${data.length} stations within 150nm:`,
                            data.slice(0, 5).map(d =>
                                `${d.station.icao} (${Math.round(d.nautical_miles)}nm)`
                            ).join(', ')
                        );
                    }

                } catch(e) {
                    console.error('GPS locate error:', e);
                    showToast('❌ Error searching for nearby stations — check connection');
                } finally {
                    btn.innerHTML = '📍';
                }

            }, (err) => {
                const msg = err.code === 1
                    ? '🔒 Location permission denied — enable in browser settings'
                    : '❌ GPS unavailable or timed out';
                showToast(msg);
                btn.innerHTML = '📍';
            }, {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 60000   // accept a cached position up to 60s old
            });
        }

        // ================================================================
        // 11b. LOADING SKELETONS
        // ================================================================
        function showLoadingSkeletons() {
            // Reset freq container so renderInfo repopulates on next load
            const fc = document.getElementById('freqContainer');
            if (fc) fc.innerHTML = '';
            const ap = document.getElementById('atisPhones');
            if (ap) ap.innerHTML = '<div style="color:#555;font-size:12px;padding:8px;">Loading...</div>';
            // Mirror IDs for weather tab (suffix '2')
            const pairs = [
                ['rawMetar', 'rawMetar2'],
                ['skyLayersContainer', 'skyLayersContainer2'],
            ];
        
            // Raw METAR skeleton
            ['rawMetar', 'rawMetar2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `<div class="skeleton" style="height:80px;"></div>`;
            });
        
            // Sky section skeleton
            ['skyLayersContainer', 'skyLayersContainer2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `
                    <div class="skeleton-text" style="width:70%;"></div>
                    <div class="skeleton-text" style="width:85%;margin-top:8px;"></div>
                    <div class="skeleton-text" style="width:60%;margin-top:8px;"></div>`;
            });
        
            // Flight rule bars skeleton
            ['', '2'].forEach(sfx => {
                const lc = document.getElementById('labelCeilVal' + sfx);
                const lv = document.getElementById('labelVisVal'  + sfx);
                const gc = document.getElementById('gaugeCeil'    + sfx);
                const gv = document.getElementById('gaugeVis'     + sfx);
                const fm = document.getElementById('frMessage'    + sfx);
                if (lc) lc.innerText = '--';
                if (lv) lv.innerText = '--';
                if (gc) gc.style.width = '0%';
                if (gv) gv.style.width = '0%';
                if (fm) fm.innerText = 'Analyzing conditions...';
            });
        
            // Value cards skeleton
            ['mWind','mVis','mCeil','mAlt','mTempC'].forEach(base => {
                [base, base + '2'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.innerHTML = '<div class="skeleton" style="height:18px;width:70%;"></div>';
                });
            });
        
            // TAF skeleton
            ['rawTaf', 'rawTaf2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = 'Loading forecast...';
            });
            ['tafBar', 'tafBar2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `
                    <div class="skeleton" style="height:40px;flex:1;margin-right:4px;"></div>
                    <div class="skeleton" style="height:40px;flex:1;margin-right:4px;"></div>
                    <div class="skeleton" style="height:40px;flex:1;"></div>`;
            });
        
            // NOTAM skeleton
            ['notamList', 'notamList2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `
                    <div class="skeleton-card">
                        <div class="skeleton-text" style="width:90%;"></div>
                        <div class="skeleton-text" style="width:75%;"></div>
                    </div>`;
            });

            // SIGMET/AIRMET skeleton
            ['sigairmetList', 'sigairmetList2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = `<div class="skeleton-text" style="width:70%;"></div>`;
            });
        }
    
// ================================================================
        // 12. MAIN DATA LOADER
        // ================================================================
        async function loadData(force = false) {
            const icaoVal = document.getElementById('icao').value;
            if (!icaoVal) return;

            const generation = ++weatherLoadGeneration;
            const isCurrent = () => generation === weatherLoadGeneration;
            // Preserve last-known weather for offline display. Force bypasses the fresh cache.
            if (force) {
                Object.keys(localStorage).filter(k => k.startsWith('cache_notam_') || k.startsWith('cache_sigairmet_')).forEach(k => localStorage.removeItem(k));
            }
            // Reset the D-ATIS "already loaded for this airport" guard so
            // the new airport gets a fresh fetch, then kick off the fetch in
            // the background. We don't await it — METAR/TAF rendering should
            // never block on a flaky third-party source, and the D-ATIS pane
            // shows its own "Loading…" placeholder until the response arrives.
            if (typeof _atisLoadedFor !== 'undefined') {
                try { _atisLoadedFor = null; } catch(e) {}
            }
            if (typeof loadAtisFor === 'function') {
                const icaoStr = (icaoVal || '').toString().trim().toUpperCase();
                if (icaoStr) loadAtisFor(icaoStr);
            }

            // Reset meteogram interval so new airport gets a fresh timer
            if (window._meteoNowInterval) {
                clearInterval(window._meteoNowInterval);
                window._meteoNowInterval = null;
            }
            
            const icao = icaoVal.trim().toUpperCase();
            addToHistory(icao);
            localStorage.setItem('efb_last_icao', icao);
            document.getElementById('icao').blur();
            dismissWelcomeOverlay(); 
            document.getElementById('linkSkyVector').href = `https://skyvector.com/airport/${icao}`;
            updateHeaderCat('Loading', '');

            // Reset shared state so stale data from previous airport doesn't leak
            currentWind  = { dir: 0, spd: 0 };
            currentMetar = { temp: null, alt: null, altUnit: null };
            lastMetarObj = null;
            activeMetarStation = null;
            stationData = null;
            if (typeof checkMins === 'function') checkMins();
            
            // Show skeletons immediately for instant feedback
            showLoadingSkeletons();
            document.getElementById('nearList').innerHTML = '<span style="color:#555;font-size:12px;">Scanning…</span>';

            try {
                // ── PHASE 1: Station data (fastest, ~100ms) ──
                const loadedStation = await secureFetch(`/api/weather?type=station&station=${icao}`);
                if (!isCurrent()) return;
                stationData = loadedStation;

                // Guard: AVWX may return {error: "..."} on key exhaustion / 500
                if (!stationData || stationData.error) {
                    const errMsg = stationData?.error || 'No response';
                    console.error(`[AVWX] Station error for ${icao}: ${errMsg}`);
                    // Show error state in INFO tab
                    ['infoName','infoLoc','infoCodes','infoElev','infoCoords',
                     'calcPA','calcDA','calcISA','infoSun'].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.innerText = '--';
                    });
                    document.getElementById('freqContainer').innerHTML =
                        `<div style="grid-column:1/-1;color:var(--warn);font-size:12px;padding:8px;">
                            ⚠️ Station data unavailable (${errMsg}).
                            <a href="https://ourairports.com/airports/${icao}/frequencies.html"
                               target="_blank" style="color:var(--accent);margin-left:6px;text-decoration:none;">
                                OurAirports ↗
                            </a>
                        </div>`;
                    // Still try frequencies from local DB
                    const dbFreqs = (typeof lookupFrequencies === 'function') ? lookupFrequencies(icao) : null;
                    if (dbFreqs?.length) {
                        const fc = document.getElementById('freqContainer');
                        fc.innerHTML = '';
                        dbFreqs.forEach(f => {
                            const card = document.createElement('div'); card.className = 'freq-card';
                            const ftDiv = document.createElement('div'); ftDiv.className = 'freq-type'; ftDiv.textContent = f.t;
                            const ffDiv = document.createElement('div'); ffDiv.className = 'freq-val';  ffDiv.textContent = f.f;
                            card.appendChild(ftDiv); card.appendChild(ffDiv);
                            fc.appendChild(card);
                        });
                    }
                    // Null out stationData so downstream guards don't crash
                    stationData = null;
                } else {
                    if (stationData._meta?.key_used) console.log(`%c[AVWX] Station - Key #${stationData._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                    renderInfo(stationData);
                    updateAudioSection(icao);
                    // Populate frequencies directly — not via renderInfo to avoid timing issues
                    const fc = document.getElementById('freqContainer');
                    if (fc) renderInfoFrequencies(stationData, fc);
                }
                
                // ── PHASE 2: Start slow tasks in background (don't block) ──
                if (stationData?.latitude != null && stationData?.longitude != null) {
                    findNearbyStations(stationData.latitude, stationData.longitude);
                    fetchMeteogram(stationData.latitude, stationData.longitude);
                } else {
                    document.getElementById('nearList').innerHTML =
                        '<span style="color:#555;font-size:12px;">No station data — coordinates unavailable.</span>';
                }
                
                // ── PHASE 3: Weather data in parallel - render each as it completes ──
                const weatherPromises = Promise.allSettled([
                    secureFetch(`/api/weather?type=metar&station=${icao}`, force),
                    secureFetch(`/api/weather?type=taf&station=${icao}`, force),
                    fetchNotamsFAA(icao),
                    Number.isFinite(stationData?.latitude) && Number.isFinite(stationData?.longitude) && isUSAirspace(icao)
                        ? fetchSigairmet(stationData.latitude, stationData.longitude)
                        : Promise.resolve(null)
                ]);
                
                // Process results as they arrive
                await weatherPromises.then(([metarRes, tafRes, notamRes, sigairmetRes]) => {
                    if (!isCurrent()) return;
                    try {
                    // METAR
                    if (metarRes.status === 'fulfilled' && !metarRes.value.error) {
                        const m = metarRes.value;
                        if (!m.raw || !m.time?.dt || (m.station && String(m.station).toUpperCase() !== icao)) throw new Error('Invalid or mismatched METAR');
                        if (m._meta?.key_used) console.log(`%c[AVWX] METAR - Key #${m._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                        
                        lastMetarObj = m;
                        activeMetarStation = icao;
                        if (!m._efbOffline && !m._offline && !m._stale && Number.isFinite(Date.parse(m.time?.dt))) {
                            localStorage.setItem('efb_last_load_ts', Date.now());
                            localStorage.setItem('efb_last_success_icao', icao);
                        }
                        let dirVal = m.wind_direction?.value;
                        if (m.wind_direction?.repr === 'VRB' || (dirVal === null && m.wind_speed?.value > 0)) dirVal = 'VRB';
                        const windUnit = m.units?.wind_speed;
                        currentWind = {
                            dir:  dirVal ?? 'VRB',
                            spd:  windToKt(m.wind_speed?.value, windUnit) || 0,
                            gust: windToKt(m.wind_gust?.value,  windUnit) || 0
                        };
                        let altVal = m.altimeter?.value ?? null;
                        let altUnit = altVal == null ? null : altVal < 200 ? 'inHg' : 'hPa';
                        currentMetar = { temp: m.temperature?.value ?? null, alt: altVal, altUnit };

                        // Re-render Info tab PA/DA/ISA with real QNH + OAT
                        if (stationData) renderInfo(stationData);

                        renderMetar(m);
                        renderSkyVisuals(m);
                        renderFlightRuleBar(m);
                        setupRunwaySelect();
                        // Redraw wind rose with a small delay to ensure canvas is visible
                        // (iOS Safari discards draws on display:none canvases)
                        setTimeout(() => {
                            if (isCurrent() && document.getElementById('rwySelect').value) {
                                drawWindRose('windRose');
                                drawWindRoseOnCanvas('windRose2');
                            }
                        }, 80);
                        
                        // Store for trend analysis
                        storeMetarForTrend(icao, m);
                        // ── Sync dashboard card if this airport is tracked ──
                        if (multiAirports.includes(icao)) {
                            fetchMultiAirportData(icao);
                        }
                        
                        const liveBtn = document.getElementById('btnFetchLive');
                        if (icao === 'KMHR') liveBtn.classList.remove('hidden'); 
                        else liveBtn.classList.add('hidden');
                    } else {
                        updateHeaderCat('N/A', 'cat-ifr');
                        if (metarRes.reason?.status === 429) {
                            document.getElementById('rawMetar').textContent = metarRes.reason.message + '. Obtain current official weather.';
                        } else document.getElementById('rawMetar').innerHTML = `
                            <div style="text-align:center;padding:24px 16px;">
                                <div style="font-size:28px;margin-bottom:10px;">🛰</div>
                                <div style="color:var(--warn);font-weight:800;font-size:14px;margin-bottom:6px;">Weather Service Unavailable</div>
                                <div style="color:#888;font-size:11px;line-height:1.7;">Our data provider is temporarily unreachable.<br>Station data will be restored once the provider is back online.</div>
                                <button onclick="loadData(true)" style="margin-top:14px;background:var(--accent);border:none;color:#fff;padding:8px 16px;border-radius:8px;font-weight:700;cursor:pointer;font-size:12px;">↺ Retry</button>
                            </div>`;
                    }
                    
                    // TAF
                    if (tafRes.status === 'fulfilled') {
                        const tafData = tafRes.value;
                        if (tafData._meta?.key_used) console.log(`%c[AVWX] TAF - Key #${tafData._meta.key_used}`, 'color:#0a84ff;font-weight:bold;');
                        renderTaf(tafData);
                    } else {
                        document.getElementById('rawTaf').innerText = tafRes.reason?.status === 429 ? tafRes.reason.message + '. TAF unavailable.' : 'TAF unavailable.';
                    }
                    
                    // NOTAMs
                    if (notamRes.status === 'fulfilled') {
                        renderNotams(notamRes.value);
                    } else {
                        const message = '<div style="color:var(--warn);padding:8px;">NOTAM data unavailable — consult the national AIS or <a href="https://notams.aim.faa.gov/notamSearch/" target="_blank" rel="noopener">FAA NOTAM Search ↗</a>.</div>';
                        for (const id of ['notamList','notamList2']) { const el = document.getElementById(id); if (el) el.innerHTML = message; }
                    }

                    // SIGMET / AIRMET
                    const usAirspace = isUSAirspace(icao);
                    // A rejected fetch must NOT be treated as "no active SIGMETs" —
                    // that silently implies clear skies. Surface a real error state.
                    const sigFailed = sigairmetRes?.status !== 'fulfilled' || !Array.isArray(sigairmetRes.value);
                    const sigData   = sigairmetRes?.status === 'fulfilled' ? sigairmetRes.value : null;
                    ['sigairmetList', 'sigairmetList2'].forEach(id => {
                        const el = document.getElementById(id);
                        if (!el) return;
                        const section = el.closest('.sigairmet-section') || el.parentElement;
                        if (!usAirspace) {
                            const authority = getSigairmetAuthority(icao);
                            el.innerHTML = `<div style="color:#555;font-size:11px;padding:4px 0;line-height:1.6;">
                                SIGMET/AIRMET via AWC covers US airspace only.<br>
                                For this airport, check <a href="${authority.url}" target="_blank"
                                    style="color:var(--accent);text-decoration:none;font-weight:700;">${authority.name} ↗</a>.
                            </div>`;
                        } else if (sigFailed) {
                            renderSigairmetError(id);
                        } else {
                            renderSigairmet(sigData, id);
                        }
                    });

                    if (typeof checkMins === 'function') checkMins();
                    showSourceFooters();   
                    updateUSAirportLinks(icao);
                    mirrorToWeatherTab();
                    } catch(renderErr) {
                        console.error('[loadData] Render error:', renderErr);
                        showToast('⚠️ Data loaded but render failed — check console');
                    }
                });;

            } catch(e) {
                if (!isCurrent()) return;
                console.error('[loadData] Error:', e);
                updateHeaderCat('N/A', 'cat-ifr');
                const ic = document.getElementById('icao').value.toUpperCase();
                if (e.status === 429) {
                    document.getElementById('rawMetar').textContent = e.message + '. Obtain current official weather.';
                    document.getElementById('rawTaf').textContent = e.message + '. TAF unavailable.';
                    for (const id of ['notamList','notamList2','sigairmetList','sigairmetList2']) {
                        const el = document.getElementById(id); if (el) el.textContent = 'Not checked. Obtain an official briefing.';
                    }
                    if (typeof checkMins === 'function') checkMins();
                    showToast(e.message);
                    return;
                }
                const msg = e?.message?.toLowerCase() || '';
                const isOffline    = !navigator.onLine || msg.includes('fetch') || msg.includes('network');
                const isApiDown    = !isOffline && (msg.includes('500') || msg.includes('504') || msg.includes('timed out') || msg.includes('exhausted') || msg.includes('failed to fetch weather') || msg.includes('unavailable'));

                document.getElementById('rawMetar').innerHTML = isOffline ? `
                    <div style="text-align:center;padding:24px 16px;">
                        <div style="font-size:32px;margin-bottom:12px;">📡</div>
                        <div style="color:var(--danger);font-weight:800;margin-bottom:8px;">NO NETWORK</div>
                        <div style="color:#aaa;font-size:12px;line-height:1.7;margin-bottom:16px;">
                            Weather data requires an internet connection.<br>
                            Open the <b style="color:#fff;">Aviation Tools</b> tab — all calculators work offline.
                        </div>
                    </div>` : isApiDown ? `
                    <div style="text-align:center;padding:24px 16px;">
                        <div style="font-size:32px;margin-bottom:12px;">🛰</div>
                        <div style="color:var(--warn);font-weight:800;font-size:15px;margin-bottom:8px;">Weather Service Unavailable</div>
                        <div style="color:#aaa;font-size:12px;line-height:1.8;margin-bottom:16px;">
                            Our weather data provider is temporarily unreachable.<br>
                            We're aware of the issue — <b style="color:#fff;">station data will be restored</b> once the provider is back online.
                        </div>
                        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
                            <button onclick="loadData(true)" style="background:var(--accent);border:none;color:#fff;padding:9px 18px;border-radius:8px;font-weight:700;cursor:pointer;font-size:13px;">↺ Retry</button>
                            <a href="https://metar-taf.com/${ic}" target="_blank" class="atc-btn"
                               style="justify-content:center;background:#333;border:1px solid #555;color:#fff;text-decoration:none;padding:9px 18px;border-radius:8px;font-weight:700;font-size:13px;">
                                View on Metar-Taf.com ↗
                            </a>
                        </div>
                    </div>` : `
                    <div style="text-align:center;padding:20px 10px;">
                        <div style="color:var(--danger);font-weight:800;margin-bottom:15px;">STATION DATA UNAVAILABLE</div>
                        <a href="https://metar-taf.com/${ic}" target="_blank" class="atc-btn"
                           style="justify-content:center;background:var(--accent);border:none;color:#fff;">
                            <span>View on Metar-Taf.com ↗</span>
                        </a>
                    </div>`;

                if (isOffline && window.__efbOffline) window.__efbOffline.showBanner(null);
            }
        }

        // ================================================================
        // 13. NOTAMs
        // ================================================================
        function renderNotams(rawData) {
            const container = document.getElementById('notamList');
            const icao = document.getElementById('icao')?.value.trim().toUpperCase() || '';

            if (!Array.isArray(rawData)) { container.textContent = 'NOTAM data unavailable — verify with the official source.'; const c2 = document.getElementById('notamList2'); if (c2) c2.textContent = container.textContent; return; }
            if (rawData.length === 0) {
                // For non-US airports: AWC doesn't carry international NOTAMs — show authority link
                if (icao && !isUSAirspace(icao)) {
                    const auth = getSigairmetAuthority(icao);
                    container.innerHTML = `<div style="color:#555;font-size:11px;padding:6px 0;line-height:1.7;">
                        International NOTAM data is not available in this app.<br>
                        For this airport, check <a href="${auth.url}" target="_blank"
                            style="color:var(--accent);text-decoration:none;font-weight:700;">${auth.name} ↗</a><br>
                        <span style="font-size:10px;color:#444;">Or use the 🔍 FAA NOTAM Search button above to search manually.</span>
                    </div>`;
                } else {
                    container.innerHTML = '<div style="color:#555;font-style:italic;padding:8px 0;">No NOTAMs returned by the airport query. Check official briefing for full coverage.</div>';
                }
                const c2 = document.getElementById('notamList2');
                if (c2) c2.innerHTML = container.innerHTML;
                return;
            }

            // /api/notam proxy normalises all sources to { traditional, notamNumber, startDate, endDate, icaoLocation }
            // Legacy AVWX direct calls used { raw, start_time }  — keep fallback for cached data
            const notams = rawData.map(n => ({
                raw:      n.traditional || n.text || n.raw || '',
                number:   n.notamNumber || '',
                start:    n.startDate   || n.start_time?.dt || '',
                end:      n.endDate     || '',
                location: n.icaoLocation || ''
            })).filter(n => n.raw.length > 0);

            // Classify
            const critical = [], warning = [], info = [];
            notams.forEach(n => {
                const raw = n.raw.toUpperCase();
                if (/(CLSD|CLOSED|U\/S|UNSERVICEABLE|FAIL|OTS|OUT OF SERVICE)/.test(raw))
                    critical.push(n);
                else if (/(OBST|OBSTACLE|WORK|WIP|TRIGGER|SNOW|ICE|DANGER|HAZARD|RESTRICTED|CRANE|LASER)/.test(raw))
                    warning.push(n);
                else
                    info.push(n);
            });

            const formatDate = (iso) => {
                if (!iso) return '';
                try {
                    const d = new Date(iso);
                    return `${d.getUTCDate().toString().padStart(2,'0')}/${(d.getUTCMonth()+1).toString().padStart(2,'0')} ${d.getUTCHours().toString().padStart(2,'0')}:${d.getUTCMinutes().toString().padStart(2,'0')}Z`;
                } catch(e) { return iso; }
            };

            const renderGroup = (list, title, color) => {
                if (list.length === 0) return '';
                return `
                    <div style="color:${color};font-weight:800;margin:14px 0 4px 0;font-size:11px;text-transform:uppercase;">
                        ${title} (${list.length})
                    </div>
                    ${list.map(n => `
                        <div style="margin-bottom:8px;border-left:3px solid ${color};background:rgba(255,255,255,0.03);border-radius:4px;padding:7px 8px;">
                            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                                <span style="color:${color};font-size:10px;font-weight:800;">${n.number || ''}</span>
                                <span style="color:#555;font-size:9px;">${formatDate(n.start)}${n.end ? ' → ' + formatDate(n.end) : ''}</span>
                            </div>
                            <div style="font-size:11px;font-family:'SF Mono',monospace;line-height:1.5;color:#ccc;white-space:pre-wrap;word-break:break-word;">
                                ${formatNotamText(n.raw)}
                            </div>
                        </div>`).join('')}`;
            };

            const html = renderGroup(critical, '⛔ CRITICAL', '#ff453a')
                       + renderGroup(warning,  '⚠️ CAUTION',  '#ff9f0a')
                       + renderGroup(info,     'ℹ️ INFO',      '#8e8e93');

            container.innerHTML = html ||
                '<div style="color:#555;font-style:italic;padding:8px;">No active NOTAMs.</div>';
            const c2 = document.getElementById('notamList2');
            if (c2) c2.innerHTML = container.innerHTML;
        }

        // ================================================================
        // 13b. FAA NOTAM FETCH (via /api/notam proxy)
        // ================================================================
        async function fetchNotamsFAA(icao) {
            // /api/notam proxy — routes US airports (K/P) to notams.aim.faa.gov
            // (official FAA AIM database) and falls back to aviationweather.gov
            // for international airports. No API key required.
            const cacheKey = `cache_notam_v2_${icao}`;

            // Check cache first (5 min)
            const cached = localStorage.getItem(cacheKey);
            if (cached) {
                try {
                    const c = JSON.parse(cached);
                    if (Date.now() - c.ts < 300000) return c.data;
                } catch(e) {}
            }

            const url  = `/api/notam?station=${icao}`;
            const res  = await fetch(url);
            if (!res.ok) throw new Error(`NOTAM proxy ${res.status}`);
            const data = await res.json();

            if (!Array.isArray(data) || data._offline || data._stale) throw new Error('NOTAM response unavailable or invalid');
            const notams = data;
            localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: notams }));
            return notams;
        }
    
        // ================================================================
        // 13c. SIGMET / AIRMET FETCH & RENDER (aviationweather.gov — free, no key)
        // ================================================================
        /**
         * Returns true for US domestic airspace ICAO prefixes:
         * K = contiguous US, P = Pacific (PHXX Hawaii, PAXX Alaska, PGXX Guam), C = Canada border airports
         */
        function isUSAirspace(icao) {
            if (!icao) return false;
            const prefix = icao.charAt(0).toUpperCase();
            return prefix === 'K' || prefix === 'P';
        }

        /**
         * Returns the relevant national SIGMET/AIRMET authority for a given ICAO.
         * Used to surface the right link for non-US airports.
         */
        function getSigairmetAuthority(icao) {
            if (!icao) return { name: 'your national MET authority', url: 'https://www.icao.int/safety/meteorology/Pages/default.aspx' };
            const prefix = icao.substring(0, 2).toUpperCase();
            const first  = icao.charAt(0).toUpperCase();
            const map = {
                // Taiwan
                RC: { name: 'ANWS Taiwan (www.anws.gov.tw)', url: 'https://www.anws.gov.tw/English/' },
                // Japan
                RJ: { name: 'JMA Japan (www.jma.go.jp)', url: 'https://www.jma.go.jp/bosai/map.html#5/34/137/&elem=sigmet' },
                RO: { name: 'JMA Japan (www.jma.go.jp)', url: 'https://www.jma.go.jp/bosai/map.html#5/34/137/&elem=sigmet' },
                // South Korea
                RK: { name: 'KMA Korea (global.amo.go.kr)', url: 'https://global.amo.go.kr/awo/sigmet' },
                // Hong Kong
                VH: { name: 'HKO (weather.gov.hk)', url: 'https://www.weather.gov.hk/en/aviat/aviation-info.htm' },
                // China
                ZB: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZG: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZS: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZU: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZW: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                ZY: { name: 'CAAC China (www.caac.gov.cn)', url: 'http://www.caac.gov.cn' },
                // UK
                EG: { name: 'UK Met Office (www.metoffice.gov.uk)', url: 'https://www.metoffice.gov.uk/aviation/sigmet' },
                // Germany / Europe
                ED: { name: 'DWD Germany (www.dwd.de)', url: 'https://www.dwd.de/EN/specialusers/aviation/aviation_node.html' },
                // Australia
                YS: { name: 'BoM Australia (www.bom.gov.au)', url: 'https://www.bom.gov.au/aviation/' },
                YM: { name: 'BoM Australia (www.bom.gov.au)', url: 'https://www.bom.gov.au/aviation/' },
                // Canada
                CY: { name: 'Nav Canada (flightplanning.navcanada.ca)', url: 'https://flightplanning.navcanada.ca' },
                CZ: { name: 'Nav Canada (flightplanning.navcanada.ca)', url: 'https://flightplanning.navcanada.ca' },
            };
            // Try 2-letter prefix first, then fall back to ICAO region (first letter)
            const regionFallback = {
                E: { name: 'EUROCONTROL (www.eurocontrol.int)', url: 'https://www.eurocontrol.int/service/in-flight-weather' },
                L: { name: 'EUROCONTROL (www.eurocontrol.int)', url: 'https://www.eurocontrol.int/service/in-flight-weather' },
                V: { name: 'ICAO Asia-Pacific MET (www.icao.int)', url: 'https://www.icao.int/APAC/Pages/default.aspx' },
                R: { name: 'ICAO Asia-Pacific MET (www.icao.int)', url: 'https://www.icao.int/APAC/Pages/default.aspx' },
                F: { name: 'ICAO AFI MET (www.icao.int)', url: 'https://www.icao.int/WACAF/Pages/default.aspx' },
                H: { name: 'ICAO AFI MET (www.icao.int)', url: 'https://www.icao.int/WACAF/Pages/default.aspx' },
                S: { name: 'ICAO SAM MET (www.icao.int)', url: 'https://www.icao.int/SAM/Pages/default.aspx' },
                T: { name: 'ICAO CAR/SAM MET (www.icao.int)', url: 'https://www.icao.int/NACC/Pages/default.aspx' },
            };
            return map[prefix] || regionFallback[first] || { name: 'your national MET authority', url: 'https://www.icao.int/safety/meteorology/Pages/default.aspx' };
        }

        async function fetchSigairmet(lat, lon) {
            // Build a bounding box ~4° around the airport (roughly 240nm)
            const bbox = [
                (lon - 4).toFixed(2),
                (lat - 4).toFixed(2),
                (lon + 4).toFixed(2),
                (lat + 4).toFixed(2)
            ].join(',');
            // Go through our serverless proxy (no CORS surface, real HTTP status
            // on failure) instead of hitting aviationweather.gov from the browser.
            const url      = `/api/sigmet?bbox=${bbox}`;
            const cacheKey = `cache_sigairmet_v2_${lat.toFixed(1)}_${lon.toFixed(1)}`;

            const cached = localStorage.getItem(cacheKey);
            if (cached) {
                const c = JSON.parse(cached);
                if (Date.now() - c.ts < 600000) return c.data; // 10 min cache
            }

            const res = await fetch(url);
            if (!res.ok) throw new Error(`SIGMET proxy ${res.status}`);
            const data = await res.json();
            if (!Array.isArray(data)) throw new Error('Invalid advisory response');
            localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
            return data;
        }

        function renderSigairmet(items, containerId) {
            const container = document.getElementById(containerId);
            if (!container) return;

            // Update "checked at" timestamp on both tabs
            const nowStr = new Date().toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }) + 'Z';
            ['sigairmetCheckedAt', 'sigairmetCheckedAt2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = `checked ${nowStr} · ~240nm`;
            });

            if (!Array.isArray(items)) { renderSigairmetError(containerId); return; }
            if (items.length === 0) {
                container.innerHTML = `<div style="color:#555;font-style:italic;padding:6px 0;font-size:11px;">
                    ✅ No SIGMETs or G-AIRMETs/AIRMETs returned for the requested area.<br>
                    <span style="font-size:10px;color:#444;">Check official AWC graphics and forecast valid times; this is not a complete briefing.</span>
                </div>`;
                return;
            }

            // Categorise
            const sigmets  = items.filter(i => (i.airSigmetType || '').toUpperCase() === 'SIGMET');
            const sierras  = items.filter(i => (i.airSigmetType || '').toUpperCase() === 'AIRMET' && /SIERRA|MTN|IFR|MOUNTAIN/.test((i.hazard || i.rawAirSigmet || '').toUpperCase()));
            const tangos   = items.filter(i => (i.airSigmetType || '').toUpperCase() === 'AIRMET' && /TANGO|TURB|TURBULENCE/.test((i.hazard || i.rawAirSigmet || '').toUpperCase()));
            const zulus    = items.filter(i => (i.airSigmetType || '').toUpperCase() === 'AIRMET' && /ZULU|ICE|ICING|FREEZ/.test((i.hazard || i.rawAirSigmet || '').toUpperCase()));
            const other    = items.filter(i => !sigmets.includes(i) && !sierras.includes(i) && !tangos.includes(i) && !zulus.includes(i));

            const fmtTime = iso => {
                if (!iso) return '';
                try {
                    const d = new Date(iso);
                    return `${d.getUTCDate().toString().padStart(2,'0')}/${(d.getUTCMonth()+1).toString().padStart(2,'0')} ${d.getUTCHours().toString().padStart(2,'0')}:${d.getUTCMinutes().toString().padStart(2,'0')}Z`;
                } catch(e) { return iso; }
            };

            const renderGroup = (list, label, color, bg) => {
                if (!list.length) return '';
                return `
                    <div style="color:${color};font-weight:800;font-size:11px;text-transform:uppercase;margin:12px 0 5px;">${label} (${list.length})</div>
                    ${list.map(item => {
                        const raw   = item.rawAirSigmet || item.rawMessage || '';
                        const from  = fmtTime(item.validTimeFrom);
                        const to    = fmtTime(item.validTimeTo);
                        const alt   = item.altitudeLow1 != null
                            ? `${item.altitudeLow1}–${item.altitudeHi1 ?? '?'} ft`
                            : '';
                        const hazard = item.hazard || item.phenomenon || '';
                        return `
                        <div style="margin-bottom:8px;border-left:3px solid ${color};background:${bg};border-radius:4px;padding:7px 10px;">
                            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:4px;">
                                <span style="color:${color};font-size:10px;font-weight:800;">${item.product || item.airSigmetType || ''}${hazard ? ' · ' + hazard : ''}</span>
                                <span style="color:#555;font-size:9px;white-space:nowrap;">${from}${to ? ' → ' + to : ''}</span>
                            </div>
                            ${alt ? `<div style="color:#888;font-size:10px;margin-bottom:4px;">✈ ${alt}</div>` : ''}
                            <div style="font-size:11px;font-family:'SF Mono',monospace;line-height:1.5;color:#ccc;white-space:pre-wrap;word-break:break-word;">${raw}</div>
                        </div>`;
                    }).join('')}`;
            };

            container.innerHTML =
                renderGroup(sigmets, '🔴 SIGMET',        '#ff453a', 'rgba(255,69,58,0.06)')  +
                renderGroup(sierras, '🟡 G-AIRMET / AIRMET · IFR/MTN', '#ff9f0a', 'rgba(255,159,10,0.06)') +
                renderGroup(tangos,  '🟢 G-AIRMET / AIRMET · TURB',  '#30d158', 'rgba(48,209,88,0.06)')  +
                renderGroup(zulus,   '🔵 G-AIRMET / AIRMET · ICE',   '#0a84ff', 'rgba(10,132,255,0.06)') +
                renderGroup(other,   'ℹ️ OTHER',          '#8e8e93', 'rgba(255,255,255,0.03)');
        }

        /** Distinct error state — so a failed fetch is never mistaken for "no SIGMETs". */
        function renderSigairmetError(containerId) {
            const container = document.getElementById(containerId);
            if (!container) return;
            ['sigairmetCheckedAt', 'sigairmetCheckedAt2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = 'unavailable';
            });
            container.innerHTML = `<div style="color:var(--warn);font-size:11px;padding:6px 0;line-height:1.6;">
                ⚠️ Couldn't load SIGMET/AIRMET right now.<br>
                <span style="color:#666;">Source may be temporarily unreachable — tap ↻ to retry.</span>
            </div>`;
        }


        /** Force re-fetch SIGMET/AIRMET — busts 10-min cache */
        async function refreshSigairmet() {
            if (!stationData?.latitude || !stationData?.longitude) {
                showToast('Load an airport first');
                return;
            }
            const icao = document.getElementById('icao').value.toUpperCase();
            if (!isUSAirspace(icao)) return; // non-US: link-only, nothing to refresh

            // Bust cache
            const cacheKey = `cache_sigairmet_v2_${stationData.latitude.toFixed(1)}_${stationData.longitude.toFixed(1)}`;
            localStorage.removeItem(cacheKey);

            ['sigairmetList', 'sigairmetList2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = '<div style="color:#555;font-style:italic;padding:8px 0;">Refreshing...</div>';
            });
            ['sigairmetCheckedAt', 'sigairmetCheckedAt2'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.innerText = 'checking...';
            });

            try {
                const generation = weatherLoadGeneration;
                const data = await fetchSigairmet(stationData.latitude, stationData.longitude);
                if (generation !== weatherLoadGeneration) return;
                renderSigairmet(data, 'sigairmetList');
                renderSigairmet(data, 'sigairmetList2');
            } catch(e) {
                renderSigairmetError('sigairmetList');
                renderSigairmetError('sigairmetList2');
            }
        }


        function updateAudioSection(icao) {
            const container   = document.getElementById('audioPlayerTarget');
            const label       = document.getElementById('audioLabel');
            const liveAtcBtn = document.getElementById('btnLiveAtc');
            if (liveAtcBtn) {
                liveAtcBtn.onclick = () => showLiveAtcChoice(icao);
                liveAtcBtn.querySelector('span').innerText = `📡 LiveATC (${icao})`;
            }

            // Update Metar-Taf link with current airport
            const metarTafBtn = document.getElementById('btnMetarTaf');
            if (metarTafBtn) {
                metarTafBtn.onclick = () => openExternal(`https://metar-taf.com/${icao}`);
                metarTafBtn.querySelector('span').innerText = `☁️ Metar-Taf.com (${icao})`;
            }

            // Stream configs: [ICAO, labelText, streams[]]
            const streamConfigs = {
                RCTP: { label: "RCTP LIVE STREAMS (TWATC)", streams: [
                    { type: "ATIS",              src: "https://stream.twatc.net/RCTP_ATIS",     color: "var(--accent)" },
                    { type: "RCTP Airport",      src: "https://stream.twatc.net/RCTP_Scan2",    color: "var(--success)" },
                    { type: "Area Control/Approach", src: "https://stream.twatc.net/RCAA_Scan",     color: "var(--success)" },
                    { type: "Radar Control",     src: "https://stream.twatc.net/RCTP_App_Scan", color: "var(--ifr)" },
                    { type: "Strait",            src: "https://stream.twatc.net/RCAA",          color: "var(--mvfr)" }
                ]},
                RCSS: { label: "RCSS LIVE STREAMS", streams: [
                    { type: "ATIS",              src: "https://stream.twatc.net/RCSS_ATIS",     color: "var(--accent)" },
                    { type: "Approach/Ground/Tower/Clearance", src: "https://stream.twatc.net/RCSS_Scan", color: "var(--success)" },
                    { type: "RCSS Airport",      src: "https://stream.twatc.net/RCSS_Scan2",    color: "var(--success)" }
                ]},
                RCKH: { label: "RCKH LIVE STREAMS", streams: [
                    { type: "ATIS",        src: "https://stream.twatc.net/RCKH_ATIS",  color: "var(--accent)" },
                    { type: "ATC SCANNER", src: "https://stream.twatc.net/RCKH_Scan2", color: "var(--success)" }
                ]},
                RCMQ: { label: "RCMQ LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCMQ_ATIS", color: "var(--accent)" }
                ]},
                RCBS: { label: "RCBS LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCBS_ATIS", color: "var(--accent)" }
                ]},
                RCFN: { label: "RCFN LIVE STREAMS", streams: [
                    { type: "ATIS", src: "https://stream.twatc.net/RCFN_ATIS", color: "var(--accent)" }
                ]}
                
            };

            const cfg = streamConfigs[icao];
            if (cfg) {
                label.innerText = cfg.label;
                container.innerHTML = cfg.streams.map(s => `
                    <div style="margin-bottom:12px;">
                        <div class="m-label" style="color:${s.color};">${s.type}</div>
                        <audio controls
                               style="width:100%;height:32px;border-radius:16px;">
                            <source src="${s.src}" type="audio/mpeg">
                        </audio>
                        <div style="display:none;font-size:11px;color:var(--warn);
                                    padding:8px 10px;background:rgba(255,159,10,0.08);
                                    border-radius:8px;border:1px solid rgba(255,159,10,0.25);
                                    align-items:center;justify-content:space-between;gap:8px;">
                            <span>⚠️ Feed currently offline</span>
                            <span style="color:var(--accent);cursor:pointer;font-weight:700;
                                         white-space:nowrap;"
                                  onclick="openExternal('https://www.liveatc.net/search/?icao=${icao}')">
                                Try LiveATC ↗
                            </span>
                        </div>
                    </div>`).join('') +
                    `<div style="font-size:10px;color:#555;margin-top:8px;text-align:right;">Source: TWATC.net & LiveATC</div>`;

                // The native onerror only fires on hard HTTP failures. Icecast
                // streams that accept the TCP connection but never send audio
                // frames (offline feed) stall silently forever. Detect that by
                // timing out on 'waiting'/'stalled' before the first 'playing'.
                container.querySelectorAll('audio').forEach(audio => {
                    const fallback = audio.nextElementSibling;
                    let stallTimer = null;
                    let hasPlayed  = false;

                    const showOffline = () => {
                        clearTimeout(stallTimer); stallTimer = null;
                        audio.pause();
                        audio.style.display = 'none';
                        if (fallback) fallback.style.display = 'flex';
                    };

                    const onWaiting = () => {
                        if (hasPlayed) return;
                        if (!stallTimer) stallTimer = setTimeout(showOffline, 15000);
                    };

                    const onPlaying = () => {
                        hasPlayed = true;
                        clearTimeout(stallTimer); stallTimer = null;
                    };

                    audio.addEventListener('error',   showOffline);
                    audio.addEventListener('waiting', onWaiting);
                    audio.addEventListener('stalled', onWaiting);
                    audio.addEventListener('playing', onPlaying);
                    audio.addEventListener('canplay', onPlaying);
                });
            } else {
                label.innerText = "AUDIO STREAMS";
                container.innerHTML = `<div style="color:var(--sub-text);font-size:13px;text-align:center;padding:10px 0;">No direct in-app stream available for ${icao}.<br><span style="font-size:11px;color:#555;">Use the LiveATC button below.</span></div>`;
            }
        }

        // ================================================================
        // LIVEATC CHOICE HANDLER
        // ================================================================
        let _liveAtcCurrentIcao = '';
        
        function showLiveAtcChoice(icao) {
            _liveAtcCurrentIcao = icao || '';
            const modal  = document.getElementById('liveAtcChoiceModal');
            const label  = document.getElementById('liveAtcChoiceIcao');
            if (label) label.innerText = icao ? `Airport: ${icao}` : '';
            modal.style.display = 'flex';
        }
        
        function closeLiveAtcChoice() {
            document.getElementById('liveAtcChoiceModal').style.display = 'none';
        }
        
        function openLiveAtcApp() {
            closeLiveAtcChoice();
            // App Store shows "Open" if installed, "Get" if not — no custom scheme needed
            window.location.href = 'https://apps.apple.com/app/id317809458';
        }
        
        function openLiveAtcBrowser() {
            closeLiveAtcChoice();
            openExternal(`https://www.liveatc.net/search/?icao=${_liveAtcCurrentIcao}`);
        }

    
        // ================================================================
        // 15. METEOGRAM
        // ================================================================
        async function fetchMeteogram(lat, lon, generation = weatherLoadGeneration) {
            const loader = document.getElementById('meteoLoading');
            loader.style.display = 'block'; loader.innerText = 'Loading...';
            meteoDataCache = null;
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,dewpoint_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,temperature_925hPa,windspeed_925hPa,winddirection_925hPa,temperature_850hPa,windspeed_850hPa,winddirection_850hPa,temperature_700hPa,windspeed_700hPa,winddirection_700hPa,temperature_500hPa,windspeed_500hPa,winddirection_500hPa,relative_humidity_2m,cloud_cover,cape,precipitation,visibility,windspeed_250hPa,winddirection_250hPa,temperature_250hPa&wind_speed_unit=kn&forecast_days=1&timezone=auto`;
                const res  = await fetch(url);
                const data = await res.json();
                if (generation !== weatherLoadGeneration) return;
                stationOffsetSec = data.utc_offset_seconds || 0;
                updateSunDisplay();
                if (data.hourly) {
                    meteoDataCache = data.hourly;
                    loader.style.display = 'none';
                    const loader2 = document.getElementById('meteoLoading2');
                    if (loader2) loader2.style.display = 'none';
                    setTimeout(() => {
                        drawMeteogram(meteoDataCache);
                        drawMeteogram2(meteoDataCache);
                    }, 50);
                    const windNote  = (t, s) => { if (t <= 0 && t > -20) return '❄ Icing possible'; if (t <= -20) return '🧊 Ice crystals'; if (s >= 50) return '⚠ Strong winds'; if (s >= 30) return 'Mod winds'; return 'Normal'; };
                    const noteColor = (t, s) => { if (t <= 0 && t > -20) return 'var(--warn)'; if (s >= 50) return 'var(--danger)'; if (s >= 30) return 'var(--mvfr)'; return 'var(--sub-text)'; };

                    // Open-Meteo timezone=auto returns local-time strings; compare against local airport time.
                    const now = new Date();
                    const nowLocalFrac = (((now.getTime() / 1000) + stationOffsetSec) % 86400 + 86400) % 86400 / 3600;
                    let idx = 0;
                    if (data.hourly.time) {
                        let smallest = 999;
                        data.hourly.time.slice(0, 24).forEach((t, i) => {
                            const parts = t.split('T')[1].split(':');
                            const tFrac = parseInt(parts[0], 10) + parseInt(parts[1] || '0', 10) / 60;
                            const diff = Math.abs(tFrac - nowLocalFrac);
                            if (diff < smallest) { smallest = diff; idx = i; }
                        });
                    }

                    const isaAt    = ft  => 15 - (2 * ft / 1000);
                    const isaDev   = (temp, ft) => temp != null ? +(temp - isaAt(ft)).toFixed(1) : null;
                    const isaColor = dev => dev == null ? '#555' : dev > 5 ? 'var(--warn)' : dev < -5 ? '#0a84ff' : '#32d74b';

                    const arrowSvgSm = (dir, spd) => {
                        if (dir == null) return '';
                        const col = spd >= 50 ? '#ff453a' : spd >= 30 ? '#ff9f0a' : '#0a84ff';
                        return `<svg width="12" height="12" viewBox="0 0 14 14" style="display:inline-block;vertical-align:middle;margin-right:2px;flex-shrink:0"><g transform="translate(7,7) rotate(${dir})"><line x1="0" y1="5" x2="0" y2="-5" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/><polygon points="0,-6.5 -2,-3 2,-3" fill="${col}"/></g></svg>`;
                    };

                    const renderAloftRow = (level, dir, spd, temp, ft) => {
                        const isa  = isaDev(temp, ft);
                        const isaS = isa != null ? `ISA${isa >= 0 ? '+' : ''}${isa}°` : '--';
                        ['', '2'].forEach(sfx => {
                            const wEl = document.getElementById(`wind${level}${sfx}`);
                            const tEl = document.getElementById(`temp${level}${sfx}`);
                            const nEl = document.getElementById(`note${level}${sfx}`);
                            const iEl = document.getElementById(`isa${level}${sfx}`);
                            if (wEl) wEl.innerHTML = arrowSvgSm(dir, spd) + (dir != null ? `${String(Math.round(dir)).padStart(3,'0')}°/${Math.round(spd)}kt` : '--');
                            if (tEl) { tEl.textContent = temp != null ? `${Math.round(temp)}°C` : '--'; tEl.style.color = (temp != null && temp <= 0) ? 'var(--warn)' : '#ccc'; }
                            if (nEl) { nEl.textContent = windNote(temp, spd);  nEl.style.color = noteColor(temp, spd); }
                            if (iEl) { iEl.textContent = isaS; iEl.style.color = isaColor(isa); }
                        });
                    };

                    omDetailsIdx = idx;
                    const h = data.hourly;
                    renderAloftRow('3k',  h.winddirection_925hPa[idx], h.windspeed_925hPa[idx], h.temperature_925hPa[idx], 2500);
                    renderAloftRow('5k',  h.winddirection_850hPa[idx], h.windspeed_850hPa[idx], h.temperature_850hPa[idx], 5000);
                    renderAloftRow('10k', h.winddirection_700hPa[idx], h.windspeed_700hPa[idx], h.temperature_700hPa[idx], 10000);
                    if (h.winddirection_500hPa) renderAloftRow('18k', h.winddirection_500hPa[idx], h.windspeed_500hPa[idx], h.temperature_500hPa[idx], 18000);
                }
            } catch(e) { console.error("Meteo Error:", e); loader.style.display = 'block'; loader.innerText = "⚠️ Model Data Unavailable"; }
        }

        function showOMDetails() {
            const modal   = document.getElementById('omDetailsModal');
            const content = document.getElementById('omDetailsContent');
            if (!modal || !meteoDataCache) return;
            const d   = meteoDataCache;
            const idx = omDetailsIdx;

            const rh      = d.relative_humidity_2m?.[idx] ?? null;
            const cc      = d.cloud_cover?.[idx] ?? null;
            const cape    = d.cape?.[idx] ?? null;
            const prec    = d.precipitation?.[idx] ?? null;
            const vis     = d.visibility?.[idx] ?? null;
            const w250spd = d.windspeed_250hPa?.[idx] ?? null;
            const w250dir = d.winddirection_250hPa?.[idx] ?? null;
            const t250    = d.temperature_250hPa?.[idx] ?? null;

            const fmt = v => v != null ? v : '—';
            const visSm  = vis  != null ? (vis  / 1609.34).toFixed(1) + ' SM' : '—';
            const capeStr = cape != null ? Math.round(cape) : '—';
            const capeColor = cape == null ? 'inherit' : cape > 1000 ? 'var(--danger)' : cape > 500 ? 'var(--warn)' : 'var(--success,#32d74b)';
            const w250str = (w250dir != null && w250spd != null)
                ? `${String(Math.round(w250dir)).padStart(3,'0')}° / ${Math.round(w250spd)} kt`
                : '—';

            const row = (label, val, extra='') =>
                `<tr><td style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#888;font-size:12px;">${label}</td><td style="text-align:right;font-weight:700;font-size:13px;${extra}">${val}</td></tr>`;

            content.innerHTML = `<table style="width:100%;border-collapse:collapse;">
                ${row('Visibility (est.)', visSm)}
                ${row('Cloud Cover', cc != null ? cc + '%' : '—')}
                ${row('Rel. Humidity', rh != null ? rh + '%' : '—')}
                ${row('CAPE', capeStr + (cape != null ? ' J/kg' : ''), `color:${capeColor};`)}
                ${row('Precipitation', prec != null ? prec.toFixed(1) + ' mm/h' : '—')}
                ${row('FL340 Wind', w250str)}
                <tr><td style="padding:7px 0;color:#888;font-size:12px;">FL340 Temp</td><td style="text-align:right;font-weight:700;font-size:13px;">${t250 != null ? Math.round(t250) + '°C' : '—'}</td></tr>
            </table>`;
            modal.style.display = 'block';
        }

        function closeOMDetails() {
            const modal = document.getElementById('omDetailsModal');
            if (modal) modal.style.display = 'none';
        }

        function drawMeteogram(h, canvasId = 'meteoCanvas') {
            const cvs = document.getElementById(canvasId);
            if (!cvs) return;
            const ctx = cvs.getContext('2d');
            const dpr  = window.devicePixelRatio || 1;
            const rect = cvs.getBoundingClientRect();
            // W: use CSS rendered width; H: read from CSS (aspect-ratio driven), fallback 150
            const W = rect.width  || cvs.closest('.meteogram-container')?.clientWidth
                                   || window.innerWidth - 56
                                   || 360;
            const H = Math.round(rect.height) || 150;
            cvs.width  = W * dpr; cvs.height = H * dpr;
            ctx.scale(dpr, dpr);
            const padding = { top: 40, bottom: 35, left: 15, right: 15 };
            ctx.clearRect(0, 0, W, H);
            const len = 24; const now = new Date();
            let minT = 100, maxT = -100;
            for (let i = 0; i < len; i++) { minT = Math.min(minT, h.temperature_2m[i], h.dewpoint_2m[i]); maxT = Math.max(maxT, h.temperature_2m[i], h.dewpoint_2m[i]); }
            minT -= 2; maxT += 2; const rangeT = maxT - minT;
            const getX = (i) => padding.left + (i / (len - 1)) * (W - padding.left - padding.right);
            const getY = (v) => H - padding.bottom - ((v - minT) / rangeT) * (H - padding.top - padding.bottom);
            const getWxIcon = (code) => {
                if (code <= 1) return '☀️'; if (code <= 3) return '⛅'; if (code <= 48) return '🌫️';
                if (code <= 57) return '🌧️'; if (code <= 67) return '☔'; if (code <= 77) return '❄️';
                if (code <= 82) return '⛈️'; if (code <= 99) return '⚡'; return '☁️';
            };
            // Vertical grid
            ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.beginPath();
            for (let i = 0; i < len; i += 3) { const x = getX(i); ctx.moveTo(x, padding.top); ctx.lineTo(x, H - padding.bottom); }
            ctx.stroke();
            // Fog shading
            const stepX = (W - padding.left - padding.right) / (len - 1);
            for (let i = 0; i < len - 1; i++) {
                const spread = h.temperature_2m[i] - h.dewpoint_2m[i];
                const x = getX(i);
                ctx.beginPath();
                ctx.moveTo(x, getY(h.temperature_2m[i])); ctx.lineTo(x + stepX, getY(h.temperature_2m[i+1]));
                ctx.lineTo(x + stepX, getY(h.dewpoint_2m[i+1])); ctx.lineTo(x, getY(h.dewpoint_2m[i]));
                ctx.closePath(); ctx.fillStyle = spread < 2.0 ? 'rgba(255,69,58,0.25)' : 'rgba(255,204,0,0.05)'; ctx.fill();
            }
            // NOW line — compare against local airport time (Open-Meteo timezone=auto returns local timestamps)
            const nowLocalHour = (((now.getTime() / 1000) + stationOffsetSec) % 86400 + 86400) % 86400 / 3600;
            let nowIndex = 0;
            if (h.time) {
                let smallest = 999;
                h.time.slice(0, len).forEach((t, i) => {
                    const parts = t.split('T')[1].split(':');
                    const tFrac = parseInt(parts[0], 10) + parseInt(parts[1] || '0', 10) / 60;
                    const diff = Math.abs(tFrac - nowLocalHour);
                    if (diff < smallest) { smallest = diff; nowIndex = i; }
                });
            }
            const nowX = getX(nowIndex);
            ctx.save();
            const gradient = ctx.createLinearGradient(nowX - 12, 0, nowX + 12, 0);
            gradient.addColorStop(0, 'rgba(10,132,255,0)'); gradient.addColorStop(0.5, 'rgba(10,132,255,0.20)'); gradient.addColorStop(1, 'rgba(10,132,255,0)');
            ctx.fillStyle = gradient; ctx.fillRect(nowX - 12, padding.top, 24, H - padding.top - padding.bottom);
            ctx.strokeStyle = 'rgba(10,132,255,0.7)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(nowX, padding.top); ctx.lineTo(nowX, H - padding.bottom); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(10,132,255,0.2)'; ctx.fillRect(nowX - 14, padding.top - 18, 28, 14);
            ctx.fillStyle = '#0a84ff'; ctx.font = '700 9px "SF Mono",monospace'; ctx.textAlign = 'center'; ctx.fillText('NOW', nowX, padding.top - 7);
            ctx.restore();
            if (!window._meteoNowInterval) {
                window._meteoNowInterval = setInterval(() => {
                    if (meteoDataCache) {
                        drawMeteogram(meteoDataCache, 'meteoCanvas');
                        drawMeteogram(meteoDataCache, 'meteoCanvas2');
                    }
                }, 60000);
            }
            // Lines
            const drawLine = (arr, color, width) => {
                ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
                for (let i = 0; i < len; i++) { const x = getX(i), y = getY(arr[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
                ctx.stroke();
            };
            drawLine(h.dewpoint_2m, '#0a84ff', 2); drawLine(h.temperature_2m, '#ff453a', 2);
            // Data Points
            ctx.textAlign = 'center';
            for (let i = 0; i < len; i += 3) {
                const x = getX(i);
                ctx.font = '14px sans-serif'; ctx.fillStyle = '#fff';
                ctx.fillText(getWxIcon(h.weather_code ? h.weather_code[i] : 3), x, padding.top - 15);
                const windDir = h.wind_direction_10m[i];
                const windSpd = Math.round(h.wind_speed_10m[i]);
                const windGust = Math.round(h.wind_gusts_10m[i]);
                ctx.save(); ctx.translate(x, H - 25); ctx.rotate((windDir + 180) * Math.PI / 180);
                ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-5, 5); ctx.lineTo(0, 2); ctx.lineTo(5, 5); ctx.closePath();
                ctx.fillStyle = '#0a84ff'; ctx.fill(); ctx.restore();
                ctx.font = '700 11px "SF Mono",monospace';
                let spdText = `${windSpd}`;
                if (windGust > windSpd + 5) { spdText += `G${windGust}`; ctx.fillStyle = '#ff9f0a'; } else { ctx.fillStyle = '#fff'; }
                ctx.fillText(spdText, x, H - 10);
                ctx.fillStyle = '#666'; ctx.font = '10px sans-serif'; ctx.fillText(`${i}z`, x, H);
            }
        }

        // ================================================================
        // 16a. METAR TREND ANALYSIS
        // ================================================================
        function drawMeteogram2(h) {
            drawMeteogram(h, 'meteoCanvas2');
        }

        // ================================================================
        // METEOGRAM TAP → WINDS ALOFT DETAIL MODAL
        // ================================================================
        let _windsAloftHour = 0; // currently displayed hour index

        function _meteoXtoHour(canvas, clientX) {
            const rect  = canvas.getBoundingClientRect();
            const cssW  = rect.width || 340;
            const x     = clientX - rect.left;
            const padL  = 15, padR = 15;
            const raw   = ((x - padL) / (cssW - padL - padR)) * 23;
            return Math.max(0, Math.min(23, Math.round(raw)));
        }

        function meteoTap(event, canvas) {
            if (!meteoDataCache) return;
            const clientX = (event.changedTouches?.[0] ?? event).clientX;
            const hour    = _meteoXtoHour(canvas, clientX);
            showWindsAloftModal(hour);
        }

        function meteoNavHour(delta) {
            showWindsAloftModal(Math.max(0, Math.min(23, _windsAloftHour + delta)));
        }

        function meteoSliderChange(val) {
            showWindsAloftModal(parseInt(val, 10));
        }

        function showWindsAloftModal(hour) {
            const h = meteoDataCache;
            if (!h) return;

            _windsAloftHour = hour;

            // ── NOW index — compare against local airport time (Open-Meteo timezone=auto returns local timestamps) ──
            const now          = new Date();
            const nowLocalFrac = (((now.getTime() / 1000) + stationOffsetSec) % 86400 + 86400) % 86400 / 3600;
            let nowIndex       = 0;
            if (h.time) {
                let smallest = 999;
                h.time.slice(0, 24).forEach((t, i) => {
                    const parts = t.split('T')[1].split(':');
                    const tFrac = parseInt(parts[0], 10) + parseInt(parts[1] || '0', 10) / 60;
                    const diff  = Math.abs(tFrac - nowLocalFrac);
                    if (diff < smallest) { smallest = diff; nowIndex = i; }
                });
            }

            // ── Time label (local airport time straight from data string) ──
            let timeLabel = `${String(hour).padStart(2,'0')}:00 LCL`;
            if (h.time?.[hour]) {
                const tPart = h.time[hour].split('T')[1];
                if (tPart) timeLabel = tPart.slice(0, 5) + ' LCL';
            }

            // ── Update header controls ──
            const hourLabel = document.getElementById('windsAloftHourLabel');
            const nowBadge  = document.getElementById('windsAloftNowBadge');
            const slider    = document.getElementById('windsAloftSlider');
            if (hourLabel) hourLabel.textContent = timeLabel;
            if (nowBadge)  nowBadge.textContent  = hour === nowIndex ? '● NOW' : '';
            if (slider)    slider.value           = hour;

            // ── Altitude levels ──
            const LEVELS = [
                { label:'Surface',    ft:0,     hPa:'SFC', dir:'wind_direction_10m',   spd:'wind_speed_10m',   tmp:'temperature_2m'      },
                { label:'~2,500 ft',  ft:2500,  hPa:'925', dir:'winddirection_925hPa', spd:'windspeed_925hPa', tmp:'temperature_925hPa'  },
                { label:'~5,000 ft',  ft:5000,  hPa:'850', dir:'winddirection_850hPa', spd:'windspeed_850hPa', tmp:'temperature_850hPa'  },
                { label:'~10,000 ft', ft:10000, hPa:'700', dir:'winddirection_700hPa', spd:'windspeed_700hPa', tmp:'temperature_700hPa'  },
                { label:'~18,000 ft', ft:18000, hPa:'500', dir:'winddirection_500hPa', spd:'windspeed_500hPa', tmp:'temperature_500hPa'  },
            ];

            const isaStd = ft => 15 - (2 * ft / 1000);

            const arrowSvg = (dir, spd) => {
                if (dir == null) return '';
                const col = spd >= 50 ? '#ff453a' : spd >= 30 ? '#ff9f0a' : '#0a84ff';
                return `<svg width="18" height="18" viewBox="0 0 18 18" style="flex-shrink:0"><g transform="translate(9,9) rotate(${dir})"><line x1="0" y1="6" x2="0" y2="-6" stroke="${col}" stroke-width="2" stroke-linecap="round"/><polygon points="0,-8 -3,-3 3,-3" fill="${col}"/></g></svg>`;
            };

            // Collect rendered level data first so we can compute inter-level wind shear
            const levelData = [];
            LEVELS.forEach(lv => {
                const dir  = h[lv.dir]?.[hour];
                const spd  = h[lv.spd]?.[hour];
                const temp = h[lv.tmp]?.[hour];
                if (dir == null && lv.hPa !== 'SFC') return;
                levelData.push({ lv, dir, spd, temp });
            });

            let rows = '';
            levelData.forEach((entry, idx) => {
                const { lv, dir, spd, temp } = entry;

                const isa    = lv.ft > 0 ? isaStd(lv.ft) : null;
                const dev    = (temp != null && isa != null) ? +(temp - isa).toFixed(1) : null;
                const devStr = dev != null ? `ISA${dev >= 0 ? '+' : ''}${dev}°C` : '';
                const devCol = dev == null ? '#555' : dev > 5 ? 'var(--warn)' : dev < -5 ? '#64b5f6' : '#32d74b';
                const tmpCol = (temp != null && temp <= 0) ? 'var(--warn)' : '#ccc';

                let hazard = '';
                if (temp != null && temp <= 0 && temp > -20 && spd > 0) hazard = '❄️ Icing possible';
                else if (temp != null && temp <= -20)  hazard = '🧊 Ice crystals';
                else if (spd  != null && spd  >= 50)   hazard = '⚠️ Strong winds';
                else if (spd  != null && spd  >= 30)   hazard = '💨 Mod winds';

                const isSfc  = lv.hPa === 'SFC';
                const windStr = dir != null ? `${String(Math.round(dir)).padStart(3,'0')}° / ${Math.round(spd)} kt` : '—';
                const tempStr = temp != null ? `${Math.round(temp)}°C` : '—';

                rows += `<div style="display:grid;grid-template-columns:80px 1fr 1fr;gap:0;border-top:${isSfc ? 'none' : '1px solid #1e1e1e'};background:${isSfc ? '#1a1a1a' : '#141414'};">
                    <div style="padding:10px;border-right:1px solid #1e1e1e;">
                        <div style="font-size:11px;font-weight:800;color:var(--accent);font-family:'SF Mono',monospace;">${lv.label}</div>
                        <div style="font-size:9px;color:#444;margin-top:2px;">${lv.hPa === 'SFC' ? 'SFC' : lv.hPa + ' hPa'}</div>
                    </div>
                    <div style="padding:10px;border-right:1px solid #1e1e1e;">
                        <div style="display:flex;align-items:center;gap:5px;">${arrowSvg(dir,spd)}<span style="font-size:12px;font-weight:700;color:#fff;font-family:'SF Mono',monospace;">${windStr}</span></div>
                        ${hazard ? `<div style="font-size:10px;color:var(--warn);margin-top:3px;">${hazard}</div>` : ''}
                    </div>
                    <div style="padding:10px;">
                        <div style="font-size:12px;font-weight:700;color:${tmpCol};font-family:'SF Mono',monospace;">${tempStr}</div>
                        ${devStr ? `<div style="font-size:10px;color:${devCol};margin-top:3px;font-weight:700;">${devStr}</div>` : ''}
                    </div>
                </div>`;

                // ── Wind shear separator between this level and the next ──
                if (idx < levelData.length - 1) {
                    const next = levelData[idx + 1];
                    if (spd != null && next.spd != null) {
                        const altDiff = (next.lv.ft - lv.ft) / 1000;
                        if (altDiff <= 0) return;                         // guard: skip if levels share altitude
                        const shear   = Math.abs(next.spd - spd) / altDiff;
                        const shearCol   = shear >= 10 ? '#ff453a' : shear >= 6 ? '#ff9f0a' : '#444';
                        const shearLabel = shear >= 10 ? '⚡ Sev shear' : shear >= 6 ? '〜 Mod shear' : '〜 Light shear';
                        rows += `<div style="display:flex;align-items:center;gap:6px;padding:3px 10px;background:#0d0d0d;">
                            <div style="height:1px;flex:1;background:${shearCol};opacity:0.4;"></div>
                            <span style="font-size:9px;font-weight:700;color:${shearCol};letter-spacing:0.3px;white-space:nowrap;">${shearLabel} ${shear.toFixed(1)} kt/1000ft</span>
                            <div style="height:1px;flex:1;background:${shearCol};opacity:0.4;"></div>
                        </div>`;
                    }
                }
            });

            // ── Freezing level estimate ──
            let freezeHtml = '';
            const tArr = [
                { t: h.temperature_2m?.[hour],        ft: 0     },
                { t: h.temperature_925hPa?.[hour],     ft: 2500  },
                { t: h.temperature_850hPa?.[hour],     ft: 5000  },
                { t: h.temperature_700hPa?.[hour],     ft: 10000 },
                { t: h.temperature_500hPa?.[hour],     ft: 18000 },
            ].filter(x => x.t != null);
            for (let i = 0; i < tArr.length - 1; i++) {
                if (tArr[i].t > 0 && tArr[i+1].t <= 0) {
                    const denom = tArr[i].t - tArr[i+1].t;
                    if (denom === 0) break;                               // guard: both 0 °C, surface is freezing level
                    const frac = tArr[i].t / denom;
                    const ft   = Math.round((tArr[i].ft + frac * (tArr[i+1].ft - tArr[i].ft)) / 100) * 100;
                    freezeHtml = `<div style="padding:10px 14px;background:rgba(100,181,246,0.08);border-top:1px solid #1e1e1e;display:flex;justify-content:space-between;align-items:center;">
                        <span style="font-size:11px;color:#888;">❄️ Freezing Level (est.)</span>
                        <span style="font-size:13px;font-weight:700;color:#64b5f6;font-family:'SF Mono',monospace;">~${ft.toLocaleString()} ft</span>
                    </div>`;
                    break;
                }
            }

            // ── Column headers ──
            const colHeaders = `<div style="display:grid;grid-template-columns:80px 1fr 1fr;background:#111;border-bottom:1px solid #222;">
                <div style="padding:6px 10px;font-size:9px;font-weight:800;color:#555;text-transform:uppercase;">Level</div>
                <div style="padding:6px 10px;font-size:9px;font-weight:800;color:#555;text-transform:uppercase;">Wind</div>
                <div style="padding:6px 10px;font-size:9px;font-weight:800;color:#555;text-transform:uppercase;">Temp / ISA</div>
            </div>`;

            // ── Write body (not the header labels — those are already live) ──
            const body = document.getElementById('windsAloftModalBody');
            if (!body) return;
            body.innerHTML = `<div style="font-size:11px;color:#333;text-align:center;padding:4px 0 2px;">NWP Model · Advisory Only</div>${colHeaders}${rows}${freezeHtml}`;

            // ── Show modal (first time only — already visible when navigating) ──
            const modal = document.getElementById('windsAloftModal');
            const sheet = document.getElementById('windsAloftModalSheet');
            if (!modal || !sheet) return;
            if (modal.style.display !== 'flex') {
                modal.style.display = 'flex';
                sheet.getBoundingClientRect(); // force reflow before transform
                sheet.style.transform = 'translateY(0)';
            }
        }

        function closeWindsAloftModal() {
            const modal = document.getElementById('windsAloftModal');
            const sheet = document.getElementById('windsAloftModalSheet');
            if (sheet) sheet.style.transform = 'translateY(100%)';
            setTimeout(() => { if (modal) modal.style.display = 'none'; }, 320);
        }
    
        function storeMetarForTrend(icao, metar) {
            try {
                const key = `metar_history_${icao}`;
                let history = JSON.parse(localStorage.getItem(key)) || [];
                
                // Store timestamp + key values
                const record = {
                    ts: Date.now(),
                    ceil: metar.ceiling?.value || 99999,
                    vis: visToSM(metar.visibility?.value, metar.units?.visibility) ?? 10,
                    windSpd: windToKt(metar.wind_speed?.value, metar.units?.wind_speed) || 0,
                    alt: (() => {
                        const v = metar.altimeter?.value;
                        if (!v) return 1013;
                        return v < 200 ? Math.round(v * 33.8639) : v; // always store hPa
                    })()
                };
                
                history.unshift(record);
                
                // Keep last 24 hours only
                const dayAgo = Date.now() - 86400000;
                history = history.filter(h => h.ts > dayAgo).slice(0, 50);
                
                localStorage.setItem(key, JSON.stringify(history));
            } catch(e) {
                console.error('[Trend] Storage error:', e);
            }
        }

        function analyzeTrend(icao, param, currentValue) {
            try {
                const key = `metar_history_${icao}`;
                const history = JSON.parse(localStorage.getItem(key)) || [];
                
                if (history.length < 2) return null; // Not enough data
                
                // Find readings from ~1h and ~3h ago
                const now = Date.now();
                const oneHourAgo = history.find(h => now - h.ts >= 3300000 && now - h.ts <= 4200000); // 55-70min
                const threeHoursAgo = history.find(h => now - h.ts >= 10200000 && now - h.ts <= 11400000); // 170-190min
                
                const compareValue = oneHourAgo?.[param] || threeHoursAgo?.[param];
                if (!compareValue) return null;
                
                // Determine trend based on parameter type
                let improving = false;
                let threshold = 0;
                
                if (param === 'ceil') {
                    // Higher ceiling = better
                    threshold = 500; // 500ft change
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'vis') {
                    // Higher visibility = better
                    threshold = 1; // 1 statute mile
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'windSpd') {
                    // Lower wind = better
                    threshold = 5; // 5 knots
                    improving = currentValue < compareValue - threshold;
                    const worsening = currentValue > compareValue + threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                } else if (param === 'alt') {
                    // Rising pressure = improving (fair weather); falling = worsening
                    threshold = 2; // 2 hPa
                    improving = currentValue > compareValue + threshold;
                    const worsening = currentValue < compareValue - threshold;
                    if (improving) return 'improving';
                    if (worsening) return 'worsening';
                }
                
                return 'steady';
                
            } catch(e) {
                console.error('[Trend] Analysis error:', e);
                return null;
            }
        }

        function getTrendBadge(trend) {
            if (!trend) return '';
            
            const icons = {
                improving: '↗',
                worsening: '↘',
                steady: '→'
            };
            
            const labels = {
                improving: 'Better',
                worsening: 'Worse',
                steady: 'Steady'
            };
            
            return `<span class="trend-badge trend-${trend}">${icons[trend]} ${labels[trend]}</span>`;
        }
    
        // ================================================================
        // 16b. METAR RENDERING
        // ================================================================
         function renderMetar(d) {
            const rawContainer = document.getElementById('rawMetar');
            const now = new Date(), metarTime = new Date(d.time.dt);
            const minAgo = Math.floor((now - metarTime) / 60000);
            rawContainer.innerHTML = formatRawMetar(d.raw);
            if (d._efbRateLimited) rawContainer.insertAdjacentHTML('beforeend', '<div style="color:var(--warn);padding:8px;font-weight:700">RATE LIMITED — last-known METAR only. ' + rateLimitError(d._efbRetryAt).message + '. Verify current official weather.</div>');
            else if (d._efbOffline || d._offline || d._stale) rawContainer.insertAdjacentHTML('beforeend', '<div style="color:var(--warn);padding:8px;font-weight:700">OFFLINE CACHE — verify current official weather.</div>');
            if (minAgo > 60) rawContainer.insertAdjacentHTML('beforeend', `<div style="margin-top:12px;padding:10px;background:rgba(255,69,58,0.1);border:1px solid var(--danger);border-radius:6px;text-align:center;"><div style="color:var(--danger);font-weight:800;font-size:12px;">⚠️ DATA OUTDATED (${minAgo}m old)</div></div>`);
            const rules = d.flight_rules;
            let css = 'cat-vfr';
            if (rules === 'MVFR') css = 'cat-mvfr'; if (rules === 'IFR') css = 'cat-ifr'; if (rules === 'LIFR') css = 'cat-lifr';
            updateHeaderCat(rules, css);
            
            // ── GET CURRENT ICAO FOR TREND ANALYSIS ──
            const icao = document.getElementById('icao').value.toUpperCase();
            
            // ── WIND with trend ──
            const gustStr = currentWind.gust > 0 ? `G${currentWind.gust}` : '';
            const windText = `${currentWind.dir.toString().padStart(3,'0')}° / ${currentWind.spd}${gustStr}kt`;
            const windTrend = analyzeTrend(icao, 'windSpd', currentWind.spd);
            document.getElementById('mWind').innerHTML = windText + getTrendBadge(windTrend);
            
            // ── VISIBILITY with trend ──
            const visSM = visToSM(d.visibility?.value, d.units?.visibility);
            // Display raw value as the METAR gives it (e.g. "3500m", "10SM", "9999m")
            const rawVisUnit = (d.units?.visibility || 'sm').toLowerCase();
            let visText = '--';
            if (d.visibility?.value != null) {
                if (rawVisUnit === 'm') {
                    // Meters: show as-is (e.g. "3500m") or "10km+" if ≥9999m
                    visText = d.visibility.value >= 9999 ? '10km+' : `${d.visibility.value}m`;
                } else if (rawVisUnit === 'km') {
                    visText = d.visibility.value >= 10 ? '10km+' : `${d.visibility.value}km`;
                } else {
                    // Statute miles
                    visText = d.visibility.value >= 10 ? 'P6SM' : `${d.visibility.value}SM`;
                }
            }
            const visTrend = analyzeTrend(icao, 'vis', visSM ?? 10);
            document.getElementById('mVis').innerHTML = visText + getTrendBadge(visTrend);
            
            // ── CEILING with trend ──
            const c = d.clouds?.[0];
            const ceilText = c ? `${c.type} ${c.altitude.toString().padStart(3,'0')}` : "CLR";
            const ceilValue = c ? c.altitude * 100 : 99999; // Convert to feet AGL
            const ceilTrend = analyzeTrend(icao, 'ceil', ceilValue);
            document.getElementById('mCeil').innerHTML = ceilText + getTrendBadge(ceilTrend);
            
            // ── ALTIMETER with trend ──
            const alt = d.altimeter?.value;
            if (alt) {
                const altHpa = currentMetar.altUnit === 'inHg' ? Math.round(alt * 33.8639) : alt;
                const altTrend = analyzeTrend(icao, 'alt', altHpa);
                if (currentMetar.altUnit === 'hPa') { const inHg = (alt * 0.02953).toFixed(2); document.getElementById('mAlt').innerHTML = `Q${alt} / A${inHg}` + getTrendBadge(altTrend); }
                else { const hPa = Math.round(alt * 33.8639); document.getElementById('mAlt').innerHTML = `Q${hPa} / A${alt.toFixed(2)}` + getTrendBadge(altTrend); }
            }
            const t = d.temperature?.value, dew = d.dewpoint?.value;
            if (t != null) {
                document.getElementById('mTempC').innerText = `${t}°C / ${dew != null ? dew : '--'}°C`;
                document.getElementById('mTempF').innerText = `(${Math.round(t * 1.8 + 32)}°F)`;

                // Calculate Relative Humidity using Magnus formula
                if (dew != null) {
                    const rh = Math.round(100 * Math.exp((17.625 * dew) / (243.04 + dew)) / Math.exp((17.625 * t) / (243.04 + t)));
                    document.getElementById('mHumidity').innerText = `RH: ${rh}%`;

                    // Color code based on humidity level
                    const humidityEl = document.getElementById('mHumidity');
                    if (rh < 30) {
                        humidityEl.style.color = 'var(--warn)'; // Dry
                    } else if (rh > 80) {
                        humidityEl.style.color = 'var(--accent)'; // Very humid
                    } else {
                        humidityEl.style.color = 'var(--sub-text)'; // Normal
                    }

                    // Spread + fog risk indicator (T–Td spread ≤ 3 °C)
                    const sp = t - dew;
                    const spreadEl = document.getElementById('mSpread');
                    if (spreadEl) {
                        spreadEl.innerText = `Spread: ${sp.toFixed(1)}°C`;
                        if (sp <= 3) {
                            spreadEl.innerHTML += ' <span style="color:var(--warn);font-weight:700;">🌫 Fog risk</span>';
                        }
                    }
                } else {
                    document.getElementById('mHumidity').innerText = 'RH: --%';
                    document.getElementById('mSpread').innerText = 'Spread: --';
                }
            }
            const ageEl = document.getElementById('mAge');
            const obsTime = `${metarTime.getUTCHours().toString().padStart(2,'0')}${metarTime.getUTCMinutes().toString().padStart(2,'0')}Z`;
            ageEl.innerText    = `${obsTime} · ${minAgo}m ago`;
            ageEl.style.color      = minAgo > 60 ? 'var(--danger)' : minAgo > 45 ? 'var(--warn)' : 'var(--sub-text)';
            ageEl.style.fontWeight = minAgo > 60 ? '700' : '400';

            // ── SPECI / COR badge ──
            const speciBadge = document.getElementById('mSpeciBadge');
            if (speciBadge) {
                const type = (d.type || '').toUpperCase();
                if (type === 'SPECI') {
                    speciBadge.innerHTML = '<span style="background:rgba(255,159,10,0.15);border:1px solid var(--warn);color:var(--warn);font-size:10px;font-weight:800;padding:2px 8px;border-radius:4px;letter-spacing:0.5px;animation:lightPulse 1.5s infinite;">⚡ SPECI</span>';
                    speciBadge.title = 'Special observation — sudden significant change in conditions';
                } else if (type === 'COR') {
                    speciBadge.innerHTML = '<span style="background:rgba(10,132,255,0.1);border:1px solid var(--accent);color:var(--accent);font-size:10px;font-weight:800;padding:2px 8px;border-radius:4px;letter-spacing:0.5px;">✎ COR</span>';
                    speciBadge.title = 'Corrected observation';
                } else {
                    speciBadge.innerHTML = '';
                }
            }

            // ── PRESENT WEATHER (wx_codes) ──
            const wxEl = document.getElementById('mWx');
            if (wxEl) {
                const wxCodes = d.wx_codes || [];
                if (wxCodes.length === 0) {
                    wxEl.innerHTML = '<span style="color:var(--sub-text);font-size:12px;">NSW</span>';
                } else {
                    const wxColor = (repr) => {
                        if (/^[\+]?TS/.test(repr) || repr.includes('TS')) return 'var(--danger)';
                        if (/FG|FZFG|FZRA|FZDZ|IC|PL|SQ|FC/.test(repr))   return 'var(--warn)';
                        if (/SN|SG|GS|GR|BLSN|DRSN/.test(repr))            return '#85B7EB';
                        return 'var(--text)';
                    };
                    wxEl.innerHTML = wxCodes.map(wx => {
                        const col = wxColor(wx.repr);
                        return `<span style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);color:${col};font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;letter-spacing:0.3px;">${wx.repr}</span>`;
                    }).join(' ');
                }
            }

        }

        function renderSkyVisuals(m) {
            const container = document.getElementById('skyLayersContainer');
            container.innerHTML = '';
            if (!m.clouds || m.clouds.length === 0) { container.innerHTML = '<div class="sky-no-data">Sky Clear (SKC/CLR)</div>'; return; }
            const sorted = [...m.clouds].sort((a, b) => b.altitude - a.altitude);
            sorted.forEach(c => {
                const count = { FEW: 2, SCT: 4, BKN: 7, OVC: 8, VV: 8 }[c.type] || 0;
                let iconsHtml = '';
                for (let i = 0; i < count; i++) iconsHtml += `<svg class="sky-icon" viewBox="0 0 30 20"><path d="${CLOUD_ICON_PATH}"/></svg>`;
                const typeName = { FEW: 'Few', SCT: 'Scattered', BKN: 'Broken', OVC: 'Overcast', VV: 'Vert. Vis' }[c.type] || c.type;
                const layer = document.createElement('div'); layer.className = 'sky-layer';
                layer.innerHTML = `<div class="sky-icons-row">${iconsHtml}</div><div class="sky-layer-text">${typeName} ${c.altitude * 100}'</div>`;
                container.appendChild(layer);
            });
        }

        function renderFlightRuleBar(m) {
            let ceiling = 99999;
            const ceilLayer = m.clouds?.find(c => ['BKN','OVC','VV'].includes(c.type));
            if (ceilLayer) ceiling = ceilLayer.altitude * 100;
            let vis = visToSM(m.visibility?.value, m.units?.visibility) ?? 10;

            const getStats = (val, type) => {
                let pct = 0, color = 'var(--success)';
                if (type === 'ceil') {
                    if (val < 500)  { pct = (val / 500) * 25; color = 'var(--lifr)'; }
                    else if (val < 1000) { pct = 25 + ((val - 500) / 500) * 25; color = 'var(--danger)'; }
                    else if (val < 3000) { pct = 50 + ((val - 1000) / 2000) * 25; color = 'var(--mvfr)'; }
                    else { pct = 75 + Math.min(1, (val - 3000) / 3000) * 25; }
                }
                if (type === 'vis') {
                    if (val < 1) { pct = (val / 1) * 25; color = 'var(--lifr)'; }
                    else if (val < 3) { pct = 25 + ((val - 1) / 2) * 25; color = 'var(--danger)'; }
                    else if (val < 5) { pct = 50 + ((val - 3) / 2) * 25; color = 'var(--mvfr)'; }
                    else { pct = 100; }
                }
                return { width: Math.max(5, pct) + '%', color };
            };

            const cStats = getStats(ceiling, 'ceil');
            const vStats = getStats(vis, 'vis');
            const ceilBar = document.getElementById('gaugeCeil'); ceilBar.style.width = cStats.width; ceilBar.style.backgroundColor = cStats.color;
            document.getElementById('labelCeilVal').innerText = ceiling === 99999 ? 'Unlimited' : `${ceiling} ft`;
            document.getElementById('labelCeilVal').style.color = cStats.color;
            const visBar  = document.getElementById('gaugeVis'); visBar.style.width  = vStats.width; visBar.style.backgroundColor = vStats.color;
            // Show raw METAR visibility value (same as the card above — no unit conversion)
            const rawVisUnit = (m.units?.visibility || 'sm').toLowerCase();
            let visLabel = '--';
            if (m.visibility?.value != null) {
                if (rawVisUnit === 'm')       visLabel = m.visibility.value >= 9999 ? '10km+' : `${m.visibility.value}m`;
                else if (rawVisUnit === 'km') visLabel = m.visibility.value >= 10   ? '10km+' : `${m.visibility.value}km`;
                else                         visLabel = m.visibility.value >= 10    ? 'P6SM'  : `${m.visibility.value} SM`;
            }
            document.getElementById('labelVisVal').innerText = visLabel;
            document.getElementById('labelVisVal').style.color = vStats.color;
            const rule  = m.flight_rules;
            const msgEl = document.getElementById('frMessage');
            const msgs  = { VFR: ["Visual Flight Rules (Vis > 5sm & Ceil > 3000')", 'var(--success)'], MVFR: ["Marginal VFR (Ceil 1000-3000' or Vis 3-5sm)", 'var(--mvfr)'], IFR: ["Instrument Flight Rules (Ceil < 1000' or Vis < 3sm)", 'var(--danger)'], LIFR: ["Low IFR (Ceil < 500' or Vis < 1sm)", 'var(--lifr)'] };
            if (msgs[rule]) { msgEl.innerText = msgs[rule][0]; msgEl.style.color = msgs[rule][1]; }
        }

        // Calculate bearing from point A to point B
        function getBearing(lat1, lon1, lat2, lon2) {
            const φ1 = lat1 * Math.PI / 180;
            const φ2 = lat2 * Math.PI / 180;
            const Δλ = (lon2 - lon1) * Math.PI / 180;
            
            const y = Math.sin(Δλ) * Math.cos(φ2);
            const x = Math.cos(φ1) * Math.sin(φ2) -
                      Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
            
            let θ = Math.atan2(y, x);
            let bearing = (θ * 180 / Math.PI + 360) % 360;
            return Math.round(bearing);
        }
        
        // Convert bearing to cardinal direction
        function bearingToCardinal(bearing) {
            const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
                          'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
            const index = Math.round(bearing / 22.5) % 16;
            return dirs[index];
        }
    
        // Safe distance extractor — handles both AVWX and cached shapes
        function getNm(item) {
            if (item.nautical_miles != null) return item.nautical_miles;      // cached old shape
            if (item.distance?.value != null) return item.distance.value;     // AVWX live shape
            return 0;
        }


        let _nearbyModalData = null;

        async function findNearbyStations(lat, lon, generation = weatherLoadGeneration) {
            console.log(`[Nearby] 🔍 Called with lat=${lat}, lon=${lon}`);
        
            const list  = document.getElementById('nearList');
            const list2 = document.getElementById('nearList2');
        
            if (!list) {
                console.error('[Nearby] ❌ Element #nearList not found!');
                return;
            }
        
            const loadingHTML = '<span style="color:#555;font-size:12px;">Scanning…</span>';
            list.innerHTML  = loadingHTML;
            if (list2) list2.innerHTML = loadingHTML;
        
            try {
                const url = `/api/weather?type=near&station=${lat},${lon}&distance=150`;
                console.log(`[Nearby] 📡 Fetching: ${url}`);
        
                const data = await secureFetch(url);
                if (generation !== weatherLoadGeneration) return;
                console.log('[Nearby] 📦 Raw API response:', data);
        
                // AVWX returns {0:{...}, 1:{...}, _meta:{...}} — convert to array
                let items;
                if (Array.isArray(data)) {
                    items = data;
                } else if (typeof data === 'object' && data !== null) {
                    items = Object.values(data).filter(item =>
                        item && typeof item === 'object' && !item.hasOwnProperty('key_used')
                    );
                } else {
                    items = [];
                }
        
                console.log(`[Nearby] 📊 Extracted ${items.length} items`);
        
                const currentIcao = document.getElementById('icao').value.toUpperCase();
        
                const others = items
                    .filter(item => {
                        const icao = item.station?.icao || item.icao || '';
                        return icao !== currentIcao;
                    })
                    .sort((a, b) => getNm(a) - getNm(b))
                    .slice(0, 5);
        
                console.log(`[Nearby] ✂️  After filter: ${others.length} stations`);
        
                // Clear both lists
                list.innerHTML  = '';
                if (list2) list2.innerHTML = '';
        
                if (others.length === 0) {
                    const emptyHTML = '<span style="color:#555;font-size:12px;">No stations found within 150nm.</span>';
                    list.innerHTML  = emptyHTML;
                    if (list2) list2.innerHTML = emptyHTML;
                    return;
                }
        
                others.forEach(item => {
                    const icao = item.station?.icao || item.icao || '????';
                    const nm   = Math.round(getNm(item));
        
                    // Bearing calculation
                    const stn = item.station || item;
                    let bearingStr = '';
                    if (lat != null && lon != null && stn.latitude != null && stn.longitude != null) {
                        const bearing  = getBearing(lat, lon, stn.latitude, stn.longitude);
                        const cardinal = bearingToCardinal(bearing);
                        bearingStr = ` · ${bearing}° (${cardinal})`;
                    }
        
                    const innerHTML = `
                        <span>✈</span>
                        <span>${icao}</span>
                        <span style="color:var(--sub-text);font-size:10px;">${nm}nm${bearingStr}</span>`;
        
                    // ── Primary list (METAR tab) ──
                    const btn = document.createElement('div');
                    btn.className = 'nearby-btn';
                    btn.innerHTML = innerHTML;
                    btn.onclick   = () => openNearbyModal(item);
                    list.appendChild(btn);
        
                    // ── Mirror list (Weather tab) — clone with LIVE onclick handler ──
                    if (list2) {
                        const btn2 = document.createElement('div');
                        btn2.className = 'nearby-btn';
                        btn2.innerHTML = innerHTML;
                        btn2.onclick   = () => openNearbyModal(item);   // same closure, not innerHTML copy
                        list2.appendChild(btn2);
                    }
                });
        
                console.log('[Nearby] ✅ Rendered successfully in both lists');
        
            } catch(e) {
                if (generation !== weatherLoadGeneration) return;
                console.error('[Nearby] ❌ Error:', e);
                const errHTML = '<span style="color:#555;font-size:12px;">Failed to load nearby stations.</span>';
                list.innerHTML  = errHTML;
                if (list2) list2.innerHTML = errHTML;
            }
        }

        async function openNearbyModal(item) {
            const stn  = item.station || item;
            const icao = stn.icao || '????';
            const nm   = Math.round(getNm(item));
            _nearbyModalData = { station: stn, nm };

            // Populate static fields immediately
            document.getElementById('nearModalIcao').innerText  = icao;
            document.getElementById('nearModalName').innerText  = stn.name || stn.city || '--';
            document.getElementById('nearModalDist').innerText  = `${nm} nm`;
            document.getElementById('nearModalElev').innerText  = stn.elevation_ft ? `${stn.elevation_ft} ft` : '--';
            document.getElementById('nearModalCoords').innerText =
                (stn.latitude != null && stn.longitude != null)
                    ? `${stn.latitude.toFixed(2)}, ${stn.longitude.toFixed(2)}`
                    : '--';

            const catEl = document.getElementById('nearModalCat');
            catEl.innerText = '--'; catEl.className = 'badge badge-cat';
            document.getElementById('nearModalWeather').innerHTML =
                '<div style="display:flex;align-items:center;justify-content:center;gap:8px;padding:8px 0;">' +
                '<span style="color:var(--accent);">⏳</span><span>Fetching current weather...</span></div>';

            document.getElementById('nearbyModal').classList.add('active');

            // Fetch METAR for preview
            try {
                const m = await secureFetch(`/api/weather?type=metar&station=${icao}`);
                if (m && !m.error) {
                    const rules  = m.flight_rules || '--';
                    const cssMap = { VFR:'cat-vfr', MVFR:'cat-mvfr', IFR:'cat-ifr', LIFR:'cat-lifr' };
                    catEl.innerText = rules;
                    catEl.className = 'badge badge-cat ' + (cssMap[rules] || '');

                    const wind = m.wind_direction?.repr === 'VRB'
                        ? `VRB / ${m.wind_speed?.value || 0}kt`
                        : `${String(m.wind_direction?.value ?? 0).padStart(3,'0')}° / ${m.wind_speed?.value || 0}kt`;
                    const vis   = m.visibility ? formatVisDisplay(visToSM(m.visibility.value, m.units?.visibility)) : '--';
                    const ceil  = m.clouds?.[0] ? `${m.clouds[0].type} ${m.clouds[0].altitude * 100}'` : 'CLR';
                    const temp  = m.temperature?.value != null ? `${m.temperature.value}°C` : '--';
                    const alt   = m.altimeter?.value
                        ? (m.altimeter.value < 200 ? `A${m.altimeter.value.toFixed(2)}` : `Q${m.altimeter.value}`)
                        : '--';
                    const mins  = Math.floor((Date.now() - new Date(m.time?.dt)) / 60000);
                    const ageColor = mins > 60 ? 'var(--danger)' : 'var(--sub-text)';

                    document.getElementById('nearModalWeather').innerHTML = `
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:10px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Wind</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${wind}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:10px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Visibility</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${vis}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:10px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Ceiling</div>
                                <div style="font-size:14px;font-weight:700;color:var(--text);">${ceil}</div>
                            </div>
                            <div style="background:rgba(255,255,255,0.04);border-radius:8px;padding:8px;">
                                <div style="font-size:10px;color:var(--sub-text);margin-bottom:2px;text-transform:uppercase;">Temp · Alt</div>
                                <div style="font-size:13px;font-weight:700;color:var(--text);">${temp} · ${alt}</div>
                            </div>
                        </div>
                        <div style="font-size:10px;color:${ageColor};text-align:right;padding-top:4px;border-top:1px solid var(--border);">
                            ${mins > 60 ? '⚠️ ' : ''}Updated ${mins}m ago
                        </div>`;
                } else {
                    document.getElementById('nearModalWeather').innerHTML =
                        '<div style="color:var(--sub-text);text-align:center;padding:8px;">No weather data for this station.</div>';
                }
            } catch(e) {
                document.getElementById('nearModalWeather').innerHTML =
                    '<div style="color:var(--sub-text);text-align:center;padding:8px;">Could not load weather. Check connection.</div>';
            }
        }

        function closeNearbyModal() {
            document.getElementById('nearbyModal').classList.remove('active');
            _nearbyModalData = null;
        }

        function loadNearbyFromModal() {
            if (!_nearbyModalData) return;
            const icao = _nearbyModalData.station.icao;
            closeNearbyModal();
            document.getElementById('icao').value = icao;
            loadData();
        }

        // ================================================================
        // SUPPLEMENTARY AIRPORT DATA (aviationweather.gov)
        // ================================================================
        async function fetchAirportSupplementary(icao) {
            const cacheKey = `cache_aw_airport_${icao}`;
            const cached   = localStorage.getItem(cacheKey);
            if (cached) {
                const c = JSON.parse(cached);
                if (Date.now() - c.ts < 3600000) return c.data; // 1h cache
            }
            try {
                const res  = await fetch(`/api/awc-airport?ids=${encodeURIComponent(icao)}`, { cache: 'no-store' });
                if (!res.ok) return null;
                const arr  = await res.json();
                const data = Array.isArray(arr) ? arr[0] : null;
                if (!data) return null;
        
                // Parse comm frequencies out of the freqs string if present
                // awc returns a simple object; extract what's useful
                const result = {
                    comms: [],
                    runwayStr: data.runways || ''
                };
        
                // Some stations have a freqs field as a pipe-separated string
                if (typeof data.freqs === 'string') {
                    const parts = data.freqs.split('|').filter(Boolean);
                    parts.forEach(p => {
                        const m = p.match(/([A-Z\/\s]+)\s+([\d.]+)/);
                        if (m) result.comms.push({ type: m[1].trim(), frequency: m[2] });
                    });
                }
        
                localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }));
                return result;
            } catch(e) {
                console.warn('[AirportSupp] Failed:', e);
                return null;
            }
        }
    
        function renderInfoFrequencies(d, fContainer) {
            const icao = (d.icao || '').toUpperCase();
            if (!icao || !fContainer) return;
            console.log(`[FreqDB] Looking up ${icao}...`);

            // Phone container
            const phoneContainer = document.getElementById('atisPhones');

            // ── Layer 1: embedded FREQ_DB ──
            let dbFreqs = null;
            try {
                if (typeof lookupFrequencies === 'function') {
                    dbFreqs = lookupFrequencies(icao);
                } else if (typeof FREQ_DB !== 'undefined' && FREQ_DB[icao]) {
                    dbFreqs = FREQ_DB[icao];
                }
                console.log(`[FreqDB] ${icao}: ${dbFreqs ? dbFreqs.length + ' freqs found' : 'not in DB'}`);
            } catch(e) {
                console.warn('[FreqDB] Lookup error:', e);
            }

            if (dbFreqs && dbFreqs.length > 0) {
                fContainer.innerHTML = '';
                dbFreqs.forEach(f => {
                    const card = document.createElement('div'); card.className = 'freq-card';
                    const label = f.d ? `${f.t}<br><span style="font-size:9px;color:#555;font-weight:400;">${f.d}</span>` : f.t;
                    card.innerHTML = `<div class="freq-type">${label}</div><div class="freq-val">${f.f}</div>`;
                    fContainer.appendChild(card);
                });
                const note = document.createElement('div');
                note.style.cssText = 'grid-column:1/-1;font-size:9px;color:#444;text-align:right;margin-top:4px;';
                note.innerHTML = `<a href="https://ourairports.com/airports/${icao}/frequencies.html" target="_blank" style="color:#555;text-decoration:none;">OurAirports ↗</a>`;
                fContainer.appendChild(note);
            } else {
                // ── Layer 2: AVWX frequencies[] ──
                const avwxFreqs = (d.frequencies || []).slice(0, 12);
                if (avwxFreqs.length > 0) {
                    fContainer.innerHTML = '';
                    avwxFreqs.forEach(f => {
                        const card = document.createElement('div'); card.className = 'freq-card';
                        card.innerHTML = `<div class="freq-type">${f.type || '--'}</div><div class="freq-val">${f.frequency || '--'}</div>`;
                        fContainer.appendChild(card);
                    });
                } else {
                    // ── Layer 3: aviationweather.gov ──
                    fContainer.innerHTML = '<div style="color:#555;font-size:11px;padding:6px;">Checking online…</div>';
                    fetchAirportSupplementary(icao).then(awData => {
                        if (document.getElementById('icao')?.value.trim().toUpperCase() !== icao) return;
                        const awFreqs = awData?.comms || [];
                        if (awFreqs.length > 0) {
                            fContainer.innerHTML = '';
                            awFreqs.forEach(f => {
                                const card = document.createElement('div'); card.className = 'freq-card';
                                card.innerHTML = `<div class="freq-type">${f.type || '--'}</div><div class="freq-val">${f.frequency || '--'}</div>`;
                                fContainer.appendChild(card);
                            });
                        } else {
                            fContainer.innerHTML = `
                                <div style="grid-column:1/-1;font-size:11px;color:#555;padding:8px;text-align:center;">
                                    No frequency data available.
                                    <a href="https://ourairports.com/airports/${icao}/frequencies.html" target="_blank"
                                       style="color:#e8a020;margin-left:6px;text-decoration:none;">OurAirports ↗</a>
                                </div>`;
                        }
                    });
                }
            }

            // ── ATIS/AWOS phones ──
            if (phoneContainer) {
                const atisEntry = dbFreqs?.find(f => f.t === 'ATIS');
                let phones = [];
                if (d.communications && Array.isArray(d.communications)) {
                    phones = d.communications
                        .filter(c => ['ATIS','AWOS','ASOS'].includes((c.type||'').toUpperCase()) && c.phone)
                        .map(c => ({ type: c.type.toUpperCase(), phone: c.phone, freq: c.frequency ? `${c.frequency} MHz` : '' }));
                }
                if (phones.length > 0) {
                    phoneContainer.innerHTML = phones.map(p => `
                        <div class="phone-card">
                            <div class="phone-label">${p.type}${p.freq ? ' · ' + p.freq : ''}</div>
                            <a href="tel:${p.phone.replace(/[^\d+]/g,'')}" class="phone-number">📞 ${p.phone}</a>
                        </div>`).join('');
                } else if (atisEntry) {
                    phoneContainer.innerHTML = `<div style="color:#555;font-size:12px;padding:8px;">ATIS ${atisEntry.f} MHz — no phone on file</div>`;
                } else {
                    phoneContainer.innerHTML = `<div style="color:#555;font-size:12px;padding:8px;">No phone data — <a href="https://www.airnav.com/airport/${icao}" target="_blank" style="color:#e8a020;text-decoration:none;">AirNav ↗</a></div>`;
                }
            }
        }

        function renderInfo(d) {
            document.getElementById('infoName').innerText   = d.name;
            document.getElementById('infoLoc').innerText    = `${d.city || ''}, ${d.country || ''} (${d.icao})`;
            document.getElementById('infoCodes').innerText  = `${d.icao} / ${d.iata || '--'}`;
            document.getElementById('infoElev').innerText   = `${d.elevation_ft} ft`;
            document.getElementById('infoCoords').innerText = `${d.latitude.toFixed(4)}, ${d.longitude.toFixed(4)}`;
            const elev = d.elevation_ft, temp = currentMetar.temp;
            const validAtmo = Number.isFinite(elev) && Number.isFinite(temp) && Number.isFinite(currentMetar.alt) && currentMetar.alt > 0;
            let qnhHpa = currentMetar.alt;
            if (currentMetar.altUnit === 'inHg') qnhHpa = currentMetar.alt * 33.8639;
            const pa      = Math.round(elev + (1013.25 - qnhHpa) * 30);
            const isaTemp = 15 - (2 * pa / 1000);
            const isaDev  = Math.round(temp - isaTemp);
            const da      = Math.round(pa + 120 * (temp - isaTemp));
            document.getElementById('calcPA').innerText  = validAtmo ? `${pa} ft` : '--';
            document.getElementById('calcDA').innerText  = validAtmo ? `${da} ft` : '--';
            document.getElementById('calcISA').innerText = validAtmo ? `${isaDev >= 0 ? '+' : ''}${isaDev}°C` : '--';
            if (validAtmo) checkDAWarning(da, elev);

            updateSunDisplay();
            const sunEl = document.getElementById('infoSun');
            sunEl.style.cursor = "pointer"; sunEl.style.textDecoration = "underline"; sunEl.style.textDecorationColor = "#555";
            sunEl.title = "Tap to switch UTC / Local"; sunEl.onclick = toggleSunFormat;
            let helper = document.getElementById('sunHelper');
            if (!helper) {
                helper = document.createElement('div'); helper.id = 'sunHelper';
                helper.style.cssText = 'font-size:10px;color:var(--sub-text);margin-top:4px;font-style:italic;';
                sunEl.parentElement.appendChild(helper);
            }
            helper.innerText = "(Tap time to toggle UTC / Local)";
            const sData   = getSunTimes(d.latitude, d.longitude);
            const today   = new Date();
            const riseDate = new Date(today); riseDate.setUTCHours(sData.rawRise);
            const setDate  = new Date(today); setDate.setUTCHours(sData.rawSet);
            stationSunTimes = { sunrise: riseDate, sunset: setDate };
            if (tafDataCache && tafDataCache.length > 0) {
                updateTafSkyGradient(new Date(tafDataCache[0].start_time.dt), new Date(tafDataCache[tafDataCache.length-1].end_time.dt));
            }
        }

        function checkDAWarning(da, elev) {
            const daEl = document.getElementById('calcDA');
            if (da > elev + 2000) { daEl.style.color = "var(--warn)"; daEl.innerHTML = `${da} ft ⚠️`; }
            else { daEl.style.color = "var(--text)"; }
        }

        // ── Opens formula-modal with dynamic title + body ─────────────────
        function showMetarCardDetail(card) {
            const sep = () => '<div style="height:1px;background:#1e1e1e;margin:10px 0;"></div>';
            const div = (html, style='') => `<div style="${style}">${html}</div>`;
            const sky = (code, oktas, desc, color) =>
                `<div style="display:flex;align-items:baseline;gap:10px;padding:7px 0;border-bottom:1px solid #1e1e1e;">
                    <span style="font-family:'SF Mono',monospace;font-size:13px;font-weight:800;color:${color};min-width:36px;">${code}</span>
                    <span style="font-size:11px;color:#666;min-width:80px;">${oktas}</span>
                    <span style="font-size:12px;color:#ccc;">${desc}</span>
                </div>`;

            switch (card) {

                case 'wind':
                    _openInfoModal('Wind', `
                        ${_iRow('Format', 'DDD/SSkt  or  VRB/SSkt')}
                        ${_iRow('DDD', 'True direction wind is coming FROM (°)')}
                        ${_iRow('SS', 'Speed in knots (kt)')}
                        ${_iRow('Gust', 'e.g. 28015G28KT = 150° at 15kt gusting 28kt')}
                        ${_iRow('VRB', 'Variable — direction shifts >60° at ≤6kt')}
                        ${_iRow('CALM', '00000KT — no significant wind')}
                        ${sep()}
                        ${div('Wind in a METAR is <b style="color:#fff;">True north</b>. On the ground, ATC uses <b style="color:#fff;">magnetic</b>. Apply mag variation to align with your runway heading.', 'font-size:11px;color:#888;line-height:1.7;')}
                        ${_iNote('Rule of thumb: a 90° crosswind at half the stall speed is typically at your limit. Always check your POH for the certified crosswind component.')}
                    `); break;

                case 'vis':
                    _openInfoModal('Visibility', `
                        ${_iRow('P6SM', 'Prevailing vis > 6 statute miles (US)')}
                        ${_iRow('SM', 'Statute miles — used in US & Canada')}
                        ${_iRow('m', 'Meters — used internationally (ICAO)')}
                        ${_iRow('9999', '10 km or more (ICAO standard ceiling)')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:11px;">VFR FLIGHT CATEGORY THRESHOLDS</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${_iRow('VFR',  '> 5 SM',  'var(--success)')}
                        ${_iRow('MVFR', '3 – 5 SM',  'var(--mvfr)')}
                        ${_iRow('IFR',  '1 – 3 SM',  'var(--danger)')}
                        ${_iRow('LIFR', '< 1 SM',  'var(--lifr)')}
                        ${sep()}
                        ${_iNote('Prevailing visibility is the greatest distance seen over at least half the horizon. RVR (Runway Visual Range) may supplement this for low-vis approaches.')}
                    `); break;

                case 'ceil':
                    _openInfoModal('Sky Cover & Ceiling', `
                        ${div('<b style="color:#fff;font-size:11px;">SKY COVER CODES (OKTAS = eighths of sky)</b>', 'font-size:11px;margin-bottom:2px;')}
                        ${sky('SKC', '0 / 8', 'Sky clear — human observer. No clouds.', 'var(--success)')}
                        ${sky('CLR', '0 / 8', 'Clear below 12,000 ft — automated station.', 'var(--success)')}
                        ${sky('FEW', '1–2 / 8', 'Few clouds. VFR maintained. Not a ceiling.', '#30d158')}
                        ${sky('SCT', '3–4 / 8', 'Scattered. Sky 3–4 eighths covered. Not a ceiling.', '#ff9f0a')}
                        ${sky('BKN', '5–7 / 8', 'Broken. More sky covered than not — IS a ceiling.', 'var(--danger)')}
                        ${sky('OVC', '8 / 8', 'Overcast. Total coverage — always a ceiling.', '#ff453a')}
                        ${sky('VV',  '—', 'Vertical visibility into obscured sky (fog/smoke/dust).', '#8e8e93')}
                        ${sep()}
                        ${div('<b style="color:#fff;">What is a Ceiling?</b><br>The lowest <b style="color:var(--danger);">BKN</b> or <b style="color:#ff453a;">OVC</b> layer, or a VV obscuration. FEW and SCT are <em>not</em> ceilings. Altitude is in hundreds of feet <b style="color:#fff;">AGL</b>.', 'font-size:11px;color:#888;line-height:1.7;')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:11px;">CEILING FLIGHT CATEGORIES</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${_iRow('VFR',  '> 3,000 ft AGL',  'var(--success)')}
                        ${_iRow('MVFR', '1,000 – 3,000 ft', 'var(--mvfr)')}
                        ${_iRow('IFR',  '500 – 1,000 ft',   'var(--danger)')}
                        ${_iRow('LIFR', '< 500 ft AGL',     'var(--lifr)')}
                        ${_iNote('Both ceiling AND visibility determine flight category — whichever gives the lower category wins.')}
                    `); break;

                case 'alt':
                    _openInfoModal('Altimeter Setting', `
                        ${_iRow('QNH (hPa/mb)', 'Sea-level pressure — ICAO standard')}
                        ${_iRow('A (inHg)', 'US format — e.g. A2992 = 29.92 inHg')}
                        ${_iRow('Standard ATM', '1013.25 hPa / 29.92 inHg')}
                        ${sep()}
                        ${div('<b style="color:#fff;">Why it matters:</b> Setting QNH makes your altimeter read altitude <b style="color:#fff;">above mean sea level (MSL)</b>. Terrain on your chart is also in MSL — so a correct altimeter setting keeps terrain clearance accurate.', 'font-size:11px;color:#888;line-height:1.7;')}
                        ${sep()}
                        ${_iRow('QNH > 1013 hPa', 'High pressure → altimeter reads HIGH (denser air)', 'var(--success)')}
                        ${_iRow('QNH < 1013 hPa', 'Low pressure → altimeter reads LOW (less dense)', 'var(--warn)')}
                        ${sep()}
                        ${div('📌 <b style="color:#fff;">"High to Low, Look Out Below"</b> — flying into lower QNH without resetting means you are <em>lower</em> than your altimeter shows.', 'font-size:11px;color:#888;line-height:1.7;')}
                        ${_iNote('Pressure altitude (PA) uses standard 1013.25 hPa and is used for density altitude and performance calculations — see the E6B tool.')}
                    `); break;

                case 'wx': {
                    _openInfoModal('Present Weather', `
                        ${div('<b style="color:#fff;font-size:11px;">INTENSITY PREFIX</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${_iRow('–  (light)', 'Below moderate intensity')}
                        ${_iRow('(none)', 'Moderate — default when no prefix')}
                        ${_iRow('+  (heavy)', 'Heavy intensity', 'var(--danger)')}
                        ${_iRow('VC', 'In the vicinity — 5 to 10 SM from airport')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:11px;">PHENOMENA</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${_iRow('RA', 'Rain')}
                        ${_iRow('SN', 'Snow', '#85B7EB')}
                        ${_iRow('DZ', 'Drizzle')}
                        ${_iRow('GR / GS', 'Hail / Small hail (graupel)', 'var(--warn)')}
                        ${_iRow('TS', 'Thunderstorm — e.g. +TSRA = heavy TS/rain', 'var(--danger)')}
                        ${_iRow('SH', 'Shower descriptor — e.g. SHRA = rain showers')}
                        ${_iRow('FG', 'Fog — vis < 1,000 m', 'var(--warn)')}
                        ${_iRow('BR', 'Mist — vis 1,000–9,999 m, RH ≥ 95%')}
                        ${_iRow('HZ', 'Haze — dry visibility reduction')}
                        ${_iRow('FZ', 'Freezing descriptor — e.g. FZRA = freezing rain', 'var(--warn)')}
                        ${_iRow('BLSN', 'Blowing snow')}
                        ${_iRow('NSW', 'No significant weather at this time')}
                        ${_iNote('Groups are concatenated: RASN = rain and snow. Descriptors (FZ, SH, TS, BL…) always precede the phenomenon.')}
                    `);
                    break;
                }

                case 'temp': {
                    const t = lastMetarObj?.temperature?.value;
                    const d = lastMetarObj?.dewpoint?.value;
                    const spread = (t != null && d != null) ? +(t - d).toFixed(1) : null;
                    const rh = (t != null && d != null)
                        ? Math.round(100 * Math.exp((17.625*d)/(243.04+d)) / Math.exp((17.625*t)/(243.04+t)))
                        : null;
                    const spreadColor = spread != null ? (spread <= 2 ? 'var(--danger)' : spread <= 4 ? 'var(--warn)' : 'var(--success)') : '#fff';
                    _openInfoModal('Temperature & Dewpoint', `
                        ${_iRow('Temperature (OAT)', t != null ? `${t}°C  /  ${Math.round(t*1.8+32)}°F` : '--')}
                        ${_iRow('Dewpoint', d != null ? `${d}°C  /  ${Math.round(d*1.8+32)}°F` : '--')}
                        ${_iRow('Spread (T − Dp)', spread != null ? `${spread}°C` : '--', spreadColor)}
                        ${_iRow('Rel. Humidity', rh != null ? `${rh}%` : '--')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:11px;">CLOUD BASE ESTIMATE (rule of thumb)</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${div('Cloud base ≈ Spread ÷ 2.5 × 1,000 ft AGL<br>' + (spread != null ? `→ ${spread}°C spread ≈ <b style="color:var(--accent);">${Math.round(spread/2.5*1000).toLocaleString()} ft AGL</b>` : '(load an airport for a live estimate)'), 'font-size:12px;color:#888;font-family:\'SF Mono\',monospace;line-height:1.8;background:#111;padding:10px 14px;border-radius:8px;margin:8px 0;')}
                        ${sep()}
                        ${div('<b style="color:#fff;font-size:11px;">SPREAD WARNINGS</b>', 'font-size:11px;margin-bottom:4px;')}
                        ${_iRow('≤ 2°C spread', 'Fog / low cloud imminent — monitor closely', 'var(--danger)')}
                        ${_iRow('≤ 4°C spread', 'High humidity, possible visibility reduction', 'var(--warn)')}
                        ${_iRow('OAT ≤ 0°C + moisture', 'Structural icing possible', 'var(--warn)')}
                        ${_iNote('Dewpoint is the temperature at which the air reaches saturation (RH = 100%) and condensation begins. When OAT = Dp, you are in cloud or fog.')}
                    `);
                    break;
                }
            }
        }

        function _openInfoModal(title, bodyHTML) {
            const modal = document.getElementById('formula-modal');
            const sheet = document.getElementById('formula-modal-sheet');
            const body  = document.getElementById('formula-modal-body');
            if (!modal || !sheet || !body) return;
            body.innerHTML = '<div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:14px;padding-right:32px;">'
                           + title + '</div>' + bodyHTML;
            modal.style.display = 'flex';
            sheet.getBoundingClientRect();
            sheet.style.transform = 'translateY(0)';
        }

        function _getAtmoNumbers() {
            if (!stationData || !Number.isFinite(currentMetar.temp) || !Number.isFinite(currentMetar.alt) || currentMetar.alt <= 0 || !Number.isFinite(stationData.elevation_ft)) return null;
            const elev = stationData.elevation_ft, temp = currentMetar.temp;
            let qnhHpa = currentMetar.alt;
            if (currentMetar.altUnit === 'inHg') qnhHpa = currentMetar.alt * 33.8639;
            const dev = +(1013.25 - qnhHpa).toFixed(2), correction = +(dev * 30).toFixed(0);
            const pa = Math.round(elev + correction), isaTemp = +(15 - (2 * pa / 1000)).toFixed(1);
            const isaDev = Math.round(temp - isaTemp), daDiff = Math.round(120 * (temp - isaTemp));
            return { elev, temp, qnhHpa: +qnhHpa.toFixed(2), qnhRaw: currentMetar.alt,
                     unit: currentMetar.altUnit, dev, correction, pa, isaTemp, isaDev, daDiff,
                     da: Math.round(pa + daDiff) };
        }

        function _iRow(label, value, color) {
            return '<div style="display:flex;justify-content:space-between;align-items:baseline;padding:8px 0;border-bottom:1px solid #2a2a2a;">'
                 + '<div style="font-size:12px;color:var(--sub-text);">' + label + '</div>'
                 + '<div style="font-size:13px;font-weight:700;color:' + (color||'#fff') + ';font-family:\'SF Mono\',monospace;">' + value + '</div></div>';
        }
        function _iFormula(lines) {
            return '<div style="background:#111;border-radius:8px;padding:10px 14px;font-size:12px;'
                 + 'font-family:\'SF Mono\',monospace;color:var(--accent);line-height:1.9;margin:12px 0;white-space:pre;">' + lines + '</div>';
        }
        function _iResult(label, value, color) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;'
                 + 'background:rgba(10,132,255,0.08);border:1px solid rgba(10,132,255,0.2);'
                 + 'border-radius:10px;padding:12px 16px;margin-top:14px;">'
                 + '<div style="font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">' + label + '</div>'
                 + '<div style="font-size:22px;font-weight:800;color:' + (color||'var(--accent)') + ';font-family:\'SF Mono\',monospace;">' + value + '</div></div>';
        }
        function _iNote(html) {
            return '<div style="font-size:11px;color:#555;margin-top:10px;line-height:1.6;">' + html + '</div>';
        }

        function showPADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            const s = n.dev >= 0 ? '+' : '', cs = n.correction >= 0 ? '+' : '';
            _openInfoModal('Pressure Altitude',
                _iRow('Field Elevation', n.elev + ' ft') +
                _iRow('QNH', (n.unit === 'inHg' ? n.qnhRaw + ' inHg / ' : '') + n.qnhHpa + ' hPa') +
                _iRow('Standard Pressure', '1013.25 hPa') +
                _iRow('QNH Deviation', s + n.dev + ' hPa') +
                '<div style="margin-top:14px;font-size:11px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('PA = Elevation + (1013.25 - QNH) x 30\nPA = ' + n.elev + ' + (' + s + n.dev + ') x 30\nPA = ' + n.elev + ' ' + cs + n.correction) +
                _iResult('Pressure Altitude', n.pa + ' ft') +
                _iNote('Each 1 hPa below standard = +30 ft &nbsp;&middot;&nbsp; Each 1 hPa above = -30 ft'));
        }

        function showDADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            const is = n.isaDev >= 0 ? '+' : '', ds = n.daDiff >= 0 ? '+' : '';
            const daColor = n.da > n.elev + 2000 ? 'var(--warn)' : 'var(--accent)';
            _openInfoModal('Density Altitude',
                _iRow('Pressure Altitude', n.pa + ' ft') +
                _iRow('ISA Temp at PA', n.isaTemp + '\u00b0C') +
                _iRow('Actual OAT', n.temp + '\u00b0C') +
                _iRow('ISA Deviation', is + n.isaDev + '\u00b0C', n.isaDev > 0 ? 'var(--warn)' : '#32d74b') +
                '<div style="margin-top:14px;font-size:11px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('ISA Temp = 15 - (2 x PA / 1000)\n        = 15 - (2 x ' + n.pa + ' / 1000) = ' + n.isaTemp + 'C\n\nDA = PA + 120 x (OAT - ISA)\nDA = ' + n.pa + ' + 120 x (' + n.temp + ' - ' + n.isaTemp + ')\nDA = ' + n.pa + ' ' + ds + n.daDiff) +
                _iResult('Density Altitude', n.da + ' ft', daColor) +
                _iNote(n.isaDev > 0
                    ? 'ISA+' + n.isaDev + '\u00b0C warmer than standard \u2014 less dense air, performance degraded.'
                    : 'ISA' + n.isaDev + '\u00b0C cooler than standard \u2014 denser air, better performance.'));
        }

        function showISADetail() {
            const n = _getAtmoNumbers();
            if (!n) { if (typeof showToast === 'function') showToast('Load an airport first'); return; }
            const s = n.isaDev >= 0 ? '+' : '';
            const color = n.isaDev > 5 ? 'var(--warn)' : n.isaDev < -5 ? '#0a84ff' : '#32d74b';
            _openInfoModal('ISA Deviation',
                _iRow('Pressure Altitude', n.pa + ' ft') +
                _iRow('Actual OAT', n.temp + '\u00b0C') +
                '<div style="margin-top:14px;font-size:11px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;">Formula</div>' +
                _iFormula('ISA Temp = 15 - (2 x PA / 1000)\n        = 15 - (2 x ' + n.pa + ' / 1000)\n        = ' + n.isaTemp + 'C\n\nISA Dev = OAT - ISA Temp\n        = ' + n.temp + ' - ' + n.isaTemp + ' = ' + s + n.isaDev + 'C') +
                _iResult('ISA Deviation', s + n.isaDev + '\u00b0C', color) +
                _iNote('ISA: 15\u00b0C at sea level, -2\u00b0C per 1,000 ft.<br>' +
                    (n.isaDev > 0 ? 'ISA+' + n.isaDev + ' \u2014 warmer than standard. Higher DA, reduced performance.'
                    : n.isaDev < 0 ? 'ISA' + n.isaDev + ' \u2014 cooler than standard. Denser air, better performance.'
                    : 'ISA+0 \u2014 exactly standard conditions.')));
        }
