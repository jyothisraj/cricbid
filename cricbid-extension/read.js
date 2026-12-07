(async () => {
  const sections = {
    batting: {
      Matches:['matches'], Runs:['runs'], "100's":['100s','hundreds'],
      "50's":['50s','fifties'], "30's":['30s','thirties'],
      SR:['sr','strikerate'], Avg:['avg','average','battingavg']
    },
    bowling: {
      Wickets:['wickets','wkts'], '5 Wkts':['5w','5wkts','5wickets','5whauls'],
      '3 Wkts':['3w','3wkts','3wickets','3whauls'], Economy:['econ','economy','eco']
    },
    fielding: {Catches:['catches'], Runouts:['runouts','runout','runoutseffected']}
  };
  const delay = () => new Promise(resolve => setTimeout(resolve, 400));
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]/g,'');
  const playerId = location.pathname.split('/')[2];
  const required = {batting:['Matches','Runs','SR'], bowling:['Wickets','Economy'], fielding:['Catches']};

  function elements(root, result = []) {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) elements(el.shadowRoot, result);
      if (el.tagName === 'IFRAME' && el.contentDocument?.body && el.getClientRects().length) {
        const path = el.contentDocument.location.pathname;
        if (!path.startsWith('/player-profile/') || path.split('/')[2] === playerId) {
          elements(el.contentDocument.body, result);
        }
      }
      if (!el.getClientRects().length || !el.innerText) continue;
      const text = el.innerText.trim();
      if (text.length <= 65) result.push({el, text});
    }
    return result;
  }

  function findTab(items, section) {
    const candidate = items.find(({el,text}) =>
      [text, el.getAttribute('aria-label'), el.title, el.value].some(value =>
        typeof value === 'string' && [section, section+'stats', section+'statistics'].includes(normalize(value))));
    if (!candidate) return null;
    return candidate.el.closest('button,a,[role="tab"],[role="button"],label') || candidate.el;
  }

  function readCards(items, fields) {
    const values = {};
    for (const {text} of items) {
      // Match a whole card, including adjacent spans such as "54" and "30s".
      const compact = text.toLowerCase().replace(/[\s,'’_-]/g, '');
      for (const [key, aliases] of Object.entries(fields)) {
        for (const alias of aliases) {
          if (!compact.endsWith(alias)) continue;
          const number = compact.slice(0, -alias.length);
          if (/^\d+(?:\.\d+)?$/.test(number)) values[key] = number;
        }
      }
    }
    return values;
  }

  const stats = {};
  for (const [section, fields] of Object.entries(sections)) {
    let clicked = false;
    const deadline = Date.now() + 18000;
    while (true) {
      if (location.pathname.split('/')[2] !== playerId) return {error:'Profile changed.'};
      if (document.hidden) return {needsVisibility:true, error:'Stats tab is hidden. Keep the player tab visible.'};
      const items = elements(document.body);
      const values = readCards(items, fields);
      if (required[section].every(key => key in values)) {
        Object.assign(stats, values);
        break;
      }
      const tab = findTab(items, section);
      if (tab && !clicked) {
        tab.click();
        clicked = true;
      }
      if (Date.now() >= deadline) {
        const found = Object.keys(sections).filter(name => findTab(items, name));
        return {error: 'Cannot read ' + section + '. Tabs: ' + (found.join(', ') || 'none') +
          '. Cards: ' + (Object.keys(values).join(', ') || 'none') +
          '. Frames: ' + document.querySelectorAll('iframe').length + '. ' + document.visibilityState};
      }
      await delay();
    }
  }
  return {stats, playerId};
})()
