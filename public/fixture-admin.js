// Never copy pending assignments or team credentials into the public feed.
function fixtureDisplay(state, eventName) {
    return {
        eventName, revision: state.revision, matches: state.matches,
        slots: state.slots.map(s => s.label), draws: state.draws
    };
}

function fixtureSpin(state, slot) {
    const drawn = new Set(state.draws.map(d => d.team));
    const remaining = state.teams.filter(team => !drawn.has(team));
    const reserved = state.slots[slot].reserved;
    return {
        slot, round: state.draws.length + 1, preset: !!reserved,
        remaining, stopIndex: reserved ? remaining.indexOf(reserved) : -1,
        started: { '.sv': 'timestamp' }, duration: 7000
    };
}

function fixturePresentation(state, eventName, current) {
    if (current && current.revision > state.revision) return undefined;
    const display = fixtureDisplay(state, eventName);
    if (current?.revision === state.revision) return current;
    if (!state.draws.length) return display;
    const round = state.draws.length - (state.draws.at(-1).automatic ? 1 : 0);
    const slot = state.draws[round - 1].slot;
    if (current?.raffle?.round === round &&
        current.raffle.slot === slot && current.revision === state.revision - 1) {
        display.raffle = current.raffle;
        return display;
    }
    display.raffle = fixtureSpin({ ...state, draws: state.draws.slice(0, round - 1) }, slot);
    return display;
}

