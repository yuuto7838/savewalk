// Station Data loaded from stations_data.js (Global window.stations)
const stations = window.stations || [];

// Initialize Icons
if (typeof lucide !== 'undefined') {
    lucide.createIcons();
}

// --- Map Initialization ---
const map = L.map('map', {
    zoomControl: false,
    attributionControl: false
}).setView([35.690921, 139.700258], 14); // Default to Shinjuku

L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 20
}).addTo(map);

// --- State & DOM ---
const slider = document.getElementById('walk-slider');
const walkValue = document.getElementById('walk-value');
const searchBtn = document.getElementById('search-btn');
const resultsContainer = document.getElementById('results-container');
const bottomSheet = document.querySelector('.bottom-sheet');
const originInput = document.getElementById('origin');
const destInput = document.getElementById('destination');

let currentWalkLimit = 1.5; // km
let walkRadiusCircle = null;
let markers = [];

// --- Event Listeners ---
slider.addEventListener('input', (e) => {
    currentWalkLimit = parseFloat(e.target.value);
    walkValue.textContent = `${currentWalkLimit}km`;
    updateMapVisuals();
});

searchBtn.addEventListener('click', performSearch);

// --- Functions ---

function getStationData(name) {
    if (!stations.length) return null;
    // Remove '駅' suffix for matching if present
    const cleanName = name.replace(/駅$/, '');
    return stations.find(s => s.name === cleanName);
}

function updateMapVisuals() {
    // 1. Get Origin Station
    let originName = originInput.value || '新宿';
    const originStation = getStationData(originName);

    if (!originStation) return;

    const center = [originStation.lat, originStation.lng];

    // 2. Update Circle
    const radiusMeters = currentWalkLimit * 1000;

    if (walkRadiusCircle) {
        map.removeLayer(walkRadiusCircle);
    }

    if (currentWalkLimit > 0) {
        walkRadiusCircle = L.circle(center, {
            color: '#10b981',
            fillColor: '#10b981',
            fillOpacity: 0.15,
            radius: radiusMeters,
            weight: 1
        }).addTo(map);
    }

    // Optional: Keep center focused
    // map.panTo(center); 
}

function findNearbyStations(originStation, maxKm) {
    const originLatLng = L.latLng(originStation.lat, originStation.lng);

    return stations.filter(station => {
        if (station.name === originStation.name) return false;

        const stationLatLng = L.latLng(station.lat, station.lng);
        const distanceMeters = originLatLng.distanceTo(stationLatLng);
        const distanceKm = distanceMeters / 1000;

        // Return if within radius
        return distanceKm <= maxKm;
    }).map(station => {
        const dist = originLatLng.distanceTo(L.latLng(station.lat, station.lng));
        return {
            ...station,
            distanceKm: (dist / 1000).toFixed(2),
            walkMinutes: Math.ceil(dist / 80) // 80m/min
        };
    }).sort((a, b) => a.distanceKm - b.distanceKm);
}

function performSearch() {
    const originRaw = originInput.value || '新宿';
    const destRaw = destInput.value || '横浜';

    const originStation = getStationData(originRaw);

    if (!originStation) {
        alert(`駅が見つかりませんでした：「${originRaw}」\n正しい駅名を入力してください。`);
        return;
    }

    // UI Loading
    searchBtn.innerHTML = '<i data-lucide="loader-2" class="icon-white spin"></i> 検索中...';
    searchBtn.disabled = true;
    if (typeof lucide !== 'undefined') lucide.createIcons();

    // Simulate calc
    setTimeout(() => {
        searchBtn.innerHTML = '<i data-lucide="search" class="icon-white"></i> おすすめルートを検索';
        searchBtn.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();

        // Find workable stations
        const nearbyStations = findNearbyStations(originStation, currentWalkLimit);

        renderResults(originStation, destRaw, nearbyStations);
    }, 800);
}

function renderResults(originStation, destName, nearbyStations) {
    resultsContainer.innerHTML = '';

    // 1. Add Default Route (No walking) - Baseline
    addResultCard({
        type: 'standard',
        icon: 'train',
        title: '歩かず移動 (標準)',
        desc: `${originStation.name}駅から乗車`,
        meta: '一番楽なルート',
        linkOrigin: originStation.name,
        linkDest: destName,
        estCost: '---',
        estTime: '---'
    });

    // 2. Add Nearby Station Routes
    if (nearbyStations.length === 0) {
        const msg = document.createElement('div');
        msg.style.padding = '20px';
        msg.style.textAlign = 'center';
        msg.style.color = '#64748b';
        msg.innerHTML = '現在設定されている距離内（' + currentWalkLimit + 'km）に<br>歩ける駅は見つかりませんでした。';
        resultsContainer.appendChild(msg);
    } else {
        // Calculate "Best" option
        // Simple logic: Max distance within result -> implies Max Savings? 
        // Or finding a specific "Sweet Spot" (e.g. 1-2km)

        // Mark ONLY the farthest walkable station as "Recommended" (assuming farthest walk = cheapest fare)
        const sortedByDist = [...nearbyStations].sort((a, b) => b.distanceKm - a.distanceKm);
        const bestStationName = sortedByDist.length > 0 ? sortedByDist[0].name : null;

        nearbyStations.forEach(station => {
            const isRec = (station.name === bestStationName);

            addResultCard({
                type: 'walk',
                icon: 'footprints',
                title: `${station.name}駅まで歩く`,
                desc: `徒歩 ${station.walkMinutes}分 (${station.distanceKm}km)`,
                meta: `${station.lines.join('・')}等が利用可能`,
                linkOrigin: station.name,
                linkDest: destName,
                isRecommended: isRec,
                estSavings: '???',
                walkKm: station.distanceKm
            });
        });
    }

    resultsContainer.classList.remove('hidden');
    resultsContainer.classList.add('visible');
    bottomSheet.classList.add('expanded');

    if (typeof lucide !== 'undefined') lucide.createIcons();

    // Update map view to show stations
    showStationsOnMap(originStation, nearbyStations);
}

