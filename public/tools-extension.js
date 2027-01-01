/**
 * METAR GO - Tools Extension
 * Modular tools system for aviation calculations and references
 */

// ============================================================================
// TOOLS EXTENSION STATE & NAVIGATION
// ============================================================================

let toolsExtensionState = {
    isOpen: false,
    currentTool: null,
    previousTab: 'tools',
    isFullScreen: false,
    view: 'tools'   // 'tools' (tool grid), 'learn' (Learn grid), 'resources' (My Resources) or 'briefing' — set by openToolsExtension
};

// Great Circle map state
let gcMapInstance  = null;
let gcArcLayer     = null;
let gcFromMarker   = null;
let gcToMarker     = null;

/**
 * Toggle full-screen mode (mobile optimization)
 */
function toggleFullScreen() {
    const panel = document.getElementById('tools-extension-panel');
    const header = document.querySelector('.header'); // Main app header
    const bottomNav = document.querySelector('.bottom-nav'); // Main app navigation
    const fullscreenBtn = document.getElementById('fullscreen-toggle');
    const fullscreenIcon = document.getElementById('fullscreen-icon');
    const extensionHeader = document.getElementById('tools-extension-header');
    const toolsMenu = document.getElementById('tools-menu');
    
    toolsExtensionState.isFullScreen = !toolsExtensionState.isFullScreen;
    
    if (toolsExtensionState.isFullScreen) {
        // Enter full-screen mode
        document.body.classList.add('fullscreen-mode');
        
        if (panel) {
            panel.style.position = 'fixed';
            panel.style.top = '0';
            panel.style.left = '0';
            panel.style.right = '0';
            panel.style.bottom = '0';
            panel.style.zIndex = '9999';
            panel.style.background = 'var(--bg)';
            panel.style.overflowY = 'auto';
            panel.style.WebkitOverflowScrolling = 'touch'; // Smooth scrolling on iOS
            
            // ONLY add safe area padding in full-screen mode
            panel.style.paddingTop = 'env(safe-area-inset-top)';
            panel.style.paddingBottom = 'calc(env(safe-area-inset-bottom) + 20px)';
            panel.style.paddingLeft = 'max(16px, env(safe-area-inset-left))';
            panel.style.paddingRight = 'max(16px, env(safe-area-inset-right))';
        }
        
        // Hide main app header/nav if they exist
        if (header) header.style.display = 'none';
        if (bottomNav) bottomNav.style.display = 'none';
        
        // Update extension header for full-screen
        if (extensionHeader) {
            extensionHeader.style.position = 'sticky';
            extensionHeader.style.top = '0';
            extensionHeader.style.background = 'var(--bg)';
            extensionHeader.style.zIndex = '100';
            extensionHeader.style.paddingTop = '12px';
            extensionHeader.style.paddingBottom = '12px';
            // No negative margins - let it sit naturally with safe area padding
        }
        
        // Add top margin to content to prevent header overlap
        if (toolsMenu) {
            toolsMenu.style.marginTop = '0'; // Header already has margin-bottom from HTML
        }
        
        // Change icon to exit full-screen
        if (fullscreenIcon) fullscreenIcon.textContent = '✕';
        
        console.log('Entered full-screen mode with safe area support');
    } else {
        // Exit full-screen mode
        document.body.classList.remove('fullscreen-mode');
        
        if (panel) {
            panel.style.position = '';
            panel.style.top = '';
            panel.style.left = '';
            panel.style.right = '';
            panel.style.bottom = '';
            panel.style.zIndex = '';
            panel.style.background = '';
            panel.style.overflowY = '';
            panel.style.WebkitOverflowScrolling = '';
            
            // Remove safe area padding when exiting full-screen
            panel.style.paddingTop = '';
            panel.style.paddingBottom = '';
            panel.style.paddingLeft = '';
            panel.style.paddingRight = '';
        }
        
        // Restore main app header/nav
        if (header) header.style.display = '';
        if (bottomNav) bottomNav.style.display = '';
        
        // Restore extension header
        if (extensionHeader) {
            extensionHeader.style.position = '';
            extensionHeader.style.top = '';
            extensionHeader.style.background = '';
            extensionHeader.style.zIndex = '';
            extensionHeader.style.paddingTop = '';
            extensionHeader.style.paddingBottom = '';
        }
        
        // Remove top margin from content
        if (toolsMenu) {
            toolsMenu.style.marginTop = '';
        }
        
        // Change icon back to full-screen
        if (fullscreenIcon) fullscreenIcon.textContent = '⛶';
        
        console.log('Exited full-screen mode');
    }
}

/**
 * Show/hide full-screen button based on screen size
 */
function updateFullScreenButtonVisibility() {
    const fullscreenBtn = document.getElementById('fullscreen-toggle');
    if (fullscreenBtn) {
        // Show on mobile (screen width < 768px), hide on desktop
        const isMobile = window.innerWidth < 768;
        fullscreenBtn.style.display = isMobile ? 'block' : 'none';
    }
}

// Initialize full-screen button visibility on load and resize
window.addEventListener('resize', updateFullScreenButtonVisibility);
document.addEventListener('DOMContentLoaded', updateFullScreenButtonVisibility);

/**
 * Disable horizontal scrolling on main app elements
 */
function disableHorizontalScroll() {
    // Disable horizontal scrolling on tabs
    const tabs = document.querySelector('.tabs');
    if (tabs) {
        tabs.style.overflowX = 'hidden';
    }
    
    // Disable horizontal scrolling on quick select row
    const quickSelect = document.querySelector('.quick-select-row');
    if (quickSelect) {
        quickSelect.style.overflowX = 'hidden';
    }
    
    // Disable horizontal scrolling on meteogram containers
    const meteogramContainers = document.querySelectorAll('.meteogram-container');
    meteogramContainers.forEach(container => {
        container.style.overflowX = 'hidden';
    });
    
    console.log('Horizontal scrolling disabled');
}

/**
 * Re-enable horizontal scrolling on main app elements
 */
function enableHorizontalScroll() {
    // Re-enable horizontal scrolling on tabs
    const tabs = document.querySelector('.tabs');
    if (tabs) {
        tabs.style.overflowX = 'auto';
    }
    
    // Re-enable horizontal scrolling on quick select row
    const quickSelect = document.querySelector('.quick-select-row');
    if (quickSelect) {
        quickSelect.style.overflowX = 'auto';
    }
    
    // Re-enable horizontal scrolling on meteogram containers
    const meteogramContainers = document.querySelectorAll('.meteogram-container');
    meteogramContainers.forEach(container => {
        container.style.overflowX = 'auto';
    });
    
    console.log('Horizontal scrolling re-enabled');
}

/**
 * Open the tools extension panel
 */
let _toolsOpening = false;
function openToolsExtension(view) {
    console.log('Opening tools extension...', view || 'tools');
    toolsExtensionState.view = (view === 'resources' || view === 'briefing' || view === 'learn') ? view : 'tools';

    // Keep main tools tab visible (don't hide it)
    const toolsTab = document.getElementById('tab-tools');
    const toolsExtension = document.getElementById('tools-extension-panel');
    
    console.log('toolsTab:', toolsTab);
    console.log('toolsExtension:', toolsExtension);
    
    if (toolsTab && toolsExtension) {
        // Disable horizontal scrolling on main app
        disableHorizontalScroll();
        
        // Keep the tools tab visible (don't hide or remove active class)
        
        // Show the extension panel as an overlay
        toolsExtension.style.display = 'block';
        toolsExtension.classList.add('active');
        
        // Position as overlay on top of tools tab
        toolsExtension.style.position = 'fixed';
        toolsExtension.style.top = '0';
        toolsExtension.style.left = '0';
        toolsExtension.style.right = '0';
        toolsExtension.style.bottom = '0';
        toolsExtension.style.zIndex = '3000';
        toolsExtension.style.background = 'var(--bg)';
        toolsExtension.style.overflowY = 'auto';
        toolsExtension.style.WebkitOverflowScrolling = 'touch';
        
        // Add safe area padding for iPhone notch/dynamic island
        toolsExtension.style.paddingTop = 'env(safe-area-inset-top)';
        toolsExtension.style.paddingBottom = 'env(safe-area-inset-bottom)';
        toolsExtension.style.paddingLeft = 'max(16px, env(safe-area-inset-left))';
        toolsExtension.style.paddingRight = 'max(16px, env(safe-area-inset-right))';
        
        toolsExtensionState.isOpen = true;
        toolsExtensionState.previousTab = 'tools';
        toolsExtensionState.isFullScreen = false;
        
        // Show the tools menu by default
        _toolsOpening = true;
        try { showToolsMenu(); } finally { _toolsOpening = false; }
        
        // Hide full-screen button (not needed in overlay mode)
        const fullscreenBtn = document.getElementById('fullscreen-toggle');
        if (fullscreenBtn) {
            fullscreenBtn.style.display = 'none';
        }
        
        console.log('Extension opened successfully as overlay');
    } else {
        console.error('Elements not found!');
        if (!toolsTab) console.error('tab-tools not found');
        if (!toolsExtension) console.error('tools-extension-panel not found');
    }
}

/**
 * Close the tools extension panel and return to main tools tab
 */
function closeToolsExtension() {
    console.log('Closing tools extension...');
    
    // Exit full-screen mode if active
    if (toolsExtensionState.isFullScreen) {
        toggleFullScreen();
    }
    
    const toolsTab = document.getElementById('tab-tools');
    const toolsExtension = document.getElementById('tools-extension-panel');
    
    if (toolsTab && toolsExtension) {
        // Re-enable horizontal scrolling on main app
        enableHorizontalScroll();
        
        // Hide the extension panel and reset overlay styling
        toolsExtension.style.display = 'none';
        toolsExtension.classList.remove('active');
        
        // Reset overlay positioning
        toolsExtension.style.position = '';
        toolsExtension.style.top = '';
        toolsExtension.style.left = '';
        toolsExtension.style.right = '';
        toolsExtension.style.bottom = '';
        toolsExtension.style.zIndex = '';
        toolsExtension.style.background = '';
        toolsExtension.style.overflowY = '';
        toolsExtension.style.WebkitOverflowScrolling = '';
        
        // Reset safe area padding
        toolsExtension.style.paddingTop = '';
        toolsExtension.style.paddingBottom = '';
        toolsExtension.style.paddingLeft = '';
        toolsExtension.style.paddingRight = '';
        
        // Tools tab is already visible, no need to show it
        
        toolsExtensionState.isOpen = false;
        toolsExtensionState.currentTool = null;
        toolsExtensionState.isFullScreen = false;

        // Clean up Morse tones, abbreviations scroll listener and back-to-top button
        _leaveToolCleanup();
        _learnSync();
        
        console.log('Extension closed, overlay removed');
    }
}

/**
 * Show the tools menu (main extension view)
 */
// Stop anything a tool left running (Morse tones, the abbreviations back-to-top button).
function _leaveToolCleanup() {
    try { stopMorse(); } catch (e) { /* Morse not loaded */ }
    try { da40Unload(); } catch (e) { /* DA40 not loaded */ }
    const aeroRoot = document.getElementById('aero-root');
    if (aeroRoot?._aeroScrollCleanup) { aeroRoot._aeroScrollCleanup(); }
    document.getElementById('aero-top-btn')?.remove();
}

// With Learn as its own tab, #learn-menu lives in #tab-learn and always stays shown there.
function _learnSync() {
    const lm = document.getElementById('learn-menu');
    if (lm && lm.closest('#tab-learn')) lm.style.display = 'block';
}

function showToolsMenu() {
    // 5.62.0: back from a DA40 system returns to the systems grid first; from the grid it leaves the tool as usual
    if (!_toolsOpening && toolsExtensionState.currentTool === 'da40' && typeof da40InViewer === 'function' && da40InViewer()) { da40ShowGrid(); return; }
    _leaveToolCleanup();
    // Back from a Learn tool when Learn is a tab: close the panel, the Learn tab's grid is right behind it
    if (!_toolsOpening && toolsExtensionState.view === 'learn' && document.querySelector('#tab-learn #learn-menu')) {
        toolsExtensionState.currentTool = null;
        document.querySelectorAll('.tool-view').forEach(v => v.style.display = 'none');
        closeToolsExtension();
        return;
    }
    const menu = document.getElementById('tools-menu');
    const learn = document.getElementById('learn-menu');
    const resources = document.getElementById('my-resources-panel');
    const briefing = document.getElementById('briefing-panel');
    const toolViews = document.querySelectorAll('.tool-view');

    toolViews.forEach(v => v.style.display = 'none');
    toolsExtensionState.currentTool = null;

    // The tool grid, My Resources, and Pre-Flight Briefing are separate top-level
    // views, each reached from its own box on the Tools page. Show the one we were
    // opened for.
    const view = toolsExtensionState.view || 'tools';
    if (menu)      menu.style.display      = view === 'tools'     ? 'block' : 'none';
    if (learn)     learn.style.display     = view === 'learn'     ? 'block' : 'none';
    if (resources) resources.style.display = view === 'resources' ? 'block' : 'none';
    if (briefing)  briefing.style.display  = view === 'briefing'  ? 'block' : 'none';

    if (view === 'resources' && typeof loadMyResources === 'function') loadMyResources();
    if (view === 'briefing'  && typeof renderBriefing   === 'function') renderBriefing();
    if (view === 'learn') _learnBestBadges();

    updateExtensionHeader(
        view === 'resources' ? 'My Resources' :
        view === 'briefing'  ? 'Pre-Flight Briefing' :
        view === 'learn'     ? 'Learn' : 'Aviation Tools', false);
}

/**
 * Open a specific tool
 */
function openTool(toolName) {
    // Learn as a tab: the cards sit on the page, the tool itself opens in the panel
    if (!toolsExtensionState.isOpen && typeof openToolsExtension === 'function') openToolsExtension(document.querySelector('#learn-menu .tool-card[data-tool-id="' + toolName + '"]') ? 'learn' : 'tools');
    const menu = document.getElementById('tools-menu');
    const toolView = document.getElementById(`tool-${toolName}`);
    
    if (menu && toolView) {
        menu.style.display = 'none';
        const learnMenu = document.getElementById('learn-menu');
        if (learnMenu) learnMenu.style.display = 'none';
        const resources = document.getElementById('my-resources-panel');
        if (resources) resources.style.display = 'none';
        const briefing = document.getElementById('briefing-panel');
        if (briefing) briefing.style.display = 'none';

        // Hide all tool views
        document.querySelectorAll('.tool-view').forEach(view => {
            view.style.display = 'none';
        });
        
        // Show selected tool
        toolView.style.display = 'block';
        toolsExtensionState.currentTool = toolName;
        
        // Update header with tool name
        const toolTitles = {
            'unit-converter': 'Unit Converter',
            'great-circle': 'Great Circle Distance',
            'abbreviations': 'Aviation Abbreviations',
            'weather-terms': 'Present Weather Terms',
            'e6b-calculator': 'E6B Flight Computer',
            'e6b-trainer': 'E6B Trainer (UND)',
            'morse-trainer': 'Morse Code Trainer',
            'crosswind': 'Crosswind Calculator',
            'airspace-mins': 'US Airspace',
            'training-area': 'Training Area',
            'holding-entry': 'Holding Trainer',
            'vor-trainer': 'VOR / CDI Trainer',
            'da40': 'DA40 3D',
            'metar-decoder': 'METAR Decoder'
        };
        updateExtensionHeader(toolTitles[toolName] || 'Tool', true);
        _learnSync();
        
        // Initialize specific tools
        if (toolName === 'unit-converter') {
            updateUnitSelectors(); // Initialize with default units
        } else if (toolName === 'weather-terms') {
            displayAllWeatherTerms(); // Show all terms by default
        } else if (toolName === 'abbreviations') {
            openAbbreviations(); // Load the abbreviations database
        } else if (toolName === 'e6b-calculator') {
            calcE6B(); // Initialize E6B calculations
        } else if (toolName === 'e6b-trainer') {
            openUNDE6B(); // Load UND E6B trainer
        } else if (toolName === 'morse-trainer') {
            initMorseTrainer();
        } else if (toolName === 'crosswind') {
            cwInit();
        } else if (toolName === 'great-circle') {
            gcInitMap();
        } else if (toolName === 'airspace-mins') {
            initAirspace();
        } else if (toolName === 'training-area') {
            init160Rule();
        } else if (toolName === 'holding-entry') {
            initHoldTrainer();
        } else if (toolName === 'vor-trainer') {
            initVorTrainer();
        } else if (toolName === 'da40') {
            initDa40();
        } else if (toolName === 'metar-decoder') {
            initMetarDecoder();
        }
    }
}

/**
 * Update the extension header
 */
function updateExtensionHeader(title, showBackButton) {
    const headerTitle = document.getElementById('extension-header-title');
    const backToMenuBtn = document.getElementById('back-to-menu-btn');
    
    if (headerTitle) {
        headerTitle.textContent = title;
    }
    
    // Show/hide back button with opacity transition
    if (backToMenuBtn) {
        if (showBackButton) {
            backToMenuBtn.style.opacity = '1';
            backToMenuBtn.style.pointerEvents = 'auto';
        } else {
            backToMenuBtn.style.opacity = '0';
            backToMenuBtn.style.pointerEvents = 'none';
        }
    }
}

// ============================================================================
// UNIT CONVERTER TOOL
// ============================================================================

const unitConversions = {
    // Distance
    distance: {
        nm: { label: 'Nautical Miles (NM)', toMeters: 1852 },
        sm: { label: 'Statute Miles (SM)', toMeters: 1609.344 },
        km: { label: 'Kilometers (km)', toMeters: 1000 },
        m: { label: 'Meters (m)', toMeters: 1 },
        ft: { label: 'Feet (ft)', toMeters: 0.3048 }
    },
    // Altitude (same as distance but different context)
    altitude: {
        ft: { label: 'Feet (ft)', toMeters: 0.3048 },
        m: { label: 'Meters (m)', toMeters: 1 },
        fl: { label: 'Flight Level (FL)', toMeters: 30.48 }  // FL = ft/100
    },
    // Temperature
    temperature: {
        c: { label: 'Celsius (°C)' },
        f: { label: 'Fahrenheit (°F)' },
        k: { label: 'Kelvin (K)' }
    },
    // Speed
    speed: {
        kts: { label: 'Knots (kt)', toMPS: 0.514444 },
        mph: { label: 'Miles/Hour (mph)', toMPS: 0.44704 },
        kph: { label: 'Kilometers/Hour (km/h)', toMPS: 0.277778 },
        mps: { label: 'Meters/Second (m/s)', toMPS: 1 },
        fpm: { label: 'Feet/Minute (fpm)', toMPS: 0.00508 }
    },
    // Pressure
    pressure: {
        hpa: { label: 'Hectopascals (hPa)', toHPA: 1 },
        inhg: { label: 'Inches Mercury (inHg)', toHPA: 33.8639 },
        mb: { label: 'Millibars (mb)', toHPA: 1 },
        psi: { label: 'PSI (lb/in²)', toHPA: 68.9476 }
    },
    // Fuel Volume
    fuelVolume: {
        usgal: { label: 'US Gallons (gal)', short: 'US gal', toLiters: 3.78541 },
        impgal: { label: 'Imperial Gallons (gal)', short: 'imp gal', toLiters: 4.54609 },
        liter: { label: 'Liters (L)', toLiters: 1 },
        quart: { label: 'Quarts (qt)', toLiters: 0.946353 }
    },
    // Weight (for fuel and cargo)
    weight: {
        lbs: { label: 'Pounds (lbs)', toKG: 0.453592 },
        kg: { label: 'Kilograms (kg)', toKG: 1 },
        tons: { label: 'Tons (US)', short: 't (US)', toKG: 907.185 },
        mt: { label: 'Metric Tons (t)', toKG: 1000 }
    },
    // Fuel Flow
    fuelFlow: {
        gph: { label: 'Gallons/Hour (GPH)', toLPH: 3.78541 },
        lph: { label: 'Liters/Hour (L/h)', toLPH: 1 },
        pph: { label: 'PPH (Avgas 6.0 lb/gal)', short: 'PPH', toLPH: 3.78541 / 6.0 }  // Avgas 6.0 lb per US gal
    },
    // Energy
    energy: {
        j: { label: 'Joules (J)', toJoules: 1 },
        kj: { label: 'Kilojoules (kJ)', toJoules: 1000 },
        mj: { label: 'Megajoules (MJ)', toJoules: 1000000 },
        cal: { label: 'Calories (cal)', toJoules: 4.184 },
        kcal: { label: 'Kilocalories (kcal)', toJoules: 4184 },
        wh: { label: 'Watt-hours (Wh)', toJoules: 3600 },
        kwh: { label: 'Kilowatt-hours (kWh)', toJoules: 3600000 },
        btu: { label: 'BTU (British Thermal Unit)', short: 'BTU', toJoules: 1055.06 },
        ftlb: { label: 'Foot-pounds (ft·lb)', toJoules: 1.35582 }
    },
    // Power
    power: {
        w: { label: 'Watts (W)', toWatts: 1 },
        kw: { label: 'Kilowatts (kW)', toWatts: 1000 },
        mw: { label: 'Megawatts (MW)', toWatts: 1000000 },
        hp: { label: 'Horsepower (hp)', toWatts: 745.7 },
        ps: { label: 'Metric Horsepower (PS)', toWatts: 735.5 },
        btuh: { label: 'BTU/Hour (BTU/h)', toWatts: 0.293071 },
        ftlbs: { label: 'Foot-pounds/sec (ft·lb/s)', toWatts: 1.35582 }
    }
};

function convertUnit() {
    const category = document.getElementById('conv-category').value;
    const inputValue = parseFloat(document.getElementById('conv-input').value);
    const fromUnit = document.getElementById('conv-from').value;
    const toUnit = document.getElementById('conv-to').value;
    const resultEl = document.getElementById('conv-result');
    
    if (isNaN(inputValue)) {
        resultEl.textContent = '-- --';
        delete resultEl.dataset.raw;
        return;
    }
    
    let result;
    
    if (category === 'distance' || category === 'altitude') {
        const toMeters = unitConversions[category][fromUnit].toMeters;
        const fromMeters = unitConversions[category][toUnit].toMeters;
        result = (inputValue * toMeters) / fromMeters;
    } else if (category === 'temperature') {
        result = convertTemperature(inputValue, fromUnit, toUnit);
    } else if (category === 'speed') {
        const toMPS = unitConversions.speed[fromUnit].toMPS;
        const fromMPS = unitConversions.speed[toUnit].toMPS;
        result = (inputValue * toMPS) / fromMPS;
    } else if (category === 'pressure') {
        const toHPA = unitConversions.pressure[fromUnit].toHPA;
        const fromHPA = unitConversions.pressure[toUnit].toHPA;
        result = (inputValue * toHPA) / fromHPA;
    } else if (category === 'fuelVolume') {
        const toLiters = unitConversions.fuelVolume[fromUnit].toLiters;
        const fromLiters = unitConversions.fuelVolume[toUnit].toLiters;
        result = (inputValue * toLiters) / fromLiters;
    } else if (category === 'weight') {
        const toKG = unitConversions.weight[fromUnit].toKG;
        const fromKG = unitConversions.weight[toUnit].toKG;
        result = (inputValue * toKG) / fromKG;
    } else if (category === 'fuelFlow') {
        const toLPH = unitConversions.fuelFlow[fromUnit].toLPH;
        const fromLPH = unitConversions.fuelFlow[toUnit].toLPH;
        result = (inputValue * toLPH) / fromLPH;
    } else if (category === 'energy') {
        const toJoules = unitConversions.energy[fromUnit].toJoules;
        const fromJoules = unitConversions.energy[toUnit].toJoules;
        result = (inputValue * toJoules) / fromJoules;
    } else if (category === 'power') {
        const toWatts = unitConversions.power[fromUnit].toWatts;
        const fromWatts = unitConversions.power[toUnit].toWatts;
        result = (inputValue * toWatts) / fromWatts;
    }
    
    // Format result
    resultEl.dataset.raw = String(result);   // unrounded value, used by swapUnits
    const toDef = unitConversions[category][toUnit];
    if (category === 'altitude' && toUnit === 'fl') {
        resultEl.textContent = 'FL' + String(Math.round(result)).padStart(3, '0');
        return;
    }
    const lab = toDef.label, ab = /\(([^)]+)\)\s*$/.exec(lab);
    const unitLabel = toDef.short || (ab ? ab[1] : lab);
    const absR = Math.abs(result);
    let numTxt;
    if (absR === 0) numTxt = '0';
    else if (absR < 0.001) numTxt = result.toPrecision(3);
    else {
        // temperatures keep 2 decimals up to 1000 so -273.15 stays exact
        const decimals = absR < 10 ? 3 : absR < 100 ? 2 : absR < 1000 ? (category === 'temperature' ? 2 : 1) : 0;
        numTxt = result.toFixed(decimals);
        if (numTxt.indexOf('.') >= 0) numTxt = numTxt.replace(/0+$/, '').replace(/\.$/, '');
        if (numTxt === '-0') numTxt = '0';
    }
    resultEl.textContent = numTxt + ' ' + unitLabel;
}

function convertTemperature(value, from, to) {
    let celsius;
    
    // Convert to Celsius first
    if (from === 'c') celsius = value;
    else if (from === 'f') celsius = (value - 32) * 5/9;
    else if (from === 'k') celsius = value - 273.15;
    
    // Convert from Celsius to target
    if (to === 'c') return celsius;
    else if (to === 'f') return celsius * 9/5 + 32;
    else if (to === 'k') return celsius + 273.15;
}

function updateUnitSelectors() {
    const category = document.getElementById('conv-category').value;
    const fromSelect = document.getElementById('conv-from');
    const toSelect = document.getElementById('conv-to');
    
    fromSelect.innerHTML = '';
    toSelect.innerHTML = '';
    
    const units = unitConversions[category];
    for (let unit in units) {
        fromSelect.innerHTML += `<option value="${unit}">${units[unit].label}</option>`;
        toSelect.innerHTML += `<option value="${unit}">${units[unit].label}</option>`;
    }
    
    // Set different defaults for to/from
    if (toSelect.options.length > 1) {
        toSelect.selectedIndex = 1;
    }
    
    convertUnit();
}


/**
 * Swap the FROM and TO unit selectors, and move the result into the input
 */
function swapUnits() {
    const fromSelect = document.getElementById('conv-from');
    const toSelect   = document.getElementById('conv-to');
    const inputEl    = document.getElementById('conv-input');
    const resultEl   = document.getElementById('conv-result');

    // Swap unit selections
    const prevFrom = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value   = prevFrom;

    // If there is a numeric result, move it into the input field
    const rawVal   = resultEl.dataset.raw;
    const resultText = resultEl.textContent || '';
    const numMatch   = resultText.match(/^-?[\d.]+(?:e-?\d+)?/i);
    if (rawVal !== undefined && isFinite(+rawVal) && inputEl.value !== '') {
        inputEl.value = +(+rawVal).toPrecision(10);
    } else if (numMatch && inputEl.value !== '') {
        inputEl.value = parseFloat(numMatch[0]);
    }

    // Animate the swap button
    const btn = document.querySelector('button[onclick="swapUnits()"]');
    if (btn) {
        btn.style.transform = 'rotate(180deg)';
        setTimeout(() => { btn.style.transform = ''; }, 300);
    }

    convertUnit();
}

// ============================================================================
// GREAT CIRCLE DISTANCE CALCULATOR
// Depends on: airport-db.js (lookupAirport), Leaflet 1.9.4
// ============================================================================

// Result numbers and the map (the map sits beside the inputs on wide screens, so it is its own block)
function gcSetResult(on) {
    ['gc-result', 'gc-fig'].forEach(id => { const e = document.getElementById(id); if (e) e.style.display = on ? 'block' : 'none'; });
    if (on && gcMapInstance) setTimeout(() => { try { gcMapInstance.invalidateSize(); } catch (e) { /* map not ready */ } }, 80);
}

function gcResolveInput(inputId, nameId) {
    const inputEl = document.getElementById(inputId);
    const nameEl  = document.getElementById(nameId);
    if (!inputEl || !nameEl) return;
    const raw = inputEl.value;
    const val = raw.trim();
    // Input changed: the previous numbers no longer match what is typed
    gcSetResult(false);
    const gcErr = document.getElementById('gc-error');
    if (gcErr) gcErr.style.display = 'none';
    const looksLikeCoords = /^-?\d/.test(val);
    if (!looksLikeCoords) inputEl.value = raw.toUpperCase();
    if (!val) { nameEl.textContent = ''; return; }
    const coordMatch = val.match(/^(-?\d{1,3}(?:\.\d+)?)[,\s]+(-?\d{1,3}(?:\.\d+)?)$/);
    if (coordMatch) {
        const lat = parseFloat(coordMatch[1]);
        const lon = parseFloat(coordMatch[2]);
        if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
            nameEl.textContent = '✓ Coordinates';
            nameEl.style.color = 'var(--success)';
            return;
        }
    }
    if (val.length >= 3) {
        const airport = lookupAirport(val.toUpperCase());
        if (airport && airport.name) {
            const tag = airport.icao ? ` (${airport.icao})` : (airport.iata ? ` (${airport.iata})` : '');
            nameEl.textContent = `✓ ${airport.name}${tag}`;
            nameEl.style.color = 'var(--success)';
        } else {
            nameEl.textContent = '✗ Not found';
            nameEl.style.color = '#ff453a';
        }
    } else {
        nameEl.textContent = '';
    }
}

function gcSwap() {
    const fromEl = document.getElementById('gc-from');
    const toEl   = document.getElementById('gc-to');
    if (!fromEl || !toEl) return;
    const tmp    = fromEl.value;
    fromEl.value = toEl.value;
    toEl.value   = tmp;
    gcResolveInput('gc-from', 'gc-from-name');
    gcResolveInput('gc-to',   'gc-to-name');
}

function calculateGreatCircle() {
    const fromRaw = (document.getElementById('gc-from')?.value || '').trim();
    const toRaw   = (document.getElementById('gc-to')?.value   || '').trim();
    const showError = (msg) => {
        const el = document.getElementById('gc-error');
        if (el) { el.textContent = msg; el.style.display = 'block'; }
        gcSetResult(false);
    };
    const hideError = () => {
        const el = document.getElementById('gc-error');
        if (el) el.style.display = 'none';
    };
    if (!fromRaw || !toRaw) { showError('Enter departure and destination airports or coordinates.'); return; }
    const from = lookupAirport(fromRaw);
    const to   = lookupAirport(toRaw);
    if (!from) { showError(`Could not find airport or parse coordinates: "${fromRaw}"`); return; }
    if (!to)   { showError(`Could not find airport or parse coordinates: "${toRaw}"`);   return; }
    hideError();
    const R    = 6371.0;
    const lat1 = from.lat * Math.PI / 180;
    const lat2 = to.lat   * Math.PI / 180;
    const lon1 = from.lon * Math.PI / 180;
    const lon2 = to.lon   * Math.PI / 180;
    const dLat = lat2 - lat1;
    const dLon = lon2 - lon1;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distKm = R * c;
    const distNM = distKm / 1.852;
    const distMi = distKm / 1.60934;
    if (distNM < 0.05) { showError('Departure and destination are the same'); return; }
    const y1 = Math.sin(dLon)*Math.cos(lat2);
    const x1 = Math.cos(lat1)*Math.sin(lat2) - Math.sin(lat1)*Math.cos(lat2)*Math.cos(dLon);
    const initialBearing = (Math.atan2(y1,x1)*180/Math.PI+360)%360;
    const y2 = Math.sin(-dLon)*Math.cos(lat1);
    const x2 = Math.cos(lat2)*Math.sin(lat1) - Math.sin(lat2)*Math.cos(lat1)*Math.cos(-dLon);
    const finalBearing = (Math.atan2(y2,x2)*180/Math.PI+180)%360;   // reverse azimuth (dest → origin) + 180 = arrival track
    const fmt = (n,d=0) => n.toLocaleString('en-US',{maximumFractionDigits:d});
    const fmtBrg = b => { let v = Math.round(b * 10) / 10; if (v <= 0 || v >= 360) v = 360; return v.toFixed(1).padStart(5, '0') + '°'; };
    document.getElementById('gc-nm').textContent      = fmt(distNM,1);
    document.getElementById('gc-km').textContent      = fmt(distKm,1);
    document.getElementById('gc-mi').textContent      = fmt(distMi,1);
    document.getElementById('gc-initial').textContent = fmtBrg(initialBearing);
    document.getElementById('gc-final').textContent   = fmtBrg(finalBearing);
    const fromLabel = from.icao||from.iata||`${from.lat.toFixed(2)},${from.lon.toFixed(2)}`;
    const toLabel   = to.icao||to.iata||`${to.lat.toFixed(2)},${to.lon.toFixed(2)}`;
    const routeEl = document.getElementById('gc-route-label');
    if (routeEl) routeEl.textContent = `${fromLabel} → ${toLabel}  ·  ${fmt(distNM,1)} NM  ·  Initial ${fmtBrg(initialBearing)}T`;
    gcSetResult(true);
    setTimeout(() => gcRenderMap(from, to, lat1, lon1, lat2, lon2, c), 60);
}

function gcInitMap() {
    if (gcMapInstance) { setTimeout(() => gcMapInstance.invalidateSize(), 80); return; }
    const el = document.getElementById('gc-map');
    if (!el) return;
    if (typeof L === 'undefined') {
        el.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;text-align:center;color:var(--sub-text);font-size:13px;padding:0 16px;">Map unavailable offline</div>';
        el.dataset.noMap = '1';
        return;
    }
    if (el.dataset.noMap) { el.innerHTML = ''; delete el.dataset.noMap; }
    gcMapInstance = L.map('gc-map', { center:[20,100], zoom:2, zoomControl:true, attributionControl:true, worldCopyJump:true });
    addBaseTiles(gcMapInstance);
}

function gcComputeArcPoints(lat1,lon1,lat2,lon2,angDist,n) {
    n = n||100;
    const pts = [];
    const sinD = Math.sin(angDist);
    if (sinD < 1e-10) {
        pts.push([lat1*180/Math.PI, lon1*180/Math.PI]);
        pts.push([lat2*180/Math.PI, lon2*180/Math.PI]);
        return pts;
    }
    for (let i=0; i<=n; i++) {
        const f=i/n;
        const A=Math.sin((1-f)*angDist)/sinD;
        const B=Math.sin(f*angDist)/sinD;
        const x=A*Math.cos(lat1)*Math.cos(lon1)+B*Math.cos(lat2)*Math.cos(lon2);
        const y=A*Math.cos(lat1)*Math.sin(lon1)+B*Math.cos(lat2)*Math.sin(lon2);
        const z=A*Math.sin(lat1)+B*Math.sin(lat2);
        pts.push([Math.atan2(z,Math.sqrt(x*x+y*y))*180/Math.PI, Math.atan2(y,x)*180/Math.PI]);
    }
    for (let i=1; i<pts.length; i++) {
        const diff = pts[i][1]-pts[i-1][1];
        if (diff>180) pts[i][1]-=360;
        if (diff<-180) pts[i][1]+=360;
    }
    return pts;
}

function gcRenderMap(from,to,lat1r,lon1r,lat2r,lon2r,angDist) {
    gcInitMap();
    if (!gcMapInstance) return;
    if (gcArcLayer)   { gcMapInstance.removeLayer(gcArcLayer);   gcArcLayer=null; }
    if (gcFromMarker) { gcMapInstance.removeLayer(gcFromMarker); gcFromMarker=null; }
    if (gcToMarker)   { gcMapInstance.removeLayer(gcToMarker);   gcToMarker=null; }
    gcMapInstance.invalidateSize();
    const arcPts = gcComputeArcPoints(lat1r,lon1r,lat2r,lon2r,angDist);
    gcArcLayer = L.polyline(arcPts,{color:'#0a84ff',weight:2.5,opacity:0.9}).addTo(gcMapInstance);
    const makeIcon = (color) => L.divIcon({
        className:'',
        html:`<div style="width:12px;height:12px;background:${color};border:2.5px solid #fff;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6);"></div>`,
        iconSize:[12,12], iconAnchor:[6,6]
    });
    gcFromMarker = L.marker([from.lat,from.lon],{icon:makeIcon('#0a84ff')})
        .addTo(gcMapInstance)
        .bindTooltip(from.name||`${from.lat.toFixed(4)},${from.lon.toFixed(4)}`,{direction:'top',offset:[0,-8]});
    gcToMarker = L.marker([to.lat,to.lon],{icon:makeIcon('#32d74b')})
        .addTo(gcMapInstance)
        .bindTooltip(to.name||`${to.lat.toFixed(4)},${to.lon.toFixed(4)}`,{direction:'top',offset:[0,-8]});
    try { gcMapInstance.fitBounds(gcArcLayer.getBounds(),{padding:[30,30],maxZoom:8}); }
    catch(e) { gcMapInstance.setView([from.lat,from.lon],4); }
}

// ============================================================================
// WEATHER TERMS DATABASE → see metar-db.js
// ============================================================================



function searchWeatherTerms() {
    const searchInputEl = document.getElementById('wx-search');
    const searchInput = searchInputEl.value.trim().toUpperCase();
    const resultsEl = document.getElementById('wx-results');
    const clearBtn = document.getElementById('wx-clear-btn');
    
    // Show/hide clear button
    if (clearBtn) {
        clearBtn.style.display = searchInputEl.value ? 'block' : 'none';
    }
    
    if (!searchInput) {
        displayAllWeatherTerms();
        return;
    }
    
    // Find matching terms
    // Rank: exact code, code starts-with, code contains, meaning contains, category (stable within a rank)
    const rankOf = item => {
        const code = item.code.toUpperCase();
        if (code === searchInput) return 0;
        if (code.startsWith(searchInput)) return 1;
        if (code.includes(searchInput)) return 2;
        if (item.meaning.toUpperCase().includes(searchInput)) return 3;
        if (item.category.toUpperCase().includes(searchInput)) return 4;
        return -1;
    };
    const ranked = [];
    metarAbbreviations.forEach((item, i) => {
        const r = rankOf(item);
        if (r >= 0) ranked.push({ item, r, i });
    });
    ranked.sort((a, b) => (a.r - b.r) || (a.i - b.i));
    const matches = ranked.map(x => x.item);
    const WX_MAX = 60;
    
    if (matches.length === 0) {
        resultsEl.innerHTML = '<div style="color:var(--sub-text); padding:20px; text-align:center;">No matching weather terms found</div>';
        return;
    }
    
    // Display source link at top
    let html = `
        <div style="margin-bottom:16px; padding:10px; background:#111; border-radius:8px; border:1px solid #2a2a2a;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                <div style="font-size:12px; color:var(--sub-text);">
                    <strong style="color:#e8a020;">${matches.length}</strong> result${matches.length !== 1 ? 's' : ''} found
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button onclick="window.open('https://www.weather.gov/media/wrh/mesowest/metar_decode_key.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#e8a020; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR KEY ↗
                    </button>
                    <button onclick="window.open('/METAR_TAF%20Abbreviations.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#34c759; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR/TAF REF ↗
                    </button>
                </div>
            </div>
        </div>
    `;
    
    matches.slice(0, WX_MAX).forEach(item => {
        html += `
            <div style="background:#111; padding:12px; border-radius:8px; border:1px solid #2a2a2a; margin-bottom:8px;">
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px;">
                    <div style="font-size:14px; font-weight:800; color:#e8a020; font-family:'SF Mono',monospace;">${item.code}</div>
                    <div style="font-size:12px; font-weight:600; color:var(--sub-text); text-transform:uppercase; letter-spacing:0.5px;">${item.category.replace(/_/g, ' ')}</div>
                </div>
                <div style="font-size:12px; color:#fff; line-height:1.5;">${item.meaning}</div>
            </div>
        `;
    });
    if (matches.length > WX_MAX) {
        html += `<div style="text-align:center;padding:20px;color:var(--sub-text);font-size:12px;">Showing ${WX_MAX} of ${matches.length} — refine your search</div>`;
    }
    
    resultsEl.innerHTML = html;
}

function clearWeatherSearch() {
    const searchInput = document.getElementById('wx-search');
    const clearBtn = document.getElementById('wx-clear-btn');
    searchInput.value = '';
    if (clearBtn) {
        clearBtn.style.display = 'none';
    }
    displayAllWeatherTerms();
}

function displayAllWeatherTerms() {
    const resultsEl = document.getElementById('wx-results');
    
    // Group by category
    const grouped = {};
    metarAbbreviations.forEach(item => {
        if (!grouped[item.category]) {
            grouped[item.category] = [];
        }
        grouped[item.category].push(item);
    });
    
    let html = `
        <div style="margin-bottom:16px; padding:10px; background:#111; border-radius:8px; border:1px solid #2a2a2a;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                <div style="font-size:12px; color:var(--sub-text);">METAR weather code reference</div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button onclick="window.open('https://www.weather.gov/media/wrh/mesowest/metar_decode_key.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#e8a020; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR KEY ↗
                    </button>
                    <button onclick="window.open('/METAR_TAF%20Abbreviations.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#34c759; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR/TAF REF ↗
                    </button>
                </div>
            </div>
        </div>
    `;
    
    // Priority categories to show first
    const priorityCategories = [
        'precipitation', 'weather', 'descriptor', 'intensity', 
        'sky_condition', 'cloud', 'visibility', 'wind'
    ];
    
    // Display priority categories
    priorityCategories.forEach(category => {
        if (grouped[category]) {
            const label = categoryLabels[category] || category.toUpperCase();
            html += `<div style="font-size:13px; font-weight:700; color:#e8a020; margin:20px 0 12px 0;">${label}</div>`;
            
            grouped[category].forEach(item => {
                html += `
                    <div style="background:#111; padding:10px; border-radius:8px; margin-bottom:6px; border:1px solid #2a2a2a;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <div style="font-size:13px; font-weight:800; color:#e8a020; font-family:'SF Mono',monospace; min-width:50px;">${item.code}</div>
                            <div style="flex:1;">
                                <div style="font-size:12px; color:#fff;">${item.meaning}</div>
                            </div>
                        </div>
                    </div>
                `;
            });
        }
    });
    
    // Add "Show All Categories" button
    html += `
        <div style="margin-top:20px; text-align:center;">
            <button onclick="displayAllCategories()" class="tool-btn" style="background:#111; border:2px solid #444; color:#e8a020; padding:10px 20px; font-size:12px; font-weight:700;">
                SHOW ALL CATEGORIES ↓
            </button>
        </div>
    `;
    
    resultsEl.innerHTML = html;
}

function displayAllCategories() {
    const resultsEl = document.getElementById('wx-results');
    
    // Group by category
    const grouped = {};
    metarAbbreviations.forEach(item => {
        if (!grouped[item.category]) {
            grouped[item.category] = [];
        }
        grouped[item.category].push(item);
    });
    
    let html = `
        <div style="margin-bottom:16px; padding:10px; background:#111; border-radius:8px; border:1px solid #2a2a2a;">
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                <div style="font-size:12px; color:var(--sub-text);">All weather term categories</div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button onclick="window.open('https://www.weather.gov/media/wrh/mesowest/metar_decode_key.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#e8a020; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR KEY ↗
                    </button>
                    <button onclick="window.open('/METAR_TAF%20Abbreviations.pdf', '_blank')" 
                            class="tool-btn" 
                            style="background:#34c759; border:none; color:#000; padding:4px 8px; font-size:12px; font-weight:700;">
                        METAR/TAF REF ↗
                    </button>
                </div>
            </div>
        </div>
    `;
    
    // Sort categories alphabetically
    const sortedCategories = Object.keys(grouped).sort();
    
    sortedCategories.forEach(category => {
        const label = categoryLabels[category] || category.toUpperCase();
        html += `<div style="font-size:13px; font-weight:700; color:#e8a020; margin:20px 0 12px 0;">${label} (${grouped[category].length})</div>`;
        
        grouped[category].forEach(item => {
            html += `
                <div style="background:#111; padding:10px; border-radius:8px; margin-bottom:6px; border:1px solid #2a2a2a;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <div style="font-size:13px; font-weight:800; color:#e8a020; font-family:'SF Mono',monospace; min-width:50px;">${item.code}</div>
                        <div style="flex:1;">
                            <div style="font-size:12px; color:#fff;">${item.meaning}</div>
                        </div>
                    </div>
                </div>
            `;
        });
    });
    
    // Add button to return to main view
    html += `
        <div style="margin-top:20px; text-align:center;">
            <button onclick="displayAllWeatherTerms()" class="tool-btn" style="background:#111; border:2px solid #444; color:#e8a020; padding:10px 20px; font-size:12px; font-weight:700;">
                ← BACK TO MAIN VIEW
            </button>
        </div>
    `;
    
    resultsEl.innerHTML = html;
}

// ============================================================================
// WEATHER TERMS - SOURCES MENU & GFA VIEWER
// ============================================================================

/**
 * Toggle the sources menu visibility
 */
function toggleSourcesMenu() {
    const menu = document.getElementById('sources-menu');
    if (menu) {
        if (menu.style.display === 'none' || !menu.style.display) {
            menu.style.display = 'block';
        } else {
            menu.style.display = 'none';
        }
    }
}

/**
 * Open the AWC GFA Symbols page in a new window
 */
// ============================================================================
// AEROSEARCH NATIVE — Offline-first Aviation Abbreviations Database
// Replaces external iframe. Fetches 5 Google Sheet sources, caches to
// localStorage (7-day TTL), fully functional offline after first sync.
// ============================================================================

const AERO_SOURCES = {
    faa:    { url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTTZQu_pDVoituFYYch_vc9mxKX2KBt4gzY7HHgYmz8x8KrAGDkh4s5KgIxtdVpq_ZuyG_sUNxaA-u0/pub?output=csv', label: 'FAA'    },
    sofema: { url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQAxE1adAbm_uAC9rK1raBK0Fx9m-dhO8wU9yEb2FziL244tYoovtYSNkGVoLt_R1IXHk2KEC-_AjIb/pub?output=csv',    label: 'SOFEMA' },
    jepp:   { url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRubNpKZskFJkEOA1_UhEbNUY12mYuhANXemM3CzVPH5tivDKDGEUzg_x-RmHURHMjKmLA0TE-FVUvz/pub?output=csv',    label: 'JEPP'   },
    notam:  { url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQdYQqsxvlVosMPZmMm8Wb1U6PnZTToHv1LPjtJlIbp3K-_vXpatwCvXtlH_YDrextjdgbNn9heA2gR/pub?output=csv',    label: 'NOTAM'  },
    g1000:  { url: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSvvDiyd4kJ9BYpogwiNcJv9j9UE1zrCUZL7oJhXRDkFsEw_nR6AhKtoKXfwfRTZcMGCJw3ktz8qa14/pub?output=csv',    label: 'G1000'  },
};

const AERO_KEY_DATA  = 'aerosearch_v2_data';
const AERO_KEY_TS    = 'aerosearch_v2_ts';
const AERO_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days
const AERO_MAX_CARDS = 80;

const AERO_SOURCE_COLORS = {
    FAA:    { bg: '#0a1c30', border: '#0a84ff', text: '#0a84ff' },
    SOFEMA: { bg: '#3a2a00', border: '#ff9f0a', text: '#ff9f0a' },
    JEPP:   { bg: '#2a1a3a', border: '#bf5af2', text: '#bf5af2' },
    NOTAM:  { bg: '#3a1a1a', border: '#ff453a', text: '#ff453a' },
    G1000:  { bg: '#0f2e22', border: '#30d158', text: '#30d158' },
};

let _aeroData        = [];
let _aeroReady       = false;
let _aeroSearchTimer = null;
let _aeroActiveSource = 'all';

// ── Entry point ───────────────────────────────────────────────────────────
function openAbbreviations() {
    const container = document.getElementById('abbrev-content');
    if (!container) return;

    // Always clean up previous listener/button before re-attaching
    const oldRoot = document.getElementById('aero-root');
    if (oldRoot?._aeroScrollCleanup) { oldRoot._aeroScrollCleanup(); }
    document.getElementById('aero-top-btn')?.remove();

    if (!_aeroReady) {
        _aeroReady = true;
        _aeroInjectStyles();
        _aeroInjectUI(container);
        _aeroLoadData(false);
    } else {
        // UI already in DOM — just re-render results
        if (_aeroData.length > 0) _aeroRender();
        // Re-attach scroll listener and back-to-top every open
        _aeroSetupListeners();
    }
}

// ── Inject animation + pill styles once ──────────────────────────────────
function _aeroInjectStyles() {
    if (document.getElementById('aero-styles')) return;
    const s = document.createElement('style');
    s.id = 'aero-styles';
    s.textContent = `
        @keyframes aeroCardIn {
            from { opacity:0; transform:translateY(8px); }
            to   { opacity:1; transform:translateY(0); }
        }
        .aero-pill {
            font-size:12px; font-weight:800; letter-spacing:0.3px;
            padding:5px 11px; border-radius:20px; cursor:pointer;
            text-transform:uppercase; white-space:nowrap;
        }
        .aero-pill:not(.aero-pill-active) { background:transparent !important; color:var(--sub-text) !important; }
        .aero-pill-active { box-shadow:inset 0 0 0 1px currentColor; }
        #aero-search-wrap:focus-within {
            border-color:#0a84ff !important;
            box-shadow:0 0 0 3px rgba(10,132,255,0.15) !important;
        }
    `;
    document.head.appendChild(s);
}

// ── Build UI skeleton ─────────────────────────────────────────────────────
function _aeroInjectUI(container) {
    const sourcePills = Object.values(AERO_SOURCES).map(s => {
        const c = AERO_SOURCE_COLORS[s.label];
        return `<button class="aero-pill" data-source="${s.label}"
                    style="background:${c.bg};border:1px solid ${c.border};color:${c.text};"
                    onclick="_aeroSetSource('${s.label}',this)">${s.label}</button>`;
    }).join('');

    container.innerHTML = `
    <div id="aero-root" style="display:flex;flex-direction:column;gap:0;">

        <!-- ── STICKY HEADER ── always visible, correct background -->
        <div id="aero-header"
             style="position:sticky;top:0;z-index:20;
                    background:var(--bg);
                    padding:0 0 6px;
                    transition:padding 0.25s;">

            <!-- Search bar — always visible -->
            <div id="aero-search-wrap"
                 style="display:flex;align-items:center;background:#111;
                        border:2px solid #444;border-radius:12px;padding:4px 10px;
                        margin-bottom:8px;transition:border-color 0.2s,box-shadow 0.2s;">
                <span style="font-size:14px;margin-right:6px;opacity:0.4;">⌕</span>
                <input id="aero-input" type="text"
                       placeholder="Search acronyms or definitions…"
                       autocomplete="off" autocorrect="off" spellcheck="false"
                       style="flex:1;border:none;background:transparent;color:#fff;
                              font-size:15px;font-weight:500;padding:9px 0;outline:none;"
                       oninput="_aeroOnInput()" />
                <button id="aero-clear" onclick="_aeroClear()"
                        style="display:none;border:none;background:none;color:var(--sub-text);
                               font-size:18px;padding:4px 6px;cursor:pointer;line-height:1;">×</button>
            </div>

            <!-- Collapsible filters -->
            <div id="aero-filters"
                 style="overflow:hidden;max-height:120px;
                        transition:max-height 0.3s ease,opacity 0.3s ease;
                        opacity:1;">

                <!-- Source pills -->
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                    <button class="aero-pill aero-pill-active" data-source="all"
                            style="background:#1a1600;border:2px solid #e8a020;color:#e8a020;"
                            onclick="_aeroSetSource('all',this)">All</button>
                    ${sourcePills}
                </div>

                <!-- Mode + Sort -->
                <div style="display:flex;gap:8px;margin-bottom:6px;">
                    <select id="aero-mode"
                            style="flex:1;background:#111;border:2px solid #444;border-radius:8px;
                                   color:#fff;font-size:12px;font-weight:600;padding:8px 10px;
                                   cursor:pointer;outline:none;" onchange="_aeroRender()">
                        <option value="contains">Contains</option>
                        <option value="starts">Starts with</option>
                        <option value="exact">Exact match</option>
                    </select>
                    <select id="aero-sort"
                            style="flex:1;background:#111;border:2px solid #444;border-radius:8px;
                                   color:#fff;font-size:12px;font-weight:600;padding:8px 10px;
                                   cursor:pointer;outline:none;" onchange="_aeroRender()">
                        <option value="default">Original order</option>
                        <option value="az">A → Z</option>
                        <option value="za">Z → A</option>
                    </select>
                </div>
            </div><!-- /#aero-filters -->

            <!-- Count + sync -->
            <div style="display:flex;justify-content:space-between;align-items:center;
                        padding:0 2px;margin-top:2px;">
                <div id="aero-count" style="font-size:12px;color:var(--sub-text);font-weight:600;"></div>
                <div style="display:flex;align-items:center;gap:8px;">
                    <div id="aero-sync-info" style="font-size:12px;color:var(--sub-text);"></div>
                    <button id="aero-sync-btn" onclick="_aeroLoadData(true)"
                            style="font-size:12px;color:#e8a020;background:none;border:none;
                                   cursor:pointer;padding:2px 0;font-weight:700;">↻ Sync</button>
                </div>
            </div>
        </div><!-- /#aero-header -->

        <!-- Results list -->
        <div id="aero-results" style="display:flex;flex-direction:column;gap:8px;padding-bottom:60px;">
            <div style="text-align:center;padding:40px 0;">
                <div style="width:28px;height:28px;border:3px solid #333;border-top-color:#e8a020;
                            border-radius:50%;animation:spin 0.9s linear infinite;margin:0 auto 12px;"></div>
                <div style="font-size:12px;color:var(--sub-text);">Loading databases…</div>
            </div>
        </div>

    </div>`;

    setTimeout(_aeroSetupListeners, 120);
}

function _aeroSetupListeners() {
    document.getElementById('aero-input')?.focus();

    // Restore saved default search mode
    let savedMode = 'contains';
    try { savedMode = localStorage.getItem('aero_default_mode') || 'contains'; } catch (e) { /* storage blocked */ }
    const modeEl = document.getElementById('aero-mode');
    if (modeEl) modeEl.value = savedMode;

    // Offset sticky header below tools-extension-header
    const toolsHdr = document.getElementById('tools-extension-header');
    const aeroHdr  = document.getElementById('aero-header');
    if (toolsHdr && aeroHdr) {
        const hdrH = toolsHdr.offsetHeight + 16;
        aeroHdr.style.top = hdrH + 'px';
    }

    // Inject back-to-top button into body (position:fixed needs body parent)
    let topBtn = document.getElementById('aero-top-btn');
    if (!topBtn) {
        topBtn = document.createElement('button');
        topBtn.id = 'aero-top-btn';
        topBtn.onclick = () => {
            topBtn.style.opacity = '0';
            topBtn.style.pointerEvents = 'none';
            topBtn.style.transform = 'translateY(8px)';
            _aeroScrollTop();
        };
        topBtn.textContent = '↑';
        topBtn.style.cssText = `position:fixed;bottom:max(28px,env(safe-area-inset-bottom));
            left:20px;width:40px;height:40px;border-radius:12px;
            background:#1c1c1e;border:1px solid #444;color:#0a84ff;
            font-size:18px;font-weight:700;cursor:pointer;z-index:3100;
            opacity:0;pointer-events:none;
            transition:opacity 0.2s,transform 0.2s;
            transform:translateY(8px);
            display:flex;align-items:center;justify-content:center;`;
        document.body.appendChild(topBtn);
    }

    // Scroll-driven: filter collapse + back-to-top visibility
    const scrollEl = document.getElementById('tools-extension-panel');
    if (!scrollEl) return;
    let _aeroLastScrollY = 0;
    let _aeroFiltersVisible = true;

    function _aeroOnScroll() {
        const sy    = scrollEl.scrollTop;
        const going = sy - _aeroLastScrollY;
        _aeroLastScrollY = sy;

        if (going > 0 && sy > 60 && _aeroFiltersVisible) {
            _aeroFiltersVisible = false;
            const f = document.getElementById('aero-filters');
            if (f) { f.style.maxHeight = '0'; f.style.opacity = '0'; }
        }
        if ((going < 0 || sy < 30) && !_aeroFiltersVisible) {
            _aeroFiltersVisible = true;
            const f = document.getElementById('aero-filters');
            if (f) { f.style.maxHeight = '120px'; f.style.opacity = '1'; }
        }

        const btn = document.getElementById('aero-top-btn');
        if (btn) {
            if (sy > 200) {
                btn.style.opacity = '1';
                btn.style.pointerEvents = 'auto';
                btn.style.transform = 'translateY(0)';
            } else {
                btn.style.opacity = '0';
                btn.style.pointerEvents = 'none';
                btn.style.transform = 'translateY(8px)';
            }
        }
    }

    scrollEl.addEventListener('scroll', _aeroOnScroll, { passive: true });

    // Store cleanup — called on every close and reopen
    const root = document.getElementById('aero-root');
    if (root) root._aeroScrollCleanup = () => {
        scrollEl.removeEventListener('scroll', _aeroOnScroll);
        document.getElementById('aero-top-btn')?.remove();
    };
}


// ── Source filter ─────────────────────────────────────────────────────────
function _aeroScrollTop() {
    const el = document.getElementById('tools-extension-panel');
    if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
}

function _aeroSetSource(source, el) {
    _aeroActiveSource = source;
    document.querySelectorAll('.aero-pill').forEach(p => {
        p.classList.remove('aero-pill-active');
    });
    el.classList.add('aero-pill-active');
    _aeroRender();
}

function _aeroOnInput() {
    const val = document.getElementById('aero-input')?.value || '';
    const clearBtn = document.getElementById('aero-clear');
    if (clearBtn) clearBtn.style.display = val ? 'block' : 'none';
    clearTimeout(_aeroSearchTimer);
    _aeroSearchTimer = setTimeout(_aeroRender, 150);
}

function _aeroClear() {
    const inp = document.getElementById('aero-input');
    if (inp) { inp.value = ''; inp.focus(); }
    const clearBtn = document.getElementById('aero-clear');
    if (clearBtn) clearBtn.style.display = 'none';
    _aeroRender();
}

// ── Data loading ──────────────────────────────────────────────────────────
async function _aeroLoadData(forceRefresh) {
    if (!forceRefresh) {
        try {
            const ts     = parseInt(localStorage.getItem(AERO_KEY_TS) || '0');
            const cached = localStorage.getItem(AERO_KEY_DATA);
            if (cached && ts > 0 && (Date.now() - ts) < AERO_CACHE_TTL) {
                _aeroData = JSON.parse(cached);
                _aeroUpdateSyncInfo(ts, false);
                _aeroRender();
                return;
            }
        } catch(e) {}
    }

    if (!navigator.onLine) {
        try {
            const cached = localStorage.getItem(AERO_KEY_DATA);
            const ts     = parseInt(localStorage.getItem(AERO_KEY_TS) || '0');
            if (cached) {
                _aeroData = JSON.parse(cached);
                _aeroUpdateSyncInfo(ts, true);
                _aeroRender();
                return;
            }
        } catch(e) {}
        _aeroShowError('No cached data. Connect to the internet to download the database.');
        return;
    }

    _aeroShowLoading();
    _aeroUpdateSyncBtn('Syncing…', true);

    const keys    = Object.keys(AERO_SOURCES);
    const results = await Promise.allSettled(keys.map(k => _aeroFetchSource(k)));

    let loaded = [];
    results.forEach(r => { if (r.status === 'fulfilled') loaded = loaded.concat(r.value); });

    if (loaded.length === 0) {
        try {
            const cached = localStorage.getItem(AERO_KEY_DATA);
            const ts = parseInt(localStorage.getItem(AERO_KEY_TS) || '0');
            if (cached) {
                _aeroData = JSON.parse(cached);
                _aeroUpdateSyncInfo(ts, true);
                _aeroRender();
                _aeroUpdateSyncBtn('↻ Sync', false);
                return;
            }
        } catch(e) {}
        _aeroShowError('Could not load databases. Check your connection and tap ↻ Sync to retry.');
        _aeroUpdateSyncBtn('↻ Sync', false);
        return;
    }

    _aeroData = loaded;
    try {
        localStorage.setItem(AERO_KEY_DATA, JSON.stringify(loaded));
        localStorage.setItem(AERO_KEY_TS, String(Date.now()));
    } catch(e) { console.warn('[AeroSearch] Cache write failed:', e); }

    _aeroUpdateSyncInfo(Date.now(), false);
    _aeroUpdateSyncBtn('↻ Sync', false);
    _aeroRender();
}

async function _aeroFetchSource(key) {
    const src = AERO_SOURCES[key];
    const res  = await fetch(src.url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    const rows = _aeroParseCSV(text, src.label);
    if (!rows.length) throw new Error('no rows');
    return rows;
}

function _aeroParseCSV(text, sourceLabel) {
    const rows = [];
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        const cols = [];
        let val = '', inQ = false;
        for (let j = 0; j < line.length; j++) {
            const c = line[j];
            if (c === '"') {
                if (inQ && line[j+1] === '"') { val += '"'; j++; }
                else inQ = !inQ;
            } else if (c === ',' && !inQ) { cols.push(val.trim()); val = ''; }
            else val += c;
        }
        cols.push(val.trim());
        if (cols.length >= 2 && cols[0]) {
            rows.push({
                acronym:  _aeroClean(cols[0]),
                meaning:  _aeroClean(cols[1]),
                category: _aeroClean(cols[2]) || 'General',
                source:   sourceLabel,
            });
        }
    }
    return rows;
}

function _aeroClean(s) {
    if (!s) return '';
    s = s.trim();
    if (s.startsWith('"') && s.endsWith('"')) s = s.slice(1,-1).trim();
    return s;
}

// ── Render results ────────────────────────────────────────────────────────
function _aeroRender() {
    const resultsEl = document.getElementById('aero-results');
    const countEl   = document.getElementById('aero-count');
    if (!resultsEl) return;

    const term = (document.getElementById('aero-input')?.value || '').trim().toLowerCase();
    const mode = document.getElementById('aero-mode')?.value  || 'contains';
    const sort = document.getElementById('aero-sort')?.value  || 'default';

    let items = _aeroData.slice();

    if (_aeroActiveSource !== 'all') items = items.filter(i => i.source === _aeroActiveSource);

    if (term) {
        items = items.filter(i => {
            const a = i.acronym.toLowerCase();
            const m = i.meaning.toLowerCase();
            if (mode === 'starts') return a.startsWith(term);
            if (mode === 'exact')  return a === term;
            return a.includes(term) || m.includes(term);
        });
    }

    // Best match first: exact acronym, acronym starts with, acronym contains, then definition only.
    if (term && sort === 'default') {
        const rank = i => { const a = i.acronym.toLowerCase(); return a === term ? 0 : a.startsWith(term) ? 1 : a.includes(term) ? 2 : 3; };
        items = items.map((it, n) => [rank(it), n, it]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
    }
    if (sort === 'az') items.sort((a,b) => a.acronym.localeCompare(b.acronym));
    else if (sort === 'za') items.sort((a,b) => b.acronym.localeCompare(a.acronym));

    if (countEl) countEl.innerHTML = items.length > 0
        ? `<span style="color:#e8a020;font-weight:800;">${items.length}</span> results`
        : '0 results';

    if (items.length === 0) {
        resultsEl.innerHTML = `
            <div style="text-align:center;padding:50px 20px;">
                <div style="font-size:36px;opacity:0.3;margin-bottom:12px;">⌕</div>
                <div style="color:var(--sub-text);font-size:14px;font-weight:600;">No results</div>
                <div style="color:var(--sub-text);font-size:12px;margin-top:4px;">
                    ${term ? 'Try a different term or search mode' : 'Select a database to browse'}
                </div>
            </div>`;
        return;
    }

    const frag    = document.createDocumentFragment();
    const display = items.slice(0, AERO_MAX_CARDS);

    display.forEach((item, idx) => {
        const c = AERO_SOURCE_COLORS[item.source] || AERO_SOURCE_COLORS.FAA;

        let meaningHTML = _aeroEsc(item.meaning);
        let acronymHTML = _aeroEsc(item.acronym);
        if (term && mode === 'contains') {
            const rx = new RegExp(`(${_aeroEscRx(term)})`, 'gi');
            const hl = '<mark style="background:rgba(232,160,32,0.2);color:#e8a020;border-radius:2px;padding:0 2px;">$1</mark>';
            meaningHTML = meaningHTML.replace(rx, hl);
            acronymHTML = acronymHTML.replace(rx, hl);
        }

        const card = document.createElement('div');
        card.style.cssText = `background:#111;border:2px solid #333;border-radius:12px;
                              padding:14px 16px;animation:aeroCardIn 0.25s ease both;`;
        card.style.animationDelay = `${Math.min(idx * 0.025, 0.5)}s`;
        card.innerHTML = `
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
                <div style="font-family:monospace;font-weight:800;font-size:15px;
                            color:#fff;line-height:1.3;word-break:break-all;">${acronymHTML}</div>
                <span class="aero-tag" style="flex-shrink:0;font-size:12px;font-weight:800;letter-spacing:0.5px;
                             text-transform:uppercase;padding:3px 9px;border-radius:6px;
                             background:${c.bg};border:1px solid ${c.border};color:${c.text};">
                    ${item.source}
                </span>
            </div>
            <div style="margin-top:7px;font-size:13px;line-height:1.55;color:rgba(255,255,255,0.8);">
                ${meaningHTML}
            </div>
            ${item.category && item.category !== 'General'
                ? `<div style="display:inline-block;margin-top:8px;font-size:12px;font-weight:700;
                               color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;
                               padding:2px 7px;border:1px solid #444;border-radius:5px;">
                       ${_aeroEsc(item.category)}
                   </div>`
                : ''}`;
        frag.appendChild(card);
    });

    resultsEl.innerHTML = '';
    resultsEl.appendChild(frag);

    if (items.length > AERO_MAX_CARDS) {
        const hint = document.createElement('div');
        hint.style.cssText = 'text-align:center;padding:20px;color:var(--sub-text);font-size:12px;';
        hint.textContent = `Showing ${AERO_MAX_CARDS} of ${items.length} — refine your search`;
        resultsEl.appendChild(hint);
    }
}

// ── UI helpers ────────────────────────────────────────────────────────────
function _aeroShowLoading() {
    const el = document.getElementById('aero-results');
    if (el) el.innerHTML = `
        <div style="text-align:center;padding:40px 0;">
            <div style="width:28px;height:28px;border:3px solid #333;border-top-color:#e8a020;
                        border-radius:50%;animation:spin 0.9s linear infinite;margin:0 auto 12px;"></div>
            <div style="font-size:12px;color:var(--sub-text);">Syncing databases…</div>
        </div>`;
}

function _aeroShowError(msg) {
    const el = document.getElementById('aero-results');
    if (el) el.innerHTML = `
        <div style="text-align:center;padding:40px 20px;">
            <div style="font-size:32px;margin-bottom:12px;">📡</div>
            <div style="color:#ff453a;font-size:13px;font-weight:700;margin-bottom:8px;">Couldn't load the lists</div>
            <div style="color:var(--sub-text);font-size:12px;line-height:1.6;">${msg}</div>
        </div>`;
    const c = document.getElementById('aero-count');
    if (c) c.textContent = '';
}

function _aeroUpdateSyncInfo(ts, isStale) {
    const el = document.getElementById('aero-sync-info');
    if (!el || !ts) return;
    const mins = Math.round((Date.now() - ts) / 60000);
    const age  = mins < 2    ? 'just now'
               : mins < 60   ? `${mins}m ago`
               : mins < 1440 ? `${Math.round(mins/60)}h ago`
               : `${Math.round(mins/1440)}d ago`;
    el.innerHTML = isStale
        ? `<span style="color:#ff9f0a;">⚠ Offline · cached ${age}</span>`
        : `<span style="color:var(--sub-text);">Synced ${age}</span>`;
}

function _aeroUpdateSyncBtn(label, disabled) {
    const btn = document.getElementById('aero-sync-btn');
    if (!btn) return;
    btn.textContent = label;
    btn.style.opacity       = disabled ? '0.4' : '1';
    btn.style.pointerEvents = disabled ? 'none' : 'auto';
}

function _aeroEsc(s)   { return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function _aeroEscRx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }

// ============================================================================
// E6B FLIGHT COMPUTER
// ============================================================================

function calcE6B() {
    const uQnh  = document.getElementById('unitQnh').value;
    const uTemp = document.getElementById('unitTemp').value;
    document.getElementById('e6bAlt').placeholder  = "0";
    document.getElementById('e6bQnh').placeholder  = (uQnh === 'inhg') ? "29.92" : "1013";
    document.getElementById('e6bTemp').placeholder = (uTemp === 'f') ? "59" : "15";
    document.getElementById('e6bDew').placeholder  = (uTemp === 'f') ? "50" : "10";

    let alt     = parseFloat(document.getElementById('e6bAlt').value) || 0;
    let ias     = parseFloat(document.getElementById('e6bIas').value) || 0;
    let rawQnh  = parseFloat(document.getElementById('e6bQnh').value);
    let rawTemp = parseFloat(document.getElementById('e6bTemp').value);
    let rawDew  = parseFloat(document.getElementById('e6bDew').value);

    const altBlank  = document.getElementById('e6bAlt').value.trim() === '';
    const qnhBlank  = document.getElementById('e6bQnh').value.trim() === '';
    const tempBlank = isNaN(rawTemp);
    const allBlank  = altBlank && qnhBlank && tempBlank;
    if (isNaN(rawQnh))  rawQnh  = (uQnh === 'inhg') ? 29.92 : 1013.25;
    if (isNaN(rawTemp)) rawTemp = (uTemp === 'f') ? 59 : 15;
    // Plausible altimeter settings only: hPa 600-1100, inHg 17.7-32.5
    const qnhOk = uQnh === 'inhg' ? (rawQnh >= 17.7 && rawQnh <= 32.5) : (rawQnh >= 600 && rawQnh <= 1100);
    if (allBlank || !qnhOk) {
        ['resPA', 'resISA', 'resDA', 'resTAS', 'resCloud', 'resFrz'].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.innerText = '--'; el.style.color = ''; }
        });
        return;
    }

    let qnhHpa = uQnh === 'inhg' ? rawQnh * 33.8639 : rawQnh;
    let tempC  = uTemp === 'f' ? (rawTemp - 32) * 5/9 : rawTemp;
    let dewC   = isNaN(rawDew) ? null : (uTemp === 'f' ? (rawDew - 32) * 5/9 : rawDew);

    // Pressure altitude from the altimeter setting (standard-atmosphere formula, as NWS uses), not the 30 ft/hPa rule
    const pa      = alt + 145366.45 * (1 - Math.pow(qnhHpa / 1013.25, 0.190284));
    const isaTemp = 15 - (2 * (pa / 1000));
    const da      = pa + 120 * (tempC - isaTemp);
    const tas     = ias * (1 + ((pa / 1000) * 0.02));   // rule of thumb: +2 % per 1,000 ft pressure altitude (approx.)
    let cloudBase = "--", freezingLvl = "--";
    if (dewC !== null) { cloudBase = `${Math.max(0, Math.round(((tempC - dewC) / 2.5) * 1000))} ft`; }
    if (!tempBlank) { freezingLvl = tempC > 0 ? `${Math.round(alt + (tempC / 2) * 1000)} ft` : "Surface"; }

    const paEl = document.getElementById('resPA');
    if (paEl) paEl.innerText = `${Math.round(pa)} ft`;

    const isaDev = tempC - isaTemp;
    const isaEl  = document.getElementById('resISA');
    if (isaEl) {
        const sign = isaDev >= 0 ? '+' : '';
        isaEl.innerText = `${sign}${isaDev.toFixed(1)}°C`;
        isaEl.style.color = Math.abs(isaDev) > 15 ? 'var(--warn)' : 'var(--text)';
    }

    document.getElementById('resDA').innerText    = `${Math.round(da)} ft`;
    document.getElementById('resTAS').innerText   = `${Math.round(tas)} kt`;
    document.getElementById('resCloud').innerText = cloudBase;
    document.getElementById('resFrz').innerText   = freezingLvl;
    const daEl = document.getElementById('resDA');
    daEl.style.color = da > alt + 2000 ? "var(--warn)" : "#e8a020";

    // Also sync TAS into wind triangle TAS field if blank
    if (ias > 0 && !document.getElementById('wtTas').value) {
        document.getElementById('wtTas').value = Math.round(tas);
        calcWindTriangle();
    }
}

// ============================================================================
// E6B AUTOFILL
// ============================================================================

function e6bAutofillCurrent() {
    // Read from the globally available METAR state in core.js scope
    const m   = (typeof lastMetarObj !== 'undefined') ? lastMetarObj : null;
    const stn = (typeof stationData  !== 'undefined') ? stationData  : null;
    const icao = document.getElementById('icao')?.value?.trim().toUpperCase() || '';

    if (!m) {
        e6bShowStatus('No METAR loaded — search an airport first.');
        return;
    }

    // Temp / dewpoint
    const tempC = m.temperature?.value;
    const dewC  = m.dewpoint?.value;
    // QNH
    const altRaw = m.altimeter?.value;
    const altUnit = (altRaw != null && altRaw < 200) ? 'inhg' : 'hpa';
    // Elevation → use as indicated altitude (unknown stays blank: not 0 ft)
    const elev = stn?.elevation_ft;

    const uQnh  = document.getElementById('unitQnh');
    const uTemp = document.getElementById('unitTemp');
    if (uQnh && altRaw != null) uQnh.value = altUnit;
    if (uTemp) uTemp.value = 'c';

    // Anything the data does not have is left blank (no 0 ft / NaN QNH), and the pilot is told
    const num = x => (typeof x === 'number' && isFinite(x));
    const missing = [];
    document.getElementById('e6bAlt').value  = num(Number(elev)) && elev != null ? Math.round(elev) : '';
    if (!(num(Number(elev)) && elev != null)) missing.push('elevation');
    document.getElementById('e6bQnh').value  = num(altRaw) ? (altUnit === 'inhg' ? parseFloat(altRaw).toFixed(2) : Math.round(altRaw)) : '';
    if (!num(altRaw)) missing.push('QNH');
    document.getElementById('e6bTemp').value = num(tempC) ? tempC : '';
    if (!num(tempC)) missing.push('temperature');
    document.getElementById('e6bDew').value  = num(dewC) ? dewC : '';
    if (!num(dewC)) missing.push('dew point');
    if (missing.length) e6bShowStatus(`No current data for: ${missing.join(', ')} — enter it by hand.`);

    // Update button label
    const lbl = document.getElementById('e6bAutofillLabel');
    if (lbl) lbl.textContent = `Filled from ${icao || 'current airport'}`;

    calcE6B();
}

function e6bCustomFill() {
    const row = document.getElementById('e6bCustomRow');
    if (row) row.style.display = row.style.display === 'none' ? 'block' : 'none';
}

async function e6bFetchCustom() {
    const input  = document.getElementById('e6bCustomIcao');
    const status = document.getElementById('e6bCustomStatus');
    const icao   = input?.value?.trim().toUpperCase();
    if (!icao || icao.length < 3) { if (status) status.textContent = 'Enter a valid ICAO code.'; return; }
    if (status) status.textContent = 'Fetching…';

    try {
        const [metarRes, stnRes] = await Promise.all([
            fetch(`/api/weather?type=metar&station=${icao}`).then(r => r.json()),
            fetch(`/api/weather?type=station&station=${icao}`).then(r => r.json())
        ]);

        const m   = metarRes?.value || metarRes;
        const stn = stnRes;
        if (!m || m.error) { if (status) status.textContent = `No METAR found for ${icao}.`; return; }

        const tempC  = m.temperature?.value;
        const dewC   = m.dewpoint?.value;
        const altRaw = m.altimeter?.value;
        const altUnit = (altRaw !== null && altRaw < 200) ? 'inhg' : 'hpa';
        const elev   = stn?.elevation_ft ?? 0;

        const uQnh  = document.getElementById('unitQnh');
        const uTemp = document.getElementById('unitTemp');
        if (uQnh)  uQnh.value  = altUnit;
        if (uTemp) uTemp.value = 'c';

        if (elev    != null) document.getElementById('e6bAlt').value  = Math.round(elev);
        if (altRaw  != null) document.getElementById('e6bQnh').value  = altUnit === 'inhg' ? parseFloat(altRaw).toFixed(2) : Math.round(altRaw);
        if (tempC   != null) document.getElementById('e6bTemp').value = tempC;
        if (dewC    != null) document.getElementById('e6bDew').value  = dewC;

        if (status) status.textContent = `✓ Filled from ${icao}`;
        const lbl = document.getElementById('e6bAutofillLabel');
        if (lbl) lbl.textContent = `Filled from ${icao}`;
        document.getElementById('e6bCustomRow').style.display = 'none';
        calcE6B();
    } catch(err) {
        if (status) status.textContent = 'Fetch failed — check connection.';
    }
}

function e6bWindFill() {
    const wind = (typeof currentWind !== 'undefined') ? currentWind : null;
    if (!wind || wind.none || (!wind.spd && wind.dir === 0)) return;
    // METAR wind direction is TRUE — the wind triangle works in true, so use it as is.
    // VRB has no direction: leave the field for the pilot to fill.
    if (typeof wind.dir !== 'number' || !isFinite(wind.dir)) {   // VRB or not reported (null must not become 0°)
        document.getElementById('wtWindDir').value = '';
        document.getElementById('wtWindSpd').value = wind.spd || 0;
        if (typeof e6bShowStatus === 'function') e6bShowStatus(wind.dir === 'VRB' ? 'Wind is variable (VRB): enter a direction' : 'Wind direction not reported: enter a direction');
        return;
    }
    const trueDir = ((Number(wind.dir) % 360) + 360) % 360;
    document.getElementById('wtWindDir').value = Math.round(trueDir) || 360;
    document.getElementById('wtWindSpd').value = wind.spd || 0;
    calcWindTriangle();
}

function e6bShowStatus(msg) {
    const status = document.getElementById('e6bCustomStatus');
    const row    = document.getElementById('e6bCustomRow');
    if (row)    row.style.display = 'block';
    if (status) { status.textContent = msg; status.style.color = 'var(--warn)'; }
}

// ============================================================================
// WIND TRIANGLE CALCULATOR
// ============================================================================

// ============================================================================
// WIND TRIANGLE CALCULATOR
// ============================================================================

/**
 * Parse mag var from user text: "14W" → -14, "3E" → +3, "-14" → -14, "14" → +14
 * Convention: East = positive (East is least), West = negative (West is best)
 */
function parseMagVar(str) {
    if (!str) return 0;
    const s = str.toString().trim().toUpperCase();
    const m = s.match(/^([+-]?\d+(?:\.\d+)?)\s*([EW]?)$/);
    if (!m) return 0;
    let val = parseFloat(m[1]);
    if (m[2] === 'W') val = -Math.abs(val);
    if (m[2] === 'E') val =  Math.abs(val);
    return isNaN(val) ? 0 : val;
}

function wtMcChanged() {
    const mc  = parseFloat(document.getElementById('wtMc').value);
    const mv  = parseMagVar(document.getElementById('wtMagVar').value);
    if (!isNaN(mc)) {
        // TC = MC + variation  (East +, West -)
        const tc = ((mc + mv) % 360 + 360) % 360;
        document.getElementById('wtCourse').value = Math.round(tc);
    }
    calcWindTriangle();
}

function wtTcChanged() {
    const tc = parseFloat(document.getElementById('wtCourse').value);
    const mv = parseMagVar(document.getElementById('wtMagVar').value);
    if (!isNaN(tc)) {
        // MC = TC - variation
        const mc = ((tc - mv) % 360 + 360) % 360;
        document.getElementById('wtMc').value = Math.round(mc);
    }
    calcWindTriangle();
}

async function wtFillMagVar() {
    const stn  = (typeof stationData !== 'undefined') ? stationData : null;
    const note = document.getElementById('wtMagVarNote');

    if (!stn) {
        if (note) note.innerHTML = '⚠️ No airport loaded — search an airport first, then tap Airport ↓.';
        return;
    }

    const icao = document.getElementById('icao')?.value?.trim().toUpperCase() || 'Airport';
    let mv = stn.magnetic_variation;

    // AVWX sometimes omits magnetic_variation — fall back to NOAA WMM API
    if (mv == null && stn.latitude != null && stn.longitude != null) {
        if (note) note.innerHTML = `⏳ Fetching declination for ${icao} from NOAA…`;
        try {
            const url  = `https://www.ngdc.noaa.gov/geomag-web/calculators/calculateDeclination?lat1=${stn.latitude}&lon1=${stn.longitude}&resultFormat=json`;
            const res  = await fetch(url);
            const data = await res.json();
            const raw  = data?.result?.[0]?.declination;
            if (raw != null) mv = parseFloat(parseFloat(raw).toFixed(1));
        } catch(e) {
            if (note) note.innerHTML = `⚠️ NOAA lookup failed. Enter manually, e.g. <b style="color:var(--sub-text);">14W</b> or <b style="color:var(--sub-text);">3E</b>.`;
            return;
        }
    }

    if (mv == null) {
        if (note) note.innerHTML = `⚠️ No mag var data for ${icao}. Enter manually, e.g. <b style="color:var(--sub-text);">14W</b>.`;
        return;
    }

    const dir     = mv >= 0 ? 'E' : 'W';
    const display = `${Math.abs(mv).toFixed(1)}${dir}`;
    document.getElementById('wtMagVar').value = display;

    if (note) note.innerHTML = `<b style="color:#32d74b;">✓ ${icao}:</b> ${Math.abs(mv).toFixed(1)}° ${dir} — ${mv >= 0 ? 'East is least (MC = TC − var, so TC &gt; MC)' : 'West is best (MC = TC + var, so TC &lt; MC)'}`;

    // Sync MC from TC if TC is set, else TC from MC
    const tc = parseFloat(document.getElementById('wtCourse').value);
    const mc = parseFloat(document.getElementById('wtMc').value);
    if (!isNaN(tc)) {
        document.getElementById('wtMc').value = Math.round(((tc - mv) % 360 + 360) % 360);
    } else if (!isNaN(mc)) {
        document.getElementById('wtCourse').value = Math.round(((mc + mv) % 360 + 360) % 360);
    }
    calcWindTriangle();
}

// Called whenever the mag var field is edited — keep MC↔TC in sync
function wtMagVarChanged() {
    const mv = parseMagVar(document.getElementById('wtMagVar').value);
    const tc = parseFloat(document.getElementById('wtCourse').value);
    const mc = parseFloat(document.getElementById('wtMc').value);
    if (!isNaN(tc)) {
        document.getElementById('wtMc').value = Math.round(((tc - mv) % 360 + 360) % 360);
    } else if (!isNaN(mc)) {
        document.getElementById('wtCourse').value = Math.round(((mc + mv) % 360 + 360) % 360);
    }
    calcWindTriangle();
}



function calcWindTriangle() {
    const tc  = parseFloat(document.getElementById('wtCourse').value);
    const tas = parseFloat(document.getElementById('wtTas').value);
    const wd  = parseFloat(document.getElementById('wtWindDir').value);
    const ws  = parseFloat(document.getElementById('wtWindSpd').value);
    const mv  = parseMagVar(document.getElementById('wtMagVar').value);

    const hdgEl = document.getElementById('resHdg');
    const mhEl  = document.getElementById('resMh');
    const gsEl  = document.getElementById('resGs');
    const wcaEl = document.getElementById('resWca');
    const weEl  = document.getElementById('resWe');
    const xwEl  = document.getElementById('resXw');

    const clearAll = () => [hdgEl,mhEl,gsEl,wcaEl,weEl,xwEl].forEach(el => { if (el) { el.innerText = '--'; el.style.fontSize = ''; } });

    if (isNaN(tc) || isNaN(tas) || isNaN(wd) || isNaN(ws) || tas <= 0) {
        clearAll();
        wtDrawSvg(null);
        return;
    }

    const toRad = d => d * Math.PI / 180;
    const toDeg = r => r * 180 / Math.PI;

    // ── Correct WCA formula ──
    // sin(WCA) = (WS / TAS) × sin(WD − TC)
    // Positive WCA → heading is RIGHT of track (into right-side wind) ✓
    const sinWca = (ws / tas) * Math.sin(toRad(wd - tc));

    if (Math.abs(sinWca) > 1) {
        // Wind too strong for TAS — no solution
        clearAll();
        if (hdgEl) { hdgEl.innerText = 'Wind ≥ TAS: no solution'; hdgEl.style.color = '#ff453a'; hdgEl.style.fontSize = '13px'; }
        wtDrawSvg(null);
        return;
    }

    const wca = toDeg(Math.asin(sinWca));
    const hdg = ((tc + wca) % 360 + 360) % 360;
    const mh  = ((hdg - mv)  % 360 + 360) % 360;

    // GS via vector sum of TAS-heading and wind
    const hdgRad = toRad(hdg);
    const wdRad  = toRad(wd);
    const gsx = Math.sin(hdgRad) * tas - Math.sin(wdRad) * ws;  // wind blows FROM wd
    const gsy = Math.cos(hdgRad) * tas - Math.cos(wdRad) * ws;
    const gs  = Math.sqrt(gsx * gsx + gsy * gsy);

    // Wind effect and crosswind
    const effect = gs - tas;
    const xw     = ws * Math.sin(toRad(wd - tc));   // + = from right

    // ── Results ──
    if (hdgEl) { hdgEl.style.fontSize = ''; hdgEl.innerText = `${((Math.round(hdg) % 360) || 360).toString().padStart(3,'0')}°T`; hdgEl.style.color = '#e8a020'; }
    if (mhEl)  { mhEl.innerText  = `${((Math.round(mh) % 360) || 360).toString().padStart(3,'0')}°M`;  mhEl.style.color  = '#e8a020'; }
    if (gsEl)  { gsEl.innerText  = `${Math.round(gs)} kt`; gsEl.style.color = '#32d74b'; }
    if (wcaEl) {
        const s = wca >= 0 ? '+' : '';
        wcaEl.innerText = Math.abs(wca) < 0.05 ? '0°' : `${s}${wca.toFixed(1)}° (${wca >= 0 ? 'R' : 'L'})`;
        wcaEl.style.color = '#ff453a';
    }
    if (weEl) {
        const s = effect >= 0 ? '+' : '';
        weEl.innerText = Math.round(effect) === 0 ? '0 kt' : `${s}${Math.round(effect)} kt (${effect >= 0 ? 'tailwind' : 'headwind'})`;
        weEl.style.color = effect >= 0 ? '#32d74b' : '#ff453a';
    }
    if (xwEl) {
        const xwAbs = Math.abs(xw);
        xwEl.innerText = xwAbs < 0.05 ? '0 kt' : `${xwAbs.toFixed(1)} kt ${xw > 0 ? 'from R' : 'from L'}`;
        xwEl.style.color = xwAbs > tas * 0.15 ? '#ff453a' : 'var(--sub-text)';
    }

    wtDrawSvg({ tc, hdg, tas, wd, ws, gs, wca });
}

function wtDrawSvg(d) {
    const svg = document.getElementById('wtSvg');
    if (!svg) return;

    if (!d) {
        svg.innerHTML = `<text x="110" y="118" text-anchor="middle" style="fill:var(--sub-text)"
            font-size="12" font-family="monospace">Enter values above</text>`;
        return;
    }

    const cx = 110, cy = 112, R = 88;
    const toRad = deg => deg * Math.PI / 180;

    // Scale so the longest of TAS or GS fits at ~80% of R
    const maxSpd = Math.max(d.tas, d.gs, 1);
    const scale  = (R * 0.80) / maxSpd;

    // SVG direction helper: North = up (-y), East = right (+x)
    const vec = (deg, len) => ({
        x: cx + Math.sin(toRad(deg)) * len * scale,
        y: cy - Math.cos(toRad(deg)) * len * scale
    });

    // Key points
    // Origin → TAS along HDG
    const P1 = vec(d.hdg, d.tas);
    // From P1 → wind vector (wind blows FROM wd, so vector points TOWARD wd+180)
    const wToDir = (d.wd + 180) % 360;
    const P2 = {
        x: P1.x + Math.sin(toRad(wToDir)) * d.ws * scale,
        y: P1.y - Math.cos(toRad(wToDir)) * d.ws * scale
    };
    // P2 should ≈ vec(d.tc, d.gs) — the ground velocity endpoint

    const arrowHead = (x2, y2, x1, y1, color, size = 7) => {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const a1x = x2 - size * Math.cos(angle - 0.42);
        const a1y = y2 - size * Math.sin(angle - 0.42);
        const a2x = x2 - size * Math.cos(angle + 0.42);
        const a2y = y2 - size * Math.sin(angle + 0.42);
        return `<polygon points="${x2},${y2} ${a1x},${a1y} ${a2x},${a2y}" fill="${color}"/>`;
    };

    // Compass ticks
    let ticks = '';
    for (let i = 0; i < 36; i++) {
        const a = toRad(i * 10);
        const inner = i % 9 === 0 ? R - 12 : i % 3 === 0 ? R - 8 : R - 4;
        ticks += `<line x1="${cx + Math.sin(a)*inner}" y1="${cy - Math.cos(a)*inner}"
                        x2="${cx + Math.sin(a)*R}"     y2="${cy - Math.cos(a)*R}"
                        stroke="#2a2a2a" stroke-width="${i % 9 === 0 ? 1.5 : 0.7}"/>`;
    }

    // Cardinal labels
    const cards = [['N',0],['E',90],['S',180],['W',270]];
    const cardHtml = cards.map(([l,deg]) => {
        const lR = R - 20;
        return `<text x="${cx + Math.sin(toRad(deg))*lR}" y="${cy - Math.cos(toRad(deg))*lR + 4}"
                      text-anchor="middle" fill="#8e8e93" font-size="9" font-family="monospace" font-weight="700">${l}</text>`;
    }).join('');

    // Wind-from tick on compass ring
    const wfx1 = cx + Math.sin(toRad(d.wd)) * (R - 2);
    const wfy1 = cy - Math.cos(toRad(d.wd)) * (R - 2);
    const wfx2 = cx + Math.sin(toRad(d.wd)) * (R + 7);
    const wfy2 = cy - Math.cos(toRad(d.wd)) * (R + 7);

    // TC dashed guide — extends full diameter
    const tcFar  = vec(d.tc, maxSpd);
    const tcBack = { x: cx - (tcFar.x - cx), y: cy - (tcFar.y - cy) };

    // GS label offset (perpendicular to GS line)
    const gsAngleRad = Math.atan2(P2.x - cx, cy - P2.y); // heading angle in SVG
    const labelOffset = 10;
    const gsLx = (cx + P2.x) / 2 + Math.cos(gsAngleRad + Math.PI/2) * labelOffset;
    const gsLy = (cy + P2.y) / 2 - Math.sin(gsAngleRad + Math.PI/2) * labelOffset;

    svg.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#1e1e1e" stroke-width="1"/>
        ${ticks}
        ${cardHtml}

        <!-- TC dashed guide (green) -->
        <line x1="${tcBack.x}" y1="${tcBack.y}" x2="${tcFar.x}" y2="${tcFar.y}"
              stroke="#32d74b" stroke-width="0.8" stroke-dasharray="4,3" opacity="0.3"/>

        <!-- Wind-from tick (red) on ring -->
        <line x1="${wfx1}" y1="${wfy1}" x2="${wfx2}" y2="${wfy2}"
              stroke="#ff453a" stroke-width="2.5" stroke-linecap="round"/>

        <!-- GS vector: origin → P2 (green, solid) -->
        <line x1="${cx}" y1="${cy}" x2="${P2.x}" y2="${P2.y}"
              stroke="#32d74b" stroke-width="2.5" stroke-linecap="round"/>
        ${arrowHead(P2.x, P2.y, cx, cy, '#32d74b', 9)}

        <!-- TAS / HDG vector: origin → P1 (blue, solid) -->
        <line x1="${cx}" y1="${cy}" x2="${P1.x}" y2="${P1.y}"
              stroke="#0a84ff" stroke-width="2.5" stroke-linecap="round"/>
        ${arrowHead(P1.x, P1.y, cx, cy, '#0a84ff', 9)}

        <!-- Wind vector: P1 → P2 (red, dashed) -->
        <line x1="${P1.x}" y1="${P1.y}" x2="${P2.x}" y2="${P2.y}"
              stroke="#ff453a" stroke-width="2" stroke-linecap="round" stroke-dasharray="5,2.5"/>
        ${arrowHead(P2.x, P2.y, P1.x, P1.y, '#ff453a', 7)}

        <!-- Origin dot -->
        <circle cx="${cx}" cy="${cy}" r="3.5" fill="#666"/>

        <!-- Speed labels -->
        <text x="${(cx+P1.x)/2 + 8}" y="${(cy+P1.y)/2 - 6}"
              fill="#e8a020" font-size="9" font-family="monospace" font-weight="700">${Math.round(d.tas)}kt</text>
        <text x="${(P1.x+P2.x)/2 + 7}" y="${(P1.y+P2.y)/2}"
              fill="#ff453a" font-size="9" font-family="monospace" font-weight="700">${Math.round(d.ws)}kt</text>
        <text x="${gsLx}" y="${gsLy}"
              fill="#32d74b" font-size="9" font-family="monospace" font-weight="700">${Math.round(d.gs)}kt</text>
    `;
}

// ============================================================================
// FUEL ENDURANCE CALCULATOR
// ============================================================================

const FUEL_DENSITY = { avgas: 6.0, jeta: 6.7 }; // lb per US gallon

function getFuelType() {
    let t = 'avgas';
    try { const v = localStorage.getItem('efb_fuel_type'); if (v && FUEL_DENSITY[v]) t = v; } catch (e) {}
    return t;
}

// Inject the fuel-type selector (generated here; index.html is not touched)
function ensureFuelTypeSelector() {
    if (document.getElementById('fuelType')) return;
    const resInp = document.getElementById('fuelRes');
    const anchorRow = resInp && resInp.closest('.conv-row');
    if (!anchorRow) return;
    const row = document.createElement('div');
    row.className = 'conv-row';
    row.innerHTML = `
        <div style="flex:1">
            <div class="conv-lbl">Fuel Type</div>
            <select id="fuelType" class="stealth-select" style="height:38px; font-size:13px;">
                <option value="avgas">Avgas (6.0 lb/USG)</option>
                <option value="jeta">Jet-A (6.7 lb/USG)</option>
            </select>
        </div>`;
    anchorRow.parentNode.insertBefore(row, anchorRow);
    const sel = row.querySelector('#fuelType');
    sel.value = getFuelType();
    sel.addEventListener('change', () => {
        try { syncPref('efb_fuel_type', sel.value); } catch (e) {}
        calcFuel();
    });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureFuelTypeSelector);
else ensureFuelTypeSelector();

function calcFuel() {
    ensureFuelTypeSelector();
    const qty     = parseFloat(document.getElementById('fuelQty').value);
    const burn    = parseFloat(document.getElementById('fuelBurn').value);
    const resMin  = parseFloat(document.getElementById('fuelRes').value) || 0;
    const gs      = parseFloat(document.getElementById('fuelGs').value);
    const fUnit   = document.getElementById('fuelUnit').value;
    const bUnit   = document.getElementById('fuelBurnUnit').value;

    const totalEl   = document.getElementById('resFuelTotal');
    const usableEl  = document.getElementById('resFuelUsable');
    const rangeEl   = document.getElementById('resFuelRange');
    const resEl     = document.getElementById('resFuelReserve');

    const resWarn = document.getElementById('fuelResWarn');
    if (resWarn) resWarn.style.display = 'none';
    if (isNaN(qty) || isNaN(burn) || burn <= 0) {
        [totalEl, usableEl, rangeEl, resEl].forEach(el => { if (el) el.innerText = '--'; });
        return;
    }

    // Normalise everything to US gallons for calculation
    const density = FUEL_DENSITY[getFuelType()] || 6.0; // lb/USG
    const toGal = { usg:1, l:0.264172, lbs:1 / density, kg:2.20462 / density };
    const burnGphMap = { gph:1, lph:0.264172, pph:1 / density, kgh:2.20462 / density };

    const qtyGal  = qty  * (toGal[fUnit]      || 1);
    const burnGph = burn * (burnGphMap[bUnit]  || 1);
    const resGal  = burnGph * (resMin / 60);

    if (resWarn && resGal >= qtyGal) resWarn.style.display = 'block';
    const totalHrs  = qtyGal / burnGph;
    const usableHrs = Math.max(0, (qtyGal - resGal) / burnGph);

    const fmtTime = h => {
        const tot = Math.round(h * 60), hrs = Math.floor(tot / 60), min = tot % 60;   // 2.999 h → 3h 00m, not 2h 60m
        return `${hrs}h ${min.toString().padStart(2,'0')}m`;
    };

    if (totalEl)  totalEl.innerText  = fmtTime(totalHrs);
    if (usableEl) {
        usableEl.innerText = fmtTime(usableHrs);
        usableEl.style.color = usableHrs > 0.5 ? 'var(--success)' : 'var(--warn)';
    }
    if (resEl) {
        const resQty = resGal / (toGal[fUnit] || 1);
        resEl.innerText = `${resQty.toFixed(1)} ${fUnit.toUpperCase()}`;
    }
    if (rangeEl) {
        if (!isNaN(gs) && gs > 0) {
            rangeEl.innerText = `${Math.round(usableHrs * gs)} NM`;
            rangeEl.style.color = '';
        } else {
            rangeEl.innerText = 'Enter GS';
            rangeEl.style.color = 'var(--sub-text)';
        }
    }
}

function openUNDE6B() {
    const url = 'https://mediafiles.aero.und.edu/aero.und.edu/aviation/trainers/e6b/';
    const resultEl = document.getElementById('e6b-trainer-content');
    
    // Embed the E6B trainer in an iframe - maximized for full screen usage
    // The trainer is UND's own page; if it can't load (offline, or the site refuses to be framed) the link still works.
    resultEl.innerHTML = `
        <a href="${url}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#111;border:1px solid #333;border-radius:10px;padding:10px 14px;margin-bottom:8px;color:#e8a020;font-size:12px;font-weight:700;text-decoration:none;min-height:24px;"><span>Blank below? Open the UND trainer in the browser</span><span>↗</span></a>
        <iframe src="${url}" title="UND E6B trainer" referrerpolicy="no-referrer"
                style="width:100%; height:calc(100vh - 170px); border:1px solid #333; border-radius:8px; background:#fff;">
        </iframe>
    `;
}

// ============================================================================
// INITIALIZATION
// ============================================================================

// Initialize weather terms display when tool is opened
document.addEventListener('DOMContentLoaded', function() {
    // Initialize tools as needed
    console.log('Tools Extension loaded');
});

// ============================================================================
// CROSSWIND / HEADWIND CALCULATOR
// ============================================================================

// ============================================================================
// CROSSWIND CALCULATOR — Visual (canvas compass) + Type-In dual-mode
// ============================================================================

let _cw = {
    rwyHdg: 360, wdir: 360, wspd: 0, gust: null,
    mode: 'visual', limit: 15,
    drag: null, canvasSize: 250,
};
let _cwMoveHandler = null;
let _cwEndHandler  = null;

// ── Entry point ───────────────────────────────────────────────────────────
function cwInit() {
    // Restore saved settings
    const savedMode  = localStorage.getItem('cw_mode')  || 'visual';
    const savedLimit = localStorage.getItem('cw_limit');
    if (savedLimit) {
        _cw.limit = parseFloat(savedLimit);
        const lv = document.getElementById('cw-limit-v');
        const lt = document.getElementById('cw-limit');
        if (lv) lv.value = savedLimit;
        if (lt) lt.value = savedLimit;
    }

    cwSetMode(savedMode, true);

    if (savedMode === 'visual') {
        cwSetupCanvas();
        cwDraw();
        cwUpdateStats();
    }
}

// ── Mode switch ───────────────────────────────────────────────────────────
function cwSetMode(mode, skipSave) {
    _cw.mode = mode;
    if (!skipSave) syncPref('cw_mode', mode);

    const vis  = document.getElementById('cw-visual-mode');
    const type = document.getElementById('cw-type-mode');
    const btnV = document.getElementById('cw-btn-visual');
    const btnT = document.getElementById('cw-btn-type');

    const activeStyle  = 'background:#e8a020;color:#000;';
    const inactiveStyle = 'background:transparent;color:var(--sub-text);';

    if (mode === 'visual') {
        if (vis)  vis.style.display  = 'block';
        if (type) type.style.display = 'none';
        if (btnV) btnV.style.cssText += activeStyle;
        if (btnT) btnT.style.cssText += inactiveStyle;
        // Slight delay so DOM is visible before canvas setup
        requestAnimationFrame(() => { cwSetupCanvas(); cwDraw(); cwUpdateStats(); });
    } else {
        if (vis)  vis.style.display  = 'none';
        if (type) type.style.display = 'block';
        if (btnV) btnV.style.cssText += inactiveStyle;
        if (btnT) btnT.style.cssText += activeStyle;
    }
}

// ── Canvas setup (HiDPI aware) ────────────────────────────────────────────
function cwSetupCanvas() {
    const canvas = document.getElementById('cw-canvas');
    if (!canvas || canvas.dataset.cwReady === '1') return;

    const dpr  = window.devicePixelRatio || 1;
    const wrap  = document.getElementById('tool-crosswind');
    const avail = (wrap?.offsetWidth || 320) - 70; // leave room for slider
    const size  = Math.min(Math.max(avail, 200), 260);
    _cw.canvasSize = size;

    canvas.style.width  = size + 'px';
    canvas.style.height = size + 'px';
    canvas.width  = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.dataset.cwReady = '1';

    cwBindDrag(canvas);
}

// ── Canvas draw ───────────────────────────────────────────────────────────
function cwDraw() {
    const canvas = document.getElementById('cw-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // safe to call repeatedly

    // 5.51.0: light dial in the Daylight theme (K = this dial's colours)
    const SP = document.body.classList.contains('theme-spellbound'), DL = !SP && document.body.classList.contains('theme-daylight');
    const K = SP ? { face: '#15143c', rim: '#c8924a', tMaj: '#e3c583', tMed: '#a8905f', tMin: '#5c5480', lblCard: '#f0cf8e', lbl: '#c9be9f', ring: '#3a3566', rwy: '#2b2a3a', rwyEdge: '#8a86a8', rwyNum: '#f5efdf', inner: '#6a6788', mark: '#f5efdf', knob: '#c8924a' }   // 5.71.0, Spellbound: night blue and brass, like its compass
            : DL ? { face: '#f5f7fa', rim: '#cfd6df', tMaj: '#7a8594', tMed: '#b5bec9', tMin: '#d5dbe3', lblCard: '#3b4a5e', lbl: '#8a94a3', ring: '#dfe4eb', rwy: '#e3e8ee', rwyEdge: '#b9c2cd', rwyNum: '#111827', inner: '#d5dbe3', mark: '#556070', knob: '#c5cdd7' }
                 : { face: '#0d0d12', rim: '#252525', tMaj: '#5a5a5a', tMed: '#333', tMin: '#222', lblCard: '#888', lbl: '#444', ring: '#1e1e1e', rwy: '#1c1c1e', rwyEdge: '#3a3a3a', rwyNum: 'rgba(255,255,255,0.85)', inner: '#2e2e2e', mark: '#ccc', knob: '#333' };
    const S  = _cw.canvasSize;
    const cx = S / 2, cy = S / 2;
    const R  = S / 2 - 5;

    ctx.clearRect(0, 0, S, S);

    // ── Background circle ──
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = K.face;
    ctx.fill();
    ctx.strokeStyle = K.rim;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // ── Subtle zone hint rings ──
    // Outer drag zone (wind dir) — very faint orange tint
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.arc(cx, cy, R * 0.55, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(255,159,10,0.025)';
    ctx.fill();
    // Inner drag zone (runway) — very faint blue tint
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,132,255,0.04)';
    ctx.fill();

    // ── Tick marks ──
    for (let deg = 0; deg < 360; deg += 5) {
        const isMajor = deg % 30 === 0;
        const isMed   = deg % 10 === 0;
        const len  = isMajor ? 13 : isMed ? 7 : 4;
        const rad  = (deg - 90) * Math.PI / 180;
        const x1 = cx + Math.cos(rad) * (R - 1);
        const y1 = cy + Math.sin(rad) * (R - 1);
        const x2 = cx + Math.cos(rad) * (R - 1 - len);
        const y2 = cy + Math.sin(rad) * (R - 1 - len);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = isMajor ? K.tMaj : isMed ? K.tMed : K.tMin;
        ctx.lineWidth   = isMajor ? 1.5 : 1;
        ctx.stroke();
    }

    // ── Degree labels at 30° ──
    const lblFont = `bold ${Math.round(S * 0.042)}px 'SF Mono', monospace`;
    ctx.font = lblFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let deg = 0; deg < 360; deg += 30) {
        const rad = (deg - 90) * Math.PI / 180;
        const lr  = R - 21;
        const lx  = cx + Math.cos(rad) * lr;
        const ly  = cy + Math.sin(rad) * lr;
        const isCard = deg % 90 === 0;
        const lbl = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
        ctx.fillStyle = isCard ? K.lblCard : K.lbl;
        ctx.fillText(lbl, lx, ly);
    }

    // ── Inner ring separator ──
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.58, 0, Math.PI * 2);
    ctx.strokeStyle = K.ring;
    ctx.lineWidth = 1;
    ctx.stroke();

    // ══ RUNWAY (rotates with rwyHdg) ══════════════════════════════════════
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(_cw.rwyHdg * Math.PI / 180);

    const rwW = Math.round(S * 0.1);
    const rwH = Math.round(S * 0.44);

    // Runway body
    ctx.fillStyle = K.rwy;
    ctx.strokeStyle = K.rwyEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-rwW / 2, -rwH / 2, rwW, rwH, 4);
    else ctx.rect(-rwW / 2, -rwH / 2, rwW, rwH);
    ctx.fill();
    ctx.stroke();

    // Threshold piano keys
    ctx.fillStyle = K.rwyNum;
    const sk = 3, sh = 6, sg = 3;
    const total = 4 * sk + 3 * sg;
    for (let i = 0; i < 4; i++) {
        const sx = -total / 2 + i * (sk + sg);
        ctx.fillRect(sx, -rwH / 2 + 4, sk, sh);
        ctx.fillRect(sx,  rwH / 2 - 4 - sh, sk, sh);
    }

    // Center dashes
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(0, -rwH / 2 + 20);
    ctx.lineTo(0,  rwH / 2 - 20);
    ctx.strokeStyle = K.inner;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Runway numbers
    const rn1 = (Math.round(((((_cw.rwyHdg % 360) + 360) % 360)) / 10) || 36);
    const rn2 = rn1 <= 18 ? rn1 + 18 : rn1 - 18;
    ctx.fillStyle = K.mark;
    ctx.font = `bold ${Math.round(S * 0.05)}px 'SF Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(rn1).padStart(2, '0'), 0, -rwH / 2 + 24);
    ctx.save();
    ctx.rotate(Math.PI);
    ctx.fillText(String(rn2).padStart(2, '0'), 0, -rwH / 2 + 24);
    ctx.restore();

    // ── Wind component triangles ──
    if (_cw.wspd > 0) {
        const aRad = (_cw.wdir - _cw.rwyHdg) * Math.PI / 180;
        const hw   = _cw.wspd * Math.cos(aRad);
        const xw   = _cw.wspd * Math.sin(aRad);
        const xwAbs = Math.abs(xw);
        const limit = _cw.limit;
        const xwColor = (limit > 0 && xwAbs > limit) ? '#ff453a' : (DL ? '#d97706' : '#ff9f0a');
        const hwColor = hw < 0 ? '#ff453a' : (DL ? '#d97706' : '#ff9f0a');

        // Headwind / tailwind triangle at active (top) threshold
        const hwSz = Math.max(5, Math.min(13, 3 + Math.abs(hw) * 0.55));
        const hwY  = -rwH / 2 + 34;
        ctx.fillStyle = hwColor;
        ctx.shadowColor = hwColor; ctx.shadowBlur = 8;
        ctx.beginPath();
        if (hw >= 0) {
            ctx.moveTo(0, hwY + hwSz * 1.8);
            ctx.lineTo(-hwSz, hwY);
            ctx.lineTo(hwSz, hwY);
        } else {
            ctx.moveTo(0, hwY);
            ctx.lineTo(-hwSz, hwY + hwSz * 1.8);
            ctx.lineTo(hwSz, hwY + hwSz * 1.8);
        }
        ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;

        // Crosswind triangle on side
        const xwSz = Math.max(5, Math.min(13, 3 + xwAbs * 0.55));
        const xwX  = xw >= 0 ? rwW / 2 + 3 : -rwW / 2 - 3;
        ctx.fillStyle = xwColor;
        ctx.shadowColor = xwColor; ctx.shadowBlur = 8;
        ctx.beginPath();
        if (xw >= 0) {
            ctx.moveTo(xwX - xwSz * 1.8, 0);
            ctx.lineTo(xwX, -xwSz);
            ctx.lineTo(xwX, xwSz);
        } else {
            ctx.moveTo(xwX + xwSz * 1.8, 0);
            ctx.lineTo(xwX, -xwSz);
            ctx.lineTo(xwX, xwSz);
        }
        ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    }

    ctx.restore(); // ─ end runway transform ─

    // ══ WIND DIRECTION INDICATOR (orange triangle on ring) ════════════════
    const wRad = (_cw.wdir - 90) * Math.PI / 180;
    const wTx  = cx + Math.cos(wRad) * (R - 2);
    const wTy  = cy + Math.sin(wRad) * (R - 2);
    ctx.save();
    ctx.translate(wTx, wTy);
    ctx.rotate(wRad + Math.PI); // point inward
    const ts = Math.round(S * 0.034);
    ctx.fillStyle = '#ff9f0a';
    ctx.shadowColor = '#ff9f0a'; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(ts * 1.7, 0);
    ctx.lineTo(-ts * 0.85, -ts);
    ctx.lineTo(-ts * 0.85,  ts);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();

    // ── Center dot ──
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = K.knob;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#666';
    ctx.fill();
}

// ── Update stats panel ────────────────────────────────────────────────────
function cwUpdateStats() {
    const rn1 = (Math.round(((((_cw.rwyHdg % 360) + 360) % 360)) / 10) || 36);
    const rn2  = rn1 <= 18 ? rn1 + 18 : rn1 - 18;
    const hdg2 = ((_cw.rwyHdg + 180) % 360) || 360;

    const a1   = (_cw.wdir - _cw.rwyHdg) * Math.PI / 180;
    const hw1  = _cw.wspd * Math.cos(a1);
    const xw1  = _cw.wspd * Math.sin(a1);
    const xw1a = Math.abs(xw1);

    const a2   = (_cw.wdir - hdg2) * Math.PI / 180;
    const hw2  = _cw.wspd * Math.cos(a2);
    const xw2  = _cw.wspd * Math.sin(a2);
    const xw2a = Math.abs(xw2);

    const limit = _cw.limit;

    // Runway 1 labels
    const r1l = document.getElementById('cw-rwy1-label');
    const r1h = document.getElementById('cw-rwy1-hdw');
    const r1x = document.getElementById('cw-rwy1-xw');
    if (r1l) { r1l.textContent = `RWY ${String(rn1).padStart(2,'0')}  HDG ${(((_cw.rwyHdg % 360) + 360) % 360) || 360}°`; }
    if (r1h) {
        r1h.textContent = `${hw1 >= 0 ? 'Headwind' : 'Tailwind'}: ${Math.abs(hw1).toFixed(1)} kt`;
        r1h.style.color = hw1 < 0 ? '#ff453a' : '#e8a020';
    }
    if (r1x) {
        r1x.textContent = `X-Wind: ${xw1a.toFixed(1)} kt (${xw1 >= 0 ? 'Right' : 'Left'})`;
        r1x.style.color = (limit > 0 && xw1a > limit) ? '#ff453a'
                        : (limit > 0 && xw1a >= limit * 0.85) ? '#ff9f0a' : '#30d158';
    }

    // Runway 2 labels
    const r2l = document.getElementById('cw-rwy2-label');
    const r2h = document.getElementById('cw-rwy2-hdw');
    const r2x = document.getElementById('cw-rwy2-xw');
    if (r2l) { r2l.textContent = `RWY ${String(rn2).padStart(2,'0')}  HDG ${hdg2}°`; }
    if (r2h) {
        r2h.textContent = `${hw2 >= 0 ? 'Headwind' : 'Tailwind'}: ${Math.abs(hw2).toFixed(1)} kt`;
        r2h.style.color = hw2 < 0 ? '#ff453a' : 'var(--sub-text)';
    }
    if (r2x) {
        r2x.textContent = `X-Wind: ${xw2a.toFixed(1)} kt (${xw2 >= 0 ? 'Right' : 'Left'})`;
        r2x.style.color = 'var(--sub-text)';
    }

    // Wind readout
    const rd = document.getElementById('cw-wind-readout');
    if (rd) rd.textContent = `${String((((_cw.wdir % 360) + 360) % 360) || 360).padStart(3,'0')}° / ${_cw.wspd} KT${_cw.gust ? ' G' + _cw.gust + ' KT' : ''}`;

    // Status banner
    const stEl = document.getElementById('cw-status-v');
    if (stEl) {
        if (_cw.wspd > 0) {
            stEl.style.display = 'block';
            const gxw = _cw.gust ? Math.abs(_cw.gust * Math.sin(a1)) : 0, xwChk = Math.max(xw1a, gxw);
            if (limit > 0 && xwChk > limit) {
                stEl.textContent = `✗ NO-GO — Crosswind ${xwChk.toFixed(1)} kt${gxw > xw1a ? ' (gust)' : ''} exceeds ${limit} kt limit`;
                stEl.style.cssText = 'display:block;text-align:center;padding:10px 14px;border-radius:10px;font-size:13px;font-weight:800;letter-spacing:0.5px;background:rgba(255,69,58,0.15);border:1px solid rgba(255,69,58,0.5);color:#ff453a;margin-bottom:8px;';
            } else if (hw1 < -0.05) {   // below 0.05 kt it would print as 0.0 (a pure 90° crosswind)
                stEl.textContent = `⚠ TAILWIND — ${Math.abs(hw1).toFixed(1)} kt on RWY ${String(rn1).padStart(2,'0')} — Check POH`;
                stEl.style.cssText = 'display:block;text-align:center;padding:10px 14px;border-radius:10px;font-size:13px;font-weight:800;letter-spacing:0.5px;background:rgba(255,159,10,0.15);border:1px solid rgba(255,159,10,0.5);color:#ff9f0a;margin-bottom:8px;';
            } else if (limit > 0) {
                stEl.textContent = `✓ GO — Crosswind ${xwChk.toFixed(1)} kt${gxw > xw1a ? ' (gust)' : ''} within ${limit} kt limit`;
                stEl.style.cssText = 'display:block;text-align:center;padding:10px 14px;border-radius:10px;font-size:13px;font-weight:800;letter-spacing:0.5px;background:rgba(48,209,88,0.12);border:1px solid rgba(48,209,88,0.4);color:#30d158;margin-bottom:8px;';
            } else {
                stEl.textContent = `Crosswind ${xw1a.toFixed(1)} kt · ${hw1 >= 0 ? 'Headwind' : 'Tailwind'} ${Math.abs(hw1).toFixed(1)} kt`;
                stEl.style.cssText = 'display:block;text-align:center;padding:10px 14px;border-radius:10px;font-size:13px;font-weight:800;letter-spacing:0.5px;background:rgba(255,255,255,0.04);border:1px solid #2a2a2a;color:var(--sub-text);margin-bottom:8px;';
            }
        } else {
            stEl.style.display = 'none';
        }
    }

    // Gust component row
    if (_cw.gust && _cw.gust > 0) {
        const ga  = (_cw.wdir - _cw.rwyHdg) * Math.PI / 180;
        const ghw = _cw.gust * Math.cos(ga);
        const gxw = _cw.gust * Math.sin(ga);
        const gxa = Math.abs(gxw);
        const gRow = document.getElementById('cw-gust-result-v');
        if (gRow) {
            gRow.style.display = 'block';
            const ghe = document.getElementById('cw-ghw-v'), ghl = document.getElementById('cw-ghw-lbl-v');
            const gxe = document.getElementById('cw-gxw-v'), gxl = document.getElementById('cw-gxw-lbl-v');
            if (ghe)  { ghe.textContent = Math.abs(ghw).toFixed(1); ghe.style.color = ghw < 0 ? '#ff453a' : '#e8a020'; }
            if (ghl) ghl.textContent = ghw >= 0 ? 'Gust Headwind' : 'Gust Tailwind ⚠️';
            if (gxe)  { gxe.textContent = gxa.toFixed(1); gxe.style.color = (limit > 0 && gxa > limit) ? '#ff453a' : 'var(--success)'; }
            if (gxl) gxl.textContent = gxw >= 0 ? 'Gust XW (Right)' : 'Gust XW (Left)';
        }
    } else {
        const gRow = document.getElementById('cw-gust-result-v');
        if (gRow) gRow.style.display = 'none';
    }
}

// ── Event handlers ────────────────────────────────────────────────────────
function cwOnSpeedChange(val) {
    _cw.wspd = parseInt(val) || 0;
    const wspdInp = document.getElementById('cw-wspd');
    if (wspdInp) wspdInp.value = _cw.wspd;
    cwDraw(); cwUpdateStats();
}
function cwOnGustChange(val) {
    _cw.gust = val ? parseFloat(val) : null;
    if (_cw.gust !== null && !(_cw.gust >= 0)) _cw.gust = null;
    const gustInp = document.getElementById('cw-gust');
    if (gustInp) gustInp.value = val;
    cwDraw(); cwUpdateStats();
}
function cwOnLimitChange(val) {
    _cw.limit = parseFloat(val);
    syncPref('cw_limit', val);
    const lt = document.getElementById('cw-limit');
    if (lt) lt.value = val;
    cwDraw(); cwUpdateStats();
}

// ── Drag interaction ──────────────────────────────────────────────────────
function cwBindDrag(canvas) {
    function getClientPos(e) {
        return e.touches ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
                         : { x: e.clientX, y: e.clientY };
    }
    function getAviationAngle(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const dx = clientX - (rect.left + rect.width  / 2);
        const dy = clientY - (rect.top  + rect.height / 2);
        let a = Math.atan2(dy, dx) * 180 / Math.PI + 90;
        if (a < 0)   a += 360;
        if (a >= 360) a -= 360;
        return Math.round(a);
    }
    function getZone(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const dx = clientX - (rect.left + rect.width  / 2);
        const dy = clientY - (rect.top  + rect.height / 2);
        const d  = Math.sqrt(dx * dx + dy * dy);
        const R  = rect.width / 2;
        if (d > R) return null;
        return d < R * 0.52 ? 'runway' : 'wind';
    }

    function onStart(e) {
        e.preventDefault();
        const p = getClientPos(e);
        _cw.drag = getZone(p.x, p.y);
    }
    function onMove(e) {
        if (!_cw.drag) return;
        e.preventDefault();
        const p = getClientPos(e);
        const a = getAviationAngle(p.x, p.y);
        if (_cw.drag === 'wind') {
            _cw.wdir = a;
        } else {
            // Snap runway to nearest 10°, min 10
            _cw.rwyHdg = Math.round(a / 10) * 10 || 360;
            if (_cw.rwyHdg > 360) _cw.rwyHdg -= 360;
            // Sync type-in field
            const rwyInp = document.getElementById('cw-rwy');
            if (rwyInp) rwyInp.value = Math.round(_cw.rwyHdg / 10) || 36; // type-in field takes a runway number (1-36)
        }
        // Sync wind dir type-in
        const wdirInp = document.getElementById('cw-wdir');
        if (wdirInp) wdirInp.value = _cw.wdir;
        cwDraw();
        cwUpdateStats();
    }
    function onEnd() { _cw.drag = null; }

    canvas.addEventListener('mousedown',  onStart, { passive: false });
    canvas.addEventListener('touchstart', onStart, { passive: false });

    // Remove old window listeners before adding new
    if (_cwMoveHandler) {
        window.removeEventListener('mousemove',  _cwMoveHandler);
        window.removeEventListener('touchmove',  _cwMoveHandler);
        window.removeEventListener('mouseup',    _cwEndHandler);
        window.removeEventListener('touchend',   _cwEndHandler);
    }
    _cwMoveHandler = onMove;
    _cwEndHandler  = onEnd;
    window.addEventListener('mousemove',  onMove, { passive: false });
    window.addEventListener('touchmove',  onMove, { passive: false });
    window.addEventListener('mouseup',    onEnd);
    window.addEventListener('touchend',   onEnd);
}

// ── TYPE-IN mode calculation (unchanged logic, new container IDs) ─────────
function calcCrosswind() {
    const rwyRaw  = document.getElementById('cw-rwy')?.value.trim();
    const rwyHint = document.getElementById('cw-rwy-hint');
    if (rwyHint) {
        const rv = parseFloat(rwyRaw);
        if (!rwyRaw || isNaN(rv)) rwyHint.textContent = '';
        else if (/^\d+$/.test(rwyRaw) && rv >= 1 && rv <= 36) rwyHint.textContent = `RWY ${String(rv).padStart(2,'0')} = ${rv * 10}°`;
        else { const dg = ((rv % 360) + 360) % 360; rwyHint.textContent = `${String(dg || 360).padStart(3,'0')}° = RWY ${String(Math.round(dg / 10) || 36).padStart(2,'0')}`; }
    }
    const wdirRaw = document.getElementById('cw-wdir')?.value.trim();
    const wspdRaw = document.getElementById('cw-wspd')?.value.trim();
    const gustRaw = document.getElementById('cw-gust')?.value.trim();
    const limitEl = document.getElementById('cw-limit');
    const result  = document.getElementById('cw-result');
    const empty   = document.getElementById('cw-empty');
    const fig     = document.getElementById('cw-fig');   // runway diagram, shown with the result

    if (!rwyRaw || !wdirRaw || !wspdRaw) {
        if (fig) fig.style.display = 'none';
        if (result) result.style.display = 'none';
        if (empty)  empty.style.display  = 'block';
        return;
    }
    let rwy     = parseFloat(rwyRaw);
    // Whole numbers 1-36 are runway numbers (27 = 270°); anything else is degrees
    if (/^\d+$/.test(rwyRaw) && rwy >= 1 && rwy <= 36) rwy *= 10;
    if (!isNaN(rwy)) rwy = ((rwy % 360) + 360) % 360;
    const wdir  = parseFloat(wdirRaw);
    const wspd  = parseFloat(wspdRaw);
    let gust    = gustRaw ? parseFloat(gustRaw) : null;
    if (gust !== null && !(gust >= 0)) gust = null;   // negative / invalid gust = empty
    const limit = limitEl ? parseFloat(limitEl.value) : 0;

    if (isNaN(rwy) || isNaN(wdir) || isNaN(wspd) || wspd < 0) {
        if (fig) fig.style.display = 'none';
        if (result) result.style.display = 'none';
        if (empty)  empty.style.display  = 'block';
        return;
    }

    // Sync visual mode state so compass updates if user switches
    _cw.rwyHdg = rwy || 360; _cw.wdir = wdir; _cw.wspd = wspd; _cw.gust = gust; _cw.limit = limit;
    const gustVis = document.getElementById('cw-gust-v');
    if (gustVis) gustVis.value = gust !== null ? gust : '';
    const slider = document.getElementById('cw-vslider');
    if (slider) slider.value = Math.min(wspd, 50);

    const angleRad  = (wdir - rwy) * Math.PI / 180;
    const headwind  = wspd * Math.cos(angleRad);
    const crosswind = wspd * Math.sin(angleRad);
    const xwAbs     = Math.abs(crosswind);
    let gustHW = null, gustXW = null;
    if (gust && !isNaN(gust)) { gustHW = gust * Math.cos(angleRad); gustXW = gust * Math.sin(angleRad); }

    const hwEl = document.getElementById('cw-hw'), hwLbl = document.getElementById('cw-hw-lbl');
    const xwEl = document.getElementById('cw-xw'), xwLbl = document.getElementById('cw-xw-lbl');
    if (hwEl)  { hwEl.textContent = Math.abs(headwind).toFixed(1); hwEl.style.color = headwind < 0 ? '#ff453a' : 'var(--accent)'; }
    if (hwLbl) hwLbl.textContent = headwind >= 0 ? 'Headwind' : 'Tailwind ⚠️';
    if (xwEl)  { xwEl.textContent = xwAbs.toFixed(1); xwEl.style.color = limit>0 && xwAbs>limit ? '#ff453a' : limit>0 && xwAbs>=limit*0.85 ? '#ff9f0a' : 'var(--success)'; }
    if (xwLbl) xwLbl.textContent = crosswind >= 0 ? 'Crosswind (from right)' : 'Crosswind (from left)';

    const gustRow = document.getElementById('cw-gust-row');
    if (gustRow && gustHW !== null) {
        gustRow.style.display = 'grid';
        const gxa = Math.abs(gustXW);
        const ghe = document.getElementById('cw-ghw'), ghl = document.getElementById('cw-ghw-lbl');
        const gxe = document.getElementById('cw-gxw'), gxl = document.getElementById('cw-gxw-lbl');
        if (ghe) { ghe.textContent = Math.abs(gustHW).toFixed(1); ghe.style.color = gustHW < 0 ? '#ff453a' : '#e8a020'; }
        if (ghl) ghl.textContent = gustHW >= 0 ? 'Gust Headwind' : 'Gust Tailwind ⚠️';
        if (gxe) { gxe.textContent = gxa.toFixed(1); gxe.style.color = limit>0 && gxa>limit ? '#ff453a' : '#e8a020'; }
        if (gxl) gxl.textContent = gustXW >= 0 ? 'Gust XW (from right)' : 'Gust XW (from left)';
    } else if (gustRow) { gustRow.style.display = 'none'; }

    const statusEl = document.getElementById('cw-status');
    if (statusEl) {
        const checkXW = gustHW !== null ? Math.abs(gustXW) : xwAbs;
        if (limit > 0 && checkXW > limit) {
            statusEl.textContent = `✗ NO-GO — Crosswind ${checkXW.toFixed(1)} kt exceeds ${limit} kt limit`;
            statusEl.style.cssText = 'text-align:center;padding:12px;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:0.5px;margin-bottom:12px;background:rgba(255,69,58,0.15);border:1px solid rgba(255,69,58,0.5);color:#ff453a;';
        } else if (headwind < -0.05) {   // below 0.05 kt it would print as 0.0 (a pure 90° crosswind)
            statusEl.textContent = `⚠️ TAILWIND — ${Math.abs(headwind).toFixed(1)} kt — Check POH limits`;
            statusEl.style.cssText = 'text-align:center;padding:12px;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:0.5px;margin-bottom:12px;background:rgba(255,159,10,0.15);border:1px solid rgba(255,159,10,0.5);color:#ff9f0a;';
        } else if (limit > 0) {
            statusEl.textContent = `✓ GO — Crosswind ${checkXW.toFixed(1)} kt${gustHW !== null ? ' (gust)' : ''} within ${limit} kt limit`;
            statusEl.style.cssText = 'text-align:center;padding:12px;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:0.5px;margin-bottom:12px;background:rgba(50,215,75,0.12);border:1px solid rgba(50,215,75,0.4);color:var(--success);';
        } else {
            statusEl.textContent = `Crosswind ${xwAbs.toFixed(1)} kt · ${headwind>=0?'Headwind':'Tailwind'} ${Math.abs(headwind).toFixed(1)} kt`;
            statusEl.style.cssText = 'text-align:center;padding:12px;border-radius:10px;font-size:15px;font-weight:800;letter-spacing:0.5px;margin-bottom:12px;background:rgba(255,255,255,0.05);border:1px solid #444;color:#fff;';
        }
    }
    if (result) result.style.display = 'block';
    if (fig)    fig.style.display    = 'block';
    if (empty)  empty.style.display  = 'none';
    cwDrawDiagram(rwy, wdir, wspd, gust);
}

function cwDrawDiagram(rwyHdg, windDir, windSpd, gust) {
    const svg = document.getElementById('cw-svg');
    if (!svg) return;
    const cx = 100, cy = 100, r = 70;
    const windFromRad = (windDir - 90) * Math.PI / 180;
    const arrowLen = Math.min(58, 18 + windSpd * 1.8);
    const ax1 = cx + Math.cos(windFromRad) * r * 0.88;
    const ay1 = cy + Math.sin(windFromRad) * r * 0.88;
    const ax2 = ax1 + Math.cos(windFromRad + Math.PI) * arrowLen;
    const ay2 = ay1 + Math.sin(windFromRad + Math.PI) * arrowLen;
    const lbl = `${windSpd}${gust ? 'G' + gust : ''}kt`;
    svg.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#333" stroke-width="1"/>
        <text x="${cx}" y="${cy-r-6}"   text-anchor="middle" fill="#555" font-size="9" font-family="monospace">N</text>
        <text x="${cx}" y="${cy+r+14}"  text-anchor="middle" fill="#555" font-size="9" font-family="monospace">S</text>
        <text x="${cx+r+8}" y="${cy+4}" text-anchor="middle" fill="#555" font-size="9" font-family="monospace">E</text>
        <text x="${cx-r-8}" y="${cy+4}" text-anchor="middle" fill="#555" font-size="9" font-family="monospace">W</text>
        <rect x="${cx-8}" y="${cy-50}" width="16" height="100" rx="3" fill="#2c2c2e" stroke="#555" stroke-width="1.5"
              transform="rotate(${rwyHdg},${cx},${cy})"/>
        <defs><marker id="cwA" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#0a84ff"/></marker></defs>
        <line x1="${ax1}" y1="${ay1}" x2="${ax2}" y2="${ay2}" stroke="#0a84ff" stroke-width="2.5" marker-end="url(#cwA)"/>
        <text x="${(ax1+ax2)/2}" y="${(ay1+ay2)/2-7}" text-anchor="middle" fill="#0a84ff"
              font-size="10" font-family="monospace" font-weight="700">${lbl}</text>
        <circle cx="${cx}" cy="${cy}" r="3" fill="#555"/>`;
}

// ============================================================================
// AIRSPACE MINIMUMS TOOL  (FAR 91.155)
// ============================================================================

const AM_DATA = [
    {
        cls: 'A', color: '#ff453a',
        altitude: 'FL180 – FL600',
        chart: { color: 'Not depicted on VFR sectionals', stroke: 'none', shape: 'IFR en-route charts only (blue horizontal lines)' },
        qualifications: ['Instrument Rating required', 'IFR flight plan filed & ATC clearance', 'Mode C transponder & encoder', 'RVSM approval and equipment for FL290–FL410'],
        special: 'IFR ONLY — VFR flight is not permitted in Class A airspace.',
        rows: []
    },
    {
        cls: 'B', color: '#0a84ff',
        altitude: 'SFC – 10,000 ft MSL (individually tailored)',
        chart: { color: 'Solid blue lines', stroke: 'solid', shape: 'Inverted wedding cake — multiple arcs around busiest airports (e.g. LAX, JFK, ORD)' },
        qualifications: ['Student Pilot Certificate minimum (with endorsement)', 'Explicit ATC clearance required ("cleared into Bravo")', 'Two-way radio communication', 'Mode C transponder and ADS-B Out inside Class B and within 30 NM of the primary airport', 'Sport/Rec pilots need specific endorsement'],
        rows: [
            { modes: ['day','night'], label: 'All operations', vis: '3 SM', cloud: 'Clear of clouds' }
        ]
    },
    {
        cls: 'C', color: '#ff6b8a',
        altitude: 'SFC – 4,000 ft AGL (approx.)',
        chart: { color: 'Solid magenta lines', stroke: 'solid', shape: 'Two concentric solid magenta circles — inner 5 NM (SFC), outer 10 NM (1,200 ft AGL floor)' },
        qualifications: ['Any certificated pilot (student solo needs logbook endorsement)', 'Two-way radio contact established before entry — not a clearance', 'Mode C transponder required', 'No explicit ATC clearance needed'],
        rows: [
            { modes: ['day','night'], label: 'All altitudes', vis: '3 SM', cloud: '500 below · 1,000 above · 2,000 horiz' }
        ]
    },
    {
        cls: 'D', color: '#5ac8fa',
        altitude: 'SFC – 2,500 ft AGL (approx.)',
        chart: { color: 'Dashed blue lines', stroke: 'dashed', shape: 'Single dashed blue circle (or rectangle) around tower-controlled airport' },
        qualifications: ['Any certificated pilot (student solo needs logbook endorsement)', 'Two-way radio contact established before entry', 'No transponder required by Class D itself (a Mode C veil or the 10,000 ft MSL rule may still apply)', 'No ATC clearance — contact suffices'],
        rows: [
            { modes: ['day','night'], label: 'All altitudes', vis: '3 SM', cloud: '500 below · 1,000 above · 2,000 horiz' }
        ]
    },
    {
        cls: 'E', color: '#bf5af2',
        altitude: 'Varies (700/1,200 ft AGL up to, not including, 18,000 ft MSL)',
        chart: { color: 'Magenta vignette / dashed magenta', stroke: 'vignette', shape: 'Dashed magenta circle = surface E. Faded magenta edge (vignette) = 700 ft AGL floor. No marking = 1,200 ft AGL floor' },
        qualifications: ['Any certificated pilot — no special requirements for VFR', 'Student pilots may fly solo with the required instructor endorsements', 'No radio or ATC clearance required for VFR (transponder and ADS-B Out at and above 10,000 ft MSL, except at or below 2,500 ft AGL)', 'IFR requires ATC clearance'],
        rows: [
            { modes: ['day','night'], label: 'Below 10,000 ft MSL',    vis: '3 SM', cloud: '500 below · 1,000 above · 2,000 horiz' },
            { modes: ['day','night'], label: 'At/above 10,000 ft MSL', vis: '5 SM', cloud: '1,000 below · 1,000 above · 1 SM horiz' }
        ]
    },
    {
        cls: 'G', color: '#ffd60a',
        altitude: 'SFC – base of overlying Class E',
        chart: { color: 'No marking (white space on sectional)', stroke: 'none', shape: 'Depicted by absence of Class E markings. Fills all remaining uncontrolled airspace.' },
        qualifications: ['All pilots — most permissive airspace', 'Student pilots may fly solo with the required instructor endorsements', 'No radio or ATC clearance required (transponder needed at and above 10,000 ft MSL, except at or below 2,500 ft AGL)', 'No ATC separation provided'],
        rows: [
            { modes: ['day'],         label: 'Day · 1,200 ft AGL or less',             vis: '1 SM',  cloud: 'Clear of clouds' },
            { modes: ['night'],       label: 'Night · 1,200 ft AGL or less ⚠️',         vis: '3 SM',  cloud: '500 below · 1,000 above · 2,000 horiz' },
            { modes: ['day'],         label: 'Day · Above 1,200 ft AGL, below 10,000 ft MSL',    vis: '1 SM',  cloud: '500 below · 1,000 above · 2,000 horiz' },
            { modes: ['night'],       label: 'Night · Above 1,200 ft AGL, below 10,000 ft MSL',  vis: '3 SM',  cloud: '500 below · 1,000 above · 2,000 horiz' },
            { modes: ['day','night'], label: 'Above 1,200 ft AGL and at/above 10,000 ft MSL', vis: '5 SM',  cloud: '1,000 below · 1,000 above · 1 SM horiz' }
        ]
    }
];

let amState = { mode: 'day', filter: 'ALL' };

function toggleAirspaceChart() {
    const body = document.getElementById('amChartBody');
    const chevron = document.getElementById('amChartChevron');
    if (!body) return;
    const isOpen = body.style.maxHeight && body.style.maxHeight !== '0px';
    body.style.maxHeight = isOpen ? '0px' : '600px';
    if (chevron) chevron.style.transform = isOpen ? '' : 'rotate(180deg)';
}

function initAirspaceMins() {
    amState = { mode: 'day', filter: 'ALL' };

    const filtersEl = document.getElementById('amClassFilters');
    if (filtersEl) {
        filtersEl.innerHTML = ['ALL','A','B','C','D','E','G'].map(c => `
            <button id="amFilter-${c}" onclick="amFilter('${c}')"
                style="padding:5px 12px; border-radius:20px;
                       border:1px solid ${c === 'ALL' ? 'var(--accent)' : '#3a3a3c'};
                       background:${c === 'ALL' ? 'var(--accent)' : '#1c1c1e'};
                       color:${c === 'ALL' ? '#fff' : 'var(--sub-text)'};
                       font-size:12px; font-weight:700; cursor:pointer; transition:all 0.15s; white-space:nowrap;">
                ${c === 'ALL' ? 'ALL' : 'CLASS ' + c}
            </button>`).join('');
    }

    const dayBtn   = document.getElementById('amDayBtn');
    const nightBtn = document.getElementById('amNightBtn');
    if (dayBtn)   { dayBtn.style.background = 'var(--accent)'; dayBtn.style.color = '#fff'; }
    if (nightBtn) { nightBtn.style.background = 'transparent'; nightBtn.style.color = 'var(--sub-text)'; }

    amRender();
}

function amSetMode(mode) {
    amState.mode = mode;
    const dayBtn   = document.getElementById('amDayBtn');
    const nightBtn = document.getElementById('amNightBtn');
    if (dayBtn && nightBtn) {
        dayBtn.style.background   = mode === 'day'   ? 'var(--accent)' : 'transparent';
        dayBtn.style.color        = mode === 'day'   ? '#fff'          : 'var(--sub-text)';
        nightBtn.style.background = mode === 'night' ? 'var(--accent)' : 'transparent';
        nightBtn.style.color      = mode === 'night' ? '#fff'          : 'var(--sub-text)';
    }
    amRender();
}

function amFilter(cls) {
    amState.filter = cls;
    ['ALL','A','B','C','D','E','G'].forEach(c => {
        const btn = document.getElementById('amFilter-' + c);
        if (!btn) return;
        const active = (c === cls);
        btn.style.background  = active ? 'var(--accent)' : '#1c1c1e';
        btn.style.color       = active ? '#fff'          : 'var(--sub-text)';
        btn.style.borderColor = active ? 'var(--accent)' : '#3a3a3c';
    });
    amRender();
}

function amRender() {
    const container = document.getElementById('amResults');
    if (!container) return;

    const list = amState.filter === 'ALL'
        ? AM_DATA
        : AM_DATA.filter(d => d.cls === amState.filter);

    container.innerHTML = list.map(d => {
        const c = d.color;

        // Chart appearance mini-badge — matches actual sectional symbology
        let chartBadge;
        switch (d.cls) {
            case 'A':
                chartBadge = `<svg width="64" height="22" viewBox="0 0 64 22" xmlns="http://www.w3.org/2000/svg">
                    <rect width="64" height="22" rx="4" fill="#1a0a0a"/>
                    <text x="32" y="15" text-anchor="middle" fill="#ff453a" font-size="9" font-family="monospace" font-weight="800" letter-spacing="0.5">IFR ONLY</text>
                </svg>`;
                break;
            case 'B':
                // Solid thick blue bar — matches sectional solid blue line
                chartBadge = `<svg width="64" height="22" viewBox="0 0 64 22" xmlns="http://www.w3.org/2000/svg">
                    <rect width="64" height="22" rx="4" fill="#070f1a"/>
                    <rect x="6" y="7" width="52" height="8" rx="1.5" fill="#1a6fba"/>
                    <rect x="6" y="8" width="52" height="3" rx="1" fill="#3a9fff" opacity="0.5"/>
                </svg>`;
                break;
            case 'C':
                // Solid thick magenta/crimson bar — matches sectional solid magenta line
                chartBadge = `<svg width="64" height="22" viewBox="0 0 64 22" xmlns="http://www.w3.org/2000/svg">
                    <rect width="64" height="22" rx="4" fill="#120a0e"/>
                    <rect x="6" y="7" width="52" height="8" rx="1.5" fill="#8b1a42"/>
                    <rect x="6" y="8" width="52" height="3" rx="1" fill="#cc3366" opacity="0.45"/>
                </svg>`;
                break;
            case 'D':
                // Dashed blue line — matches sectional dashed blue circle
                chartBadge = `<svg width="64" height="22" viewBox="0 0 64 22" xmlns="http://www.w3.org/2000/svg">
                    <rect width="64" height="22" rx="4" fill="#070f1a"/>
                    <line x1="6" y1="11" x2="58" y2="11" stroke="#1a6fba" stroke-width="3" stroke-dasharray="6,4" stroke-linecap="round"/>
                </svg>`;
                break;
            case 'E':
                // Three-layer badge: dashed magenta (sfc E) + two vignette swatches
                chartBadge = `<svg width="64" height="58" viewBox="0 0 64 58" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                        <linearGradient id="vigPink" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%"   stop-color="#c0607a" stop-opacity="0.9"/>
                            <stop offset="70%"  stop-color="#c0607a" stop-opacity="0.2"/>
                            <stop offset="100%" stop-color="#c0607a" stop-opacity="0"/>
                        </linearGradient>
                        <linearGradient id="vigBlue" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%"   stop-color="#7aabcc" stop-opacity="0.8"/>
                            <stop offset="70%"  stop-color="#7aabcc" stop-opacity="0.2"/>
                            <stop offset="100%" stop-color="#7aabcc" stop-opacity="0"/>
                        </linearGradient>
                    </defs>
                    <!-- Row 1: dashed magenta (sfc E) -->
                    <rect width="64" height="18" rx="4" fill="#120a0e"/>
                    <line x1="6" y1="9" x2="58" y2="9" stroke="#8b1a42" stroke-width="2.5" stroke-dasharray="5,3.5" stroke-linecap="round"/>
                    <!-- Row 2: 700 ft vignette (pink fade) -->
                    <rect y="20" width="64" height="18" rx="4" fill="#120a10"/>
                    <rect x="6" y="24" width="52" height="10" rx="2" fill="url(#vigPink)"/>
                    <!-- Row 3: 1200 ft vignette (blue fade) -->
                    <rect y="40" width="64" height="18" rx="4" fill="#090e14"/>
                    <rect x="6" y="44" width="52" height="10" rx="2" fill="url(#vigBlue)"/>
                </svg>`;
                break;
            case 'G':
                // "CLASS G" bold text — matches the sectional label treatment
                chartBadge = `<svg width="64" height="22" viewBox="0 0 64 22" xmlns="http://www.w3.org/2000/svg">
                    <rect width="64" height="22" rx="4" fill="#f5f5ee"/>
                    <text x="32" y="15" text-anchor="middle" fill="#1a5fa8" font-size="9.5" font-family="Arial,sans-serif" font-weight="900" letter-spacing="0.3">CLASS G</text>
                </svg>`;
                break;
            default:
                chartBadge = `<span style="font-family:'SF Mono',monospace; color:${c}; font-size:13px; font-weight:700;">· · ·</span>`;
        }

        // Qualifications bullets
        const qualHtml = d.qualifications.map(q =>
            `<div style="display:flex; gap:6px; align-items:flex-start; margin-bottom:5px;">
                <span style="color:${c}; font-size:12px; margin-top:1px; flex-shrink:0;">▸</span>
                <span style="font-size:12px; color:var(--sub-text); line-height:1.45;">${q}</span>
            </div>`
        ).join('');

        if (d.special) {
            return `
            <div style="border-radius:12px; border:1px solid ${c}33; overflow:hidden;">
                <div style="padding:14px 16px; background:${c}18; display:flex; align-items:center; gap:12px;">
                    <div style="width:36px; height:36px; border-radius:8px; background:${c}; display:flex; align-items:center; justify-content:center; font-size:15px; font-weight:900; color:#000; flex-shrink:0;">A</div>
                    <div>
                        <div style="font-size:13px; font-weight:800; color:var(--text); margin-bottom:2px;">Class A</div>
                        <div style="font-size:12px; color:var(--sub-text);">${d.altitude}</div>
                    </div>
                </div>
                <div style="padding:14px 16px; background:#0a0a0c; display:flex; flex-direction:column; gap:12px;">
                    <div style="display:flex; align-items:center; gap:10px; background:${c}15; border:1px solid ${c}33; border-radius:8px; padding:11px 14px;">
                        <span style="font-size:18px; flex-shrink:0;">🚫</span>
                        <span style="font-size:12px; color:${c}; font-weight:700; line-height:1.4;">${d.special}</span>
                    </div>
                    <div style="background:#111; border-radius:8px; padding:10px 12px; border:1px solid #1e1e1e;">
                        <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.6px; margin-bottom:8px;">PILOT QUALIFICATIONS</div>
                        ${qualHtml}
                    </div>
                </div>
            </div>`;
        }

        const allSame = d.rows.length > 0 && d.rows.every(r => r.modes.includes('day') && r.modes.includes('night'));
        const visRows  = d.rows.filter(r => r.modes.includes(amState.mode));

        const rowsHtml = visRows.map((r, i) => `
            <div style="padding:12px 16px; ${i > 0 ? 'border-top:1px solid #1e1e1e;' : ''}">
                <div style="font-size:12px; color:${c}; font-weight:700; margin-bottom:9px; letter-spacing:0.4px; text-transform:uppercase; opacity:0.9;">${r.label}</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    <div style="background:#161618; border-radius:8px; padding:10px 12px; border:1px solid #222;">
                        <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.6px; margin-bottom:5px;">VISIBILITY</div>
                        <div style="font-size:20px; font-weight:900; color:#fff; font-family:'SF Mono',monospace; letter-spacing:-0.5px;">${r.vis}</div>
                    </div>
                    <div style="background:#161618; border-radius:8px; padding:10px 12px; border:1px solid #222;">
                        <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.6px; margin-bottom:5px;">CLOUD CLEARANCE</div>
                        <div style="font-size:12px; font-weight:700; color:#ddd; line-height:1.55;">${r.cloud}</div>
                    </div>
                </div>
                ${amCloudSVG(r.cloud)}
            </div>`).join('');

        return `
        <div style="border-radius:12px; border:1px solid ${c}33; overflow:hidden;">
            <div style="padding:14px 16px; background:${c}18; display:flex; align-items:center; gap:12px;">
                <div style="width:36px; height:36px; border-radius:8px; background:${c}; display:flex; align-items:center; justify-content:center; font-size:15px; font-weight:900; color:#000; flex-shrink:0;">${d.cls}</div>
                <div style="flex:1; min-width:0;">
                    <div style="font-size:13px; font-weight:800; color:var(--text); margin-bottom:2px;">Class ${d.cls}</div>
                    <div style="font-size:12px; color:var(--sub-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${d.altitude}</div>
                </div>
                ${allSame ? `<div style="font-size:12px; color:var(--sub-text); background:#2a2a2c; border-radius:4px; padding:3px 8px; font-weight:700; flex-shrink:0; white-space:nowrap;">DAY = NIGHT</div>` : ''}
            </div>
            <div style="background:#0a0a0c;">
                <!-- Chart appearance -->
                <div style="padding:10px 16px; border-bottom:1px solid #1a1a1a; display:flex; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                    <div style="flex-shrink:0; margin-top:1px;">${chartBadge}</div>
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.5px; margin-bottom:2px;">SECTIONAL CHART</div>
                        <div style="font-size:12px; color:var(--sub-text); line-height:1.4;">${d.chart.color} — ${d.chart.shape}</div>
                    </div>
                </div>
                <!-- Weather rows -->
                ${rowsHtml || `<div style="padding:14px 16px; font-size:12px; color:var(--sub-text); text-align:center;">No ${amState.mode}-specific rows.</div>`}
                <!-- Qualifications -->
                <div style="padding:10px 16px 14px; border-top:1px solid #1a1a1a;">
                    <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.5px; margin-bottom:8px;">PILOT QUALIFICATIONS</div>
                    ${qualHtml}
                </div>
            </div>
        </div>`;
    }).join('');
}

function amCloudSVG(cloud) {
    const isClear = cloud === 'Clear of clouds';
    const isHigh  = cloud.includes('1 SM horiz');
    const belowLbl = isHigh ? '1,000 ft' : '500 ft';
    const aboveLbl = '1,000 ft';
    const horizLbl = isHigh ? '1 SM' : '2,000 ft';

    if (isClear) {
        return `<div style="margin:8px 0 2px; padding:10px 12px; background:#0d1f0d; border-radius:8px; border:1px solid #1a3a1a; text-align:center;">
            <span style="font-size:12px; color:#32d74b; font-weight:700; letter-spacing:0.4px;">CLEAR OF CLOUDS — no separation required</span>
        </div>`;
    }

    return `<div style="margin:10px 0 2px;">
        <div style="font-size:12px; color:var(--sub-text); font-weight:700; letter-spacing:0.5px; margin-bottom:4px;">CLEARANCE DIAGRAM</div>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 132" width="100%" style="display:block; overflow:visible;">
          <defs>
            <!-- Cloud body gradient — top cloud -->
            <radialGradient id="acg-t" cx="48%" cy="38%" r="62%">
              <stop offset="0%"   stop-color="#3e5580"/>
              <stop offset="55%"  stop-color="#1e2e4a"/>
              <stop offset="100%" stop-color="#0e1624" stop-opacity="0.55"/>
            </radialGradient>
            <!-- Cloud body gradient — bottom cloud (flipped) -->
            <radialGradient id="acg-b" cx="48%" cy="62%" r="62%">
              <stop offset="0%"   stop-color="#3e5580"/>
              <stop offset="55%"  stop-color="#1e2e4a"/>
              <stop offset="100%" stop-color="#0e1624" stop-opacity="0.55"/>
            </radialGradient>
            <!-- Cloud body gradient — side cloud -->
            <radialGradient id="acg-s" cx="48%" cy="38%" r="62%">
              <stop offset="0%"   stop-color="#3e5580"/>
              <stop offset="55%"  stop-color="#1e2e4a"/>
              <stop offset="100%" stop-color="#0e1624" stop-opacity="0.55"/>
            </radialGradient>
            <!-- Soft volumetric glow on clouds -->
            <filter id="acf-cld" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="2.2" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <!-- Blue glow behind aircraft -->
            <filter id="acf-plane" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="blur"/>
              <feFlood flood-color="#0a84ff" flood-opacity="0.35" result="clr"/>
              <feComposite in="clr" in2="blur" operator="in" result="glow"/>
              <feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>

          <!-- ══ CLOUD ABOVE ══ -->
          <g filter="url(#acf-cld)">
            <!-- depth shadow -->
            <ellipse cx="83" cy="22" rx="32" ry="11" fill="#090e18" opacity="0.6"/>
            <!-- left puff -->
            <ellipse cx="62"  cy="21" rx="22" ry="10" fill="url(#acg-t)"/>
            <!-- right puff -->
            <ellipse cx="103" cy="21" rx="22" ry="10" fill="url(#acg-t)"/>
            <!-- dome -->
            <ellipse cx="82"  cy="13" rx="30" ry="12" fill="url(#acg-t)"/>
            <!-- top shimmer highlight -->
            <ellipse cx="78"  cy="10" rx="13" ry="4.5" fill="#6080b0" opacity="0.22"/>
            <!-- outline strokes -->
            <ellipse cx="82"  cy="13" rx="30" ry="12"  fill="none" stroke="#4a6590" stroke-width="0.8" opacity="0.55"/>
            <ellipse cx="62"  cy="21" rx="22" ry="10"  fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
            <ellipse cx="103" cy="21" rx="22" ry="10"  fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
            <text x="82" y="16" text-anchor="middle" fill="#6888b8" font-size="7" font-family="monospace" font-weight="700" letter-spacing="0.8">CLOUD</text>
          </g>

          <!-- ══ VERTICAL MEASURE — above aircraft ══ -->
          <line x1="82" y1="28" x2="82" y2="52" stroke="#ff9f0a" stroke-width="1.2" stroke-dasharray="3,2.5" opacity="0.9"/>
          <!-- tick marks -->
          <line x1="78" y1="28" x2="86" y2="28" stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <line x1="78" y1="52" x2="86" y2="52" stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <text x="91" y="39" fill="#ff9f0a" font-size="9.5" font-family="monospace" font-weight="800">${belowLbl}</text>
          <text x="91" y="51" fill="#4a5060"  font-size="8"   font-family="monospace">below</text>

          <!-- ══ AIRCRAFT (diamond.png) ══ -->
          <g filter="url(#acf-plane)">
            <image href="/diamond.png" x="69" y="52" width="26" height="26" opacity="0.97"/>
          </g>

          <!-- ══ VERTICAL MEASURE — below aircraft ══ -->
          <line x1="82" y1="80" x2="82" y2="104" stroke="#ff9f0a" stroke-width="1.2" stroke-dasharray="3,2.5" opacity="0.9"/>
          <line x1="78" y1="80"  x2="86" y2="80"  stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <line x1="78" y1="104" x2="86" y2="104" stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <text x="91" y="91"  fill="#ff9f0a" font-size="9.5" font-family="monospace" font-weight="800">${aboveLbl}</text>
          <text x="91" y="102" fill="#4a5060"  font-size="8"   font-family="monospace">above</text>

          <!-- ══ CLOUD BELOW ══ -->
          <g filter="url(#acf-cld)">
            <ellipse cx="83" cy="110" rx="32" ry="11" fill="#090e18" opacity="0.6"/>
            <ellipse cx="62"  cy="111" rx="22" ry="10" fill="url(#acg-b)"/>
            <ellipse cx="103" cy="111" rx="22" ry="10" fill="url(#acg-b)"/>
            <ellipse cx="82"  cy="119" rx="30" ry="12" fill="url(#acg-b)"/>
            <!-- bottom shadow rim -->
            <ellipse cx="82"  cy="122" rx="20" ry="4" fill="#090e18" opacity="0.35"/>
            <ellipse cx="82"  cy="119" rx="30" ry="12" fill="none" stroke="#4a6590" stroke-width="0.8" opacity="0.55"/>
            <ellipse cx="62"  cy="111" rx="22" ry="10" fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
            <ellipse cx="103" cy="111" rx="22" ry="10" fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
            <text x="82" y="118" text-anchor="middle" fill="#6888b8" font-size="7" font-family="monospace" font-weight="700" letter-spacing="0.8">CLOUD</text>
          </g>

          <!-- ══ HORIZONTAL MEASURE — side cloud ══ -->
          <line x1="120" y1="65" x2="222" y2="65" stroke="#ff9f0a" stroke-width="1.2" stroke-dasharray="3,2.5" opacity="0.9"/>
          <line x1="120" y1="61" x2="120" y2="69" stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <line x1="222" y1="61" x2="222" y2="69" stroke="#ff9f0a" stroke-width="1" opacity="0.7"/>
          <text x="171" y="58" text-anchor="middle" fill="#ff9f0a" font-size="9.5" font-family="monospace" font-weight="800">${horizLbl}</text>
          <text x="171" y="76" text-anchor="middle" fill="#4a5060"  font-size="8"   font-family="monospace">horizontal</text>

          <!-- ══ SIDE CLOUD ══ -->
          <g filter="url(#acf-cld)">
            <ellipse cx="250" cy="66" rx="28" ry="11" fill="#090e18" opacity="0.6"/>
            <ellipse cx="234" cy="63" rx="20" ry="10" fill="url(#acg-s)"/>
            <ellipse cx="265" cy="63" rx="20" ry="10" fill="url(#acg-s)"/>
            <ellipse cx="249" cy="56" rx="25" ry="11" fill="url(#acg-s)"/>
            <ellipse cx="246" cy="53" rx="11" ry="4"  fill="#6080b0" opacity="0.18"/>
            <ellipse cx="249" cy="56" rx="25" ry="11" fill="none" stroke="#4a6590" stroke-width="0.8" opacity="0.55"/>
            <ellipse cx="234" cy="63" rx="20" ry="10" fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
            <ellipse cx="265" cy="63" rx="20" ry="10" fill="none" stroke="#3a5070" stroke-width="0.6" opacity="0.4"/>
          </g>
        </svg>
    </div>`;
}

// ================================================================
// MORSE CODE TRAINER
// ================================================================
const MORSE_TABLE = {
    'A':'.-',   'B':'-...',  'C':'-.-.',  'D':'-..',   'E':'.',
    'F':'..-.',  'G':'--.',   'H':'....',  'I':'..',    'J':'.---',
    'K':'-.-',   'L':'.-..',  'M':'--',    'N':'-.',    'O':'---',
    'P':'.--.',  'Q':'--.-',  'R':'.-.',   'S':'...',   'T':'-',
    'U':'..-',   'V':'...-',  'W':'.--',   'X':'-..-',  'Y':'-.--',
    'Z':'--..',
    '0':'-----', '1':'.----', '2':'..---', '3':'...--', '4':'....-',
    '5':'.....', '6':'-....', '7':'--...', '8':'---..',  '9':'----.'
};

const MORSE_CAT = {
    'A':'letter','B':'letter','C':'letter','D':'letter','E':'letter',
    'F':'letter','G':'letter','H':'letter','I':'letter','J':'letter',
    'K':'letter','L':'letter','M':'letter','N':'letter','O':'letter',
    'P':'letter','Q':'letter','R':'letter','S':'letter','T':'letter',
    'U':'letter','V':'letter','W':'letter','X':'letter','Y':'letter','Z':'letter',
    '0':'number','1':'number','2':'number','3':'number','4':'number',
    '5':'number','6':'number','7':'number','8':'number','9':'number'
};

const MORSE_VOR = ['VOR','NDB','RCT','TPE','RJT','LAX','SFO','ORD','JFK'];

let _morseMode = 'learn';
let _morseListenChar = 'A';
let _morseQuizChar = 'A';
let _morseScore = 0;
let _morseStreak = 0;
let _morseQNum = 0;
let _morseAudioCtx = null;

function initMorseTrainer() {
    renderMorseTable();
}

function setMorseMode(mode) {
    stopMorse();
    _morseMode = mode;
    ['learn','listen','quiz','words'].forEach(m => {
        const btn   = document.getElementById('morseBtn-' + m);
        const panel = document.getElementById('morse' + m.charAt(0).toUpperCase() + m.slice(1) + 'Panel');
        if (btn) {
            btn.style.background = m === mode ? '#e8a020' : 'transparent';
            btn.style.color      = m === mode ? '#000'    : 'var(--sub-text)';
        }
        if (panel) panel.style.display = m === mode ? '' : 'none';
    });
    if (mode === 'quiz')   startMorseQuiz();
    if (mode === 'words')  initMorseWords();
    if (mode === 'listen') {
        newMorseListenChar();
        const inp = document.getElementById('morseListenInput');
        if (inp) { inp.value = ''; inp.focus(); }
    }
}

// ── LEARN ────────────────────────────────────────────────────────────
function renderMorseTable(filter = '', cat = 'all') {
    const grid = document.getElementById('morseTableGrid');
    if (!grid) return;
    const entries = Object.entries(MORSE_TABLE).filter(([k]) => {
        const catOk = cat === 'all' || MORSE_CAT[k] === cat;
        const fOk   = !filter || k.includes(filter.toUpperCase()) || MORSE_TABLE[k].includes(filter);
        return catOk && fOk;
    });
    grid.innerHTML = entries.map(([char, code]) => `
        <div onclick="playMorse('${code}')"
             style="background:#111;border:2px solid #333;border-radius:8px;padding:10px 6px;text-align:center;cursor:pointer;transition:all 0.15s;"
             onmouseover="this.style.borderColor='#e8a020';this.style.background='#1a1600'"
             onmouseout="this.style.borderColor='#333';this.style.background='#111'">
            <div style="font-size:22px;font-weight:900;color:#fff;font-family:'SF Mono',monospace;">${char}</div>
            <div style="font-size:14px;letter-spacing:3px;color:#e8a020;margin:4px 0;font-family:'SF Mono',monospace;">${code}</div>
            <div style="font-size:12px;color:var(--sub-text);letter-spacing:1px;">${code.replace(/\./g,'DI-').replace(/-/g,'DAH ').replace(/DI-/g,'DIT ').trim()}</div>
        </div>`).join('');
}

function filterMorseTable(val) {
    const cat = document.getElementById('morseFilterCat')?.value || 'all';
    renderMorseTable(val, cat);
}

// ── AUDIO ────────────────────────────────────────────────────────────
// Scheduled tones, so a new play, a mode change or leaving the tool can silence them.
let _morseNodes = [];
function stopMorse() {
    _morseNodes.forEach(o => { try { o.stop(); } catch (e) { /* already stopped */ } });
    _morseNodes = [];
}
function getMorseAudioCtx() {
    if (!_morseAudioCtx) _morseAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (_morseAudioCtx.state === 'suspended') _morseAudioCtx.resume();
    return _morseAudioCtx;
}

async function playMorse(code, freq = 700, wpm = 15) {
    stopMorse();
    const ctx = getMorseAudioCtx();
    const unit = 1.2 / wpm; // seconds per dot
    let t = ctx.currentTime + 0.05;
    for (const sym of code) {
        const dur = sym === '.' ? unit : unit * 3;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.connect(gain); gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.4, t + 0.005);
        gain.gain.setValueAtTime(0.4, t + dur - 0.005);
        gain.gain.linearRampToValueAtTime(0, t + dur);
        osc.start(t); osc.stop(t + dur + 0.01); _morseNodes.push(osc);
        t += dur + unit; // inter-element gap
    }
}

function playMorseChar(char) {
    const code = MORSE_TABLE[char.toUpperCase()];
    if (code) playMorse(code);
}

// ── LISTEN ───────────────────────────────────────────────────────────
function newMorseListenChar() {
    const keys = Object.keys(MORSE_TABLE);
    _morseListenChar = keys[Math.floor(Math.random() * keys.length)];
    const disp = document.getElementById('morseListenDisplay');
    if (disp) disp.textContent = '?';
    const fb = document.getElementById('morseListenFeedback');
    if (fb) { fb.textContent = ''; fb.style.color = ''; }
    const inp = document.getElementById('morseListenInput');
    if (inp) inp.value = '';
}

function playMorseListenChar() {
    playMorseChar(_morseListenChar);
}

function checkMorseListenAnswer(val) {
    if (!val) return;
    const fb = document.getElementById('morseListenFeedback');
    const disp = document.getElementById('morseListenDisplay');
    const inp = document.getElementById('morseListenInput');
    if (val.toUpperCase() === _morseListenChar) {
        if (fb) { fb.textContent = '✓ Correct! — ' + MORSE_TABLE[_morseListenChar]; fb.style.color = 'var(--success)'; }
        if (disp) disp.textContent = _morseListenChar;
        setTimeout(() => { newMorseListenChar(); if (inp) inp.value = ''; }, 1200);
    } else if (val.length >= 1) {
        if (fb) { fb.textContent = '✗ Try again'; fb.style.color = 'var(--danger)'; }
        setTimeout(() => { if (inp) inp.value = ''; }, 400);
    }
}

// ── QUIZ ─────────────────────────────────────────────────────────────
function startMorseQuiz() {
    _morseScore = 0; _morseStreak = 0; _morseQNum = 0;
    updateMorseQuizStats();
    nextMorseQuiz();
}

function updateMorseQuizStats() {
    const s = document.getElementById('morseScore'); if (s) s.textContent = _morseScore;
    const st = document.getElementById('morseStreak'); if (st) st.textContent = _morseStreak;
    const q = document.getElementById('morseQNum'); if (q) q.textContent = Math.max(1, _morseQNum);
}

function nextMorseQuiz() {
    const keys = Object.keys(MORSE_TABLE);
    _morseQuizChar = keys[Math.floor(Math.random() * keys.length)];
    _morseQNum++;
    updateMorseQuizStats();

    const charEl = document.getElementById('morseQuizChar');
    const fb = document.getElementById('morseQuizFeedback');
    const nextBtn = document.getElementById('morseNextBtn');
    const optEl = document.getElementById('morseQuizOptions');
    const promptEl = document.getElementById('morseQuizPrompt');

    if (charEl) charEl.textContent = _morseQuizChar;
    if (fb) { fb.textContent = ''; }
    if (nextBtn) { nextBtn.style.display = 'none'; nextBtn.textContent = 'Next →'; nextBtn.onclick = nextMorseQuiz; }

    // Decide question direction (50/50): char→code or code→char
    const mode = Math.random() > 0.5 ? 'char2code' : 'code2char';
    const correct = MORSE_TABLE[_morseQuizChar];

    if (mode === 'char2code') {
        if (promptEl) promptEl.textContent = 'What is the Morse code for:';
        if (charEl) { charEl.textContent = _morseQuizChar; charEl.style.fontSize = '68px'; charEl.style.letterSpacing = ''; }
        // 4 options: correct + 3 wrong codes
        const wrongs = keys.filter(k => k !== _morseQuizChar).sort(() => Math.random()-0.5).slice(0,3).map(k => MORSE_TABLE[k]);
        const opts = [correct, ...wrongs].sort(() => Math.random()-0.5);
        if (optEl) optEl.innerHTML = opts.map(o => `
            <button onclick="answerMorseQuiz('${o}','${correct}','char2code')"
                    style="background:#111;border:2px solid #444;border-radius:8px;padding:12px;font-size:16px;font-family:'SF Mono',monospace;color:#fff;cursor:pointer;letter-spacing:4px;transition:all 0.15s;">${o}</button>`).join('');
    } else {
        if (promptEl) promptEl.textContent = 'Which character is this code?';
        if (charEl) { charEl.textContent = correct; charEl.style.fontSize = correct.length > 4 ? '28px' : '40px'; charEl.style.letterSpacing = '6px'; }
        const wrongs = keys.filter(k => k !== _morseQuizChar).sort(() => Math.random()-0.5).slice(0,3);
        const opts = [_morseQuizChar, ...wrongs].sort(() => Math.random()-0.5);
        if (optEl) optEl.innerHTML = opts.map(o => `
            <button onclick="answerMorseQuiz('${o}','${_morseQuizChar}','code2char')"
                    style="background:#111;border:2px solid #444;border-radius:8px;padding:12px;font-size:22px;font-family:'SF Mono',monospace;color:#fff;cursor:pointer;transition:all 0.15s;">${o}</button>`).join('');
    }
}

function answerMorseQuiz(chosen, correct, mode) {
    const fb = document.getElementById('morseQuizFeedback');
    const nextBtn = document.getElementById('morseNextBtn');
    const opts = document.querySelectorAll('#morseQuizOptions button');
    opts.forEach(b => b.disabled = true);

    if (chosen === correct) {
        _morseScore++; _morseStreak++;
        if (fb) { fb.textContent = '✓ Correct!'; fb.style.color = 'var(--success)'; }
        opts.forEach(b => { if (b.textContent.trim() === correct) b.style.background = 'rgba(48,209,88,0.2)'; });
        playMorseChar(_morseQuizChar);
    } else {
        _morseStreak = 0;
        if (fb) { fb.textContent = `✗ It was: ${correct}`; fb.style.color = 'var(--danger)'; }
        opts.forEach(b => {
            if (b.textContent.trim() === chosen) b.style.background = 'rgba(255,69,58,0.2)';
            if (b.textContent.trim() === correct) b.style.background = 'rgba(48,209,88,0.15)';
        });
    }
    updateMorseQuizStats();
    if (nextBtn) nextBtn.style.display = '';
    if (_morseQNum >= 10) {
        if (fb) { fb.textContent += ` — Round done: ${_morseScore}/10`; }
        if (nextBtn) { nextBtn.textContent = `New round (last: ${_morseScore}/10)`; nextBtn.onclick = startMorseQuiz; }
    }
}

function playMorseQuizHint() { playMorseChar(_morseQuizChar); }

// ── WORDS MODE ────────────────────────────────────────────────────────────
const MORSE_WORD_LISTS = {
    aviation: [
        'METAR','ATIS','SIGMET','AIRMET','NOTAM','TACAN','VORTAC',
        'CLEARANCE','DEPARTURE','APPROACH','TOWER','GROUND','CENTER',
        'SQUAWK','TRANSPONDER','IFR','VFR','LIFR','MVFR',
        'RCTP','RJTT','EDDM','EGLL','KMHR','WSSS','VHHH',
    ],
    alphabet: [
        'ALPHA','BRAVO','CHARLIE','DELTA','ECHO','FOXTROT','GOLF',
        'HOTEL','INDIA','JULIET','KILO','LIMA','MIKE','NOVEMBER',
        'OSCAR','PAPA','QUEBEC','ROMEO','SIERRA','TANGO','UNIFORM',
        'VICTOR','WHISKEY','XRAY','YANKEE','ZULU',
    ],
    callsign: [
        'UNITED','DELTA','CATHAY','CHINA','JAPAN','KOREAN','EVA',
        'SINGAPORE','EMIRATES','LUFTHANSA','BRITISH','AIR FRANCE',
        'N12345','B18101','JA8088','HL7700','9V STD',
    ],
};

let _morseWordsCat    = 'aviation';
let _morseCurrentWord = '';
let _morseWordsScore  = 0;

function setWordsCat(cat) {
    _morseWordsCat = cat;
    document.querySelectorAll('[id^="mwCat-"]').forEach(btn => {
        const active = btn.id === 'mwCat-' + cat;
        btn.style.background    = active ? '#e8a020' : 'transparent';
        btn.style.color         = active ? '#000'    : 'var(--sub-text)';
        btn.style.borderColor   = active ? '#e8a020' : '#444';
    });
    const customRow = document.getElementById('morseWordsCustomRow');
    if (customRow) customRow.style.display = cat === 'custom' ? 'flex' : 'none';
    if (cat !== 'custom') newMorseWord();
}

function initMorseWords() {
    _morseWordsScore = 0;
    updateWordsScore();
    setWordsCat('aviation');
}

function newMorseWord() {
    const list = MORSE_WORD_LISTS[_morseWordsCat] || MORSE_WORD_LISTS.aviation;
    _morseCurrentWord = list[Math.floor(Math.random() * list.length)].replace(/\s+/g,' ').toUpperCase();
    const disp = document.getElementById('morseWordsDisplay');
    const inp  = document.getElementById('morseWordsInput');
    const fb   = document.getElementById('morseWordsFeedback');
    if (disp) disp.innerHTML = '<span style="font-size:32px;letter-spacing:6px;font-family:\'SF Mono\',monospace;color:#e8a020;font-weight:900;">?</span>';
    if (inp)  { inp.value = ''; }
    if (fb)   { fb.textContent = ''; fb.style.color = ''; }
}

function playMorseWord() {
    if (!_morseCurrentWord) return;
    stopMorse();
    const wpm = Math.min(30, Math.max(5, parseInt(document.getElementById('morseWpmInput')?.value, 10) || 12));
    const ctx  = getMorseAudioCtx();
    const unit = 1.2 / wpm;
    let t = ctx.currentTime + 0.1;
    for (const char of _morseCurrentWord) {
        if (char === ' ') { t += unit * 7; continue; }
        const code = MORSE_TABLE[char];
        if (!code) { t += unit * 3; continue; }
        for (const sym of code) {
            const dur = sym === '.' ? unit : unit * 3;
            const osc  = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = 700;
            osc.connect(gain); gain.connect(ctx.destination);
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(0.4, t + 0.005);
            gain.gain.setValueAtTime(0.4, t + dur - 0.005);
            gain.gain.linearRampToValueAtTime(0, t + dur);
            osc.start(t); osc.stop(t + dur + 0.01); _morseNodes.push(osc);
            t += dur + unit;
        }
        t += unit * 2; // inter-char gap (unit * 3 total with the intra-char gap)
    }
}

function playWordsCustom() {
    const val = document.getElementById('morseWordsCustomInput')?.value.trim().toUpperCase();
    if (!val) return;
    _morseCurrentWord = val;
    const disp = document.getElementById('morseWordsDisplay');
    if (disp) disp.innerHTML = '<span style="font-size:32px;letter-spacing:6px;font-family:\'SF Mono\',monospace;color:var(--sub-text);font-weight:900;">▶ Playing...</span>';
    playMorseWord();
}

function checkMorseWordAnswer(inp) {
    const val = inp.value.toUpperCase().trim();
    const fb  = document.getElementById('morseWordsFeedback');
    const disp = document.getElementById('morseWordsDisplay');
    if (!val || !_morseCurrentWord) return;
    if (val === _morseCurrentWord) {
        _morseWordsScore++;
        updateWordsScore();
        if (fb) { fb.textContent = `✓ Correct! — ${_morseCurrentWord}`; fb.style.color = '#30d158'; }
        if (disp) disp.innerHTML = `<span style="font-size:28px;letter-spacing:4px;font-family:'SF Mono',monospace;color:#30d158;font-weight:900;">${_morseCurrentWord}</span>`;
        setTimeout(() => { inp.value = ''; newMorseWord(); }, 1400);
    }
}

function skipMorseWord() {
    const fb   = document.getElementById('morseWordsFeedback');
    const disp = document.getElementById('morseWordsDisplay');
    if (fb) { fb.textContent = `Answer: ${_morseCurrentWord}`; fb.style.color = '#ff9f0a'; }
    if (disp) disp.innerHTML = `<span style="font-size:28px;letter-spacing:4px;font-family:'SF Mono',monospace;color:#ff9f0a;font-weight:900;">${_morseCurrentWord}</span>`;
    setTimeout(() => newMorseWord(), 1800);
}

function updateWordsScore() {
    const el = document.getElementById('morseWordsScore');
    if (el) el.textContent = _morseWordsScore;
}


// ============================================================================
// 1:60 RULE TRAINING TOOL
// ============================================================================

let _160 = { topic: 'course', mode: 'ref', quizQ: null, quizScore: 0, quizTotal: 0 };

function init160Rule() {
    set160Topic('course');
}

/* ── Topic & mode navigation ── */
function set160Topic(t) {
    _160.topic = t;
    // BUG FIX: reset quiz state on topic switch — score from Course quiz was
    // carrying over to Wind quiz, and the button said "Next Question" on a fresh topic.
    _160.quizScore = 0;
    _160.quizTotal = 0;
    _160.quizQ = null;
    ['course','wind','tod','rod','tri','alt'].forEach(id => {
        const b = document.getElementById('r60t-' + id);
        if (b) { b.style.background = id === t ? '#e8a020' : 'transparent'; b.style.color = id === t ? '#000' : 'var(--sub-text)'; }
    });
    set160Mode(_160.mode);
}

function set160Mode(m) {
    _160.mode = m;
    // Reset quiz question state when entering quiz mode so it always starts fresh
    if (m === 'quiz') _160.quizQ = null;
    ['ref','calc','example','quiz'].forEach(id => {
        const b = document.getElementById('r60m-' + id);
        if (b) { b.style.background = id === m ? '#e8a020' : 'transparent'; b.style.color = id === m ? '#000' : 'var(--sub-text)'; }
    });
    render160();
}

/* ── Master renderer ── */
function render160() {
    const el = document.getElementById('r60Content');
    if (!el) return;
    const key = _160.topic + '_' + _160.mode;
    const renderers = {
        course_ref: r60_courseRef, course_calc: r60_courseCalc, course_example: r60_courseExample, course_quiz: r60_courseQuiz,
        wind_ref: r60_windRef, wind_calc: r60_windCalc, wind_example: r60_windExample, wind_quiz: r60_windQuiz,
        tod_ref: r60_todRef, tod_calc: r60_todCalc, tod_example: r60_todExample, tod_quiz: r60_todQuiz,
        rod_ref: r60_rodRef, rod_calc: r60_rodCalc, rod_example: r60_rodExample, rod_quiz: r60_rodQuiz,
        tri_ref: r60_triRef, tri_calc: r60_triCalc, tri_example: r60_triExample, tri_quiz: r60_triQuiz,
        alt_ref: r60_altRef, alt_calc: r60_altCalc, alt_example: r60_altExample, alt_quiz: r60_altQuiz,
    };
    el.innerHTML = renderers[key] ? renderers[key]() : '';
    // Post-render init for wind triangle calc
    if (key === 'tri_calc') renderTriInputs();
}

/* ── Helpers ── */
function _card(title, body) { return `<div style="background:#111;border:1px solid #333;border-radius:10px;padding:14px;margin-bottom:12px;"><div style="font-weight:800;font-size:13px;margin-bottom:8px;color:#e8a020;">${title}</div><div style="font-size:12px;color:#ccc;line-height:1.7;">${body}</div></div>`; }
function _formula(f) { return `<div style="background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 14px;margin:8px 0;font-family:'SF Mono',monospace;font-size:13px;color:#e8a020;text-align:center;font-weight:700;">${f}</div>`; }
function _inp(id, ph, w) { return `<input id="${id}" type="number" placeholder="${ph}" style="width:${w||'100%'};background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-bottom:8px;" oninput="r60AutoCalc()">`; }
function _result(id) { return `<div id="${id}" style="background:#0a0a0a;border:2px solid #333;border-radius:10px;padding:14px;margin-top:12px;font-size:13px;color:#ccc;line-height:1.8;min-height:40px;"></div>`; }
function _rand(a,b) { return Math.floor(Math.random()*(b-a+1))+a; }

// ========================= COURSE CORRECTION =========================

function r60_courseRef() {
    return _card('1:60 Rule — Basic Principle',
        'For small angles (< 15°), 1° off course at 60 NM = 1 NM displacement.<br><br>' +
        _formula('sin θ ≈ tan θ ≈ θ / 60 &nbsp; (θ in degrees)') +
        'At any distance: <b>θ°</b> off course at <b>D</b> NM = <b>D × θ / 60</b> NM displacement.'
    ) +
    _card('Track Error (TE)',
        _formula('TE = (Distance Off × 60) / Distance Flown') +
        'TE tells you how many degrees you have drifted from the planned course.'
    ) +
    _card('Closing Angle (CA)',
        _formula('CA = (Distance Off × 60) / Distance Remaining') +
        'CA is the angle needed to fly from current position to the destination.'
    ) +
    _card('Direct to Waypoint',
        _formula('Heading Change = TE + CA') +
        '1. Calculate TE from distance flown<br>2. Calculate CA from distance remaining<br>3. Add both for total heading change toward the destination.'
    ) +
    _card('Double Track Error',
        _formula('Heading Change = 2 × TE') +
        'Used when you want to regain the <b>original course line</b> (not fly direct to destination).<br>' +
        'Fly the corrected heading for the <b>same distance</b> already flown, then reduce correction to 1 × TE to maintain course.'
    );
}

function r60_courseCalc() {
    return '<div style="font-weight:800;font-size:13px;margin-bottom:12px;color:#fff;">Course Correction Calculator</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_distOff','Distance Off Track (NM)','100%') +
        _inp('r60_distFlown','Distance Flown (NM)','100%') +
    '</div>' +
    _inp('r60_totalDist','Total Route Distance (NM)') +
    _result('r60_courseResult');
}

function r60AutoCalc() {
    if (_160.topic === 'course' && _160.mode === 'calc') calcCourse160();
    if (_160.topic === 'wind' && _160.mode === 'calc') calcWind160();
    if (_160.topic === 'tod' && _160.mode === 'calc') calcTOD160();
    if (_160.topic === 'rod' && _160.mode === 'calc') calcROD160();
    if (_160.topic === 'tri' && _160.mode === 'calc') calcTri();
    if (_160.topic === 'alt' && _160.mode === 'calc') calcAlt160();
}

function calcCourse160() {
    const off = parseFloat(document.getElementById('r60_distOff')?.value);
    const flown = parseFloat(document.getElementById('r60_distFlown')?.value);
    const total = parseFloat(document.getElementById('r60_totalDist')?.value);
    const el = document.getElementById('r60_courseResult');
    if (!el) return;
    let html = '';
    if (off > 0 && flown > 0) {
        const te = (off * 60) / flown;
        html += `<b style="color:#e8a020;">Track Error (TE):</b> ${te.toFixed(1)}°<br>`;
        html += `<b>Double TE correction:</b> ${(te * 2).toFixed(1)}°<br>`;
        if (total > flown) {
            const remain = total - flown;
            const ca = (off * 60) / remain;
            html += `<br><b style="color:#e8a020;">Closing Angle (CA):</b> ${ca.toFixed(1)}°<br>`;
            html += `<b>Direct-to heading change (TE + CA):</b> ${(te + ca).toFixed(1)}°`;
        }
    } else {
        html = '<span style="color:var(--sub-text);">Enter values above to calculate…</span>';
    }
    el.innerHTML = html;
}

function r60_courseExample() {
    return _card('Example — Oxford to Cambridge',
        '<b>Given:</b> Course 074°M, Distance 70 NM, Heading 065°M.<br>After 30 NM, pinpointed 4 NM left of track at Cranfield.<br><br>' +
        '<b>Step 1 — Track Error:</b>' + _formula('TE = (4 × 60) / 30 = 8° Left') +
        '<b>Step 2 — TMG:</b> 074° − 8° = 066°M<br><br>' +
        '<b>Step 3 — Closing Angle:</b> Distance remaining = 70 − 30 = 40 NM' + _formula('CA = (4 × 60) / 40 = 6°') +
        '<b>Step 4 — Heading Change:</b>' + _formula('TE + CA = 8° + 6° = 14° Right') +
        '<b>New Heading:</b> 065° + 14° = <b style="color:#30d158;">079°M</b>'
    ) +
    _card('Example — Double Track Error',
        '<b>Given:</b> Route X→Y, 60 NM, GS 90 kt. Depart 0940.<br>At 0956, fixed 4 NM right of track.<br><br>' +
        '<b>Time flown:</b> 16 min → Distance = 90 × 16/60 = 24 NM<br>' +
        '<b>TE:</b> (4 × 60) / 24 = <b>10° Right</b><br><br>' +
        '<b>Correction:</b> 2 × TE = <b>20° Left</b><br>' +
        '<b>Fly for:</b> same time (16 min) → regain track at <b>1012</b><br>' +
        '<b>Then:</b> turn <b>10° Right</b> to maintain course.'
    );
}

function r60_courseQuiz() {
    return _genQuiz('course');
}

// ========================= WIND CORRECTION =========================

function r60_windRef() {
    return _card('Crosswind Component (CWC)',
        _formula('CWC = Wind Speed × sin(Wind Angle)') +
        '<b>Quick sine table</b> (wind angle → factor):<br>' +
        '<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-top:6px;text-align:center;font-size:12px;">' +
        ['10°→0.2','20°→0.3','30°→0.5','40°→0.6','50°→0.8','60°→0.9','70°→0.9','80°→1.0','90°→1.0',''].map(s =>
            s ? `<span style="background:#1a1a1a;border-radius:4px;padding:4px;">${s}</span>` : '<span></span>'
        ).join('') + '</div>'
    ) +
    _card('Wind Correction Angle (WCA)',
        _formula('WCA = (CWC × 60) / TAS') +
        'Apply WCA <b>into</b> the wind: if wind from left, correct left.'
    ) +
    _card('Ground Speed (GS)',
        _formula('LWC = Wind Speed × cos(Wind Angle)') +
        _formula('GS = TAS ± LWC') +
        'Headwind: subtract. Tailwind: add.<br>' +
        '<b>Quick cosine:</b> cos θ = sin(90° − θ)'
    ) +
    _card('Sine Shortcut',
        'For mental math: <b>sin(N°) ≈ (N÷10 + 2) / 10</b><br>' +
        'Close for <b>20°–40°</b>: sin 30 = (3+2)/10 = 0.5 ✓.<br>' +
        '<span style="color:var(--sub-text);font-size:12px;">⚠️ Above 40° it under-estimates the crosswind (sin 60 gives 0.8, actual 0.87; sin 50 gives 0.7, actual 0.77), and below 20° it over-estimates (sin 10 gives 0.3, actual 0.17). Use the quick table above.</span>'
    );
}

function r60_windCalc() {
    return '<div style="font-weight:800;font-size:13px;margin-bottom:12px;color:#fff;">Wind Correction Calculator</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_rwyHdg','Runway / Course (°)','100%') +
        _inp('r60_windDir','Wind Direction (°)','100%') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_windSpd','Wind Speed (kt)','100%') +
        _inp('r60_tas','TAS (kt)','100%') +
    '</div>' +
    _result('r60_windResult');
}

function calcWind160() {
    const rwy = parseFloat(document.getElementById('r60_rwyHdg')?.value);
    const wDir = parseFloat(document.getElementById('r60_windDir')?.value);
    const wSpd = parseFloat(document.getElementById('r60_windSpd')?.value);
    const tas = parseFloat(document.getElementById('r60_tas')?.value);
    const el = document.getElementById('r60_windResult');
    if (!el) return;
    if (isNaN(rwy) || isNaN(wDir) || isNaN(wSpd)) { el.innerHTML = '<span style="color:var(--sub-text);">Enter values above…</span>'; return; }
    let ww = wDir - rwy;
    if (ww > 180) ww -= 360;
    if (ww < -180) ww += 360;
    const wwRad = ww * Math.PI / 180;
    const cwc = wSpd * Math.sin(wwRad);     // +ve = from right, -ve = from left
    const lwc = wSpd * Math.cos(wwRad);     // +ve = headwind, -ve = tailwind
    const cwcDir = cwc > 0.1 ? 'from Right' : cwc < -0.1 ? 'from Left' : '';
    const hwLabel = lwc >= 0 ? 'Headwind' : 'Tailwind';
    let html = `<b style="color:#e8a020;">Wind Angle:</b> ${Math.abs(ww).toFixed(0)}° ${cwcDir}<br>`;
    html += `<b>Crosswind:</b> ${Math.abs(cwc).toFixed(1)} kt ${cwcDir}<br>`;
    html += `<b>${hwLabel}:</b> ${Math.abs(lwc).toFixed(1)} kt<br>`;
    if (!isNaN(tas) && tas > 0) {
        const wca = (cwc * 60) / tas;       // +ve = steer right, -ve = steer left
        const hdg = rwy + wca;              // steer INTO wind
        const gs = tas - lwc;               // headwind subtracts, tailwind adds
        html += `<br><b style="color:#e8a020;">WCA:</b> ${Math.abs(wca).toFixed(1)}° ${wca > 0.1 ? 'Right' : wca < -0.1 ? 'Left' : ''}<br>`;
        html += `<b>Heading:</b> ${((Math.round(hdg) % 360) + 360) % 360 || 360}°<br>`;
        html += `<b>Ground Speed:</b> ${gs.toFixed(0)} kt`;
    }
    el.innerHTML = html;
}

function r60_windExample() {
    return _card('Example — Downwind Leg RWY 19',
        '<b>Given:</b> Course 010°M (downwind RWY 19), TAS 100 kt, Wind 230°/10 kt.<br><br>' +
        '<b>Wind Angle:</b> 230° − 010° = 220° → normalise: 360° − 220° = <b>140°</b> (from left)<br>' +
        '<span style="font-size:12px;color:var(--sub-text);">Note: sin(140°) = sin(180°−140°) = sin(40°) ≈ 0.64 — use the acute equivalent for the quick table.</span><br><br>' +
        '<b>CWC:</b> 10 × sin(140°) = 10 × 0.64 ≈ <b>6 kt</b> from left<br>' +
        '<b>WCA:</b> 6 × 60 / 100 = <b>4° left</b><br>' +
        '<b>Heading:</b> 010° − 4° = <b style="color:#30d158;">006°M</b><br><br>' +
        '<b>Tailwind component:</b> 10 × cos(40°) = 10 × 0.77 ≈ 8 kt tailwind<br>' +
        '<b>GS:</b> 100 + 8 = <b style="color:#30d158;">108 kt</b>'
    ) +
    _card('Mental Math — Tower Clearance',
        '<b>ATC:</b> "EVA 1, Runway 36, clear to land, wind 320 at 10"<br><br>' +
        '<b>Wind angle:</b> 360 − 320 = <b>40°</b><br>' +
        '<b>CWC:</b> 10 × sin(40) = 10 × 0.6 = <b>6 kt</b><br>' +
        '<b>HWC:</b> 10 × cos(40) = 10 × 0.7 = <b>7 kt</b><br><br>' +
        '<span style="color:#e8a020;">Practice doing this in your head every time tower gives you wind!</span>'
    );
}

function r60_windQuiz() { return _genQuiz('wind'); }

// ========================= TOP OF DESCENT =========================

function r60_todRef() {
    return _card('Top of Descent (TOD)',
        'On a 3° glideslope, the aircraft descends <b>300 ft per NM</b>.' +
        _formula('TOD (NM) = ΔAltitude / 300 &nbsp; (for 3°)') +
        _formula('TOD (NM) = ΔFlight Level / 3 &nbsp; (for 3°)') +
        'For other angles:' + _formula('TOD (NM) = ΔAltitude / (θ × 100)')
    ) +
    _card('Height at Distance',
        'To check you\'re on the correct glideslope:' +
        _formula('Height (ft AGL) = 300 × Range (NM) &nbsp; (for 3°)') +
        _formula('Height (ft AGL) = θ × 100 × Range &nbsp; (for θ°)') +
        'Example: 4 NM from runway on 3° → should be at 1200 ft AGL.'
    ) +
    _card('1° = 100 ft / NM',
        'Key relationship from the 1:60 rule applied to descent:<br>' +
        '1° flight path = 100 ft per NM<br>2° = 200 ft/NM<br>3° = 300 ft/NM<br>5° = 500 ft/NM'
    );
}

function r60_todCalc() {
    return '<div style="font-weight:800;font-size:13px;margin-bottom:12px;color:#fff;">TOD & Height Calculator</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_alt','Current Altitude (ft)','100%') +
        _inp('r60_elev','Airport Elevation (ft)','100%') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_gs','Glideslope Angle (°)','100%') +
        _inp('r60_range','Range from RWY (NM)','100%') +
    '</div>' +
    _result('r60_todResult');
}

function calcTOD160() {
    const alt = parseFloat(document.getElementById('r60_alt')?.value);
    const elev = parseFloat(document.getElementById('r60_elev')?.value);
    const gs = parseFloat(document.getElementById('r60_gs')?.value) || 3;
    const range = parseFloat(document.getElementById('r60_range')?.value);
    const el = document.getElementById('r60_todResult');
    if (!el) return;
    let html = '';
    if (!isNaN(alt) && !isNaN(elev)) {
        const dAlt = alt - elev;
        const tod = dAlt / (gs * 100);
        html += `<b style="color:#e8a020;">Altitude to lose:</b> ${dAlt.toLocaleString()} ft<br>`;
        html += `<b>TOD (${gs}° path):</b> ${tod.toFixed(1)} NM before airport<br>`;
    }
    if (!isNaN(range) && range > 0) {
        const correctHt = gs * 100 * range;
        html += `<br><b style="color:#e8a020;">Correct height at ${range} NM (${gs}°):</b> ${correctHt.toLocaleString()} ft AGL<br>`;
        if (!isNaN(elev)) html += `<b>Correct altitude:</b> ${(correctHt + elev).toLocaleString()} ft MSL`;
        if (!isNaN(alt) && !isNaN(elev)) {
            const diff = alt - (correctHt + elev);
            html += `<br><b>${diff > 0 ? '⚠️ TOO HIGH' : diff < 0 ? '⚠️ TOO LOW' : '✅ On path'}</b> by ${Math.abs(diff).toFixed(0)} ft`;
        }
    }
    if (!html) html = '<span style="color:var(--sub-text);">Enter altitude & elevation for TOD, or range for height check…</span>';
    el.innerHTML = html;
}

function r60_todExample() {
    return _card('Example — FL350 to Sea Level',
        '<b>Given:</b> FL350, airport at sea level, 3° descent.<br><br>' +
        '<b>TOD:</b> ΔFL / 3 = 350 / 3 = <b style="color:#30d158;">117 NM</b> before destination.'
    ) +
    _card('Example — 6500 ft to 800 ft Elevation',
        '<b>Given:</b> Alt 6500 ft, airport elevation 800 ft MSL, 3° path.<br><br>' +
        '<b>TOD:</b> (6500 − 800) / 300 = 5700 / 300 = <b style="color:#30d158;">19 NM</b> before destination.'
    ) +
    _card('Example — Height Check at 15 NM',
        '<b>Given:</b> DA-40 at 6500 ft, 15 NM from airport, elevation 1200 ft.<br><br>' +
        '<b>Correct height (3°):</b> 300 × 15 = 4500 ft AGL<br>' +
        '<b>Correct altitude:</b> 4500 + 1200 = 5700 ft MSL<br><br>' +
        'Aircraft is at 6500 ft → <b style="color:#ff453a;">800 ft too high!</b>'
    );
}

function r60_todQuiz() { return _genQuiz('tod'); }

// ========================= RATE OF DESCENT =========================

function r60_rodRef() {
    return _card('Vertical Speed from Flight Path Angle',
        _formula('V/S = (GS × θ × 100) / 60') +
        'Where GS is in knots, θ is flight path angle in degrees.<br><br>' +
        'Simplified for 3° glideslope:' +
        _formula('V/S = GS × 5') +
        'Example: GS 80 kt on 3° → V/S = 80 × 5 = 400 fpm'
    ) +
    _card('Flight Path Angle from Gradient',
        _formula('θ° = (1/100) × (ΔAlt / Distance)') +
        'Since 1° ≈ 100 ft/NM, gradient in ft/NM divided by 100 gives FPA.'
    ) +
    _card('V/S from Gradient + GS',
        _formula('V/S = Speed Factor × (ΔAlt / Distance)') +
        _formula('Speed Factor (SF) = GS / 60') +
        'When you know gradient (ft/NM) and ground speed, this gives required V/S directly.'
    ) +
    _card('Constant Rate Descent',
        'When given a fixed ROD (e.g. 500 fpm):<br>' +
        _formula('Descent Time = ΔAltitude / ROD') +
        _formula('Descent Distance = GS × Time / 60') +
        'Useful for ATC step-down clearances.'
    );
}

function r60_rodCalc() {
    return '<div style="font-weight:800;font-size:13px;margin-bottom:12px;color:#fff;">Rate of Descent Calculator</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_rodGS','Ground Speed (kt)','100%') +
        _inp('r60_rodAngle','Flight Path Angle (°)','100%') +
    '</div>' +
    '<div style="font-size:12px;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.5px;margin:10px 0 6px;font-weight:700;">— or gradient mode —</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_rodDAlt','ΔAltitude (ft)','100%') +
        _inp('r60_rodDist','Distance (NM)','100%') +
    '</div>' +
    _result('r60_rodResult');
}

function calcROD160() {
    const gs = parseFloat(document.getElementById('r60_rodGS')?.value);
    const angle = parseFloat(document.getElementById('r60_rodAngle')?.value);
    const dAlt = parseFloat(document.getElementById('r60_rodDAlt')?.value);
    const dist = parseFloat(document.getElementById('r60_rodDist')?.value);
    const el = document.getElementById('r60_rodResult');
    if (!el) return;
    let html = '';
    // Method 1: FPA + GS
    if (!isNaN(gs) && gs > 0 && !isNaN(angle) && angle > 0) {
        const vs = (gs * angle * 100) / 60;
        html += `<b style="color:#e8a020;">V/S from ${angle}° at ${gs} kt:</b> ${Math.round(vs)} fpm<br>`;
        if (angle === 3) html += `<span style="color:var(--sub-text);">Shortcut check: ${gs} × 5 = ${gs * 5} fpm</span><br>`;
    }
    // Method 2: Gradient
    if (!isNaN(dAlt) && dAlt > 0 && !isNaN(dist) && dist > 0) {
        const grad = dAlt / dist;
        const fpa = grad / 100;
        html += `${html ? '<br>' : ''}<b style="color:#e8a020;">Gradient:</b> ${grad.toFixed(0)} ft/NM<br>`;
        html += `<b>Flight Path Angle:</b> ${fpa.toFixed(1)}°<br>`;
        if (!isNaN(gs) && gs > 0) {
            const sf = gs / 60;
            const vs2 = sf * grad;
            html += `<b>Required V/S at ${gs} kt:</b> ${Math.round(vs2)} fpm`;
        }
    }
    if (!html) html = '<span style="color:var(--sub-text);">Enter GS + angle, or ΔAlt + distance…</span>';
    el.innerHTML = html;
}

function r60_rodExample() {
    return _card('Example — DA-40 on 5° Descent',
        '<b>Given:</b> GS 100 kt, descent angle 5°.<br><br>' +
        '<b>V/S</b> = (100 × 5 × 100) / 60 = <b style="color:#30d158;">833 fpm</b>'
    ) +
    _card('Example — 3° ILS, 75 kt + 5 kt Tailwind',
        '<b>GS:</b> 75 + 5 = 80 kt<br>' +
        '<b>V/S:</b> 80 × 5 = <b style="color:#30d158;">400 fpm</b>'
    ) +
    _card('Example — Gradient to V/S',
        '<b>Given:</b> DA-42 at 12000 ft, 9 NM from VOR, need to be at 7000 ft. GS 140 kt.<br><br>' +
        '<b>ΔAlt:</b> 12000 − 7000 = 5000 ft<br>' +
        '<b>V/S:</b> (140/60) × (5000/9) = 2.33 × 555.6 = <b style="color:#30d158;">1296 fpm</b>'
    ) +
    _card('Example — Constant Rate Descent',
        '<b>Given:</b> GS 135 kt, 11500 ft → 5500 ft, ROD 500 fpm.<br><br>' +
        '<b>Alt to lose:</b> 6000 ft<br>' +
        '<b>Time:</b> 6000 / 500 = 12 min<br>' +
        '<b>Distance:</b> 135 × 12 / 60 = <b style="color:#30d158;">27 NM</b>'
    );
}

function r60_rodQuiz() { return _genQuiz('rod'); }

// ========================= ALTITUDE CALCULATIONS =========================

function r60_altRef() {
    return _card('ISA Standard Atmosphere',
        'The International Standard Atmosphere (ISA) defines baseline conditions:<br><br>' +
        _formula('ISA Temp = 15°C − (Altitude × 2°C / 1000 ft)') +
        _formula('ISA Pressure = 1013.25 hPa at MSL, −1 hPa per 30 ft') +
        'ISA Deviation = Actual Temperature − ISA Temperature'
    ) +
    _card('Pressure Altitude (PA)',
        'The altitude at which the current pressure exists in the standard atmosphere.' +
        _formula('PA = Field Elevation + (1013.25 − QNH) × 30 ft/hPa') +
        'When QNH < 1013: PA is <b>higher</b> than indicated (pressure is lower than standard).<br>' +
        'When QNH > 1013: PA is <b>lower</b> than indicated.'
    ) +
    _card('True Altitude',
        'The actual altitude above MSL, corrected for non-standard temperature. The air column expands (warm) or contracts (cold) by <b>0.4% per °C</b> deviation from ISA.' +
        _formula('True Alt = Ind Alt + (Ind Alt − Terrain Elev) × ISA Dev × 0.4%') +
        'Only the air column above terrain is affected — terrain elevation itself does not change.<br><br>' +
        '<span style="color:#ff9f0a;">⚠️ Warmer than ISA → True altitude is HIGHER than indicated</span><br>' +
        '<span style="color:#00bfff;">❄️ Colder than ISA → True altitude is LOWER than indicated (dangerous!)</span>'
    ) +
    _card('Density Altitude (DA)',
        'The altitude in the standard atmosphere at which the current air density would exist. Critical for aircraft performance.' +
        _formula('DA = Pressure Altitude + ISA Deviation × 120 ft/°C') +
        'Warmer → higher DA → worse performance (longer takeoff, reduced climb).<br>' +
        'Cooler → lower DA → better performance.'
    );
}

function r60_altCalc() {
    return '<div style="font-weight:800;font-size:13px;margin-bottom:12px;color:#fff;">Altitude Calculator</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_altInd','Indicated Altitude (ft)','100%') +
        _inp('r60_altElev','Field / Terrain Elev (ft)','100%') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
        _inp('r60_altQNH','QNH (hPa)','100%') +
        _inp('r60_altOAT','OAT — Actual Temp (°C)','100%') +
    '</div>' +
    _result('r60_altResult');
}

function calcAlt160() {
    const indAlt = parseFloat(document.getElementById('r60_altInd')?.value);
    const elev = parseFloat(document.getElementById('r60_altElev')?.value);
    const qnh = parseFloat(document.getElementById('r60_altQNH')?.value);
    const oat = parseFloat(document.getElementById('r60_altOAT')?.value);
    const el = document.getElementById('r60_altResult');
    if (!el) return;
    if (qnh > 25 && qnh < 35) {
        el.innerHTML = '<span style="color:#ff9f0a;font-weight:700;">Looks like inHg — enter hPa (e.g. 1013)</span>';
        return;
    }

    const row = (label, val, color) => `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #1a1a1a;"><span style="color:var(--sub-text);font-size:12px;">${label}</span><span style="color:${color||'#fff'};font-size:13px;font-weight:700;">${val}</span></div>`;
    let html = '';

    // Pressure Altitude — ALWAYS based on field elevation (not indicated altitude).
    // PA = Field Elevation + (1013.25 − QNH) × 30
    // BUG FIX: was using indAlt as first preference, which is wrong. PA is defined
    // against field elevation; fall back to indAlt only when elev is not entered.
    let pa = null;
    const paRef = !isNaN(elev) ? elev : (!isNaN(indAlt) ? indAlt : null);
    if (paRef !== null && !isNaN(qnh)) {
        pa = paRef + (1013.25 - qnh) * 30;
        const paLabel = !isNaN(elev) ? 'Field Elevation' : 'Ind Alt (no elev)';
        html += row('Pressure Altitude', `${Math.round(pa).toLocaleString()} ft`, '#e8a020');
        html += `<div style="font-size:12px;color:var(--sub-text);padding:2px 0 6px;">PA = ${paRef.toLocaleString()} (${paLabel}) + (1013.25 − ${qnh}) × 30 = ${Math.round(pa).toLocaleString()}</div>`;
    }

    // ISA at indicated altitude (for True Altitude)
    if (!isNaN(indAlt) && !isNaN(oat)) {
        const isaAtInd = 15 - (indAlt * 2 / 1000);
        const isaDevInd = oat - isaAtInd;
        html += row('ISA Temp at Ind Alt', `${isaAtInd.toFixed(1)}°C`, 'var(--sub-text)');
        html += row('ISA Deviation (at Ind)', `${isaDevInd >= 0 ? '+' : ''}${isaDevInd.toFixed(1)}°C ${isaDevInd >= 0 ? '(warm)' : '(cold)'}`, isaDevInd >= 0 ? '#ff9f0a' : '#00bfff');

        // True Altitude
        if (!isNaN(elev)) {
            const airColumn = indAlt - elev;
            const correction = airColumn * isaDevInd * 0.004;
            const trueAlt = indAlt + correction;
            html += '<div style="height:8px;"></div>';
            html += row('Air Column', `${airColumn.toLocaleString()} ft`, 'var(--sub-text)');
            html += row('Correction', `${correction >= 0 ? '+' : ''}${Math.round(correction)} ft (${Math.abs(isaDevInd * 0.4).toFixed(1)}%)`, 'var(--sub-text)');
            html += row('True Altitude', `${Math.round(trueAlt).toLocaleString()} ft`, '#30d158');
        }
    }

    // ISA at pressure altitude (for Density Altitude)
    if (pa !== null && !isNaN(oat)) {
        const isaAtPA = 15 - (pa * 2 / 1000);
        const isaDevPA = oat - isaAtPA;
        const da = pa + isaDevPA * 120;
        const daColor = (!isNaN(elev) && da > elev + 2000) ? '#ff453a' : '#e8a020';

        html += '<div style="height:8px;"></div>';
        html += row('ISA Temp at PA', `${isaAtPA.toFixed(1)}°C`, 'var(--sub-text)');
        html += row('ISA Deviation (at PA)', `${isaDevPA >= 0 ? '+' : ''}${isaDevPA.toFixed(1)}°C`, isaDevPA >= 0 ? '#ff9f0a' : '#00bfff');
        html += row('Density Altitude', `${Math.round(da).toLocaleString()} ft`, daColor);
        html += `<div style="font-size:12px;color:var(--sub-text);padding:2px 0;">DA = ${Math.round(pa).toLocaleString()} + (${isaDevPA.toFixed(1)} × 120) = ${Math.round(da).toLocaleString()}</div>`;
        if (!isNaN(elev) && da > elev + 2000) {
            html += `<div style="color:#ff453a;font-weight:700;font-size:12px;padding:6px 0;">⚠️ DA exceeds field by ${Math.round(da - elev).toLocaleString()} ft — expect degraded performance</div>`;
        }
    }

    if (!html) html = '<span style="color:var(--sub-text);">Enter indicated altitude + QNH for PA, add OAT for ISA/True/DA, add elevation for True Alt…</span>';
    el.innerHTML = html;
}

function r60_altExample() {
    return _card('Example — True Altitude',
        '<b>Given:</b> Indicated Alt 4,500 ft, QNH 1017 hPa, Terrain 1,700 ft, OAT 11°C.<br><br>' +
        '<b>Step 1 — ISA Temp at 4,500 ft:</b><br>' +
        '15°C − (4,500 × 2 / 1000) = <b>6°C</b><br><br>' +
        '<b>Step 2 — ISA Deviation:</b><br>' +
        '11°C − 6°C = <b>+5°C</b> (warmer than ISA)<br><br>' +
        '<b>Step 3 — Air column correction:</b><br>' +
        '5°C × 0.4% = 2% expansion<br>' +
        '(4,500 − 1,700) × 1.02 + 1,700 = <b style="color:#30d158;">4,556 ft</b><br><br>' +
        '<b>Step 4 — Distance to pylon (250 ft high):</b><br>' +
        '4,556 − (1,700 + 250) = <b style="color:#30d158;">2,606 ft</b> clearance'
    ) +
    _card('Example — Density Altitude',
        '<b>Given:</b> Stuttgart airport, elevation 1,276 ft, QNH 1002 hPa, OAT 25°C.<br><br>' +
        '<b>Step 1 — Pressure Altitude:</b><br>' +
        'QNH deviation: 1013.25 − 1002 = 11.25 hPa<br>' +
        'PA = 1,276 + (11.25 × 30) = <b>1,614 ft</b><br><br>' +
        '<b>Step 2 — ISA Temp at PA:</b><br>' +
        '15°C − (1,614 × 2 / 1000) = <b>11.8°C</b><br><br>' +
        '<b>Step 3 — ISA Deviation:</b><br>' +
        '25°C − 11.8°C = <b>+13.2°C</b><br><br>' +
        '<b>Step 4 — Density Altitude:</b><br>' +
        '1,614 + (13.2 × 120) = <b style="color:#ff453a;">3,198 ft</b><br>' +
        '<span style="color:#ff453a;">⚠️ Nearly 2,000 ft above field — significant performance impact!</span>'
    );
}

function r60_altQuiz() { return _genQuiz('alt'); }

// ========================= QUIZ ENGINE =========================

function _genQuiz(topic) {
    return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <span style="font-weight:800;font-size:13px;color:#fff;">Practice Quiz</span>
        <span style="font-size:12px;color:#e8a020;font-weight:700;" id="r60score">Score: ${_160.quizScore}/${_160.quizTotal}</span>
    </div>
    <div id="r60quizArea"></div>
    <button onclick="r60NewQ()" style="width:100%;padding:12px;background:#e8a020;color:#000;border:none;border-radius:10px;font-size:14px;font-weight:800;cursor:pointer;margin-top:12px;">
        ${_160.quizQ ? 'Next Question' : 'Start Quiz'}
    </button>`;
}

function r60NewQ() {
    const area = document.getElementById('r60quizArea');
    if (!area) return;
    let q, answer, unit, inputs;

    if (_160.topic === 'course') {
        const off = _rand(2, 8);
        const flown = _rand(15, 40);
        const total = flown + _rand(15, 50);
        const remain = total - flown;
        const te = (off * 60) / flown;
        const ca = (off * 60) / remain;
        const variant = _rand(0, 2);
        if (variant === 0) { q = `Flown ${flown} NM, ${off} NM off track. What is the Track Error?`; answer = te; unit = '°'; }
        else if (variant === 1) { q = `${off} NM off track, ${remain} NM remaining. What is the Closing Angle?`; answer = ca; unit = '°'; }
        else { q = `Flown ${flown} NM of ${total} NM, ${off} NM off track. Heading change to fly direct?`; answer = te + ca; unit = '° (TE+CA)'; }
    } else if (_160.topic === 'wind') {
        const rwy = _rand(1, 36) * 10;
        const wDir = _rand(1, 36) * 10;
        const wSpd = _rand(5, 25);
        const tas = _rand(80, 160);
        let ww = wDir - rwy; if (ww > 180) ww -= 360; if (ww < -180) ww += 360;
        const cwc = wSpd * Math.sin(Math.abs(ww) * Math.PI / 180);
        const lwc = wSpd * Math.cos(Math.abs(ww) * Math.PI / 180);
        const variant = _rand(0, 2);
        if (variant === 0) { q = `RWY ${(rwy/10).toString().padStart(2,'0')}, Wind ${wDir}°/${wSpd} kt. Crosswind component?`; answer = cwc; unit = 'kt'; }
        else if (variant === 1) {
            const label = lwc >= 0 ? 'Headwind' : 'Tailwind';
            q = `RWY ${(rwy/10).toString().padStart(2,'0')}, Wind ${wDir}°/${wSpd} kt. ${label} component?`;
            answer = Math.abs(lwc); unit = 'kt';
        }
        else { const wca = (cwc * 60) / tas; q = `Course ${rwy}°, Wind ${wDir}°/${wSpd} kt, TAS ${tas} kt. WCA?`; answer = Math.abs(wca); unit = '°'; }
    } else if (_160.topic === 'tod') {
        const alt = _rand(3, 12) * 1000;
        const elev = _rand(0, 15) * 100;
        const variant = _rand(0, 1);
        if (variant === 0) { q = `Altitude ${alt.toLocaleString()} ft, airport ${elev} ft. TOD distance for 3°?`; answer = (alt - elev) / 300; unit = 'NM'; }
        else { const rng = _rand(3, 20); q = `On 3° glideslope, ${rng} NM from runway. Height AGL?`; answer = 300 * rng; unit = 'ft'; }
    } else if (_160.topic === 'rod') {
        const gs = _rand(70, 160);
        const variant = _rand(0, 1);
        if (variant === 0) { q = `GS ${gs} kt on 3° glideslope. Required V/S?`; answer = gs * 5; unit = 'fpm'; }
        else { const angle = _rand(2, 6); q = `GS ${gs} kt, descent angle ${angle}°. Required V/S?`; answer = (gs * angle * 100) / 60; unit = 'fpm'; }
    } else if (_160.topic === 'tri') {
        // Wind triangle quiz — find track or GS
        const hdg = _rand(1, 36) * 10;
        const tas = _rand(80, 150);
        const wdir = _rand(1, 36) * 10;
        const wspd = _rand(5, 30);
        const wRad = (wdir + 180) * Math.PI / 180;
        const hRad = hdg * Math.PI / 180;
        const gx = tas * Math.sin(hRad) + wspd * Math.sin(wRad);
        const gy = tas * Math.cos(hRad) + wspd * Math.cos(wRad);
        const gs = Math.sqrt(gx * gx + gy * gy);
        const trk = (((Math.atan2(gx, gy) * 180 / Math.PI) % 360) + 360) % 360 || 360;
        const variant = _rand(0, 1);
        if (variant === 0) { q = `HDG ${hdg}°, TAS ${tas} kt, Wind ${wdir}°/${wspd} kt. Ground speed?`; answer = gs; unit = 'kt'; }
        else { q = `HDG ${hdg}°, TAS ${tas} kt, Wind ${wdir}°/${wspd} kt. True Track (TT)?`; answer = trk; unit = '°'; }
    } else if (_160.topic === 'alt') {
        const variant = _rand(0, 3);
        if (variant === 0) {
            // Pressure Altitude
            const elev = _rand(1, 30) * 100;
            const qnh = _rand(990, 1035);
            const pa = elev + (1013.25 - qnh) * 30;
            q = `Field elevation ${elev.toLocaleString()} ft, QNH ${qnh} hPa. Pressure Altitude?`;
            answer = Math.round(pa); unit = 'ft';
        } else if (variant === 1) {
            // Density Altitude
            const elev = _rand(1, 30) * 100;
            const qnh = _rand(995, 1030);
            const pa = elev + (1013.25 - qnh) * 30;
            const isaAtPA = 15 - (pa * 2 / 1000);
            const oat = Math.round(isaAtPA) + _rand(-5, 20);
            const isaDev = oat - isaAtPA;
            const da = pa + isaDev * 120;
            q = `Elevation ${elev.toLocaleString()} ft, QNH ${qnh} hPa, OAT ${oat}°C. Density Altitude?`;
            answer = Math.round(da); unit = 'ft';
        } else if (variant === 2) {
            // True Altitude
            const indAlt = _rand(2, 10) * 1000;
            const elev = _rand(2, 15) * 100;
            const isaAtInd = 15 - (indAlt * 2 / 1000);
            const oat = Math.round(isaAtInd) + _rand(-8, 12);
            const isaDev = oat - isaAtInd;
            const airCol = indAlt - elev;
            const trueAlt = indAlt + airCol * isaDev * 0.004;
            q = `Ind Alt ${indAlt.toLocaleString()} ft, terrain ${elev.toLocaleString()} ft, OAT ${oat}°C. True Altitude?`;
            answer = Math.round(trueAlt); unit = 'ft';
        } else {
            // ISA Deviation
            const alt = _rand(2, 12) * 1000;
            const isaTemp = 15 - (alt * 2 / 1000);
            const oat = Math.round(isaTemp) + _rand(-10, 15);
            const isaDev = oat - isaTemp;
            q = `Altitude ${alt.toLocaleString()} ft, OAT ${oat}°C. ISA deviation?`;
            answer = isaDev; unit = '°C';
        }
    }

    if (!q) { area.innerHTML = '<div style="color:#ff9f0a;padding:20px;text-align:center;">No quiz available for this topic.</div>'; return; }

    _160.quizQ = { answer, unit };
    area.innerHTML = _card('Question', q) +
        `<div style="display:flex;gap:8px;align-items:center;">
            <input id="r60ans" type="number" placeholder="Your answer"
                   onkeypress="if(event.key==='Enter') r60CheckAns()"
                   style="flex:1;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:12px;color:#fff;font-size:15px;font-weight:700;">
            <span style="color:var(--sub-text);font-size:13px;font-weight:700;min-width:40px;">${unit}</span>
        </div>
        <button onclick="r60CheckAns()" style="width:100%;padding:12px;background:#30d158;color:#000;border:none;border-radius:10px;font-size:14px;font-weight:800;cursor:pointer;margin-top:10px;">Check Answer ↵</button>
        <div id="r60feedback" style="margin-top:10px;font-size:13px;font-weight:700;text-align:center;min-height:20px;"></div>`;
    // Focus input
    setTimeout(() => document.getElementById('r60ans')?.focus(), 100);
}

function r60CheckAns() {
    if (!_160.quizQ) return;
    const inp = document.getElementById('r60ans');
    const fb = document.getElementById('r60feedback');
    if (!inp || !fb) return;
    const userAns = parseFloat(inp.value);
    if (isNaN(userAns)) { fb.innerHTML = '<span style="color:#ff9f0a;">Enter a number!</span>'; return; }
    const correct = _160.quizQ.answer;
    const unit = _160.quizQ.unit;

    // Unit-aware tolerance
    let isCorrect;
    if ((unit === '°' || unit.includes('°')) && !unit.includes('°C')) {
        // Degree answers: handle 0/360 wraparound, fixed ±3° tolerance
        let diff = Math.abs(userAns - correct);
        diff = Math.min(diff, 360 - diff); // wraparound
        isCorrect = diff <= (Math.abs(correct) < 15 ? Math.max(0.5, Math.abs(correct) * 0.15) : 3);   // small angles (WCA, TE): ±15 %, else ±3°
    } else if (unit === 'ft' && _160.topic === 'alt') {
        // Altitude calculations: ±100 ft (rounding in intermediate steps)
        isCorrect = Math.abs(userAns - correct) <= 100;
    } else {
        // Numeric answers (kt, fpm, NM, ft, °C): 10% or 1 unit
        const diff = Math.abs(userAns - correct);
        isCorrect = diff <= Math.max(Math.abs(correct) * 0.1, 1);
    }

    _160.quizTotal++;
    if (isCorrect) {
        _160.quizScore++;
        fb.innerHTML = `<span style="color:#30d158;">✓ Correct! (${correct.toFixed(1)} ${unit})</span>`;
        // Auto-advance to the next question after a brief pause so the user can see the result
        setTimeout(() => r60NewQ(), 1400);
    } else {
        fb.innerHTML = `<span style="color:#ff453a;">✗ Answer: ${correct.toFixed(1)} ${unit}</span>`;
    }
    const sc = document.getElementById('r60score');
    if (sc) sc.textContent = `Score: ${_160.quizScore}/${_160.quizTotal}`;
}

// ========================= WIND TRIANGLE =========================

let _triCanvas = null;
let _triCtx = null;
let _triMode = 'find_heading'; // find_track | find_heading | find_wind

function r60_triRef() {
    return _card('The Wind Triangle',
        'The wind triangle is the vector relationship between three quantities:<br><br>' +
        '• <b style="color:#fff;">Air Vector</b> — TH (True Heading) + TAS<br>' +
        '• <b style="color:#30d158;">Ground Vector</b> — TT (True Track) + GS<br>' +
        '• <b style="color:#00bfff;">Wind Vector</b> — Wind direction + speed<br><br>' +
        '<b>Vector equation:</b>' +
        _formula('Air Vector + Wind Vector = Ground Vector') +
        'The wind "pushes" the air vector to produce the ground vector.'
    ) +
    _card('Terminology',
        '<b>TC</b> (True Course) — planned direction on the chart<br>' +
        '<b>TH</b> (True Heading) — direction the nose points (TC ± WCA)<br>' +
        '<b>TT</b> (True Track) — actual path over the ground<br>' +
        '<b>MC</b> (Magnetic Course) — TC corrected for variation<br>' +
        '<b>MH</b> (Magnetic Heading) — TH corrected for variation<br>' +
        '<b>DA</b> (Drift Angle) — angle between TH and TT<br>' +
        '<b>WCA</b> (Wind Correction Angle) — angle applied to TC to get TH<br><br>' +
        _formula('MH = TH − Var(E) &nbsp; or &nbsp; TH + Var(W)') +
        'In no-wind conditions: TC = TH = TT. With wind: TH = TC + WCA.'
    ) +
    _card('Three Solve Modes',
        '<b>Find TT & GS</b> — Given TH, TAS, and wind → solve for true track and ground speed.<br><br>' +
        '<b>Find TH & GS</b> — Given TC (desired course), TAS, and wind → solve for true heading to steer and resulting GS.<br><br>' +
        '<b>Find Wind</b> — Given TH, TAS, TT, and GS → solve for wind direction and speed. Used in-flight.'
    ) +
    _card('Key Formulas',
        _formula('TT = TH + Drift Angle') +
        _formula('CWC = Wind Speed × sin(WW)') +
        _formula('LWC = Wind Speed × cos(WW)') +
        _formula('GS = TAS − Headwind &nbsp;(or + Tailwind)') +
        'WW (Wind Angle) = angle between wind FROM direction and TH.'
    );
}

function r60_triCalc() {
    return `<div style="display:flex;gap:4px;margin-bottom:12px;background:#111;border-radius:8px;padding:3px;border:1px solid #333;">
        <button id="triSolve-find_heading" onclick="setTriMode('find_heading')" style="flex:1;padding:8px 4px;border:none;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;background:#e8a020;color:#000;">Find TH/GS</button>
        <button id="triSolve-find_track" onclick="setTriMode('find_track')" style="flex:1;padding:8px 4px;border:none;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;background:transparent;color:var(--sub-text);">Find TT/GS</button>
        <button id="triSolve-find_wind" onclick="setTriMode('find_wind')" style="flex:1;padding:8px 4px;border:none;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;background:transparent;color:var(--sub-text);">Find Wind</button>
    </div>
    <div class="tl-split">
    <div id="triInputs"></div>
    <div class="tl-fig"><canvas id="triCanvasEl" style="width:100%;max-width:340px;aspect-ratio:1;display:block;margin:12px auto 0;border-radius:10px;background:#0a0a0a;border:1px solid #333;"></canvas></div>
    ` + _result('triResult') + `</div>`;
}

function setTriMode(mode) {
    _triMode = mode;
    ['find_track','find_heading','find_wind'].forEach(m => {
        const b = document.getElementById('triSolve-' + m);
        if (b) { b.style.background = m === mode ? '#e8a020' : 'transparent'; b.style.color = m === mode ? '#000' : 'var(--sub-text)'; }
    });
    renderTriInputs();
}

function renderTriInputs() {
    const el = document.getElementById('triInputs');
    if (!el) return;
    let html;
    if (_triMode === 'find_heading') {
        html = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_trk','True course °','100%') + _inp('tri_tas','TAS (kt)','100%') +
            '</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_wdir','Wind from °','100%') + _inp('tri_wspd','Wind Speed (kt)','100%') +
            '</div>' +
            '<input id="tri_var" type="number" placeholder="Variation (+E / −W)" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-bottom:8px;" oninput="r60AutoCalc()">';
    } else if (_triMode === 'find_track') {
        html = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_hdg','True heading °','100%') + _inp('tri_tas','TAS (kt)','100%') +
            '</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_wdir','Wind from °','100%') + _inp('tri_wspd','Wind Speed (kt)','100%') +
            '</div>' +
            '<input id="tri_var" type="number" placeholder="Variation (+E / −W)" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-bottom:8px;" oninput="r60AutoCalc()">';
    } else {
        html = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_hdg','True heading °','100%') + _inp('tri_tas','TAS (kt)','100%') +
            '</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            _inp('tri_trk','True track °','100%') + _inp('tri_gs','GS (kt)','100%') +
            '</div>' +
            '<input id="tri_var" type="number" placeholder="Variation (+E / −W)" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-bottom:8px;" oninput="r60AutoCalc()">';
    }
    el.innerHTML = html;
    calcTri();   // show the "enter all values" hint instead of an empty box
}

function calcTri() {
    const el = document.getElementById('triResult');
    if (!el) return;
    const v = id => parseFloat(document.getElementById(id)?.value);
    const toRad = d => d * Math.PI / 180;
    const toDeg = r => r * 180 / Math.PI;
    const normDeg = d => ((d % 360) + 360) % 360 || 360;
    const signedAngle = d => { let a = d; if (a > 180) a -= 360; if (a < -180) a += 360; return a; };

    let hdg, tas, trk, gs, wdir, wspd, ww, cwc, lwc, wca, da;

    if (_triMode === 'find_track') {
        hdg = v('tri_hdg'); tas = v('tri_tas'); wdir = v('tri_wdir'); wspd = v('tri_wspd');
        if ([hdg,tas,wdir,wspd].some(isNaN)) { el.innerHTML = '<span style="color:var(--sub-text);">Enter all values to see the triangle</span>'; drawTri(null); return; }
        const wRad = toRad(wdir + 180);
        const hRad = toRad(hdg);
        const gx = tas * Math.sin(hRad) + wspd * Math.sin(wRad);
        const gy = tas * Math.cos(hRad) + wspd * Math.cos(wRad);
        gs = Math.sqrt(gx * gx + gy * gy);
        trk = normDeg(toDeg(Math.atan2(gx, gy)));
    } else if (_triMode === 'find_heading') {
        trk = v('tri_trk'); tas = v('tri_tas'); wdir = v('tri_wdir'); wspd = v('tri_wspd');
        if ([trk,tas,wdir,wspd].some(isNaN)) { el.innerHTML = '<span style="color:var(--sub-text);">Enter all values to see the triangle</span>'; drawTri(null); return; }
        const wRad = toRad(wdir + 180);
        const wwFromTrk = wdir - trk;
        const sinWCA = (wspd * Math.sin(toRad(wwFromTrk))) / tas;
        if (Math.abs(sinWCA) > 1) { el.innerHTML = '<span style="color:#ff453a;">Wind too strong for this TAS — no solution</span>'; drawTri(null); return; }
        wca = toDeg(Math.asin(sinWCA));
        hdg = normDeg(trk + wca);
        const hRad = toRad(hdg);
        const gx = tas * Math.sin(hRad) + wspd * Math.sin(wRad);
        const gy = tas * Math.cos(hRad) + wspd * Math.cos(wRad);
        gs = Math.sqrt(gx * gx + gy * gy);
    } else { // find_wind
        hdg = v('tri_hdg'); tas = v('tri_tas'); trk = v('tri_trk'); gs = v('tri_gs');
        if ([hdg,tas,trk,gs].some(isNaN)) { el.innerHTML = '<span style="color:var(--sub-text);">Enter all values to see the triangle</span>'; drawTri(null); return; }
        const hRad = toRad(hdg), tRad = toRad(trk);
        const wx = gs * Math.sin(tRad) - tas * Math.sin(hRad);
        const wy = gs * Math.cos(tRad) - tas * Math.cos(hRad);
        wspd = Math.sqrt(wx * wx + wy * wy);
        wdir = normDeg(toDeg(Math.atan2(wx, wy)) + 180);
    }

    // Derive all common values
    ww = signedAngle(wdir - hdg);
    cwc = wspd * Math.sin(toRad(ww));
    lwc = wspd * Math.cos(toRad(ww));
    if (wca === undefined) wca = (Math.abs(cwc) < 0.01 || !tas) ? 0 : toDeg(Math.asin(Math.min(1, Math.abs(cwc) / tas))) * (cwc > 0 ? 1 : -1);
    da = signedAngle(trk - hdg);

    const cwcDir = cwc > 0.5 ? 'R' : cwc < -0.5 ? 'L' : '';
    const lwcType = lwc >= 0 ? 'HW' : 'TW';
    const wcaDir = wca > 0.1 ? 'R' : wca < -0.1 ? 'L' : '';
    const daDir = da > 0.1 ? 'R' : da < -0.1 ? 'L' : '';

    // Variation — positive = East, negative = West
    const variation = parseFloat(document.getElementById('tri_var')?.value);
    const hasVar = !isNaN(variation);

    const row = (label, val, color) => `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid #1a1a1a;"><span style="color:var(--sub-text);font-size:12px;">${label}</span><span style="color:${color||'#fff'};font-size:13px;font-weight:700;">${val}</span></div>`;

    let html = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 16px;">';
    // True values
    if (_triMode === 'find_heading') {
        html += row('TC (True Course)', `${normDeg(trk).toFixed(0)}°`, '#30d158');
    }
    html += row('TH (True Heading)', `${normDeg(hdg).toFixed(0)}°`, '#fff');
    if (_triMode !== 'find_heading') {
        html += row('TT (True Track)', `${normDeg(trk).toFixed(0)}°`, '#30d158');
    }
    // Magnetic values
    if (hasVar) {
        const mh = normDeg(hdg - variation);
        html += row('MH (Mag Heading)', `${mh.toFixed(0)}°`, '#bf5af2');
        if (_triMode === 'find_heading') {
            const mc = normDeg(trk - variation);
            html += row('MC (Mag Course)', `${mc.toFixed(0)}°`, '#bf5af2');
        } else {
            const mt = normDeg(trk - variation);
            html += row('MT (Mag Track)', `${mt.toFixed(0)}°`, '#bf5af2');
        }
    }
    // Speeds
    html += row('TAS', `${tas.toFixed(0)} kt`, '#fff');
    html += row('GS', `${gs.toFixed(0)} kt`, '#30d158');
    // Wind
    html += row('Wind', `${normDeg(wdir).toFixed(0)}° / ${wspd.toFixed(0)} kt`, '#00bfff');
    html += row('WW (Wind Angle)', `${Math.abs(ww).toFixed(0)}° ${cwcDir}`, '#00bfff');
    // Components
    html += row('CWC', `${Math.abs(cwc).toFixed(1)} kt ${cwcDir}`, '#e8a020');
    html += row(`LWC (${lwcType})`, `${Math.abs(lwc).toFixed(1)} kt`, '#e8a020');
    html += row('WCA', `${Math.abs(wca).toFixed(1)}° ${wcaDir}`, '#e8a020');
    html += row('Drift Angle', `${Math.abs(da).toFixed(1)}° ${daDir}`, '#e8a020');
    html += '</div>';
    if (!hasVar) html += '<div style="font-size:12px;color:var(--sub-text);margin-top:8px;">Enter Variation above to see MH / MC. Convention: + East, − West.</div>';

    el.innerHTML = html;
    drawTri({ hdg: normDeg(hdg), tas, trk: normDeg(trk), gs, wdir: normDeg(wdir), wspd });
}

function drawTri(d) {
    const c = document.getElementById('triCanvasEl');
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    const cssW = Math.round(rect.width) || 340;
    const cssH = cssW;
    c.width = cssW * dpr;
    c.height = cssH * dpr;
    c.style.height = cssH + 'px';
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const W = cssW, H = cssH, cx = W / 2, cy = H / 2;
    ctx.clearRect(0, 0, W, H);

    // Compass rose background
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 0.5;
    [50, 90, 130].forEach(r => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); });
    ctx.strokeStyle = '#333'; ctx.lineWidth = 1;
    for (let i = 0; i < 360; i += 30) {
        const rad = i * Math.PI / 180;
        const isMajor = i % 90 === 0;
        const r0 = isMajor ? 130 : 135, r1 = 145;
        ctx.beginPath();
        ctx.moveTo(cx + r0 * Math.sin(rad), cy - r0 * Math.cos(rad));
        ctx.lineTo(cx + r1 * Math.sin(rad), cy - r1 * Math.cos(rad));
        ctx.stroke();
    }
    ctx.fillStyle = '#444'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ['N','E','S','W'].forEach((l, i) => {
        const rad = i * Math.PI / 2;
        ctx.fillText(l, cx + 155 * Math.sin(rad), cy - 155 * Math.cos(rad));
    });

    if (!d) return;
    const toRad = deg => deg * Math.PI / 180;
    const maxV = Math.max(d.tas, d.gs, d.wspd) || 100;
    const scale = 125 / maxV;

    function vecEnd(x0, y0, bearing, length) {
        const rad = toRad(bearing);
        return { x: x0 + Math.sin(rad) * length * scale, y: y0 - Math.cos(rad) * length * scale };
    }

    function drawArrow(x0, y0, x1, y1, color, lineW, dashed) {
        ctx.beginPath();
        ctx.setLineDash(dashed ? [6, 4] : []);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.strokeStyle = color; ctx.lineWidth = lineW; ctx.stroke();
        ctx.setLineDash([]);
        const angle = Math.atan2(y1 - y0, x1 - x0);
        const sz = 8;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - sz * Math.cos(angle - 0.35), y1 - sz * Math.sin(angle - 0.35));
        ctx.lineTo(x1 - sz * Math.cos(angle + 0.35), y1 - sz * Math.sin(angle + 0.35));
        ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    }

    function drawLabel(x, y, text, color, offsetX, offsetY) {
        ctx.font = 'bold 10px sans-serif';
        const tw = ctx.measureText(text).width;
        const px = x + offsetX, py = y + offsetY;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.beginPath();
        const rx = px - tw / 2 - 5, ry = py - 7, rw = tw + 10, rh = 14;
        if (ctx.roundRect) { ctx.roundRect(rx, ry, rw, rh, 4); } else { ctx.rect(rx, ry, rw, rh); }
        ctx.fill();
        ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, px, py);
    }

    const airTip = vecEnd(cx, cy, d.hdg, d.tas);
    const gndTip = vecEnd(cx, cy, d.trk, d.gs);
    const windTip = vecEnd(airTip.x, airTip.y, d.wdir + 180, d.wspd);

    // Draw: ground first (behind), then air, then wind (dashed)
    drawArrow(cx, cy, gndTip.x, gndTip.y, '#30d158', 2.5, false);
    drawArrow(cx, cy, airTip.x, airTip.y, '#ffffff', 2.5, false);
    drawArrow(airTip.x, airTip.y, windTip.x, windTip.y, '#00bfff', 2, true);

    // Smart label placement — staggered positions + opposite sides + collision avoidance
    const labels = [];

    // Air label at 35% along vector, offset LEFT of vector direction
    const aPos = { x: cx + (airTip.x - cx) * 0.35, y: cy + (airTip.y - cy) * 0.35 };
    const aAng = Math.atan2(airTip.y - cy, airTip.x - cx);
    labels.push({ x: aPos.x + 20 * Math.cos(aAng - Math.PI/2), y: aPos.y + 20 * Math.sin(aAng - Math.PI/2),
        text: `TH ${d.hdg.toFixed(0)}°`, color: '#ffffff' });

    // Ground label at 65% along vector, offset RIGHT of vector direction
    const gPos = { x: cx + (gndTip.x - cx) * 0.65, y: cy + (gndTip.y - cy) * 0.65 };
    const gAng = Math.atan2(gndTip.y - cy, gndTip.x - cx);
    labels.push({ x: gPos.x + 20 * Math.cos(gAng + Math.PI/2), y: gPos.y + 20 * Math.sin(gAng + Math.PI/2),
        text: `TT ${d.trk.toFixed(0)}°`, color: '#30d158' });

    // Wind label at midpoint of wind vector, offset perpendicular
    const wMidX = (airTip.x + windTip.x) / 2, wMidY = (airTip.y + windTip.y) / 2;
    const wAngle = Math.atan2(windTip.y - airTip.y, windTip.x - airTip.x);
    labels.push({ x: wMidX + 18 * Math.cos(wAngle + Math.PI/2), y: wMidY + 18 * Math.sin(wAngle + Math.PI/2),
        text: `W ${d.wdir.toFixed(0)}°/${d.wspd.toFixed(0)}kt`, color: '#00bfff' });

    // Collision avoidance — push overlapping labels apart (larger threshold)
    for (let pass = 0; pass < 5; pass++) {
        for (let i = 0; i < labels.length; i++) {
            for (let j = i + 1; j < labels.length; j++) {
                const dx = labels[j].x - labels[i].x;
                const dy = labels[j].y - labels[i].y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const minDist = 40; // increased from 22
                if (dist < minDist) {
                    const push = (minDist - dist) / 2 + 2;
                    const nx = dist > 0.1 ? dx / dist : 0;
                    const ny = dist > 0.1 ? dy / dist : -1;
                    labels[i].x -= nx * push; labels[i].y -= ny * push;
                    labels[j].x += nx * push; labels[j].y += ny * push;
                }
            }
        }
    }

    // Draw all labels
    labels.forEach(l => drawLabel(l.x, l.y, l.text, l.color, 0, 0));

    // Origin dot
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#666'; ctx.fill();
}

function r60_triExample() {
    return _card('Example — Ground School Format',
        '<b>Given:</b> Wind 060°(T) at 22 kt, TC 270°, TAS 180 kt, Variation 11°E.<br><br>' +
        '<b>WW from TC:</b> 060° − 270° = −210° → 150°<br>' +
        '<b>sinWCA:</b> (22 × sin 150°) / 180 = (22 × 0.5) / 180 = 0.061<br>' +
        '<b>WCA:</b> sin⁻¹(0.061) = <b>3.5° Right</b><br>' +
        '<b>TH:</b> 270° + 3.5° = <b style="color:#fff;">274°</b><br><br>' +
        '<b>WW from TH:</b> 060° − 274° = −214° → 146°<br>' +
        '<b>CWC:</b> 22 × sin(146°) = <b>12.3 kt R</b><br>' +
        '<b>LWC:</b> 22 × cos(146°) = <b>−18.2 kt (TW)</b><br>' +
        '<b>GS:</b> 180 − (−18.2) = <b style="color:#30d158;">198 kt</b><br><br>' +
        '<b style="color:#bf5af2;">MH:</b> 274° − 11° = <b style="color:#bf5af2;">263°</b><br>' +
        '<b style="color:#bf5af2;">MC:</b> 270° − 11° = <b style="color:#bf5af2;">259°</b>'
    ) +
    _card('Example — Find TT & GS',
        '<b>Given:</b> TH 360°, TAS 120 kt, Wind 270°/30 kt.<br><br>' +
        '<b>CWC:</b> 30 × sin(90°) = 30 kt (drifting right)<br>' +
        '<b>HWC:</b> 30 × cos(90°) = 0 kt (pure crosswind)<br>' +
        '<b>TT:</b> 360° + 14.5° = <b style="color:#30d158;">014°</b><br>' +
        '<b>GS:</b> √(120² + 30²) ≈ <b style="color:#30d158;">124 kt</b>'
    ) +
    _card('Example — Find Wind In-Flight',
        '<b>Given:</b> TH 180°, TAS 110 kt, TT 175° (from GPS), GS 95 kt.<br><br>' +
        '<b>Drift:</b> TT − TH = 175° − 180° = 5° left → wind from the right<br>' +
        '<b>GS vs TAS:</b> 95 < 110 → headwind component present<br>' +
        '<b>Wind:</b> solved vectorially → <b style="color:#00bfff;">210° / 18 kt</b>'
    );
}

function r60_triQuiz() { return _genQuiz('tri'); }

// ========================= TOOL VISIBILITY SYSTEM =========================

window._hiddenTools = [];
window._isAdminSession = false;

// Admin-hidden themes (5.42.0): fresh list from get_config, else the last one we saw (offline / error).
function loadHiddenThemes(data) {
    if (data && Array.isArray(data.hidden_themes)) {
        window._hiddenThemes = data.hidden_themes;
        try { localStorage.setItem('efb_hidden_themes_last', JSON.stringify(data.hidden_themes)); } catch (e) {}
    } else {
        try { window._hiddenThemes = JSON.parse(localStorage.getItem('efb_hidden_themes_last') || '[]') || []; } catch (e) { window._hiddenThemes = []; }
    }
}

async function fetchToolVisibility() {
    try {
        const res = await fetch('/api/access', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'get_config', code: localStorage.getItem('efb_access_code') || undefined })   // code: this user's own hidden tools too
        });
        const data = await res.json();
        // Offline / server error: keep the last list the admin set, so hidden tools stay hidden.
        if (res.ok && Array.isArray(data.hidden_tools)) {
            window._hiddenTools = data.hidden_tools;
            try { localStorage.setItem('efb_hidden_tools_last', JSON.stringify(data.hidden_tools)); } catch (e) {}
        } else {
            try { window._hiddenTools = JSON.parse(localStorage.getItem('efb_hidden_tools_last') || '[]') || []; } catch (e) { window._hiddenTools = []; }
            if (!res.ok) { loadHiddenThemes(null); applyToolVisibility(); if (typeof applyThemeVisibility === 'function') applyThemeVisibility(); return; }
        }
        loadHiddenThemes(res.ok ? data : null);
        // Features in testing the admin switched on for this user (5.54.3); kept for offline starts
        if (res.ok && data.features && typeof data.features === 'object') {
            window._features = data.features;
            try { localStorage.setItem('efb_features_last', JSON.stringify(data.features)); } catch (e) {}
            // Startup films (5.69.0): the window in which users choose one, while the admin has it switched on; and whether everyone has the films
            window._filmWindow = data.film_window && typeof data.film_window === 'object' ? data.film_window : null;
            try { (data.feature_modes || {}).startfilms === 'all' ? localStorage.setItem('efb_film_all', '1') : localStorage.removeItem('efb_film_all'); } catch (e) {}
            if (typeof _mapLayersUpdate === 'function') { try { _mapLayersUpdate(); } catch (e) {} }
        }
        window._news = data.news && typeof data.news === 'object' ? data.news : null;   // may the app tell users about this version? (5.70.0)
        if (window._newsDue && typeof checkWhatsNew === 'function') checkWhatsNew();   // before the windows below, which wait for it
        applyToolVisibility();
        if (typeof applyThemeVisibility === 'function') applyThemeVisibility();   // admin → Themes (5.42.0)
        if (Array.isArray(data.hidden_aircraft) && typeof applyAdminHiddenAircraft === 'function') applyAdminHiddenAircraft(data.hidden_aircraft);
        if (data.pref_runways && typeof applyPrefRunways === 'function') applyPrefRunways(data.pref_runways);   // admin → Runways (5.32.0)
        if (typeof showAnnouncement === 'function') showAnnouncement(data.announcement);
        if (typeof setReportReplies === 'function') setReportReplies(data.report_replies);
        if (typeof applyAdminPreset === 'function') applyAdminPreset(data.preset);   // settings the admin set for this user (once per version)
        if (typeof showWishPond === 'function') showWishPond(data.wish);   // wishing pond round from the admin (5.56.0), once
        if (typeof setWishInbox === 'function') setWishInbox(data.wish_inbox);   // owner-picked codes read the wishes in the app (5.57.0)
    } catch(e) {
        console.warn('[Tools] Failed to fetch visibility config:', e);
    }
}

function applyToolVisibility() {
    const cards = document.querySelectorAll('.tool-card[data-tool-id]');
    const shown = c => window._isAdminSession || !window._hiddenTools.includes(c.dataset.toolId);
    // "N tools for pilots" counts the Tools menu only; the Learn box counts its own grid. ('tab:x' ids never match a card.)
    const countEl = document.getElementById('toolsCardCount');
    if (countEl) countEl.textContent = [...document.querySelectorAll('#tools-menu .tool-card[data-tool-id]')].filter(shown).length;
    const learnEl = document.getElementById('learnCardCount');
    if (learnEl) learnEl.textContent = [...document.querySelectorAll('#learn-menu .tool-card[data-tool-id]')].filter(shown).length;
    cards.forEach(card => {
        const id = card.dataset.toolId;
        const isHidden = window._hiddenTools.includes(id);
        if (isHidden && !window._isAdminSession) {
            card.style.display = 'none';
        } else {
            card.style.display = '';
            // Admin badge for hidden tools
            const existing = card.querySelector('.admin-hidden-badge');
            if (isHidden && window._isAdminSession) {
                if (!existing) {
                    const badge = document.createElement('div');
                    badge.className = 'admin-hidden-badge';
                    badge.style.cssText = 'font-size:12px;color:#ff9f0a;font-weight:800;letter-spacing:0.5px;margin-top:4px;';
                    badge.textContent = '👁 HIDDEN';
                    (card.querySelector('.lc-tx') || card).appendChild(badge);
                }
            } else if (existing) {
                existing.remove();
            }
        }
    });
    // A section heading only shows while at least one card in the grid after it is visible
    document.querySelectorAll('#tools-menu .menu-head, #learn-menu .menu-head').forEach(head => {
        const grid = head.nextElementSibling;
        const any = grid && [...grid.querySelectorAll('.tool-card')].some(c => c.style.display !== 'none');
        head.style.display = any ? '' : 'none';
    });
    _learnBestBadges();
    if (typeof startFilmSync === 'function') { try { startFilmSync(); } catch (e) {} }   // Startup films (5.66.0): the switches or the admin session changed
    if (typeof applyTabPrefs === 'function') applyTabPrefs();   // admin-hidden tabs ('tab:x' ids) ride in the same list
}

// "Best N" streak line on the Learn cards that keep a best streak (Holding, VOR / CDI, US Airspace). Morse keeps no best.
function _learnBestBadges() {
    const keys = { 'holding-entry': 'efb_hold_best', 'vor-trainer': 'efb_vor_best', 'airspace-mins': 'efb_as_best' };
    for (const id in keys) {
        const card = document.querySelector('#learn-menu .tool-card[data-tool-id="' + id + '"]');
        if (!card) continue;
        let n = 0; try { n = Number(localStorage.getItem(keys[id])) || 0; } catch (e) { n = 0; }
        let el = card.querySelector('.learn-best');
        if (n > 0) {
            if (!el) {
                el = document.createElement('span');
                el.className = 'learn-best';   // 5.62.0: a small chip after the title (styled in styles.css)
                (card.querySelector('.lc-t') || card).appendChild(el);
            }
            el.textContent = '🔥 Best ' + n;
        } else if (el) el.remove();
    }
}

// Tool visibility is managed in the Admin Console (admin.html); the app only
// reads it (fetchToolVisibility) and can preview hidden tools via window._isAdminSession.

// ============================================================================
// METAR DECODER (e6bx.com iframe)
// ============================================================================

function initMetarDecoder() {
    const frame = document.getElementById('decoderFrame');
    if (!frame) return;
    const decUrl = 'https://e6bx.com/metar-decoder/';
    const linkRow = `<a href="${decUrl}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#111;border:1px solid #333;border-radius:10px;padding:8px 14px;margin-bottom:8px;min-height:36px;box-sizing:border-box;color:#e8a020;font-size:12px;font-weight:700;text-decoration:none;"><span>Blank below? Open the decoder in the browser</span><span>↗</span></a>`;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        frame.innerHTML = `<div style="background:#111;color:var(--sub-text);border-radius:10px;padding:20px 14px;text-align:center;font-size:13px;">Offline — the decoder needs a connection.</div>`;
        return;
    }
    frame.innerHTML = linkRow + `<iframe src="${decUrl}" 
        style="width:100%;height:70vh;min-height:500px;border:none;border-radius:10px;background:#fff;" 
        allow="clipboard-read; clipboard-write" loading="lazy"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>`;
}

// ============================================================================
// MY RESOURCES — Custom links, PDFs, and notes
// ============================================================================

let _resourceType = 'link';
let _myResources = [];

async function loadMyResources() {
    try {
        const data = await Storage.get('efb_my_resources');
        _myResources = Array.isArray(data) ? data : [];
    } catch(e) {
        _myResources = [];
    }
    renderResources();
}

async function saveMyResources() {
    await Storage.set('efb_my_resources', _myResources);
    renderResources();
}

function renderResources() {
    const list = document.getElementById('resourceList');
    const empty = document.getElementById('resourceEmpty');
    if (!list) return;

    if (_myResources.length === 0) {
        list.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
    }
    if (empty) empty.style.display = 'none';

    list.innerHTML = _myResources.map((r, i) => {
        const icon = r.type === 'pdf' ? '📄' : r.type === 'note' ? '📝' : '🔗';
        const isLink = r.type === 'link' || r.type === 'pdf';

        let body = '';
        if (isLink && r.url && _safeHttpUrl(r.url)) {
            body = `<a href="${escHtml(_safeHttpUrl(r.url))}" target="_blank" rel="noopener" style="color:var(--accent);font-size:12px;text-decoration:none;word-break:break-all;display:block;margin-top:4px;">${truncateUrl(r.url)}</a>`;
        } else if (r.type === 'note' && r.note) {
            body = `<div style="font-size:12px;color:#ccc;margin-top:6px;line-height:1.5;white-space:pre-wrap;word-break:break-word;">${escHtml(r.note)}</div>`;
        }

        return `<div style="background:#111;border:1px solid #333;border-radius:10px;padding:12px;margin-bottom:8px;">
            <div style="display:flex;align-items:flex-start;gap:10px;">
                <span style="font-size:20px;flex-shrink:0;margin-top:1px;">${icon}</span>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:700;font-size:13px;color:#fff;">${escHtml(r.title || 'Untitled')}</div>
                    ${body}
                </div>
                <button onclick="deleteResource(${i})" style="background:none;border:none;color:var(--sub-text);font-size:16px;cursor:pointer;padding:4px 8px;flex-shrink:0;" title="Delete">✕</button>
            </div>
            ${isLink && r.url ? `<button onclick="openResourceInApp(${i})" style="width:100%;margin-top:10px;background:#1c1c1e;border:1px solid #333;color:var(--accent);padding:8px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Open in App ↗</button>` : ''}
        </div>`;
    }).join('');
}

// escHtml: defined in core.js (loaded before this file)
function _safeHttpUrl(u) {
    try {
        const p = new URL(String(u || '').trim());
        return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : null;
    } catch (e) { return null; }
}

function truncateUrl(url) {
    try { const u = new URL(url); return u.hostname + (u.pathname.length > 1 ? u.pathname.substring(0, 30) + '…' : ''); }
    catch(e) { return url.substring(0, 40) + '…'; }
}

function setResourceType(type) {
    _resourceType = type;
    ['link','pdf','note'].forEach(t => {
        const btn = document.getElementById('resType-' + t);
        if (btn) { btn.style.background = t === type ? 'var(--accent)' : 'transparent'; btn.style.color = t === type ? '#fff' : 'var(--sub-text)'; }
    });
    const urlRow = document.getElementById('resourceUrlRow');
    const noteRow = document.getElementById('resourceNoteRow');
    if (urlRow) urlRow.style.display = type !== 'note' ? 'block' : 'none';
    if (noteRow) noteRow.style.display = type === 'note' ? 'block' : 'none';
}

function showAddResourceForm() {
    const form = document.getElementById('resourceAddForm');
    if (form) form.style.display = 'block';
    const btn = document.getElementById('addResourceBtn');
    if (btn) btn.style.display = 'none';
    // Reset form
    _resourceType = 'link';
    setResourceType('link');
    ['resourceTitle','resourceUrl','resourceNote'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    document.getElementById('resourceTitle')?.focus();
}

function hideAddResourceForm() {
    const form = document.getElementById('resourceAddForm');
    if (form) form.style.display = 'none';
    const btn = document.getElementById('addResourceBtn');
    if (btn) btn.style.display = 'flex';
}

async function saveNewResource() {
    if (_myResources.length >= 20) {
        if (typeof showToast === 'function') showToast('⚠️ Maximum 20 resources');
        return;
    }
    const title = document.getElementById('resourceTitle')?.value?.trim();
    if (!title) {
        if (typeof showToast === 'function') showToast('⚠️ Title is required');
        return;
    }

    const item = { type: _resourceType, title, created: Date.now() };

    if (_resourceType === 'note') {
        const note = document.getElementById('resourceNote')?.value?.trim();
        if (!note) { if (typeof showToast === 'function') showToast('⚠️ Note is empty'); return; }
        item.note = note;
    } else {
        const url = document.getElementById('resourceUrl')?.value?.trim();
        if (!url) { if (typeof showToast === 'function') showToast('⚠️ URL is required'); return; }
        let full = url;
        if (!/^[a-z][a-z0-9+.-]*:/i.test(full) || /^[^/]*:\d+(\/|$)/.test(full)) full = 'https://' + full;
        const safe = _safeHttpUrl(full);
        if (!safe) { if (typeof showToast === 'function') showToast('⚠️ URL must be http or https'); else alert('URL must be http or https'); return; }
        item.url = safe;
    }

    _myResources.unshift(item);
    await saveMyResources();
    hideAddResourceForm();
    if (typeof showToast === 'function') showToast('✅ Resource saved');
}

async function deleteResource(idx) {
    const item = _myResources[idx];
    if (!item) return;
    if (!confirm(`Delete "${item.title}"?`)) return;
    _myResources.splice(idx, 1);
    await saveMyResources();
    if (typeof showToast === 'function') showToast('🗑️ Deleted');
}

function openResourceInApp(idx) {
    const item = _myResources[idx];
    const safeUrl = item?.url && _safeHttpUrl(item.url);
    if (!safeUrl) return;
    if (typeof openInAppBrowser === 'function') {
        openInAppBrowser(safeUrl, item.title || 'Resource');
    } else {
        window.open(safeUrl, '_blank', 'noopener');
    }
}

// ============================================================================
// PRE-FLIGHT BRIEFING — curated instructor links, opened in the in-app viewer
// ============================================================================
// Where a source URL supports it, links follow the airport you're viewing.
// Resolution: loaded station → #icao input → default station → KMHR.
function _briefingCtx() {
    let icao = null, lat = null, lon = null;
    if (typeof stationData !== 'undefined' && stationData && stationData.icao) {
        icao = String(stationData.icao).toUpperCase();
        if (typeof stationData.latitude  === 'number') lat = stationData.latitude;
        if (typeof stationData.longitude === 'number') lon = stationData.longitude;
    }
    if (!icao) {
        const el = document.getElementById('icao');
        icao = (el && el.value ? el.value : '').trim().toUpperCase()
            || (localStorage.getItem('efb_default_station') || '').toUpperCase()
            || 'KMHR';
    }
    if ((lat == null || lon == null) && typeof lookupAirport === 'function') {
        const info = lookupAirport(icao);
        if (info && info.lat != null) { lat = info.lat; lon = info.lon; }
    }
    if (lat == null || lon == null) { lat = 38.554; lon = -121.297; }  // KMHR fallback
    return { icao, lat, lon };
}

const BRIEFING_LINKS = [
    { cat: 'Official Briefing', items: [
        { icon:'📋', title:'1800 WX Brief — Graphics', desc:'Leidos official FAA weather graphics', region:'US',
          build:() => 'https://www.1800wxbrief.com/Website/weatherGraphics' },
        { icon:'🗺️', title:'Graphical Forecast (GFA)', desc:'AWC graphical forecast for aviation', region:'US',
          build:() => 'https://aviationweather.gov/gfa/' },
        { icon:'📄', title:'METAR + TAF (6 h)', desc:'AWC raw METAR & TAF for this airport', region:null,
          build:(c) => `https://aviationweather.gov/data/metar/?id=${encodeURIComponent(c.icao)}&hours=6&include_taf=yes` },
    ]},
    // 'Winds / Temps Aloft (FB)' removed: AWC discontinued the wind/temp tables (NWS SCN26-47, NAM retirement). In-app: Weather → WINDS.
    { cat: 'Satellite & Radar', items: [
        { icon:'🛰️', title:'GOES Satellite (Pacific SW)', desc:'NOAA GOES-18 imagery', region:'US',
          build:() => 'https://www.star.nesdis.noaa.gov/GOES/sector.php?sat=G18&sector=psw' },
        { icon:'🌍', title:'Zoom Earth', desc:'Live satellite & radar, centered here', region:null,
          build:(c) => `https://zoom.earth/maps/satellite/#view=${c.lat.toFixed(4)},${c.lon.toFixed(4)},8z` },
        { icon:'💨', title:'Windy', desc:'Wind, radar & model layers, centered here', region:null,
          build:(c) => `https://www.windy.com/?${c.lat.toFixed(3)},${c.lon.toFixed(3)},9` },
    ]},
    { cat: 'Cameras & Local', items: [
        { icon:'📷', title:'FAA Weather Cams', desc:'Live airport-area cameras', region:'US',
          build:(c) => `https://weathercams.faa.gov/map/${(c.lon-0.6).toFixed(5)},${(c.lat-0.3).toFixed(5)},${(c.lon+0.6).toFixed(5)},${(c.lat+0.3).toFixed(5)}` },
        { icon:'📡', title:'Live AWOS', desc:'Real-time airport sensor (awos.live)', region:'US',
          show:(c) => typeof awosLiveCached === 'function' && awosLiveCached(String(c.icao || '').toUpperCase()) === true,
          build:(c) => awosLiveUrl(c.icao) },
        { icon:'🕐', title:'Weather.com Hourly', desc:'Consumer hour-by-hour (KMHR area)', region:null,
          build:() => 'https://weather.com/weather/hourbyhour/l/07b7dfc57819801b09cb33d017276fac100218b0131609ad5d1a2cf894990e8b' },
    ]},
];

// Buttons reference links by index to avoid quoting URLs inside inline onclick.
let _briefingItems = [];
function openBriefingLink(idx) {
    const it = _briefingItems[idx];
    if (!it) return;
    if (typeof openInAppBrowser === 'function') openInAppBrowser(it.url, it.title);
    else window.open(it.url, '_blank');
}

function renderBriefing() {
    const list = document.getElementById('briefingList');
    if (!list) return;
    const ctx = _briefingCtx();
    _briefingItems = [];

    let html = `<div style="font-size:12px;color:var(--sub-text);line-height:1.6;margin-bottom:6px;">
        Targeting <span style="color:var(--accent);font-weight:800;">${escHtml(ctx.icao)}</span> —
        links follow the airport you're viewing where the source supports it.
    </div>`;

    for (const group of BRIEFING_LINKS) {
        html += `<div style="margin:18px 0 8px;font-size:12px;font-weight:700;color:var(--sub-text);text-transform:uppercase;letter-spacing:0.8px;">${escHtml(group.cat)}</div>`;
        for (const it of group.items) {
            if (it.show && !it.show(ctx)) continue;
            const url = it.build(ctx);
            const idx = _briefingItems.push({ url, title: it.title }) - 1;
            const badge = it.region === 'US' ? '<span class="region-badge">🇺🇸 US only</span>' : '';
            let host = '';
            try { host = new URL(url).hostname.replace(/^www\./, ''); } catch(e) {}
            html += `<div style="background:#111;border:1px solid #333;border-radius:10px;padding:12px;margin-bottom:8px;">
                <div style="display:flex;align-items:flex-start;gap:10px;">
                    <span style="font-size:20px;flex-shrink:0;margin-top:1px;">${it.icon}</span>
                    <div style="flex:1;min-width:0;">
                        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                            <span style="font-weight:700;font-size:13px;color:#fff;">${escHtml(it.title)}</span>
                            ${badge}
                        </div>
                        <div style="font-size:12px;color:var(--sub-text);margin-top:3px;">${escHtml(it.desc)}</div>
                        <div style="font-size:12px;color:var(--sub-text);margin-top:4px;font-family:'SF Mono',monospace;">${escHtml(host)}</div>
                    </div>
                </div>
                <button onclick="openBriefingLink(${idx})" style="width:100%;margin-top:10px;background:#1c1c1e;border:1px solid #333;color:var(--accent);padding:8px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Open in App ↗</button>
            </div>`;
        }
    }
    list.innerHTML = html;
}

// ========================= HOLDING ENTRY TRAINER (5.59.0) =========================
// Sectors for a right-hand pattern, d = heading to the fix − inbound course (−179…180):
//   direct −70…+110 · teardrop (offset) more than 110 right · parallel more than 70 left.
// Left-hand pattern = mirror image (d → −d). Within 5° of a sector edge either neighbour counts.
const _hold = { mode: 'quiz', turns: 'R', q: null, answered: false, score: 0, total: 0, streak: 0 };
const HOLD_NAMES = { direct: 'Direct', parallel: 'Parallel', teardrop: 'Teardrop' };
const HOLD_BEST_KEY = 'efb_hold_best';

function holdNorm(a) { return ((Math.round(a) % 360) + 360) % 360; }
function holdDeg(a) { const v = holdNorm(a); return String(v === 0 ? 360 : v).padStart(3, '0') + '°'; }
function holdRel(h, c) { const d = holdNorm(h - c); return d > 180 ? d - 360 : d; }

function holdEntry(inbound, heading, turns) {
    const d = holdRel(heading, inbound), r = turns === 'L' ? -d : d;   // r = as if right turns
    const entry = (r >= -70 && r <= 110) ? 'direct' : (r > 110 ? 'teardrop' : 'parallel');
    const ok = new Set([entry]);
    if (Math.abs(r + 70) <= 5) { ok.add('direct'); ok.add('parallel'); }
    if (Math.abs(r - 110) <= 5) { ok.add('direct'); ok.add('teardrop'); }
    if (Math.abs(r) >= 175) { ok.add('teardrop'); ok.add('parallel'); }
    return { entry, ok, d };
}

function holdWhy(inbound, heading, turns) {
    const d = holdRel(heading, inbound), side = d >= 0 ? 'right' : 'left';
    const rule = turns === 'R'
        ? 'Right turns: direct from 70° left to 110° right of the inbound course, teardrop beyond 110° right, parallel beyond 70° left.'
        : 'Left turns: direct from 110° left to 70° right of the inbound course, teardrop beyond 110° left, parallel beyond 70° right.';
    return `Heading ${holdDeg(heading)} is ${Math.abs(d)}° ${d === 0 ? 'on' : side + ' of'} the inbound course ${holdDeg(inbound)}. ${rule}`;
}

function holdSteps(inbound, turns, entry) {
    const out = holdNorm(inbound + 180), dir = turns === 'R' ? 'right' : 'left', other = turns === 'R' ? 'left' : 'right';
    const tear = holdNorm(out + (turns === 'R' ? -30 : 30));
    if (entry === 'direct') return `Cross the fix and turn ${dir} to the outbound heading ${holdDeg(out)}. Fly the outbound leg, then turn ${dir} to intercept the inbound course ${holdDeg(inbound)}.`;
    if (entry === 'parallel') return `Cross the fix and turn to the outbound heading ${holdDeg(out)}, parallel to the inbound course on the non-holding side. After about 1 minute turn ${other} (more than 180°) toward the holding side to intercept the inbound course ${holdDeg(inbound)} or return to the fix.`;
    return `Cross the fix and turn to ${holdDeg(tear)}, 30° from the outbound heading ${holdDeg(out)} into the holding side. After about 1 minute turn ${dir} to intercept the inbound course ${holdDeg(inbound)}.`;
}

// North-up picture: the pattern turned to the inbound course, the aircraft on its way to the fix,
// and (once answered) the three entry sectors.
function holdSvg(inbound, heading, turns, reveal) {
    const rad = b => b * Math.PI / 180;
    const P = (b, r) => [(r * Math.sin(rad(b))).toFixed(1), (-r * Math.cos(rad(b))).toFixed(1)];
    const W = (b, r) => [(150 + r * Math.sin(rad(b))).toFixed(1), (150 - r * Math.cos(rad(b))).toFixed(1)];
    const g = `rotate(${holdNorm(inbound)} 150 150) translate(150 150)${turns === 'L' ? ' scale(-1 1)' : ''}`;
    const R = 122, wedge = (b1, b2, fill) => { const [x1, y1] = P(b1, R), [x2, y2] = P(b2, R); return `<path d="M0 0L${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}Z" fill="${fill}"/>`; };
    let sectors = '', labels = '';
    if (reveal) {
        const [lx1, ly1] = P(110, R), [lx2, ly2] = P(290, R), [nx, ny] = P(0, R);
        sectors = wedge(110, 290, 'rgba(52,199,89,0.16)') + wedge(290, 360, 'rgba(232,160,32,0.2)') + wedge(0, 110, 'rgba(10,132,255,0.18)')
            + `<path d="M${lx1} ${ly1}L${lx2} ${ly2}M0 0L${nx} ${ny}" stroke="#777" stroke-width="1" stroke-dasharray="4 4" fill="none"/>`;
        const lab = (b, text, color) => { const [x, y] = W(holdNorm(inbound + (turns === 'L' ? -b : b)), 88); return `<text x="${x}" y="${y}" text-anchor="middle" font-size="11" font-weight="800" fill="${color}">${text}</text>`; };
        labels = lab(200, 'DIRECT', '#34c759') + lab(325, 'TEARDROP', '#e8a020') + lab(55, 'PARALLEL', '#0a84ff');
    }
    let plane = '';
    if (heading != null) {
        const [ax, ay] = W(holdNorm(heading + 180), 126);
        plane = `<path d="M${ax} ${ay}L150 150" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 4" opacity="0.6"/>`
            + `<g transform="translate(${ax} ${ay}) rotate(${holdNorm(heading)}) scale(1.3)"><path d="M0 -12L2 -4L11 2L11 4.5L2 1.5L1 8L4.5 10.5L4.5 12L0 11L-4.5 12L-4.5 10.5L-1 8L-2 1.5L-11 4.5L-11 2L-2 -4Z" fill="#fff"/></g>`;
    }
    return `<svg viewBox="0 0 300 300" role="img" aria-label="Holding pattern, inbound ${holdDeg(inbound)}, ${turns === 'R' ? 'right' : 'left'} turns" style="width:100%;max-width:300px;display:block;margin:0 auto;">`
        + `<circle cx="150" cy="150" r="140" fill="#0a0a0a" stroke="#333"/>`
        + `<text x="150" y="24" text-anchor="middle" font-size="12" font-weight="800" fill="#888">N</text>`
        + `<g transform="${g}">${sectors}`
        + `<path d="M0 72L0 0A22 22 0 0 1 44 0L44 72A22 22 0 0 1 0 72" fill="none" stroke="#e8a020" stroke-width="2.5"/>`
        + `<path d="M-5 40L5 40L0 30Z" fill="#e8a020"/></g>`
        + labels + `<path d="M150 143L157 155L143 155Z" fill="none" stroke="#fff" stroke-width="2"/>` + plane + `</svg>`;
}

function _holdSeg(id, items, current, fn) {
    return `<div id="${id}" style="display:grid;grid-template-columns:repeat(${items.length},1fr);background:#0a0a0a;border-radius:8px;padding:3px;gap:2px;border:1px solid #2a2a2a;margin-bottom:12px;">`
        + items.map(([v, label]) => `<button type="button" data-v="${v}" onclick="${fn}('${v}')" style="padding:8px 4px;border:none;border-radius:6px;font-size:12px;font-weight:700;cursor:pointer;background:${v === current ? 'var(--accent)' : 'transparent'};color:${v === current ? '#fff' : 'var(--sub-text)'};">${label}</button>`).join('')
        + `</div>`;
}

function holdBest() { try { return Number(localStorage.getItem(HOLD_BEST_KEY)) || 0; } catch (e) { return 0; } }

function initHoldTrainer() { setHoldMode(_hold.mode); }

function setHoldMode(m) {
    _hold.mode = m;
    ['quiz', 'calc', 'wind', 'arc', 'rules'].forEach(id => {
        const b = document.getElementById('holdm-' + id);
        if (b) { b.style.background = id === m ? '#e8a020' : 'transparent'; b.style.color = id === m ? '#000' : 'var(--sub-text)'; }
    });
    if (m === 'quiz' && !_hold.q) holdNewQuestion(false);
    renderHold();
}

function setHoldTurns(t) {
    _hold.turns = t;
    if (_hold.mode === 'quiz') holdNewQuestion(false);
    renderHold();
}

function holdNewQuestion(render = true) {
    const turns = _hold.turns === 'M' ? (Math.random() < 0.5 ? 'R' : 'L') : _hold.turns;
    _hold.q = { inbound: _rand(1, 72) * 5, heading: _rand(1, 72) * 5, turns };
    _hold.answered = false;
    if (render) renderHold();
}

function holdAnswer(choice) {
    if (!_hold.q || _hold.answered) return;
    const q = _hold.q, res = holdEntry(q.inbound, q.heading, q.turns), right = res.ok.has(choice);
    _hold.answered = { choice, right };
    _hold.total++;
    if (right) { _hold.score++; _hold.streak++; } else _hold.streak = 0;
    if (_hold.streak > holdBest()) { try { localStorage.setItem(HOLD_BEST_KEY, String(_hold.streak)); } catch (e) { /* private mode */ } }
    renderHold();
}

function holdCalc() {
    const c = parseFloat(document.getElementById('holdCalcIn')?.value), h = parseFloat(document.getElementById('holdCalcHdg')?.value);
    const out = document.getElementById('holdCalcOut'), pic = document.getElementById('holdCalcPic');
    if (!out || !pic) return;
    if (!isFinite(c) || !isFinite(h) || c < 0 || c > 360 || h < 0 || h > 360) {
        pic.innerHTML = holdSvg(isFinite(c) ? c : 360, null, _hold.turns === 'L' ? 'L' : 'R', true);
        out.innerHTML = '<span style="color:var(--sub-text);">Enter the inbound course and your heading to the fix (0–360).</span>';
        return;
    }
    const t = _hold.turns === 'L' ? 'L' : 'R', res = holdEntry(c, h, t);
    pic.innerHTML = holdSvg(c, h, t, true);
    const alt = [...res.ok].filter(e => e !== res.entry);
    out.innerHTML = `<div style="font-size:18px;font-weight:800;color:#e8a020;margin-bottom:6px;">${HOLD_NAMES[res.entry]} entry</div>`
        + (alt.length ? `<div style="font-size:12px;color:var(--sub-text);margin-bottom:6px;">Within 5° of a sector edge, so ${alt.map(e => HOLD_NAMES[e].toLowerCase()).join(' or ')} is also fine.</div>` : '')
        + `<div style="margin-bottom:6px;">${holdWhy(c, h, t)}</div><div>${holdSteps(c, t, res.entry)}</div>`;
}

function renderHold() {
    const el = document.getElementById('holdContent');
    if (!el) return;
    const best = holdBest();
    if (_hold.mode === 'rules') {
        el.innerHTML = `<div class="tl-split"><div class="tl-fig" style="margin-bottom:12px;">${holdSvg(360, null, 'R', true)}</div>`
            + _card('Which entry?', 'Compare your heading to the fix with the <b>inbound course</b>.<br>'
                + '<b>Right turns:</b> direct from 70° left to 110° right · teardrop beyond 110° right · parallel beyond 70° left.<br>'
                + '<b>Left turns:</b> the mirror image — direct from 110° left to 70° right · teardrop beyond 110° left · parallel beyond 70° right.<br>'
                + 'Within about 5° of a sector edge either entry is acceptable.')
            + _card('Direct', 'Cross the fix, turn in the direction of the hold to the outbound heading, fly the outbound leg, turn to intercept the inbound course.')
            + _card('Parallel', 'Cross the fix, turn to the outbound heading on the non-holding side, fly about 1 minute, turn more than 180° toward the holding side to intercept the inbound course or return to the fix.')
            + _card('Teardrop (offset)', 'Cross the fix, turn to a heading 30° from the outbound heading into the holding side, fly about 1 minute, turn in the direction of the hold to intercept the inbound course.')
            + `<div style="font-size:12px;color:var(--sub-text);line-height:1.6;margin-top:4px;">Practice aid only. Leg timing, speeds and entry details follow your authority's rules and your operator's procedures.</div></div>`;
        return;
    }
    if (_hold.mode === 'wind') { renderHoldWind(el); return; }
    if (_hold.mode === 'arc') { renderHoldArc(el); return; }
    const turnsSeg = _holdSeg('holdTurns', _hold.mode === 'quiz' ? [['R', 'RIGHT'], ['L', 'LEFT'], ['M', 'MIXED']] : [['R', 'RIGHT TURNS'], ['L', 'LEFT TURNS']],
        _hold.mode === 'calc' && _hold.turns === 'M' ? 'R' : _hold.turns, 'setHoldTurns');
    if (_hold.mode === 'calc') {
        if (_hold.turns === 'M') _hold.turns = 'R';
        el.innerHTML = turnsSeg + `<div class="tl-split">`
            + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">`
            + `<label style="font-size:12px;color:var(--sub-text);">Inbound course<input id="holdCalcIn" type="number" inputmode="numeric" min="0" max="360" placeholder="e.g. 040" oninput="holdCalc()" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-top:4px;"></label>`
            + `<label style="font-size:12px;color:var(--sub-text);">Heading to the fix<input id="holdCalcHdg" type="number" inputmode="numeric" min="0" max="360" placeholder="e.g. 255" oninput="holdCalc()" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-top:4px;"></label>`
            + `</div><div id="holdCalcPic" class="tl-fig" style="margin:12px 0;"></div>` + _result('holdCalcOut') + `</div>`;
        holdCalc();
        return;
    }
    const q = _hold.q, a = _hold.answered, res = holdEntry(q.inbound, q.heading, q.turns);
    const btn = e => {
        let bg = '#1a1a1a', bd = '#444', col = '#fff';
        if (a) {
            if (res.ok.has(e)) { bg = 'rgba(52,199,89,0.18)'; bd = '#34c759'; }
            else if (a.choice === e) { bg = 'rgba(255,69,58,0.18)'; bd = '#ff453a'; }
            else col = 'var(--sub-text)';
        }
        return `<button type="button" class="hold-ans" data-entry="${e}" onclick="holdAnswer('${e}')" ${a ? 'disabled' : ''} style="padding:12px 4px;border-radius:10px;border:2px solid ${bd};background:${bg};color:${col};font-size:13px;font-weight:800;cursor:${a ? 'default' : 'pointer'};">${HOLD_NAMES[e]}</button>`;
    };
    let feedback = '';
    if (a) {
        const alt = [...res.ok].filter(e => e !== res.entry);
        feedback = `<div id="holdFeedback" style="background:#0a0a0a;border:2px solid ${a.right ? '#34c759' : '#ff453a'};border-radius:10px;padding:12px 14px;margin-top:12px;font-size:12px;color:#ccc;line-height:1.7;">`
            + `<div style="font-size:15px;font-weight:800;color:${a.right ? '#34c759' : '#ff453a'};margin-bottom:4px;">${a.right ? '✓ Correct' : '✗ Not quite'} — ${HOLD_NAMES[res.entry]} entry</div>`
            + (alt.length ? `<div style="color:var(--sub-text);margin-bottom:4px;">Within 5° of a sector edge, so ${alt.map(e => HOLD_NAMES[e].toLowerCase()).join(' or ')} also counts.</div>` : '')
            + `<div style="margin-bottom:4px;">${holdWhy(q.inbound, q.heading, q.turns)}</div><div>${holdSteps(q.inbound, q.turns, res.entry)}</div></div>`
            + `<button type="button" id="holdNext" onclick="holdNewQuestion()" style="width:100%;margin-top:12px;background:#e8a020;color:#000;border:none;padding:12px;border-radius:10px;font-size:13px;font-weight:800;cursor:pointer;">Next question →</button>`;
    }
    el.innerHTML = turnsSeg
        + `<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub-text);margin-bottom:8px;"><span id="holdScore">Score ${_hold.score}/${_hold.total}</span><span>Streak ${_hold.streak} · Best ${best}</span></div>`
        + `<div class="tl-split"><div id="holdQuestion" style="background:#111;border:1px solid #333;border-radius:10px;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#ddd;line-height:1.6;">`
        + `Hold on inbound course <b style="color:#e8a020;">${holdDeg(q.inbound)}</b>, <b>${q.turns === 'R' ? 'right' : 'left'} turns</b>.<br>You are heading <b style="color:#e8a020;">${holdDeg(q.heading)}</b> to the fix. Which entry?</div>`
        + `<div class="tl-fig">${holdSvg(q.inbound, q.heading, q.turns, !!a)}</div>`
        + `<div><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:12px;">${btn('direct')}${btn('parallel')}${btn('teardrop')}</div>`
        + feedback + `</div></div>`;
}


// ── Holding: wind correction (5.59.0) ──
// Inbound: wind-triangle correction. Outbound: rule of thumb, three times the inbound correction the other way.
// Outbound time: first estimate from the straight-leg groundspeeds so the inbound leg takes the chosen time.
function holdWind(c, wd, ws, tas, legMin) {
    const rel = (wd - c) * Math.PI / 180, xw = ws * Math.sin(rel), hw = ws * Math.cos(rel);
    if (!(tas > 0) || Math.abs(xw) >= tas) return null;
    const wca = Math.asin(xw / tas) * 180 / Math.PI, along = tas * Math.cos(wca * Math.PI / 180);
    const gsIn = along - hw, gsOut = along + hw;
    if (gsIn <= 0 || gsOut <= 0) return null;
    return { wca, xw, hw, inHdg: holdNorm(c + wca), outHdg: holdNorm(c + 180 - 3 * wca), gsIn, gsOut, outSec: Math.round(legMin * 60 * gsIn / gsOut) };
}

function _holdNum(id, label, val, oninput) {
    return `<label style="font-size:12px;color:var(--sub-text);">${label}<input id="${id}" type="number" inputmode="decimal" value="${val}" oninput="${oninput}()" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:10px 12px;color:#fff;font-size:14px;font-weight:600;margin-top:4px;"></label>`;
}
function _holdVal(id) { return parseFloat(document.getElementById(id)?.value); }

function renderHoldWind(el) {
    el.innerHTML = `<div class="tl-split"><div class="tl-fig"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">`
        + _holdNum('hwIn', 'Inbound course', 360, 'holdWindCalc') + _holdNum('hwTas', 'TAS (kt)', 120, 'holdWindCalc')
        + _holdNum('hwDir', 'Wind from (°)', 90, 'holdWindCalc') + _holdNum('hwSpd', 'Wind speed (kt)', 20, 'holdWindCalc')
        + `</div>` + _holdSeg('hwLeg', [['1', '1 MIN LEGS'], ['1.5', '1½ MIN LEGS']], String(_hold.leg || 1), 'setHoldLeg') + `</div>` + _result('hwOut')
        + `<div style="font-size:12px;color:var(--sub-text);line-height:1.6;margin-top:8px;">Rule of thumb: on the outbound leg apply three times the inbound wind correction, the other way. The outbound time is a first estimate; adjust it after the first circuit so the inbound leg takes the chosen time.</div></div>`;
    holdWindCalc();
}
function setHoldLeg(v) { _hold.leg = Number(v) || 1; renderHold(); }

function holdWindCalc() {
    const out = document.getElementById('hwOut');
    if (!out) return;
    const c = _holdVal('hwIn'), tas = _holdVal('hwTas'), wd = _holdVal('hwDir'), ws = _holdVal('hwSpd');
    if (![c, tas, wd, ws].every(isFinite)) { out.innerHTML = '<span style="color:var(--sub-text);">Fill in all four boxes.</span>'; return; }
    const w = holdWind(c, wd, ws, tas, _hold.leg || 1);
    if (!w) { out.innerHTML = '<span style="color:#ff453a;">The wind is too strong for this TAS.</span>'; return; }
    const corr = Math.round(Math.abs(w.wca)), side = w.wca >= 0 ? 'right' : 'left', other = w.wca >= 0 ? 'left' : 'right';
    const hwTxt = Math.abs(w.hw) < 0.5 ? 'no head- or tailwind' : `${Math.round(Math.abs(w.hw))} kt ${w.hw > 0 ? 'headwind' : 'tailwind'} inbound`;
    const sec = w.outSec, mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
    out.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center;margin-bottom:10px;">`
        + `<div><div style="font-size:12px;color:var(--sub-text);">INBOUND HDG</div><div id="hwInHdg" style="font-size:18px;font-weight:800;color:#e8a020;">${holdDeg(w.inHdg)}</div></div>`
        + `<div><div style="font-size:12px;color:var(--sub-text);">OUTBOUND HDG</div><div id="hwOutHdg" style="font-size:18px;font-weight:800;color:#e8a020;">${holdDeg(w.outHdg)}</div></div>`
        + `<div><div style="font-size:12px;color:var(--sub-text);">OUTBOUND TIME</div><div id="hwOutTime" style="font-size:18px;font-weight:800;color:#e8a020;">${mm}:${ss}</div></div></div>`
        + `<div>Crosswind ${Math.round(Math.abs(w.xw))} kt from the ${side} on the inbound leg → correct ${corr}° ${side} inbound; outbound ${Math.round(3 * Math.abs(w.wca))}° ${other} of ${holdDeg(c + 180)}. ${hwTxt[0].toUpperCase() + hwTxt.slice(1)} (groundspeed about ${Math.round(w.gsIn)} kt in, ${Math.round(w.gsOut)} kt out).</div>`;
}

// ── Holding: DME arc (5.59.0) ──
// Standard-rate turn radius = GS / (60·π) NM (≈ GS/200). Lead radial for the turn onto the final radial = 60 × radius / arc DME (1:60 rule).
function holdArc(R, gs, join, fin) {
    const r = gs / (60 * Math.PI), delta = holdRel(fin, join), cw = delta >= 0, span = Math.abs(delta);
    const leadDeg = 60 * r / R, sgn = cw ? 1 : -1;
    return { r, cw, span, leadDeg, leadRadial: holdNorm(fin - sgn * leadDeg), arcHdg: holdNorm(join + sgn * 90),
        inCourse: holdNorm(fin + 180), lenNm: 2 * Math.PI * R * span / 360, min: (2 * Math.PI * R * span / 360) / gs * 60 };
}
// A radial's label just beyond the end of its line: pushed outward along the radial, further out at top and bottom.
function _radLabel(b, text, color, base) {
    const s = Math.abs(Math.sin(b * Math.PI / 180)), r = s > 0.5 ? base : base + 14;
    const x = 150 + r * Math.sin(b * Math.PI / 180), y = 150 - r * Math.cos(b * Math.PI / 180);
    const anchor = x < 130 ? 'end' : x > 170 ? 'start' : 'middle';
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" font-size="11" font-weight="700" fill="${color}">${text}</text>`;
}
function _vorR(r) { const v = holdNorm(r); return 'R-' + String(v === 0 ? 360 : v).padStart(3, '0'); }

function holdArcSvg(join, fin, a) {
    const W = (b, r) => [(150 + r * Math.sin(b * Math.PI / 180)).toFixed(1), (150 - r * Math.cos(b * Math.PI / 180)).toFixed(1)];
    const [jx, jy] = W(join, 100), [fx, fy] = W(fin, 100), [fx2, fy2] = W(fin, 100), [lx, ly] = W(a.leadRadial, 118);
    return `<svg viewBox="0 0 300 300" role="img" aria-label="DME arc from ${_vorR(join)} to ${_vorR(fin)}" style="width:100%;max-width:280px;display:block;margin:0 auto;">`
        + `<circle cx="150" cy="150" r="140" fill="#0a0a0a" stroke="#333"/><circle cx="150" cy="150" r="100" fill="none" stroke="#2a2a2a" stroke-dasharray="2 5"/>`
        + `<text x="150" y="24" text-anchor="middle" font-size="12" font-weight="800" fill="#888">N</text>`
        + `<path d="M150 150L${jx} ${jy}" stroke="#777" stroke-dasharray="4 4"/><path d="M150 150L${fx2} ${fy2}" stroke="#0a84ff" stroke-width="2"/>`
        + `<path d="M150 150L${lx} ${ly}" stroke="#34c759" stroke-dasharray="3 3"/>`
        + `<path d="M${jx} ${jy}A100 100 0 ${a.span > 180 ? 1 : 0} ${a.cw ? 1 : 0} ${fx} ${fy}" fill="none" stroke="#e8a020" stroke-width="3"/>`
        + `<circle cx="${jx}" cy="${jy}" r="5" fill="#e8a020"/><path d="M144 146L150 140L156 146L156 154L150 160L144 154Z" fill="none" stroke="#fff" stroke-width="2"/>`
        + _radLabel(join, _vorR(join), '#ccc', 106) + _radLabel(fin, _vorR(fin), '#0a84ff', 106) + `</svg>`;
}

function renderHoldArc(el) {
    el.innerHTML = `<div class="tl-split"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">`
        + _holdNum('arcDme', 'Arc (DME)', 10, 'holdArcCalc') + _holdNum('arcGs', 'Groundspeed (kt)', 150, 'holdArcCalc')
        + _holdNum('arcJoin', 'Join on radial', 180, 'holdArcCalc') + _holdNum('arcFin', 'Turn inbound on radial', 270, 'holdArcCalc')
        + `</div><div id="arcPic" class="tl-fig" style="margin:12px 0;"></div>` + _result('arcOut')
        + _card('Flying the arc', 'Keep the station 90° off the wing. Fly a heading, let the radial move about 10° behind, then turn 10° toward the station and set the next radial (“turn 10, twist 10”). In wind, keep the bearing pointer a little ahead of or behind the wingtip to hold the DME.') + `</div>`;
    holdArcCalc();
}

function holdArcCalc() {
    const out = document.getElementById('arcOut'), pic = document.getElementById('arcPic');
    if (!out || !pic) return;
    const R = _holdVal('arcDme'), gs = _holdVal('arcGs'), join = _holdVal('arcJoin'), fin = _holdVal('arcFin');
    if (![R, gs, join, fin].every(isFinite) || R < 2 || R > 60 || gs < 40 || gs > 500) {
        pic.innerHTML = ''; out.innerHTML = '<span style="color:var(--sub-text);">Arc 2–60 DME, groundspeed 40–500 kt, radials 0–360.</span>'; return;
    }
    const a = holdArc(R, gs, join, fin), dir = a.cw ? 'clockwise' : 'counter-clockwise', turnOut = a.cw ? 'right' : 'left', turnIn = a.cw ? 'left' : 'right';
    pic.innerHTML = holdArcSvg(join, fin, a);
    const nm = x => (Math.round(x * 10) / 10).toFixed(1);
    out.innerHTML = `<div id="arcLead" style="font-size:16px;font-weight:800;color:#34c759;margin-bottom:6px;">Lead radial ${_vorR(a.leadRadial)} (${nm(a.leadDeg)}° early)</div>`
        + `<div>Fly the arc ${dir}, heading about <b>${holdDeg(a.arcHdg)}</b> where you join it. Turn radius at ${Math.round(gs)} kt ≈ ${nm(a.r)} NM.</div>`
        + `<div>Joining from ${_vorR(join)}: outbound, turn ${turnOut} at <b>${nm(R - a.r)} DME</b>; inbound, turn ${turnIn} at <b>${nm(R + a.r)} DME</b>.</div>`
        + `<div>At the lead radial turn ${a.cw ? 'right' : 'left'} onto the inbound course <b>${holdDeg(a.inCourse)}</b>.</div>`
        + `<div style="color:var(--sub-text);">Arc ${Math.round(a.span)}° ≈ ${nm(a.lenNm)} NM, about ${nm(a.min)} min.</div>`;
}

// ========================= VOR / CDI TRAINER (5.59.0) =========================
// Aircraft on radial R (from the station), OBS set to S. FROM when R is within 90° of S, TO beyond 90°, OFF abeam (exactly 90°).
// Needle (positive = right of centre): FROM → −(R − S); TO → (R − (S + 180)). Full scale ±10°, 5 dots of 2°.
const _vor = { mode: 'read', q: null, answered: false, score: 0, total: 0, streak: 0 };
const VOR_BEST_KEY = 'efb_vor_best';

function vorRead(radial, obs) {
    const a = holdRel(radial, obs);
    if (Math.abs(a) === 90) return { flag: 'OFF', dev: 0 };
    if (Math.abs(a) < 90) return { flag: 'FROM', dev: -a };
    return { flag: 'TO', dev: holdRel(radial, obs + 180) };
}

function vorDots(dev) {
    const d = Math.abs(dev) / 2;
    if (d >= 5) return 'full scale';
    return (Number.isInteger(d) ? d : d.toFixed(1)) + (d === 1 ? ' dot' : ' dots');
}

function vorExplain(radial, obs) {
    const rd = vorRead(radial, obs), O = holdDeg(obs);
    if (rd.flag === 'OFF') return `OFF flag: ${_vorR(radial)} is exactly 90° from the OBS course ${O}, so you are abeam the station and the receiver cannot say TO or FROM.`;
    const flag = rd.flag === 'FROM'
        ? `FROM: ${_vorR(radial)} is within 90° of the OBS course ${O}, so flying ${O} takes you away from the station.`
        : `TO: ${_vorR(radial)} is more than 90° from the OBS course ${O}, so flying ${O} takes you toward the station (you are on its ${_vorR(obs + 180)} side).`;
    if (rd.dev === 0) return flag + ' The needle is centred: you are on the selected course.';
    const side = rd.dev < 0 ? 'left' : 'right', other = rd.dev < 0 ? 'right' : 'left';
    return `${flag} The needle is ${vorDots(rd.dev)} ${side}: flying ${O}, the selected course is to your ${side}, so you are ${Math.abs(rd.dev)}° ${other} of it. Turn ${side} toward the needle to get back on it.`;
}

function vorCdiSvg(obs, rd) {
    const d = Math.max(-10, Math.min(10, rd.dev)), x = 100 + d * 6;
    let dots = '';
    for (let i = -5; i <= 5; i++) if (i) dots += `<circle cx="${100 + i * 12}" cy="100" r="3" fill="#bbb"/>`;
    const flag = rd.flag === 'TO' ? `<path d="M140 82L152 62L164 82Z" fill="#fff"/><text x="152" y="96" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">TO</text>`
        : rd.flag === 'FROM' ? `<path d="M140 118L152 138L164 118Z" fill="#fff"/><text x="152" y="112" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">FROM</text>`
        : `<rect x="136" y="66" width="34" height="18" rx="3" fill="#ff453a"/><text x="153" y="79" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">OFF</text>`;
    return `<svg viewBox="0 0 200 200" role="img" aria-label="CDI: OBS ${holdDeg(obs)}, ${rd.flag}, needle ${rd.dev === 0 ? 'centred' : vorDots(rd.dev) + (rd.dev < 0 ? ' left' : ' right')}" style="width:100%;max-width:200px;display:block;margin:0 auto;">`
        + `<circle cx="100" cy="100" r="96" fill="#0a0a0a" stroke="#444" stroke-width="2"/>`
        + `<path d="M94 12L106 12L100 22Z" fill="#e8a020"/><text x="100" y="40" text-anchor="middle" font-size="16" font-weight="800" fill="#e8a020">${holdDeg(obs)}</text>`
        + `<text x="100" y="186" text-anchor="middle" font-size="10" font-weight="700" fill="#666">OBS</text>`
        + dots + `<circle cx="100" cy="100" r="8" fill="none" stroke="#bbb" stroke-width="1.5"/>` + flag
        + `<rect x="${(x - 2).toFixed(1)}" y="46" width="4" height="108" rx="2" fill="#fff"/></svg>`;
}

function vorMapSvg(radial, obs, showAircraft = true) {
    const W = (b, r) => [(150 + r * Math.sin(b * Math.PI / 180)).toFixed(1), (150 - r * Math.cos(b * Math.PI / 180)).toFixed(1)];
    const [a1, a2] = W(obs + 180, 128), [b1, b2] = W(obs, 128);
    let ac = '';
    if (showAircraft) {
        const [px, py] = W(radial, 82);
        ac = `<path d="M150 150L${px} ${py}" stroke="#777" stroke-dasharray="4 4"/>`
            + _radLabel(radial, _vorR(radial), '#ccc', 106)
            + `<g transform="translate(${px} ${py}) rotate(${holdNorm(obs)}) scale(1.3)"><path d="M0 -12L2 -4L11 2L11 4.5L2 1.5L1 8L4.5 10.5L4.5 12L0 11L-4.5 12L-4.5 10.5L-1 8L-2 1.5L-11 4.5L-11 2L-2 -4Z" fill="#fff"/></g>`;
    }
    return `<svg viewBox="0 0 300 322" role="img" aria-label="Map: station, OBS course ${holdDeg(obs)}${showAircraft ? ', aircraft on ' + _vorR(radial) : ''}" style="width:100%;max-width:280px;display:block;margin:0 auto;">`
        + `<circle cx="150" cy="150" r="140" fill="#0a0a0a" stroke="#333"/><text x="150" y="24" text-anchor="middle" font-size="12" font-weight="800" fill="#888">N</text>`
        + `<path d="M${a1} ${a2}L${b1} ${b2}" stroke="#e8a020" stroke-width="2.5"/>`
        + `<path d="M92 310H112" stroke="#e8a020" stroke-width="2.5"/><text x="118" y="314" font-size="11" font-weight="800" fill="#e8a020">OBS course ${holdDeg(obs)}</text>`
        + `<g transform="translate(${b1} ${b2}) rotate(${holdNorm(obs)})"><path d="M-7 8L0 -4L7 8Z" fill="#e8a020"/></g>`
        + `<path d="M143 146L150 138L157 146L157 154L150 162L143 154Z" fill="#111" stroke="#0a84ff" stroke-width="2"/>`
        + ac + `</svg>`;
}

function vorBest() { try { return Number(localStorage.getItem(VOR_BEST_KEY)) || 0; } catch (e) { return 0; } }
function initVorTrainer() { setVorMode(_vor.mode); }

function setVorMode(m) {
    _vor.mode = m;
    ['read', 'predict', 'calc', 'rules'].forEach(id => {
        const b = document.getElementById('vorm-' + id);
        if (b) { b.style.background = id === m ? '#e8a020' : 'transparent'; b.style.color = id === m ? '#000' : 'var(--sub-text)'; }
    });
    if ((m === 'read' || m === 'predict') && (!_vor.q || _vor.q.kind !== m)) vorNewQuestion(false);
    renderVor();
}

function vorNewQuestion(render = true) {
    const obs = _rand(1, 72) * 5;
    if (_vor.mode === 'predict') {
        let radial, a;
        do { radial = _rand(0, 359); a = Math.abs(holdRel(radial, obs)); } while (a < 3 || a > 177 || Math.abs(a - 90) < 15);
        _vor.q = { kind: 'predict', obs, radial };
    } else {
        const from = Math.random() < 0.5, off = (Math.random() < 0.5 ? -1 : 1) * 2 * _rand(1, 4), base = obs + (from ? 0 : 180);
        const radial = holdNorm(base + off), opts = [radial, holdNorm(base - off), holdNorm(radial + 180), holdNorm(base - off + 180)];
        _vor.q = { kind: 'read', obs, radial, opts: opts.sort(() => Math.random() - 0.5) };
    }
    _vor.answered = false;
    if (render) renderVor();
}

function vorAnswer(choice) {
    if (!_vor.q || _vor.answered) return;
    const q = _vor.q, rd = vorRead(q.radial, q.obs);
    const right = q.kind === 'read' ? Number(choice) === q.radial : choice === `${rd.dev < 0 ? 'L' : 'R'}-${rd.flag}`;
    _vor.answered = { choice: String(choice), right };
    _vor.total++;
    if (right) { _vor.score++; _vor.streak++; } else _vor.streak = 0;
    if (_vor.streak > vorBest()) { try { localStorage.setItem(VOR_BEST_KEY, String(_vor.streak)); } catch (e) { /* private mode */ } }
    renderVor();
}

function vorCalc() {
    const out = document.getElementById('vorCalcOut'), pic = document.getElementById('vorCalcPic');
    if (!out || !pic) return;
    const r = _holdVal('vorCalcRad'), o = _holdVal('vorCalcObs');
    if (![r, o].every(isFinite) || r < 0 || r > 360 || o < 0 || o > 360) { pic.innerHTML = ''; out.innerHTML = '<span style="color:var(--sub-text);">Enter your radial and the OBS course (0–360).</span>'; return; }
    const rd = vorRead(r, o);
    pic.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:center;">${vorMapSvg(r, o)}${vorCdiSvg(o, rd)}</div>`;
    out.innerHTML = `<div style="font-size:16px;font-weight:800;color:#e8a020;margin-bottom:6px;">${rd.flag} · ${rd.dev === 0 ? 'centred' : vorDots(rd.dev) + (rd.dev < 0 ? ' left' : ' right')}</div><div>${vorExplain(r, o)}</div>`;
}

function renderVor() {
    const el = document.getElementById('vorContent');
    if (!el) return;
    if (_vor.mode === 'rules') {
        el.innerHTML = `<div class="tl-split"><div class="tl-fig" style="margin-bottom:12px;">${vorCdiSvg(60, vorRead(64, 60))}</div>`
            + _card('TO / FROM', 'The flag ignores your heading. It shows whether the course set in the OBS would take you <b>away from</b> the station (FROM: you are on a radial within 90° of the OBS course) or <b>toward</b> it (TO: more than 90° away). Exactly abeam, the flag shows OFF.')
            + _card('The needle', 'Fly the OBS course and the needle points to the selected course: needle left, course to your left — turn left. Full scale is 10° off course; each of the 5 dots is 2°.')
            + _card('Reverse sensing', 'Fly the reciprocal of the OBS course and the needle works backwards. Set the OBS to the course you are flying so TO or FROM agrees with where you are going.')
            + _card('Which radial am I on?', 'Turn the OBS until the needle centres with a FROM flag: the OBS then reads your radial. Centred with TO, the OBS reads the course to the station (your radial + 180°).')
            + `<div style="font-size:12px;color:var(--sub-text);line-height:1.6;margin-top:4px;">Practice aid only. Instruments differ (dot spacing, HSI presentation); follow your aircraft's manuals.</div></div>`;
        return;
    }
    if (_vor.mode === 'calc') {
        el.innerHTML = `<div class="tl-split"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">` + _holdNum('vorCalcRad', 'You are on radial', 45, 'vorCalc') + _holdNum('vorCalcObs', 'OBS set to', 60, 'vorCalc')
            + `</div><div id="vorCalcPic" class="tl-fig" style="margin:12px 0;"></div>` + _result('vorCalcOut') + `</div>`;
        vorCalc();
        return;
    }
    const q = _vor.q, a = _vor.answered, rd = vorRead(q.radial, q.obs);
    const correct = q.kind === 'read' ? String(q.radial) : `${rd.dev < 0 ? 'L' : 'R'}-${rd.flag}`;
    const btn = (v, label) => {
        let bg = '#1a1a1a', bd = '#444', col = '#fff';
        if (a) { if (v === correct) { bg = 'rgba(52,199,89,0.18)'; bd = '#34c759'; } else if (a.choice === v) { bg = 'rgba(255,69,58,0.18)'; bd = '#ff453a'; } else col = 'var(--sub-text)'; }
        return `<button type="button" class="vor-ans" data-v="${v}" onclick="vorAnswer('${v}')" ${a ? 'disabled' : ''} style="padding:12px 4px;border-radius:10px;border:2px solid ${bd};background:${bg};color:${col};font-size:13px;font-weight:800;cursor:${a ? 'default' : 'pointer'};">${label}</button>`;
    };
    let body, buttons;
    if (q.kind === 'read') {
        body = `Your OBS is set to <b style="color:#e8a020;">${holdDeg(q.obs)}</b> and the CDI shows this. <b>Which radial are you on?</b>`;
        buttons = q.opts.map(r => btn(String(r), _vorR(r))).join('');
    } else {
        body = `You are on the <b style="color:#e8a020;">${_vorR(q.radial)}</b> radial with the OBS set to <b style="color:#e8a020;">${holdDeg(q.obs)}</b>. <b>What does the CDI show?</b>`;
        buttons = [['L-TO', '◀ Left · TO'], ['R-TO', 'Right ▶ · TO'], ['L-FROM', '◀ Left · FROM'], ['R-FROM', 'Right ▶ · FROM']].map(([v, l]) => btn(v, l)).join('');
    }
    const picBefore = q.kind === 'read' ? vorCdiSvg(q.obs, rd) : vorMapSvg(q.radial, q.obs);
    const picAfter = a ? (q.kind === 'read' ? vorMapSvg(q.radial, q.obs) : vorCdiSvg(q.obs, rd)) : '';
    let feedback = '';
    if (a) {
        feedback = `<div id="vorFeedback" style="background:#0a0a0a;border:2px solid ${a.right ? '#34c759' : '#ff453a'};border-radius:10px;padding:12px 14px;margin-top:12px;font-size:12px;color:#ccc;line-height:1.7;">`
            + `<div style="font-size:15px;font-weight:800;color:${a.right ? '#34c759' : '#ff453a'};margin-bottom:4px;">${a.right ? '✓ Correct' : '✗ Not quite'} — ${q.kind === 'read' ? _vorR(q.radial) : `${rd.dev < 0 ? 'left' : 'right'}, ${rd.flag}`}</div>`
            + `<div>${vorExplain(q.radial, q.obs)}</div></div><div style="margin-top:12px;">${picAfter}</div>`
            + `<button type="button" id="vorNext" onclick="vorNewQuestion()" style="width:100%;margin-top:12px;background:#e8a020;color:#000;border:none;padding:12px;border-radius:10px;font-size:13px;font-weight:800;cursor:pointer;">Next question →</button>`;
    }
    el.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub-text);margin-bottom:8px;"><span id="vorScore">Score ${_vor.score}/${_vor.total}</span><span>Streak ${_vor.streak} · Best ${vorBest()}</span></div>`
        + `<div class="tl-split"><div id="vorQuestion" style="background:#111;border:1px solid #333;border-radius:10px;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#ddd;line-height:1.6;">${body}</div>`
        + `<div class="tl-fig">${picBefore}</div><div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">${buttons}</div>` + feedback + `</div></div>`;
}

// ========================= US AIRSPACE STUDY TOOL (5.59.0) =========================
// Tabs: CLASSES (cross-section + details) · WX MINS (animated cloud clearance + "can I fly here?") ·
// SPECIAL (special-use and other areas) · RULES · QUIZ · REF (the original minimums cards).
// Study summary of FAA rules; the tool tells users to verify against the current FAR/AIM and charts.
const _as = { tab: 'classes', cls: null, wxCls: 'D', band: 'low', night: false, vis: 3, below: 300, horiz: 0, quiz: null, score: 0, total: 0, streak: 0 };
const AS_BEST_KEY = 'efb_as_best';
const AS_DA40 = '/aircraft/special/thumb/eva-da40.webp'; // the same DA40 as the launch screen
const AS_COLORS = { A: '#ff453a', B: '#0a84ff', C: '#ff6b8a', D: '#5ac8fa', E: '#bf5af2', G: '#ffd60a' };

const AS_CLASS = {
    A: { name: 'Class A', alt: '18,000 ft MSL up to and including FL600', where: 'Over the 48 states and Alaska (in Alaska, not below 1,500 ft above the surface), and within 12 NM of the coast.',
        wx: 'VFR is not allowed — IFR only.',
        enter: ['Instrument rating and an IFR clearance', 'Altimeter set to 29.92 inHg at and above 18,000 ft MSL'],
        equip: ['Mode C transponder and ADS-B Out'],
        speed: ['The 250 kt limit applies only below 10,000 ft MSL'],
        chart: 'Not shown on VFR sectionals (it is on IFR high-altitude charts).',
        tip: 'As a VFR pilot your ceiling is 17,999 ft MSL.' },
    B: { name: 'Class B', alt: 'Surface to 10,000 ft MSL (typical), shaped like an upside-down wedding cake', where: 'Around the busiest airports, e.g. LAX, ORD, JFK. Each one is individually designed.',
        wx: '3 SM visibility, clear of clouds.',
        enter: ['An ATC clearance — you must hear “cleared into the Class Bravo”', 'Two-way radio', 'Private pilot certificate, or a student, sport or recreational pilot with the specific instructor endorsement (student, sport and recreational pilots may not take off or land at the airports listed in Appendix D, section 4)'],
        equip: ['Mode C transponder and ADS-B Out inside Class B and within the 30 NM Mode C veil, surface to 10,000 ft MSL', 'For IFR: a VOR or TACAN receiver, or a suitable RNAV system'],
        speed: ['250 kt below 10,000 ft MSL', '200 kt in the airspace under a Class B shelf or in a VFR corridor through it'],
        chart: 'Solid blue lines. “100/40” means ceiling 10,000 ft / floor 4,000 ft MSL. A thin magenta circle marks the 30 NM Mode C veil.',
        tip: 'Talking to ATC is not a clearance. No “cleared into the Class Bravo” — stay out.' },
    C: { name: 'Class C', alt: 'Surface to 4,000 ft above the airport (charted in MSL)', where: '5 NM core from the surface; 10 NM shelf from 1,200 ft AGL; a 20 NM outer area where radar service is offered (participation voluntary).',
        wx: '3 SM · 500 ft below · 1,000 ft above · 2,000 ft horizontal.',
        enter: ['Two-way radio communication established before entering: ATC answers using your call sign — even “N123AB, standby” counts', '“Aircraft calling, standby” does NOT count — stay out'],
        equip: ['Mode C transponder and ADS-B Out inside Class C, and above it up to 10,000 ft MSL'],
        speed: ['200 kt at or below 2,500 ft AGL within 4 NM of the primary airport', '250 kt below 10,000 ft MSL'],
        chart: 'Solid magenta lines. “40/12” means ceiling 4,000 ft / floor 1,200 ft MSL; “SFC” = surface.',
        tip: 'Once ATC uses your call sign you may enter — no clearance needed (unlike Class B).' },
    D: { name: 'Class D', alt: 'Surface to 2,500 ft above the airport (charted in MSL)', where: 'Around airports with an operating control tower; individually tailored to each airport; the size is shown on the chart.',
        wx: '3 SM · 500 ft below · 1,000 ft above · 2,000 ft horizontal.',
        enter: ['Two-way radio communication established with the tower before entering (same call-sign rule as Class C)'],
        equip: ['No transponder required for Class D itself (other rules, such as a Mode C veil, may still apply)'],
        speed: ['200 kt at or below 2,500 ft AGL within 4 NM of the primary airport', '250 kt below 10,000 ft MSL'],
        chart: 'Dashed blue lines. The ceiling is in a box, e.g. [25] = 2,500 ft MSL; [-25] means up to but not including 2,500 ft.',
        tip: 'When the tower closes, the airspace usually becomes Class E or G — the Chart Supplement says which.' },
    E: { name: 'Class E', alt: 'Controlled airspace that is not A, B, C or D — from a floor of the surface, 700 ft AGL, 1,200 ft AGL or 14,500 ft MSL (not below 1,500 ft above the surface) up to, but not including, 18,000 ft MSL, and again above FL600', where: 'Surface areas at some airports; transition areas (700 ft floor) near instrument approaches; Victor airways from 1,200 ft AGL, 4 NM either side of centreline.',
        wx: 'Below 10,000 ft MSL: 3 SM · 500 below · 1,000 above · 2,000 horizontal. At or above 10,000 ft MSL: 5 SM · 1,000 below · 1,000 above · 1 SM horizontal.',
        enter: ['No ATC contact needed for VFR', 'IFR flights need a clearance'],
        equip: ['Mode C transponder and ADS-B Out at and above 10,000 ft MSL (not needed at or below 2,500 ft AGL)'],
        speed: ['250 kt below 10,000 ft MSL'],
        chart: 'Dashed magenta = Class E from the surface. Magenta vignette (faded edge) = floor 700 ft AGL. Blue vignette = floor 1,200 ft AGL next to Class G. Other floors are labelled with their altitude.',
        tip: 'Most of the sky you cruise in is Class E — and its VFR minimums change at 10,000 ft MSL.' },
    G: { name: 'Class G', alt: 'Surface up to the floor of the Class E above (often 700 or 1,200 ft AGL; 14,500 ft MSL in remote areas)', where: 'Uncontrolled airspace — ATC does not separate traffic here.',
        wx: 'Changes with day/night and height — see WX MINS. Day below 1,200 ft AGL: 1 SM, clear of clouds. Night: 3 SM · 500 below · 1,000 above · 2,000 horizontal.',
        enter: ['No ATC requirements'],
        equip: ['None for the airspace itself, but a Mode C transponder is required at and above 10,000 ft MSL (except at or below 2,500 ft AGL) and inside a Mode C veil'],
        speed: ['250 kt below 10,000 ft MSL'],
        chart: 'Not drawn — it is what is left under the Class E floors; the vignettes show where Class E starts.',
        tip: 'Night in Class G below 1,200 ft AGL is a classic exam trap: 3 SM, 152 — except 1 SM and clear of clouds in the traffic pattern within ½ SM of the runway.' }
};

// Altitude → y for the cross-section (not to scale: low levels stretched so they can be seen).
function _asY(ft) {
    const P = [[0, 248], [700, 234], [1200, 222], [2500, 202], [4000, 182], [10000, 140], [14500, 118], [18000, 98], [60000, 40]];
    for (let i = 1; i < P.length; i++) if (ft <= P[i][0]) { const [a, ya] = P[i - 1], [b, yb] = P[i]; return ya + (yb - ya) * (ft - a) / (b - a); }
    return 40;
}

function asSectionSvg(sel) {
    const y = _asY, op = c => (!sel || sel === c) ? 1 : 0.35, st = c => sel === c ? ' stroke="#fff" stroke-width="2"' : '';
    const reg = (c, inner) => `<g class="as-reg${sel === c ? ' as-pulse' : ''}" data-cls="${c}" onclick="asPick('${c}')" style="cursor:pointer;opacity:${op(c)};">${inner}</g>`;
    const fill = c => `fill="${AS_COLORS[c]}" fill-opacity="0.28"`;
    const cake = (cx, levels) => { // levels: [[halfWidth, floorFt]] from the core outward
        let L = [], R = [];
        levels.forEach(([hw, f], i) => { const top = y(levels[0][2] || 10000); L.push([cx - hw, y(f)]); });
        return '';
    };
    const B = 115, C = 229, D = 302;
    const bPts = [[B - 60, y(4000)], [B - 60, y(10000)], [B + 60, y(10000)], [B + 60, y(4000)], [B + 38, y(4000)], [B + 38, y(2500)], [B + 18, y(2500)], [B + 18, y(0)], [B - 18, y(0)], [B - 18, y(2500)], [B - 38, y(2500)], [B - 38, y(4000)]];
    const cPts = [[C - 40, y(1200)], [C - 40, y(4000)], [C + 40, y(4000)], [C + 40, y(1200)], [C + 18, y(1200)], [C + 18, y(0)], [C - 18, y(0)], [C - 18, y(1200)]];
    const pts = a => a.map(p => p[0].toFixed(0) + ',' + p[1].toFixed(1)).join(' ');
    const ticks = [[0, 'SFC'], [700, '700'], [1200, '1,200'], [2500, '2,500'], [4000, '4,000'], [10000, '10,000'], [14500, '14,500'], [18000, 'FL180'], [60000, 'FL600']];
    void cake;
    return `<svg viewBox="0 0 400 262" role="img" aria-label="US airspace cross-section" style="width:100%;display:block;">`
        + `<rect x="0" y="0" width="400" height="262" rx="10" fill="#070b14"/>`
        + ticks.map(([f, t]) => `<line x1="48" x2="396" y1="${y(f).toFixed(1)}" y2="${y(f).toFixed(1)}" stroke="#1c2433" stroke-width="1"/><text x="44" y="${(y(f) + 3).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="700" fill="#6b7a90">${t}</text>`).join('')
        + reg('E', `<rect x="50" y="${y(18000)}" width="346" height="${(y(1200) - y(18000)).toFixed(1)}" ${fill('E')}${st('E')}/><rect x="330" y="${y(1200)}" width="66" height="${(y(700) - y(1200)).toFixed(1)}" ${fill('E')}/><rect x="50" y="30" width="346" height="10" ${fill('E')}/><text x="372" y="${y(7000)}" text-anchor="middle" font-size="15" font-weight="900" fill="${AS_COLORS.E}">E</text><text x="390" y="38" text-anchor="end" font-size="7.5" font-weight="700" fill="${AS_COLORS.E}">E above FL600</text>`)
        + reg('G', `<rect x="50" y="${y(1200)}" width="280" height="${(y(0) - y(1200)).toFixed(1)}" fill="${AS_COLORS.G}" fill-opacity="0.2"${st('G')}/><rect x="330" y="${y(700)}" width="66" height="${(y(0) - y(700)).toFixed(1)}" fill="${AS_COLORS.G}" fill-opacity="0.2"/><text x="362" y="${y(250)}" text-anchor="middle" font-size="12" font-weight="900" fill="${AS_COLORS.G}">G</text>`)
        + reg('A', `<rect x="50" y="40" width="346" height="${(y(18000) - 40).toFixed(1)}" ${fill('A')}${st('A')}/><text x="222" y="${(y(30000)).toFixed(1)}" text-anchor="middle" font-size="18" font-weight="900" fill="${AS_COLORS.A}">A</text>`)
        + reg('B', `<polygon points="${pts(bPts)}" ${fill('B')} stroke="${AS_COLORS.B}" stroke-width="${sel === 'B' ? 2.5 : 1.5}"/><text x="${B}" y="${y(6500)}" text-anchor="middle" font-size="16" font-weight="900" fill="${AS_COLORS.B}">B</text>`)
        + reg('C', `<polygon points="${pts(cPts)}" ${fill('C')} stroke="${AS_COLORS.C}" stroke-width="${sel === 'C' ? 2.5 : 1.5}"/><text x="${C}" y="${y(2700)}" text-anchor="middle" font-size="15" font-weight="900" fill="${AS_COLORS.C}">C</text>`)
        + reg('D', `<rect x="${D - 18}" y="${y(2500)}" width="36" height="${(y(0) - y(2500)).toFixed(1)}" ${fill('D')} stroke="${AS_COLORS.D}" stroke-width="${sel === 'D' ? 2.5 : 1.5}" stroke-dasharray="5 3"/><text x="${D}" y="${y(900)}" text-anchor="middle" font-size="14" font-weight="900" fill="${AS_COLORS.D}">D</text>`)
        + `<rect x="48" y="248" width="348" height="14" fill="#1b1610"/>`
        + [[B, 'Hub'], [C, 'Radar'], [D, 'Tower'], [362, 'No tower']].map(([x, t]) => `<rect x="${x - 9}" y="246" width="18" height="3" rx="1" fill="#ddd"/><text x="${x}" y="259" text-anchor="middle" font-size="7.5" font-weight="700" fill="#8a7a66">${t}</text>`).join('')
        + `<g class="as-fly" style="pointer-events:none;"><g transform="translate(0 ${y(5500).toFixed(1)})"><image href="${AS_DA40}" x="-21" y="-7" width="42" height="14"/></g></g>`
        + `<text x="394" y="${y(2500) + 12}" text-anchor="end" font-size="7" fill="#a5a5ab">not to scale</text></svg>`;
}

function asDetailHtml(c) {
    const d = AS_CLASS[c], col = AS_COLORS[c];
    const list = a => a.map(t => `<div style="display:flex;gap:6px;margin-bottom:4px;"><span style="color:${col};">▸</span><span>${t}</span></div>`).join('');
    const sec = (title, body) => `<div style="margin-top:10px;"><div style="font-size:12px;color:var(--sub-text);font-weight:800;letter-spacing:.6px;margin-bottom:4px;">${title}</div><div style="font-size:12px;color:#ccc;line-height:1.55;">${body}</div></div>`;
    return `<div class="as-in" id="asDetail" style="border:1px solid ${col}55;border-radius:12px;overflow:hidden;margin-top:12px;">`
        + `<div style="background:${col}22;padding:12px 14px;display:flex;gap:12px;align-items:center;"><div style="width:36px;height:36px;border-radius:8px;background:${col};color:#000;font-weight:900;font-size:16px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${c}</div>`
        + `<div><div style="font-size:14px;font-weight:800;color:#fff;">${d.name}</div><div style="font-size:12px;color:var(--sub-text);">${d.alt}</div></div></div>`
        + `<div style="padding:4px 14px 14px;background:#0a0a0c;">`
        + sec('WHERE', d.where) + sec('VFR WEATHER MINIMUMS', d.wx + (c !== 'A' ? ` <a href="#" onclick="asGoWx('${c}');return false;" style="color:${col};font-weight:700;">See it animated →</a>` : ''))
        + sec('TO ENTER', list(d.enter)) + sec('EQUIPMENT', list(d.equip)) + sec('SPEED', list(d.speed)) + sec('ON THE CHART', d.chart)
        + `<div style="margin-top:12px;background:${col}14;border:1px solid ${col}44;border-radius:8px;padding:9px 11px;font-size:12px;color:#ddd;line-height:1.5;">💡 ${d.tip}</div>`
        + `</div></div>`;
}

function _asChips(items, current, fn, color) {
    return `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">` + items.map(([v, label, col]) => {
        const on = v === current, c = col || color || 'var(--accent)';
        return `<button type="button" data-v="${v}" onclick="${fn}('${v}')" style="padding:6px 12px;border-radius:20px;border:1px solid ${on ? c : '#3a3a3c'};background:${on ? c : '#1c1c1e'};color:${on ? (Object.values(AS_COLORS).includes(c) ? '#000' : '#fff') : '#aaa'};font-size:12px;font-weight:800;cursor:pointer;">${label}</button>`;
    }).join('') + `</div>`;
}

// ── VFR weather minimums model ──
function asBands(cls) {
    if (cls === 'E') return [['low', 'Below 10,000 MSL'], ['high', '10,000 MSL and up']];
    if (cls === 'G') return [['surface', 'Up to 1,200 AGL'], ['mid', 'Above 1,200 AGL, below 10,000 MSL'], ['high', '10,000 MSL and up (above 1,200 AGL)']];
    return null;
}
function asMins(cls, band, night) {
    const S152 = { vis: 3, below: 500, above: 1000, horiz: 2000, mn: '3-152' }, S111 = { vis: 5, below: 1000, above: 1000, horiz: 5280, mn: '5-111' };
    if (cls === 'A') return null;
    if (cls === 'B') return { vis: 3, clear: true, mn: '3 · clear' };
    if (cls === 'C' || cls === 'D') return S152;
    if (cls === 'E') return band === 'high' ? S111 : S152;
    if (band === 'high') return S111;
    if (band === 'surface') return night ? Object.assign({ pattern: true }, S152) : { vis: 1, clear: true, mn: '1 · clear' };
    return night ? S152 : { vis: 1, below: 500, above: 1000, horiz: 2000, mn: '1-152' };
}
function _asFt(n) { return Number(n).toLocaleString('en-US') + ' ft'; }
function _asH(m) { return m.horiz === 5280 ? '1 SM' : _asFt(m.horiz); }
function asMinsText(m) { return m.clear ? `${m.vis} SM · clear of clouds` : `${m.vis} SM · ${_asFt(m.below)} below · ${_asFt(m.above)} above · ${_asH(m)} horizontal`; }

function asSteps(m, cls, band) {
    const km = Math.round(m.vis * 1.609 * 10) / 10, steps = [];
    steps.push(`<b>See ${m.vis} SM ahead.</b> Pick a landmark about ${m.vis} statute mile${m.vis > 1 ? 's' : ''} (${km} km) away. If you can't see it, you are below VFR minimums — turn back or land.`);
    if (m.clear) steps.push(`<b>Stay clear of clouds.</b> You may fly close to a cloud, but never into it — not even its edge.`);
    else {
        steps.push(`<b>Stay ${_asFt(m.below)} below the cloud base.</b> Example: base at 3,000 ft → fly no higher than ${_asFt(3000 - m.below)}.`);
        steps.push(`<b>Stay ${_asFt(m.above)} above the tops</b> if you fly over clouds.`);
        const sec = Math.round(m.horiz / (100 * 1.688));
        steps.push(`<b>Stay ${_asH(m)} away sideways.</b> At 100 kt that is about ${sec} seconds of flying — start turning away early.`);
    }
    return steps;
}
function asWhy(m) {
    if (m.clear && m.vis === 3) return 'In Class B every aircraft is under ATC control and separated, so “clear of clouds” is enough.';
    if (m.clear) return 'Low and slow in uncontrolled airspace by day: you mainly need to see the ground and terrain, and IFR traffic is not expected to pop out of clouds here.';
    return 'IFR aircraft can come out of a cloud at any moment. The buffer gives you time to see and avoid them: room below for traffic descending out of the base, above for traffic climbing out of the tops, and sideways for traffic flying through.';
}

function asWxSvg(m, night, check) {
    const base = 100, topY = 60, L = 150, R = 240, vs = 0.05, hs = 0.0145;
    const sky = night ? ['#03050c', '#101a36'] : ['#0e3a66', '#3a7fc0'];
    let env = '', labels = '';
    if (!m.clear) {
        const hx = m.horiz * hs, by = base + m.below * vs, ay = topY - m.above * vs;
        const inside = check && !(check.below >= m.below || check.horiz >= m.horiz);
        env = `<rect class="as-in" x="${(L - hx).toFixed(1)}" y="${ay.toFixed(1)}" width="${(R - L + 2 * hx).toFixed(1)}" height="${(by - ay).toFixed(1)}" rx="10" fill="${inside ? 'rgba(255,69,58,0.16)' : 'rgba(255,214,10,0.10)'}" stroke="${inside ? '#ff453a' : '#ffd60a'}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
        labels = `<g fill="none" stroke="#ffd60a" stroke-width="1.2"><path class="as-in" style="animation-delay:.2s" d="M196 ${base}V${by.toFixed(1)}M192 ${(by - 4).toFixed(1)}L196 ${by.toFixed(1)}L200 ${(by - 4).toFixed(1)}"/><path class="as-in" style="animation-delay:.35s" d="M196 ${topY}V${ay.toFixed(1)}M192 ${(ay + 4).toFixed(1)}L196 ${ay.toFixed(1)}L200 ${(ay + 4).toFixed(1)}"/><path class="as-in" style="animation-delay:.5s" d="M${R} 80H${(R + hx).toFixed(1)}M${(R + hx - 4).toFixed(1)} 76L${(R + hx).toFixed(1)} 80L${(R + hx - 4).toFixed(1)} 84"/></g>`
            + `<g font-size="10" font-weight="800" fill="#ffd60a"><text class="as-in" style="animation-delay:.2s" x="202" y="${((base + by) / 2 + 4).toFixed(1)}">${_asFt(m.below)} below</text><text class="as-in" style="animation-delay:.35s" x="202" y="${((topY + ay) / 2 + 4).toFixed(1)}">${_asFt(m.above)} above</text><text class="as-in" style="animation-delay:.5s" x="${R + 4}" y="72">${_asH(m)}</text></g>`;
    } else {
        env = `<rect class="as-in" x="${L - 4}" y="${topY - 6}" width="${R - L + 8}" height="${base - topY + 10}" rx="16" fill="none" stroke="#ffd60a" stroke-width="1.5" stroke-dasharray="4 4"/>`;
        labels = `<text class="as-in" x="${R + 8}" y="${base + 2}" font-size="10" font-weight="800" fill="#ffd60a">clear of clouds</text>`;
    }
    if (check) labels = '';
    const stars = night ? [[30, 20], [80, 40], [300, 25], [320, 60], [60, 70], [270, 15]].map(([x, y2], i) => `<circle class="as-twinkle" style="animation-delay:${i * 0.4}s" cx="${x}" cy="${y2}" r="1.3" fill="#fff"/>`).join('') + `<circle cx="300" cy="140" r="0"/><path d="M318 30a10 10 0 1 0 8 16a8 8 0 1 1 -8 -16Z" fill="#f5f0c8"/>`
        : `<circle cx="310" cy="32" r="12" fill="#ffd66b" opacity="0.9"/>`;
    const cloud = `<g class="as-drift"><rect x="${L}" y="84" width="${R - L}" height="16" rx="8" fill="#e9eef5"/><circle cx="168" cy="86" r="16" fill="#e9eef5"/><circle cx="192" cy="76" r="20" fill="#f4f7fb"/><circle cx="216" cy="74" r="16" fill="#f4f7fb"/><circle cx="230" cy="86" r="12" fill="#e9eef5"/></g>`;
    const plane = `<image href="${AS_DA40}" x="-27" y="-11" width="54" height="18"/>`;
    let ac;
    if (check) {
        const x = Math.min(330, R + check.horiz * hs), yy = Math.min(196, base + Math.max(8, check.below * vs));
        ac = `<g class="as-pos" style="transform:translate(${x.toFixed(1)}px,${yy.toFixed(1)}px);">${plane}</g>`;
    } else {
        const yy = m.clear ? base + 10 : Math.min(190, base + m.below * vs + 22);
        ac = `<g class="as-fly2"><g transform="translate(0 ${yy.toFixed(1)})">${plane}</g></g>`;
    }
    return `<svg viewBox="0 0 340 220" role="img" aria-label="Cloud clearance: ${asMinsText(m)}" style="width:100%;display:block;border-radius:12px;">`
        + `<defs><linearGradient id="asSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>`
        + `<rect width="340" height="220" fill="url(#asSky)"/>` + stars + `<rect y="204" width="340" height="16" fill="${night ? '#0b120b' : '#2f4a2a'}"/>`
        + env + cloud + labels + ac + `<text x="334" y="215" text-anchor="end" font-size="8" fill="rgba(255,255,255,.5)">not to scale</text></svg>`;
}

function asVisBar(m, vis) {
    const pct = v => Math.min(100, v * 10);
    return `<div style="margin-top:10px;"><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub-text);font-weight:700;margin-bottom:4px;"><span>FLIGHT VISIBILITY</span><span>need ${m.vis} SM${vis != null ? ` · you ${vis} SM` : ''}</span></div>`
        + `<div style="position:relative;height:12px;background:#1c1c1e;border-radius:6px;overflow:hidden;"><div class="as-grow" style="position:absolute;left:0;top:0;bottom:0;width:${pct(m.vis)}%;background:linear-gradient(90deg,#ffd60a55,#ffd60a);border-radius:6px;"></div>`
        + (vis != null ? `<div style="position:absolute;top:-2px;bottom:-2px;left:calc(${pct(vis)}% - 2px);width:4px;border-radius:2px;background:${vis >= m.vis ? '#34c759' : '#ff453a'};transition:left .3s;"></div>` : '')
        + `</div><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub-text);margin-top:2px;"><span>0</span><span>5 SM</span><span>10 SM</span></div></div>`;
}

function asCheck(m, vis, below, horiz) {
    const visOk = vis >= m.vis;
    let cloudOk, why;
    if (m.clear) {
        cloudOk = below > 0 || horiz > 0;
        why = cloudOk ? 'You are outside the cloud — that is all “clear of clouds” asks.' : 'You are touching the cloud — not allowed.';
    } else if (below >= m.below) { cloudOk = true; why = `${_asFt(below)} below the base — at least ${_asFt(m.below)} is needed.`; }
    else if (horiz >= m.horiz) { cloudOk = true; why = `${_asFt(horiz)} to the side is outside the ${_asH(m)} buffer, so being only ${_asFt(below)} below is fine.`; }
    else { cloudOk = false; why = `Only ${_asFt(below)} below and ${_asFt(horiz)} to the side — you are inside the buffer. Descend to ${_asFt(m.below)} below the base or move ${_asH(m)} away.`; }
    return { ok: visOk && cloudOk, visOk, cloudOk, visWhy: `Flight visibility ${vis} SM ${visOk ? '≥' : '<'} ${m.vis} SM.`, why };
}

function asWxHtml() {
    const cls = _as.wxCls, bands = asBands(cls);
    if (bands && !bands.some(b => b[0] === _as.band)) _as.band = bands[0][0];
    const m = asMins(cls, _as.band, _as.night), col = AS_COLORS[cls];
    let h = _asChips(['B', 'C', 'D', 'E', 'G'].map(c => [c, 'CLASS ' + c, AS_COLORS[c]]), cls, 'asSetWxCls')
        + (bands ? _asChips(bands, _as.band, 'asSetBand', '#636366') : '')
        + _asChips([['day', '☀️ DAY'], ['night', '🌙 NIGHT']], _as.night ? 'night' : 'day', 'asSetNight', '#636366');
    h += `<div class="tl-split">`;
    h += `<div class="as-in" style="display:flex;align-items:center;gap:10px;margin:4px 0 10px;"><div style="font-size:22px;font-weight:900;color:#fff;white-space:nowrap;font-family:'SF Mono',monospace;">${m.mn}</div><div id="asWxText" style="font-size:12px;color:#ccc;line-height:1.4;">${asMinsText(m)}</div></div>`;
    const ck = _as.tab === 'wx' && _as.checkOn ? { below: _as.below, horiz: _as.horiz } : null;
    h += `<div class="tl-fig"><div id="asWxPic">${asWxSvg(m, _as.night, ck)}</div>` + asVisBar(m, ck ? _as.vis : null) + `</div><div>`;
    h += _asChips([['learn', '📖 LEARN'], ['check', '🧪 CAN I FLY HERE?']], _as.checkOn ? 'check' : 'learn', 'asSetCheck', col);
    if (_as.checkOn) {
        const r = asCheck(m, _as.vis, _as.below, _as.horiz);
        const sl = (id, label, val, min, max, step, unit) => `<label style="display:block;font-size:12px;color:var(--sub-text);margin-top:8px;">${label}: <b id="${id}Val" style="color:#fff;">${val.toLocaleString('en-US')} ${unit}</b><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" oninput="asSlide()" style="width:100%;accent-color:${col};"></label>`;
        h += sl('asVis', 'Flight visibility', _as.vis, 0, 10, 0.5, 'SM') + sl('asBelow', 'Distance below the cloud base', _as.below, 0, 2000, 50, 'ft') + sl('asHoriz', 'Distance to the side of the cloud', _as.horiz, 0, 6000, 100, 'ft');
        h += `<div id="asCheckOut" style="margin-top:12px;border:2px solid ${r.ok ? '#34c759' : '#ff453a'};border-radius:10px;padding:12px 14px;background:#0a0a0a;font-size:12px;color:#ccc;line-height:1.6;">`
            + `<div style="font-size:16px;font-weight:900;color:${r.ok ? '#34c759' : '#ff453a'};margin-bottom:4px;">${r.ok ? '✓ Legal VFR' : '✗ Below VFR minimums'}</div>`
            + `<div>${r.visOk ? '✓' : '✗'} ${r.visWhy}</div><div>${r.cloudOk ? '✓' : '✗'} ${r.why}</div></div>`;
    } else {
        h += `<div class="as-in" style="background:#111;border:1px solid #333;border-radius:10px;padding:12px 14px;margin-top:4px;"><div style="font-size:12px;font-weight:800;color:${col};letter-spacing:.5px;margin-bottom:6px;">HOW TO FLY IT</div>`
            + asSteps(m, cls, _as.band).map((s, i) => `<div class="as-in" style="animation-delay:${0.1 + i * 0.12}s;display:flex;gap:8px;margin-bottom:8px;font-size:12px;color:#ccc;line-height:1.55;"><span style="flex-shrink:0;width:20px;height:20px;border-radius:10px;background:${col};color:#000;font-size:12px;font-weight:900;display:flex;align-items:center;justify-content:center;">${i + 1}</span><span>${s}</span></div>`).join('')
            + `<div style="font-size:12px;color:var(--sub-text);line-height:1.55;border-top:1px solid #222;padding-top:8px;"><b style="color:#bbb;">Why:</b> ${asWhy(m)}</div>`
            + (m.pattern ? `<div style="font-size:12px;color:#ff9f0a;line-height:1.55;margin-top:8px;">⚠️ Exception: in the traffic pattern within ½ SM of the runway you may use 1 SM and clear of clouds.</div>` : '')
            + (cls === 'G' && _as.band === 'high' ? `<div style="font-size:12px;color:var(--sub-text);margin-top:8px;">Applies above 1,200 ft AGL; at or below 1,200 ft AGL the lower rule still applies.</div>` : '')
            + `</div>`;
    }
    return h + `</div></div>`;
}

// ── Special-use and other airspace ──
function _asSym(kind) {
    const hatch = c => `<svg width="64" height="22" viewBox="0 0 64 22"><path d="M4 8H60" stroke="${c}" stroke-width="2"/>${[8, 16, 24, 32, 40, 48, 56].map(x => `<path d="M${x} 8L${x - 3} 16" stroke="${c}" stroke-width="1.5"/>`).join('')}</svg>`;
    const line = (c, w, dash, txt) => `<svg width="64" height="22" viewBox="0 0 64 22"><path d="M4 11H60" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>${txt ? `<text x="32" y="8" text-anchor="middle" font-size="7" font-weight="800" fill="${c}">${txt}</text>` : ''}</svg>`;
    return ({ blue: hatch('#3a7fd0'), magenta: hatch('#c0408a'), nsa: line('#c0408a', 3.5, '8 4'), mtr: line('#9a9a9a', 2, '', 'VR1234'), trsa: line('#9a9a9a', 3, ''),
        veil: `<svg width="64" height="22" viewBox="0 0 64 22"><circle cx="32" cy="11" r="9" fill="none" stroke="#c0408a" stroke-width="1"/><circle cx="32" cy="11" r="2" fill="#3a7fd0"/></svg>`,
        tfr: `<svg width="64" height="22" viewBox="0 0 64 22"><rect x="6" y="3" width="52" height="16" rx="3" fill="#3a0d0d" stroke="#ff453a"/><text x="32" y="14.5" text-anchor="middle" font-size="8" font-weight="900" fill="#ff453a">NOTAM</text></svg>`,
        adiz: `<svg width="64" height="22" viewBox="0 0 64 22"><path d="M4 11H60" stroke="#3a7fd0" stroke-width="1.5"/>${[10, 22, 34, 46, 58].map(x => `<circle cx="${x}" cy="11" r="2.2" fill="#3a7fd0"/>`).join('')}</svg>`,
        para: `<div style="font-size:20px;line-height:22px;width:64px;text-align:center;">🪂</div>`,
        route: `<svg width="64" height="22" viewBox="0 0 64 22"><path d="M6 15C20 3 40 19 56 7" stroke="#bbb" stroke-width="1.5" fill="none" stroke-dasharray="3 3"/><path d="M52 4L58 6L54 11" stroke="#bbb" stroke-width="1.5" fill="none"/></svg>`,
        none: `<div style="font-size:12px;color:var(--sub-text);width:64px;text-align:center;font-weight:700;">not charted</div>` })[kind];
}
const AS_SPECIAL = [
    { name: 'Prohibited area (P-)', sym: 'blue', vfr: 'no', what: 'Flight is not allowed, e.g. P-56 over the White House and Capitol.', act: 'Never enter.' },
    { name: 'Restricted area (R-)', sym: 'blue', vfr: 'perm', what: 'Hazards you cannot see, such as artillery, missiles or aerial gunnery.', act: 'When active (“hot”) you need permission from the controlling agency. Times and altitudes are in the chart margin; ask ATC or Flight Service.' },
    { name: 'Warning area (W-)', sym: 'blue', vfr: 'caution', what: 'The same kind of hazard as a restricted area, extending from 3 NM outward from the U.S. coast, over domestic or international waters or both.', act: 'Not prohibited — avoid when active or use extreme caution.' },
    { name: 'Military operations area (MOA)', sym: 'magenta', vfr: 'caution', what: 'Military training: fast jets, aerobatics, formation flying.', act: 'VFR may enter. Ask Flight Service or ATC whether it is active, and keep a sharp lookout.' },
    { name: 'Alert area (A-)', sym: 'magenta', vfr: 'caution', what: 'A lot of pilot training or unusual flying, e.g. near busy flight schools.', act: 'You may enter; every pilot inside is responsible for collision avoidance.' },
    { name: 'Controlled firing area (CFA)', sym: 'none', vfr: 'yes', what: 'Firing that stops when an aircraft comes near (spotters or radar watch the sky).', act: 'Nothing to do — not shown on charts.' },
    { name: 'National security area (NSA)', sym: 'nsa', vfr: 'caution', what: 'Sensitive ground sites.', act: 'Pilots are asked to avoid flying through voluntarily; it can become prohibited by NOTAM.' },
    { name: 'Temporary flight restriction (TFR)', sym: 'tfr', vfr: 'perm', what: 'Short-term restrictions: VIP visits, fires and disasters, space launches, major stadium events.', act: 'Published by NOTAM — check before every flight. Most bar VFR traffic unless you meet the NOTAM\'s conditions; entering one without them can cost your certificate.' },
    { name: 'Air defense identification zone (ADIZ)', sym: 'adiz', vfr: 'perm', what: 'National-security border zone where aircraft must be identified.', act: 'Needs a flight plan, a working two-way radio and a transponder with altitude reporting.' },
    { name: 'Washington DC SFRA / FRZ', sym: 'none', vfr: 'perm', what: 'Special Flight Rules Area around Washington, with a Flight Restricted Zone in the middle.', act: 'FAA special awareness training is required for VFR flight near DC; SFRA flights need a flight plan, a discrete squawk and radio contact.' },
    { name: 'Mode C veil', sym: 'veil', vfr: 'perm', what: '30 NM circle around a Class B primary airport.', act: 'Mode C transponder and ADS-B Out required from the surface to 10,000 ft MSL.' },
    { name: 'Military training route (IR / VR)', sym: 'mtr', vfr: 'caution', what: 'Low-level military routes, often faster than 250 kt. IR = flown IFR, VR = flown VFR. Four digits: at or below 1,500 ft AGL; three digits: some segments above.', act: 'Cross with caution; Flight Service can tell you which routes are active.' },
    { name: 'Terminal radar service area (TRSA)', sym: 'trsa', vfr: 'yes', what: 'Radar sequencing and separation around some airports.', act: 'Participation is voluntary but recommended.' },
    { name: 'Parachute jump area', sym: 'para', vfr: 'caution', what: 'Skydivers above and around a drop zone.', act: 'Listen on the CTAF or the jump frequency; avoid when jumpers are reported.' },
    { name: 'VFR flyway, corridor, transition route', sym: 'route', vfr: 'yes', what: 'Published ways under, around or through Class B.', act: 'Shown on VFR terminal area charts — handy for avoiding or crossing Class B.' },
    { name: 'Wildlife refuges, national parks', sym: 'none', vfr: 'caution', what: 'Noise-sensitive areas.', act: 'Pilots are asked to stay at least 2,000 ft above the surface (voluntary).' }
];
const AS_VFR_TAG = { no: ['NO ENTRY', '#ff453a'], perm: ['PERMISSION / RULES', '#ff9f0a'], caution: ['CAUTION', '#ffd60a'], yes: ['OK', '#34c759'] };

function asSpecialHtml() {
    return `<div style="font-size:12px;color:var(--sub-text);line-height:1.55;margin-bottom:10px;">Areas drawn on top of the airspace classes. Tap one to read what to do.</div><div class="tl-cols">`
        + AS_SPECIAL.map((s, i) => {
            const [tag, tc] = AS_VFR_TAG[s.vfr];
            return `<details class="as-in" style="animation-delay:${i * 0.03}s;background:#111;border:1px solid #2a2a2a;border-radius:10px;padding:10px 12px;margin-bottom:8px;"><summary style="display:flex;align-items:center;gap:10px;cursor:pointer;list-style:none;">${_asSym(s.sym)}<span style="flex:1;font-size:12px;font-weight:800;color:#fff;">${s.name}</span><span style="font-size:12px;font-weight:900;color:${tc};border:1px solid ${tc};border-radius:4px;padding:2px 5px;white-space:nowrap;">${tag}</span></summary>`
                + `<div style="font-size:12px;color:#ccc;line-height:1.55;margin-top:8px;">${s.what}</div><div style="font-size:12px;color:#ddd;line-height:1.55;margin-top:4px;"><b>What to do:</b> ${s.act}</div></details>`;
        }).join('') + `</div>`;
}

// ── Rules that apply everywhere ──
function asCruise(course) {
    const c = holdNorm(course), odd = c < 180;
    const alts = []; for (let k = 3; k <= 17; k++) if ((k % 2 === 1) === odd) alts.push((k * 1000 + 500).toLocaleString('en-US'));
    return { odd, alts };
}
function asRulesHtml() {
    const card = (t, body) => `<div class="as-in" style="background:#111;border:1px solid #2a2a2a;border-radius:10px;padding:12px 14px;margin-bottom:10px;"><div style="font-size:12px;font-weight:900;color:#e8a020;margin-bottom:6px;">${t}</div><div style="font-size:12px;color:#ccc;line-height:1.6;">${body}</div></div>`;
    const li = a => a.map(t => `<div style="display:flex;gap:6px;"><span style="color:#e8a020;">▸</span><span>${t}</span></div>`).join('');
    return `<div class="tl-cols">` + card('VFR cruising altitude', `More than 3,000 ft above the ground, by magnetic course: 0–179° → odd thousands + 500; 180–359° → even thousands + 500 (up to 17,500).`
            + `<label style="display:block;margin-top:8px;font-size:12px;color:var(--sub-text);">Magnetic course<input id="asCourse" type="number" inputmode="numeric" min="0" max="360" value="90" oninput="asCruiseCalc()" style="width:100%;background:#1a1a1a;border:1px solid #444;border-radius:8px;padding:9px 12px;color:#fff;font-size:14px;font-weight:600;margin-top:4px;"></label><div id="asCruiseOut" style="margin-top:8px;"></div>`)
        + card('Speed limits', li(['250 kt below 10,000 ft MSL', '200 kt at or below 2,500 ft AGL within 4 NM of the primary airport of Class C or D', '200 kt under a Class B shelf or in a VFR corridor through Class B', 'If the aircraft\'s minimum safe speed is higher, that speed may be used']))
        + card('Transponder (Mode C) and ADS-B Out', li(['Both: Class A, B and C', 'Both: within 30 NM of a Class B primary airport (Mode C veil), surface to 10,000 ft MSL', 'Both: above the ceiling of Class B or C, within its lateral limits, up to 10,000 ft MSL', 'Transponder: all airspace at and above 10,000 ft MSL over the 48 states, except at or below 2,500 ft AGL', 'ADS-B Out: Class E at and above 10,000 ft MSL, except at or below 2,500 ft AGL', 'ADS-B Out: Class E at and above 3,000 ft MSL over the Gulf of America, out to 12 NM from the coast']))
        + card('Minimum safe altitudes', li(['Anywhere: high enough to land without undue hazard if the engine fails', 'Over congested areas: 1,000 ft above the highest obstacle within 2,000 ft horizontally', 'Elsewhere: 500 ft above the surface', 'Over open water or sparsely populated areas: no closer than 500 ft to any person, vessel, vehicle or structure']))
        + card('Airport surface areas (VFR)', li(['No VFR beneath a ceiling lower than 1,000 ft inside controlled airspace designated to the surface', 'To take off, land or enter the traffic pattern there: ground visibility at least 3 SM (flight visibility if ground visibility is not reported)', 'Below these, special VFR is the only VFR option']))
        + card('Special VFR', li(['Only inside the surface area of Class B, C, D or E, below 10,000 ft MSL', 'Needs an ATC clearance; 1 SM flight visibility and clear of clouds', 'To take off or land: 1 SM ground visibility (flight visibility if ground visibility is not reported)', 'At night: instrument rating and an IFR-equipped aircraft', 'Not available at some busy Class B airports']))
        + card('Altimeter and oxygen', li(['Below 18,000 ft MSL: set a current local altimeter setting (a station within 100 NM)', 'At and above 18,000 ft MSL: 29.92 inHg', 'Oxygen (cabin pressure altitude): crew above 12,500 ft MSL up to 14,000 ft for more than 30 minutes; crew at all times above 14,000 ft; every occupant must be provided with it above 15,000 ft'])) + `</div>`;
}
function asCruiseCalc() {
    const out = document.getElementById('asCruiseOut'), v = parseFloat(document.getElementById('asCourse')?.value);
    if (!out) return;
    if (!isFinite(v) || v < 0 || v > 360) { out.innerHTML = '<span style="color:var(--sub-text);">Enter 0–360.</span>'; return; }
    const r = asCruise(v);
    out.innerHTML = `<div style="font-size:13px;font-weight:800;color:#fff;margin-bottom:6px;">${holdDeg(v)} → ${r.odd ? 'odd' : 'even'} thousands + 500</div><div style="display:flex;gap:6px;flex-wrap:wrap;">`
        + r.alts.map(a => `<span style="background:#1c1c1e;border:1px solid #333;border-radius:6px;padding:4px 8px;font-size:12px;font-weight:700;color:#e8a020;font-family:'SF Mono',monospace;">${a}</span>`).join('') + `</div>`;
}

// ── Quiz ──
const AS_QUIZ = [
    ['What do you need before entering Class B?', ['An ATC clearance (“cleared into the Class Bravo”)', 'Two-way radio contact only', 'A filed flight plan', 'Nothing for VFR'], 'Class B is the one class that needs an explicit clearance.'],
    ['Approaching Class C you hear “Aircraft calling Approach, standby.” May you enter?', ['No — ATC did not use your call sign', 'Yes — contact is established', 'Yes, if your transponder is on', 'Only below 1,200 ft AGL'], 'Two-way communication means ATC answers with your call sign.'],
    ['ATC answers “N123AB, standby.” May you enter Class C?', ['Yes — ATC used your call sign', 'No — you need a clearance', 'No — wait for a squawk code', 'Only with a flight plan'], 'Your call sign was used, so communication is established.'],
    ['Maximum speed at or below 2,500 ft AGL within 4 NM of a Class D primary airport?', ['200 kt', '250 kt', '156 kt', '230 kt'], 'The 200 kt limit applies near Class C and D primary airports.'],
    ['Speed limit below 10,000 ft MSL?', ['250 kt', '200 kt', '230 kt', 'No limit'], '250 kt below 10,000 ft MSL.'],
    ['Where does Class A begin?', ['18,000 ft MSL', '14,500 ft MSL', '10,000 ft MSL', 'FL600'], 'Class A runs from 18,000 ft MSL up to and including FL600.'],
    ['On a sectional, a dashed blue line marks…', ['Class D', 'Class C', 'Class E surface area', 'Class B'], 'Dashed blue = Class D; dashed magenta = Class E surface area.'],
    ['A magenta vignette (faded magenta edge) means Class E starts at…', ['700 ft AGL', '1,200 ft AGL', 'The surface', '14,500 ft MSL'], 'Magenta vignette = 700 ft AGL floor.'],
    ['A Class B label reads 100/40. It means…', ['Ceiling 10,000 ft, floor 4,000 ft MSL', 'Ceiling 4,000 ft, floor 100 ft', '10 NM radius, 4,000 ft ceiling', 'Floor 10,000 ft MSL'], 'Hundreds of feet MSL: ceiling over floor.'],
    ['A MOA is active. As a VFR pilot you…', ['May enter, with extreme caution', 'Need a clearance', 'Must stay out', 'Need a discrete squawk'], 'MOAs do not need permission, but check status and keep a lookout.'],
    ['A restricted area is active (“hot”). You…', ['Need permission from the controlling agency', 'May enter with caution', 'May enter above 1,200 ft AGL', 'Only need to monitor its frequency'], 'Active restricted areas need permission.'],
    ['Radius of the Mode C veil around a Class B primary airport?', ['30 NM', '20 NM', '10 NM', '5 NM'], '30 NM, surface to 10,000 ft MSL.'],
    ['The Class C shelf (5–10 NM) starts at…', ['1,200 ft AGL', '700 ft AGL', 'The surface', '2,500 ft AGL'], 'Core from the surface, shelf from 1,200 ft AGL.'],
    ['VFR cruising altitude for magnetic course 090°, more than 3,000 ft AGL?', ['Odd thousands + 500 (e.g. 5,500)', 'Even thousands + 500 (e.g. 6,500)', 'Any altitude', 'Odd thousands (e.g. 5,000)'], '0–179° magnetic: odd thousands + 500.'],
    ['Special VFR at night requires…', ['An instrument rating and an IFR-equipped aircraft', 'Only an ATC clearance', '3 SM visibility', 'A night endorsement'], 'Night SVFR needs the rating and the equipment.'],
    ['Altimeter setting at and above 18,000 ft MSL?', ['29.92 inHg', 'The nearest station\'s setting', 'Field elevation', 'QFE'], 'Standard pressure in Class A.'],
    ['Which of these needs ADS-B Out?', ['Class C, and above it up to 10,000 ft MSL', 'Class D', 'Class G below 1,200 ft AGL', 'Class E below 10,000 ft MSL'], 'A, B, C, the Mode C veil, above B/C, and Class E at or above 10,000 ft MSL (not at or below 2,500 ft AGL).'],
    ['Where do you find TFRs?', ['In NOTAMs — check before every flight', 'Printed on the sectional', 'Only in the Chart Supplement', 'On the ATIS'], 'TFRs are temporary, so they are published by NOTAM.'],
    ['When a Class D tower closes, the airspace usually becomes…', ['Class E or G', 'Class C', 'Class B', 'Restricted'], 'The Chart Supplement lists what it becomes.']
];
const AS_CASES = [['B', null], ['C', null], ['D', null], ['E', 'low'], ['E', 'high'], ['G', 'surface'], ['G', 'mid'], ['G', 'high']];

function asNewQuiz(render = true) {
    let q;
    if (Math.random() < 0.4) {
        const [cls, band] = AS_CASES[_rand(0, AS_CASES.length - 1)], night = Math.random() < 0.5, m = asMins(cls, band, night);
        const bandLbl = band ? ' · ' + asBands(cls).find(b => b[0] === band)[1] : '';
        const pool = ['1 SM · clear of clouds', '3 SM · clear of clouds', asMinsText(asMins('C')), asMinsText(asMins('E', 'high')), asMinsText(asMins('G', 'mid', false))];
        const correct = asMinsText(m), opts = [correct, ...pool.filter(p => p !== correct).sort(() => Math.random() - 0.5).slice(0, 3)];
        q = { text: `VFR minimums: Class ${cls}${bandLbl}, ${night ? 'night' : 'day'}?`, opts: opts.sort(() => Math.random() - 0.5), correct, why: asWhy(m) + (m.pattern ? ' Exception: 1 SM, clear of clouds in the pattern within ½ SM of the runway.' : '') };
    } else {
        const [text, opts, why] = AS_QUIZ[_rand(0, AS_QUIZ.length - 1)];
        q = { text, opts: opts.slice().sort(() => Math.random() - 0.5), correct: opts[0], why };
    }
    _as.quiz = q; _as.answered = null;
    if (render) renderAs();
}
function asAnswer(i) {
    const q = _as.quiz;
    if (!q || _as.answered) return;
    const right = q.opts[i] === q.correct;
    _as.answered = { i, right }; _as.total++;
    if (right) { _as.score++; _as.streak++; } else _as.streak = 0;
    let best = 0; try { best = Number(localStorage.getItem(AS_BEST_KEY)) || 0; } catch (e) { /* private mode */ }
    if (_as.streak > best) { try { localStorage.setItem(AS_BEST_KEY, String(_as.streak)); } catch (e) { /* private mode */ } }
    renderAs();
}
function asQuizHtml() {
    if (!_as.quiz) asNewQuiz(false);
    const q = _as.quiz, a = _as.answered;
    let best = 0; try { best = Number(localStorage.getItem(AS_BEST_KEY)) || 0; } catch (e) { /* private mode */ }
    const btn = (o, i) => {
        let bg = '#1a1a1a', bd = '#444', col = '#fff';
        if (a) { if (o === q.correct) { bg = 'rgba(52,199,89,0.18)'; bd = '#34c759'; } else if (a.i === i) { bg = 'rgba(255,69,58,0.18)'; bd = '#ff453a'; } else col = 'var(--sub-text)'; }
        return `<button type="button" class="as-ans" onclick="asAnswer(${i})" ${a ? 'disabled' : ''} style="text-align:left;padding:11px 12px;border-radius:10px;border:2px solid ${bd};background:${bg};color:${col};font-size:12px;font-weight:700;line-height:1.4;cursor:${a ? 'default' : 'pointer'};">${o}</button>`;
    };
    return `<div class="tl-narrow"><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub-text);margin-bottom:8px;"><span id="asScore">Score ${_as.score}/${_as.total}</span><span>Streak ${_as.streak} · Best ${best}</span></div>`
        + `<div id="asQuestion" class="as-in" style="background:#111;border:1px solid #333;border-radius:10px;padding:12px 14px;margin-bottom:10px;font-size:13px;color:#fff;font-weight:700;line-height:1.5;">${q.text}</div>`
        + `<div style="display:grid;gap:8px;">${q.opts.map(btn).join('')}</div>`
        + (a ? `<div id="asFeedback" class="as-in" style="margin-top:10px;border:2px solid ${a.right ? '#34c759' : '#ff453a'};border-radius:10px;padding:10px 12px;background:#0a0a0a;font-size:12px;color:#ccc;line-height:1.55;"><div style="font-weight:900;color:${a.right ? '#34c759' : '#ff453a'};margin-bottom:4px;">${a.right ? '✓ Correct' : '✗ Not quite'}</div>${q.why}</div>`
            + `<button type="button" id="asNext" onclick="asNewQuiz()" style="width:100%;margin-top:10px;background:#e8a020;color:#000;border:none;padding:12px;border-radius:10px;font-size:13px;font-weight:800;cursor:pointer;">Next question →</button>` : '') + `</div>`;
}

// ── Tab plumbing ──
function initAirspace() { initAirspaceMins(); setAsTab(_as.tab); }
function setAsTab(t) {
    _as.tab = t;
    ['classes', 'wx', 'special', 'rules', 'quiz', 'ref'].forEach(id => {
        const b = document.getElementById('asm-' + id);
        if (b) { b.style.background = id === t ? '#e8a020' : 'transparent'; b.style.color = id === t ? '#000' : 'var(--sub-text)'; }
    });
    const live = document.getElementById('asLive'), ref = document.getElementById('asTab-ref');
    if (live) live.style.display = t === 'ref' ? 'none' : 'block';
    if (ref) ref.style.display = t === 'ref' ? 'block' : 'none';
    renderAs();
}
function asPick(c) { _as.cls = _as.cls === c ? null : c; renderAs(); }
function asGoWx(c) { if (c !== 'A') _as.wxCls = c; setAsTab('wx'); }
function asSetWxCls(c) { _as.wxCls = c; renderAs(); }
function asSetBand(b) { _as.band = b; renderAs(); }
function asSetNight(v) { _as.night = v === 'night'; renderAs(); }
function asSetCheck(v) { _as.checkOn = v === 'check'; renderAs(); }
function asSlide() {
    _as.vis = parseFloat(document.getElementById('asVis').value); _as.below = parseFloat(document.getElementById('asBelow').value); _as.horiz = parseFloat(document.getElementById('asHoriz').value);
    const m = asMins(_as.wxCls, _as.band, _as.night), r = asCheck(m, _as.vis, _as.below, _as.horiz);
    document.getElementById('asWxPic').innerHTML = asWxSvg(m, _as.night, { below: _as.below, horiz: _as.horiz });
    [['asVis', _as.vis, 'SM'], ['asBelow', _as.below, 'ft'], ['asHoriz', _as.horiz, 'ft']].forEach(([id, v, u]) => { const e = document.getElementById(id + 'Val'); if (e) e.textContent = v.toLocaleString('en-US') + ' ' + u; });
    const bar = document.getElementById('asWxPic').nextElementSibling;
    if (bar) bar.outerHTML = asVisBar(m, _as.vis);
    const out = document.getElementById('asCheckOut');
    if (out) {
        out.style.borderColor = r.ok ? '#34c759' : '#ff453a';
        out.innerHTML = `<div style="font-size:16px;font-weight:900;color:${r.ok ? '#34c759' : '#ff453a'};margin-bottom:4px;">${r.ok ? '✓ Legal VFR' : '✗ Below VFR minimums'}</div><div>${r.visOk ? '✓' : '✗'} ${r.visWhy}</div><div>${r.cloudOk ? '✓' : '✗'} ${r.why}</div>`;
    }
}
function renderAs() {
    const el = document.getElementById('asLive');
    if (!el || _as.tab === 'ref') return;
    const foot = `<div style="font-size:12px;color:var(--sub-text);line-height:1.6;margin-top:14px;">US (FAA) rules summarised for study. Always check the current FAR/AIM, charts and NOTAMs — and your instructor.</div>`;
    if (_as.tab === 'classes') {
        el.innerHTML = `<div style="font-size:12px;color:var(--sub-text);line-height:1.5;margin-bottom:8px;">Tap an airspace class on the cross-section, or pick one below.</div>`
            + `<div class="tl-split"><div class="tl-fig"><div id="asSection">${asSectionSvg(_as.cls)}</div>`
            + _asChips(['A', 'B', 'C', 'D', 'E', 'G'].map(c => [c, 'CLASS ' + c, AS_COLORS[c]]), _as.cls, 'asPick') + `</div>`
            + (_as.cls ? asDetailHtml(_as.cls) : `<div class="as-in" style="background:#111;border:1px solid #2a2a2a;border-radius:10px;padding:12px 14px;font-size:12px;color:#ccc;line-height:1.6;"><b style="color:#fff;">Controlled</b> airspace (A, B, C, D, E): ATC provides IFR separation and some classes need contact or a clearance.<br><b style="color:#fff;">Uncontrolled</b> (G): no ATC separation.<br>Rule of thumb: the closer to a busy airport, the higher the letter's requirements — A and B the most, G the least.</div>`)
            + `</div>` + foot;
    } else if (_as.tab === 'wx') el.innerHTML = asWxHtml() + foot;
    else if (_as.tab === 'special') el.innerHTML = asSpecialHtml() + foot;
    else if (_as.tab === 'rules') { el.innerHTML = asRulesHtml() + foot; asCruiseCalc(); }
    else if (_as.tab === 'quiz') el.innerHTML = asQuizHtml() + foot;
}


// ========================= DA40 (3D labs 5.59.0, systems list 5.62.0, flight and numbers 5.70.0) =========================
// Self-contained three.js pages in public/da40/. They run in a sandboxed frame (scripts only,
// no same-origin), so they cannot read the app's storage. Opening the tool shows a grid of systems
// with no frame; a page loads only when its card is tapped and is unloaded when the grid or the tool is left.
// The pages come from the DA40 classroom project; README ("DA40 labs") says how to bring a new version over.
// HOW TO ADD A SYSTEM: put the file in public/da40/ and add ONE entry to DA40_PAGES (group: one of DA40_GROUPS).
const DA40_GROUPS = ['Airframe', 'Powerplant', 'Electrical & avionics', 'In flight'];   // in this order; a group with no entries is hidden
// lab: the name of this lab in numbers.js, only where it differs from key. tall: the least height it needs upright on a phone, where 620 px is not enough.
// cabin shares cooling.html (one page with a switch inside; ?cabin opens it on the cabin lesson; the service worker caches by path, so one copy).
const DA40_PAGES = [
    { key: 'aircraft', group: 'Airframe', icon: '✈️', short: 'Aircraft', name: 'DA40-180 explorer', file: '/da40/aircraft.html', size: '9.1 MB',
      desc: 'Exterior with lights and antennas, cutaway, cockpit, engine bay and gear. Move the controls, the doors and the canopy by hand.' },
    { key: 'flight-controls', group: 'Airframe', icon: '🕹️', short: 'Flight controls', name: 'Flight controls', file: '/da40/flight-controls.html', size: '3.8 MB', lab: 'controls',
      desc: 'Stick and pedals through rods and cables to the surfaces; trim, and how the flap motor knows where to stop.' },
    { key: 'landing-gear', group: 'Airframe', icon: '🛬', short: 'Landing gear', name: 'Landing gear', file: '/da40/landing-gear.html', size: '0.7 MB', lab: 'landing',
      desc: 'Main legs that flex, nose fork, spring pack, wheels and brakes; touchdown and taxi.' },
    { key: 'brakes', group: 'Airframe', icon: '🛑', short: 'Brakes', name: 'Wheel brakes', file: '/da40/brakes.html', size: '2.0 MB',
      desc: 'Toe pedals, master cylinders, calipers, taxi braking and the parking brake.' },
    { key: 'cabin', group: 'Airframe', icon: '🌬️', short: 'Cabin heat', name: 'Cabin heat, ventilation & CO', file: '/da40/cooling.html?cabin', size: '11.0 MB',
      desc: 'Air ducts and vents through the whole cabin in 3D, heat from the exhaust and carbon monoxide.' },
    { key: 'engine', group: 'Powerplant', icon: '⚙️', short: 'Engine', name: 'Lycoming IO-360-M1A', file: '/da40/engine.html', size: '4.2 MB',
      desc: 'Four-stroke cycle, firing order, valve train and parts.' },
    { key: 'compartment', group: 'Powerplant', icon: '🔧', short: 'Engine bay', name: 'Engine compartment', file: '/da40/compartment.html', size: '4.3 MB',
      desc: 'Take the cowling off and trace each system at its real place; running, windmilling and ten faults.' },
    { key: 'starting', group: 'Powerplant', icon: '🔑', short: 'Starting', name: 'Engine starting', file: '/da40/starting.html', size: '4.8 MB',
      desc: 'Cold, warm and flooded starts, the SlickSTART booster; no-spark and no-power faults.' },
    { key: 'induction', group: 'Powerplant', icon: '💨', short: 'Induction', name: 'Induction', file: '/da40/induction.html', size: '4.7 MB',
      desc: 'Air filter, alternate air, throttle and the path into the cylinder.' },
    { key: 'fuel', group: 'Powerplant', icon: '⛽', short: 'Fuel', name: 'Fuel & injection (RSA)', file: '/da40/fuel.html', size: '7.9 MB',
      desc: 'Tanks, vents, selector, drains, pumps, servo, flow divider and nozzles; throttle and mixture.' },
    { key: 'ignition', group: 'Powerplant', icon: '⚡', short: 'Ignition', name: 'Dual ignition', file: '/da40/ignition.html', size: '3.7 MB',
      desc: 'Magnetos, P-leads, spark and the mag check; BOTH, L and R compared.' },
    { key: 'oil', group: 'Powerplant', icon: '🛢️', short: 'Oil', name: 'Oil system', file: '/da40/oil.html', size: '3.8 MB',
      desc: 'Sump, pump, bypass, cooler and return, from cold to hot oil; is a low oil pressure real?' },
    { key: 'cooling', group: 'Powerplant', icon: '🌡️', short: 'Cooling', name: 'Engine cooling & exhaust', file: '/da40/cooling.html', size: '11.0 MB',
      desc: 'Inlets, baffles and cooling airflow, cylinder heads and the exhaust.' },
    { key: 'engine-lab', group: 'Powerplant', icon: '🔬', short: 'Engine lab', name: 'Engine lab', file: '/da40/engine-lab.html', size: '4.8 MB', lab: 'drive', tall: 740,
      desc: 'Starter and pinion, valve train, combustion, detonation and preignition.' },
    { key: 'propeller', group: 'Powerplant', icon: '🌀', short: 'Propeller', name: 'Propeller & governor (MTV-12-B)', file: '/da40/propeller.html', size: '0.7 MB',
      desc: 'Hub, blade root, governor and oil pump: under-, on- and overspeed; airflow and trends.' },
    { key: 'electrical', group: 'Electrical & avionics', icon: '🔋', short: 'Electrical', name: 'Electrical', file: '/da40/electrical.html', size: '2.7 MB', tall: 840,
      desc: 'Battery, alternator, voltage regulator, buses, breakers, G1000 power, failures and the standby battery.' },
    { key: 'g1000-sim', group: 'Electrical & avionics', icon: '🖥️', short: 'G1000 scenarios', name: 'G1000 scenario trainer', file: '/da40/g1000-sim.html', size: '4.9 MB', lab: 'g1000',
      desc: 'Scenario practice, not a full G1000: 21 failures and what the pilot does, standby instruments, flight presets and a blind challenge.' },
    { key: 'g1000-paths', group: 'Electrical & avionics', icon: '🔀', short: 'G1000 paths', name: 'G1000 signal paths', file: '/da40/g1000-paths.html', size: '0.2 MB', lab: 'architecture',
      desc: 'Which unit feeds which display; failures with cause and effect, and the exercise "What failed?".' },
    { key: 'pitot-static', group: 'Electrical & avionics', icon: '📟', short: 'Pitot-static', name: 'Pitot-static lab', file: '/da40/pitot-static.html', size: '1.2 MB', lab: 'pitot',
      desc: 'Probe, lines, water traps and instruments; blockages, pitot heat and alternate static.' },
    { key: 'aerodynamics', group: 'In flight', icon: '🪽', short: 'Aerodynamics', name: 'Aerodynamics', file: '/da40/aerodynamics.html', size: '2.8 MB', lab: 'aero',
      desc: 'Ten lessons: airflow, left turn, stall and spin, ground effect, adverse yaw, slips, side stability, stability, load factor, power and drag.' },
    { key: 'navigation', group: 'In flight', icon: '🧭', short: 'Navigation', name: 'Instrument & navigation', file: '/da40/navigation.html', size: '0.3 MB', lab: 'nav',
      desc: 'G1000 PFD with the real VORs near Mather: VOR, HSI, ILS, WAAS GPS, holds, arcs and wind.' }
];
let _da40Page = 'aircraft';   // last system opened (this session only); opening the tool always shows the grid first
let _da40TabOn = 'systems';   // systems | flight | numbers: the page on screen, or the one the open lab returns to
let _da40Leg = null;          // the open flight step; null when a lab was opened by itself
let _da40View = '', _da40Hold = '';   // the view on screen (for the full screen link), the view a flight step still waits for
let _da40Part = 'all', _da40Term = '', _da40Quiz = false, _da40From = 0;
const _da40Folds = new Set();   // open sections of the numbers page
const _da40Esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const _da40El = id => document.getElementById(id);
const _da40Show = (id, on) => { const e = _da40El(id); if (e) e.style.display = on ? '' : 'none'; };
const _da40WideScreen = () => window.matchMedia('(min-width: 1000px) and (orientation: landscape)').matches;   // step and numbers stand beside the lab, as in the layout rules of styles.css

// ── The flight and the numbers: da40/numbers.js, unchanged from the classroom ──
// It sets window.sheets { lab: { limits, checks, fails } } and window.trip { doc, phases }. Loaded as a module, so its many top-level names stay
// out of the app. Its own comments explain every field.
let _da40Data = null, _da40Wait = null, _da40Tries = 0;
function _da40Load() {
    if (_da40Data) return Promise.resolve(_da40Data);
    if (_da40Wait) return _da40Wait;
    _da40Wait = import('/da40/numbers.js' + (_da40Tries++ ? '?again=' + _da40Tries : '')).then(() => {   // a browser may remember a failed address
        const sheets = window.sheets || {}, trip = window.trip || { doc: '', phases: [] };
        delete window.sheets; delete window.trip;
        // a step that names a lab the app does not have is left out
        const legs = trip.phases.flatMap(p => p.steps.map(([title, why, at, task, where], i) => ({ p, n: i + 1, key: p.id + '/' + (i + 1), title, why, page: DA40_PAGES.find(x => (x.lab || x.key) === at.split('/')[0]), view: at.split('/')[1] || '', task, where }))).filter(l => l.page);
        return (_da40Data = { sheets, doc: trip.doc, phases: trip.phases.filter(p => legs.some(l => l.p === p)), legs });
    }).catch(e => { console.warn('[da40] numbers.js', e && e.message); return null; }).finally(() => { _da40Wait = null; });
    return _da40Wait;
}
const _da40Sheets = p => { const s = p && _da40Data && _da40Data.sheets[p.lab || p.key]; return s && DA40_KINDS.some(([k]) => (s[k] || []).length) ? s : null; };
const _da40Src = (doc, where) => `<p class="d4-src">${_da40Esc(doc)} [UNVERIFIED — check ${_da40Esc(where)}]</p>`;

// Steps seen, kept on this device only
const DA40_LOG_KEY = 'efb_da40_flight';
const _da40Log = { seen: new Set(), last: '', brief: null };
function _da40ReadLog() {
    let v = {}; try { v = JSON.parse(localStorage.getItem(DA40_LOG_KEY)) || {}; } catch (e) { v = {}; }
    const known = k => !_da40Data || _da40Data.legs.some(l => l.key === k);
    _da40Log.seen = new Set((Array.isArray(v.seen) ? v.seen : []).filter(known));
    _da40Log.last = typeof v.last === 'string' && known(v.last) ? v.last : '';
    _da40Log.brief = typeof v.brief === 'boolean' ? v.brief : null;
}
function _da40SaveLog() { try { localStorage.setItem(DA40_LOG_KEY, JSON.stringify({ last: _da40Log.last, seen: [..._da40Log.seen], brief: _da40Log.brief })); } catch (e) { /* private mode */ } }

// ── Pages: systems, flight, numbers ──
function _da40Groups() {
    const known = DA40_GROUPS.slice();
    DA40_PAGES.forEach(p => { if (!known.includes(p.group)) known.push(p.group); });   // an unknown group still shows, last
    return known.map(g => ({ group: g, items: DA40_PAGES.filter(p => p.group === g) })).filter(g => g.items.length);
}
function _da40RenderGrid() {
    const grid = _da40El('da40Grid');
    if (!grid) return;
    grid.innerHTML = _da40Groups().map(g => `<div class="menu-head" data-da40-group="${_da40Esc(g.group)}">${_da40Esc(g.group)}</div><div class="learn-grid">`
        + g.items.map(p => `<div class="learn-card" role="button" tabindex="0" data-da40="${_da40Esc(p.key)}" title="${_da40Esc(p.name + ' · ' + p.size + ' · ' + p.desc)}" onclick="setDa40Page('${_da40Esc(p.key)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();setDa40Page('${_da40Esc(p.key)}')}"><span class="lc-ic">${p.icon}</span><span class="lc-tx"><span class="lc-t">${_da40Esc(p.short)}</span><span class="lc-s">${_da40Esc(p.size + ' · ' + p.desc)}</span></span></div>`).join('')
        + '</div>').join('');
}
function initDa40() { _da40Quiz = false; _da40Part = 'all'; _da40Term = ''; _da40Folds.clear(); da40Tab('systems'); _da40Load().then(_da40ReadLog); }   // always the grid first
function da40InViewer() { const v = _da40El('da40Viewer'); return !!v && v.style.display !== 'none'; }
function da40Tab(tab) {
    da40Unload();
    _da40Leg = null;
    _da40TabOn = tab === 'flight' || tab === 'numbers' ? tab : 'systems';
    document.querySelectorAll('#da40Tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.da40Tab === _da40TabOn)));
    _da40Show('da40Tabs', true); _da40Show('da40Viewer', false); _da40Show('da40Note', _da40TabOn === 'systems');
    _da40Show('da40Grid', _da40TabOn === 'systems'); _da40Show('da40Flight', _da40TabOn === 'flight'); _da40Show('da40Numbers', _da40TabOn === 'numbers');
    _da40RenderTab();
    const sc = _da40Scroller(); if (sc) sc.scrollTop = 0;
}
function _da40RenderTab() {
    if (_da40TabOn === 'systems') { _da40RenderGrid(); return; }
    const el = _da40El(_da40TabOn === 'flight' ? 'da40Flight' : 'da40Numbers'), tab = _da40TabOn;
    if (!el) return;
    if (_da40Data) { if (tab === 'flight') _da40RenderFlight(); else _da40RenderNumbers(); return; }
    el.innerHTML = '<div class="d4-lead">Loading…</div>';
    _da40Load().then(d => {
        if (_da40TabOn !== tab || da40InViewer()) return;
        if (d) { _da40ReadLog(); _da40RenderTab(); }
        else el.innerHTML = '<div class="d4-lead">This page could not be loaded. Check the connection.</div><button type="button" class="d4-btn" onclick="_da40RenderTab()">Try again</button>';
    });
}
// Back from an open lab: the page it was opened from, where it was left
function da40ShowGrid() {
    const at = _da40From, leg = _da40Leg;
    da40Tab(_da40TabOn);
    const sc = _da40Scroller();
    if (leg) { const s = document.querySelector(`#da40Flight [data-step="${leg.key}"]`); if (s) s.scrollIntoView({ block: 'center' }); }
    else if (sc) sc.scrollTop = at;
}

// ── One flight, step by step ──
const _da40StepName = l => l.p.name + ', step ' + l.n;
function _da40RenderFlight() {
    const el = _da40El('da40Flight'), { legs, phases, doc } = _da40Data, seen = _da40Log.seen, n = seen.size, all = legs.length;
    const last = legs.find(l => l.key === _da40Log.last), go = last && n < all ? last : legs[0];
    const x = i => (i + 0.5) / phases.length * 100, y = p => 90 - p.level * 76, here = last ? phases.indexOf(last.p) : -1;
    const line = phases.map((p, i) => i ? 'C' + [(x(i - 1) + x(i)) / 2, y(phases[i - 1]), (x(i - 1) + x(i)) / 2, y(p), x(i), y(p)].join(' ') : 'M0 ' + y(p) + 'H' + x(0)).join('') + 'H100';
    const own = p => legs.filter(l => l.p === p), done = p => own(p).every(l => seen.has(l.key));
    el.innerHTML = `<div class="d4-lead">From the walk-around to the shutdown. Every step opens the lab view that shows what happens inside the aircraft. This is a selection for study: in the aircraft, use the checklists of your school.</div>`
        + `<div class="d4-go"><button type="button" id="da40Fly" class="d4-btn is-main" onclick="da40Fly('${go.key}')">${n >= all ? 'Fly again' : go === legs[0] ? 'Start the flight' : 'Continue: ' + _da40Esc(_da40StepName(go))} ›</button><span>${n ? n + ' of ' + all + ' steps seen' : all + ' steps in ' + phases.length + ' phases'}</span></div>`
        + `<div class="d4-profile"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="d4-ground" d="M0 90H100"/><path d="${line}"/>${here >= 0 ? `<path class="d4-flown" style="clip-path:inset(-9px ${100 - x(here)}% -9px 0)" d="${line}"/>` : ''}</svg>`
        + phases.map((p, i) => `<button type="button" class="${done(p) ? 'is-done' : ''}${i === here ? ' is-here' : ''}" style="--x:${x(i)}%;--y:${y(p) / 100}" onclick="da40Phase('${p.id}')" aria-label="${_da40Esc(p.name)}"><i>${done(p) ? '✓' : i + 1}</i><span>${_da40Esc(p.name)}</span></button>`).join('') + '</div>'
        + phases.map((p, i) => { const steps = own(p), k = steps.filter(l => seen.has(l.key)).length;
            return `<details class="d4-fold" id="da40Phase-${p.id}"${p === go.p ? ' open' : ''}><summary><i class="${k === steps.length ? 'is-done' : ''}">${k === steps.length ? '✓' : i + 1}</i><b>${_da40Esc(p.name)}</b><small>${k ? k + ' of ' : ''}${steps.length} steps</small></summary><ol class="d4-steps">`
                + steps.map(l => `<li><button type="button" data-step="${l.key}" class="${seen.has(l.key) ? 'is-done' : ''}" onclick="da40Step('${l.key}')"><i>${seen.has(l.key) ? '✓' : l.n}</i><span><b>${_da40Esc(l.title)}</b><span>${_da40Esc(l.why)}</span><small>${l.page.icon} ${_da40Esc(l.page.short)} ›</small></span></button></li>`).join('')
                + `</ol>${_da40Src(doc, p.pages)}</details>`; }).join('')
        + (n && n < all ? '<button type="button" id="da40Over" class="d4-link" onclick="da40FlightReset()">Start over</button>' : '');
}
function da40Fly(key) { if (_da40Log.seen.size >= _da40Data.legs.length) _da40Log.seen = new Set(); da40Step(key); }   // a second flight starts without check marks
function da40Phase(id) {
    const d = _da40El('da40Phase-' + id), hd = _da40El('tools-extension-header'), sc = _da40Scroller();
    if (!d) return;
    d.open = true;
    if (sc) sc.scrollTop += d.getBoundingClientRect().top - ((hd ? hd.offsetHeight : 0) + 8);
}
function da40FlightReset() {
    const old = { seen: _da40Log.seen, last: _da40Log.last };
    _da40Log.seen = new Set(); _da40Log.last = ''; _da40SaveLog(); _da40RenderFlight();
    const sc = _da40Scroller(); if (sc) sc.scrollTop = 0;
    if (typeof showToast === 'function') showToast('Flight set back to the first step', 6000, { label: 'Undo', run: () => { Object.assign(_da40Log, old); _da40SaveLog(); if (_da40TabOn === 'flight' && !da40InViewer()) _da40RenderFlight(); } });
}
function da40Step(key) {
    const l = _da40Data && _da40Data.legs.find(x => x.key === key);
    if (!l) return;
    if (!da40InViewer()) _da40TabOn = 'flight';
    _da40Leg = l; _da40Log.last = key; _da40Log.seen.add(key); _da40SaveLog();
    _da40Open(l.page, l.view);
}
// The step beside the lab (above it on an upright screen): the steps of the phase with the open one in full
function _da40RenderStep() {
    const el = _da40El('da40Step'), stage = _da40El('da40Stage'), said = _da40El('da40Said'), l = _da40Leg;
    if (!el || !stage) return;
    const kept = el.contains(document.activeElement) && document.activeElement.id;   // the keyboard stays on Next
    stage.classList.toggle('is-flying', !!l);
    _da40Show('da40Step', !!l);
    if (!l) { el.innerHTML = ''; if (said) said.textContent = ''; return; }
    const legs = _da40Data.legs, i = legs.indexOf(l), own = legs.filter(x => x.p === l.p), back = legs[i - 1], on = legs[i + 1];
    const next = !on ? 'Finish' : on.p === l.p ? 'Next step' : 'Next: ' + on.p.name, brief = _da40Log.brief === null ? window.innerHeight < 740 : _da40Log.brief;
    el.classList.toggle('is-brief', brief);
    el.innerHTML = `<div class="d4-where"><b>${_da40Esc(l.p.name)}</b><span>${l.n} of ${own.length}</span><button type="button" id="da40Why" class="d4-link" aria-expanded="${!brief}" onclick="da40Why()">Why?</button></div>`
        + '<ol>' + own.map(x => `<li${x === l ? ' class="is-now"' : ''}><button type="button"${x === l ? ' aria-current="step"' : ''} onclick="da40Step('${x.key}')"><i class="${x !== l && _da40Log.seen.has(x.key) ? 'is-done' : ''}">${x !== l && _da40Log.seen.has(x.key) ? '✓' : x.n}</i><b>${_da40Esc(x.title)}</b></button>`
            + (x === l ? `<div class="d4-text"><p class="d4-why">${_da40Esc(l.why)}</p><p class="d4-try"><b>Try it</b> ${_da40Esc(l.task)}</p>${_da40Src(...(Array.isArray(l.where) ? l.where : [_da40Data.doc, l.where]))}</div>` : '') + '</li>').join('') + '</ol>'
        + `<div class="d4-move">${back ? `<button type="button" id="da40Prev" class="d4-btn" onclick="da40Step('${back.key}')" aria-label="Previous step">‹<span class="d4-long"> Back</span></button>` : ''}<button type="button" id="da40Next" class="d4-btn is-main" onclick="${on ? `da40Step('${on.key}')` : "da40Tab('flight')"}" aria-label="${_da40Esc(next)}"><span class="d4-long">${_da40Esc(next)}</span><span class="d4-short">${on ? 'Next' : 'Finish'}</span> ›</button></div>`;
    const list = el.querySelector('ol'), now = el.querySelector('.is-now');
    list.scrollTop = (now.previousElementSibling || now).offsetTop - list.offsetTop;   // the step before stays in sight
    if (said) said.textContent = `${l.p.name}, step ${l.n} of ${own.length}: ${l.title}`;
    if (kept !== false) (_da40El(kept) || _da40El('da40Next')).focus({ preventScroll: true });
}
function da40Why() {
    const el = _da40El('da40Step'), brief = !el.classList.contains('is-brief');
    _da40Log.brief = brief; _da40SaveLog();
    el.classList.toggle('is-brief', brief); _da40El('da40Why').setAttribute('aria-expanded', String(!brief)); _da40Fit();
}

// ── Numbers and checks ──
const DA40_KINDS = [['limits', 'Numbers'], ['checks', 'Normal steps'], ['fails', 'When it fails']];
const DA40_PARTS = [['all', 'All systems'], ...DA40_KINDS, ['memory', 'Memory items']];
const DA40_SPOKEN = { red: 'red', yellow: 'yellow', green: 'green', white: 'white', both: 'white and green' };
// "Test yourself": the answer keeps its place under a cover until it is tapped
const _da40Cover = (text, what) => _da40Quiz ? `<button type="button" class="d4-cover" aria-label="Show ${_da40Esc(what)}"><span>${_da40Esc(text)}</span></button>` : _da40Esc(text);
// numbers and colours in turn: [0, 'red', 25, 'green', 95]
function _da40Scale(s) {
    const lo = s[0], hi = s[s.length - 1], x = v => (v - lo) / (hi - lo) * 100, f = v => v.toLocaleString('en-US'), said = [];
    let cells = '', marks = '', free = 0;
    for (let i = 1; i < s.length; i += 2) {
        cells += `<i class="is-${s[i] || 'none'}" style="width:${x(s[i + 1]) - x(s[i - 1])}%"></i>`;
        if (s[i]) said.push((i === 1 ? 'up to ' + f(s[i + 1]) : i + 2 > s.length - 1 ? 'above ' + f(s[i - 1]) : f(s[i - 1]) + ' to ' + f(s[i + 1])) + ' ' + DA40_SPOKEN[s[i]]);
        if (i + 2 < s.length) { const t = f(s[i + 1]), at = Math.min(95, Math.max(x(s[i + 1]), free)); marks += `<b style="left:${at}%">${t}</b>`; free = at + (t.length > 3 ? 17 : 12); }   // two close limits stay readable
    }
    return `<div class="d4-scale" role="img" aria-label="${said.join(', ')}"><p>${cells}</p>${marks}</div>`;
}
// One list: [title, [document, page], rows | steps | { head, rows }, how many of the first steps are memory items]
function _da40Block(kind, [title, [doc, where], items, memory]) {
    const steps = (list, from) => `<ol style="--from:${from}">` + list.map((s, i) => `<li>${_da40Cover(s, 'step ' + (from + i + 1))}</li>`).join('') + '</ol>';
    let body;
    if (items.rows) { const [corner, ...cols] = items.head; body = `<table><thead><tr><td>${_da40Esc(corner)}</td>${cols.map(c => `<th scope="col">${_da40Esc(c)}</th>`).join('')}</tr></thead><tbody>` + items.rows.map(([name, ...v]) => `<tr><th scope="row">${_da40Esc(name)}</th>${v.map((c, i) => `<td>${_da40Cover(c, name + ', ' + cols[i])}</td>`).join('')}</tr>`).join('') + '</tbody></table>'; }
    else if (Array.isArray(items[0])) body = '<dl>' + items.map(([name, value, s]) => `<div><dt>${_da40Esc(name)}</dt><dd>${_da40Cover(value, name)}</dd>${s ? _da40Scale(s) : ''}</div>`).join('') + '</dl>';
    else body = memory ? steps(items.slice(0, memory), 0) + '<hr>' + (items.length > memory ? steps(items.slice(memory), memory) : '') : steps(items, 0);   // the dashed line ends the memory items
    return `<section class="d4-block is-${kind}"><h4>${_da40Esc(title)}${memory ? ' <small>Memory items</small>' : ''}</h4>${body}${_da40Src(doc, where)}</section>`;
}
function _da40RenderNumbers() {
    const el = _da40El('da40Numbers');
    el.innerHTML = '<div class="d4-lead">Limits, normal steps and the steps for a failure, by system. A study aid: the current manuals and checklists decide.</div>'
        + `<div class="d4-find"><input id="da40Find" type="search" placeholder="Search numbers" aria-label="Search numbers" autocomplete="off" spellcheck="false" value="${_da40Esc(_da40Term)}" oninput="_da40Term=this.value;_da40RenderList()"><button type="button" class="d4-btn d4-quiz" aria-pressed="${_da40Quiz}" onclick="da40Test()">Test yourself</button></div>`
        + `<div class="d4-parts">${DA40_PARTS.map(([id, name]) => `<button type="button" data-part="${id}" onclick="da40SetPart('${id}')">${name}</button>`).join('')}</div><div id="da40List" onclick="_da40Uncover(event)"></div>`;
    _da40RenderList();
}
function da40SetPart(id) { _da40Part = DA40_PARTS.some(([k]) => k === id) ? id : 'all'; _da40RenderList(); }
function _da40RenderList() {
    const el = _da40El('da40List');
    if (!el) return;
    const parts = document.querySelectorAll('#da40Numbers .d4-parts button');
    parts.forEach(b => { const on = b.dataset.part === _da40Part; b.setAttribute('aria-pressed', String(on)); if (on) { const r = b.parentElement; r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2; } });
    const words = _da40Term.trim().toLowerCase().split(/\s+/).filter(Boolean), memory = _da40Part === 'memory', shown = new Set();
    const kinds = DA40_KINDS.filter(([k]) => ['all', 'memory', k].includes(_da40Part)), flat = _da40Part !== 'all' || words.length;
    const pick = p => { const s = _da40Sheets(p); return s ? kinds.flatMap(([k]) => (s[k] || []).filter(b => (!memory || b[3]) && !(flat && shown.has(b)) && words.every(w => (p.name + ' ' + p.short + ' ' + JSON.stringify(b)).toLowerCase().includes(w))).map(b => { shown.add(b); return [k, b]; })) : []; };
    let h = '';
    if (memory) {   // in the order of the pages in the book
        const page = ([, b]) => +(b[1][1].match(/\d+/) || [0])[0];
        h = '<div class="d4-lead">The steps above the dashed line are done from memory, before you read the checklist.</div><div class="d4-blocks">' + DA40_PAGES.flatMap(pick).sort((a, b) => page(a) - page(b)).map(b => _da40Block(...b)).join('') + '</div>';
    } else {
        // All systems: one fold for each, with everything that belongs to it. A filter or a search: open, and a list that several systems share appears once.
        for (const g of _da40Groups()) {
            const rows = g.items.map(p => { const all = pick(p); if (!all.length) return '';
                const go = `<button type="button" class="d4-link" onclick="setDa40Page('${p.key}')">Open the 3D lab ›</button>`, body = `<div class="d4-blocks">${all.map(b => _da40Block(...b)).join('')}</div>`;
                return flat ? `<div class="d4-sys"><h3>${p.icon} ${_da40Esc(p.short)}${go}</h3>${body}</div>` : `<details class="d4-fold" data-sys="${p.key}"${_da40Folds.has(p.key) ? ' open' : ''} ontoggle="_da40Folds[this.open?'add':'delete']('${p.key}')"><summary><i>${p.icon}</i><b>${_da40Esc(p.short)}</b><small>${all.length}</small></summary>${go}${body}</details>`; }).join('');
            if (rows) h += `<div class="d4-head">${_da40Esc(g.group)}</div>` + rows;
        }
    }
    el.innerHTML = shown.size ? h : '<div class="d4-lead">No matching number or step. Try a different word.</div>';
}
function da40Test() {
    _da40Quiz = !_da40Quiz;
    document.querySelectorAll('#tool-da40 .d4-quiz').forEach(b => b.setAttribute('aria-pressed', String(_da40Quiz)));
    if (da40InViewer()) _da40RenderSheet(); else _da40RenderList();
}
function _da40Uncover(e) {
    const c = e.target.closest('.d4-cover'); if (!c) return;
    const all = [...e.currentTarget.querySelectorAll('.d4-cover')], next = all[all.indexOf(c) + 1];
    c.replaceWith(c.textContent);
    if (next) next.focus({ preventScroll: true });
}
// The numbers of the open lab: beside it on a wide screen, over it on others
let _da40SheetOn = false;
function da40Sheet(open = !_da40SheetOn) {
    _da40SheetOn = !!open;
    try { localStorage.setItem('efb_da40_sheet', _da40SheetOn ? '1' : '0'); } catch (e) { /* private mode */ }
    _da40RenderSheet();
    const s = _da40El('da40Sheet'); if (_da40SheetOn && s) { s.scrollTop = 0; }
}
function _da40RenderSheet() {
    const el = _da40El('da40Sheet'), btn = _da40El('da40Facts'), stage = _da40El('da40Stage'), p = DA40_PAGES.find(x => x.key === _da40Page), s = _da40Sheets(p);
    if (!el || !btn) return;
    const on = !!(s && _da40SheetOn);
    btn.style.display = s ? '' : 'none'; btn.setAttribute('aria-expanded', String(on));
    _da40Show('da40Sheet', on); stage.classList.toggle('is-sheet', on);
    el.innerHTML = on ? `<div class="d4-sheet-top"><b>Numbers</b><button type="button" class="d4-btn d4-quiz" aria-pressed="${_da40Quiz}" onclick="da40Test()">Test yourself</button><button type="button" class="d4-x" onclick="da40Sheet(false)" aria-label="Close numbers">✕</button></div><div onclick="_da40Uncover(event)">`
        + DA40_KINDS.map(([k, name]) => (s[k] || []).length ? `<h3 class="d4-head">${name}</h3>` + s[k].map(b => _da40Block(k, b)).join('') : '').join('') + '</div>' : '';
}

// ── The open lab ──
function _da40RenderSelect() {
    const sel = _da40El('da40Select');
    if (!sel) return;
    if (_da40Leg) {   // during a flight the menu holds the steps
        sel.setAttribute('aria-label', 'Flight step');
        sel.innerHTML = _da40Data.phases.map(p => `<optgroup label="${_da40Esc(p.name)}">` + _da40Data.legs.filter(l => l.p === p).map(l => `<option value="step:${l.key}">${l.n}. ${_da40Esc(l.title)}</option>`).join('') + '</optgroup>').join('');
        sel.value = 'step:' + _da40Leg.key;
        return;
    }
    sel.setAttribute('aria-label', 'DA40 system');
    sel.innerHTML = _da40Groups().map(g => `<optgroup label="${_da40Esc(g.group)}">` + g.items.map(p => `<option value="${_da40Esc(p.key)}">${p.icon} ${_da40Esc(p.name)}</option>`).join('') + '</optgroup>').join('');
    sel.value = _da40Page;
}
function da40Pick(v) { if (String(v).startsWith('step:')) da40Step(v.slice(5)); else setDa40Page(v); }
function setDa40Page(k) {
    const p = DA40_PAGES.find(x => x.key === k) || DA40_PAGES.find(x => x.key === _da40Page) || DA40_PAGES[0];
    if (!p) return;
    _da40Leg = null;
    _da40Open(p, '');
}
function _da40Open(p, view) {
    const box = _da40El('da40FrameBox'), sc = _da40Scroller();
    if (!box) return;
    if (!da40InViewer()) {
        _da40From = sc ? sc.scrollTop : 0;
        let open = '0'; try { open = localStorage.getItem('efb_da40_sheet') || '0'; } catch (e) { /* private mode */ }
        _da40SheetOn = open === '1' && _da40WideScreen();   // where it would cover the lab it starts closed
        if (sc) sc.scrollTop = 0;
    } else if (!_da40WideScreen()) _da40SheetOn = false;   // another lab was asked for: the numbers no longer cover it
    _da40Page = p.key;
    ['da40Tabs', 'da40Grid', 'da40Flight', 'da40Numbers'].forEach(id => _da40Show(id, false));
    _da40Show('da40Viewer', true); _da40Show('da40Note', true);
    const back = _da40El('da40Back'); if (back) back.textContent = '‹ ' + { systems: 'Systems', flight: 'Flight', numbers: 'Numbers' }[_da40TabOn];
    const nm = _da40El('da40Name'); if (nm) { nm.textContent = p.name + ' · ' + p.desc; nm.title = p.name + ' · ' + p.size + ' · ' + p.desc; }
    _da40RenderSelect(); _da40RenderStep(); _da40RenderSheet();
    if (!_da40Data) _da40Load().then(d => { if (d && da40InViewer()) _da40RenderSheet(); });
    _da40Hold = view;
    let frame = _da40El('da40Frame');
    const tapped = !!frame;   // switched while a lab is open
    if (!frame || frame.dataset.file !== p.file || frame.dataset.failed) { _da40Drop(); frame = _da40Frame(box, p); _da40Link(view); _da40Fill(frame, p); }
    else if (!frame.dataset.ready) _da40Link(view);   // still loading: it opens at this view
    else if (view) _da40Turn(frame, view);            // the same lab: another view needs no reload
    _da40Fit(); _da40Scroll(tapped);
}
function _da40Frame(box, p) {
    const frame = document.createElement('iframe');   // a new one for every lab, so the Back button of the browser never leads into an old lab
    frame.id = 'da40Frame';
    frame.name = 'da40-' + p.key;   // cooling.html opens on the cabin lesson when it is called da40-cabin
    frame.title = 'DA40 3D study model';
    // Scripts-only sandbox (own opaque origin): the page cannot reach the app's storage. No page needs more since 5.70.0.
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.style.cssText = 'display:block;width:100%;height:460px;min-height:420px;border:0;background:#0b0f14;';
    frame.dataset.file = p.file;
    box.insertBefore(frame, box.firstChild);
    if (!_da40Wired) { _da40Wired = true; window.addEventListener('resize', _da40Fit); window.addEventListener('orientationchange', _da40Fit); window.addEventListener('message', _da40Said); }
    return frame;
}
// Browsers keep the service worker, and with it every saved copy, away from a locked frame. So the app fetches the lab itself (sw.js saves it
// the first time) and hands it to the frame from memory. Before 5.70.0 the frame loaded the page by its address, and no lab worked offline.
let _da40Stop = null;
async function _da40Fill(frame, p) {
    const open = () => _da40El('da40Frame') === frame, at = () => { frame.dataset.at = _da40Hold; return _da40Hold ? '#' + _da40Hold : ''; };
    _da40Note(p.icon, 'Loading ' + p.short + '…', p.size + ' the first time · saved for offline after that');
    _da40Stop = new AbortController();
    try {
        const r = await fetch(p.file.split('?')[0], { signal: _da40Stop.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const page = await r.blob();
        if (!open()) return;
        frame.dataset.blob = URL.createObjectURL(page);
    } catch (e) {
        if (!open()) return;
        frame.dataset.failed = '1';
        _da40Note('📡', p.short + ' could not be loaded', 'Check the connection. A lab works offline after you have opened it once.', true);
        return;
    }
    // a browser that shows no page from memory here gets the address instead
    frame.onload = () => setTimeout(() => { if (!open() || frame.dataset.ready) return; console.warn('[da40] from memory: no answer, using the address'); frame.onload = () => _da40Ready(frame); frame.src = p.file + at(); }, 3000);
    frame.src = frame.dataset.blob + at();
}
function _da40Note(icon, title, text, again) {
    const load = _da40El('da40Loading');
    if (!load) return;
    load.innerHTML = `<div style="font-size:26px;">${icon}</div><div style="font-weight:700;color:#ddd;">${_da40Esc(title)}</div><div style="font-size:12px;">${_da40Esc(text)}</div>${again ? '<button type="button" class="d4-btn is-main d4-again" onclick="da40Again()">Try again</button>' : ''}`;
    load.style.display = 'flex';
}
function da40Again() { const p = DA40_PAGES.find(x => x.key === _da40Page); if (p) _da40Open(p, _da40Leg ? _da40Leg.view : ''); }
// The lab has started and listens
function _da40Ready(frame) {
    if (frame.dataset.ready) return;
    frame.dataset.ready = '1';
    const load = _da40El('da40Loading'); if (load) load.style.display = 'none';
    if (_da40Hold && _da40Hold !== frame.dataset.at) { _da40View = frame.dataset.view || ''; _da40Turn(frame, _da40Hold); }   // another step of this lab was tapped while it was loading
    else if (_da40Hold && _da40Hold === frame.dataset.view) _da40Still(frame);
}
function _da40Drop() {
    if (_da40Stop) { _da40Stop.abort(); _da40Stop = null; }
    const frame = _da40El('da40Frame'), load = _da40El('da40Loading');
    if (frame) { frame.onload = null; frame.remove(); if (frame.dataset.blob) URL.revokeObjectURL(frame.dataset.blob); }
    if (load) load.style.display = 'none';
}
// Another view of the open lab, without a reload. The frame is locked, so the app sends messages; the lines at the end of every page in public/da40/ act on them.
function _da40Turn(frame, view) {
    const there = _da40View === view;
    frame.contentWindow.postMessage({ da40: 'open', view }, '*');
    _da40Link(view);
    if (there) _da40Still(frame);   // nothing changes, so the lab will not report it
}
function _da40Link(view) {
    const full = _da40El('da40Full'), p = DA40_PAGES.find(x => x.key === _da40Page);
    _da40View = view;
    if (full && p) full.setAttribute('href', p.file + (view ? '#' + view : ''));
}
// A lab reports its view. A flight step names one view, and the lab's guided tour would leave it after some seconds, so the app stops the tour there.
// Aerodynamics (lesson) and Navigation report only what the user taps; Engine starting names the part of its timeline instead of the step, so the link keeps the step.
function _da40Said(e) {
    const frame = _da40El('da40Frame'), d = e.data;
    if (!frame || !d || typeof d !== 'object' || e.source !== frame.contentWindow) return;
    if (d.da40 === 'ready') { _da40Ready(frame); return; }
    const v = [d.view, d.navigation, d.lesson].find(x => typeof x === 'string');
    if (!v || !/^[a-z]+(\/[1-9])?$/.test(v)) return;
    frame.dataset.view = v;
    if (_da40Hold === v && frame.dataset.ready) _da40Still(frame);
    if (!_da40Hold || v !== d.view) _da40Link(v);
}
function _da40Still(frame) { _da40Hold = ''; frame.contentWindow.postMessage({ da40: 'hold' }, '*'); }
// 5.61.0: the lab takes the screen space left under the sticky row; the row sticks under the tool header.
let _da40Wired = false;
function _da40Scroller() { return document.getElementById('tools-extension-panel') || document.scrollingElement; }   // the fixed Tools panel is what scrolls
function _da40Fit() {
    const frame = _da40El('da40Frame'), box = _da40El('da40FrameBox'), stage = _da40El('da40Stage');
    if (!frame || !box || !box.offsetParent) return;
    const sc = _da40Scroller(), hd = _da40El('tools-extension-header'), bar = _da40El('da40Bar'), p = DA40_PAGES.find(x => x.key === _da40Page) || {};
    if (bar && hd) bar.style.setProperty('--da40-top', (hd.offsetHeight + 4) + 'px');
    // top of the frame box with the panel scrolled to the top = its viewport top now + how far the panel has scrolled
    const top = box.getBoundingClientRect().top + (sc ? sc.scrollTop : 0);
    // Upright on a phone a lab needs this much, or it squeezes its model (5.70.0); the page scrolls a little instead
    const least = window.innerWidth < 700 && window.innerHeight > window.innerWidth ? p.tall || 620 : 420;
    const h = Math.max(least, Math.round(window.innerHeight - top - 12));
    frame.style.height = h + 'px';
    if (stage) stage.style.setProperty('--da40-h', h + 'px');
}
// After the select or a step switches the lab, scroll so the sticky row sits right under the tool header.
function _da40Scroll(tapped) {
    if (!tapped) return;
    const bar = _da40El('da40Bar'), sc = _da40Scroller(), hd = _da40El('tools-extension-header');
    if (!bar || !sc) return;
    if (_da40Leg) { sc.scrollTop = 0; return; }   // the step above the lab is what to read next
    sc.scrollTop += bar.getBoundingClientRect().top - ((hd ? hd.offsetHeight : 0) + 4);
}
function da40Unload() {
    window.removeEventListener('resize', _da40Fit);
    window.removeEventListener('orientationchange', _da40Fit);
    window.removeEventListener('message', _da40Said);
    _da40Wired = false;
    _da40Drop();
}
