const API_BASE = window.location.origin.startsWith('http') ? window.location.origin : 'http://127.0.0.1:8002';
const USER_ID = 'RAVI_101';

const container = document.getElementById('recommendations-container');
// Neuro-Widget Elements
// (neuroValue selector removed)
const neuroIcon = document.querySelector('.neuro-icon');
const neuroWidget = document.getElementById('neuro-widget');

// STATE
let isLoading = false;
let isInitialLoad = true;
let hasLoaded = false;
let isFeedExhausted = false; // Prevents scrolling past the end message
window.seenInfos = new Set(); // Global Deduplication
window.sessionLikes = []; // Session-Based Taste Profile sent to API
window.lifetimeLikes = new Set(); // UI Memory: Always show red hearts

// V2 State
let activeTab = 'feed';
let activeGenre = 'All';

// --- CORE ARCHITECTURE: APPEND ONLY ---

async function initializeFeed() {
    console.log("🚀 Initializing Feed...");
    container.innerHTML = '';
    window.seenInfos.clear();
    window.sessionLikes = []; // Session memory wipes on refresh

    // UI Database Sync for Red Hearts (Fire and forget, doesn't block feed load)
    fetch(`${API_BASE}/liked_ids/${USER_ID}`)
        .then(r => r.json())
        .then(d => {
            if (d.liked_ids) {
                window.lifetimeLikes = new Set(d.liked_ids);
                // re-render any already placed cards if sync was slow
                document.querySelectorAll('.card').forEach(card => {
                    const cid = card.dataset.contentId;
                    if (window.lifetimeLikes.has(cid)) {
                        const heart = card.querySelector('button[onclick*="like"] ion-icon');
                        const btn = card.querySelector('button[onclick*="like"]');
                        if (heart && btn) {
                            heart.setAttribute('name', 'heart');
                            btn.style.color = 'var(--accent-purple)';
                            btn.classList.add('liked');
                        }
                    }
                });
            }
        }).catch(e => console.error("Heart Sync Error:", e));

    isInitialLoad = true;
    hasLoaded = false;
    isFeedExhausted = false; // Reset lock on hard initialization

    // Add Loader
    addLoader();

    await loadMore();
    hasLoaded = true;
}

async function loadMore(focusId = null) {
    if (isLoading || isFeedExhausted) return; // Prevent scroll fetches if stuck at End of Vibe
    console.log(`📜 Loading More... (Focus: ${focusId})`);
    addLoader();
    await fetchBatch(true, focusId);
}

function addLoader(customMessage = "SEARCHING SIMILAR CONTENT...") {
    if (document.getElementById('feed-loader')) return;
    const loader = document.createElement('div');
    loader.id = 'feed-loader';
    loader.className = 'loading-state';
    loader.innerHTML = `<div class="spinner"></div> ${customMessage}`;
    container.appendChild(loader);
}

function removeLoader() {
    const loader = document.getElementById('feed-loader');
    if (loader) loader.remove();
}

// --- FETCH LOGIC ---

async function fetchBatch(append, focusId = null) {
    if (isLoading && append && !focusId) return; // Allow if focusId is present (force rewrite)
    isLoading = true;

    try {
        const limit = 12; // Increased back to 12 to ensure scrollbar appears & full feel
        let query = `${API_BASE}/recommend/${USER_ID}?limit=${limit}`;

        if (activeGenre !== 'All') {
            query += `&genres=${encodeURIComponent(activeGenre)}`;
        }

        // Deduplication: Send exclusions to backend
        if (window.seenInfos.size > 0) {
            const excludes = Array.from(window.seenInfos).join(',');
            query += `&exclude=${excludes}`;
        }

        // Session-based Personalization
        if (window.sessionLikes.length > 0) {
            query += `&session_likes=${window.sessionLikes.join(',')}`;
        }

        // HYPER-FOCUS PARAM
        if (focusId) {
            query += `&focus=${focusId}`;
            console.log(`🎯 Fetching with FOCUS: ${focusId}`);
        }

        const response = await fetch(query);
        const data = await response.json();

        removeLoader();

        // Detect Python Dict Return (Vortex Exhaustion) OR empty array
        const recommendations = Array.isArray(data.recommendations) ? data.recommendations : (data.recommendations?.feed || []);
        const backendExhausted = data.recommendations?.exhausted === true || data.exhausted === true;

        if (recommendations && recommendations.length > 0 && !backendExhausted) {
            // Client-side strict filter
            const newItems = recommendations.filter(item => !window.seenInfos.has(item.content_id));

            if (newItems.length === 0) {
                showExhaustedState();
            } else {
                newItems.forEach(item => window.seenInfos.add(item.content_id));
                renderCards(newItems);

                // Update UI visually for Vibe Changes
                if (isInitialLoad || focusId) {
                    isInitialLoad = false;
                }

                // Log Views (Passive)
                newItems.forEach(item => logEvent(item.content_id, 'view'));
            }
        } else {
            showExhaustedState();
        }

    } catch (error) {
        console.error("Fetch Error:", error);
        removeLoader();
    } finally {
        isLoading = false;
    }
}

