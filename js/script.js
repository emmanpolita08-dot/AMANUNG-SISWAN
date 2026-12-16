/* ==========================================================================
   1. ERD DATA SCHEMAS & LOCALSTORAGE PERSISTENCE
   ========================================================================== */
const DEFAULT_DATA = {
  users: {
    user_id: "usr_101",
    first_name: "Emmanuel",
    middle_name: "De leon",
    last_name: "Polita",
    name_extension: "D.",
    full_name: "Emmanuel Polita D.",
    birthdate: "November 8, 2003",
    email: "emmanpolita08@gmail.com",
    municipality: "San Fernando",
    barangay: "Not specified",
    role: "LEARNER",
    age_group: "18-24",
    created_at: "2023-01-15"
  },
  user_streaks: {
    streak_id: "str_001",
    user_id: "usr_101",
    current_streak: 5,
    longest_streak: 12,
    streak_freezes_left: 2,
    last_activity_date: "Today, 09:30 AM",
    status: "ACTIVE"
  },
  user_pets: {
    pet_id: "pet_001",
    user_id: "usr_101",
    pet_name: "Kabu the Kalabaw",
    pet_type: "Kalabaw",
    evolution_stage: "Stage 2",
    health_status: "Healthy (95%)",
    unlocked_at: "2023-02-01"
  },
  categories: [
    { category_id: "cat_1", category_name: "Greetings", description: "Common Kapampangan greetings and salutations" },
    { category_id: "cat_2", category_name: "Descriptions", description: "Adjectives used to describe items or people" },
    { category_id: "cat_3", category_name: "Verbs", description: "Action words in daily conversation" }
  ],
  vocabulary_entries: [
    {
      entry_id: "ENT-001",
      kapampangan_word: "Mayap a Abak",
      tagalog_translation: "Magandang Umaga",
      english_translation: "Good morning",
      part_of_speech: "Interjection / Greeting",
      example_use: "Mayap a abak kekayu ngan! (Good morning to all of you!)",
      category_id: "cat_1",
      submitted_by: "usr_101",
      status: "APPROVED",
      created_at: "2023-05-10"
    },
    {
      entry_id: "ENT-412",
      kapampangan_word: "Maimpis",
      tagalog_translation: "Manipis",
      english_translation: "Thin / Slender",
      part_of_speech: "Adjective",
      example_use: "Maimpis ya ing papel a ini.",
      category_id: "cat_2",
      submitted_by: "usr_102",
      status: "APPROVED",
      created_at: "2023-05-12"
    },
    {
      entry_id: "ENT-003",
      kapampangan_word: "Komusta ka?",
      tagalog_translation: "Kumusta ka?",
      english_translation: "How are you?",
      part_of_speech: "Greeting",
      example_use: "Komusta ka na, kaluguran?",
      category_id: "cat_1",
      submitted_by: "usr_101",
      status: "APPROVED",
      created_at: "2023-05-14"
    },
    {
      entry_id: "ENT-004",
      kapampangan_word: "Dakal a Salamat",
      tagalog_translation: "Maraming Salamat",
      english_translation: "Thank you very much",
      part_of_speech: "Expression",
      example_use: "Dakal a salamat king saup mo.",
      category_id: "cat_1",
      submitted_by: "usr_103",
      status: "APPROVED",
      created_at: "2023-05-15"
    },
    {
      entry_id: "ENT-005",
      kapampangan_word: "Mangan",
      tagalog_translation: "Kain",
      english_translation: "Eat",
      part_of_speech: "Verb",
      example_use: "Mangan tamu! (Kain tayo!)",
      category_id: "cat_3",
      submitted_by: "usr_101",
      status: "APPROVED",
      created_at: "2023-05-16"
    }
  ],
  audio_pronunciations: [
    {
      audio_id: "aud_01",
      entry_id: "ENT-001",
      recorded_by: "usr_101",
      audio_file_url: "synth",
      duration_seconds: 2,
      upvotes_count: 24,
      is_primary: true,
      created_at: "2023-05-10"
    },
    {
      audio_id: "aud_02",
      entry_id: "ENT-412",
      recorded_by: "usr_102",
      audio_file_url: "synth",
      duration_seconds: 1.5,
      upvotes_count: 15,
      is_primary: true,
      created_at: "2023-05-12"
    }
  ],
  leaderboards: [
    { leaderboard_id: "lb_1", user_id: "usr_104", full_name: "Juan Dela Cruz", timeframe: "Weekly", total_points: 1450, rank_position: 1, municipality: "Angeles" },
    { leaderboard_id: "lb_2", user_id: "usr_101", full_name: "Emmanuel Polita D.", timeframe: "Weekly", total_points: 1280, rank_position: 2, municipality: "San Fernando" },
    { leaderboard_id: "lb_3", user_id: "usr_102", full_name: "Maria Cruz", timeframe: "Weekly", total_points: 1120, rank_position: 3, municipality: "Guagua" },
    { leaderboard_id: "lb_4", user_id: "usr_105", full_name: "Mark Santos", timeframe: "Weekly", total_points: 980, rank_position: 4, municipality: "Mabalacat" },
    { leaderboard_id: "lb_5", user_id: "usr_106", full_name: "Ana Lazaro", timeframe: "Weekly", total_points: 850, rank_position: 5, municipality: "Lubao" }
  ],
  community_validations: [
    {
      validation_id: "post_01",
      user_id: "usr_102",
      user_name: "Maria Cruz",
      user_initials: "MC",
      user_location: "Guagua",
      voted_at: "Today, 08:30 AM",
      tag: "Translation Correction",
      target_type: "VOCAB_ENTRY",
      target_id: "ENT-412",
      entry_word: "Maimpis",
      entry_desc: "Thin / Slender",
      feedback_note: "Can 'Maimpis' also be used when describing paper sheets, or is it strictly reserved for physical body shapes or fabrics in traditional Kapampangan?",
      upvotes: 14,
      downvotes: 1
    },
    {
      validation_id: "post_02",
      user_id: "usr_101",
      user_name: "Emmanuel Polita D.",
      user_initials: "EP",
      user_location: "San Fernando",
      voted_at: "Yesterday, 04:15 PM",
      tag: "Pronunciation",
      target_type: "AUDIO_RECORDING",
      target_id: "ENT-001",
      entry_word: "Mayap a Abak",
      entry_desc: "Good morning",
      feedback_note: "Noticeable difference in the audio clip pitch for 'Abak'. The emphasis seems heavier on the second syllable when spoken in San Fernando compared to Angeles dialect.",
      upvotes: 28,
      downvotes: 2,
      is_current_user: true
    }
  ],
  user_practice_logs: [],
  engagement_events: [],
  learned_vocabulary_ids: []
};

