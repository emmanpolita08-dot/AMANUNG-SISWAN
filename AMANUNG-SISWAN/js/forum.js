function renderForumScreen() {
  return `
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
      <div>
        <h1 class="text-2xl font-black text-white">Community Forum</h1>
        <p class="text-xs text-slate-400">Feedback & discussions on dialect pronunciations and vocabulary</p>
        <p class="text-[10px] text-slate-500 mt-1">Helpful notes and example sentences can earn points; event support requires expert review.</p>
      </div>
      <button onclick="openNewPostModal()" class="bg-brand-accent hover:bg-brand-accentHover text-slate-950 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow">
        <i class="fa-solid fa-plus text-xs"></i> Post Note
      </button>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${appState.community_validations.map(post => {
        const currentVote = post.votes_by_user.find(vote => vote.user_id === appState.users.user_id);
        return `
        <div class="bg-brand-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div>
            <div class="flex items-start justify-between mb-3">
              <div class="flex items-center gap-2.5">
                <div class="w-9 h-9 rounded-full ${post.is_current_user ? 'bg-brand-dark border border-brand-accent text-brand-accent' : 'bg-emerald-800 text-emerald-200'} font-bold text-xs flex items-center justify-center">
                  ${post.user_initials}
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-white">${post.user_name}</span>
                    ${post.is_current_user ? '<span class="bg-amber-500/20 text-amber-300 text-[9px] font-bold px-1.5 rounded">YOU</span>' : ''}
                  </div>
                  <p class="text-[10px] text-slate-400">📍 ${post.user_location} • ${post.voted_at}</p>
                </div>
              </div>
              <div class="flex flex-col items-end gap-1">
                <span class="bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                  ${post.tag}
                </span>
                ${post.review_status === 'PENDING' ? '<span class="text-[9px] text-amber-300 font-bold">PENDING REVIEW</span>' : ''}
              </div>
            </div>

            <div class="bg-brand-dark rounded-xl p-2.5 mb-3 flex items-center justify-between border border-slate-800">
              <div class="flex items-center gap-2 text-xs">
                <span class="text-[10px] bg-slate-800 text-slate-400 font-mono px-1.5 rounded">${post.target_id}</span>
                <span class="font-bold text-brand-accent">"${post.entry_word}"</span>
                <span class="text-slate-400 text-[11px]">(${post.entry_desc})</span>
              </div>
            </div>

            <p class="text-xs text-slate-200 leading-relaxed mb-4">
              ${post.feedback_note}
            </p>
          </div>

          <div class="flex items-center gap-2 pt-3 border-t border-slate-800/80">
            <button onclick="votePost('${post.validation_id}', 'UPVOTE')" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold ${currentVote && currentVote.type === 'UPVOTE' ? 'text-amber-400 border border-amber-400/30' : 'text-slate-300'} transition">
              <i class="fa-regular fa-thumbs-up"></i>
              <span>${post.upvotes}</span>
            </button>
            <button onclick="votePost('${post.validation_id}', 'DOWNVOTE')" class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold ${currentVote && currentVote.type === 'DOWNVOTE' ? 'text-red-400 border border-red-400/30' : 'text-slate-300'} transition">
              <i class="fa-regular fa-thumbs-down"></i>
              <span>${post.downvotes}</span>
            </button>
            ${post.review_status === 'PENDING' && canReviewCommunityContributions() && post.user_id !== appState.users.user_id ? `
              <button onclick="approveCommunityContribution('${post.validation_id}')" class="ml-auto px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-bold">
                Review & award +20
              </button>
            ` : ''}
          </div>
        </div>
      `}).join('')}
    </div>
  `;
}