function showExhaustedState() {
    console.log("🌌 End of Feed Reached - Ready to Explore New Horizons");
    isFeedExhausted = true; // Lock global fetch so grid stops spawning unrelated items
    const container = document.getElementById('recommendations-container');

    // Prevent multiple buttons
    if (document.getElementById('explore-more-container')) return;

    const endMsg = document.createElement('div');
    endMsg.id = 'explore-more-container';
    endMsg.className = 'loading-state';
    endMsg.style.flexDirection = 'column';
    endMsg.style.gap = '15px';
    // Force it to take up the entire row in the CSS Grid
    endMsg.style.gridColumn = '1 / -1';
    endMsg.style.width = '100%';

    endMsg.innerHTML = `
        <div style="font-size:1.2em; font-weight:600; color:var(--text-bright);">✨ You've reached the end of this vibe!</div>
        <div style="font-size:0.9em; opacity:0.7; max-width:400px; margin:0 auto;">Ready to discover something completely different? Hit the button below to journey into new dimensions.</div>
        <button id="btn-explore-new" class="btn btn-primary" style="margin-top:10px; width:auto; padding:10px 30px;">
            <ion-icon name="rocket-outline"></ion-icon> Explore New Dimensions
        </button>
    `;

    container.appendChild(endMsg);

    // Attach listener
    document.getElementById('btn-explore-new').onclick = () => {
        resetAndExplore();
    };
}

function resetAndExplore() {
    console.log("🚀 EXPLORING NEW DIMENSIONS - Resetting constraints...");

    // Clear the strict seen history to allow the Chaos Engine to recycle old items
    // Since it's round-robin strict via Backend, it'll feel super fresh and infinite.
    window.seenInfos.clear();
    isFeedExhausted = false; // Remove global scroll lock

    // Clear the DB focus state if we want by just triggering a full reload
    // Easiest UI reset is a window reload or wiping the container

    const container = document.getElementById('recommendations-container');
    container.innerHTML = ''; // Wipe DOM to simulate hard jump
    container.style.opacity = '0';

    setTimeout(() => {
        container.style.opacity = '1';
        fetchBatch(false, null); // Force fetch new chaos without focus
    }, 300);
}

// --- RENDERING ---