function addResultCard(data) {
    const card = document.createElement('div');
    card.className = `result-card ${data.isRecommended ? 'recommended' : ''}`;

    // Generate Google Maps Link
    const mapLink = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(data.linkOrigin + "駅")}&destination=${encodeURIComponent(data.linkDest.replace("駅", "") + "駅")}&travelmode=transit`;

    const badge = data.isRecommended ? '<div class="recommended-badge">👑 たぶん最安!</div>' : '';

    // If it's a walk option, we show the "Savings" hint
    const costHint = data.isRecommended
        ? `<span style="color:#10b981; font-size:14px; font-weight:700;">運賃が下がる可能性大</span>`
        : `<span style="color:#64748b; font-size:14px;">通常料金</span>`;

    card.innerHTML = `
        ${badge}
        <div class="result-summary" style="width: 100%;">
            <div class="result-header" style="display:flex; justify-content:space-between; align-items:center;">
                <span class="cost" style="font-size:18px;">${data.title}</span>
                <i data-lucide="chevron-down" class="icon-sm text-sub toggler"></i>
            </div>
            
            <div class="time" style="margin-top:4px;">
                <i data-lucide="${data.icon}" class="icon-sm"></i>
                ${data.desc}
            </div>
            <div class="walk-info" style="margin-top:4px; color:#64748b; font-size:12px;">
                ${data.meta}
            </div>
        </div>

        <!-- Hidden Details (Simulator) -->
        <div class="result-details">
            <div class="detail-row">
                <span>運賃目安</span>
                <strong>${costHint} <span class="est-badge">推測</span></strong>
            </div>
            <div class="detail-row">
                <span>運動消費</span>
                <strong>${Math.floor(data.walkKm * 50 || 0)} kcal <span class="est-badge">約</span></strong>
            </div>
            <div class="detail-row">
                <span>乗り換え</span>
                <span>${data.linkOrigin}駅 から乗車</span>
            </div>

            <a href="${mapLink}" target="_blank" class="google-btn">
                <i data-lucide="map" class="icon-white"></i> Googleマップで詳細を見る
            </a>
        </div>
    `;

    // Check if lucide exists before creating icons
    if (typeof lucide !== 'undefined') {
        // We will call createIcons later in batch, or we can't calls it here for innerHTML? 
        // Better to wait or call it on this element. 
        // For simplicity, we rely on the main batch call in renderResults or click listener adjustments.
    }

    // Toggle Logic
    card.addEventListener('click', (e) => {
        // Prevent toggle if clicking the button
        if (e.target.closest('.google-btn')) return;

        const details = card.querySelector('.result-details');
        const toggler = card.querySelector('.toggler');
        const isOpen = details.classList.contains('open');

        if (isOpen) {
            details.classList.remove('open');
            toggler.style.transform = 'rotate(0deg)';
        } else {
            // Close others? (Optional)
            document.querySelectorAll('.result-details').forEach(el => el.classList.remove('open'));
            document.querySelectorAll('.toggler').forEach(el => el.style.transform = 'rotate(0deg)');

            details.classList.add('open');
            toggler.style.transform = 'rotate(180deg)';
        }
    });

    resultsContainer.appendChild(card);
}

function showStationsOnMap(origin, nearby) {
    // Clear old markers
    markers.forEach(m => map.removeLayer(m));
    markers = [];

    // Add Origin Marker
    const originMarker = L.marker([origin.lat, origin.lng]).addTo(map)
        .bindPopup(`<b>${origin.name}駅</b><br>現在地`).openPopup();
    markers.push(originMarker);

    // Add Nearby Markers
    nearby.forEach(s => {
        const m = L.marker([s.lat, s.lng], { opacity: 0.8 }).addTo(map)
            .bindPopup(`<b>${s.name}駅</b><br>徒歩${s.walkMinutes}分`);
        markers.push(m);
    });

    // Fit bounds
    if (nearby.length > 0) {
        const group = new L.featureGroup([originMarker, ...markers]);
        map.fitBounds(group.getBounds().pad(0.2));
    }

    // Draw/Update Circle
    updateMapVisuals();
}

// Initial Setup
updateMapVisuals();
