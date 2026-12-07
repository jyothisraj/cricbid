async function resolveProfile(tabId, link) {
  link = link.trim().replace(/[.,]+$/, '');
  const pattern = /^https:\/\/(?:www\.)?cricheroes\.com\/player-profile\/(\d+)\/([^/?#]+)/i;
  const direct = pattern.exec(link);
  if (direct) return direct[0] + '/stats';
  if (!/^https:\/\/chshare\.link\/player\/[\w-]+/i.test(link)) throw Error('Unsupported player URL.');
  await chrome.tabs.update(tabId, {url:link});
  for (let i = 0; i < 30; i++) {
    await pause(700);
    const tab = await chrome.tabs.get(tabId);
    const profile = pattern.exec(tab.url);
    if (profile) return profile[0] + '/stats';
    if (tab.status === 'complete' && tab.url?.startsWith('https://chshare.link/')) {
      // A redirect may replace the share document during script injection.
      const [entry] = await chrome.scripting.executeScript({
        target:{tabId}, func:() => Array.from(document.links, a => a.href)
      }).catch(() => []);
      if (!entry?.result) continue;
      const match = entry.result.map(url => pattern.exec(url)).find(Boolean);
      if (match) return match[0] + '/stats';
    }
  }
  throw Error('Share link failed. Use a full player profile URL.');
}

async function openStats(tabId, url) {
  const player = new URL(url).pathname.split('/')[2];
  let clicked = false;
  let navigated = false;
  for (let i = 0; i < 40; i++) {
    const tab = await chrome.tabs.get(tabId);
    const current = new URL(tab.url || 'about:blank');
    const profile = /^https:\/\/(www\.)?cricheroes\.com$/.test(current.origin) &&
      current.pathname.startsWith('/player-profile/');
    if (profile && current.pathname.split('/')[2] !== player) throw Error('Player changed during navigation.');
    if (tab.status === 'complete' && profile && /\/stats\/?$/i.test(current.pathname)) return current;
    if (profile && tab.status === 'complete' && !clicked) {
      const [attempt] = await chrome.scripting.executeScript({
        target:{tabId}, args:[player], func: expected => {
          if (location.pathname.split('/')[2] !== expected) return false;
          const control = Array.from(document.querySelectorAll('a,button,[role="tab"],li,span,div'))
            .find(el => el.getClientRects().length && el.innerText?.trim().toLowerCase() === 'stats');
          if (!control) return false;
          const link = control.closest('a,button,[role="tab"]') || control;
          if (link.href) {
            const target = new URL(link.href);
            if (target.origin !== location.origin || target.pathname.split('/')[2] !== expected ||
                !/\/stats\/?$/i.test(target.pathname)) return false;
          }
          link.click();
          return true;
        }
      }).catch(() => []);
      clicked = Boolean(attempt?.result);
    }
    if (!navigated && (!profile || i >= 6)) {
      await chrome.tabs.update(tabId, {url});
      navigated = true;
      clicked = false;
    }
    await pause(500);
  }
  throw Error('Stats page did not load for player ' + player);
}
