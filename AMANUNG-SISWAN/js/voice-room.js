const MAX_SLOTS = 30;
const ROOMS_STORAGE_KEY = 'amanung_siswan_rooms_v1';
const APP_STATE_KEY = 'amanung_siswan_db_web';
const JOIN_TOKEN_PREFIX = 'amanung_room_join_';

let currentUser = null;
let activeRoom = null;
let joined = false;
let joinToken = null;
let selectedTargetSlot = null;

document.addEventListener('DOMContentLoaded', initializeRoom);

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function setRoomError(message) {
  const error = document.getElementById('roomError');
  if (error) error.textContent = message || '';
}

function readCurrentUser() {
  const saved = localStorage.getItem(APP_STATE_KEY);
  let state = {};
  if (saved) {
    try {
      state = JSON.parse(saved);
    } catch (error) {
      console.error('Could not read the saved Amanung Siswan profile.', error);
      throw new Error('Hindi mabasa ang naka-save na profile.');
    }
  }

  const user = state.users || {};
  const name = user.full_name || 'Emmanuel Polita D.';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return {
    id: String(user.user_id || 'usr_101'),
    name,
    initials: initials || 'U',
    municipality: user.municipality || 'San Fernando'
  };
}

function readRooms() {
  const saved = localStorage.getItem(ROOMS_STORAGE_KEY);
  if (!saved) throw new Error('Hindi makita ang room list. Bumalik sa Voice Rooms at subukang muli.');
  try {
    const rooms = JSON.parse(saved);
    if (!Array.isArray(rooms)) throw new Error('Expected a list of rooms.');
    return rooms;
  } catch (error) {
    console.error('Could not read saved voice rooms.', error);
    throw new Error('Hindi mabasa ang naka-save na room list.');
  }
}

function saveActiveRoom() {
  try {
    const rooms = readRooms();
    const index = rooms.findIndex(room => room.roomId === activeRoom.roomId);
    if (index < 0) throw new Error('Room no longer exists.');
    rooms[index] = activeRoom;
    localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
    updateRoomHeader();
    return true;
  } catch (error) {
    console.error('Could not save the room update.', error);
    setRoomError('Hindi na-save ang pagbabago sa room. Pakitingnan kung may space ang browser storage.');
    return false;
  }
}

function initializeRoom() {
  try {
    currentUser = readCurrentUser();
    const roomId = new URLSearchParams(window.location.search).get('roomId');
    activeRoom = readRooms().find(room => room.roomId === roomId) || null;

    if (!activeRoom) {
      document.getElementById('roomTitle').textContent = 'Room not found';
      setRoomError('Hindi makita ang room na ito. Bumalik sa listahan ng Voice Rooms.');
      return;
    }

    const isHost = currentUser.id === activeRoom.ownerId;
    document.getElementById('roomTitle').textContent = `${activeRoom.ownerName}'s Room`;
    document.getElementById('roomHostInfo').innerHTML = `Host: <strong class="text-amber-500">${escapeHtml(activeRoom.ownerName)}</strong> · ${escapeHtml(activeRoom.municipality)}`;
    document.getElementById('roomRoleBadge').textContent = isHost ? 'HOST' : 'VIEWER';
    document.getElementById('roomJoinDescription').textContent = isHost
      ? 'Bilang host, maaari mong pangasiwaan ang room at pumili ng slot.'
      : 'Viewer ka sa room na ito. Sumali o bumaba sa slot at mag-comment; host controls ay para lang sa may-ari.';
    document.getElementById('roomRoleNote').textContent = isHost
      ? 'Ikaw ang host ng room na ito.'
      : 'Viewer: maaari kang sumali o bumaba sa slot at mag-comment. Walang mic toggle o host controls.';
    document.getElementById('btnToggleMic').classList.toggle('hidden', !isHost);
    joinToken = sessionStorage.getItem(joinTokenKey());
    joined = Boolean(joinToken && findCurrentMember());

    if (joined) {
      renderJoinedRoom();
    } else {
      renderJoinPrompt();
    }
    updateRoomHeader();
  } catch (error) {
    console.error('Could not open this voice room.', error);
    setRoomError(error.message);
  }
}