function votePost(postId, type) {
  const post = appState.community_validations.find(p => p.validation_id === postId);
  if (!post) {
    showToast('That community post could not be found.');
    return;
  }
  if (type !== 'UPVOTE' && type !== 'DOWNVOTE') {
    showToast('Choose a valid vote.');
    return;
  }
  if (post.review_status === 'PENDING') {
    showToast('This contribution is waiting for expert review.');
    return;
  }

  const userId = appState.users.user_id;
  if (post.user_id === userId) {
    showToast('You cannot vote on your own post.');
    return;
  }

  if (!Array.isArray(post.votes_by_user)) post.votes_by_user = [];
  const voteIndex = post.votes_by_user.findIndex(vote => vote.user_id === userId);
  const existingVote = voteIndex >= 0 ? post.votes_by_user[voteIndex].type : null;
  let endorsementAwarded = false;

  if (existingVote === type) {
    if (type === 'UPVOTE') post.upvotes = Math.max(0, post.upvotes - 1);
    if (type === 'DOWNVOTE') post.downvotes = Math.max(0, post.downvotes - 1);
    if (voteIndex >= 0) post.votes_by_user.splice(voteIndex, 1);
  } else {
    if (existingVote === 'UPVOTE') post.upvotes = Math.max(0, post.upvotes - 1);
    if (existingVote === 'DOWNVOTE') post.downvotes = Math.max(0, post.downvotes - 1);

    if (type === 'UPVOTE') post.upvotes += 1;
    if (type === 'DOWNVOTE') post.downvotes += 1;
    if (voteIndex >= 0) {
      post.votes_by_user[voteIndex].type = type;
    } else {
      post.votes_by_user.push({ user_id: userId, type });
    }
    if (type === 'UPVOTE' && existingVote !== 'UPVOTE' && isVerifiedExpert()) {
      endorsementAwarded = recordEngagementEvent({
        userId: post.user_id,
        userName: post.user_name,
        municipality: post.user_location,
        actorUserId: userId,
        eventType: 'expert_endorsement',
        sourceId: `${post.validation_id}:${userId}`,
        points: 5,
        description: 'Received an upvote from a verified expert'
      });
    }
  }

  recordEngagementEvent({
    userId,
    eventType: 'forum_review',
    sourceId: post.validation_id,
    points: 0,
    description: 'Rated a community contribution'
  });
  saveAppState();
  renderScreen();
  if (endorsementAwarded) showToast(`${post.user_name} received +5 expert endorsement points.`);
}

function approveCommunityContribution(postId) {
  if (!canReviewCommunityContributions()) {
    showToast('Only a verified expert, moderator, or administrator can approve community support.');
    return;
  }

  const post = appState.community_validations.find(item => item.validation_id === postId);
  if (!post) {
    showToast('That community contribution could not be found.');
    return;
  }
  if (post.review_status !== 'PENDING') {
    showToast('This contribution is no longer waiting for review.');
    return;
  }
  if (post.user_id === appState.users.user_id) {
    showToast('You cannot approve your own contribution.');
    return;
  }

  post.review_status = 'APPROVED';
  post.reviewed_by = appState.users.user_id;
  post.reviewed_at = new Date().toISOString();
  const pointsAwarded = recordEngagementEvent({
    userId: post.user_id,
    userName: post.user_name,
    municipality: post.user_location,
    actorUserId: appState.users.user_id,
    eventType: 'community_event_approved',
    sourceId: post.validation_id,
    points: 20,
    description: 'Community event or sponsorship approved'
  });
  saveAppState();
  renderScreen();
  showToast(pointsAwarded
    ? `${post.user_name} received +20 community contribution points.`
    : 'Contribution approved; its points were already awarded.');
}

