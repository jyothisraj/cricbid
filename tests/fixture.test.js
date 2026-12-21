import test from 'node:test';
import { reelIndex } from '../src/pages/raffleTiming.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync, gunzipSync } from 'node:zlib';

function fixtureService() {
  const storage = new Map();
  const blob = bytes => ({
    getBytes: () => Buffer.from(bytes),
    getDataAsString: () => Buffer.from(bytes).toString()
  });
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => storage.get(key),
      setProperty: (key, value) => storage.set(key, value)
    }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      newBlob: blob,
      gzip: input => blob(gzipSync(input.getBytes())),
      ungzip: input => blob(gunzipSync(input.getBytes())),
      base64Encode: input => input.toString('base64'),
      base64Decode: input => Buffer.from(input, 'base64')
    },
    getSettings: () => ({ settings: { access_code: 'test' } }),
    getEvents: () => ({ events: [{ eventCode: 'A' }, { eventCode: 'B' }] }),
    getTeams: () => ({ teams: Array.from({ length: 10 }, (_, i) => ({
      eventCode: 'A', teamName: 'Club ' + i
    })) })
  });
  const source = readFileSync('google-apps-script.gs', 'utf8');
  vm.runInContext(source.slice(source.indexOf('function manageFixture_'), source.indexOf('function manageSponsors')), context);
  vm.runInContext(readFileSync('public/fixture-admin.js', 'utf8'), context);
  return {
    request: (action, fields = {}) => context.manageFixture_({ eventCode: 'A', adminCode: 'test', action, ...fields }),
    display: context.fixtureDisplay,
    presentation: context.fixturePresentation,
    spin: context.fixtureSpin
  };
}

const matches = Array.from({ length: 15 }, (_, i) => ({
  number: String(i + 1), time: '09:00', venue: 'BCG', a: i % 10, b: (i + 1) % 10
}));

test('ten teams, two reservations, public visibility, reload and reset', () => {
  const { request, display } = fixtureService();
  const { slots } = request('loadFixture').state;
  slots[0].reserved = 'Club 3';
  slots[8].reserved = 'Club 1';
  let { state } = request('saveFixture', { revision: 0, slots, matches });
  assert.equal(JSON.stringify(display(state)).includes('Club'), false);
  for (const slot of [4,3,6,5,2,1,7,9,8]) {
    state = request('drawFixture', { revision: state.revision, slot }).state;
    const draw = state.draws.find(d => d.slot === slot);
    if (slots[slot].reserved) assert.equal(draw.team, slots[slot].reserved);
    else assert.ok(!['Club 1','Club 3'].includes(draw.team));
    assert.equal(draw.preset, !!slots[slot].reserved);
    assert.throws(() => request('drawFixture', { revision: state.revision, slot }), /undrawn/);
  }
  assert.equal(state.draws.at(-1).automatic, true);
  assert.equal(state.draws.at(-1).slot, 0);
  assert.equal(state.draws.at(-1).team, 'Club 3');
  assert.equal(new Set(request('loadFixture').state.draws.map(d => d.team)).size, 10);
  assert.equal(request('loadFixture', { eventCode: 'B' }).state.draws.length, 0);
  assert.throws(() => request('resetFixture', { revision: 1 }), /Another admin/);
  const reset = request('resetFixture', { revision: state.revision }).state;
  assert.equal(reset.matches.length, 15);
  assert.equal(reset.draws.length, 0);
  assert.equal(reset.slots[0].reserved, 'Club 3');
});

test('the final random draw keeps its original clock and assigns the other team', () => {
  const { request, spin, presentation } = fixtureService();
  const { slots } = request('loadFixture').state;
  let { state } = request('saveFixture', { revision: 0, slots, matches });
  for (let slot = 0; slot < 8; slot++) {
    state = request('drawFixture', { revision: state.revision, slot }).state;
  }
  const raffle = spin(state, 9);
  raffle.started = 12345;
  const revision = state.revision;
  state = request('drawFixture', { revision, slot: 9 }).state;
  const feed = presentation(state, 'Cup', { revision, raffle });
  assert.equal(feed.raffle.started, 12345);
  assert.equal(feed.raffle.round, 9);
  assert.equal(feed.draws[8].slot, 9);
  assert.equal(feed.draws[9].slot, 8);
  assert.equal(feed.draws[9].automatic, true);
  assert.equal(feed.draws[9].team, raffle.remaining.find(t => t !== feed.draws[8].team));
});

test('the reel lands on each reserved team as the remaining pool shrinks', () => {
  const { spin } = fixtureService();
  const teams = Array.from({ length: 10 }, (_, i) => 'Club ' + i);
  const draws = [];
  for (const team of teams) {
    for (const reserved of teams.slice(draws.length)) {
      const { remaining, stopIndex, duration } = spin({ teams, draws, slots: [{ reserved }] }, 0);
      for (const ms of [6000, 6500, 6999]) {
        assert.equal(remaining[reelIndex(remaining.length, stopIndex, ms, duration)], reserved);
      }
    }
    draws.push({ team });
  }
});

test('the public spin includes the winner, excludes earlier winners and keeps its clock on reload', () => {
  const { request, presentation } = fixtureService();
  const { slots } = request('loadFixture').state;
  slots[1].reserved = 'Club 2';
  const saved = request('saveFixture', { revision: 0, slots, matches }).state;
  assert.equal(presentation(saved, 'Cup').raffle, undefined);
  const first = request('drawFixture', { revision: 1, slot: 0 }).state;
  const second = request('drawFixture', { revision: 2, slot: 1 }).state;
  const feed = presentation(second, 'Cup');
  assert.equal(feed.raffle.duration, 7000);
  assert.equal(feed.raffle.remaining.length, 9);
  assert.ok(feed.raffle.remaining.includes('Club 2'));
  assert.ok(!feed.raffle.remaining.includes(first.draws[0].team));
  feed.raffle.started = 10000;
  assert.equal(presentation(second, 'Cup', feed).raffle.started, 10000);
  assert.equal(presentation(first, 'Cup', feed), undefined);
});

test('invalid pairings and duplicate reservations cannot be published', () => {
  const { request } = fixtureService();
  assert.ok(request('loadFixture', { adminCode: 'wrong' }).authRequired);
  const { slots } = request('loadFixture').state;
  const save = games => request('saveFixture', { revision: 0, slots, matches: games });
  assert.throws(() => save([{ ...matches[0], b: 0 }]), /different placeholders/);
  assert.throws(() => save([matches[0], matches[0]]), /unique/);
  slots[0].reserved = slots[1].reserved = 'Club 1';
  assert.throws(() => save(matches), /only once/);
});
