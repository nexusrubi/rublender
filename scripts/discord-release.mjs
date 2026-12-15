// Posts a GitHub release to a Discord channel through a webhook.
//
// Env:
//   DISCORD_WEBHOOK_URL  (required) Discord channel webhook URL
//   GH_TOKEN             (required) token that can read and edit releases
//   GITHUB_REPOSITORY    owner/repo (set by GitHub Actions)
//   RELEASE_TAG          tag of the release to announce (default: latest)
//   RELEASE_SHA          commit the release was built from; used to avoid
//                        announcing the same build twice
//   UPDATED              comma list of what was rebuilt: mobile, pc
//   DISCORD_ROLE_ID      optional role to ping with the announcement
//   FORCE                "true" to post even if this build was already announced

const {
  DISCORD_WEBHOOK_URL,
  GH_TOKEN,
  GITHUB_REPOSITORY = 'rublender/rublender',
  RELEASE_TAG = 'latest',
  RELEASE_SHA = '',
  UPDATED = '',
  DISCORD_ROLE_ID = '',
  FORCE = 'false',
} = process.env;

if (!DISCORD_WEBHOOK_URL) {
  console.log('DISCORD_WEBHOOK_URL is not set; add it as a repository secret. Skipping.');
  process.exit(0);
}

const api = `https://api.github.com/repos/${GITHUB_REPOSITORY}`;
const headers = {
  Authorization: `Bearer ${GH_TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
};

const MARKER = /\n*<!-- discord-notified: [0-9a-f]* -->/g;
const MARKER_SHA = /<!-- discord-notified: ([0-9a-f]+) -->/;

const res = await fetch(`${api}/releases/tags/${encodeURIComponent(RELEASE_TAG)}`, { headers });
if (!res.ok) throw new Error(`Could not read release ${RELEASE_TAG}: ${res.status} ${await res.text()}`);
const release = await res.json();

const body = release.body || '';
if (RELEASE_SHA && FORCE !== 'true' && body.includes(`<!-- discord-notified: ${RELEASE_SHA} -->`)) {
  console.log(`Build ${RELEASE_SHA} was already announced on Discord. Skipping.`);
  process.exit(0);
}

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

const platform = (name) => {
  if (/\.apk$/i.test(name)) return '🤖 Android';
  if (/\.ipa$/i.test(name)) return '📱 iOS';
  if (/\.exe$/i.test(name)) return '🪟 Windows';
  if (/\.dmg$/i.test(name)) return '🍎 macOS';
  if (/\.appimage$/i.test(name)) return '🐧 Linux';
  return '📦';
};

const assets = release.assets
  .map((a) => `${platform(a.name)} · [${a.name}](${a.browser_download_url}) (${size(a.size)})`)
  .join('\n');

// What was added: the commits since the last build announced on Discord.
let changes = '';
const prevSha = body.match(MARKER_SHA)?.[1];
if (RELEASE_SHA) {
  const range = prevSha && prevSha !== RELEASE_SHA ? `${prevSha}...${RELEASE_SHA}` : null;
  const url = range ? `${api}/compare/${range}` : `${api}/commits/${RELEASE_SHA}`;
  const r = await fetch(url, { headers });
  if (r.ok) {
    const data = await r.json();
    const commits = (range ? data.commits : [data]).filter((c) => c.parents.length < 2).reverse();
    const lines = commits.map((c) => `• ${clip(c.commit.message.split('\n')[0], 150)} ([${c.sha.slice(0, 7)}](${c.html_url}))`);
    const shown = [];
    for (const line of lines) {
      if ([...shown, line].join('\n').length > 3200) break;
      shown.push(line);
    }
    if (shown.length < lines.length) shown.push(`…and ${lines.length - shown.length} more`);
    changes = shown.join('\n');
  } else {
    console.warn(`Could not list changes: ${r.status}`);
  }
}

const updatedLabels = UPDATED.split(',').filter(Boolean).map((u) =>
  u === 'mobile' ? '🤖 Android APK · 📱 iOS IPA' : u === 'pc' ? '💻 PC (Windows, macOS, Linux)' : u);

const notes = body.replace(MARKER, '').trim();
const description = [
  updatedLabels.length && `**Updated:** ${updatedLabels.join(' · ')}`,
  changes ? `**What's new**\n${changes}` : notes,
  `**[View release on GitHub](${release.html_url})**`,
]
  .filter(Boolean)
  .join('\n\n');

const embed = {
  title: clip(release.name || release.tag_name, 256),
  url: release.html_url,
  description: clip(description, 4000),
  color: 0x2f7cf6,
  thumbnail: { url: `https://raw.githubusercontent.com/${GITHUB_REPOSITORY}/main/public/icon-192.png` },
  fields: assets ? [{ name: 'Downloads', value: clip(assets, 1024) }] : [],
  footer: { text: GITHUB_REPOSITORY + (RELEASE_SHA ? ` @ ${RELEASE_SHA.slice(0, 7)}` : '') },
  timestamp: new Date().toISOString(),
};

const post = await fetch(`${DISCORD_WEBHOOK_URL}?wait=true`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'RuBlender Releases',
    avatar_url: embed.thumbnail.url,
    content: `${DISCORD_ROLE_ID ? `<@&${DISCORD_ROLE_ID}> ` : ''}RuBlender downloads have been updated!`,
    allowed_mentions: { roles: DISCORD_ROLE_ID ? [DISCORD_ROLE_ID] : [] },
    embeds: [embed],
  }),
});
if (!post.ok) throw new Error(`Discord rejected the message: ${post.status} ${await post.text()}`);
console.log(`Announced "${embed.title}" on Discord.`);

// Remember which build was announced so a second workflow finishing for the
// same commit doesn't post it again. The marker is an HTML comment, so it
// doesn't show on the release page.
if (RELEASE_SHA) {
  const edit = await fetch(`${api}/releases/${release.id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ body: `${body.replace(MARKER, '')}\n\n<!-- discord-notified: ${RELEASE_SHA} -->` }),
  });
  if (!edit.ok) console.warn(`Could not record the announcement: ${edit.status} ${await edit.text()}`);
}
