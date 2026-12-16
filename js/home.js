function renderHomeScreen() {
  const u = appState.users;
  const s = appState.user_streaks;
  const p = appState.user_pets;
  const wotd = appState.vocabulary_entries[0];
  const engagementPoints = getEngagementPoints();
  const nextMilestone = (Math.floor(engagementPoints / 500) + 1) * 500;
  const milestoneProgress = Math.min(100, ((engagementPoints - (nextMilestone - 500)) / 500) * 100);
  const userEvents = getUserEngagementEvents();
  const recentAchievements = userEvents.filter(event => event.points > 0).slice(0, 3);
  const reviewCount = userEvents.filter(event => event.event_type === 'forum_review').length;
  const activityLabels = {
    practice_correct: 'Correct practice answer',
    vocabulary_milestone: 'Vocabulary learning milestone',
    community_note: 'Helpful forum note',
    learning_sentence: 'Example sentence shared',
    expert_feedback: 'Expert feedback shared',
    expert_endorsement: 'Expert endorsement received',
    community_event_approved: 'Community support approved'
  };
  const role = String(appState.users.role || '').trim().toUpperCase();
  const roleGuidance = isVerifiedExpert()
    ? 'Expert feedback earns points once per day. Your verified upvote can also recognize a contributor.'
    : role === 'COMMUNITY'
      ? 'Share helpful feedback, submit example sentences, and send event or sponsorship support for manual review.'
      : 'Practice, learn three unique words, and share a useful forum note or example sentence to earn recognition.';

  return `
    <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 bg-brand-dark p-6 rounded-3xl border border-slate-800">
      <div class="flex items-center gap-4">
        <div class="w-16 h-16 rounded-full border-2 border-brand-accent flex items-center justify-center bg-slate-900 text-brand-accent font-black text-2xl shadow-lg shrink-0">
          ${(u.first_name||'E')[0]}${(u.last_name||'P')[0]}
        </div>
        <div>
          <div class="flex items-center gap-2">
            <h1 class="text-xl md:text-2xl font-black text-white">${u.full_name}</h1>
            <i class="fa-solid fa-circle-check text-brand-accent text-base"></i>
          </div>
          <p class="text-xs text-slate-400">${u.email} • <span class="text-brand-accent font-semibold">${u.role}</span></p>
        </div>
      </div>

      <div class="flex items-center gap-3 w-full md:w-auto">
        <a href="profile.html" class="flex-1 md:flex-initial px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition text-center">
          <i class="fa-solid fa-user-gear mr-1.5"></i> Profile Settings
        </a>
        <button onclick="startPracticeSession()" class="flex-1 md:flex-initial px-5 py-2.5 rounded-xl bg-brand-accent hover:bg-brand-accentHover text-slate-950 text-xs font-black transition flex items-center justify-center gap-2">
          <i class="fa-solid fa-play text-xs"></i> Start Practice
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="space-y-6">
        <div class="bg-brand-card rounded-2xl p-5 border border-slate-800 shadow-md">
          <div class="flex items-center justify-between mb-4">
            <div class="flex items-center gap-3">
              <div class="w-12 h-12 rounded-full bg-brand-orange/10 flex items-center justify-center text-brand-orange text-xl">
                <i class="fa-solid fa-fire animate-pulse-subtle"></i>
              </div>
              <div>
                <h3 class="font-extrabold text-white text-lg">${s.current_streak} Days Streak</h3>
                <p class="text-xs text-slate-400">Longest: ${s.longest_streak}d | Freezes: ${s.streak_freezes_left}</p>
              </div>
            </div>
            <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold border border-emerald-500/30">
              ${s.status}
            </span>
          </div>
          <p class="text-[11px] text-slate-400 border-t border-slate-800/80 pt-3 flex justify-between">
            <span>Last active date</span>
            <span class="text-slate-300 font-medium">${s.last_activity_date}</span>
          </p>
        </div>

        <div class="bg-gradient-to-br from-brand-orange to-amber-600 rounded-2xl p-5 text-white shadow-lg relative overflow-hidden">
          <span class="text-[10px] uppercase tracking-wider font-extrabold text-amber-200 bg-black/20 px-2.5 py-1 rounded-md">
            STREAK COMPANION PET
          </span>
          <div class="flex justify-between items-center mt-3">
            <div>
              <h3 class="text-xl font-black">${p.pet_name}</h3>
              <p class="text-xs text-amber-100 font-medium mt-0.5">${p.evolution_stage} • ${p.pet_type}</p>
              <div class="mt-3 inline-block bg-emerald-950/70 border border-emerald-400/40 text-emerald-300 text-xs font-bold px-2.5 py-1 rounded-full">
                Health: ${p.health_status}
              </div>
            </div>
            <div class="w-20 h-20 bg-black/20 rounded-2xl flex items-center justify-center text-4xl text-amber-100 shadow-inner">
              <i class="fa-solid fa-cow"></i>
            </div>
          </div>
        </div>
      </div>

      <div class="md:col-span-2">
        <div class="bg-brand-card rounded-2xl p-6 border border-slate-800 shadow-md h-full flex flex-col justify-between">
          <div>
            <div class="flex justify-between items-center mb-4">
              <span class="bg-brand-accent text-slate-950 text-xs font-black px-3 py-1 rounded-md">
                WORD OF THE DAY
              </span>
              <button onclick="playAudio('${wotd.kapampangan_word}')" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-brand-accent text-xs font-bold flex items-center gap-2 transition">
                <i class="fa-solid fa-volume-high"></i> Listen Pronunciation
              </button>
            </div>

            <h2 class="text-3xl font-black text-brand-accent font-serif mb-1">"${wotd.kapampangan_word}"</h2>
            <p class="text-xs text-slate-400 mb-6">Part of Speech: ${wotd.part_of_speech}</p>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              <div class="bg-brand-dark p-4 rounded-xl border border-slate-800">
                <span class="text-[10px] uppercase text-slate-400 block mb-1 font-semibold">ENGLISH TRANSLATION</span>
                <p class="text-base font-bold text-white">${wotd.english_translation}</p>
              </div>
              <div class="bg-brand-dark p-4 rounded-xl border border-slate-800">
                <span class="text-[10px] uppercase text-slate-400 block mb-1 font-semibold">KAPAMPANGAN TRANSLATION</span>
                <p class="text-base font-bold text-white">${wotd.kapampangan_word}</p>
              </div>
            </div>

            <div class="bg-slate-900/60 p-4 rounded-xl border border-slate-800/80">
              <span class="text-[10px] text-slate-500 uppercase font-bold block mb-1">EXAMPLE USAGE</span>
              <p class="text-sm italic text-slate-300">"${wotd.example_use}"</p>
            </div>
          </div>

          <div class="mt-6 pt-4 border-t border-slate-800/80 flex justify-between items-center">
            <span class="text-xs text-slate-400">Want to test your vocabulary skills?</span>
            <button onclick="startPracticeSession()" class="text-xs font-bold text-brand-accent hover:underline">
              Take Practice Quiz →
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-6">
      <section class="lg:col-span-2 bg-brand-card rounded-2xl p-5 border border-slate-800 shadow-md">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <span class="text-[10px] uppercase tracking-wider text-brand-accent font-extrabold">ENGAGEMENT & ACHIEVEMENTS</span>
            <h2 class="text-lg font-black text-white mt-1">Your community progress</h2>
            <p class="text-xs text-slate-400 mt-1">Points recognize useful effort; they are not money or a game score.</p>
          </div>
          <div class="shrink-0 rounded-xl bg-brand-dark border border-brand-accent/20 px-4 py-2 text-right">
            <strong class="block text-xl text-brand-accent">${engagementPoints.toLocaleString()}</strong>
            <span class="text-[9px] uppercase tracking-wide text-slate-400 font-bold">Achievement points</span>
          </div>
        </div>

        <div class="mt-5">
          <div class="flex justify-between items-center text-[10px] mb-2">
            <span class="text-slate-400">Next recognition milestone</span>
            <span class="text-slate-300 font-bold">${nextMilestone.toLocaleString()} points</span>
          </div>
          <div class="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div class="h-full rounded-full bg-brand-accent transition-all" style="width: ${milestoneProgress}%"></div>
          </div>
          <p class="text-[10px] text-slate-500 mt-2">${Math.max(0, nextMilestone - engagementPoints)} points to go</p>
        </div>

        <div class="grid grid-cols-2 gap-3 mt-4">
          <div class="bg-brand-dark rounded-xl p-3 border border-slate-800">
            <span class="text-[9px] uppercase text-slate-500 font-bold">WORDS MARKED LEARNED</span>
            <strong class="block text-lg text-white mt-1">${appState.learned_vocabulary_ids.length}</strong>
          </div>
          <div class="bg-brand-dark rounded-xl p-3 border border-slate-800">
            <span class="text-[9px] uppercase text-slate-500 font-bold">HELPFUL REVIEWS</span>
            <strong class="block text-lg text-white mt-1">${reviewCount}</strong>
          </div>
        </div>

        <div class="mt-5 pt-4 border-t border-slate-800">
          <h3 class="text-xs font-bold text-slate-300 mb-3">Recent achievements</h3>
          ${recentAchievements.length ? `
            <div class="space-y-2">
              ${recentAchievements.map(event => `
                <div class="flex justify-between items-center gap-3 text-xs">
                  <span class="text-slate-300 truncate">${activityLabels[event.event_type] || 'Community contribution'}</span>
                  <span class="text-emerald-400 font-bold shrink-0">+${event.points} pts</span>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-[11px] text-slate-500">Complete a practice quiz or mark vocabulary words learned to begin your activity history.</p>'}
        </div>
      </section>

      <aside class="bg-brand-dark rounded-2xl p-5 border border-slate-800">
        <span class="text-[10px] uppercase tracking-wider text-slate-500 font-extrabold">WAYS TO CONTRIBUTE</span>
        <h2 class="text-base font-black text-white mt-1">Small actions matter</h2>
        <p class="text-[11px] text-slate-400 mt-2 leading-relaxed">${roleGuidance}</p>
        <ul class="mt-4 space-y-2 text-[10px] text-slate-300">
          <li class="flex justify-between gap-2"><span>Correct daily practice</span><strong class="text-brand-accent">+50</strong></li>
          <li class="flex justify-between gap-2"><span>Every 3 unique words learned</span><strong class="text-brand-accent">+10</strong></li>
          <li class="flex justify-between gap-2"><span>First helpful note each day</span><strong class="text-brand-accent">+8</strong></li>
          <li class="flex justify-between gap-2"><span>Example sentence each day</span><strong class="text-brand-accent">+12</strong></li>
          <li class="flex justify-between gap-2"><span>Expert feedback each day</span><strong class="text-brand-accent">+15</strong></li>
          <li class="flex justify-between gap-2"><span>Verified expert endorsement</span><strong class="text-brand-accent">+5</strong></li>
          <li class="flex justify-between gap-2"><span>Approved event/sponsor support</span><strong class="text-brand-accent">+20</strong></li>
        </ul>
        <p class="text-[10px] text-slate-500 mt-4 pt-3 border-t border-slate-800">Event and sponsorship support is recorded only after a moderator or expert reviews it.</p>
      </aside>
    </div>
  `;
}

function startPracticeSession() {
  const vocab = appState.vocabulary_entries[0];
  const overlay = document.getElementById('modalOverlay');
  const body = document.getElementById('modalBody');

  body.innerHTML = `
    <div class="text-center">
      <div class="inline-flex p-3 bg-amber-500/10 text-brand-accent rounded-full mb-3">
        <i class="fa-solid fa-graduation-cap text-2xl"></i>
      </div>
      <h3 class="text-lg font-black text-white">Daily Practice Challenge</h3>
      <p class="text-xs text-slate-400 mt-1">Select the correct English translation for:</p>
      
      <div class="my-4 p-4 bg-brand-dark rounded-xl border border-slate-700">
        <span class="text-2xl font-bold font-serif text-brand-accent">"${vocab.kapampangan_word}"</span>
      </div>

      <div class="space-y-2 text-xs font-bold">
        <button onclick="submitQuizAnswer(true, '${vocab.entry_id}')" class="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition text-left flex justify-between items-center">
          <span>A) Good morning</span>
          <i class="fa-solid fa-chevron-right text-slate-500 text-xs"></i>
        </button>
        <button onclick="submitQuizAnswer(false, '${vocab.entry_id}')" class="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition text-left flex justify-between items-center">
          <span>B) Good evening</span>
          <i class="fa-solid fa-chevron-right text-slate-500 text-xs"></i>
        </button>
        <button onclick="submitQuizAnswer(false, '${vocab.entry_id}')" class="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition text-left flex justify-between items-center">
          <span>C) Thank you very much</span>
          <i class="fa-solid fa-chevron-right text-slate-500 text-xs"></i>
        </button>
      </div>

      <button onclick="closeModal()" class="mt-4 text-xs text-slate-400 hover:text-white">Cancel</button>
    </div>
  `;
  overlay.classList.remove('hidden');
}

function submitQuizAnswer(isCorrect, entryId) {
  const logId = "log_" + Date.now();
  appState.user_practice_logs.push({
    log_id: logId,
    user_id: appState.users.user_id,
    entry_id: entryId,
    is_correct: isCorrect,
    practice_type: "FLASHCARD_QUIZ",
    practiced_at: new Date().toISOString()
  });

  if (isCorrect) {
    const pointsAwarded = recordEngagementEvent({
      eventType: 'practice_correct',
      sourceId: logId,
      points: 50,
      description: 'Correct daily practice answer',
      dailyLimit: 1
    });
    if (pointsAwarded) {
      appState.user_streaks.current_streak += 1;
      if (appState.user_streaks.current_streak > appState.user_streaks.longest_streak) {
        appState.user_streaks.longest_streak = appState.user_streaks.current_streak;
      }
    }
    saveAppState();
    closeModal();
    alertModal(
      "🎉 Excellent!",
      pointsAwarded
        ? "Correct answer! +50 achievement points added to your leaderboard score."
        : "Correct answer! Your practice was recorded; you already earned today's practice points."
    );
    renderScreen();
  } else {
    saveAppState();
    closeModal();
    alertModal("❌ Incorrect", "Try again to sharpen your Kapampangan vocabulary!");
  }
}

window.APP_PAGE_RENDERER = renderHomeScreen;
