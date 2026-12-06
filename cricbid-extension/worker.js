const endpoint = 'https://script.google.com/macros/s/AKfycbwVkHFXM12VoUmXL07p5DhJTb_FrtpMr7jB2mgrwIKObmWtzK1CfLBWM4mb3ISEhl60-Q/exec';
const session = chrome.storage.session;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let busy = false;

async function api(secret, action, payload = {}) {
  const response = await fetch(endpoint, {
    method: 'POST', body: JSON.stringify({action, secret, ...payload}),
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw Error('Apps Script HTTP ' + response.status);
  const result = await response.json();
  if (result.error) throw Error(result.error);
  return result;
}

async function resolveProfile(tabId, link) {
  const pattern = /^https:\/\/(?:www\.)?cricheroes\.com\/player-profile\/(\d+)\/([^/?#]+)/i;
  const direct = pattern.exec(link);
  if (direct) return direct[0] + '/stats';
  if (!/^https:\/\/chshare\.link\/player\/[\w-]+/i.test(link)) throw Error('Unsupported player URL.');
  await chrome.tabs.update(tabId, {url:link});
  for (let i = 0; i < 15; i++) {
    await pause(700);
    const tab = await chrome.tabs.get(tabId);
    const profile = pattern.exec(tab.url);
    if (profile) return profile[0] + '/stats';
    if (tab.status === 'complete' && tab.url?.startsWith('https://chshare.link/')) {
      const [entry] = await chrome.scripting.executeScript({
        target:{tabId}, func:() => Array.from(document.links, a => a.href)
      });
      const match = entry.result.map(url => pattern.exec(url)).find(Boolean);
      if (match) return match[0] + '/stats';
    }
  }
  throw Error('Share link failed. Use a full player profile URL.');
}

async function report(message, badge, record = false) {
  const status = new Date().toLocaleTimeString() + ' - ' + message;
  const {history = []} = await session.get('history');
  await session.set({status, history:record ? [status, ...history].slice(0, 6) : history});
  await chrome.action.setBadgeText({text:badge});
  await chrome.action.setBadgeBackgroundColor({color:badge === '!' ? '#be123c' : '#047857'});
}

async function sync() {
  if (busy) return;
  busy = true;
  let tabId;
  let ownedTab;
  let job;
  let secret;
  let player = 'Queue';
  let next = false;
  try {
    ({secret} = await session.get('secret'));
    if (!secret) {
      await chrome.alarms.clear('sync');
      return;
    }
    await report('Checking queue...', '...');
    const response = await api(secret, 'claimCricStats');
    if (!Object.hasOwn(response, 'job')) throw Error('Unexpected queue response. Check Apps Script deployment.');
    job = response.job;
    if (!job) {
      await report('No available jobs. Claimed jobs retry after 5 minutes.', 'ON');
      return;
    }
    player = new URL(job.link).pathname.split('/')[2];
    await report('Reading profile ' + player, '...');
    const direct = new URL(job.link).pathname.startsWith('/player-profile/');
    const openTabs = direct ? await chrome.tabs.query({
      url:['https://cricheroes.com/player-profile/*','https://www.cricheroes.com/player-profile/*']
    }) : [];
    const matching = openTabs.filter(tab => {
      const path = new URL(tab.url).pathname.split('/');
      return path[2] === player && path[4] === 'stats' && !tab.discarded;
    });
    const existing = matching.find(tab => tab.active) || matching[0];
    if (existing) {
      tabId = existing.id;
    } else {
      ownedTab = (await chrome.tabs.create({active:false})).id;
      tabId = ownedTab;
    }
    const url = await resolveProfile(tabId, job.link);
    if (!existing) await chrome.tabs.update(tabId, {url});
    for (let i = 0; i < 25; i++) {
      await pause(600);
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete' && tab.url?.split('/')[4] === new URL(url).pathname.split('/')[2]) break;
    }
    const loaded = new URL((await chrome.tabs.get(tabId)).url);
    if (loaded.pathname.split('/')[2] !== new URL(url).pathname.split('/')[2] ||
        !loaded.pathname.startsWith('/player-profile/')) throw Error('Unexpected player page.');
    const [entry] = await chrome.scripting.executeScript({
      target:{tabId}, files:['read.js']
    });
    if (!entry.result?.stats) throw Error(entry.result?.error || 'Unable to read profile.');
    if (entry.result.playerId !== loaded.pathname.split('/')[2] ||
        (await chrome.tabs.get(tabId)).url !== loaded.href) throw Error('Profile changed during lookup.');
    if ((await session.get('secret')).secret !== secret) return;
    const result = await api(secret, 'completeCricStats', {
      key:job.key, lease:job.lease, stats:entry.result.stats
    });
    const last = result.success ? 'Saved ' + Object.keys(entry.result.stats).length + ' figures at ' + new Date().toLocaleTimeString() : 'Skipped a changed registration.';
    await report(player + ' - ' + last, 'OK', true);
    next = true;
  } catch (error) {
    if (secret && (await session.get('secret')).secret === secret) {
      let message = error.message;
      if (job) {
        try {
          await api(secret, 'failCricStats', {key:job.key, lease:job.lease});
        } catch (failure) {
          message += ' (Status update failed: ' + failure.message + ')';
        }
      }
      await report(player + ' - ' + message, '!', true);
      next = player !== 'Queue';
    }
  } finally {
    if (ownedTab) await chrome.tabs.remove(ownedTab).catch(() => {});
    busy = false;
    if (next) sync();
  }
}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'sync') sync();
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  async function change() {
    if (message.action === 'check') {
      sync();
    } else if (message.action === 'start') {
      await session.set({secret:message.secret, status:'Connecting…', last:''});
      await chrome.alarms.create('sync', {periodInMinutes:1});
      sync();
    } else {
      await session.clear();
      await chrome.action.setBadgeText({text:''});
      await chrome.alarms.clear('sync');
    }
  }
  change().then(() => respond(true));
  return true;
});