function openNewPostModal(preselectedEntry = '') {
  const overlay = document.getElementById('modalOverlay');
  const body = document.getElementById('modalBody');

  body.innerHTML = `
    <h3 class="text-sm font-bold text-white mb-3 flex items-center gap-2">
      <i class="fa-solid fa-pen text-brand-accent"></i> Create Discussion Note
    </h3>
    <form onsubmit="handleNewPostSubmit(event)">
      <div class="space-y-3 text-xs">
        <div>
          <label class="text-slate-400 block mb-1">Select Vocabulary Word</label>
          <select id="forum_entry_id" class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-white">
            ${appState.vocabulary_entries.map(v => `
              <option value="${v.entry_id}" ${v.entry_id === preselectedEntry ? 'selected' : ''}>${v.entry_id}: "${v.kapampangan_word}"</option>
            `).join('')}
          </select>
        </div>

        <div>
          <label class="text-slate-400 block mb-1">Discussion Category</label>
          <select id="forum_tag" class="w-full bg-brand-dark border border-slate-700 rounded-xl px-3 py-2 text-white">
            <option value="Pronunciation">Pronunciation</option>
            <option value="Translation Correction">Translation Correction</option>
            <option value="Grammar">Grammar</option>
            <option value="Example Sentence">Example Sentence</option>
            <option value="Community Event/Sponsorship">Community Event/Sponsorship</option>
          </select>
        </div>

        <div>
          <label class="text-slate-400 block mb-1">Your Note / Feedback</label>
          <textarea id="forum_content" rows="3" required placeholder="Write your observation, example sentence, or event details..." class="w-full bg-brand-dark border border-slate-700 rounded-xl p-3 text-white focus:outline-none focus:border-brand-accent"></textarea>
        </div>
        <p class="text-[10px] text-slate-500">First helpful note per day: +8. Example sentence: +12. Event/sponsorship: pending expert review.</p>

        <div class="flex gap-2 pt-2">
          <button type="button" onclick="closeModal()" class="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-bold">Cancel</button>
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-brand-accent text-slate-950 font-bold">Publish Note</button>
        </div>
      </div>
    </form>
  `;
  overlay.classList.remove('hidden');
}

function handleNewPostSubmit(e) {
  e.preventDefault();
  const entryId = document.getElementById('forum_entry_id').value;
  const tag = document.getElementById('forum_tag').value;
  const content = document.getElementById('forum_content').value.trim();
  const allowedTags = ['Pronunciation', 'Translation Correction', 'Grammar', 'Example Sentence', 'Community Event/Sponsorship'];

  const vocab = appState.vocabulary_entries.find(v => v.entry_id === entryId);
  if (!vocab) {
    showToast('Choose a valid vocabulary word for your post.');
    return;
  }
  if (!content) {
    showToast('Write a note before publishing.');
    return;
  }
  if (!allowedTags.includes(tag)) {
    showToast('Choose a valid discussion category.');
    return;
  }
  if (tag === 'Example Sentence' && content.split(/\s+/).length < 3) {
    showToast('An example sentence should contain at least three words.');
    return;
  }
  if (tag === 'Community Event/Sponsorship' && content.length < 20) {
    showToast('Add at least 20 characters describing the event or support.');
    return;
  }

  const newPost = {
    validation_id: "post_" + Date.now(),
    user_id: appState.users.user_id,
    user_name: appState.users.full_name,
    user_initials: `${(appState.users.first_name||'E')[0]}${(appState.users.last_name||'P')[0]}`,
    user_location: appState.users.municipality,
    voted_at: "Just now",
    tag: tag,
    target_type: "VOCAB_ENTRY",
    target_id: entryId,
    entry_word: vocab.kapampangan_word,
    entry_desc: vocab.english_translation,
    feedback_note: content,
    upvotes: 0,
    downvotes: 0,
    is_current_user: true,
    votes_by_user: [],
    review_status: tag === 'Community Event/Sponsorship' ? 'PENDING' : 'APPROVED'
  };

  appState.community_validations.unshift(newPost);
  let pointsAwarded = false;
  if (newPost.review_status === 'APPROVED') {
    const reward = tag === 'Example Sentence'
      ? { eventType: 'learning_sentence', points: 12, description: 'Shared an example sentence' }
      : isVerifiedExpert()
        ? { eventType: 'expert_feedback', points: 15, description: 'Shared expert feedback' }
        : { eventType: 'community_note', points: 8, description: 'Shared a helpful community note' };
    pointsAwarded = recordEngagementEvent({
      eventType: reward.eventType,
      sourceId: newPost.validation_id,
      points: reward.points,
      description: reward.description,
      dailyLimit: 1
    });
  }
  saveAppState();
  closeModal();
  switchTab('forum');
  if (newPost.review_status === 'PENDING') {
    showToast('Community event or sponsorship submitted for expert review.');
  } else if (pointsAwarded) {
    const points = tag === 'Example Sentence' ? 12 : isVerifiedExpert() ? 15 : 8;
    showToast(`Contribution published. +${points} achievement points!`);
  } else {
    showToast('Contribution published. You already earned points for this activity today.');
  }
}

window.APP_PAGE_RENDERER = renderForumScreen;