function loadAppState() {
  const saved = localStorage.getItem('amanung_siswan_db_web');
  if (saved) {
    try { return JSON.parse(saved); } catch(e) { console.error("Database load error:", e); }
  }
  return DEFAULT_DATA;
}

function saveAppState() {
  localStorage.setItem('amanung_siswan_db_web', JSON.stringify(appState));
}

let appState = loadAppState();

function ensureEngagementState() {
  if (!Array.isArray(appState.engagement_events)) appState.engagement_events = [];
  if (!Array.isArray(appState.learned_vocabulary_ids)) appState.learned_vocabulary_ids = [];
  if (Array.isArray(appState.community_validations)) {
    appState.community_validations.forEach(post => {
      if (!Array.isArray(post.votes_by_user)) post.votes_by_user = [];
      if (post.user_voted && !post.votes_by_user.some(vote => vote.user_id === appState.users.user_id)) {
        post.votes_by_user.push({ user_id: appState.users.user_id, type: post.user_voted });
      }
      delete post.user_voted;
    });
  }
}

function getLocalDateKey() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function isVerifiedExpert(user = appState.users) {
  const role = String(user.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  return role === 'EXPERT' || role === 'VERIFIED_EXPERT' || user.is_verified_expert === true;
}

function canReviewCommunityContributions(user = appState.users) {
  const role = String(user.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  return isVerifiedExpert(user) || role === 'MODERATOR' || role === 'ADMIN';
}

function recordEngagementEvent({
  userId = appState.users.user_id,
  userName,
  municipality,
  actorUserId = null,
  eventType,
  sourceId,
  points = 0,
  description,
  dailyLimit = 0
}) {
  if (!userId || !eventType || !sourceId) {
    throw new Error('Engagement events require a user, event type, and source.');
  }
  if (!Number.isInteger(points) || points < 0) {
    throw new RangeError('Engagement points must be a non-negative integer.');
  }

  ensureEngagementState();
  const eventId = `${eventType}:${userId}:${sourceId}`;
  if (appState.engagement_events.some(event => event.event_id === eventId)) return false;

  const date = getLocalDateKey();
  if (dailyLimit > 0) {
    const dailyCount = appState.engagement_events.filter(event =>
      event.user_id === userId && event.event_type === eventType && event.date === date
    ).length;
    if (dailyCount >= dailyLimit) return false;
  }

  const existingUser = appState.leaderboards.find(entry => entry.user_id === userId);
  const currentUser = userId === appState.users.user_id ? appState.users : null;
  const event = {
    event_id: eventId,
    user_id: userId,
    user_name: userName || (currentUser && currentUser.full_name) || (existingUser && existingUser.full_name) || 'Community member',
    municipality: municipality || (currentUser && currentUser.municipality) || (existingUser && existingUser.municipality) || '',
    actor_user_id: actorUserId,
    event_type: eventType,
    source_id: sourceId,
    points,
    description: description || '',
    date,
    created_at: new Date().toISOString()
  };
  appState.engagement_events.push(event);

  if (points > 0) {
    let leaderboardEntry = existingUser;
    if (!leaderboardEntry) {
      leaderboardEntry = {
        leaderboard_id: `lb_${userId}`,
        user_id: userId,
        full_name: event.user_name,
        timeframe: 'Weekly',
        total_points: 0,
        rank_position: appState.leaderboards.length + 1,
        municipality: event.municipality
      };
      appState.leaderboards.push(leaderboardEntry);
    }

    leaderboardEntry.total_points = (Number(leaderboardEntry.total_points) || 0) + points;
    appState.leaderboards.sort((a, b) => (Number(b.total_points) || 0) - (Number(a.total_points) || 0));
    appState.leaderboards.forEach((entry, index) => {
      entry.rank_position = index + 1;
    });
  }

  saveAppState();
  return true;
}

function getEngagementPoints(userId = appState.users.user_id) {
  const entry = appState.leaderboards.find(item => item.user_id === userId);
  return entry ? Number(entry.total_points) || 0 : 0;
}

function getUserEngagementEvents(userId = appState.users.user_id) {
  ensureEngagementState();
  return appState.engagement_events
    .filter(event => event.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

ensureEngagementState();
let currentTab = document.body.dataset.page || 'home';

const APP_PAGE_ROUTES = {
  home: 'index.html',
  learn: 'vocabulary.html',
  forum: 'forum.html',
  leaderboards: 'leaderboard.html',
  profile: 'profile.html'
};

const APP_PAGE_SCRIPTS = {
  home: 'js/home.js',
  learn: 'js/vocabulary.js',
  forum: 'js/forum.js',
  leaderboards: 'js/leaderboard.js',
  profile: 'js/profile.js'
};

/* ==========================================================================
   2. LOGIN & REGISTER AUTH INTEGRATION HOOK
   ========================================================================== */
window.amanungSiswanLogin = window.setLoggedInUser = function(userData) {
  if (!userData) return;
  appState.users = { ...appState.users, ...userData };
  
  const fn = appState.users.first_name || "User";
  const mn = appState.users.middle_name ? appState.users.middle_name + " " : "";
  const ln = appState.users.last_name || "";
  const ext = appState.users.name_extension ? " " + appState.users.name_extension : "";
  appState.users.full_name = `${fn} ${mn}${ln}${ext}`.trim();

  const meLb = appState.leaderboards.find(l => l.user_id === appState.users.user_id);
  if (meLb) {
    meLb.full_name = appState.users.full_name;
    meLb.municipality = appState.users.municipality || "San Fernando";
    meLb.barangay = appState.users.barangay || "Not specified";
  }

  saveAppState();
  renderSidebarUser();
  renderScreen();
  showToast("Session synced: " + appState.users.full_name);
};

function testExternalLogin() {
  window.amanungSiswanLogin({
    user_id: "usr_" + Math.floor(Math.random() * 1000),
    first_name: "Juan",
    middle_name: "Crisostomo",
    last_name: "Ibarra",
    name_extension: "",
    email: "juan.ibarra@kapampangan.ph",
    municipality: "Angeles",
    barangay: "Not specified",
    role: "LEARNER",
    age_group: "18-24"
  });
}

/* ==========================================================================
   3. NAVIGATION & VIEW RENDER ENGINE
   ========================================================================== */
function switchTab(tabName) {
  const targetPage = APP_PAGE_ROUTES[tabName];
  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  if (targetPage && currentPage !== targetPage) {
    window.location.href = targetPage;
    return;
  }

  currentTab = tabName;
  
  document.querySelectorAll('.side-nav-item').forEach(btn => {
    btn.classList.remove('text-brand-accent', 'bg-brand-card', 'border', 'border-brand-accent/20');
    btn.classList.add('text-slate-400');
  });
  const activeSide = document.getElementById(`side-nav-${tabName}`);
  if (activeSide) {
    activeSide.classList.remove('text-slate-400');
    activeSide.classList.add('text-brand-accent', 'bg-brand-card', 'border', 'border-brand-accent/20');
  }

  document.querySelectorAll('.mob-nav-item').forEach(btn => {
    btn.classList.remove('text-brand-accent');
    btn.classList.add('text-slate-400');
  });
  const activeMob = document.getElementById(`mob-nav-${tabName}`);
  if (activeMob) {
    activeMob.classList.remove('text-slate-400');
    activeMob.classList.add('text-brand-accent');
  }

  renderScreen();
}

function renderSidebarUser() {
  const u = appState.users;
  const initials = `${(u.first_name || 'E')[0]}${(u.last_name || 'P')[0]}`;
  const container = document.getElementById('sidebarUserCard');
  if (container) {
    container.innerHTML = `
      <div class="w-10 h-10 rounded-full border border-brand-accent flex items-center justify-center bg-slate-900 text-brand-accent font-black text-sm shrink-0">
        ${initials}
      </div>
      <div class="overflow-hidden">
        <h4 class="text-xs font-bold text-white truncate">${u.full_name}</h4>
        <p class="text-[10px] text-slate-400 truncate">📍 ${u.barangay || 'Not specified'}, ${u.municipality}</p>
      </div>
    `;
  }
}

function renderScreen() {
  const main = document.getElementById('appContent');
  if (!main) throw new Error('The app content container is missing.');
  const renderer = window.APP_PAGE_RENDERER;
  if (typeof renderer !== 'function') throw new Error('The page renderer has not loaded.');
  main.scrollTop = 0;
  main.innerHTML = renderer();
}

function playAudio(text) {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    utterance.pitch = 1.0;
    utterance.lang = 'es-ES';
    window.speechSynthesis.speak(utterance);
  } else {
    alertModal("Playing Audio", `Simulating audio playback for: "${text}"`);
  }
}

function closeModal() {
  document.getElementById('modalOverlay').classList.add('hidden');
}

function alertModal(title, message) {
  const overlay = document.getElementById('modalOverlay');
  const body = document.getElementById('modalBody');
  body.innerHTML = `
    <div class="text-center p-2">
      <h3 class="text-lg font-bold text-white mb-2">${title}</h3>
      <p class="text-xs text-slate-300 mb-4 leading-relaxed">${message}</p>
      <button onclick="closeModal()" class="w-full py-2.5 bg-brand-accent text-slate-950 font-bold rounded-xl text-xs">Got it</button>
    </div>
  `;
  overlay.classList.remove('hidden');
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.className = 'fixed top-14 left-1/2 -translate-x-1/2 bg-brand-accent text-slate-950 text-xs font-bold px-4 py-2 rounded-full shadow-2xl z-50 animate-bounce';
  toast.innerText = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

/* ==========================================================================
   6. PWA SERVICE WORKER INITIALIZATION
   ========================================================================== */
let deferredPrompt;

function initPWA() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('ServiceWorker registered:', reg.scope))
      .catch(err => console.error('ServiceWorker failed:', err));
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.classList.remove('hidden');
  });
}

function installPWA() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => {
      deferredPrompt = null;
      const btn = document.getElementById('pwaInstallBtn');
      if (btn) btn.classList.add('hidden');
    });
  }
}

function initializeApp() {
  initPWA();
  renderSidebarUser();
  switchTab(currentTab);
}

function loadPageScript() {
  const source = APP_PAGE_SCRIPTS[currentTab];
  if (!source) throw new Error('No page script is registered for: ' + currentTab);

  const pageScript = document.createElement('script');
  pageScript.src = source;
  pageScript.onload = initializeApp;
  pageScript.onerror = event => {
    console.error('Could not load page script: ' + source, event);
    const main = document.getElementById('appContent');
    if (main) main.textContent = 'Could not load this page. Please reload and try again.';
  };
  document.head.appendChild(pageScript);
}

loadPageScript();