function findCurrentMember() {
  return activeRoom && Array.isArray(activeRoom.members)
    ? activeRoom.members.find(member => member.id === currentUser.id)
    : null;
}

function joinTokenKey() {
  return `${JOIN_TOKEN_PREFIX}${activeRoom.roomId}`;
}

function renderJoinPrompt() {
  joined = false;
  document.getElementById('joinPrompt').classList.remove('hidden');
  document.getElementById('roomContent').classList.add('hidden');
  document.getElementById('leaveRoomBtn').classList.add('hidden');
  document.getElementById('btnToggleMic').disabled = true;
  document.getElementById('btnJoinSlot').disabled = true;
  document.getElementById('userCountText').textContent = `${activeRoom.members.length} / ${MAX_SLOTS}`;
}

function renderJoinedRoom() {
  joined = true;
  document.getElementById('joinPrompt').classList.add('hidden');
  document.getElementById('roomContent').classList.remove('hidden');
  document.getElementById('leaveRoomBtn').classList.remove('hidden');
  document.getElementById('btnToggleMic').disabled = false;
  document.getElementById('btnJoinSlot').disabled = false;
  renderSlots();
  renderComments();
}

function joinRoom() {
  if (!activeRoom || !currentUser) return;
  const members = Array.isArray(activeRoom.members) ? activeRoom.members : [];
  let member = members.find(item => item.id === currentUser.id);

  if (!member && members.length >= MAX_SLOTS) {
    setRoomError(`Puno na ang room. Hanggang ${MAX_SLOTS} members lang ang puwede.`);
    return;
  }
  if (!member) {
    const isHost = currentUser.id === activeRoom.ownerId;
    member = {
      ...currentUser,
      isHost,
      isOnSlot: isHost,
      isMuted: !isHost,
      isSpeaking: false,
      joinedAfter: (activeRoom.comments || []).length
    };
    members.push(member);
  } else {
    const isHost = currentUser.id === activeRoom.ownerId;
    member.isOnSlot = isHost;
    member.isMuted = !isHost;
    member.joinedAfter = (activeRoom.comments || []).length;
  }

  activeRoom.members = members;
  if (!saveActiveRoom()) return;

  try {
    joinToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(joinTokenKey(), joinToken);
    setRoomError('');
    renderJoinedRoom();
  } catch (error) {
    console.error('Could not start the room session.', error);
    setRoomError('Hindi masimulan ang room session. Pakitingnan ang browser storage settings.');
  }
}

function updateRoomHeader() {
  if (!activeRoom) return;
  const members = Array.isArray(activeRoom.members) ? activeRoom.members : [];
  document.getElementById('userCountText').textContent = `${members.length} / ${MAX_SLOTS}`;
}

