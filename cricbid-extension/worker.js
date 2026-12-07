importScripts('navigation.js');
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
      const messages = [];
      if (response.waiting) messages.push(response.waiting + ' claimed or waiting to retry.');
      if (response.blocked) messages.push(response.blocked + ' blocked. Check booking IDs, names, events and profile links.');
      if (response.waiting === undefined) messages.push('Queue empty. Redeploy Apps Script to check pending sheet rows.');
      await report(messages.join(' ') || 'No pending profiles to sync.', response.blocked ? '!' : 'ON');
      return;
    }
    player = new URL(job.link).pathname.split('/')[2];
    await report('Reading profile ' + player, '...');
    const link = job.link.trim().replace(/[.,]+$/, '');
    const {syncTabId} = await session.get('syncTabId');
    const previous = syncTabId && await chrome.tabs.get(syncTabId).catch(() => null);
    const address = previous?.pendingUrl || previous?.url || '';
    if (previous && /^https:\/\/(?:www\.)?(?:cricheroes\.com\/player-profile|chshare\.link\/player)\//i.test(address)) {
      tabId = previous.id;
      // Clear the previous profile before resolving redirects for the next player.
      await chrome.tabs.update(tabId, {active:true, url:'about:blank'});
      for (let i = 0; i < 50; i++) {
        const tab = await chrome.tabs.get(tabId);
        if (tab.url === 'about:blank' && tab.status === 'complete') break;
        await pause(100);
      }
      if ((await chrome.tabs.get(tabId)).url !== 'about:blank') throw Error('Unable to reset sync tab.');
    } else {
      tabId = (await chrome.tabs.create({active:true, url:'about:blank'})).id;
      await session.set({syncTabId:tabId});
    }
    const url = await resolveProfile(tabId, link);
    player = new URL(url).pathname.split('/')[2];
    const loaded = await openStats(tabId, url);
    await pause(6000);
    if ((await chrome.tabs.get(tabId)).url !== loaded.href) throw Error('Profile changed before reading.');
    async function readStats() {
      const [entry] = await chrome.scripting.executeScript({target:{tabId}, files:['read.js']});
      return entry;
    }
    let entry = await readStats();
    if (entry.result?.needsVisibility) {
      const target = await chrome.tabs.get(tabId);
      if (target.url !== loaded.href) throw Error('Profile changed before retry.');
      if (!target.active) {
        await chrome.tabs.update(tabId, {active:true});
      }
      await report('Reading ' + player + ' in the foreground. Keep this tab visible.', '...');
      for (let attempt = 0; attempt < 20; attempt++) {
        await pause(500);
        const [state] = await chrome.scripting.executeScript({
          target:{tabId}, func:() => ({visible:!document.hidden, url:location.href})
        });
        if (state.result.url !== loaded.href) throw Error('Profile changed before retry.');
        if (state.result.visible) {
          entry = await readStats();
          break;
        }
      }
    }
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
    // Close only a separate share-link resolver, never the player tab.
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
