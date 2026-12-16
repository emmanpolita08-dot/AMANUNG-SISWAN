let profileViewMode = 'overview';

const BARANGAYS_BY_MUNICIPALITY = {
  'San Fernando': [
    'Alasas', 'Baliti', 'Bulaon', 'Calulut', 'Del Carmen', 'Dela Paz Norte',
    'Dela Paz Sur', 'Dolores', 'Juliana', 'Lara', 'Lourdes', 'Maimpis',
    'Magliman', 'Malpitic', 'Pandaras', 'Panipuan', 'Quebiawan', 'Saguin',
    'San Agustin', 'San Felipe', 'San Isidro', 'San Jose', 'San Juan',
    'San Nicolas', 'San Pedro', 'Santa Lucia', 'Santo Nino', 'Santo Rosario',
    'Sindalan', 'Telabastagan'
  ],
  'Angeles': [
    'Agapito del Rosario', 'Amsic', 'Balibago', 'Claro M. Recto', 'Cuayan',
    'Cutcut', 'Cutud', 'Lourdes North West', 'Lourdes Sur', 'Lourdes Sur East',
    'Malabanias', 'Margot', 'Mining', 'Pampang', 'Pandan', 'Pulungbulu',
    'Pulung Maragul', 'Sapangbato', 'Santa Teresita', 'Santo Rosario',
    'Santo Domingo', 'Sto. Cristo', 'Tabun', 'Virgen Delos Remedios'
  ],
  'Guagua': [
    'Bancal', 'Bancal Pugad', 'Baritang', 'Batasan', 'Betis', 'Maquiapo',
    'Natividad', 'Plaza Burgos', 'Poblacion', 'Pulungmasle', 'San Antonio',
    'San Jose', 'San Juan', 'San Matias', 'San Nicolas 1st', 'San Nicolas 2nd',
    'San Pedro', 'San Rafael', 'San Roque', 'San Vicente', 'Santa Filomena',
    'Santa Ines', 'Santa Ursula', 'Santo Cristo', 'Santo Niño'
  ],
  'Mabalacat': [
    'Atlu-Bola', 'Bundagul', 'Camachiles', 'Dapdap', 'Dau', 'Dolores',
    'Duquit', 'Lakandula', 'Mabiga', 'Mamatitang', 'Mangalit', 'Marcos Village',
    'Mawaque', 'Paralayunan', 'Poblacion', 'San Francisco', 'San Joaquin',
    'Santa Ines', 'Santa Maria', 'Sapang Biabas', 'Sapangbato', 'Tabun',
    'Xevera'
  ],
  'Lubao': [
    'Balantacan', 'Bancal', 'Calangain', 'Concepcion', 'Del Carmen',
    'Lourdes', 'Prado Siongco', 'Remedios', 'San Agustin', 'San Antonio',
    'San Francisco', 'San Isidro', 'San Jose Apunan', 'San Jose Gumi',
    'San Juan', 'San Nicolas 1st', 'San Nicolas 2nd', 'San Pablo 1st',
    'San Pablo 2nd', 'San Roque Dau', 'Santa Barbara', 'Santa Cruz',
    'Santa Catalina', 'Santa Lucia', 'Santa Teresa 1st', 'Santa Teresa 2nd',
    'Santo Cristo', 'Santo Domingo', 'Santo Tomas'
  ]
};

function getBarangayOptions(municipality, selectedBarangay) {
  const barangays = BARANGAYS_BY_MUNICIPALITY[municipality] || [];
  const extraOptions = [];

  if (selectedBarangay && selectedBarangay !== 'Not specified' && !barangays.includes(selectedBarangay)) {
    extraOptions.push(selectedBarangay);
  }

  return [
    '<option value="Not specified">Not specified</option>',
    ...[...barangays, ...extraOptions].map(barangay =>
      `<option value="${barangay}" ${barangay === selectedBarangay ? 'selected' : ''}>${barangay}</option>`
    )
  ].join('');
}

