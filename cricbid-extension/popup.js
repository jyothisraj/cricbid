const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const form = document.querySelector('form');
const stopButton = document.querySelector('#stop');
async function render() {
  const {secret, status, history = []} = await chrome.storage.session.get(['secret', 'status', 'history']);
  document.querySelector('#check').hidden = !secret;
  document.querySelector('#history').replaceChildren(...history.map(text => {
    const line = document.createElement('p');
    line.textContent = text;
    return line;
  }));
  form.hidden = Boolean(secret);
  stopButton.hidden = !secret;
  document.querySelector('#status').textContent = status || 'Sync is off. The key lasts for this browser session.';
}
form.onsubmit = async event => {
  event.preventDefault();
  const secret = form.querySelector('input').value.trim();
  if (!secret) return;
  await chrome.runtime.sendMessage({action:'start', secret});
  form.reset();
  render();
};
document.querySelector('#check').onclick = () => chrome.runtime.sendMessage({action:'check'});
stopButton.onclick = async () => {
  await chrome.runtime.sendMessage({action:'stop'});
  render();
};
chrome.storage.onChanged.addListener(render);
render();
document.querySelector('#test').onclick = async event => {
  const button = event.currentTarget;
  const preview = document.querySelector('#preview');
  button.disabled = true;
  preview.textContent = 'Reading this tab...';
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    if (!tab?.url) throw Error('Open a CricHeroes player profile first.');
    const url = await resolveProfile(tab.id, tab.url);
    await openStats(tab.id, url);
    const [entry] = await chrome.scripting.executeScript({target:{tabId:tab.id}, files:['read.js']});
    if (!entry.result?.stats) throw Error(entry.result?.error || 'Could not read the current tab.');
    preview.textContent = 'Preview only. ' + Object.entries(entry.result.stats).map(([k,v]) => k + ' ' + v).join(' | ');
  } catch (error) {
    preview.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};
