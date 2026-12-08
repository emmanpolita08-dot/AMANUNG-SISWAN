const ROOMS_STORAGE_KEY = 'amanung_siswan_rooms_v1';
const APP_STATE_KEY = 'amanung_siswan_db_web';
const MAX_ROOM_MEMBERS = 30;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function readAppState() {
  const saved = localStorage.getItem(APP_STATE_KEY);
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch (error) {
    console.error('Could not read the saved Amanung Siswan profile.', error);
    throw new Error('Hindi mabasa ang naka-save na profile. Ayusin muna ang browser data bago buksan ang rooms.');
  }
}

function toRoomUser(user) {
  if (!user || !user.user_id) return null;
  const name = user.full_name || user.user_name || user.name;
  if (!name) return null;
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return {
    id: String(user.user_id),
    name,
    initials: initials || 'U',
    municipality: user.municipality || user.user_location || 'Pampanga'
  };
}

function getRoomOwners(appState) {
  const owners = new Map();
  const addUser = user => {
    const roomUser = toRoomUser(user);
    if (roomUser && !owners.has(roomUser.id)) owners.set(roomUser.id, roomUser);
  };

  addUser(appState && appState.users);
  (appState && Array.isArray(appState.leaderboards) ? appState.leaderboards : []).forEach(addUser);
  (appState && Array.isArray(appState.community_validations) ? appState.community_validations : []).forEach(addUser);

  if (!owners.size) {
    [
      { user_id: 'usr_101', full_name: 'Emmanuel Polita D.', municipality: 'San Fernando' },
      { user_id: 'usr_102', full_name: 'Maria Cruz', municipality: 'Guagua' },
      { user_id: 'usr_104', full_name: 'Juan Dela Cruz', municipality: 'Angeles' },
      { user_id: 'usr_105', full_name: 'Mark Santos', municipality: 'Mabalacat' },
      { user_id: 'usr_106', full_name: 'Ana Lazaro', municipality: 'Lubao' }
    ].forEach(addUser);
  }

  return [...owners.values()];
}

function readSavedRooms() {
  const saved = localStorage.getItem(ROOMS_STORAGE_KEY);
  if (!saved) return [];
  try {
    const rooms = JSON.parse(saved);
    if (!Array.isArray(rooms)) throw new Error('Expected a list of rooms.');
    return rooms;
  } catch (error) {
    console.error('Could not read saved voice rooms.', error);
    throw new Error('Hindi mabasa ang naka-save na voice rooms. Hindi binago ang datos para maiwasan ang pag-overwrite.');
  }
}

function uniqueMembers(members, roomOwner) {
  const byId = new Map();
  if (Array.isArray(members)) {
    members.forEach(member => {
      if (!member || typeof member.id !== 'string' || typeof member.name !== 'string') return;
      if (!byId.has(member.id)) {
        byId.set(member.id, {
          id: member.id,
          name: member.name,
          initials: member.initials || member.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(),
          municipality: member.municipality || 'Pampanga',
          isHost: member.id === roomOwner.id || Boolean(member.isHost),
          isOnSlot: member.isOnSlot !== false,
          isMuted: Boolean(member.isMuted),
          isSpeaking: Boolean(member.isSpeaking),
          joinedAfter: Number.isInteger(member.joinedAfter) ? member.joinedAfter : 0
        });
      }
    });
  }
  return [...byId.values()].slice(0, MAX_ROOM_MEMBERS);
}

function getOrCreateRooms() {
  const appState = readAppState();
  const owners = getRoomOwners(appState);
  const savedRooms = readSavedRooms();
  const roomByOwner = new Map();

  savedRooms.forEach(room => {
    if (room && typeof room.ownerId === 'string' && !roomByOwner.has(room.ownerId)) {
      roomByOwner.set(room.ownerId, room);
    }
  });

  const rooms = owners.map(owner => {
    const existing = roomByOwner.get(owner.id);
    const members = existing
      ? uniqueMembers(existing.members, owner)
      : [{
          ...owner,
          isHost: true,
          isOnSlot: true,
          isMuted: false,
          isSpeaking: false
        }];
    return {
      roomId: `room-${encodeURIComponent(owner.id)}`,
      ownerId: owner.id,
      ownerName: owner.name,
      municipality: owner.municipality,
      comments: existing && Array.isArray(existing.comments) ? existing.comments : [],
      members
    };
  });

  localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
  return rooms;
}

function renderRooms() {
  const container = document.getElementById('roomsGrid');
  const error = document.getElementById('roomsError');
  try {
    const rooms = getOrCreateRooms();
    const state = readAppState();
    const currentUserId = state && state.users ? String(state.users.user_id) : 'usr_101';

    container.innerHTML = rooms.map(room => {
      const isMine = room.ownerId === currentUserId;
      const count = room.members.length;
      return `
        <article class="bg-brand-card border border-slate-800 rounded-2xl p-5 flex flex-col gap-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-11 h-11 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center font-black">
                ${escapeHtml(room.ownerName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase())}
              </div>
              <div class="min-w-0">
                <h3 class="text-sm font-bold text-white truncate">${escapeHtml(room.ownerName)}'s Room</h3>
                <p class="text-[11px] text-slate-400 truncate"><i class="fa-solid fa-location-dot mr-1"></i>${escapeHtml(room.municipality)}</p>
              </div>
            </div>
            ${isMine ? '<span class="shrink-0 text-[9px] font-black text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-1 rounded-full">MY ROOM</span>' : ''}
          </div>
          <div class="flex items-center justify-between border-t border-slate-700/70 pt-3">
            <span class="text-xs text-slate-400"><i class="fa-solid fa-users text-amber-400 mr-1"></i>${count} / ${MAX_ROOM_MEMBERS} members</span>
            <button onclick="openRoom('${escapeHtml(room.roomId)}')" class="bg-amber-500 hover:bg-amber-600 text-slate-950 px-3 py-2 rounded-lg text-xs font-bold">
              Pumasok <i class="fa-solid fa-arrow-right ml-1"></i>
            </button>
          </div>
        </article>
      `;
    }).join('');
  } catch (roomError) {
    error.textContent = roomError.message;
    error.classList.remove('hidden');
  }
}

function openRoom(roomId) {
  const url = new URL('voice-room.html', window.location.href);
  url.searchParams.set('roomId', roomId);
  window.location.href = url.href;
}

document.addEventListener('DOMContentLoaded', renderRooms);
