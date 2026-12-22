import React, { useEffect, useMemo, useState } from 'react';
import ImageWithFallback from '../components/ImageWithFallback';
import useSponsors from '../components/useSponsors';
import { standings } from './streamStandings';
import './stream.css';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const money = n => currency.format(Number(n) || 0);

function Spotlight({ live, player, event, seconds }) {
  const result = live.lastResult || {};
  const sold = live.status === 'sold';
  const finished = live.status === 'completed';
  const outcome = sold || live.status === 'unsold';
  const field = k => window.PlayerCategories.fieldValue(player, k, event);
  const name = player?.Name || player?.name;
  const bid = Number(live.currentBid) || 0;
  return <section className="cast-focus">
    <header><span className="cast-dot" />
      <span className="cast-title">Bidding spotlight{event.eventName?.trim() && ' - ' + event.eventName.trim()}</span>
      <strong>{player && live.roundName}</strong>
      {player && seconds != null && <b>{seconds}s</b>}
    </header>
    {player ? <>
      <div className="cast-profile">
        <div className="cast-photo">
          <ImageWithFallback src={player.photoUrl || player.Photo || player.photo} alt={name}
            fontSize="7em" style={{ objectPosition: 'center 20%' }} />
        </div>
        <div className="cast-bio">
          <h1>{name}</h1>
          <p>{field('Club')}</p>
          <strong>{field('Cricketing Profile') || player.role}</strong>
          <p>{[field('Batting Profile'), field('Bowling Profile')].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="cast-stats">
        {[
          ['Matches'], ['Runs'], ["30's", 'thirties'], ["50's", 'fifties'],
          ["100's", 'hundreds'], ['Wickets'], ['Catches']
        ].map(([label, alias]) =>
          <div key={label}>{label}<b>{field(label) || (alias && field(alias)) || '–'}</b></div>)}
      </div>
      <div className="cast-bid">
        <div>{bid ? 'Current bid' : 'Base price'}<b>{money(bid || window.PlayerPricing.resolve(player, event, live.baseValue))}</b></div>
        <div>Leading team<b>{live.currentBidder || 'Awaiting bid'}</b></div>
      </div>
    </> : <div className="cast-idle">
      {outcome ? <><strong>{sold ? 'Sold' : 'Unsold'}</strong><h1>{result.playerName}</h1>
        {sold && <p>{result.teamName} · {money(result.price)}</p>}</> :
        <><svg viewBox="0 0 100 100" aria-hidden="true">
          <g transform="rotate(32 50 50)"><rect x="46" y="6" width="8" height="42" rx="4" fill="#968aff"/>
          <rect x="38" y="35" width="24" height="60" rx="6" fill="#ffca87"/>
          <path d="M42 38L50 52L58 38" fill="#ed995c"/></g>
          <circle cx="72" cy="74" r="11" fill="#ff5067"/><path d="M63 68Q70 76 81 80" fill="none" stroke="white" strokeWidth="2"/>
        </svg><h1>{finished ? 'Auction complete' : 'Waiting for next player'}</h1>
        {!finished && <p>The auctioneer will call the next player shortly.</p>}</>}
    </div>}
  </section>;
}

function TeamBoard({ tournament, teams, allPlayers, soldList, leader }) {
  const { rows, columns } = useMemo(() => standings(tournament, teams, allPlayers, soldList),
    [tournament, teams, allPlayers, soldList]);
  const [page, setPage] = useState(0);
  const rowPages = Math.max(1, Math.ceil(rows.length / 12));
  const pages = rowPages * Math.max(1, Math.ceil(columns.length / 4));
  useEffect(() => {
    if (pages < 2) return;
    const id = setInterval(() => setPage(n => n + 1), 8000);
    return () => clearInterval(id);
  }, [pages]);
  const start = (page % rowPages) * 12;
  const offset = Math.floor((page % pages) / rowPages) * 4;
  const visible = rows.slice(start, start + 12);
  const rounds = columns.slice(offset, offset + 4);
  const tracks = 'minmax(0, 2.6fr) repeat(2, minmax(6em, 1.35fr)) 4em' +
    (rounds.length ? ' repeat(' + rounds.length + ', minmax(0, .75fr))' : '');
  return <section className="cast-board" style={{ '--tracks': tracks, '--rows': visible.length || 1 }}>
    <header>Franchise leaderboard <small>{pages > 1 ? (page % pages + 1) + ' / ' + pages : rounds.length ? 'Round purchases' : ''}</small></header>
    <div className="cast-line cast-head"><span>Team</span><span>Purse</span><span>Max Bid</span><span>Squad</span>
      {rounds.map(r => <span key={r.id}>{r.name}</span>)}</div>
    <div className="cast-teams">
      {visible.map(({team, counts, size, capacity, maxBid}) =>
        <div key={team.teamName} className={'cast-line' + (leader === team.teamName ? ' leading' : '')}>
          <div><div className="cast-logo"><ImageWithFallback src={team.logoUrl} alt={team.teamName}
            size="w100" fontSize=".75em" style={{ objectFit: 'contain' }} /></div>
            <span>{team.teamName}</span></div>
          <b>{money(team.purseRemaining)}</b>
          <b>{money(maxBid)}</b>
          <b>{size} / {capacity}</b>
          {rounds.map(r => <span key={r.id}>{counts.get(r.id) || 0}</span>)}
        </div>)}
      {!rows.length && <p>Waiting for teams</p>}
    </div>
  </section>;
}

function SponsorCard({ eventCode }) {
  const sponsors = useSponsors(eventCode);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (sponsors.length < 2) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % sponsors.length), 5000);
    return () => clearInterval(timer);
  }, [sponsors.length]);
  if (!sponsors.length) return null;
  return (
    <section className="cast-sponsor" aria-label="Tournament sponsors">
      {sponsors.map(({ fileId, title }, i) => (
        <div key={fileId} aria-hidden={i !== index}>
          <ImageWithFallback src={`https://lh3.googleusercontent.com/d/${fileId}`}
            driveId={fileId} alt={title || 'Tournament sponsor'} style={{ objectFit: 'contain' }} />
        </div>
      ))}
    </section>
  );
}

export default function StreamStage(props) {
  const { currentEvent, tournament, liveData, mergedPlayer, seconds, soldList, unsoldList,
    teams, highestSoldPlayer: top, overallHighestBid, totalAuctionSpent } = props;
  const metrics = [
    ['Auction highest bid', money(overallHighestBid), top ? [top.playerName || top.player, top.team].join(' · ') : 'Awaiting first sale'],
    ['Total auction spend', money(totalAuctionSpent), soldList.length + ' sold'],
    ['Players auctioned', soldList.length + ' sold', unsoldList.length + ' unsold'],
    ['Tournament teams', teams.length, currentEvent]
  ];
  return <main className="cast">
    <div className="cast-metrics">{metrics.map(([title,value,detail]) =>
      <section key={title}><header>{title}</header><b>{value}</b><p>{detail}</p></section>)}
      <SponsorCard key={currentEvent} eventCode={currentEvent} />
    </div>
    <Spotlight live={liveData || {}} player={mergedPlayer} event={tournament} seconds={seconds} />
    <TeamBoard {...props} leader={liveData?.currentBidder} />
  </main>;
}
