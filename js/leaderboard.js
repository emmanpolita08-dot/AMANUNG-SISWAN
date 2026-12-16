let activeLeaderboardTimeframe = 'Weekly';

function renderLeaderboardsScreen() {
  const reviewerTotals = new Map();
  appState.engagement_events
    .filter(event => event.event_type === 'forum_review')
    .forEach(event => {
      const reviewer = reviewerTotals.get(event.user_id) || {
        user_id: event.user_id,
        full_name: event.user_name,
        review_count: 0
      };
      reviewer.review_count += 1;
      reviewerTotals.set(event.user_id, reviewer);
    });
  const topReviewers = Array.from(reviewerTotals.values())
    .sort((a, b) => b.review_count - a.review_count)
    .slice(0, 5);

  return `
    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
      <div>
        <h1 class="text-2xl font-black text-white">Kapampangan Champions</h1>
        <p class="text-xs text-slate-400">Achievement points recognize learning and contribution—not a game score.</p>
      </div>
      <div class="bg-brand-card p-1 rounded-xl flex border border-slate-800 text-xs w-full sm:w-auto">
        <button onclick="setLeaderboardTimeframe('Weekly')" class="px-4 py-1.5 font-bold rounded-lg transition ${activeLeaderboardTimeframe === 'Weekly' ? 'bg-brand-dark text-white shadow' : 'text-slate-400'}">Weekly</button>
        <button onclick="setLeaderboardTimeframe('Monthly')" class="px-4 py-1.5 font-bold rounded-lg transition ${activeLeaderboardTimeframe === 'Monthly' ? 'bg-brand-dark text-white shadow' : 'text-slate-400'}">Monthly</button>
        <button onclick="setLeaderboardTimeframe('All-Time')" class="px-4 py-1.5 font-bold rounded-lg transition ${activeLeaderboardTimeframe === 'All-Time' ? 'bg-brand-dark text-white shadow' : 'text-slate-400'}">All-Time</button>
      </div>
    </div>

    <div class="max-w-3xl mx-auto space-y-3">
      ${appState.leaderboards.map((lb, idx) => {
        const isMe = lb.user_id === appState.users.user_id;
        let rankBadge = `<span class="font-bold text-sm text-slate-400 w-8 text-center">${idx + 1}</span>`;
        if (idx === 0) rankBadge = `<div class="w-8 text-center text-yellow-400 text-lg"><i class="fa-solid fa-crown"></i></div>`;
        if (idx === 1) rankBadge = `<div class="w-8 text-center text-slate-300 text-lg"><i class="fa-solid fa-award"></i></div>`;
        if (idx === 2) rankBadge = `<div class="w-8 text-center text-amber-600 text-lg"><i class="fa-solid fa-award"></i></div>`;

        return `
          <div class="bg-brand-card ${isMe ? 'border-2 border-brand-accent bg-brand-cardInner' : 'border border-slate-800'} rounded-2xl p-4 flex items-center justify-between transition">
            <div class="flex items-center gap-4">
              ${rankBadge}
              <div class="w-10 h-10 rounded-full ${isMe ? 'bg-brand-accent text-slate-950 font-bold' : 'bg-slate-800 text-slate-300'} flex items-center justify-center text-sm font-bold">
                ${lb.full_name.split(' ').map(n=>n[0]).join('')}
              </div>
              <div>
                <h4 class="text-sm font-bold text-white flex items-center gap-2">
                  ${lb.full_name}
                  ${isMe ? '<span class="bg-brand-accent text-slate-950 text-[9px] font-black px-2 py-0.5 rounded">YOU</span>' : ''}
                </h4>
                <p class="text-xs text-slate-400">📍 ${lb.municipality}</p>
              </div>
            </div>
            <div class="text-right">
              <span class="text-base font-black text-brand-accent">${lb.total_points}</span>
              <span class="text-[10px] text-slate-400 block uppercase font-semibold">POINTS</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    <section class="max-w-3xl mx-auto mt-8 bg-brand-card rounded-2xl p-5 border border-slate-800">
      <div class="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 class="text-base font-black text-white">Helpful Reviewers</h2>
          <p class="text-[11px] text-slate-400 mt-1">Ranks people by unique community posts they reviewed, not repeat clicks.</p>
        </div>
        <i class="fa-solid fa-ranking-star text-brand-accent"></i>
      </div>
      ${topReviewers.length ? `
        <div class="space-y-2">
          ${topReviewers.map((reviewer, index) => `
            <div class="flex items-center justify-between gap-3 rounded-xl bg-brand-dark px-3 py-2.5">
              <div class="flex items-center gap-3 min-w-0">
                <span class="w-6 text-center text-xs font-black ${index === 0 ? 'text-brand-accent' : 'text-slate-500'}">${index + 1}</span>
                <span class="text-xs font-bold text-white truncate">${reviewer.full_name}</span>
                ${reviewer.user_id === appState.users.user_id ? '<span class="text-[9px] bg-brand-accent/20 text-brand-accent px-1.5 rounded font-black">YOU</span>' : ''}
              </div>
              <span class="text-[10px] text-slate-300 whitespace-nowrap">${reviewer.review_count} helpful ${reviewer.review_count === 1 ? 'review' : 'reviews'}</span>
            </div>
          `).join('')}
        </div>
      ` : '<p class="text-xs text-slate-500">No reviews have been recorded yet. Rate a helpful forum post to start this list.</p>'}
    </section>
  `;
}

function setLeaderboardTimeframe(tf) {
  activeLeaderboardTimeframe = tf;
  renderScreen();
}

window.APP_PAGE_RENDERER = renderLeaderboardsScreen;