function renderSlots() {
  const container = document.getElementById('slotsGrid');
  const members = (activeRoom.members || []).filter(member => member.isOnSlot !== false).slice(0, MAX_SLOTS);
  container.innerHTML = '';

  for (let index = 0; index < MAX_SLOTS; index++) {
    const member = members[index] || null;
    const slotId = index + 1;
    const slotCard = document.createElement('div');
    slotCard.className = `bg-brand-card border rounded-2xl p-3 flex flex-col items-center justify-between text-center relative transition hover:border-slate-700 min-h-[120px] ${
      member && member.isSpeaking ? 'is-speaking border-amber-500' : 'border-slate-800'
    }`;

    if (member) {
      const isMe = member.id === currentUser.id;
      slotCard.innerHTML = `
        ${member.id === activeRoom.ownerId ? '<span class="absolute top-2 left-2 bg-amber-500 text-slate-950 font-black text-[9px] px-1.5 py-0.5 rounded">HOST</span>' : ''}
        ${currentUser.id === activeRoom.ownerId && !isMe ? `
          <button onclick="openHostMenu(${slotId})" aria-label="Manage ${escapeHtml(member.name)}" class="absolute top-2 right-2 text-slate-400 hover:text-white p-1 text-xs">
            <i class="fa-solid fa-ellipsis-vertical"></i>
          </button>
        ` : ''}
        <div class="w-12 h-12 rounded-full ${isMe ? 'bg-amber-500 text-slate-950 font-extrabold' : 'bg-slate-800 text-slate-200'} border border-slate-700 flex items-center justify-center font-bold text-sm my-1 shadow">
          ${escapeHtml(member.initials)}
        </div>
        <div class="w-full">
          <p class="text-xs font-bold text-white truncate max-w-[100px] mx-auto">${escapeHtml(member.name)}</p>
          <span class="text-[10px] text-slate-400 block">Slot #${slotId}</span>
        </div>
        <div class="mt-1">
          ${member.isMuted
            ? '<span class="text-red-400 text-xs" title="Muted"><i class="fa-solid fa-microphone-slash"></i></span>'
            : '<span class="text-emerald-400 text-xs" title="Mic active"><i class="fa-solid fa-microphone"></i></span>'}
        </div>
      `;
    } else {
      slotCard.onclick = () => takeEmptySlot();
      slotCard.className += ' cursor-pointer hover:bg-slate-800/40 border-dashed';
      slotCard.innerHTML = `
        <div class="w-10 h-10 rounded-full border border-slate-700/60 text-slate-500 flex items-center justify-center text-sm my-auto">
          <i class="fa-solid fa-plus"></i>
        </div>
        <span class="text-[10px] text-slate-500 font-bold">Slot #${slotId} (Vacant)</span>
      `;
    }
    container.appendChild(slotCard);
  }
  updateControlButtons();
}

function takeEmptySlot() {
  if (!joined) return;
  const member = findCurrentMember();
  if (!member || member.isOnSlot !== false) return;
  member.isOnSlot = true;
  member.isMuted = false;
  if (saveActiveRoom()) renderSlots();
}

function requestOrLeaveSlot() {
  if (!joined) return;
  const member = findCurrentMember();
  if (!member) return;

  if (member.isOnSlot !== false) {
    if (member.id === activeRoom.ownerId) {
      alert('Bilang Host, hindi ka pwedeng bumaba sa Slot 1 habang bukas ang room.');
      return;
    }
    member.isOnSlot = false;
    member.isMuted = true;
    member.isSpeaking = false;
  } else {
    if ((activeRoom.members || []).filter(item => item.isOnSlot !== false).length >= MAX_SLOTS) {
      alert(`Puno na ang room. Hanggang ${MAX_SLOTS} slots lang ang puwede.`);
      return;
    }
    member.isOnSlot = true;
    member.isMuted = false;
  }

  if (saveActiveRoom()) renderSlots();
}

function toggleMyMic() {
  if (!joined) return;
  if (currentUser.id !== activeRoom.ownerId) return;
  const member = findCurrentMember();
  if (!member || member.isOnSlot === false) {
    alert('Pumasok muna sa isang slot para mag-on ng mic.');
    return;
  }
  member.isMuted = !member.isMuted;
  member.isSpeaking = false;
  if (saveActiveRoom()) renderSlots();
}

function updateControlButtons() {
  const member = findCurrentMember();
  const micButton = document.getElementById('btnToggleMic');
  const micIcon = document.getElementById('myMicIcon');
  const micText = document.getElementById('myMicText');
  const slotText = document.getElementById('btnJoinSlotText');
  if (!micButton || !member) return;

  const isHost = currentUser.id === activeRoom.ownerId;
  micButton.classList.toggle('hidden', !isHost);
  micButton.disabled = !joined || !isHost || member.isOnSlot === false;
  if (member.isOnSlot === false) {
    micIcon.className = 'fa-solid fa-microphone-slash text-slate-500';
    micText.innerText = 'Wala sa Slot';
  } else if (member.isMuted) {
    micIcon.className = 'fa-solid fa-microphone-slash text-red-400';
    micText.innerText = 'Muted';
  } else {
    micIcon.className = 'fa-solid fa-microphone text-emerald-400';
    micText.innerText = 'Unmuted';
  }
  slotText.innerText = member.isOnSlot === false ? 'Sumali sa Slot' : 'Bumaba sa Slot';
}

