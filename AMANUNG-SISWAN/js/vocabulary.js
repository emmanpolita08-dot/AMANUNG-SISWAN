let activeVocabCategory = 'All Categories';

function renderLearnScreen() {
  const visibleEntries = appState.vocabulary_entries.filter(v => {
    if (activeVocabCategory === 'All Categories') return true;
    const category = appState.categories.find(c => c.category_id === v.category_id);
    return category && category.category_name === activeVocabCategory;
  });

  return `
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
      <div>
        <h1 class="text-2xl font-black text-white">Kapampangan Vocabulary</h1>
        <p class="text-xs text-slate-400">Explore words, translations, and pronunciations. Learn 3 unique words for +10 achievement points.</p>
      </div>
      <div class="w-full sm:w-72 relative">
        <i class="fa-solid fa-magnifying-glass absolute left-3 top-3 text-slate-500 text-xs"></i>
        <input type="text" id="vocabSearch" oninput="filterVocab()" placeholder="Search word or translation..." class="w-full bg-brand-card border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-brand-accent">
      </div>
    </div>

    <div class="flex gap-2 overflow-x-auto pb-3 mb-4 custom-scrollbar">
      <button onclick="setVocabCategory('All Categories')" class="px-4 py-1.5 rounded-full ${activeVocabCategory === 'All Categories' ? 'bg-brand-accent text-slate-950' : 'bg-brand-card text-slate-300 border border-slate-800'} font-bold text-xs whitespace-nowrap">All Categories</button>
      ${appState.categories.map(c => `
        <button onclick="setVocabCategory('${c.category_name}')" class="px-4 py-1.5 rounded-full ${activeVocabCategory === c.category_name ? 'bg-brand-accent text-slate-950' : 'bg-brand-card text-slate-300 border border-slate-800'} font-medium text-xs whitespace-nowrap hover:text-white">${c.category_name}</button>
      `).join('')}
    </div>

    <div id="vocabList" class="grid grid-cols-1 md:grid-cols-2 gap-4">
      ${visibleEntries.length ? visibleEntries.map(v => {
        const audio = appState.audio_pronunciations.find(a => a.entry_id === v.entry_id) || { upvotes_count: 5 };
        const isLearned = appState.learned_vocabulary_ids.includes(v.entry_id);
        return `
          <div class="bg-brand-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
            <div>
              <div class="flex justify-between items-start mb-2">
                <div>
                  <span class="text-[10px] font-mono text-slate-500 uppercase">${v.entry_id} • ${v.part_of_speech}</span>
                  <h3 class="text-xl font-bold text-brand-accent font-serif mt-0.5">${v.kapampangan_word}</h3>
                </div>
                <button onclick="playAudio('${v.kapampangan_word}')" class="w-10 h-10 rounded-xl bg-brand-accent/10 border border-brand-accent/30 text-brand-accent flex items-center justify-center hover:bg-brand-accent hover:text-slate-950 transition">
                  <i class="fa-solid fa-volume-high text-sm"></i>
                </button>
              </div>

              <div class="space-y-1 text-xs mb-3">
                <p><span class="text-slate-400">English:</span> <strong class="text-white">${v.english_translation}</strong></p>
                <p><span class="text-slate-400">Tagalog:</span> <span class="text-slate-300">${v.tagalog_translation}</span></p>
              </div>
            </div>

            <div class="pt-3 border-t border-slate-800/80 space-y-3">
              <span class="block text-slate-400 italic font-serif text-[11px]">"${v.example_use}"</span>
              <div class="flex justify-between items-center gap-2 text-xs">
                <button onclick="markVocabLearned('${v.entry_id}')" ${isLearned ? 'disabled' : ''} class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${isLearned ? 'bg-emerald-500/10 text-emerald-300 cursor-default' : 'bg-brand-accent/10 text-brand-accent hover:bg-brand-accent hover:text-slate-950'} transition text-[10px] font-bold">
                  <i class="fa-solid ${isLearned ? 'fa-check' : 'fa-bookmark'}"></i>
                  <span>${isLearned ? 'Learned' : 'Mark learned'}</span>
                </button>
                <button onclick="upvoteAudio('${v.entry_id}')" class="flex items-center gap-1.5 bg-slate-800 px-3 py-1.5 rounded-lg text-slate-300 hover:text-brand-accent transition text-[11px] font-bold">
                  <i class="fa-solid fa-thumbs-up"></i>
                  <span>${audio.upvotes_count}</span>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('') : '<p class="text-sm text-slate-400 col-span-full">No vocabulary found in this category.</p>'}
    </div>
  `;
}

function upvoteAudio(entryId) {
  let audio = appState.audio_pronunciations.find(a => a.entry_id === entryId);
  if (audio) {
    audio.upvotes_count += 1;
  } else {
    appState.audio_pronunciations.push({
      audio_id: "aud_" + Date.now(),
      entry_id: entryId,
      recorded_by: appState.users.user_id,
      audio_file_url: "synth",
      duration_seconds: 2,
      upvotes_count: 1,
      is_primary: true
    });
  }
  saveAppState();
  renderScreen();
  showToast("Audio upvoted!");
}

function filterVocab() {
  const query = document.getElementById('vocabSearch').value.toLowerCase();
  const items = document.querySelectorAll('#vocabList > div');
  items.forEach(el => {
    const text = el.innerText.toLowerCase();
    el.style.display = text.includes(query) ? 'flex' : 'none';
  });
}

function setVocabCategory(category) {
  activeVocabCategory = category;
  renderScreen();
}

function markVocabLearned(entryId) {
  const entry = appState.vocabulary_entries.find(item => item.entry_id === entryId);
  if (!entry) {
    showToast('That vocabulary entry could not be found.');
    return;
  }
  if (appState.learned_vocabulary_ids.includes(entryId)) {
    showToast('This word is already marked as learned.');
    return;
  }

  appState.learned_vocabulary_ids.push(entryId);
  const milestone = Math.floor(appState.learned_vocabulary_ids.length / 3);
  let pointsAwarded = false;
  if (milestone > 0) {
    pointsAwarded = recordEngagementEvent({
      eventType: 'vocabulary_milestone',
      sourceId: `unique-words-${milestone}`,
      points: 10,
      description: `Learned ${milestone * 3} unique vocabulary words`
    });
  } else {
    saveAppState();
  }

  renderScreen();
  showToast(pointsAwarded
    ? `Three unique words learned! +10 achievement points.`
    : 'Word marked learned. Complete three unique words for an achievement reward.');
}

window.APP_PAGE_RENDERER = renderLearnScreen;
