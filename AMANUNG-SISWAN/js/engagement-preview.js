const roleContent = {
  learner: {
    label: 'LEARNER ENGAGEMENT',
    title: 'Grow your vocabulary',
    description: 'Small, consistent learning actions build lasting language skills.',
    icon: 'fa-book-open',
    activities: [
      { id: 'learner-words', title: 'Learn three new words', detail: 'Study vocabulary entries and practice their meaning.', points: 10, source: 'Learning evidence' },
      { id: 'learner-practice', title: 'Finish a practice session', detail: 'Complete a short quiz to reinforce what you learned.', points: 15, source: 'Completed practice' },
      { id: 'learner-sentence', title: 'Share an example sentence', detail: 'Use a new word in a sentence that can help other learners.', points: 12, source: 'Community contribution' }
    ]
  },
  expert: {
    label: 'EXPERT ENGAGEMENT',
    title: 'Help keep learning accurate',
    description: 'Thoughtful review strengthens shared vocabulary and pronunciation.',
    icon: 'fa-user-check',
    activities: [
      { id: 'expert-review', title: 'Review a learner contribution', detail: 'Give specific, respectful feedback on a submitted example.', points: 15, source: 'Helpful expert review' },
      { id: 'expert-verify', title: 'Verify a word or pronunciation', detail: 'Check the entry and include a clear reason or source.', points: 20, source: 'Verified contribution' },
      { id: 'expert-endorsement', title: 'Receive an expert endorsement', detail: 'A verified expert upvote recognizes your useful contribution automatically.', points: 5, source: 'Expert endorsement' }
    ]
  },
  community: {
    label: 'COMMUNITY ENGAGEMENT',
    title: 'Support the learning community',
    description: 'Helpful feedback and local events keep the language active between lessons.',
    icon: 'fa-people-group',
    activities: [
      { id: 'community-feedback', title: 'Post helpful forum feedback', detail: 'Add a useful note about a word, translation, or pronunciation.', points: 8, source: 'Peer-validated feedback' },
      { id: 'community-event', title: 'Attend a language event', detail: 'An organizer confirms attendance; points are recorded manually.', points: 10, source: 'Manually recorded event' },
      { id: 'community-support', title: 'Support or organize an event', detail: 'A moderator reviews community support before recognition is awarded.', points: 20, source: 'Manual community recognition' }
    ]
  }
};

const initialPoints = 120;
const demoState = {
  role: 'learner',
  points: initialPoints,
  completed: new Set()
};

const activityList = document.getElementById('activityList');
const previewFeedback = document.getElementById('previewFeedback');

function renderActivities() {
  const role = roleContent[demoState.role];
  document.getElementById('roleIcon').innerHTML = `<i class="fa-solid ${role.icon}" aria-hidden="true"></i>`;
  document.getElementById('roleLabel').textContent = role.label;
  document.getElementById('roleTitle').textContent = role.title;
  document.getElementById('roleDescription').textContent = role.description;

  document.querySelectorAll('.role-tab').forEach(tab => {
    const active = tab.dataset.role === demoState.role;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  activityList.innerHTML = role.activities.map(activity => {
    const completed = demoState.completed.has(activity.id);
    return `
      <article class="activity-card">
        <div class="activity-copy">
          <h3>${activity.title}</h3>
          <p>${activity.detail}</p>
          <span class="activity-points">${completed ? 'Recorded in preview' : activity.source} · +${activity.points} pts</span>
        </div>
        <button class="activity-action" type="button" data-activity="${activity.id}" ${completed ? 'disabled' : ''}>
          ${completed ? 'Recorded' : 'Try activity'}
        </button>
      </article>
    `;
  }).join('');

  renderPoints();
}

function renderPoints() {
  const milestones = [150, 250, 400, 600];
  const nextMilestone = milestones.find(milestone => demoState.points < milestone) || demoState.points + 100;
  const previousMilestone = milestones[milestones.indexOf(nextMilestone) - 1] || 0;
  const progress = Math.min(100, ((demoState.points - previousMilestone) / (nextMilestone - previousMilestone)) * 100);
  const remaining = nextMilestone - demoState.points;

  document.getElementById('pointsTotal').textContent = demoState.points;
  document.getElementById('milestoneProgress').style.width = `${progress}%`;
  document.getElementById('milestoneText').textContent = `${remaining} points to the next recognition milestone`;
}

document.querySelector('.role-tabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-role]');
  if (!tab) return;
  demoState.role = tab.dataset.role;
  previewFeedback.textContent = 'Role preview changed. No account data is being used.';
  renderActivities();
});

activityList.addEventListener('click', event => {
  const button = event.target.closest('[data-activity]');
  if (!button || button.disabled) return;

  const role = roleContent[demoState.role];
  const activity = role.activities.find(item => item.id === button.dataset.activity);
  if (!activity || demoState.completed.has(activity.id)) return;

  demoState.completed.add(activity.id);
  demoState.points += activity.points;
  previewFeedback.textContent = `${activity.title} added ${activity.points} sample points. This change exists only in this preview.`;
  renderActivities();
});

document.getElementById('resetPreview').addEventListener('click', () => {
  demoState.role = 'learner';
  demoState.points = initialPoints;
  demoState.completed.clear();
  previewFeedback.textContent = 'Preview reset to its original sample state. Nothing was saved.';
  renderActivities();
});

renderActivities();