function openHostMenu(slotId) {
  const member = (activeRoom.members || []).filter(item => item.isOnSlot !== false)[slotId - 1];
  if (!member || member.id === currentUser.id || currentUser.id !== activeRoom.ownerId) return;
  selectedTargetSlot = member;
  document.getElementById('modalTargetName').innerText = member.name;
  document.getElementById('modalTargetInitials').innerText = member.initials;
  document.getElementById('modalTargetSlot').innerText = `Slot #${slotId}`;
  document.getElementById('hostControlModal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('hostControlModal').classList.add('hidden');
  selectedTargetSlot = null;
}

function hostMuteTargetUser() {
  if (!selectedTargetSlot || currentUser.id !== activeRoom.ownerId) return;
  selectedTargetSlot.isMuted = true;
  selectedTargetSlot.isSpeaking = false;
  if (saveActiveRoom()) renderSlots();
  closeModal();
}

function hostKickTargetUser() {
  if (!selectedTargetSlot || currentUser.id !== activeRoom.ownerId) return;
  activeRoom.members = activeRoom.members.filter(member => member.id !== selectedTargetSlot.id);
  if (saveActiveRoom()) renderSlots();
  closeModal();
}

function getVisibleComments() {
  const comments = activeRoom && Array.isArray(activeRoom.comments) ? activeRoom.comments : [];
  const member = findCurrentMember();
  if (!member) return [];
  return comments.filter(comment => comment && comment.sequence >= (member.joinedAfter || 0));
}

function renderComments() {
  const list = document.getElementById('commentsList');
  const count = document.getElementById('commentCount');
  try {
    const comments = getVisibleComments();
    count.textContent = `${comments.length} ${comments.length === 1 ? 'comment' : 'comments'}`;
    list.innerHTML = comments.length ? comments.map(comment => `
      <article class="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
        <div class="flex items-center justify-between gap-3 mb-1">
          <strong class="text-xs text-amber-300">${escapeHtml(comment.name)}</strong>
          <time class="text-[10px] text-slate-500">${escapeHtml(comment.time)}</time>
        </div>
        <p class="text-sm text-slate-200 whitespace-pre-wrap break-words">${escapeHtml(comment.text)}</p>
      </article>
    `).join('') : '<p class="text-xs text-slate-500 py-3">Wala pang comments sa pagpasok na ito.</p>';
  } catch (error) {
    list.textContent = error.message;
    count.textContent = 'Unavailable';
  }
}

function postComment(event) {
  event.preventDefault();
  if (!joined || !findCurrentMember()) {
    setRoomError('Kailangan munang pumasok sa room bago mag-comment.');
    return;
  }
  const input = document.getElementById('commentInput');
  const text = input.value.trim();
  if (!text) return;

  try {
    const comments = Array.isArray(activeRoom.comments) ? [...activeRoom.comments] : [];
    comments.push({
      sequence: comments.length,
      name: currentUser.name,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
    activeRoom.comments = comments;
    if (!saveActiveRoom()) return;
    input.value = '';
    setRoomError('');
    renderComments();
  } catch (error) {
    console.error('Could not save the room comment.', error);
    setRoomError('Hindi na-save ang comment sa browser session.');
  }
}

function clearRoomSession() {
  if (!activeRoom || !joinToken) return;
  sessionStorage.removeItem(joinTokenKey());
  if (Array.isArray(activeRoom.members)) {
    activeRoom.members = activeRoom.members.filter(member => member.id !== currentUser.id);
    saveActiveRoom();
  }
  joined = false;
  joinToken = null;
}

function leaveRoom() {
  clearRoomSession();
  window.location.href = 'voice-room.html';
}

window.addEventListener('pagehide', clearRoomSession);
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});

window.addEventListener('storage', event => {
  if (event.key !== ROOMS_STORAGE_KEY || !activeRoom) return;
  try {
    activeRoom = readRooms().find(room => room.roomId === activeRoom.roomId) || activeRoom;
    updateRoomHeader();
    if (joined) {
      renderSlots();
      renderComments();
    }
  } catch (error) {
    console.error('Could not refresh the open room.', error);
    setRoomError('Hindi ma-refresh ang room. Bumalik sa listahan at subukang muli.');
  }
});