function renderProfileScreen() {
  const u = appState.users;
  const s = appState.user_streaks;
  const p = appState.user_pets;

  return `
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
      <div>
        <h1 class="text-2xl font-black text-white">Profile & Account</h1>
        <p class="text-xs text-slate-400">Manage ERD users profile and learning stats</p>
      </div>
      <div class="bg-brand-card p-1 rounded-xl flex border border-slate-800 text-xs w-full sm:w-auto">
        <button onclick="setProfileView('overview')" class="px-4 py-1.5 font-bold rounded-lg transition ${profileViewMode === 'overview' ? 'bg-brand-dark text-white shadow' : 'text-slate-400'}">Overview</button>
        <button onclick="setProfileView('edit')" class="px-4 py-1.5 font-bold rounded-lg transition ${profileViewMode === 'edit' ? 'bg-brand-dark text-white shadow' : 'text-slate-400'}">Edit Details</button>
      </div>
    </div>

    <section class="bg-brand-card rounded-2xl p-5 border border-slate-800 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 class="text-sm font-bold text-white">Appearance</h2>
        <p class="text-xs text-slate-400 mt-1">Choose the display mode for the website.</p>
      </div>
      ${getThemeToggleMarkup()}
    </section>

    ${profileViewMode === 'overview' ? `
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div class="bg-brand-card rounded-2xl p-6 border border-slate-800 text-center flex flex-col items-center justify-center">
          <div class="w-24 h-24 rounded-full border-2 border-brand-accent flex items-center justify-center bg-slate-900 text-brand-accent font-black text-3xl shadow-xl mb-4">
            ${(u.first_name||'E')[0]}${(u.last_name||'P')[0]}
          </div>
          <h2 class="text-xl font-bold text-white">${u.full_name}</h2>
          <p class="text-xs text-slate-400 mt-0.5">${u.email}</p>
          <div class="flex items-center gap-2 mt-3">
            <span class="px-3 py-1 rounded-full bg-slate-800 text-brand-accent border border-brand-accent/30 text-xs font-bold">${u.role}</span>
            <span class="px-3 py-1 rounded-full bg-slate-800 text-slate-300 text-xs font-medium">📍 ${u.barangay || 'Not specified'}, ${u.municipality}</span>
          </div>
        </div>

        <div class="md:col-span-2 space-y-6">
          <div class="profile-stats grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div class="bg-brand-card border border-slate-800 rounded-2xl p-4 text-center">
              <span class="text-[10px] text-slate-400 uppercase font-semibold">CURRENT STREAK</span>
              <p class="text-xl font-black text-white mt-1">${s.current_streak} Days</p>
            </div>
            <div class="bg-brand-card border border-slate-800 rounded-2xl p-4 text-center">
              <span class="text-[10px] text-slate-400 uppercase font-semibold">LONGEST STREAK</span>
              <p class="text-xl font-black text-white mt-1">${s.longest_streak} Days</p>
            </div>
            <div class="bg-brand-card border border-slate-800 rounded-2xl p-4 text-center">
              <span class="text-[10px] text-slate-400 uppercase font-semibold">FREEZES</span>
              <p class="text-xl font-black text-white mt-1">${s.streak_freezes_left} Left</p>
            </div>
          </div>

          <div class="bg-brand-card rounded-2xl p-6 border border-slate-800">
            <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">ERD User Table Attributes</h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div class="py-2 border-b border-slate-800">
                <span class="text-slate-400 block">First Name</span>
                <span class="font-bold text-white text-sm">${u.first_name}</span>
              </div>
              <div class="py-2 border-b border-slate-800">
                <span class="text-slate-400 block">Middle Name</span>
                <span class="font-bold text-white text-sm">${u.middle_name || 'N/A'}</span>
              </div>
              <div class="py-2 border-b border-slate-800">
                <span class="text-slate-400 block">Last Name</span>
                <span class="font-bold text-white text-sm">${u.last_name}</span>
              </div>
              <div class="py-2 border-b border-slate-800">
                <span class="text-slate-400 block">Name Extension</span>
                <span class="font-bold text-white text-sm">${u.name_extension || 'N/A'}</span>
              </div>
              <div class="py-2 border-b border-slate-800 sm:border-b-0">
                <span class="text-slate-400 block">Birthdate</span>
                <span class="font-bold text-white text-sm">${u.birthdate}</span>
              </div>
              <div class="py-2">
                <span class="text-slate-400 block">Municipality</span>
                <span class="font-bold text-white text-sm">${u.municipality}</span>
              </div>
              <div class="py-2">
                <span class="text-slate-400 block">Barangay</span>
                <span class="font-bold text-white text-sm">${u.barangay || 'Not specified'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    ` : `
      <form onsubmit="handleSaveProfile(event)" class="max-w-2xl mx-auto bg-brand-card rounded-2xl p-6 border border-slate-800 space-y-4">
        <h3 class="text-sm font-bold text-white uppercase tracking-wider mb-2">Update Account Profile</h3>
        
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="text-xs text-slate-400 block mb-1">First Name</label>
            <input type="text" id="edit_first_name" value="${u.first_name}" required class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
          </div>

          <div>
            <label class="text-xs text-slate-400 block mb-1">Middle Name</label>
            <input type="text" id="edit_middle_name" value="${u.middle_name || ''}" class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
          </div>

          <div>
            <label class="text-xs text-slate-400 block mb-1">Last Name</label>
            <input type="text" id="edit_last_name" value="${u.last_name}" required class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
          </div>

          <div>
            <label class="text-xs text-slate-400 block mb-1">Name Extension</label>
            <input type="text" id="edit_name_extension" value="${u.name_extension || ''}" class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
          </div>
        </div>

        <div>
          <label class="text-xs text-slate-400 block mb-1">Birthdate</label>
          <input type="text" id="edit_birthdate" value="${u.birthdate}" required class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
        </div>

        <div>
          <label class="text-xs text-slate-400 block mb-1">Municipality</label>
          <select id="edit_municipality" onchange="updateBarangayOptions()" class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
            <option value="San Fernando" ${u.municipality === 'San Fernando' ? 'selected' : ''}>San Fernando</option>
            <option value="Angeles" ${u.municipality === 'Angeles' ? 'selected' : ''}>Angeles</option>
            <option value="Guagua" ${u.municipality === 'Guagua' ? 'selected' : ''}>Guagua</option>
            <option value="Mabalacat" ${u.municipality === 'Mabalacat' ? 'selected' : ''}>Mabalacat</option>
            <option value="Lubao" ${u.municipality === 'Lubao' ? 'selected' : ''}>Lubao</option>
          </select>
        </div>

        <div>
          <label class="text-xs text-slate-400 block mb-1">Barangay</label>
          <select id="edit_barangay" required class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
            ${getBarangayOptions(u.municipality, u.barangay)}
          </select>
        </div>

        <div class="pt-4 flex gap-3">
          <button type="button" onclick="setProfileView('overview')" class="flex-1 bg-slate-800 text-slate-300 font-bold py-2.5 rounded-xl text-xs">
            Cancel
          </button>
          <button type="submit" class="flex-1 bg-brand-accent text-slate-950 font-bold py-2.5 rounded-xl text-xs">
            Save Changes
          </button>
        </div>
      </form>
    `}
  `;
}

function setProfileView(mode) {
  profileViewMode = mode;
  renderScreen();
}

function updateBarangayOptions() {
  const municipalitySelect = document.getElementById('edit_municipality');
  const barangaySelect = document.getElementById('edit_barangay');
  if (!municipalitySelect || !barangaySelect) return;

  barangaySelect.innerHTML = getBarangayOptions(municipalitySelect.value, 'Not specified');
}

function handleSaveProfile(e) {
  e.preventDefault();
  const fn = document.getElementById('edit_first_name').value;
  const mn = document.getElementById('edit_middle_name').value;
  const ln = document.getElementById('edit_last_name').value;
  const ext = document.getElementById('edit_name_extension').value;
  const bday = document.getElementById('edit_birthdate').value;
  const mun = document.getElementById('edit_municipality').value;
  const barangay = document.getElementById('edit_barangay').value.trim();

  appState.users.first_name = fn;
  appState.users.middle_name = mn;
  appState.users.last_name = ln;
  appState.users.name_extension = ext;
  appState.users.birthdate = bday;
  appState.users.full_name = `${fn} ${mn ? mn + ' ' : ''}${ln}${ext ? ' ' + ext : ''}`;
  appState.users.municipality = mun;
  appState.users.barangay = barangay;

  const meLb = appState.leaderboards.find(l => l.user_id === appState.users.user_id);
  if (meLb) {
    meLb.full_name = appState.users.full_name;
    meLb.municipality = mun;
    meLb.barangay = barangay;
  }

  appState.community_validations.forEach(post => {
    if (post.user_id === appState.users.user_id) {
      post.user_name = appState.users.full_name;
      post.user_location = mun;
      post.barangay = barangay;
    }
  });

  saveAppState();
  renderSidebarUser();
  profileViewMode = 'overview';
  renderScreen();
  showToast("Profile details updated successfully!");
}

window.APP_PAGE_RENDERER = renderProfileScreen;
