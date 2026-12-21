import React, { useEffect, useState } from 'react';
import { getDb } from '../services/api';
import { reelIndex } from './raffleTiming';
import './fixture.css';

function kickoff({ date, time }) {
  const [h, m] = time.split(':');
  const day = date && new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return [day, (Number(h) % 12 || 12) + ':' + m + (Number(h) >= 12 ? ' PM' : ' AM')].filter(Boolean).join(' · ');
}

function RaffleStage({ round, label, preset, remaining, duration, elapsed, stopIndex, winner }) {
  const progress = elapsed / duration;
  const target = winner ? remaining.indexOf(winner) : stopIndex;
  const index = reelIndex(remaining.length, target, elapsed, duration);
  return <div className="draw-overlay">
    <section className="draw-stage">
      <small>Round {round} · {preset ? 'Preassigned reveal' : 'Team raffle'}</small>
      <h2>{label}</h2>
      <div className="draw-reel" aria-hidden="true">
        <strong key={index}>{remaining[index]}</strong>
      </div>
      <div className="draw-progress"><div style={{ transform: 'scaleX(' + progress + ')' }} /></div>
      <div className="draw-caption">
        <span>Remaining teams · {remaining.length}</span>
        <b>{Math.ceil((duration - elapsed) / 1000)}s</b>
      </div>
      <div className="draw-pool">{remaining.map((name, i) =>
        <span className={index === i ? 'highlight' : ''} key={name}>{name}</span>)}</div>
    </section>
  </div>;
}

export default function FixtureRaffle({ eventCode }) {
  const [fixture, setFixture] = useState(null);
  const [elapsed, setElapsed] = useState(null);
  const [notice, setNotice] = useState('Connecting to the draw…');
  useEffect(() => {
    let ref, timer, disposed = false, offset = 0;
    const failed = () => setNotice('Unable to load the fixture. Please reconnect.');
    const update = snap => {
      const data = snap.val();
      clearInterval(timer);
      const spin = data?.raffle;
      if (spin?.remaining?.length && Number.isFinite(spin.started)) {
        const tick = () => {
          const ms = Math.max(0, Date.now() + offset - spin.started);
          if (ms >= spin.duration) {
            clearInterval(timer);
            setElapsed(null);
          } else setElapsed(ms);
        };
        timer = setInterval(tick, 50);
        tick();
      } else setElapsed(null);
      setFixture(data);
      setNotice(data ? '' : 'Waiting for the fixture to be published');
    };
    getDb().then(db => {
      if (disposed) return;
      db.ref('.info/serverTimeOffset').once('value').then(snap => {
        offset = snap.val() || 0;
      }).catch(() => {});
      ref = db.ref('fixtures/' + eventCode);
      ref.on('value', update, failed);
    }).catch(failed);
    return () => { disposed = true; clearInterval(timer); ref?.off('value', update); };
  }, [eventCode]);

  const { slots = [], draws: results = [], matches = [], eventName } = fixture || {};
  const spin = fixture?.raffle;
  const round = spin?.round ?? results.length;
  const spinning = elapsed !== null && spin;
  const draws = spinning ? results.slice(0, round - 1) : results;
  const automatic = draws.at(-1)?.automatic ? draws.at(-1) : null;
  const latest = draws.at(automatic ? -2 : -1);
  const [selected, setSelected] = useState([]);
  useEffect(() => {
    setSelected([latest?.slot, automatic?.slot].filter(Number.isInteger));
  }, [draws.length, latest?.slot, automatic?.slot]);
  useEffect(() => {
    if (!selected.length) return;
    const timer = setTimeout(() => setSelected([]), 5000);
    return () => clearTimeout(timer);
  }, [selected]);
  const assigned = new Map(draws.map(draw => [draw.slot, draw.team]));
  const complete = slots.length > 0 && slots.length === draws.length;
  const side = slot => <strong className={assigned.has(slot) ? 'filled' : ''}>
    {assigned.get(slot) || slots[slot]}
  </strong>;
  return <main className="raffle">
    {spinning && <RaffleStage {...spin} elapsed={elapsed} round={round}
      winner={results[round - 1]?.team}
      preset={spin.preset ?? results.at(-1)?.preset} label={slots[spin.slot ?? results.at(-1)?.slot]} />}
    {!spinning && round > results.length && <p role="status">Waiting for the result of round {round}…</p>}
    <header>
      <div><small>Fixture raffle · {eventCode}</small><h1>{eventName || 'Team draw'}</h1></div>
      {fixture && <b>{complete ? 'Draw complete' : 'Teams drawn'} &nbsp; {draws.length} / {slots.length}</b>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {fixture && <div className="raffle-layout">
      <div>
        <section className="raffle-result" aria-live="polite">
          <small>{latest ? 'Round ' + (automatic ? draws.length - 1 : draws.length) + ' · ' + slots[latest.slot] : 'Opening round'}</small>
          <h2 key={draws.length}>{latest?.team || 'Waiting for the first draw'}</h2>
          {latest && <span>{latest.preset ? 'Preassigned team' : 'Random draw'}</span>}
          {automatic && <p>Automatically assigned · {slots[automatic.slot]} → <strong>{automatic.team}</strong></p>}
        </section>
        <section>
          <h3>Team assignments</h3>
          {slots.map((label, i) => <button key={i} type="button" aria-pressed={selected.includes(i)}
            className={'raffle-slot' + (selected.includes(i) ? ' current' : '')}
            onClick={() => setSelected([i])}>
            <span>{label}</span><strong>{assigned.get(i) || '—'}</strong>
          </button>)}
        </section>
      </div>
      <section>
        <h3>Match schedule <small>{matches.length} {matches.length === 1 ? 'match' : 'matches'}</small></h3>
        {matches.map(match => {
          const hit = selected.includes(match.a) || selected.includes(match.b);
          return <article key={match.number} className={hit ? 'current' : ''}>
            <div className="raffle-meta">
              <b>Match {match.number}</b><time>{kickoff(match)}</time><span>{match.venue}</span>
            </div>
            <div className="raffle-pair">{side(match.a)}<small>vs</small>{side(match.b)}</div>
          </article>;
        })}
      </section>
    </div>}
  </main>;
}