function initFixtures(requested) {
    const el = key => document.getElementById('fixture' + key);
    const picker = el('Event');
    if (picker.disabled) return;
    const preferred = requested || picker.value || activeEventCode;
    picker.replaceChildren(...allEvents.map(e => new Option(e.eventCode + ' - ' + e.eventName, e.eventCode)));
    if (allEvents.some(e => e.eventCode === preferred)) picker.value = preferred;
    const code = picker.value;
    const status = document.querySelector('#tab-fixtures [role=status]');
    el('Content').hidden = true;
    picker.onchange = () => initFixtures(picker.value);
    el('Reload').onclick = () => initFixtures(code);
    if (!code) {
        status.textContent = 'Waiting for tournaments…';
        return;
    }
    el('Public').href = '/raffle/' + encodeURIComponent(code);
    let state, teams, dirty, busy, published, adminCode = adminAccessCode;
    function message(text, error = false) {
        status.style.color = error ? 'var(--red)' : 'var(--slate-600)';
        status.textContent = text;
    }
    function controls() {
        const locked = !!state.draws.length;
        el('Draw').disabled = busy || !published || dirty || !state.matches.length || !el('Next').options.length;
        el('Next').disabled = el('Draw').disabled;
        el('Reset').disabled = busy || !locked;
        el('Form').querySelectorAll('input,select,button').forEach(input => input.disabled = busy || locked);
        el('AddSlot').disabled ||= state.slots.length >= teams.length;
        el('Latest').textContent = dirty ? 'Save the fixture to enable the draw.' :
            locked ? 'Last draw: ' + state.draws.slice(state.draws.at(-1).automatic ? -2 : -1)
                .map(resultLabel).join(' · Automatic assignment: ') : '';
    }
    function resultLabel(draw) {
        return state.slots[draw.slot].label + ' → ' + draw.team + (draw.preset ? ' (preassigned)' : '');
    }
    function changed() {
        dirty = true;
        controls();
    }
    function input(label, value, update, type = 'text') {
        const field = document.createElement('input');
        field.type = type;
        field.required = type !== 'date';
        field.value = value || '';
        field.setAttribute('aria-label', label);
        field.oninput = () => { update(field.value); changed(); };
        return field;
    }
    function select(label, options, value, update) {
        const field = document.createElement('select');
        field.setAttribute('aria-label', label);
        field.replaceChildren(...options);
        field.value = value;
        field.required = label !== 'Reserved team';
        field.onchange = () => { update(field.value); changed(); };
        return field;
    }
    function remove(label, fn) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-outline fixture-remove';
        button.textContent = 'Remove';
        button.setAttribute('aria-label', 'Remove ' + label);
        button.onclick = () => { fn(); changed(); render(); };
        return button;
    }
    function renderMatches() {
        const body = el('Matches');
        const count = state.matches.length;
        el('MatchCount').textContent = count + (count === 1 ? ' Match' : ' Matches');
        el('Empty').hidden = count > 0;
        el('Actions').hidden = state.draws.length > 0;
        body.replaceChildren();
        state.matches.forEach((m, index) => {
            const row = body.insertRow();
            for (const key of ['number', 'date', 'time', 'venue']) {
                row.insertCell().append(input('Match ' + key, m[key], v => m[key] = v,
                    ['date', 'time'].includes(key) ? key : 'text'));
            }
            for (const side of ['a', 'b']) {
                const options = state.slots.map((slot, i) => {
                    const draw = state.draws.find(d => d.slot === i);
                    return new Option(draw ? draw.team : slot.label, i);
                });
                row.insertCell().append(select('Team ' + side, [new Option('Choose team', ''), ...options],
                    m[side] < 0 ? '' : m[side], v => m[side] = v === '' ? -1 : Number(v)));
            }
            if (!state.draws.length) row.insertCell().append(remove('match ' + m.number, () => state.matches.splice(index, 1)));
        });
    }
    function render() {
        el('Content').hidden = false;
        el('Slots').replaceChildren();
        el('Next').replaceChildren();
        state.slots.forEach((slot, i) => {
            const row = document.createElement('div');
            const draw = state.draws.find(d => d.slot === i);
            if (!draw) el('Next').add(new Option(slot.label, i));
            if (state.draws.length) {
                row.style.display = 'block';
                row.textContent = draw ? resultLabel(draw) : slot.label + ' → ' + (slot.reserved || 'Random');
            } else {
                const label = input('Placeholder ' + (i + 1), slot.label, value => slot.label = value);
                label.onchange = renderMatches;
                row.append(label, select('Reserved team', [new Option('Random', ''), ...teams.map(t => new Option(t,t))],
                    slot.reserved, v => slot.reserved = v), remove(slot.label, () => {
                    state.slots.splice(i, 1);
                    for (const m of state.matches) for (const side of ['a','b']) {
                        if (m[side] === i) m[side] = -1;
                        else if (m[side] > i) m[side]--;
                    }
                }));
            }
            el('Slots').append(row);
        });
        el('Progress').textContent = state.draws.length + ' / ' + state.slots.length;
        el('SlotCount').textContent = state.slots.length + (state.slots.length === 1 ? ' Slot' : ' Slots');
        renderMatches();
        controls();
    }
    async function request(action, fields = {}) {
        if (busy) return;
        busy = picker.disabled = el('Reload').disabled = true;
        if (state) controls();
        message(action === 'loadFixture' ? 'Loading fixture…' : 'Updating fixture…');
        let saved = false, pending;
        try {
            if (action === 'drawFixture') {
                const ref = db.ref('fixtures/' + code);
                const spin = fixtureSpin(state, fields.slot);
                spin.id = ref.push().key;
                const start = await ref.transaction(current => {
                    if (current && current.revision !== state.revision) return undefined;
                    return { ...(current || fixtureDisplay(state, picker.selectedOptions[0].text)), raffle: spin };
                }, undefined, false);
                if (!start.committed) throw new Error('The fixture changed. Reload before drawing.');
                pending = spin.id;
                message('Raffle in progress on the public screen.');
                el('Draw').textContent = 'Drawing…';
            }
            const send = () => apiPost({ action, eventCode: code, adminCode, revision: state?.revision, ...fields });
            let result = await send();
            if (result.authRequired) {
                adminCode = prompt('Enter fixture admin code');
                if (adminCode) result = await send();
            }
            if (!result.state) throw new Error(result.error || 'Fixture service unavailable.');
            ({ state, teams } = result);
            dirty = published = false;
            if (!pending) render();
            if (!state.revision) {
                message('Add matches and save to publish. ' + teams.length + ' teams registered.');
                return;
            }
            saved = true;
            const sync = await db.ref('fixtures/' + code).transaction(current =>
                fixturePresentation(state, result.eventName, current), undefined, false);
            if (!sync.committed) throw new Error('A newer fixture is live.');
            const raffle = sync.snapshot.val()?.raffle;
            if (raffle) {
                const offset = (await db.ref('.info/serverTimeOffset').once('value')).val() || 0;
                const wait = Math.min(raffle.duration, raffle.started + raffle.duration - Date.now() - offset);
                if (wait > 0) {
                    message('Raffle in progress on the public screen…');
                    el('Draw').textContent = 'Drawing…';
                    await new Promise(resolve => setTimeout(resolve, wait));
                    el('Draw').textContent = 'Draw Team';
                }
            }
            published = true;
            message('Public fixture is up to date.');
        } catch (err) {
            if (pending && !saved) {
                await db.ref('fixtures/' + code + '/raffle').transaction(spin =>
                    spin === null || spin.id === pending ? null : undefined).catch(() => {});
            }
            message((saved ? 'Fixture saved. Reload to sync the display. ' : '') + err.message, true);
            status.scrollIntoView({ block: 'nearest' });
        } finally {
            el('Draw').textContent = 'Draw Team';
            if (pending && saved) render();
            busy = picker.disabled = el('Reload').disabled = false;
            if (state) controls();
        }
    }
    el('AddSlot').onclick = () => {
        let n = state.slots.length + 1;
        while (state.slots.some(s => s.label === 'Team ' + n)) n++;
        state.slots.push({ label: 'Team ' + n, reserved: '' });
        changed(); render();
    };
    el('AddMatch').onclick = () => {
        const last = state.matches.at(-1);
        state.matches.push({ number: String((Number(last?.number) || state.matches.length) + 1),
            date: last?.date || '', venue: last?.venue || '', time: '', a: -1, b: -1 });
        changed(); renderMatches();
    };
    el('Form').onsubmit = e => {
        e.preventDefault();
        request('saveFixture', { slots: state.slots, matches: state.matches });
    };
    el('Draw').onclick = () => request('drawFixture', { slot: Number(el('Next').value) });
    el('Reset').onclick = () => {
        if (confirm('Clear all raffle results for ' + code + '? Matches and reserved teams will be kept.')) request('resetFixture');
    };
    request('loadFixture');
}