function renderCards(items) {
    items.forEach((item, index) => {
        // Tag Normalization
        if (Array.isArray(item.tags)) item.tags = item.tags.join(',');
        else if (item.tags && item.tags.startsWith('[')) {
            try { item.tags = JSON.parse(item.tags).join(','); } catch (e) { }
        }

        // Dynamically override dummy URLs with a real YouTube search for the title
        if (!item.url || item.url === '#') {
            item.url = `https://www.youtube.com/results?search_query=${encodeURIComponent(item.title)}`;
        }

        const card = document.createElement('div');
        card.className = 'card';
        card.style.animation = `pulse 0.5s ease backwards ${index * 0.1}s`;

        const itemJson = JSON.stringify(item).replace(/"/g, '&quot;');

        // Logic for Primary Button
        let btnIcon = 'play-outline', btnText = 'Watch', action = 'watch', btnClass = 'btn-primary';
        const type = (item.type || '').toLowerCase();

        if (item.type === 'video' || item.type === 'short') {
            btnIcon = 'play-circle-outline'; btnText = 'Watch'; action = 'watch'; btnClass = 'btn-primary';
        } else if (item.type === 'article' || item.type === 'news') {
            btnIcon = 'book-outline'; btnText = 'Read'; action = 'read'; btnClass = 'btn-secondary';
        } else if (item.type === 'product' || item.type === 'gear') {
            btnIcon = 'cart-outline'; btnText = 'Shop'; action = 'shop'; btnClass = 'btn-accent';
        } else {
            btnIcon = 'open-outline'; btnText = 'View'; action = 'view'; btnClass = 'btn-secondary';
        }

        // Lifetime Persistence: Is this ID in our lifetime history?
        const isLiked = window.lifetimeLikes.has(item.content_id) || window.sessionLikes.includes(item.content_id);
        const heartIcon = isLiked ? 'heart' : 'heart-outline';
        const heartColor = isLiked ? 'color: var(--accent-purple); border-color: rgba(0,0,0,0.1);' : '';
        const heartClass = isLiked ? 'liked' : '';

        card.innerHTML = `
            <div class="card-image-wrapper" onclick="openModal(${itemJson})">
                ${item.score > 0 ? `<span class="match-badge">${item.score}% Match</span>` : ''}
                <img src="${item.image_url || item.thumbnail_url}" 
                     class="card-image"
                     onerror="console.error('❌ Failed to load:', this.src); this.onerror=null;">
                 <div class="hover-overlay"><ion-icon name="resize-outline"></ion-icon></div>
            </div>
            <div class="card-content">
                <div class="card-meta">
                    <span>${item.sport || 'General'}</span> 
                </div>
                <h3 class="card-title">${item.title}</h3>
                <div class="card-actions">
                    <button class="btn ${btnClass}" onclick="handleInteraction(this, '${item.content_id}', '${action}', '${item.url}')">
                        <ion-icon name="${btnIcon}"></ion-icon> ${btnText}
                    </button>
                    <button class="btn btn-secondary ${heartClass}" style="${heartColor}" onclick="handleInteraction(this, '${item.content_id}', 'like')">
                        <ion-icon name="${heartIcon}"></ion-icon>
                    </button>
                    <button class="btn btn-outline" onclick="handleInteraction(this, '${item.content_id}', 'skip')">
                        <ion-icon name="close-outline"></ion-icon>
                    </button>
                </div>
            </div>
        `;

        container.appendChild(card);
    });

    // Auto-fill if no scrollbar (Fix for "Only 4 cards" issue)
    setTimeout(() => {
        if (document.body.offsetHeight <= window.innerHeight + 100) {
            console.log("🚀 Auto-Loading more to fill screen...");
            loadMore();
        }
    }, 500);
}

// --- INTERACTION HANDLERS (STABLE) ---

// --- INTERACTION HANDLERS (STABLE) ---

async function handleInteraction(btn, contentId, action, url) {
    console.log(`User Action: ${action} on ${contentId}`);

    // Prevent Double Clicks Crashing the Thread
    if (btn.disabled) return;
    btn.disabled = true;

    // 1. Visual Feedback ONLY
    if (action === 'like') {
        const icon = btn.querySelector('ion-icon');
        const isLiked = icon.getAttribute('name') === 'heart';
        icon.setAttribute('name', isLiked ? 'heart-outline' : 'heart');
        btn.style.color = isLiked ? 'inherit' : 'var(--accent-purple)';
        btn.style.borderColor = isLiked ? 'rgba(0,0,0,0.1)' : 'var(--accent-purple)';
        isLiked ? btn.classList.remove('liked') : btn.classList.add('liked');

        // Synchronize Memory States immediately
        if (!isLiked) {
            if (!window.sessionLikes.includes(contentId)) window.sessionLikes.push(contentId);
            window.lifetimeLikes.add(contentId);
        } else {
            window.sessionLikes = window.sessionLikes.filter(id => id !== contentId);
            window.lifetimeLikes.delete(contentId);
        }
    } else if (action === 'skip') {
        // Safe Removal
        const card = btn.closest('.card');
        card.style.opacity = '0.5';
        setTimeout(() => card.remove(), 500);
    } else if (url && url !== '#' && url !== 'undefined') {
        window.open(url, '_blank');
    }

    // 2. Log to Backend (Fire and Forget to maintain UI speed)
    logEvent(contentId, action);

    // 3. DYNAMIC REFRESH (Future Slice)
    // Now that the backend and frontend thread logic is safely debounced and bounded,
    // we can safely restore the instant refresh functionality on 'like'.
    if (action === 'buy' || action === 'like') {
        sliceFuture(btn.closest('.card'), contentId);
    }

    setTimeout(() => { btn.disabled = false; }, 500);
}

function sliceFuture(currentCard, focusId) {
    if (!currentCard) return;

    // 1. Identify future siblings
    let next = currentCard.nextElementSibling;
    const toRemove = [];
    while (next) {
        if (next.id !== 'feed-loader') toRemove.push(next);
        next = next.nextElementSibling;
    }

    // 2. Remove them (Visual effect)
    if (toRemove.length > 0) {
        console.log(`✨ FUTURE SLICE: Wiping ${toRemove.length} cards for fresh recommendations.`);
        toRemove.forEach(el => el.remove());

        // 3. Trigger Fetch Immediate with FOCUS ID (Safely)
        isLoading = false;

        // Visual Loading State
        const badge = document.createElement('div');
        badge.className = 'loading-state';
        badge.innerText = '✨ SYNCING...';
        badge.style.position = 'absolute';
        badge.style.top = '10px';
        badge.style.right = '10px';
        badge.style.fontSize = '0.8rem';
        badge.style.background = 'rgba(37, 99, 235, 0.1)';
        badge.style.padding = '5px 10px';
        badge.style.borderRadius = '20px';
        badge.style.backdropFilter = 'blur(5px)';

        currentCard.querySelector('.card-image-wrapper').appendChild(badge);

        // DELAY fetch to avoid JS thread locking (Freezing UI)
        setTimeout(() => {
            loadMore(focusId).then(() => {
                if (badge.parentNode) badge.remove();
            }).catch(err => {
                console.error("Slice Future Fetch failed:", err);
                if (badge.parentNode) badge.remove();
            });
        }, 300); // 300ms breather
    }
}

function handleHide(contentId, event) {
    event.stopPropagation();
    const card = event.target.closest('.card');
    card.style.opacity = '0';
    setTimeout(() => card.remove(), 300);
    logEvent(contentId, 'hide');
}

async function logEvent(contentId, action) {
    try {
        await fetch(`${API_BASE}/event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: USER_ID,
                content_id: contentId,
                action: action,
                timestamp: new Date().toISOString()
            }),
            keepalive: true
        });
        updateStats(); // Refresh HUD
    } catch (e) { console.error("Event Log Error", e); }
}

// --- MODAL & HUD ---

function openModal(item) {
    const modal = document.getElementById('content-modal');
    document.getElementById('modal-img').src = item.image_url || item.thumbnail_url;
    document.getElementById('modal-title').innerText = item.title;
    document.getElementById('modal-desc').innerHTML = item.description || "No description.";

    // Dynamic button setup based on content type
    const btnWatch = document.getElementById('btn-watch');
    btnWatch.href = item.url || '#';

    // Determine Icon and Text
    let btnIcon = 'play';
    let btnText = 'Watch';
    const type = (item.type || '').toLowerCase();

    if (type === 'article' || type === 'news') {
        btnIcon = 'book';
        btnText = 'Read';
    } else if (type === 'product' || type === 'gear') {
        btnIcon = 'cart';
        btnText = 'Shop';
    } else if (type === 'video' || type === 'short') { // explicit video types
        btnIcon = 'play';
        btnText = 'Watch';
    } else if (type) { // fallback for other defined types
        btnIcon = 'open';
        btnText = 'View';
    }

    btnWatch.innerHTML = `<ion-icon name="${btnIcon}"></ion-icon> ${btnText}`;
    btnWatch.onclick = () => logEvent(item.content_id, 'click_external');

    modal.classList.remove('hidden');
    setTimeout(() => modal.classList.add('active'), 10);

    logEvent(item.content_id, 'view_modal');
}

document.getElementById('close-modal').onclick = () => {
    const modal = document.getElementById('content-modal');
    modal.classList.remove('active');
    setTimeout(() => modal.classList.add('hidden'), 300);
};

async function updateStats() {
    try {
        // Cache Busting via Timestamp + send current session likes
        let q = `${API_BASE}/stats/${USER_ID}?t=${Date.now()}`;
        if (window.sessionLikes.length > 0) {
            q += `&session_likes=${window.sessionLikes.join(',')}`;
        }

        const res = await fetch(q);
        if (!res.ok) throw new Error("Stats fetch failed");

        const stats = await res.json();

        // Strict 2-field update
        const engEl = document.getElementById('eng-level-text');
        const intEl = document.getElementById('active-interest-text');

        if (engEl) engEl.innerText = stats.engagement || "Low";
        if (intEl) intEl.innerText = stats.active_interest || "Exploring";

        // Note: Genre Pills have been removed as per clean UI requirements.
    } catch (e) {
        console.error("Stats Error:", e);
    }
}

// (updateNeuroUI removed)

// --- INITIALIZATION ---

// Infinite Scroll
window.addEventListener('scroll', () => {
    if (activeTab === 'feed' && (window.innerHeight + window.scrollY) >= document.body.offsetHeight - 500) {
        loadMore();
    }
});

// --- V2 NAV LOGIC ---
const navLiked = document.getElementById('nav-liked');
const navFilter = document.getElementById('nav-filter');
const filterSidebar = document.getElementById('filter-sidebar');
const closeFilterSidebar = document.getElementById('close-filter-sidebar');
const applyFiltersBtn = document.getElementById('apply-filters-btn');
const clearFiltersBtn = document.getElementById('clear-filters-btn');
const navLogo = document.getElementById('nav-logo'); // Use logo to go home

if (navLogo) {
    navLogo.addEventListener('click', () => {
        activeTab = 'feed';
        // Reset filters when clicking logo to go home
        document.querySelectorAll('.genre-checkbox').forEach(cb => cb.checked = false);
        activeGenre = 'All';
        initializeFeed();
    });
}

if (navLiked) {
    navLiked.addEventListener('click', () => {
        activeTab = 'liked';
        loadLikedVideos();
    });
}

if (navFilter && filterSidebar && closeFilterSidebar) {
    navFilter.addEventListener('click', () => {
        filterSidebar.classList.add('active');
    });

    closeFilterSidebar.addEventListener('click', () => {
        filterSidebar.classList.remove('active');
    });

    document.addEventListener('click', (e) => {
        if (filterSidebar.classList.contains('active') &&
            !filterSidebar.contains(e.target) &&
            !navFilter.contains(e.target)) {
            filterSidebar.classList.remove('active');
        }
    });
}

if (applyFiltersBtn && clearFiltersBtn) {
    applyFiltersBtn.addEventListener('click', () => {
        const checkedBoxes = Array.from(document.querySelectorAll('.genre-checkbox:checked')).map(cb => cb.value);
        if (checkedBoxes.length > 0) {
            activeGenre = checkedBoxes.join(',');
        } else {
            activeGenre = 'All';
        }

        filterSidebar.classList.remove('active');
        activeTab = 'feed';
        initializeFeed();
    });

    clearFiltersBtn.addEventListener('click', () => {
        document.querySelectorAll('.genre-checkbox').forEach(cb => cb.checked = false);
        activeGenre = 'All';
        filterSidebar.classList.remove('active');
        activeTab = 'feed';
        initializeFeed();
    });
}

async function loadLikedVideos() {
    console.log("🚀 Loading Liked Videos...");
    container.innerHTML = '';
    window.seenInfos.clear();
    isInitialLoad = true;
    hasLoaded = false;
    isFeedExhausted = true; // Lock infinite scroll

    addLoader("LOADING YOUR LIKED VIDEOS...");
    try {
        const response = await fetch(`${API_BASE}/liked/${USER_ID}`);
        const data = await response.json();
        removeLoader();

        if (data.liked_videos && data.liked_videos.length > 0) {
            renderCards(data.liked_videos);
        } else {
            container.innerHTML = `<div class="loading-state">You haven't liked any content yet.</div>`;
        }
    } catch (err) {
        console.error("Error loading liked videos", err);
        removeLoader();
    }
}

// Start
initializeFeed();
updateStats(); // Initial Call

// Re-fetch stats ONLY when user interacts (Efficient)
// We hook into the global event bus or just rely on 'logEvent' calling updateStats()
// No automatic polling to prevent "fake" feeling updates.

// --- SIDEBAR TOGGLE LOGIC ---
const sidebar = document.getElementById('neuro-sidebar');
const fab = document.getElementById('neuro-toggle');
const closeSidebar = document.getElementById('close-sidebar');

if (fab && sidebar && closeSidebar) {
    fab.onclick = () => {
        sidebar.classList.add('active');
        fab.style.opacity = '0'; // Hide FAB when sidebar is open
        setTimeout(() => fab.style.display = 'none', 300);
    };

    closeSidebar.onclick = () => {
        sidebar.classList.remove('active');
        fab.style.display = 'flex';
        setTimeout(() => fab.style.opacity = '1', 50);
    };

    // Click outside to close (Optional Polish)
    document.addEventListener('click', (e) => {
        if (sidebar.classList.contains('active') &&
            !sidebar.contains(e.target) &&
            !fab.contains(e.target)) {
            sidebar.classList.remove('active');
            fab.style.display = 'flex';
            setTimeout(() => fab.style.opacity = '1', 50);
        }
    });
}
